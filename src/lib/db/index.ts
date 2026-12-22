import postgres from "postgres";
import { defaultOutlet, isOutlet, OUTLET_COOKIE, outletForHost, schemaOf, storedOutlet } from "@/lib/outlet-core";

// One connection pool per outlet per server process, created on first use so
// builds and pages that never touch the DB don't need DATABASE_URL.
// Server-only. See lib/outlet-core.ts for how the outlet is chosen.
type Sql = ReturnType<typeof postgres>;
declare global {
  var __abPools: Map<string, Sql> | undefined;
}

function create(schema: string): Sql {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  return postgres(url, {
    max: schema === "public" ? 10 : 6,
    idle_timeout: 30,
    prepare: true,
    // The outlet's own tables first; shared ones (staff, outlets) from public.
    connection: { search_path: schema === "public" ? "public" : `${schema},public` },
    // bigint (money in paise, counts) → JS number. Safe: paise values are far below 2^53.
    types: { bigint: { to: 20, from: [20], serialize: (x: number | bigint | string) => String(x), parse: (x: string) => Number(x) } },
  });
}

/** The database as one outlet sees it. */
export function dbFor(outlet: string): Sql {
  const schema = schemaOf(isOutlet(outlet) ? outlet : defaultOutlet());
  globalThis.__abPools ??= new Map();
  let pool = globalThis.__abPools.get(schema);
  if (!pool) {
    pool = create(schema);
    globalThis.__abPools.set(schema, pool);
  }
  return pool;
}

/**
 * The outlet of the request being served. Reads the request's cookie and Host
 * header synchronously (Next 15 still allows it), so the hundreds of existing
 * `db()` calls need no change. Outside a request (scripts, build) it is the
 * default outlet.
 */
export function requestOutlet(): string {
  const stored = storedOutlet();
  if (stored) return stored;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { headers, cookies } = require("next/headers") as typeof import("next/headers");
    const jar = cookies() as unknown as { get(n: string): { value: string } | undefined };
    const picked = jar.get(OUTLET_COOKIE)?.value;
    if (isOutlet(picked)) return picked;
    const h = headers() as unknown as { get(n: string): string | null };
    return outletForHost(h.get("x-forwarded-host") ?? h.get("host")) ?? defaultOutlet();
  } catch {
    return defaultOutlet();
  }
}

export function db(): Sql {
  return dbFor(requestOutlet());
}

/** Shared tables (staff, outlets, rights) — always in public. */
export function dbShared(): Sql {
  return dbFor("abu");
}
