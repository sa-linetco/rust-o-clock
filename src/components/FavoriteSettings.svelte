<script lang="ts">
  import ArrowUpIcon from "@lucide/svelte/icons/arrow-up";
  import TrashIcon from "@lucide/svelte/icons/trash-2";
  import { Button } from "$lib/components/ui/button";
  import { Input } from "$lib/components/ui/input";
  import { textColorOn } from "../services/colors";
  import { app } from "../stores/app.svelte";
  import Combobox from "./Combobox.svelte";

  const MAX_LABEL = 12;

  const activityOptions = $derived(
    app.activities.map((a) => ({ ...a, color: app.color(a.customerId, a.projectId) })),
  );
  const serviceOptions = $derived([
    { value: "", label: app.t.noService },
    ...app.master.services
      .filter((s) => s.active)
      .map((s) => ({ value: String(s.id), label: s.name }))
      .sort((a, b) => a.label.localeCompare(b.label, app.language)),
  ]);

  function add(value: string) {
    const activity = app.activities.find((a) => a.value === value);
    if (activity) void app.addFavorite(activity);
  }
</script>

<p class="text-muted-foreground">{app.t.favoritesHint}</p>
<ul class="grid gap-3">
  {#each app.settings.favorites as favorite, i (i)}
    {const color = $derived(app.color(favorite.customer_id, favorite.project_id))}
    {const name = $derived(app.activity(favorite.customer_id, favorite.project_id).label)}
    <li class="grid min-w-0 gap-1.5" data-testid="favorite-row">
      <span class="truncate font-medium">{name}</span>
      <div class="flex min-w-0 items-center gap-1.5">
        <Input
          class="w-28 shrink-0 rounded-full text-center font-semibold"
          style="background-color: {color}; color: {textColorOn(color)}"
          aria-label="{app.t.favoriteLabel}: {name}"
          maxlength={MAX_LABEL}
          value={favorite.label}
          onchange={(event) => {
            void app.changeFavorite(i, { label: event.currentTarget.value });
            event.currentTarget.value = app.settings.favorites[i].label;
          }}
        />
        <div class="min-w-0 flex-1">
          <Combobox
            id="favorite-service-{i}"
            options={serviceOptions}
            value={String(favorite.service_id ?? "")}
            onchange={(value) =>
              app.changeFavorite(i, { service_id: value ? Number(value) : null })}
          />
        </div>
        <Button
          variant="ghost"
          size="icon"
          disabled={i === 0}
          aria-label="{app.t.moveUp}: {name}"
          title={app.t.moveUp}
          onclick={() => app.moveFavoriteUp(i)}><ArrowUpIcon /></Button
        >
        <Button
          variant="ghost"
          size="icon"
          aria-label="{app.t.removeFavorite}: {name}"
          title={app.t.removeFavorite}
          onclick={() => app.removeFavorite(i)}><TrashIcon /></Button
        >
      </div>
    </li>
  {/each}
</ul>
<Combobox
  id="favorite-add"
  options={activityOptions}
  value={null}
  placeholder={app.t.addFavorite}
  onchange={add}
/>
