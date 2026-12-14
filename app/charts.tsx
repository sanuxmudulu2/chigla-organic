// Small, dependency-free chart primitives for the Home page. No charting library is installed -
// these are plain SVG/HTML, sized and labelled so every value is also readable without hovering.
import type { PlatformKey } from "./platform-logos";

export function formatCompact(n: number): string {
  if (!Number.isFinite(n)) return "0";
  if (Math.abs(n) >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (Math.abs(n) >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(Math.round(n));
}

export function formatMoney(n: number): string {
  if (Math.abs(n) >= 1_000) return `$${formatCompact(n)}`;
  return `$${n.toFixed(2)}`;
}

// A single-series trend line - de-emphasised, with the current (last) hour picked out in the
// tile's accent color. One series needs no legend; each point carries its hour and value as a
// native title so it's reachable without a custom tooltip layer.
function Sparkline({ values, accentClassName }: { values: number[]; accentClassName: string }) {
  const w = 160;
  const h = 36;
  const pad = 3;
  const max = Math.max(1, ...values);
  const pts = values.map((v, i) => {
    const x = pad + (i / Math.max(1, values.length - 1)) * (w - 2 * pad);
    const y = h - pad - (v / max) * (h - 2 * pad);
    return { x, y, v, i };
  });
  const d = pts.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  const last = pts[pts.length - 1];
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-9 w-full" preserveAspectRatio="none">
      <path d={d} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="text-stone-300 dark:text-stone-700" />
      {pts.map((p) => (
        <circle key={p.i} cx={p.x} cy={p.y} r={6} className="fill-transparent">
          <title>{`Hour ${p.i + 1}: ${formatCompact(p.v)}`}</title>
        </circle>
      ))}
      {last && <circle cx={last.x} cy={last.y} r={3} className={accentClassName} />}
    </svg>
  );
}

export function StatTile({
  label,
  value,
  sublabel,
  sparkline,
  accentClassName = "fill-indigo-500 dark:fill-indigo-400",
}: {
  label: string;
  value: string;
  sublabel?: string;
  sparkline?: number[];
  accentClassName?: string;
}) {
  return (
    <div className="py-1">
      <div className="text-sm font-medium text-stone-500">{label}</div>
      <div className="mt-1 text-3xl font-semibold text-stone-900 dark:text-white">{value}</div>
      {sublabel && <div className="mt-1 text-sm text-stone-400">{sublabel}</div>}
      {sparkline && sparkline.some((v) => v > 0) && (
        <div className="mt-3">
          <Sparkline values={sparkline} accentClassName={accentClassName} />
        </div>
      )}
    </div>
  );
}

// Brand fill for each platform's bar - the same identity colors used elsewhere (platform-logos.tsx),
// so a bar's color always means the same platform across the whole dashboard.
export const PLATFORM_BAR: Record<PlatformKey, string> = {
  tiktok: "bg-stone-900 dark:bg-stone-100",
  instagram: "bg-[#E1306C]",
  youtube: "bg-[#FF0000]",
  facebook: "bg-[#1877F2]",
};

// Ranked horizontal bars - one per platform, largest first, value printed at the tip so nothing
// is gated behind a hover. `icon` carries identity; text stays in neutral ink either way.
export function RankedBars({
  rows,
}: {
  rows: { key: string; icon: React.ReactNode; label: string; value: number; barClassName: string; lead?: boolean }[];
}) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.key} className="flex items-center gap-3">
          <div className="flex w-28 shrink-0 items-center gap-2 text-sm font-medium text-stone-700 dark:text-stone-300">
            {r.icon}
            {r.label}
            {r.lead && <span title="Highest views today">🏆</span>}
          </div>
          <div className="h-6 flex-1 overflow-hidden rounded-sm bg-stone-100 dark:bg-stone-800">
            <div
              className={`h-full rounded-r-md ${r.barClassName}`}
              style={{ width: `${Math.max(2, (r.value / max) * 100)}%` }}
            />
          </div>
          <div className="w-14 shrink-0 text-right text-sm font-semibold tabular-nums text-stone-900 dark:text-white">
            {formatCompact(r.value)}
          </div>
        </li>
      ))}
    </ul>
  );
}

// Ordinal: one hue, monotone lightness - tier 3 reads as the "loudest" without introducing a
// second hue family.
const TIER_LABEL = ["", "Trending", "Potential viral", "Viral"];
const TIER_CLASS = [
  "",
  "bg-indigo-100 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300",
  "bg-indigo-300 text-indigo-900 dark:bg-indigo-800/70 dark:text-indigo-100",
  "bg-indigo-600 text-white dark:bg-indigo-500",
];

export function TierBadge({ tier }: { tier: 1 | 2 | 3 }) {
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${TIER_CLASS[tier]}`}>
      {tier === 3 && "🔥"} {TIER_LABEL[tier]}
    </span>
  );
}
