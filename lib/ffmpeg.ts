// Joins 3 clips into one 9:16 video with a text overlay (rendered separately, see
// lib/text-overlay.ts) laid on top, using ffmpeg. This is mechanical video processing (same
// inputs always give the same result), not AI - no model runs here. ffmpeg itself comes from
// @ffmpeg-installer/ffmpeg, a static binary, so nothing needs installing on the machine (local
// or Vercel) beyond `npm install`.
import { spawn } from "node:child_process";
import ffmpegInstaller from "@ffmpeg-installer/ffmpeg";

export const FFMPEG_PATH: string = ffmpegInstaller.path;

const WIDTH = 1080;
const HEIGHT = 1920;
const FPS = 30;

export function runFfmpeg(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const proc = spawn(FFMPEG_PATH, args);
    let stderr = "";
    proc.stderr.on("data", (d: Buffer) => {
      stderr += d.toString();
      if (stderr.length > 8000) stderr = stderr.slice(-8000);
    });
    proc.on("error", reject);
    proc.on("close", (code) =>
      code === 0 ? resolve() : reject(new Error(`ffmpeg exited with code ${code}: ${stderr.slice(-1500)}`)),
    );
  });
}

export type Variation = { zoom: number; brightness: number; contrast: number; saturation: number; speed: number };

// One fixed set of small edits per session index (0 = the day's first use of a clip, left
// untouched; each later session gets its own preset). Exists because the same 5 clips cycle
// across sessions within a single day (lib/schedule.ts's slotFor), so without this, a clip's 2nd
// and 3rd uses on a given day are byte-for-byte identical aside from the hook caption - exactly
// what duplicate/near-duplicate content detection is built to catch. No horizontal flip (can
// mirror in-clip text/branding wrong). Fixed, not random, so a given session always renders the
// same way and stays testable. Index 5+ (a 6th+ session, if ever configured) reuses the last preset.
const VARIATIONS: (Variation | null)[] = [
  null,
  { zoom: 1.04, brightness: 0.02, contrast: 1.05, saturation: 0.93, speed: 1.03 },
  { zoom: 1.07, brightness: -0.025, contrast: 0.95, saturation: 1.07, speed: 0.97 },
  { zoom: 1.05, brightness: 0.01, contrast: 1.02, saturation: 1.04, speed: 1.02 },
  { zoom: 1.06, brightness: -0.015, contrast: 0.98, saturation: 0.96, speed: 0.98 },
];

export function variationForSession(session: number): Variation | null {
  return session < VARIATIONS.length ? VARIATIONS[session] : VARIATIONS[VARIATIONS.length - 1];
}

// Scales+pads one already-finished clip to the target canvas, then lays `overlayPngPath` (the
// hook text, already rendered to a transparent PNG by lib/text-overlay.ts - see that file for
// why text isn't drawn by ffmpeg itself) on top. The clip's own baked-in audio (entry/shopping/
// checkout/unboxing and its soundtrack were all joined by hand before this project ever sees the
// file) passes through untouched - re-encoded to AAC only because some source containers don't
// mux cleanly into MP4 as-is. `?` on the audio map makes a clip with no audio track fine too.
// `variation`, when given, nudges the zoom/brightness/contrast/saturation/speed of the video (and
// matches the audio's speed to it with atempo) - see VARIATIONS above for why.
export function buildOverlayArgs(
  inputPath: string,
  overlayPngPath: string,
  outputPath: string,
  variation: Variation | null = null,
): string[] {
  const crop = variation ? `crop=iw/${variation.zoom}:ih/${variation.zoom},` : "";
  const eq = variation ? `,eq=brightness=${variation.brightness}:contrast=${variation.contrast}:saturation=${variation.saturation}` : "";
  const speedChange = variation && variation.speed !== 1;
  const setpts = speedChange ? `,setpts=PTS/${variation!.speed}` : "";
  const filterComplex =
    `[0:v]${crop}scale=${WIDTH}:${HEIGHT}:force_original_aspect_ratio=decrease,` +
    `pad=${WIDTH}:${HEIGHT}:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1,fps=${FPS}${eq}${setpts}[v];` +
    `[v][1:v]overlay=0:0:format=auto[outv]`;

  const args = [
    "-y",
    "-i",
    inputPath,
    "-i",
    overlayPngPath,
    "-filter_complex",
    filterComplex,
    "-map",
    "[outv]",
    "-map",
    "0:a?",
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "23",
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "aac",
  ];
  if (speedChange) args.push("-af", `atempo=${variation!.speed}`);
  args.push("-movflags", "+faststart", outputPath);
  return args;
}
