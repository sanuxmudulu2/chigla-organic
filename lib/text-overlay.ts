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

const TARGET_LINES = 3; // always wrap to at least this many lines, even short hooks
const MAX_LINES = 4;
const FULL_WIDTH = WIDTH - 160;
const MIN_WIDTH = WIDTH * 0.08; // narrowest we'll wrap to while hunting for 3 lines - needs to go
// this low so a short, few-word hook (where even two words together are narrower than a generous
// floor) can still be forced onto separate lines; wrapLines never splits a single word, so an
// arbitrarily narrow width is always safe, never truncates or infinite-loops.
const WIDTH_STEP = 2;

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

// Narrowing the wrap width only ever increases the line count, so this looks for the widest
// width (starting from FULL_WIDTH) that still reaches TARGET_LINES - the least narrowing needed.
// A hook that already wraps to 3+ lines at full width is left alone; a short one that would
// otherwise sit on 1-2 wide lines gets squeezed onto 3 narrower ones instead, so it doesn't reach
// as close to TikTok's own right-side UI (profile/like/comment icons) as a wide line would.
function wrapToTargetLines(ctx: SKRSContext2D, text: string): string[] {
  const atFullWidth = wrapLines(ctx, text, FULL_WIDTH);
  if (atFullWidth.length >= TARGET_LINES) return atFullWidth;

  for (let w = FULL_WIDTH - WIDTH_STEP; w >= MIN_WIDTH; w -= WIDTH_STEP) {
    const candidate = wrapLines(ctx, text, w);
    if (candidate.length >= TARGET_LINES) return candidate;
  }
  return wrapLines(ctx, text, MIN_WIDTH);
}

// Renders `text` as white, bold, word-wrapped lines with a black outline (no background box),
// vertically and horizontally centered, on a transparent 1080x1920 PNG, returned as bytes ready
// to write to disk.
export function renderHookImage(text: string): Buffer {
  ensureFont();
  const canvas = createCanvas(WIDTH, HEIGHT);
  const ctx = canvas.getContext("2d");
  const fontSize = 60;
  const lineHeight = fontSize * 1.25;

  ctx.font = `${fontSize}px "${FONT_FAMILY}"`;
  ctx.textBaseline = "alphabetic";
  const lines = wrapToTargetLines(ctx, text.trim() || " ").slice(0, MAX_LINES);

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
