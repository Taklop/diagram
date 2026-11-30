<script lang="ts">
  import type { Editor, Tool, UIState } from '../editor';
  import Icon from './Icon.svelte';
  import type { IconName } from './icons';

  let { editor, ui }: { editor: Editor; ui: UIState } = $props();

  const tools: { tool: Tool; key: string; label: string; icon: IconName; gap?: boolean }[] = [
    { tool: 'select', key: 'V', label: 'Select', icon: 'select' },
    { tool: 'rect', key: 'R', label: 'Rectangle', icon: 'rect' },
    { tool: 'ellipse', key: 'O', label: 'Ellipse', icon: 'ellipse' },
    { tool: 'person', key: 'P', label: 'Person', icon: 'person' },
    { tool: 'cylinder', key: 'C', label: 'Cylinder', icon: 'cylinder' },
    { tool: 'document', key: 'D', label: 'Document', icon: 'document' },
    { tool: 'window', key: 'W', label: 'Window', icon: 'window' },
    { tool: 'text', key: 'T', label: 'Text', icon: 'text', gap: true },
    { tool: 'arrow', key: 'A', label: 'Arrow', icon: 'arrow', gap: true },
  ];
</script>

<div class="dock panel">
  {#each tools as t (t.tool)}
    <button
      class="tool"
      class:active={ui.tool === t.tool}
      title="{t.label} ({t.key})"
      aria-label="{t.label} ({t.key})"
      aria-pressed={ui.tool === t.tool}
      onclick={() => editor.setTool(t.tool)}
    >
      <Icon name={t.icon} />
      <span class="key">{t.key}</span>
    </button>
    {#if t.gap}<div class="sep"></div>{/if}
  {/each}
  <button
    class="snap"
    class:on={ui.snap}
    title="Snap to grid: 20, 10, 5 or off (G)"
    aria-pressed={ui.snap}
    onclick={() => editor.toggleSnap()}
  >
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      {#each [5, 12, 19] as y (y)}
        {#each [5, 12, 19] as x (x)}<circle cx={x} cy={y} r="1.6" />{/each}
      {/each}
    </svg>
    Snap {ui.snap ? ui.grid : 'off'}
  </button>
</div>

<style>
  .dock {
    position: absolute;
    left: 50%;
    bottom: 24px;
    transform: translateX(-50%);
    max-width: calc(100% - 32px);
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    align-items: center;
    gap: 2px;
    padding: 6px;
    border-radius: 16px;
  }
  .tool {
    position: relative;
    width: 44px;
    height: 44px;
    border: 0;
    border-radius: 10px;
    background: transparent;
    color: var(--ink-2);
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .tool:hover {
    background: var(--hover);
  }
  .tool.active {
    background: var(--ink);
    color: var(--on-ink);
  }
  .key {
    position: absolute;
    right: 4px;
    bottom: 2px;
    font-size: 9px;
    font-weight: 600;
    color: var(--muted);
  }
  .active .key {
    color: var(--on-ink-muted);
  }
  .sep {
    width: 1px;
    height: 24px;
    background: var(--line);
    margin: 0 4px;
  }
  .snap {
    height: 44px;
    padding: 0 12px;
    border: 0;
    border-radius: 10px;
    background: transparent;
    color: var(--ink-2);
    font-size: 12px;
    font-weight: 600;
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 92px;
  }
  .snap.on {
    background: var(--accent-soft);
    color: var(--accent);
  }
</style>
