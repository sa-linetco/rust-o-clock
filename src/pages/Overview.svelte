<script lang="ts">
  import ChevronLeft from "@lucide/svelte/icons/chevron-left";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import PlusIcon from "@lucide/svelte/icons/plus";
  import RefreshIcon from "@lucide/svelte/icons/refresh-cw";
  import SettingsIcon from "@lucide/svelte/icons/settings";
  import * as AlertDialog from "$lib/components/ui/alert-dialog";
  import { Button } from "$lib/components/ui/button";
  import EntryDialog from "../components/EntryDialog.svelte";
  import SettingsDialog from "../components/SettingsDialog.svelte";
  import WeekCalendar from "../components/WeekCalendar.svelte";
  import type { Span } from "../services/calendar";
  import { totalMinutes } from "../services/entries";
  import { type Day, formatDuration, toDate, toDay } from "../services/time";
  import { app } from "../stores/app.svelte";
  import type { Entry } from "../types";

  type Editing = { mode: "new" | "edit" | "duplicate"; entry?: Entry; slot?: Span };

  let editing = $state<Editing | null>(null);
  let deleting = $state<Entry | null>(null);
  let settingsOpen = $state(false);

  const title = $derived(
    new Intl.DateTimeFormat(app.language, {
      day: "numeric",
      month: "long",
      year: "numeric",
    }).formatRange(toDate(app.week[0]), toDate(app.week[6])),
  );

  let pointer: { x: number; y: number } | null = null;
  const trackPointer = (event: PointerEvent) =>
    (pointer = { x: event.clientX, y: event.clientY });

  /** Tagesspalte unter der Maus. Erst beim Einfügen ermittelt, stimmt so auch nach dem Blättern. */
  function dayUnderPointer(): Day | undefined {
    if (!pointer) return undefined;
    const element = document.elementFromPoint(pointer.x, pointer.y);
    return element?.closest<HTMLElement>("[data-day]")?.dataset.day;
  }

  function onkeydown(event: KeyboardEvent) {
    const target = event.target as HTMLElement;
    if (editing || deleting || settingsOpen || event.defaultPrevented) return;
    if (target.closest("input, textarea, [role=menu], [role=dialog]")) return;
    if (event.altKey || event.metaKey) return;
    if (event.ctrlKey) {
      const clipboardActions: Record<string, () => void> = {
        c: () => app.copy(false),
        x: () => app.copy(true),
        v: () => !event.repeat && app.paste(dayUnderPointer()),
      };
      const action = clipboardActions[event.key.toLowerCase()];
      if (action) {
        event.preventDefault();
        action();
      }
      return;
    }
    const actions: Record<string, () => void> = {
      n: () => (editing = { mode: "new" }),
      t: () => app.goTo(toDay(new Date())),
      r: () => app.refresh(),
      ArrowLeft: () => app.step(-1),
      ArrowRight: () => app.step(1),
      Escape: () => {
        // Nimmt das Ausschneiden zurück. Kopiertes bleibt, Esc schließt oft nur die Detailkarte.
        if (app.clipboard?.cut) app.clipboard = null;
        app.selectedId = null;
      },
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

<svelte:window
  {onkeydown}
  onpointermove={trackPointer}
  onpointerdown={trackPointer}
/>
<svelte:document onmouseleave={() => (pointer = null)} />

<header class="flex flex-wrap items-center gap-2 px-4 pt-4 pb-3">
  <div class="flex items-center">
    <Button
      variant="ghost"
      size="icon"
      aria-label={app.t.previousWeek}
      onclick={() => app.step(-1)}><ChevronLeft /></Button
    >
    <Button
      variant="ghost"
      size="icon"
      aria-label={app.t.nextWeek}
      onclick={() => app.step(1)}><ChevronRight /></Button
    >
  </div>
  <h1 class="min-w-0 truncate text-lg font-semibold" data-testid="title">{title}</h1>
  <Button variant="outline" size="sm" title="T" onclick={() => app.goTo(toDay(new Date()))}>
    {app.t.today}
  </Button>

  <div class="ml-auto flex items-center gap-1">
    <span class="text-muted-foreground mr-2 text-sm">
      {app.t.weekTotal}
      <span class="text-foreground font-semibold tabular-nums" data-testid="week-total"
        >{formatDuration(totalMinutes(app.weekEntries))}</span
      >
    </span>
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

<WeekCalendar
  oncreate={(slot) => (editing = { mode: "new", slot })}
  onedit={(entry) => (editing = { mode: "edit", entry })}
  onduplicate={(entry) => (editing = { mode: "duplicate", entry })}
  ondelete={(entry) => (deleting = entry)}
/>

{#if editing}
  <EntryDialog {...editing} onclose={() => (editing = null)} />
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
