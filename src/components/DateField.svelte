<script lang="ts">
  import { CalendarDate, type DateValue } from "@internationalized/date";
  import CalendarIcon from "@lucide/svelte/icons/calendar";
  import { Calendar } from "$lib/components/ui/calendar";
  import { Input } from "$lib/components/ui/input";
  import * as Popover from "$lib/components/ui/popover";
  import { type Day, formatDate, parseDate, toDay } from "../services/time";
  import { app } from "../stores/app.svelte";

  let {
    id,
    value = $bindable(),
    onchange,
  }: { id: string; value: string; onchange?: () => void } = $props();

  let open = $state(false);
  /** Per Tastatur geöffnet springt der Fokus in den Kalender, sonst tippt man einfach weiter. */
  let focusCalendar = $state(false);
  let field = $state<HTMLElement>();
  let input = $state<HTMLInputElement | null>(null);
  let content = $state<HTMLElement | null>(null);

  const today = toDay(new Date());
  const day = $derived(parseDate(value, new Date().getFullYear()));

  function toCalendar(day: Day): DateValue {
    const [year, month, date] = day.split("-").map(Number);
    return new CalendarDate(year, month, date);
  }

  /** Gezeigter Monat, folgt dem eingetippten Datum */
  let placeholder = $state.raw(toCalendar(today));
  $effect(() => {
    if (day) placeholder = toCalendar(day);
  });

  function show(withFocus: boolean) {
    focusCalendar = withFocus;
    open = true;
  }

  /** Der Kalender selbst würde den Knopf für den vorigen Monat fokussieren. */
  function onOpenAutoFocus(event: Event) {
    event.preventDefault();
    if (!focusCalendar) return;
    // Erst im nächsten Frame sind die Tage aufgebaut.
    requestAnimationFrame(() =>
      content?.querySelector<HTMLElement>('[data-bits-day][tabindex="0"]')?.focus(),
    );
  }

  function pick(date: DateValue | undefined) {
    if (!date) return;
    value = formatDate(date.toString());
    open = false;
    input?.focus();
    onchange?.();
  }

  function onkeydown(event: KeyboardEvent) {
    if (event.key !== "ArrowDown") return;
    event.preventDefault();
    show(true);
  }

  function onblur(event: FocusEvent) {
    if (day) value = formatDate(day);
    const target = event.relatedTarget as Node | null;
    if (target && !content?.contains(target) && !field?.contains(target)) open = false;
  }
</script>

<div class="relative" bind:this={field}>
  <Input
    {id}
    bind:ref={input}
    bind:value
    class="pr-8"
    aria-invalid={!day}
    autocomplete="off"
    onclick={() => show(false)}
    {onchange}
    {onkeydown}
    {onblur}
  />
  <button
    type="button"
    tabindex="-1"
    class="text-muted-foreground hover:text-foreground absolute inset-y-0 right-0 flex w-8 items-center justify-center"
    aria-label={app.t.openCalendar}
    onclick={() => (open ? (open = false) : show(true))}
  >
    <CalendarIcon class="size-4" />
  </button>
</div>

<Popover.Root bind:open>
  <Popover.Content
    bind:ref={content}
    customAnchor={field}
    align="start"
    class="w-auto p-0"
    trapFocus={focusCalendar}
    {onOpenAutoFocus}
    onCloseAutoFocus={(event) => event.preventDefault()}
    onInteractOutside={(event) =>
      field?.contains(event.target as Node) && event.preventDefault()}
    data-testid="calendar-popover"
  >
    <Calendar
      type="single"
      value={day ? toCalendar(day) : undefined}
      bind:placeholder
      onValueChange={pick}
      preventDeselect
      fixedWeeks
      locale={app.language}
      weekStartsOn={(app.session?.user.weekstart_monday ?? true) ? 1 : 0}
    />
  </Popover.Content>
</Popover.Root>
