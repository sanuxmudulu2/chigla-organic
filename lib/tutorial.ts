// The tutorial (pinned explainer) post: one post per (account, platform), picked at random from
// Clips/Tutorial/<offer> - either a photo or a video, whichever that offer's folder holds.
// Viewers land here from "check my pinned post" in a normal post's caption, so there's always
// meant to be exactly one live per account - this file tracks that one post per account+platform
// and flags it when it looks like it got taken down, so you can go pin/privatize/replace it by
// hand. Pinning, privatizing an old post, and deleting are all manual, in-app steps on every one
// of these platforms - none of it is exposed through any API (TikTok's own, or Upload-Post's).
import { put } from "@vercel/blob";
import { listProfileDetails } from "./content.ts";
import { downloadFile, listOfferTutorialMedia } from "./drive.ts";
import { sumViewsByProfilePlatform } from "./post-analytics.ts";
import {
  extractPlatformResult,
  getPostAnalytics,
  uploadPhotoByUrl,
  uploadStatus,
  uploadVideoByUrl,
  type Platform,
} from "./uploadpost.ts";
import { remove, select, upsert } from "./db.ts";

// YouTube has no equivalent of a pinned single-image post - it's a video platform, and its
// Community-post feature (which could sort of fit) isn't available to every channel and isn't
// something Upload-Post exposes. Tutorial posts are TikTok/Instagram/Facebook only.
export const TUTORIAL_PLATFORMS: Platform[] = ["tiktok", "instagram", "facebook"];

// Picked fresh (not stored) each time a tutorial is posted without an explicit caption.
const TUTORIAL_CAPTIONS = ["Thank me later", "❤️", ""];
export const randomTutorialCaption = () => TUTORIAL_CAPTIONS[Math.floor(Math.random() * TUTORIAL_CAPTIONS.length)];

export type TutorialStatus = "pending" | "success" | "failed" | "flagged";

export type TutorialPost = {
  username: string;
  platform: Platform;
  offer: string;
  media_id: string;
  media_name: string;
  media_kind: "image" | "video";
  upload_request_id: string | null;
  post_url: string | null;
  platform_post_id: string | null;
  post_id_resolved_late: boolean;
  status: TutorialStatus;
  posted_at: string | null;
  last_checked_at: string | null;
  flagged_at: string | null;
  replaced_count: number;
  last_views: number | null;
  last_likes: number | null;
  views_baseline: number;
  tutorial_views_baseline: number | null;
  error: string | null;
};

const FIELDS =
  "username,platform,offer,media_id,media_name,media_kind,upload_request_id,post_url,platform_post_id," +
  "post_id_resolved_late,status,posted_at,last_checked_at,flagged_at,replaced_count,last_views,last_likes," +
  "views_baseline,tutorial_views_baseline,error";

export const listTutorialPosts = () => select<TutorialPost>("tutorial_posts", `select=${FIELDS}`);

// Posts a fresh tutorial photo or video (random pick from the offer's Tutorial folder, excluding
// the one currently live for this account+platform if any) and records the result - overwriting
// whatever was tracked before for this (username, platform), so the new post becomes "the"
// tutorial and the old one is simply no longer tracked (you privatize/delete the old one by hand;
// see the module comment for why that can't be automated).
export async function postTutorial(
  username: string,
  platform: Platform,
  offer: string,
  caption: string = randomTutorialCaption(),
): Promise<TutorialPost> {
  const [media, current, profileDetails] = await Promise.all([
    listOfferTutorialMedia(offer),
    select<TutorialPost>("tutorial_posts", `username=eq.${encodeURIComponent(username)}&platform=eq.${platform}&select=${FIELDS}`),
    listProfileDetails(),
  ]);
  if (media.files.length === 0) throw new Error(`No media in the "Tutorial" folder for ${offer}`);

  const currentMediaId = current[0]?.media_id;
  const pool = media.files.length > 1 ? media.files.filter((f) => f.id !== currentMediaId) : media.files;
  const file = pool[Math.floor(Math.random() * pool.length)];

  const blob = await downloadFile(file.id);
  const bytes = Buffer.from(await blob.arrayBuffer());
  const ext = file.name.includes(".") ? file.name.slice(file.name.lastIndexOf(".")) : media.kind === "video" ? ".mp4" : ".jpg";
  const { url } = await put(`organic/tutorial/${username}-${platform}-${Date.now()}${ext}`, bytes, {
    access: "public",
    addRandomSuffix: false,
    contentType: file.mimeType,
  });

  const facebookPageId =
    platform === "facebook" ? profileDetails.find((d) => d.username === username)?.facebook_page_id ?? undefined : undefined;

  const base: TutorialPost = {
    username,
    platform,
    offer,
    media_id: file.id,
    media_name: file.name,
    media_kind: media.kind,
    upload_request_id: null,
    post_url: null,
    platform_post_id: null,
    post_id_resolved_late: false,
    status: "pending",
    posted_at: null,
    last_checked_at: null,
    flagged_at: null,
    replaced_count: current[0] ? current[0].replaced_count + 1 : 0,
    last_views: null,
    last_likes: null,
    views_baseline: 0,
    tutorial_views_baseline: null,
    error: null,
  };

  try {
    const r =
      media.kind === "video"
        ? await uploadVideoByUrl({ user: username, platforms: [platform], title: caption, facebookPageId, tiktokPrivacy: "PUBLIC_TO_EVERYONE", async: true, videoUrl: url })
        : await uploadPhotoByUrl({ user: username, platforms: [platform], title: caption, facebookPageId, tiktokPrivacy: "PUBLIC_TO_EVERYONE", async: true, imageUrl: url });
    const row: TutorialPost = {
      ...base,
      upload_request_id: (r.body as Record<string, unknown>)?.request_id as string | undefined ?? null,
      status: r.ok ? "success" : "failed",
      posted_at: r.ok ? new Date().toISOString() : null,
      error: r.ok ? null : JSON.stringify(r.body).slice(0, 500),
    };
    await upsert("tutorial_posts", row, "username,platform");
    return row;
  } catch (e) {
    const row: TutorialPost = { ...base, status: "failed", error: (e as Error).message };
    await upsert("tutorial_posts", row, "username,platform");
    return row;
  }
}

