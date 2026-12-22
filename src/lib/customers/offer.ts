// Pure helpers for a customer's standing offer and pay-later limit.

export type Offer =
  | { kind: "percent"; percent: number }
  | { kind: "free_item"; itemId: string; itemName: string }
  | null;

/** "10% off every order" / "Free Iced Tea with every order". */
export function describeOffer(o: Offer): string {
  if (!o) return "";
  return o.kind === "percent" ? `${o.percent}% off every order` : `Free ${o.itemName} with every order`;
}

/** Percent off the food, in whole paise, rounded down so we never over-give. */
export function percentOff(subtotalPaise: number, percent: number): number {
  if (!(percent > 0) || subtotalPaise <= 0) return 0;
  return Math.floor((subtotalPaise * Math.min(percent, 50)) / 100);
}

/** Whether an order of this total fits under the pay-later limit. */
export function fitsCredit(duesPaise: number, orderPaise: number, limitPaise: number): boolean {
  return duesPaise + orderPaise <= limitPaise;
}

/** Ten-digit Indian mobile from anything a person might type: "+91 98765-43210", "098765 43210". */
export function tenDigits(raw: string | null | undefined): string {
  const d = (raw ?? "").replace(/\D/g, "");
  const ten = d.length > 10 ? d.slice(-10) : d;
  return /^[6-9]\d{9}$/.test(ten) ? ten : "";
}

/** What the checkout knows about a returning guest on this device. */
export type CheckoutAccount = {
  name: string;
  phone: string; // ten digits
  offer: Offer;
  payLater: boolean;
  limitPaise: number;
  duesPaise: number;
  places: {
    id: string;
    label: string | null;
    stayType: "hotel" | "villa" | "homestay" | "home" | "other";
    propertyName: string | null;
    room: string | null;
    stayId: string | null;
    lat: number | null;
    lng: number | null;
    accuracy: number | null;
  }[];
};
