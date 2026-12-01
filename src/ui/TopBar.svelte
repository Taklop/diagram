<script lang="ts">
  import { MOD, type Editor, type UIState } from '../editor';
  import Icon from './Icon.svelte';

  let { editor, ui }: { editor: Editor; ui: UIState } = $props();
  let menu = $state(false);
  let exportEl: HTMLDivElement;

  /** Clicking, scrolling or panning anywhere outside the Export menu closes it. */
  function closeOutside(e: Event) {
    if (menu && !exportEl.contains(e.target as globalThis.Node)) menu = false;
  }
  /** id of the tab whose name is being edited */
  let renaming = $state<string | null>(null);

  function finishRename(id: string, input: HTMLInputElement, keep: boolean) {
    if (renaming !== id) return;
    renaming = null;
    if (keep) editor.renameTab(id, input.value);
  }

  const focusSelect = (el: HTMLInputElement) => {
    el.focus();
    el.select();
  };

  function run(action: () => void) {
    menu = false;
    action();
  }

  const status = $derived(
    ui.frameMs !== null
      ? 'Bench mode · not saved'
      : ui.fileName
        ? ui.fileDirty ? 'Unsaved changes' : 'Saved to file'
        : ui.saved ? 'Saved in browser' : 'Saving…',
  );
</script>

<svelte:window
  onpointerdowncapture={closeOutside}
  onwheelcapture={closeOutside}
  onkeydown={(e) => menu && e.key === 'Escape' && (menu = false)}
/>

