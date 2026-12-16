import type { DocMeta, Format } from "../../lib/db";

const ascii = (bytes: Uint8Array, from: number, len: number) =>
  String.fromCharCode(...bytes.subarray(from, from + len));

// "%PDF-" as bytes, never as a string literal: Tauri sniffs "%PDF" in a script's first 1 KB and would serve the
// chunk holding this code as application/pdf (the minifier folds char-code tricks back into the literal)
const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46, 0x2d];

// PDF readers accept the header anywhere in the first 1024 bytes
function hasPdfHeader(bytes: Uint8Array) {
  const end = Math.min(bytes.length, 1024) - PDF_MAGIC.length;
  for (let i = 0; i <= end; i++) if (PDF_MAGIC.every((b, j) => bytes[i + j] === b)) return true;
  return false;
}

// Formats converted to EPUB on import (see convert.ts and convertBook.ts)
export type Convertible = NonNullable<DocMeta["source"]>;

// A comic is named by its extension (CBR, CB7…), but read by its bytes: many .cbr files are really ZIPs
const comicExt = (lower: string) => /\.(cb[zr7t])$/.exec(lower)?.[1] as Convertible | undefined;
const isArchive = (bytes: Uint8Array) =>
  ascii(bytes, 0, 6) === "Rar!\x1a\x07" || ascii(bytes, 0, 6) === "7z\xbc\xaf\x27\x1c" || ascii(bytes, 257, 5) === "ustar";

// Trust file contents, not extensions; EPUB name check covers files that break the OCF "mimetype first" rule.
// Text needs its extension (any bytes could be text) and must hold no NUL bytes, which binary files do.
export function detectFormat(bytes: Uint8Array, name: string): Format | Convertible | null {
  const lower = name.toLowerCase();
  if (hasPdfHeader(bytes)) return "pdf";
  if (ascii(bytes, 0, 4) === "PK\x03\x04") {
    const ocf = ascii(bytes, 30, 8) === "mimetype" && ascii(bytes, 38, 20) === "application/epub+zip";
    if (ocf || lower.endsWith(".epub")) return "epub";
    if (lower.endsWith(".fb2.zip")) return "fb2";
    return comicExt(lower) ?? null;
  }
  if (isArchive(bytes)) return comicExt(lower) ?? null;
  if (ascii(bytes, 60, 8) === "BOOKMOBI") return /\.azw3?$/.test(lower) ? "azw3" : "mobi";
  const text = bytes.length > 0 && !bytes.subarray(0, 4096).includes(0);
  if (text && lower.endsWith(".txt")) return "txt";
  if (text && /\.(md|markdown)$/.test(lower)) return "md";
  if (text && lower.endsWith(".fb2")) return "fb2";
  if (text && /\.(html?|xhtml)$/.test(lower)) return "html";
  return null;
}
