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
  text: "Description",
  time_since: "2026-12-21T08:00:17Z",
  time_until: "2026-12-21T09:30:42Z",
  duration: 5425,
  customers_name: null,
  projects_name: null,
  services_name: null,
  ...changes,
});

test("starts after the last entry and, today, ends now", () => {
  const entries = [entry()];
  expect(suggestTimes("2026-12-21", entries, new Date("2026-12-21T11:00:00Z"))).toEqual([630, 720]);
  expect(suggestTimes("2026-12-21", entries, new Date("2026-12-22T11:00:00Z"))).toEqual([630, null]);
  expect(suggestTimes("2026-12-21", [], new Date("2026-12-22T11:00:00Z"))).toEqual([540, null]);
});

test("sends only changed fields", () => {
  const original = entry({ billable: 2 });
  expect(toChanges(original, toForm(original))).toEqual({});
  expect(toChanges(original, { ...toForm(original), text: "" })).toEqual({ text: "" });
  expect(toChanges(original, { ...toForm(original), end: 660 })).toEqual({
    time_since: "2026-12-21T08:00:00Z",
    time_until: "2026-12-21T10:00:00Z",
  });
});

test("resets the subproject when the project changes", () => {
  expect(toChanges(entry(), { ...toForm(entry()), projectId: null })).toEqual({
    customers_id: 10,
    projects_id: null,
    subprojects_id: null,
  });
});

test("puts an end before the start on the next day", () => {
  const created = toNewEntry({ ...toForm(entry()), start: 1380, end: 60 });
  expect(created.time_until).toBe("2026-12-22T00:00:00Z");
});

test("suggests each activity once, newest first", () => {
  const entries = [
    entry({ text: "old", time_since: "2026-12-01T08:00:00Z" }),
    entry({ text: "new" }),
    entry({ text: "new", time_since: "2026-12-02T08:00:00Z" }),
    entry({ type: 3, services_id: null }),
  ];
  expect(recentActivities(entries, 5).map((a) => a.text)).toEqual(["new", "old"]);
});

test("does not count lump sums and running clocks as working time", () => {
  expect(totalMinutes([entry(), entry({ duration: null }), entry({ type: 2 })])).toBe(90);
});

test("keeps the subproject when copying only within the same project", () => {
  const source = entry();
  expect(toNewEntry(toForm(source), source).subprojects_id).toBe(25);
  expect(toNewEntry({ ...toForm(source), projectId: 21 }, source).subprojects_id).toBeUndefined();
  expect(toNewEntry(toForm(source)).subprojects_id).toBeUndefined();
});

test("applies billability only when the project changes", () => {
  const moved = (source: Entry) =>
    toChanges(source, { ...toForm(source), projectId: 21 }, false).billable;
  expect(moved(entry({ billable: 1 }))).toBe(0);
  expect(moved(entry({ billable: 2 }))).toBeUndefined();
  expect(toChanges(entry(), { ...toForm(entry()), text: "new" }, false)).toEqual({ text: "new" });
});
