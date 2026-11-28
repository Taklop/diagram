import type { Editor } from './editor';
import type { ArrowNode, Id, ShapeKind, ShapeNode } from './model';
import { isShape } from './model';
import {
  type Box,
  FONT,
  HANDLES,
  LINE_H,
  arrowHead,
  arrowPoints,
  handlePoint,
  labelTop,
  labelWidth,
  nodeBox,
  outlinePath,
  polylineMid,
} from './geometry';
import { docBox } from './io';

const BG = '#fafafa';
const DOT = '#d4d4d8';
export const ACCENT = '#2563eb';
const GUIDE = '#db2777';
const LABEL = '#18181b';

/**
 * Sets canvas styles only when they change: every assignment to fillStyle,
 * strokeStyle or font re-parses the string, which adds up over thousands of shapes.
 */
class Pen {
  private f = '';
  private s = '';
  private fo = '';
  private al = '';
  constructor(readonly ctx: CanvasRenderingContext2D) {}
  fill(v: string) {
    if (v !== this.f) this.ctx.fillStyle = this.f = v;
  }
  stroke(v: string) {
    if (v !== this.s) this.ctx.strokeStyle = this.s = v;
  }
  font(v: string) {
    if (v !== this.fo) this.ctx.font = this.fo = v;
  }
  align(v: CanvasTextAlign) {
    if (v !== this.al) this.ctx.textAlign = this.al = v;
  }
}

/** world → device pixels: screen = world * k + (ox, oy) */
interface Xf {
  k: number;
  ox: number;
  oy: number;
}

/**
 * Draws the diagram on one canvas and everything interactive (selection,
 * handles, guides, marquee) on a second one above it, so hovering and
 * selecting never repaint the diagram. Frames are only drawn when
 * something changed.
 */
export class Renderer {
  private sctx: CanvasRenderingContext2D;
  private octx: CanvasRenderingContext2D;
  /** separate context for measuring text, so it never disturbs drawing state */
  private mctx = document.createElement('canvas').getContext('2d')!;
  private dpr = 1;
  private w = 0;
  private h = 0;
  private sceneDirty = true;
  private raf = 0;
  private paths = new Map<string, Path2D>();
  private widths = new Map<string, number>();
  private wraps = new Map<string, string[]>();

  constructor(
    private ed: Editor,
    private scene: HTMLCanvasElement,
    private overlay: HTMLCanvasElement,
  ) {
    this.sctx = scene.getContext('2d', { alpha: false })!;
    this.octx = overlay.getContext('2d')!;
  }

  resize(w: number, h: number): void {
    this.dpr = window.devicePixelRatio || 1;
    this.w = w;
    this.h = h;
    for (const c of [this.scene, this.overlay]) {
      c.width = Math.round(w * this.dpr);
      c.height = Math.round(h * this.dpr);
      c.style.width = w + 'px';
      c.style.height = h + 'px';
    }
    this.ed.vw = w;
    this.ed.vh = h;
    this.request(true);
  }

  request(scene: boolean): void {
    if (scene) this.sceneDirty = true;
    if (!this.raf) this.raf = requestAnimationFrame(this.frame);
  }

  private frame = (): void => {
    this.raf = 0;
    const t0 = performance.now();
    if (this.sceneDirty) {
      this.sceneDirty = false;
      this.drawScene();
    }
    this.drawOverlay();
    this.ed.afterFrame(performance.now() - t0);
  };

  // ---- text measuring (cached) --------------------------------------------

  measure(text: string, font: string): number {
    const key = font + '\n' + text;
    let w = this.widths.get(key);
    if (w === undefined) {
      if (this.widths.size > 20000) this.widths.clear();
      if (this.mctx.font !== font) this.mctx.font = font;
      w = this.mctx.measureText(text).width;
      this.widths.set(key, w);
    }
    return w;
  }

