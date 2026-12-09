# Chigla Organic

A dashboard for posting organic videos to TikTok, Instagram, YouTube and Facebook, including a
step that combines raw store-footage clips into finished videos automatically.

## Pages

- **Home**: how many videos are ready, how many posts go out today, and when the next one is.
- **Accounts**: connect each Upload-Post profile's TikTok / Instagram / YouTube / Facebook accounts.
- **Create**: combines the active offer's clips into today's videos, lets you preview each one,
  then send selected posts to chosen platforms and accounts (handy for resending a post that
  failed on one account).
- **Text**: captions, hashtags and hooks (the on-screen text burned into combined videos).
- **Settings**: posting times, the active offer, privacy defaults, hashtag counts.
- **Send a test**: send one video to the accounts as a private test post.

## Setup

Set these in `.env.local` locally, and in the Vercel project settings for the live site:

- `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_PRIVATE_KEY`: the Google service account that can read the `Offers` Drive folder
- `UPLOAD_POST_API_KEY`, `UPLOAD_POST_USER`: the Upload-Post key and profile name
- `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`: the Supabase project (tables in `supabase/*.sql`, run each once)
- `BLOB_READ_WRITE_TOKEN`: a Vercel Blob store's token, so the Create page can store finished videos (Vercel sets this automatically once a Blob store is connected to the project; for local dev, copy it from the Vercel project settings)

Drive layout: one folder named `Offers`, shared with the service account, containing one
sub-folder per offer (e.g. `Target`, `Costco`), each with exactly three sub-folders - `Entry`,
`Shopping`, `Checkout` - holding that offer's raw clips.

## How "Create" works

Press **Create videos** on the Create page. For each of today's not-yet-made posts, the server:
picks one clip per scene (skipping whichever was used most recently, so nothing repeats
back-to-back), joins them with ffmpeg, draws that post's hook text on top (rendered as an image,
not ffmpeg's own text filter - see the comment in `lib/text-overlay.ts` for why), and uploads the
result to Vercel Blob. Nothing opens outside the browser tab - it's a normal server request, the
same way every other button on this dashboard works. ffmpeg itself ships as an npm package
(`@ffmpeg-installer/ffmpeg`), so nothing needs installing beyond `npm install`.

## Running

```bash
npm install
npm run dev
```

Open http://localhost:3000.

## Tests

Pure logic (scheduling, clip/hook rotation) has unit tests, run with Node's built-in test runner:

```bash
node --test lib/*.test.ts
```
