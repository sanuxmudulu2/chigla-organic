// Orchestrates the combined-video render step: pick clips + a hook for each not-yet-rendered
// post today, join them with ffmpeg, draw the hook text on top, upload the result to Vercel
// Blob, and record it. See lib/scene-pick.ts (pure selection logic), lib/ffmpeg.ts (the actual
// video join) and lib/text-overlay.ts (the hook text image).
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { put } from "@vercel/blob";
import { DEFAULT_SCHEDULE } from "./config.ts";
import { listHooks } from "./content.ts";
import { downloadFile, listSceneClips, REQUIRED_SCENES, type DriveVideo } from "./drive.ts";
import { buildJoinArgs, runFfmpeg } from "./ffmpeg.ts";
import { getSceneState, listRenderedVideos, setSceneState, upsertRenderedVideo } from "./render-store.ts";
import { cyclePicks, hookIndexFor, videoTypePattern } from "./scene-pick.ts";
import { renderHookImage } from "./text-overlay.ts";

const CONCURRENCY = 3; // modest parallelism so a 25-video batch finishes within the function's time budget

export type RenderResult = { created: number; alreadyDone: number; errors: string[] };

const findVideo = (pool: DriveVideo[], id: string | undefined) => (id ? pool.find((v) => v.id === id) : undefined);

