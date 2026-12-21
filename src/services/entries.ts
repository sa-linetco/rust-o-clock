import type { Entry } from "../types";
import { type Day, toDay } from "./time";

export const entryDay = (entry: Entry): Day => toDay(new Date(entry.time_since));

export const byStart = (a: Entry, b: Entry) => a.time_since.localeCompare(b.time_since);

export const totalMinutes = (entries: Entry[]): number =>
  Math.round(entries.reduce((sum, e) => sum + (e.type === 1 ? (e.duration ?? 0) : 0), 0) / 60);
