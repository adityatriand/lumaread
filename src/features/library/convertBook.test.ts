import { describe, expect, it } from "vitest";
import { readZip, writeZip } from "../../lib/zip";
import { comicArchiveToEpub } from "./convertBook";

const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);

describe("comicArchiveToEpub", () => {
  it("reads a pack of comics issue by issue", async () => {
    const issue = (n: number) => writeZip([{ name: `${n}-01.png`, data: png }, { name: `${n}-02.png`, data: png }]);
    const pack = writeZip([
      { name: "Issue 10.cbz", data: issue(10) },
      { name: "Issue 2.cbz", data: issue(2) },
      { name: "readme.txt", data: new TextEncoder().encode("hi") },
    ]);
    const epub = readZip((await comicArchiveToEpub(pack, "Pack")) as Uint8Array<ArrayBuffer>);
    const nav = new TextDecoder().decode(await epub.find((e) => e.name === "OEBPS/nav.xhtml")!.read());
    expect(epub.filter((e) => e.name.startsWith("OEBPS/img/"))).toHaveLength(4);
    expect(nav.match(/Page \d+/g)).toEqual(["Page 1", "Page 2", "Page 3", "Page 4"]);
  });
});
