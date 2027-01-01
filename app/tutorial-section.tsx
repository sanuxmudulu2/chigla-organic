"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { TutorialAccount } from "@/lib/tutorial-data";
import type { TutorialPost } from "@/lib/tutorial";
import type { Platform } from "@/lib/uploadpost";
import { Card } from "./ui";
import { PlatformLogo } from "./platform-logos";

// YouTube has no pinned-single-post equivalent - see lib/tutorial.ts for why. Shown as a column
// anyway (always a dash) so the table lines up with the rest of the dashboard's platform tables.
const TUTORIAL_PLATFORMS: Platform[] = ["tiktok", "instagram", "facebook"];
const DISPLAY_PLATFORMS: Platform[] = ["tiktok", "instagram", "facebook", "youtube"];
const LABEL: Record<Platform, string> = { tiktok: "TikTok", instagram: "Instagram", youtube: "YouTube", facebook: "Facebook" };

type Status = TutorialPost["status"] | "none";

// Unselected, a cell is just the username in its status color - nothing else, so the table reads
// clean at a glance. Selecting it (click) swaps in the fuller boxed look with stats and a link.
const STATUS_TEXT_CLS: Record<Status, string> = {
  none: "text-stone-500 dark:text-stone-400",
  pending: "text-amber-600 dark:text-amber-400",
  success: "text-emerald-600 dark:text-emerald-400",
  failed: "text-red-600 dark:text-red-400",
  flagged: "text-red-600 dark:text-red-400",
};
const STATUS_BOX_CLS: Record<Status, string> = {
  none: "border-stone-300 bg-stone-50 text-stone-500 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-400",
  pending: "border-amber-400 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200",
  success: "border-emerald-400 bg-emerald-50 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-200",
  failed: "border-red-400 bg-red-50 text-red-700 dark:border-red-700 dark:bg-red-950/40 dark:text-red-300",
  flagged: "border-red-400 bg-red-50 text-red-700 dark:border-red-700 dark:bg-red-950/40 dark:text-red-300",
};

const cellKey = (profile: string, platform: Platform) => `${profile}:${platform}`;

