"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { PostStatus } from "@/lib/post-log";
import type { RenderedVideo } from "@/lib/render-store";
import { PLATFORMS, type Platform } from "@/lib/uploadpost";
import { setActiveOfferAction, setActiveProductAction } from "../actions";
import { Card, ConfirmDialog, Pill } from "../ui";
import { PLATFORM_STYLE, PlatformLogo } from "../platform-logos";

const PLATFORM_LABEL: Record<Platform, string> = { tiktok: "TikTok", instagram: "Instagram", youtube: "YouTube", facebook: "Facebook" };
const primary = "rounded-full bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50";
const secondary = "rounded-full border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100 disabled:opacity-50";
const field = "rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-base outline-none focus:border-indigo-500";

type RenderResponse = { created: number; alreadyDone: number; errors: string[] } | { error: string };
type SendResponse = { results: { postNumber: number; profile: string; platform: Platform; ok: boolean; error?: string }[] } | { error: string };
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
  activeProduct,
  products,
  totalSlots,
  accounts,
  videos,
  statuses,
  profiles,
}: {
  activeOffer: string;
  offers: string[];
  activeProduct: string;
  products: string[];
  totalSlots: number;
  accounts: number;
  videos: RenderedVideo[];
  statuses: Partial<Record<number, PostStatus>>;
  profiles: string[];
}) {
  const router = useRouter();

  const [offer, setOffer] = useState(activeOffer);
  const [offerBusy, setOfferBusy] = useState(false);
  const [offerMsg, setOfferMsg] = useState<string | null>(null);

  async function changeOffer(value: string) {
    setOffer(value);
    setProduct(""); // the product list depends on the offer, so the pick is cleared server-side too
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

  const [product, setProduct] = useState(activeProduct);
  const [productBusy, setProductBusy] = useState(false);
  const [productMsg, setProductMsg] = useState<string | null>(null);

  async function changeProduct(value: string) {
    setProduct(value);
    setProductBusy(true);
    setProductMsg(null);
    try {
      const r = await setActiveProductAction(value);
      if (!r.ok) setProductMsg(r.error);
      else router.refresh();
    } finally {
      setProductBusy(false);
    }
  }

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

  const slots = Array.from({ length: totalSlots }, (_, i) => i + 1);

  return (
    <>
      <Card title="Active offer & product">
        <p className="mb-3 text-sm text-stone-500">Which Offers/&lt;name&gt;/Shopping/&lt;product&gt; folder in Drive this page renders from.</p>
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

        <div className="mt-3 flex flex-wrap items-center gap-3">
          {products.length > 0 ? (
            <select
              value={product}
              disabled={productBusy || !offer}
              onChange={(e) => changeProduct(e.target.value)}
              className={`${field} w-full max-w-xs`}
            >
              <option value="">Pick a product...</option>
              {products.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          ) : (
            <input
              value={product}
              disabled={productBusy || !offer}
              onChange={(e) => changeProduct(e.target.value)}
              placeholder="e.g. iPad"
              className={`${field} w-full max-w-xs`}
            />
          )}
          {productMsg && <span className="text-sm text-red-600">{productMsg}</span>}
        </div>
      </Card>

      <Card title="Render today's videos">
        <p className="mb-4 text-base text-stone-600">
          Combines the Entry / Shopping / Checkout (or Unboxing) clips for{" "}
          <strong>{offer || "(no offer set)"}</strong> / <strong>{product || "(no product set)"}</strong> into one
          video per post, with the day&apos;s hook burned in. Safe to press again - it only makes what&apos;s still
          missing.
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
        <button onClick={createVideos} disabled={renderBusy || !offer || !product} className={primary}>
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

      <Card
        title={`Posts (${selected.size} / ${totalSlots} selected)`}
        action={
          <button
            onClick={() => setConfirmOpen(true)}
            disabled={selectedReady.length === 0}
            className="rounded-full border border-red-300 px-4 py-1.5 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-40 disabled:hover:bg-transparent dark:border-red-900 dark:hover:bg-red-950/30"
          >
            Delete {selectedReady.length}
          </button>
        }
      >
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
                    <p className="mt-1 text-xs text-stone-400">
                      {v.product} · ends in {v.video_type === "unboxing" ? "Unboxing" : "Checkout"}
                    </p>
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
