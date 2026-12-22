import "server-only";
import { unstable_cache } from "next/cache";
import { db } from "@/lib/db";

/** A GA4 web-stream ID, as Google shows it: G- then 6-12 letters/digits. */
export const GA_ID_PATTERN = /^G-[A-Z0-9]{6,12}$/;

/**
 * The Google Analytics ID typed into Admin → Menu → Settings, or null.
 * Cached for five minutes; saving the setting refreshes it at once.
 */
export const gaMeasurementId = unstable_cache(
  async (): Promise<string | null> => {
    try {
      const [row] = await db()<{ id: string | null }[]>`select value ->> 'id' as id from settings where key = 'google_analytics'`;
      const id = row?.id?.trim().toUpperCase() ?? "";
      return GA_ID_PATTERN.test(id) ? id : null;
    } catch {
      return null; // never let analytics take a page down
    }
  },
  ["google-analytics-id"],
  { revalidate: 300, tags: ["google-analytics"] },
);
