// Draws the hook text onto a transparent PNG the same size as the video, so ffmpeg can just lay
// it on top (an "overlay") instead of drawing text itself. ffmpeg's own text filter turned out to
// have real parsing bugs with ordinary punctuation (apostrophes, "%") in testing - rendering the
// text as an image in code we fully control sidesteps that entirely.
import { createCanvas, GlobalFonts, type SKRSContext2D } from "@napi-rs/canvas";
import path from "node:path";

const WIDTH = 1080;
const HEIGHT = 1920;
// TikTok's own "Classic" caption style is Proxima Nova Semibold, which isn't freely licensable -
// Montserrat Bold is the commonly-used free stand-in and is what this renders with (ExtraBold was
// tried first but read as visibly heavier/wider than native captions against a real reference).
// Bundled as a static instance (not the variable font Google Fonts ships) since skia's font
// matching by CSS weight against a variable font isn't reliable - see the instancing note in
// assets/fonts.
const FONT_PATH = path.join(process.cwd(), "assets", "fonts", "Montserrat-Bold.ttf");
const FONT_FAMILY = "Chigla Hook";

const TARGET_LINES = 3; // wrap to at least this many lines, even a short hook
const MAX_LINES = 4;
const FULL_WIDTH = WIDTH - 160;

let fontRegistered = false;
function ensureFont() {
  if (!fontRegistered) {
    GlobalFonts.registerFromPath(FONT_PATH, FONT_FAMILY);
    fontRegistered = true;
  }
}

// Greedily fills each line up to maxWidth before wrapping - used only to measure how many lines
// the text actually needs at full width, not for the lines we render (see balancedLines).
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

// Splits `words` into exactly `n` lines (fewer if there aren't enough words to fill them),
// balancing each line's actual rendered pixel width as evenly as possible - not just an equal
// word count, since one long word can outweigh several short ones. Recomputes the fair share of
// the remaining width over the remaining lines at each step (rather than a single fixed target),
// so earlier lines don't get greedily over-stuffed and leave the last line nearly empty.
function balancedLines(ctx: SKRSContext2D, words: string[], n: number): string[] {
  if (words.length <= n) return [...words];
  const spaceWidth = ctx.measureText(" ").width;
  const widths = words.map((w) => ctx.measureText(w).width);

  const lines: string[] = [];
  let i = 0;
  for (let lineIndex = 0; lineIndex < n; lineIndex++) {
    const linesLeft = n - lineIndex;
    const wordsLeft = words.length - i;
    if (linesLeft === 1 || wordsLeft <= linesLeft) {
      const take = linesLeft === 1 ? wordsLeft : 1;
      lines.push(words.slice(i, i + take).join(" "));
      i += take;
      continue;
    }

    let remainingWidth = 0;
    for (let k = i; k < words.length; k++) remainingWidth += widths[k] + (k > i ? spaceWidth : 0);
    const target = remainingWidth / linesLeft;

    // Add the next word as long as doing so lands closer to this line's fair share than
    // stopping would - not just "while it still fits under the target". A hard ceiling stops
    // one word short whenever that word would tip just past the target, even by a little,
    // which quietly dumps the rest of that word's width (and everything after it) onto the
    // following lines - exactly the kind of lopsided split a nearest-target rule avoids.
    let currentWidth = widths[i];
    let j = i + 1;
    while (j < words.length && words.length - j > linesLeft - 1) {
      const withWord = currentWidth + spaceWidth + widths[j];
      if (Math.abs(withWord - target) >= Math.abs(currentWidth - target)) break;
      currentWidth = withWord;
      j++;
    }
    lines.push(words.slice(i, j).join(" "));
    i = j;
  }
  return lines;
}

// How many lines to split `text` into (at least TARGET_LINES, more only if the text genuinely
// needs it at full width, capped at MAX_LINES), then the actual balanced split for that count.
function hookLines(ctx: SKRSContext2D, text: string): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [""];
  const naturalCount = wrapLines(ctx, text, FULL_WIDTH).length;
  const targetCount = Math.min(MAX_LINES, Math.max(TARGET_LINES, naturalCount));
  return balancedLines(ctx, words, targetCount);
}

// Renders `text` as white, bold, word-wrapped lines with a black outline (no background box),
// vertically and horizontally centered, on a transparent 1080x1920 PNG, returned as bytes ready
// to write to disk.
export function renderHookImage(text: string): Buffer {
  ensureFont();
  const canvas = createCanvas(WIDTH, HEIGHT);
  const ctx = canvas.getContext("2d");
  const fontSize = 50;
  const lineHeight = fontSize * 1.25;

  ctx.font = `${fontSize}px "${FONT_FAMILY}"`;
  ctx.textBaseline = "alphabetic";
  const lines = hookLines(ctx, text.trim() || " ");

  const blockHeight = lines.length * lineHeight;
  const top = (HEIGHT - blockHeight) / 2;

  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "rgba(0, 0, 0, 0.88)";
  // Native TikTok captions have a fairly thick, evenly-rounded outline - a plain strokeText with
  // the default miter join instead throws sharp spikes off pointed letters (V, W, apostrophes) at
  // this stroke width, which read as "off" even with the right font. Round joins/caps keep the
  // outline hugging the glyph shapes instead.
  ctx.lineWidth = fontSize * 0.16;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.textAlign = "center";
  lines.forEach((line, i) => {
    const y = top + fontSize * 0.82 + i * lineHeight;
    ctx.strokeText(line, WIDTH / 2, y);
    ctx.fillText(line, WIDTH / 2, y);
  });

  return canvas.encodeSync("png");
}
