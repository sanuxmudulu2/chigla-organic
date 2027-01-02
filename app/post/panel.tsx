"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { PostStatus } from "@/lib/post-log";
import type { RenderedVideo } from "@/lib/render-store";
import { accountSlotForPost } from "@/lib/schedule";
import { PLATFORMS, type Platform } from "@/lib/uploadpost";
import { setActiveOfferAction } from "../actions";
import { Card, ConfirmDialog, Pill, Toggle } from "../ui";
import { PLATFORM_STYLE, PlatformLogo } from "../platform-logos";

const PLATFORM_LABEL: Record<Platform, string> = { tiktok: "TikTok", instagram: "Instagram", youtube: "YouTube", facebook: "Facebook" };
const primary = "rounded-full bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50";
const secondary = "rounded-full border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100 disabled:opacity-50";
const field = "rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-base outline-none focus:border-indigo-500";

// One Upload-Post profile, as far as the Post page needs to know: which slot (if any) it holds
// in the daily rotation, which platforms it's actually connected on right now, and each
// platform's real handle (shown instead of the internal profile name - that's not recognizable).
export type PostAccount = {
  profile: string;
  slot: number | null;
  platforms: Record<Platform, boolean>;
  usernames: Partial<Record<Platform, string>>;
};

type RenderResponse = { created: number; alreadyDone: number; errors: string[] } | { error: string };
type SendResponse =
  | { results: { postNumber: number; profile: string; platform: Platform; ok: boolean; scheduled: boolean; error?: string }[]; skipped: { postNumber: number; platform: Platform; reason: string; kind: "already-sent" | "no-account" }[] }
  | { error: string };
type DeleteResponse = { ok: true; deleted: number } | { error: string };

// The server can fail before our route even runs (e.g. Vercel's 5-minute function limit), in
// which case the response body is Vercel's own HTML/text error page, not our JSON. Parsing that
// with res.json() throws a confusing "Unexpected token" error, so read it as text first.
async function readJson<T>(res: Response): Promise<T | { error: string }> {
  const text = await res.text();
  try {
    return JSON.parse(text) as T;
  } catch {
    return { error: res.ok ? "The server sent back something unexpected." : `The request failed (HTTP ${res.status}), possibly from taking too long. Already-made videos are safe - try again, maybe with a smaller count.` };
  }
}

