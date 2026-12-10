// Draws the hook text onto a transparent PNG the same size as the video, so ffmpeg can just lay
// it on top (an "overlay") instead of drawing text itself. ffmpeg's own text filter turned out to
// have real parsing bugs with ordinary punctuation (apostrophes, "%") in testing - rendering the
// text as an image in code we fully control sidesteps that entirely.
import { createCanvas, GlobalFonts, type SKRSContext2D } from "@napi-rs/canvas";
import path from "node:path";

const WIDTH = 1080;
const HEIGHT = 1920;
const FONT_PATH = path.join(process.cwd(), "assets", "fonts", "Anton-Regular.ttf");
const FONT_FAMILY = "Chigla Hook";

let fontRegistered = false;
function ensureFont() {
  if (!fontRegistered) {
    GlobalFonts.registerFromPath(FONT_PATH, FONT_FAMILY);
    fontRegistered = true;
  }
}

// Breaks `text` into lines that each fit within `maxWidth` at the given font size.
function wrapLines(ctx: SKRSContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (ctx.measureText(candidate).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines;
}

// Renders `text` as white, bold, word-wrapped lines with a black outline (no background box),
// vertically and horizontally centered, on a transparent 1080x1920 PNG, returned as bytes ready
// to write to disk.
export function renderHookImage(text: string): Buffer {
  ensureFont();
  const canvas = createCanvas(WIDTH, HEIGHT);
  const ctx = canvas.getContext("2d");
  const fontSize = 72;
  const lineHeight = fontSize * 1.25;
  const maxTextWidth = WIDTH - 160;

  ctx.font = `${fontSize}px "${FONT_FAMILY}"`;
  ctx.textBaseline = "alphabetic";
  const lines = wrapLines(ctx, text.trim() || " ", maxTextWidth).slice(0, 4);

  const blockHeight = lines.length * lineHeight;
  const top = (HEIGHT - blockHeight) / 2;

  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "rgba(0, 0, 0, 0.9)";
  ctx.lineWidth = 6;
  ctx.textAlign = "center";
  lines.forEach((line, i) => {
    const y = top + fontSize * 0.82 + i * lineHeight;
    ctx.strokeText(line, WIDTH / 2, y);
    ctx.fillText(line, WIDTH / 2, y);
  });

  return canvas.encodeSync("png");
}
