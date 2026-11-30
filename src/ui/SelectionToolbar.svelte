<script lang="ts">
  import { MOD, type Editor, type UIState } from '../editor';
  import { PALETTE, TEXT_SIZES, type Route, type Side } from '../model';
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

  const routes: { route: Route; icon: IconName; label: string }[] = [
    { route: 'straight', icon: 'straight', label: 'Straight' },
    { route: 'elbow', icon: 'elbow', label: 'Elbow' },
    { route: 'loop', icon: 'loop', label: 'U-shape' },
  ];
  const sides: { side: Side; glyph: string }[] = [
    { side: 'left', glyph: '←' },
    { side: 'right', glyph: '→' },
    { side: 'top', glyph: '↑' },
    { side: 'bottom', glyph: '↓' },
  ];

  const show = $derived(!!ui.selBox && !ui.interacting && !ui.editing && ui.tool === 'select');
  let width = $state(480);
  let height = $state(44);
  /** Above the selection, else below it, so the bar never covers its resize handles; top of the canvas when neither fits. */
  const pos = $derived.by(() => {
    const b = ui.selBox;
    if (!b) return { x: 0, y: 0 };
    const half = width / 2 + 8;
    const x = Math.min(Math.max((b.minX + b.maxX) / 2, half), Math.max(ui.vw - half, half));
    const above = b.minY - 16 - height;
    const below = b.maxY + 16;
    if (above >= 70) return { x, y: above };
    if (below + height <= ui.vh - 80) return { x, y: below };
    return { x, y: 70 };
  });
</script>

{#if show}
  <div class="bar panel" bind:offsetWidth={width} bind:offsetHeight={height} style:left="{pos.x}px" style:top="{pos.y}px" role="toolbar" aria-label="Selection">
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
    {#if ui.arrow}
      <div class="sep"></div>
      {#each routes as r (r.route)}
        <button class:on={ui.arrow.route === r.route} aria-pressed={ui.arrow.route === r.route} aria-label="{r.label} arrow" title="{r.label} arrow" onclick={() => editor.setRoute(r.route)}><Icon name={r.icon} size={18} /></button>
      {/each}
      {#if ui.arrow.route === 'loop'}
        {#each sides as s (s.side)}
          <button class="text" class:on={ui.arrow.side === s.side} aria-pressed={ui.arrow.side === s.side} aria-label="Loop round the {s.side}" title="Loop round the {s.side}" onclick={() => editor.setRoute('loop', s.side)}>{s.glyph}</button>
        {/each}
      {/if}
    {/if}
    <button aria-label="Dashed line" title="Dashed line" onclick={() => editor.toggleDash()}><Icon name="dash" size={18} /></button>
    {#if ui.hollow !== null}
      <button class:on={ui.hollow} aria-pressed={ui.hollow} aria-label="Outline only" title="Outline only (no fill)" onclick={() => editor.toggleHollow()}><span class="swatch hollow"></span></button>
    {/if}

    {#if ui.text}
      <div class="sep"></div>
      {#each TEXT_SIZES as s (s)}
        <button class="text" class:on={ui.text.size === s} aria-pressed={ui.text.size === s} title="Text size {s.toUpperCase()} ({MOD}Shift+. / ,)" onclick={() => editor.setTextSize(s)}>{s.toUpperCase()}</button>
      {/each}
      <div class="sep"></div>
      <button class="text" class:on={!ui.text.bold} aria-pressed={!ui.text.bold} title="Regular" onclick={() => editor.setBold(false)}>Regular</button>
      <button class="text bold" class:on={ui.text.bold} aria-pressed={ui.text.bold} title="Bold ({MOD}B)" onclick={() => editor.setBold(true)}>Bold</button>
      <button class="text mono" class:on={ui.text.mono} aria-pressed={ui.text.mono} title="Roboto Mono" onclick={() => editor.toggleText('mono')}>Mono</button>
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
    flex-wrap: wrap;
    width: max-content;
    max-width: calc(100vw - 16px);
    box-sizing: border-box;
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
  button.on {
    background: var(--accent-soft);
    color: var(--accent);
  }
  .bold {
    font-weight: 700;
  }
  .mono {
    font-family: 'Roboto Mono', ui-monospace, Menlo, Consolas, monospace;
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
  .swatch.hollow {
    border-color: currentColor;
    background: transparent;
  }
</style>
