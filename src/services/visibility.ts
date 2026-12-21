import type { ActivityRef } from "../types";

const same = (a: ActivityRef, customerId: number, projectId: number | null) =>
  a.customer_id === customerId && a.project_id === projectId;

export function isHidden(
  hidden: ActivityRef[],
  customerId: number,
  projectId: number | null,
): boolean {
  return hidden.some((ref) => same(ref, customerId, projectId));
}

export function setVisible(
  hidden: ActivityRef[],
  refs: ActivityRef[],
  visible: boolean,
): ActivityRef[] {
  const others = hidden.filter(
    (h) => !refs.some((ref) => same(ref, h.customer_id, h.project_id)),
  );
  return visible ? others : [...others, ...refs];
}
