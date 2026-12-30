import { DEFAULT_SCHEDULE, todayIn } from "@/lib/config";
import { listProfileDetails } from "@/lib/content";
import { dbProblem, dbReady } from "@/lib/db";
import { listOfferNames, listOfferTutorialMedia } from "@/lib/drive";
import { getPostStatuses } from "@/lib/post-log";
import { listRenderedVideos } from "@/lib/render-store";
import { getSettings } from "@/lib/settings";
import { listTutorialPosts } from "@/lib/tutorial";
import { listProfiles, PLATFORMS, type Platform } from "@/lib/uploadpost";
import { Notice, PageHeader } from "../ui";
import { PostPanel, type PostAccount } from "./panel";
import { TutorialPanel } from "./tutorial-panel";
import { TutorialRefresher } from "./tutorial-refresher";

export const metadata = { title: "Post · CHIGLA" };

export default async function PostPage() {
  const { settings } = await getSettings();
  const date = todayIn(DEFAULT_SCHEDULE.timeZone);
  const accounts = DEFAULT_SCHEDULE.accounts;
  const totalSlots = accounts * settings.sessionTimes.length;

  let videos: Awaited<ReturnType<typeof listRenderedVideos>> = [];
  let videosError: string | undefined;
  let statuses: Awaited<ReturnType<typeof getPostStatuses>>["statuses"] = {};
  let postAccounts: PostAccount[] = [];
  let profilesError: string | undefined;
  let offers: string[] = [];
  let offersError: string | undefined;
  let tutorialMedia: Awaited<ReturnType<typeof listOfferTutorialMedia>> = { kind: "image", files: [] };
  let tutorialPosts: Awaited<ReturnType<typeof listTutorialPosts>> = [];

  if (dbReady()) {
    try {
      [videos, { statuses }] = await Promise.all([listRenderedVideos(date), getPostStatuses(date)]);
    } catch (e) {
      videosError = (e as Error).message;
    }
    try {
      tutorialPosts = await listTutorialPosts();
    } catch {
      // Shown as empty - the Tutorial card's own fetch errors (if the table is missing) are
      // more informative than failing the whole Post page over it.
    }
  }
  try {
    const [profiles, details] = await Promise.all([listProfiles(), dbReady() ? listProfileDetails() : Promise.resolve([])]);
    const slotByUsername = new Map(details.map((d) => [d.username, d.slot]));
    postAccounts = profiles.map((p) => ({
      profile: p.username,
      slot: slotByUsername.get(p.username) ?? null,
      platforms: Object.fromEntries(
        PLATFORMS.map((platform) => [platform, Boolean(p.social_accounts?.[platform] && !p.social_accounts[platform]?.reauth_required)]),
      ) as Record<Platform, boolean>,
    }));
  } catch (e) {
    profilesError = (e as Error).message;
  }
  try {
    offers = await listOfferNames();
  } catch (e) {
    offersError = (e as Error).message;
  }
  if (settings.activeOffer) {
    try {
      tutorialMedia = await listOfferTutorialMedia(settings.activeOffer);
    } catch {
      // Shown as 0 - the Tutorial card explains what that means.
    }
  }

  return (
    <>
      <PageHeader title="Post" sub="Add today's hook to one of the offer's clips, then send them to your accounts." />
      {dbProblem() && <Notice>{dbProblem()}</Notice>}
      {videosError && !dbProblem() && <Notice>{videosError}</Notice>}
      {profilesError && <Notice>Can&apos;t load accounts from Upload-Post: {profilesError}</Notice>}
      {offersError && <Notice>Can&apos;t read the Clips folder in Drive: {offersError}</Notice>}

      <PostPanel
        activeOffer={settings.activeOffer}
        offers={offers}
        totalSlots={totalSlots}
        accounts={accounts}
        videos={videos}
        statuses={statuses}
        postAccounts={postAccounts}
      />

      <TutorialPanel offer={settings.activeOffer} media={tutorialMedia} accounts={postAccounts} posts={tutorialPosts} />
      {dbReady() && <TutorialRefresher />}
    </>
  );
}
