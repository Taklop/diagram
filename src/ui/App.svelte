<script lang="ts">
  import { onMount } from 'svelte';
  import { Editor, type UIState } from '../editor';
  import { Renderer } from '../render';
  import { attachInput } from '../input';
  import Dock from './Dock.svelte';
  import SelectionToolbar from './SelectionToolbar.svelte';
  import TopBar from './TopBar.svelte';
  import Zoom from './Zoom.svelte';
  import TextEditor from './TextEditor.svelte';
  import Help from './Help.svelte';

  const editor = new Editor();
  // The diagram itself never enters Svelte state; only this small snapshot does.
  let ui: UIState = $state.raw(editor.snapshot());

  let host: HTMLDivElement;
  let scene: HTMLCanvasElement;
  let overlay: HTMLCanvasElement;

  onMount(() => {
    const renderer = new Renderer(editor, scene, overlay);
    editor.attach(renderer);
    renderer.resize(host.clientWidth, host.clientHeight);
    const ro = new ResizeObserver(() => renderer.resize(host.clientWidth, host.clientHeight));
    ro.observe(host);
    const detach = attachInput(editor, overlay);
    const off = editor.onUI((s) => (ui = s));
    editor.boot();
    return () => {
      ro.disconnect();
      detach();
      off();
    };
  });
</script>

<div class="app" bind:this={host}>
  <canvas class="layer" bind:this={scene}></canvas>
  <canvas class="layer overlay" bind:this={overlay}></canvas>

  {#if ui.editing}
    {#key ui.editing.id}
      <TextEditor {editor} rect={ui.editing} />
    {/key}
  {/if}

  <TopBar {editor} {ui} />

  {#if ui.scopeDepth > 0}
    <div class="crumb panel">
      Canvas{' › Group'.repeat(ui.scopeDepth)}
      <span class="muted">· Esc to leave</span>
    </div>
  {/if}

  <SelectionToolbar {editor} {ui} />

  {#if ui.empty}
    <div class="hint">
      <p>Press <b>R</b> for a rectangle, <b>A</b> for an arrow, or double-click to type.</p>
      <span>Space-drag, middle-drag or scroll to pan · Ctrl/⌘ + scroll to zoom · hold Alt to place freely · ? for all keys</span>
    </div>
  {/if}

  {#if ui.copyPrompt}
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
    <div class="backdrop" onclick={() => editor.setCopyPrompt(false)}></div>
    <div class="copy panel" role="dialog" aria-label="Copy as image">
      <span>Copy {ui.selCount ? 'selection' : 'everything'} as</span>
      <button onclick={() => editor.copyImage('png', ui.selCount > 0)}>PNG <kbd>P</kbd></button>
      <button onclick={() => editor.copyImage('svg', ui.selCount > 0)}>SVG <kbd>S</kbd></button>
    </div>
  {/if}

  {#if ui.toast}
    <div class="toast" role="status">{ui.toast}</div>
  {/if}

  <Dock {editor} {ui} />
  <Zoom {editor} {ui} />
  <Help />
</div>

<style>
  .app {
    position: relative;
    width: 100%;
    height: 100%;
    overflow: hidden;
    background: var(--bg);
    user-select: none;
  }
  .layer {
    position: absolute;
    left: 0;
    top: 0;
  }
  .overlay {
    touch-action: none;
  }
  .crumb {
    position: absolute;
    top: 20px;
    left: 50%;
    transform: translateX(-50%);
    padding: 7px 12px;
    font-size: 12px;
    font-weight: 600;
    color: var(--accent);
    box-shadow: none;
  }
  .muted {
    color: var(--muted);
    font-weight: 500;
  }
  .hint {
    position: absolute;
    left: 50%;
    top: 45%;
    transform: translate(-50%, -50%);
    font-size: 14px;
    color: var(--ink-2);
    pointer-events: none;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    text-align: center;
  }
  .hint p {
    margin: 0;
  }
  .hint span {
    font-size: 12px;
    color: var(--muted);
  }
  .toast {
    position: absolute;
    left: 50%;
    bottom: 96px;
    transform: translateX(-50%);
    padding: 8px 14px;
    border-radius: 10px;
    background: var(--ink);
    color: var(--on-ink);
    font-size: 13px;
    pointer-events: none;
  }
  .backdrop {
    position: absolute;
    inset: 0;
  }
  .copy {
    position: absolute;
    left: 50%;
    top: 40%;
    transform: translate(-50%, -50%);
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 8px 8px 8px 14px;
    font-size: 13px;
  }
  .copy button {
    display: flex;
    align-items: center;
    gap: 8px;
    height: 34px;
    padding: 0 10px 0 12px;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: var(--panel);
    font-size: 13px;
    font-weight: 500;
  }
  .copy button:hover {
    background: var(--hover);
  }
  .copy kbd {
    font: inherit;
    font-size: 11px;
    color: var(--muted);
  }
</style>
