<script lang="ts">
  import {
    type AbsenceBar,
    absenceBars,
    absenceColor,
    DECLINED,
    holidayBars,
    PENDING,
  } from "../services/absences";
  import { visibleOn } from "../services/colors";
  import type { Day } from "../services/time";
  import { app } from "../stores/app.svelte";
  import type { Absence } from "../types";
  import AbsenceDetails, { type AbsenceActions } from "./AbsenceDetails.svelte";

  let {
    days,
    columns,
    dayClass,
    isClosing,
    cardOpen = $bindable(false),
    oncreateabsence,
    ...actions
  }: {
    days: Day[];
    columns: string;
    dayClass: (day: Day) => string;
    /** Schließt der aktuelle Klick nur eine offene Karte? */
    isClosing: () => boolean;
    cardOpen?: boolean;
    oncreateabsence: (from: Day, to: Day) => void;
  } & AbsenceActions = $props();

  /** Mit der Maus aufgezogener Zeitraum als Spaltennummern */
  let range = $state.raw<{ from: number; to: number } | null>(null);
  let details = $state.raw<{ id: number; anchor: HTMLElement; focus: boolean } | null>(null);

  const bars = $derived(absenceBars(days, app.absences));
  const holidays = $derived(holidayBars(days, app.holidays, bars));
  const lanes = $derived(Math.max(1, ...[...bars, ...holidays].map((bar) => bar.lane + 1)));

  const holidayLabel = ({ holiday }: (typeof holidays)[number]) =>
    `${holiday.half_day ? "½ " : ""}${holiday.name}`;
  const holidaysOn = (column: number) =>
    holidays.filter((h) => h.column === column).map(holidayLabel).join(", ");
  const current = $derived(app.absences.find((a) => a.id === details?.id));
  const [first, last] = $derived(
    range ? [Math.min(range.from, range.to), Math.max(range.from, range.to)] : [-1, -1],
  );

  $effect(() => {
    cardOpen = details !== null;
  });

  function label({ type, sick_note, is_half_day }: Absence) {
    const name = app.t.absenceTypes[type - 1] ?? app.t.absence;
    return [sick_note ? app.t.sickWithNote : name, is_half_day && app.t.halfDay]
      .filter(Boolean)
      .join(", ");
  }

  function style({ absence, first, last, lane }: AbsenceBar) {
    const color = visibleOn(absenceColor(absence.type), app.dark);
    const fill = absence.status === PENDING ? "transparent" : `color-mix(in oklab, ${color} 28%, var(--background))`;
    return `grid-column: ${first + 2} / ${last + 3}; grid-row: ${lane + 1}; border-color: ${color}; background-color: ${fill}`;
  }

  function begin(event: PointerEvent, column: number) {
    if (event.button === 0 && event.pointerType !== "touch" && !isClosing())
      range = { from: column, to: column };
  }

  function finish() {
    if (range) oncreateabsence(days[first], days[last]);
    range = null;
  }

  /** Mausklicks erledigt `finish`, hier geht es um Tastatur und Touch. */
  function onclick(event: MouseEvent, day: Day) {
    const isTouch = event instanceof PointerEvent && event.pointerType === "touch";
    if (event.detail === 0 || (isTouch && !isClosing())) oncreateabsence(day, day);
  }
</script>

<svelte:window onpointerup={finish} onpointercancel={() => (range = null)} />

<div
  class="grid border-t"
  style:grid-template-columns={columns}
  style:grid-template-rows="repeat({lanes}, 1.625rem)"
  data-testid="absences"
>
  <div class="bg-background sticky left-0 z-10" style:grid-row="1 / -1"></div>
  {#each days as day, column (day)}
    <button
      class="text-muted-foreground hover:bg-muted focus-visible:ring-ring/50 min-w-0 truncate border-l px-2 text-left text-xs outline-none focus-visible:ring-3 focus-visible:ring-inset {dayClass(
        day,
      )} {column >= first && column <= last ? 'bg-primary/20' : ''}"
      style:grid-column={column + 2}
      style:grid-row="1 / -1"
      aria-label="{app.t.newAbsence}: {day}"
      title={holidaysOn(column) || undefined}
      data-day={day}
      onpointerdown={(event) => begin(event, column)}
      onpointerenter={() => range && (range = { ...range, to: column })}
      onclick={(event) => onclick(event, day)}
    >
      <span class="opacity-0 [button:hover>&]:opacity-100">{holidaysOn(column) ? "" : `+ ${app.t.absence}`}</span>
    </button>
  {/each}
  <!-- Klicks gehen an den Tag darunter, dort steht auch der volle Name als Hinweis. -->
  {#each holidays as bar (`${bar.column}-${bar.lane}`)}
    <span
      class="bg-foreground/12 pointer-events-none z-[1] mx-0.5 my-0.5 min-w-0 truncate rounded-[5px] px-2 text-xs leading-5.5 font-medium"
      style:grid-column={bar.column + 2}
      style:grid-row={bar.lane + 1}
      data-testid="holiday">{holidayLabel(bar)}</span
    >
  {/each}
  {#each bars as bar (bar.absence.id)}
    <button
      class="focus-visible:ring-ring z-[1] mx-0.5 my-0.5 min-w-0 truncate rounded-[5px] border px-2 text-left text-xs font-medium outline-none focus-visible:ring-2 {bar
        .absence.status === PENDING
        ? 'border-dashed'
        : ''} {bar.absence.status === DECLINED ? 'line-through opacity-60' : ''}"
      style={style(bar)}
      data-testid="absence"
      data-status={bar.absence.status}
      onclick={(event) =>
        (details = {
          id: bar.absence.id,
          anchor: event.currentTarget,
          focus: event.detail === 0,
        })}>{label(bar.absence)}</button
    >
  {/each}
</div>

{#if details && current}
  {#key details}
    <AbsenceDetails
      absence={current}
      label={label(current)}
      anchor={details.anchor}
      focus={details.focus}
      onclose={() => (details = null)}
      {...actions}
    />
  {/key}
{/if}
