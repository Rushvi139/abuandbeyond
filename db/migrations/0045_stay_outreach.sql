-- Reaching out to hotels and homestays from the stay directory: who was
-- messaged, when, by whom and with what, so nobody is sent the same pitch
-- twice in a week; and a "don't contact" flag for anyone who asks us to stop.
alter table stays add column if not exists no_marketing boolean not null default false;

create table if not exists stay_outreach (
  id uuid primary key default gen_random_uuid(),
  stay_id uuid not null references stays (id) on delete cascade,
  staff_id uuid references staff_users (id),
  channel text not null default 'whatsapp' check (channel in ('whatsapp', 'call', 'visit')),
  campaign text,         -- a short name for the message, e.g. "New Year menu"
  message text,
  created_at timestamptz not null default now()
);
create index if not exists stay_outreach_stay_idx on stay_outreach (stay_id, created_at desc);
