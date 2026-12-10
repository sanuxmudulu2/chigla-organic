import { NextResponse } from "next/server";
import { DEFAULT_SCHEDULE, todayIn } from "@/lib/config";
import { renderToday } from "@/lib/render";
import { deleteRenderedVideo } from "@/lib/render-store";
import { getSettings } from "@/lib/settings";

export const maxDuration = 300;

// Renders today's not-yet-made combined videos for the active offer. Safe to call more than
// once: already-rendered posts are skipped, so this just fills in whatever is missing.
// Optional JSON body { count } caps how many new videos this call makes (e.g. 1 for a quick
// test), instead of filling every slot in the day's schedule.
export async function POST(req: Request) {
  const { settings } = await getSettings();
  if (!settings.activeOffer)
    return NextResponse.json({ error: "No active offer is set. Pick one in Settings first." }, { status: 400 });
  let count: number | undefined;
  try {
    const body = (await req.json()) as { count?: number };
    if (typeof body.count === "number" && Number.isFinite(body.count)) count = body.count;
  } catch {
    // No body (or not JSON) - fine, count stays undefined and every missing slot gets made.
  }
  try {
    const date = todayIn(DEFAULT_SCHEDULE.timeZone);
    const result = await renderToday(settings.activeOffer, date, settings.sessionTimes, count);
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}

// Deletes one of today's rendered videos - from Vercel Blob as well as the database - so it can
// be re-made from scratch. ?post=<post number>
export async function DELETE(req: Request) {
  const postNumber = Number(new URL(req.url).searchParams.get("post"));
  if (!Number.isInteger(postNumber) || postNumber < 1)
    return NextResponse.json({ error: "Missing or invalid post number" }, { status: 400 });
  try {
    const date = todayIn(DEFAULT_SCHEDULE.timeZone);
    await deleteRenderedVideo(date, postNumber);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
