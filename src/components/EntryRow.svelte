<script lang="ts">
  import { totalMinutes } from "../services/entries";
  import { formatDuration, formatTime, minutesOfDay } from "../services/time";
  import { app } from "../stores/app.svelte";
  import type { Entry } from "../types";

  let { entry }: { entry: Entry } = $props();

  const activity = $derived([entry.customers_name, entry.projects_name].filter(Boolean).join(" / "));
  const time = (iso: string) => formatTime(minutesOfDay(iso));
  const details = $derived(
    [
      entry.services_name,
      entry.billable === 0 && app.t.notBillable,
      entry.billable === 2 && app.t.billed,
    ]
      .filter(Boolean)
      .join(" · "),
  );
</script>

<li class="hover:bg-muted/50 flex items-stretch gap-3 px-2 py-2.5" data-testid="entry">
  <span
    class="w-1.5 shrink-0 rounded-full"
    style:background-color={app.color(entry.customers_id)}
  ></span>

  <div
    class="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-4 text-sm sm:flex-nowrap"
  >
    <span class="text-muted-foreground w-24 shrink-0 tabular-nums">
      {time(entry.time_since)}{entry.time_until ? `–${time(entry.time_until)}` : ""}
    </span>
    <span class="order-last min-w-0 basis-full sm:order-none sm:flex-1 sm:basis-auto">
      <span class="block truncate {entry.text ? 'font-medium' : 'text-muted-foreground'}">
        {entry.text || app.t.noText}
      </span>
      <span class="block truncate">{activity}</span>
      <span class="text-muted-foreground block truncate text-xs">{details}</span>
    </span>
    <span class="ml-auto shrink-0 font-medium tabular-nums">
      {#if entry.type !== 1}{app.t.lumpsum}
      {:else if entry.duration === null}{app.t.running}
      {:else}{formatDuration(totalMinutes([entry]))}{/if}
    </span>
  </div>
</li>
