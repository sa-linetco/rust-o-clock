import { describe, expect, test } from "vitest";
import {
  addDays,
  formatDuration,
  formatTime,
  parseDate,
  parseDuration,
  parseTime,
  toUtc,
  weekOf,
} from "./time";

test.each([
  ["9", 540],
  ["930", 570],
  ["0930", 570],
  ["9:30", 570],
  ["23.59", 1439],
  ["24:00", null],
  ["9:60", null],
  ["abc", null],
])("parseTime(%s)", (input, expected) => expect(parseTime(input)).toBe(expected));

test.each([
  ["1:30", 90],
  ["1,5", 90],
  ["2", 120],
  [",25", 15],
  ["45m", 45],
  ["0", null],
  ["x", null],
])("parseDuration(%s)", (input, expected) => expect(parseDuration(input)).toBe(expected));

test.each([
  ["20.12.2026", "2026-12-20"],
  ["1.2.27", "2027-02-01"],
  ["20.12.", "2026-12-20"],
  ["2026-12-20", "2026-12-20"],
  ["31.2.2026", null],
])("parseDate(%s)", (input, expected) => expect(parseDate(input, 2026)).toBe(expected));

describe("Wochen", () => {
  test("beginnen je nach Konto am Montag oder Sonntag", () => {
    expect(weekOf("2026-12-20", true)[0]).toBe("2026-12-14");
    expect(weekOf("2026-12-20", false)[0]).toBe("2026-12-20");
  });

  test("überspringen bei der Zeitumstellung keinen Tag", () => {
    expect(addDays("2026-03-28", 2)).toBe("2026-03-30");
    expect(new Set(weekOf("2026-10-25", true)).size).toBe(7);
  });
});

test("rechnet lokale Zeit mit Sommerzeit nach UTC um", () => {
  expect(toUtc("2026-12-20", 540)).toBe("2026-12-20T08:00:00Z");
  expect(toUtc("2026-07-20", 540)).toBe("2026-07-20T07:00:00Z");
});

test("formatiert über Mitternacht", () => {
  expect(formatTime(1500)).toBe("01:00");
  expect(formatDuration(605)).toBe("10:05");
});