  wrap(text: string, font: string, maxW: number): string[] {
    const key = font + '\n' + maxW + '\n' + text;
    let lines = this.wraps.get(key);
    if (lines) return lines;
    lines = [];
    for (const para of text.split('\n')) {
      if (maxW === Infinity) {
        lines.push(para);
        continue;
      }
      let line = '';
      for (const word of para.split(' ')) {
        const next = line ? line + ' ' + word : word;
        if (line && this.measure(next, font) > maxW) {
          lines.push(line);
          line = word;
        } else line = next;
      }
      lines.push(line);
    }
    if (this.wraps.size > 5000) this.wraps.clear();
    this.wraps.set(key, lines);
    return lines;
  }

  private path(kind: ShapeKind, w: number, h: number): Path2D {
    const key = kind + w + ',' + h;
    let p = this.paths.get(key);
    if (!p) {
      if (this.paths.size > 2000) this.paths.clear();
      p = new Path2D(outlinePath(kind, w, h));
      this.paths.set(key, p);
    }
    return p;
  }

  // ---- scene --------------------------------------------------------------

  private drawScene(): void {
    const ctx = this.sctx;
    const { dpr, w, h } = this;
    const { x, y, z } = this.ed.cam;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = BG;
    ctx.fillRect(0, 0, w, h);
    this.drawGrid(ctx);

    const m = 40 / z;
    let ids = this.ed.spatial.search({ minX: x - m, minY: y - m, maxX: x + w / z + m, maxY: y + h / z + m });
    const { list, index } = this.ed.store.drawOrder();
    // When most things are on screen, the stored order is cheaper than sorting the hits.
    if (ids.length > list.length / 2) ids = list;
    else ids.sort((a, b) => index.get(a)! - index.get(b)!);
    this.drawNodes(ctx, ids, { k: dpr * z, ox: -x * z * dpr, oy: -y * z * dpr }, z, BG);
  }

  private drawGrid(ctx: CanvasRenderingContext2D): void {
    const { x, y, z } = this.ed.cam;
    let g = this.ed.grid;
    while (g * z < 12) g *= 5;
    const step = g * z;
    const sx0 = (Math.ceil(x / g) * g - x) * z;
    const sy0 = (Math.ceil(y / g) * g - y) * z;
    ctx.fillStyle = DOT;
    ctx.beginPath();
    for (let sx = sx0; sx < this.w; sx += step) {
      for (let sy = sy0; sy < this.h; sy += step) ctx.rect(sx - 0.75, sy - 0.75, 1.5, 1.5);
    }
    ctx.fill();
  }

  /** Draw items in the order given. Also used for PNG export. */
  drawNodes(ctx: CanvasRenderingContext2D, ids: readonly Id[], xf: Xf, z: number, bg: string): void {
    const store = this.ed.store;
    if (z < 0.2) return this.drawSimple(ctx, ids, xf, z);
    const text = z >= 0.35;
    const editing = this.ed.editing;
    const pen = new Pen(ctx);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.lineWidth = 1.5;
    ctx.textBaseline = 'middle';
    for (const id of ids) {
      const n = store.get(id);
      if (!n) continue;
      if (n.type === 'arrow') this.drawArrow(pen, n, xf, text && id !== editing, bg);
      else if (n.type !== 'group') this.drawShape(pen, n, xf, text && id !== editing);
    }
  }

  private drawShape(pen: Pen, s: ShapeNode, xf: Xf, withText: boolean): void {
    const ctx = pen.ctx;
    ctx.setTransform(xf.k, 0, 0, xf.k, s.x * xf.k + xf.ox, s.y * xf.k + xf.oy);
    if (s.type !== 'text') {
      const p = this.path(s.type, s.w, s.h);
      pen.fill(s.style.fill);
      ctx.fill(p);
      pen.stroke(s.style.stroke);
      if (s.style.dash) ctx.setLineDash([6, 4]);
      ctx.stroke(p);
      if (s.style.dash) ctx.setLineDash([]);
    }
    if (withText && s.label) {
      const isText = s.type === 'text';
      const font = isText ? FONT.text : FONT.label;
      const lh = isText ? LINE_H.text : LINE_H.label;
      const lines = this.wrap(s.label, font, labelWidth(s));
      const top = labelTop(s, lines.length);
      pen.font(font);
      pen.fill(isText ? s.style.stroke : LABEL);
      pen.align(isText ? 'left' : 'center');
      const tx = isText ? 0 : s.w / 2;
      for (let i = 0; i < lines.length; i++) ctx.fillText(lines[i], tx, top + i * lh + lh / 2);
    }
  }