export function PostPanel({
  activeOffer,
  offers,
  totalSlots,
  accounts,
  videos,
  statuses,
  postAccounts,
}: {
  activeOffer: string;
  offers: string[];
  totalSlots: number;
  accounts: number;
  videos: RenderedVideo[];
  statuses: Partial<Record<number, PostStatus>>;
  postAccounts: PostAccount[];
}) {
  const router = useRouter();

  const [offer, setOffer] = useState(activeOffer);
  const [offerBusy, setOfferBusy] = useState(false);
  const [offerMsg, setOfferMsg] = useState<string | null>(null);

  async function changeOffer(value: string) {
    setOffer(value);
    setOfferBusy(true);
    setOfferMsg(null);
    try {
      const r = await setActiveOfferAction(value);
      if (!r.ok) setOfferMsg(r.error);
      else router.refresh();
    } finally {
      setOfferBusy(false);
    }
  }

  const [renderBusy, setRenderBusy] = useState(false);
  const [renderMsg, setRenderMsg] = useState<string | null>(null);
  const [renderErrors, setRenderErrors] = useState<string[]>([]);
  const [count, setCount] = useState(totalSlots);

  const byPost = useMemo(() => new Map(videos.map((v) => [v.post_number, v])), [videos]);
  const [selected, setSelected] = useState<Set<number>>(() => new Set(videos.map((v) => v.post_number)));
  const [platforms, setPlatforms] = useState<Platform[]>([...PLATFORMS]);

  // "Connected" (default): post N goes to whichever account holds slot N, per platform - no
  // picking required. "Manual": pick exactly which accounts get today's selected posts, per
  // platform - for a one-off resend or a day where you want specific accounts only.
  const [connectedMode, setConnectedMode] = useState(true);
  const [manualAccounts, setManualAccounts] = useState<Record<Platform, string[]>>({ tiktok: [], instagram: [], youtube: [], facebook: [] });
  const [sendBusy, setSendBusy] = useState(false);
  const [sendMsg, setSendMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Per platform, the connected accounts ordered by slot (unslotted ones last) - used both for
  // the "Connected" mode preview table and as the choices in "Manual" mode.
  const byPlatform = useMemo(() => {
    const out = {} as Record<Platform, PostAccount[]>;
    for (const p of PLATFORMS) {
      out[p] = postAccounts
        .filter((a) => a.platforms[p])
        .sort((a, b) => (a.slot ?? 99) - (b.slot ?? 99));
    }
    return out;
  }, [postAccounts]);

  async function createVideos() {
    setRenderBusy(true);
    setRenderMsg(null);
    setRenderErrors([]);
    try {
      const res = await fetch("/api/render", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ count }),
      });
      const j = await readJson<RenderResponse>(res);
      if ("error" in j) setRenderMsg(j.error);
      else {
        setRenderMsg(`Made ${j.created} new video${j.created === 1 ? "" : "s"}.${j.alreadyDone ? ` ${j.alreadyDone} already existed.` : ""}`);
        setRenderErrors(j.errors);
        router.refresh();
      }
    } catch (e) {
      setRenderMsg((e as Error).message);
    } finally {
      setRenderBusy(false);
    }
  }

  function togglePost(n: number) {
    setSelected((cur) => {
      const next = new Set(cur);
      if (next.has(n)) next.delete(n);
      else next.add(n);
      return next;
    });
  }

  function togglePlatform(p: Platform) {
    setPlatforms((cur) => (cur.includes(p) ? cur.filter((x) => x !== p) : [...cur, p]));
  }

  function toggleManualAccount(platform: Platform, profile: string) {
    setManualAccounts((cur) => {
      const list = cur[platform];
      return { ...cur, [platform]: list.includes(profile) ? list.filter((x) => x !== profile) : [...list, profile] };
    });
  }

  async function send() {
    setSendBusy(true);
    setSendMsg(null);
    try {
      const res = await fetch("/api/send", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          postNumbers: [...selected],
          platforms,
          mode: connectedMode ? "connected" : "manual",
          manualAccounts,
        }),
      });
      const j = await readJson<SendResponse>(res);
      if ("error" in j) setSendMsg({ ok: false, text: j.error });
      else {
        const okResults = j.results.filter((r) => r.ok);
        const scheduledCount = okResults.filter((r) => r.scheduled).length;
        const sentNowCount = okResults.length - scheduledCount;
        const failCount = j.results.length - okResults.length;
        const parts = [
          sentNowCount ? `${sentNowCount} sent now` : null,
          scheduledCount ? `${scheduledCount} scheduled for their session time` : null,
          failCount ? `${failCount} failed` : null,
        ].filter(Boolean);
        const alreadySentCount = j.skipped.filter((s) => s.kind === "already-sent").length;
        const noAccountCount = j.skipped.filter((s) => s.kind === "no-account").length;
        const skipParts = [
          alreadySentCount ? `${alreadySentCount} already sent` : null,
          noAccountCount ? `${noAccountCount} no connected account` : null,
        ].filter(Boolean);
        const skippedText = skipParts.length ? `, ${skipParts.join(", ")}` : "";
        setSendMsg({ ok: failCount === 0 && j.results.length > 0, text: `${parts.join(", ") || "Nothing sent"}${skippedText}.` });
        router.refresh();
      }
    } catch (e) {
      setSendMsg({ ok: false, text: (e as Error).message });
    } finally {
      setSendBusy(false);
    }
  }

  const canSend = connectedMode || platforms.some((p) => manualAccounts[p].length > 0);

  // Bulk delete: select any number of rendered videos, confirm once, remove them (and their
  // files in Vercel Blob) in one request.
  const selectedReady = useMemo(() => [...selected].filter((n) => byPost.has(n)), [selected, byPost]);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteMsg, setDeleteMsg] = useState<string | null>(null);

  async function confirmDelete() {
    setDeleteBusy(true);
    setDeleteMsg(null);
    try {
      const res = await fetch("/api/render", {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ posts: selectedReady }),
      });
      const j = await readJson<DeleteResponse>(res);
      if ("error" in j) setDeleteMsg(j.error);
      else {
        setSelected((cur) => {
          const next = new Set(cur);
          for (const n of selectedReady) next.delete(n);
          return next;
        });
        setConfirmOpen(false);
        router.refresh();
      }
    } catch (e) {
      setDeleteMsg((e as Error).message);
    } finally {
      setDeleteBusy(false);
    }
  }

  // Manual trigger for the same check the background refresher runs every ~90s (see
  // app/analytics-refresher.tsx) - shows the raw result directly instead of waiting and hoping,
  // so a stuck status or missing views can actually be diagnosed instead of guessed at.
  const [checkBusy, setCheckBusy] = useState(false);
  const [checkResult, setCheckResult] = useState<string | null>(null);

  async function checkNow() {
    setCheckBusy(true);
    setCheckResult(null);
    try {
      const res = await fetch("/api/analytics/refresh", { method: "POST" });
      const text = await res.text();
      let body: Record<string, unknown> | string = text;
      try {
        body = JSON.parse(text);
      } catch {
        // leave as raw text
      }
      if (typeof body === "string") {
        setCheckResult(`HTTP ${res.status}: ${body}`);
      } else {
        const { todayRows, scheduledDebug, ...summary } = body;
        const lines = [
          `HTTP ${res.status}: ${JSON.stringify(summary)}`,
          ...(Array.isArray(scheduledDebug) && scheduledDebug.length ? ["-- scheduledDebug --", ...(scheduledDebug as string[])] : []),
          ...(Array.isArray(todayRows) ? ["-- today's raw rows --", ...(todayRows as string[])] : []),
        ];
        setCheckResult(lines.join("\n"));
      }
      if (res.ok) router.refresh();
    } catch (e) {
      setCheckResult((e as Error).message);
    } finally {
      setCheckBusy(false);
    }
  }

  const slots = Array.from({ length: totalSlots }, (_, i) => i + 1);

  return (
    <>
      <Card title="Active offer">
        <p className="mb-3 text-sm text-stone-500">
          Whose hashtags apply, and which Clips/Tutorial/&lt;name&gt; folder the Tutorial section below uses - the 5
          clips themselves are shared, straight from the Clips folder.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          {offers.length > 0 ? (
            <select
              value={offer}
              disabled={offerBusy}
              onChange={(e) => changeOffer(e.target.value)}
              className={`${field} w-full max-w-xs`}
            >
              <option value="">Pick an offer...</option>
              {offers.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </select>
          ) : (
            <input
              value={offer}
              disabled={offerBusy}
              onChange={(e) => changeOffer(e.target.value)}
              placeholder="e.g. Target"
              className={`${field} w-full max-w-xs`}
            />
          )}
          {offerMsg && <span className="text-sm text-red-600">{offerMsg}</span>}
        </div>
      </Card>

      <Card title="Render today's videos">
        <p className="mb-4 text-base text-stone-600">
          Adds the day&apos;s hook on top of one of the Clips folder&apos;s 5 ready clips per post. Safe to press
          again - it only makes what&apos;s still missing.
        </p>
        <label className="mb-4 flex items-center gap-2 text-sm font-medium text-stone-700">
          Videos to create
          <input
            type="number"
            min={1}
            max={totalSlots}
            value={count}
            onChange={(e) => setCount(Math.max(1, Math.min(totalSlots, Number(e.target.value) || 1)))}
            className="w-20 rounded-lg border border-stone-300 px-2 py-1 text-sm"
          />
          <span className="text-stone-400">of {totalSlots}</span>
        </label>
        <button onClick={createVideos} disabled={renderBusy || !offer} className={primary}>
          {renderBusy ? "Rendering... this can take a minute" : `Create ${count === totalSlots ? "" : count + " "}video${count === 1 ? "" : "s"}`}
        </button>
        {renderMsg && <p className="mt-3 text-base text-stone-700">{renderMsg}</p>}
        {renderErrors.length > 0 && (
          <ul className="mt-2 list-inside list-disc text-sm text-red-600">
            {renderErrors.map((e, i) => (
              <li key={i}>{e}</li>
            ))}
          </ul>
        )}
      </Card>

      <Card title="Send">
        <div className="space-y-5">
          <div>
            <p className="mb-2 text-sm font-semibold text-stone-700">Platforms</p>
            <div className="flex flex-wrap gap-2">
              {PLATFORMS.map((p) => {
                const on = platforms.includes(p);
                const style = PLATFORM_STYLE[p];
                return (
                  <button
                    key={p}
                    onClick={() => togglePlatform(p)}
                    className={`inline-flex items-center gap-2 rounded-full border-2 px-3.5 py-1.5 text-sm font-semibold transition ${
                      on ? `${style.border} bg-stone-900 text-white dark:bg-white dark:text-stone-900` : `${style.border} bg-white text-stone-700 dark:bg-black dark:text-stone-300`
                    }`}
                  >
                    <PlatformLogo platform={p} />
                    {PLATFORM_LABEL[p]}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Toggle checked={connectedMode} onChange={setConnectedMode} />
            <div className="text-sm">
              <p className="font-semibold text-stone-800">{connectedMode ? "Connected" : "Choose accounts"}</p>
              <p className="text-stone-500">
                {connectedMode
                  ? "Each post goes to whichever account holds its slot automatically. A slot with no connected account on a platform is skipped, not shifted onto another."
                  : "Pick exactly which accounts get today's selected posts, per platform - for a resend or a one-off day."}
              </p>
            </div>
          </div>

          {connectedMode ? (
            <div className="overflow-x-auto rounded-xl border border-stone-200">
              <table className="w-full min-w-[480px] text-left text-sm">
                <thead>
                  <tr className="border-b border-stone-200 text-stone-500">
                    <th className="px-4 py-2 font-semibold">Slot</th>
                    {platforms.map((p) => (
                      <th key={p} className="px-4 py-2 font-semibold">
                        {PLATFORM_LABEL[p]}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {Array.from({ length: accounts }, (_, i) => i + 1).map((slot) => (
                    <tr key={slot} className="border-b border-stone-200 last:border-0">
                      <td className="px-4 py-2 font-medium text-stone-700">{slot}</td>
                      {platforms.map((p) => {
                        const acc = byPlatform[p].find((a) => a.slot === slot);
                        return (
                          <td key={p} className="px-4 py-2 text-stone-600">
                            {acc ? acc.usernames[p] || acc.profile : <span className="text-stone-300">—</span>}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="space-y-4">
              {platforms.map((p) => (
                <div key={p}>
                  <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-stone-700">
                    <PlatformLogo platform={p} /> {PLATFORM_LABEL[p]}
                  </p>
                  {byPlatform[p].length === 0 ? (
                    <p className="text-sm text-stone-400">No connected accounts.</p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {byPlatform[p].map((a) => {
                        const on = manualAccounts[p].includes(a.profile);
                        return (
                          <button
                            key={a.profile}
                            onClick={() => toggleManualAccount(p, a.profile)}
                            className={`rounded-full border px-3.5 py-1.5 text-sm font-medium ${
                              on ? "border-indigo-600 bg-indigo-600 text-white" : "border-stone-300 bg-white text-stone-600"
                            }`}
                          >
                            {a.usernames[p] || a.profile}
                            {a.slot && <span className="ml-1 opacity-70">· slot {a.slot}</span>}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          <button onClick={send} disabled={sendBusy || selected.size === 0 || platforms.length === 0 || !canSend} className={primary}>
            {sendBusy ? "Sending..." : `Send ${selected.size} post${selected.size === 1 ? "" : "s"}`}
          </button>
          <p className="text-sm text-stone-500">
            A post due more than a few minutes from now is scheduled for its real session time (Upload-Post fires it
            later on its own) instead of going out immediately.
          </p>
          {sendMsg && (
            <p className={`text-base ${sendMsg.ok ? "text-emerald-700" : "text-red-600"}`}>{sendMsg.text}</p>
          )}
        </div>
      </Card>

      <Card
        title={`Posts (${selected.size} / ${totalSlots} selected)`}
        action={
          <div className="flex gap-2">
            <button onClick={checkNow} disabled={checkBusy} className={secondary}>
              {checkBusy ? "Checking..." : "Check status now"}
            </button>
            <button
              onClick={() => setConfirmOpen(true)}
              disabled={selectedReady.length === 0}
              className="rounded-full border border-red-300 px-4 py-1.5 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-40 disabled:hover:bg-transparent dark:border-red-900 dark:hover:bg-red-950/30"
            >
              Delete {selectedReady.length}
            </button>
          </div>
        }
      >
        {checkResult && (
          <pre className="mb-3 max-h-80 overflow-auto whitespace-pre-wrap break-all rounded-xl bg-stone-100 p-3 font-mono text-xs text-stone-700 dark:bg-stone-800 dark:text-stone-300">
            {checkResult}
          </pre>
        )}
        <div className="mb-3 flex gap-2">
          <button onClick={() => setSelected(new Set(videos.map((v) => v.post_number)))} className={secondary}>
            Select all ready
          </button>
          <button onClick={() => setSelected(new Set())} className={secondary}>
            Select none
          </button>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {slots.map((n) => {
            const v = byPost.get(n);
            const session = Math.floor((n - 1) / accounts) + 1;
            const account = accountSlotForPost(n, accounts);
            const status = statuses[n];
            return (
              <div key={n} className="rounded-xl border border-stone-200 p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <label className="flex items-center gap-2 text-sm font-semibold text-stone-800">
                    <input
                      type="checkbox"
                      checked={selected.has(n)}
                      disabled={!v}
                      onChange={() => togglePost(n)}
                    />
                    Session {session} · Account {account}
                  </label>
                  {status && (
                    <Pill ok={status === "success"}>
                      {status === "success" ? "Sent" : status === "failed" ? "Failed" : "Pending"}
                    </Pill>
                  )}
                </div>
                {v ? (
                  <>
                    <video controls src={v.blob_url} className="w-full rounded-lg bg-black" style={{ aspectRatio: "9/16" }} />
                    <p className="mt-2 line-clamp-2 text-sm text-stone-600">{v.hook_text}</p>
                    <p className="mt-1 truncate text-xs text-stone-400">Clip: {v.clip_name}</p>
                  </>
                ) : (
                  <p className="flex aspect-[9/16] items-center justify-center rounded-lg bg-stone-100 text-sm text-stone-400">
                    Not rendered yet
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </Card>

      <ConfirmDialog
        open={confirmOpen}
        title={`Delete ${selectedReady.length} video${selectedReady.length === 1 ? "" : "s"}?`}
        body="This removes them from storage too. Those slots can be made again afterwards."
        busy={deleteBusy}
        error={deleteMsg}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={confirmDelete}
      />
    </>
  );
}
