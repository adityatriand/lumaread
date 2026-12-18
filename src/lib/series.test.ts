import { describe, expect, it } from "vitest";
import { seriesOf } from "./series";

describe("seriesOf", () => {
  it("finds the series and number in common comic and book names", () => {
    expect(seriesOf("Doctor Strange-The Punisher - Magic Bullets 01 (of 08) (2016, Infinite Comic) (digital) (Minutemen-Faessla)")).toEqual({
      name: "Doctor Strange-The Punisher - Magic Bullets",
      key: "doctor strange the punisher magic bullets",
      number: 1,
      of: 8,
    });
    expect(seriesOf("One Piece 1188 (Digital)")).toMatchObject({ name: "One Piece", number: 1188 });
    expect(seriesOf("Saga #12")).toMatchObject({ name: "Saga", number: 12 });
    expect(seriesOf("Berserk Vol. 3")).toMatchObject({ name: "Berserk", number: 3 });
    expect(seriesOf("Spy x Family v02")).toMatchObject({ name: "Spy x Family", number: 2 });
    expect(seriesOf("Solo Leveling - Chapter 110")).toMatchObject({ name: "Solo Leveling", number: 110 });
    expect(seriesOf("Kiev 2")).toMatchObject({ name: "Kiev", number: 2 });
  });

  it("puts the same series under the same key, whatever the punctuation", () => {
    expect(seriesOf("One Piece 1187")?.key).toBe(seriesOf("one-piece_1188")?.key);
  });

  it("leaves titles without a closing number alone", () => {
    expect(seriesOf("Chapter 0 Kumugi Harvest")).toBeUndefined();
    expect(seriesOf("Salvation of a Saint")).toBeUndefined();
    expect(seriesOf("1984")).toBeUndefined();
  });
});
