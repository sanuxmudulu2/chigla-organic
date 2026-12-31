"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

const INTERVAL_MS = 90_000;

// Invisible. Nudges post_analytics forward, and checks whether any posts scheduled for later
// have actually fired yet (see lib/post-log.ts's resolveScheduledSends), while someone has a page
// mounting this open - then refreshes the page's server data so the change shows up. Mounted on
// both Home and Post, since the Post page is where scheduled-post status is actually watched;
// this project's Vercel plan has no frequent cron, so a page-view/poll trigger on whichever page
// is open is the only way either of these keeps moving.
export function AnalyticsRefresher() {
  const router = useRouter();

  useEffect(() => {
    let cancelled = false;

    async function tick() {
      if (document.hidden) return;
      try {
        const res = await fetch("/api/analytics/refresh", { method: "POST" });
        const body = await res.json().catch(() => null);
        if (!cancelled && res.ok && (body?.updated > 0 || body?.scheduledResolved > 0)) router.refresh();
      } catch {
        // Best-effort - a failed refresh just means the cache stays as stale as it was.
      }
    }

    tick();
    const id = setInterval(tick, INTERVAL_MS);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [router]);

  return null;
}
