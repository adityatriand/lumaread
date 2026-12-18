import { CARD_PAD, FOOTER_H, SANS, SERIF, cardCanvas, type CardFormat, type CardTheme } from "../share/quoteCard";
import type { Recap } from "./recap";
import { formatDuration } from "./stats";

export function recapCaption(r: Recap): string {
  const books = r.finished.length ? ` · ${r.finished.length} ${r.finished.length === 1 ? "book" : "books"} finished` : "";
  const streak = r.longestStreak > 1 ? ` · ${r.longestStreak}-day streak` : "";
  return `${r.label} in reading: ${formatDuration(r.ms)}${books}${streak}. #LumaRead`;
}

// The recap card: the period, five numbers, the most read book, and (on a story) time per day or month
export async function renderRecap(r: Recap, topTitle: string | undefined, format: CardFormat, themeName: CardTheme): Promise<HTMLCanvasElement> {
  const { canvas, ctx, W, H, theme } = await cardCanvas(format, themeName);
  await document.fonts.load(`700 96px ${SANS}`).catch(() => undefined);
  const story = format === "story";
  const x = CARD_PAD;
  const width = W - CARD_PAD * 2;
  let y = CARD_PAD + (story ? 40 : 0);
  ctx.textBaseline = "top";

  ctx.fillStyle = theme.sub;
  ctx.font = `600 34px ${SANS}`;
  ctx.fillText("Reading recap", x, y);
  y += 52;
  ctx.fillStyle = theme.text;
  ctx.font = `600 ${story ? 92 : 76}px ${SERIF}`;
  ctx.fillText(r.label, x, y, width);
  y += story ? 150 : 116;

  const tiles: [string, string][] = [
    [formatDuration(r.ms), "reading"],
    [String(r.finished.length), r.finished.length === 1 ? "book finished" : "books finished"],
    [String(r.pages), "pages"],
    [String(r.daysRead), r.daysRead === 1 ? "day read" : "days read"],
    [String(r.longestStreak), "longest streak"],
    [String(r.books), r.books === 1 ? "book opened" : "books opened"],
  ];
  const cols = 2;
  const tileH = story ? 170 : 128;
  tiles.forEach(([value, label], i) => {
    const tx = x + (i % cols) * (width / cols);
    const ty = y + Math.floor(i / cols) * tileH;
    ctx.fillStyle = theme.text;
    ctx.font = `700 ${story ? 84 : 62}px ${SANS}`;
    ctx.fillText(value, tx, ty, width / cols - 24);
    ctx.fillStyle = theme.sub;
    ctx.font = `500 ${story ? 32 : 28}px ${SANS}`;
    ctx.fillText(label, tx, ty + (story ? 96 : 72), width / cols - 24);
  });
  y += Math.ceil(tiles.length / cols) * tileH + (story ? 30 : 10);

  if (topTitle) {
    ctx.fillStyle = theme.sub;
    ctx.font = `500 30px ${SANS}`;
    ctx.fillText("Most read", x, y);
    ctx.fillStyle = theme.text;
    ctx.font = `600 ${story ? 48 : 40}px ${SERIF}`;
    let title = topTitle;
    while (ctx.measureText(title).width > width && title.length > 4) title = `${title.slice(0, -2).trimEnd()}…`;
    ctx.fillText(title, x, y + 42);
    y += story ? 140 : 100;
  }

  // Story cards have room for the shape of the period: bars of reading time
  const bottom = H - CARD_PAD - FOOTER_H - 20;
  if (story && bottom - y > 160 && r.chart.some((v) => v > 0)) {
    const n = r.chart.length;
    const max = Math.max(...r.chart);
    const gap = Math.min(n > 20 ? 6 : 14, width / n / 3);
    const bw = (width - gap * (n - 1)) / n;
    ctx.fillStyle = theme.mark;
    r.chart.forEach((v, i) => {
      if (v <= 0) return;
      const bh = Math.max(8, (v / max) * (bottom - y));
      ctx.fillRect(x + i * (bw + gap), bottom - bh, bw, bh);
    });
  }
  return canvas;
}
