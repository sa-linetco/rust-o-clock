import { expect, test } from "vitest";
import type { Entry } from "../types";
import { blocksOf, hourRange, visibleDays } from "./calendar";
import { toUtc, weekOf } from "./time";

const DAY = "2026-12-21";
const now = new Date(toUtc(DAY, 12 * 60));

const entry = (start: number, end: number | null, type = 1) =>
  ({
    type,
    time_since: toUtc(DAY, start * 60),
    time_until: end === null ? null : toUtc(DAY, end * 60),
  }) as Entry;

const shape = (entries: Entry[], day = DAY) =>
  blocksOf(day, entries, now).map((b) => [b.start / 60, b.end / 60, b.lane, b.lanes]);

test("teilt nur überschneidende Einträge auf Spuren auf", () => {
  expect(shape([entry(8, 10), entry(9, 11), entry(10, 12), entry(12, 13)])).toEqual([
    [8, 10, 0, 2],
    [9, 11, 1, 2],
    [10, 12, 0, 2],
    [12, 13, 0, 1],
  ]);
});

test("zeigt Einträge über Mitternacht an beiden Tagen", () => {
  expect(shape([entry(22, 26)])).toEqual([[22, 24, 0, 1]]);
  expect(shape([entry(22, 26)], "2026-12-22")).toEqual([[0, 2, 0, 1]]);
  expect(shape([entry(22, 24)], "2026-12-22")).toEqual([]);
});

test("lässt eine laufende Uhr bis jetzt reichen und Pauschalen aus", () => {
  expect(shape([entry(11, null), entry(9, null, 3)])).toEqual([[11, 12, 0, 1]]);
});

test("blendet Wochenendtage ohne Buchung aus", () => {
  const week = weekOf(DAY, true);
  expect(visibleDays(week, false, () => false)).toEqual(week.slice(0, 5));
  expect(visibleDays(week, true, () => false)).toEqual(week);
  const sunday = week[6];
  expect(visibleDays(week, false, (day) => day === sunday)).toEqual([...week.slice(0, 5), sunday]);
});

test("erweitert den Zeitraum um Buchungen außerhalb", () => {
  expect(hourRange([], 6, 16)).toEqual([6, 16]);
  const blocks = blocksOf(DAY, [entry(5.5, 7), entry(17, 18.25)], now);
  expect(hourRange(blocks, 6, 16)).toEqual([5, 19]);
});
