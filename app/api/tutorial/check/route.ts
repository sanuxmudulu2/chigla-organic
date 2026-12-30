import { NextResponse } from "next/server";
import { checkTutorialFlags } from "@/lib/tutorial";

export const maxDuration = 60;

// Rechecks a few tutorial posts and auto-reposts any that look taken down. Called from the
// browser while the Post page is open (see app/post/tutorial-refresher.tsx) - same reason as
// app/api/analytics/refresh/route.ts: no frequent cron on this project's Vercel plan.
export async function POST() {
  try {
    const result = await checkTutorialFlags();
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
