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

// Scales+pads one already-finished clip to the target canvas, then lays `overlayPngPath` (the
// hook text, already rendered to a transparent PNG by lib/text-overlay.ts - see that file for
// why text isn't drawn by ffmpeg itself) on top. The clip's own baked-in audio (entry/shopping/
// checkout/unboxing and its soundtrack were all joined by hand before this project ever sees the
// file) passes through untouched - re-encoded to AAC only because some source containers don't
// mux cleanly into MP4 as-is. `?` on the audio map makes a clip with no audio track fine too.
export function buildOverlayArgs(inputPath: string, overlayPngPath: string, outputPath: string): string[] {
  const filterComplex =
    `[0:v]scale=${WIDTH}:${HEIGHT}:force_original_aspect_ratio=decrease,` +
    `pad=${WIDTH}:${HEIGHT}:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1,fps=${FPS}[v];` +
    `[v][1:v]overlay=0:0:format=auto[outv]`;

  return [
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
    "-movflags",
    "+faststart",
    outputPath,
  ];
}
