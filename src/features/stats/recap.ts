import type { Session } from "../../lib/db";
import { MIN_DAY_MS, dayKey, daysBetween } from "./stats";

// A month's or year's reading at a glance, for the recap card in Stats
export interface Recap {
  period: string; // "2026-12" or "2026"
  label: string; // "December 2026" or "2026"
  ms: number;
  pages: number;
  daysRead: number; // days with at least MIN_DAY_MS, the streak bar
  longestStreak: number;
  books: number; // books read in the period
  finished: string[]; // docIds whose end was first reached in the period
  top?: { docId: string; ms: number }; // most read book
  chart: number[]; // time per day (month) or per month (year)
}

// Periods with any reading, newest first
export function recapPeriods(sessions: Session[], kind: "month" | "year"): string[] {
  return [...new Set(sessions.map((s) => s.day.slice(0, kind === "month" ? 7 : 4)))].sort().reverse();
}

export function periodLabel(period: string): string {
  if (period.length === 4) return period;
  const [y, m] = period.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" });
}

const FINISHED = 0.99; // the library's "finished" mark

export function recapOf(sessions: Session[], period: string, today = dayKey(Date.now())): Recap {
  const year = period.length === 4;
  const [y, m] = period.split("-").map(Number);
  const first = year ? `${period}-01-01` : `${period}-01`;
  const end = year ? `${period}-12-31` : dayKey(new Date(y, m, 0, 12).getTime()); // day 0 of next month = last day
  const last = end < today ? end : today; // the current period runs up to today
  const days = daysBetween(first, last);
  const inPeriod = sessions.filter((s) => s.day >= first && s.day <= last);

  const perDay = new Map<string, number>();
  const perBook = new Map<string, number>();
  for (const s of inPeriod) {
    perDay.set(s.day, (perDay.get(s.day) ?? 0) + s.activeMs);
    perBook.set(s.docId, (perBook.get(s.docId) ?? 0) + s.activeMs);
  }
  const read = days.map((d) => (perDay.get(d) ?? 0) >= MIN_DAY_MS);
  let longestStreak = 0;
  read.reduce((run, r) => ((run = r ? run + 1 : 0), (longestStreak = Math.max(longestStreak, run)), run), 0);

  // Finished here: the end reached in this period, and not in any earlier one (a re-read doesn't count twice)
  const doneBefore = new Set(sessions.filter((s) => s.day < first && s.endPercent >= FINISHED).map((s) => s.docId));
  const finished = [...new Set(inPeriod.filter((s) => s.endPercent >= FINISHED && !doneBefore.has(s.docId)).map((s) => s.docId))];

  const top = [...perBook].sort((a, b) => b[1] - a[1])[0];
  const chart = year
    ? Array.from({ length: 12 }, (_, i) => days.filter((d) => Number(d.slice(5, 7)) === i + 1).reduce((sum, d) => sum + (perDay.get(d) ?? 0), 0))
    : days.map((d) => perDay.get(d) ?? 0);

  return {
    period,
    label: periodLabel(period),
    ms: inPeriod.reduce((sum, s) => sum + s.activeMs, 0),
    pages: inPeriod.reduce((sum, s) => sum + s.pages, 0),
    daysRead: read.filter(Boolean).length,
    longestStreak,
    books: perBook.size,
    finished,
    top: top && { docId: top[0], ms: top[1] },
    chart,
  };
}
