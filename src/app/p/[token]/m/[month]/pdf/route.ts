import { commissionMonthDetail } from "@/lib/partners/commission";
import { commissionPdf } from "@/lib/partners/commission-pdf";
import { partnerByToken } from "@/lib/partners/data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The partner's monthly statement & commission as a PDF. The partner's private link is the key. */
export async function GET(_req: Request, { params }: { params: Promise<{ token: string; month: string }> }) {
  const { token, month } = await params;
  const p = await partnerByToken(token);
  const d = p ? await commissionMonthDetail(p.id, month) : null;
  if (!d || d.orders.length === 0) return new Response("Not found", { status: 404 });
  const pdf = await commissionPdf(d);
  const slug = d.partner.name.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return new Response(Buffer.from(pdf), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `attachment; filename="Abu-and-Beyond-${slug}-${month}.pdf"`,
      "cache-control": "private, no-store",
      "x-robots-tag": "noindex",
    },
  });
}
