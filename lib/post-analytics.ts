// Our own cache of per-post view/like counts, kept in Supabase so the Home page never calls
// Upload-Post directly (its live analytics endpoint costs 1 of the account's 100-per-5-minutes
// requests per post, no matter which fields are read - see lib/uploadpost.ts). Refreshed a few
// rows at a time by refreshStalePostAnalytics, triggered from the browser while the Home page is
// open (there's no frequent cron on the Vercel plan this runs on).
import { select, upsert } from "./db.ts";
import { getPostAnalytics, type Platform } from "./uploadpost.ts";

export type PostAnalyticsRow = {
  post_date: string;
  post_number: number;
  platform: Platform;
  profile: string;
  views: number;
  likes: number;
  prev_views: number | null;
  prev_fetched_at: string | null;
  fetched_at: string;
  error: string | null;
};

const FIELDS = "post_date,post_number,platform,profile,views,likes,prev_views,prev_fetched_at,fetched_at,error";

export const listPostAnalytics = (date: string) =>
  select<PostAnalyticsRow>("post_analytics", `post_date=eq.${date}&select=${FIELDS}`);

export const listPostAnalyticsSince = (sinceDate: string) =>
  select<PostAnalyticsRow>("post_analytics", `post_date=gte.${sinceDate}&select=${FIELDS}&order=post_date.desc`);

type LoggedPost = { post_date: string; post_number: number; platform: Platform; profile: string; upload_request_id: string };

// Picks up to `limit` successfully-posted (post, platform) pairs whose analytics are missing or
// older than `staleMinutes`, oldest first, fetches each from Upload-Post, and upserts the result.
// Never throws: a bad fetch for one row is recorded as that row's `error` and the rest continue.
export async function refreshStalePostAnalytics(
  sinceDate: string,
  limit = 8,
  staleMinutes = 20,
): Promise<{ checked: number; updated: number }> {
  const [logged, cached] = await Promise.all([
    select<LoggedPost>(
      "post_log",
      `post_date=gte.${sinceDate}&status=eq.success&upload_request_id=not.is.null&select=post_date,post_number,platform,profile,upload_request_id`,
    ),
    listPostAnalyticsSince(sinceDate),
  ]);

  const key = (r: { post_date: string; post_number: number; platform: string }) => `${r.post_date}|${r.post_number}|${r.platform}`;
  const cacheByKey = new Map(cached.map((r) => [key(r), r]));
  const cutoff = Date.now() - staleMinutes * 60_000;

  const stale = logged
    .map((row) => ({ row, cache: cacheByKey.get(key(row)) }))
    .filter(({ cache }) => !cache || Date.parse(cache.fetched_at) < cutoff)
    .sort((a, b) => Date.parse(a.cache?.fetched_at ?? "1970-01-01") - Date.parse(b.cache?.fetched_at ?? "1970-01-01"))
    .slice(0, limit);

  let updated = 0;
  for (const { row, cache } of stale) {
    const result = await getPostAnalytics(row.upload_request_id, row.platform);
    const now = new Date().toISOString();
    if ("error" in result) {
      await upsert(
        "post_analytics",
        {
          post_date: row.post_date,
          post_number: row.post_number,
          platform: row.platform,
          profile: row.profile,
          views: cache?.views ?? 0,
          likes: cache?.likes ?? 0,
          prev_views: cache?.prev_views ?? null,
          prev_fetched_at: cache?.prev_fetched_at ?? null,
          fetched_at: now,
          error: result.error,
        },
        "post_date,post_number,platform",
      );
      continue;
    }
    await upsert(
      "post_analytics",
      {
        post_date: row.post_date,
        post_number: row.post_number,
        platform: row.platform,
        profile: row.profile,
        views: result.views,
        likes: result.likes,
        prev_views: cache?.views ?? null,
        prev_fetched_at: cache?.fetched_at ?? null,
        fetched_at: now,
        error: null,
      },
      "post_date,post_number,platform",
    );
    updated++;
  }
  return { checked: stale.length, updated };
}

// Total views across every regular post for each (profile, platform) since `sinceDate` - used by
// the tutorial-flag heuristic in lib/tutorial.ts. A rolling window rather than a true lifetime
// total (bounded query size), but wide enough (30 days is the caller's usual choice) to cross the
// view threshold comfortably for any account posting on a normal schedule.
export async function sumViewsByProfilePlatform(sinceDate: string): Promise<Map<string, number>> {
  const rows = await select<{ profile: string; platform: Platform; views: number }>(
    "post_analytics",
    `post_date=gte.${sinceDate}&select=profile,platform,views`,
  );
  const out = new Map<string, number>();
  for (const r of rows) {
    const key = `${r.profile}|${r.platform}`;
    out.set(key, (out.get(key) ?? 0) + r.views);
  }
  return out;
}

// Highest tier (0 = below Trending) a view count reaches against [trending, potentialViral, viral].
export function tierFor(views: number, thresholds: [number, number, number]): 0 | 1 | 2 | 3 {
  if (views >= thresholds[2]) return 3;
  if (views >= thresholds[1]) return 2;
  if (views >= thresholds[0]) return 1;
  return 0;
}
