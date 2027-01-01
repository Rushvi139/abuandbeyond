"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { MANAGERS, assertRole } from "@/lib/auth";
import { db } from "@/lib/db";

const Ids = z.array(z.string().uuid()).min(1).max(500);

/** Records that these stays were sent a message (the staff member pressed send in WhatsApp). */
export async function logOutreach(stayIds: string[], campaign: string, message: string): Promise<{ error?: string }> {
  const staff = await assertRole(MANAGERS);
  const ids = Ids.safeParse(stayIds);
  if (!ids.success) return { error: "Pick at least one stay." };
  const name = campaign.trim().slice(0, 60) || null;
  await db()`insert into stay_outreach (stay_id, staff_id, channel, campaign, message)
    select id, ${staff.id}, 'whatsapp', ${name}, ${message.slice(0, 2000)} from stays where id in ${db()(ids.data)}`;
  revalidatePath("/admin/stays");
  return {};
}

/** "Please don't message us": the stay is left out of every campaign from now on. */
export async function setNoMarketing(stayId: string, off: boolean): Promise<{ error?: string }> {
  await assertRole(MANAGERS);
  if (!z.string().uuid().safeParse(stayId).success) return { error: "Unknown stay." };
  await db()`update stays set no_marketing = ${off}, updated_at = now() where id = ${stayId}`;
  revalidatePath("/admin/stays");
  return {};
}
