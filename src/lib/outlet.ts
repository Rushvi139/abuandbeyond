import "server-only";
import { cache } from "react";
import { dbShared, requestOutlet } from "@/lib/db";
import { HOME_OUTLET } from "@/lib/outlet-core";

export type OutletInfo = {
  id: string;
  name: string;
  shortName: string;
  city: string;
  siteUrl: string | null;
  logoDir: string;
  vegOnly: boolean;
  tagline: string | null;
};

const ABU: OutletInfo = {
  id: HOME_OUTLET, name: "Abu & Beyond", shortName: "Abu", city: "Mount Abu",
  siteUrl: "https://abuandbeyond.in", logoDir: "/brand", vegOnly: false, tagline: null,
};

/** The outlet this request is for, with its brand. Falls back to Abu if the table can't be read. */
export const currentOutlet = cache(async (): Promise<OutletInfo> => {
  const id = requestOutlet();
  try {
    const [o] = await dbShared()<OutletInfo[]>`
      select id, name, short_name as "shortName", city, site_url as "siteUrl", logo_dir as "logoDir", veg_only as "vegOnly", tagline
      from public.outlets where id = ${id}`;
    return o ?? ABU;
  } catch {
    return ABU;
  }
});

/** A logo file for this outlet, e.g. logo(o, "patch-primary.png"). */
export const logo = (o: Pick<OutletInfo, "logoDir">, file: string) => `${o.logoDir}/${file}`;
