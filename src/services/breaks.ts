import type { DayBalance, WorkDay } from "../types";

/** Clockodo's work time of a day in minutes, `null` while a clock is running */
export function workMinutes(day: WorkDay | undefined): number | null {
  if (!day) return 0;
  if (day.intervals.some((i) => i.time_until === null)) return null;
  const ms = day.intervals.reduce(
    (sum, i) => sum + (Date.parse(i.time_until!) - Date.parse(i.time_since)),
    day.offset * 1000,
  );
  return Math.round(ms / 60_000);
}

/**
 * Break that Clockodo deducted automatically, in minutes: work time minus credited time.
 * `null` if it cannot be told: for days after today, while a clock is running, and on days
 * with an absence, whose credit is part of the credited time.
 */
export function deductedBreak(
  report: DayBalance | undefined,
  work: WorkDay | undefined,
): number | null {
  if (!report || report.diff === null || report.absent) return null;
  const worked = workMinutes(work);
  if (worked === null) return null;
  return Math.max(0, worked - Math.round((report.hours ?? 0) / 60));
}
