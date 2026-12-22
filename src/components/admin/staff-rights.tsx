"use client";

import { useState, useTransition } from "react";
import { addStaff, setOutletRole, setStaffActive } from "@/lib/outlets/actions";

type Outlet = { id: string; name: string };
type Person = { id: string; name: string; login: string; base: string; active: boolean; roles: Record<string, { role: string; cameras: boolean } | undefined> };

const ROLES = ["none", "manager", "kitchen", "rider", "owner"];

export function RoleCell({ staffId, outlet, role, cameras, locked }: { staffId: string; outlet: string; role: string; cameras: boolean; locked: boolean }) {
  const [r, setR] = useState(role);
  const [cam, setCam] = useState(cameras);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (locked) return <span className="font-semibold">Owner</span>;
  const save = (nr: string, nc: boolean) => start(async () => { const res = await setOutletRole(staffId, outlet, nr, nc); setErr(res.error ?? null); });
  return (
    <div className="flex flex-wrap items-center gap-2">
      <select aria-label="Role" value={r} disabled={pending} onChange={(e) => { setR(e.target.value); save(e.target.value, cam); }} className="h-9 rounded-lg border border-line bg-paper px-2 text-sm capitalize">
        {ROLES.map((x) => <option key={x} value={x}>{x === "none" ? "No access" : x}</option>)}
      </select>
      {r !== "none" && (
        <label className="flex items-center gap-1 text-xs">
          <input type="checkbox" checked={cam} disabled={pending} onChange={(e) => { setCam(e.target.checked); save(r, e.target.checked); }} className="accent-clay" /> Cameras
        </label>
      )}
      {err && <span className="text-xs text-error">{err}</span>}
    </div>
  );
}

export function ActiveToggle({ staffId, active }: { staffId: string; active: boolean }) {
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  return (
    <span className="inline-flex items-center gap-2">
      <button type="button" disabled={pending} onClick={() => start(async () => { const r = await setStaffActive(staffId, !active); setErr(r.error ?? null); })} className="text-xs font-semibold underline underline-offset-2">
        {active ? "Switch off" : "Switch on"}
      </button>
      {err && <span className="text-xs text-error">{err}</span>}
    </span>
  );
}

export function AddStaff({ outlets }: { outlets: Outlet[] }) {
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const f = "h-10 rounded-lg border border-line bg-paper px-3 text-sm";
  return (
    <form
      action={(fd) => start(async () => { const r = await addStaff(fd); setMsg(r.error ?? "Added. They can sign in now."); })}
      className="grid gap-2 sm:grid-cols-3"
    >
      <input name="name" placeholder="Full name" className={f} required />
      <input name="username" placeholder="Username for sign-in" className={f} required autoComplete="off" />
      <input name="phone" placeholder="Mobile (optional)" inputMode="numeric" className={f} />
      <input name="password" type="password" placeholder="Their password (8+ characters)" className={f} required autoComplete="new-password" />
      <select name="outlet" className={f} defaultValue={outlets[0]?.id}>
        {outlets.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
      </select>
      <select name="role" className={`${f} capitalize`} defaultValue="kitchen">
        <option value="manager">Manager</option>
        <option value="kitchen">Kitchen</option>
        <option value="rider">Rider / purchase</option>
      </select>
      <button disabled={pending} className="h-10 rounded-lg bg-ink text-sm font-semibold text-reversed disabled:opacity-50 sm:col-span-3">{pending ? "Adding…" : "Add person"}</button>
      {msg && <p className={`text-sm font-semibold sm:col-span-3 ${msg.startsWith("Added") ? "text-hill" : "text-error"}`}>{msg}</p>}
    </form>
  );
}

export type { Person, Outlet };
