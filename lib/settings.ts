// The values the Settings page controls. Stored one row per setting in the `settings` table.
import { select, upsert } from "./db.ts";
import { DEFAULT_SCHEDULE } from "./config.ts";
import type { Platform } from "./uploadpost.ts";

// Views thresholds, per platform: [Trending, Potential viral, Viral]. Each strictly increasing.
export type ViralTiers = Record<Platform, [number, number, number]>;

export type Settings = {
  sessionTimes: string[]; // "HH:MM", New York time, 1 to 5 sessions
  staggerMinutes: number; // gap between accounts within one session
  postingEnabled: boolean; // false pauses all posting
  tiktokPrivacy: string; // SELF_ONLY | PUBLIC_TO_EVERYONE | MUTUAL_FOLLOW_FRIENDS | FOLLOWER_OF_CREATOR
  youtubePrivacy: string; // private | unlisted | public
  activeOffer: string; // which Offers/<name> Drive folder the Post page renders from
  activeProduct: string; // which Shopping/<name> sub-folder of the active offer to render from
  unboxingCount: number; // of today's videos, how many end in Unboxing instead of Checkout
  viralTiers: ViralTiers; // view-count thresholds for the Home page's viral watch table
};

const DEFAULT_TIERS: [number, number, number] = [3000, 10000, 50000];

export const DEFAULT_SETTINGS: Settings = {
  sessionTimes: DEFAULT_SCHEDULE.sessionTimes,
  staggerMinutes: DEFAULT_SCHEDULE.staggerMinutes,
  postingEnabled: true,
  tiktokPrivacy: "SELF_ONLY",
  youtubePrivacy: "private",
  activeOffer: "",
  activeProduct: "",
  unboxingCount: 7,
  viralTiers: { tiktok: DEFAULT_TIERS, instagram: DEFAULT_TIERS, youtube: DEFAULT_TIERS, facebook: DEFAULT_TIERS },
};

// Falls back to the defaults if the database is missing or unreachable, and says why.
export async function getSettings(): Promise<{ settings: Settings; error?: string }> {
  try {
    const rows = await select<{ key: string; value: unknown }>("settings", "select=key,value");
    const v = Object.fromEntries(rows.map((r) => [r.key, r.value]));
    const s: Settings = { ...DEFAULT_SETTINGS };
    if (Array.isArray(v.session_times)) s.sessionTimes = v.session_times as string[];
    if (typeof v.stagger_minutes === "number") s.staggerMinutes = v.stagger_minutes;
    if (typeof v.posting_enabled === "boolean") s.postingEnabled = v.posting_enabled;
    if (typeof v.tiktok_privacy === "string") s.tiktokPrivacy = v.tiktok_privacy;
    if (typeof v.youtube_privacy === "string") s.youtubePrivacy = v.youtube_privacy;
    if (typeof v.active_offer === "string") s.activeOffer = v.active_offer;
    if (typeof v.active_product === "string") s.activeProduct = v.active_product;
    if (typeof v.unboxing_count === "number") s.unboxingCount = v.unboxing_count;
    if (v.viral_tiers && typeof v.viral_tiers === "object") s.viralTiers = { ...s.viralTiers, ...(v.viral_tiers as ViralTiers) };
    return { settings: s };
  } catch (e) {
    return { settings: DEFAULT_SETTINGS, error: (e as Error).message };
  }
}

export async function saveSettings(s: Settings): Promise<void> {
  await upsert(
    "settings",
    [
      { key: "session_times", value: s.sessionTimes, updated_at: new Date().toISOString() },
      { key: "stagger_minutes", value: s.staggerMinutes, updated_at: new Date().toISOString() },
      { key: "posting_enabled", value: s.postingEnabled, updated_at: new Date().toISOString() },
      { key: "tiktok_privacy", value: s.tiktokPrivacy, updated_at: new Date().toISOString() },
      { key: "youtube_privacy", value: s.youtubePrivacy, updated_at: new Date().toISOString() },
      { key: "active_offer", value: s.activeOffer, updated_at: new Date().toISOString() },
      { key: "active_product", value: s.activeProduct, updated_at: new Date().toISOString() },
      { key: "unboxing_count", value: s.unboxingCount, updated_at: new Date().toISOString() },
      { key: "viral_tiers", value: s.viralTiers, updated_at: new Date().toISOString() },
    ],
    "key",
  );
}
