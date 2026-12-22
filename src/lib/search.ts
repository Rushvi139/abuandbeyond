/**
 * Forgiving search for short lists typed into at the counter: dishes, guests,
 * add-ons. It ranks rather than filters strictly, the way a delivery app's
 * search box does:
 *   - "butter chick" finds Butter Chicken (every word a prefix)
 *   - "btr chkn" finds it (letters in order inside a word)
 *   - "butr chiken" finds it (one slip per word of four letters or more)
 *   - "bc" finds it (initials)
 * Case, spaces, accents and punctuation never matter.
 */

export function normalize(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** One edit (insert, delete, swap of neighbours or change) apart, or equal. */
function withinOne(a: string, b: string): boolean {
  if (a === b) return true;
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > 1) return false;
  let i = 0;
  while (i < la && i < lb && a[i] === b[i]) i++;
  if (la === lb) {
    if (a.slice(i + 1) === b.slice(i + 1)) return true;
    return a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2);
  }
  return la > lb ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
}

/** The letters of `q` appear in `w` in order, starting with its first letter. */
function subsequence(q: string, w: string): boolean {
  if (!q || q[0] !== w[0]) return false;
  let j = 0;
  for (const c of w) if (c === q[j]) j++;
  return j === q.length;
}

/** How well one typed word fits one word of the text: 0 means not at all. */
function wordScore(q: string, w: string): number {
  if (w === q) return 10;
  if (w.startsWith(q)) return 8;
  if (q.length >= 4 && withinOne(q, w.slice(0, q.length))) return 6;
  if (q.length >= 4 && withinOne(q, w)) return 6;
  if (q.length >= 2 && subsequence(q, w)) return 5;
  if (q.length >= 3 && w.includes(q)) return 4;
  return 0;
}

/**
 * Score of `text` for the query: 0 means hide it. Every typed word must fit
 * some word of the text; earlier and closer fits score higher.
 */
export function matchScore(query: string, text: string): number {
  const qs = normalize(query).split(" ").filter(Boolean);
  if (!qs.length) return 1;
  const words = normalize(text).split(" ").filter(Boolean);
  if (!words.length) return 0;

  // Initials: "bc" for Butter Chicken, "sfc" for Southern Fried Chicken.
  if (qs.length === 1 && qs[0].length >= 2 && qs[0].length <= 5) {
    const initials = words.map((w) => w[0]).join("");
    if (initials.startsWith(qs[0])) return 7 * qs[0].length + 20;
  }

  let total = 0;
  for (const q of qs) {
    let best = 0;
    for (const [i, w] of words.entries()) {
      const s = wordScore(q, w);
      if (s > best) best = s - Math.min(i, 3) * 0.1;
    }
    if (best <= 0) return 0;
    total += best;
  }
  return total + (normalize(text).startsWith(normalize(query)) ? 5 : 0);
}

/** Ranks items by how well their text fits the query; drops those that don't. */
export function rank<T>(items: T[], query: string, text: (t: T) => string): T[] {
  if (!normalize(query)) return items;
  return items
    .map((item, i) => ({ item, i, s: matchScore(query, text(item)) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map((x) => x.item);
}
