<script lang="ts">
  import {
    type Block,
    blocksOf,
    type DragKind,
    dragged,
    hourRange,
    type Span,
    STEP,
    visibleDays,
  } from "../services/calendar";
  import { isEditable, totalMinutes } from "../services/entries";
  import { type Day, formatDuration, formatTime, toDate, toDay } from "../services/time";
  import { app } from "../stores/app.svelte";
  import type { Entry } from "../types";
  import type { AbsenceActions } from "./AbsenceDetails.svelte";
  import AbsenceRow from "./AbsenceRow.svelte";
  import Balance from "./Balance.svelte";
  import TimeSummary from "./TimeSummary.svelte";
  import EntryBlock from "./EntryBlock.svelte";
  import EntryDetails, { type EntryActions } from "./EntryDetails.svelte";

  let {
    oncreate,
    oncreateabsence,
    oneditabsence,
    ondeleteabsence,
    ...actions
  }: {
    oncreate: (span: Span) => void;
    oncreateabsence: (from: Day, to: Day) => void;
  } & EntryActions &
    AbsenceActions = $props();

  /** From this many pixels on, it is a drag and no longer a click. */
  const DRAG_THRESHOLD = 4;

  const TODAY = "bg-foreground/5 dark:bg-foreground/10";

  interface Drag {
    kind: DragKind;
    entry?: Entry;
    origin: Span;
    grabbed: number;
    x: number;
    y: number;
    /** Preview, once the pointer actually moves */
    span?: Span;
    saving?: boolean;
  }

  let body: HTMLElement;
  let drag = $state.raw<Drag | null>(null);
  let suppressClick = false;
  /** Spot under the mouse where a click creates an entry */
  let hover = $state.raw<{ day: Day; start: number } | null>(null);
  /** The next click only closes an open details card. */
  let closingDetails = false;
  let absenceCardOpen = $state(false);

  /** Open details card. It disappears with its entry, for example when changing weeks. */
  let details = $state.raw<{ id: number; anchor: HTMLElement; focus: boolean } | null>(null);
  const detailsEntry = $derived(app.entries.find((e) => e.id === details?.id));

  function open(event: MouseEvent, day: Day, entry: Entry) {
    if (isControl(event)) return;
    app.select(day, entry.id);
    // Klicks per Tastatur haben keine Klickzahl.
    details = {
      id: entry.id,
      anchor: event.currentTarget as HTMLElement,
      focus: event.detail === 0,
    };
  }

  let now = $state(new Date());
  $effect(() => {
    const timer = setInterval(() => (now = new Date()), 30_000);
    return () => clearInterval(timer);
  });

  const today = $derived(toDay(now));
  const nowMinutes = $derived(now.getHours() * 60 + now.getMinutes());
  const weekday = $derived(new Intl.DateTimeFormat(app.language, { weekday: "short" }));

  const blocks = $derived(
    new Map<Day, Block[]>(app.week.map((day) => [day, blocksOf(day, app.entries, now)])),
  );
  const lumpsums = (day: Day) => (app.entriesByDay.get(day) ?? []).filter((e) => e.type !== 1);
  const days = $derived(
    visibleDays(
      app.week,
      app.settings.show_weekend,
      (day) => blocks.get(day)!.length > 0 || lumpsums(day).length > 0,
    ),
  );
  const range = $derived(
    hourRange([...blocks.values()].flat(), app.settings.day_start, app.settings.day_end),
  );
  const first = $derived(range[0] * 60);
  const length = $derived((range[1] - range[0]) * 60);
  const lines = $derived(Array.from({ length: length / STEP + 1 }, (_, i) => first + i * STEP));
  const columns = $derived(`3.25rem repeat(${days.length}, minmax(5.5rem, 1fr))`);
  /**
   * The same for header and grid, which are separate grids. With "as wide as the content", wide
   * day headers made only the header row wider, and its columns no longer matched the grid's.
   */
  const minWidth = $derived(`calc(3.25rem + ${days.length} * 5.5rem)`);

  const top = (minutes: number) => `${((minutes - first) / length) * 100}%`;

  const height = (span: { start: number; end: number }) =>
    `${((span.end - span.start) / length) * 100}%`;

  function minutesAt(clientY: number) {
    const { top, height } = body.getBoundingClientRect();
    return first + ((clientY - top) / height) * length;
  }

  /** Column under the pointer, or the nearest one outside the grid */
  function dayAt(clientX: number): Day {
    const columns = [...body.querySelectorAll<HTMLElement>("[data-day]")];
    const hit = columns.find((c) => clientX < c.getBoundingClientRect().right) ?? columns.at(-1)!;
    return hit.dataset.day!;
  }

  function begin(event: PointerEvent, kind: DragKind, origin: Span, entry?: Entry) {
    // On touch screens, swiping keeps scrolling.
    if (event.button !== 0 || event.pointerType === "touch" || drag) return;
    const grabbed = minutesAt(event.clientY);
    drag = { kind, origin, entry, grabbed, x: event.clientX, y: event.clientY };
  }

  /** Der Farbbalken reagiert selbst. */
  const isControl = (event: MouseEvent) =>
    (event.target as HTMLElement).closest("[data-no-drag]") !== null;

  function beginMove(event: PointerEvent, day: Day, block: Block) {
    const target = event.target as HTMLElement;
    if (!canDrag(block) || isControl(event)) return;
    const edge = target.closest<HTMLElement>("[data-edge]")?.dataset.edge as DragKind | undefined;
    begin(event, edge ?? "move", { day, start: block.start, end: block.end }, block.entry);
  }

  /** Start of the quarter hour under the pointer */
  function slotAt(clientY: number) {
    const slot = Math.floor(minutesAt(clientY) / STEP) * STEP;
    return Math.max(first, Math.min(slot, first + length - STEP));
  }

  function preview(event: PointerEvent, day: Day) {
    if (event.pointerType === "touch") return;
    const start = slotAt(event.clientY);
    if (hover?.day !== day || hover.start !== start) hover = { day, start };
  }

  function createAt(event: MouseEvent, day: Day) {
    app.select(day);
    if (closingDetails) return;
    const start = slotAt(event.clientY);
    hover = null;
    oncreate({ day, start, end: start + STEP });
  }

  function beginCreate(event: PointerEvent, day: Day) {
    const start = slotAt(event.clientY);
    begin(event, "create", { day, start, end: start + STEP });
  }

  /** Entries across midnight are only partly visible here and can only be changed in the form. */
  const canDrag = ({ entry, start, end }: Block) =>
    isEditable(entry) &&
    Math.abs(Date.parse(entry.time_until!) - Date.parse(entry.time_since) - (end - start) * 60_000) <
      60_000;

  function onpointermove(event: PointerEvent) {
    if (!drag || drag.saving) return;
    if (!drag.span && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < DRAG_THRESHOLD)
      return;
    const span = dragged(
      drag.kind,
      drag.origin,
      drag.grabbed,
      dayAt(event.clientX),
      minutesAt(event.clientY),
      [first, first + length],
    );
    drag = { ...drag, span };
  }

  async function onpointerup() {
    if (!drag || drag.saving) return;
    const { entry, span } = drag;
    if (!span) {
      drag = null;
      return;
    }
    skipNextClick();
    app.select(span.day, entry?.id);
    if (entry) {
      // Die Vorschau bleibt stehen, bis Clockodo geantwortet hat.
      drag = { ...drag, saving: true };
      await app.reschedule(entry, span);
    } else oncreate(span);
    drag = null;
  }

  /** After releasing, the browser still reports a click that should not open anything. */
  function skipNextClick() {
    suppressClick = true;
    setTimeout(() => (suppressClick = false));
  }

  function onclickcapture(event: MouseEvent) {
    if (suppressClick) event.stopPropagation();
  }

  function onkeydowncapture(event: KeyboardEvent) {
    if (!drag?.span) return;
    event.preventDefault();
    if (event.key === "Escape" && !drag.saving) {
      drag = null;
      skipNextClick();
    }
  }

  /** In narrow windows, today should be visible first. */
  function reveal(node: HTMLElement) {
    if (node.dataset.today === "true") node.scrollIntoView({ block: "nearest", inline: "center" });
  }
