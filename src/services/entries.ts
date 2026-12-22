import type { Entry, EntryChanges, NewEntry } from "../types";
import { type Day, minutesOfDay, toDay, toUtc } from "./time";

/** Form input. An end before the start is on the next day. */
export interface EntryForm {
  customerId: number | null;
  projectId: number | null;
  serviceId: number | null;
  text: string;
  day: Day;
  start: number;
  end: number;
}

export interface Activity {
  customerId: number;
  projectId: number | null;
  serviceId: number;
  text: string;
}

const DEFAULT_START = 9 * 60;

export const entryDay = (entry: Entry): Day => toDay(new Date(entry.time_since));

/** Only finished time entries, so no running clock and no lump sums. */
export const isEditable = (entry: Entry): boolean => entry.type === 1 && entry.time_until !== null;

export const byStart = (a: Entry, b: Entry) => a.time_since.localeCompare(b.time_since);

export const totalMinutes = (entries: Entry[]): number =>
  Math.round(entries.reduce((sum, e) => sum + (e.type === 1 ? (e.duration ?? 0) : 0), 0) / 60);

export const spanMinutes = (start: number, end: number): number =>
  end >= start ? end - start : end + 1440 - start;

/** New entries start where the day's last one ends and, today, end at the current time. */
export function suggestTimes(day: Day, dayEntries: Entry[], now: Date): [number, number | null] {
  const ends = dayEntries
    .filter((e) => isEditable(e) && toDay(new Date(e.time_until!)) === day)
    .map((e) => minutesOfDay(e.time_until!));
  const start = ends.length ? Math.max(...ends) : DEFAULT_START;
  const current = now.getHours() * 60 + now.getMinutes();
  return [start, toDay(now) === day && current > start ? current : null];
}

export function toForm(entry: Entry): EntryForm {
  return {
    customerId: entry.customers_id,
    projectId: entry.projects_id,
    serviceId: entry.services_id,
    text: entry.text ?? "",
    day: entryDay(entry),
    start: minutesOfDay(entry.time_since),
    end: minutesOfDay(entry.time_until!),
  };
}

/** A copy of `source` keeps the subproject as long as the project stays the same. */
export function toNewEntry(form: EntryForm, source?: Entry): NewEntry {
  const sameProject =
    source?.customers_id === form.customerId && source.projects_id === form.projectId;
  return {
    customers_id: form.customerId!,
    projects_id: form.projectId,
    ...(sameProject && { subprojects_id: source.subprojects_id }),
    services_id: form.serviceId!,
    text: form.text.trim(),
    time_since: toUtc(form.day, form.start),
    time_until: toUtc(form.day, form.end < form.start ? form.end + 1440 : form.end),
  };
}

/**
 * Only fields that actually changed. This keeps seconds of clocked times, the "billed"
 * status and subprojects, as long as nobody touches them.
 */
export function toChanges(
  entry: Entry,
  form: EntryForm,
  /** Vorgabe des neuen Projekts, Abgerechnetes bleibt abgerechnet */
  billableDefault?: boolean,
): EntryChanges {
  const before = toForm(entry);
  const after = toNewEntry(form);
  const changes: EntryChanges = {};
  if (form.customerId !== before.customerId || form.projectId !== before.projectId) {
    changes.customers_id = after.customers_id;
    changes.projects_id = after.projects_id;
    changes.subprojects_id = null;
    if (billableDefault !== undefined && entry.billable !== 2)
      changes.billable = billableDefault ? 1 : 0;
  }
  if (form.serviceId !== before.serviceId) changes.services_id = after.services_id;
  if (after.text !== before.text.trim()) changes.text = after.text;
  if (form.day !== before.day || form.start !== before.start || form.end !== before.end) {
    changes.time_since = after.time_since;
    changes.time_until = after.time_until;
  }
  return changes;
}

/** Recently used activities without duplicates, newest first. */
export function recentActivities(entries: Entry[], limit: number): Activity[] {
  const seen = new Map<string, Activity>();
  for (const e of [...entries].sort(byStart).reverse()) {
    if (e.type !== 1 || e.services_id === null) continue;
    const activity: Activity = {
      customerId: e.customers_id,
      projectId: e.projects_id,
      serviceId: e.services_id,
      text: e.text ?? "",
    };
    const key = JSON.stringify([e.customers_id, e.projects_id, e.services_id, activity.text]);
    if (!seen.has(key)) seen.set(key, activity);
    if (seen.size === limit) break;
  }
  return [...seen.values()];
}
