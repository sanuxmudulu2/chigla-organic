import { NextResponse } from "next/server";
import { checkTutorialFlags, refreshTutorialLinks } from "@/lib/tutorial";

export const maxDuration = 60;

// Rechecks a few tutorial posts for flagging, and looks up a few real post links that haven't
// resolved yet. Called from the browser while a page with the Tutorials section is open (see
// app/post/tutorial-refresher.tsx) - same reason as app/api/analytics/refresh/route.ts: no
// frequent cron on this project's Vercel plan.
export async function POST() {
  try {
    const [flags, links] = await Promise.all([checkTutorialFlags(), refreshTutorialLinks()]);
    return NextResponse.json({ ...flags, linksResolved: links.resolved });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
