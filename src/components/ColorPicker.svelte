<script lang="ts">
  import CheckIcon from "@lucide/svelte/icons/check";
  import type { Snippet } from "svelte";
  import { Button } from "$lib/components/ui/button";
  import { Input } from "$lib/components/ui/input";
  import * as Popover from "$lib/components/ui/popover";
  import { findRule, normalizeHex, PRESETS } from "../services/colors";
  import { app } from "../stores/app.svelte";

  let {
    customerId,
    projectId,
    label,
    class: className,
    children,
  }: {
    customerId: number;
    projectId: number | null;
    label: string;
    class?: string;
    children: Snippet<[string]>;
  } = $props();

  let open = $state(false);
  let hex = $state("");

  const color = $derived(app.storedColor(customerId, projectId));
  const custom = $derived(findRule(app.settings.colors, customerId, projectId) !== undefined);

  function choose(value: string | null) {
    void app.setColor(customerId, projectId, value);
    open = false;
  }

  function submit(event: SubmitEvent) {
    event.preventDefault();
    event.stopPropagation();
    const value = normalizeHex(hex);
    if (value) choose(value);
  }
</script>

<Popover.Root bind:open onOpenChange={(isOpen) => isOpen && (hex = color)}>
  <Popover.Trigger data-no-drag class={className} aria-label="{app.t.changeColor}: {label}" title={app.t.changeColor}>
    {@render children(app.color(customerId, projectId))}
  </Popover.Trigger>
  <Popover.Content class="w-60" align="start">
    <p class="truncate text-sm font-medium">{label}</p>
    <div class="grid grid-cols-6 gap-1.5">
      {#each PRESETS as preset (preset)}
        <button
          type="button"
          class="focus-visible:ring-ring/50 flex size-7 items-center justify-center rounded-md outline-none focus-visible:ring-3"
          style:background-color={preset}
          aria-label={preset}
          aria-pressed={preset === color}
          onclick={() => choose(preset)}
        >
          {#if preset === color}<CheckIcon class="size-4 text-white drop-shadow-sm" />{/if}
        </button>
      {/each}
    </div>
    <form class="flex gap-1.5" onsubmit={submit}>
      <span
        class="size-8 shrink-0 rounded-md border"
        style:background-color={normalizeHex(hex) ?? "transparent"}
      ></span>
      <Input
        bind:value={hex}
        aria-label={app.t.customColor}
        aria-invalid={normalizeHex(hex) === null}
        spellcheck={false}
        class="font-mono"
      />
      <Button type="submit" size="icon" aria-label={app.t.save} disabled={!normalizeHex(hex)}>
        <CheckIcon />
      </Button>
    </form>
    {#if custom}
      <Button variant="ghost" size="sm" onclick={() => choose(null)}>{app.t.resetColor}</Button>
    {/if}
  </Popover.Content>
</Popover.Root>
