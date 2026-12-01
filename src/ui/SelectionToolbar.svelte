<script lang="ts">
  import { MOD, type Editor, type UIState } from '../editor';
  import { CORNERS, PALETTE, TEXT_SIZES, WEIGHTS, type Corner, type Heads, type Route, type Side, type Weight } from '../model';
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
  const headGlyphs: Record<Heads, string> = { end: '→', start: '←', both: '↔' };
  const headNames: Record<Heads, string> = { end: 'at the end', start: 'at the start', both: 'at both ends' };
  const weightNames: Record<Weight, string> = { s: 'thin line, small head', m: 'medium line and head', l: 'thick line, large head', xl: 'heaviest line and head' };

  const cornerNames = ['top left', 'top right', 'bottom right', 'bottom left'];
  const cornerLabels: Record<Corner, string> = { none: 'None', s: 'S', m: 'M', l: 'L' };
  let cornersOpen = $state(false);
  /** Which corners the radius buttons change, clockwise from top left. */
  let which = $state([true, true, true, true]);
  /** Radius shared by the chosen corners, if they all have the same one. */
  const radius = $derived.by(() => {
    const picked = (ui.corners ?? []).filter((_, i) => which[i]);
    return picked.length && picked.every((c) => c === picked[0]) ? picked[0] : null;
  });

  // While typing, only text controls show, and clicking them keeps the caret in the text box.
  const show = $derived(!ui.interacting && (!!ui.editing || (!!ui.selBox && ui.tool === 'select')));
  const box = $derived.by(() => {
    const e = ui.editing;
    return ui.selBox ?? (e && { minX: e.left, minY: e.top, maxX: e.left + e.width, maxY: e.top + e.height });
  });
  let width = $state(480);
  let height = $state(44);
  /**
   * Above the selection, else below it, so the bar never covers its resize handles; top of the canvas when neither fits.
   * `up`: pop-ups open above the bar, away from the selection, when there's room.
   */
  const pos = $derived.by(() => {
    const b = box;
    if (!b) return { x: 0, y: 0, up: false };
    const half = width / 2 + 8;
    const x = Math.min(Math.max((b.minX + b.maxX) / 2, half), Math.max(ui.vw - half, half));
    const above = b.minY - 16 - height;
    const below = b.maxY + 16;
    if (above >= 70) return { x, y: above, up: above - height - 6 >= 70 };
    if (below + height <= ui.vh - 80) return { x, y: below, up: false };
    return { x, y: 70, up: false };
  });
</script>

