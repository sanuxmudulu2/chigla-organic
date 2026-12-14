"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

const INTERVAL_MS = 90_000;

// Invisible. Nudges post_analytics forward while someone has the Home page open, then refreshes
// the page's server data so the new numbers show up - this project's Vercel plan has no frequent
// cron, so a page-view/poll trigger is the only way to keep the cache from going stale.
export function AnalyticsRefresher() {
  const router = useRouter();

  useEffect(() => {
    let cancelled = false;

    async function tick() {
      if (document.hidden) return;
      try {
        const res = await fetch("/api/analytics/refresh", { method: "POST" });
        const body = await res.json().catch(() => null);
        if (!cancelled && res.ok && body?.updated > 0) router.refresh();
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
