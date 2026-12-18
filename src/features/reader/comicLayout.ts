import { epubAnchor, epubTarget, type Anchor } from "../../lib/anchor";

// Where a comic page is and how pages sit on screen, kept apart from ComicReader so they are unit-tested

export interface Page { url: string; width: number; height: number }

// Page index from our anchors: epub.js CFIs start /6/<2·(index+1)>, section hrefs name c0001.xhtml…
export function pageOf(anchor: Anchor | undefined): number | undefined {
  const target = epubTarget(anchor);
  const step = target && (/^epubcfi\(\/6\/(\d+)/.exec(target)?.[1] ?? /c(\d+)\.xhtml/.exec(target)?.[1]);
  if (!step) return undefined;
  return target.startsWith("epubcfi") ? Number(step) / 2 - 1 : Number(step) - 1;
}
export const anchorOf = (index: number) => epubAnchor(`epubcfi(/6/${(index + 1) * 2}!/4)`);

// Cover alone, then pairs. A landscape comic (most pages wider than tall) shows one page per screen; in a portrait
// comic a double-page spread (one wide image) stands alone across the screen and pairing carries on after it.
export function spreadsOf(pages: Page[]): number[][] {
  const isWide = (i: number) => pages[i].width > pages[i].height;
  const sample = pages.slice(1, 7);
  if (sample.filter((p) => p.width > p.height).length > sample.length / 2) return pages.map((_, i) => [i]);
  const out: number[][] = pages.length ? [[0]] : [];
  for (let i = 1; i < pages.length; ) {
    if (isWide(i) || i + 1 >= pages.length || isWide(i + 1)) out.push([i++]);
    else out.push([i, i + 1]), (i += 2);
  }
  return out;
}

// Largest size that fits a box, keeping the page's shape
export function fit(page: Page, w: number, h: number, scale = 1) {
  const s = Math.min(w / page.width, h / page.height) * scale;
  return { width: Math.floor(page.width * s), height: Math.floor(page.height * s) };
}
