import { reviewLink } from "@/lib/whatsapp/settings";

export const dynamic = "force-dynamic";

/**
 * abuandbeyond.in/review: the button on the "delivered" WhatsApp message.
 *
 * Meta approves a button's address along with the wording, so a Google link
 * inside the template would need a new approval every time it changed. This
 * address never changes; where it leads is the box in Admin → Contact & social.
 */
export async function GET() {
  const link = await reviewLink().catch(() => null);
  // Relative, so it stays on whatever host the guest came in on.
  return new Response(null, { status: 302, headers: { Location: link ?? "/wall", "Cache-Control": "no-store" } });
}
