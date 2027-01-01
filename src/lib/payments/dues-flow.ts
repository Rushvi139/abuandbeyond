import "server-only";
import { randomBytes } from "node:crypto";
import { db } from "@/lib/db";
import { accountOf, settleDuesOrders } from "@/lib/customers/account";
import { billToken, loadBill, type BillRef } from "@/lib/bills";
import { GUEST_OPEN } from "@/lib/collections";
import type { Sql } from "postgres";
import { buildPaymentForm, isFinalFailure, payuConfigured, payuEnvLabel, toPaise, verifyPayment, type PayuFields } from "@/lib/payments/payu";

/**
 * A guest on pay later clearing their tab online.
 *
 * The amount is always what we say they owe, worked out here; the browser
 * only asks to pay it. Like an order payment, nothing is believed until our
 * own server has asked PayU (`verify_payment`), and the money then marks
 * their open pay-later orders paid, oldest first.
 */

const guestEmail = () => process.env.PAYU_GUEST_EMAIL || "orders@abuandbeyond.in";

export async function startDuesPayment(customerId: string, origin: string): Promise<{ action: string; fields: PayuFields } | { error: string; status: number }> {
  if (!payuConfigured()) return { error: "Online payment isn't switched on yet.", status: 503 };
  const acc = await accountOf(customerId);
  if (!acc) return { error: "We can't find your account.", status: 404 };
  if (acc.duesPaise <= 0) return { error: "Nothing to pay — you're all clear.", status: 409 };

  const txnid = `DUE${acc.phone.slice(-4)}-${randomBytes(5).toString("hex")}`;
  await db()`insert into dues_payments (txnid, customer_id, amount_paise, env) values (${txnid}, ${acc.id}, ${acc.duesPaise}, ${payuEnvLabel()})`;
  const ret = `${origin}/api/payu/return`;
  return buildPaymentForm({
    txnid,
    amountPaise: acc.duesPaise,
    productinfo: "Abu and Beyond pay later dues",
    firstname: acc.name ?? "Guest",
    email: guestEmail(),
    phone: acc.phone,
    surl: ret,
    furl: ret,
    orderCode: "dues",
  });
}

/**
 * Paying from a bill link (/b/<token>): everything the guest owes — cash
 * orders not collected and their pay-later tab — or one order. As with the
 * tab, the amount comes from our own sums, never from the browser.
 */
export async function startBillPayment(ref: BillRef, origin: string): Promise<{ action: string; fields: PayuFields } | { error: string; status: number }> {
  if (!payuConfigured()) return { error: "Online payment isn't switched on yet. Please pay by UPI or cash.", status: 503 };
  const bill = await loadBill(ref);
  if (!bill) return { error: "We can't find this bill.", status: 404 };
  if (bill.duePaise <= 0) return { error: "Nothing to pay — this bill is already paid.", status: 409 };

  const txnid = `DUE${bill.customer.phone.slice(-4)}-${randomBytes(5).toString("hex")}`;
  const scope = ref.kind === "order" ? "order" : "all";
  await db()`insert into dues_payments (txnid, customer_id, amount_paise, env, scope, order_id, return_path)
    values (${txnid}, ${bill.customer.id}, ${bill.duePaise}, ${payuEnvLabel()}, ${scope}, ${ref.kind === "order" ? ref.id : null}, ${`/b/${billToken(ref)}`})`;
  const ret = `${origin}/api/payu/return`;
  return buildPaymentForm({
    txnid,
    amountPaise: bill.duePaise,
    productinfo: ref.kind === "order" ? `Abu and Beyond order ${bill.orders[0].number}` : "Abu and Beyond bill",
    firstname: bill.customer.name ?? "Guest",
    email: guestEmail(),
    phone: bill.customer.phone,
    surl: ret,
    furl: ret,
    orderCode: "dues",
  });
}

/** Marks a bill's open orders collected, oldest first, up to the amount paid, with a payments row each. */
async function settleBillOrders(tx: Sql, customerId: string, orderId: string | null, amountPaise: number, pay: { ref: string; method: string | null }) {
  const open = await tx<{ id: string; total: number }[]>`
    select id, total_paise::bigint as total from orders
    where customer_id = ${customerId} and ${tx.unsafe(GUEST_OPEN)} ${orderId ? tx`and id = ${orderId}` : tx``}
    order by created_at for update`;
  let left = amountPaise;
  for (const o of open) {
    const t = Number(o.total);
    if (t > left) break;
    left -= t;
    await tx`update orders set collected_at = now() where id = ${o.id}`;
    await tx`insert into payments (order_id, gateway, gateway_order_id, gateway_payment_id, status, amount_paise, method)
      values (${o.id}, 'payu', ${pay.ref}, ${pay.ref + ":" + o.id}, 'captured', ${t}, ${pay.method})
      on conflict (gateway_payment_id) do nothing`;
  }
}

export type DuesSettled = "paid" | "pending" | "failed" | "unknown";

/** Asks PayU about one dues payment and, if captured, clears the orders it covers. */
export async function settleDues(txnid: string): Promise<DuesSettled> {
  const sql = db();
  const [d] = await sql<{ customerId: string; amount: number; status: string; scope: string; orderId: string | null }[]>`
    select customer_id as "customerId", amount_paise::bigint as amount, status, scope, order_id as "orderId" from dues_payments where txnid = ${txnid}`;
  if (!d) return "unknown";
  if (d.status !== "pending") return d.status as DuesSettled;

  const details = await verifyPayment([txnid]);
  const t = details[txnid];
  if (t && t.status === "success" && t.mihpayid && t.mihpayid !== "Not Found") {
    const paid = toPaise(t.transaction_amount ?? t.amt ?? "0");
    await sql.begin(async (tx) => {
      const [row] = await tx<{ txnid: string }[]>`
        update dues_payments set status = 'paid', gateway_payment_id = ${String(t.mihpayid)}, paid_at = now()
        where txnid = ${txnid} and status = 'pending' returning txnid`;
      if (!row) return; // someone else settled it a moment ago
      const amount = Math.min(paid, Number(d.amount));
      if (d.scope === "tab") await settleDuesOrders(tx as never, d.customerId, amount, { gateway: "payu", ref: String(t.mihpayid), method: t.mode ?? null });
      else await settleBillOrders(tx as never, d.customerId, d.scope === "order" ? d.orderId : null, amount, { ref: String(t.mihpayid), method: t.mode ?? null });
    });
    return "paid";
  }
  if (t && isFinalFailure(t)) {
    await sql`update dues_payments set status = 'failed' where txnid = ${txnid} and status = 'pending'`;
    return "failed";
  }
  return "pending";
}

export async function isDuesTxn(txnid: string): Promise<boolean> {
  if (!txnid.startsWith("DUE")) return false;
  const [r] = await db()`select 1 from dues_payments where txnid = ${txnid}`;
  return Boolean(r);
}

/** Where the guest goes after PayU: back to the bill they paid from, or to My account for the tab. */
export async function duesReturnPath(txnid: string): Promise<string> {
  const [r] = await db()<{ path: string | null }[]>`select return_path as path from dues_payments where txnid = ${txnid}`;
  return r?.path && r.path.startsWith("/b/") ? r.path : "/account";
}
