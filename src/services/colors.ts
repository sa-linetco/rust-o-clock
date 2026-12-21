import type { Customer } from "../types";

/** Kundenfarben 1–9 aus Clockodo, angenähert. */
const CLOCKODO_COLORS = [
  "#e4572e",
  "#f2b417",
  "#8bc34a",
  "#14b8a6",
  "#38a9e4",
  "#2f6fdb",
  "#6d5bd0",
  "#c0399f",
  "#f28ab2",
];

const FALLBACK = "#94a3b8";

export function customerColor(customer: Customer | undefined): string {
  return (customer && CLOCKODO_COLORS[customer.color - 1]) ?? FALLBACK;
}
