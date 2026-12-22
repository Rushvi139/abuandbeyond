"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { MANAGERS, assertRole } from "@/lib/auth";
import { db } from "@/lib/db";
import { UploadError, saveUpload } from "@/lib/files";
import { titleCase } from "@/lib/text";
import { currentOutlet } from "@/lib/outlet";

const slugify = (s: string) => s.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);

const ItemSchema = z.object({
  id: z.string().uuid().optional().or(z.literal("")),
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(200).optional().or(z.literal("")),
  category: z.string().trim().min(2).max(60),
  station: z.enum(["pizza_oven", "wok_momos", "grill_rolls", "fryer", "cold_drinks"]),
  cuisine: z.enum(["abu", "italy", "mexico", "china", "lebanon"]),
  isVeg: z.enum(["veg", "nonveg"]),
  priceInr: z.coerce.number().min(1).max(5000),
  packagingInr: z.coerce.number().min(0).max(500).default(0),
  options: z.string().trim().max(200).optional().or(z.literal("")), // "Base: Fried rice | Noodles"
  optionsOriginal: z.string().trim().max(400).optional(),
  addonsSent: z.literal("1").optional(),
});

/**
 * Saves a dish from the menu form. Returns a plain-words error instead of
 * throwing, because a thrown message is hidden in production and the owner
 * only saw "An error occurred in the Server Components render".
 * A non-veg add-on on a veg dish is allowed (chicken on a veg pizza is on the
 * menu sheet); the form only notes it.
 */
export async function saveMenuItem(formData: FormData): Promise<{ error?: string }> {
  try {
    await saveMenuItemOrThrow(formData);
    return {};
  } catch (e) {
    if (e instanceof z.ZodError) {
      const f = e.issues[0];
      return { error: `Check ${String(f?.path?.[0] ?? "the form")}: ${f?.message ?? "not valid"}.` };
    }
    if (e instanceof UploadError) return { error: e.message };
    if ((e as { code?: string }).code === "23505") return { error: "Another dish already has that name." };
    if (e instanceof Error && /^[A-Z][^\n]{0,160}$/.test(e.message) && !(e as { code?: string }).code) return { error: e.message };
    console.error("saveMenuItem", e);
    return { error: "Couldn't save that dish. Try again; if it keeps failing, send a screenshot." };
  }
}

async function saveMenuItemOrThrow(formData: FormData) {
  await assertRole(MANAGERS);
  const d = ItemSchema.parse(Object.fromEntries(formData));
  const addonIds = z.array(z.string().uuid()).max(40).parse(formData.getAll("addonIds"));
  d.category = titleCase(d.category);
  if (d.isVeg !== "veg" && (await currentOutlet()).vegOnly) throw new Error("This kitchen is veg only. Mark the dish veg, or add it at Abu & Beyond.");
  const photo = formData.get("photo");
  const sql = db();
  const imagePath = photo instanceof File && photo.size > 0 ? "/files/" + (await saveUpload(photo, "menu")) : null;

  await sql.begin(async (tx) => {
    // Look up by name first (case-insensitive), then by slug, then insert.
    // The double-lookup avoids a unique-constraint crash when the same category
    // was created with slightly different casing or the slug already exists.
    let [cat] = await tx<{ id: string }[]>`
      select id from categories where lower(name) = lower(${d.category}) limit 1`;
    if (!cat) [cat] = await tx<{ id: string }[]>`
      select id from categories where slug = ${slugify(d.category)} limit 1`;
    if (!cat) {
      [cat] = await tx<{ id: string }[]>`
        insert into categories (name, slug, sort_order)
        values (${d.category}, ${slugify(d.category)},
          (select coalesce(max(sort_order), 0) + 1 from categories))
        on conflict (slug) do update set active = true returning id`;
    } else {
      await tx`update categories set active = true where id = ${cat.id}`;
    }
    let id = d.id || null;
    if (id) {
      await tx`update menu_items set name = ${d.name}, description = ${d.description || null}, category_id = ${cat.id}, station_id = ${d.station},
        cuisine = ${d.cuisine}, is_veg = ${d.isVeg === "veg"}, price_paise = ${Math.round(d.priceInr * 100)}, packaging_cost_paise = ${Math.round(d.packagingInr * 100)},
        image_path = coalesce(${imagePath}, image_path) where id = ${id}`;
    } else {
      const [{ n }] = await tx<{ n: number }[]>`select count(*)::int as n from menu_items`;
      const sku = `AB${String(n + 1).padStart(3, "0")}-${Date.now().toString(36).slice(-3)}`;
      let slug = slugify(d.name);
      const [clash] = await tx<{ n: number }[]>`select count(*)::int as n from menu_items where slug = ${slug}`;
      if (clash.n) slug += "-" + Math.random().toString(36).slice(2, 5);
      const [row] = await tx<{ id: string }[]>`insert into menu_items
        (sku, slug, name, description, category_id, station_id, cuisine, is_veg, price_paise, packaging_cost_paise, price_status, image_path, sort_order)
        values (${sku}, ${slug}, ${d.name}, ${d.description || null}, ${cat.id}, ${d.station}, ${d.cuisine}, ${d.isVeg === "veg"},
          ${Math.round(d.priceInr * 100)}, ${Math.round(d.packagingInr * 100)}, 'new', ${imagePath},
          (select coalesce(max(sort_order), 0) + 1 from menu_items where category_id = ${cat.id}))
        returning id`;
      id = row.id;
    }
    // options "Group: a | b"
    // Only when the box was changed: a dish can have several choice groups with
    // prices (half & half) that this one-line box can't show, and rewriting it
    // from the box would wipe them.
    if (d.options !== undefined && (!d.id || d.options !== (d.optionsOriginal ?? ""))) {
      await tx`delete from option_groups where menu_item_id = ${id}`;
      if (d.options) {
        const [g, rest] = d.options.split(":");
        if (rest) {
          const [grp] = await tx<{ id: string }[]>`insert into option_groups (menu_item_id, name) values (${id}, ${g.trim()}) returning id`;
          for (const [i, c] of rest.split("|").map((s) => s.trim()).filter(Boolean).entries())
            await tx`insert into options (option_group_id, name, sort_order) values (${grp.id}, ${c}, ${i + 1})`;
        }
      }
    }
    // Only rewrite the add-on links when the form actually carried the field.
    // A partial save that omitted it was silently unlinking every add-on.
    if (d.addonsSent) {
      await tx`delete from menu_item_addons where menu_item_id = ${id}`;
      for (const a of addonIds)
        await tx`insert into menu_item_addons (menu_item_id, addon_id)
          select ${id}, id from addons where id = ${a} and active on conflict do nothing`;
    }
  });
  revalidatePath("/admin/menu");
  revalidatePath("/");
}

