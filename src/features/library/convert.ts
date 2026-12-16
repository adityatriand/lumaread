import { imageType } from "../../lib/imageSize";
import { readZip, writeZip } from "../../lib/zip";

// TXT, Markdown, HTML and comics (CBZ here, CBR/CB7/CBT and e-book formats in convertBook.ts) are converted to EPUB
// at import, so the reader, highlights, search, read aloud and sync all work on them unchanged. Output is
// deterministic: the same file always gives the same EPUB (same hash).

// body: XHTML inside our template, already escaped; doc: a whole XHTML document used as is (converted e-books)
export interface Chapter { title: string; body?: string; doc?: string }
// href is relative to the package folder (img/0001.png, res/r0001.css)
export interface EpubFile { href: string; type: string; data: Uint8Array; cover?: boolean }
export interface TocEntry { title: string; href: string }
type TextChapter = Required<Omit<Chapter, "doc">>;

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const xhtml = (title: string, body: string) =>
  `<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><meta charset="utf-8"/><title>${escape(title)}</title><link rel="stylesheet" href="style.css"/></head><body>${body}</body></html>`;

export const chapterId = (i: number) => `c${String(i + 1).padStart(4, "0")}`;

export function buildEpub(meta: { title: string; author?: string; lang: string; css: string }, chapters: Chapter[], files: EpubFile[] = [], toc?: TocEntry[]): Uint8Array {
  const enc = new TextEncoder();
  const id = chapterId;
  const manifest = [
    `<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>`,
    `<item id="css" href="style.css" media-type="text/css"/>`,
    ...chapters.map((_, i) => `<item id="${id(i)}" href="${id(i)}.xhtml" media-type="application/xhtml+xml"/>`),
    ...files.map((f, i) => `<item id="f${i}" href="${escape(f.href)}" media-type="${f.type}"${f.cover ? ` properties="cover-image"` : ""}/>`),
  ];
  const opf = `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:identifier id="uid">urn:lumaread:${escape(meta.title)}</dc:identifier><dc:title>${escape(meta.title)}</dc:title>${meta.author ? `<dc:creator>${escape(meta.author)}</dc:creator>` : ""}<dc:language>${meta.lang}</dc:language><meta property="dcterms:modified">2000-01-01T00:00:00Z</meta>
</metadata><manifest>${manifest.join("")}</manifest><spine>${chapters.map((_, i) => `<itemref idref="${id(i)}"/>`).join("")}</spine></package>`;
  const entries = toc?.length ? toc : chapters.map((c, i) => ({ title: c.title, href: `${id(i)}.xhtml` }));
  const nav = xhtml(meta.title, `<nav epub:type="toc"><ol>${entries.map((e) => `<li><a href="${escape(e.href)}">${escape(e.title)}</a></li>`).join("")}</ol></nav>`);
  return writeZip([
    { name: "mimetype", data: enc.encode("application/epub+zip") }, // first and stored, as EPUB requires
    { name: "META-INF/container.xml", data: enc.encode(`<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`) },
    { name: "OEBPS/content.opf", data: enc.encode(opf) },
    { name: "OEBPS/nav.xhtml", data: enc.encode(nav) },
    { name: "OEBPS/style.css", data: enc.encode(meta.css) },
    ...chapters.map((c, i) => ({ name: `OEBPS/${id(i)}.xhtml`, data: enc.encode(c.doc ?? xhtml(c.title, c.body ?? "")) })),
    ...files.map((f) => ({ name: `OEBPS/${f.href}`, data: f.data })),
  ]);
}

export const TEXT_CSS = "body { margin: 0 1em; } h1, h2, h3 { line-height: 1.25; } pre { white-space: pre-wrap; } blockquote { margin-left: 1em; padding-left: 1em; border-left: 3px solid #ccc; }";
const CHAPTER_CHARS = 20_000; // plain text without headings is split near this size

