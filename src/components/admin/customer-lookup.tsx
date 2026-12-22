"use client";

import { useEffect, useRef, useState } from "react";
import { suggestCustomers, type CustomerHit } from "@/lib/customers/staff-actions";
import { formatINR } from "@/lib/pricing";

/**
 * Name and phone for New Order, with returning guests suggested as you type
 * either one — like a delivery app's saved contacts. Picking a guest fills
 * their name, number and last place; typing over them starts a new guest.
 */
export function CustomerLookup({
  name, phone, phoneHint, inputClass, guest, onName, onPhone, onPick,
}: {
  name: string;
  phone: string;
  phoneHint: string;
  inputClass: string;
  guest: CustomerHit | null;
  onName: (v: string) => void;
  onPhone: (v: string) => void;
  onPick: (g: CustomerHit) => void;
}) {
  const [hits, setHits] = useState<CustomerHit[]>([]);
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const [query, setQuery] = useState("");
  const seq = useRef(0);

  useEffect(() => {
    if (!query || guest) {
      setHits([]);
      return;
    }
    const n = ++seq.current;
    const t = setTimeout(async () => {
      const r = await suggestCustomers(query).catch(() => []);
      if (n === seq.current) {
        setHits(r);
        setHi(0);
      }
    }, 180);
    return () => clearTimeout(t);
  }, [query, guest]);

  function keys(e: React.KeyboardEvent) {
    if (!open || hits.length === 0) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setHi((h) => (h + 1) % hits.length); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => (h - 1 + hits.length) % hits.length); }
    else if (e.key === "Enter") { e.preventDefault(); pick(hits[hi]); }
    else if (e.key === "Escape") setOpen(false);
  }
  function pick(g: CustomerHit) {
    onPick(g);
    setOpen(false);
    setHits([]);
  }

  return (
    <div className="relative">
      <div className="grid grid-cols-2 gap-1.5">
        <input
          value={name}
          onChange={(e) => { onName(e.target.value); setQuery(e.target.value); setOpen(true); }}
          onKeyDown={keys}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 120)}
          placeholder="Guest name"
          aria-autocomplete="list"
          className={inputClass}
        />
        <input
          value={phone}
          onChange={(e) => { const v = e.target.value.replace(/\D/g, "").slice(-10); onPhone(v); setQuery(v); setOpen(true); }}
          onKeyDown={keys}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 120)}
          inputMode="numeric"
          placeholder={phoneHint}
          aria-autocomplete="list"
          className={inputClass}
        />
      </div>
      {open && hits.length > 0 && (
        <ul role="listbox" className="absolute inset-x-0 top-full z-20 mt-1 overflow-hidden rounded-xl border border-line bg-surface shadow-lg">
          {hits.map((g, i) => (
            <li key={g.id} role="option" aria-selected={i === hi}>
              <button
                type="button"
                onMouseDown={(e) => { e.preventDefault(); pick(g); }}
                className={`flex w-full flex-col px-3 py-2 text-left ${i === hi ? "bg-paper" : ""}`}
              >
                <span className="text-[14px] font-semibold">
                  {g.name} <span className="font-normal text-muted">· {g.phone} · {g.orders} order{g.orders === 1 ? "" : "s"}</span>
                </span>
                <span className="truncate text-[12px] text-muted">
                  {[g.places[0] ? `${g.places[0].propertyName}${g.places[0].room ? `, ${g.places[0].room}` : ""}` : null, g.offer || null, g.payLater ? `pay later ${formatINR(g.duesPaise)} due` : null]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {guest && (
        <p className="mt-1 text-[12px] font-semibold text-hill">
          Returning guest · {guest.orders} order{guest.orders === 1 ? "" : "s"}
          {guest.offer && <span className="ml-1 rounded-full bg-acid/50 px-2 text-ink">{guest.offer} — applied when placed</span>}
        </p>
      )}
    </div>
  );
}
