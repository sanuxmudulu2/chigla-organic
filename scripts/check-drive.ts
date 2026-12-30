// Usage: node --env-file=.env.local scripts/check-drive.ts
import { findClipsRoot, listOfferClips, listOfferNames, listOfferTutorialMedia } from "../lib/drive.ts";

const root = await findClipsRoot();
console.log(`Clips root: ${root.name} (${root.id})`);

const offers = await listOfferNames();
if (offers.length === 0) console.log("No offer sub-folders found.");
for (const offer of offers) {
  const clips = await listOfferClips(offer).catch((e: Error) => {
    console.log(`\n${offer}: ${e.message}`);
    return [];
  });
  console.log(`\n${offer}: ${clips.length} clip(s)`);
  clips.forEach((v, i) => console.log(`  ${i + 1}: ${v.name}  ${v.size ? (v.size / 1e6).toFixed(1) + " MB" : ""}`));

  const media = await listOfferTutorialMedia(offer);
  console.log(`  Tutorial: ${media.files.length} ${media.kind}(s)`);
}
