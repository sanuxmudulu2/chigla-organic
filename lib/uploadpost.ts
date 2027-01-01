// Thin client for the Upload-Post REST API (https://docs.upload-post.com).
const BASE = "https://api.upload-post.com/api";

export type Platform = "tiktok" | "instagram" | "youtube" | "facebook";
export const PLATFORMS: Platform[] = ["tiktok", "instagram", "youtube", "facebook"];

export type PostInput = {
  user: string; // Upload-Post profile name
  platforms: Platform[];
  title: string; // caption (also the YouTube title)
  facebookPageId?: string; // required by Upload-Post when posting to Facebook
  tiktokPrivacy?: string; // e.g. PUBLIC_TO_EVERYONE | SELF_ONLY
  youtubePrivacy?: string; // public | unlisted | private
  scheduledDate?: string; // ISO-8601 with a trailing Z (already a UTC instant) - omit to publish now
  async?: boolean;
};

export function isConfigured(): boolean {
  return Boolean(process.env.UPLOAD_POST_API_KEY && process.env.UPLOAD_POST_USER);
}

// Form fields for POST /upload, without the video itself.
export function buildFields(i: PostInput): [string, string][] {
  const f: [string, string][] = [["user", i.user]];
  for (const p of i.platforms) f.push(["platform[]", p]);
  f.push(["title", i.title]);
  if (i.platforms.includes("tiktok")) {
    f.push(["post_mode", "DIRECT_POST"]);
    if (i.tiktokPrivacy) f.push(["privacy_level", i.tiktokPrivacy]);
  }
  if (i.platforms.includes("youtube") && i.youtubePrivacy) f.push(["privacyStatus", i.youtubePrivacy]);
  if (i.platforms.includes("facebook")) {
    if (!i.facebookPageId) throw new Error("Facebook needs a Page ID (facebook_page_id)");
    f.push(["facebook_page_id", i.facebookPageId]);
  }
  // scheduledDate is always a Z-suffixed UTC instant (see lib/schedule.ts's zonedToUtcIso) - no
  // separate timezone field, so there's no ambiguity between the two being sent together.
  if (i.scheduledDate) f.push(["scheduled_date", i.scheduledDate]);
  if (i.async) f.push(["async_upload", "true"]);
  return f;
}

function authHeaders(): Record<string, string> {
  const key = process.env.UPLOAD_POST_API_KEY;
  if (!key) throw new Error("UPLOAD_POST_API_KEY is not set in .env.local");
  return { authorization: `Apikey ${key}` };
}