export const deleteTutorialPost = (username: string, platform: Platform) =>
  remove("tutorial_posts", `username=eq.${encodeURIComponent(username)}&platform=eq.${platform}`);

// Fills in each tutorial post's real platform post_id/post_url once the platform has released it
// (TikTok in particular can take hours - see lib/uploadpost.ts). Safe to call repeatedly: rows
// that already resolved are skipped.
export async function refreshTutorialLinks(limit = 5): Promise<{ checked: number; resolved: number }> {
  const rows = (await listTutorialPosts()).filter((r) => r.status === "success" && r.upload_request_id && !r.post_url).slice(0, limit);
  let resolved = 0;
  for (const row of rows) {
    const { ok, body } = await uploadStatus({ requestId: row.upload_request_id! });
    if (!ok) continue;
    const result = extractPlatformResult(body, row.platform);
    if (!result?.post_url && !result?.platform_post_id) continue;
    await upsert(
      "tutorial_posts",
      {
        username: row.username,
        platform: row.platform,
        post_url: result.post_url ?? null,
        platform_post_id: result.platform_post_id ?? null,
        post_id_resolved_late: Boolean(result.post_id_resolved_late),
      },
      "username,platform",
    );
    resolved++;
  }
  return { checked: rows.length, resolved };
}

// Two independent signals, either of which marks a tutorial post "flagged" (probably taken down -
// no platform exposes a real "is this still visible?" flag, so both are best-effort heuristics,
// not certainties):
//
// A) A post-analytics call that used to succeed and now errors - the most direct signal there is.
// B) The account's total views across its regular posts have grown by `viewsPerCheck` (default
//    500) since the last check, but the tutorial post itself gained zero views in that time. The
//    idea: a steady trickle of profile visits should produce at least an occasional tutorial view
//    if the tutorial is actually visible; total silence despite real traffic elsewhere suggests
//    it isn't. Both signals are checked from the same single analytics call per row (not two),
//    so this doesn't cost any extra API requests over the old version.
//
// Flagging no longer auto-reposts a replacement (neither pinning nor privatizing the old post can
// be done through any API - see the module comment) - it just marks the row so you can go handle
// it by hand, then press Post again for that account to track the replacement.
export async function checkTutorialFlags(limit = 5, viewsPerCheck = 500): Promise<{ checked: number; flagged: number }> {
  const rows = (await listTutorialPosts())
    .filter((r) => r.status === "success" && r.upload_request_id)
    .sort((a, b) => Date.parse(a.last_checked_at ?? "1970-01-01") - Date.parse(b.last_checked_at ?? "1970-01-01"))
    .slice(0, limit);
  if (rows.length === 0) return { checked: 0, flagged: 0 };

  const sinceDate = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
  const totalsByKey = await sumViewsByProfilePlatform(sinceDate);

  let flagged = 0;
  for (const row of rows) {
    const result = await getPostAnalytics(row.upload_request_id!, row.platform);
    const now = new Date().toISOString();

    if ("error" in result) {
      flagged++;
      await upsert(
        "tutorial_posts",
        { username: row.username, platform: row.platform, status: "flagged", flagged_at: now, last_checked_at: now, error: result.error },
        "username,platform",
      );
      continue;
    }

    await upsert(
      "tutorial_posts",
      { username: row.username, platform: row.platform, last_views: result.views, last_likes: result.likes },
      "username,platform",
    );

    const totalViews = totalsByKey.get(`${row.username}|${row.platform}`) ?? 0;
    if (row.tutorial_views_baseline === null) {
      // First time this row's been checked under the new heuristic - just establish a starting
      // point, nothing to compare against yet.
      await upsert(
        "tutorial_posts",
        { username: row.username, platform: row.platform, views_baseline: totalViews, tutorial_views_baseline: result.views, last_checked_at: now },
        "username,platform",
      );
      continue;
    }

    const deltaTotal = totalViews - row.views_baseline;
    if (deltaTotal < viewsPerCheck) {
      await upsert("tutorial_posts", { username: row.username, platform: row.platform, last_checked_at: now }, "username,platform");
      continue;
    }

    const deltaTutorial = result.views - row.tutorial_views_baseline;
    if (deltaTutorial < 1) {
      flagged++;
      await upsert(
        "tutorial_posts",
        { username: row.username, platform: row.platform, status: "flagged", flagged_at: now, last_checked_at: now },
        "username,platform",
      );
    } else {
      await upsert(
        "tutorial_posts",
        { username: row.username, platform: row.platform, views_baseline: totalViews, tutorial_views_baseline: result.views, last_checked_at: now },
        "username,platform",
      );
    }
  }
  return { checked: rows.length, flagged };
}
