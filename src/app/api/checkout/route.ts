import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { transition } from "@/lib/orders/transition";
import { REFUSE_ORDERS_WHEN_CLOSED, hoursLine, serviceState } from "@/lib/hours";
import { getKitchenOverride } from "@/lib/orders/override-actions";
import { CheckoutSchema, createOrder } from "@/lib/orders/create";
import { payuConfigured } from "@/lib/payments/payu";
import { site, startPayuAttempt } from "@/lib/payments/payu-flow";
import { codAllowed } from "@/lib/orders/cod";
import { currentCustomerId, rememberCustomer } from "@/lib/customers/session";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const parsed = CheckoutSchema.safeParse(body);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return NextResponse.json({ ok: false, error: { code: "invalid", message: first?.message ?? "Check the form" } }, { status: 400 });
  }

  // The real guard is here, not on the button. Taking money for food nobody
  // is in the kitchen to cook means a refund and a guest who waited.
  // A scheduled order is explicitly for a slot we are open, so being shut
  // right now is no reason to turn it away — it is the reason to offer it.
  if (REFUSE_ORDERS_WHEN_CLOSED && !parsed.data.scheduledFor) {
    const state = serviceState();
    const kitchenOverride = await getKitchenOverride();
    if (!state.open && !kitchenOverride) {
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: "closed",
            message: `The kitchen is closed — we open at ${state.opensAt}. Pick a delivery time to order ahead. We cook ${hoursLine()}.`,
          },
        },
        { status: 409 },
      );
    }
  }
  // Checked before the order exists, not after. Refusing a created order
  // would leave a row that says it will be paid at the door and never is.
  if (parsed.data.payOnDelivery && !parsed.data.payLater && !(await codAllowed())) {
    return NextResponse.json({ ok: false, error: { code: "cod_off", message: "Pay on delivery isn't available right now." } }, { status: 503 });
  }

  try {
    const order = await createOrder(parsed.data, { guestId: await currentCustomerId() });
    await rememberCustomer(order.customerId); // so this device finds its own order history later

    // Pay on delivery: no gateway at all. The order is confirmed and goes to
    // the kitchen straight away; the money is a separate fact, recorded when
    // the rider actually collects it. `payment_mode` carries that distinction
    // so the books never show cash we haven't got.
    // On a partner's account: nothing to pay now or at the door. Confirmed
    // and sent to the kitchen; it is settled on the partner's statement.
    if (order.onAccount) {
      await transition(order.id, "paid", { note: `on account: ${order.onAccount}` });
      for (const p of ["/admin", "/kitchen", "/rider"]) revalidatePath(p);
      return NextResponse.json({ ok: true, data: { code: order.code, number: order.number, amountPaise: order.totalPaise, onAccount: order.onAccount } });
    }

    // On the guest's own tab: confirmed now, paid when they clear their dues.
    // createOrder has already checked it is switched on for them and under
    // their limit.
    if (order.payLater) {
      await transition(order.id, "paid", { note: "pay later (on their tab)" });
      for (const p of ["/admin", "/kitchen", "/rider", "/account"]) revalidatePath(p);
      return NextResponse.json({ ok: true, data: { code: order.code, number: order.number, amountPaise: order.totalPaise, payLater: true } });
    }

    if (parsed.data.payOnDelivery) {
      await transition(order.id, "paid", { note: "pay on delivery" });
      revalidatePath("/admin");
      revalidatePath("/kitchen");
      revalidatePath("/rider");
      return NextResponse.json({
        ok: true,
        data: { code: order.code, number: order.number, amountPaise: order.totalPaise, payOnDelivery: true },
      });
    }

    if (!payuConfigured()) {
      return NextResponse.json({ ok: false, error: { code: "payments_off", message: "Online payment isn't switched on yet." } }, { status: 503 });
    }
    // The signed form the browser posts to PayU. Amount, txnid and hash are
    // all made here from the order we just priced; the browser only carries it.
    const payu = await startPayuAttempt(order.code, site(req));
    if ("error" in payu) throw new Error(payu.error);
    return NextResponse.json({
      ok: true,
      data: { code: order.code, number: order.number, amountPaise: order.totalPaise, payu },
    });
  } catch (e) {
    const raw = e instanceof Error ? e.message : "Something went wrong";
    // A dead gateway is our problem, not the guest's — don't show them "fetch failed".
    const unreachable = /fetch failed|ENOTFOUND|ECONNREFUSED|ETIMEDOUT|socket hang up/i.test(raw);
    if (unreachable) console.error("payu unreachable:", raw);
    return NextResponse.json(
      {
        ok: false,
        error: unreachable
          ? { code: "gateway_down", message: "We can't reach the payment page right now. Please try again in a moment." }
          : { code: "order_failed", message: raw },
      },
      { status: unreachable ? 503 : 400 },
    );
  }
}