</script>

<svelte:window
  onpointerdowncapture={() => (closingDetails = details !== null || absenceCardOpen)}
  {onpointermove}
  {onpointerup}
  {onkeydowncapture}
  onpointercancel={() => !drag?.saving && (drag = null)}
/>

<div class="flex min-h-0 flex-1 flex-col overflow-auto pb-3 select-none" data-testid="calendar">
  <div class="bg-background sticky top-0 z-20 shrink-0 border-b" style:min-width={minWidth}>
    <div class="grid" style:grid-template-columns={columns}>
    <div class="bg-background sticky left-0 z-10"></div>
    {#each days as day (day)}
      {const entries = $derived(app.entriesByDay.get(day) ?? [])}
      <div
        class="min-w-0 border-l px-2 py-1.5 {day === today ? TODAY : ''} {day === app.selectedDay
          ? 'inset-shadow-[0_-3px_0_var(--foreground)]'
          : ''}"
        data-day={day}
        data-testid="day-{day}"
        data-today={day === today}
        {@attach reveal}
      >
        <TimeSummary
          booked={totalMinutes(entries)}
          balance={app.balanceOf(day)}
          deducted={app.breakOf(day)}
          class="focus-visible:ring-ring/50 flex w-full flex-wrap items-baseline justify-between gap-x-1 rounded-sm outline-none focus-visible:ring-3"
          aria-pressed={day === app.selectedDay}
          onclick={() => app.select(day)}
        >
          <span class="truncate text-sm {day === today ? 'font-bold' : ''}">
            {weekday.format(toDate(day))}
            {toDate(day).getDate()}
          </span>
          <span class="text-muted-foreground text-xs whitespace-nowrap tabular-nums">
            {totalMinutes(entries) ? formatDuration(totalMinutes(entries)) : "–"}
            <Balance minutes={app.balanceOf(day)} deducted={app.breakOf(day)} />
          </span>
        </TimeSummary>
        {#each lumpsums(day) as entry (entry.id)}
          <div class="mt-1 h-5" role="presentation" onclick={(event) => open(event, day, entry)}>
            <EntryBlock {entry} />
          </div>
        {/each}
      </div>
    {/each}
    </div>
    <AbsenceRow
      {days}
      {columns}
      dayClass={(day) => (day === today ? TODAY : "")}
      isClosing={() => closingDetails}
      bind:cardOpen={absenceCardOpen}
      {oncreateabsence}
      {oneditabsence}
      {ondeleteabsence}
    />
  </div>

  <div
    bind:this={body}
    class="relative grid flex-1 shrink-0"
    role="presentation"
    {onclickcapture}
    style:grid-template-columns={columns}
    style:min-width={minWidth}
    style:min-height="{(length / 60) * 3}rem"
  >
    <div class="pointer-events-none absolute inset-y-0 right-0 left-[3.25rem]" aria-hidden="true">
      {#each lines as minutes (minutes)}
        {#if minutes > first}
          <div
            class="absolute inset-x-0 {minutes % 60 === 0
              ? 'border-border -mt-px border-t-2'
              : 'border-border/50 border-t'}"
            style:top={top(minutes)}
          ></div>
        {/if}
      {/each}
    </div>

    <div class="bg-background sticky left-0 z-10">
      {#each lines.filter((m) => m % 60 === 0) as minutes (minutes)}
        <span
          class="text-muted-foreground absolute right-2 text-xs tabular-nums {minutes === first
            ? ''
            : '-translate-y-1/2'}"
          style:top={top(minutes)}
          data-testid="hour">{minutes === 1440 ? "24:00" : formatTime(minutes)}</span
        >
      {/each}
    </div>

    {#each days as day (day)}
      <div
        class="relative min-w-0 border-l {day === today ? TODAY : ''}"
        data-day={day}
        data-testid="column-{day}"
      >
        <!-- From the keyboard, "N" creates new entries. -->
        <button
          class="absolute inset-0 size-full cursor-pointer"
          tabindex="-1"
          aria-label="{app.t.newEntry}: {weekday.format(toDate(day))} {toDate(day).getDate()}"
          onpointerdown={(event) => beginCreate(event, day)}
          onpointermove={(event) => preview(event, day)}
          onpointerleave={() => (hover = null)}
          onclick={(event) => createAt(event, day)}
        ></button>
        {#if hover?.day === day && !drag?.span && !details && !absenceCardOpen}
          <div
            class="bg-muted text-muted-foreground pointer-events-none absolute inset-x-px flex items-center justify-center overflow-hidden rounded-[5px] border text-[11px] leading-none font-medium tabular-nums"
            style:top={top(hover.start)}
            style:height={height({ start: hover.start, end: hover.start + STEP })}
            data-testid="slot-preview"
          >
            {app.t.start}
            {formatTime(hover.start)}
          </div>
        {/if}
        {#each blocks.get(day)! as block (block.entry.id)}
          <div
            class="absolute px-px pb-px {(drag?.span && drag.entry?.id === block.entry.id) ||
            (app.clipboard?.cut && app.clipboard.entry.id === block.entry.id)
              ? 'opacity-40'
              : ''}"
            role="presentation"
            onpointerdown={(event) => beginMove(event, day, block)}
            onclick={(event) => open(event, day, block.entry)}
            style:top={top(block.start)}
            style:height={height(block)}
            style:left="{(block.lane / block.lanes) * 100}%"
            style:width="{100 / block.lanes}%"
          >
            <EntryBlock entry={block.entry} />
            {#if canDrag(block)}
              <div data-edge="start" class="absolute top-0 right-0 left-2 h-1 cursor-ns-resize"></div>
              <div data-edge="end" class="absolute right-0 bottom-0 left-2 h-1.5 cursor-ns-resize"></div>
            {/if}
          </div>
        {/each}
        {#if drag?.span?.day === day}
          <div
            class="border-primary bg-primary/15 pointer-events-none absolute inset-x-px z-10 overflow-hidden rounded-[5px] border-2 px-1.5 text-xs leading-4 font-medium tabular-nums"
            style:top={top(drag.span.start)}
            style:height={height(drag.span)}
            style:border-color={drag.entry
              ? app.color(drag.entry.customers_id, drag.entry.projects_id)
              : undefined}
            data-testid="drag-preview"
          >
            <span class="bg-background/80 rounded-sm"
              >{formatTime(drag.span.start)}–{formatTime(drag.span.end)}</span
            >
          </div>
        {/if}
        {#if day === today && nowMinutes >= first && nowMinutes < first + length}
          <div
            class="pointer-events-none absolute inset-x-0 border-t border-red-600 dark:border-red-500"
            style:top={top(nowMinutes)}
            data-testid="now"
          >
            <span
              class="absolute -top-[5.5px] left-0 size-2.5 rounded-full bg-red-600 dark:bg-red-500"
            ></span>
          </div>
        {/if}
      </div>
    {/each}
  </div>
</div>

{#if details && detailsEntry}
  {#key details}
    <EntryDetails
      entry={detailsEntry}
      anchor={details.anchor}
      focus={details.focus}
      onclose={() => (details = null)}
      {...actions}
    />
  {/key}
{/if}
