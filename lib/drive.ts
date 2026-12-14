// Minimal Google Drive reader using a service account (no googleapis dependency).
import { createSign } from "node:crypto";

const DRIVE = "https://www.googleapis.com/drive/v3";
const FOLDER_MIME = "application/vnd.google-apps.folder";

export type DriveVideo = { id: string; name: string; mimeType: string; size?: number };
export type DriveClip = { clip: number; folderName: string; videos: DriveVideo[] };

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

// Root folder = GOOGLE_DRIVE_FOLDER_ID if set, else the shared folder named "Content".
export async function findRootFolder(): Promise<{ id: string; name: string }> {
  if (process.env.GOOGLE_DRIVE_FOLDER_ID)
    return { id: process.env.GOOGLE_DRIVE_FOLDER_ID, name: "(from env)" };
  const found = await list(`mimeType='${FOLDER_MIME}' and name='Content' and trashed=false`);
  if (found.length === 0)
    throw new Error('No folder named "Content" is shared with the service account');
  if (found.length > 1) throw new Error('More than one shared folder named "Content"; set GOOGLE_DRIVE_FOLDER_ID');
  return found[0];
}

// Sub-folders named clip1, clip2... (case-insensitive), each with its videos sorted by name.
export async function listClips(rootId?: string): Promise<DriveClip[]> {
  const root = rootId ?? (await findRootFolder()).id;
  const folders = await list(`'${root}' in parents and mimeType='${FOLDER_MIME}' and trashed=false`);
  const clips = folders
    .map((f) => ({ f, m: /^clip\s*(\d+)$/i.exec(f.name.trim()) }))
    .filter((x) => x.m)
    .map((x) => ({ clip: Number(x.m![1]), folder: x.f }))
    .sort((a, b) => a.clip - b.clip);
  return Promise.all(
    clips.map(async ({ clip, folder }) => {
      const files = await list(`'${folder.id}' in parents and trashed=false`);
      const videos = files.filter((f) => f.mimeType.startsWith("video/")).sort((a, b) => natural(a.name, b.name));
      return { clip, folderName: folder.name, videos };
    }),
  );
}

// ---- Offers (the combined-video pipeline) ----
// Layout: one folder named "Offers", one sub-folder per offer (e.g. "Target"). Entry and
// Checkout are flat (one clip pool for the whole offer, since the walk-in and pay-and-leave
// footage doesn't depend on what's being promoted). Shopping and Unboxing instead hold one
// sub-folder per product (e.g. "iPad", "Plushies") - even an offer with only one product (e.g.
// Nordstrom's "Bags") still needs that one sub-folder, so every offer has the same shape.
// Unboxing is optional per offer and per product: a product with no Unboxing clips just never
// gets an unboxing-ending video (see lib/render.ts).
export const SCENES = ["Entry", "Shopping", "Checkout", "Unboxing"] as const;
export type Scene = (typeof SCENES)[number];
export const REQUIRED_SCENES = ["Entry", "Shopping", "Checkout"] as const;
const FIXED_SCENES = ["Entry", "Checkout"] as const;
const PRODUCT_SCENES = ["Shopping", "Unboxing"] as const;

async function findNamedFolder(envVar: string, name: string): Promise<{ id: string; name: string }> {
  const fromEnv = process.env[envVar];
  if (fromEnv) return { id: fromEnv, name: "(from env)" };
  const found = await list(`mimeType='${FOLDER_MIME}' and name='${name}' and trashed=false`);
  if (found.length === 0) throw new Error(`No folder named "${name}" is shared with the service account`);
  if (found.length > 1) throw new Error(`More than one shared folder named "${name}"; set ${envVar}`);
  return found[0];
}

export const findOffersRoot = () => findNamedFolder("GOOGLE_OFFERS_FOLDER_ID", "Offers");

// The offer names available (the Offers folder's immediate sub-folders), e.g. ["Costco", "Target"].
export async function listOfferNames(): Promise<string[]> {
  const root = await findOffersRoot();
  const folders = await list(`'${root.id}' in parents and mimeType='${FOLDER_MIME}' and trashed=false`);
  return folders.map((f) => f.name).sort((a, b) => natural(a, b));
}

// One offer's immediate sub-folders (Entry, Shopping, Checkout, Unboxing - whichever exist).
async function offerSubFolders(offerName: string): Promise<{ id: string; name: string }[]> {
  const root = await findOffersRoot();
  const offers = await list(`'${root.id}' in parents and mimeType='${FOLDER_MIME}' and trashed=false`);
  const offer = offers.find((f) => f.name.trim().toLowerCase() === offerName.trim().toLowerCase());
  if (!offer) throw new Error(`No "${offerName}" folder inside Offers`);
  return list(`'${offer.id}' in parents and mimeType='${FOLDER_MIME}' and trashed=false`);
}

// The product names available for an offer (Shopping's immediate sub-folders), e.g. ["iPad", "Plushies"].
export async function listOfferProducts(offerName: string): Promise<string[]> {
  const subs = await offerSubFolders(offerName);
  const shopping = subs.find((f) => f.name.trim().toLowerCase() === "shopping");
  if (!shopping) throw new Error(`No "Shopping" folder inside Offers/${offerName}`);
  const products = await list(`'${shopping.id}' in parents and mimeType='${FOLDER_MIME}' and trashed=false`);
  return products.map((f) => f.name).sort((a, b) => natural(a, b));
}

export type SceneClips = Partial<Record<Scene, DriveVideo[]>>;

// The clips available for one offer + product, one sorted list per scene. A scene missing its
// folder (Entry/Checkout) or its product sub-folder (Shopping/Unboxing) is left out of the
// result - the caller treats a missing Unboxing as "no unboxing footage for this product yet"
// (fine, optional) and a missing Entry/Shopping/Checkout as an error (see REQUIRED_SCENES).
export async function listSceneClips(offerName: string, product: string): Promise<SceneClips> {
  const subs = await offerSubFolders(offerName);
  const out: SceneClips = {};

  await Promise.all(
    FIXED_SCENES.map(async (scene) => {
      const folder = subs.find((f) => f.name.trim().toLowerCase() === scene.toLowerCase());
      if (!folder) return;
      const files = await list(`'${folder.id}' in parents and trashed=false`);
      out[scene] = files.filter((f) => f.mimeType.startsWith("video/")).sort((a, b) => natural(a.name, b.name));
    }),
  );

  await Promise.all(
    PRODUCT_SCENES.map(async (scene) => {
      const sceneFolder = subs.find((f) => f.name.trim().toLowerCase() === scene.toLowerCase());
      if (!sceneFolder) return;
      const productFolders = await list(`'${sceneFolder.id}' in parents and mimeType='${FOLDER_MIME}' and trashed=false`);
      const productFolder = productFolders.find((f) => f.name.trim().toLowerCase() === product.trim().toLowerCase());
      if (!productFolder) return;
      const files = await list(`'${productFolder.id}' in parents and trashed=false`);
      out[scene] = files.filter((f) => f.mimeType.startsWith("video/")).sort((a, b) => natural(a.name, b.name));
    }),
  );

  return out;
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