<div class="file panel">
  <div class="logo" aria-hidden="true">
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25">
      <rect x="3" y="3" width="8" height="8" rx="1" />
      <circle cx="17" cy="17" r="4" />
      <path d="M11 7h6v6" />
    </svg>
  </div>
  <div class="tabs" role="tablist" aria-label="Diagrams">
    {#each ui.tabs as t (t.id)}
      <div class="tab" class:on={t.id === ui.activeTab} role="tab" tabindex="0" aria-selected={t.id === ui.activeTab}
        title="{t.name}{t.dirty ? ' · unsaved changes' : ''} · double-click or right-click to rename"
        onmousedown={(e) => e.button === 1 && (e.preventDefault(), editor.closeTab(t.id))}
        onclick={() => editor.switchTab(t.id)}
        onkeydown={(e) => e.key === 'Enter' && e.target === e.currentTarget && editor.switchTab(t.id)}
        ondblclick={() => (renaming = t.id)}
        oncontextmenu={(e) => renaming !== t.id && (e.preventDefault(), (renaming = t.id))}
      >
        {#if renaming === t.id}
          <input class="rename" value={t.name} use:focusSelect
            onkeydown={(e) => {
              e.stopPropagation();
              if (e.key === 'Enter') finishRename(t.id, e.currentTarget, true);
              else if (e.key === 'Escape') finishRename(t.id, e.currentTarget, false);
            }}
            onblur={(e) => finishRename(t.id, e.currentTarget, true)}
          />
        {:else}
          <span class="name">{t.name}</span>
        {/if}
        {#if t.dirty}<span class="dot" aria-label="unsaved changes"></span>{/if}
        <button class="close" aria-label="Close {t.name}" title="Close" onclick={(e) => (e.stopPropagation(), editor.closeTab(t.id))}>×</button>
      </div>
    {/each}
    <button class="add" aria-label="New tab" title="New tab (Alt+T)" onclick={() => editor.newTab()}>+</button>
  </div>
  <span class="status">{status}</span>
</div>

<div class="actions">
  <button
    class="btn icon"
    aria-label={ui.theme === 'dark' ? 'Light theme' : 'Dark theme'}
    title={ui.theme === 'dark' ? 'Light theme' : 'Dark theme'}
    onclick={() => editor.setTheme(ui.theme === 'dark' ? 'light' : 'dark')}
  >
    <Icon name={ui.theme === 'dark' ? 'sun' : 'moon'} size={18} />
  </button>
  <button class="btn" title="Open diagram files (JSON, or a zip of them); each opens in its own tab" onclick={() => editor.openFiles()}>Import</button>
  {#if ui.fileDirty}
    <button class="btn save" title="Save to {ui.fileName} ({MOD}S)" onclick={() => editor.saveFile()}>Save changes</button>
  {/if}
  <div class="export" bind:this={exportEl}>
    <button class="btn primary" aria-expanded={menu} onclick={() => (menu = !menu)}>Export</button>
    {#if menu}
      <div class="menu panel" role="menu">
        <button role="menuitem" onclick={() => run(() => editor.exportJSON())}>JSON… <span>this tab</span></button>
        <button role="menuitem" onclick={() => run(() => editor.exportAll())}>Zip… <span>all tabs</span></button>
        <button role="menuitem" onclick={() => run(() => editor.exportImage('svg'))}>SVG… <span>everything</span></button>
        <button role="menuitem" onclick={() => run(() => editor.exportImage('png'))}>PNG… <span>everything, 2×</span></button>
        <button role="menuitem" onclick={() => run(() => editor.copyImage('png'))}>Copy PNG <span>everything</span></button>
        <button role="menuitem" onclick={() => run(() => editor.copyImage('svg'))}>Copy SVG <span>everything</span></button>
        {#if ui.selCount}
          <div class="sep"></div>
          <button role="menuitem" onclick={() => run(() => editor.exportImage('svg', true))}>SVG… <span>selection</span></button>
          <button role="menuitem" onclick={() => run(() => editor.exportImage('png', true))}>PNG… <span>selection, 2×</span></button>
          <button role="menuitem" onclick={() => run(() => editor.copyImage('png', true))}>Copy PNG <span>selection</span></button>
          <button role="menuitem" onclick={() => run(() => editor.copyImage('svg', true))}>Copy SVG <span>selection</span></button>
        {/if}
      </div>
    {/if}
  </div>
</div>

<style>
  .file {
    position: absolute;
    left: 20px;
    top: 20px;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 6px 12px 6px 8px;
    box-shadow: none;
  }
  .logo {
    width: 24px;
    height: 24px;
    border-radius: 6px;
    background: var(--ink);
    color: var(--on-ink);
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .tabs {
    display: flex;
    align-items: center;
    gap: 2px;
    max-width: calc(100vw - 560px);
    overflow-x: auto;
    scrollbar-width: none;
  }
  .tab {
    display: flex;
    align-items: center;
    gap: 4px;
    height: 28px;
    padding: 0 4px 0 10px;
    border-radius: 7px;
    font-size: 13px;
    color: var(--muted);
    cursor: default;
    white-space: nowrap;
  }
  .tab:hover {
    background: var(--hover);
  }
  .tab.on {
    background: var(--hover);
    color: inherit;
    font-weight: 600;
  }
  .tab .name {
    max-width: 160px;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .rename {
    width: 140px;
    font: inherit;
    border: 1px solid var(--accent);
    border-radius: 4px;
    padding: 1px 4px;
    background: var(--panel);
    color: inherit;
  }
  .dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--accent);
  }
  .close,
  .add {
    border: 0;
    background: transparent;
    color: var(--muted);
    border-radius: 5px;
    line-height: 1;
  }
  .close {
    width: 18px;
    height: 18px;
    font-size: 15px;
    visibility: hidden;
  }
  .tab:hover .close,
  .tab.on .close {
    visibility: visible;
  }
  .close:hover,
  .add:hover {
    background: var(--line);
    color: inherit;
  }
  .add {
    width: 26px;
    height: 26px;
    font-size: 18px;
  }
  .status {
    font-size: 12px;
    color: var(--muted);
  }
  .actions {
    position: absolute;
    right: 20px;
    top: 20px;
    display: flex;
    gap: 8px;
  }
  .btn {
    height: 36px;
    padding: 0 14px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--panel);
    font-size: 13px;
    font-weight: 500;
  }
  .btn.icon {
    width: 36px;
    padding: 0;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .btn.primary {
    border-color: var(--ink);
    background: var(--ink);
    color: var(--on-ink);
  }
  .btn.save {
    border-color: var(--accent);
    background: var(--accent);
    color: #fff;
  }
  .sep {
    height: 1px;
    margin: 4px 6px;
    background: var(--line);
  }
  .export {
    position: relative;
  }
  .menu {
    position: absolute;
    right: 0;
    top: 42px;
    display: flex;
    flex-direction: column;
    padding: 4px;
    min-width: 160px;
  }
  .menu button {
    border: 0;
    background: transparent;
    text-align: left;
    padding: 8px 10px;
    border-radius: 8px;
    font-size: 13px;
    display: flex;
    justify-content: space-between;
  }
  .menu button:hover {
    background: var(--hover);
  }
  .menu span {
    color: var(--muted);
    font-size: 12px;
  }
</style>
