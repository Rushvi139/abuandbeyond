"use client";

import { useState, useTransition } from "react";
import { Cell } from "@/components/admin/editable-cell";
import { addSpendLine, removeSpendLine, updateSpendLine } from "@/lib/admin/spend-line-actions";
import { formatINR } from "@/lib/pricing";
import { UNITS, showQty } from "@/lib/spend-units";

export type SpendLine = { id: string; name: string; qty: number; unit: string | null; baseUnit: string | null; amount: number; stock: boolean };

const trim = (n: number) => (Math.round(n * 1000) / 1000).toString();

/**
 * An expense's items as a small table: what, how many, in what, the rate it
 * works out to, and the amount. The expense total is the sum of the amounts.
 * Stock items say so; changing one of their quantities moves stock.
 */
export function SpendLines({ expenseId, lines, total, canEdit }: { expenseId: string; lines: SpendLine[]; total: number; canEdit: boolean }) {
  const [adding, setAdding] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const sum = lines.reduce((n, l) => n + Number(l.amount), 0);

  return (
    <div className="rounded-xl bg-paper p-2">
      <div className="hidden grid-cols-[minmax(8rem,1fr)_5rem_5rem_6rem_6rem_2rem] gap-2 px-1 text-[10px] font-bold uppercase tracking-wide text-muted sm:grid">
        <span>Item</span><span className="text-right">Qty</span><span>Unit</span><span className="text-right">Rate</span><span className="text-right">Amount</span><span />
      </div>
      {lines.map((l) => {
        const shown = showQty(l.qty, l.unit, l.baseUnit);
        const rate = shown.qty > 0 ? Number(l.amount) / 100 / shown.qty : 0;
        return (
          <div key={l.id} className="grid grid-cols-[1fr_auto] items-center gap-x-2 border-b border-line/60 px-1 py-1 text-[13px] last:border-0 sm:grid-cols-[minmax(8rem,1fr)_5rem_5rem_6rem_6rem_2rem]">
            <div className="col-span-2 flex min-w-0 items-center gap-1.5 sm:col-span-1">
              <Cell value={l.name} readOnly={!canEdit} save={(v) => updateSpendLine(l.id, "name", v)} />
              {l.stock && <span title="Inventory item: its stock moves with this line" className="flex-none rounded bg-hill/10 px-1 text-[10px] font-semibold text-hill">stock</span>}
            </div>
            <div className="text-right">
              <Cell value={trim(shown.qty)} align="right" readOnly={!canEdit} save={(v) => updateSpendLine(l.id, "qty", v)} />
            </div>
            <div>
              {l.stock ? (
                <span className="text-muted">{shown.unit}</span>
              ) : (
                <Cell kind="select" value={shown.unit} options={UNITS.map((u) => ({ value: u, label: u }))} readOnly={!canEdit} save={(v) => updateSpendLine(l.id, "unit", v)} />
              )}
            </div>
            <div className="text-right text-muted">{rate ? `₹${rate.toFixed(rate < 10 ? 2 : 0)}/${shown.unit}` : "—"}</div>
            <div className="text-right font-semibold">
              <Cell kind="money" align="right" value={(Number(l.amount) / 100).toFixed(2)} display={formatINR(Number(l.amount))} readOnly={!canEdit} save={(v) => updateSpendLine(l.id, "amount", v)} />
            </div>
            <div className="text-right">
              {canEdit && (
                <button
                  type="button"
                  disabled={pending}
                  aria-label={`Remove ${l.name}`}
                  onClick={() => start(async () => { const r = await removeSpendLine(l.id); setErr(r.error ?? null); })}
                  className="h-7 w-7 rounded-md text-error hover:bg-error/10"
                >
                  ×
                </button>
              )}
            </div>
          </div>
        );
      })}

      {canEdit && adding && <NewLine expenseId={expenseId} onDone={() => setAdding(false)} />}

      <div className="mt-1 flex flex-wrap items-center justify-between gap-2 px-1 text-[12px]">
        {canEdit && !adding ? (
          <button type="button" onClick={() => setAdding(true)} className="font-semibold underline underline-offset-2">+ Add item</button>
        ) : <span />}
        {lines.length > 0 && (
          <span className="text-muted">
            Total = sum of {lines.length} item{lines.length === 1 ? "" : "s"}: <b className="text-ink">{formatINR(sum)}</b>
            {sum !== Number(total) && <span className="text-error"> (row shows {formatINR(Number(total))})</span>}
          </span>
        )}
      </div>
      {err && <p role="alert" className="px-1 text-xs font-semibold text-error">{err}</p>}
    </div>
  );
}

function NewLine({ expenseId, onDone }: { expenseId: string; onDone: () => void }) {
  const [name, setName] = useState("");
  const [qty, setQty] = useState("");
  const [unit, setUnit] = useState<string>("kg");
  const [amount, setAmount] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const inp = "h-9 rounded-lg border border-line bg-surface px-2 text-[13px]";
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await addSpendLine({ expenseId, name, qty, unit: unit as (typeof UNITS)[number], amount });
          if (r.error) setErr(r.error);
          else onDone();
        });
      }}
      className="mt-1 flex flex-wrap items-center gap-1.5 px-1"
    >
      <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Item, e.g. Tomato" className={`${inp} min-w-32 flex-1`} />
      <input value={qty} onChange={(e) => setQty(e.target.value)} inputMode="decimal" placeholder="Qty" className={`${inp} w-16 text-right`} />
      <select value={unit} onChange={(e) => setUnit(e.target.value)} className={inp}>
        {UNITS.map((u) => <option key={u}>{u}</option>)}
      </select>
      <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder="₹ amount" className={`${inp} w-24 text-right`} />
      <button disabled={pending} className="h-9 rounded-lg bg-ink px-3 text-[13px] font-semibold text-reversed disabled:opacity-50">Add</button>
      <button type="button" onClick={onDone} className="h-9 px-2 text-[13px] text-muted">Cancel</button>
      {err && <p role="alert" className="w-full text-xs font-semibold text-error">{err}</p>}
    </form>
  );
}
