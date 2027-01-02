import { test } from "node:test";
import assert from "node:assert/strict";
import { viewsGainedToday, tierFor, type PostAnalyticsRow } from "./post-analytics.ts";

const TODAY = "2026-06-10";

function row(over: Partial<PostAnalyticsRow>): PostAnalyticsRow {
  return {
    post_date: "2026-06-09",
    post_number: 1,
    platform: "tiktok",
    profile: "acc1",
    views: 0,
    likes: 0,
    prev_views: null,
    prev_fetched_at: null,
    baseline_views: null,
    baseline_date: null,
    fetched_at: new Date().toISOString(),
    error: null,
    ...over,
  };
}

test("a post made on a previous day only counts its growth since today's baseline, not its lifetime total", () => {
  const rows = [row({ post_date: "2026-06-05", views: 1500, baseline_views: 1000, baseline_date: TODAY })];
  assert.deepEqual(viewsGainedToday(rows, TODAY), { tiktok: 500, instagram: 0, youtube: 0, facebook: 0 });
});

test("a brand new post today (baseline 0) counts all of its views", () => {
  const rows = [row({ post_date: TODAY, views: 42, baseline_views: 0, baseline_date: TODAY })];
  assert.deepEqual(viewsGainedToday(rows, TODAY), { tiktok: 42, instagram: 0, youtube: 0, facebook: 0 });
});

test("a row not yet refreshed today (stale baseline_date) contributes nothing yet", () => {
  const rows = [row({ views: 9999, baseline_views: 500, baseline_date: "2026-06-09" })];
  assert.deepEqual(viewsGainedToday(rows, TODAY), { tiktok: 0, instagram: 0, youtube: 0, facebook: 0 });
});

test("a view count that dropped since the baseline floors at 0 instead of going negative", () => {
  const rows = [row({ views: 80, baseline_views: 100, baseline_date: TODAY })];
  assert.deepEqual(viewsGainedToday(rows, TODAY), { tiktok: 0, instagram: 0, youtube: 0, facebook: 0 });
});

test("growth sums across platforms and across posts from different days", () => {
  const rows = [
    row({ platform: "tiktok", views: 1200, baseline_views: 1000, baseline_date: TODAY }),
    row({ platform: "tiktok", post_date: TODAY, views: 30, baseline_views: 0, baseline_date: TODAY }),
    row({ platform: "instagram", views: 400, baseline_views: 250, baseline_date: TODAY }),
  ];
  assert.deepEqual(viewsGainedToday(rows, TODAY), { tiktok: 230, instagram: 150, youtube: 0, facebook: 0 });
});

test("tierFor still works alongside the new fields (sanity check on the shared module)", () => {
  assert.equal(tierFor(50000, [3000, 10000, 50000]), 3);
});
