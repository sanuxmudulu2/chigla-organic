"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { DEFAULT_SCHEDULE } from "@/lib/config";
import type { Settings } from "@/lib/settings";
import { PLATFORMS } from "@/lib/uploadpost";
import { saveSettingsAction } from "../actions";
import { Card, Toggle } from "../ui";
import { PlatformLogo } from "../platform-logos";

const field = "rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-base outline-none focus:border-indigo-500";
const PLATFORM_NAME = { tiktok: "TikTok", instagram: "Instagram", youtube: "YouTube", facebook: "Facebook" } as const;
const TIER_LABEL = ["Trending", "Potential viral", "Viral"];
const TIKTOK = [
  ["SELF_ONLY", "Only me (test)"],
  ["PUBLIC_TO_EVERYONE", "Public"],
  ["MUTUAL_FOLLOW_FRIENDS", "Friends"],
  ["FOLLOWER_OF_CREATOR", "Followers"],
];
const YOUTUBE = [
  ["private", "Private"],
  ["unlisted", "Unlisted"],
  ["public", "Public"],
];

export function SettingsForm({ initial }: { initial: Settings }) {
  const router = useRouter();
  const [s, setS] = useState<Settings>(initial);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const totalSlots = DEFAULT_SCHEDULE.accounts * s.sessionTimes.length;

  function save() {
    setError(null);
    setSaved(false);
    start(async () => {
      const r = await saveSettingsAction(s);
      if (!r.ok) setError(r.error);
      else {
        setSaved(true);
        router.refresh();
      }
    });
  }

  return (
    <div className="space-y-6">
      <Card title="Posting times">
        <div className="space-y-3">
          {s.sessionTimes.map((t, i) => (
            <div key={i} className="flex items-center gap-3">
              <span className="w-24 text-sm text-stone-500">Session {i + 1}</span>
              <input
                type="time"
                value={t}
                onChange={(e) =>
                  setS({ ...s, sessionTimes: s.sessionTimes.map((x, j) => (j === i ? e.target.value : x)) })
                }
                className={field}
              />
              {s.sessionTimes.length > 1 && (
                <button
                  onClick={() => setS({ ...s, sessionTimes: s.sessionTimes.filter((_, j) => j !== i) })}
                  className="rounded-full border border-stone-300 px-3 py-1.5 text-sm text-stone-600 hover:bg-stone-100"
                >
                  Remove
                </button>
              )}
            </div>
          ))}
          {s.sessionTimes.length < 5 && (
            <button
              onClick={() => setS({ ...s, sessionTimes: [...s.sessionTimes, "12:00"] })}
              className="rounded-full border border-dashed border-stone-400 px-4 py-2 text-sm text-stone-600 hover:bg-stone-100"
            >
              + Add a session
            </button>
          )}
        </div>
        <label className="mt-6 flex flex-wrap items-center gap-3 text-base text-stone-700">
          Gap between accounts in one session
          <input
            type="number"
            min={0}
            max={30}
            value={s.staggerMinutes}
            onChange={(e) => setS({ ...s, staggerMinutes: Number(e.target.value) })}
            className={`${field} w-24`}
          />
          minutes
        </label>
      </Card>

      <Card title="Video mix">
        <label className="flex flex-wrap items-center gap-3 text-base text-stone-700">
          Videos ending in Unboxing
          <input
            type="number"
            min={0}
            max={totalSlots}
            value={s.unboxingCount}
            onChange={(e) =>
              setS({ ...s, unboxingCount: Math.max(0, Math.min(totalSlots, Number(e.target.value) || 0)) })
            }
            className={`${field} w-24`}
          />
          <span className="text-stone-400">of {totalSlots} (the rest end in Checkout)</span>
        </label>
        <p className="mt-2 text-sm text-stone-500">
          Only used for a product that actually has Unboxing clips - otherwise every video ends in Checkout.
        </p>
      </Card>

      <Card title="Viral watch thresholds">
        <p className="mb-4 text-sm text-stone-500">
          View counts the Home page&apos;s viral watch table uses to tier a post, per platform. Raise a platform&apos;s numbers if
          it crosses them too easily to mean anything.
        </p>
        <div className="space-y-4">
          {PLATFORMS.map((p) => (
            <div key={p} className="flex flex-wrap items-center gap-3">
              <span className="flex w-28 shrink-0 items-center gap-2 text-sm font-medium text-stone-700">
                <PlatformLogo platform={p} />
                {PLATFORM_NAME[p]}
              </span>
              {s.viralTiers[p].map((v, i) => (
                <label key={i} className="flex items-center gap-2 text-sm text-stone-600">
                  {TIER_LABEL[i]}
                  <input
                    type="number"
                    min={1}
                    value={v}
                    onChange={(e) => {
                      const next = [...s.viralTiers[p]] as [number, number, number];
                      next[i] = Math.max(1, Number(e.target.value) || 1);
                      setS({ ...s, viralTiers: { ...s.viralTiers, [p]: next } });
                    }}
                    className={`${field} w-28`}
                  />
                </label>
              ))}
            </div>
          ))}
        </div>
      </Card>

      <Card title="Posting">
        <div className="flex items-center gap-3">
          <Toggle checked={s.postingEnabled} onChange={(v) => setS({ ...s, postingEnabled: v })} />
          <span className="text-base text-stone-800">Posting is {s.postingEnabled ? "on" : "off"}</span>
        </div>
        <p className="mt-2 text-sm text-stone-500">Turn this off to stop every post without changing the schedule.</p>
      </Card>

      <Card title="Privacy for new posts">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-2 text-sm text-stone-600">
            TikTok
            <select value={s.tiktokPrivacy} onChange={(e) => setS({ ...s, tiktokPrivacy: e.target.value })} className={`${field} block w-full`}>
              {TIKTOK.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-2 text-sm text-stone-600">
            YouTube
            <select value={s.youtubePrivacy} onChange={(e) => setS({ ...s, youtubePrivacy: e.target.value })} className={`${field} block w-full`}>
              {YOUTUBE.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </label>
        </div>
      </Card>

      <div className="flex items-center gap-4">
        <button
          onClick={save}
          disabled={pending}
          className="rounded-full bg-indigo-600 px-6 py-3 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
        >
          {pending ? "Saving..." : "Save settings"}
        </button>
        {saved && <span className="text-sm text-emerald-700 dark:text-emerald-300">Saved.</span>}
        {error && <span className="text-sm text-red-600">{error}</span>}
      </div>
    </div>
  );
}
