import { NextResponse } from "next/server";
import { postTutorial, TUTORIAL_PLATFORMS } from "@/lib/tutorial";
import type { Platform } from "@/lib/uploadpost";

export const maxDuration = 60;

// Posts one fresh tutorial image to one account on one platform - used both for the initial
// post and for a manual repost (e.g. you noticed it got taken down before the automatic check did).
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { username?: string; platform?: string; offer?: string };
  const { username, offer } = body;
  const platform = body.platform as Platform | undefined;
  if (!username || !platform || !TUTORIAL_PLATFORMS.includes(platform) || !offer)
    return NextResponse.json({ error: "Need username, platform (tiktok/instagram/facebook) and offer." }, { status: 400 });
  try {
    const row = await postTutorial(username, platform, offer);
    return NextResponse.json(row);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
