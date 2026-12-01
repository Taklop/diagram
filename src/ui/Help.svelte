<script lang="ts">
  import { MOD } from '../editor';
  import { editable } from '../input';

  let open = $state(false);

  /** Every key and gesture, grouped the way you'd look for them. */
  const sections: { title: string; rows: [string, string][] }[] = [
    {
      title: 'Tools',
      rows: [
        ['V', 'Select'],
        ['R O P C D W', 'Rectangle, ellipse, person, cylinder, document, window'],
        ['T', 'Text'],
        ['A', 'Arrow'],
        ['G', 'Snap to grid: 20 → 10 → 5 → off'],
      ],
    },
    {
      title: 'Create',
      rows: [
        ['Drag / click', 'Draw a shape, or place one at the default size'],
        ['Double-click canvas', 'Add text'],
        ['Drag from a shape', 'With the arrow tool: an arrow that stays attached'],
        ['Hold Alt', 'Place, move and resize freely, off the grid'],
      ],
    },
    {
      title: 'Select',
      rows: [
        ['Click / Shift+click', 'Select / add or remove'],
        ['Drag on empty canvas', 'Select everything in the box (Shift adds)'],
        ['Tab / Shift+Tab', 'Next / previous item'],
        [`${MOD}A`, 'Select all'],
        ['Enter / double-click', 'Edit the label, or go inside a group'],
        ['Esc', 'Leave the group / clear the selection'],
      ],
    },
    {
      title: 'Edit',
      rows: [
        ['Delete / Backspace', 'Delete'],
        ['Arrows (Shift)', 'Nudge 1px (one grid step)'],
        [`${MOD}Z / ${MOD}Shift+Z`, 'Undo / redo'],
        [`${MOD}D`, 'Duplicate'],
        [`${MOD}C / X / V`, 'Copy / cut / paste'],
        [`${MOD}G / ${MOD}Shift+G`, 'Group / ungroup'],
        ['] / [', 'Forward / backward'],
        ['Shift+] / Shift+[', 'To the front / back'],
        [`${MOD}drag a handle`, 'Resize keeping the proportions'],
      ],
    },
    {
      title: 'Arrange',
      rows: [
        ['Alt+A / C / D', 'Align left / centre / right'],
        ['Alt+W / M / S', 'Align top / middle / bottom'],
        ['Alt+H / Alt+V', 'Space evenly across / down'],
      ],
    },
    {
      title: 'Text',
      rows: [
        [`${MOD}B`, 'Regular / bold'],
        [`${MOD}Shift+. / ,`, 'Text size up / down'],
      ],
    },
    {
      title: 'Arrows',
      rows: [
        ['Drag an end onto a shape', 'Attach it'],
        [`${MOD}drag an end`, 'Place it exactly: no grid, no attaching'],
        ['Shift+drag an end', 'Keep the arrow horizontal, vertical or at 45°'],
        ['Drag a segment’s bar', 'Reroute an elbow or U arrow'],
        ['Toolbar → ← ↔', 'Head at the end, the start, or both'],
        ['Toolbar S / M / L / XL', 'Line weight and head size'],
      ],
    },
    {
      title: 'View',
      rows: [
        ['Space-drag, middle-drag, scroll', 'Pan'],
        [`${MOD}scroll, pinch`, 'Zoom'],
        [`${MOD}+ / ${MOD}−`, 'Zoom in / out'],
        [`${MOD}0`, '100%'],
        ['Shift+1 / Shift+2', 'Fit everything / the selection'],
      ],
    },
    {
      title: 'Tabs',
      rows: [
        ['Alt+T', 'New tab'],
        ['Alt+1 … 9', 'Switch to tab 1 … 9'],
        ['Double- or right-click', 'Rename a tab'],
        ['Middle-click', 'Close a tab'],
      ],
    },
    {
      title: 'Files',
      rows: [
        [`${MOD}S`, 'Save changes to the linked JSON file'],
        ['Ctrl+Alt+C', 'Copy as image: P or Enter for PNG, S for SVG'],
        ['Drop files', 'Open JSON files or zips, each in its own tab'],
        ['?', 'This help'],
      ],
    },
  ];

  // Capture phase: while open, keys don't reach the canvas (R would switch tools behind the dialog).
  function onKey(e: KeyboardEvent) {
    if (open) {
      e.stopImmediatePropagation();
      if (e.key === 'Escape' || e.key === '?') open = false;
    } else if (e.key === '?' && !e.ctrlKey && !e.metaKey && !e.altKey && !editable(e.target)) {
      e.stopImmediatePropagation();
      open = true;
    }
  }
</script>

<svelte:window onkeydowncapture={onKey} />

<button class="help panel" aria-label="Keys and help" title="Keys and help (?)" onclick={() => (open = !open)}>?</button>

{#if open}
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div class="backdrop" onclick={() => (open = false)}></div>
  <div class="dialog panel" role="dialog" aria-modal="true" aria-label="Keys and help">
    <header>
      <h2>Keys and help</h2>
      <button class="close" aria-label="Close" title="Close (Esc)" onclick={() => (open = false)}>×</button>
    </header>
    <div class="grid">
      {#each sections as s (s.title)}
        <section>
          <h3>{s.title}</h3>
          <dl>
            {#each s.rows as [k, what] (k)}
              <dt>{k}</dt>
              <dd>{what}</dd>
            {/each}
          </dl>
        </section>
      {/each}
    </div>
  </div>
{/if}

<style>
  .help {
    position: absolute;
    left: 20px;
    bottom: 32px;
    width: 34px;
    height: 34px;
    border-radius: 50%;
    font-size: 15px;
    font-weight: 600;
    color: var(--ink-2);
    box-shadow: none;
  }
  .help:hover {
    background: var(--hover);
  }
  .backdrop {
    position: absolute;
    inset: 0;
    background: rgb(0 0 0 / 0.2);
  }
  .dialog {
    position: absolute;
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
    width: min(860px, calc(100vw - 40px));
    max-height: calc(100vh - 80px);
    overflow-y: auto;
    padding: 18px 22px 22px;
    user-select: text;
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 6px;
  }
  h2 {
    margin: 0;
    font-size: 16px;
  }
  .close {
    width: 28px;
    height: 28px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    font-size: 18px;
    color: var(--muted);
  }
  .close:hover {
    background: var(--hover);
    color: inherit;
  }
  .grid {
    columns: 2 340px;
    column-gap: 32px;
  }
  section {
    break-inside: avoid;
    padding-top: 12px;
  }
  h3 {
    margin: 0 0 6px;
    font-size: 11px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--muted);
  }
  dl {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: 5px 14px;
    margin: 0;
    font-size: 13px;
  }
  dt {
    font-weight: 600;
    white-space: nowrap;
  }
  dd {
    margin: 0;
    color: var(--ink-2);
  }
</style>
