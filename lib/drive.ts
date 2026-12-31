// Minimal Google Drive reader using a service account (no googleapis dependency).
import { createSign } from "node:crypto";

const DRIVE = "https://www.googleapis.com/drive/v3";
const FOLDER_MIME = "application/vnd.google-apps.folder";

export type DriveVideo = { id: string; name: string; mimeType: string; size?: number };

const b64url = (b: Buffer | string) => Buffer.from(b).toString("base64url");

let cached: { token: string; expires: number } | null = null;

// Pasted keys often arrive wrapped in quote marks, with literal "\n" instead of line breaks, or
// with Windows line endings. Any of those makes the signing step fail with a DECODER error.
function readPrivateKey(): string | undefined {
  let k = process.env.GOOGLE_PRIVATE_KEY?.trim();
  if (!k) return undefined;
  if ((k.startsWith('"') && k.endsWith('"')) || (k.startsWith("'") && k.endsWith("'"))) k = k.slice(1, -1);
  return k.replace(/\\n/g, "\n").replace(/\r\n/g, "\n").trim();
}

// Preferred: GOOGLE_SERVICE_ACCOUNT_JSON holds the whole service account JSON file, pasted as-is.
// Fallback: GOOGLE_SERVICE_ACCOUNT_EMAIL and GOOGLE_PRIVATE_KEY, one value each.
function readCredentials(): { email?: string; key?: string } {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim();
  if (raw) {
    let j: { client_email?: string; private_key?: string };
    try {
      j = JSON.parse(raw);
    } catch {
      throw new Error("GOOGLE_SERVICE_ACCOUNT_JSON in Vercel isn't valid JSON. Paste the whole contents of the service account .json file, from the opening { to the closing }.");
    }
    return { email: j.client_email, key: j.private_key };
  }
  return { email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL, key: readPrivateKey() };
}

