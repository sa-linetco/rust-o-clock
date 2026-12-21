import { expect, test } from "vitest";
import type { Absence, WorkSchedule } from "../types";
import { absenceBars, holidayBars, targetHoursBetween } from "./absences";
import { weekOf } from "./time";

const absence = (date_since: string, date_until: string, status = 1) =>
  ({ type: 1, date_since, date_until, status }) as Absence;

const workdays = weekOf("2026-12-21", true).slice(0, 5);

test("zeigt Abwesenheiten nur an sichtbaren Tagen", () => {
  const bars = absenceBars(workdays, [
    absence("2026-12-17", "2026-12-21"),
    absence("2026-12-22", "2026-12-28"),
    absence("2026-12-26", "2026-12-27"),
    absence("2026-12-23", "2026-12-23", 4),
  ]);
  expect(bars.map((b) => [b.first, b.last, b.lane])).toEqual([
    [0, 0, 0],
    [1, 4, 0],
  ]);
});

test("stapelt eine abgelehnte neben einer neuen Abwesenheit", () => {
  const bars = absenceBars(workdays, [
    absence("2026-12-22", "2026-12-23", 2),
    absence("2026-12-23", "2026-12-24", 0),
  ]);
  expect(bars.map((b) => b.lane)).toEqual([0, 1]);
});

const week = { monday: 8, tuesday: 8, wednesday: 8, thursday: 8, friday: 6, saturday: 0, sunday: 0 };
const schedule: WorkSchedule = {
  target_hours: [
    { ...week, date_since: "2026-01-01", date_until: "2026-12-31" },
    { ...week, monday: 4, date_since: "2027-01-01", date_until: null },
  ],
  holidays: [
    { evaluated_date: "2026-12-25", name: "1. Weihnachtstag", half_day: false },
    { evaluated_date: "2026-12-24", name: "Heiligabend", half_day: true },
  ],
};

test.each([
  ["ein Tag", "2026-12-21", "2026-12-21", 8],
  ["zwei Tage", "2026-12-21", "2026-12-22", 16],
  ["Feiertage und Wochenende", "2026-12-23", "2026-12-28", 8 + 4 + 0 + 8],
  ["Wechsel der Sollstunden", "2026-12-31", "2027-01-04", 8 + 6 + 4],
])("rechnet Sollstunden zusammen: %s", (_, from, to, hours) =>
  expect(targetHoursBetween(from, to, schedule)).toBe(hours),
);

test("kennt bei monatlichem Soll keine Stunden je Tag", () => {
  const monthly = { target_hours: [{ date_since: "2026-01-01", date_until: null }], holidays: [] };
  const withoutDays = JSON.parse(JSON.stringify(monthly));
  for (const day of Object.keys(week)) withoutDays.target_hours[0][day] = null;
  expect(targetHoursBetween("2026-12-21", "2026-12-21", withoutDays)).toBeNull();
});

test("zeigt Feiertage unter einer Abwesenheit am selben Tag", () => {
  const bars = absenceBars(workdays, [absence("2026-12-24", "2026-12-24")]);
  const holidays = holidayBars(workdays, schedule.holidays, bars);
  expect(holidays.map((h) => [h.holiday.name, h.column, h.lane])).toEqual([
    ["Heiligabend", 3, 1],
    ["1. Weihnachtstag", 4, 0],
  ]);
});
