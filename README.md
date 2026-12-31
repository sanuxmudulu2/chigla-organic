# Chigla Organic

A dashboard for posting organic videos to TikTok, Instagram, YouTube and Facebook, adding that
day's hook text on top of clips that are already fully edited.

## Pages

- **Home**: when the next post goes out, today's Glitchy clicks/conversions/revenue, today's video
  views by platform, and a viral watch table for posts that cross a view-count tier. The day's
  posting schedule is tucked into a dropdown at the bottom.
- **Accounts**: connect each Upload-Post profile's TikTok / Instagram / YouTube / Facebook accounts,
  its Facebook Page ID, and the slot number (1-5) it holds in the daily rotation.
- **Post**: pick the active offer (for hashtags and the Tutorial folder), add today's hook on top
  of one of the Clips folder's 5 shared clips per post, preview each one, then send selected posts
  to chosen platforms and accounts (handy for resending a post that failed on one account). Also
  posts and tracks each account's pinned tutorial post.
- **Text**: captions, hashtags and hooks (the on-screen text burned into the clips).
- **Settings**: posting times and how far apart accounts post within a session.

## Setup

Set these in `.env.local` locally, and in the Vercel project settings for the live site:

- `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_PRIVATE_KEY`: the Google service account that can read the `Clips` Drive folder
- `UPLOAD_POST_API_KEY`, `UPLOAD_POST_USER`: the Upload-Post key and profile name
- `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`: the Supabase project (tables in `supabase/*.sql`, run each once)
- `BLOB_READ_WRITE_TOKEN`: a Vercel Blob store's token, so the Post page can store finished videos (Vercel sets this automatically once a Blob store is connected to the project; for local dev, copy it from the Vercel project settings)
- `GLITCHY_TOKEN`: the Glitchy affiliate network API token, for the Home page's clicks/conversions/revenue graph (optional - without it that card just says so)

Drive layout: one folder named `Clips`, shared with the service account:

```
Clips/
  clip1.mp4            exactly 5 ready-to-post clips, any filenames, shared across every
  clip2.mp4            offer - already joined (entry/shopping/checkout or unboxing) with
  ...                  their audio baked in
  Tutorial/
    Target/             that offer's pinned-post media - all photos, or all videos
    Costco/
```

The 5 clips sit directly in `Clips/` itself, not per offer - every offer uses the same 5. The
active offer only decides which hashtags apply and which `Clips/Tutorial/<offer>` folder the
Tutorial section uses. The clips are fully finished before they ever reach this project - nothing
here joins footage or edits audio any more. The only per-video step left is burning in that slot's
hook text (see "How Post works" below).

## How account slots work

Each Upload-Post profile can be given a slot number (1-5) on the Accounts page. A rendered
video's post number maps to exactly one slot (`lib/schedule.ts`'s `accountSlotForPost`), and the
Post page's default "Connected" send mode uses that to send each post to the one account that
holds its slot - not to every connected account. If a slot has no connected account on a given
platform, that post is just skipped on that platform (never shifted onto a neighbouring slot).
When a flagged account gets swapped out, giving the replacement the same slot number is what
keeps rotation picking up exactly where it left off. A "Choose accounts" mode is also available
for picking specific accounts per platform by hand - for a resend, a test, or a one-off day.

## How "Post" works

Pick an offer, then press **Create videos**. For each of today's not-yet-made posts, the server
picks one of the Clips folder's 5 shared clips and this slot's hook - both rotate purely from the
date, so a retry always lands on the exact same picks without any separate state to track:

- **Clip**: `(account + session + day) % 5`, the same formula `lib/schedule.ts`'s `slotFor` uses
  for the schedule preview - each account gets a different clip within a session, and never the
  same clip twice in a row across sessions or days.
- **Hook**: `lib/scene-pick.ts`'s `hookIndexFor` - every post in a day gets a different hook (as
  long as there are at least that many active hooks), shifting by one each day.

ffmpeg then draws that hook's text on top (rendered as an image, not ffmpeg's own text filter -
see the comment in `lib/text-overlay.ts` for why), keeping the clip's own baked-in audio, and
uploads the result to Vercel Blob. Nothing opens outside the browser tab - it's a normal server
request, the same way every other button on this dashboard works. ffmpeg itself ships as an npm
package (`@ffmpeg-installer/ffmpeg`), so nothing needs installing beyond `npm install`.

Posts always go out public - TikTok's `PUBLIC_TO_EVERYONE` and YouTube's `public`, hardcoded in
`app/api/send/route.ts` (edit there if that ever needs to change).

A post due more than a few minutes from now is submitted with Upload-Post's own scheduling
(`scheduled_date`) instead of posting immediately, so a whole day's remaining sessions can be sent
in one go without the dashboard needing to stay open - Upload-Post's own servers fire each one at
its real time. It's logged "pending" with a `job_id` until `lib/post-log.ts`'s
`resolveScheduledSends` (run alongside the analytics refresh below) confirms it actually went out.

## How the Home page's video stats work

The Home page never calls Glitchy or Upload-Post from the browser. Glitchy's clicks/conversions/
revenue are read live on each page load (no account-ownership breakdown - organic posts carry no
sub ID, so it's just today's totals, bucketed by Glitchy's own "hour" field). Upload-Post's
per-post views are different: its live analytics endpoint is capped at 100 requests per 5 minutes,
account-wide, and this project runs on a Vercel plan with no frequent cron, so there's nowhere to
run a scheduled refresh. Instead, `post_analytics` is our own cache table, nudged forward a few of
its stalest rows at a time by an invisible component on the Home page (`app/analytics-refresher.tsx`)
while someone has it open - numbers fill in progressively rather than all at once. The viral watch
table tiers each post's views against the thresholds set in Settings ("Viral watch thresholds",
one set of three per platform) and shows anything at Trending or above from the last 7 days.

## How tutorial posts work

Each account's pinned tutorial is tracked one row per (account, platform) in `tutorial_posts`.
The Home and Post pages' Tutorials section lets you tick any account+platform cells and post to
them - each posts a random photo or video, with a random caption ("Thank me later" / a heart /
empty), from the active offer's `Clips/Tutorial/<offer>` folder (whichever media kind is actually
in there). TikTok, Instagram and Facebook only - YouTube has no equivalent of a pinned single-post.
Pinning the result to the profile is a manual, one-off step in each platform's own app; there's no
API for that on any of them.

While a page with the Tutorials section is open, an invisible refresher
(`app/post/tutorial-refresher.tsx`) rechecks a few tutorial posts every couple of minutes, two
ways: a post-analytics call that used to succeed and now errors, or the account's total post views
climbing without any matching growth in the tutorial's own views. Either marks it "flagged" -
**a heuristic, not a certainty**, since no platform exposes a real "is this still visible?" flag.
Flagging doesn't auto-repost: pinning, privatizing an old post and deleting are all manual,
in-app steps on every one of these platforms (Upload-Post can only unpublish via its API on
YouTube and Facebook - TikTok and Instagram have no delete endpoint at all), so you handle a
flagged one by hand, then tick it again in the Tutorials section to track the replacement.

## Running

```bash
npm install
npm run dev
```

Open http://localhost:3000.

## Tests

Pure logic (scheduling and hook rotation) has unit tests, run with Node's built-in test runner:

```bash
node --test lib/*.test.ts
```
