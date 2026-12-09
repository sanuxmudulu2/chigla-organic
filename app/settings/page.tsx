import { dbProblem } from "@/lib/db";
import { listOfferNames } from "@/lib/drive";
import { getSettings } from "@/lib/settings";
import { Notice, PageHeader } from "../ui";
import { SettingsForm } from "./form";

export const metadata = { title: "Settings · CHIGLA" };

export default async function SettingsPage() {
  const { settings, error } = await getSettings();
  let offers: string[] = [];
  let offersError: string | undefined;
  try {
    offers = await listOfferNames();
  } catch (e) {
    offersError = (e as Error).message;
  }
  return (
    <>
      <PageHeader title="Settings" sub="Posting times and defaults. Times are New York time." />
      {dbProblem() && <Notice>{dbProblem()}</Notice>}
      {error && !dbProblem() && <Notice>Couldn&apos;t load saved settings, showing the defaults: {error}</Notice>}
      {offersError && <Notice>Can&apos;t read the Offers folder in Drive: {offersError}</Notice>}
      <SettingsForm initial={settings} offers={offers} />
    </>
  );
}
