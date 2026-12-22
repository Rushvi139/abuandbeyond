-- ONE-OFF, owner request (17 Nov, again 22 Dec 2026): clear the auto-made
-- inventory so it can be rebuilt from real purchases. The Inventory page stays.
--
-- PREVIEW (default, changes nothing):
--   docker compose exec -T db psql -U abu -d abuandbeyond -f - < scripts/one-off/clear-inventory.sql
-- APPLY (keeps every ingredient that a recipe uses, so dish costs survive):
--   ... psql -v apply=1 ...
-- APPLY AND WIPE RECIPE INGREDIENTS TOO (dish costs go blank until re-entered):
--   ... psql -v apply=1 -v everything=1 ...
--
-- Always clears: every stock count and movement, every purchase-order line,
-- and the link from expenses / bill lines to stock (the money stays).
-- Never touches: expenses, vendor bills, payments, orders, recipes' methods
-- and photos. Take a backup first: docker compose run --rm backup-now

\set ON_ERROR_STOP on
\if :{?apply}
\else
  \set apply 0
\endif
\if :{?everything}
\else
  \set everything 0
\endif

begin;

\echo
\echo '=== What is there now ==='
select
  (select count(*) from ingredients)                                   as ingredients,
  (select count(*) from ingredients i where exists (select 1 from recipe_lines r where r.ingredient_id = i.id)) as used_by_a_recipe,
  (select count(*) from stock_movements)                               as stock_movements,
  (select count(*) from purchase_order_lines)                          as purchase_order_lines,
  (select count(*) from expenses where ingredient_id is not null)      as expenses_linked_to_stock,
  (select count(*) from spend_lines where ingredient_id is not null)   as bill_lines_linked_to_stock;

update expenses set ingredient_id = null, quantity = null where ingredient_id is not null;
update spend_lines set ingredient_id = null where ingredient_id is not null;
delete from purchase_order_lines;
delete from stock_movements;

\if :everything
  delete from recipe_lines;
  delete from ingredients;
\else
  delete from ingredients i where not exists (select 1 from recipe_lines r where r.ingredient_id = i.id);
\endif

\echo
\echo '=== After ==='
select
  (select count(*) from ingredients)       as ingredients_left,
  (select count(*) from recipe_lines)      as recipe_lines_left,
  (select count(*) from stock_movements)   as stock_movements_left;

\if :apply
  commit;
  \echo 'APPLIED.'
\else
  rollback;
  \echo 'PREVIEW ONLY: nothing was changed. Add -v apply=1 to clear.'
\endif
