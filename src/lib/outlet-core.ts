import { AsyncLocalStorage } from "node:async_hooks";

/**
 * Which kitchen (outlet) a piece of work belongs to.
 *
 * One app and one Postgres serve every outlet. Each outlet's data lives in its
 * own schema with the same tables: Abu & Beyond in `public` (where it always
 * was, so the live data never moves), Pushkar & Beyond in `pushkar`. Every
 * query runs with that schema first on its search_path, which is why no query
 * in the app names an outlet: an order written for Pushkar cannot land in
 * Abu's tables. Staff logins are shared (public.staff_users; the outlet
 * schemas see them through views), and a person's rights are per outlet.
 *
 * The outlet comes from, in order:
 *   1. work started for an outlet in code (`runForOutlet`, e.g. the WhatsApp sweep),
 *   2. the `ab_outlet` cookie a staff member sets with the admin switcher,
 *   3. the site's domain (OUTLET_HOSTS),
 *   4. DEFAULT_OUTLET, else "abu".
 *
 * Plain module: no Next imports, so scripts and tests can use it.
 */

export const OUTLET_COOKIE = "ab_outlet";
export const HOME_OUTLET = "abu";

const store = new AsyncLocalStorage<string>();

/** Outlet ids this server knows: OUTLET_IDS="abu,pushkar". Unset = Abu only. */
export function outletIds(): string[] {
  const ids = (process.env.OUTLET_IDS ?? HOME_OUTLET).split(",").map((s) => s.trim()).filter((s) => /^[a-z][a-z0-9_]{1,30}$/.test(s));
  return ids.includes(HOME_OUTLET) ? ids : [HOME_OUTLET, ...ids];
}

export const isOutlet = (id: string | null | undefined): id is string => !!id && outletIds().includes(id);

/** Abu's data stays in `public`; every other outlet's schema is named after it. */
export const schemaOf = (id: string) => (id === HOME_OUTLET ? "public" : id);

/** OUTLET_HOSTS="pushkar=pushkarandbeyond.in|www.pushkarandbeyond.in|pb.flowconnect.sbs;abu=abuandbeyond.in" */
export function outletForHost(host: string | null | undefined): string | null {
  const h = (host ?? "").toLowerCase().replace(/:\d+$/, "");
  if (!h) return null;
  for (const part of (process.env.OUTLET_HOSTS ?? "").split(";")) {
    const [id, hosts] = part.split("=");
    if (id && hosts && hosts.split("|").map((x) => x.trim().toLowerCase()).includes(h) && isOutlet(id.trim())) return id.trim();
  }
  return null;
}

export function defaultOutlet(): string {
  const d = process.env.DEFAULT_OUTLET;
  return isOutlet(d) ? d : HOME_OUTLET;
}

export function storedOutlet(): string | undefined {
  return store.getStore();
}

/** Runs `fn` with every query inside it going to `outlet`'s data. */
export function runForOutlet<T>(outlet: string, fn: () => T): T {
  if (!isOutlet(outlet)) throw new Error(`Unknown outlet ${outlet}`);
  return store.run(outlet, fn);
}
