// Captions, hashtags, hooks and per-profile details. All stored in Supabase (see supabase/).
import { insert, remove, select, update, upsert } from "./db.ts";

export type Caption = { id: number; text: string; active: boolean };
export type Hashtag = { id: number; tag: string; active: boolean };
export type Hook = { id: number; text: string; active: boolean };
export type ProfileDetails = { username: string; facebook_page_id: string | null };

// ---- Captions ----
export const listCaptions = () => select<Caption>("captions", "select=id,text,active&order=id.asc");

export const addCaption = (text: string) => insert("captions", { text });

export const setCaptionActive = (id: number, active: boolean) => update("captions", `id=eq.${id}`, { active });

export const deleteCaption = (id: number) => remove("captions", `id=eq.${id}`);

// ---- Hashtags ----
export const listHashtags = () => select<Hashtag>("hashtags", "select=id,tag,active&order=id.asc");

export const addHashtag = (tag: string) => insert("hashtags", { tag });

export const setHashtagActive = (id: number, active: boolean) => update("hashtags", `id=eq.${id}`, { active });

export const deleteHashtag = (id: number) => remove("hashtags", `id=eq.${id}`);

// ---- Hooks (on-screen text burned into the combined videos; see lib/render.ts) ----
export const listHooks = () => select<Hook>("hooks", "select=id,text,active&order=id.asc");

export const addHook = (text: string) => insert("hooks", { text });

// One new row per non-empty, trimmed line - the Text page's bulk-paste box.
export const addHooksBulk = (lines: string[]) => insert("hooks", lines.map((text) => ({ text })));

export const setHookActive = (id: number, active: boolean) => update("hooks", `id=eq.${id}`, { active });

export const deleteHook = (id: number) => remove("hooks", `id=eq.${id}`);

// ---- Profile details ----
export const listProfileDetails = () =>
  select<ProfileDetails>("profile_settings", "select=username,facebook_page_id");

export const setFacebookPageId = (username: string, pageId: string | null) =>
  upsert(
    "profile_settings",
    { username, facebook_page_id: pageId, updated_at: new Date().toISOString() },
    "username",
  );

// ---- Post text (Create page's Send step) ----
// A ready-to-use caption: a random active caption with a random selection of active hashtags
// appended, falling back to the hook text itself if there are no captions yet. Picks are plain
// random (no anti-repeat tracking) - simple on purpose, can grow a "no immediate repeat" rule
// later the same way the scene clips and hooks have one.
export function composePostText(hookText: string, captions: Caption[], hashtags: Hashtag[], tagCount: number): string {
  const activeCaptions = captions.filter((c) => c.active);
  const base = activeCaptions.length
    ? activeCaptions[Math.floor(Math.random() * activeCaptions.length)].text
    : hookText;
  const activeTags = hashtags.filter((h) => h.active);
  const tags = shuffleSample(activeTags, tagCount).map((h) => h.tag);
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
