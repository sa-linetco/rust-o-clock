<script lang="ts" module>
  export interface Option {
    value: string;
    label: string;
    color?: string;
  }
</script>

<script lang="ts">
  import ChevronsUpDown from "@lucide/svelte/icons/chevrons-up-down";
  import { buttonVariants } from "$lib/components/ui/button";
  import * as Command from "$lib/components/ui/command";
  import * as Popover from "$lib/components/ui/popover";
  import { cn } from "$lib/utils";
  import { app } from "../stores/app.svelte";

  let {
    id,
    options,
    value,
    placeholder,
    onchange,
  }: {
    id: string;
    options: Option[];
    value: string | null;
    placeholder?: string;
    onchange: (value: string) => void;
  } = $props();

  let open = $state(false);
  let search = $state("");

  const selected = $derived(options.find((o) => o.value === value));
  /** Alle Suchwörter müssen vorkommen, die Reihenfolge ist egal. */
  const visible = $derived.by(() => {
    const words = search.toLowerCase().split(/\s+/).filter(Boolean);
    return options.filter((o) => words.every((word) => o.label.toLowerCase().includes(word)));
  });

  function choose(option: Option) {
    onchange(option.value);
    open = false;
  }
</script>

{#snippet swatch(color: string | undefined)}
  {#if color}<span class="size-2.5 shrink-0 rounded-full" style:background-color={color}
    ></span>{/if}
{/snippet}

<Popover.Root bind:open onOpenChange={() => (search = "")}>
  <Popover.Trigger
    {id}
    class={cn(buttonVariants({ variant: "outline" }), "w-full justify-start font-normal")}
  >
    {@render swatch(selected?.color)}
    <span class="truncate {selected ? '' : 'text-muted-foreground'}"
      >{selected?.label ?? placeholder ?? app.t.choose}</span
    >
    <ChevronsUpDown class="ml-auto opacity-50" />
  </Popover.Trigger>
  <Popover.Content class="w-(--bits-popover-anchor-width) min-w-64 p-0" align="start">
    <Command.Root shouldFilter={false}>
      <Command.Input bind:value={search} placeholder={app.t.search} />
      <Command.List class="max-h-60">
        {#if visible.length === 0}
          <p class="text-muted-foreground py-4 text-center text-sm">{app.t.noMatches}</p>
        {/if}
        {#each visible as option (option.value)}
          <Command.Item
            value={option.value}
            data-checked={option.value === value}
            onSelect={() => choose(option)}
          >
            {@render swatch(option.color)}<span class="truncate">{option.label}</span>
          </Command.Item>
        {/each}
      </Command.List>
    </Command.Root>
  </Popover.Content>
</Popover.Root>
