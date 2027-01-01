"use client";

import { openWhatsApp } from "./stay-campaign";

/**
 * Bill · PDF · WhatsApp for one guest or one order. WhatsApp opens the chat in
 * WhatsApp Web (the app on a phone) with the bill summary and link typed in;
 * staff attach the downloaded PDF there if the guest wants the file, and press Send.
 */
export function BillActions({ billHref, pdfHref, mobile, message, size = "md" }: { billHref: string; pdfHref: string; mobile: string; message: string; size?: "sm" | "md" }) {
  const h = size === "sm" ? "h-8 px-2.5 text-[12px]" : "h-9 px-3 text-[13px]";
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <a href={billHref} target="_blank" rel="noreferrer" className={`${h} inline-flex items-center rounded-lg bg-paper font-semibold`}>Bill</a>
      <a href={pdfHref} className={`${h} inline-flex items-center rounded-lg bg-paper font-semibold`}>PDF</a>
      {mobile ? (
        <button type="button" onClick={() => openWhatsApp(mobile, message)} className={`${h} inline-flex items-center rounded-lg bg-[#1F7A4D] font-bold text-white`}>
          WhatsApp
        </button>
      ) : (
        <span className="text-[11px] text-muted">no mobile</span>
      )}
    </span>
  );
}

export function WaButton({ mobile, message, label = "WhatsApp" }: { mobile: string; message: string; label?: string }) {
  return (
    <button type="button" onClick={() => openWhatsApp(mobile, message)} className="inline-flex h-8 items-center rounded-lg bg-[#1F7A4D] px-2.5 text-[12px] font-bold text-white">
      {label}
    </button>
  );
}
