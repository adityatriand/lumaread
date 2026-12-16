import { readZip } from "../../lib/zip";
import { TEXT_CSS, buildEpub, chapterId, comicToEpub, type Chapter, type EpubFile, type TocEntry } from "./convert";

// MOBI, AZW3 (KF8) and FB2 open through foliate-js, which hands each section over as an XHTML document whose images,
// styles and fonts are blob: URLs. Copying those into the EPUB gives a book epub.js reads like any other.

interface TocItem { label?: string; href?: string; subitems?: TocItem[] }
type Person = string | { name?: string | Record<string, string> };
interface FoliateBook {
  sections: { load: () => string | Promise<string> }[];
  toc?: TocItem[];
  metadata?: { title?: string | Record<string, string>; author?: Person | Person[]; language?: string | string[] };
  getCover?: () => Blob | null | undefined | Promise<Blob | null | undefined>;
  splitTOCHref?: (href: string) => unknown[] | Promise<unknown[]>;
  destroy?: () => void;
}

const EXT: Record<string, string> = {
  "image/jpeg": ".jpg", "image/png": ".png", "image/gif": ".gif", "image/webp": ".webp", "image/svg+xml": ".svg", "image/bmp": ".bmp",
  "text/css": ".css", "font/ttf": ".ttf", "font/otf": ".otf", "font/woff": ".woff", "font/woff2": ".woff2",
};

