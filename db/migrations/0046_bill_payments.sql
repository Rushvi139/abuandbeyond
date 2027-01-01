-- Bills sent on WhatsApp can be paid online. A payment covers the guest's
-- pay-later tab ('tab', from My account), everything they owe ('all', from a
-- bill), or one order ('order', from that order's bill).
alter table dues_payments add column if not exists scope text not null default 'tab';
do $$ begin
  alter table dues_payments add constraint dues_payments_scope_check check (scope in ('tab', 'all', 'order'));
exception when duplicate_object then null; end $$;
alter table dues_payments add column if not exists order_id uuid references orders (id);
-- Where to send the guest after PayU: the bill they paid from.
alter table dues_payments add column if not exists return_path text;
