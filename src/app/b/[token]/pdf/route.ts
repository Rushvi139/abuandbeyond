import { billPdf } from "@/lib/bill-pdf";
import { loadBill, parseBillToken } from "@/lib/bills";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const ref = parseBillToken((await params).token);
  const bill = ref ? await loadBill(ref) : null;
  if (!bill) return new Response("Bill not found", { status: 404 });
  const pdf = await billPdf(bill);
  const name = `Abu-and-Beyond-bill-${bill.number}.pdf`;
  return new Response(Buffer.from(pdf), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `attachment; filename="${name}"`,
      "cache-control": "private, no-store",
      "x-robots-tag": "noindex",
    },
  });
}
