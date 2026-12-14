// Live client for the Glitchy affiliate network (https://api.glitchy.com). Organic posts carry no
// sub ID, so unlike chigla-ads there is no per-account/source breakdown here - just today's totals,
// bucketed by Glitchy's own "hour" field (1-24, EST-anchored). Nothing is cached: Glitchy already
// holds the full day, so every call just re-reads and re-buckets it.
const URL = "https://api.glitchy.com/v3/stats";

export type HourTotals = { hour: number; clicks: number; conversions: number; revenue: number };

export type GlitchyToday = {
  hourly: HourTotals[]; // always 24 entries, hour 1..24, zero-filled
  totalClicks: number;
  totalConversions: number;
  totalRevenue: number;
};

export function glitchyConfigured(): boolean {
  return Boolean(process.env.GLITCHY_TOKEN);
}

export async function getGlitchyToday(date: string): Promise<GlitchyToday> {
  const token = process.env.GLITCHY_TOKEN;
  if (!token) throw new Error("GLITCHY_TOKEN is not set in .env.local");

  const res = await fetch(`${URL}?rangeTypeValue=Today&startDate=${date}&endDate=${date}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json, text/plain, */*" },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Glitchy responded with status ${res.status}`);
  const data = (await res.json()) as unknown;
  const entries: unknown[] = Array.isArray(data)
    ? data
    : ((data as Record<string, unknown>)?.data as unknown[]) ??
      ((data as Record<string, unknown>)?.results as unknown[]) ?? [data];

  const byHour = new Map<number, HourTotals>();
  for (let h = 1; h <= 24; h++) byHour.set(h, { hour: h, clicks: 0, conversions: 0, revenue: 0 });

  for (const raw of entries) {
    const r = raw as Record<string, unknown>;
    const stat = (r?.Stat ?? r?.stat ?? r) as Record<string, unknown>;
    const hour = Number(stat?.hour);
    if (!Number.isInteger(hour) || hour < 1 || hour > 24) continue;
    const row = byHour.get(hour)!;
    row.clicks += Number(stat?.clicks ?? 0);
    row.conversions += Number(stat?.conversions ?? 0);
    row.revenue += Number(stat?.payout ?? 0);
  }

  const hourly = [...byHour.values()];
  return {
    hourly,
    totalClicks: hourly.reduce((s, h) => s + h.clicks, 0),
    totalConversions: hourly.reduce((s, h) => s + h.conversions, 0),
    totalRevenue: Math.round(hourly.reduce((s, h) => s + h.revenue, 0) * 100) / 100,
  };
}
