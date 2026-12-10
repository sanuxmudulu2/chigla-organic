"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Hook } from "@/lib/content";
import { addHooksBulkAction, clearHooksAction, deleteHookAction, setHookActiveAction } from "../actions";
import { Card, ConfirmDialog, Toggle } from "../ui";

const field = "w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-base outline-none focus:border-indigo-500";
const secondary = "rounded-full border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100 disabled:opacity-50";

export function HooksCard({ hooks }: { hooks: Hook[] }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [toDelete, setToDelete] = useState<Hook | null>(null);
  const [clearOpen, setClearOpen] = useState(false);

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

  const lineCount = text.split("\n").filter((l) => l.trim()).length;

  return (
    <Card
      title={`Hooks · ${hooks.filter((h) => h.active).length} on`}
      className="lg:col-span-2"
      action={
        hooks.length > 0 && (
          <button onClick={() => setClearOpen(true)} disabled={pending} className={secondary}>
            Clear all
          </button>
        )
      }
    >
      <p className="mb-3 text-sm text-stone-500">
        The text burned onto each combined video. Paste a day&apos;s batch at once, one per line - posts cycle
        through all the ones that are on. Use Clear all to wipe the list clean before pasting tomorrow&apos;s.
      </p>
      <div className="space-y-3">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={6}
          placeholder={"One hook per line, e.g.\nIts a $750 Target credit\nWait for the end...\nDont skip this one"}
          className={field}
        />
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm text-stone-500">{lineCount} line{lineCount === 1 ? "" : "s"}</span>
          <button
            disabled={pending || lineCount === 0}
            onClick={() => run(() => addHooksBulkAction(text), () => setText(""))}
            className="rounded-full bg-indigo-600 px-5 py-2 text-sm font-medium text-white transition hover:bg-indigo-500 disabled:opacity-50"
          >
            Add {lineCount || ""} hook{lineCount === 1 ? "" : "s"}
          </button>
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}
      </div>

      <ul className="mt-6 grid gap-2 sm:grid-cols-2">
        {hooks.map((h, i) => (
          <li
            key={h.id}
            className="flex items-start gap-3 rounded-xl border border-stone-200 px-3 py-2.5 transition hover:border-stone-300 dark:border-stone-800 dark:hover:border-stone-700"
          >
            <span className="mt-0.5 shrink-0 text-xs font-semibold tabular-nums text-stone-400">{i + 1}</span>
            <p className={`min-w-0 flex-1 whitespace-pre-wrap text-sm ${h.active ? "text-stone-900 dark:text-stone-100" : "text-stone-400 line-through"}`}>
              {h.text}
            </p>
            <div className="flex shrink-0 items-center gap-2">
              <Toggle checked={h.active} disabled={pending} onChange={(v) => run(() => setHookActiveAction(h.id, v))} />
              <button
                disabled={pending}
                onClick={() => setToDelete(h)}
                className="rounded-full px-2 py-1 text-sm text-stone-400 transition hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                aria-label="Delete hook"
              >
                ✕
              </button>
            </div>
          </li>
        ))}
        {hooks.length === 0 && <li className="py-3 text-base text-stone-500">No hooks yet.</li>}
      </ul>

      <ConfirmDialog
        open={toDelete !== null}
        title="Delete this hook?"
        body={toDelete?.text}
        busy={pending}
        onCancel={() => setToDelete(null)}
        onConfirm={() => toDelete && run(() => deleteHookAction(toDelete.id), () => setToDelete(null))}
      />
      <ConfirmDialog
        open={clearOpen}
        title={`Delete all ${hooks.length} hooks?`}
        body="This clears the whole list, ready for a fresh day's batch."
        confirmLabel="Clear all"
        busy={pending}
        onCancel={() => setClearOpen(false)}
        onConfirm={() => run(() => clearHooksAction(), () => setClearOpen(false))}
      />
    </Card>
  );
}
