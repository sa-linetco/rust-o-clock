import type { Messages } from "../i18n/de";
import type { Entry } from "../types";
import { totalMinutes } from "./entries";
import { formatDuration, formatTime, minutesOfDay } from "./time";

export function durationLabel(entry: Entry, t: Messages): string {
  if (entry.type !== 1) return t.lumpsum;
  return entry.duration === null ? t.running : `${formatDuration(totalMinutes([entry]))} h`;
}

/** Beschriftungen, die Kalenderblock und Detailkarte gemeinsam haben */
export function describeEntry(entry: Entry, t: Messages) {
  const time = (iso: string) => formatTime(minutesOfDay(iso));
  const activity = [entry.customers_name, entry.projects_name].filter(Boolean).join(" / ");
  const times = [entry.time_since, entry.time_until]
    .filter((iso) => iso !== null)
    .map(time)
    .join("–");
  const status =
    entry.billable === 0 ? t.notBillable : entry.billable === 2 ? t.billed : null;
  const tooltip = [
    activity,
    entry.services_name,
    entry.text,
    `${times} (${durationLabel(entry, t)})`,
    status,
  ]
    .filter(Boolean)
    .join("\n");
  return { activity, times, status, tooltip };
}
