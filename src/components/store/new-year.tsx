"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { festivalPhase, NY_YEAR, untilMidnight, type FestivalPhase } from "@/lib/festival";

const pad = (n: number) => String(n).padStart(2, "0");

/** Ticks every second while mounted; null until the browser's clock is read, so server and client agree. */
function useNow() {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return now;
}

/** The thin bar across the top of the menu: time left to New Year, then Happy New Year. */
export function NewYearBar({ initial }: { initial: FestivalPhase }) {
  const now = useNow();
  const phase = now === null ? initial : festivalPhase(now);
  if (!phase) return null;
  const t = untilMidnight(now ?? 0);
  return (
    <div role="status" aria-live="off" className="sticky top-0 z-30 flex items-center justify-center gap-2 bg-ink px-4 py-2 text-[13px] font-semibold text-reversed">
      <Sparkle />
      {phase === "countdown" ? (
        <span>
          New Year in{" "}
          <span className="font-display text-[16px] tracking-wide text-acid tabular-nums">
            {now === null ? "—" : `${t.d > 0 ? `${t.d}d ` : ""}${pad(t.h)}h ${pad(t.m)}m ${pad(t.s)}s`}
          </span>
        </span>
      ) : (
        <span className="font-display text-[16px] uppercase tracking-wide text-acid">Happy New Year {NY_YEAR}!</span>
      )}
      <Sparkle />
    </div>
  );
}

let shownThisLoad = false;

/**
 * The festival welcome, shown in place of the usual welcome card while New
 * Year is on: fireworks, a live countdown (or Happy New Year after midnight),
 * and one tap to the menu. Once per visit.
 */
export function NewYearPopup({ initial, brand }: { initial: FestivalPhase; brand: { name: string; logoDir: string } }) {
  const now = useNow();
  const [open, setOpen] = useState(() => !shownThisLoad && initial !== null);
  useEffect(() => {
    shownThisLoad = true;
  }, []);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  const phase = now === null ? initial : festivalPhase(now);
  if (!open || !phase) return null;
  const t = untilMidnight(now ?? 0);

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="ny-title" className="fixed inset-0 z-50 flex items-end justify-center overflow-hidden bg-[#10161C]/95 p-3 sm:items-center">
      <Fireworks />
      <div className="ny-pop relative w-full max-w-sm rounded-[26px] bg-paper p-6 text-center text-ink shadow-2xl">
        <Image src={`${brand.logoDir}/patch-primary-tilted.png`} alt={brand.name} width={120} height={90} className="mx-auto -mt-16 drop-shadow-lg" priority />
        <p className="mt-3 text-[11px] font-bold uppercase tracking-[0.18em] text-clay">{phase === "countdown" ? "The countdown is on" : `Welcome ${NY_YEAR}`}</p>
        <h2 id="ny-title" className="mt-1 font-display text-[40px] uppercase leading-[0.92]">
          {phase === "countdown" ? (
            <>Ring in {NY_YEAR}<br /><span className="text-clay">with a bang.</span></>
          ) : (
            <>Happy New Year<br /><span className="text-clay">{NY_YEAR}!</span></>
          )}
        </h2>
        {phase === "countdown" && (
          <div className="mt-4 grid grid-cols-4 gap-2" aria-label="Time to New Year">
            {[
              [t.d, "days"],
              [t.h, "hours"],
              [t.m, "min"],
              [t.s, "sec"],
            ].map(([v, l]) => (
              <div key={l} className="rounded-xl bg-ink py-2 text-reversed">
                <div className="font-display text-[28px] leading-none text-acid tabular-nums">{now === null ? "--" : pad(v as number)}</div>
                <div className="mt-1 text-[10px] font-bold uppercase tracking-wide opacity-80">{l}</div>
              </div>
            ))}
          </div>
        )}
        <p className="mt-4 text-[15px] leading-snug text-muted">
          {phase === "countdown"
            ? `Party at yours, food from ${brand.name}. Order your New Year's Eve feast now.`
            : `Thank you for a delicious year. Here's to more good food in ${NY_YEAR}.`}
        </p>
        <button type="button" autoFocus onClick={() => setOpen(false)} className="mt-5 h-14 w-full rounded-2xl bg-clay text-[17px] font-bold text-ink">
          {phase === "countdown" ? "Order the feast" : "Let's eat"}
        </button>
      </div>
    </div>
  );
}

const COLORS = ["#FFD400", "#FF4D14", "#F3EFE6", "#2F6B57", "#FFD400"];
const BURSTS = [
  { x: "18%", y: "22%", d: 0 },
  { x: "78%", y: "16%", d: 0.6 },
  { x: "50%", y: "10%", d: 1.2 },
  { x: "30%", y: "40%", d: 1.8 },
  { x: "84%", y: "42%", d: 2.4 },
];

/** CSS fireworks: bursts of sparks that fly out and fade, on a loop. Still under reduced motion. */
function Fireworks() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0">
      {BURSTS.map((b, i) => (
        <div key={i} className="absolute" style={{ left: b.x, top: b.y }}>
          {Array.from({ length: 14 }, (_, k) => (
            <span
              key={k}
              className="ny-spark absolute block h-1.5 w-1.5 rounded-full"
              style={{
                background: COLORS[(i + k) % COLORS.length],
                ["--a" as string]: `${(360 / 14) * k}deg`,
                animationDelay: `${b.d}s`,
              }}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

function Sparkle() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true" className="flex-none text-acid">
      <path d="M12 2l2.2 7.8L22 12l-7.8 2.2L12 22l-2.2-7.8L2 12l7.8-2.2z" fill="currentColor" />
    </svg>
  );
}
