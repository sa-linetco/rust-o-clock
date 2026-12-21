<script lang="ts">
  import { untrack } from "svelte";
  import { Button } from "$lib/components/ui/button";
  import * as Dialog from "$lib/components/ui/dialog";
  import { Input } from "$lib/components/ui/input";
  import { Label } from "$lib/components/ui/label";
  import { Textarea } from "$lib/components/ui/textarea";
  import {
    absenceColor,
    HOLIDAY,
    OVERTIME,
    SICK,
    targetHoursBetween,
  } from "../services/absences";
  import { loadWorkSchedule } from "../services/backend";
  import { visibleOn } from "../services/colors";
  import { type Day, formatDate, parseDate } from "../services/time";
  import { app } from "../stores/app.svelte";
  import type { Absence, WorkSchedule } from "../types";

  let {
    absence,
    from: initialFrom,
    to: initialTo,
    onclose,
  }: { absence?: Absence; from: Day; to: Day; onclose: () => void } = $props();

  const kinds = $derived([
    { type: HOLIDAY, sickNote: false, label: app.t.absenceTypes[HOLIDAY - 1] },
    { type: OVERTIME, sickNote: false, label: app.t.absenceTypes[OVERTIME - 1] },
    { type: SICK, sickNote: false, label: app.t.absenceTypes[SICK - 1] },
    { type: SICK, sickNote: true, label: app.t.sickWithNote },
  ]);

  const openedAt = performance.now();
  const first = untrack(() => ({
    type: absence?.type ?? HOLIDAY,
    sickNote: absence?.sick_note ?? false,
    from: formatDate(absence?.date_since ?? initialFrom),
    to: formatDate(absence?.date_until ?? initialTo),
    hours: absence?.count_hours?.toLocaleString(app.language, { useGrouping: false }) ?? null,
    note: absence?.note ?? "",
  }));
  let type = $state(first.type);
  let sickNote = $state(first.sickNote);
  let from = $state(first.from);
  let to = $state(first.to);
  /** Von Hand eingetragen, `null` für den berechneten Wert */
  let ownHours = $state(first.hours);
  let note = $state(first.note);
  let busy = $state(false);
  let error = $state<string | null>(null);

  const year = new Date().getFullYear();
  const fromDay = $derived(parseDate(from, year));
  const toDay = $derived(parseDate(to, year));

  let schedules = $state.raw<Record<number, WorkSchedule>>({});
  const years = $derived.by(() => {
    if (type !== OVERTIME || !fromDay || !toDay) return [];
    const [start, end] = [Number(fromDay.slice(0, 4)), Number(toDay.slice(0, 4))];
    // Mehr als ein Jahreswechsel ist ein Tippfehler.
    return end - start > 1 ? [] : [...new Set([start, end])].filter((y) => y <= end);
  });
  $effect(() => {
    for (const y of years) {
      if (untrack(() => schedules[y])) continue;
      loadWorkSchedule(y).then(
        (schedule) => (schedules = { ...schedules, [y]: schedule }),
        (e) => (error = app.describe(e)),
      );
    }
  });

  const calculated = $derived.by(() => {
    const loaded = years.map((y) => schedules[y]);
    if (!fromDay || !toDay || !loaded.length || loaded.includes(undefined as never)) return null;
    return targetHoursBetween(fromDay, toDay, {
      target_hours: loaded[0].target_hours,
      holidays: loaded.flatMap((s) => s.holidays),
    });
  });
  const hours = $derived(
    ownHours ?? calculated?.toLocaleString(app.language, { useGrouping: false }) ?? "",
  );

  function datesChanged() {
    ownHours = null;
    if (fromDay && toDay && toDay < fromDay) to = from;
  }

  async function save(event?: Event) {
    event?.preventDefault();
    if (busy) return;
    const countHours = Number(hours.replace(",", "."));
    if (!fromDay || !toDay || toDay < fromDay || (type === OVERTIME && !(countHours > 0))) {
      error = app.t.fillAbsence;
      return;
    }
    busy = true;
    error = null;
    try {
      await app.saveAbsence(
        {
          type,
          date_since: fromDay,
          date_until: toDay,
          note: note.trim() || null,
          ...(type === SICK && { sick_note: sickNote }),
          ...(type === OVERTIME && { count_hours: countHours }),
        },
        absence?.id,
      );
      onclose();
    } catch (e) {
      error = app.describe(e);
    } finally {
      busy = false;
    }
  }
</script>

<Dialog.Root open onOpenChange={(open) => !open && onclose()}>
  <Dialog.Content
    onInteractOutside={(event) => performance.now() - openedAt < 500 && event.preventDefault()}
    class="max-h-[calc(100dvh-2rem)] overflow-x-hidden overflow-y-auto sm:max-w-md"
    showCloseButton={false}
    onkeydown={(event) => event.key === "Enter" && event.ctrlKey && save(event)}
  >
    <Dialog.Header>
      <Dialog.Title>{absence ? app.t.editAbsence : app.t.newAbsence}</Dialog.Title>
    </Dialog.Header>
    <form class="grid min-w-0 gap-4" onsubmit={save}>
      <div class="grid gap-2 sm:grid-cols-2" role="group" aria-label={app.t.absence}>
        {#each kinds as kind (kind.label)}
          {const selected = $derived(kind.type === type && kind.sickNote === (type === SICK && sickNote))}
          <Button
            variant="outline"
            class="h-10 justify-start aria-pressed:border-foreground aria-pressed:ring-foreground aria-pressed:ring-1"
            aria-pressed={selected}
            onclick={() => {
              type = kind.type;
              sickNote = kind.sickNote;
            }}
          >
            <span
              class="size-2.5 shrink-0 rounded-full"
              style:background-color={visibleOn(absenceColor(kind.type), app.dark)}
            ></span>
            {kind.label}
          </Button>
        {/each}
      </div>
      <div class="grid grid-cols-2 gap-4">
        <div class="grid gap-1.5">
          <Label for="absence-from">{app.t.from}</Label>
          <Input
            id="absence-from"
            bind:value={from}
            aria-invalid={!fromDay}
            onchange={datesChanged}
            onblur={() => fromDay && (from = formatDate(fromDay))}
          />
        </div>
        <div class="grid gap-1.5">
          <Label for="absence-to">{app.t.to}</Label>
          <Input
            id="absence-to"
            bind:value={to}
            aria-invalid={!toDay}
            onchange={datesChanged}
            onblur={() => toDay && (to = formatDate(toDay))}
          />
        </div>
      </div>
      {#if type === OVERTIME}
        <div class="grid gap-1.5">
          <Label for="absence-hours">{app.t.hoursTotal}</Label>
          <Input
            id="absence-hours"
            value={hours}
            oninput={(event) => (ownHours = event.currentTarget.value)}
          />
          {#if ownHours === null && calculated !== null}
            <p class="text-muted-foreground text-xs">{app.t.hoursHint}</p>
          {/if}
        </div>
      {/if}
      <div class="grid gap-1.5">
        <Label for="absence-note">{app.t.note}</Label>
        <Textarea id="absence-note" bind:value={note} rows={2} class="min-h-14" />
      </div>
      {#if error}<p role="alert" class="text-destructive text-sm">{error}</p>{/if}
      <Dialog.Footer>
        <Button variant="outline" onclick={onclose}>{app.t.cancel}</Button>
        <Button type="submit" disabled={busy} title="Ctrl+Enter">{app.t.save}</Button>
      </Dialog.Footer>
    </form>
  </Dialog.Content>
</Dialog.Root>
