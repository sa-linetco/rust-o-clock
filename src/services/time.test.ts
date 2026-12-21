import { describe, expect, test } from "vitest";
import { addDays, formatDuration, formatTime, toUtc, weekOf } from "./time";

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
