import type { Absence, Holiday, WorkSchedule } from "../types";
import { addDays, type Day, toDate } from "./time";

export const HOLIDAY = 1;
export const OVERTIME = 3;
export const SICK = 4;
export const OUT_OF_OFFICE = 9;

export const PENDING = 0;
export const APPROVED = 1;
export const DECLINED = 2;

const COLORS: Record<number, string> = {
  [HOLIDAY]: "#14b8a6",
  [OVERTIME]: "#6d5bd0",
  [SICK]: "#e4572e",
  [OUT_OF_OFFICE]: "#38a9e4",
};

export const absenceColor = (type: number) => COLORS[type] ?? "#64748b";

/** Diese Arten bietet das Formular an, alle anderen werden nur angezeigt. */
export const isSupported = (type: number) => type in COLORS;

export interface AbsenceBar {
  absence: Absence;
  /** Erste und letzte sichtbare Spalte */
  first: number;
  last: number;
  lane: number;
}

/** Balken für die sichtbaren Tage. Zurückgezogenes erscheint nicht mehr. */
export function absenceBars(days: Day[], absences: Absence[]): AbsenceBar[] {
  const laneEnds: number[] = [];
  const bars: AbsenceBar[] = [];
  const sorted = [...absences].sort((a, b) => a.date_since.localeCompare(b.date_since));
  for (const absence of sorted) {
    if (absence.status > DECLINED) continue;
    const covered = days.flatMap((day, i) =>
      day >= absence.date_since && day <= absence.date_until ? [i] : [],
    );
    if (!covered.length) continue;
    const [first, last] = [covered[0], covered.at(-1)!];
    const free = laneEnds.findIndex((end) => end < first);
    const lane = free === -1 ? laneEnds.length : free;
    laneEnds[lane] = last;
    bars.push({ absence, first, last, lane });
  }
  return bars;
}

/** Feiertage der sichtbaren Tage, je Tag unter den Abwesenheiten einsortiert */
export function holidayBars(days: Day[], holidays: Holiday[], bars: AbsenceBar[]) {
  return days.flatMap((day, column) => {
    const covering = bars.filter((bar) => bar.first <= column && bar.last >= column);
    const firstLane = Math.max(-1, ...covering.map((bar) => bar.lane)) + 1;
    return holidays
      .filter((holiday) => holiday.evaluated_date === day)
      .map((holiday, i) => ({ holiday, column, lane: firstLane + i }));
  });
}

const WEEKDAYS = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
] as const;

/**
 * Summe der Sollstunden im Zeitraum ohne Feiertage. `null`, wenn es kein Soll je Tag gibt,
 * etwa bei monatlicher Vorgabe.
 */
export function targetHoursBetween(from: Day, to: Day, schedule: WorkSchedule): number | null {
  let sum = 0;
  for (let day = from; day <= to; day = addDays(day, 1)) {
    const target = schedule.target_hours.find(
      (t) => t.date_since <= day && (t.date_until === null || t.date_until >= day),
    );
    if (!target) continue;
    const hours = target[WEEKDAYS[toDate(day).getDay()]];
    if (hours === null) return null;
    const holiday = schedule.holidays.find((h) => h.evaluated_date === day);
    sum += holiday ? (holiday.half_day ? hours / 2 : 0) : hours;
  }
  return sum;
}
