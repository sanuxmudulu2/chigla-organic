import { NextResponse } from "next/server";
import { DEFAULT_SCHEDULE, todayIn } from "@/lib/config";
import { renderToday } from "@/lib/render";
import { getSettings } from "@/lib/settings";

export const maxDuration = 300;

// Renders today's not-yet-made combined videos for the active offer. Safe to call more than
// once: already-rendered posts are skipped, so this just fills in whatever is missing.
export async function POST() {
  const { settings } = await getSettings();
  if (!settings.activeOffer)
    return NextResponse.json({ error: "No active offer is set. Pick one in Settings first." }, { status: 400 });
  try {
    const date = todayIn(DEFAULT_SCHEDULE.timeZone);
    const result = await renderToday(settings.activeOffer, date, settings.sessionTimes);
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
