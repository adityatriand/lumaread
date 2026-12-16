import { describe, expect, it } from "vitest";
import { imageSize } from "./imageSize";

const bytes = (...parts: (number[] | string)[]) =>
  Uint8Array.from(parts.flatMap((p) => (typeof p === "string" ? [...p].map((c) => c.charCodeAt(0)) : p)));

describe("imageSize", () => {
  it("reads PNG and GIF headers", () => {
    expect(imageSize(bytes([0x89], "PNG\r\n\x1a\n", [0, 0, 0, 13], "IHDR", [0, 0, 8, 0], [0, 0, 6, 0]))).toEqual({ width: 2048, height: 1536 });
    expect(imageSize(bytes("GIF89a", [0x20, 0x03, 0x58, 0x02]))).toEqual({ width: 800, height: 600 });
  });

  it("walks JPEG segments to the frame size", () => {
    const app0 = [0xff, 0xe0, 0x00, 0x04, 0x00, 0x00];
    const sof0 = [0xff, 0xc0, 0x00, 0x11, 0x08, 0x0c, 0x25, 0x08, 0x00, 0, 0, 0];
    expect(imageSize(bytes([0xff, 0xd8], app0, sof0))).toEqual({ width: 2048, height: 3109 });
  });

  it("gives up on anything else", () => {
    expect(imageSize(bytes("hello world, not an image"))).toBeUndefined();
  });
});
