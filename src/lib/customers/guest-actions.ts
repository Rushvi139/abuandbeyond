"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { currentCustomerId } from "@/lib/customers/session";
import { titleCase } from "@/lib/text";

/** A guest tidying their own saved places. Only ever their own: the signed cookie says whose. */
export async function removeMyPlace(id: string): Promise<{ error?: string }> {
  const me = await currentCustomerId();
  if (!me || !z.string().uuid().safeParse(id).success) return { error: "Not found." };
  await db()`delete from customer_addresses where id = ${id} and customer_id = ${me}`;
  revalidatePath("/account");
  return {};
}

export async function labelMyPlace(id: string, label: string): Promise<{ error?: string }> {
  const me = await currentCustomerId();
  if (!me || !z.string().uuid().safeParse(id).success) return { error: "Not found." };
  const l = titleCase(label).slice(0, 30) || null;
  await db()`update customer_addresses set label = ${l} where id = ${id} and customer_id = ${me}`;
  revalidatePath("/account");
  return {};
}
