<script lang="ts" module>
  import type { Absence } from "../types";

  export interface AbsenceActions {
    oneditabsence: (absence: Absence) => void;
    ondeleteabsence: (absence: Absence) => void;
  }
</script>

<script lang="ts">
  import PencilIcon from "@lucide/svelte/icons/pencil";
  import TrashIcon from "@lucide/svelte/icons/trash-2";
  import { Button } from "$lib/components/ui/button";
  import * as Popover from "$lib/components/ui/popover";
  import {
    absenceColor,
    APPROVED,
    DECLINED,
    isSupported,
    PENDING,
    SICK,
  } from "../services/absences";
  import { visibleOn } from "../services/colors";
  import { toDate } from "../services/time";
  import { app } from "../stores/app.svelte";

  let {
    absence,
    label,
    anchor,
    focus,
    onclose,
    oneditabsence,
    ondeleteabsence,
  }: {
    absence: Absence;
    label: string;
    anchor: HTMLElement;
    focus: boolean;
    onclose: () => void;
  } & AbsenceActions = $props();

  const period = $derived(
    new Intl.DateTimeFormat(app.language, {
      weekday: "short",
      day: "numeric",
      month: "long",
    }).formatRange(toDate(absence.date_since), toDate(absence.date_until)),
  );
  const status = $derived(
    { [PENDING]: app.t.pending, [APPROVED]: app.t.approved, [DECLINED]: app.t.declined }[
      absence.status
    ],
  );
  const canEdit = $derived(
    absence.manageable && isSupported(absence.type) && absence.status !== DECLINED,
  );
  const canDelete = $derived(absence.manageable || absence.status === PENDING);
  const deleteLabel = $derived(absence.status === PENDING ? app.t.withdraw : app.t.delete);

  /** Warum es keinen Knopf zum Bearbeiten gibt */
  const hint = $derived.by(() => {
    if (absence.manageable) return null;
    if (absence.status === APPROVED) return app.t.approvedLocked;
    return absence.status === PENDING && isSupported(absence.type) ? app.t.pendingLocked : null;
  });

  function run(action: (absence: Absence) => void) {
    action(absence);
    onclose();
  }
</script>

<Popover.Root open onOpenChange={(open) => !open && onclose()}>
  <Popover.Content
    customAnchor={anchor}
    side="bottom"
    align="start"
    trapFocus={false}
    onOpenAutoFocus={(event) => !focus && event.preventDefault()}
    onCloseAutoFocus={(event) => event.preventDefault()}
    class="w-80 gap-3 p-4"
    data-testid="absence-details"
    aria-label={label}
  >
    <div class="flex gap-2">
      <span
        class="w-1 shrink-0"
        style:background-color={visibleOn(absenceColor(absence.type), app.dark)}
      ></span>
      <div class="min-w-0">
        <p class="text-base leading-5 font-semibold">{label}</p>
        <p>{period}</p>
        <p class="text-muted-foreground text-xs">
          {[
            status,
            absence.count_hours && `${absence.count_hours.toLocaleString(app.language)} h`,
            absence.type === SICK && !absence.sick_note && app.t.withoutSickNote,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </div>
    </div>
    {#if absence.note}
      <p class="text-muted-foreground break-words whitespace-pre-line">{absence.note}</p>
    {/if}
    {#if canEdit || canDelete}
      <div class="flex gap-3">
        {#if canEdit}
          <Button
            variant="outline"
            class="h-9 w-12"
            aria-label={app.t.edit}
            title={app.t.edit}
            onclick={() => run(oneditabsence)}><PencilIcon /></Button
          >
        {/if}
        {#if canDelete}
          <Button
            variant="outline"
            class="h-9 min-w-12"
            aria-label={deleteLabel}
            title={deleteLabel}
            onclick={() => run(ondeleteabsence)}
            ><TrashIcon />{absence.status === PENDING ? deleteLabel : ""}</Button
          >
        {/if}
      </div>
    {/if}
    {#if hint}<p class="text-muted-foreground text-xs">{hint}</p>{/if}
  </Popover.Content>
</Popover.Root>
