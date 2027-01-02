import { NextResponse } from "next/server";
import { DEFAULT_SCHEDULE, todayIn } from "@/lib/config";
import { composePostText, listCaptions, listHashtags, listProfileDetails } from "@/lib/content";
import { listAlreadySentTargets, logPostResult } from "@/lib/post-log";
import { listRenderedVideos } from "@/lib/render-store";
import { accountSlotForPost, buildPlan } from "@/lib/schedule";
import { getSettings } from "@/lib/settings";
import { listProfiles, PLATFORMS, uploadVideoByUrl, type Platform } from "@/lib/uploadpost";

export const maxDuration = 300;

type Body = {
  postNumbers: number[];
  platforms: Platform[];
  mode?: "connected" | "manual";
  manualAccounts?: Partial<Record<Platform, string[]>>;
};
type OneResult = { postNumber: number; profile: string; platform: Platform; ok: boolean; scheduled: boolean; error?: string };
type Skip = { postNumber: number; platform: Platform; reason: string; kind: "already-sent" | "no-account" };

// Sends the chosen combined videos out. Two modes:
// - "connected" (the default): post N always goes to whichever profile holds post N's account
//   slot (see lib/schedule.ts) - one post, one account, no cross-product. A slot with no
//   connected account on a given platform is skipped outright (not shifted onto a neighbour),
//   so a short-handed platform just gets fewer posts that day. Safe to press repeatedly: a target
//   already logged "pending" (submitted, awaiting its scheduled time) or "success" today is
//   skipped rather than resubmitted - pressing Send again just catches up on whatever's actually
//   still missing (a newly rendered video, a previously failed platform), instead of creating a
//   second, duplicate real post for everything that already went out. Before this, a second press
//   - say, because a batch's time had already passed and Send looked like it needed re-triggering
//   per batch - resent literally every selected post again, each an independent real submission;
//   pressed 3 times in a day, every session posted 3 times, on every account.
// - "manual": send exactly the chosen posts to exactly the chosen accounts per platform,
//   ignoring slot-matching and the already-sent check above - a deliberate, explicit resend to a
//   specific account, for testing or recovering a single bad post.
//
// A post due more than a few minutes from now is submitted with Upload-Post's own scheduled_date
// instead of posting immediately - Upload-Post's own servers then fire it later, at its real
// session time, with nothing on our side needing to stay open or be re-triggered. A post whose
// time has already passed (or is only moments away) is instead sent right now: better late than
// skipped, since the whole point is that a session isn't missed. It comes back 202+job_id instead
// of 200+request_id, logged as "pending" until lib/post-log.ts's resolveScheduledSends later
// confirms it actually went out.
export async function POST(req: Request) {
  const b = (await req.json()) as Partial<Body>;
  const platforms = (b.platforms ?? []).filter((p): p is Platform => PLATFORMS.includes(p));
  const postNumbers = Array.isArray(b.postNumbers) ? b.postNumbers.filter((n) => Number.isInteger(n)) : [];
  const mode = b.mode === "manual" ? "manual" : "connected";
  if (platforms.length === 0 || postNumbers.length === 0)
    return NextResponse.json({ error: "Pick at least one post and platform." }, { status: 400 });
  if (mode === "manual" && platforms.every((p) => !(b.manualAccounts?.[p]?.length)))
    return NextResponse.json({ error: "Pick at least one account for a chosen platform." }, { status: 400 });

  const { settings } = await getSettings();
  const date = todayIn(DEFAULT_SCHEDULE.timeZone);
  const plan = buildPlan({ ...DEFAULT_SCHEDULE, sessionTimes: settings.sessionTimes, staggerMinutes: settings.staggerMinutes }, date, 1);
  const MIN_LEAD_MS = 3 * 60_000; // due sooner than this - just post it now rather than schedule it
  const scheduledForPost = (postNumber: number): string | undefined => {
    const publishAt = plan[postNumber - 1]?.publishAt;
    return publishAt && Date.parse(publishAt) > Date.now() + MIN_LEAD_MS ? publishAt : undefined;
  };

  const [videos, profiles, profileDetails, captions, hashtags, alreadySent] = await Promise.all([
    listRenderedVideos(date),
    listProfiles(),
    listProfileDetails(),
    listCaptions(),
    listHashtags(),
    mode === "connected" ? listAlreadySentTargets(date) : Promise.resolve(new Set<string>()),
  ]);
  const slotByUsername = new Map(profileDetails.filter((d) => d.slot !== null).map((d) => [d.username, d.slot!]));
  const pageIdByProfile = Object.fromEntries(profileDetails.map((d) => [d.username, d.facebook_page_id]));

  // Per platform, profiles connected there (not needing reauth), ordered by slot. Profiles with
  // no slot assigned are left out of "connected" mode entirely - assign one on Accounts first.
  function connectedAccountsFor(platform: Platform): Map<number, string> {
    const out = new Map<number, string>();
    for (const p of profiles) {
      const acc = p.social_accounts?.[platform];
      if (!acc || acc.reauth_required) continue;
      const slot = slotByUsername.get(p.username);
      if (slot !== undefined) out.set(slot, p.username);
    }
    return out;
  }
  const connected = Object.fromEntries(platforms.map((p) => [p, connectedAccountsFor(p)])) as Record<Platform, Map<number, string>>;

  // (postNumber, platform) -> accounts to send this post to on that platform.
  const targets: { postNumber: number; platform: Platform; profile: string }[] = [];
  const alreadySentSkips: Skip[] = [];
  for (const postNumber of postNumbers) {
    for (const platform of platforms) {
      if (mode === "manual") {
        for (const profile of b.manualAccounts?.[platform] ?? []) targets.push({ postNumber, platform, profile });
        continue;
      }
      if (alreadySent.has(`${postNumber}|${platform}`)) {
        alreadySentSkips.push({ postNumber, platform, reason: "Already sent or scheduled today", kind: "already-sent" });
        continue;
      }
      const slot = accountSlotForPost(postNumber, DEFAULT_SCHEDULE.accounts);
      const profile = connected[platform].get(slot);
      if (profile) targets.push({ postNumber, platform, profile });
    }
  }

  const results: OneResult[] = [];
  for (const { postNumber, platform, profile } of targets) {
    const video = videos.find((v) => v.post_number === postNumber);
    if (!video) {
      results.push({ postNumber, profile, platform, ok: false, scheduled: false, error: "Not rendered yet" });
      continue;
    }
    const text = composePostText(video.hook_text, captions, hashtags, video.offer);
    const scheduledDate = scheduledForPost(postNumber);
    try {
      const facebookPageId = platform === "facebook" ? (pageIdByProfile[profile] ?? undefined) : undefined;
      const r = await uploadVideoByUrl({
        user: profile,
        platforms: [platform],
        title: text,
        facebookPageId,
        tiktokPrivacy: "PUBLIC_TO_EVERYONE",
        youtubePrivacy: "public",
        ...(scheduledDate ? { scheduledDate } : { async: true }),
        videoUrl: video.blob_url,
      });
      const body = r.body as Record<string, unknown>;
      const jobId = body?.job_id as string | undefined;
      const requestId = body?.request_id as string | undefined;
      // A scheduled request (202) is only actually trackable if Upload-Post handed back a
      // job_id - without one, resolveScheduledSends has nothing to poll and the row would sit
      // as "pending" forever even though nothing was really confirmed. Treat that as a failure,
      // with the raw response kept in `error` so it's visible instead of silently stuck.
      const scheduleBroken = Boolean(scheduledDate) && !jobId;
      const ok = r.ok && !scheduleBroken;
      const errorText = ok ? undefined : JSON.stringify(r.body).slice(0, 500);
      results.push({ postNumber, profile, platform, ok, scheduled: Boolean(scheduledDate) && ok, error: errorText });
      await logPostResult({
        post_date: date,
        post_number: postNumber,
        platform,
        profile,
        scheduled_for: scheduledDate ?? new Date().toISOString(),
        status: !ok ? "failed" : scheduledDate ? "pending" : "success",
        upload_request_id: requestId,
        job_id: ok ? jobId : undefined,
        error: errorText,
      });
    } catch (e) {
      const error = (e as Error).message;
      results.push({ postNumber, profile, platform, ok: false, scheduled: false, error });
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

  // Posts whose slot has no connected account anywhere selected aren't failures either (nothing
  // was attempted) - reported alongside alreadySentSkips so the caller can tell "sent" from each
  // flavor of "skipped".
  const noAccountSkips: Skip[] =
    mode === "connected"
      ? postNumbers.flatMap((postNumber) =>
          platforms
            .filter(
              (platform) =>
                !targets.some((t) => t.postNumber === postNumber && t.platform === platform) &&
                !alreadySent.has(`${postNumber}|${platform}`),
            )
            .map((platform) => ({
              postNumber,
              platform,
              reason: `No connected, slotted account for slot ${accountSlotForPost(postNumber, DEFAULT_SCHEDULE.accounts)}`,
              kind: "no-account" as const,
            })),
        )
      : [];

  return NextResponse.json({ results, skipped: [...alreadySentSkips, ...noAccountSkips] });
}
