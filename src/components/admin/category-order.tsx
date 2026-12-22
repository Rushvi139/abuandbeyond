"use client";

import { useState, useTransition } from "react";
import { addCategory, moveCategory, removeCategory, renameCategory } from "@/lib/admin/menu-actions";

type Section = { id: string; name: string; count: number };

/**
 * The menu's sections, top to bottom, as guests see them and as the filter
 * chips on the menu and New Order read. Rename in place, move with the
 * arrows, add a new one at the bottom, remove one that has no dishes.
 */
export function CategoryOrder({ categories }: { categories: Section[] }) {
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const run = (fn: () => Promise<{ error?: string } | void>) =>
    start(async () => {
      setErr(null);
      const r = await fn();
      if (r && r.error) setErr(r.error);
    });

  return (
    <div className="flex flex-col gap-3">
      <ol className={`overflow-hidden rounded-2xl bg-surface ${pending ? "opacity-60" : ""}`}>
        {categories.map((c, i) => (
          <SectionRow
            key={c.id}
            section={c}
            index={i}
            last={i === categories.length - 1}
            pending={pending}
            onMove={(d) => run(() => moveCategory(c.id, d))}
            onRename={(name) => run(() => renameCategory(c.id, name))}
            onRemove={() => run(() => removeCategory(c.id))}
          />
        ))}
        {categories.length === 0 && <li className="p-6 text-center text-sm text-muted">No sections yet.</li>}
      </ol>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          const name = newName;
          run(async () => {
            const r = await addCategory(name);
            if (!r.error) setNewName("");
            return r;
          });
        }}
        className="flex flex-wrap gap-2"
      >
        <input
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="New section, e.g. Desserts"
          maxLength={40}
          className="h-10 min-w-48 flex-1 rounded-xl border border-line bg-surface px-3 text-sm"
        />
        <button disabled={pending || newName.trim().length < 2} className="h-10 rounded-xl bg-ink px-4 text-sm font-semibold text-reversed disabled:opacity-40">
          + Add section
        </button>
      </form>
      {err && <p role="alert" className="text-sm font-semibold text-error">{err}</p>}
    </div>
  );
}

function SectionRow({
  section: c, index: i, last, pending, onMove, onRename, onRemove,
}: {
  section: Section; index: number; last: boolean; pending: boolean;
  onMove: (d: "up" | "down") => void; onRename: (name: string) => void; onRemove: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(c.name);
  const btn = "h-9 rounded-lg bg-paper px-3 text-xs font-semibold disabled:opacity-30";
  return (
    <li className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2 last:border-0">
      <span className="w-5 text-sm font-bold text-muted">{i + 1}</span>
      {editing ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onRename(name);
            setEditing(false);
          }}
          className="flex flex-1 gap-2"
        >
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={40} className="h-9 min-w-40 flex-1 rounded-lg border border-line bg-paper px-2 text-sm font-semibold" />
          <button className="h-9 rounded-lg bg-ink px-3 text-xs font-semibold text-reversed">Save</button>
          <button type="button" onClick={() => { setName(c.name); setEditing(false); }} className="h-9 px-2 text-xs text-muted">Cancel</button>
        </form>
      ) : (
        <>
          <span className="flex-1 text-sm font-semibold">{c.name}</span>
          <span className="text-xs text-muted">{c.count} dish{c.count === 1 ? "" : "es"}</span>
          <button type="button" disabled={pending} onClick={() => setEditing(true)} className={btn}>Rename</button>
          {c.count === 0 && (
            <button type="button" disabled={pending} onClick={onRemove} className={`${btn} text-error`}>Remove</button>
          )}
        </>
      )}
      <button type="button" disabled={pending || i === 0} onClick={() => onMove("up")} aria-label={`Move ${c.name} up`}
        className="h-9 w-9 rounded-lg bg-paper text-base font-bold disabled:opacity-30">↑</button>
      <button type="button" disabled={pending || last} onClick={() => onMove("down")} aria-label={`Move ${c.name} down`}
        className="h-9 w-9 rounded-lg bg-paper text-base font-bold disabled:opacity-30">↓</button>
    </li>
  );
}
