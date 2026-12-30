"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { TutorialMedia } from "@/lib/drive";
import type { Platform } from "@/lib/uploadpost";
import type { TutorialPost } from "@/lib/tutorial";
import { Card } from "../ui";
import { PLATFORM_STYLE, PlatformLogo } from "../platform-logos";
import type { PostAccount } from "./panel";

// YouTube has no pinned-single-image equivalent - see lib/tutorial.ts for why.
const TUTORIAL_PLATFORMS: Platform[] = ["tiktok", "instagram", "facebook"];
const LABEL: Record<Platform, string> = { tiktok: "TikTok", instagram: "Instagram", youtube: "YouTube", facebook: "Facebook" };

const STATUS: Record<TutorialPost["status"] | "none", { text: string; cls: string }> = {
  none: { text: "No tutorial yet", cls: "bg-stone-100 text-stone-500 dark:bg-stone-800 dark:text-stone-400" },
  pending: { text: "Pending", cls: "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-200" },
  success: { text: "Posted", cls: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200" },
  failed: { text: "Failed", cls: "bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300" },
  flagged: { text: "Looks removed", cls: "bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300" },
};

export function TutorialPanel({
  offer,
  media,
  accounts,
  posts,
}: {
  offer: string;
  media: TutorialMedia;
  accounts: PostAccount[];
  posts: TutorialPost[];
}) {
  const router = useRouter();
  const byKey = useMemo(() => new Map(posts.map((p) => [`${p.username}:${p.platform}`, p])), [posts]);
  const slotted = useMemo(() => accounts.filter((a) => a.slot !== null).sort((x, y) => x.slot! - y.slot!), [accounts]);

  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkProgress, setBulkProgress] = useState<string | null>(null);

  async function postOne(username: string, platform: Platform): Promise<boolean> {
    try {
      const res = await fetch("/api/tutorial", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username, platform, offer }),
      });
      const j = await res.json();
      if (!res.ok || j.error) throw new Error(j.error ?? `HTTP ${res.status}`);
      return j.status === "success";
    } catch (e) {
      setError((e as Error).message);
      return false;
    }
  }

  async function handlePostOne(username: string, platform: Platform) {
    setError(null);
    setBusy(`${username}:${platform}`);
    await postOne(username, platform);
    setBusy(null);
    router.refresh();
  }

  const missing = useMemo(
    () =>
      slotted.flatMap((a) =>
        TUTORIAL_PLATFORMS.filter((p) => a.platforms[p]).flatMap((p) => {
          const row = byKey.get(`${a.profile}:${p}`);
          return row?.status === "success" ? [] : [{ username: a.profile, platform: p }];
        }),
      ),
    [slotted, byKey],
  );

  async function postMissing() {
    setError(null);
    setBulkBusy(true);
    let done = 0;
    for (const { username, platform } of missing) {
      setBulkProgress(`Posting ${done + 1} / ${missing.length}...`);
      await postOne(username, platform);
      done++;
    }
    setBulkProgress(null);
    setBulkBusy(false);
    router.refresh();
  }

  if (!offer)
    return (
      <Card title="Tutorial posts">
        <p className="text-base text-stone-500">Pick an active offer above first - tutorial images come from that offer&apos;s Tutorial folder.</p>
      </Card>
    );

  return (
    <Card
      title="Tutorial posts"
      action={
        <button onClick={postMissing} disabled={bulkBusy || missing.length === 0} className="rounded-full border border-stone-300 px-4 py-1.5 text-sm font-medium text-stone-700 hover:bg-stone-100 disabled:opacity-50">
          {bulkBusy ? bulkProgress ?? "Posting..." : `Post missing (${missing.length})`}
        </button>
      }
    >
      <p className="mb-3 text-sm text-stone-600">
        The single pinned post explaining the steps, picked at random from <strong>{offer}</strong>&apos;s Tutorial
        folder ({media.files.length} {media.kind}
        {media.files.length === 1 ? "" : "s"} available). Posting is automatic; pinning the result
        to the profile is a one-off manual step in each platform&apos;s own app. A post flagged{" "}
        <strong>&quot;Looks removed&quot;</strong> was auto-replaced the moment that was detected - that detection
        is a best-effort heuristic (there&apos;s no real &quot;is this still visible?&quot; signal from any of
        these platforms), so it&apos;s worth a glance rather than fully trusting it blind.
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
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead>
              <tr className="border-b border-stone-200 text-stone-500">
                <th className="px-4 py-3 font-semibold">Slot</th>
                <th className="px-4 py-3 font-semibold">Account</th>
                {TUTORIAL_PLATFORMS.map((p) => (
                  <th key={p} className="px-4 py-3 font-semibold">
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
                  <td className="px-4 py-3 font-medium text-stone-700">{a.slot}</td>
                  <td className="px-4 py-3 text-stone-900">{a.profile}</td>
                  {TUTORIAL_PLATFORMS.map((p) => {
                    if (!a.platforms[p]) return <td key={p} className="px-4 py-3 text-stone-300">—</td>;
                    const row = byKey.get(`${a.profile}:${p}`);
                    const status = STATUS[row?.status ?? "none"];
                    const key = `${a.profile}:${p}`;
                    const style = PLATFORM_STYLE[p];
                    return (
                      <td key={p} className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${status.cls}`}>{status.text}</span>
                          <button
                            disabled={busy !== null || bulkBusy}
                            onClick={() => handlePostOne(a.profile, p)}
                            className={`inline-flex items-center gap-1.5 rounded-full border-2 bg-white px-2.5 py-1 text-xs font-semibold text-stone-900 transition hover:shadow-md disabled:opacity-50 dark:bg-black dark:text-white ${style.border}`}
                          >
                            {busy === key ? "..." : row ? "Repost" : "Post"}
                          </button>
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
