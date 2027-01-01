"use client";

import { useMemo, useState, useTransition } from "react";
import { deleteStay } from "@/lib/admin/stays";
import { setNoMarketing } from "@/lib/admin/stay-outreach";
import { tenDigits } from "@/lib/customers/offer";
import { StayCampaign, openWhatsApp } from "./stay-campaign";

export type StayRow = {
  id: string;
  name: string;
  zone: string | null;
  km: number | null;
  lat: number | null;
  lng: number | null;
  phone: string | null;
  address: string | null;
  note: string | null;
  partner: boolean;
  /** Typed in by a guest at checkout rather than imported — worth a look. */
  fromGuest?: boolean;
  /** Asked not to be sent marketing messages. */
  noMarketing?: boolean;
  lastContacted?: string | Date | null;
  lastCampaign?: string | null;
};

const shortDate = (d: string | Date) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
const RECENT_MS = 7 * 24 * 3600 * 1000;
/** A stay we can WhatsApp: a mobile number (landlines can't take WhatsApp) and no "don't contact". */
const mobileOf = (s: StayRow) => (s.noMarketing ? "" : tenDigits(s.phone));

/** One decimal, always. Crow-flies distance to the metre is false precision. */
const km = (n: number | null) => (n == null ? null : `${n.toFixed(1)} km`);

const dirUrl = (s: StayRow) =>
  `https://www.google.com/maps/dir/?api=1&travelmode=two-wheeler&destination=${encodeURIComponent(
    s.lat != null && s.lng != null
      ? `${s.lat},${s.lng}`
      : `${s.name}, Mount Abu, Rajasthan`,
  )}`;

/** Fold accents and punctuation so "Hotel Hilltone" matches "hilltone". */
const fold = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/**
 * A rider on a bike, one hand, bad light. Type three letters of the hotel name,
 * get the distance and a Directions button. No map tiles, no pinch-zoom.
 */
function StayDeleteBtn({ id, name }: { id: string; name: string }) {
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  return (
    <span>
      {err && <span className="block text-xs text-error">{err}</span>}
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          if (!confirm(`Delete "${name}" from the stay directory?`)) return;
          start(async () => {
            try { await deleteStay(id); setErr(null); }
            catch (e) { setErr(e instanceof Error ? e.message : "Could not delete"); }
          });
        }}
        className="h-8 rounded-lg px-2.5 text-xs font-semibold text-error/70 hover:bg-error/10 transition-colors disabled:opacity-50"
      >
        {pending ? "…" : "Delete"}
      </button>
    </span>
  );
}

