import { CheckoutScreen } from "@/components/store/checkout-screen";
import { payuConfigured } from "@/lib/payments/payu";
import { whatsappConfigured } from "@/lib/whatsapp/client";
import { messageSettings } from "@/lib/whatsapp/settings";
import { codAllowed } from "@/lib/orders/cod";
import { getUpiId, getKitchenOverride } from "@/lib/orders/override-actions";
import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { creditPartnerBySlug } from "@/lib/partners/queries";
import { SOURCE_COOKIE, isSlug } from "@/lib/partners/source";
import { getFreeDrink } from "@/lib/orders/free-drink";
import { currentCustomerId } from "@/lib/customers/session";
import { accountOf } from "@/lib/customers/account";
import type { CheckoutAccount } from "@/lib/customers/offer";

export const metadata = { title: "Your order — Abu & Beyond" };
export const dynamic = "force-dynamic";

export default async function CheckoutPage({ searchParams }: { searchParams: Promise<{ src?: string }> }) {
  const { src: fromUrl } = await searchParams;
  // The QR's ?src= rides in on the menu page; by checkout it is in the cookie.
  const fromCookie = (await cookies()).get(SOURCE_COOKIE)?.value;
  const src = isSlug(fromUrl) ? fromUrl : isSlug(fromCookie) ? fromCookie : undefined;
  let fee = 0;
  try {
    const [row] = await db()<{ value: number }[]>`select value from settings where key = 'delivery_fee_paise'`;
    fee = Number(row?.value) || 0;
  } catch {}
  const [upiId, kitchenOverride, freeDrink, partner] = await Promise.all([getUpiId(), getKitchenOverride(), getFreeDrink(), creditPartnerBySlug(src)]);
  const guestId = await currentCustomerId();
  const acc = guestId ? await accountOf(guestId).catch(() => null) : null;
  const account: CheckoutAccount | null = acc
    ? {
        name: acc.name ?? "", phone: acc.phone.replace(/^\+91/, ""), offer: acc.offer, payLater: acc.payLater,
        limitPaise: acc.limitPaise, duesPaise: acc.duesPaise,
        places: acc.places.map((p) => ({ id: p.id, label: p.label, stayType: p.stayType, propertyName: p.propertyName, room: p.room, stayId: p.stayId, lat: p.lat, lng: p.lng, accuracy: p.accuracy })),
      }
    : null;
  return <CheckoutScreen account={account} deliveryFeePaise={fee} sourceRef={src} paymentsOn={payuConfigured()} codOn={await codAllowed()} upiId={upiId} kitchenOverride={kitchenOverride} freeDrink={freeDrink} onAccount={partner?.name ?? null} whatsappOn={whatsappConfigured() && (await messageSettings()).mode === "live"} />;
}
