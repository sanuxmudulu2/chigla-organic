import { DEFAULT_SCHEDULE as S, todayIn } from "@/lib/config";
import { dbReady } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { getPostStatuses } from "@/lib/post-log";
import { listRenderedVideosSince } from "@/lib/render-store";
import { buildPlan } from "@/lib/schedule";
import { getGlitchyToday, glitchyConfigured, type GlitchyToday } from "@/lib/glitchy";
import { listPostAnalytics, listPostAnalyticsSince, tierFor, type PostAnalyticsRow } from "@/lib/post-analytics";
import { PLATFORMS } from "@/lib/uploadpost";
import { Card, Notice, PageHeader } from "./ui";
import { Countdown } from "./live";
import { DaySessions } from "./sessions";
import { AnalyticsRefresher } from "./analytics-refresher";
import { PLATFORM_BAR, RankedBars, StatTile, formatCompact, formatMoney } from "./charts";
import { PlatformLogo, type PlatformKey } from "./platform-logos";
import { ViralWatch, type ViralRow } from "./viral-watch";

const TIME = new Intl.DateTimeFormat("en-US", { timeZone: S.timeZone, hour: "numeric", minute: "2-digit" });
const DAY = new Intl.DateTimeFormat("en-US", { timeZone: S.timeZone, weekday: "long", day: "numeric", month: "long" });
const PLATFORM_NAME: Record<PlatformKey, string> = { tiktok: "TikTok", instagram: "Instagram", youtube: "YouTube", facebook: "Facebook" };

function addDays(date: string, n: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
}

