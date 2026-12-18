import { describe, expect, it } from "vitest";
import { epubAnchor } from "../../lib/anchor";
import { anchorOf, fit, pageOf, spreadsOf, type Page } from "./comicLayout";

const page = (width: number, height: number): Page => ({ url: "", width, height });

describe("comic layout", () => {
  it("reads epub.js locations and section links, and writes ones that read back", () => {
    expect(pageOf(epubAnchor("epubcfi(/6/2[c0001]!/4/2/2)"))).toBe(0);
    expect(pageOf(epubAnchor("epubcfi(/6/14!/4)"))).toBe(6);
    expect(pageOf({ v: 1, kind: "epub-section", href: "c0003.xhtml" })).toBe(2);
    expect(pageOf(undefined)).toBeUndefined();
    expect(pageOf(anchorOf(41))).toBe(41);
  });

  it("shows the cover alone, then pairs; a landscape comic one page at a time", () => {
    const portrait = Array.from({ length: 6 }, () => page(1400, 2100));
    expect(spreadsOf(portrait)).toEqual([[0], [1, 2], [3, 4], [5]]);
    const landscape = [page(2048, 3109), ...Array.from({ length: 4 }, () => page(2048, 1536))];
    expect(spreadsOf(landscape)).toEqual([[0], [1], [2], [3], [4]]);
    expect(spreadsOf([])).toEqual([]);
    // A double-page spread in a portrait comic gets the screen to itself; pairs resume after it
    const withSpread = [page(1400, 2100), page(1400, 2100), page(1400, 2100), page(2800, 2100), page(1400, 2100), page(1400, 2100)];
    expect(spreadsOf(withSpread)).toEqual([[0], [1, 2], [3], [4, 5]]);
    // …and a page that would pair with a spread shows alone instead of beside it
    expect(spreadsOf([page(1400, 2100), page(1400, 2100), page(2800, 2100), page(1400, 2100)])).toEqual([[0], [1], [2], [3]]);
  });

  it("fits a page in a box without changing its shape", () => {
    expect(fit(page(1000, 1500), 500, 500)).toEqual({ width: 333, height: 500 });
    expect(fit(page(2000, 1000), 500, 800)).toEqual({ width: 500, height: 250 });
    expect(fit(page(1000, 1000), 400, 400, 0.5)).toEqual({ width: 200, height: 200 });
  });
});
