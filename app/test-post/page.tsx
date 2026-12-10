import { DEFAULT_SCHEDULE, todayIn } from "@/lib/config";
import { dbReady } from "@/lib/db";
import { listRenderedVideos } from "@/lib/render-store";
import { isConfigured } from "@/lib/uploadpost";
import { Card, PageHeader } from "../ui";
import { TestPostForm } from "./form";

// Picks from today's already-rendered combined videos (the same ones the Create page lists),
// so a test post exercises the exact pipeline a real post would use.
export default async function TestPostPage() {
  const today = todayIn(DEFAULT_SCHEDULE.timeZone);
  let videos: Awaited<ReturnType<typeof listRenderedVideos>> = [];
  let error: string | undefined;
  if (dbReady()) {
    try {
      videos = await listRenderedVideos(today);
    } catch (e) {
      error = (e as Error).message;
    }
  }
  const options = videos.map((v) => ({
    id: String(v.post_number),
    url: v.blob_url,
    label: `Post ${v.post_number} · ${v.hook_text}`,
  }));
  return (
    <>
      <PageHeader
        title="Send a test"
        sub="Send one of today's rendered videos to your accounts to check everything works. Test posts are private, so only you can see them."
      />
      {error && (
        <Card>
          <p className="text-base text-red-600">Can&apos;t load today&apos;s videos: {error}</p>
        </Card>
      )}
      <Card>
        <TestPostForm videos={options} configured={isConfigured()} />
      </Card>
    </>
  );
}
