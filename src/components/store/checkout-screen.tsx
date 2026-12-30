"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useEffect } from "react";
import { useCart } from "@/hooks/use-cart";
import { formatINR, gstOn } from "@/lib/pricing";
import { earnsFreeDrink, type FreeDrink } from "@/lib/orders/free-drink-rule";
import { CouponField, type Applied } from "@/components/store/coupon-field";
import { ClosedNotice, useForcedOpen, useServiceOpen } from "@/components/store/service-gate";
import { WhenPicker } from "@/components/store/when-picker";
import { LocationPin, type Pin } from "./location-pin";
import { PropertyField } from "./property-field";
import { VegMark } from "./veg-mark";
import { UpiInfoCard } from "./upi-pay-button";
import { submitPayuForm, type PayuForm } from "@/lib/payments/payu-client";
import { describeOffer, fitsCredit, percentOff, type CheckoutAccount } from "@/lib/customers/offer";
import { DuesDialog } from "./dues";

type Stay = "hotel" | "villa" | "homestay" | "home";
const STAYS: { id: Stay; label: string }[] = [
  { id: "hotel", label: "Hotel" },
  { id: "villa", label: "Villa" },
  { id: "homestay", label: "Homestay" },
  { id: "home", label: "Home" },
];

export function CheckoutScreen({ deliveryFeePaise, sourceRef, paymentsOn = true, codOn = true, upiId = "", kitchenOverride = false, freeDrink = { minPaise: 0, choices: [] }, onAccount = null, account = null, whatsappOn = false }: { whatsappOn?: boolean; account?: CheckoutAccount | null; deliveryFeePaise: number; sourceRef?: string; paymentsOn?: boolean; codOn?: boolean; upiId?: string; kitchenOverride?: boolean; freeDrink?: FreeDrink; onAccount?: string | null }) {
  const cart = useCart();
  const router = useRouter();
  // A returning guest on their own phone: who they are and where they were
  // last time are filled in, like any delivery app. They can change any of it.
  const last = !onAccount ? account?.places[0] : undefined;
  const [name, setName] = useState(account?.name ?? "");
  const [phone, setPhone] = useState(account?.phone ?? "");
  const [placeId, setPlaceId] = useState(last?.id ?? "");
  const [altPhone, setAltPhone] = useState("");
  const open = useServiceOpen();
  const forcedOpen = useForcedOpen(kitchenOverride);
  const [scheduledFor, setScheduledFor] = useState("");
  const [codBusy, setCodBusy] = useState(false);
  const [stay, setStay] = useState<Stay>(last && last.stayType !== "other" ? last.stayType : "hotel");
  const [propertyName, setPropertyName] = useState(onAccount ?? last?.propertyName ?? "");
  const [stayId, setStayId] = useState(last?.stayId ?? "");
  const [room, setRoom] = useState(last?.room ?? "");
  const [pin, setPin] = useState<Pin>(last?.lat != null && last.lng != null ? { lat: last.lat, lng: last.lng, accuracy: last.accuracy ?? 100 } : null);
  const [duesOpen, setDuesOpen] = useState(false);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [coupon, setCoupon] = useState<Applied>(null);
  const [freeDrinkId, setFreeDrinkId] = useState(freeDrink.choices[0]?.id ?? "");
  const earned = earnsFreeDrink(cart.subtotalPaise, freeDrink.minPaise);

  // GST is charged on what is actually paid for the food, so the discount comes
  // off first. The server works this out again before taking any money.
  // Their standing offer applies only to their own number; the server checks again.
  const mine = !!account && phone === account.phone;
  const offer = mine ? account!.offer : null;
  const offerOff = offer?.kind === "percent" ? percentOff(cart.subtotalPaise, offer.percent) : 0;
  const offerWins = offerOff > 0 && offerOff >= (coupon?.discountPaise ?? 0);
  const discount = offerWins ? offerOff : coupon?.discountPaise ?? 0;
  const gst = gstOn(cart.subtotalPaise - discount);
  const total = cart.subtotalPaise - discount + gst + deliveryFeePaise;
  const shut = open === false && !scheduledFor && !forcedOpen;
  const valid = name.trim().length >= 2 && /^[6-9]\d{9}$/.test(phone) && cart.lines.length > 0 && !shut && (!onAccount || room.trim().length > 0);

  const canTab = mine && account!.payLater && !onAccount;
  const tabFits = canTab && fitsCredit(account!.duesPaise, total, account!.limitPaise);

  // A full tab says so as soon as the page opens, with the way to clear it.
  const tabFull = canTab && account!.duesPaise >= account!.limitPaise;
  useEffect(() => {
    if (tabFull) setDuesOpen(true);
  }, [tabFull]);

  function pickPlace(id: string) {
    const p = account?.places.find((x) => x.id === id);
    setPlaceId(id);
    if (!p) return;
    if (p.stayType !== "other") setStay(p.stayType);
    setPropertyName(p.propertyName ?? "");
    setStayId(p.stayId ?? "");
    setRoom(p.room ?? "");
    setPin(p.lat != null && p.lng != null ? { lat: p.lat, lng: p.lng, accuracy: p.accuracy ?? 100 } : null);
  }

  async function pay(payOnDelivery = false, payLater = false) {
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name, phone, altPhone, stayType: stay, propertyName, roomOrLandmark: room, notes, sourceRef,
          couponCode: coupon?.code ?? "",
          scheduledFor,
          ...(payOnDelivery ? { payOnDelivery: true } : {}),
          ...(payLater ? { payLater: true } : {}),
          ...(pin ? { lat: pin.lat, lng: pin.lng, accuracy: pin.accuracy } : {}),
          stayId,
          ...(earned ? { freeDrinkId } : {}),
          lines: cart.lines.map((l) => ({ itemId: l.itemId, qty: l.qty, optionIds: l.options.map((o) => o.optionId), addonIds: l.addons.map((a) => a.addonId), note: l.note ?? "" })),
        }),
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error?.message ?? "Couldn't place the order");
      const d = json.data as { code: string; number: number; amountPaise: number; payu?: PayuForm };

      // Pay-on-delivery orders are already confirmed on the server; no gateway step.
      if ((d as { payOnDelivery?: boolean }).payOnDelivery || (d as { onAccount?: string }).onAccount || (d as { payLater?: boolean }).payLater) {
        cart.clear();
        router.push(`/o/${d.code}`);
        return;
      }
      if (!d.payu) throw new Error("Payment page didn't load. Please try again.");
      // The order exists and is held for them, so the bag can go now. If the
      // payment doesn't finish, their order page offers it again.
      cart.clear();
      // Leaves the site for PayU; /api/payu/return checks with PayU from our
      // server and brings the guest back to /o/<code>.
      submitPayuForm(d.payu);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
      setBusy(false);
    }
  }

  const input = "h-[50px] rounded-xl border-[1.5px] border-line bg-surface px-3.5 text-base";
  const label = "text-[13px] font-semibold";

  return (
    <div className="mx-auto min-h-dvh max-w-md bg-paper px-5 pb-36 pt-4">
      <div className="flex items-center gap-3">
        <Link href="/" aria-label="Back to menu" className="flex h-11 w-11 items-center justify-center rounded-[14px] bg-surface">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6" /></svg>
        </Link>
        <h1 className="font-display text-[30px] uppercase tracking-wide">Your order</h1>
      </div>

      <section className="mt-4 rounded-[18px] bg-surface px-4 py-1.5">
        {cart.ready && cart.lines.length === 0 && <p className="py-6 text-center text-muted">Your bag is empty.</p>}
        {cart.lines.map((l) => (
          <div key={l.key} className="flex items-center gap-3 border-b border-line py-3 last:border-0">
            <VegMark veg={l.isVeg} />
            <div className="flex flex-1 flex-col gap-0.5">
              <span className="text-[15px] font-semibold">{l.name}</span>
              {(l.options.length > 0 || l.addons.length > 0 || l.note) && (
                <span className="text-xs text-muted">{[...l.options.map((o) => o.name), ...l.addons.map((a) => a.name), l.note].filter(Boolean).join(" · ")}</span>
              )}
            </div>
            <div className="flex h-9 items-center rounded-full border-[1.5px] border-ink">
              <button type="button" onClick={() => cart.setQty(l.key, l.qty - 1)} aria-label="One less" className="h-9 w-8 text-lg">−</button>
              <span className="text-sm font-bold">{l.qty}</span>
              <button type="button" onClick={() => cart.setQty(l.key, l.qty + 1)} aria-label="One more" className="h-9 w-8 text-lg">+</button>
            </div>
            <span className="min-w-11 text-right text-[15px] font-bold">{formatINR(l.unitPaise * l.qty)}</span>
          </div>
        ))}
        <Link href="/" className="flex h-12 items-center text-sm font-semibold">+ Add more items</Link>
      </section>

      <section className="mt-5 flex flex-col gap-3.5">
        <h2 className="font-display text-[20px] uppercase tracking-wide">Where do we bring it?</h2>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="name" className={label}>Your name</label>
          <input id="name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" className={input} />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="wa" className={label}>WhatsApp number</label>
          <div className="flex h-[50px] overflow-hidden rounded-xl border-[1.5px] border-line bg-surface">
            <span className="flex items-center border-r border-line px-3 text-base font-semibold">+91</span>
            <input id="wa" inputMode="numeric" autoComplete="tel-national" value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))} placeholder="10-digit number" className="flex-1 bg-transparent px-3 text-base" />
          </div>
          <span className="text-xs text-hill">{whatsappOn ? "Abu & Beyond will WhatsApp you here about this order: a confirmation, and a message once it's delivered." : "We'll use this number if we need to reach you about your order."}</span>
        </div>
        {/* Mount Abu has real dead spots — inside the older hotels, down
            towards Gaumukh. A rider at the gate with one unreachable number
            is the commonest way a delivery goes wrong here. */}
        <div className="flex flex-col gap-1.5">
          <label htmlFor="alt" className={label}>
            Another number <span className="font-normal text-muted">(optional)</span>
          </label>
          <div className="flex h-[50px] overflow-hidden rounded-xl border-[1.5px] border-line bg-surface">
            <span className="flex items-center border-r border-line px-3 text-base font-semibold">+91</span>
            <input
              id="alt"
              inputMode="numeric"
              autoComplete="tel-national"
              value={altPhone}
              onChange={(e) => setAltPhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
              placeholder="10-digit number"
              className="flex-1 bg-transparent px-3 text-base"
            />
          </div>
          <span className="text-xs text-hill">
            Please give a number with working network and WhatsApp — the signal drops in parts of Mount Abu, and our rider
            will try this one if yours doesn&apos;t ring.
          </span>
        </div>
        {!onAccount && account && account.places.length > 0 && (
          <fieldset>
            <legend className={`${label} mb-2`}>Your places</legend>
            <div className="flex gap-2 overflow-x-auto pb-1">
              {account.places.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={placeId === p.id}
                  onClick={() => pickPlace(p.id)}
                  className={`flex min-w-[9.5rem] max-w-[13rem] flex-none flex-col items-start rounded-xl border-[1.5px] px-3 py-2 text-left ${placeId === p.id ? "border-ink bg-ink text-reversed" : "border-line bg-surface"}`}
                >
                  <span className="w-full truncate text-[14px] font-semibold">{p.label || p.propertyName}</span>
                  <span className={`w-full truncate text-[12px] ${placeId === p.id ? "text-reversed/75" : "text-muted"}`}>
                    {[p.room, p.lat != null ? "📍 pinned" : null].filter(Boolean).join(" · ") || p.stayType}
                  </span>
                </button>
              ))}
              <button
                type="button"
                aria-pressed={placeId === ""}
                onClick={() => { setPlaceId(""); setPropertyName(""); setStayId(""); setRoom(""); setPin(null); }}
                className={`flex-none rounded-xl border-[1.5px] border-dashed px-3 text-[13px] font-semibold ${placeId === "" ? "border-ink" : "border-line"}`}
              >
                + New place
              </button>
            </div>
          </fieldset>
        )}
        <fieldset>
          <legend className={`${label} mb-2`}>Staying at</legend>
          <div className="grid grid-cols-4 gap-2">
            {STAYS.map((s) => (
              <button key={s.id} type="button" onClick={() => { setStay(s.id); if (s.id === "home") setStayId(""); }} aria-pressed={stay === s.id} className={`h-11 rounded-xl text-[13px] font-semibold ${stay === s.id ? "border-2 border-ink bg-ink text-reversed" : "border-[1.5px] border-line bg-surface"}`}>
                {s.label}
              </button>
            ))}
          </div>
        </fieldset>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="prop" className={label}>{stay === "home" ? "Area / society" : "Hotel / property name"}</label>
          <PropertyField
            id="prop"
            value={propertyName}
            stayId={stayId}
            onChange={(n, sid) => { setPropertyName(n); setStayId(sid); }}
            suggest={stay !== "home"}
            placeholder={stay === "home" ? "e.g. near Nakki Lake" : "start typing — pick your hotel from the list"}
            className={input}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="room" className={label}>Room no. or landmark</label>
          <input id="room" value={room} onChange={(e) => setRoom(e.target.value)} placeholder="Room 204 / near the gate" className={input} />
        </div>
        <LocationPin value={pin} onChange={setPin} />

        <div>
          <label htmlFor="notes" className={label}>Delivery note <span className="font-normal text-muted">(optional)</span></label>
          <input id="notes" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={300} placeholder="Call on arrival, leave at reception…" className={input} />
        </div>
      </section>

      <ClosedNotice forcedOpen={forcedOpen} />

      <section className="mt-5">
        <WhenPicker value={scheduledFor} onChange={setScheduledFor} forcedOpen={forcedOpen} />
      </section>

      {freeDrink.minPaise > 0 && (
        earned ? (
          <section className="mt-5 rounded-[18px] border-[1.5px] border-ink bg-acid/40 p-4">
            <p className="text-sm font-bold">Your free iced tea</p>
            <p className="mb-2.5 text-[13px] text-muted">On us, for an order above {formatINR(freeDrink.minPaise)}. Pick one.</p>
            <div className="flex flex-wrap gap-2">
              {freeDrink.choices.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={freeDrinkId === c.id}
                  onClick={() => setFreeDrinkId(c.id)}
                  className={`h-10 rounded-full border-[1.5px] px-4 text-[13px] font-semibold ${freeDrinkId === c.id ? "border-ink bg-ink text-reversed" : "border-ink bg-paper"}`}
                >
                  {c.name}
                </button>
              ))}
            </div>
          </section>
        ) : (
          <p className="mt-5 rounded-[14px] bg-surface px-4 py-3 text-[13px]">
            Add <b>{formatINR(freeDrink.minPaise - cart.subtotalPaise)}</b> more and get a free iced tea.
          </p>
        )
      )}

      <section className="mt-5 flex flex-col gap-2.5 rounded-[18px] bg-surface p-4 text-sm">
        <div className="flex justify-between"><span className="text-muted">Item total</span><span>{formatINR(cart.subtotalPaise, { decimals: true })}</span></div>
        {discount > 0 && (
          <div className="flex justify-between text-success"><span>{offerWins ? `Your offer · ${describeOffer(offer)}` : `Coupon ${coupon?.code}`}</span><span>−{formatINR(discount, { decimals: true })}</span></div>
        )}
        {offerWins && coupon && <p className="-mt-1 text-[12px] text-muted">Your standing offer is bigger than the coupon, so we used that.</p>}
        {offer?.kind === "free_item" && (
          <div className="flex justify-between text-success"><span>{offer.itemName} (free, your offer)</span><span>₹0</span></div>
        )}
        {earned && (
          <div className="flex justify-between text-success"><span>{freeDrink.choices.find((c) => c.id === freeDrinkId)?.name ?? "Iced tea"} (free)</span><span>₹0</span></div>
        )}
        {gst > 0 && <div className="flex justify-between"><span className="text-muted">GST 5%</span><span>{formatINR(gst, { decimals: true })}</span></div>}
        <div className="flex justify-between"><span className="text-muted">Delivery</span><span>{deliveryFeePaise ? formatINR(deliveryFeePaise) : "Free"}</span></div>
        <div className="h-px bg-line" />
        <div className="flex justify-between text-base font-bold"><span>{onAccount ? `Billed to ${onAccount}` : "To pay"}</span><span>{formatINR(total, { decimals: true })}</span></div>
      </section>

      {error && <p role="alert" className="mt-3 rounded-xl bg-error/10 px-4 py-3 text-sm font-semibold text-error">{error}</p>}

      <div className="fixed inset-x-0 bottom-0 mx-auto max-w-md border-t border-line bg-paper px-3 pb-5 pt-3">
        {!onAccount && <CouponField subtotalPaise={cart.subtotalPaise} phone={phone} applied={coupon} onChange={setCoupon} />}
        {/* Manual UPI card — the fallback only when PayU is not switched on.
            With PayU live, a copied UPI payment can't be matched to an order,
            so the gateway button takes its place. */}
        {upiId && !paymentsOn && !onAccount && <UpiInfoCard upiId={upiId} totalPaise={total} />}

        {/* A partner's guest: the order goes on the partner's account. */}
        {onAccount && (
          <button type="button" onClick={() => pay()} disabled={!valid || busy} className="flex h-[60px] w-full flex-col items-center justify-center rounded-[18px] bg-clay text-ink disabled:opacity-50">
            <span className="text-[17px] font-bold">{shut ? "Closed right now" : busy ? "Placing your order…" : "Place order"}</span>
            <span className="text-xs font-medium">
              {shut ? "Pick a delivery time above to order ahead" : room.trim() ? `Billed to ${onAccount} · nothing to pay now` : "Add your room number above"}
            </span>
          </button>
        )}

        {/* The guest's own tab, for customers the owner switched pay later on for. */}
        {canTab && (
          <div className="mb-2">
            <button
              type="button"
              onClick={() => (tabFits ? pay(false, true) : setDuesOpen(true))}
              disabled={!valid || busy}
              className="flex h-[56px] w-full flex-col items-center justify-center rounded-[16px] border-2 border-ink bg-acid/40 disabled:opacity-50"
            >
              <span className="text-[15px] font-bold">{tabFits ? `Pay later · ${formatINR(total, { decimals: true })}` : "Pay later is full"}</span>
              <span className="text-[11px] font-medium text-muted">
                {tabFits
                  ? `On your tab · ${formatINR(account!.duesPaise)} of ${formatINR(account!.limitPaise)} used`
                  : `${formatINR(account!.duesPaise)} due · tap to clear it`}
              </span>
            </button>
          </div>
        )}
        {duesOpen && account && <DuesDialog duesPaise={account.duesPaise} limitPaise={account.limitPaise} onClose={() => setDuesOpen(false)} />}

        {/* PayU online payment */}
        {paymentsOn && !onAccount && (
        <button type="button" onClick={() => { setCodBusy(false); pay(); }} disabled={!valid || busy} className="flex h-[60px] w-full flex-col items-center justify-center rounded-[18px] bg-clay text-ink disabled:opacity-50">
          <span className="text-[17px] font-bold">
            {shut ? "Closed right now" : busy ? "Opening payment…" : `Pay ${formatINR(total, { decimals: true })}`}
          </span>
          <span className="text-xs font-medium">
            {shut
              ? "Pick a delivery time above to order ahead"
              : scheduledFor
                ? "Scheduled delivery · UPI · Card · Netbanking"
                : "UPI · Card · Netbanking — secured by PayU"}
          </span>
        </button>
        )}

        {/* The way to take money with no gateway — and the backup when there
            is one and it is down. The order is confirmed and cooked; the cash
            is recorded separately when the rider actually has it. */}
        {codOn && !onAccount && (
        <button
          type="button"
          onClick={() => { setCodBusy(true); pay(true); }}
          disabled={!valid || busy}
          className={
            (paymentsOn || upiId)
              ? "mt-2 flex h-[52px] w-full flex-col items-center justify-center rounded-[16px] border-2 border-ink disabled:opacity-50"
              : "flex h-[60px] w-full flex-col items-center justify-center rounded-[18px] bg-clay text-ink disabled:opacity-50"
          }
        >
          <span className={(paymentsOn || upiId) ? "text-[15px] font-bold" : "text-[17px] font-bold"}>
            {busy && codBusy ? "Placing your order…" : shut ? "Closed right now" : `Pay on delivery · ${formatINR(total, { decimals: true })}`}
          </span>
          <span className={`text-[11px] font-medium ${(paymentsOn || upiId) ? "text-muted" : ""}`}>
            Cash or UPI to the rider at your door
          </span>
        </button>
        )}

      </div>
    </div>
  );
}
