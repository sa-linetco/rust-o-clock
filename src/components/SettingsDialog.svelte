<script lang="ts">
  import { Button } from "$lib/components/ui/button";
  import * as Dialog from "$lib/components/ui/dialog";
  import { onMount } from "svelte";
  import * as backend from "../services/backend";
  import { formatTime } from "../services/time";
  import { app } from "../stores/app.svelte";
  import type { Settings } from "../types";
  import ActivitySettings from "./ActivitySettings.svelte";
  import ServiceSettings from "./ServiceSettings.svelte";
  import FavoriteSettings from "./FavoriteSettings.svelte";

  let { onclose }: { onclose: () => void } = $props();

  /** Lebt in Dateien im Benutzerordner, nicht in der Konfiguration */
  let desktop = $state<backend.DesktopIntegration | null>(null);
  /** Manche Docks ordnen ein schon offenes Fenster erst nach einem Neustart zu. */
  let needsRestart = $state(false);
  onMount(async () => (desktop = await backend.desktopIntegration().catch(() => null)));

  async function toggleDesktop(enabled: boolean) {
    try {
      desktop = await backend.setDesktopIntegration(enabled);
      needsRestart = desktop === "enabled";
    } catch (e) {
      app.error = app.describe(e);
      desktop = await backend.desktopIntegration().catch(() => null);
    }
  }

  const hours = Array.from({ length: 25 }, (_, hour) => hour);
  const hourLabel = (hour: number) => (hour === 24 ? "24:00" : formatTime(hour * 60));

  const languages = $derived<[Settings["language"], string][]>([
    [null, app.t.systemLanguage],
    ["de", "Deutsch"],
    ["en", "English"],
  ]);

  const themes = $derived<[Settings["theme"], string][]>([
    [null, app.t.systemTheme],
    ["light", app.t.light],
    ["dark", app.t.dark],
  ]);

  const tabs = $derived([
    ["general", app.t.general],
    ["activities", app.t.activities],
    ["services", app.t.services],
    ["favorites", app.t.favorites],
  ] as const);
  let tab = $state<"general" | "activities" | "services" | "favorites">("general");
</script>

<Dialog.Root open onOpenChange={(open) => !open && onclose()}>
  <Dialog.Content
    class="max-h-[calc(100dvh-2rem)] h-[40rem] grid-rows-[auto_auto_minmax(0,1fr)_auto] overflow-hidden sm:max-w-lg"
    showCloseButton={false}
  >
    <Dialog.Header>
      <Dialog.Title>{app.t.settings}</Dialog.Title>
    </Dialog.Header>

    <div class="bg-muted flex rounded-lg p-0.5" role="tablist">
      {#each tabs as [value, label] (value)}
        <button
          type="button"
          role="tab"
          class="focus-visible:ring-ring/50 aria-selected:bg-background min-w-0 flex-auto truncate rounded-md px-2 py-1 outline-none focus-visible:ring-3 aria-selected:shadow-xs"
          aria-selected={tab === value}
          onclick={() => (tab = value)}>{label}</button
        >
      {/each}
    </div>

    <!-- Der Rand lässt Platz für Fokusringe, die sonst abgeschnitten würden. -->
    <div class="-mx-1 flex min-h-0 min-w-0 flex-col gap-4 overflow-x-hidden overflow-y-auto p-1">
    {#if tab === "general"}

    <section class="flex items-center justify-between gap-4">
      <div class="min-w-0">
        <h3 class="font-medium">{app.t.account}</h3>
        <p class="text-muted-foreground truncate">{app.session?.email}</p>
      </div>
      <Button variant="outline" size="sm" onclick={() => app.logout()}>{app.t.logout}</Button>
    </section>

    <section class="flex flex-wrap items-center justify-between gap-2">
      <h3 class="font-medium">{app.t.language}</h3>
      <div class="flex gap-1">
        {#each languages as [value, label] (label)}
          <Button
            size="sm"
            variant={app.settings.language === value ? "secondary" : "ghost"}
            aria-pressed={app.settings.language === value}
            onclick={() => app.changeSettings({ language: value })}>{label}</Button
          >
        {/each}
      </div>
    </section>

    <section class="flex flex-wrap items-center justify-between gap-2">
      <h3 class="font-medium">{app.t.theme}</h3>
      <div class="flex gap-1" role="group" aria-label={app.t.theme}>
        {#each themes as [value, label] (label)}
          <Button
            size="sm"
            variant={app.settings.theme === value ? "secondary" : "ghost"}
            aria-pressed={app.settings.theme === value}
            onclick={() => app.changeSettings({ theme: value })}>{label}</Button
          >
        {/each}
      </div>
    </section>

    {#if desktop}
      <section class="grid gap-2">
        <h3 class="font-medium">{app.t.desktop}</h3>
        <label class="flex items-center gap-2 {desktop === 'unavailable' ? 'text-muted-foreground' : ''}">
          <input
            id="desktop-integration"
            type="checkbox"
            class="accent-primary size-4"
            checked={desktop === "enabled"}
            disabled={desktop === "unavailable"}
            onchange={(e) => toggleDesktop(e.currentTarget.checked)}
          />
          {app.t.desktopIntegration}
        </label>
        <p class="text-muted-foreground">
          {desktop === "unavailable" ? app.t.desktopUnavailable : app.t.desktopHint}
        </p>
        {#if needsRestart}
          <p class="font-medium" role="status">{app.t.desktopRestart}</p>
        {/if}
      </section>
    {/if}

    <section class="grid gap-2">
      <h3 class="font-medium">{app.t.weekView}</h3>
      <div class="flex flex-wrap items-center gap-2">
        <label for="day-start" class="mr-auto">{app.t.visibleHours}</label>
        <select
          id="day-start"
          class="bg-background focus-visible:ring-ring/50 h-8 rounded-lg border px-2 outline-none focus-visible:ring-3"
          value={app.settings.day_start}
          onchange={(e) => app.changeSettings({ day_start: Number(e.currentTarget.value) })}
        >
          {#each hours.filter((h) => h < app.settings.day_end) as hour (hour)}
            <option value={hour}>{hourLabel(hour)}</option>
          {/each}
        </select>
        –
        <select
          id="day-end"
          aria-label={app.t.end}
          class="bg-background focus-visible:ring-ring/50 h-8 rounded-lg border px-2 outline-none focus-visible:ring-3"
          value={app.settings.day_end}
          onchange={(e) => app.changeSettings({ day_end: Number(e.currentTarget.value) })}
        >
          {#each hours.filter((h) => h > app.settings.day_start) as hour (hour)}
            <option value={hour}>{hourLabel(hour)}</option>
          {/each}
        </select>
      </div>
      <label class="flex items-center gap-2">
        <input
          id="show-weekend"
          type="checkbox"
          class="accent-primary size-4"
          checked={app.settings.show_weekend}
          onchange={(e) => app.changeSettings({ show_weekend: e.currentTarget.checked })}
        />
        {app.t.showWeekend}
      </label>
      <p class="text-muted-foreground">{app.t.weekViewHint}</p>
    </section>

    {:else if tab === "activities"}
      <ActivitySettings />
    {:else if tab === "services"}
      <ServiceSettings />
    {:else}
      <FavoriteSettings />
    {/if}
    </div>

    <Dialog.Footer class="items-center sm:justify-between">
      <p class="text-muted-foreground min-w-0 text-xs break-all">
        {app.t.settingsFile}
        {app.settingsPath}
      </p>
      <Button variant="outline" onclick={onclose}>{app.t.close}</Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
