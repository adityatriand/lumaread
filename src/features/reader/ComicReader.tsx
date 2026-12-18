import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { imageSize, imageType } from "../../lib/imageSize";
import { readZip } from "../../lib/zip";
import { Select } from "../../components/Select";
import { effectiveLayout, type Layout } from "../settings/prefs";
import { ocrText } from "../ocr/ocr";
import { OcrStatusBar } from "../ocr/OcrStatusBar";
import { useComicOcr } from "../ocr/useComicOcr";
import { ReaderChrome } from "./ReaderChrome";
import { anchorOf, fit, pageOf, spreadsOf, type Page } from "./comicLayout";
import type { ReaderProps } from "./types";

// Comics (CBZ, CBR, CB7, CBT — stored as image-only EPUBs) render as plain images, not through epub.js. epub.js lays
// out flowing text in measured iframes and columns; for one big image per page that broke a different way on every
// platform (blank pages, endless loading, a whole book decoded at once). Here every page has an explicit pixel size
// from its image header and the reader's box, the browser loads only what is near the screen, and locations stay
// epub.js-style CFIs (section i ↔ page i), so progress, bookmarks and sync carry over unchanged.

const ZOOMS: Partial<Record<Layout, [string, string][]>> = {
  continuous: [["fit", "Fit width"], ["page", "Fit page"], ["0.75", "75%"], ["0.5", "50%"]],
  spread: [["fit", "Fit page"], ["0.75", "75%"], ["0.5", "50%"]],
};
const GAP = 4; // px between pages in Scroll

