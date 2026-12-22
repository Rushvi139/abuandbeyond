import "server-only";
import { unstable_cache } from "next/cache";
import { dbFor, requestOutlet } from "@/lib/db";

/** A GA4 web-stream ID, as Google shows it: G- then 6-12 letters/digits. */
export const GA_ID_PATTERN = /^G-[A-Z0-9]{6,12}$/;
/** A Google Tag Manager container ID: GTM- then 6-10 letters/digits. */
export const GTM_ID_PATTERN = /^GTM-[A-Z0-9]{5,10}$/;
/** The settings box takes either kind. */
export const TRACKING_ID_PATTERN = /^(G-[A-Z0-9]{6,12}|GTM-[A-Z0-9]{5,10})$/;

/**
 * The Google Analytics ID typed into Admin → Menu → Settings, or null.
 * Cached for five minutes; saving the setting refreshes it at once.
 */
const gaFor = unstable_cache(
  async (outlet: string): Promise<string | null> => {
    try {
      const [row] = await dbFor(outlet)<{ id: string | null }[]>`select value ->> 'id' as id from settings where key = 'google_analytics'`;
      const id = row?.id?.trim().toUpperCase() ?? "";
      return TRACKING_ID_PATTERN.test(id) ? id : null;
    } catch {
      return null; // never let analytics take a page down
    }
  },
  ["google-analytics-id"],
  { revalidate: 300, tags: ["google-analytics"] },
);

/** Each outlet has its own Google Analytics property (the cache key includes the outlet). */
export const gaMeasurementId = () => gaFor(requestOutlet());
