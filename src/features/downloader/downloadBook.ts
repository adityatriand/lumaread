import { invoke } from "@tauri-apps/api/core";
import type { DocMeta } from "../../lib/db";
import { importFile } from "../library/importFile";

// Rust sends one body: uint16be name length, utf-8 name, then the file. JSON would expand the book into numbers.
export function fileFromDownload(raw: ArrayBuffer | Uint8Array): File {
  const bytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw);
  if (bytes.byteLength < 2) throw new Error("The download was empty.");
  const nameLen = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint16(0);
  if (nameLen === 0 || 2 + nameLen > bytes.byteLength) throw new Error("The download was incomplete.");
  const name = new TextDecoder().decode(bytes.subarray(2, 2 + nameLen));
  const fileBytes = bytes.subarray(2 + nameLen);
  if (!fileBytes.byteLength) throw new Error("That link had no file.");
  const copy = new ArrayBuffer(fileBytes.byteLength);
  new Uint8Array(copy).set(fileBytes);
  return new File([copy], name);
}

export async function downloadBook(url: string, folder?: string): Promise<DocMeta> {
  const buf = await invoke<ArrayBuffer>("download_book", { url, folder });
  return importFile(fileFromDownload(buf));
}
