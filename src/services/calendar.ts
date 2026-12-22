import type { Entry } from "../types";
import { addDays, type Day, toDate } from "./time";

/** An entry in a day's grid, times in minutes since midnight. */
export interface Block {
  entry: Entry;
  start: number;
  end: number;
  /** Lane and number of lanes when entries overlap */
  lane: number;
  lanes: number;
}

/**
 * Time entries of a day. Entries across midnight appear on both days,
 * a running clock extends to now.
 */
export function blocksOf(day: Day, entries: Entry[], now: Date): Block[] {
  const midnight = toDate(day).getTime();
  const nextMidnight = toDate(addDays(day, 1)).getTime();
  const minutes = (time: number) => {
    if (time >= nextMidnight) return 1440;
    const date = new Date(Math.max(time, midnight));
    return date.getHours() * 60 + date.getMinutes();
  };

  const blocks: Block[] = [];
  for (const entry of entries) {
    if (entry.type !== 1) continue;
    const since = Date.parse(entry.time_since);
    const until = entry.time_until ? Date.parse(entry.time_until) : Math.max(now.getTime(), since);
    if (since >= nextMidnight || until < midnight || (until === midnight && since < midnight))
      continue;
    blocks.push({ entry, start: minutes(since), end: minutes(until), lane: 0, lanes: 1 });
  }
  blocks.sort((a, b) => a.start - b.start || b.end - a.end);
  assignLanes(blocks);
  return blocks;
}

/** Overlapping entries share the column width. */
function assignLanes(blocks: Block[]) {
  let group: Block[] = [];
  let laneEnds: number[] = [];
  const finish = () => {
    for (const block of group) block.lanes = laneEnds.length;
    group = [];
    laneEnds = [];
  };
  for (const block of blocks) {
    if (laneEnds.every((end) => end <= block.start)) finish();
    const free = laneEnds.findIndex((end) => end <= block.start);
    block.lane = free === -1 ? laneEnds.length : free;
    laneEnds[block.lane] = block.end;
    group.push(block);
  }
  finish();
}

/** Saturday and Sunday only if wanted or if something is booked there. */
export function visibleDays(
  week: Day[],
  showWeekend: boolean,
  isBooked: (day: Day) => boolean,
): Day[] {
  return week.filter((day) => {
    const isWeekend = [0, 6].includes(toDate(day).getDay());
    return !isWeekend || showWeekend || isBooked(day);
  });
}

/** Configured range in full hours, extended by bookings outside of it. */
export function hourRange(blocks: Block[], dayStart: number, dayEnd: number): [number, number] {
  return [
    Math.min(dayStart, ...blocks.map((b) => Math.floor(b.start / 60))),
    Math.max(dayEnd, ...blocks.map((b) => Math.ceil(b.end / 60))),
  ];
}

export interface Span {
  day: Day;
  start: number;
  end: number;
}

export type DragKind = "move" | "start" | "end" | "create";

/** Grid in minutes for dragging and clicking */
export const STEP = 15;

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max));
const snap = (minutes: number) => Math.round(minutes / STEP) * STEP;

/**
 * Range that results from dragging. `grabbed` and `minutes` are the times under the pointer
 * at the start and now, `min` and `max` bound the visible grid.
 */
export function dragged(
  kind: DragKind,
  origin: Span,
  grabbed: number,
  day: Day,
  minutes: number,
  [min, max]: [number, number],
): Span {
  const { start, end } = origin;
  const shift = snap(minutes - grabbed);
  if (kind === "create") {
    const anchor = Math.floor(grabbed / STEP) * STEP;
    return {
      day: origin.day,
      start: clamp(Math.floor(minutes / STEP) * STEP, min, anchor),
      end: clamp(Math.ceil(minutes / STEP) * STEP, anchor + STEP, max),
    };
  }
  // Changing only the day, or dragging back, keeps odd times like 09:07.
  if (kind === "move") {
    const moved = shift === 0 ? start : clamp(snap(start + shift), min, max - (end - start));
    return { day, start: moved, end: moved + end - start };
  }
  if (shift === 0) return origin;
  return kind === "start"
    ? { ...origin, start: clamp(snap(start + shift), min, Math.max(min, end - STEP)) }
    : { ...origin, end: clamp(snap(end + shift), Math.min(max, start + STEP), max) };
}
