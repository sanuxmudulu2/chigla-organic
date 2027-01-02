// Orchestrates the render step: for each not-yet-made post today, pick one of the Clips folder's
// 5 shared, ready-made clips (already edited and scored with audio by hand - nothing here joins
// or edits footage any more; the active offer only decides which hashtags apply, not which clips
// get used) and this slot's hook, draw the hook text on top with ffmpeg (nudging zoom/color/speed
// a little on a clip's 2nd+ use of the day, per lib/ffmpeg.ts's variationForSession), upload the
// result to Vercel Blob, and record it. See lib/scene-pick.ts (hook rotation), lib/ffmpeg.ts (the
// overlay and the per-session variation) and lib/text-overlay.ts (the hook text image).
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { put } from "@vercel/blob";
import { DEFAULT_SCHEDULE } from "./config.ts";
import { listHooks } from "./content.ts";
import { downloadFile, listClips } from "./drive.ts";
import { buildOverlayArgs, runFfmpeg, variationForSession } from "./ffmpeg.ts";
import { listRenderedVideos, upsertRenderedVideo } from "./render-store.ts";
import { hookIndexFor } from "./scene-pick.ts";
import { renderHookImage } from "./text-overlay.ts";

const CONCURRENCY = 3; // modest parallelism so a full day's batch finishes within the function's time budget

export type RenderResult = { created: number; alreadyDone: number; errors: string[] };

// Renders not-yet-rendered posts for `date`, for all (session, account) slots implied by
// `sessionTimes` and the fixed account count. Safe to call again: posts already in
// rendered_videos are skipped, so a partial or failed batch can just be retried. `count`, if
// given, caps how many new videos this call makes (e.g. 1 for a quick test) instead of filling
// every still-missing slot; later calls (with a higher or no count) fill in the rest.
//
// Clip and hook both rotate from the date alone - clip by the same `(account+session+day) %
// count` formula as lib/schedule.ts's slotFor (kept in step with it, not reused directly, since
// that one's tied to a fixed ScheduleConfig), hook by lib/scene-pick.ts's hookIndexFor - so a
// retry always lands on the exact same picks without needing any separate "last used" state.
export async function renderToday(
  offer: string,
  date: string,
  sessionTimes: string[],
  count?: number,
): Promise<RenderResult> {
  if (!offer) throw new Error("No active offer is set. Pick one on the Post page first.");
  const accounts = DEFAULT_SCHEDULE.accounts;
  const sessions = sessionTimes.length;
  const totalSlots = accounts * sessions;

  const [clips, hooks, existing] = await Promise.all([listClips(), listHooks(), listRenderedVideos(date)]);
  if (clips.length === 0) throw new Error("No clips found directly inside the Clips folder");
  const activeHooks = hooks.filter((h) => h.active);
  if (activeHooks.length === 0) throw new Error('No hooks yet - paste some in on the Text page');

  const already = new Set(existing.map((r) => r.post_number));
  const missing = Array.from({ length: totalSlots }, (_, i) => i + 1).filter((n) => !already.has(n));
  const limit = count === undefined ? missing.length : Math.max(1, Math.min(count, missing.length));
  const slots = missing.slice(0, limit);
  if (slots.length === 0) return { created: 0, alreadyDone: existing.length, errors: [] };

  // A stable integer that changes once per calendar day, so the rotation moves on daily.
  const dayNumber = Math.floor(Date.parse(`${date}T00:00:00Z`) / 86_400_000);

  const tmp = await mkdtemp(path.join(os.tmpdir(), "chigla-"));
  const errors: string[] = [];
  let created = 0;
  try {
    let cursor = 0;
    async function worker() {
      while (cursor < slots.length) {
        const i = cursor++;
        const postNumber = slots[i];
        const session = Math.floor((postNumber - 1) / accounts);
        const account = (postNumber - 1) % accounts;
        try {
          const clip = clips[(account + session + dayNumber) % clips.length];
          const hook = activeHooks[hookIndexFor(dayNumber, session, account, accounts, activeHooks.length)];

          const blob = await downloadFile(clip.id);
          const inputPath = path.join(tmp, `${postNumber}-in.mp4`);
          await writeFile(inputPath, Buffer.from(await blob.arrayBuffer()));

          const overlayPath = path.join(tmp, `${postNumber}-overlay.png`);
          await writeFile(overlayPath, renderHookImage(hook.text));

          const outPath = path.join(tmp, `${postNumber}-out.mp4`);
          await runFfmpeg(buildOverlayArgs(inputPath, overlayPath, outPath, variationForSession(session)));

          const bytes = await readFile(outPath);
          const { url } = await put(`organic/${date}/post-${postNumber}.mp4`, bytes, {
            access: "public",
            addRandomSuffix: false,
            contentType: "video/mp4",
          });

          await upsertRenderedVideo({
            post_date: date,
            post_number: postNumber,
            session,
            account,
            offer,
            clip_name: clip.name,
            hook_text: hook.text,
            blob_url: url,
          });
          created++;
        } catch (e) {
          errors.push(`Post ${postNumber}: ${(e as Error).message}`);
        }
      }
    }
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
  return { created, alreadyDone: existing.length, errors };
}
