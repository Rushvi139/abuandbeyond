-- Expense and bill item lines get a unit of their own, so a line reads
-- "Tomato · 5 kg · ₹24/kg · ₹120" instead of one run-on sentence, and a
-- non-stock line (gas cylinder, 2 boxes of foil) can say what it counted in.
-- Stock lines keep their quantity in the ingredient's base unit (g / ml / pc);
-- this unit is what the line was typed in and is shown in.
alter table spend_lines add column if not exists unit text;
update spend_lines s set unit = case i.unit::text when 'g' then 'kg' when 'ml' then 'L' else 'pc' end
from ingredients i where s.ingredient_id = i.id and s.unit is null;
update spend_lines set unit = 'pc' where unit is null;
alter table spend_lines alter column unit set default 'pc';
