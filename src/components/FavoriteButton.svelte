<script lang="ts">
  import { textColorOn } from "../services/colors";

  let {
    label,
    description,
    color,
    selected,
    onclick,
  }: {
    label: string;
    description: string;
    color: string;
    selected: boolean;
    onclick: () => void;
  } = $props();
</script>

<!-- The ring stands out from any project color in both light and dark mode. -->
<button
  type="button"
  class="ring-offset-popover h-9 min-w-9 rounded-full px-2.5 text-sm font-semibold ring-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-blue-500 aria-pressed:ring-3 {selected
    ? 'ring-foreground'
    : 'hover:brightness-110'}"
  style:background-color={color}
  style:color={textColorOn(color)}
  title={description}
  aria-label="{label}: {description}"
  aria-pressed={selected}
  data-testid="favorite"
  {onclick}>{label}</button
>
