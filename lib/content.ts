// Captions, hashtags, hooks and per-profile details. All stored in Supabase (see supabase/).
import { insert, remove, select, update, upsert } from "./db.ts";

export type Caption = { id: number; text: string; active: boolean };
// broad = viral/platform-wide tags used on every post (#fyp, #fypage...).
// company = tied to one offer (#target, #targetfinds...) - only used when that offer is active.
// product = whatever's actually being promoted right now (#ipad, #airpods...), turned on/off per batch.
export type HashtagCategory = "broad" | "company" | "product";
export type Hashtag = { id: number; tag: string; category: HashtagCategory; offer: string | null; active: boolean };
export type Hook = { id: number; text: string; active: boolean };
export type ProfileDetails = { username: string; facebook_page_id: string | null; slot: number | null };

// ---- Captions ----
export const listCaptions = () => select<Caption>("captions", "select=id,text,active&order=id.asc");

export const addCaption = (text: string) => insert("captions", { text });

export const setCaptionActive = (id: number, active: boolean) => update("captions", `id=eq.${id}`, { active });

export const deleteCaption = (id: number) => remove("captions", `id=eq.${id}`);

// ---- Hashtags ----
export const listHashtags = () => select<Hashtag>("hashtags", "select=id,tag,category,offer,active&order=id.asc");

export const addHashtag = (tag: string, category: HashtagCategory, offer: string | null) =>
  insert("hashtags", { tag, category, offer });

export const setHashtagActive = (id: number, active: boolean) => update("hashtags", `id=eq.${id}`, { active });

export const deleteHashtag = (id: number) => remove("hashtags", `id=eq.${id}`);

// ---- Hooks (on-screen text burned into the combined videos; see lib/render.ts) ----
export const listHooks = () => select<Hook>("hooks", "select=id,text,active&order=id.asc");

export const addHook = (text: string) => insert("hooks", { text });

// One new row per non-empty, trimmed line - the Text page's bulk-paste box.
export const addHooksBulk = (lines: string[]) => insert("hooks", lines.map((text) => ({ text })));

export const setHookActive = (id: number, active: boolean) => update("hooks", `id=eq.${id}`, { active });

export const updateHookText = (id: number, text: string) => update("hooks", `id=eq.${id}`, { text });

export const deleteHook = (id: number) => remove("hooks", `id=eq.${id}`);

// Deletes any number of hooks at once - the Text page's multi-select "Delete n" button.
export const deleteHooks = (ids: number[]) => remove("hooks", `id=in.(${ids.join(",")})`);

// ---- Profile details ----
export const listProfileDetails = () =>
  select<ProfileDetails>("profile_settings", "select=username,facebook_page_id,slot");

export const setFacebookPageId = (username: string, pageId: string | null) =>
  upsert(
    "profile_settings",
    { username, facebook_page_id: pageId, updated_at: new Date().toISOString() },
    "username",
  );

// The slot (1-5) a profile holds in the daily rotation - see lib/schedule.ts. Kept separate
// from Upload-Post's own account order so swapping a flagged account for a new one under the
// same slot doesn't disturb anything else. `null` clears it (upsert only touches this column).
export const setProfileSlot = (username: string, slot: number | null) =>
  upsert("profile_settings", { username, slot, updated_at: new Date().toISOString() }, "username");

// ---- Post text (Post page's Send step) ----
// A ready-to-use caption: a random active caption, plus 5 hashtags built from three pools - 1
// broad/viral tag, 2 tags for the offer being promoted, 2 product tags - falling back to the
// hook text itself if there are no captions yet. Picks are plain random (no anti-repeat
// tracking) - simple on purpose, can grow a "no immediate repeat" rule later the same way the
// scene clips and hooks have one. Any pool that's short (or empty) just contributes fewer tags
// instead of failing - a post can still go out while the pools are still being filled in.
export function composePostText(hookText: string, captions: Caption[], hashtags: Hashtag[], offer: string): string {
  const activeCaptions = captions.filter((c) => c.active);
  const base = activeCaptions.length
    ? activeCaptions[Math.floor(Math.random() * activeCaptions.length)].text
    : hookText;

  const broad = hashtags.filter((h) => h.category === "broad" && h.active);
  const company = hashtags.filter((h) => h.category === "company" && h.active && h.offer === offer);
  const product = hashtags.filter((h) => h.category === "product" && h.active);
  const tags = [...shuffleSample(broad, 1), ...shuffleSample(company, 2), ...shuffleSample(product, 2)].map((h) => h.tag);

  return tags.length ? `${base}\n\n${tags.join(" ")}` : base;
}

function shuffleSample<T>(arr: T[], n: number): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a.slice(0, Math.max(0, n));
}
