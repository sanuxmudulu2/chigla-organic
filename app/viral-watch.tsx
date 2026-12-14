import { Card } from "./ui";
import { PlatformLogo, type PlatformKey } from "./platform-logos";
import { formatCompact, TierBadge } from "./charts";

export type ViralRow = {
  key: string;
  tier: 1 | 2 | 3;
  platform: PlatformKey;
  profile: string;
  views: number;
  deltaViews: number | null;
  hookText: string;
  postDate: string;
  postNumber: number;
};

const PLATFORM_NAME: Record<PlatformKey, string> = { tiktok: "TikTok", instagram: "Instagram", youtube: "YouTube", facebook: "Facebook" };

// Posts that crossed a view-count tier in the last 7 days - platform + account username up
// front, so this can be checked at a glance from a phone. Sorted highest tier, then most views.
export function ViralWatch({ rows }: { rows: ViralRow[] }) {
  return (
    <Card title="Viral watch">
      {rows.length === 0 ? (
        <p className="text-base text-stone-600 dark:text-stone-400">
          Nothing has crossed the Trending threshold in the last 7 days yet.
        </p>
      ) : (
        <div className="-mx-6 overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead>
              <tr className="border-b border-stone-200 text-stone-500 dark:border-stone-800">
                <th className="px-6 py-3 font-semibold">Tier</th>
                <th className="px-6 py-3 font-semibold">Platform</th>
                <th className="px-6 py-3 font-semibold">Account</th>
                <th className="px-6 py-3 font-semibold">Views</th>
                <th className="px-6 py-3 font-semibold">Hook</th>
                <th className="px-6 py-3 font-semibold">Posted</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key} className="border-b border-stone-200 last:border-0 dark:border-stone-800">
                  <td className="px-6 py-4">
                    <TierBadge tier={r.tier} />
                  </td>
                  <td className="px-6 py-4">
                    <span className="inline-flex items-center gap-2 font-medium text-stone-800 dark:text-stone-200">
                      <PlatformLogo platform={r.platform} />
                      {PLATFORM_NAME[r.platform]}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-stone-700 dark:text-stone-300">{r.profile}</td>
                  <td className="px-6 py-4">
                    <span className="font-semibold tabular-nums text-stone-900 dark:text-white">{formatCompact(r.views)}</span>
                    {r.deltaViews !== null && r.deltaViews > 0 && (
                      <span className="ml-2 text-xs text-emerald-700 dark:text-emerald-400">+{formatCompact(r.deltaViews)}</span>
                    )}
                  </td>
                  <td className="max-w-[260px] truncate px-6 py-4 text-stone-600 dark:text-stone-400">{r.hookText}</td>
                  <td className="px-6 py-4 whitespace-nowrap text-stone-500">
                    Post {r.postNumber} · {r.postDate}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
