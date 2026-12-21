<script lang="ts">
  import { untrack } from "svelte";
  import { Button } from "$lib/components/ui/button";
  import * as Dialog from "$lib/components/ui/dialog";
  import { Input } from "$lib/components/ui/input";
  import { Label } from "$lib/components/ui/label";
  import { Textarea } from "$lib/components/ui/textarea";
  import {
    type Activity,
    type EntryForm,
    recentActivities,
    spanMinutes,
    suggestTimes,
    toChanges,
    toForm,
    toNewEntry,
  } from "../services/entries";
  import type { Span } from "../services/calendar";
  import {
    formatDate,
    formatDuration,
    formatTime,
    parseDate,
    parseDuration,
    parseTime,
  } from "../services/time";
  import { app } from "../stores/app.svelte";
  import type { Entry } from "../types";
  import FavoriteButton from "./FavoriteButton.svelte";
  import Combobox, { type Option } from "./Combobox.svelte";

  let {
    mode,
    entry,
    slot,
    onclose,
  }: {
    mode: "new" | "edit" | "duplicate";
    entry?: Entry;
    /** Im Kalender gewählter Zeitraum */
    slot?: Span;
    onclose: () => void;
  } = $props();

  function initial() {
    const source = entry && toForm(entry);
    if (source && mode === "edit") return source;
    const day = slot?.day ?? source?.day ?? app.day;
    const [start, now] = slot
      ? [slot.start, slot.end % 1440]
      : suggestTimes(day, app.entriesByDay.get(day) ?? [], new Date());
    // Ein Duplikat behält die Dauer und schließt an den letzten Eintrag an.
    const end = source ? (start + spanMinutes(source.start, source.end)) % 1440 : now;
    return {
      customerId: source?.customerId ?? null,
      projectId: source?.projectId ?? null,
      serviceId: source?.serviceId ?? null,
      text: source?.text ?? "",
      billable: source?.billable ?? true,
      day,
      start,
      end,
    };
  }

  const first = untrack(initial);
  let customerId = $state(first.customerId);
  let projectId = $state(first.projectId);
  let serviceId = $state(first.serviceId);
  let text = $state(first.text);
  let billable = $state(first.billable);
  let date = $state(formatDate(first.day));
  let start = $state(formatTime(first.start));
  let end = $state(first.end === null ? "" : formatTime(first.end));
  let duration = $state(
    first.end === null ? "" : formatDuration(spanMinutes(first.start, first.end)),
  );
  let busy = $state(false);
  let error = $state<string | null>(null);

  const activity = $derived(customerId === null ? null : app.activity(customerId, projectId).value);
  const startMinutes = $derived(parseTime(start));
  const endMinutes = $derived(parseTime(end));
  const day = $derived(parseDate(date, new Date().getFullYear()));

  /** Ausgeblendetes erscheint nur, solange es ausgewählt ist. */
  const activityOptions = $derived.by((): Option[] => {
    const original = first.customerId && app.activity(first.customerId, first.projectId);
    const activities = app.activities.filter(
      (a) => a.value === activity || !app.isHidden(a.customerId, a.projectId),
    );
    if (original && !activities.some((a) => a.value === original.value)) activities.push(original);
    return activities.map((a) => ({ ...a, color: app.color(a.customerId, a.projectId) }));
  });

  const serviceOptions = $derived(
    app.master.services
      .filter((s) => s.active || s.id === first.serviceId)
      .map((s) => ({ value: String(s.id), label: s.name }))
      .sort((a, b) => a.label.localeCompare(b.label, app.language)),
  );

  const suggestions = $derived(
    untrack(() => mode) === "new"
      ? recentActivities(app.recent, 20)
          .filter(
            (a) =>
              !app.isHidden(a.customerId, a.projectId) &&
              app.activities.some((o) => o.value === app.activity(a.customerId, a.projectId).value) &&
              serviceOptions.some((o) => o.value === String(a.serviceId)),
          )
          .slice(0, 5)
      : [],
  );

  function chooseActivity(value: string) {
    const [customer, project] = value.split(":");
    customerId = Number(customer);
    projectId = project ? Number(project) : null;
    const source =
      app.master.projects.find((p) => p.id === projectId) ??
      app.master.customers.find((c) => c.id === customerId);
    billable = source?.billable_default ?? true;
  }

  const favorites = $derived(
    app.settings.favorites
      .map((f) => ({ ...f, activity: app.activity(f.customer_id, f.project_id) }))
      .filter((f) => app.activities.some((a) => a.value === f.activity.value)),
  );

  function applyFavorite(favorite: (typeof favorites)[number]) {
    chooseActivity(favorite.activity.value);
    const service = String(favorite.service_id);
    if (serviceOptions.some((o) => o.value === service)) serviceId = favorite.service_id;
  }

  function applySuggestion(activity: Activity) {
    ({ customerId, projectId, serviceId, text, billable } = activity);
  }

  function timesChanged() {
    if (startMinutes === null || endMinutes === null) return;
    duration = formatDuration(spanMinutes(startMinutes, endMinutes));
  }

  function durationChanged() {
    const minutes = parseDuration(duration);
    if (minutes !== null && startMinutes !== null) end = formatTime(startMinutes + minutes);
  }

  /** Bringt Kurzformen wie "930" beim Verlassen des Feldes in Normalform. */
  function normalize() {
    if (startMinutes !== null) start = formatTime(startMinutes);
    if (endMinutes !== null) end = formatTime(endMinutes);
    if (day) date = formatDate(day);
    timesChanged();
  }

  async function save(event?: Event) {
    event?.preventDefault();
    if (busy) return;
    if (
      !customerId ||
      !serviceId ||
      !day ||
      startMinutes === null ||
      endMinutes === null ||
      startMinutes === endMinutes
    ) {
      error = app.t.fillAll;
      return;
    }
    const form: EntryForm = {
      customerId,
      projectId,
      serviceId,
      text,
      billable,
      day,
      start: startMinutes,
      end: endMinutes,
    };
    busy = true;
    error = null;
    try {
      if (mode === "edit" && entry) await app.update(entry.id, toChanges(entry, form));
      else await app.create(toNewEntry(form, entry));
      onclose();
    } catch (e) {
      error = app.describe(e);
    } finally {
      busy = false;
    }
  }

  function onkeydown(event: KeyboardEvent) {
    if (event.key === "Enter" && event.ctrlKey) void save(event);
  }
