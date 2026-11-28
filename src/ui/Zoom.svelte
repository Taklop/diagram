<script lang="ts">
  import type { Editor, UIState } from '../editor';

  let { editor, ui }: { editor: Editor; ui: UIState } = $props();
</script>

<div class="zoom panel">
  {#if ui.frameMs !== null}
    <span class="ms" title="Time to draw the last frame">{ui.frameMs.toFixed(1)} ms</span>
  {/if}
  <button aria-label="Zoom out" onclick={() => editor.zoomBy(0.8)}>−</button>
  <button class="pct" title="Reset to 100% (Ctrl/⌘+0) · Shift+1 fits all" onclick={() => editor.setZoom(1)}>
    {Math.round(ui.zoom * 100)}%
  </button>
  <button aria-label="Zoom in" onclick={() => editor.zoomBy(1.25)}>+</button>
</div>

<style>
  .zoom {
    position: absolute;
    right: 20px;
    bottom: 32px;
    display: flex;
    align-items: center;
    font-size: 12px;
    font-weight: 500;
    border-radius: 10px;
    box-shadow: none;
  }
  button {
    height: 32px;
    min-width: 32px;
    border: 0;
    background: transparent;
    font-size: 16px;
    color: var(--ink-2);
  }
  .pct {
    min-width: 52px;
    font-size: 12px;
  }
  .ms {
    padding: 0 6px 0 10px;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
</style>
