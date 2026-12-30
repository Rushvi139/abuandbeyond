// New Year on the website: a countdown before midnight, a celebration after.
// Times are India time. Outside these dates nothing shows.
export const NY_START = Date.parse("2026-12-26T00:00:00+05:30"); // countdown starts
export const NY_MIDNIGHT = Date.parse("2027-01-01T00:00:00+05:30");
export const NY_END = Date.parse("2027-01-02T06:00:00+05:30"); // celebration ends
export const NY_YEAR = 2027;

export type FestivalPhase = "countdown" | "celebrate" | null;

export function festivalPhase(now: number): FestivalPhase {
  if (now < NY_START || now >= NY_END) return null;
  return now < NY_MIDNIGHT ? "countdown" : "celebrate";
}

/** Days, hours, minutes, seconds until New Year (all zero once it has come). */
export function untilMidnight(now: number) {
  const s = Math.max(0, Math.floor((NY_MIDNIGHT - now) / 1000));
  return { d: Math.floor(s / 86400), h: Math.floor((s % 86400) / 3600), m: Math.floor((s % 3600) / 60), s: s % 60 };
}
