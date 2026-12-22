<script lang="ts">
  import { formatBalance } from "../services/time";
  import { app } from "../stores/app.svelte";

  /** In minutes, nothing is shown for `null` */
  let { minutes }: { minutes: number | null } = $props();
</script>

{#if minutes !== null}
  <span
    class="font-normal tabular-nums {minutes > 0
      ? 'text-green-700 dark:text-green-400'
      : minutes < 0
        ? 'text-red-700 dark:text-red-400'
        : 'text-muted-foreground'}"
    title={app.t.balanceHint}
    data-testid="balance">({formatBalance(minutes)})</span
  >
{/if}
