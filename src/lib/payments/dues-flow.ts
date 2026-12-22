import "server-only";
import { randomBytes } from "node:crypto";
import { db } from "@/lib/db";
import { accountOf, settleDuesOrders } from "@/lib/customers/account";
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

export type DuesSettled = "paid" | "pending" | "failed" | "unknown";

/** Asks PayU about one dues payment and, if captured, clears the orders it covers. */
export async function settleDues(txnid: string): Promise<DuesSettled> {
  const sql = db();
  const [d] = await sql<{ customerId: string; amount: number; status: string }[]>`
    select customer_id as "customerId", amount_paise::bigint as amount, status from dues_payments where txnid = ${txnid}`;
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
      await settleDuesOrders(tx as never, d.customerId, Math.min(paid, Number(d.amount)), { gateway: "payu", ref: String(t.mihpayid), method: t.mode ?? null });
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