// Inline Markdown on already-escaped text; links keep their text only (a book never navigates the app away)
const inline = (s: string) =>
  s
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/!?\[([^\]]*)\]\((?:[^()]|\([^()]*\))*\)/g, "$1") // URLs may hold one level of (parentheses)
    .replace(/\*\*([^*]+)\*\*|__([^_]+)__/g, (_, a, b) => `<strong>${a ?? b}</strong>`)
    .replace(/(^|[^*\w])\*([^*\n]+)\*|(^|[^_\w])_([^_\n]+)_/g, (_, p1, a, p2, b) => `${p1 ?? p2}<em>${a ?? b}</em>`);

// Markdown blocks → XHTML, split into chapters at # and ## headings
export function markdownChapters(md: string, fallbackTitle: string): TextChapter[] {
  const chapters: TextChapter[] = [];
  let current: TextChapter = { title: fallbackTitle, body: "" };
  const lines = md.replace(/\r\n?/g, "\n").split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const heading = line.match(/^(#{1,6})\s+(.*)$/);
    if (line.startsWith("```")) {
      const code: string[] = [];
      while (++i < lines.length && !lines[i].startsWith("```")) code.push(lines[i]);
      current.body += `<pre><code>${escape(code.join("\n"))}</code></pre>`;
    } else if (heading) {
      const level = heading[1].length;
      const text = heading[2].replace(/\s*#+\s*$/, "");
      if (level <= 2 && current.body.trim()) (chapters.push(current), (current = { title: text, body: "" }));
      else if (level <= 2) current.title = text;
      current.body += `<h${level}>${inline(escape(text))}</h${level}>`;
    } else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      current.body += "<hr/>";
    } else if (/^\s*([-*+]|\d+[.)])\s+/.test(line)) {
      const ordered = /^\s*\d/.test(line);
      const items: string[] = [];
      for (; i < lines.length && /^\s*([-*+]|\d+[.)])\s+/.test(lines[i]); i++) items.push(lines[i].replace(/^\s*([-*+]|\d+[.)])\s+/, ""));
      i--;
      const tag = ordered ? "ol" : "ul";
      current.body += `<${tag}>${items.map((t) => `<li>${inline(escape(t))}</li>`).join("")}</${tag}>`;
    } else if (line.startsWith(">")) {
      const quote: string[] = [];
      for (; i < lines.length && lines[i].startsWith(">"); i++) quote.push(lines[i].replace(/^>\s?/, ""));
      i--;
      current.body += `<blockquote><p>${inline(escape(quote.join(" ")))}</p></blockquote>`;
    } else if (line.trim()) {
      const para: string[] = [];
      for (; i < lines.length && lines[i].trim() && !/^(#{1,6}\s|```|>|\s*([-*+]|\d+[.)])\s)/.test(lines[i]); i++) para.push(lines[i].trim());
      i--;
      current.body += `<p>${inline(escape(para.join(" ")))}</p>`;
    }
  }
  if (current.body.trim() || !chapters.length) chapters.push(current);
  return chapters;
}

// Plain text: paragraphs at blank lines; chapters at "Chapter 3" / "Bab 3" style lines, else by size
export function textChapters(text: string, fallbackTitle: string): TextChapter[] {
  const paras = text.replace(/\r\n?/g, "\n").split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const isHeading = (p: string) => p.length < 80 && !p.includes("\n") && /^(chapter|bab|part|bagian|prologue|prolog|epilogue|epilog)\b/i.test(p);
  const chapters: TextChapter[] = [];
  let current: TextChapter = { title: fallbackTitle, body: "" };
  let size = 0;
  for (const p of paras) {
    if ((isHeading(p) || size > CHAPTER_CHARS) && current.body) {
      chapters.push(current);
      current = { title: isHeading(p) ? p : `Part ${chapters.length + 1}`, body: "" };
      size = 0;
    } else if (isHeading(p)) current.title = p;
    current.body += isHeading(p) ? `<h2>${escape(p)}</h2>` : `<p>${escape(p).replace(/\n/g, "<br/>")}</p>`;
    size += p.length;
  }
  if (current.body || !chapters.length) chapters.push(current);
  if (chapters.length > 1 && chapters[0].title === fallbackTitle) chapters[0].title = "Start";
  return chapters;
}

