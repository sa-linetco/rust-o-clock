import { expect, test } from "vitest";
import type { Entry } from "../types";
import { recentActivities, suggestTimes, toChanges, toForm, toNewEntry, totalMinutes } from "./entries";

const entry = (changes: Partial<Entry> = {}): Entry => ({
  id: 1,
  type: 1,
  customers_id: 10,
  projects_id: 20,
  subprojects_id: 25,
  services_id: 30,
  billable: 1,
  text: "Text",
  time_since: "2026-12-21T08:00:17Z",
  time_until: "2026-12-21T09:30:42Z",
  duration: 5425,
  customers_name: null,
  projects_name: null,
  services_name: null,
  ...changes,
});

test("schließt an den letzten Eintrag an und endet heute jetzt", () => {
  const entries = [entry()];
  expect(suggestTimes("2026-12-21", entries, new Date("2026-12-21T11:00:00Z"))).toEqual([630, 720]);
  expect(suggestTimes("2026-12-21", entries, new Date("2026-12-22T11:00:00Z"))).toEqual([630, null]);
  expect(suggestTimes("2026-12-21", [], new Date("2026-12-22T11:00:00Z"))).toEqual([540, null]);
});

test("überträgt nur geänderte Felder", () => {
  const original = entry({ billable: 2 });
  expect(toChanges(original, toForm(original))).toEqual({});
  expect(toChanges(original, { ...toForm(original), text: "" })).toEqual({ text: "" });
  expect(toChanges(original, { ...toForm(original), end: 660 })).toEqual({
    time_since: "2026-12-21T08:00:00Z",
    time_until: "2026-12-21T10:00:00Z",
  });
});

test("setzt beim Projektwechsel das Teilprojekt zurück", () => {
  expect(toChanges(entry(), { ...toForm(entry()), projectId: null })).toEqual({
    customers_id: 10,
    projects_id: null,
    subprojects_id: null,
  });
});

test("legt ein Ende vor dem Start auf den Folgetag", () => {
  const created = toNewEntry({ ...toForm(entry()), start: 1380, end: 60 });
  expect(created.time_until).toBe("2026-12-22T00:00:00Z");
});

test("schlägt jede Tätigkeit nur einmal vor, neueste zuerst", () => {
  const entries = [
    entry({ text: "alt", time_since: "2026-12-01T08:00:00Z" }),
    entry({ text: "neu" }),
    entry({ text: "neu", time_since: "2026-12-02T08:00:00Z" }),
    entry({ type: 3, services_id: null }),
  ];
  expect(recentActivities(entries, 5).map((a) => a.text)).toEqual(["neu", "alt"]);
});

test("zählt Pauschalen und laufende Uhren nicht zur Arbeitszeit", () => {
  expect(totalMinutes([entry(), entry({ duration: null }), entry({ type: 2 })])).toBe(90);
});

test("behält beim Kopieren das Teilprojekt nur im selben Projekt", () => {
  const source = entry();
  expect(toNewEntry(toForm(source), source).subprojects_id).toBe(25);
  expect(toNewEntry({ ...toForm(source), projectId: 21 }, source).subprojects_id).toBeUndefined();
  expect(toNewEntry(toForm(source)).subprojects_id).toBeUndefined();
});

test("übernimmt die Abrechenbarkeit nur beim Projektwechsel", () => {
  const moved = (source: Entry) =>
    toChanges(source, { ...toForm(source), projectId: 21 }, false).billable;
  expect(moved(entry({ billable: 1 }))).toBe(0);
  expect(moved(entry({ billable: 2 }))).toBeUndefined();
  expect(toChanges(entry(), { ...toForm(entry()), text: "neu" }, false)).toEqual({ text: "neu" });
});
