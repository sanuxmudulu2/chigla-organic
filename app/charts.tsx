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

export function StatTile({ label, value, sublabel }: { label: string; value: string; sublabel?: string }) {
  return (
    <div className="py-1">
      <div className="text-sm font-medium text-stone-500">{label}</div>
      <div className="mt-1 text-3xl font-semibold text-stone-900 dark:text-white">{value}</div>
      {sublabel && <div className="mt-1 text-sm text-stone-400">{sublabel}</div>}
    </div>
  );
}

// Hour field 1-24 -> a clock label ("12AM", "5PM", ...), assuming hour N covers (N-1):00 to
// N:00 New York time, same as the rest of this file's hour bucketing.
function clockLabel(hour: number): string {
  const h24 = (hour - 1) % 24;
  const period = h24 < 12 ? "AM" : "PM";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}${period}`;
}

// Catmull-Rom -> cubic Bezier, so the line (and its area fill) reads as a curve instead of
// straight hour-to-hour segments.
function smoothPath(points: { x: number; y: number }[]): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M${points[0].x.toFixed(1)},${points[0].y.toFixed(1)}`;
  let d = `M${points[0].x.toFixed(1)},${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i === 0 ? i : i - 1];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2 < points.length ? i + 2 : i + 1];
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C${cp1x.toFixed(1)},${cp1y.toFixed(1)} ${cp2x.toFixed(1)},${cp2y.toFixed(1)} ${p2.x.toFixed(1)},${p2.y.toFixed(1)}`;
  }
  return d;
}

// Up to 6 evenly-spaced indices (always including the first and last point) - enough clock
// labels to orient without crowding a 600px-wide chart.
function pickLabelIndices(count: number): number[] {
  const n = Math.min(6, count);
  if (n <= 1) return count > 0 ? [0] : [];
  return Array.from({ length: n }, (_, i) => Math.round((i * (count - 1)) / (n - 1)));
}

// A single series earning its own graph (rather than a KPI number) - a curved line with a light
// area wash, one hue, no legend needed. Every point carries its hour and value as a native title
// so it's reachable without a custom tooltip layer, and the current hour is labelled directly.
export function HourlyLineChart({
  points,
  valueFormatter,
  accentClassName = "text-indigo-500 dark:text-indigo-400",
}: {
  points: { hour: number; value: number }[];
  valueFormatter: (n: number) => string;
  accentClassName?: string;
}) {
  const w = 600;
  const h = 160;
  const padX = 8;
  const padY = 14;
  const max = Math.max(1, ...points.map((p) => p.value));
  const stepX = points.length > 1 ? (w - 2 * padX) / (points.length - 1) : 0;
  const xy = points.map((p, i) => ({ ...p, x: padX + i * stepX, y: h - padY - (p.value / max) * (h - 2 * padY) }));
  const linePath = smoothPath(xy);
  const last = xy[xy.length - 1];
  const areaPath = xy.length > 0 ? `${linePath} L${last.x.toFixed(1)},${h - padY} L${xy[0].x.toFixed(1)},${h - padY} Z` : "";

  if (points.length === 0) return <p className="text-sm text-stone-400">No hours have elapsed yet today.</p>;

  const labelIndices = pickLabelIndices(xy.length);

  return (
    <div>
      <svg viewBox={`0 0 ${w} ${h}`} className="h-40 w-full" preserveAspectRatio="none">
        <line x1={padX} y1={h - padY} x2={w - padX} y2={h - padY} className="stroke-stone-200 dark:stroke-stone-800" strokeWidth={1} />
        <path d={areaPath} className={`fill-current ${accentClassName}`} opacity={0.1} stroke="none" />
        <path d={linePath} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={accentClassName} />
        {xy.map((p) => (
          <circle key={p.hour} cx={p.x} cy={p.y} r={8} className="fill-transparent">
            <title>{`${clockLabel(p.hour)}: ${valueFormatter(p.value)}`}</title>
          </circle>
        ))}
        {last && <circle cx={last.x} cy={last.y} r={3} className={`fill-current ${accentClassName}`} />}
      </svg>
      <div className="mt-1 flex justify-between text-xs text-stone-400">
        {labelIndices.map((i) => (
          <span key={xy[i].hour}>{clockLabel(xy[i].hour)}</span>
        ))}
      </div>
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
    <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${TIER_CLASS[tier]}`}>
      {TIER_LABEL[tier]}
    </span>
  );
}
