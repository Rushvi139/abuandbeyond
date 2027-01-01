import { NextResponse } from "next/server";
import { parseBillToken } from "@/lib/bills";
import { startBillPayment } from "@/lib/payments/dues-flow";
import { site } from "@/lib/payments/payu-flow";

export const runtime = "nodejs";

/** Starts a PayU payment for what a bill link says is owed. The amount is worked out on the server. */
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const ref = parseBillToken((await params).token);
  if (!ref) return NextResponse.json({ ok: false, error: "This bill link isn't valid." }, { status: 404 });
  const r = await startBillPayment(ref, site(req));
  if ("error" in r) return NextResponse.json({ ok: false, error: r.error }, { status: r.status });
  return NextResponse.json({ ok: true, payu: r });
}
