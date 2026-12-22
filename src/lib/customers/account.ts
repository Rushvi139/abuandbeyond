import "server-only";
import type { Sql } from "postgres";
import { db } from "@/lib/db";
import type { Offer } from "@/lib/customers/offer";

export type SavedPlace = {
  id: string;
  label: string | null;
  stayType: "hotel" | "villa" | "homestay" | "home" | "other";
  propertyName: string | null;
  room: string | null;
  stayId: string | null;
  lat: number | null;
  lng: number | null;
  accuracy: number | null;
  lastUsedAt: string;
};

export type Account = {
  id: string;
  name: string | null;
  phone: string;
  offer: Offer;
  payLater: boolean;
  limitPaise: number;
  duesPaise: number;
  places: SavedPlace[];
};

/** Pay-later orders the kitchen has confirmed and nobody has paid for yet. */
export const OPEN_DUES = `payment_mode = 'pay_later' and collected_at is null and status not in ('pending_payment', 'payment_failed', 'cancelled')`;

export async function duesOf(customerId: string, sql: Sql = db()): Promise<number> {
  const [r] = await sql<{ n: number }[]>`
    select coalesce(sum(total_paise), 0)::bigint as n from orders where customer_id = ${customerId} and ${sql.unsafe(OPEN_DUES)}`;
  return Number(r?.n ?? 0);
}

export async function savedPlaces(customerId: string, sql: Sql = db()): Promise<SavedPlace[]> {
  return sql<SavedPlace[]>`
    select id, label, stay_type as "stayType", property_name as "propertyName", room_or_landmark as room, stay_id as "stayId",
      lat, lng, accuracy_m as accuracy, last_used_at as "lastUsedAt"
    from customer_addresses where customer_id = ${customerId}
    order by last_used_at desc limit 8`;
}

/** Everything a returning guest (or the person taking their order) needs. */
export async function accountOf(customerId: string, sql: Sql = db()): Promise<Account | null> {
  const [c] = await sql<{ id: string; name: string | null; phone: string; kind: string | null; pct: number | null; itemId: string | null; itemName: string | null; payLater: boolean; limit: number }[]>`
    select c.id, c.name, c.phone, c.offer_kind as kind, c.offer_percent as pct, c.offer_item_id as "itemId", m.name as "itemName",
      c.pay_later as "payLater", c.credit_limit_paise::bigint as limit
    from customers c left join menu_items m on m.id = c.offer_item_id and m.active
    where c.id = ${customerId}`;
  if (!c) return null;
  const offer: Offer =
    c.kind === "percent" && c.pct ? { kind: "percent", percent: c.pct } : c.kind === "free_item" && c.itemId && c.itemName ? { kind: "free_item", itemId: c.itemId, itemName: c.itemName } : null;
  const [duesPaise, places] = await Promise.all([duesOf(c.id, sql), savedPlaces(c.id, sql)]);
  return { id: c.id, name: c.name, phone: c.phone, offer, payLater: c.payLater, limitPaise: Number(c.limit), duesPaise, places };
}

/** Remembers where an order went, so the guest can pick it next time. */
export async function rememberPlace(
  tx: Sql,
  customerId: string,
  p: { stayType: string; propertyName?: string | null; room?: string | null; stayId?: string | null; lat?: number | null; lng?: number | null; accuracy?: number | null },
) {
  const name = (p.propertyName ?? "").trim();
  if (!name || p.stayType === "other") return;
  const room = (p.room ?? "").trim() || null;
  await tx`
    insert into customer_addresses (customer_id, stay_type, property_name, room_or_landmark, stay_id, lat, lng, accuracy_m)
    values (${customerId}, ${p.stayType}, ${name}, ${room}, ${p.stayId || null}, ${p.lat ?? null}, ${p.lng ?? null}, ${p.accuracy != null ? Math.round(p.accuracy) : null})
    on conflict (customer_id, lower(coalesce(property_name, '')), lower(coalesce(room_or_landmark, ''))) do update set
      uses = customer_addresses.uses + 1,
      last_used_at = now(),
      stay_type = excluded.stay_type,
      stay_id = coalesce(excluded.stay_id, customer_addresses.stay_id),
      -- A fresh pin replaces an old one only when it is at least as precise.
      lat = case when excluded.lat is not null and (customer_addresses.lat is null or coalesce(excluded.accuracy_m, 9999) <= coalesce(customer_addresses.accuracy_m, 9999)) then excluded.lat else customer_addresses.lat end,
      lng = case when excluded.lat is not null and (customer_addresses.lat is null or coalesce(excluded.accuracy_m, 9999) <= coalesce(customer_addresses.accuracy_m, 9999)) then excluded.lng else customer_addresses.lng end,
      accuracy_m = case when excluded.lat is not null and (customer_addresses.lat is null or coalesce(excluded.accuracy_m, 9999) <= coalesce(customer_addresses.accuracy_m, 9999)) then excluded.accuracy_m else customer_addresses.accuracy_m end`;
}

/**
 * Marks open pay-later orders as paid, oldest first, up to `amountPaise`.
 * Writes a payments row for each so the books reconcile like any other order.
 */
export async function settleDuesOrders(
  tx: Sql,
  customerId: string,
  amountPaise: number,
  pay: { gateway: string; ref: string; method: string | null; staffId?: string | null },
): Promise<number> {
  const open = await tx<{ id: string; total: number }[]>`
    select id, total_paise::bigint as total from orders where customer_id = ${customerId} and ${tx.unsafe(OPEN_DUES)}
    order by created_at for update`;
  let left = amountPaise;
  let cleared = 0;
  for (const o of open) {
    const t = Number(o.total);
    if (t > left) break;
    left -= t;
    cleared++;
    await tx`update orders set collected_at = now(), collected_by = ${pay.staffId ?? null} where id = ${o.id}`;
    await tx`insert into payments (order_id, gateway, gateway_order_id, gateway_payment_id, status, amount_paise, method)
      values (${o.id}, ${pay.gateway}, ${pay.ref}, ${pay.ref + ":" + o.id}, 'captured', ${t}, ${pay.method})
      on conflict (gateway_payment_id) do nothing`;
  }
  return cleared;
}
