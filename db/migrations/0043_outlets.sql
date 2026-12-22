-- Outlets: more than one kitchen on one app. Shared tables, always in public
-- (this file also runs in every outlet schema, so everything here is
-- schema-qualified and idempotent).

create table if not exists public.outlets (
  id text primary key check (id ~ '^[a-z][a-z0-9_]{1,30}$'),
  name text not null,                 -- "Pushkar & Beyond"
  short_name text not null,           -- "Pushkar"
  city text not null,                 -- "Pushkar"
  site_url text,                      -- https://pushkarandbeyond.in
  logo_dir text not null default '/brand',  -- where patch-primary.png etc. live
  veg_only boolean not null default false,  -- refuse non-veg dishes and add-ons
  tagline text,
  sort_order int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

insert into public.outlets (id, name, short_name, city, site_url, logo_dir, veg_only, sort_order)
values ('abu', 'Abu & Beyond', 'Abu', 'Mount Abu', 'https://abuandbeyond.in', '/brand', false, 0)
on conflict (id) do nothing;

-- A person's role at each outlet. The owner (staff_users.role = owner) has
-- every outlet. Anyone else needs a row here for each outlet other than Abu;
-- at Abu, no row means their usual role, as before outlets existed.
create table if not exists public.staff_outlets (
  staff_id uuid not null references public.staff_users (id) on delete cascade,
  outlet_id text not null references public.outlets (id) on delete cascade,
  role text not null check (role in ('owner', 'manager', 'kitchen', 'rider', 'none')),  -- none: no access (only needed at Abu)
  cameras boolean not null default false,
  primary key (staff_id, outlet_id)
);
