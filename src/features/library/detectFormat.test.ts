import { describe, expect, it } from "vitest";
import { detectFormat } from "./detectFormat";

const bytes = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));
const epubHeader = "PK\x03\x04" + "\0".repeat(26) + "mimetypeapplication/epub+zip";

describe("detectFormat", () => {
  it("detects PDF by header, even after leading junk", () => {
    expect(detectFormat(bytes("%PDF-1.7\n"), "a.bin")).toBe("pdf");
    expect(detectFormat(bytes("junk\n%PDF-1.4"), "a.pdf")).toBe("pdf");
  });

  it("detects OCF-compliant EPUB regardless of name", () => {
    expect(detectFormat(bytes(epubHeader), "book.zip")).toBe("epub");
  });

  it("accepts a non-compliant zip only when named .epub", () => {
    expect(detectFormat(bytes("PK\x03\x04whatever"), "Book.EPUB")).toBe("epub");
    expect(detectFormat(bytes("PK\x03\x04whatever"), "archive.zip")).toBeNull();
  });

  it("detects comics and text by name, text only without binary bytes", () => {
    expect(detectFormat(bytes("PK\x03\x04whatever"), "Issue 1.CBZ")).toBe("cbz");
    expect(detectFormat(bytes("Once upon a time"), "story.txt")).toBe("txt");
    expect(detectFormat(bytes("# Notes"), "notes.markdown")).toBe("md");
    expect(detectFormat(bytes("# Notes"), "notes.md")).toBe("md");
    expect(detectFormat(bytes("bin\0ary"), "data.txt")).toBeNull();
    expect(detectFormat(bytes("Once upon a time"), "story.doc")).toBeNull();
  });

  it("reads comic archives by their bytes and names them by extension", () => {
    expect(detectFormat(bytes("Rar!\x1a\x07\x01\x00"), "Issue 2.cbr")).toBe("cbr");
    expect(detectFormat(bytes("PK\x03\x04whatever"), "Issue 3.cbr")).toBe("cbr"); // a ZIP named .cbr
    expect(detectFormat(bytes("7z\xbc\xaf\x27\x1c\x00\x04"), "Issue 4.cb7")).toBe("cb7");
    expect(detectFormat(bytes("\0".repeat(257) + "ustar\x0000"), "Issue 5.cbt")).toBe("cbt");
    expect(detectFormat(bytes("Rar!\x1a\x07\x01\x00"), "backup.rar")).toBeNull();
  });

  it("detects Kindle, FB2 and web pages", () => {
    const mobi = "\0".repeat(60) + "BOOKMOBI";
    expect(detectFormat(bytes(mobi), "Novel.mobi")).toBe("mobi");
    expect(detectFormat(bytes(mobi), "Novel.azw3")).toBe("azw3");
    expect(detectFormat(bytes('<?xml version="1.0"?><FictionBook>'), "Tale.fb2")).toBe("fb2");
    expect(detectFormat(bytes("PK\x03\x04whatever"), "Tale.fb2.zip")).toBe("fb2");
    expect(detectFormat(bytes("<!doctype html><title>Article</title>"), "Article.html")).toBe("html");
  });

  it("rejects other files, including ones misnamed .pdf", () => {
    expect(detectFormat(bytes("hello"), "fake.pdf")).toBeNull();
    expect(detectFormat(new Uint8Array(), "empty.epub")).toBeNull();
  });
});
