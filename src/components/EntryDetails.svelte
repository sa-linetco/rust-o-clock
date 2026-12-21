<script lang="ts" module>
  import type { Entry } from "../types";

  export interface EntryActions {
    onedit: (entry: Entry) => void;
    onduplicate: (entry: Entry) => void;
    ondelete: (entry: Entry) => void;
  }
</script>

<script lang="ts">
  import ClockIcon from "@lucide/svelte/icons/clock";
  import CopyIcon from "@lucide/svelte/icons/copy";
  import PencilIcon from "@lucide/svelte/icons/pencil";
  import TrashIcon from "@lucide/svelte/icons/trash-2";
  import { Popover as PopoverPrimitive } from "bits-ui";
  import { Button } from "$lib/components/ui/button";
  import * as Popover from "$lib/components/ui/popover";
  import { isEditable } from "../services/entries";
  import { describeEntry, durationLabel } from "../services/labels";
  import { app } from "../stores/app.svelte";

  let {
    entry,
    anchor,
    focus,
    onclose,
    onedit,
    onduplicate,
    ondelete,
  }: {
    entry: Entry;
    anchor: HTMLElement;
    /** Bei Bedienung per Tastatur springt der Fokus in die Karte. */
    focus: boolean;
    onclose: () => void;
  } & EntryActions = $props();

  const labels = $derived(describeEntry(entry, app.t));
  const buttons = $derived([
    { label: app.t.edit, icon: PencilIcon, action: onedit, enabled: isEditable(entry) },
    { label: app.t.duplicate, icon: CopyIcon, action: onduplicate, enabled: isEditable(entry) },
    { label: app.t.delete, icon: TrashIcon, action: ondelete, enabled: true },
  ]);

  function run(action: (entry: Entry) => void) {
    // Erst übergeben: Nach dem Schließen gibt es `entry` hier nicht mehr.
    action(entry);
    onclose();
  }
</script>

<Popover.Root open onOpenChange={(open) => !open && onclose()}>
  <Popover.Content
    customAnchor={anchor}
    side="right"
    sideOffset={6}
    trapFocus={false}
    onOpenAutoFocus={(event) => !focus && event.preventDefault()}
    onCloseAutoFocus={(event) => event.preventDefault()}
    class="w-80 gap-3 p-4"
    data-testid="details"
    aria-label={labels.activity}
  >
    <PopoverPrimitive.Arrow class="text-popover" width={14} height={7} />
    <div class="flex gap-2">
      <span
        class="w-1 shrink-0"
        style:background-color={app.color(entry.customers_id, entry.projects_id)}
      ></span>
      <div class="min-w-0 break-words">
        <p class="text-base leading-5 font-semibold">{entry.customers_name}</p>
        {#if entry.projects_name}<p>{entry.projects_name}</p>{/if}
        <p class="text-xs">{entry.services_name}</p>
      </div>
    </div>
    {#if entry.text}
      <p class="text-muted-foreground max-h-40 overflow-y-auto break-words whitespace-pre-line">
        {entry.text}
      </p>
    {/if}
    <p class="flex items-center gap-2 tabular-nums">
      <ClockIcon class="size-4" />
      {labels.times.replace("–", " – ")}
      {app.t.oClock}
      <span class="ml-auto">{durationLabel(entry, app.t)}</span>
    </p>
    {#if labels.status}<p class="text-muted-foreground text-xs">{labels.status}</p>{/if}
    <div class="flex gap-3">
      {#each buttons as { label, icon: Icon, action, enabled } (label)}
        <Button
          variant="outline"
          class="h-9 w-12"
          aria-label={label}
          title={label}
          disabled={!enabled}
          onclick={() => run(action)}><Icon /></Button
        >
      {/each}
    </div>
  </Popover.Content>
</Popover.Root>