</script>

<Dialog.Root open onOpenChange={(open) => !open && onclose()}>
  <Dialog.Content
    class="max-h-[calc(100dvh-2rem)] overflow-x-hidden overflow-y-auto sm:max-w-lg"
    showCloseButton={false}
    {onkeydown}
  >
    <Dialog.Header class="flex-row flex-wrap items-center justify-between gap-x-4">
      <Dialog.Title>{mode === "edit" ? app.t.editEntry : app.t.newEntry}</Dialog.Title>
      {#if favorites.length}
        <div class="flex flex-wrap gap-2.5 p-1" role="group" aria-label={app.t.favorites}>
          {#each favorites as favorite, i (i)}
            <FavoriteButton
              label={favorite.label}
              description={[favorite.activity.label, favorite.service].filter(Boolean).join(", ")}
              color={app.color(favorite.customer_id, favorite.project_id)}
              selected={favorite.activity.value === activity &&
                (favorite.service_id === null || favorite.service_id === serviceId)}
              onclick={() => applyFavorite(favorite)}
            />
          {/each}
        </div>
      {/if}
    </Dialog.Header>

    <form class="grid min-w-0 gap-4" onsubmit={save}>
      {#if suggestions.length}
        <div class="grid min-w-0 gap-1.5">
          <span class="text-muted-foreground text-xs">{app.t.recent}</span>
          <div class="flex min-w-0 flex-wrap gap-1.5">
            {#each suggestions as s (JSON.stringify(s))}
              <Button
                variant="outline"
                size="sm"
                class="max-w-full font-normal"
                data-testid="suggestion"
                title={app.activity(s.customerId, s.projectId).label}
                onclick={() => applySuggestion(s)}
              >
                <span
                  class="size-2 shrink-0 rounded-full"
                  style:background-color={app.color(s.customerId, s.projectId)}
                ></span>
                <span class="truncate">{s.text || app.activity(s.customerId, s.projectId).label}</span>
              </Button>
            {/each}
          </div>
        </div>
      {/if}

      <div class="grid min-w-0 gap-4 sm:grid-cols-[3fr_2fr]">
        <div class="grid min-w-0 gap-1.5">
          <Label for="activity">{app.t.customerProject}</Label>
          <Combobox
            id="activity"
            options={activityOptions}
            value={activity}
            onchange={chooseActivity}
          />
        </div>
        <div class="grid min-w-0 gap-1.5">
          <Label for="service">{app.t.service}</Label>
          <Combobox
            id="service"
            options={serviceOptions}
            value={serviceId === null ? null : String(serviceId)}
            onchange={(value) => (serviceId = Number(value))}
          />
        </div>
      </div>

      <div class="grid gap-1.5">
        <Label for="text">{app.t.description}</Label>
        <Textarea id="text" bind:value={text} rows={2} class="min-h-14" />
      </div>

      <div class="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div class="grid gap-1.5">
          <Label for="date">{app.t.date}</Label>
          <Input id="date" bind:value={date} aria-invalid={!day} onblur={normalize} />
        </div>
        <div class="grid gap-1.5">
          <Label for="start">{app.t.start}</Label>
          <Input
            id="start"
            bind:value={start}
            aria-invalid={startMinutes === null}
            oninput={timesChanged}
            onblur={normalize}
          />
        </div>
        <div class="grid gap-1.5">
          <Label for="end">{app.t.end}</Label>
          <Input
            id="end"
            bind:value={end}
            aria-invalid={end !== "" && endMinutes === null}
            oninput={timesChanged}
            onblur={normalize}
          />
        </div>
        <div class="grid gap-1.5">
          <Label for="duration">{app.t.duration}</Label>
          <Input
            id="duration"
            bind:value={duration}
            aria-invalid={duration !== "" && parseDuration(duration) === null}
            oninput={durationChanged}
            onblur={normalize}
          />
        </div>
      </div>
      {#if startMinutes !== null && endMinutes !== null && endMinutes < startMinutes}
        <p class="text-muted-foreground text-xs">{app.t.nextDayHint}</p>
      {/if}

      <label class="flex items-center gap-2 text-sm">
        <input type="checkbox" class="accent-primary size-4" bind:checked={billable} />
        {app.t.billable}
      </label>

      {#if error}<p role="alert" class="text-destructive text-sm">{error}</p>{/if}

      <Dialog.Footer>
        <Button variant="outline" onclick={onclose}>{app.t.cancel}</Button>
        <Button type="submit" disabled={busy} title="Ctrl+Enter">{app.t.save}</Button>
      </Dialog.Footer>
    </form>
  </Dialog.Content>
</Dialog.Root>
