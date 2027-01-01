import { NextResponse } from "next/server";
import { DEFAULT_SCHEDULE, todayIn } from "@/lib/config";
import { refreshStalePostAnalytics } from "@/lib/post-analytics";
import { debugTodayRows, resolveScheduledSends } from "@/lib/post-log";

export const maxDuration = 60;

// Refreshes a few of the stalest posts' view/like counts from Upload-Post, and checks whether any
// posts scheduled for later have actually fired yet (see lib/post-log.ts). Called from the
// browser while the Home page is open (see app/analytics-refresher.tsx) - there's no frequent
// cron on this project's Vercel plan, so this is the only thing that keeps either of them moving.
export async function POST() {
  const today = todayIn(DEFAULT_SCHEDULE.timeZone);
  const sinceDate = new Date(Date.parse(`${today}T00:00:00Z`) - 7 * 86_400_000).toISOString().slice(0, 10);
  try {
    const [analytics, scheduled, rows] = await Promise.all([
      refreshStalePostAnalytics(sinceDate),
      resolveScheduledSends(),
      debugTodayRows(today),
    ]);
    return NextResponse.json({
      ...analytics,
      scheduledChecked: scheduled.checked,
      scheduledResolved: scheduled.resolved,
      scheduledDebug: scheduled.debug,
      todayRows: rows,
    });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
