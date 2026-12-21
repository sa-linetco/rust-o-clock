import { expect, test } from "vitest";
import { isHidden, setVisible } from "./visibility";

const ref = (customer_id: number, project_id: number | null) => ({
  customer_id,
  customer: "K",
  project_id,
  project: null,
});

test("blendet Kombinationen einzeln und ohne Dubletten aus und wieder ein", () => {
  let hidden = setVisible([], [ref(1, null), ref(1, 5)], false);
  hidden = setVisible(hidden, [ref(1, 5), ref(2, 7)], false);
  expect(hidden).toHaveLength(3);
  hidden = setVisible(hidden, [ref(1, 5)], true);
  expect(isHidden(hidden, 1, 5)).toBe(false);
  expect(isHidden(hidden, 1, null)).toBe(true);
  expect(isHidden(hidden, 2, 7)).toBe(true);
});
