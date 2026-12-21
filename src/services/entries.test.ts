import { expect, test } from "vitest";
import type { Entry } from "../types";
import { totalMinutes } from "./entries";

const entry = (changes: Partial<Entry> = {}): Entry => ({
  id: 1,
  type: 1,
  customers_id: 10,
  projects_id: 20,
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

test("zählt Pauschalen und laufende Uhren nicht zur Arbeitszeit", () => {
  expect(totalMinutes([entry(), entry({ duration: null }), entry({ type: 2 })])).toBe(90);
});
