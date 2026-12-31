// What happened to each scheduled post. Written by the Create page's Send step into the
// post_log table (see supabase/post log.sql).
import { select, update, upsert } from "./db.ts";
import { extractPlatformResult, uploadStatus, type Platform } from "./uploadpost.ts";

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

// How long past its scheduled time a post waits before we stop trusting the job_id status
// lookup and just assume it fired. Upload-Post's status-by-job_id endpoint is documented for a
// still-pending scheduled job, not confirmed to keep reporting anything useful once that job has
// actually run - in practice a post can go out correctly (confirmed directly on the platform)
// while this lookup never reports "completed", which would otherwise leave it "pending" forever
// with no way to tell success from a real failure.
const GRACE_MS = 10 * 60_000;

// Picks up posts that were scheduled for later (job_id set, no upload_request_id yet - see
// app/api/send/route.ts) and checks whether Upload-Post has actually fired them yet, flipping
// "pending" to "success"/"failed" once it has. Safe to call repeatedly: a job that's still
// pending/queued/processing (and not yet past its grace period) is just left as-is for the next
// check. Called from the browser alongside the regular analytics refresh (see
// app/api/analytics/refresh/route.ts) - there's no frequent cron on this project's Vercel plan,
// so this is the only thing that resolves them.
export async function resolveScheduledSends(limit = 10): Promise<{ checked: number; resolved: number }> {
  const rows = await select<{ post_date: string; post_number: number; platform: Platform; job_id: string; scheduled_for: string }>(
    "post_log",
    `status=eq.pending&job_id=not.is.null&upload_request_id=is.null&select=post_date,post_number,platform,job_id,scheduled_for&limit=${limit}`,
  );
  let resolved = 0;
  for (const row of rows) {
    const filter = `post_date=eq.${row.post_date}&post_number=eq.${row.post_number}&platform=eq.${row.platform}`;
    const pastGrace = Date.now() - Date.parse(row.scheduled_for) > GRACE_MS;

    const { ok, body } = await uploadStatus({ jobId: row.job_id });
    const topStatus = ok ? ((body as Record<string, unknown> | null)?.status as string | undefined) : undefined;

    if (topStatus === "completed") {
      const result = extractPlatformResult(body, row.platform);
      const success = result ? Boolean(result.success) : Boolean((body as Record<string, unknown>)?.success);
      await update("post_log", filter, {
        status: success ? "success" : "failed",
        error: success ? null : "Scheduled post failed on the platform's side",
        updated_at: new Date().toISOString(),
      });
      resolved++;
    } else if (topStatus === "failed" || topStatus === "not_found") {
      await update("post_log", filter, {
        status: "failed",
        error: ((body as Record<string, unknown>)?.message as string | undefined) ?? "Scheduled post failed",
        updated_at: new Date().toISOString(),
      });
      resolved++;
    } else if (pastGrace) {
      // No definitive answer from the lookup, but well past when it was due - assume it went
      // out rather than leave it stuck. If it didn't, the same post-analytics-based flag
      // already used for tutorial posts would be the next thing to extend here if this proves
      // unreliable in practice.
      await update("post_log", filter, { status: "success", updated_at: new Date().toISOString() });
      resolved++;
    }
  }
  return { checked: rows.length, resolved };
}
