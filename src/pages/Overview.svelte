<script lang="ts">
  import ChevronLeft from "@lucide/svelte/icons/chevron-left";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import RefreshIcon from "@lucide/svelte/icons/refresh-cw";
  import AbsenceIcon from "@lucide/svelte/icons/calendar-off";
  import SettingsIcon from "@lucide/svelte/icons/settings";
  import * as AlertDialog from "$lib/components/ui/alert-dialog";
  import { Button } from "$lib/components/ui/button";
  import AbsenceDialog from "../components/AbsenceDialog.svelte";
  import Balance from "../components/Balance.svelte";
  import TimeSummary from "../components/TimeSummary.svelte";
  import EntryDialog from "../components/EntryDialog.svelte";
  import SettingsDialog from "../components/SettingsDialog.svelte";
  import WeekCalendar from "../components/WeekCalendar.svelte";
  import type { Span } from "../services/calendar";
  import { totalMinutes } from "../services/entries";
  import { type Day, formatDuration, toDate, toDay } from "../services/time";
  import { app } from "../stores/app.svelte";
  import type { Absence, Entry } from "../types";

  type Editing = { mode: "new" | "edit" | "duplicate"; entry?: Entry; slot?: Span };

  let editing = $state<Editing | null>(null);
  let editingAbsence = $state<{ absence?: Absence; from: Day; to: Day } | null>(null);
  let deleting = $state<{ entry: Entry } | { absence: Absence } | null>(null);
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

  /** Day column under the mouse. Looked up when pasting, so it is right even after changing weeks. */
  function dayUnderPointer(): Day | undefined {
    if (!pointer) return undefined;
    const element = document.elementFromPoint(pointer.x, pointer.y);
    return element?.closest<HTMLElement>("[data-day]")?.dataset.day;
  }

  function onkeydown(event: KeyboardEvent) {
    const target = event.target as HTMLElement;
    if (editing || editingAbsence || deleting || settingsOpen || event.defaultPrevented) return;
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
        // Undoes cutting. Copied entries stay, since Esc often just closes the details card.
        if (app.clipboard?.cut) app.clipboard = null;
        app.select(null);
      },
    };
    const action = actions[event.key];
    if (!action) return;
    event.preventDefault();
    action();
  }

  const deletesAbsence = $derived(deleting !== null && "absence" in deleting);

  function confirmDelete() {
    if (deleting && "entry" in deleting) void app.remove(deleting.entry.id);
    else if (deleting) void app.removeAbsence(deleting.absence.id);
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
    <TimeSummary
      booked={totalMinutes(app.weekEntries)}
      balance={app.weekBalance}
      deducted={app.weekBreak}
      class="text-muted-foreground focus-visible:ring-ring/50 mr-2 cursor-default rounded-sm text-sm outline-none focus-visible:ring-3"
      data-testid="week-summary"
    >
      {app.t.weekTotal}
      <span class="text-foreground font-semibold tabular-nums" data-testid="week-total"
        >{formatDuration(totalMinutes(app.weekEntries))}</span
      >
      <Balance minutes={app.weekBalance} deducted={app.weekBreak} />
    </TimeSummary>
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
    <Button
      variant="outline"
      class="ml-1"
      onclick={() => (editingAbsence = { from: app.defaultDay, to: app.defaultDay })}
    >
      <AbsenceIcon />{app.t.absence}
    </Button>
  </div>
</header>

<WeekCalendar
  oncreate={(slot) => (editing = { mode: "new", slot })}
  onedit={(entry) => (editing = { mode: "edit", entry })}
  onduplicate={(entry) => (editing = { mode: "duplicate", entry })}
  ondelete={(entry) => (deleting = { entry })}
  oncreateabsence={(from, to) => (editingAbsence = { from, to })}
  oneditabsence={(absence) =>
    (editingAbsence = { absence, from: absence.date_since, to: absence.date_until })}
  ondeleteabsence={(absence) => (deleting = { absence })}
/>

{#if editing}
  <EntryDialog {...editing} onclose={() => (editing = null)} />
{/if}
{#if editingAbsence}
  <AbsenceDialog {...editingAbsence} onclose={() => (editingAbsence = null)} />
{/if}
{#if settingsOpen}
  <SettingsDialog onclose={() => (settingsOpen = false)} />
{/if}

<AlertDialog.Root open={deleting !== null} onOpenChange={(open) => !open && (deleting = null)}>
  <AlertDialog.Content>
    <AlertDialog.Header>
      <AlertDialog.Title>
        {deletesAbsence ? app.t.deleteAbsenceTitle : app.t.deleteTitle}
      </AlertDialog.Title>
      <AlertDialog.Description>
        {deletesAbsence ? app.t.deleteAbsenceHint : app.t.deleteHint}
      </AlertDialog.Description>
    </AlertDialog.Header>
    <AlertDialog.Footer>
      <AlertDialog.Cancel>{app.t.cancel}</AlertDialog.Cancel>
      <AlertDialog.Action variant="destructive" onclick={confirmDelete}
        >{app.t.delete}</AlertDialog.Action
      >
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>
