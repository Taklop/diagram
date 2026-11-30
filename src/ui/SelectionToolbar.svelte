<script lang="ts">
  import { MOD, type Editor, type UIState } from '../editor';
  import { PALETTE } from '../model';
  import { themeColor } from '../theme';
  import type { AlignMode } from '../snap';
  import Icon from './Icon.svelte';
  import type { IconName } from './icons';

  let { editor, ui }: { editor: Editor; ui: UIState } = $props();

  const aligns: { mode: AlignMode; icon: IconName; label: string }[] = [
    { mode: 'left', icon: 'alignLeft', label: 'Align left (Alt+A)' },
    { mode: 'centerX', icon: 'alignCenter', label: 'Align centre (Alt+C)' },
    { mode: 'right', icon: 'alignRight', label: 'Align right (Alt+D)' },
    { mode: 'top', icon: 'alignTop', label: 'Align top (Alt+W)' },
    { mode: 'middle', icon: 'alignMiddle', label: 'Align middle (Alt+M)' },
    { mode: 'bottom', icon: 'alignBottom', label: 'Align bottom (Alt+S)' },
  ];

  const show = $derived(!!ui.selBox && !ui.interacting && !ui.editing && ui.tool === 'select');
  const pos = $derived.by(() => {
    const b = ui.selBox;
    if (!b) return { x: 0, y: 0 };
    const x = Math.min(Math.max((b.minX + b.maxX) / 2, 240), Math.max(ui.vw - 240, 240));
    const above = b.minY - 60;
    return { x, y: above > 70 ? above : b.maxY + 16 };
  });
</script>

{#if show}
  <div class="bar panel" style:left="{pos.x}px" style:top="{pos.y}px" role="toolbar" aria-label="Selection">
    {#if ui.selCount >= 2}
      {#each aligns as a (a.mode)}
        <button aria-label={a.label} title={a.label} onclick={() => editor.align(a.mode)}><Icon name={a.icon} size={18} /></button>
      {/each}
      {#if ui.selCount >= 3}
        <button aria-label="Space evenly across (Alt+H)" title="Space evenly across (Alt+H)" onclick={() => editor.distribute('x')}><Icon name="distH" size={18} /></button>
        <button aria-label="Space evenly down (Alt+V)" title="Space evenly down (Alt+V)" onclick={() => editor.distribute('y')}><Icon name="distV" size={18} /></button>
      {/if}
      <div class="sep"></div>
    {/if}

    <button aria-label="Forward (])" title="Forward (])  ·  Shift+] to front" onclick={() => editor.reorder('forward')}><Icon name="forward" size={18} /></button>
    <button aria-label="Backward ([)" title="Backward ([)  ·  Shift+[ to back" onclick={() => editor.reorder('backward')}><Icon name="backward" size={18} /></button>

    {#if ui.selCount >= 2}
      <button class="text" title="Group ({MOD}G)" onclick={() => editor.groupSelection()}>Group</button>
    {/if}
    {#if ui.hasGroup}
      <button class="text" title="Ungroup ({MOD}Shift+G)" onclick={() => editor.ungroupSelection()}>Ungroup</button>
    {/if}
    {#if ui.hasArrow}
      <button aria-label="Straight or elbow" title="Straight / elbow" onclick={() => editor.toggleRoute()}><Icon name="elbow" size={18} /></button>
    {/if}
    <button aria-label="Dashed line" title="Dashed line" onclick={() => editor.toggleDash()}><Icon name="dash" size={18} /></button>

    {#if ui.text}
      <div class="sep"></div>
      <button class="text" aria-label="Smaller text" title="Smaller text ({MOD}Shift+,)" onclick={() => editor.stepFontSize(-1)}>−</button>
      <input
        class="size"
        type="number"
        min="1"
        max="400"
        aria-label="Text size"
        title="Text size"
        placeholder="–"
        value={ui.text.size ?? ''}
        onchange={(e) => editor.setFontSize(e.currentTarget.valueAsNumber)}
        onkeydown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      />
      <button class="text" aria-label="Larger text" title="Larger text ({MOD}Shift+.)" onclick={() => editor.stepFontSize(1)}>+</button>
      <button class="text bold" class:on={ui.text.bold} aria-pressed={ui.text.bold} title="Bold ({MOD}B)" onclick={() => editor.toggleText('bold')}>B</button>
      <button class="text mono" class:on={ui.text.mono} aria-pressed={ui.text.mono} title="Monospace" onclick={() => editor.toggleText('mono')}>Mono</button>
    {/if}

    <div class="sep"></div>
    {#each PALETTE as s (s.stroke)}
      <button aria-label="Colour {s.stroke}" title="Colour" onclick={() => editor.setStyle(s)}>
        <span class="swatch" style:background={themeColor(s.fill, ui.theme)} style:border-color={themeColor(s.stroke, ui.theme)}></span>
      </button>
    {/each}
  </div>
{/if}

<style>
  .bar {
    position: absolute;
    transform: translateX(-50%);
    display: flex;
    align-items: center;
    gap: 2px;
    padding: 4px;
    white-space: nowrap;
  }
  button {
    min-width: 32px;
    height: 32px;
    border: 0;
    border-radius: 8px;
    background: transparent;
    color: var(--ink-2);
    display: flex;
    align-items: center;
    justify-content: center;
  }
  button:hover {
    background: var(--hover);
  }
  .text {
    padding: 0 8px;
    font-size: 12px;
    font-weight: 500;
  }
  .text.on {
    background: var(--accent-soft);
    color: var(--accent);
  }
  .bold {
    font-weight: 800;
  }
  .mono {
    font-family: ui-monospace, 'SF Mono', Menlo, Consolas, monospace;
  }
  .size {
    width: 44px;
    height: 28px;
    box-sizing: border-box;
    border: 1px solid var(--line);
    border-radius: 6px;
    background: transparent;
    color: var(--ink);
    font: inherit;
    font-size: 12px;
    text-align: center;
    -moz-appearance: textfield;
    appearance: textfield;
  }
  .size::-webkit-inner-spin-button,
  .size::-webkit-outer-spin-button {
    -webkit-appearance: none;
    margin: 0;
  }
  .sep {
    width: 1px;
    height: 20px;
    background: var(--line);
    margin: 0 4px;
  }
  .swatch {
    width: 16px;
    height: 16px;
    border-radius: 50%;
    border: 1.5px solid;
    box-sizing: border-box;
  }
</style>
