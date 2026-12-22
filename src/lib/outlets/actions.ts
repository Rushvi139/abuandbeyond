"use server";

import { cookies, headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { assertRole, myOutlets, sessionPerson } from "@/lib/auth";
import { dbShared } from "@/lib/db";
import { OUTLET_COOKIE, defaultOutlet, isOutlet, outletForHost } from "@/lib/outlet-core";

const HOME: Record<string, string> = { owner: "/admin", manager: "/admin", kitchen: "/kitchen", rider: "/rider" };

/**
 * The admin outlet switcher: which kitchen's orders, menu and books this
 * browser is looking at. Only to an outlet the person has a role at.
 */
export async function switchOutlet(formData: FormData) {
  const want = String(formData.get("outlet") ?? "");
  const person = await sessionPerson();
  if (!person || !isOutlet(want)) redirect("/login");
  const mine = await myOutlets(person);
  const hit = mine.find((o) => o.id === want);
  if (!hit) redirect("/login?denied=1");
  const jar = await cookies();
  const h = await headers();
  const natural = outletForHost(h.get("x-forwarded-host") ?? h.get("host")) ?? defaultOutlet();
  if (want === natural) jar.delete(OUTLET_COOKIE);
  else jar.set(OUTLET_COOKIE, want, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 60 * 60 * 24 * 30, path: "/" });
  revalidatePath("/", "layout");
  redirect(HOME[hit.role] ?? "/admin");
}

const Role = z.enum(["owner", "manager", "kitchen", "rider", "none"]);

/** Owner only: a person's role at one outlet ("none" = no access there). */
export async function setOutletRole(staffId: string, outletId: string, role: string, cameras: boolean): Promise<{ error?: string }> {
  await assertRole(["owner"]);
  const r = Role.safeParse(role);
  if (!z.string().uuid().safeParse(staffId).success || !isOutlet(outletId) || !r.success) return { error: "Check the choice." };
  const sql = dbShared();
  // At Abu "no row" means "their usual role", so taking Abu away is stored as "none".
  if (r.data === "none" && outletId !== "abu") await sql`delete from public.staff_outlets where staff_id = ${staffId} and outlet_id = ${outletId}`;
  else
    await sql`insert into public.staff_outlets (staff_id, outlet_id, role, cameras) values (${staffId}, ${outletId}, ${r.data}, ${cameras})
      on conflict (staff_id, outlet_id) do update set role = excluded.role, cameras = excluded.cameras`;
  revalidatePath("/admin/staff");
  return {};
}

const NewStaff = z.object({
  name: z.string().trim().min(2, "Name, 2 letters or more").max(60),
  username: z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{3,30}$/, "Username: 3–30 letters, numbers, . _ -"),
  phone: z.string().trim().regex(/^([6-9]\d{9})?$/, "Phone: 10 digits or leave empty").optional().default(""),
  password: z.string().min(8, "Password: 8 characters or more").max(72),
  outlet: z.string(),
  role: z.enum(["manager", "kitchen", "rider"]),
});

/** Owner only: a new login, with a role at one outlet. They choose their own password with the owner. */
export async function addStaff(formData: FormData): Promise<{ error?: string }> {
  await assertRole(["owner"]);
  const p = NewStaff.safeParse(Object.fromEntries(formData));
  if (!p.success) return { error: p.error.issues[0]?.message ?? "Check the form." };
  const d = p.data;
  if (!isOutlet(d.outlet)) return { error: "Pick an outlet." };
  const sql = dbShared();
  const [taken] = await sql`select 1 from public.staff_users where lower(username) = ${d.username}`;
  if (taken) return { error: "That username is taken." };
  const hash = await bcrypt.hash(d.password, 11);
  await sql.begin(async (tx) => {
    // Their usual role applies at Abu only when they are given Abu; elsewhere the outlet row decides.
    const [u] = await tx<{ id: string }[]>`insert into public.staff_users (full_name, username, phone, password_hash, role)
      values (${d.name}, ${d.username}, ${d.phone ? "+91" + d.phone : null}, ${hash}, ${d.outlet === "abu" ? d.role : "kitchen"}) returning id`;
    await tx`insert into public.staff_outlets (staff_id, outlet_id, role) values (${u.id}, ${d.outlet}, ${d.role})`;
    // A person added for another kitchen gets no Abu access unless given it.
    if (d.outlet !== "abu") await tx`insert into public.staff_outlets (staff_id, outlet_id, role) values (${u.id}, 'abu', 'none')`;
  });
  revalidatePath("/admin/staff");
  return {};
}

/** Owner only: switch a login off (keeps their history). */
export async function setStaffActive(staffId: string, active: boolean): Promise<{ error?: string }> {
  const me = await assertRole(["owner"]);
  if (staffId === me.id) return { error: "You can't switch yourself off." };
  await dbShared()`update public.staff_users set active = ${active} where id = ${staffId}`;
  if (!active) await dbShared()`delete from public.sessions where staff_id = ${staffId}`;
  revalidatePath("/admin/staff");
  return {};
}
