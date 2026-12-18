import { describe, expect, it } from "vitest";
import type { Session } from "../../lib/db";
import { recapOf, recapPeriods } from "./recap";

const s = (day: string, minutes: number, docId = "a", endPercent = 0.5): Session =>
  ({ id: `${day}-${docId}-${minutes}`, docId, day, startedAt: 0, endedAt: 0, activeMs: minutes * 60_000, pages: minutes, startPercent: 0, endPercent }) as Session;

describe("reading recap", () => {
  const sessions = [
    s("2026-10-30", 20, "a", 0.99), // finished before December
    s("2026-12-01", 30, "a", 0.99), // a re-read: not finished again
    s("2026-12-02", 10, "b"),
    s("2026-12-03", 0.5, "b"), // too short for a read day
    s("2026-12-04", 15, "b", 1),
    s("2026-12-05", 20, "c"),
  ];

  it("lists the periods that have reading, newest first", () => {
    expect(recapPeriods(sessions, "month")).toEqual(["2026-12", "2026-10"]);
    expect(recapPeriods(sessions, "year")).toEqual(["2026"]);
  });

  it("totals a month, with its streak, finished books and most read book", () => {
    const r = recapOf(sessions, "2026-12", "2026-12-31");
    expect(r).toMatchObject({ ms: 75.5 * 60_000, daysRead: 4, longestStreak: 2, books: 3, finished: ["b"], top: { docId: "a", ms: 30 * 60_000 } });
    expect(r.chart).toHaveLength(31);
  });

  it("charts a year by month, and stops the current period at today", () => {
    const year = recapOf(sessions, "2026", "2026-12-31");
    expect(year.chart).toHaveLength(12);
    expect(year.chart[9]).toBe(20 * 60_000);
    expect(year.finished.sort()).toEqual(["a", "b"]);
    expect(recapOf(sessions, "2026-12", "2026-12-03").chart).toHaveLength(3);
  });
});
