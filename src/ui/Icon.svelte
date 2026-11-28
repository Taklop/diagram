<script lang="ts">
  import { ICONS, type IconName } from './icons';

  let { name, size = 20 }: { name: IconName; size?: number } = $props();
</script>

<svg class="icon" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
  {#each ICONS[name] as d (d)}
    <path {d} />
  {/each}
</svg>
