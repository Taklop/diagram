<script lang="ts">
  import type { Editor, UIState } from '../editor';
  import Icon from './Icon.svelte';
  import { pickFile } from '../io';

  let { editor, ui }: { editor: Editor; ui: UIState } = $props();
  let menu = $state(false);

  async function importFile() {
    const f = await pickFile('.json,application/json');
    if (f) editor.importText(await f.text());
  }

  function exportAs(kind: 'json' | 'svg' | 'png') {
    menu = false;
    if (kind === 'json') editor.exportJSON();
    else if (kind === 'svg') editor.exportSVG();
    else editor.exportPNG();
  }
</script>

<div class="file panel">
  <div class="logo" aria-hidden="true">
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25">
      <rect x="3" y="3" width="8" height="8" rx="1" />
      <circle cx="17" cy="17" r="4" />
      <path d="M11 7h6v6" />
    </svg>
  </div>
  <span class="name">Diagram</span>
  <span class="status">{ui.frameMs !== null ? 'Bench mode · not saved' : ui.saved ? 'Saved in browser' : 'Saving…'}</span>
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
  <button class="btn" onclick={importFile}>Import</button>
  <div class="export">
    <button class="btn primary" aria-expanded={menu} onclick={() => (menu = !menu)}>Export</button>
    {#if menu}
      <div class="menu panel" role="menu">
        <button role="menuitem" onclick={() => exportAs('json')}>JSON <span>re-importable</span></button>
        <button role="menuitem" onclick={() => exportAs('svg')}>SVG</button>
        <button role="menuitem" onclick={() => exportAs('png')}>PNG <span>2×</span></button>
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
  .name {
    font-size: 14px;
    font-weight: 600;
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
