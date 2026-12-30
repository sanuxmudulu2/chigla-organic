// The tutorial (pinned explainer) post: one post per (account, platform), picked at random from
// Clips/Tutorial/<offer> - either a photo or a video, whichever that offer's folder holds.
// Viewers land here from "check my pinned post" in a normal post's caption, so there's always
// meant to be exactly one live per account - this file tracks that one post per account+platform
// and reposts it when it looks like it got taken down.
//
// Pinning itself has no API on any of these platforms - posting is automatic, pinning the result
// in-app is a one-off manual step per account (only needed again if the account's tutorial post
// changes, which is rare).
import { put } from "@vercel/blob";
import { listProfileDetails } from "./content.ts";
import { downloadFile, listOfferTutorialMedia } from "./drive.ts";
import { getPostAnalytics, uploadPhotoByUrl, uploadVideoByUrl, type Platform } from "./uploadpost.ts";
import { remove, select, upsert } from "./db.ts";

// YouTube has no equivalent of a pinned single-image post - it's a video platform, and its
// Community-post feature (which could sort of fit) isn't available to every channel and isn't
// something Upload-Post exposes. Tutorial posts are TikTok/Instagram/Facebook only.
export const TUTORIAL_PLATFORMS: Platform[] = ["tiktok", "instagram", "facebook"];

export const DEFAULT_TUTORIAL_CAPTION =
  "📌 New here? Check this post for the exact steps to claim your reward!";

export type TutorialStatus = "pending" | "success" | "failed" | "flagged";

export type TutorialPost = {
  username: string;
  platform: Platform;
  offer: string;
  media_id: string;
  media_name: string;
  media_kind: "image" | "video";
  upload_request_id: string | null;
  status: TutorialStatus;
  posted_at: string | null;
  last_checked_at: string | null;
  flagged_at: string | null;
  replaced_count: number;
  error: string | null;
};

const FIELDS =
  "username,platform,offer,media_id,media_name,media_kind,upload_request_id,status,posted_at,last_checked_at,flagged_at,replaced_count,error";

export const listTutorialPosts = () => select<TutorialPost>("tutorial_posts", `select=${FIELDS}`);

// Posts a fresh tutorial photo or video (random pick from the offer's Tutorial folder, excluding
// the one currently live for this account+platform if any) and records the result. Facebook
// needs that profile's Page ID, already on file from the Accounts page.
export async function postTutorial(
  username: string,
  platform: Platform,
  offer: string,
  caption: string = DEFAULT_TUTORIAL_CAPTION,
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
    status: "pending",
    posted_at: null,
    last_checked_at: null,
    flagged_at: null,
    replaced_count: current[0]?.replaced_count ?? 0,
    error: null,
  };

  try {
    const r =
      media.kind === "video"
        ? await uploadVideoByUrl({ user: username, platforms: [platform], title: caption, facebookPageId, async: true, videoUrl: url })
        : await uploadPhotoByUrl({ user: username, platforms: [platform], title: caption, facebookPageId, async: true, imageUrl: url });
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

// Rechecks a few of the oldest-checked, currently-"success" tutorial posts by re-fetching their
// post-analytics. A call that used to succeed and now errors is the best signal available that
// the post was taken down - no platform exposes a real "still visible?" flag, and this isn't
// confirmed to behave the same way on all four platforms, so treat a flag as "probably removed,
// worth a look" rather than certain. When one flips, a replacement is posted immediately (to the
// same offer) since that's the chosen behaviour - the account briefly has no tutorial live in
// between, same as it would if you noticed and reposted by hand.
export async function checkTutorialFlags(limit = 5): Promise<{ checked: number; flagged: number }> {
  const rows = (await listTutorialPosts())
    .filter((r) => r.status === "success" && r.upload_request_id)
    .sort((a, b) => Date.parse(a.last_checked_at ?? "1970-01-01") - Date.parse(b.last_checked_at ?? "1970-01-01"))
    .slice(0, limit);

  let flagged = 0;
  for (const row of rows) {
    const result = await getPostAnalytics(row.upload_request_id!, row.platform);
    const now = new Date().toISOString();
    if (!("error" in result)) {
      await upsert("tutorial_posts", { username: row.username, platform: row.platform, last_checked_at: now }, "username,platform");
      continue;
    }
    flagged++;
    await upsert(
      "tutorial_posts",
      { username: row.username, platform: row.platform, status: "flagged", flagged_at: now, last_checked_at: now, error: result.error },
      "username,platform",
    );
    try {
      const replacement = await postTutorial(row.username, row.platform, row.offer);
      await upsert(
        "tutorial_posts",
        { username: row.username, platform: row.platform, replaced_count: row.replaced_count + 1, status: replacement.status },
        "username,platform",
      );
    } catch {
      // The flag + the bumped replaced_count below are skipped; status stays "flagged" so it's
      // obvious from the Post page that a repost is still needed by hand.
    }
  }
  return { checked: rows.length, flagged };
}
