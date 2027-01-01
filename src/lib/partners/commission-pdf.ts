import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { PAID_FROM_LABEL, isPaidFrom } from "@/lib/admin/paid-from";
import { LEGAL } from "@/lib/legal";
import type { MonthDetail } from "@/lib/partners/commission";

/**
 * A partner's month on one PDF: every order from them, what it came to, and
 * the commission earned on each. Standard PDF fonts have no ₹ glyph, so
 * amounts read "Rs".
 */
const INK = rgb(0.08, 0.08, 0.08);
const MUTED = rgb(0.42, 0.42, 0.4);
const GREEN = rgb(0.13, 0.5, 0.3);
const rs = (p: number) => "Rs " + (p / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const safe = (s: string) => s.replace(/[^\x20-\x7E\u00A0-\u00FF]/g, "").trim();
export const monthLabel = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });

export async function commissionPdf(d: MonthDetail): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(`${d.partner.name} — ${monthLabel(d.month)} — Abu & Beyond`);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const W = 595, H = 842, M = 40; // A4
  let page: PDFPage = doc.addPage([W, H]);
  let y = H - M;
  const text = (s: string, x: number, size = 9.5, f: PDFFont = font, color = INK) => page.drawText(safe(s), { x, y, size, font: f, color });
  const at = (s: string, xRight: number, size = 9.5, f: PDFFont = font, color = INK) => {
    const t = safe(s);
    page.drawText(t, { x: xRight - f.widthOfTextAtSize(t, size), y, size, font: f, color });
  };
  const rule = (thick = 0.5, color = rgb(0.85, 0.84, 0.8)) => page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: thick, color });
  const fit = (s: string, width: number, size: number) => {
    let t = safe(s);
    while (t && font.widthOfTextAtSize(t, size) > width) t = t.slice(0, -2);
    return t.length < safe(s).length ? t + ".." : t;
  };

  try {
    const img = await doc.embedPng(await readFile(path.join(process.cwd(), "public/brand/patch-primary.png")));
    const h = 56, w = (img.width / img.height) * h;
    page.drawImage(img, { x: M, y: y - h, width: w, height: h });
  } catch { /* fine without the logo */ }
  at("MONTHLY STATEMENT & COMMISSION", W - M, 9, bold, MUTED); y -= 18;
  at(d.partner.name, W - M, 15, bold); y -= 16;
  at(monthLabel(d.month), W - M, 11, font); y -= 14;
  if (d.partner.address) { at(d.partner.address, W - M, 8.5, font, MUTED); }
  y -= 26;
  text("Abu & Beyond, The Global Kitchen · " + LEGAL.support.phoneDisplay, M, 8.5, bold); y -= 11;
  text(LEGAL.address ?? "Mount Abu", M, 8, font, MUTED); y -= 14;
  rule(1, INK); y -= 20;

  // Summary boxes
  const box = (x: number, label: string, value: string, strong = false) => {
    page.drawText(safe(label.toUpperCase()), { x, y, size: 7.5, font: bold, color: MUTED });
    page.drawText(safe(value), { x, y: y - 16, size: strong ? 14 : 12, font: bold, color: strong ? GREEN : INK });
  };
  const colW = (W - 2 * M) / 4;
  box(M, "Orders", String(d.orders.length));
  box(M + colW, "Order value", rs(d.orderPaise));
  box(M + 2 * colW, "Commission rate", `${d.ratePct}%`);
  box(M + 3 * colW, "Commission", rs(d.commissionPaise), true);
  y -= 34;
  if (d.accountPaise > 0) { text(`Of which on your account (billed on statements): ${rs(d.accountPaise)}. Commission is paid to you separately.`, M, 8.5, font, MUTED); y -= 14; }
  y -= 8;

  const cols = { no: M, when: M + 48, who: M + 130, how: M + 320, amt: W - M - 90, com: W - M };
  const head = () => {
    text("ORDER", cols.no, 7.5, bold, MUTED); text("WHEN", cols.when, 7.5, bold, MUTED); text("ROOM · GUEST", cols.who, 7.5, bold, MUTED);
    text("PAID BY", cols.how, 7.5, bold, MUTED); at("AMOUNT", cols.amt, 7.5, bold, MUTED); at("COMMISSION", cols.com, 7.5, bold, MUTED);
    y -= 6; rule(); y -= 13;
  };
  head();
  for (const o of d.orders) {
    if (y < M + 70) { page = doc.addPage([W, H]); y = H - M; head(); }
    const when = new Date(o.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
    text(`#${o.number}`, cols.no, 9, bold);
    text(when, cols.when, 8.5, font, MUTED);
    text(fit([o.room, o.guest].filter(Boolean).join(" · ") || "-", cols.how - cols.who - 8, 8.5), cols.who, 8.5);
    text(o.onAccount ? "Your account" : "Guest", cols.how, 8.5, font, MUTED);
    at(rs(o.totalPaise), cols.amt, 9);
    at(rs(o.commissionPaise), cols.com, 9, bold);
    y -= 14;
  }
  y -= 2; rule(1.2, INK); y -= 16;
  text(`${d.orders.length} ${d.orders.length === 1 ? "order" : "orders"}`, M, 10, bold);
  at(rs(d.orderPaise), cols.amt, 10, bold);
  at(rs(d.commissionPaise), cols.com, 11, bold, GREEN);
  y -= 26;
  if (d.payout) {
    const from = isPaidFrom(d.payout.paidFrom) ? ` from ${PAID_FROM_LABEL[d.payout.paidFrom]}` : "";
    text(`Commission paid on ${new Date(`${d.payout.paidOn}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}${from}${d.payout.reference ? ` · ref ${d.payout.reference}` : ""}. Thank you for the partnership!`, M, 9.5, bold, GREEN);
  } else {
    text(`Commission to be paid: ${rs(d.commissionPaise)}.`, M, 9.5, bold);
  }
  page.drawText("abuandbeyond.in", { x: M, y: M - 10, size: 8, font, color: MUTED });
  return doc.save();
}
