import type { ColorRule, Customer } from "../types";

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

export const PRESETS = [...CLOCKODO_COLORS, "#8d5a3b", "#64748b", "#166534"];

const FALLBACK = "#94a3b8";

export function customerColor(customer: Customer | undefined): string {
  return (customer && CLOCKODO_COLORS[customer.color - 1]) ?? FALLBACK;
}

const matches = (rule: ColorRule, customerId: number, projectId: number | null) =>
  rule.customer_id === customerId && rule.project_id === projectId;

export function findRule(
  rules: ColorRule[],
  customerId: number,
  projectId: number | null,
): ColorRule | undefined {
  return rules.find((rule) => matches(rule, customerId, projectId));
}

export function withRule(rules: ColorRule[], rule: ColorRule): ColorRule[] {
  return [...withoutRule(rules, rule.customer_id, rule.project_id), rule];
}

export function withoutRule(
  rules: ColorRule[],
  customerId: number,
  projectId: number | null,
): ColorRule[] {
  return rules.filter((rule) => !matches(rule, customerId, projectId));
}

/** Gibt "#rrggbb" zurück oder null, wenn die Eingabe keine Farbe ist. */
export function normalizeHex(input: string): string | null {
  const hex = input.trim().replace(/^#/, "").toLowerCase();
  if (/^[0-9a-f]{6}$/.test(hex)) return `#${hex}`;
  if (/^[0-9a-f]{3}$/.test(hex)) return `#${[...hex].map((c) => c + c).join("")}`;
  return null;
}

/** Schwarz oder Weiß, je nachdem was auf der Farbe besser lesbar ist (Kontrast nach WCAG) */
export function textColorOn(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const value = parseInt(hex.slice(i, i + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return (luminance + 0.05) / 0.05 > 1.05 / (luminance + 0.05) ? "#000000" : "#ffffff";
}
