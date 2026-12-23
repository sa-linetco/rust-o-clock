<script lang="ts">
  import XIcon from "@lucide/svelte/icons/x";
  import { onMount } from "svelte";
  import { Button } from "$lib/components/ui/button";
  import * as Tooltip from "$lib/components/ui/tooltip";
  import Login from "./pages/Login.svelte";
  import Overview from "./pages/Overview.svelte";
  import { app } from "./stores/app.svelte";

  onMount(() => void app.start());

  $effect(() => {
    document.documentElement.lang = app.language;
  });

  $effect.pre(() => {
    document.documentElement.classList.toggle("dark", app.dark);
    // Also applies to select fields and scrollbars
    document.documentElement.style.colorScheme = app.dark ? "dark" : "light";
  });
</script>

<svelte:window onfocus={() => app.refreshIfStale()} />

<Tooltip.Provider delayDuration={300}>
  <div class="flex h-dvh flex-col">
    {#if app.error}
      <div
        role="alert"
        class="border-destructive/30 bg-destructive/10 flex items-center gap-2 border-b px-4 py-2 text-sm"
      >
        <p class="min-w-0 flex-1 break-words">{app.error}</p>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={app.t.close}
          onclick={() => (app.error = null)}
        >
          <XIcon />
        </Button>
      </div>
    {/if}

    {#if app.status === "starting"}
      <p class="text-muted-foreground m-auto text-sm">{app.t.loading}</p>
    {:else if app.status === "login"}
      <Login />
    {:else}
      <Overview />
    {/if}
  </div>
</Tooltip.Provider>
