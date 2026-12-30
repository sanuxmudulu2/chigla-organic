// Pure logic for which hook (on-screen text) goes on which post. No I/O, so it's cheap to test
// in isolation. The clip rotation itself reuses lib/schedule.ts's own `(account+session+day) %
// clips` formula directly in lib/render.ts rather than duplicating it here.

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
