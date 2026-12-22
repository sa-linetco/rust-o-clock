<script lang="ts">
  import { Button } from "$lib/components/ui/button";
  import { Input } from "$lib/components/ui/input";
  import { app } from "../stores/app.svelte";
  import ColorPicker from "./ColorPicker.svelte";

  let search = $state("");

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

  /** Everything the search currently shows */
  const listed = $derived(
    customers.flatMap(({ customer, rows }) =>
      rows.map((row): [number, number | null] => [customer.id, row.id]),
    ),
  );
</script>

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
