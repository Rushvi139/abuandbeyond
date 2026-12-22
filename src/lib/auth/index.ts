import "server-only";
import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { dbShared, requestOutlet } from "@/lib/db";
import { HOME_OUTLET, outletIds } from "@/lib/outlet-core";

export type StaffRole = "owner" | "manager" | "kitchen" | "rider";
export type Staff = { id: string; fullName: string; role: StaffRole; phone: string | null; email: string | null; username?: string | null };

const COOKIE = "ab_staff";
const SESSION_DAYS = 30;

const hashToken = (t: string) => createHash("sha256").update(t + (process.env.SESSION_SECRET ?? "")).digest("hex");

export async function hashPassword(pw: string) {
  return bcrypt.hash(pw, 11);
}

/** Username, phone or email + password → session cookie. Returns the staff member, or null. */
export async function login(identifier: string, password: string, userAgent?: string): Promise<Staff | null> {
  const id = identifier.trim().toLowerCase();
  const phone = id.replace(/\D/g, "");
  const rows = await dbShared()<(Staff & { passwordHash: string })[]>`
    select id, full_name as "fullName", role::text as role, phone, email, username, password_hash as "passwordHash"
    from public.staff_users
    where active and (
      lower(username) = ${id}
      or lower(email) = ${id}
      or (${phone} <> '' and length(${phone}) >= 10 and regexp_replace(phone, '\D', '', 'g') like ${"%" + phone})
    )
    limit 1`;
  const u = rows[0];
  if (!u || !(await bcrypt.compare(password, u.passwordHash))) return null;

  const token = randomBytes(32).toString("hex");
  const expires = new Date(Date.now() + SESSION_DAYS * 864e5);
  await dbShared()`insert into public.sessions (id, staff_id, expires_at, user_agent) values (${hashToken(token)}, ${u.id}, ${expires}, ${userAgent ?? null})`;
  await dbShared()`update public.staff_users set last_login_at = now() where id = ${u.id}`;
  (await cookies()).set(COOKIE, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", expires, path: "/" });
  return { id: u.id, fullName: u.fullName, role: u.role, phone: u.phone, email: u.email, username: u.username };
}

export async function logout() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await dbShared()`delete from public.sessions where id = ${hashToken(token)}`;
  jar.delete(COOKIE);
}

/**
 * The signed-in person, with their role at the outlet this request is for.
 * The owner is owner everywhere. Anyone else needs a staff_outlets row for an
 * outlet; at Abu, no row means their usual role (as before outlets existed).
 * No access to this outlet = not signed in here.
 */
export async function currentStaff(): Promise<Staff | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const outlet = requestOutlet();
  const rows = await dbShared()<(Staff & { outletRole: string | null })[]>`
    select u.id, u.full_name as "fullName", u.role::text as role, u.phone, u.email,
      (select so.role from public.staff_outlets so where so.staff_id = u.id and so.outlet_id = ${outlet}) as "outletRole"
    from public.sessions s join public.staff_users u on u.id = s.staff_id
    where s.id = ${hashToken(token)} and s.expires_at > now() and u.active`;
  const r = rows[0];
  if (!r) return null;
  const role = roleAt(r.role, r.outletRole, outlet);
  if (!role) return null;
  return { id: r.id, fullName: r.fullName, role, phone: r.phone, email: r.email };
}

/** Owner everywhere; else the outlet's row ("none" = no access); at Abu, no row = their usual role. */
function roleAt(base: StaffRole, row: string | null, outlet: string): StaffRole | null {
  if (base === "owner") return "owner";
  if (row === "none") return null;
  if (row) return row as StaffRole;
  return outlet === HOME_OUTLET ? base : null;
}

/** Outlets this person may switch to in admin, with their role at each. */
export async function myOutlets(staff: Staff): Promise<{ id: string; name: string; role: StaffRole }[]> {
  const ids = outletIds();
  const rows = await dbShared()<{ id: string; name: string; role: string | null; base: StaffRole }[]>`
    select o.id, o.name, so.role, u.role::text as base
    from public.outlets o
    cross join public.staff_users u
    left join public.staff_outlets so on so.outlet_id = o.id and so.staff_id = u.id
    where u.id = ${staff.id} and o.active and o.id in ${dbShared()(ids)}
    order by o.sort_order`;
  return rows
    .map((o) => ({ id: o.id, name: o.name, role: roleAt(o.base, o.role, o.id) as StaffRole }))
    .filter((o) => o.role);
}

/** For pages: redirect to /login unless signed in with one of the roles. */
export async function requireRole(roles: StaffRole[], next?: string): Promise<Staff> {
  const staff = await currentStaff();
  if (!staff) redirect(`/login${next ? `?next=${encodeURIComponent(next)}` : ""}`);
  if (!roles.includes(staff.role)) redirect("/login?denied=1");
  return staff;
}

/** For route handlers / server actions: throws instead of redirecting. */
export async function assertRole(roles: StaffRole[]): Promise<Staff> {
  const staff = await currentStaff();
  if (!staff || !roles.includes(staff.role)) throw new Error("forbidden");
  return staff;
}

export const ALL_STAFF: StaffRole[] = ["owner", "manager", "kitchen", "rider"];
export const MANAGERS: StaffRole[] = ["owner", "manager"];
/** Who may enter money: the owners plus the rider, who books vendor bills
 *  and cash spends on the way back from the market. */
export const BOOKKEEPERS: StaffRole[] = ["owner", "manager", "rider"];

/** Whoever this session belongs to, whatever outlet they are looking at (for the outlet switcher). */
export async function sessionPerson(): Promise<Staff | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const [r] = await dbShared()<Staff[]>`
    select u.id, u.full_name as "fullName", u.role::text as role, u.phone, u.email
    from public.sessions s join public.staff_users u on u.id = s.staff_id
    where s.id = ${hashToken(token)} and s.expires_at > now() and u.active`;
  return r ?? null;
}
