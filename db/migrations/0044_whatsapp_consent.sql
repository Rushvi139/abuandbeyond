-- WhatsApp order messages, before they go live. (0043 is taken by the
-- multi-outlet branch, so this one is 0044 on both.)

-- Folding a duplicate guest into another used to switch WhatsApp messages
-- back on if either record had them on: someone who asked us to stop would be
-- messaged again after a tidy-up. A "no" on either record now stays a "no".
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
    whatsapp_opt_in = d.whatsapp_opt_in and s.whatsapp_opt_in
  from customers s where d.id = dst and s.id = src;
  delete from customers where id = src;
end $$;

-- Who gets messages: 'off' until the owner tests and switches it on in
-- Admin -> WhatsApp. See src/lib/whatsapp/rules.ts.
insert into settings (key, value)
values ('whatsapp_messages', '{"mode": "off", "testNumbers": [], "kinds": ["order_confirmed", "order_delivered"]}'::jsonb)
on conflict (key) do nothing;