// Renders not-yet-rendered posts for `date`, for all (session, account) slots implied by
// `sessionTimes` and the fixed account count. Safe to call again: posts already in
// rendered_videos are skipped, so a partial or failed batch can just be retried. `count`, if
// given, caps how many new videos this call makes (e.g. 1 for a quick test) instead of filling
// every still-missing slot; later calls (with a higher or no count) fill in the rest.
//
// Each video is Entry -> Shopping -> an ending, where the ending is Checkout for most posts and
// Unboxing (if the product has any) for `unboxingCount` of them - see lib/scene-pick.ts for how
// that mix is spread through the day and kept stable across retries.
export async function renderToday(
  offer: string,
  product: string,
  date: string,
  sessionTimes: string[],
  unboxingCount: number,
  count?: number,
): Promise<RenderResult> {
  if (!offer) throw new Error("No active offer is set. Pick one in Settings first.");
  if (!product) throw new Error("No active product is set. Pick one on the Post page first.");
  const accounts = DEFAULT_SCHEDULE.accounts;
  const sessions = sessionTimes.length;
  const totalSlots = accounts * sessions;

  const [clips, hooks, existing] = await Promise.all([
    listSceneClips(offer, product),
    listHooks(),
    listRenderedVideos(date),
  ]);

  for (const scene of REQUIRED_SCENES) {
    if (clips[scene]?.length) continue;
    const where = scene === "Shopping" ? `${offer} / ${product}` : offer;
    throw new Error(`No videos in the "${scene}" folder for ${where}`);
  }
  const hasUnboxing = (clips.Unboxing?.length ?? 0) > 0;
  const activeHooks = hooks.filter((h) => h.active);
  if (activeHooks.length === 0) throw new Error('No hooks yet - paste some in on the Text page');

  const already = new Set(existing.map((r) => r.post_number));
  const missing = Array.from({ length: totalSlots }, (_, i) => i + 1).filter((n) => !already.has(n));
  const limit = count === undefined ? missing.length : Math.max(1, Math.min(count, missing.length));
  const slots = missing.slice(0, limit);
  if (slots.length === 0) return { created: 0, alreadyDone: existing.length, errors: [] };

  // The day's Checkout/Unboxing mix, fixed from date+offer+product so a retry or a partial
  // batch lands on the exact same pattern. Only `slots` (the ones actually being made right
  // now) are read out of it below.
  const pattern = videoTypePattern(`${date}|${offer}|${product}`, totalSlots, hasUnboxing ? unboxingCount : 0);
  const slotTypes = slots.map((n) => pattern[n - 1]);
  const unboxingSlotCount = slotTypes.filter((t) => t === "unboxing").length;
  const checkoutSlotCount = slotTypes.length - unboxingSlotCount;

  const [fixedState, productState] = await Promise.all([getSceneState(offer, ""), getSceneState(offer, product)]);

  const picks: { Entry: DriveVideo[]; Shopping: DriveVideo[]; Checkout?: DriveVideo[]; Unboxing?: DriveVideo[] } = {
    Entry: cyclePicks(clips.Entry!, slots.length, { avoidFirst: findVideo(clips.Entry!, fixedState.Entry) }),
    Shopping: cyclePicks(clips.Shopping!, slots.length, { avoidFirst: findVideo(clips.Shopping!, productState.Shopping) }),
  };
  if (checkoutSlotCount) picks.Checkout = cyclePicks(clips.Checkout!, checkoutSlotCount, { avoidFirst: findVideo(clips.Checkout!, fixedState.Checkout) });
  if (unboxingSlotCount) picks.Unboxing = cyclePicks(clips.Unboxing!, unboxingSlotCount, { avoidFirst: findVideo(clips.Unboxing!, productState.Unboxing) });

  // Walk `slots` once, handing each one the next Checkout or Unboxing pick in turn, so the two
  // (each sized to just its own slots) line up with the full `slots` list in order.
  const endings: { scene: "Checkout" | "Unboxing"; video: DriveVideo }[] = [];
  {
    let co = 0;
    let un = 0;
    for (const t of slotTypes) {
      endings.push(t === "checkout" ? { scene: "Checkout", video: picks.Checkout![co++] } : { scene: "Unboxing", video: picks.Unboxing![un++] });
    }
  }

  // A stable integer that changes once per calendar day, so the hook mapping rotates daily.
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
          const hookIndex = hookIndexFor(dayNumber, session, account, accounts, activeHooks.length);
          const hook = activeHooks[hookIndex];
          const entry = picks.Entry[i];
          const shopping = picks.Shopping[i];
          const ending = endings[i];

          const inputPaths = await Promise.all(
            [entry, shopping, ending.video].map(async (v, idx) => {
              const blob = await downloadFile(v.id);
              const p = path.join(tmp, `${postNumber}-${idx}.mp4`);
              await writeFile(p, Buffer.from(await blob.arrayBuffer()));
              return p;
            }),
          );

          const overlayPath = path.join(tmp, `${postNumber}-overlay.png`);
          await writeFile(overlayPath, renderHookImage(hook.text));

          const outPath = path.join(tmp, `${postNumber}-out.mp4`);
          await runFfmpeg(buildJoinArgs(inputPaths, overlayPath, outPath));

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
            product,
            video_type: ending.scene === "Checkout" ? "checkout" : "unboxing",
            hook_text: hook.text,
            blob_url: url,
            entry_name: entry.name,
            shopping_name: shopping.name,
            checkout_name: ending.scene === "Checkout" ? ending.video.name : undefined,
            unboxing_name: ending.scene === "Unboxing" ? ending.video.name : undefined,
          });
          created++;
        } catch (e) {
          errors.push(`Post ${postNumber}: ${(e as Error).message}`);
        }
      }
    }
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));

    // Remember the last clip used per scene so the next batch (tomorrow, or a later retry)
    // doesn't immediately repeat it. Entry/Checkout are offer-level (product ""); Shopping/
    // Unboxing are per-product.
    if (picks.Entry.length) await setSceneState(offer, "", "Entry", picks.Entry[picks.Entry.length - 1].id);
    if (picks.Shopping.length) await setSceneState(offer, product, "Shopping", picks.Shopping[picks.Shopping.length - 1].id);
    if (picks.Checkout?.length) await setSceneState(offer, "", "Checkout", picks.Checkout[picks.Checkout.length - 1].id);
    if (picks.Unboxing?.length) await setSceneState(offer, product, "Unboxing", picks.Unboxing[picks.Unboxing.length - 1].id);
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
  return { created, alreadyDone: existing.length, errors };
}