async function readBody(res: Response) {
  const text = await res.text();
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

export async function uploadVideo(i: PostInput, video: Blob, filename: string) {
  const form = new FormData();
  for (const [k, v] of buildFields(i)) form.append(k, v);
  form.append("video", video, filename);
  const res = await fetch(`${BASE}/upload`, { method: "POST", headers: authHeaders(), body: form });
  return { httpStatus: res.status, ok: res.ok, body: await readBody(res) };
}

// Same as uploadVideo, but Upload-Post fetches the video itself from a URL instead of us
// uploading the bytes - used by the Create page, since the render step already put the finished
// video somewhere public (Vercel Blob). The field is just "video" either way - Upload-Post
// accepts a file or a URL string under the same key, there's no separate "video_url" field
// (confirmed against their docs after a real post returned "Video file or video url is required").
// Passing scheduledDate switches the response from 200+request_id (posted now) to 202+job_id
// (queued for later - see lib/post-log.ts's resolveScheduledSends for how that gets resolved).
export async function uploadVideoByUrl(i: PostInput & { videoUrl: string }) {
  const form = new FormData();
  for (const [k, v] of buildFields(i)) form.append(k, v);
  form.append("video", i.videoUrl);
  const res = await fetch(`${BASE}/upload`, { method: "POST", headers: authHeaders(), body: form });
  return { httpStatus: res.status, ok: res.ok, body: await readBody(res) };
}

// Same as uploadVideoByUrl, but for a single image (post_mode/privacy_level etc. reuse
// buildFields as-is - none of those fields are video-specific). Used by the Tutorial post
// feature. Upload-Post's endpoint also accepts several images for a carousel, but we only ever
// send one.
export async function uploadPhotoByUrl(i: PostInput & { imageUrl: string }) {
  const form = new FormData();
  for (const [k, v] of buildFields(i)) form.append(k, v);
  form.append("photos[]", i.imageUrl);
  const res = await fetch(`${BASE}/upload_photos`, { method: "POST", headers: authHeaders(), body: form });
  return { httpStatus: res.status, ok: res.ok, body: await readBody(res) };
}

// Same status endpoint either way - a request_id (an immediate or async post) or a job_id (a
// scheduled post, before or after it fires) are both accepted, as alternative query params.
export async function uploadStatus(by: { requestId: string } | { jobId: string }) {
  const param = "requestId" in by ? `request_id=${encodeURIComponent(by.requestId)}` : `job_id=${encodeURIComponent(by.jobId)}`;
  const url = `${BASE}/uploadposts/status?${param}`;
  const res = await fetch(url, { headers: authHeaders() });
  return { httpStatus: res.status, ok: res.ok, body: await readBody(res) };
}

export type HistoryRow = {
  platform: string;
  success: boolean;
  request_id?: string | null;
  post_url?: string | null;
  error_message?: string | null;
};

// A scheduled post's row only appears here once the job has actually fired (an empty result just
// means it hasn't yet, not that it failed) - the status-by-job_id endpoint above is documented
// for a still-pending job and isn't confirmed to report anything once the job has run, so this is
// the reliable way to learn whether a scheduled post went out, and to recover its real request_id
// for later analytics (the scheduling response itself only ever gives a job_id, never that).
export async function getUploadHistoryByJobId(jobId: string): Promise<{ ok: boolean; rows: HistoryRow[] }> {
  const url = `${BASE}/uploadposts/history?job_id=${encodeURIComponent(jobId)}&limit=20`;
  const res = await fetch(url, { headers: authHeaders(), cache: "no-store" });
  const body = await readBody(res);
  const rows = (body as Record<string, unknown> | null)?.history;
  return { ok: res.ok, rows: Array.isArray(rows) ? (rows as HistoryRow[]) : [] };
}

// One platform's entry from an upload-status response's `results` array. TikTok only releases
// its real post_id/post_url once moderation finishes - can take hours - so these start out
// missing even on an otherwise-successful post; call uploadStatus again later to pick them up.
export type UploadStatusResult = {
  platform: string;
  success?: boolean;
  post_url?: string | null;
  platform_post_id?: string | null;
  fallback_to_inbox?: boolean;
  post_id_resolved_late?: boolean;
};

export function extractPlatformResult(body: unknown, platform: Platform): UploadStatusResult | undefined {
  const results = (body as Record<string, unknown> | null)?.results;
  if (!Array.isArray(results)) return undefined;
  return results.find((r): r is UploadStatusResult => (r as Record<string, unknown>)?.platform === platform);
}

export type PostMetrics = { views: number; likes: number } | { error: string };

// One post's views/likes on one platform. Costs 1 of the account's 100-per-5-minutes requests
// no matter how many fields come back - there's no cheaper "views only" call, so callers should
// batch and cache (see lib/post-analytics.ts) rather than fetch straight from a page load.
export async function getPostAnalytics(requestId: string, platform: Platform): Promise<PostMetrics> {
  const url = `${BASE}/uploadposts/post-analytics/${encodeURIComponent(requestId)}?platform=${platform}`;
  const res = await fetch(url, { headers: authHeaders(), cache: "no-store" });
  const body = (await readBody(res)) as Record<string, unknown>;
  if (!res.ok) return { error: typeof body === "object" && body?.message ? String(body.message) : `HTTP ${res.status}` };
  const entry = (body?.platforms as Record<string, unknown>)?.[platform] as Record<string, unknown> | undefined;
  if (!entry) return { error: "No analytics for this platform yet" };
  if (entry.post_metrics_error) return { error: String(entry.post_metrics_error) };
  const m = (entry.post_metrics ?? {}) as Record<string, unknown>;
  return { views: Number(m.views ?? 0), likes: Number(m.likes ?? 0) };
}

// ---- Profiles (one profile = one set of accounts, one per platform) ----

export type SocialAccount = {
  username?: string;
  handle?: string;
  display_name?: string;
  social_images?: string;
  reauth_required?: boolean;
};

export type Profile = {
  username: string;
  created_at?: string;
  social_accounts: Partial<Record<Platform, SocialAccount | null | "">>;
};

type ApiJson = { success?: boolean; message?: string; [k: string]: unknown };

async function apiJson(path: string, init: RequestInit = {}): Promise<{ status: number; body: ApiJson }> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { ...authHeaders(), ...(init.body ? { "content-type": "application/json" } : {}) },
    cache: "no-store",
  });
  const body = (await readBody(res)) as ApiJson;
  return { status: res.status, body: typeof body === "object" && body ? body : { success: false, message: String(body) } };
}

export async function listProfiles(): Promise<Profile[]> {
  const { status, body } = await apiJson("/uploadposts/users");
  if (!Array.isArray(body.profiles)) throw new Error(body.message ?? `Upload-Post profile list failed (${status})`);
  return body.profiles as Profile[];
}

export async function createProfile(username: string): Promise<{ ok: boolean; message?: string }> {
  const { status, body } = await apiJson("/uploadposts/users", { method: "POST", body: JSON.stringify({ username }) });
  return { ok: status < 300 && body.success !== false, message: body.message };
}

// Direct OAuth start for one platform on one profile. Returns the platform's own login URL
// (Google for YouTube, Meta for Instagram/Facebook, ...). It expires after 15 minutes.
export async function startOAuth(opts: { username: string; platform: Platform; redirectUrl: string }) {
  const { status, body } = await apiJson(`/uploadposts/oauth/${opts.platform}/start`, {
    method: "POST",
    body: JSON.stringify({ profile: opts.username, redirect_url: opts.redirectUrl }),
  });
  const url = body.authorize_url as string | undefined;
  if (!url) throw new Error(body.message ?? `Upload-Post did not return a login link (HTTP ${status})`);
  return url;
}
