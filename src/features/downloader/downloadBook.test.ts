import { describe, expect, it } from "vitest";
import { fileFromDownload } from "./downloadBook";

function pack(name: string, body: string) {
  const nameBytes = new TextEncoder().encode(name);
  const bodyBytes = new TextEncoder().encode(body);
  const out = new Uint8Array(2 + nameBytes.length + bodyBytes.length);
  new DataView(out.buffer).setUint16(0, nameBytes.length);
  out.set(nameBytes, 2);
  out.set(bodyBytes, 2 + nameBytes.length);
  return out.buffer;
}

describe("fileFromDownload", () => {
  it("splits the file name from the bytes", () => {
    const file = fileFromDownload(pack("Night.epub", "XYZ"));
    expect(file.name).toBe("Night.epub");
    expect(file.size).toBe(3);
  });

  it("rejects a truncated body", () => {
    expect(() => fileFromDownload(new Uint8Array([0, 4]).buffer)).toThrow(/incomplete/);
  });
});
