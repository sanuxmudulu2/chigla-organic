"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

const INTERVAL_MS = 120_000;

// Invisible. Nudges a few tutorial posts' flag-check forward while someone has the Post page
// open, auto-reposting any that look taken down, then refreshes so the new status shows up -
// same reason as app/analytics-refresher.tsx: no frequent cron on this project's Vercel plan.
export function TutorialRefresher() {
  const router = useRouter();

  useEffect(() => {
    let cancelled = false;

    async function tick() {
      if (document.hidden) return;
      try {
        const res = await fetch("/api/tutorial/check", { method: "POST" });
        const body = await res.json().catch(() => null);
        if (!cancelled && res.ok && body?.flagged > 0) router.refresh();
      } catch {
        // Best-effort - a failed check just means it's retried next tick.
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
