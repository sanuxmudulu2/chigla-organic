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

// One post = one row per platform it was actually sent to (not always all 4 - only whichever
// platforms had a connected, slotted account at send time). Red if any of them failed, green once
// every one of them has succeeded, yellow otherwise. A post submitted with a future scheduled_date
// is logged "pending" (see resolveScheduledSends) until its scheduled time passes, so this
// bucketing already covers "scheduled, not sent yet" with no changes needed here.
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
      statuses[n] = list.includes("failed") ? "failed" : list.every((s) => s === "success") ? "success" : "pending";
    }
    return { statuses };
  } catch (e) {
    return { statuses: {}, error: (e as Error).message };
  }
}

// Raw dump of today's post_log rows, for the Post page's "Check status now" diagnostic - ground
// truth on what's actually stored (status, whether job_id/upload_request_id are really set),
// rather than what a filtered query infers.
export async function debugTodayRows(date: string): Promise<string[]> {
  const rows = await select<{ post_number: number; platform: string; status: PostStatus; job_id: string | null; upload_request_id: string | null; scheduled_for: string }>(
    "post_log",
    `post_date=eq.${date}&select=post_number,platform,status,job_id,upload_request_id,scheduled_for&order=post_number.asc`,
  );
  return rows.map(
    (r) =>
      `post${r.post_number}|${r.platform}: status=${r.status} job_id=${r.job_id ?? "null"} request_id=${r.upload_request_id ?? "null"} scheduled_for=${r.scheduled_for}`,
  );
}

// Small buffer past the scheduled time before trusting that a post actually went out - not a
// verification window, just enough slack that we're not marking something "sent" a few seconds
// before Upload-Post was due to fire it.
const POST_DELAY_BUFFER_MS = 2 * 60_000;

// Picks up posts that were scheduled for later (job_id set, no upload_request_id yet - see
// app/api/send/route.ts). Status is now decided purely by elapsed time, not by waiting on
// Upload-Post to confirm anything: its job_id status lookup never reliably reports back once a
// job has actually fired (confirmed directly - posts go out correctly, on time, every session,
// while that lookup stays silent), so once a post is past its scheduled time (plus a short
// buffer) it's simply marked "success". Upload History is still tried, best-effort, to recover
// the post's real request_id (the scheduling response itself never gives us one) - that's what
// view/like tracking in lib/post-analytics.ts needs, but it no longer gates the status itself,
// and a row that already has a definite failure reported back is still marked "failed".
//
// Also re-checks rows already marked "success" without a request_id (including ones an earlier
// version of this function settled that way) purely to keep trying the id backfill.
//
// Safe to call repeatedly. Each row is handled independently so one bad lookup can't block the
// rest of the batch. `debug` carries a short trace per row (capped) so a stuck case can actually
// be diagnosed from the Post page's "Check status now" button instead of guessed at blind.
export async function resolveScheduledSends(limit = 20): Promise<{ checked: number; resolved: number; debug: string[] }> {
  const rows = await select<{ post_date: string; post_number: number; platform: Platform; job_id: string; scheduled_for: string; status: PostStatus }>(
    "post_log",
    `status=in.(pending,success)&job_id=not.is.null&upload_request_id=is.null&select=post_date,post_number,platform,job_id,scheduled_for,status&limit=${limit}`,
  );
  let resolved = 0;
  const debug: string[] = [];
  const trace = (s: string) => {
    if (debug.length < 8) debug.push(s);
  };

  for (const row of rows) {
    const tag = `post${row.post_number}|${row.platform}`;
    const filter = `post_date=eq.${row.post_date}&post_number=eq.${row.post_number}&platform=eq.${row.platform}`;

    let requestId: string | undefined;
    let explicitFailure: string | undefined;
    try {
      const { ok, rows: history } = await getUploadHistoryByJobId(row.job_id);
      const match = ok ? history.find((h) => h.platform === row.platform) : undefined;
      if (match?.request_id) requestId = match.request_id;
      if (match && !match.success) explicitFailure = match.error_message ?? "Reported failed by Upload History";
      trace(`${tag}: history ok=${ok} rows=${history.length} match=${Boolean(match)} request_id=${requestId ?? "none"}`);
    } catch (e) {
      trace(`${tag}: history lookup threw: ${(e as Error).message}`);
    }

    try {
      if (row.status === "success") {
        if (requestId) {
          await update("post_log", filter, { upload_request_id: requestId, updated_at: new Date().toISOString() });
          resolved++;
        }
        continue;
      }
      if (explicitFailure) {
        await update("post_log", filter, { status: "failed", error: explicitFailure, updated_at: new Date().toISOString() });
        resolved++;
      } else if (Date.now() - Date.parse(row.scheduled_for) > POST_DELAY_BUFFER_MS) {
        await update("post_log", filter, {
          status: "success",
          upload_request_id: requestId ?? undefined,
          updated_at: new Date().toISOString(),
        });
        resolved++;
      } else {
        trace(`${tag}: still within the ${POST_DELAY_BUFFER_MS / 60_000}min buffer past its scheduled time`);
      }
    } catch (e) {
      trace(`${tag}: DB update threw: ${(e as Error).message}`);
    }
  }
  return { checked: rows.length, resolved, debug };
}
