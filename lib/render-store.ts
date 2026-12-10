// Bookkeeping for the combined-video render pipeline: which clip was last used per scene (so the
// next batch doesn't repeat it immediately) and the videos already rendered for each day. All
// written only by the render step and the Create page - nothing in the browser touches these
// tables directly.
import { del } from "@vercel/blob";
import { remove, select, upsert } from "./db.ts";
import type { Scene } from "./drive.ts";

export type RenderedVideo = {
  post_date: string;
  post_number: number;
  session: number;
  account: number;
  offer: string;
  hook_text: string;
  blob_url: string;
  entry_name?: string;
  shopping_name?: string;
  checkout_name?: string;
};

export const listRenderedVideos = (date: string) =>
  select<RenderedVideo>(
    "rendered_videos",
    `post_date=eq.${date}&select=post_date,post_number,session,account,offer,hook_text,blob_url,` +
      `entry_name,shopping_name,checkout_name&order=post_number.asc`,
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

export async function getSceneState(offer: string): Promise<Partial<Record<Scene, string>>> {
  const rows = await select<{ scene: Scene; last_file_id: string }>(
    "scene_state",
    `offer=eq.${encodeURIComponent(offer)}&select=scene,last_file_id`,
  );
  return Object.fromEntries(rows.map((r) => [r.scene, r.last_file_id]));
}

export const setSceneState = (offer: string, scene: Scene, fileId: string) =>
  upsert("scene_state", { offer, scene, last_file_id: fileId, updated_at: new Date().toISOString() }, "offer,scene");
