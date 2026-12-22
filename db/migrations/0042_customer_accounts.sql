-- Customer accounts: one tidy record per guest, their saved places, a standing
-- offer, and pay later for the few the owner trusts.

-- 1. Names in Title Case, single spaces ("ashu  sharma" -> "Ashu Sharma").
update customers
set name = initcap(btrim(regexp_replace(name, '\s+', ' ', 'g')))
where name is not null and name <> initcap(btrim(regexp_replace(name, '\s+', ' ', 'g')));

-- 2. One way to write a phone: +91 and ten digits. Records that turn out to be
--    the same number are merged into the oldest one.
create or replace function merge_customer(src uuid, dst uuid) returns void language plpgsql as $$
begin
  if src = dst then return; end if;
  update orders set customer_id = dst where customer_id = src;
  update reviews set customer_id = dst where customer_id = src;
  update coupon_redemptions set customer_id = dst where customer_id = src;
  update whatsapp_messages set customer_id = dst where customer_id = src;
  update customers d set
    tags = (select coalesce(array_agg(distinct t), '{}') from unnest(d.tags || s.tags) t),
    notes = nullif(concat_ws(E'\n', d.notes, s.notes, 'Merged from ' || s.phone || coalesce(' (' || s.name || ')', '')), ''),
    whatsapp_opt_in = d.whatsapp_opt_in or s.whatsapp_opt_in
  from customers s where d.id = dst and s.id = src;
  delete from customers where id = src;
end $$;

do $$
declare r record; keep uuid;
begin
  for r in
    select id, phone, '+91' || right(regexp_replace(phone, '\D', '', 'g'), 10) as norm
    from customers
    where regexp_replace(phone, '\D', '', 'g') ~ '^(91|0)?[6-9]\d{9}$'
      and phone <> '+91' || right(regexp_replace(phone, '\D', '', 'g'), 10)
    order by created_at
  loop
    select id into keep from customers where phone = r.norm;
    if keep is null then
      update customers set phone = r.norm where id = r.id;
    else
      perform merge_customer(r.id, keep);
    end if;
  end loop;
end $$;

-- 3. A standing offer and pay later, set by the owner per customer.
alter table customers
  add column if not exists offer_kind text check (offer_kind in ('percent', 'free_item')),
  add column if not exists offer_percent int check (offer_percent between 1 and 50),
  add column if not exists offer_item_id uuid references menu_items (id) on delete set null,
  add column if not exists pay_later boolean not null default false,
  add column if not exists credit_limit_paise bigint not null default 250000 check (credit_limit_paise >= 0),
  add column if not exists updated_at timestamptz not null default now();

-- 4. Saved places. Every delivery remembers where it went; the guest picks
--    one next time instead of typing it again.
create table if not exists customer_addresses (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references customers (id) on delete cascade,
  label text,
  stay_type stay_type not null,
  property_name text,
  room_or_landmark text,
  stay_id uuid references stays (id) on delete set null,
  lat double precision,
  lng double precision,
  accuracy_m integer,
  uses int not null default 1,
  last_used_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create unique index if not exists customer_addresses_place_idx
  on customer_addresses (customer_id, lower(coalesce(property_name, '')), lower(coalesce(room_or_landmark, '')));

-- Seed from past deliveries so returning guests see their places at once.
insert into customer_addresses (customer_id, stay_type, property_name, room_or_landmark, stay_id, lat, lng, accuracy_m, uses, last_used_at, created_at)
select distinct on (o.customer_id, lower(coalesce(o.property_name, '')), lower(coalesce(o.room_or_landmark, '')))
  o.customer_id, o.stay_type, o.property_name, o.room_or_landmark, o.stay_id, o.lat, o.lng, o.location_accuracy_m,
  count(*) over (partition by o.customer_id, lower(coalesce(o.property_name, '')), lower(coalesce(o.room_or_landmark, ''))),
  o.created_at, o.created_at
from orders o
where o.stay_type <> 'other' and coalesce(o.property_name, '') <> '' and o.status not in ('pending_payment', 'payment_failed', 'cancelled')
  and not o.is_demo
order by o.customer_id, lower(coalesce(o.property_name, '')), lower(coalesce(o.room_or_landmark, '')), o.created_at desc
on conflict do nothing;

-- 5. Pay later orders: confirmed and cooked now, paid when the guest clears
--    their dues. collected_at marks the moment that money arrived.
alter table orders drop constraint if exists orders_payment_mode_check;
alter table orders add constraint orders_payment_mode_check check (payment_mode in ('online', 'on_delivery', 'credit', 'pay_later'));
create index if not exists orders_pay_later_open_idx on orders (customer_id) where payment_mode = 'pay_later' and collected_at is null;

-- 6. A guest clearing their dues online. Separate from payment_attempts,
--    which belong to one order each.
create table if not exists dues_payments (
  txnid text primary key,
  customer_id uuid not null references customers (id),
  amount_paise bigint not null check (amount_paise > 0),
  env text,
  status text not null default 'pending' check (status in ('pending', 'paid', 'failed')),
  gateway_payment_id text,
  paid_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists dues_payments_customer_idx on dues_payments (customer_id, created_at desc);
