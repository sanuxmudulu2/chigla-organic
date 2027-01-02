import { test } from "node:test";
import assert from "node:assert/strict";
import { buildOverlayArgs, variationForSession } from "./ffmpeg.ts";

test("a clip's first use of the day (session 0) is left untouched", () => {
  assert.equal(variationForSession(0), null);
});

test("every later session gets its own, distinct variation", () => {
  const vs = [1, 2, 3, 4].map(variationForSession);
  for (const v of vs) assert.notEqual(v, null);
  const serialized = vs.map((v) => JSON.stringify(v));
  assert.equal(new Set(serialized).size, serialized.length);
});

test("a session beyond the configured presets reuses the last one instead of going untouched", () => {
  assert.deepEqual(variationForSession(5), variationForSession(4));
  assert.deepEqual(variationForSession(99), variationForSession(4));
});

test("buildOverlayArgs with no variation has no crop/eq/setpts/atempo", () => {
  const args = buildOverlayArgs("in.mp4", "overlay.png", "out.mp4").join(" ");
  assert.doesNotMatch(args, /crop=|eq=|setpts=|atempo=/);
});

test("buildOverlayArgs with a variation applies crop, eq and atempo-matched speed", () => {
  const variation = variationForSession(1)!;
  const args = buildOverlayArgs("in.mp4", "overlay.png", "out.mp4", variation).join(" ");
  assert.match(args, /crop=iw\/1\.04:ih\/1\.04/);
  assert.match(args, /eq=brightness=0\.02:contrast=1\.05:saturation=0\.93/);
  assert.match(args, /setpts=PTS\/1\.03/);
  assert.match(args, /-af atempo=1\.03/);
});

test("buildOverlayArgs skips setpts/atempo when a variation's speed is unchanged", () => {
  const args = buildOverlayArgs("in.mp4", "overlay.png", "out.mp4", {
    zoom: 1.05,
    brightness: 0,
    contrast: 1,
    saturation: 1,
    speed: 1,
  }).join(" ");
  assert.doesNotMatch(args, /setpts=|atempo=/);
  assert.match(args, /crop=iw\/1\.05:ih\/1\.05/);
});
