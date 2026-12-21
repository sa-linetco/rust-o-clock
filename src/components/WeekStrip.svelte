<script lang="ts">
  import { totalMinutes } from "../services/entries";
  import { formatDuration, toDate, toDay } from "../services/time";
  import { app } from "../stores/app.svelte";
  import type { Entry } from "../types";

  /** Ein voller Balken entspricht mindestens acht Stunden. */
  const FULL_DAY = 8 * 60;

  const weekday = $derived(new Intl.DateTimeFormat(app.language, { weekday: "short" }));
  const totals = $derived(app.week.map((day) => totalMinutes(app.entriesByDay.get(day) ?? [])));
  const scale = $derived(Math.max(FULL_DAY, ...totals));
  const today = $derived.by(() => {
    void app.entries;
    return toDay(new Date());
  });

  /** Arbeitszeit eines Tages je Farbe */
  function segments(entries: Entry[]): [string, number][] {
    const byColor = new Map<string, number>();
    for (const e of entries) {
      const minutes = totalMinutes([e]);
      const color = app.color(e.customers_id, e.projects_id);
      if (minutes) byColor.set(color, (byColor.get(color) ?? 0) + minutes);
    }
    return [...byColor];
  }
</script>

<div class="border-b px-4 pb-3">
  <div class="mx-auto flex max-w-4xl items-end gap-1">
    {#each app.week as day, i (day)}
      <button
        class="hover:bg-muted focus-visible:ring-ring/50 aria-pressed:bg-muted flex min-w-0 flex-1 flex-col items-center gap-1 rounded-lg px-1 py-2 outline-none focus-visible:ring-3"
        aria-pressed={app.day === day}
        data-testid="strip-{day}"
        onclick={() => app.goTo(day)}
      >
        <span class="flex h-14 w-full max-w-10 flex-col-reverse overflow-hidden" aria-hidden="true">
          {#each segments(app.entriesByDay.get(day) ?? []) as [color, minutes] (color)}
            <span
              class="border-background w-full rounded-[3px] border-t-2"
              style:height="{(minutes / scale) * 100}%"
              style:background-color={color}
            ></span>
          {/each}
        </span>
        <span class="text-xs {day === today ? 'font-semibold underline underline-offset-4' : ''}">
          {weekday.format(toDate(day))}
          {toDate(day).getDate()}
        </span>
        <span class="text-muted-foreground text-xs tabular-nums">
          {totals[i] ? formatDuration(totals[i]) : "–"}
        </span>
      </button>
    {/each}
    <div class="shrink-0 py-2 pl-2 text-right">
      <div class="text-muted-foreground text-xs">{app.t.weekTotal}</div>
      <div class="text-lg font-semibold tabular-nums" data-testid="week-total">
        {formatDuration(totals.reduce((a, b) => a + b, 0))}
      </div>
    </div>
  </div>
</div>