// UTF-8 when valid, otherwise Windows-1252 (older plain-text books)
export function decodeText(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes).replace(/^\uFEFF/, "");
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

export function textToEpub(bytes: Uint8Array, kind: "txt" | "md", title: string, author?: string): Uint8Array {
  const text = decodeText(bytes);
  const chapters = kind === "md" ? markdownChapters(text, title) : textChapters(text, title);
  return buildEpub({ title, author, lang: "und", css: TEXT_CSS }, chapters);
}

// A saved web page: its own text and inline (data:) images. Scripts, styles and files it linked to stay behind.
export function htmlToEpub(bytes: Uint8Array, fallbackTitle: string, author?: string): Uint8Array {
  const page = new DOMParser().parseFromString(decodeText(bytes), "text/html");
  page.querySelectorAll("script, style, link, iframe, frame, object, embed, form, noscript").forEach((e) => e.remove());
  page.querySelectorAll("img").forEach((img) => !img.getAttribute("src")?.startsWith("data:") && img.remove());
  const xml = new XMLSerializer();
  const body = Array.from(page.body.childNodes, (n) => xml.serializeToString(n)).join("");
  const title = page.title.trim() || fallbackTitle;
  return buildEpub({ title, author, lang: page.documentElement.lang || "und", css: TEXT_CSS }, [{ title, body }]);
}

const IMAGE_EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/gif": "gif", "image/webp": "webp", "image/bmp": "bmp", "image/avif": "avif" };
// Metadata, notes and nested archives that ride along in comic files; every other entry is judged by its bytes
const NOT_PAGES = /\.(xml|txt|nfo|sfv|md5|db|ini|url|html?|json|md|pdf|epub|zip|rar|7z|tar|cb[zr7t])$/i;
// One image per page, as large as the screen allows
const COMIC_CSS = "html, body { margin: 0; padding: 0; height: 100%; } .page { height: 100vh; display: flex; align-items: center; justify-content: center; } .page img { max-width: 100%; max-height: 100vh; }";

const natural = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });
const folder = (name: string) => name.slice(0, name.lastIndexOf("/") + 1);
// "cover.jpg" sorts after "001.jpg" by name; it opens its folder instead
const isCover = (name: string) => /^cover/i.test(name.slice(name.lastIndexOf("/") + 1));

// Any comic archive's entries (ZIP here, RAR/7z/TAR through libarchive): pages in file-name order. A page is any
// entry whose bytes are an image, so a PNG named .jpg, an AVIF or an extensionless "page01" all count; empty or
// unreadable entries are skipped rather than becoming broken pages.
export async function comicToEpub(entries: { name: string; read: () => Promise<Uint8Array> }[], title: string, author?: string): Promise<Uint8Array> {
  const candidates = entries
    .filter((e) => !/(^|\/)(__MACOSX|\.)/.test(e.name) && !NOT_PAGES.test(e.name))
    .sort((a, b) => natural(folder(a.name), folder(b.name)) || Number(isCover(b.name)) - Number(isCover(a.name)) || natural(a.name, b.name));
  const images: EpubFile[] = [];
  for (const entry of candidates) {
    const data = await entry.read().catch(() => undefined);
    const type = data && imageType(data);
    if (!data || !type) continue;
    images.push({ href: `img/${String(images.length + 1).padStart(4, "0")}.${IMAGE_EXT[type]}`, type, data, cover: images.length === 0 });
  }
  if (!images.length) throw new Error("no images");
  const chapters = images.map((img, i) => ({ title: `Page ${i + 1}`, body: `<div class="page"><img src="${img.href}" alt="Page ${i + 1}"/></div>` }));
  return buildEpub({ title, author, lang: "und", css: COMIC_CSS }, chapters, images);
}

export const cbzToEpub = (bytes: Uint8Array<ArrayBuffer>, title: string, author?: string) => comicToEpub(readZip(bytes), title, author);
