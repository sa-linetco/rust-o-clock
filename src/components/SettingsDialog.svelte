<script lang="ts">
  import { Button } from "$lib/components/ui/button";
  import * as Dialog from "$lib/components/ui/dialog";
  import { Input } from "$lib/components/ui/input";
  import { formatTime } from "../services/time";
  import { app } from "../stores/app.svelte";
  import type { Settings } from "../types";
  import ColorPicker from "./ColorPicker.svelte";

  let { onclose }: { onclose: () => void } = $props();

  let search = $state("");

  const hours = Array.from({ length: 25 }, (_, hour) => hour);
  const hourLabel = (hour: number) => (hour === 24 ? "24:00" : formatTime(hour * 60));

  const languages = $derived<[Settings["language"], string][]>([
    [null, app.t.systemLanguage],
    ["de", "Deutsch"],
    ["en", "English"],
  ]);

  const customers = $derived.by(() => {
    const words = search.toLowerCase().split(/\s+/).filter(Boolean);
    const byName = (a: { name: string }, b: { name: string }) =>
      a.name.localeCompare(b.name, app.language);
    return app.master.customers
      .filter((c) => c.active)
      .sort(byName)
      .map((customer) => ({
        customer,
        rows: [
          { id: null, name: app.t.noProject },
          ...app.master.projects
            .filter((p) => p.customers_id === customer.id && p.active && !p.completed)
            .sort(byName),
        ].filter((row) => {
          const label = `${customer.name} ${row.name}`.toLowerCase();
          return words.every((word) => label.includes(word));
        }),
      }))
      .filter((group) => group.rows.length);
  });

  /** Alles, was die Suche gerade zeigt */
  const listed = $derived(
    customers.flatMap(({ customer, rows }) =>
      rows.map((row): [number, number | null] => [customer.id, row.id]),
    ),
  );
</script>

<Dialog.Root open onOpenChange={(open) => !open && onclose()}>
  <Dialog.Content
    class="max-h-[calc(100dvh-2rem)] grid-rows-[auto_auto_auto_auto_minmax(0,1fr)_auto] overflow-x-hidden overflow-y-auto sm:max-w-lg"
    showCloseButton={false}
  >
    <Dialog.Header>
      <Dialog.Title>{app.t.settings}</Dialog.Title>
    </Dialog.Header>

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

    <section class="flex min-h-48 min-w-0 flex-col gap-2">
      <h3 class="font-medium">{app.t.activities}</h3>
      <p class="text-muted-foreground">{app.t.activitiesHint}</p>
      <div class="flex gap-1">
        <Input bind:value={search} placeholder={app.t.search} aria-label={app.t.search} />
        <Button variant="ghost" onclick={() => app.setVisible(listed, true)}>{app.t.showAll}</Button>
        <Button variant="ghost" onclick={() => app.setVisible(listed, false)}
          >{app.t.hideAll}</Button
        >
      </div>
      <div class="min-h-40 flex-1 overflow-y-auto">
        {#each customers as { customer, rows } (customer.id)}
          {const visible = $derived(rows.filter((row) => !app.isHidden(customer.id, row.id)).length)}
          <label class="flex items-center gap-2.5 pt-3 pb-1 pl-1 font-medium">
            <input
              type="checkbox"
              class="accent-primary size-4 shrink-0"
              aria-label="{app.t.showInSelection}: {customer.name}"
              checked={visible === rows.length}
              indeterminate={visible > 0 && visible < rows.length}
              onchange={(e) =>
                app.setVisible(
                  rows.map((row) => [customer.id, row.id]),
                  e.currentTarget.checked,
                )}
            />
            <span class="truncate">{customer.name}</span>
          </label>
          {#each rows as row (row.id)}
            {const hidden = $derived(app.isHidden(customer.id, row.id))}
            <div class="flex items-center gap-1 pl-7">
              <input
                type="checkbox"
                class="accent-primary size-4 shrink-0"
                aria-label="{app.t.showInSelection}: {customer.name} / {row.name}"
                checked={!hidden}
                onchange={(e) => app.setVisible([[customer.id, row.id]], e.currentTarget.checked)}
              />
              <ColorPicker
                customerId={customer.id}
                projectId={row.id}
                label="{customer.name} / {row.name}"
                class="hover:bg-muted focus-visible:ring-ring/50 flex min-w-0 flex-1 items-center gap-2.5 rounded-md px-1.5 py-1 text-left outline-none focus-visible:ring-3 focus-visible:ring-inset"
              >
                {#snippet children(color)}
                  <span class="size-4 shrink-0 rounded" style:background-color={color}></span>
                  <span
                    class="truncate {row.id === null || hidden ? 'text-muted-foreground' : ''}"
                    >{row.name}</span
                  >
                {/snippet}
              </ColorPicker>
            </div>
          {/each}
        {:else}
          <p class="text-muted-foreground py-4 text-center">{app.t.noMatches}</p>
        {/each}
      </div>
    </section>

    <Dialog.Footer class="items-center sm:justify-between">
      <p class="text-muted-foreground min-w-0 text-xs break-all">
        {app.t.settingsFile}
        {app.settingsPath}
      </p>
      <Button variant="outline" onclick={onclose}>{app.t.close}</Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
