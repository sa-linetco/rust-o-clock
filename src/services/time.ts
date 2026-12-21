/** Ein Kalendertag in lokaler Zeit als "YYYY-MM-DD". */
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

export function formatDuration(minutes: number): string {
  return `${Math.floor(minutes / 60)}:${pad(minutes % 60)}`;
}
