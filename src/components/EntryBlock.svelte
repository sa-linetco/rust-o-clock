<script lang="ts">
  import CopyIcon from "@lucide/svelte/icons/copy";
  import EllipsisIcon from "@lucide/svelte/icons/ellipsis";
  import PencilIcon from "@lucide/svelte/icons/pencil";
  import TrashIcon from "@lucide/svelte/icons/trash-2";
  import * as DropdownMenu from "$lib/components/ui/dropdown-menu";
  import { isEditable, totalMinutes } from "../services/entries";
  import { formatDuration, formatTime, minutesOfDay } from "../services/time";
  import { app } from "../stores/app.svelte";
  import type { Entry } from "../types";
  import ColorPicker from "./ColorPicker.svelte";

  export interface EntryActions {
    onedit: (entry: Entry) => void;
    onduplicate: (entry: Entry) => void;
    ondelete: (entry: Entry) => void;
  }

  let { entry, onedit, onduplicate, ondelete }: { entry: Entry } & EntryActions = $props();

  let menuOpen = $state(false);

  const editable = $derived(isEditable(entry));
  const color = $derived(app.color(entry.customers_id, entry.projects_id));
  const activity = $derived([entry.customers_name, entry.projects_name].filter(Boolean).join(" / "));
  const time = (iso: string) => formatTime(minutesOfDay(iso));
  const times = $derived(
    entry.type !== 1
      ? app.t.lumpsum
      : `${time(entry.time_since)}–${entry.time_until ? time(entry.time_until) : ` ${app.t.running}`}`,
  );
  const tooltip = $derived(
    [
      entry.text,
      activity,
      entry.services_name,
      entry.duration === null ? times : `${times} (${formatDuration(totalMinutes([entry]))})`,
      entry.billable === 0 && app.t.notBillable,
      entry.billable === 2 && app.t.billed,
    ]
      .filter(Boolean)
      .join("\n"),
  );
</script>

<div
  class="block-size group relative flex h-full min-h-3.5 overflow-hidden rounded-[5px] text-xs leading-4 {app.selectedId ===
  entry.id
    ? 'outline-foreground outline-2 -outline-offset-2'
    : ''}"
  style:background-color="color-mix(in oklab, {color} 22%, var(--background))"
  data-testid="entry"
  role="group"
  oncontextmenu={(event) => {
    event.preventDefault();
    menuOpen = true;
  }}
>
  <ColorPicker
    customerId={entry.customers_id}
    projectId={entry.projects_id}
    label={activity}
    class="focus-visible:ring-ring/50 w-1.5 shrink-0 outline-none focus-visible:ring-3"
  >
    {#snippet children(color)}
      <span class="block h-full" style:background-color={color}></span>
    {/snippet}
  </ColorPicker>

  <button
    class="focus-visible:ring-ring flex min-w-0 flex-1 flex-col items-start px-1.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset"
    title={tooltip}
    aria-pressed={app.selectedId === entry.id}
    onkeydown={(event) => {
      if (event.key !== "Enter" || event.ctrlKey || !editable) return;
      event.preventDefault();
      onedit(entry);
    }}
  >
    <span class="w-full truncate font-medium">{entry.text || activity}</span>
    {#if entry.text}<span class="second w-full truncate">{activity}</span>{/if}
    <span class="third text-foreground/75 w-full truncate tabular-nums">{times}</span>
  </button>

  <DropdownMenu.Root bind:open={menuOpen}>
    <DropdownMenu.Trigger
      data-no-drag
      class="bg-background/80 focus-visible:ring-ring absolute top-0 right-0 flex h-3.5 w-5 items-center justify-center rounded-bl-[5px] opacity-0 outline-none group-hover:opacity-100 focus-visible:opacity-100 focus-visible:ring-2 aria-expanded:opacity-100"
      aria-label={app.t.actions}><EllipsisIcon class="size-3.5" /></DropdownMenu.Trigger
    >
    <DropdownMenu.Content align="end" class="w-40">
      <DropdownMenu.Item disabled={!editable} onSelect={() => onedit(entry)}
        ><PencilIcon />{app.t.edit}</DropdownMenu.Item
      >
      <DropdownMenu.Item disabled={!editable} onSelect={() => onduplicate(entry)}
        ><CopyIcon />{app.t.duplicate}</DropdownMenu.Item
      >
      <DropdownMenu.Item variant="destructive" onSelect={() => ondelete(entry)}
        ><TrashIcon />{app.t.delete}</DropdownMenu.Item
      >
    </DropdownMenu.Content>
  </DropdownMenu.Root>
</div>

<style>
  /* Nur ganze Zeilen zeigen, je nachdem wie hoch der Eintrag im Raster ist. */
  .block-size {
    container-type: size;
  }
  .second,
  .third {
    display: none;
  }
  @container (min-height: 2rem) {
    .second {
      display: block;
    }
    .second ~ .third {
      display: none;
    }
    .third {
      display: block;
    }
  }
  @container (min-height: 3rem) {
    .second ~ .third {
      display: block;
    }
  }
</style>
