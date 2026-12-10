"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { PostStatus } from "@/lib/post-log";
import type { RenderedVideo } from "@/lib/render-store";
import { PLATFORMS, type Platform } from "@/lib/uploadpost";
import { Card, Pill } from "../ui";
import { PLATFORM_STYLE, PlatformLogo } from "../platform-logos";

const PLATFORM_LABEL: Record<Platform, string> = { tiktok: "TikTok", instagram: "Instagram", youtube: "YouTube", facebook: "Facebook" };
const primary = "rounded-full bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50";
const secondary = "rounded-full border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100 disabled:opacity-50";

type RenderResponse = { created: number; alreadyDone: number; errors: string[] } | { error: string };
type SendResponse = { results: { postNumber: number; profile: string; platform: Platform; ok: boolean; error?: string }[] } | { error: string };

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

export function CreatePanel({
  activeOffer,
  totalSlots,
  accounts,
  videos,
  statuses,
  profiles,
}: {
  activeOffer: string;
  totalSlots: number;
  accounts: number;
  videos: RenderedVideo[];
  statuses: Partial<Record<number, PostStatus>>;
  profiles: string[];
}) {
  const router = useRouter();
  const [renderBusy, setRenderBusy] = useState(false);
  const [renderMsg, setRenderMsg] = useState<string | null>(null);
  const [renderErrors, setRenderErrors] = useState<string[]>([]);
  const [count, setCount] = useState(totalSlots);

  const byPost = useMemo(() => new Map(videos.map((v) => [v.post_number, v])), [videos]);
  const [selected, setSelected] = useState<Set<number>>(() => new Set(videos.map((v) => v.post_number)));
  const [platforms, setPlatforms] = useState<Platform[]>([...PLATFORMS]);
  const [selectedProfiles, setSelectedProfiles] = useState<string[]>(profiles);
  const [sendBusy, setSendBusy] = useState(false);
  const [sendMsg, setSendMsg] = useState<{ ok: boolean; text: string } | null>(null);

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

  function toggleProfile(p: string) {
    setSelectedProfiles((cur) => (cur.includes(p) ? cur.filter((x) => x !== p) : [...cur, p]));
  }

  const [deletingPost, setDeletingPost] = useState<number | null>(null);

  async function deleteVideo(n: number) {
    if (!window.confirm(`Delete post ${n}'s video? It's removed from storage too, and the slot can be made again.`)) return;
    setDeletingPost(n);
    try {
      const res = await fetch(`/api/render?post=${n}`, { method: "DELETE" });
      const j = await readJson<{ ok: true } | { error: string }>(res);
      if ("error" in j) window.alert(j.error);
      else {
        setSelected((cur) => {
          const next = new Set(cur);
          next.delete(n);
          return next;
        });
        router.refresh();
      }
    } catch (e) {
      window.alert((e as Error).message);
    } finally {
      setDeletingPost(null);
    }
  }

  async function send() {
    setSendBusy(true);
    setSendMsg(null);
    try {
      const res = await fetch("/api/send", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ postNumbers: [...selected], platforms, profiles: selectedProfiles }),
      });
      const j = await readJson<SendResponse>(res);
      if ("error" in j) setSendMsg({ ok: false, text: j.error });
      else {
        const okCount = j.results.filter((r) => r.ok).length;
        setSendMsg({ ok: okCount === j.results.length, text: `${okCount} / ${j.results.length} sends succeeded.` });
        router.refresh();
      }
    } catch (e) {
      setSendMsg({ ok: false, text: (e as Error).message });
    } finally {
      setSendBusy(false);
    }
  }

  const slots = Array.from({ length: totalSlots }, (_, i) => i + 1);

  return (
    <>
      <Card title="Render today's videos">
        <p className="mb-4 text-base text-stone-600">
          Combines the Entry / Shopping / Checkout clips for <strong>{activeOffer || "(no offer set)"}</strong> into
          one video per post, with the day&apos;s hook burned in. Safe to press again - it only makes what&apos;s
          still missing.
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
        <button onClick={createVideos} disabled={renderBusy || !activeOffer} className={primary}>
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
        <div className="space-y-4">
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

          <div>
            <p className="mb-2 text-sm font-semibold text-stone-700">Accounts</p>
            {profiles.length === 0 ? (
              <p className="text-sm text-stone-500">No connected accounts found.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {profiles.map((p) => {
                  const on = selectedProfiles.includes(p);
                  return (
                    <button
                      key={p}
                      onClick={() => toggleProfile(p)}
                      className={`rounded-full border px-3.5 py-1.5 text-sm font-medium ${
                        on ? "border-indigo-600 bg-indigo-600 text-white" : "border-stone-300 bg-white text-stone-600"
                      }`}
                    >
                      {p}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <button
            onClick={send}
            disabled={sendBusy || selected.size === 0 || platforms.length === 0 || selectedProfiles.length === 0}
            className={primary}
          >
            {sendBusy ? "Sending..." : `Send ${selected.size} post${selected.size === 1 ? "" : "s"}`}
          </button>
          {sendMsg && (
            <p className={`text-base ${sendMsg.ok ? "text-emerald-700" : "text-red-600"}`}>{sendMsg.text}</p>
          )}
        </div>
      </Card>

      <Card title={`Posts (${selected.size} / ${totalSlots} selected)`}>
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
            const account = ((n - 1) % accounts) + 1;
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
                    <button
                      onClick={() => deleteVideo(n)}
                      disabled={deletingPost === n}
                      className="mt-2 text-sm font-medium text-red-600 hover:underline disabled:opacity-50"
                    >
                      {deletingPost === n ? "Deleting..." : "Delete video"}
                    </button>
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
    </>
  );
}
