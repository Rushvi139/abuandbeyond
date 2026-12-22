"use server";

import { z } from "zod";
import { assertRole } from "@/lib/auth";
import { db } from "@/lib/db";
import { OPEN_DUES } from "@/lib/customers/account";
import { describeOffer, type Offer } from "@/lib/customers/offer";

export type CustomerHit = {
  id: string;
  name: string;
  phone: string; // ten digits
  orders: number;
  offer: string;
  payLater: boolean;
  duesPaise: number;
  limitPaise: number;
  places: { id: string; stayType: string; propertyName: string; room: string | null; stayId: string | null }[];
};

/**
 * Who is this? For New Order: matches by any part of the phone number or the
 * name (start of a word first), returning guests with most orders first.
 */
export async function suggestCustomers(raw: string): Promise<CustomerHit[]> {
  await assertRole(["owner", "manager", "kitchen"]);
  const q = z.string().trim().max(40).parse(raw);
  const digits = q.replace(/\D/g, "");
  const words = q.replace(/[^\p{L}\s]/gu, " ").trim();
  if (digits.length < 3 && words.length < 2) return [];
  const sql = db();
  const rows = await sql<(Omit<CustomerHit, "offer"> & { kind: string | null; pct: number | null; item: string | null })[]>`
    select c.id, coalesce(c.name, 'Guest') as name, right(c.phone, 10) as phone,
      (select count(*)::int from orders o where o.customer_id = c.id and o.status not in ('pending_payment', 'payment_failed')) as orders,
      c.offer_kind as kind, c.offer_percent as pct, m.name as item, c.pay_later as "payLater", c.credit_limit_paise::bigint as "limitPaise",
      (select coalesce(sum(total_paise), 0)::bigint from orders where customer_id = c.id and ${sql.unsafe(OPEN_DUES)}) as "duesPaise",
      coalesce((select json_agg(json_build_object('id', a.id, 'stayType', a.stay_type, 'propertyName', a.property_name, 'room', a.room_or_landmark, 'stayId', a.stay_id) order by a.last_used_at desc)
        from (select * from customer_addresses where customer_id = c.id order by last_used_at desc limit 4) a), '[]') as places
    from customers c left join menu_items m on m.id = c.offer_item_id
    where c.phone <> '0000000000' and (
      (${digits.length >= 3} and c.phone like ${"%" + digits + "%"})
      or (${words.length >= 2} and (c.name ilike ${words + "%"} or c.name ilike ${"% " + words + "%"}))
    )
    order by (c.name ilike ${words + "%"}) desc, orders desc, c.created_at desc
    limit 6`;
  return rows.map(({ kind, pct, item, ...r }) => {
    const offer: Offer = kind === "percent" && pct ? { kind: "percent", percent: pct } : kind === "free_item" && item ? { kind: "free_item", itemId: "", itemName: item } : null;
    return { ...r, duesPaise: Number(r.duesPaise), limitPaise: Number(r.limitPaise), offer: describeOffer(offer) };
  });
}
