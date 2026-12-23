<script lang="ts">
  import type { Snippet } from "svelte";
  import * as Tooltip from "$lib/components/ui/tooltip";
  import { formatBalance, formatDuration } from "../services/time";
  import { app } from "../stores/app.svelte";

  let {
    booked,
    balance,
    deducted,
    children,
    ...trigger
  }: {
    /** All in minutes */
    booked: number;
    balance: number | null;
    deducted: number | null;
    children: Snippet;
    [attribute: string]: unknown;
  } = $props();
</script>

<!--
  Shows booked time, difference to the target and deducted break when hovered or focused. Without
  a deducted break, the header already says the same, so there is no tooltip.
-->
<Tooltip.Root disabled={!deducted}>
  <Tooltip.Trigger {...trigger}>{@render children()}</Tooltip.Trigger>
  <Tooltip.Content side="bottom" data-testid="summary">
    <dl class="grid grid-cols-[auto_auto] gap-x-4 gap-y-0.5">
      <dt>{app.t.booked}</dt>
      <dd class="text-right tabular-nums">{formatDuration(booked)}</dd>
      {#if balance !== null}
        <dt>{app.t.difference}</dt>
        <!-- The tooltip has the inverted colors of the page. -->
        <dd
          class="text-right tabular-nums {balance > 0
            ? 'text-green-400 dark:text-green-700'
            : balance < 0
              ? 'text-red-400 dark:text-red-700'
              : ''}"
        >
          {formatBalance(balance)}
        </dd>
      {/if}
      {#if deducted}
        <dt>{app.t.deductedBreak}</dt>
        <dd class="text-right tabular-nums">{formatDuration(deducted)}</dd>
      {/if}
    </dl>
  </Tooltip.Content>
</Tooltip.Root>
