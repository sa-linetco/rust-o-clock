<script lang="ts">
  import { type Block, blocksOf, hourRange, visibleDays } from "../services/calendar";
  import { totalMinutes } from "../services/entries";
  import { type Day, formatDuration, formatTime, toDate, toDay } from "../services/time";
  import { app } from "../stores/app.svelte";
  import EntryBlock, { type EntryActions } from "./EntryBlock.svelte";

  let { oncreate, ...actions }: { oncreate: (day: Day, start: number) => void } & EntryActions =
    $props();

  /** Raster für neue Einträge und feine Linien */
  const STEP = 15;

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
  const lines = $derived(Array.from({ length: length / STEP }, (_, i) => first + i * STEP));
  const columns = $derived(`3.25rem repeat(${days.length}, minmax(5.5rem, 1fr))`);

  const top = (minutes: number) => `${((minutes - first) / length) * 100}%`;

  function create(event: MouseEvent, day: Day) {
    const column = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const minutes = first + ((event.clientY - column.top) / column.height) * length;
    oncreate(day, Math.floor(minutes / STEP) * STEP);
  }

  /** In schmalen Fenstern soll der heutige Tag zuerst zu sehen sein. */
  function reveal(node: HTMLElement) {
    if (node.dataset.today === "true") node.scrollIntoView({ block: "nearest", inline: "center" });
  }
</script>

<div class="flex min-h-0 flex-1 flex-col overflow-auto" data-testid="calendar">
  <div
    class="bg-background sticky top-0 z-20 grid min-w-max shrink-0 border-b"
    style:grid-template-columns={columns}
  >
    <div class="bg-background sticky left-0 z-10"></div>
    {#each days as day (day)}
      {const entries = $derived(app.entriesByDay.get(day) ?? [])}
      <div class="min-w-0 border-l px-2 py-1.5" data-testid="day-{day}" data-today={day === today} {@attach reveal}>
        <div class="flex items-baseline justify-between gap-1">
          <h2 class="truncate text-sm {day === today ? 'font-semibold' : ''}">
            {weekday.format(toDate(day))}
            {toDate(day).getDate()}
          </h2>
          <span class="text-muted-foreground text-xs tabular-nums">
            {totalMinutes(entries) ? formatDuration(totalMinutes(entries)) : "–"}
          </span>
        </div>
        {#each lumpsums(day) as entry (entry.id)}
          <div class="mt-1 h-5"><EntryBlock {entry} {...actions} /></div>
        {/each}
      </div>
    {/each}
  </div>

  <div
    class="relative grid min-w-max flex-1 shrink-0"
    style:grid-template-columns={columns}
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
          data-testid="hour">{formatTime(minutes)}</span
        >
      {/each}
    </div>

    {#each days as day (day)}
      <div class="relative min-w-0 border-l" data-testid="column-{day}">
        <!-- Per Tastatur legt "N" neue Einträge an. -->
        <button
          class="absolute inset-0 size-full cursor-cell"
          tabindex="-1"
          aria-label="{app.t.newEntry}: {weekday.format(toDate(day))} {toDate(day).getDate()}"
          onclick={(event) => create(event, day)}
        ></button>
        {#each blocks.get(day)! as block (block.entry.id)}
          <div
            class="absolute px-px pb-px"
            style:top={top(block.start)}
            style:height="{((block.end - block.start) / length) * 100}%"
            style:left="{(block.lane / block.lanes) * 100}%"
            style:width="{100 / block.lanes}%"
          >
            <EntryBlock entry={block.entry} {...actions} />
          </div>
        {/each}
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
