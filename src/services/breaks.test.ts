import { expect, test } from "vitest";
import type { DayBalance, WorkDay } from "../types";
import { deductedBreak, workMinutes } from "./breaks";

const report = (fields: Partial<DayBalance>): DayBalance => ({
  date: "2026-12-22",
  diff: 0,
  hours: null,
  absent: false,
  ...fields,
});
const work = (...intervals: [string, string | null][]): WorkDay => ({
  date: "2026-12-22",
  offset: 0,
  intervals: intervals.map(([since, until]) => ({
    time_since: `2026-12-22T${since}:00Z`,
    time_until: until && `2026-12-22T${until}:00Z`,
  })),
});

test("adds up the work time of a day", () => {
  expect(workMinutes(work(["07:00", "14:00"], ["14:15", "17:00"]))).toBe(585);
  expect(workMinutes(undefined)).toBe(0);
  expect(workMinutes(work(["07:00", null]))).toBeNull();
});

test("tells the deducted break from work time and credited time", () => {
  // As on the trial account: 7 hours without a break are credited as 6:30.
  expect(
    deductedBreak(report({ hours: 23400 }), work(["07:00", "14:00"])),
  ).toBe(30);
  expect(deductedBreak(report({ hours: 9900 }), work(["14:15", "17:00"]))).toBe(
    0,
  );
  expect(deductedBreak(report({}), undefined)).toBe(0);
});

test("does not guess the break where it cannot be told", () => {
  const sevenHours = work(["07:00", "14:00"]);
  expect(deductedBreak(undefined, sevenHours)).toBeNull();
  expect(deductedBreak(report({ diff: null }), sevenHours)).toBeNull();
  expect(
    deductedBreak(report({ hours: 37800, absent: true }), sevenHours),
  ).toBeNull();
  expect(
    deductedBreak(report({ hours: 23400 }), work(["07:00", null])),
  ).toBeNull();
});
