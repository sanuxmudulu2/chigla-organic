// Bookkeeping for the render pipeline: the videos already rendered for each day. Written only
// by the render step and the Create page - nothing in the browser touches this table directly.
// There's no separate "last clip used" state to track any more - clip and hook rotation are both
// derived purely from the date (see lib/render.ts), so a retry always lands on the same picks.
import { del } from "@vercel/blob";
import { remove, select, upsert } from "./db.ts";

export type RenderedVideo = {
  post_date: string;
  post_number: number;
  session: number;
  account: number;
  offer: string;
  clip_name: string;
  hook_text: string;
  blob_url: string;
};

export const listRenderedVideos = (date: string) =>
  select<RenderedVideo>(
    "rendered_videos",
    `post_date=eq.${date}&select=post_date,post_number,session,account,offer,clip_name,hook_text,blob_url&order=post_number.asc`,
  );

// Same, but every post on or after `sinceDate` - used by the Home page's viral watch table to
// look up hook text for posts across several days at once.
export const listRenderedVideosSince = (sinceDate: string) =>
  select<RenderedVideo>(
    "rendered_videos",
    `post_date=gte.${sinceDate}&select=post_date,post_number,session,account,offer,clip_name,hook_text,blob_url`,
  );

export const upsertRenderedVideo = (row: RenderedVideo) => upsert("rendered_videos", row, "post_date,post_number");

// Removes any number of rendered videos' files from Vercel Blob, then their rows - so
// re-pressing Create makes those slots again instead of leaving them "already done", and
// nothing lingers in storage.
export async function deleteRenderedVideos(date: string, postNumbers: number[]): Promise<void> {
  if (postNumbers.length === 0) return;
  const list = postNumbers.join(",");
  const rows = await select<Pick<RenderedVideo, "blob_url">>(
    "rendered_videos",
    `post_date=eq.${date}&post_number=in.(${list})&select=blob_url`,
  );
  if (rows.length) await del(rows.map((r) => r.blob_url));
  await remove("rendered_videos", `post_date=eq.${date}&post_number=in.(${list})`);
}