export function ComicReader({ doc, bytes, initial, goTo, prefs, tools, textRef, onPrefsChange, onLocation, onClose }: ReaderProps) {
  const layout = effectiveLayout(prefs.layout);
  const rtl = prefs.rtl && layout !== "continuous";
  const [pages, setPages] = useState<Page[]>();
  const [error, setError] = useState<string>();
  const [box, setBox] = useState({ width: 0, height: 0 });
  const [current, setCurrent] = useState(() => pageOf(initial) ?? 0);
  const [zoomPick, setZoom] = useState<string>(prefs.comicZoom);
  const zooms = ZOOMS[layout] ?? [];
  const zoom = zooms.some(([v]) => v === zoomPick) ? zoomPick : "fit";
  const viewRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const placed = useRef(false); // the opening page has been scrolled to

  // Pages from the stored EPUB: images in order, typed by their bytes, sized from their headers
  useEffect(() => {
    let live = true;
    const urls: string[] = [];
    const entries = readZip(new Uint8Array(bytes)).filter((e) => e.name.startsWith("OEBPS/img/"));
    Promise.all(entries.map((e) => e.read()))
      .then((datas) => {
        const list: Page[] = [];
        for (const data of datas) {
          const size = imageSize(data);
          const url = URL.createObjectURL(new Blob([data as Uint8Array<ArrayBuffer>], { type: imageType(data) }));
          urls.push(url);
          list.push({ url, width: size?.width || 2, height: size?.height || 3 });
        }
        if (live) setPages(list);
      })
      .catch(() => live && setError("This comic could not be opened."));
    return () => {
      live = false;
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [doc.id]);

  // The reader's box, kept current on resize and rotation; every page size derives from it
  useLayoutEffect(() => {
    const el = viewRef.current;
    if (!el) return;
    const measure = () => setBox({ width: el.clientWidth, height: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [pages]);

  const spreads = useMemo(() => (pages ? spreadsOf(pages) : []), [pages]);
  // Pages are images: text comes from OCR, page by page (read aloud recognises the page it is about to read)
  const urls = useMemo(() => pages?.map((p) => p.url), [pages]);
  const ocr = useComicOcr(doc.id, urls);
  const spreadIndex = Math.max(0, spreads.findIndex((s) => s.includes(current)));

  // Scroll: each page's pixel size and top offset
  const column = useMemo(() => {
    if (!pages || !box.width) return { sizes: [], tops: [] as number[] };
    const scale = Number(zoom) || 1;
    const sizes = pages.map((p) =>
      zoom === "page" ? fit(p, box.width, box.height) : { width: Math.floor(box.width * scale), height: Math.floor((box.width * scale * p.height) / p.width) },
    );
    const tops: number[] = [];
    sizes.reduce((y, s, i) => ((tops[i] = y), y + s.height + GAP), 0);
    return { sizes, tops };
  }, [pages, box, zoom]);

  function go(index: number, smooth = false) {
    if (!pages) return;
    const i = Math.min(Math.max(index, 0), pages.length - 1);
    setCurrent(i);
    const el = scrollRef.current;
    if (layout === "continuous" && el) el.scrollTo({ top: column.tops[i] ?? 0, behavior: smooth ? "smooth" : "auto" });
    if (layout === "horizontal" && el) el.scrollTo({ left: i * box.width * (rtl ? -1 : 1), behavior: smooth ? "smooth" : "auto" });
  }

  // Open at the saved page, and stay on the same page when the box or zoom changes the layout
  useLayoutEffect(() => {
    if (!pages || !box.width) return;
    go(current);
    placed.current = true;
  }, [pages, box.width, box.height, zoom, layout]);

  // Side shows two pages at once: name both, so the header says so and reading stats count both
  const shown = layout === "spread" ? (spreads[spreadIndex] ?? [current]) : [current];
  const pageLabel = pages ? `Page ${shown.map((i) => i + 1).join("–")} / ${pages.length}` : "Loading…";

  // Report the page for progress, bookmarks and the slider
  useEffect(() => {
    if (!pages) return;
    onLocation(anchorOf(current), (current + 1) / pages.length, pageLabel);
  }, [current, pages, pageLabel]);

  useEffect(() => {
    const i = pageOf(goTo?.anchor);
    if (i != null) go(i);
  }, [goTo]);

  // Scroll and Swipe: the page in view follows the scroll position
  function onScroll() {
    const el = scrollRef.current;
    if (!el || !placed.current || !pages) return;
    if (layout === "horizontal") return setCurrent(Math.min(pages.length - 1, Math.round(Math.abs(el.scrollLeft) / Math.max(box.width, 1))));
    const y = el.scrollTop + box.height * 0.3;
    let i = 0;
    while (i + 1 < column.tops.length && column.tops[i + 1] <= y) i++;
    setCurrent(i);
  }

  const prev = () => (layout === "spread" ? go(spreads[spreadIndex - 1]?.[0] ?? current) : go(current - 1, true));
  const next = () => (layout === "spread" ? go(spreads[spreadIndex + 1]?.[0] ?? current) : go(current + 1, true));
  // Right to left, the left arrow (and left edge, and left chevron) moves forward
  const toLeft = rtl ? next : prev;
  const toRight = rtl ? prev : next;

  const keys = useRef({ toLeft, toRight, prev, next });
  keys.current = { toLeft, toRight, prev, next };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || (e.target as Element).closest?.("input, textarea, [role=combobox], [role=dialog], [contenteditable]")) return;
      const k = keys.current;
      const act = { ArrowLeft: k.toLeft, ArrowRight: k.toRight, PageUp: k.prev, PageDown: k.next }[e.key];
      if (act) (e.preventDefault(), act());
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Read aloud and find move through pages (units are page indexes, like the comic's sections)
  const goRef = useRef(go);
  goRef.current = go;
  const currentRef = useRef(current);
  currentRef.current = current;
  const ocrRef = useRef(ocr);
  ocrRef.current = ocr;
  useEffect(() => {
    if (!textRef) return;
    textRef.current = {
      position: () => ({ unit: currentRef.current, offset: 0 }),
      show: (unit) => void (unit !== currentRef.current && goRef.current(unit)),
      mark: () => undefined, // recognised words aren't drawn on the page
      textOf: async (unit) => {
        const words = await ocrRef.current.ensure(unit);
        return words && ocrText(words);
      },
    };
    return () => void (textRef.current = null);
  }, [textRef]);

  // Side: decode the next and previous spreads ahead, so a page turn shows a ready image
  useEffect(() => {
    if (layout !== "spread" || !pages) return;
    for (const i of [...(spreads[spreadIndex + 1] ?? []), ...(spreads[spreadIndex - 1] ?? [])]) {
      const img = new Image();
      img.src = pages[i].url;
      img.decode().catch(() => undefined);
    }
  }, [spreadIndex, pages, layout]);

  const zoomOptions = zooms.map(([value, label]) => ({ value, label }));
  const scale = Number(zoom) || 1;
  const near = (i: number) => Math.abs(i - current) <= 3;

  let body = null;
  if (pages && box.width) {
    if (layout === "continuous") {
      body = (
        <div ref={scrollRef} className="comic-scroll" onScroll={onScroll}>
          {pages.map((p, i) => (
            <img key={i} src={p.url} alt={`Page ${i + 1}`} style={column.sizes[i]} loading={near(i) ? "eager" : "lazy"} decoding="async" />
          ))}
        </div>
      );
    } else if (layout === "horizontal") {
      body = (
        <div ref={scrollRef} className={`comic-swipe${rtl ? " rtl" : ""}`} onScroll={onScroll}>
          {pages.map((p, i) => (
            <div key={i} className="comic-slide">
              <img src={p.url} alt={`Page ${i + 1}`} style={fit(p, box.width, box.height)} loading={near(i) ? "eager" : "lazy"} decoding="async" />
            </div>
          ))}
        </div>
      );
    } else {
      const spread = spreads[spreadIndex] ?? [];
      body = (
        <div className={`comic-spread${rtl ? " rtl" : ""}`}>
          {spread.map((i) => (
            <img key={i} src={pages[i].url} alt={`Page ${i + 1}`} style={fit(pages[i], box.width / spread.length, box.height, scale)} />
          ))}
        </div>
      );
    }
  }

  return (
    <ReaderChrome
      title={doc.title}
      location={pageLabel}
      onClose={onClose}
      onPrev={toLeft}
      onNext={toRight}
      scrub={pages && pages.length > 1 ? { page: current + 1, total: pages.length, onSeek: (n) => go(n - 1) } : undefined}
      theme={prefs.theme}
      prefs={{ value: prefs, onChange: onPrefsChange, format: "pdf" }}
      status={pages && <OcrStatusBar status={ocr.status} onRecognizeAll={ocr.recognizeAll} what="Comic" />}
      prefsExtra={zooms.length > 0 && <div className="phone-only"><Select label="Zoom" className="full" value={zoom} options={zoomOptions} onChange={setZoom} /></div>}
      tools={
        <>
          {tools}
          {zooms.length > 0 && <Select label="Zoom" className="desktop-only" value={zoom} options={zoomOptions} onChange={setZoom} />}
        </>
      }
    >
      {error && <p className="alert" role="alert">{error}</p>}
      <div ref={viewRef} className="comic-view">{body}</div>
      {/* Sepia = multiply by the page colour #f6efdf, channel by channel, on the image alone */}
      <svg className="comic-filters" aria-hidden="true" width="0" height="0">
        <filter id="comic-sepia" colorInterpolationFilters="sRGB">
          <feColorMatrix type="matrix" values="0.965 0 0 0 0  0 0.937 0 0 0  0 0 0.875 0 0  0 0 0 1 0" />
        </filter>
      </svg>
    </ReaderChrome>
  );
}
