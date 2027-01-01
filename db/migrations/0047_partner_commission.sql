-- Commission for B2B partners: a percentage of the full order total (GST and
-- delivery included) on every order from the partner — guest QR orders and
-- orders on the partner's account alike. Paid to the partner separately, once
-- a month; a payout is also a spend entry, so Accounts shows the money going out.
alter table properties add column if not exists commission_pct numeric(5,2) not null default 0;
do $$ begin
  alter table properties add constraint properties_commission_pct_check check (commission_pct >= 0 and commission_pct <= 50);
exception when duplicate_object then null; end $$;

insert into expense_categories (id, name, sort_order) values ('commission', 'Partner commission', 10)
on conflict (id) do nothing;

create table if not exists partner_commission_payouts (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references properties (id),
  month date not null,               -- first day of the month (India time)
  rate_pct numeric(5,2) not null,    -- the rate the payout was worked out at
  order_count int not null,
  order_paise bigint not null,
  amount_paise bigint not null,
  paid_on date not null,
  paid_from text not null,
  reference text,
  expense_id uuid references expenses (id) on delete set null,
  created_by uuid references staff_users (id),
  created_at timestamptz not null default now(),
  unique (property_id, month)
);
