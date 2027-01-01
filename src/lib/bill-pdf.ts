import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import type { Bill } from "@/lib/bills";
import { LEGAL } from "@/lib/legal";

/**
 * The bill as a PDF, to download and drop into a WhatsApp chat. Built with the
 * standard PDF fonts, which have no ₹ glyph, so amounts read "Rs 1,234.00".
 */
const INK = rgb(0.08, 0.08, 0.08);
const MUTED = rgb(0.42, 0.42, 0.4);
const CLAY = rgb(1, 0.3, 0.08);
const rs = (p: number) => "Rs " + (p / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const when = (s: string) => new Date(s).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
/** Standard fonts speak WinAnsi only: drop emoji and anything else they can't draw. */
const safe = (s: string) => s.replace(/[^\x20-\x7E\u00A0-\u00FF]/g, "").trim();

export async function billPdf(bill: Bill): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(`Abu & Beyond bill ${bill.number}`);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const W = 420, H = 595, M = 32; // A5 portrait: reads well on a phone
  let page: PDFPage = doc.addPage([W, H]);
  let y = H - M;

  const text = (s: string, x: number, size = 10, f: PDFFont = font, color = INK) => page.drawText(safe(s), { x, y, size, font: f, color });
  const right = (s: string, size = 10, f: PDFFont = font, color = INK) => {
    const t = safe(s);
    page.drawText(t, { x: W - M - f.widthOfTextAtSize(t, size), y, size, font: f, color });
  };
  const line = (thick = 0.5, color = rgb(0.85, 0.84, 0.8)) => page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: thick, color });
  const room = (need: number) => {
    if (y - need > M + 30) return;
    page = doc.addPage([W, H]);
    y = H - M;
  };
  const wrap = (s: string, width: number, size: number, f: PDFFont) => {
    const words = safe(s).split(/\s+/);
    const out: string[] = [];
    let cur = "";
    for (const w of words) {
      const next = cur ? `${cur} ${w}` : w;
      if (f.widthOfTextAtSize(next, size) > width && cur) { out.push(cur); cur = w; } else cur = next;
    }
    if (cur) out.push(cur);
    return out;
  };

  try {
    const png = await readFile(path.join(process.cwd(), "public/brand/patch-primary.png"));
    const img = await doc.embedPng(png);
    const h = 54, w = (img.width / img.height) * h;
    page.drawImage(img, { x: M, y: y - h, width: w, height: h });
  } catch { /* the bill still works without the logo */ }
  right(`BILL ${bill.number}`, 9, bold, MUTED); y -= 16;
  right(bill.customer.name ?? "Guest", 12, bold); y -= 14;
  right(`+91 ••••• ${bill.customer.phone.slice(-5)}`.replace(/•/g, "x"), 9, font, MUTED); y -= 12;
  right(when(bill.issuedAt), 9, font, MUTED); y -= 24;
  text("Abu & Beyond, The Global Kitchen", M, 9, bold); y -= 11;
  for (const l of wrap(LEGAL.address ?? "Mount Abu", W - 2 * M, 8, font)) { text(l, M, 8, font, MUTED); y -= 10; }
  text(LEGAL.support.phoneDisplay, M, 8, font, MUTED); y -= 12;
  line(1, INK); y -= 18;

  const tot = { sub: 0, disc: 0, gst: 0, del: 0, all: 0 };
  for (const o of bill.orders) {
    room(40 + o.items.length * 13);
    text(`Order #${o.number}`, M, 11, bold);
    page.drawText(safe(when(o.createdAt)), { x: M + bold.widthOfTextAtSize(`Order #${o.number}`, 11) + 8, y, size: 9, font, color: MUTED });
    if (!o.open) right("PAID", 9, bold, rgb(0.13, 0.5, 0.3));
    y -= 13;
    if (o.place) { text(o.place, M, 8.5, font, MUTED); y -= 12; }
    for (const i of o.items) {
      const name = wrap(`${i.qty} x ${i.name}`, W - 2 * M - 80, 9.5, font);
      name.forEach((l, k) => { text(l, M + 6, 9.5); if (k === 0) right(rs(i.line), 9.5); y -= 12; });
    }
    tot.sub += o.subtotal; tot.disc += o.discount; tot.gst += o.gst; tot.del += o.delivery; tot.all += o.total;
    if (bill.orders.length > 1) { text("Order total", M + 6, 9, font, MUTED); right(rs(o.total), 9, bold); y -= 12; }
    y -= 4; line(); y -= 14;
  }

  room(110);
  const row = (label: string, v: string, f: PDFFont = font, size = 10) => { text(label, M, size, f, f === font ? MUTED : INK); right(v, size, f); y -= 14; };
  row("Items", rs(tot.sub));
  if (tot.disc > 0) row("Discount", "- " + rs(tot.disc));
  if (tot.gst > 0) row("GST", rs(tot.gst));
  if (tot.del > 0) row("Delivery", rs(tot.del));
  y -= 2; line(1.2, INK); y -= 16;
  row("Total", rs(tot.all), bold, 12);
  if (bill.duePaise > 0) {
    row("To pay", rs(bill.duePaise), bold, 12);
    y -= 6;
    text("Pay online (UPI / card) at the link we sent, or by cash/UPI to our rider.", M, 8.5, font, CLAY);
  } else {
    text("Paid - thank you!", M, 10, bold, rgb(0.13, 0.5, 0.3));
  }
  page.drawText("abuandbeyond.in", { x: M, y: M - 6, size: 8, font, color: MUTED });
  return doc.save();
}
