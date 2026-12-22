// Applies db/migrations/*.sql in name order, once each, each in its own
// transaction — first for Abu (schema public), then for every other outlet
// listed in public.outlets (each in its own schema, made on first run).
// Usage: npm run db:migrate   (needs DATABASE_URL)
//
// Outlet schemas share staff logins with public: after migrating, their own
// staff_users and sessions tables are replaced by views of public's. A future
// migration that changes the staff tables must therefore name them
// `public.staff_users` / `public.sessions` (it runs once per schema).
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import postgres from "postgres";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");
const dir = join(process.cwd(), "db", "migrations");
const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
const SHARED = ["staff_users", "sessions"];

async function migrate(schema: string) {
  const sql = postgres(url!, { max: 1, onnotice: () => {}, connection: { search_path: schema === "public" ? "public" : `${schema},public` } });
  try {
    if (schema !== "public") await sql.unsafe(`create schema if not exists ${schema}`);
    await sql`create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())`;
    const done = new Set((await sql<{ name: string }[]>`select name from schema_migrations`).map((r) => r.name));
    let applied = 0;
    for (const file of files) {
      if (done.has(file)) continue;
      const body = readFileSync(join(dir, file), "utf8");
      await sql.begin(async (tx) => {
        await tx.unsafe(body);
        await tx`insert into schema_migrations (name) values (${file})`;
      });
      applied += 1;
      console.log(`[${schema}] applied ${file}`);
    }
    if (schema !== "public") {
      // Shared logins: swap this schema's own staff tables for views of public's.
      for (const t of SHARED) {
        const [kind] = await sql<{ type: string }[]>`
          select table_type as type from information_schema.tables where table_schema = ${schema} and table_name = ${t}`;
        if (kind?.type === "BASE TABLE") await sql.unsafe(`drop table ${schema}.${t} cascade`);
        await sql.unsafe(`drop view if exists ${schema}.${t}`);
        await sql.unsafe(`create view ${schema}.${t} as select * from public.${t}`);
      }
    }
    console.log(`[${schema}] migrations up to date (${files.length} on disk, ${done.size + applied} applied)`);
  } finally {
    await sql.end();
  }
}

async function main() {
  await migrate("public");
  const admin = postgres(url!, { max: 1, onnotice: () => {} });
  const outlets = await admin<{ id: string }[]>`select id from public.outlets where id <> 'abu' and active order by sort_order`;
  await admin.end();
  for (const o of outlets) await migrate(o.id);
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