export default async function TodayPage() {
  const today = todayIn(S.timeZone);
  const sinceDate = addDays(today, -7);

  const [{ settings, error: dbError }, { statuses, error: logError }] = await Promise.all([
    getSettings(),
    getPostStatuses(today),
  ]);

  let analyticsToday: PostAnalyticsRow[] = [];
  let analyticsRecent: PostAnalyticsRow[] = [];
  const hookByKey = new Map<string, string>();
  let analyticsError: string | undefined;
  if (dbReady()) {
    try {
      const [a1, a2, rv] = await Promise.all([
        listPostAnalytics(today),
        listPostAnalyticsSince(sinceDate),
        listRenderedVideosSince(sinceDate),
      ]);
      analyticsToday = a1;
      analyticsRecent = a2;
      for (const v of rv) hookByKey.set(`${v.post_date}|${v.post_number}`, v.hook_text);
    } catch (e) {
      analyticsError = (e as Error).message;
    }
  }

  let glitchy: GlitchyToday | null = null;
  let glitchyError: string | undefined;
  if (glitchyConfigured()) {
    try {
      glitchy = await getGlitchyToday(today);
    } catch (e) {
      glitchyError = (e as Error).message;
    }
  }

  const plan = buildPlan({ ...S, sessionTimes: settings.sessionTimes, staggerMinutes: settings.staggerMinutes }, today, 1);
  // The page is dynamic (see layout's connection()), so reading the clock per request is intended.
  // eslint-disable-next-line react-hooks/purity
  const now = Date.now();
  const nextIndex = plan.findIndex((p) => Date.parse(p.publishAt) > now);
  const next = nextIndex === -1 ? null : plan[nextIndex];

  // Glitchy's hour field is 1-24; only show hours that have actually happened today.
  const nyHourStr = new Intl.DateTimeFormat("en-US", { timeZone: S.timeZone, hour: "2-digit", hour12: false }).format(new Date(now));
  const currentHour = (parseInt(nyHourStr, 10) % 24) + 1;
  const elapsedHourly = glitchy?.hourly.filter((h) => h.hour <= currentHour) ?? [];

  const viewsByPlatform = Object.fromEntries(PLATFORMS.map((p) => [p, 0])) as Record<PlatformKey, number>;
  for (const r of analyticsToday) viewsByPlatform[r.platform] = (viewsByPlatform[r.platform] ?? 0) + r.views;
  const totalViewsToday = Object.values(viewsByPlatform).reduce((s, v) => s + v, 0);
  const leadingPlatform = PLATFORMS.reduce((best, p) => (viewsByPlatform[p] > viewsByPlatform[best] ? p : best), PLATFORMS[0]);

  const barRows = PLATFORMS.map((p) => ({
    key: p,
    icon: <PlatformLogo platform={p} />,
    label: PLATFORM_NAME[p],
    value: viewsByPlatform[p],
    barClassName: PLATFORM_BAR[p],
    lead: totalViewsToday > 0 && p === leadingPlatform,
  }));

  const viralRows: ViralRow[] = analyticsRecent
    .map((r): ViralRow | null => {
      const tier = tierFor(r.views, settings.viralTiers[r.platform]);
      if (tier === 0) return null;
      return {
        key: `${r.post_date}|${r.post_number}|${r.platform}`,
        tier,
        platform: r.platform,
        profile: r.profile,
        views: r.views,
        deltaViews: r.prev_views !== null ? r.views - r.prev_views : null,
        hookText: hookByKey.get(`${r.post_date}|${r.post_number}`) ?? "—",
        postDate: r.post_date,
        postNumber: r.post_number,
      };
    })
    .filter((r): r is ViralRow => r !== null)
    .sort((a, b) => b.tier - a.tier || b.views - a.views);

  const notices = [
    dbError && `Database: ${dbError}`,
    logError && `Post log: ${logError}`,
    analyticsError && `Video views: ${analyticsError}`,
    glitchyError && `Glitchy: ${glitchyError}`,
  ].filter(Boolean);

  return (
    <>
      <AnalyticsRefresher />
      <PageHeader title="Home" sub={`${DAY.format(new Date())} · New York time`} />

      {notices.length > 0 && (
        <div className="space-y-1 rounded-xl bg-amber-50 p-4 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          {notices.map((n) => (
            <p key={n as string}>{n}</p>
          ))}
        </div>
      )}

      <Card title="Next post">
        {!settings.postingEnabled ? (
          <p className="text-lg text-stone-700 dark:text-stone-300">Posting is paused in Settings.</p>
        ) : next ? (
          <>
            <div className="text-4xl font-semibold text-stone-900 dark:text-white">Post {nextIndex + 1}</div>
            <p className="mt-3 text-base text-stone-600 dark:text-stone-400">
              at {TIME.format(new Date(next.publishAt))} · starts in{" "}
              <span className="font-semibold text-stone-900 dark:text-white">
                <Countdown target={next.publishAt} />
              </span>
            </p>
          </>
        ) : (
          <p className="text-lg text-stone-700 dark:text-stone-300">No more posts today.</p>
        )}
      </Card>

      <Card title="Clicks & conversions (Glitchy, today)">
        {!glitchyConfigured() ? (
          <Notice>Set GLITCHY_TOKEN in .env.local to show today&apos;s clicks, conversions and revenue here.</Notice>
        ) : glitchy ? (
          <div className="grid grid-cols-1 gap-6 divide-y divide-stone-200 sm:grid-cols-3 sm:divide-y-0 sm:divide-x dark:divide-stone-800">
            <StatTile label="Clicks" value={formatCompact(glitchy.totalClicks)} sparkline={elapsedHourly.map((h) => h.clicks)} />
            <StatTile
              label="Conversions"
              value={formatCompact(glitchy.totalConversions)}
              sparkline={elapsedHourly.map((h) => h.conversions)}
              accentClassName="fill-emerald-500 dark:fill-emerald-400"
            />
            <StatTile
              label="Revenue"
              value={formatMoney(glitchy.totalRevenue)}
              sparkline={elapsedHourly.map((h) => h.revenue)}
              accentClassName="fill-pink-500 dark:fill-pink-400"
            />
          </div>
        ) : (
          <p className="text-base text-stone-600 dark:text-stone-400">No data yet.</p>
        )}
      </Card>

      <Card title="Video views today">
        {!dbReady() ? (
          <Notice>The database isn&apos;t connected, so video views can&apos;t be shown.</Notice>
        ) : (
          <>
            <div className="mb-5">
              <div className="text-sm font-medium text-stone-500">Total views, all platforms</div>
              <div className="mt-1 text-3xl font-semibold text-stone-900 dark:text-white">{formatCompact(totalViewsToday)}</div>
            </div>
            <RankedBars rows={barRows} />
            <p className="mt-4 text-sm text-stone-400">
              Updates as this page stays open - Upload-Post only allows so many analytics requests at once.
            </p>
          </>
        )}
      </Card>

      {dbReady() && <ViralWatch rows={viralRows} />}

      <details className="lift group rounded-2xl border border-stone-200 bg-white shadow-sm dark:border-stone-800 dark:bg-stone-900">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-6 py-4 text-sm font-semibold uppercase tracking-wide text-stone-500">
          Posting schedule
          <span className="text-stone-400 transition-transform group-open:rotate-180">▾</span>
        </summary>
        <div className="px-6 pb-6">
          <DaySessions today={today} sessionTimes={settings.sessionTimes} staggerMinutes={settings.staggerMinutes} statuses={statuses} />
        </div>
      </details>
    </>
  );
}