{#if show}
  <div
    class="bar panel"
    bind:offsetWidth={width}
    bind:offsetHeight={height}
    style:left="{pos.x}px"
    style:top="{pos.y}px"
    role="toolbar"
    aria-label="Selection"
    tabindex="-1"
    onmousedown={(e) => ui.editing && e.preventDefault()}
  >
    {#if !ui.editing}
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
    {#if ui.deepGroups}
      <button class="text" title="Ungroup every group in the selection, nested ones too" onclick={() => editor.ungroupAll()}>Ungroup all</button>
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
      <div class="sep"></div>
      <button class="text heads" aria-label="Arrow heads" title="Arrow head {headNames[ui.arrow.heads ?? 'end']}: click for the next (end, start, both)" onclick={() => editor.cycleHeads()}>{headGlyphs[ui.arrow.heads ?? 'end']}</button>
      {#each WEIGHTS as w (w)}
        <button class="text" class:on={ui.arrow.weight === w} aria-pressed={ui.arrow.weight === w} title="Line {w.toUpperCase()}: {weightNames[w]}" onclick={() => editor.setWeight(w)}>{w.toUpperCase()}</button>
      {/each}
    {/if}
    {#if ui.styles}
      <button aria-label="Dashed line" title="Dashed line" onclick={() => editor.toggleDash()}><Icon name="dash" size={18} /></button>
    {/if}
    {#if ui.hollow !== null}
      <button class:on={ui.hollow} aria-pressed={ui.hollow} aria-label="Outline only" title="Outline only (no fill)" onclick={() => editor.toggleHollow()}><span class="swatch hollow"></span></button>
    {/if}
    {#if ui.corners}
      <button class:on={cornersOpen} aria-expanded={cornersOpen} aria-label="Corner radius" title="Corner radius" onclick={() => (cornersOpen = !cornersOpen)}><Icon name="corner" size={18} /></button>
      {#if cornersOpen}
        <div class="corners panel" class:up={pos.up} role="group" aria-label="Corner radius">
          <div class="pick">
            {#each [0, 1, 3, 2] as i (i)}
              <button class="corner c{i}" class:on={which[i]} aria-pressed={which[i]} aria-label="Change the {cornerNames[i]} corner" title="{cornerNames[i]} corner" onclick={() => (which[i] = !which[i])}><span></span></button>
            {/each}
          </div>
          <div class="sep"></div>
          {#each CORNERS as c (c)}
            <button class="text" class:on={radius === c} aria-pressed={radius === c} disabled={!which.some(Boolean)} title="{cornerLabels[c]} radius" onclick={() => editor.setCorners(which, c)}>{cornerLabels[c]}</button>
          {/each}
        </div>
      {/if}
    {/if}
    {/if}

    {#if ui.text}
      {#if !ui.editing}<div class="sep"></div>{/if}
      {#each TEXT_SIZES as s (s)}
        <button class="text" class:on={ui.text.size === s} aria-pressed={ui.text.size === s} title="Text size {s.toUpperCase()} ({MOD}Shift+. / ,)" onclick={() => editor.setTextSize(s)}>{s.toUpperCase()}</button>
      {/each}
      <div class="sep"></div>
      <button class="text" class:on={!ui.text.bold} aria-pressed={!ui.text.bold} title="Regular" onclick={() => editor.setBold(false)}>Regular</button>
      <button class="text bold" class:on={ui.text.bold} aria-pressed={ui.text.bold} title="Bold ({MOD}B)" onclick={() => editor.setBold(true)}>Bold</button>
      <button class="text mono" class:on={ui.text.mono} aria-pressed={ui.text.mono} title="Roboto Mono" onclick={() => editor.toggleText('mono')}>Mono</button>
    {/if}

    {#if ui.styles}
      <div class="sep"></div>
      {#each PALETTE as s (s.stroke)}
        <button aria-label="Colour {s.stroke}" title="Colour" onclick={() => editor.setStyle(s)}>
          <span class="swatch" style:background={themeColor(s.fill, ui.theme)} style:border-color={themeColor(s.stroke, ui.theme)}></span>
        </button>
      {/each}
    {/if}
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
  .heads {
    font-size: 16px;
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
  .corners {
    position: absolute;
    top: calc(100% + 6px);
    left: 50%;
    transform: translateX(-50%);
    display: flex;
    align-items: center;
    gap: 2px;
    padding: 4px;
  }
  .corners.up {
    top: auto;
    bottom: calc(100% + 6px);
  }
  .pick {
    display: grid;
    grid-template-columns: 16px 16px;
    gap: 2px;
  }
  .corner {
    min-width: 16px;
    width: 16px;
    height: 16px;
    padding: 0;
    border-radius: 3px;
  }
  .corner span {
    width: 8px;
    height: 8px;
    border: 0 solid currentColor;
  }
  .c0 span {
    border-top-width: 2px;
    border-left-width: 2px;
    border-top-left-radius: 6px;
  }
  .c1 span {
    border-top-width: 2px;
    border-right-width: 2px;
    border-top-right-radius: 6px;
  }
  .c2 span {
    border-bottom-width: 2px;
    border-right-width: 2px;
    border-bottom-right-radius: 6px;
  }
  .c3 span {
    border-bottom-width: 2px;
    border-left-width: 2px;
    border-bottom-left-radius: 6px;
  }
  button:disabled {
    opacity: 0.4;
  }
</style>
