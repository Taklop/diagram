<script lang="ts">
  import { onMount } from 'svelte';
  import type { Editor, EditRect } from '../editor';

  let { editor, rect }: { editor: Editor; rect: EditRect } = $props();
  let el: HTMLTextAreaElement;

  onMount(() => {
    // set once: re-setting the value on every update would move the caret
    el.value = rect.text;
    el.focus();
    el.select();
  });

  function onkeydown(e: KeyboardEvent) {
    e.stopPropagation();
    const mod = e.ctrlKey || e.metaKey;
    // same style shortcuts as on the canvas, applied to the whole box
    if (mod && e.key.toLowerCase() === 'b') {
      e.preventDefault();
      return editor.toggleText('bold');
    }
    if (mod && e.shiftKey && (e.code === 'Period' || e.code === 'Comma')) {
      e.preventDefault();
      return editor.stepTextSize(e.code === 'Period' ? 1 : -1);
    }
    const done =
      e.key === 'Escape' ||
      (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) ||
      (e.key === 'Enter' && !e.shiftKey && rect.align === 'center');
    if (done) {
      e.preventDefault();
      editor.stopEditing();
    }
  }
</script>

<textarea
  bind:this={el}
  class="editor"
  aria-label="Edit text"
  spellcheck="false"
  style:left="{rect.left}px"
  style:top="{rect.top}px"
  style:width="{rect.width}px"
  style:height="{rect.height}px"
  style:font-size="{rect.fontSize}px"
  style:font-weight={rect.fontWeight}
  style:font-family={rect.fontFamily}
  style:color={rect.color}
  style:line-height="{rect.lineHeight}px"
  style:text-align={rect.align}
  oninput={() => editor.setEditingText(el.value)}
  {onkeydown}
  onblur={() => editor.stopEditing()}
></textarea>

<style>
  .editor {
    position: absolute;
    margin: 0;
    padding: 0;
    border: 0;
    outline: none;
    resize: none;
    overflow: hidden;
    background: transparent;
    white-space: pre-wrap;
    caret-color: var(--accent);
  }
</style>
