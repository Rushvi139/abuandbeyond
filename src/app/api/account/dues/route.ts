import { NextResponse } from "next/server";
import { currentCustomerId } from "@/lib/customers/session";
import { startDuesPayment } from "@/lib/payments/dues-flow";
import { site } from "@/lib/payments/payu-flow";

export const runtime = "nodejs";

/** Starts a PayU payment for the signed-in guest's pay-later dues. */
export async function POST(req: Request) {
  const id = await currentCustomerId();
  if (!id) return NextResponse.json({ ok: false, error: "Open this from the phone you order with." }, { status: 401 });
  const r = await startDuesPayment(id, site(req));
  if ("error" in r) return NextResponse.json({ ok: false, error: r.error }, { status: r.status });
  return NextResponse.json({ ok: true, payu: r });
}