export function StayFinder({ stays, canDelete, campaigns }: { stays: StayRow[]; canDelete?: boolean; campaigns?: boolean }) {
  const [q, setQ] = useState("");
  const [zone, setZone] = useState<string | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [onlyWa, setOnlyWa] = useState(false);
  const [hideRecent, setHideRecent] = useState(false);
  const [sending, setSending] = useState(false);

  const index = useMemo(
    () =>
      stays.map((s) => ({
        s,
        hay: fold(`${s.name} ${s.zone ?? ""} ${s.address ?? ""}`),
      })),
    [stays],
  );
  const zones = useMemo(
    () =>
      [
        ...new Set(stays.map((s) => s.zone).filter((z): z is string => !!z)),
      ].sort(),
    [stays],
  );

  const matching = useMemo(() => {
    const terms = fold(q).split(" ").filter(Boolean);
    const now = Date.now();
    return index
      .filter(
        ({ s, hay }) =>
          (!zone || s.zone === zone) && terms.every((t) => hay.includes(t)) &&
          (!onlyWa || !!mobileOf(s)) &&
          (!hideRecent || !s.lastContacted || now - new Date(s.lastContacted).getTime() > RECENT_MS),
      )
      .map(({ s }) => s)
      .sort((a, b) => (a.km ?? 99) - (b.km ?? 99));
  }, [index, q, zone, onlyWa, hideRecent]);
  const results = matching.slice(0, 60);
  const reachable = matching.filter((s) => mobileOf(s));
  const toggle = (id: string) => setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const chosen = stays.filter((s) => picked.has(s.id) && mobileOf(s));

  function downloadCsv() {
    const rows = [["Name", "WhatsApp", "Zone", "Address"], ...chosen.map((s) => [s.name, "+91" + mobileOf(s), s.zone ?? "", s.address ?? ""])];
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "stays-whatsapp.csv";
    a.click();
  }

  return (
    <div className="flex flex-col gap-3">
      {/* Sticky, because the list runs to a few hundred rows and the rider is
          scrolling one-handed. */}
      <div className="sticky top-0 z-10 -mx-4 flex flex-col gap-2 bg-paper px-4 pb-2 pt-1">
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Hotel, villa or landmark"
          autoComplete="off"
          enterKeyHint="search"
          className="h-12 w-full rounded-2xl border-[1.5px] border-line bg-surface px-4 text-[17px] outline-none focus:border-ink"
        />
        {zones.length > 1 && (
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <button
              type="button"
              onClick={() => setZone(null)}
              className={`h-9 flex-none rounded-full px-3.5 text-[13px] font-semibold ${zone === null ? "bg-ink text-reversed" : "bg-surface"}`}
            >
              All
            </button>
            {zones.map((z) => (
              <button
                key={z}
                type="button"
                onClick={() => setZone(z === zone ? null : z)}
                className={`h-9 flex-none rounded-full px-3.5 text-[13px] font-semibold ${z === zone ? "bg-ink text-reversed" : "bg-surface"}`}
              >
                {z}
              </button>
            ))}
          </div>
        )}
        {campaigns && (
          <div className="flex flex-wrap items-center gap-2 text-[13px]">
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={onlyWa} onChange={(e) => setOnlyWa(e.target.checked)} className="accent-clay" /> Has WhatsApp</label>
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={hideRecent} onChange={(e) => setHideRecent(e.target.checked)} className="accent-clay" /> Not messaged this week</label>
            <button type="button" onClick={() => setPicked(new Set(reachable.map((s) => s.id)))} className="h-8 rounded-lg bg-surface px-2.5 font-semibold">
              Select all {reachable.length} with WhatsApp
            </button>
            {picked.size > 0 && <button type="button" onClick={() => setPicked(new Set())} className="h-8 px-1 font-semibold text-muted underline">Clear</button>}
          </div>
        )}
        {campaigns && chosen.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-ink px-3 py-2 text-reversed">
            <span className="text-sm font-semibold">{chosen.length} selected</span>
            <span className="flex gap-2">
              <button type="button" onClick={downloadCsv} className="h-9 rounded-lg border border-reversed/40 px-3 text-[13px] font-semibold">Download list</button>
              <button type="button" onClick={() => setSending(true)} className="h-9 rounded-lg bg-clay px-3 text-[13px] font-bold text-ink">Send WhatsApp campaign</button>
            </span>
          </div>
        )}
      </div>
      {sending && <StayCampaign stays={chosen.map((s) => ({ id: s.id, name: s.name, mobile: mobileOf(s) }))} onClose={() => { setSending(false); setPicked(new Set()); }} />}

      {results.length === 0 ? (
        <p className="rounded-2xl bg-surface p-6 text-center text-muted">
          {q
            ? `Nothing matching "${q}". Try a shorter spelling, or ring the kitchen.`
            : "No stays loaded yet."}
        </p>
      ) : (
        results.map((s) => (
          <article
            key={s.id}
            className="flex items-center gap-3 rounded-2xl bg-surface p-3.5"
          >
            {campaigns && (
              <input
                type="checkbox"
                aria-label={`Select ${s.name}`}
                checked={picked.has(s.id)}
                disabled={!mobileOf(s)}
                onChange={() => toggle(s.id)}
                className="h-5 w-5 flex-none accent-clay disabled:opacity-30"
              />
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-[16px] font-bold leading-tight">
                {s.name}
                {s.partner && (
                  <span className="ml-1.5 align-middle rounded-full bg-acid px-1.5 py-0.5 text-[10px] font-bold uppercase text-ink">
                    QR
                  </span>
                )}
                {s.fromGuest && (
                  <span className="ml-1.5 align-middle rounded-full border border-current px-1.5 py-0.5 text-[10px] font-bold uppercase text-muted" title="Typed in by a guest at checkout. Check the spelling; delete it if it isn't a real place.">
                    From a guest{s.lat == null ? " · no pin" : ""}
                  </span>
                )}
              </p>
              <p className="mt-0.5 truncate text-[13px] text-muted">
                {[s.zone, km(s.km), s.address].filter(Boolean).join(" · ")}
              </p>
              {campaigns && (s.lastContacted || s.noMarketing) && (
                <p className="mt-1 flex flex-wrap gap-1.5 text-[11px] font-semibold">
                  {s.lastContacted && <span className="rounded-full bg-hill/10 px-2 py-0.5 text-hill">Messaged {shortDate(s.lastContacted)}{s.lastCampaign ? ` · ${s.lastCampaign}` : ""}</span>}
                  {s.noMarketing && <span className="rounded-full bg-error/10 px-2 py-0.5 text-error">Don&apos;t contact</span>}
                </p>
              )}
              {s.note && (
                <p className="mt-1 text-[13px] font-medium text-hill">
                  {s.note}
                </p>
              )}
            </div>
            {s.phone && (
              <a
                href={`tel:${s.phone}`}
                aria-label={`Call ${s.name}`}
                className="flex h-11 w-11 flex-none items-center justify-center rounded-xl bg-paper"
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2Z" />
                </svg>
              </a>
            )}
            {campaigns && mobileOf(s) && (
              <button
                type="button"
                onClick={() => openWhatsApp(mobileOf(s), `Namaste ${s.name}! `)}
                aria-label={`WhatsApp ${s.name}`}
                className="flex h-11 w-11 flex-none items-center justify-center rounded-xl bg-[#1F7A4D] text-white"
              >
                <WaIcon />
              </button>
            )}
            <a
              href={dirUrl(s)}
              target="_blank"
              rel="noreferrer"
              className="h-11 flex-none rounded-xl bg-ink px-3.5 text-[13px] font-bold leading-[2.75rem] text-reversed"
            >
              Go
            </a>
            {campaigns && s.phone && <NoContactBtn id={s.id} off={!!s.noMarketing} />}
            {canDelete && <StayDeleteBtn id={s.id} name={s.name} />}
          </article>
        ))
      )}
      {results.length === 60 && (
        <p className="text-center text-[13px] text-muted">
          Showing the 60 nearest. Type more to narrow it.
        </p>
      )}
    </div>
  );
}

function WaIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 21l1.7-5.1A8.5 8.5 0 1 1 8.1 19.3L3 21z" />
      <path d="M9 9.5c0 3 2.5 5.5 5.5 5.5l1.3-1.3-2-1-1 .8a4 4 0 0 1-2.3-2.3l.8-1-1-2L9 9.5z" />
    </svg>
  );
}

/** For a hotel that asked us to stop: it drops out of every campaign. */
function NoContactBtn({ id, off }: { id: string; off: boolean }) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      title={off ? "Allow campaign messages again" : "They asked us not to message them"}
      onClick={() => start(async () => { await setNoMarketing(id, !off); })}
      className="h-8 flex-none rounded-lg px-2 text-[11px] font-semibold text-muted hover:bg-paper disabled:opacity-50"
    >
      {pending ? "…" : off ? "Allow msgs" : "No msgs"}
    </button>
  );
}
