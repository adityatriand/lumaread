// A title's series and its place in it, for comics and multi-part books named like "Magic Bullets 01 (of 08) (2016)
// (digital)", "One Piece 1188", "Saga #12", "Berserk Vol. 3" or "Name - Chapter 5". Bracketed extras (year, release
// group, "(Digital)") are ignored; the number has to end the title, so "Chapter 0 Kumugi Harvest" is no series.
export interface SeriesInfo { name: string; key: string; number: number; of?: number }

export function seriesOf(title: string): SeriesInfo | undefined {
  const of = /\(of\s*(\d+)\)/i.exec(title)?.[1];
  const clean = title.replace(/\(of\s*\d+\)/gi, " ").replace(/[[(][^\])]*[\])]/g, " ").replace(/_/g, " ").replace(/\s+/g, " ").trim();
  const m = /^(.*?\S)[\s\-–—:,.]*(?:#|no\.?\s*|vol(?:ume)?\.?\s*|v|issue\s*|ch(?:apter)?\.?\s*|part\s*|book\s*)?(\d{1,4}(?:\.\d)?)$/i.exec(clean);
  if (!m) return undefined;
  const name = m[1].replace(/[\s\-–—:,.#]+$/, "").trim();
  if (name.length < 2 || !/\p{L}/u.test(name)) return undefined;
  return { name, key: name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim(), number: Number(m[2]), ...(of && { of: Number(of) }) };
}