async function accessToken(): Promise<string> {
  if (cached && cached.expires > Date.now() + 60_000) return cached.token;
  const { email, key } = readCredentials();
  if (!email || !key) throw new Error("This website can't see the Google service account. Add GOOGLE_SERVICE_ACCOUNT_JSON in Vercel (the whole .json file) and redeploy.");
  if (!key.includes("-----BEGIN PRIVATE KEY-----") || !key.includes("-----END PRIVATE KEY-----"))
    throw new Error(
      "GOOGLE_PRIVATE_KEY in Vercel is not the full key. It must include the -----BEGIN PRIVATE KEY----- and -----END PRIVATE KEY----- lines (the private_key value from the service account JSON file).",
    );
  const now = Math.floor(Date.now() / 1000);
  const unsigned =
    b64url(JSON.stringify({ alg: "RS256", typ: "JWT" })) +
    "." +
    b64url(
      JSON.stringify({
        iss: email,
        scope: "https://www.googleapis.com/auth/drive.readonly",
        aud: "https://oauth2.googleapis.com/token",
        iat: now,
        exp: now + 3600,
      }),
    );
  const sig = createSign("RSA-SHA256").update(unsigned).sign(key);
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${unsigned}.${b64url(sig)}`,
    }),
  });
  if (!res.ok) throw new Error(`Google auth failed: ${res.status} ${await res.text()}`);
  const j = (await res.json()) as { access_token: string; expires_in: number };
  cached = { token: j.access_token, expires: Date.now() + j.expires_in * 1000 };
  return cached.token;
}

async function list(q: string, fields = "id,name,mimeType,size"): Promise<DriveVideo[]> {
  const token = await accessToken();
  const out: DriveVideo[] = [];
  let pageToken = "";
  do {
    const url = new URL(`${DRIVE}/files`);
    url.searchParams.set("q", q);
    url.searchParams.set("fields", `nextPageToken,files(${fields})`);
    url.searchParams.set("pageSize", "200");
    url.searchParams.set("supportsAllDrives", "true");
    url.searchParams.set("includeItemsFromAllDrives", "true");
    if (pageToken) url.searchParams.set("pageToken", pageToken);
    const res = await fetch(url, { headers: { authorization: `Bearer ${token}` } });
    if (!res.ok) throw new Error(`Drive list failed: ${res.status} ${await res.text()}`);
    const j = (await res.json()) as {
      nextPageToken?: string;
      files: { id: string; name: string; mimeType: string; size?: string }[];
    };
    for (const f of j.files) out.push({ ...f, size: f.size ? Number(f.size) : undefined });
    pageToken = j.nextPageToken ?? "";
  } while (pageToken);
  return out;
}

const natural = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });

async function findNamedFolder(envVar: string, name: string): Promise<{ id: string; name: string }> {
  const fromEnv = process.env[envVar];
  if (fromEnv) return { id: fromEnv, name: "(from env)" };
  const found = await list(`mimeType='${FOLDER_MIME}' and name='${name}' and trashed=false`);
  if (found.length === 0) throw new Error(`No folder named "${name}" is shared with the service account`);
  if (found.length > 1) throw new Error(`More than one shared folder named "${name}"; set ${envVar}`);
  return found[0];
}

// ---- Clips ----
// Layout: one folder named "Clips", holding the 5 ready-to-post video clips directly (already
// edited together with their audio baked in - nothing here joins or edits them, see
// lib/render.ts) - shared across every offer, not per-offer. A "Tutorial" sub-folder holds one
// sub-folder per offer for that offer's pinned-post media (see listOfferTutorialMedia); offers
// otherwise only affect which hashtags apply, not which clips get used.
export const findClipsRoot = () => findNamedFolder("GOOGLE_CLIPS_FOLDER_ID", "Clips");

async function clipsSubFolders(): Promise<{ id: string; name: string }[]> {
  const root = await findClipsRoot();
  return list(`'${root.id}' in parents and mimeType='${FOLDER_MIME}' and trashed=false`);
}

// The offer names available: Clips' own sub-folders (minus "Tutorial" itself) unioned with
// Tutorial's sub-folders - an offer shows up as soon as either folder for it exists. In the
// common case there's no per-offer clips folder at all (clips are shared, see listClips), so
// this is really just Tutorial's sub-folder list, but the union keeps it working either way.
export async function listOfferNames(): Promise<string[]> {
  const folders = await clipsSubFolders();
  const tutorialRoot = folders.find((f) => f.name.trim().toLowerCase() === "tutorial");
  const tutorialOffers = tutorialRoot
    ? await list(`'${tutorialRoot.id}' in parents and mimeType='${FOLDER_MIME}' and trashed=false`)
    : [];
  const names = new Set(
    [...folders, ...tutorialOffers].map((f) => f.name.trim()).filter((name) => name.toLowerCase() !== "tutorial"),
  );
  return [...names].sort((a, b) => natural(a, b));
}

// The 5 ready-to-post clips, shared across every offer - whatever videos sit directly inside
// Clips/ itself (not in any sub-folder), in no particular naming scheme (the rotation in
// lib/render.ts just indexes into this list).
export async function listClips(): Promise<DriveVideo[]> {
  const root = await findClipsRoot();
  const files = await list(`'${root.id}' in parents and trashed=false`);
  return files.filter((f) => f.mimeType.startsWith("video/")).sort((a, b) => natural(a.name, b.name));
}

export type TutorialMedia = { kind: "image" | "video"; files: DriveVideo[] };

// The tutorial media available for an offer (Clips/Tutorial/<offer>) - either all photos or all
// videos, whichever is actually in there (videos preferred if somehow both are present). Missing
// or empty just means no tutorial media for this offer yet.
export async function listOfferTutorialMedia(offerName: string): Promise<TutorialMedia> {
  const folders = await clipsSubFolders();
  const tutorialRoot = folders.find((f) => f.name.trim().toLowerCase() === "tutorial");
  if (!tutorialRoot) return { kind: "image", files: [] };
  const offerFolders = await list(`'${tutorialRoot.id}' in parents and mimeType='${FOLDER_MIME}' and trashed=false`);
  const offerFolder = offerFolders.find((f) => f.name.trim().toLowerCase() === offerName.trim().toLowerCase());
  if (!offerFolder) return { kind: "image", files: [] };
  const files = await list(`'${offerFolder.id}' in parents and trashed=false`);
  const videos = files.filter((f) => f.mimeType.startsWith("video/")).sort((a, b) => natural(a.name, b.name));
  if (videos.length) return { kind: "video", files: videos };
  const images = files.filter((f) => f.mimeType.startsWith("image/")).sort((a, b) => natural(a.name, b.name));
  return { kind: "image", files: images };
}

// Download a file's bytes (used for the test post; later we re-host to a public URL instead).
export async function downloadFile(id: string): Promise<Blob> {
  const token = await accessToken();
  const res = await fetch(`${DRIVE}/files/${id}?alt=media&supportsAllDrives=true`, {
    headers: { authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(`Drive download failed: ${res.status} ${await res.text()}`);
  return res.blob();
}
