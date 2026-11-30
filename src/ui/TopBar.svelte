<script lang="ts">
  import { MOD, type Editor, type UIState } from '../editor';
  import Icon from './Icon.svelte';

  let { editor, ui }: { editor: Editor; ui: UIState } = $props();
  let menu = $state(false);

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

<div class="file panel">
  <div class="logo" aria-hidden="true">
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25">
      <rect x="3" y="3" width="8" height="8" rx="1" />
      <circle cx="17" cy="17" r="4" />
      <path d="M11 7h6v6" />
    </svg>
  </div>
  <span class="name">{ui.fileName ?? 'Diagram'}</span>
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
  <button class="btn" title="Open a diagram file; Save changes then writes back to it" onclick={() => editor.openFile()}>Import</button>
  {#if ui.fileDirty}
    <button class="btn save" title="Save to {ui.fileName} ({MOD}S)" onclick={() => editor.saveFile()}>Save changes</button>
  {/if}
  <div class="export">
    <button class="btn primary" aria-expanded={menu} onclick={() => (menu = !menu)}>Export</button>
    {#if menu}
      <div class="menu panel" role="menu">
        <button role="menuitem" onclick={() => run(() => editor.exportJSON())}>JSON… <span>re-importable</span></button>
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
