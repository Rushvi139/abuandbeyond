import "server-only";
import { unstable_cache } from "next/cache";
import { dbFor, requestOutlet } from "@/lib/db";

/** A GA4 web-stream ID, as Google shows it: G- then 6-12 letters/digits. */
export const GA_ID_PATTERN = /^G-[A-Z0-9]{6,12}$/;

/**
 * The Google Analytics ID typed into Admin → Menu → Settings, or null.
 * Cached for five minutes; saving the setting refreshes it at once.
 */
const gaFor = unstable_cache(
  async (outlet: string): Promise<string | null> => {
    try {
      const [row] = await dbFor(outlet)<{ id: string | null }[]>`select value ->> 'id' as id from settings where key = 'google_analytics'`;
      const id = row?.id?.trim().toUpperCase() ?? "";
      return GA_ID_PATTERN.test(id) ? id : null;
    } catch {
      return null; // never let analytics take a page down
    }
  },
  ["google-analytics-id"],
  { revalidate: 300, tags: ["google-analytics"] },
);

/** Each outlet has its own Google Analytics property (the cache key includes the outlet). */
export const gaMeasurementId = () => gaFor(requestOutlet());
