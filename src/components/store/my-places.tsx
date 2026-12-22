"use client";

import { useState, useTransition } from "react";
import { labelMyPlace, removeMyPlace } from "@/lib/customers/guest-actions";
import { PinMap } from "./pin-map";

type Place = { id: string; label: string | null; propertyName: string | null; room: string | null; lat: number | null; lng: number | null };

const LABELS = ["Home", "Hotel", "Work"];

export function MyPlaces({ places }: { places: Place[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (places.length === 0) return <p className="rounded-2xl bg-surface p-5 text-center text-sm text-muted">Places you order to are saved here for next time.</p>;
  return (
    <div className="flex flex-col gap-2">
      {places.map((p) => (
        <article key={p.id} className="rounded-2xl bg-surface p-4">
          <div className="flex items-start justify-between gap-3">
            <button type="button" onClick={() => setOpen(open === p.id ? null : p.id)} className="min-w-0 flex-1 text-left">
              {p.label && <span className="mr-2 rounded-full bg-acid/50 px-2 py-0.5 text-[11px] font-bold uppercase">{p.label}</span>}
              <span className="font-semibold">{p.propertyName}</span>
              <span className="block truncate text-[13px] text-muted">{[p.room, p.lat != null ? "📍 pinned" : "no pin yet"].filter(Boolean).join(" · ")}</span>
            </button>
            <button type="button" disabled={pending} onClick={() => start(async () => { await removeMyPlace(p.id); })} className="text-sm font-semibold text-muted underline-offset-2 hover:underline">
              Remove
            </button>
          </div>
          {open === p.id && (
            <div className="mt-3 flex flex-col gap-2">
              <div className="flex flex-wrap gap-1.5">
                {LABELS.map((l) => (
                  <button key={l} type="button" disabled={pending} aria-pressed={p.label === l} onClick={() => start(async () => { await labelMyPlace(p.id, p.label === l ? "" : l); })} className={`h-8 rounded-full px-3 text-xs font-semibold ${p.label === l ? "bg-ink text-reversed" : "border border-line"}`}>
                    {l}
                  </button>
                ))}
              </div>
              {p.lat != null && p.lng != null && <PinMap lat={p.lat} lng={p.lng} height={140} />}
            </div>
          )}
        </article>
      ))}
    </div>
  );
}
