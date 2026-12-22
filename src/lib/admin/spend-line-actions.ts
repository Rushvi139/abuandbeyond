"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { BOOKKEEPERS, assertRole } from "@/lib/auth";
import { db } from "@/lib/db";
import { UNITS, toBase, type Unit } from "@/lib/spend-units";

/**
 * Item lines of an expense or a credit bill, edited one value at a time in the
 * register. The row's total is always the sum of its lines. A line tied to an
 * inventory item moves stock only by a stock_movements row: an edit of the
 * quantity writes the difference, a removed line takes its quantity back out.
 */

type Result = { error?: string };
type Tx = ReturnType<typeof db>;

const LineId = z.string().uuid();

async function retotal(tx: Tx, expenseId: string | null, billId: string | null, staffId: string) {
  if (expenseId) {
    await tx`update expenses set amount_paise = coalesce((select sum(amount_paise) from spend_lines where expense_id = ${expenseId}), amount_paise),
      updated_at = now(), updated_by = ${staffId} where id = ${expenseId}`;
  } else if (billId) {
    await tx`update vendor_bills set amount_paise = coalesce((select sum(amount_paise) from spend_lines where vendor_bill_id = ${billId}), amount_paise) where id = ${billId}`;
  }
}

function refresh() {
  for (const p of ["/admin/accounts/expenses", "/admin/accounts", "/admin/accounts/vendors", "/admin/stock"]) revalidatePath(p);
}

export async function updateSpendLine(lineId: string, field: "name" | "qty" | "unit" | "amount", raw: string): Promise<Result> {
  const staff = await assertRole(BOOKKEEPERS);
  if (!LineId.safeParse(lineId).success) return { error: "Unknown line." };
  const sql = db();
  const [l] = await sql<{ expenseId: string | null; billId: string | null; ingredientId: string | null; baseUnit: string | null; qty: number; unit: string; name: string }[]>`
    select s.expense_id as "expenseId", s.vendor_bill_id as "billId", s.ingredient_id as "ingredientId", i.unit::text as "baseUnit",
      s.quantity::float as qty, s.unit, s.item_name as name
    from spend_lines s left join ingredients i on i.id = s.ingredient_id where s.id = ${lineId}`;
  if (!l) return { error: "That line is gone." };
  const v = raw.trim();

  try {
    await sql.begin(async (t) => {
      const tx = t as unknown as Tx;
      if (field === "name") {
        if (v.length < 2) throw new Error("Give the item a name.");
        await tx`update spend_lines set item_name = ${v.slice(0, 80)} where id = ${lineId}`;
      } else if (field === "amount") {
        const inr = Number(v.replace(/[₹,\s]/g, ""));
        if (!Number.isFinite(inr) || inr < 0 || inr > 1_000_000) throw new Error("Type the amount in rupees.");
        await tx`update spend_lines set amount_paise = ${Math.round(inr * 100)} where id = ${lineId}`;
      } else if (field === "unit") {
        if (l.ingredientId) throw new Error("A stock item keeps its inventory unit.");
        if (!(UNITS as readonly string[]).includes(v)) throw new Error("Pick a unit from the list.");
        await tx`update spend_lines set unit = ${v} where id = ${lineId}`;
      } else {
        const typed = Number(v.replace(/,/g, ""));
        if (!Number.isFinite(typed) || typed <= 0 || typed > 100000) throw new Error("Type a quantity above 0.");
        const base = l.ingredientId && l.baseUnit ? toBase(typed, l.baseUnit) : typed;
        await tx`update spend_lines set quantity = ${base} where id = ${lineId}`;
        const delta = Math.round((base - l.qty) * 1000) / 1000;
        if (l.ingredientId && delta !== 0) {
          await tx`insert into stock_movements (ingredient_id, kind, quantity, note, actor_id)
            values (${l.ingredientId}, 'adjustment', ${delta}, ${`Expense line edited: ${l.name}`.slice(0, 120)}, ${staff.id})`;
        }
      }
      await retotal(tx, l.expenseId, l.billId, staff.id);
    });
  } catch (e) {
    if (e instanceof Error && !("code" in e)) return { error: e.message };
    throw e;
  }
  refresh();
  return {};
}

