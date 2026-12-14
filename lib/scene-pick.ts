// Pure logic for the combined-video render step: which clip each scene contributes to each
// post, and which hook (on-screen text) goes on it. No I/O, so it's cheap to test in isolation.

// Shuffles `pool` and hands out `count` picks by cycling through full shuffled passes, so every
// item is used as evenly as possible. Never repeats the item immediately before it (including
// across the boundary between one shuffled pass and the next, or `avoidFirst` from a previous
// batch) as long as the pool has more than one item.
export function cyclePicks<T>(
  pool: T[],
  count: number,
  opts: { rng?: () => number; avoidFirst?: T } = {},
): T[] {
  if (pool.length === 0) throw new Error("No clips to pick from");
  const rng = opts.rng ?? Math.random;
  const out: T[] = [];
  let bag: T[] = [];
  while (out.length < count) {
    if (bag.length === 0) {
      bag = shuffle(pool, rng);
      const prev = out.length > 0 ? out[out.length - 1] : opts.avoidFirst;
      if (pool.length > 1 && prev !== undefined && bag[0] === prev) [bag[0], bag[1]] = [bag[1], bag[0]];
    }
    out.push(bag.shift() as T);
  }
  return out;
}

function shuffle<T>(arr: T[], rng: () => number): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// A small, deterministic string hash (FNV-1a), used below to turn a date+offer+product key into
// a seed - so the same key always produces the same pattern.
function hashSeed(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type VideoType = "checkout" | "unboxing";

// Which ending (Checkout or Unboxing) each of `totalSlots` posts gets, for one day. Deterministic
// from `seedKey` (date + offer + product) rather than random, because rendering is resumable -
// a retry or a partial batch (lib/render.ts) must land on the exact same pattern every time, not
// reshuffle it. `unboxingCount` of the slots get "unboxing", spread through the day instead of
// clustered at one end; the rest get "checkout". Pass `unboxingCount: 0` when the product has no
// Unboxing footage at all, so every slot is "checkout".
export function videoTypePattern(seedKey: string, totalSlots: number, unboxingCount: number): VideoType[] {
  const n = Math.max(0, Math.min(unboxingCount, totalSlots));
  const pattern: VideoType[] = Array.from({ length: totalSlots }, (_, i) => (i < n ? "unboxing" : "checkout"));
  return shuffle(pattern, mulberry32(hashSeed(seedKey)));
}

// Which hook (0-based index into the active hooks list) goes on one post, given its day,
// session and account. For a fixed day, (session, account) pairs map 1:1 onto 0..(sessions*
// accountsPerSession - 1), so every post that day gets a different hook as long as there are at
// least that many active hooks; the mapping then shifts by one each day. With fewer hooks than
// posts, hooks repeat within a day (unavoidable), but still spread out as evenly as possible.
export function hookIndexFor(
  day: number,
  session: number,
  account: number,
  accountsPerSession: number,
  hookCount: number,
): number {
  if (hookCount < 1) throw new Error("No hooks to pick from");
  return (session * accountsPerSession + account + day) % hookCount;
}
