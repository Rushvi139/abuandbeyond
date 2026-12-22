-- Short menu descriptions for live dishes that have none.
-- Only fills empty descriptions: anything typed in /admin is left alone.
-- Preview by default; apply with:  psql ... -v apply=1 -f this-file
\set ON_ERROR_STOP on
begin;
create temp table d (slug text primary key, txt text) on commit drop;
insert into d values
  ('aglio-olio',          'Spaghetti tossed in olive oil with golden garlic, chilli flakes and parsley.'),
  ('alfredo-pasta',       'Penne in a rich, creamy white sauce with butter, garlic and parmesan.'),
  ('arrabbiata-pasta',    'Penne in a spicy tomato sauce with garlic, chilli and fresh basil.'),
  ('mix-pink-pasta',      'Penne in a pink sauce: tangy tomato meets creamy white, finished with herbs.'),
  ('pesto-pasta',         'Penne coated in house basil pesto with parmesan and a squeeze of lemon.'),
  ('cheese-garlic-bread', 'Toasted bread with garlic butter, herbs and a thick layer of melted cheese.'),
  ('falafel-hummus-platter-with-fresh-pita', 'Crisp falafel, smooth hummus, salad and pickles with soft, fresh pita.'),
  ('falafel-laffa-roll',  'Crisp falafel, hummus, salad and pickles rolled in soft laffa bread.'),
  ('fries',               'Golden, crispy fries with a sprinkle of salt.'),
  ('lemon-iced-tea',      'Chilled black tea with fresh lemon, lightly sweet, over ice.'),
  ('peach-iced-tea',      'Chilled black tea with sweet peach, over ice.'),
  ('blue-lagoon',         'A bright blue cooler with lemon and mint, fizzy and chilled.'),
  ('oreo-shake',          'A thick cookies-and-cream milkshake blended with crushed Oreo.'),
  ('nutella-shake',       'A thick chocolate-hazelnut milkshake blended with Nutella.');

select m.name, d.txt as "will get" from menu_items m join d on d.slug = m.slug where coalesce(btrim(m.description), '') = '' order by m.name;

\if :{?apply}
update menu_items m set description = d.txt, updated_at = now()
from d where d.slug = m.slug and coalesce(btrim(m.description), '') = '';
\echo 'Applied.'
commit;
\else
\echo 'Preview only. Run again with -v apply=1 to save.'
rollback;
\endif
