import type { Editor, Tool } from './editor';
import { type End, type Id, type Node, type Point, type ShapeKind, isBound, isShape } from './model';
import { type Box, type Handle, boxContains, nodeBox, normBox, offsetBox, resizeBox, shapeBox, slideSegment, tidyBends, unionBox, arrowPoints } from './geometry';
import { gridSnap, guidesFor, smartSnap, type AlignMode } from './snap';
import { leafIds, scaleItems, shiftArrow } from './ops';

type Drag =
  | { kind: 'pan'; last: Point }
  | { kind: 'marquee'; start: Point; base: Set<Id>; boxes: Map<Id, Box | null> }
  | { kind: 'move'; start: Point; sp: Point; started: boolean; orig: Map<Id, Node>; box: Box | null; others: Box[]; clicked: Id; shift: boolean }
  /** `items`: for a group, its contents as they were when the drag began; null for a single shape. */
  | { kind: 'resize'; id: Id; handle: Handle; orig: Box; items: Node[] | null }
  | { kind: 'endpoint'; id: Id; which: 'start' | 'end' }
  | { kind: 'segment'; id: Id; index: number; level: boolean; pts: Point[]; start: Point }
  | { kind: 'arrow'; start: End; sp: Point; end: End | null; target: Id | null }
  | { kind: 'create'; shape: ShapeKind; start: Point; sp: Point; id: Id | null }
  | { kind: 'text'; p: Point; free: boolean };

const TOOL_KEYS: Record<string, Tool> = { v: 'select', r: 'rect', o: 'ellipse', p: 'person', c: 'cylinder', d: 'document', w: 'window', t: 'text', a: 'arrow' };
const ALIGN_KEYS: Record<string, AlignMode> = { KeyA: 'left', KeyC: 'centerX', KeyD: 'right', KeyW: 'top', KeyM: 'middle', KeyS: 'bottom' };
const CURSORS: Record<Handle, string> = { nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize', n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize' };

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

export function editable(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
}

