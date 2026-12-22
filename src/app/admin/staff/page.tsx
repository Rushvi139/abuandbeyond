import { requireRole } from "@/lib/auth";
import { dbShared } from "@/lib/db";
import { HOME_OUTLET, outletIds } from "@/lib/outlet-core";
import { ActiveToggle, AddStaff, RoleCell } from "@/components/admin/staff-rights";

export const dynamic = "force-dynamic";
export const metadata = { title: "Staff & rights" };

/**
 * Who can sign in, and what they can do at each kitchen. The owner sees and
 * runs every outlet. Anyone else has a role per outlet; at Abu & Beyond a
 * person with no row keeps their usual role, as before there were outlets.
 */
export default async function StaffPage() {
  await requireRole(["owner"], "/admin/staff");
  const sql = dbShared();
  const outlets = await sql<{ id: string; name: string }[]>`
    select id, name from public.outlets where active and id in ${sql(outletIds())} order by sort_order`;
  const people = await sql<{ id: string; name: string; login: string | null; base: string; active: boolean; lastLogin: string | null }[]>`
    select id, full_name as name, coalesce(username, phone, email) as login, role::text as base, active, last_login_at as "lastLogin"
    from public.staff_users order by active desc, (role = 'owner') desc, full_name`;
  const rows = await sql<{ staffId: string; outletId: string; role: string; cameras: boolean }[]>`
    select staff_id as "staffId", outlet_id as "outletId", role, cameras from public.staff_outlets`;
  const roleOf = (staffId: string, outletId: string, base: string) => {
    const r = rows.find((x) => x.staffId === staffId && x.outletId === outletId);
    if (r) return { role: r.role, cameras: r.cameras };
    return { role: outletId === HOME_OUTLET ? base : "none", cameras: false };
  };

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="font-display text-[32px] uppercase">Staff &amp; rights</h1>
        <p className="text-sm text-muted">One login per person. Pick what they can do at each kitchen; &ldquo;No access&rdquo; hides that kitchen from them.</p>
      </div>
      <div className="overflow-x-auto rounded-2xl bg-surface">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="text-left text-xs uppercase tracking-wide text-muted">
            <tr>
              <th className="px-4 py-3">Person</th>
              {outlets.map((o) => <th key={o.id} className="px-4 py-3">{o.name}</th>)}
              <th className="px-4 py-3">Login</th>
            </tr>
          </thead>
          <tbody>
            {people.map((p) => (
              <tr key={p.id} className={`border-t border-line align-top ${p.active ? "" : "opacity-50"}`}>
                <td className="px-4 py-3">
                  <div className="font-semibold">{p.name}</div>
                  <div className="text-xs text-muted">{p.login ?? "—"}{p.lastLogin ? ` · last in ${new Date(p.lastLogin).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" })}` : ""}</div>
                </td>
                {outlets.map((o) => {
                  const r = roleOf(p.id, o.id, p.base);
                  return (
                    <td key={o.id} className="px-4 py-3">
                      <RoleCell staffId={p.id} outlet={o.id} role={r.role} cameras={r.cameras} locked={p.base === "owner"} />
                    </td>
                  );
                })}
                <td className="px-4 py-3">{p.base === "owner" ? <span className="text-xs text-muted">Owner</span> : <ActiveToggle staffId={p.id} active={p.active} />}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <section className="rounded-2xl bg-surface p-4">
        <h2 className="mb-3 text-sm font-bold">Add a person</h2>
        <AddStaff outlets={outlets} />
        <p className="mt-2 text-xs text-muted">Choose the password together with them. You can give them more kitchens in the table above afterwards.</p>
      </section>
    </div>
  );
}
