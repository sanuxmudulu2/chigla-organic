"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Hashtag, HashtagCategory } from "@/lib/content";
import { addHashtagAction, deleteHashtagAction, setHashtagActiveAction } from "../actions";
import { Card, ConfirmDialog } from "../ui";

const field = "min-w-0 flex-1 rounded-xl border border-stone-300 bg-white px-4 py-2.5 text-base outline-none focus:border-indigo-500";
const selectField = "rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-base outline-none focus:border-indigo-500";

function Pills({
  tags,
  pending,
  onToggle,
  onDelete,
}: {
  tags: Hashtag[];
  pending: boolean;
  onToggle: (t: Hashtag) => void;
  onDelete: (t: Hashtag) => void;
}) {
  if (tags.length === 0) return <p className="text-sm text-stone-500">None yet.</p>;
  return (
    <div className="flex flex-wrap gap-2">
      {tags.map((t) => (
        <span
          key={t.id}
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition ${
            t.active
              ? "border-indigo-300 bg-indigo-50 text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-200"
              : "border-stone-300 text-stone-400 line-through"
          }`}
        >
          <button disabled={pending} onClick={() => onToggle(t)} className="hover:underline" title={t.active ? "Click to pause" : "Click to turn back on"}>
            {t.tag}
          </button>
          <button disabled={pending} onClick={() => onDelete(t)} className="text-stone-400 hover:text-red-600" aria-label={`Delete ${t.tag}`}>
            ✕
          </button>
        </span>
      ))}
    </div>
  );
}

export function HashtagsCard({ tags, offers }: { tags: Hashtag[]; offers: string[] }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [toDelete, setToDelete] = useState<Hashtag | null>(null);

  const [broadTag, setBroadTag] = useState("");
  const [companyTag, setCompanyTag] = useState("");
  const [companyOffer, setCompanyOffer] = useState("");
  const [productTag, setProductTag] = useState("");

  function run(work: () => Promise<{ ok: boolean; error?: string }>, onOk?: () => void) {
    setError(null);
    start(async () => {
      const r = await work();
      if (!r.ok) setError(r.error ?? "Something went wrong.");
      else {
        onOk?.();
        router.refresh();
      }
    });
  }

  function add(category: HashtagCategory, tag: string, offer: string | undefined, clear: () => void) {
    run(() => addHashtagAction(tag, category, offer), clear);
  }

  const broad = tags.filter((t) => t.category === "broad");
  const company = tags.filter((t) => t.category === "company");
  const product = tags.filter((t) => t.category === "product");
  const offerGroups = Array.from(new Set([...offers, ...company.map((t) => t.offer ?? "")])).filter(Boolean);

  return (
    <Card title={`Hashtags · ${broad.filter((t) => t.active).length + company.filter((t) => t.active).length + product.filter((t) => t.active).length} on`} className="lg:col-span-2">
      <p className="mb-5 text-sm text-stone-500">
        Every post uses 5: 1 broad tag (random), 2 for whichever offer is active, and 2 product tags you turn on
        for what&apos;s currently being promoted.
      </p>
      {error && <p className="mb-4 text-sm text-red-600">{error}</p>}

      <div className="space-y-6">
        <section>
          <h3 className="mb-2 text-sm font-semibold text-stone-700 dark:text-stone-300">Broad · one picked at random every post</h3>
          <div className="mb-3 flex gap-2">
            <input
              value={broadTag}
              onChange={(e) => setBroadTag(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && broadTag.trim() && add("broad", broadTag, undefined, () => setBroadTag(""))}
              placeholder="#fyp"
              className={field}
            />
            <button
              disabled={pending || !broadTag.trim()}
              onClick={() => add("broad", broadTag, undefined, () => setBroadTag(""))}
              className="rounded-full bg-indigo-600 px-5 py-2 text-sm font-medium text-white transition hover:bg-indigo-500 disabled:opacity-50"
            >
              Add
            </button>
          </div>
          <Pills
            tags={broad}
            pending={pending}
            onToggle={(t) => run(() => setHashtagActiveAction(t.id, !t.active))}
            onDelete={setToDelete}
          />
        </section>

        <section>
          <h3 className="mb-2 text-sm font-semibold text-stone-700 dark:text-stone-300">Company · 2 picked for whichever offer is active</h3>
          <div className="mb-3 flex flex-wrap gap-2">
            {offers.length > 0 ? (
              <select value={companyOffer} onChange={(e) => setCompanyOffer(e.target.value)} className={selectField}>
                <option value="">Pick an offer...</option>
                {offers.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
            ) : (
              <input
                value={companyOffer}
                onChange={(e) => setCompanyOffer(e.target.value)}
                placeholder="Offer, e.g. Target"
                className={`${selectField} w-40`}
              />
            )}
            <input
              value={companyTag}
              onChange={(e) => setCompanyTag(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && companyTag.trim() && companyOffer && add("company", companyTag, companyOffer, () => setCompanyTag(""))}
              placeholder="#target"
              className={field}
            />
            <button
              disabled={pending || !companyTag.trim() || !companyOffer}
              onClick={() => add("company", companyTag, companyOffer, () => setCompanyTag(""))}
              className="rounded-full bg-indigo-600 px-5 py-2 text-sm font-medium text-white transition hover:bg-indigo-500 disabled:opacity-50"
            >
              Add
            </button>
          </div>
          {offerGroups.length === 0 ? (
            <p className="text-sm text-stone-500">No company hashtags yet.</p>
          ) : (
            <div className="space-y-3">
              {offerGroups.map((o) => (
                <div key={o}>
                  <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-stone-400">{o}</p>
                  <Pills
                    tags={company.filter((t) => t.offer === o)}
                    pending={pending}
                    onToggle={(t) => run(() => setHashtagActiveAction(t.id, !t.active))}
                    onDelete={setToDelete}
                  />
                </div>
              ))}
            </div>
          )}
        </section>

        <section>
          <h3 className="mb-2 text-sm font-semibold text-stone-700 dark:text-stone-300">Product · 2 picked from whichever are on right now</h3>
          <p className="mb-2 text-xs text-stone-500">Turn these on/off per batch to match what you&apos;re actually promoting (e.g. #ipad, #airpods).</p>
          <div className="mb-3 flex gap-2">
            <input
              value={productTag}
              onChange={(e) => setProductTag(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && productTag.trim() && add("product", productTag, undefined, () => setProductTag(""))}
              placeholder="#ipad"
              className={field}
            />
            <button
              disabled={pending || !productTag.trim()}
              onClick={() => add("product", productTag, undefined, () => setProductTag(""))}
              className="rounded-full bg-indigo-600 px-5 py-2 text-sm font-medium text-white transition hover:bg-indigo-500 disabled:opacity-50"
            >
              Add
            </button>
          </div>
          <Pills
            tags={product}
            pending={pending}
            onToggle={(t) => run(() => setHashtagActiveAction(t.id, !t.active))}
            onDelete={setToDelete}
          />
        </section>
      </div>

      <ConfirmDialog
        open={toDelete !== null}
        title={`Delete ${toDelete?.tag}?`}
        busy={pending}
        onCancel={() => setToDelete(null)}
        onConfirm={() => toDelete && run(() => deleteHashtagAction(toDelete.id), () => setToDelete(null))}
      />
    </Card>
  );
}
