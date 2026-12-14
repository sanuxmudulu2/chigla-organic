import { test } from "node:test";
import assert from "node:assert/strict";
import { cyclePicks, hookIndexFor, videoTypePattern } from "./scene-pick.ts";

// Deterministic RNG (mulberry32) so these tests are reproducible.
function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test("cyclePicks never repeats the immediately previous pick", () => {
  const pool = ["a", "b", "c"];
  const picks = cyclePicks(pool, 50, { rng: seeded(1) });
  assert.equal(picks.length, 50);
  for (let i = 1; i < picks.length; i++) assert.notEqual(picks[i], picks[i - 1]);
});

test("cyclePicks uses every item exactly once within each full pass", () => {
  const pool = ["a", "b", "c", "d"];
  const picks = cyclePicks(pool, pool.length * 5, { rng: seeded(2) });
  for (let pass = 0; pass < 5; pass++) {
    const slice = picks.slice(pass * pool.length, (pass + 1) * pool.length);
    assert.equal(new Set(slice).size, pool.length);
  }
});

test("cyclePicks honours avoidFirst from a previous batch", () => {
  const pool = ["a", "b"];
  const picks = cyclePicks(pool, 10, { rng: seeded(3), avoidFirst: "a" });
  assert.notEqual(picks[0], "a");
});

test("cyclePicks works with a pool of exactly one (repeats are unavoidable)", () => {
  const picks = cyclePicks(["only"], 5);
  assert.deepEqual(picks, ["only", "only", "only", "only", "only"]);
});

test("hookIndexFor: every post in a day gets a different hook when hooks >= posts", () => {
  const accounts = 5, sessions = 5, hookCount = 25;
  for (let day = 0; day < 10; day++) {
    const seen = new Set<number>();
    for (let session = 0; session < sessions; session++)
      for (let account = 0; account < accounts; account++)
        seen.add(hookIndexFor(day, session, account, accounts, hookCount));
    assert.equal(seen.size, 25);
  }
});

test("hookIndexFor shifts the mapping by one each day", () => {
  const a = hookIndexFor(0, 2, 3, 5, 25);
  const b = hookIndexFor(1, 2, 3, 5, 25);
  assert.equal((a + 1) % 25, b);
});

test("hookIndexFor wraps around with fewer hooks than posts", () => {
  for (let session = 0; session < 5; session++)
    for (let account = 0; account < 5; account++)
      assert.ok(hookIndexFor(0, session, account, 5, 10) < 10);
});

test("videoTypePattern produces exactly unboxingCount 'unboxing' entries, the rest 'checkout'", () => {
  const pattern = videoTypePattern("2026-12-13|Target|iPad", 25, 7);
  assert.equal(pattern.length, 25);
  assert.equal(pattern.filter((t) => t === "unboxing").length, 7);
  assert.equal(pattern.filter((t) => t === "checkout").length, 18);
});

test("videoTypePattern is deterministic for the same key", () => {
  const a = videoTypePattern("2026-12-13|Target|iPad", 25, 7);
  const b = videoTypePattern("2026-12-13|Target|iPad", 25, 7);
  assert.deepEqual(a, b);
});

test("videoTypePattern changes with the product (different Shopping/Unboxing state per product)", () => {
  const a = videoTypePattern("2026-12-13|Target|iPad", 25, 7);
  const b = videoTypePattern("2026-12-13|Target|Plushies", 25, 7);
  assert.notDeepEqual(a, b);
});

test("videoTypePattern clamps unboxingCount to totalSlots and to 0", () => {
  assert.deepEqual(videoTypePattern("x", 5, 0), ["checkout", "checkout", "checkout", "checkout", "checkout"]);
  const all = videoTypePattern("x", 5, 99);
  assert.equal(all.filter((t) => t === "unboxing").length, 5);
});
