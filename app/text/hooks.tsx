"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Hook } from "@/lib/content";
import { addHooksBulkAction, deleteHooksAction, updateHookTextAction } from "../actions";
import { Card, ConfirmDialog } from "../ui";
import { ICONS } from "../icons";

const field = "w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-base outline-none focus:border-indigo-500";
const danger = "rounded-full border border-red-300 px-4 py-1.5 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-40 disabled:hover:bg-transparent dark:border-red-900 dark:hover:bg-red-950/30";

export function HooksCard({ hooks }: { hooks: Hook[] }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [deleteOpen, setDeleteOpen] = useState(false);
  const clickTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [editingId, setEditingId] = useState<number | null>(null);
  const [editText, setEditText] = useState("");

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

  // Single click (after a short wait, so a second click can still arrive) toggles just that one
  // hook. A double-click on any selector instead selects everything, or - if everything's already
  // selected - clears the selection; see selectAllOrNone.
  function clickSelector(id: number) {
    if (clickTimer.current) clearTimeout(clickTimer.current);
    clickTimer.current = setTimeout(() => {
      setSelected((cur) => {
        const next = new Set(cur);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      });
      clickTimer.current = null;
    }, 250);
  }

  function doubleClickSelector() {
    if (clickTimer.current) {
      clearTimeout(clickTimer.current);
      clickTimer.current = null;
    }
    setSelected((cur) => (cur.size === hooks.length && hooks.length > 0 ? new Set() : new Set(hooks.map((h) => h.id))));
  }

  function startEdit(h: Hook) {
    setEditingId(h.id);
    setEditText(h.text);
  }

  function saveEdit() {
    if (editingId === null) return;
    const id = editingId;
    run(() => updateHookTextAction(id, editText), () => setEditingId(null));
  }

  const lineCount = text.split("\n").filter((l) => l.trim()).length;

  return (
    <Card
      title={`Hooks · ${hooks.length}`}
      className="lg:col-span-2"
      action={
        <button onClick={() => setDeleteOpen(true)} disabled={pending || selected.size === 0} className={danger}>
          Delete {selected.size}
        </button>
      }
    >
      <p className="mb-3 text-sm text-stone-500">
        The text burned onto each combined video. Paste a day&apos;s batch at once, one per line - posts cycle
        through all of them. Click a hook&apos;s selector to pick it for deletion; double-click any selector to
        select (or deselect) all of them at once.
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
            <button
              type="button"
              onClick={() => clickSelector(h.id)}
              onDoubleClick={doubleClickSelector}
              aria-label={selected.has(h.id) ? "Deselect hook" : "Select hook"}
              aria-pressed={selected.has(h.id)}
              className={`mt-1 h-4 w-4 shrink-0 rounded-full border-2 transition ${
                selected.has(h.id) ? "border-indigo-600 bg-indigo-600" : "border-stone-300 dark:border-stone-600"
              }`}
            />
            <span className="mt-0.5 shrink-0 text-xs font-semibold tabular-nums text-stone-400">{i + 1}</span>
            {editingId === h.id ? (
              <div className="min-w-0 flex-1 space-y-2">
                <textarea
                  value={editText}
                  onChange={(e) => setEditText(e.target.value)}
                  rows={2}
                  autoFocus
                  className={`${field} text-sm`}
                />
                <div className="flex gap-2">
                  <button
                    disabled={pending || !editText.trim()}
                    onClick={saveEdit}
                    className="rounded-full bg-indigo-600 px-3 py-1 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
                  >
                    Save
                  </button>
                  <button
                    disabled={pending}
                    onClick={() => setEditingId(null)}
                    className="rounded-full border border-stone-300 px-3 py-1 text-xs font-medium text-stone-600 hover:bg-stone-100"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <>
                <p className="min-w-0 flex-1 whitespace-pre-wrap text-sm text-stone-900 dark:text-stone-100">{h.text}</p>
                <button
                  disabled={pending}
                  onClick={() => startEdit(h)}
                  aria-label="Edit hook"
                  className="shrink-0 rounded-full p-1 text-stone-400 transition hover:bg-stone-100 hover:text-indigo-600 disabled:opacity-50"
                >
                  {ICONS.pencil}
                </button>
              </>
            )}
          </li>
        ))}
        {hooks.length === 0 && <li className="py-3 text-base text-stone-500">No hooks yet.</li>}
      </ul>

      <ConfirmDialog
        open={deleteOpen}
        title={`Delete ${selected.size} hook${selected.size === 1 ? "" : "s"}?`}
        busy={pending}
        onCancel={() => setDeleteOpen(false)}
        onConfirm={() =>
          run(
            () => deleteHooksAction([...selected]),
            () => {
              setSelected(new Set());
              setDeleteOpen(false);
            },
          )
        }
      />
    </Card>
  );
}
