import type { Editor } from './editor';
import type { ArrowNode, Corners, Id, ShapeKind, ShapeNode } from './model';
import { isShape } from './model';
import {
  type Box,
  HANDLES,
  arrowHead,
  arrowParts,
  dashFor,
  arrowPoints,
  fontOf,
  MONO,
  SANS,
  handlePoint,
  labelTop,
  labelWidth,
  nodeBox,
  foldPath,
  headOf,
  outlinePath,
  polylineMid,
} from './geometry';
import { docBox, drawList } from './io';
import { INK, type Ink, type Theme, themeColor } from './theme';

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
  /** overlay colours for the frame being drawn */
  private ink: Ink = INK.light;

  constructor(
    private ed: Editor,
    private scene: HTMLCanvasElement,
    private overlay: HTMLCanvasElement,
  ) {
    this.sctx = scene.getContext('2d', { alpha: false })!;
    this.octx = overlay.getContext('2d')!;
    // Text is measured once and cached: measure again when the web fonts arrive.
    const loads = [SANS, MONO].flatMap((f) => [document.fonts.load(`400 14px ${f}`), document.fonts.load(`700 14px ${f}`)]);
    Promise.all(loads).then(() => {
      this.widths.clear();
      this.wraps.clear();
      this.ed.refitText();
      this.request(true);
    }, () => {});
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

  /** Cached outline of a shape, or of a document's folded flap. */
  private path(kind: ShapeKind | 'fold', w: number, h: number, corners?: Corners, head = 0): Path2D {
    const key = kind + w + ',' + h + ',' + head + (corners?.join('') ?? '');
    let p = this.paths.get(key);
    if (!p) {
      if (this.paths.size > 2000) this.paths.clear();
      p = new Path2D(kind === 'fold' ? foldPath(w, h) : outlinePath(kind, w, h, corners, head));
      this.paths.set(key, p);
    }
    return p;
  }

  // ---- scene --------------------------------------------------------------

  private drawScene(): void {
    const ctx = this.sctx;
    const { dpr, w, h } = this;
    const { x, y, z } = this.ed.cam;
    const ink = INK[this.ed.theme];
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = ink.bg;
    ctx.fillRect(0, 0, w, h);
    this.drawGrid(ctx, ink.dot);

    const m = 40 / z;
    let ids = this.ed.spatial.search({ minX: x - m, minY: y - m, maxX: x + w / z + m, maxY: y + h / z + m });
    const { list, index } = this.ed.store.drawOrder();
    // When most things are on screen, the stored order is cheaper than sorting the hits.
    if (ids.length > list.length / 2) ids = list;
    else ids.sort((a, b) => index.get(a)! - index.get(b)!);
    this.drawNodes(ctx, ids, { k: dpr * z, ox: -x * z * dpr, oy: -y * z * dpr }, z, ink.bg);
  }

  private drawGrid(ctx: CanvasRenderingContext2D, dot: string): void {
    const { x, y, z } = this.ed.cam;
    let g = this.ed.grid;
    while (g * z < 12) g *= 5;
    const step = g * z;
    const sx0 = (Math.ceil(x / g) * g - x) * z;
    const sy0 = (Math.ceil(y / g) * g - y) * z;
    ctx.fillStyle = dot;
    ctx.beginPath();
    for (let sx = sx0; sx < this.w; sx += step) {
      for (let sy = sy0; sy < this.h; sy += step) ctx.rect(sx - 0.75, sy - 0.75, 1.5, 1.5);
    }
    ctx.fill();
  }

  /** Draw items in the order given, in the current theme. Also used for PNG export. */
  drawNodes(ctx: CanvasRenderingContext2D, ids: readonly Id[], xf: Xf, z: number, bg: string): void {
    const store = this.ed.store;
    const theme = this.ed.theme;
    if (z < 0.2) return this.drawSimple(ctx, ids, xf, z, theme);
    const text = z >= 0.35;
    const editing = this.ed.editing;
    const pen = new Pen(ctx);
    const label = INK[theme].label;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.lineWidth = 1.5;
    ctx.textBaseline = 'middle';
    for (const id of ids) {
      const n = store.get(id);
      if (!n) continue;
      if (n.type === 'arrow') this.drawArrow(pen, n, xf, text && id !== editing, theme, label, bg);
      else if (n.type !== 'group') this.drawShape(pen, n, xf, text && id !== editing, theme, label);
    }
  }

  private drawShape(pen: Pen, s: ShapeNode, xf: Xf, withText: boolean, theme: Theme, label: string): void {
    const ctx = pen.ctx;
    ctx.setTransform(xf.k, 0, 0, xf.k, s.x * xf.k + xf.ox, s.y * xf.k + xf.oy);
    if (s.type !== 'text') {
      const p = this.path(s.type, s.w, s.h, s.style.corners, s.type === 'window' ? headOf(s) : 0);
      if (!s.style.hollow) {
        pen.fill(themeColor(s.style.fill, theme));
        ctx.fill(p);
      }
      if (s.type === 'document') {
        pen.fill(themeColor(s.style.stroke, theme));
        ctx.globalAlpha = 0.15;
        ctx.fill(this.path('fold', s.w, s.h));
        ctx.globalAlpha = 1;
      }
      pen.stroke(themeColor(s.style.stroke, theme));
      if (s.style.dash) ctx.setLineDash([6, 4]);
      ctx.stroke(p);
      if (s.style.dash) ctx.setLineDash([]);
    }
    if (withText && s.label) {
      const isText = s.type === 'text';
      const font = fontOf(s);
      const lh = font.lh;
      const lines = this.wrap(s.label, font.css, labelWidth(s));
      const top = labelTop(s, lines.length);
      pen.font(font.css);
      pen.fill(isText ? themeColor(s.style.stroke, theme) : label);
      pen.align(isText ? 'left' : 'center');
      const tx = isText ? 0 : s.w / 2;
      for (let i = 0; i < lines.length; i++) ctx.fillText(lines[i], tx, top + i * lh + lh / 2);
    }
  }

  private drawArrow(pen: Pen, a: ArrowNode, xf: Xf, withText: boolean, theme: Theme, label: string, bg: string): void {
    const ctx = pen.ctx;
    const pts = arrowPoints(this.ed.store, a);
    if (pts.length < 2) return;
    ctx.setTransform(xf.k, 0, 0, xf.k, xf.ox, xf.oy);
    const color = themeColor(a.style.stroke, theme);
    pen.stroke(color);
    pen.fill(color);
    const { width, line, heads } = arrowParts(a, pts);
    ctx.lineWidth = width;
    if (a.style.dash) ctx.setLineDash(dashFor(width));
    ctx.beginPath();
    ctx.moveTo(line[0].x, line[0].y);
    for (let i = 1; i < line.length; i++) ctx.lineTo(line[i].x, line[i].y);
    ctx.stroke();
    if (a.style.dash) ctx.setLineDash([]);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (const [t, l, r] of heads) {
      ctx.moveTo(t.x, t.y);
      ctx.lineTo(l.x, l.y);
      ctx.lineTo(r.x, r.y);
      ctx.closePath();
    }
    ctx.fill();
    if (withText && a.label) {
      const m = polylineMid(pts);
      const font = fontOf(a);
      const w = this.measure(a.label, font.css) + 8;
      pen.fill(bg);
      ctx.fillRect(m.x - w / 2, m.y - font.lh / 2, w, font.lh);
      pen.font(font.css);
      pen.fill(label);
      pen.align('center');
      ctx.fillText(a.label, m.x, m.y);
    }
  }

  /** Zoomed far out: boxes and lines only, batched into a few draw calls. */
  private drawSimple(ctx: CanvasRenderingContext2D, ids: readonly Id[], xf: Xf, z: number, theme: Theme): void {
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
        if (!n.style.hollow) {
          pen.fill(themeColor(n.style.fill, theme));
          ctx.fillRect(n.x, n.y, n.w, n.h);
        }
        outlines.rect(n.x, n.y, n.w, n.h);
      }
    }
    ctx.lineWidth = 1 / z;
    ctx.strokeStyle = INK[theme].farLine;
    ctx.stroke(lines);
    ctx.strokeStyle = INK[theme].farOutline;
    ctx.stroke(outlines);
  }

  // ---- overlay (screen space) ---------------------------------------------

  private drawOverlay(): void {
    const ctx = this.octx;
    const ed = this.ed;
    const store = ed.store;
    const ink = (this.ink = INK[ed.theme]);
    const ACCENT = ink.accent;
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
      if (isShape(n) || n?.type === 'group') {
        const b = ed.screenBox(nodeBox(store, n.id)!);
        for (const h of HANDLES) {
          const p = handlePoint(b, h);
          ctx.fillStyle = ink.handle;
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
          ctx.fillStyle = ink.handle;
          ctx.fill();
          ctx.strokeStyle = ACCENT;
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
        // segment handles: small bars along each draggable segment
        ctx.fillStyle = ink.handle;
        ctx.strokeStyle = ACCENT;
        ctx.lineWidth = 1.5;
        for (const s of ed.segmentHandles(n)) {
          const w = s.level ? 14 : 6, h = s.level ? 6 : 14;
          ctx.beginPath();
          ctx.roundRect(Math.round(s.p.x - w / 2) + 0.5, Math.round(s.p.y - h / 2) + 0.5, w - 1, h - 1, 3);
          ctx.fill();
          ctx.stroke();
        }
      }
    }

    if (ed.marquee) {
      const b = ed.screenBox(ed.marquee);
      ctx.fillStyle = ink.marquee;
      ctx.fillRect(b.minX, b.minY, b.maxX - b.minX, b.maxY - b.minY);
      this.rect(ctx, b, ACCENT, 1, 0);
    }

    if (ed.guides.length) {
      ctx.strokeStyle = ink.guide;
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
      ctx.strokeStyle = this.ink.accent;
      ctx.lineWidth = width + 1;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.stroke();
      return;
    }
    const b = nodeBox(ed.store, id);
    if (b) this.rect(ctx, ed.screenBox(b), this.ink.accent, width, n.type === 'group' ? 6 : 3);
  }

  // ---- export -------------------------------------------------------------

  /** PNG of everything, or only of the items in `only`. */
  async toPNG(scale = 2, only?: ReadonlySet<Id>): Promise<Blob | null> {
    const store = this.ed.store;
    const box = docBox(store, only);
    if (!box) return null;
    const pad = 24;
    const w = box.maxX - box.minX + pad * 2, h = box.maxY - box.minY + pad * 2;
    scale = Math.min(scale, 16000 / w, 16000 / h);
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(w * scale);
    canvas.height = Math.ceil(h * scale);
    const ctx = canvas.getContext('2d')!;
    const bg = INK[this.ed.theme].paper;
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const xf = { k: scale, ox: (pad - box.minX) * scale, oy: (pad - box.minY) * scale };
    this.drawNodes(ctx, drawList(store, only), xf, 1, bg);
    return new Promise((res) => canvas.toBlob(res, 'image/png'));
  }
}
