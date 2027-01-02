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

// Keys ("post_number|platform") already logged "pending" (submitted, still waiting on its
// scheduled time) or "success" for a date - used by the Send route so pressing Send is safe to
// repeat: a target already submitted is left alone instead of being resubmitted as a brand new,
// duplicate post to the platform. Only a missing or "failed" row is still open to (re)send.
export async function listAlreadySentTargets(date: string): Promise<Set<string>> {
  const rows = await select<{ post_number: number; platform: string }>(
    "post_log",
    `post_date=eq.${date}&status=in.(pending,success)&select=post_number,platform`,
  );
  return new Set(rows.map((r) => `${r.post_number}|${r.platform}`));
}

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

// Picks up posts that were scheduled for later (job_id set - see app/api/send/route.ts) and still
// logged "pending". Status is decided purely by elapsed time, not by waiting on Upload-Post to
// confirm anything: its job_id status lookup never reliably reports back once a job has actually
// fired (confirmed directly - posts go out correctly, on time, every session, while that lookup
// stays silent), so once a post is past its scheduled time (plus a short buffer) it's simply
// marked "success".
//
// Upload-Post's scheduling response hands back a request_id up front alongside job_id (see
// app/api/send/route.ts), so it's normally already on the row by the time this runs - this
// function previously required upload_request_id to still be null before it would even look at a
// row, which meant it could never pick up the very rows it was meant to resolve: they sat
// "pending" forever no matter how much time passed, and view/like tracking (which only looks at
// "success" rows - see lib/post-analytics.ts) never started either. Upload History is now only
// consulted as a fallback, for the rare row that somehow has no request_id yet, to try to recover
// one or catch an explicit reported failure.
//
// Safe to call repeatedly. Each row is handled independently so one bad lookup can't block the
// rest of the batch. `debug` carries a short trace per row (capped) so a stuck case can actually
// be diagnosed from the Post page's "Check status now" button instead of guessed at blind.
export async function resolveScheduledSends(limit = 20): Promise<{ checked: number; resolved: number; debug: string[] }> {
  const rows = await select<{ post_date: string; post_number: number; platform: Platform; job_id: string; scheduled_for: string; upload_request_id: string | null }>(
    "post_log",
    `status=eq.pending&job_id=not.is.null&select=post_date,post_number,platform,job_id,scheduled_for,upload_request_id&limit=${limit}`,
  );
  let resolved = 0;
  const debug: string[] = [];
  const trace = (s: string) => {
    if (debug.length < 8) debug.push(s);
  };

  for (const row of rows) {
    const tag = `post${row.post_number}|${row.platform}`;
    const filter = `post_date=eq.${row.post_date}&post_number=eq.${row.post_number}&platform=eq.${row.platform}`;

    if (Date.now() - Date.parse(row.scheduled_for) <= POST_DELAY_BUFFER_MS) {
      trace(`${tag}: still within the ${POST_DELAY_BUFFER_MS / 60_000}min buffer past its scheduled time`);
      continue;
    }

    let requestId = row.upload_request_id ?? undefined;
    let explicitFailure: string | undefined;
    if (!requestId) {
      try {
        const { ok, rows: history } = await getUploadHistoryByJobId(row.job_id);
        const match = ok ? history.find((h) => h.platform === row.platform) : undefined;
        if (match?.request_id) requestId = match.request_id;
        if (match && !match.success) explicitFailure = match.error_message ?? "Reported failed by Upload History";
        trace(`${tag}: no request_id yet, history ok=${ok} rows=${history.length} match=${Boolean(match)} recovered=${requestId ?? "none"}`);
      } catch (e) {
        trace(`${tag}: history lookup threw: ${(e as Error).message}`);
      }
    }

    try {
      if (explicitFailure) {
        await update("post_log", filter, { status: "failed", error: explicitFailure, updated_at: new Date().toISOString() });
      } else {
        await update("post_log", filter, { status: "success", upload_request_id: requestId ?? undefined, updated_at: new Date().toISOString() });
      }
      resolved++;
    } catch (e) {
      trace(`${tag}: DB update threw: ${(e as Error).message}`);
    }
  }
  return { checked: rows.length, resolved, debug };
}
