"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Hook } from "@/lib/content";
import { addHooksBulkAction, deleteHookAction, setHookActiveAction } from "../actions";
import { Card } from "../ui";

const field = "w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-base outline-none focus:border-indigo-500";

export function HooksCard({ hooks }: { hooks: Hook[] }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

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
    <Card title={`Hooks · ${hooks.filter((h) => h.active).length} on`} className="lg:col-span-2">
      <p className="mb-3 text-sm text-stone-500">
        The text burned onto each combined video. Paste many at once, one per line - a day&apos;s posts cycle
        through all the ones that are on.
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
        {hooks.map((h) => (
          <li
            key={h.id}
            className="flex items-start justify-between gap-3 rounded-xl border border-stone-200 px-3 py-2"
          >
            <p className={`whitespace-pre-wrap text-sm ${h.active ? "text-stone-900" : "text-stone-400 line-through"}`}>
              {h.text}
            </p>
            <div className="flex shrink-0 items-center gap-2">
              <label className="flex items-center gap-1.5 text-xs text-stone-600">
                <input
                  type="checkbox"
                  checked={h.active}
                  disabled={pending}
                  onChange={(e) => run(() => setHookActiveAction(h.id, e.target.checked))}
                />
                On
              </label>
              <button
                disabled={pending}
                onClick={() => window.confirm("Delete this hook?") && run(() => deleteHookAction(h.id))}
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
    </Card>
  );
}
