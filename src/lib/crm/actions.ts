"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { TRACKING_ID_PATTERN } from "@/lib/analytics";
import { z } from "zod";
import { BOOKKEEPERS, MANAGERS, assertRole } from "@/lib/auth";
import { titleCase } from "@/lib/text";
import { settleDuesOrders } from "@/lib/customers/account";
import { db } from "@/lib/db";

const Id = z.string().uuid();
const slugify = (s: string) => s.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);

export async function updateCustomer(id: string, data: { name?: string; tags?: string[]; notes?: string; whatsappOptIn?: boolean }) {
  await assertRole(MANAGERS);
  const d = z.object({ name: z.string().trim().max(80).optional(), tags: z.array(z.string().trim().min(1).max(20)).max(10).optional(), notes: z.string().max(1000).optional(), whatsappOptIn: z.boolean().optional() }).parse(data);
  await db()`update customers set
      name = coalesce(${d.name ? titleCase(d.name) : null}, name),
      tags = coalesce(${d.tags ?? null}, tags),
      notes = coalesce(${d.notes ?? null}, notes),
      whatsapp_opt_in = coalesce(${d.whatsappOptIn ?? null}, whatsapp_opt_in)
    where id = ${Id.parse(id)}`;
  revalidatePath(`/admin/customers/${id}`);
  revalidatePath("/admin/customers");
}

const PropertySchema = z.object({
  name: z.string().trim().min(2).max(120),
  kind: z.enum(["hotel", "villa", "homestay", "home", "other"]),
  contactPerson: z.string().trim().max(80).optional().or(z.literal("")),
  phone: z.string().trim().max(20).optional().or(z.literal("")),
  address: z.string().trim().max(200).optional().or(z.literal("")),
  notes: z.string().trim().max(500).optional().or(z.literal("")),
});

export async function saveProperty(formData: FormData) {
  await assertRole(MANAGERS);
  const id = formData.get("id") ? Id.parse(formData.get("id")) : null;
  const d = PropertySchema.parse(Object.fromEntries(formData));
  if (id) {
    await db()`update properties set name = ${d.name}, kind = ${d.kind}, contact_person = ${d.contactPerson || null}, phone = ${d.phone || null}, address = ${d.address || null}, notes = ${d.notes || null} where id = ${id}`;
  } else {
    let slug = slugify(d.name) || "property";
    const [clash] = await db()<{ n: number }[]>`select count(*)::int as n from properties where slug = ${slug}`;
    if (clash.n) slug = `${slug}-${Math.random().toString(36).slice(2, 5)}`;
    await db()`insert into properties (slug, name, kind, contact_person, phone, address, notes) values (${slug}, ${d.name}, ${d.kind}, ${d.contactPerson || null}, ${d.phone || null}, ${d.address || null}, ${d.notes || null})`;
  }
  revalidatePath("/admin/properties");
  revalidatePath("/admin/partners");
}

export async function toggleProperty(id: string, active: boolean) {
  await assertRole(MANAGERS);
  await db()`update properties set active = ${active} where id = ${Id.parse(id)}`;
  revalidatePath("/admin/properties");
  revalidatePath("/admin/partners");
}

export async function deleteProperty(id: string) {
  await assertRole(["owner"]);
  const sql = db();
  const [{ n }] = await sql<{ n: number }[]>`select count(*)::int as n from orders where property_id = ${Id.parse(id)}`;
  if (n > 0) throw new Error(`Cannot delete — this property has ${n} order${n === 1 ? "" : "s"} linked to it. Deactivate it instead.`);
  await sql`delete from properties where id = ${Id.parse(id)}`;
  revalidatePath("/admin/properties");
  revalidatePath("/admin/partners");
}

export async function setItemAvailability(itemId: string, available: boolean) {
  await assertRole(["owner", "manager", "kitchen"]);
  await db()`update menu_items set available = ${available} where id = ${Id.parse(itemId)}`;
  revalidatePath("/admin/menu");
  revalidatePath("/");
}

export async function setItemPrice(itemId: string, pricePaise: number) {
  await assertRole(MANAGERS);
  await db()`update menu_items set price_paise = ${z.number().int().min(100).max(500000).parse(pricePaise)} where id = ${Id.parse(itemId)}`;
  revalidatePath("/admin/menu");
  revalidatePath("/");
}

/** Admin → Menu → Settings: the Google Analytics 4 measurement ID (or empty to turn it off). */
export async function saveAnalyticsId(formData: FormData): Promise<{ error?: string }> {
  await assertRole(["owner"]);
  const id = String(formData.get("gaId") ?? "").trim().toUpperCase();
  if (id && !TRACKING_ID_PATTERN.test(id)) return { error: "That isn't a Google ID. It looks like G-AB12CD34EF (Analytics) or GTM-AB12CD3 (Tag Manager)." };
  await db()`insert into settings (key, value) values ('google_analytics', ${db().json({ id: id || null })})
    on conflict (key) do update set value = excluded.value`;
  revalidateTag("google-analytics");
  revalidatePath("/admin/menu");
  return {};
}

