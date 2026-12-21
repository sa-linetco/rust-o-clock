<script lang="ts">
  import { Button } from "$lib/components/ui/button";
  import { app } from "../stores/app.svelte";

  const services = $derived(
    app.master.services
      .filter((s) => s.active)
      .sort((a, b) => a.name.localeCompare(b.name, app.language)),
  );
</script>

<p class="text-muted-foreground">{app.t.servicesHint}</p>
<div class="flex gap-1">
  <Button variant="ghost" onclick={() => app.setServicesVisible(services, true)}
    >{app.t.showAll}</Button
  >
  <Button variant="ghost" onclick={() => app.setServicesVisible(services, false)}
    >{app.t.hideAll}</Button
  >
</div>
<div class="grid gap-2 pl-1">
  {#each services as service (service.id)}
    {const hidden = $derived(app.isServiceHidden(service.id))}
    <label class="flex items-center gap-2.5 {hidden ? 'text-muted-foreground' : ''}">
      <input
        type="checkbox"
        class="accent-primary size-4 shrink-0"
        aria-label="{app.t.showInSelection}: {service.name}"
        checked={!hidden}
        onchange={(e) => app.setServicesVisible([service], e.currentTarget.checked)}
      />
      <span class="min-w-0 break-words">{service.name}</span>
    </label>
  {/each}
</div>