/** Wire pointer, wheel, keyboard and clipboard events to the editor. Returns a cleanup function. */
export function attachInput(ed: Editor, el: HTMLElement): () => void {
  const store = ed.store;
  let drag: Drag | null = null;
  let space = false;

  const local = (e: { clientX: number; clientY: number }): Point => {
    const r = el.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const snapPt = (p: Point, free: boolean): Point => ({ x: ed.snapValue(p.x, free), y: ed.snapValue(p.y, free) });
  /**
   * `p` moved onto the nearest horizontal, vertical or 45° line through `from`.
   * Along a horizontal or vertical line it still snaps to the grid.
   */
  const lockAngle = (from: Point, p: Point, free: boolean): Point => {
    const dx = p.x - from.x;
    const dy = p.y - from.y;
    const a = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
    const ux = Math.round(Math.cos(a));
    const uy = Math.round(Math.sin(a));
    if (!uy) return { x: ed.snapValue(p.x, free), y: from.y };
    if (!ux) return { x: from.x, y: ed.snapValue(p.y, free) };
    const t = (dx * ux + dy * uy) / 2;
    return { x: from.x + t * ux, y: from.y + t * uy };
  };
  /**
   * Where a dragged arrow end lands: on the shape under the pointer, else on the grid.
   * Ctrl/⌘ places it exactly at the pointer, attached to nothing. Shift keeps the arrow
   * horizontal, vertical or at 45°, measured from the other end (a shape's centre when attached).
   */
  const arrowEnd = (p: Point, e: PointerEvent, other?: End): { end: End; target: Id | null } => {
    const exact = e.ctrlKey || e.metaKey;
    const free = e.altKey || exact;
    let locked = false;
    if (e.shiftKey && other) {
      const box = isBound(other) ? nodeBox(store, other.nodeId) : null;
      const from = isBound(other) ? box && { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 } : other;
      if (from) {
        p = lockAngle(from, p, free);
        locked = true;
      }
    }
    const target = exact ? null : ed.hitLeaf(p, (n) => isShape(n) && !(other && isBound(other) && other.nodeId === n.id));
    return { end: target ? { nodeId: target } : locked ? p : snapPt(p, free), target };
  };

  function setHover(id: Id | null) {
    if (ed.hover !== id) {
      ed.hover = id;
      ed.requestOverlay();
    }
  }

  function hover(sp: Point, p: Point) {
    if (space) {
      el.style.cursor = 'grab';
      return;
    }
    if (ed.tool !== 'select') {
      el.style.cursor = 'crosshair';
      setHover(ed.tool === 'arrow' ? ed.hitLeaf(p, isShape) : null);
      return;
    }
    const h = ed.handleAt(sp);
    if (h) {
      el.style.cursor = h.kind === 'resize' ? CURSORS[h.handle] : h.kind === 'segment' ? (h.level ? 'ns-resize' : 'ew-resize') : 'crosshair';
      setHover(null);
      return;
    }
    const hit = ed.pick(p);
    setHover(hit?.id ?? null);
    el.style.cursor = hit ? 'move' : '';
  }

  // ---- pointer ------------------------------------------------------------

  function onDown(e: PointerEvent) {
    (document.activeElement as HTMLElement | null)?.blur?.();
    const sp = local(e);
    const p = ed.toWorld(sp.x, sp.y);
    el.setPointerCapture(e.pointerId);

    if (e.button === 1 || (e.button === 0 && space)) {
      drag = { kind: 'pan', last: sp };
      el.style.cursor = 'grabbing';
      return;
    }
    if (e.button !== 0) return;

    if (ed.tool === 'select') {
      const h = ed.handleAt(sp);
      const selId = [...ed.selection][0];
      if (h?.kind === 'resize') {
        const n = store.get(selId);
        const box = nodeBox(store, selId);
        if (box && (isShape(n) || n?.type === 'group')) {
          store.begin();
          ed.interacting = true;
          const items = isShape(n) ? null : [...leafIds(store, [selId])].map((id) => store.get(id)!);
          drag = { kind: 'resize', id: selId, handle: h.handle, orig: box, items };
        }
        return;
      }
      if (h?.kind === 'endpoint') {
        store.begin();
        ed.interacting = true;
        drag = { kind: 'endpoint', id: selId, which: h.which };
        return;
      }
      if (h?.kind === 'segment') {
        const a = store.get(selId);
        if (a?.type !== 'arrow') return;
        store.begin();
        ed.interacting = true;
        drag = { kind: 'segment', id: selId, index: h.index, level: h.level, pts: arrowPoints(store, a), start: p };
        return;
      }
      const hit = ed.pick(p);
      if (hit) {
        if (hit.exit) ed.scope = null;
        if (e.shiftKey) {
          const s = new Set(ed.selection);
          if (s.has(hit.id)) s.delete(hit.id);
          else s.add(hit.id);
          ed.setSelection(s);
          if (!s.has(hit.id)) return;
        } else if (!ed.selection.has(hit.id)) ed.setSelection([hit.id]);
        drag = startMove(p, sp, hit.id, e.shiftKey);
      } else {
        if (!e.shiftKey) {
          ed.scope = null;
          ed.setSelection([]);
        }
        drag = { kind: 'marquee', start: p, base: new Set(ed.selection), boxes: new Map() };
      }
      return;
    }

    if (ed.tool === 'arrow') {
      const start = arrowEnd(p, e).end;
      drag = { kind: 'arrow', start, sp, end: null, target: null };
      return;
    }
    if (ed.tool === 'text') {
      // Open the text box on pointer-up: on pointer-down, the browser's own
      // focus handling for this click would immediately take focus back from it.
      drag = { kind: 'text', p, free: e.altKey };
      return;
    }
    drag = { kind: 'create', shape: ed.tool, start: snapPt(p, e.altKey), sp, id: null };
  }

  function startMove(p: Point, sp: Point, clicked: Id, shift: boolean): Drag {
    const units = [...ed.selection];
    const orig = new Map<Id, Node>();
    for (const id of leafIds(store, units)) orig.set(id, store.get(id)!);
    let box: Box | null = null;
    for (const u of units) box = unionBox(box, nodeBox(store, u));
    return { kind: 'move', start: p, sp, started: false, orig, box, others: [], clicked, shift };
  }

  /** Boxes of visible shapes that aren't moving: candidates for smart guides. */
  function snapTargets(moving: Map<Id, Node>): Box[] {
    const out: Box[] = [];
    for (const it of ed.spatial.searchItems(ed.viewBox())) {
      if (moving.has(it.id)) continue;
      const n = store.get(it.id);
      if (isShape(n)) out.push(shapeBox(n));
      if (out.length >= 3000) break;
    }
    return out;
  }

  function onMove(e: PointerEvent) {
    const sp = local(e);
    const p = ed.toWorld(sp.x, sp.y);
    const d = drag;
    if (!d) return hover(sp, p);

    switch (d.kind) {
      case 'pan':
        ed.pan(d.last.x - sp.x, d.last.y - sp.y);
        d.last = sp;
        break;

      case 'marquee': {
        const b = normBox(d.start, p);
        ed.marquee = b;
        const hits = new Set(d.base);
        for (const id of ed.spatial.search(b)) {
          const u = ed.scope
            ? store.isDescendant(id, ed.scope) ? store.ancestorAt(id, ed.scope) : null
            : store.ancestorAt(id, null);
          if (!u || hits.has(u)) continue;
          let ub = d.boxes.get(u);
          if (ub === undefined) d.boxes.set(u, (ub = nodeBox(store, u)));
          if (ub && boxContains(b, ub)) hits.add(u);
        }
        ed.setSelection(hits);
        break;
      }

      case 'move': {
        if (!d.started) {
          if (dist(d.sp, sp) < 3) return;
          d.started = true;
          store.begin();
          ed.interacting = true;
          d.others = snapTargets(d.orig);
        }
        let dx = p.x - d.start.x, dy = p.y - d.start.y;
        if (ed.snap && !e.altKey && d.box) {
          const b = d.box;
          const gx = gridSnap(b.minX + dx, ed.grid) - b.minX;
          const gy = gridSnap(b.minY + dy, ed.grid) - b.minY;
          const s = smartSnap(offsetBox(b, dx, dy), d.others, 6 / ed.cam.z);
          dx = s.dx !== null ? dx + s.dx : gx;
          dy = s.dy !== null ? dy + s.dy : gy;
          ed.guides = guidesFor(offsetBox(b, dx, dy), d.others);
        } else ed.guides = [];
        for (const [id, n] of d.orig) {
          if (n.type === 'arrow') {
            const patch = shiftArrow(n, dx, dy);
            if (patch) store.update(id, patch);
          } else if (isShape(n)) store.update(id, { x: n.x + dx, y: n.y + dy });
        }
        store.emit();
        break;
      }

      case 'resize': {
        const b = resizeBox(d.orig, d.handle, snapPt(p, e.altKey), 10, e.ctrlKey || e.metaKey);
        if (d.items) scaleItems(store, d.items, d.orig, b);
        else store.update(d.id, { x: b.minX, y: b.minY, w: b.maxX - b.minX, h: b.maxY - b.minY });
        store.emit();
        break;
      }

      case 'endpoint': {
        const a = store.get(d.id);
        if (a?.type !== 'arrow') break;
        const end = arrowEnd(p, e, d.which === 'start' ? a.end : a.start);
        store.update(d.id, d.which === 'start' ? { start: end.end } : { end: end.end });
        ed.preview = { pts: [], target: end.target };
        store.emit();
        break;
      }

      case 'segment': {
        const q = d.pts[d.index];
        const at = d.level ? q.y + p.y - d.start.y : q.x + p.x - d.start.x;
        store.update(d.id, { bends: slideSegment(d.pts, d.index, ed.snapValue(at, e.altKey || e.ctrlKey || e.metaKey)) });
        store.emit();
        break;
      }

      case 'arrow': {
        const end = arrowEnd(p, e, d.start);
        d.end = end.end;
        d.target = end.target;
        ed.preview = { pts: arrowPoints(store, { start: d.start, end: d.end, route: 'straight' }), target: end.target };
        ed.requestOverlay();
        break;
      }

      case 'create': {
        if (!d.id && dist(d.sp, sp) < 4) return;
        const b = normBox(d.start, snapPt(p, e.altKey));
        if (!d.id) {
          store.begin();
          ed.interacting = true;
          d.id = ed.addShape(d.shape, b);
        } else store.update(d.id, { x: b.minX, y: b.minY, w: Math.max(b.maxX - b.minX, 10), h: Math.max(b.maxY - b.minY, 10) });
        store.emit();
        break;
      }
    }
  }

  function onUp(e: PointerEvent) {
    const d = drag;
    drag = null;
    if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
    if (!d) return;
    const sp = local(e);
    const p = ed.toWorld(sp.x, sp.y);

    switch (d.kind) {
      case 'pan':
        el.style.cursor = space ? 'grab' : '';
        break;
      case 'marquee':
        ed.marquee = null;
        break;
      case 'move':
        if (d.started) {
          ed.guides = [];
          ed.interacting = false;
          store.commit();
        } else if (!d.shift && ed.selection.size > 1) ed.setSelection([d.clicked]);
        break;
      case 'resize':
      case 'endpoint':
        ed.interacting = false;
        ed.preview = null;
        store.commit();
        break;
      case 'segment': {
        const a = store.get(d.id);
        if (a?.type === 'arrow') {
          // drop corners left on a straight run; one left alone would turn differently, so keep those
          const t = tidyBends(arrowPoints(store, a));
          if (t.length !== 1) store.update(d.id, { bends: t.length ? t : undefined });
        }
        ed.interacting = false;
        store.commit();
        break;
      }
      case 'arrow':
        ed.preview = null;
        if (d.end && (d.target || dist(d.sp, sp) >= 5)) ed.addArrow(d.start, d.end);
        break;
      case 'create':
        if (d.id) {
          ed.interacting = false;
          store.commit();
          ed.tool = 'select';
          ed.setSelection([d.id]);
        } else ed.createAt(d.shape, p, e.altKey);
        break;
      case 'text':
        ed.createAt('text', d.p, d.free);
        break;
    }
    ed.notify();
  }

  function onDouble(e: MouseEvent) {
    if (ed.tool !== 'select') return;
    const sp = local(e);
    const p = ed.toWorld(sp.x, sp.y);
    const hit = ed.pick(p);
    if (!hit) return ed.createAt('text', p, e.altKey);
    const n = store.get(hit.id);
    if (n?.type === 'group') ed.enterGroup(n.id, hit.leaf);
    else ed.startEditing(hit.id);
  }

  function onWheel(e: WheelEvent) {
    e.preventDefault();
    const k = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
    const sp = local(e);
    if (e.ctrlKey || e.metaKey) {
      const dy = Math.max(-50, Math.min(50, e.deltaY * k));
      ed.zoomAt(sp.x, sp.y, Math.exp(-dy * 0.01));
    } else ed.pan(e.deltaX * k, e.deltaY * k);
  }

  // ---- keyboard -----------------------------------------------------------

  function onKeyDown(e: KeyboardEvent) {
    if (editable(e.target)) return;
    // Editing, but the text box has lost focus: finish the edit instead of swallowing keys.
    if (ed.editing) ed.stopEditing();
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();

    // Copy-as chooser: P or Enter for PNG, S for SVG, Esc to cancel; nothing else reaches the canvas.
    if (ed.copyPrompt) {
      e.preventDefault();
      const sel = ed.selection.size > 0;
      if (e.code === 'KeyP' || e.key === 'Enter') void ed.copyImage('png', sel);
      else if (e.code === 'KeyS') void ed.copyImage('svg', sel);
      else if (e.key === 'Escape') ed.setCopyPrompt(false);
      return;
    }
    // e.code: Alt changes the typed character on macOS
    if (e.ctrlKey && e.altKey && e.code === 'KeyC') {
      e.preventDefault();
      ed.setCopyPrompt(true);
      return;
    }

    if (e.code === 'Space') {
      if (!space) {
        space = true;
        el.style.cursor = 'grab';
      }
      e.preventDefault();
      return;
    }

    let handled = true;
    if (mod) {
      switch (key) {
        case 'z': if (e.shiftKey) ed.redo(); else ed.undo(); break;
        case 'y': ed.redo(); break;
        case 'g': if (e.shiftKey) ed.ungroupSelection(); else ed.groupSelection(); break;
        case 'd': ed.duplicate(); break;
        case 's': void ed.saveFile(); break;
        case 'a': ed.selectAll(); break;
        case 'b': ed.toggleText('bold'); break;
        case '>': case '.': ed.stepTextSize(1); break;
        case '<': case ',': ed.stepTextSize(-1); break;
        case '0': ed.setZoom(1); break;
        case '=': case '+': ed.zoomBy(1.25); break;
        case '-': ed.zoomBy(0.8); break;
        default: handled = false;
      }
    } else if (e.altKey) {
      const m = ALIGN_KEYS[e.code];
      if (m) ed.align(m);
      else if (e.code === 'KeyH') ed.distribute('x');
      else if (e.code === 'KeyV') ed.distribute('y');
      else if (e.code === 'KeyT') ed.newTab();
      else if (/^Digit[1-9]$/.test(e.code)) ed.switchToIndex(Number(e.code.slice(5)) - 1);
      else handled = false;
    } else {
      const step = e.shiftKey ? ed.grid : 1;
      switch (e.code) {
        case 'Delete': case 'Backspace': ed.deleteSelection(); break;
        case 'Escape': ed.escape(); break;
        case 'Enter': ed.enter(); break;
        case 'Tab': ed.cycle(e.shiftKey ? -1 : 1); break;
        case 'ArrowLeft': ed.nudge(-step, 0); break;
        case 'ArrowRight': ed.nudge(step, 0); break;
        case 'ArrowUp': ed.nudge(0, -step); break;
        case 'ArrowDown': ed.nudge(0, step); break;
        case 'BracketRight': ed.reorder(e.shiftKey ? 'front' : 'forward'); break;
        case 'BracketLeft': ed.reorder(e.shiftKey ? 'back' : 'backward'); break;
        case 'Digit1': if (e.shiftKey) ed.zoomToFit(); else handled = false; break;
        case 'Digit2': if (e.shiftKey) ed.zoomToFit(true); else handled = false; break;
        default:
          if (e.shiftKey) handled = false;
          else if (TOOL_KEYS[key]) ed.setTool(TOOL_KEYS[key]);
          else if (key === 'g') ed.toggleSnap();
          else handled = false;
      }
    }
    if (handled) e.preventDefault();
  }

  function onKeyUp(e: KeyboardEvent) {
    if (e.code === 'Space') {
      space = false;
      if (!drag) el.style.cursor = '';
    }
  }

  function onBlur() {
    space = false;
  }

  // ---- clipboard & drop ---------------------------------------------------

  function onCopy(e: ClipboardEvent) {
    if (editable(e.target) || ed.editing) return;
    const t = ed.copyText();
    if (!t) return;
    e.clipboardData?.setData('text/plain', t);
    e.preventDefault();
  }

  function onCut(e: ClipboardEvent) {
    if (editable(e.target) || ed.editing || !ed.selection.size) return;
    onCopy(e);
    ed.deleteSelection();
  }

  function onPaste(e: ClipboardEvent) {
    if (editable(e.target) || ed.editing) return;
    const t = e.clipboardData?.getData('text/plain');
    if (!t) return;
    e.preventDefault();
    ed.pasteText(t);
  }

  function onDragOver(e: DragEvent) {
    e.preventDefault();
  }

  async function onDrop(e: DragEvent) {
    e.preventDefault();
    const files = [...(e.dataTransfer?.files ?? [])];
    if (files.length) void ed.dropFiles(files);
  }

  el.addEventListener('pointerdown', onDown);
  el.addEventListener('pointermove', onMove);
  el.addEventListener('pointerup', onUp);
  el.addEventListener('pointercancel', onUp);
  el.addEventListener('dblclick', onDouble);
  el.addEventListener('wheel', onWheel, { passive: false });
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  window.addEventListener('copy', onCopy);
  window.addEventListener('cut', onCut);
  window.addEventListener('paste', onPaste);
  window.addEventListener('dragover', onDragOver);
  window.addEventListener('drop', onDrop);

  return () => {
    el.removeEventListener('pointerdown', onDown);
    el.removeEventListener('pointermove', onMove);
    el.removeEventListener('pointerup', onUp);
    el.removeEventListener('pointercancel', onUp);
    el.removeEventListener('dblclick', onDouble);
    el.removeEventListener('wheel', onWheel);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onBlur);
    window.removeEventListener('copy', onCopy);
    window.removeEventListener('cut', onCut);
    window.removeEventListener('paste', onPaste);
    window.removeEventListener('dragover', onDragOver);
    window.removeEventListener('drop', onDrop);
  };
}
