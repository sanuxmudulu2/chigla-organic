import { listCaptions, listHashtags, listHooks } from "@/lib/content";
import { dbProblem, dbReady } from "@/lib/db";
import { listOfferNames } from "@/lib/drive";
import { Notice, PageHeader } from "../ui";
import { CaptionsCard } from "./captions";
import { HashtagsCard } from "./hashtags";
import { HooksCard } from "./hooks";

export const metadata = { title: "Text · CHIGLA" };

export default async function TextPage() {
  let captions: Awaited<ReturnType<typeof listCaptions>> = [];
  let tags: Awaited<ReturnType<typeof listHashtags>> = [];
  let hooks: Awaited<ReturnType<typeof listHooks>> = [];
  let error: string | undefined;
  if (dbReady()) {
    try {
      [captions, tags, hooks] = await Promise.all([listCaptions(), listHashtags(), listHooks()]);
    } catch (e) {
      error = (e as Error).message;
    }
  }

  let offers: string[] = [];
  let offersError: string | undefined;
  try {
    offers = await listOfferNames();
  } catch (e) {
    offersError = (e as Error).message;
  }

  return (
    <>
      <PageHeader title="Text" />
      {dbProblem() && <Notice>{dbProblem()}</Notice>}
      {error && <Notice>{error}</Notice>}
      {offersError && <Notice>Can&apos;t read the Offers folder in Drive: {offersError} (company hashtags will need offer names typed in by hand)</Notice>}
      <div className="grid gap-6 lg:grid-cols-2">
        <CaptionsCard captions={captions} />
        <HashtagsCard tags={tags} offers={offers} />
        <HooksCard hooks={hooks} />
      </div>
    </>
  );
}