export function TutorialSection({
  offer,
  media,
  accounts,
  posts,
}: {
  offer: string;
  media: { kind: "image" | "video"; files: { id: string; name: string }[] };
  accounts: TutorialAccount[];
  posts: TutorialPost[];
}) {
  const router = useRouter();
  const byKey = useMemo(() => new Map(posts.map((p) => [cellKey(p.username, p.platform), p])), [posts]);
  const slotted = useMemo(() => accounts.filter((a) => a.slot !== null).sort((x, y) => x.slot! - y.slot!), [accounts]);

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);

  function toggleCell(profile: string, platform: Platform) {
    const key = cellKey(profile, platform);
    setSelected((cur) => {
      const next = new Set(cur);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  const needsAttention = useMemo(
    () =>
      slotted.flatMap((a) =>
        TUTORIAL_PLATFORMS.filter((p) => a.platforms[p]).flatMap((p) => {
          const row = byKey.get(cellKey(a.profile, p));
          return !row || row.status === "flagged" || row.status === "failed" ? [cellKey(a.profile, p)] : [];
        }),
      ),
    [slotted, byKey],
  );

  async function postSelected() {
    setError(null);
    setResult(null);
    setBusy(true);
    const targets = [...selected];
    let done = 0;
    let ok = 0;
    for (const key of targets) {
      const [profile, platform] = key.split(":") as [string, Platform];
      setProgress(`Posting ${done + 1} / ${targets.length}...`);
      try {
        const res = await fetch("/api/tutorial", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ username: profile, platform, offer }),
        });
        const j = await res.json();
        if (!res.ok || j.error) throw new Error(j.error ?? `HTTP ${res.status}`);
        if (j.status === "success") ok++;
      } catch (e) {
        setError((e as Error).message);
      }
      done++;
    }
    setProgress(null);
    setBusy(false);
    setResult(`${ok} / ${targets.length} posted.`);
    setSelected(new Set());
    router.refresh();
  }

  if (!offer)
    return (
      <Card title="Tutorials">
        <p className="text-base text-stone-500">Pick an active offer on the Post page first - tutorial media comes from that offer&apos;s Tutorial folder.</p>
      </Card>
    );

  return (
    <Card
      title="Tutorials"
      action={
        <div className="flex gap-2">
          <button
            onClick={() => setSelected(new Set(needsAttention))}
            disabled={busy || needsAttention.length === 0}
            className="rounded-full border border-stone-300 px-4 py-1.5 text-sm font-medium text-stone-700 hover:bg-stone-100 disabled:opacity-50"
          >
            Select missing/flagged ({needsAttention.length})
          </button>
          <button
            onClick={() => setSelected(new Set())}
            disabled={busy || selected.size === 0}
            className="rounded-full border border-stone-300 px-4 py-1.5 text-sm font-medium text-stone-700 hover:bg-stone-100 disabled:opacity-50"
          >
            Select none
          </button>
        </div>
      }
    >
      <p className="mb-3 text-sm text-stone-600">
        A pinned-post explainer, picked at random from <strong>{offer}</strong>&apos;s Tutorial folder (
        {media.files.length} {media.kind}
        {media.files.length === 1 ? "" : "s"} available). Each username is colored by that account&apos;s tutorial
        status (green posted, red failed/removed, yellow pending, grey never posted) - click one to select it, then
        post. Pinning and replacing a removed one are still manual, in-app steps (no platform exposes an API for
        either).
      </p>
      {error && <p className="mb-3 rounded-xl bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950/40 dark:text-red-200">{error}</p>}
      {media.files.length === 0 && (
        <p className="mb-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          No photos or videos in Clips/Tutorial/{offer} yet - add some (5 is the idea, one per account) before posting.
        </p>
      )}
      {slotted.length === 0 ? (
        <p className="text-sm text-stone-500">No accounts have a slot number yet - assign one on the Accounts page first.</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-stone-200">
          <table className="w-full min-w-[480px] text-left text-sm">
            <thead>
              <tr className="border-b border-stone-200 text-stone-500">
                {DISPLAY_PLATFORMS.map((p) => (
                  <th key={p} className="px-3 py-3 font-semibold">
                    <span className="inline-flex items-center gap-1.5">
                      <PlatformLogo platform={p} /> {LABEL[p]}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {slotted.map((a) => (
                <tr key={a.profile} className="border-b border-stone-200 last:border-0">
                  {DISPLAY_PLATFORMS.map((p) => {
                    if (!TUTORIAL_PLATFORMS.includes(p))
                      return (
                        <td key={p} className="px-3 py-3 text-stone-300" title="No pinned-post API on this platform">
                          —
                        </td>
                      );
                    if (!a.platforms[p]) return <td key={p} className="px-3 py-3 text-stone-300">—</td>;
                    const row = byKey.get(cellKey(a.profile, p));
                    const status: Status = row?.status ?? "none";
                    const key = cellKey(a.profile, p);
                    const on = selected.has(key);
                    const username = a.usernames[p] || a.profile;
                    return (
                      <td key={p} className="px-3 py-3">
                        <button
                          type="button"
                          onClick={() => toggleCell(a.profile, p)}
                          disabled={busy}
                          className={`w-full rounded-lg border-2 px-2.5 py-2 text-left transition disabled:opacity-50 ${
                            on
                              ? `${STATUS_BOX_CLS[status]} ring-2 ring-indigo-600 ring-offset-1 dark:ring-offset-stone-900`
                              : `border-transparent ${STATUS_TEXT_CLS[status]}`
                          }`}
                        >
                          <span className="block truncate text-sm font-semibold">{username}</span>
                          {on && row && (row.last_views !== null || row.last_likes !== null) && (
                            <span className="block text-xs opacity-75">
                              {row.last_views ?? 0}v · {row.last_likes ?? 0}l
                            </span>
                          )}
                        </button>
                        {on && row?.post_url && (
                          <a
                            href={row.post_url}
                            target="_blank"
                            rel="noreferrer"
                            className="mt-1 block truncate text-xs text-indigo-600 hover:underline dark:text-indigo-400"
                          >
                            View post ↗
                          </a>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="mt-4 flex items-center gap-3">
        <button
          onClick={postSelected}
          disabled={busy || selected.size === 0}
          className="rounded-full bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
        >
          {busy ? progress ?? "Posting..." : `Post tutorial (${selected.size})`}
        </button>
        {result && <span className="text-sm text-stone-600 dark:text-stone-400">{result}</span>}
      </div>
    </Card>
  );
}
