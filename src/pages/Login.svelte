<script lang="ts">
  import { Button } from "$lib/components/ui/button";
  import { Input } from "$lib/components/ui/input";
  import { Label } from "$lib/components/ui/label";
  import { app } from "../stores/app.svelte";

  let user = $state(app.envUser ?? "");
  let key = $state("");
  let busy = $state(false);
  let error = $state<string | null>(null);

  /** Ohne Eingabe nimmt das Backend den Schlüssel aus der .env. */
  const keyFromEnv = $derived(app.envUser !== null && user.trim() === app.envUser);

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    busy = true;
    error = null;
    try {
      await app.login(user, key);
    } catch (e) {
      error = app.describe(e);
    } finally {
      busy = false;
    }
  }
</script>

<main class="m-auto w-full max-w-sm p-6">
  <h1 class="text-xl font-semibold">{app.t.loginTitle}</h1>
  <p class="text-muted-foreground mt-1 mb-6 text-sm">{app.t.loginHint}</p>
  <form class="grid gap-4" onsubmit={submit}>
    <div class="grid gap-1.5">
      <Label for="email">{app.t.email}</Label>
      <!-- svelte-ignore a11y_autofocus -->
      <Input id="email" type="email" bind:value={user} required autofocus autocomplete="off" />
    </div>
    <div class="grid gap-1.5">
      <Label for="key">{app.t.apiKey}</Label>
      <Input
        id="key"
        type="password"
        bind:value={key}
        required={!keyFromEnv}
        placeholder={keyFromEnv ? app.t.keyFromEnv : undefined}
        autocomplete="off"
      />
    </div>
    {#if error}<p role="alert" class="text-destructive text-sm">{error}</p>{/if}
    <Button type="submit" disabled={busy}>{busy ? app.t.connecting : app.t.connect}</Button>
    {#if app.error}
      <Button variant="ghost" onclick={() => app.start()}>{app.t.retry}</Button>
    {/if}
  </form>
</main>