  private drawArrow(pen: Pen, a: ArrowNode, xf: Xf, withText: boolean, bg: string): void {
    const ctx = pen.ctx;
    const pts = arrowPoints(this.ed.store, a);
    if (pts.length < 2) return;
    ctx.setTransform(xf.k, 0, 0, xf.k, xf.ox, xf.oy);
    pen.stroke(a.style.stroke);
    pen.fill(a.style.stroke);
    if (a.style.dash) ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();
    if (a.style.dash) ctx.setLineDash([]);
    const [t, l, r] = arrowHead(pts);
    ctx.beginPath();
    ctx.moveTo(t.x, t.y);
    ctx.lineTo(l.x, l.y);
    ctx.lineTo(r.x, r.y);
    ctx.closePath();
    ctx.fill();
    if (withText && a.label) {
      const m = polylineMid(pts);
      const w = this.measure(a.label, FONT.arrow) + 8;
      pen.fill(bg);
      ctx.fillRect(m.x - w / 2, m.y - LINE_H.arrow / 2, w, LINE_H.arrow);
      pen.font(FONT.arrow);
      pen.fill(LABEL);
      pen.align('center');
      ctx.fillText(a.label, m.x, m.y);
    }
  }

  /** Zoomed far out: boxes and lines only, batched into a few draw calls. */
  private drawSimple(ctx: CanvasRenderingContext2D, ids: readonly Id[], xf: Xf, z: number): void {
    const store = this.ed.store;
    ctx.setTransform(xf.k, 0, 0, xf.k, xf.ox, xf.oy);
    const pen = new Pen(ctx);
    const lines = new Path2D();
    const outlines = new Path2D();
    for (const id of ids) {
      const n = store.get(id);
      if (n?.type === 'arrow') {
        const pts = arrowPoints(store, n);
        lines.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) lines.lineTo(pts[i].x, pts[i].y);
      } else if (isShape(n) && n.type !== 'text') {
        pen.fill(n.style.fill);
        ctx.fillRect(n.x, n.y, n.w, n.h);
        outlines.rect(n.x, n.y, n.w, n.h);
      }
    }
    ctx.lineWidth = 1 / z;
    ctx.strokeStyle = '#a1a1aa';
    ctx.stroke(lines);
    ctx.strokeStyle = '#3f3f46';
    ctx.stroke(outlines);
  }

  // ---- overlay (screen space) ---------------------------------------------

  private drawOverlay(): void {
    const ctx = this.octx;
    const ed = this.ed;
    const store = ed.store;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.w, this.h);
    ctx.lineJoin = 'round';

    if (ed.scope) {
      const b = nodeBox(store, ed.scope);
      if (b) {
        ctx.setLineDash([5, 4]);
        this.rect(ctx, ed.screenBox(b), ACCENT, 1, 8);
        ctx.setLineDash([]);
      }
    }

    if (ed.hover && !ed.selection.has(ed.hover) && !ed.interacting) this.outline(ctx, ed.hover, 1);

    if (ed.selection.size <= 1000) for (const id of ed.selection) this.outline(ctx, id, 1.5);

    if (ed.selection.size > 1 && !ed.interacting) {
      const b = ed.selectionBox();
      if (b) {
        ctx.setLineDash([4, 4]);
        this.rect(ctx, ed.screenBox(b), ACCENT, 1, 6);
        ctx.setLineDash([]);
      }
    }

    if (ed.selection.size === 1 && !ed.editing) {
      const n = store.get([...ed.selection][0]);
      if (isShape(n)) {
        const b = ed.screenBox(nodeBox(store, n.id)!);
        for (const h of HANDLES) {
          const p = handlePoint(b, h);
          ctx.fillStyle = '#ffffff';
          ctx.strokeStyle = ACCENT;
          ctx.lineWidth = 1.5;
          ctx.fillRect(Math.round(p.x) - 4, Math.round(p.y) - 4, 8, 8);
          ctx.strokeRect(Math.round(p.x) - 3.5, Math.round(p.y) - 3.5, 7, 7);
        }
      } else if (n?.type === 'arrow') {
        const pts = arrowPoints(store, n);
        for (const p of [pts[0], pts[pts.length - 1]]) {
          const s = ed.toScreen(p);
          ctx.beginPath();
          ctx.arc(s.x, s.y, 5, 0, Math.PI * 2);
          ctx.fillStyle = '#ffffff';
          ctx.fill();
          ctx.strokeStyle = ACCENT;
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
      }
    }

    if (ed.marquee) {
      const b = ed.screenBox(ed.marquee);
      ctx.fillStyle = 'rgba(37, 99, 235, 0.08)';
      ctx.fillRect(b.minX, b.minY, b.maxX - b.minX, b.maxY - b.minY);
      this.rect(ctx, b, ACCENT, 1, 0);
    }

    if (ed.guides.length) {
      ctx.strokeStyle = GUIDE;
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      for (const g of ed.guides) {
        if (g.axis === 'x') {
          const a = ed.toScreen({ x: g.at, y: g.from }), b = ed.toScreen({ x: g.at, y: g.to });
          const x = Math.round(a.x) + 0.5;
          ctx.moveTo(x, a.y - 8);
          ctx.lineTo(x, b.y + 8);
        } else {
          const a = ed.toScreen({ x: g.from, y: g.at }), b = ed.toScreen({ x: g.to, y: g.at });
          const y = Math.round(a.y) + 0.5;
          ctx.moveTo(a.x - 8, y);
          ctx.lineTo(b.x + 8, y);
        }
      }
      ctx.stroke();
      ctx.setLineDash([]);
    }

    if (ed.preview) {
      if (ed.preview.target) this.outline(ctx, ed.preview.target, 2);
      const pts = ed.preview.pts.map((p) => ed.toScreen(p));
      if (pts.length > 1) {
        ctx.strokeStyle = ACCENT;
        ctx.fillStyle = ACCENT;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
        ctx.stroke();
        const [t, l, r] = arrowHead(pts);
        ctx.beginPath();
        ctx.moveTo(t.x, t.y);
        ctx.lineTo(l.x, l.y);
        ctx.lineTo(r.x, r.y);
        ctx.fill();
      }
    }
  }

  private rect(ctx: CanvasRenderingContext2D, b: Box, color: string, width: number, pad: number): void {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    const x = Math.round(b.minX - pad) + 0.5, y = Math.round(b.minY - pad) + 0.5;
    ctx.strokeRect(x, y, Math.round(b.maxX - b.minX + pad * 2), Math.round(b.maxY - b.minY + pad * 2));
  }

  private outline(ctx: CanvasRenderingContext2D, id: Id, width: number): void {
    const ed = this.ed;
    const n = ed.store.get(id);
    if (!n) return;
    if (n.type === 'arrow') {
      const pts = arrowPoints(ed.store, n).map((p) => ed.toScreen(p));
      ctx.strokeStyle = ACCENT;
      ctx.lineWidth = width + 1;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.stroke();
      return;
    }
    const b = nodeBox(ed.store, id);
    if (b) this.rect(ctx, ed.screenBox(b), ACCENT, width, n.type === 'group' ? 6 : 3);
  }

  // ---- export -------------------------------------------------------------

  async toPNG(scale = 2): Promise<Blob | null> {
    const store = this.ed.store;
    const box = docBox(store);
    if (!box) return null;
    const pad = 24;
    const w = box.maxX - box.minX + pad * 2, h = box.maxY - box.minY + pad * 2;
    scale = Math.min(scale, 16000 / w, 16000 / h);
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(w * scale);
    canvas.height = Math.ceil(h * scale);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const xf = { k: scale, ox: (pad - box.minX) * scale, oy: (pad - box.minY) * scale };
    this.drawNodes(ctx, store.drawOrder().list, xf, 1, '#ffffff');
    return new Promise((res) => canvas.toBlob(res, 'image/png'));
  }
}
