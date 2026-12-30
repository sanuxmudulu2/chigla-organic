"use server";

// Everything the dashboard can change. Each function checks its input, then writes to Supabase.
import { DEFAULT_SCHEDULE } from "@/lib/config";
import { getSettings, saveSettings, type Settings } from "@/lib/settings";
import { PLATFORMS } from "@/lib/uploadpost";
import {
  addCaption,
  addHashtag,
  addHooksBulk,
  deleteCaption,
  deleteHashtag,
  deleteHook,
  deleteHooks,
  setCaptionActive,
  listProfileDetails,
  setFacebookPageId,
  setHashtagActive,
  setHookActive,
  setProfileSlot,
  updateHookText,
  type HashtagCategory,
} from "@/lib/content";

export type Result = { ok: true } | { ok: false; error: string };

async function run(work: () => Promise<unknown>): Promise<Result> {
  try {
    await work();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

const isId = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n > 0;

// ---- Settings ----
export async function saveSettingsAction(s: Settings): Promise<Result> {
  if (!Array.isArray(s.sessionTimes) || s.sessionTimes.length < 1 || s.sessionTimes.length > 5)
    return { ok: false, error: "Use between 1 and 5 posting sessions." };
  if (!s.sessionTimes.every((t) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t)))
    return { ok: false, error: "Every session needs a time." };
  if (!Number.isInteger(s.staggerMinutes) || s.staggerMinutes < 0 || s.staggerMinutes > 30)
    return { ok: false, error: "The gap between accounts must be 0 to 30 minutes." };
  if (typeof s.activeOffer !== "string") return { ok: false, error: "Pick an active offer." };
  for (const p of PLATFORMS) {
    const t = s.viralTiers?.[p];
    if (!Array.isArray(t) || t.length !== 3 || !t.every((n) => Number.isInteger(n) && n > 0) || !(t[0] < t[1] && t[1] < t[2]))
      return { ok: false, error: `${p}'s viral thresholds must be three increasing positive numbers.` };
  }
  return run(() => saveSettings(s));
}

// Changes just the active offer (used on the Post page) without touching the rest of Settings.
export async function setActiveOfferAction(offer: string): Promise<Result> {
  if (typeof offer !== "string") return { ok: false, error: "Pick an offer." };
  return run(async () => {
    const { settings } = await getSettings();
    await saveSettings({ ...settings, activeOffer: offer });
  });
}

// ---- Captions ----
export async function addCaptionAction(text: string): Promise<Result> {
  const t = text.trim();
  if (t.length < 1) return { ok: false, error: "Write a caption first." };
  if (t.length > 2200) return { ok: false, error: "Captions can be at most 2200 characters." };
  return run(() => addCaption(t));
}

export async function setCaptionActiveAction(id: number, active: boolean): Promise<Result> {
  if (!isId(id)) return { ok: false, error: "Unknown caption." };
  return run(() => setCaptionActive(id, active));
}

export async function deleteCaptionAction(id: number): Promise<Result> {
  if (!isId(id)) return { ok: false, error: "Unknown caption." };
  return run(() => deleteCaption(id));
}

// ---- Hashtags ----
export async function addHashtagAction(tag: string, category: HashtagCategory, offer?: string): Promise<Result> {
  let t = tag.trim().replace(/\s+/g, "");
  if (!t) return { ok: false, error: "Write a hashtag first." };
  if (!t.startsWith("#")) t = `#${t}`;
  if (t.length < 2 || t.length > 100) return { ok: false, error: "Hashtags must be 1 to 99 characters." };
  if (!["broad", "company", "product"].includes(category)) return { ok: false, error: "Unknown hashtag category." };
  const o = category === "company" ? (offer ?? "").trim() : null;
  if (category === "company" && !o) return { ok: false, error: "Pick which offer this hashtag belongs to." };
  return run(() => addHashtag(t, category, o));
}

export async function setHashtagActiveAction(id: number, active: boolean): Promise<Result> {
  if (!isId(id)) return { ok: false, error: "Unknown hashtag." };
  return run(() => setHashtagActive(id, active));
}

export async function deleteHashtagAction(id: number): Promise<Result> {
  if (!isId(id)) return { ok: false, error: "Unknown hashtag." };
  return run(() => deleteHashtag(id));
}

// ---- Hooks ----
export async function addHooksBulkAction(text: string): Promise<Result> {
  const lines = text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return { ok: false, error: "Paste at least one line of hook text." };
  if (lines.some((l) => l.length > 200)) return { ok: false, error: "Each hook must be at most 200 characters." };
  return run(() => addHooksBulk(lines));
}

export async function setHookActiveAction(id: number, active: boolean): Promise<Result> {
  if (!isId(id)) return { ok: false, error: "Unknown hook." };
  return run(() => setHookActive(id, active));
}

export async function deleteHookAction(id: number): Promise<Result> {
  if (!isId(id)) return { ok: false, error: "Unknown hook." };
  return run(() => deleteHook(id));
}

// Deletes any number of hooks at once - the Text page's multi-select "Delete n" button.
export async function deleteHooksAction(ids: number[]): Promise<Result> {
  const clean = ids.filter(isId);
  if (clean.length === 0) return { ok: false, error: "No hooks selected." };
  return run(() => deleteHooks(clean));
}

export async function updateHookTextAction(id: number, text: string): Promise<Result> {
  if (!isId(id)) return { ok: false, error: "Unknown hook." };
  const t = text.trim();
  if (t.length < 1) return { ok: false, error: "Write a hook first." };
  if (t.length > 200) return { ok: false, error: "Each hook must be at most 200 characters." };
  return run(() => updateHookText(id, t));
}

// ---- Profile details ----
export async function setFacebookPageAction(username: string, pageId: string): Promise<Result> {
  const id = pageId.trim();
  if (id && !/^\d{5,25}$/.test(id)) return { ok: false, error: "A Facebook Page ID is only digits." };
  if (!username) return { ok: false, error: "Unknown profile." };
  return run(() => setFacebookPageId(username, id || null));
}

// The slot (1-N) this profile holds in the daily rotation - see lib/schedule.ts. Empty clears it.
export async function setProfileSlotAction(username: string, slot: string): Promise<Result> {
  if (!username) return { ok: false, error: "Unknown profile." };
  const trimmed = slot.trim();
  if (!trimmed) return run(() => setProfileSlot(username, null));
  const n = Number(trimmed);
  if (!Number.isInteger(n) || n < 1 || n > DEFAULT_SCHEDULE.accounts)
    return { ok: false, error: `Slot must be 1 to ${DEFAULT_SCHEDULE.accounts}.` };
  const taken = (await listProfileDetails()).find((d) => d.slot === n && d.username !== username);
  if (taken) return { ok: false, error: `Slot ${n} is already ${taken.username}'s.` };
  return run(() => setProfileSlot(username, n));
}
