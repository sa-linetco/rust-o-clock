/** A calendar day in local time as "YYYY-MM-DD". */
export type Day = string;

const pad = (n: number) => String(n).padStart(2, "0");

export function toDay(date: Date): Day {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function toDate(day: Day, minutes = 0): Date {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d, 0, minutes);
}

export function addDays(day: Day, count: number): Day {
  const date = toDate(day);
  date.setDate(date.getDate() + count);
  return toDay(date);
}

export function weekOf(day: Day, startsMonday: boolean): Day[] {
  const weekday = toDate(day).getDay();
  const offset = startsMonday ? (weekday + 6) % 7 : weekday;
  return Array.from({ length: 7 }, (_, i) => addDays(day, i - offset));
}

/** Clockodo erwartet UTC ohne Millisekunden. */
export function toUtc(day: Day, minutes = 0): string {
  return toDate(day, minutes).toISOString().replace(/\.\d+Z$/, "Z");
}

export function minutesOfDay(iso: string): number {
  const date = new Date(iso);
  return date.getHours() * 60 + date.getMinutes();
}

export function formatTime(minutes: number): string {
  const m = ((minutes % 1440) + 1440) % 1440;
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
}

/** Understands "9", "930", "0930", "9:30" and "9.30". */
export function parseTime(input: string): number | null {
  const match = /^(\d{1,2})(?:[:.]?(\d{2}))?$/.exec(input.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2] ?? 0);
  return hours < 24 && minutes < 60 ? hours * 60 + minutes : null;
}

/** Plus or minus hours, e.g. "+15m", "-1:30h" or "±0" */
export function formatBalance(minutes: number): string {
  if (minutes === 0) return "±0";
  const sign = minutes > 0 ? "+" : "-";
  const amount = Math.abs(minutes);
  return amount < 60 ? `${sign}${amount}m` : `${sign}${formatDuration(amount)}h`;
}

export function formatDuration(minutes: number): string {
  return `${Math.floor(minutes / 60)}:${pad(minutes % 60)}`;
}

/** Understands "1:30", "1,5", "2" (hours) and "45m". */
export function parseDuration(input: string): number | null {
  const text = input.trim().toLowerCase();
  let match = /^(\d{1,2}):([0-5]\d)$/.exec(text);
  let minutes: number;
  if (match) minutes = Number(match[1]) * 60 + Number(match[2]);
  else if ((match = /^(\d+)\s*m(?:in)?$/.exec(text))) minutes = Number(match[1]);
  else if ((match = /^(\d*[.,]?\d+)\s*h?$/.exec(text)))
    minutes = Math.round(Number(match[1].replace(",", ".")) * 60);
  else return null;
  return minutes > 0 && minutes < 1440 ? minutes : null;
}

export function formatDate(day: Day): string {
  const [y, m, d] = day.split("-");
  return `${d}.${m}.${y}`;
}

/** Understands "20.12.2026", "20.12.26", "20.12." and "2026-12-20". */
export function parseDate(input: string, currentYear: number): Day | null {
  const text = input.trim();
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
  const local = /^(\d{1,2})[./](\d{1,2})(?:[./](\d{2}|\d{4})?)?$/.exec(text);
  let parts: [number, number, number];
  if (iso) parts = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  else if (local) {
    const year = local[3] ? Number(local[3]) : currentYear;
    parts = [year < 100 ? 2000 + year : year, Number(local[2]), Number(local[1])];
  } else return null;
  const date = new Date(parts[0], parts[1] - 1, parts[2]);
  return date.getMonth() === parts[1] - 1 && date.getDate() === parts[2] ? toDay(date) : null;
}
