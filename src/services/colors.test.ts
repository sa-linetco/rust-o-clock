import { expect, test } from "vitest";
import {
  findRule,
  normalizeHex,
  PRESETS,
  textColorOn,
  visibleOn,
  withoutRule,
  withRule,
} from "./colors";

const rule = (project_id: number | null, color: string) => ({
  customer_id: 1,
  customer: "K",
  project_id,
  project: null,
  color,
});

test("unterscheidet Projekte desselben Kunden", () => {
  let rules = withRule([], rule(5, "#111111"));
  rules = withRule(rules, rule(null, "#222222"));
  rules = withRule(rules, rule(5, "#333333"));
  expect(rules).toHaveLength(2);
  expect(findRule(rules, 1, 5)?.color).toBe("#333333");
  expect(findRule(rules, 1, null)?.color).toBe("#222222");
  expect(findRule(withoutRule(rules, 1, 5), 1, 5)).toBeUndefined();
});

test("prüft Farbeingaben", () => {
  expect(normalizeHex("ABC")).toBe("#aabbcc");
  expect(normalizeHex(" #A1b2C3 ")).toBe("#a1b2c3");
  expect(normalizeHex("rot")).toBeNull();
});

test("wählt lesbare Schrift auf hellen und dunklen Farben", () => {
  expect(textColorOn("#f2b417")).toBe("#000000");
  expect(textColorOn("#123456")).toBe("#ffffff");
});

test("passt nur Farben an, die sonst im Hintergrund verschwinden", () => {
  for (const preset of PRESETS) {
    expect(visibleOn(preset, true)).toBe(preset);
    expect(visibleOn(preset, false)).toBe(preset);
  }
  expect(visibleOn("#000000", true)).not.toBe("#000000");
  expect(visibleOn("#000000", false)).toBe("#000000");
  expect(visibleOn("#ffffff", false)).not.toBe("#ffffff");
  expect(visibleOn("#ffffff", true)).toBe("#ffffff");
});