const NewLine = z.object({
  expenseId: z.string().uuid(),
  name: z.string().trim().min(2, "Give the item a name.").max(80),
  qty: z.coerce.number().positive("Type a quantity above 0.").max(100000),
  unit: z.enum(UNITS),
  amount: z.coerce.number().min(0, "Type the amount in rupees.").max(1_000_000),
});

/**
 * Adds an item line to an expense. A name that matches an inventory item (for
 * Kitchen and Disposables spends) is tied to it and raises its stock.
 */
export async function addSpendLine(input: z.input<typeof NewLine>): Promise<Result> {
  const staff = await assertRole(BOOKKEEPERS);
  const p = NewLine.safeParse(input);
  if (!p.success) return { error: p.error.issues[0].message };
  const d = p.data;
  const sql = db();
  const [e] = await sql<{ hasItems: boolean; lines: number; amount: number; description: string }[]>`
    select c.has_items as "hasItems", (select count(*)::int from spend_lines where expense_id = e.id) as lines, e.amount_paise::bigint as amount, e.description
    from expenses e join expense_categories c on c.id = e.category_id where e.id = ${d.expenseId}`;
  if (!e) return { error: "That expense is gone." };
  const [ing] = e.hasItems
    ? await sql<{ id: string; unit: string }[]>`select id, unit::text from ingredients where lower(name) = lower(${d.name}) and active limit 1`
    : [];
  const base = ing ? toBase(d.qty, ing.unit, d.unit as Unit) : d.qty;
  const amountPaise = Math.round(d.amount * 100);

  await sql.begin(async (t) => {
    const tx = t as unknown as Tx;
    // The first line of an un-itemised expense would wipe its total: carry the
    // old amount over as a line of its own so nothing is lost.
    if (e.lines === 0 && Number(e.amount) > 0) {
      await tx`insert into spend_lines (expense_id, item_name, quantity, unit, amount_paise) values (${d.expenseId}, ${e.description.slice(0, 80)}, 1, 'pc', ${e.amount})`;
    }
    await tx`insert into spend_lines (expense_id, ingredient_id, item_name, quantity, unit, amount_paise)
      values (${d.expenseId}, ${ing?.id ?? null}, ${d.name}, ${base}, ${ing ? displayUnit(ing.unit) : d.unit}, ${amountPaise})`;
    if (ing && base > 0) {
      const perUnit = (amountPaise / base).toFixed(4);
      await tx`insert into stock_movements (ingredient_id, kind, quantity, unit_cost_paise, note, actor_id)
        values (${ing.id}, 'purchase', ${base}, ${perUnit}, ${`Added to expense: ${d.name}`.slice(0, 120)}, ${staff.id})`;
    }
    await retotal(tx, d.expenseId, null, staff.id);
  });
  refresh();
  return {};
}

export async function removeSpendLine(lineId: string): Promise<Result> {
  const staff = await assertRole(BOOKKEEPERS);
  if (!LineId.safeParse(lineId).success) return { error: "Unknown line." };
  const sql = db();
  await sql.begin(async (t) => {
    const tx = t as unknown as Tx;
    const [l] = await tx<{ expenseId: string | null; billId: string | null; ingredientId: string | null; qty: number; name: string }[]>`
      delete from spend_lines where id = ${lineId}
      returning expense_id as "expenseId", vendor_bill_id as "billId", ingredient_id as "ingredientId", quantity::float as qty, item_name as name`;
    if (!l) return;
    if (l.ingredientId && l.qty > 0) {
      await tx`insert into stock_movements (ingredient_id, kind, quantity, note, actor_id)
        values (${l.ingredientId}, 'adjustment', ${-l.qty}, ${`Expense line removed: ${l.name}`.slice(0, 120)}, ${staff.id})`;
    }
    await retotal(tx, l.expenseId, l.billId, staff.id);
  });
  refresh();
  return {};
}

function displayUnit(base: string): string {
  return base === "g" ? "kg" : base === "ml" ? "L" : "pc";
}
