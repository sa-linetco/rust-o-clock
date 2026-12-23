<script lang="ts">
  import ClockIcon from "@lucide/svelte/icons/clock";
  import { describeEntry, durationLabel } from "../services/labels";
  import { app } from "../stores/app.svelte";
  import type { Entry } from "../types";
  import ColorPicker from "./ColorPicker.svelte";

  let { entry }: { entry: Entry } = $props();

  const color = $derived(app.color(entry.customers_id, entry.projects_id));
  const labels = $derived(describeEntry(entry, app.t));
  const duration = $derived(durationLabel(entry, app.t));
</script>

<div
  class="block-size relative flex h-full min-h-3.5 overflow-hidden rounded-[5px] text-[13px] leading-4 {app.selectedId ===
  entry.id
    ? 'outline-foreground outline-2 -outline-offset-2'
    : ''}"
  style:background-color="color-mix(in oklab, {color} 22%, var(--background))"
  data-testid="entry"
>
  <ColorPicker
    customerId={entry.customers_id}
    projectId={entry.projects_id}
    label={labels.activity}
    class="focus-visible:ring-ring/50 w-1.5 shrink-0 outline-none focus-visible:ring-3"
  >
    {#snippet children(color)}
      <span class="block h-full" style:background-color={color}></span>
    {/snippet}
  </ColorPicker>

  <button
    class="focus-visible:ring-ring flex min-w-0 flex-1 flex-col items-stretch px-1.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset"
    title={labels.tooltip}
    aria-pressed={app.selectedId === entry.id}
  >
    <span class="flex gap-1">
      <span class="min-w-0 flex-1 truncate"
        ><b class="font-semibold">{entry.customers_name}</b>{entry.projects_name
          ? ` / ${entry.projects_name}`
          : ""}</span
      >
      <span class="inline-duration font-semibold tabular-nums">{duration}</span>
    </span>
    <span class="service truncate font-medium">{entry.services_name}</span>
    <span class="text min-h-0 flex-1">
      <span class="text-foreground/90 block overflow-hidden break-words">{entry.text}</span>
    </span>
    <span class="footer items-center justify-between font-semibold tabular-nums">
      <ClockIcon class="size-3" />{duration}
    </span>
  </button>
</div>

<style>
  /* Shows more lines depending on the entry's height in the grid, but never half a line. */
  .block-size {
    container-type: size;
  }
  .service,
  .text,
  .footer {
    display: none;
  }
  .text > span {
    max-height: round(down, 100%, 1rem);
  }
  @container (min-height: 2rem) {
    .service {
      display: block;
    }
  }
  @container (min-height: 3rem) {
    .text {
      display: block;
    }
  }
  @container (min-height: 5rem) {
    .footer {
      display: flex;
    }
    .inline-duration {
      display: none;
    }
  }
</style>
