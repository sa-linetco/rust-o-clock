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

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** Relative Helligkeit nach WCAG */
function luminance(hex: string): number {
  const [r, g, b] = channels(hex).map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

/** Schwarz oder Weiß, je nachdem was auf der Farbe besser lesbar ist */
export function textColorOn(hex: string): string {
  return contrast(hex, "#000000") > contrast(hex, "#ffffff") ? "#000000" : "#ffffff";
}

/** Darunter verschwimmt ein Farbbalken mit dem Hintergrund. Alle Vorgaben liegen darüber. */
const MIN_CONTRAST = 1.8;

/** Hellt fast schwarze Farben im Dark Mode auf und dunkelt fast weiße im Light Mode ab. */
export function visibleOn(hex: string, dark: boolean): string {
  const background = dark ? "#0a0a0a" : "#ffffff";
  const target = dark ? 255 : 0;
  let result = hex;
  for (let share = 0.05; contrast(result, background) < MIN_CONTRAST; share += 0.05) {
    const mixed = channels(hex).map((c) => Math.round(c + (target - c) * share));
    result = `#${mixed.map((c) => c.toString(16).padStart(2, "0")).join("")}`;
  }
  return result;
}