/**
 * Takes a dish off the live menu without losing it. The row stays — with its
 * recipe, its costing and every past order line pointing at it — so the dish
 * can come back in a season, and last winter's numbers still add up.
 *
 * Deleting the row is deliberately not offered: order_items reference it.
 */
export async function retireMenuItem(id: string) {
  await assertRole(MANAGERS);
  await db()`update menu_items set active = false, available = false where id = ${z.string().uuid().parse(id)}`;
  revalidatePath("/admin/menu");
  revalidatePath("/");
}

/**
 * Puts a retired dish back on the live menu, in stock. A dish added without a
 * price (it carries a 1-paisa placeholder) needs one first, so nobody can
 * order it for nothing.
 */
export async function restoreMenuItem(id: string, priceInr?: number): Promise<{ error?: string }> {
  await assertRole(MANAGERS);
  const itemId = z.string().uuid().parse(id);
  const sql = db();
  if (priceInr !== undefined) {
    const p = z.number().min(1).max(5000).safeParse(priceInr);
    if (!p.success) return { error: "Price must be between ₹1 and ₹5,000." };
    await sql`update menu_items set price_paise = ${Math.round(p.data * 100)} where id = ${itemId}`;
  }
  const [row] = await sql<{ price: number }[]>`select price_paise::int as price from menu_items where id = ${itemId}`;
  if (!row) return { error: "Dish not found." };
  if (row.price < 100) return { error: "Set a price first." };
  await sql`update menu_items set active = true, available = true where id = ${itemId}`;
  revalidatePath("/admin/menu");
  revalidatePath("/");
  return {};
}

/**
 * Owner only. A dish nobody ever ordered is deleted with its recipe, photos
 * and choices. One that was ordered is archived: hidden from Admin for good,
 * while past orders and reports keep their line.
 */
export async function removeMenuItemForever(id: string): Promise<{ error?: string; outcome?: "deleted" | "archived" }> {
  await assertRole(["owner"]);
  const itemId = z.string().uuid().parse(id);
  const sql = db();
  const [row] = await sql<{ active: boolean }[]>`select active from menu_items where id = ${itemId}`;
  if (!row) return { error: "Dish not found." };
  if (row.active) return { error: "Take it off the menu first." };
  let outcome: "deleted" | "archived" = "deleted";
  try {
    await sql.begin(async (tx) => {
      await tx`delete from menu_items where id = ${itemId}`;
    });
  } catch (e) {
    if ((e as { code?: string }).code !== "23503") throw e;
    await sql`update menu_items set archived_at = now(), active = false, available = false where id = ${itemId}`;
    outcome = "archived";
  }
  revalidatePath("/admin/menu");
  revalidatePath("/admin/recipes");
  return { outcome };
}

const AddonSchema = z.object({
  id: z.string().uuid().optional().or(z.literal("")),
  name: z.string().trim().min(2).max(60),
  priceInr: z.coerce.number().min(0).max(1000),
  isVeg: z.enum(["veg", "nonveg"]).default("veg"),
});

