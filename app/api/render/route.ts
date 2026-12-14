import { NextResponse } from "next/server";
import { DEFAULT_SCHEDULE, todayIn } from "@/lib/config";
import { renderToday } from "@/lib/render";
import { deleteRenderedVideos } from "@/lib/render-store";
import { getSettings } from "@/lib/settings";

export const maxDuration = 300;

// Renders today's not-yet-made combined videos for the active offer + product. Safe to call
// more than once: already-rendered posts are skipped, so this just fills in whatever is missing.
// Optional JSON body { count } caps how many new videos this call makes (e.g. 1 for a quick
// test), instead of filling every slot in the day's schedule.
export async function POST(req: Request) {
  const { settings } = await getSettings();
  if (!settings.activeOffer)
    return NextResponse.json({ error: "No active offer is set. Pick one in Settings first." }, { status: 400 });
  if (!settings.activeProduct)
    return NextResponse.json({ error: "No active product is set. Pick one on the Post page first." }, { status: 400 });
  let count: number | undefined;
  try {
    const body = (await req.json()) as { count?: number };
    if (typeof body.count === "number" && Number.isFinite(body.count)) count = body.count;
  } catch {
    // No body (or not JSON) - fine, count stays undefined and every missing slot gets made.
  }
  try {
    const date = todayIn(DEFAULT_SCHEDULE.timeZone);
    const result = await renderToday(
      settings.activeOffer,
      settings.activeProduct,
      date,
      settings.sessionTimes,
      settings.unboxingCount,
      count,
    );
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}

// Deletes any number of today's rendered videos at once - from Vercel Blob as well as the
// database - so those slots can be made again. Body: { posts: number[] }
export async function DELETE(req: Request) {
  let posts: number[] = [];
  try {
    const body = (await req.json()) as { posts?: unknown };
    if (Array.isArray(body.posts)) posts = body.posts.filter((n): n is number => Number.isInteger(n) && n > 0);
  } catch {
    // No body (or not JSON) - posts stays empty, handled below.
  }
  if (posts.length === 0) return NextResponse.json({ error: "No posts selected" }, { status: 400 });
  try {
    const date = todayIn(DEFAULT_SCHEDULE.timeZone);
    await deleteRenderedVideos(date, posts);
    return NextResponse.json({ ok: true, deleted: posts.length });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
