import { DEFAULT_SCHEDULE, todayIn } from "@/lib/config";
import { dbProblem, dbReady } from "@/lib/db";
import { listOfferNames, listOfferProducts } from "@/lib/drive";
import { getPostStatuses } from "@/lib/post-log";
import { listRenderedVideos } from "@/lib/render-store";
import { getSettings } from "@/lib/settings";
import { listProfiles } from "@/lib/uploadpost";
import { Notice, PageHeader } from "../ui";
import { PostPanel } from "./panel";

export const metadata = { title: "Post · CHIGLA" };

export default async function PostPage() {
  const { settings } = await getSettings();
  const date = todayIn(DEFAULT_SCHEDULE.timeZone);
  const accounts = DEFAULT_SCHEDULE.accounts;
  const totalSlots = accounts * settings.sessionTimes.length;

  let videos: Awaited<ReturnType<typeof listRenderedVideos>> = [];
  let videosError: string | undefined;
  let statuses: Awaited<ReturnType<typeof getPostStatuses>>["statuses"] = {};
  let profiles: string[] = [];
  let profilesError: string | undefined;
  let offers: string[] = [];
  let offersError: string | undefined;
  let products: string[] = [];
  let productsError: string | undefined;

  if (dbReady()) {
    try {
      [videos, { statuses }] = await Promise.all([listRenderedVideos(date), getPostStatuses(date)]);
    } catch (e) {
      videosError = (e as Error).message;
    }
  }
  try {
    profiles = (await listProfiles()).map((p) => p.username);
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
      products = await listOfferProducts(settings.activeOffer);
    } catch (e) {
      productsError = (e as Error).message;
    }
  }

  return (
    <>
      <PageHeader title="Post" sub="Combine today's clips into videos, then send them to your accounts." />
      {dbProblem() && <Notice>{dbProblem()}</Notice>}
      {videosError && !dbProblem() && <Notice>{videosError}</Notice>}
      {profilesError && <Notice>Can&apos;t load accounts from Upload-Post: {profilesError}</Notice>}
      {offersError && <Notice>Can&apos;t read the Offers folder in Drive: {offersError}</Notice>}
      {productsError && !offersError && <Notice>Can&apos;t read the Shopping folder in Drive: {productsError}</Notice>}

      <PostPanel
        activeOffer={settings.activeOffer}
        offers={offers}
        activeProduct={settings.activeProduct}
        products={products}
        totalSlots={totalSlots}
        accounts={accounts}
        videos={videos}
        statuses={statuses}
        profiles={profiles}
      />
    </>
  );
}
