// Shared server-side data load for the Tutorials section, used by both the Home page and the
// Post page (see app/tutorial-section.tsx) so neither duplicates the fetch-and-handle-errors logic.
import { listProfileDetails } from "./content.ts";
import { dbReady } from "./db.ts";
import { listOfferTutorialMedia, type TutorialMedia } from "./drive.ts";
import { getSettings } from "./settings.ts";
import { listTutorialPosts, type TutorialPost } from "./tutorial.ts";
import { listProfiles, PLATFORMS, type Platform } from "./uploadpost.ts";

export type TutorialAccount = {
  profile: string;
  slot: number | null;
  platforms: Record<Platform, boolean>;
  usernames: Partial<Record<Platform, string>>; // that platform's real handle, for display - the profile name itself isn't useful on screen
};

export type TutorialSectionData = {
  offer: string;
  media: TutorialMedia;
  posts: TutorialPost[];
  accounts: TutorialAccount[];
  accountsError?: string;
};

export async function getTutorialSectionData(): Promise<TutorialSectionData> {
  const { settings } = await getSettings();
  const offer = settings.activeOffer;

  let media: TutorialMedia = { kind: "image", files: [] };
  if (offer) {
    try {
      media = await listOfferTutorialMedia(offer);
    } catch {
      // Shown as 0 - the Tutorials card explains what that means.
    }
  }

  let posts: TutorialPost[] = [];
  if (dbReady()) {
    try {
      posts = await listTutorialPosts();
    } catch {
      // Shown as empty - a missing table is more informative surfaced in context than failing the page.
    }
  }

  let accounts: TutorialAccount[] = [];
  let accountsError: string | undefined;
  try {
    const [profiles, details] = await Promise.all([listProfiles(), dbReady() ? listProfileDetails() : Promise.resolve([])]);
    const slotByUsername = new Map(details.map((d) => [d.username, d.slot]));
    accounts = profiles.map((p) => ({
      profile: p.username,
      slot: slotByUsername.get(p.username) ?? null,
      platforms: Object.fromEntries(
        PLATFORMS.map((platform) => [platform, Boolean(p.social_accounts?.[platform] && !p.social_accounts[platform]?.reauth_required)]),
      ) as Record<Platform, boolean>,
      usernames: Object.fromEntries(
        PLATFORMS.map((platform) => {
          const acc = p.social_accounts?.[platform];
          return [platform, acc ? acc.handle || acc.username || "" : ""];
        }).filter(([, username]) => username),
      ) as Partial<Record<Platform, string>>,
    }));
  } catch (e) {
    accountsError = (e as Error).message;
  }

  return { offer, media, posts, accounts, accountsError };
}
