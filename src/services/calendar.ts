import type { Entry } from "../types";
import { addDays, type Day, toDate } from "./time";

/** Ein Eintrag im Raster eines Tages, Zeiten in Minuten seit Mitternacht. */
export interface Block {
  entry: Entry;
  start: number;
  end: number;
  /** Spur und Anzahl der Spuren, wenn sich Einträge überschneiden */
  lane: number;
  lanes: number;
}

/**
 * Zeiteinträge eines Tages. Einträge über Mitternacht erscheinen an beiden Tagen,
 * eine laufende Uhr reicht bis jetzt.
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

/** Überschneidende Einträge teilen sich die Spaltenbreite. */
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

/** Samstag und Sonntag nur auf Wunsch oder wenn dort etwas gebucht ist. */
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

/** Eingestellter Zeitraum in vollen Stunden, erweitert um Buchungen außerhalb. */
export function hourRange(blocks: Block[], dayStart: number, dayEnd: number): [number, number] {
  return [
    Math.min(dayStart, ...blocks.map((b) => Math.floor(b.start / 60))),
    Math.max(dayEnd, ...blocks.map((b) => Math.ceil(b.end / 60))),
  ];
}
