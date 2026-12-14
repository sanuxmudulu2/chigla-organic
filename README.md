# Chigla Organic

A dashboard for posting organic videos to TikTok, Instagram, YouTube and Facebook, including a
step that combines raw store-footage clips into finished videos automatically.

## Pages

- **Home**: when the next post goes out, today's Glitchy clicks/conversions/revenue, today's video
  views by platform, and a viral watch table for posts that cross a view-count tier. The day's
  posting schedule is tucked into a dropdown at the bottom.
- **Accounts**: connect each Upload-Post profile's TikTok / Instagram / YouTube / Facebook accounts.
- **Post**: pick the active offer and product, combine their clips into today's videos, preview
  each one, then send selected posts to chosen platforms and accounts (handy for resending a post
  that failed on one account).
- **Text**: captions, hashtags and hooks (the on-screen text burned into combined videos).
- **Settings**: posting times, privacy defaults, and how many of today's videos end in Unboxing.

## Setup

Set these in `.env.local` locally, and in the Vercel project settings for the live site:

- `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_PRIVATE_KEY`: the Google service account that can read the `Offers` Drive folder
- `UPLOAD_POST_API_KEY`, `UPLOAD_POST_USER`: the Upload-Post key and profile name
- `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`: the Supabase project (tables in `supabase/*.sql`, run each once)
- `BLOB_READ_WRITE_TOKEN`: a Vercel Blob store's token, so the Post page can store finished videos (Vercel sets this automatically once a Blob store is connected to the project; for local dev, copy it from the Vercel project settings)
- `GLITCHY_TOKEN`: the Glitchy affiliate network API token, for the Home page's clicks/conversions/revenue graph (optional - without it that card just says so)

Drive layout: one folder named `Offers`, shared with the service account, containing one
sub-folder per offer (e.g. `Target`, `Costco`). Inside each offer:

```
Target/
  Entry/              one flat pool of clips, used no matter which product is active
  Checkout/           one flat pool of clips, used no matter which product is active
  Shopping/
    iPad/              one sub-folder per product being promoted, each with its own clips
    Plushies/
  Unboxing/            optional - only needed for products that have unboxing footage
    iPad/
```

Entry and Checkout don't depend on what's being promoted, so they stay flat per offer. Shopping
(and Unboxing, if used) need one sub-folder per product - even an offer with only one product
(e.g. Nordstrom's `Bags`) still needs that one sub-folder, so every offer has the same shape.
A product with no `Unboxing` sub-folder (or an empty one) just never gets an unboxing-ending
video - nothing breaks.

## How "Post" works

Pick an offer and a product, then press **Create videos**. For each of today's not-yet-made
posts, the server: picks one Entry clip and one Shopping clip (for the active product), picks an
ending - Checkout for most posts, Unboxing for the rest if the product has any (how many is set
in Settings, "Videos ending in Unboxing") - skipping whichever clip was used most recently in
each pool so nothing repeats back-to-back, joins the three with ffmpeg, draws that post's hook
text on top (rendered as an image, not ffmpeg's own text filter - see the comment in
`lib/text-overlay.ts` for why), and uploads the result to Vercel Blob. Nothing opens outside the
browser tab - it's a normal server request, the same way every other button on this dashboard
works. ffmpeg itself ships as an npm package (`@ffmpeg-installer/ffmpeg`), so nothing needs
installing beyond `npm install`.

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

## Running

```bash
npm install
npm run dev
```

Open http://localhost:3000.

## Tests

Pure logic (scheduling, clip/hook/video-type rotation) has unit tests, run with Node's built-in
test runner:

```bash
node --test lib/*.test.ts
```
