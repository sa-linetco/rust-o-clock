<script lang="ts">
  import CopyIcon from "@lucide/svelte/icons/copy";
  import EllipsisIcon from "@lucide/svelte/icons/ellipsis";
  import PencilIcon from "@lucide/svelte/icons/pencil";
  import TrashIcon from "@lucide/svelte/icons/trash-2";
  import { buttonVariants } from "$lib/components/ui/button";
  import * as DropdownMenu from "$lib/components/ui/dropdown-menu";
  import { isEditable, totalMinutes } from "../services/entries";
  import { formatDuration, formatTime, minutesOfDay } from "../services/time";
  import { app } from "../stores/app.svelte";
  import type { Entry } from "../types";
  import ColorPicker from "./ColorPicker.svelte";

  let {
    entry,
    onedit,
    onduplicate,
    ondelete,
  }: { entry: Entry; onedit: () => void; onduplicate: () => void; ondelete: () => void } = $props();

  const editable = $derived(isEditable(entry));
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
  <ColorPicker
    customerId={entry.customers_id}
    projectId={entry.projects_id}
    label={activity}
    class="focus-visible:ring-ring/50 -m-1 shrink-0 rounded-md p-1 outline-none focus-visible:ring-3"
  >
    {#snippet children(color)}
      <span class="block h-full w-1.5 rounded-full" style:background-color={color}></span>
    {/snippet}
  </ColorPicker>

  <button
    class="focus-visible:ring-ring/50 flex min-w-0 flex-1 flex-wrap items-baseline gap-x-4 rounded-md text-left text-sm outline-none enabled:cursor-pointer focus-visible:ring-3 sm:flex-nowrap"
    disabled={!editable}
    onclick={onedit}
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
  </button>

  <DropdownMenu.Root>
    <DropdownMenu.Trigger
      class={buttonVariants({ variant: "ghost", size: "icon-sm" })}
      aria-label={app.t.actions}><EllipsisIcon /></DropdownMenu.Trigger
    >
    <DropdownMenu.Content align="end" class="w-40">
      <DropdownMenu.Item disabled={!editable} onSelect={onedit}
        ><PencilIcon />{app.t.edit}</DropdownMenu.Item
      >
      <DropdownMenu.Item disabled={!editable} onSelect={onduplicate}
        ><CopyIcon />{app.t.duplicate}</DropdownMenu.Item
      >
      <DropdownMenu.Item variant="destructive" onSelect={ondelete}
        ><TrashIcon />{app.t.delete}</DropdownMenu.Item
      >
    </DropdownMenu.Content>
  </DropdownMenu.Root>
</li>