// MOBI image records come as untyped blobs; EPUB readers need a media type, so read it off the first bytes
function sniff(b: Uint8Array): string {
  if (b[0] === 0xff && b[1] === 0xd8) return "image/jpeg";
  if (b[0] === 0x89 && b[1] === 0x50) return "image/png";
  if (b[0] === 0x47 && b[1] === 0x49) return "image/gif";
  if (b[0] === 0x42 && b[1] === 0x4d) return "image/bmp";
  if (b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "image/webp";
  return "application/octet-stream";
}

// Titles and names arrive as a string, a {name} object or a language map, depending on the format
const text = (v: unknown): string | undefined =>
  typeof v === "string" ? v : v && typeof v === "object" ? text((v as { name?: unknown }).name ?? Object.values(v)[0]) : undefined;

const enc = new TextEncoder();
const dec = new TextDecoder();

async function foliateToEpub(book: FoliateBook, fallbackTitle: string, fallbackAuthor?: string): Promise<Uint8Array> {
  const files: EpubFile[] = [];
  const stored = new Map<string, string>(); // blob URL → href inside the package

  async function store(url: string): Promise<string> {
    const known = stored.get(url);
    if (known) return known;
    const blob = await (await fetch(url)).blob();
    const data = new Uint8Array(await blob.arrayBuffer());
    const type = blob.type.split(";")[0] || sniff(data);
    const href = `res/r${String(files.length + 1).padStart(4, "0")}${EXT[type] ?? ""}`;
    stored.set(url, href); // before the CSS pass below, so a sheet that imports itself can't loop
    const file: EpubFile = { href, type, data };
    files.push(file);
    // Stylesheets live in res/ next to what they reference
    if (type === "text/css") file.data = enc.encode(await rewriteBlobs(dec.decode(data), (h) => h.slice("res/".length)));
    return href;
  }

  async function rewriteBlobs(source: string, relative: (href: string) => string) {
    let out = source;
    for (const url of new Set(source.match(/blob:[^"'()\s>]+/g) ?? [])) {
      try {
        out = out.replaceAll(url, relative(await store(url)));
      } catch {
        // a resource foliate could not decode: the page shows without it
      }
    }
    return out;
  }

  // Links between sections use each format's own scheme (filepos:, kindle:pos:, FB2 ids); point them at our files
  async function sectionHref(href: string) {
    const [index, fragment] = (await book.splitTOCHref?.(href)) ?? [];
    if (typeof index !== "number" || index < 0 || index >= book.sections.length) return undefined;
    return `${chapterId(index)}.xhtml${typeof fragment === "string" ? `#${fragment}` : ""}`;
  }

  async function rewriteLinks(doc: string) {
    let out = doc;
    for (const href of new Set(doc.match(/href="(?!https?:|mailto:|#|res\/)[^"]+"/g) ?? [])) {
      try {
        const target = await sectionHref(href.slice(6, -1).replaceAll("&amp;", "&"));
        if (target) out = out.replaceAll(href, `href="${target}"`);
      } catch {
        // unresolvable link: left as it was
      }
    }
    return out;
  }

  const toc: TocEntry[] = [];
  const titles = new Map<number, string>();
  const walk = async (items: TocItem[] = []) => {
    for (const item of items) {
      const href = item.href && (await sectionHref(item.href).catch(() => undefined));
      const label = item.label?.trim();
      if (href && label) {
        toc.push({ title: label, href });
        const index = Number(href.slice(1, 5)) - 1;
        if (!titles.has(index)) titles.set(index, label);
      }
      await walk(item.subitems);
    }
  };
  await walk(book.toc);

  const chapters: Chapter[] = [];
  for (const [i, section] of book.sections.entries()) {
    const url = await section.load();
    const doc = await (await fetch(url)).text();
    chapters.push({ title: titles.get(i) ?? `Section ${i + 1}`, doc: await rewriteLinks(await rewriteBlobs(doc, (h) => h)) });
  }

  const cover = await Promise.resolve(book.getCover?.()).catch(() => undefined);
  if (cover) {
    const data = new Uint8Array(await cover.arrayBuffer());
    const type = cover.type.split(";")[0] || sniff(data);
    files.unshift({ href: `res/cover${EXT[type] ?? ""}`, type, data, cover: true });
  }

  const meta = book.metadata ?? {};
  const authors = (Array.isArray(meta.author) ? meta.author : [meta.author]).map(text).filter(Boolean);
  const lang = (Array.isArray(meta.language) ? meta.language[0] : meta.language) || "und";
  return buildEpub({ title: text(meta.title)?.trim() || fallbackTitle, author: authors.join(", ") || fallbackAuthor, lang, css: TEXT_CSS }, chapters, files, toc);
}

// foliate only needs zlib for fonts embedded in KF8 books; the platform's stream does it without another dependency
async function unzlib(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream("deflate"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function mobiToEpub(bytes: Uint8Array<ArrayBuffer>, title: string, author?: string): Promise<Uint8Array> {
  const { MOBI } = await import("foliate-js/mobi.js");
  const mobi = new MOBI({ unzlib });
  const book: FoliateBook = await mobi.open(new Blob([bytes]));
  try {
    // DRM-protected Kindle books open but decode to noise
    if (mobi.headers?.palmdoc?.encryption) throw new Error("drm");
    return await foliateToEpub(book, title, author);
  } finally {
    book.destroy?.();
  }
}

// .fb2, or .fb2.zip holding one
export async function fb2ToEpub(bytes: Uint8Array<ArrayBuffer>, title: string, author?: string): Promise<Uint8Array> {
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b;
  const fb2 = isZip ? await readZip(bytes).find((e) => e.name.toLowerCase().endsWith(".fb2"))?.read() : bytes;
  if (!fb2) throw new Error("no fb2");
  const { makeFB2 } = await import("foliate-js/fb2.js");
  const book: FoliateBook = await makeFB2(new Blob([fb2 as Uint8Array<ArrayBuffer>]));
  try {
    return await foliateToEpub(book, title, author);
  } finally {
    book.destroy?.();
  }
}

// CBR (RAR 4/5), CB7 (7z) and CBT (TAR); libarchive runs in its own worker, served offline from /vendor
export async function archiveComicToEpub(bytes: Uint8Array<ArrayBuffer>, title: string, author?: string): Promise<Uint8Array> {
  const { Archive } = await import("libarchive.js");
  Archive.init({ workerUrl: new URL("/vendor/libarchive/worker-bundle.js", location.href).href });
  const archive = await Archive.open(new File([bytes], "comic"));
  try {
    const entries: { file: { name: string; extract: () => Promise<File> }; path: string }[] = await archive.getFilesArray();
    return await comicToEpub(
      entries.map(({ file, path }) => ({ name: path + file.name, read: async () => new Uint8Array(await (await file.extract()).arrayBuffer()) })),
      title,
      author,
    );
  } finally {
    await archive.close();
  }
}
