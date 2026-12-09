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

// Scales+pads each clip to the target canvas, concatenates them (video only, no audio - source
// clips may or may not have their own audio and we don't want a mismatch to break the concat),
// then lays `overlayPngPath` (the hook text, already rendered to a transparent PNG by
// lib/text-overlay.ts - see that file for why text isn't drawn by ffmpeg itself) on top.
export function buildJoinArgs(inputs: string[], overlayPngPath: string, outputPath: string): string[] {
  const per = inputs
    .map(
      (_, i) =>
        `[${i}:v]scale=${WIDTH}:${HEIGHT}:force_original_aspect_ratio=decrease,` +
        `pad=${WIDTH}:${HEIGHT}:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1,fps=${FPS}[v${i}]`,
    )
    .join(";");
  const labels = inputs.map((_, i) => `[v${i}]`).join("");
  const overlayInput = inputs.length; // the PNG is appended as the last -i
  const concat = `${labels}concat=n=${inputs.length}:v=1:a=0[cat]`;
  const overlay = `[cat][${overlayInput}:v]overlay=0:0:format=auto[outv]`;
  const filterComplex = [per, concat, overlay].join(";");

  const args: string[] = ["-y"];
  for (const i of inputs) args.push("-i", i);
  args.push("-i", overlayPngPath);
  args.push(
    "-filter_complex",
    filterComplex,
    "-map",
    "[outv]",
    "-an",
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "23",
    "-pix_fmt",
    "yuv420p",
    "-movflags",
    "+faststart",
    outputPath,
  );
  return args;
}
