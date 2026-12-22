-- Gives Pushkar & Beyond Abu's veg menu to start from: sections, veg dishes
-- (on the menu now), their choices, veg add-ons, recipes and the ingredients
-- those recipes use, plus the pricing settings. Everything is then Pushkar's
-- own to edit in its admin; Abu is never changed.
-- Only adds what Pushkar does not have yet, so it is safe to run again.
-- Rows go through JSON because each schema has its own enum types.
-- Run:  psql ... -v ON_ERROR_STOP=1 -f scripts/outlets/copy-menu-to-pushkar.sql
begin;

insert into pushkar.pack_kits select (json_populate_record(null::pushkar.pack_kits, row_to_json(x))).* from public.pack_kits x
where id in (select pack_kit_id from public.menu_items where is_veg and active) on conflict do nothing;

insert into pushkar.categories select (json_populate_record(null::pushkar.categories, row_to_json(x))).* from public.categories x
where id in (select category_id from public.menu_items where is_veg and active and archived_at is null)
on conflict do nothing;

insert into pushkar.menu_items select (json_populate_record(null::pushkar.menu_items, row_to_json(x))).* from public.menu_items x
where is_veg and active and archived_at is null and category_id in (select id from pushkar.categories)
on conflict do nothing;

insert into pushkar.option_groups select (json_populate_record(null::pushkar.option_groups, row_to_json(x))).* from public.option_groups x
where menu_item_id in (select id from pushkar.menu_items) on conflict do nothing;
insert into pushkar.options select (json_populate_record(null::pushkar.options, row_to_json(x))).* from public.options x
where option_group_id in (select id from pushkar.option_groups) on conflict do nothing;
-- Half & half choices that name a non-veg pizza make no sense here.
update pushkar.options o set active = false
from public.menu_items m where m.active and not m.is_veg and lower(o.name) = lower(m.name);

insert into pushkar.addons select (json_populate_record(null::pushkar.addons, row_to_json(x))).* from public.addons x where is_veg and active on conflict do nothing;
insert into pushkar.menu_item_addons select (json_populate_record(null::pushkar.menu_item_addons, row_to_json(x))).* from public.menu_item_addons x
where menu_item_id in (select id from pushkar.menu_items) and addon_id in (select id from pushkar.addons)
on conflict do nothing;

insert into pushkar.ingredients select (json_populate_record(null::pushkar.ingredients, row_to_json(x))).* from public.ingredients x
where id in (select ingredient_id from public.recipe_lines where menu_item_id in (select id from pushkar.menu_items))
on conflict do nothing;
insert into pushkar.recipes select (json_populate_record(null::pushkar.recipes, row_to_json(x))).* from public.recipes x where menu_item_id in (select id from pushkar.menu_items) on conflict do nothing;
insert into pushkar.recipe_lines select (json_populate_record(null::pushkar.recipe_lines, row_to_json(x))).* from public.recipe_lines x
where menu_item_id in (select id from pushkar.menu_items) and ingredient_id in (select id from pushkar.ingredients)
on conflict do nothing;

-- Section notes written for a menu that had chicken.
update pushkar.categories set blurb = btrim(replace(replace(blurb,
  'Veg with veg, non-veg with non-veg.', ''), 'The Chicken Dominator is whole only.', ''))
where blurb ~* 'non-veg|chicken';

update pushkar.settings p set value = a.value
from public.settings a
where a.key = p.key and a.key in ('delivery_fee_paise', 'gst_pct', 'cod_enabled', 'free_drink_min_paise',
  'target_gross_margin_pct', 'direct_cost_ceiling_pct', 'kitchen_loading_pct');

select (select count(*) from pushkar.categories) as sections, (select count(*) from pushkar.menu_items) as dishes,
       (select count(*) from pushkar.addons) as addons, (select count(*) from pushkar.recipes) as recipes;
commit;
