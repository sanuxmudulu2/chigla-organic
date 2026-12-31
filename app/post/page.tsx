import { DEFAULT_SCHEDULE, todayIn } from "@/lib/config";
import { dbProblem, dbReady } from "@/lib/db";
import { listOfferNames } from "@/lib/drive";
import { getPostStatuses } from "@/lib/post-log";
import { listRenderedVideos } from "@/lib/render-store";
import { getSettings } from "@/lib/settings";
import { getTutorialSectionData } from "@/lib/tutorial-data";
import { AnalyticsRefresher } from "../analytics-refresher";
import { Notice, PageHeader } from "../ui";
import { TutorialSection } from "../tutorial-section";
import { PostPanel } from "./panel";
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
  let offers: string[] = [];
  let offersError: string | undefined;

  if (dbReady()) {
    try {
      [videos, { statuses }] = await Promise.all([listRenderedVideos(date), getPostStatuses(date)]);
    } catch (e) {
      videosError = (e as Error).message;
    }
  }
  try {
    offers = await listOfferNames();
  } catch (e) {
    offersError = (e as Error).message;
  }

  const tutorialData = await getTutorialSectionData();

  return (
    <>
      <PageHeader title="Post" sub="Add today's hook to one of the offer's clips, then send them to your accounts." />
      {dbProblem() && <Notice>{dbProblem()}</Notice>}
      {videosError && !dbProblem() && <Notice>{videosError}</Notice>}
      {tutorialData.accountsError && <Notice>Can&apos;t load accounts from Upload-Post: {tutorialData.accountsError}</Notice>}
      {offersError && <Notice>Can&apos;t read the Clips folder in Drive: {offersError}</Notice>}

      <PostPanel
        activeOffer={settings.activeOffer}
        offers={offers}
        totalSlots={totalSlots}
        accounts={accounts}
        videos={videos}
        statuses={statuses}
        postAccounts={tutorialData.accounts}
      />

      <TutorialSection offer={tutorialData.offer} media={tutorialData.media} accounts={tutorialData.accounts} posts={tutorialData.posts} />
      {dbReady() && <AnalyticsRefresher />}
      {dbReady() && <TutorialRefresher />}
    </>
  );
}
