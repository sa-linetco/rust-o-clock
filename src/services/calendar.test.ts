import { expect, test } from "vitest";
import type { Entry } from "../types";
import { blocksOf, dragged, hourRange, visibleDays } from "./calendar";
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

test("verschiebt mit gleicher Dauer im Raster und auf andere Tage", () => {
  const origin = { day: DAY, start: 547, end: 607 };
  const move = (day: string, minutes: number) =>
    dragged("move", origin, 560, day, minutes, [360, 960]);
  expect(move("2026-12-22", 563)).toEqual({ day: "2026-12-22", start: 547, end: 607 });
  expect(move(DAY, 620)).toEqual({ day: DAY, start: 600, end: 660 });
  expect(move(DAY, 2000)).toEqual({ day: DAY, start: 900, end: 960 });
});

test("verlängert und verkürzt an den Kanten bis auf mindestens 15 Minuten", () => {
  const origin = { day: DAY, start: 540, end: 600 };
  const drag = (kind: "start" | "end", from: number, to: number) => {
    const { start, end } = dragged(kind, origin, from, DAY, to, [360, 960]);
    return [start, end];
  };
  expect(drag("end", 599, 645)).toEqual([540, 645]);
  expect(drag("end", 599, 400)).toEqual([540, 555]);
  expect(drag("start", 541, 511)).toEqual([510, 600]);
  expect(drag("start", 541, 900)).toEqual([585, 600]);
});

test("zieht einen neuen Zeitraum in beide Richtungen auf", () => {
  const origin = { day: DAY, start: 600, end: 615 };
  const drag = (to: number) => {
    const { start, end } = dragged("create", origin, 605, DAY, to, [360, 960]);
    return [start, end];
  };
  expect(drag(606)).toEqual([600, 615]);
  expect(drag(685)).toEqual([600, 690]);
  expect(drag(550)).toEqual([540, 615]);
});