export async function saveSocialLinks(formData: FormData) {
  await assertRole(["owner"]);
  const d = z.object({
    instagram: z.string().trim().max(200),
    google_review: z.string().trim().max(300),
    whatsapp: z.string().trim().max(20),
    email: z.string().trim().max(120).optional().or(z.literal("")),
  }).parse(Object.fromEntries(formData));
  await db()`insert into settings (key, value) values ('social_links', ${db().json({
    instagram: d.instagram || null,
    google_review: d.google_review || null,
    whatsapp: d.whatsapp || null,
    email: d.email || null,
  })})
    on conflict (key) do update set value = excluded.value`;
  revalidatePath("/admin/menu");
  revalidatePath("/wall");
  revalidatePath("/support");
}

const OfferSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("none") }),
  z.object({ kind: z.literal("percent"), percent: z.coerce.number().int().min(1, "At least 1%").max(50, "50% at most") }),
  z.object({ kind: z.literal("free_item"), itemId: z.string().uuid("Pick the free item") }),
]);

/** A standing offer on every order: a flat percent off, or one item free. Owner or manager. */
export async function setCustomerOffer(id: string, raw: unknown): Promise<{ error?: string }> {
  await assertRole(MANAGERS);
  if (!Id.safeParse(id).success) return { error: "Unknown customer." };
  const p = OfferSchema.safeParse(raw);
  if (!p.success) return { error: p.error.issues[0]?.message ?? "Check the offer." };
  const o = p.data;
  await db()`update customers set
      offer_kind = ${o.kind === "none" ? null : o.kind},
      offer_percent = ${o.kind === "percent" ? o.percent : null},
      offer_item_id = ${o.kind === "free_item" ? o.itemId : null},
      updated_at = now()
    where id = ${id}`;
  revalidatePath(`/admin/customers/${id}`);
  revalidatePath("/admin/customers");
  return {};
}

/** Pay later is credit, so only the owner switches it on and sets the limit. */
export async function setPayLater(id: string, on: boolean, limitRupees: number): Promise<{ error?: string }> {
  await assertRole(["owner"]);
  if (!Id.safeParse(id).success) return { error: "Unknown customer." };
  const limit = Math.round(Number(limitRupees) * 100);
  if (!Number.isFinite(limit) || limit < 0 || limit > 5_000_000) return { error: "Limit between ₹0 and ₹50,000." };
  const [c] = await db()<{ phone: string }[]>`select phone from customers where id = ${id}`;
  if (!c || c.phone === "0000000000") return { error: "Walk-ins can't have pay later." };
  await db()`update customers set pay_later = ${on}, credit_limit_paise = ${limit}, updated_at = now() where id = ${id}`;
  revalidatePath(`/admin/customers/${id}`);
  revalidatePath("/admin/customers");
  return {};
}

/** The guest paid their tab in cash or UPI to us directly. Clears every open pay-later order. */
export async function recordDuesReceived(id: string, method: "cash" | "upi"): Promise<{ error?: string; cleared?: number }> {
  const staff = await assertRole(BOOKKEEPERS);
  if (!Id.safeParse(id).success) return { error: "Unknown customer." };
  const cleared = await db().begin(async (tx) => {
    const [d] = await tx<{ n: number }[]>`select coalesce(sum(total_paise), 0)::bigint as n from orders
      where customer_id = ${id} and payment_mode = 'pay_later' and collected_at is null and status not in ('pending_payment', 'payment_failed', 'cancelled')`;
    if (Number(d.n) <= 0) return 0;
    return settleDuesOrders(tx as never, id, Number(d.n), { gateway: "pay_later", ref: `${method}-${Date.now()}`, method, staffId: staff.id });
  });
  if (!cleared) return { error: "Nothing due." };
  revalidatePath(`/admin/customers/${id}`);
  revalidatePath("/admin");
  return { cleared };
}

/**
 * Folds a duplicate into this customer: their orders, reviews and coupons
 * move over, tags and notes are combined, and the duplicate is removed.
 */
export async function mergeCustomers(keepId: string, dupId: string): Promise<{ error?: string }> {
  await assertRole(MANAGERS);
  if (!Id.safeParse(keepId).success || !Id.safeParse(dupId).success || keepId === dupId) return { error: "Pick two different customers." };
  await db().begin(async (tx) => {
    // Saved places go across first; any the keeper already has are dropped.
    await tx`update customer_addresses a set customer_id = ${keepId} where a.customer_id = ${dupId} and not exists (
      select 1 from customer_addresses k where k.customer_id = ${keepId}
        and lower(coalesce(k.property_name, '')) = lower(coalesce(a.property_name, ''))
        and lower(coalesce(k.room_or_landmark, '')) = lower(coalesce(a.room_or_landmark, '')))`;
    await tx`select merge_customer(${dupId}, ${keepId})`;
  });
  revalidatePath("/admin/customers");
  revalidatePath(`/admin/customers/${keepId}`);
  return {};
}
