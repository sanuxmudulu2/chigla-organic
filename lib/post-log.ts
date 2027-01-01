// What happened to each scheduled post. Written by the Create page's Send step into the
// post_log table (see supabase/post log.sql).
import { select, update, upsert } from "./db.ts";
import { getUploadHistoryByJobId, type Platform } from "./uploadpost.ts";

export type PostStatus = "pending" | "success" | "failed";

export type PostLogRow = {
  post_date: string;
  post_number: number;
  platform: string;
  profile: string;
  scheduled_for: string;
  status: PostStatus;
  upload_request_id?: string;
  job_id?: string;
  error?: string;
};

export const logPostResult = (row: PostLogRow) =>
  upsert("post_log", row, "post_date,post_number,platform");

// One post = four rows (one per platform). Red if any platform failed, green if all four
// succeeded, yellow otherwise. A post submitted with a future scheduled_date is logged "pending"
// (see resolveScheduledSends) until Upload-Post actually fires it, so this bucketing already
// covers "scheduled, not sent yet" with no changes needed here.
export async function getPostStatuses(
  date: string,
): Promise<{ statuses: Partial<Record<number, PostStatus>>; error?: string }> {
  try {
    const rows = await select<{ post_number: number; platform: string; status: PostStatus }>(
      "post_log",
      `post_date=eq.${date}&select=post_number,platform,status`,
    );
    const byPost = new Map<number, PostStatus[]>();
    for (const r of rows) byPost.set(r.post_number, [...(byPost.get(r.post_number) ?? []), r.status]);
    const statuses: Partial<Record<number, PostStatus>> = {};
    for (const [n, list] of byPost) {
      statuses[n] = list.includes("failed")
        ? "failed"
        : list.length === 4 && list.every((s) => s === "success")
          ? "success"
          : "pending";
    }
    return { statuses };
  } catch (e) {
    return { statuses: {}, error: (e as Error).message };
  }
}

// How long past its scheduled time a post waits with no matching Upload History row before we
// assume it fired anyway rather than leave it "pending" forever - a still-pending scheduled job
// isn't confirmed to show up in history at all until it actually runs, so an empty result alone
// doesn't mean failure, only "not confirmed yet".
const GRACE_MS = 15 * 60_000;

// Picks up posts that were scheduled for later (job_id set, no upload_request_id yet - see
// app/api/send/route.ts) and checks Upload History for a matching row, which only appears once
// that job has actually fired. Flips "pending" to "success"/"failed" from the row's own `success`
// flag and `error_message`, and recovers the row's real `request_id` while at it - the scheduling
// response itself only ever hands back a job_id, never a request_id, so without this there would
// never be an id to fetch view/like counts with (see lib/post-analytics.ts).
//
// Also includes rows already marked "success" without a request_id - an earlier version of this
// function sometimes marked a post successful from the scheduled time alone, without ever
// recovering its request_id, leaving it stuck at 0 views forever. Those get the same history
// lookup to backfill just the id, without touching a status that's already known to be right.
//
// Safe to call repeatedly: a job with no history row yet (and not past its grace period) is just
// left as-is. Each row is handled independently so one bad lookup can't block the rest of the batch.
export async function resolveScheduledSends(limit = 10): Promise<{ checked: number; resolved: number }> {
  const rows = await select<{ post_date: string; post_number: number; platform: Platform; job_id: string; scheduled_for: string; status: PostStatus }>(
    "post_log",
    `status=in.(pending,success)&job_id=not.is.null&upload_request_id=is.null&select=post_date,post_number,platform,job_id,scheduled_for,status&limit=${limit}`,
  );
  let resolved = 0;
  for (const row of rows) {
    try {
      const filter = `post_date=eq.${row.post_date}&post_number=eq.${row.post_number}&platform=eq.${row.platform}`;
      const { ok, rows: history } = await getUploadHistoryByJobId(row.job_id);
      const match = ok ? history.find((h) => h.platform === row.platform) : undefined;

      if (match) {
        if (row.status === "success") {
          // Status is already settled - just backfill the id if history happens to have one.
          if (match.request_id) {
            await update("post_log", filter, { upload_request_id: match.request_id, updated_at: new Date().toISOString() });
            resolved++;
          }
          continue;
        }
        await update("post_log", filter, {
          status: match.success ? "success" : "failed",
          upload_request_id: match.request_id ?? undefined,
          error: match.success ? null : match.error_message ?? "Scheduled post failed on the platform's side",
          updated_at: new Date().toISOString(),
        });
        resolved++;
      } else if (row.status === "pending" && Date.now() - Date.parse(row.scheduled_for) > GRACE_MS) {
        // No history row even well past when it was due - assume it went out rather than leave
        // it stuck; there's no request_id to recover in this case, so view/like tracking won't
        // pick this one up, but the status itself won't sit wrong forever.
        await update("post_log", filter, { status: "success", updated_at: new Date().toISOString() });
        resolved++;
      }
    } catch {
      // One bad lookup (network hiccup, rate limit, etc.) shouldn't stop the rest of the batch
      // from resolving - this row just stays as it was and gets tried again next time.
    }
  }
  return { checked: rows.length, resolved };
}
