<script lang="ts">
  import ChevronLeft from "@lucide/svelte/icons/chevron-left";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import PlusIcon from "@lucide/svelte/icons/plus";
  import RefreshIcon from "@lucide/svelte/icons/refresh-cw";
  import SettingsIcon from "@lucide/svelte/icons/settings";
  import * as AlertDialog from "$lib/components/ui/alert-dialog";
  import { Button } from "$lib/components/ui/button";
  import EntryDialog from "../components/EntryDialog.svelte";
  import EntryRow from "../components/EntryRow.svelte";
  import SettingsDialog from "../components/SettingsDialog.svelte";
  import WeekStrip from "../components/WeekStrip.svelte";
  import { totalMinutes } from "../services/entries";
  import { formatDuration, toDate, toDay } from "../services/time";
  import { app } from "../stores/app.svelte";
  import type { Entry } from "../types";

  type Editing = { mode: "new" | "edit" | "duplicate"; entry?: Entry };

  let editing = $state<Editing | null>(null);
  let deleting = $state<Entry | null>(null);
  let settingsOpen = $state(false);

  const isWeek = $derived(app.view === "week");
  const days = $derived(
    isWeek ? app.week.filter((day) => app.entriesByDay.get(day)?.length) : [app.day],
  );
  const longDate = $derived(
    new Intl.DateTimeFormat(app.language, { weekday: "long", day: "numeric", month: "long" }),
  );
  const title = $derived.by(() => {
    if (!isWeek) return longDate.format(toDate(app.day));
    const short = new Intl.DateTimeFormat(app.language, { day: "numeric", month: "short" });
    return short.formatRange(toDate(app.week[0]), toDate(app.week[6]));
  });

  function onkeydown(event: KeyboardEvent) {
    const target = event.target as HTMLElement;
    if (editing || deleting || settingsOpen || event.defaultPrevented) return;
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    if (target.closest("input, textarea, [role=menu], [role=dialog]")) return;
    const actions: Record<string, () => void> = {
      n: () => (editing = { mode: "new" }),
      t: () => app.goTo(toDay(new Date())),
      d: () => (app.view = "day"),
      w: () => (app.view = "week"),
      r: () => app.refresh(),
      ArrowLeft: () => app.step(-1),
      ArrowRight: () => app.step(1),
    };
    const action = actions[event.key];
    if (!action) return;
    event.preventDefault();
    action();
  }

  function confirmDelete() {
    if (deleting) void app.remove(deleting.id);
    deleting = null;
  }
</script>

<svelte:window {onkeydown} />

<header class="flex flex-wrap items-center gap-2 px-4 pt-4 pb-3">
  <div class="flex items-center">
    <Button
      variant="ghost"
      size="icon"
      aria-label={isWeek ? app.t.previousWeek : app.t.previousDay}
      onclick={() => app.step(-1)}><ChevronLeft /></Button
    >
    <Button
      variant="ghost"
      size="icon"
      aria-label={isWeek ? app.t.nextWeek : app.t.nextDay}
      onclick={() => app.step(1)}><ChevronRight /></Button
    >
  </div>
  <h1 class="min-w-0 truncate text-lg font-semibold" data-testid="title">{title}</h1>
  <Button variant="outline" size="sm" title="T" onclick={() => app.goTo(toDay(new Date()))}>
    {app.t.today}
  </Button>

  <div class="ml-auto flex items-center gap-1">
    <div class="bg-muted mr-1 flex rounded-lg p-0.5">
      {#each ["day", "week"] as const as view (view)}
        <button
          class="focus-visible:ring-ring/50 aria-pressed:bg-background rounded-md px-2.5 py-1 text-sm outline-none focus-visible:ring-3 aria-pressed:shadow-xs"
          aria-pressed={app.view === view}
          title={view === "day" ? "D" : "W"}
          onclick={() => (app.view = view)}>{app.t[view]}</button
        >
      {/each}
    </div>
    <Button
      variant="ghost"
      size="icon"
      aria-label={app.t.refresh}
      title="{app.t.refresh} (R)"
      onclick={() => app.refresh()}
      ><RefreshIcon class={app.loading ? "motion-safe:animate-spin" : ""} /></Button
    >
    <Button
      variant="ghost"
      size="icon"
      aria-label={app.t.settings}
      title={app.t.settings}
      onclick={() => (settingsOpen = true)}><SettingsIcon /></Button
    >
    <Button class="ml-1" title="N" onclick={() => (editing = { mode: "new" })}>
      <PlusIcon />{app.t.newEntry}
    </Button>
  </div>
</header>

<WeekStrip />

<main class="min-h-0 flex-1 overflow-y-auto px-4 pb-6">
  {#each days as day (day)}
    {const entries = $derived(app.entriesByDay.get(day) ?? [])}
    <section class="mx-auto max-w-4xl pt-4" data-testid="day-{day}">
      {#if isWeek}
        <h2 class="flex justify-between px-2 pb-1 text-sm font-medium">
          {longDate.format(toDate(day))}
          <span class="tabular-nums">{formatDuration(totalMinutes(entries))}</span>
        </h2>
      {/if}
      <ul class="divide-y">
        {#each entries as entry (entry.id)}
          <EntryRow
            {entry}
            onedit={() => (editing = { mode: "edit", entry })}
            onduplicate={() => (editing = { mode: "duplicate", entry })}
            ondelete={() => (deleting = entry)}
          />
        {/each}
      </ul>
    </section>
  {/each}
  {#if !days.some((day) => app.entriesByDay.get(day)?.length)}
    <p class="text-muted-foreground py-12 text-center text-sm">
      {app.loading ? app.t.loading : app.t.noEntries}
    </p>
  {/if}
</main>

{#if editing}
  <EntryDialog mode={editing.mode} entry={editing.entry} onclose={() => (editing = null)} />
{/if}
{#if settingsOpen}
  <SettingsDialog onclose={() => (settingsOpen = false)} />
{/if}

<AlertDialog.Root open={deleting !== null} onOpenChange={(open) => !open && (deleting = null)}>
  <AlertDialog.Content>
    <AlertDialog.Header>
      <AlertDialog.Title>{app.t.deleteTitle}</AlertDialog.Title>
      <AlertDialog.Description>{app.t.deleteHint}</AlertDialog.Description>
    </AlertDialog.Header>
    <AlertDialog.Footer>
      <AlertDialog.Cancel>{app.t.cancel}</AlertDialog.Cancel>
      <AlertDialog.Action variant="destructive" onclick={confirmDelete}
        >{app.t.delete}</AlertDialog.Action
      >
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>
