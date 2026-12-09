import { NextResponse } from "next/server";
import { DEFAULT_SCHEDULE, todayIn } from "@/lib/config";
import { composePostText, listCaptions, listHashtags, listProfileDetails } from "@/lib/content";
import { logPostResult } from "@/lib/post-log";
import { listRenderedVideos } from "@/lib/render-store";
import { getSettings } from "@/lib/settings";
import { PLATFORMS, uploadVideoByUrl, type Platform } from "@/lib/uploadpost";

export const maxDuration = 300;

type Body = { postNumbers: number[]; platforms: Platform[]; profiles: string[] };
type OneResult = { postNumber: number; profile: string; platform: Platform; ok: boolean; error?: string };

// Sends the chosen combined videos to the chosen accounts and platforms - used both for the
// normal daily batch and for one-off fallback resends (e.g. a post that failed on one account).
// One Upload-Post call per (post, profile, platform) so each combination gets its own real
// success/failure, logged to post_log independently.
export async function POST(req: Request) {
  const b = (await req.json()) as Partial<Body>;
  const platforms = (b.platforms ?? []).filter((p): p is Platform => PLATFORMS.includes(p));
  const postNumbers = Array.isArray(b.postNumbers) ? b.postNumbers.filter((n) => Number.isInteger(n)) : [];
  const profiles = Array.isArray(b.profiles) ? b.profiles.filter((p) => typeof p === "string" && p) : [];
  if (platforms.length === 0 || postNumbers.length === 0 || profiles.length === 0)
    return NextResponse.json({ error: "Pick at least one post, platform and account." }, { status: 400 });

  const { settings } = await getSettings();
  const date = todayIn(DEFAULT_SCHEDULE.timeZone);
  const [videos, pageIds, captions, hashtags] = await Promise.all([
    listRenderedVideos(date),
    listProfileDetails(),
    listCaptions(),
    listHashtags(),
  ]);
  const pageIdByProfile = Object.fromEntries(pageIds.map((d) => [d.username, d.facebook_page_id]));

  const results: OneResult[] = [];
  for (const postNumber of postNumbers) {
    const video = videos.find((v) => v.post_number === postNumber);
    if (!video) {
      for (const profile of profiles)
        for (const platform of platforms) results.push({ postNumber, profile, platform, ok: false, error: "Not rendered yet" });
      continue;
    }
    for (const profile of profiles) {
      for (const platform of platforms) {
        const text = composePostText(video.hook_text, captions, hashtags, settings.tagsPerPlatform[platform]);
        try {
          const facebookPageId = platform === "facebook" ? (pageIdByProfile[profile] ?? undefined) : undefined;
          const r = await uploadVideoByUrl({
            user: profile,
            platforms: [platform],
            title: text,
            description: text,
            facebookPageId,
            tiktokPrivacy: settings.tiktokPrivacy,
            youtubePrivacy: settings.youtubePrivacy,
            async: true,
            videoUrl: video.blob_url,
          });
          const errorText = r.ok ? undefined : JSON.stringify(r.body).slice(0, 500);
          results.push({ postNumber, profile, platform, ok: r.ok, error: errorText });
          await logPostResult({
            post_date: date,
            post_number: postNumber,
            platform,
            profile,
            scheduled_for: new Date().toISOString(),
            status: r.ok ? "success" : "failed",
            upload_request_id: (r.body as Record<string, unknown>)?.request_id as string | undefined,
            error: errorText,
          });
        } catch (e) {
          const error = (e as Error).message;
          results.push({ postNumber, profile, platform, ok: false, error });
          await logPostResult({
            post_date: date,
            post_number: postNumber,
            platform,
            profile,
            scheduled_for: new Date().toISOString(),
            status: "failed",
            error,
          });
        }
      }
    }
  }
  return NextResponse.json({ results });
}
