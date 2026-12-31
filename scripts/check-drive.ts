// Usage: node --env-file=.env.local scripts/check-drive.ts
import { findClipsRoot, listClips, listOfferNames, listOfferTutorialMedia } from "../lib/drive.ts";

const root = await findClipsRoot();
console.log(`Clips root: ${root.name} (${root.id})`);

const clips = await listClips();
console.log(`\nClips (shared across every offer): ${clips.length}`);
clips.forEach((v, i) => console.log(`  ${i + 1}: ${v.name}  ${v.size ? (v.size / 1e6).toFixed(1) + " MB" : ""}`));

const offers = await listOfferNames();
if (offers.length === 0) console.log("\nNo offer sub-folders found.");
for (const offer of offers) {
  const media = await listOfferTutorialMedia(offer);
  console.log(`\n${offer} Tutorial: ${media.files.length} ${media.kind}(s)`);
}