/** Add-ons are shared across dishes; a dish picks them up by name on its own form. */
export async function saveAddon(formData: FormData): Promise<{ error?: string }> {
  await assertRole(MANAGERS);
  const parsed = AddonSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Give it a name (2+ letters) and a price from ₹0 to ₹1,000." };
  const d = parsed.data;
  if (d.isVeg !== "veg" && (await currentOutlet()).vegOnly) return { error: "This kitchen is veg only, so add-ons must be veg." };
  const paise = Math.round(d.priceInr * 100);
  const sql = db();
  const [clash] = await sql<{ id: string; active: boolean }[]>`
    select id, active from addons where lower(name) = lower(${d.name}) and id is distinct from ${d.id || null}::uuid`;
  if (clash?.active) return { error: `There is already an add-on called "${d.name}". Edit that one instead.` };
  // A taken-down add-on with the same name: free the name, keep its history.
  if (clash) await sql`update addons set name = name || ' (old ' || left(id::text, 4) || ')' where id = ${clash.id}`;
  if (d.id) {
    await sql`update addons set name = ${d.name}, price_paise = ${paise}, is_veg = ${d.isVeg === "veg"} where id = ${d.id}`;
  } else {
    await sql`insert into addons (name, price_paise, is_veg) values (${d.name}, ${paise}, ${d.isVeg === "veg"})`;
  }
  revalidatePath("/admin/menu");
  revalidatePath("/");
  return {};
}

export async function retireAddon(id: string) {
  await assertRole(MANAGERS);
  await db()`update addons set active = false where id = ${id}`;
  revalidatePath("/admin/menu");
  revalidatePath("/");
}


const SectionName = z.string().trim().min(2, "Give the section a name (2+ letters).").max(40, "Keep the name under 40 letters.");

/** Renames a menu section. The guest menu, filters and New Order follow at once. */
export async function renameCategory(id: string, name: string): Promise<{ error?: string }> {
  await assertRole(MANAGERS);
  const parsed = SectionName.safeParse(name);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const clean = titleCase(parsed.data);
  const sql = db();
  const [clash] = await sql<{ id: string }[]>`select id from categories where lower(name) = lower(${clean}) and id <> ${id}::uuid`;
  if (clash) return { error: `There is already a section called "${clean}".` };
  let slug = slugify(clean);
  const [taken] = await sql<{ id: string }[]>`select id from categories where slug = ${slug} and id <> ${id}::uuid`;
  if (taken) slug = `${slug}-${id.slice(0, 4)}`;
  await sql`update categories set name = ${clean}, slug = ${slug} where id = ${id}::uuid`;
  revalidatePath("/admin/menu");
  revalidatePath("/admin/pos");
  revalidatePath("/");
  return {};
}

/** Adds an empty section at the bottom of the menu, ready for dishes. */
export async function addCategory(name: string): Promise<{ error?: string }> {
  await assertRole(MANAGERS);
  const parsed = SectionName.safeParse(name);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const clean = titleCase(parsed.data);
  const sql = db();
  const [same] = await sql<{ id: string; active: boolean }[]>`select id, active from categories where lower(name) = lower(${clean})`;
  if (same?.active) return { error: `There is already a section called "${clean}".` };
  if (same) {
    await sql`update categories set active = true, sort_order = (select coalesce(max(sort_order), 0) + 1 from categories) where id = ${same.id}`;
  } else {
    let slug = slugify(clean);
    const [taken] = await sql<{ id: string }[]>`select id from categories where slug = ${slug}`;
    if (taken) slug = `${slug}-${Date.now().toString(36).slice(-4)}`;
    await sql`insert into categories (name, slug, sort_order) values (${clean}, ${slug}, (select coalesce(max(sort_order), 0) + 1 from categories))`;
  }
  revalidatePath("/admin/menu");
  return {};
}

/** Removes a section with no dishes on the live menu. Dishes off the menu keep it. */
export async function removeCategory(id: string): Promise<{ error?: string }> {
  await assertRole(MANAGERS);
  const sql = db();
  const [n] = await sql<{ n: number }[]>`select count(*)::int as n from menu_items where category_id = ${id}::uuid and active`;
  if (n.n > 0) return { error: `Move its ${n.n} dish${n.n === 1 ? "" : "es"} to another section first (Live menu → Edit).` };
  await sql`update categories set active = false where id = ${id}::uuid`;
  revalidatePath("/admin/menu");
  revalidatePath("/");
  return {};
}

/**
 * Moves a category one place up or down the guest menu.
 *
 * Positions are renumbered 1..n first, so a gap or a tie left by older data
 * can never make a move do nothing, then the two neighbours swap.
 */
export async function moveCategory(id: string, direction: "up" | "down") {
  await assertRole(MANAGERS);
  const sql = db();
  await sql.begin(async (tx) => {
    const rows = await tx<{ id: string }[]>`select id from categories where active order by sort_order, name for update`;
    const ids = rows.map((r) => r.id);
    const i = ids.indexOf(id);
    const j = direction === "up" ? i - 1 : i + 1;
    if (i === -1 || j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    for (const [n, cid] of ids.entries()) await tx`update categories set sort_order = ${n + 1} where id = ${cid}`;
  });
  revalidatePath("/admin/menu");
  revalidatePath("/");
}
