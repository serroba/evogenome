// A genome as 3D chromosomes: each one drawn as it looks just before a cell divides, copied, with the two copies
// held together. Lengths are to scale and the shading is real (how many genes each stretch holds); the shape is
// the textbook one, simplified to beads and rods. Nothing is drawn that the annotation does not say: the pinch
// (centromere) only where it is recorded, and circles only for DNA the annotation marks as circular.
import { el } from './ui.ts';
import { createStage, perspective, type Stage } from './gl.ts';
import type { Chromosome } from './schemas.ts';

type V3 = [number, number, number];

/** One thing to draw: a chromosome, possibly assembled as two pieces (the fly's 2L and 2R are the arms of one). */
export interface Body {
  label: string;
  parts: Chromosome[];
  /** letters in all its parts */
  length: number;
  /** where the centromere is, in letters from the start of the first part, or null if not recorded */
  cen: number | null;
  circular: boolean;
}

/** Groups the pieces of an assembly into chromosomes: pieces named nL and nR are the two arms of chromosome n. */
export function bodies(chroms: readonly Chromosome[]): Body[] {
  const byName = new Map(chroms.map((c) => [c.name, c]));
  const out: Body[] = [], used = new Set<string>();
  for (const c of chroms) {
    if (used.has(c.name)) continue;
    const arm = /^(.+)([LR])$/.exec(c.name), other = arm ? byName.get(`${arm[1] ?? ''}${arm[2] === 'L' ? 'R' : 'L'}`) : undefined;
    if (arm && other && c.type === 'Chromosome' && other.type === 'Chromosome' && !used.has(other.name)) {
      const [l, r] = arm[2] === 'L' ? [c, other] : [other, c];
      used.add(l.name); used.add(r.name);
      out.push({ label: arm[1] ?? c.name, parts: [l, r], length: l.length + r.length, cen: l.length, circular: false });
      continue;
    }
    used.add(c.name);
    out.push({ label: c.name, parts: [c], length: c.length, cen: c.cen ? Math.round((c.cen[0] + c.cen[1]) / 2) : null, circular: c.circular === true });
  }
  return out;
}

/** The piece, and the gene density there, at letter `at` of a body. */
function partAt(b: Body, at: number): [number, Chromosome] {
  let k = 0, from = 0;
  for (; k < b.parts.length - 1; k++) { const p = b.parts[k]; if (!p || at < from + p.length) break; from += p.length; }
  const p = b.parts[k] ?? b.parts[0];
  if (!p) throw new Error('a body with no parts');
  return [k, p];
}
function densityAt(b: Body, at: number): number {
  let from = 0;
  for (const p of b.parts) {
    if (at < from + p.length || p === b.parts.at(-1)) {
      const bins = p.density.length, i = Math.min(bins - 1, Math.max(0, Math.floor(((at - from) / p.length) * bins)));
      return (p.density[i] ?? 0) / (p.length / bins);
    }
    from += p.length;
  }
  return 0;
}

const FOV = (28 * Math.PI) / 180, R = 0.26, TALL = 10;
const smooth = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

interface Placed { body: Body; x: number; y: number; w: number; h: number; scale: number }
/** Lays the bodies out in rows, left to right, linear ones hanging from the top of their row. */
function layout(bs: readonly Body[]): { placed: Placed[]; w: number; h: number; enlarged: number } {
  const linear = bs.filter((b) => !b.circular), longest = Math.max(1, ...(linear.length > 0 ? linear : bs).map((b) => b.length));
  const perLetter = TALL / longest;
  const rows = bs.length > 9 ? Math.ceil(bs.length / 13) : 1, perRow = Math.ceil(bs.length / rows);
  let enlarged = 1;
  const sized = bs.map((b) => {
    if (!b.circular) { const h = Math.max(R * 3, b.length * perLetter); return { body: b, w: R * 4.2, h, scale: perLetter }; }
    const true_ = (b.length * perLetter) / (2 * Math.PI), d = Math.max(true_, 0.7) * 2;
    if (true_ < 0.7) enlarged = Math.max(enlarged, 0.7 / true_);
    return { body: b, w: d + R * 2, h: d + R * 2, scale: d / 2 };
  });
  const gap = R * 3.2, placed: Placed[] = [];
  let y = 0, width = 0;
  for (let r = 0; r < rows; r++) {
    const row = sized.slice(r * perRow, (r + 1) * perRow);
    const rowW = row.reduce((s, b) => s + b.w, 0) + gap * Math.max(0, row.length - 1), rowH = Math.max(...row.map((b) => b.h));
    let x = -rowW / 2;
    for (const b of row) { placed.push({ ...b, x: x + b.w / 2, y: y - b.h / 2 }); x += b.w + gap; }
    width = Math.max(width, rowW); y -= rowH + R * 5;
  }
  const height = -y - R * 5, shift = height / 2;
  for (const p of placed) p.y += shift;
  return { placed, w: width, h: height, enlarged };
}

interface Mesh { beads: Float32Array<ArrayBuffer>; rods: Float32Array<ArrayBuffer>; owner: Int32Array; centres: Float32Array }
/** Beads and rods for every body. `owner` says which (body, part) each bead belongs to: body * 4 + part. */
function build(placed: readonly Placed[], peak: number, pale: V3, dark: V3, ring: V3, hot: number): Mesh {
  const beads: number[] = [], rods: number[] = [], owner: number[] = [];
  const shade = (b: Body, at: number, base: V3, bi: number): V3 => {
    const c = mix(pale, base, Math.min(1, 0.08 + 0.92 * Math.sqrt(densityAt(b, at) / peak)));
    return bi === hot ? mix(c, [0.55, 0.3, 0.62], 0.45) : c;
  };
  const tube = (pts: V3[], radii: number[], cols: V3[], who: number[]): void => {
    pts.forEach((p, i) => {
      const r = radii[i] ?? R, c = cols[i] ?? pale;
      beads.push(p[0], p[1], p[2], 0, 0, 0, r, c[0], c[1], c[2]); owner.push(who[i] ?? 0);
      const q = pts[i + 1];
      if (q) rods.push(p[0], p[1], p[2], q[0], q[1], q[2], Math.min(r, radii[i + 1] ?? r) * 0.98, c[0], c[1], c[2]);
    });
  };
  placed.forEach((pl, bi) => {
    const b = pl.body;
    if (b.circular) {
      const n = Math.max(40, Math.round(pl.scale * 40)), pts: V3[] = [], cols: V3[] = [], who: number[] = [];
      for (let i = 0; i <= n; i++) {
        const t = i / n, a = t * 2 * Math.PI;
        pts.push([pl.x + Math.sin(a) * pl.scale, pl.y + Math.cos(a) * pl.scale, 0]);
        // an organelle's DNA is nearly all genes, and too short for density bins to mean much: one colour
        const organelle = b.parts[0]?.type !== 'Chromosome', solid: V3 = bi === hot ? mix(ring, [0.55, 0.3, 0.62], 0.45) : ring;
        cols.push(organelle ? solid : shade(b, Math.min(b.length - 1, t * b.length), ring, bi)); who.push(bi * 4);
      }
      tube(pts, pts.map(() => R * 0.55), cols, who);
      return;
    }
    const top = pl.y + pl.h / 2, n = Math.max(6, Math.ceil(pl.h / (R * 0.55)));
    const cenY = b.cen === null ? null : top - (b.cen / b.length) * pl.h;
    for (const side of [-1, 1]) {
      const pts: V3[] = [], radii: number[] = [], cols: V3[] = [], who: number[] = [];
      for (let i = 0; i <= n; i++) {
        const t = i / n, y = top - R + t * -(pl.h - 2 * R), at = Math.min(b.length - 1, t * b.length);
        // near the centromere the copies meet and narrow; without one they lie side by side all along
        const pinch = cenY === null ? 1 : smooth(0, R * 4, Math.abs(y - cenY));
        const off = R * (0.42 + 0.58 * pinch), wob = Math.sin(t * pl.h * 9 + side) * R * 0.08;
        pts.push([pl.x + side * off, y, wob]); radii.push(R * (0.72 + 0.28 * pinch));
        cols.push(shade(b, at, dark, bi)); who.push(bi * 4 + partAt(b, at)[0]);
      }
      tube(pts, radii, cols, who);
    }
  });
  const centres = new Float32Array(placed.flatMap((p) => [p.x, p.y]));
  return { beads: new Float32Array(beads), rods: new Float32Array(rods), owner: new Int32Array(owner), centres };
}

export interface Karyotype { destroy: () => void }

/**
 * Mounts the 3D chromosomes in `host`. `open(name)` is called with the piece clicked. Returns null without WebGL2
 * (the page's list of pieces says the same in words).
 */
export function mountKaryotype(host: HTMLElement, chroms: readonly Chromosome[], open: (name: string) => void): Karyotype | null {
  const canvas = el('canvas', { class: 'karyo', role: 'img' });
  const over = el('canvas', { class: 'helixover', 'aria-hidden': 'true' });
  let made: Stage | null = null;
  try { made = createStage(canvas); } catch (e) { console.warn(e); }
  const flat = over.getContext('2d');
  if (!made || !flat) return null;
  const stage = made, g2 = flat;

  const bs = bodies(chroms), { placed, w: sceneW, h: sceneH, enlarged } = layout(bs);
  const nuclear = chroms.filter((c) => c.type === 'Chromosome' && c.circular !== true);
  const peak = Math.max(1e-9, ...(nuclear.length > 0 ? nuclear : chroms).flatMap((c) => c.density.map((n) => n / (c.length / c.density.length))));
  const css = (name: string, fallback: V3): V3 => {
    const h = getComputedStyle(document.documentElement).getPropertyValue(name).trim().replace('#', '');
    return h.length === 6 ? [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as V3 : fallback;
  };
  const pale: V3 = [0.9, 0.92, 0.89], dark = css('--ink', [0.08, 0.15, 0.12]), ring: V3 = [0.62, 0.45, 0.12];
  let hot = -1, mesh = build(placed, peak, pale, dark, ring, hot);

  const wrap = el('div', { class: 'helixwrap karyowrap' }, canvas, over);
  const say = el('p', { class: 'hint karyohint', 'aria-live': 'polite' });
  const joined = bs.filter((b) => b.parts.length > 1), withCen = bs.some((b) => b.cen !== null && b.parts.length === 1);
  const circles = bs.filter((b) => b.circular), linear = bs.filter((b) => !b.circular);
  host.append(wrap, say, el('p', { class: 'fine' },
    linear.length > 0 ? 'Each chromosome is drawn as it looks just before a cell divides: copied, with the two copies held together. ' : '',
    withCen ? 'They meet at the pinch, the centromere, where the annotation records it. ' : '',
    joined.length > 0 ? `${joined.map((b) => b.parts.map((p) => p.name).join(' and ')).join(', ')} are the two arms of one chromosome each, assembled as separate pieces; they are joined here at the centromere between them. ` : '',
    linear.length > 0 && !withCen && joined.length === 0 ? 'This annotation does not record where the centromeres are, so the copies are drawn side by side all along. ' : '',
    circles.length > 0 ? `${circles.map((b) => b.parts[0]?.type !== 'Chromosome' ? b.parts[0]?.type ?? b.label : b.label === 'chromosome' ? 'The chromosome' : `Chromosome ${b.label}`).join(', ')}: ${circles.length === 1 ? 'a closed circle' : 'each a closed circle'} of DNA${enlarged > 1.5 ? `, drawn about ${Math.round(enlarged).toLocaleString('en')} times larger than to scale so it can be seen` : ''}. ` : '',
    'Lengths are to scale. Darker stretches hold more genes; these are not the stained bands of a microscope picture.'));

  let yaw = -0.25, pitch = 0.12, w = 0, h = 0, dpr = 1, raf = 0, dirty = true, drag: [number, number] | null = null, moved = 0, touched = false;
  const t0 = performance.now(), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const rotation = (): number[] => {
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    // Ry(yaw) * Rx(pitch), column-major
    return [cy, 0, -sy, sy * sp, cp, cy * sp, sy * cp, -sp, cy * cp];
  };
  const fit = (): number => { const t = Math.tan(FOV / 2), aspect = w / Math.max(1, h); return Math.max((sceneH * 0.56) / t, (sceneW * 0.56) / (t * aspect)) + TALL * 0.3; };
  /** Where a scene point lands on screen, in CSS pixels. */
  const project = (p: V3, rot: number[], dist: number): [number, number] => {
    const x = (rot[0] ?? 0) * p[0] + (rot[3] ?? 0) * p[1] + (rot[6] ?? 0) * p[2];
    const y = (rot[1] ?? 0) * p[0] + (rot[4] ?? 0) * p[1] + (rot[7] ?? 0) * p[2];
    const z = (rot[2] ?? 0) * p[0] + (rot[5] ?? 0) * p[1] + (rot[8] ?? 0) * p[2];
    const f = 1 / Math.tan(FOV / 2), k = f / (dist - z);
    return [w / 2 + ((x * k) / (w / h)) * (w / 2), h / 2 - y * k * (h / 2)];
  };
  /** Which body (and which of its parts) is under the pointer: anywhere within its outline counts. */
  const pick = (cx: number, cy: number): number => {
    const r = canvas.getBoundingClientRect(), mx = cx - r.left, my = cy - r.top, rot = rotation(), dist = fit();
    let best = -1, bestD = Infinity;
    placed.forEach((p, bi) => {
      const top = project([p.x, p.y + p.h / 2, 0], rot, dist), bottom = project([p.x, p.y - p.h / 2, 0], rot, dist);
      const half = Math.max(8, Math.abs(project([p.x + p.w / 2, p.y, 0], rot, dist)[0] - project([p.x - p.w / 2, p.y, 0], rot, dist)[0]) / 2);
      const dx = bottom[0] - top[0], dy = bottom[1] - top[1], len2 = Math.max(1, dx * dx + dy * dy);
      const t = Math.min(1, Math.max(0, ((mx - top[0]) * dx + (my - top[1]) * dy) / len2));
      const off = Math.hypot(mx - (top[0] + dx * t), my - (top[1] + dy * t));
      if (off > half + 4 || off >= bestD) return;
      bestD = off;
      const b = p.body, at = b.circular ? 0 : t * b.length;
      best = bi * 4 + (b.circular ? 0 : partAt(b, Math.min(b.length - 1, at))[0]);
    });
    return best;
  };
  const describe = (who: number): string => {
    const b = placed[Math.floor(who / 4)]?.body, p = b?.parts[who % 4];
    if (!b || !p) return 'Drag to turn them. Choose one to zoom in.';
    const name = p.type !== 'Chromosome' ? p.type : p.name === 'chromosome' ? 'The chromosome' : `Chromosome ${p.name}`;
    return `${name}: ${(p.length / 1e6).toLocaleString('en', { maximumFractionDigits: p.length < 1e7 ? 1 : 0 })} million letters, ${p.coding.toLocaleString('en')} genes. Click to zoom in.`;
  };
  say.textContent = describe(-1);
  canvas.setAttribute('aria-label', `A 3D model of ${String(bs.length)} chromosomes, to scale. The list below has the same pieces as links.`);

  function frame(now: number): void {
    raf = requestAnimationFrame(frame);
    const rect = wrap.getBoundingClientRect(), d = Math.min(2, window.devicePixelRatio > 0 ? window.devicePixelRatio : 1);
    if (rect.width !== w || rect.height !== h || d !== dpr) {
      w = rect.width; h = rect.height; dpr = d;
      for (const c of [canvas, over]) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
      dirty = true;
    }
    if (!touched && !calm) { yaw = -0.25 + Math.sin((now - t0) / 2600) * 0.22; dirty = true; }
    if (!dirty || w === 0) return;
    dirty = false;
    const rot = rotation(), dist = fit();
    stage.draw({ beads: mesh.beads, rods: mesh.rods, proj: perspective(FOV, w / h, 0.5, dist + TALL * 4), dist, depth: TALL, fog: [1, 1, 1], rot, fogMax: 0.25 });
    // the names, under each chromosome
    g2.setTransform(dpr, 0, 0, dpr, 0, 0); g2.clearRect(0, 0, w, h);
    g2.font = '600 13px system-ui, sans-serif'; g2.textAlign = 'center'; g2.textBaseline = 'top';
    placed.forEach((p, i) => {
      const [x, y] = project([p.x, p.y - p.h / 2 - R * 1.2, 0], rot, dist);
      g2.fillStyle = Math.floor(hot) === i ? '#5c2d6b' : '#14261f';
      g2.fillText(p.body.label, x, y);
    });
  }

  canvas.addEventListener('pointerdown', (e) => { drag = [e.clientX, e.clientY]; moved = 0; touched = true; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => {
    if (drag) {
      moved += Math.abs(e.clientX - drag[0]) + Math.abs(e.clientY - drag[1]);
      yaw = Math.max(-1.2, Math.min(1.2, yaw + (e.clientX - drag[0]) * 0.008));
      pitch = Math.max(-0.7, Math.min(0.7, pitch + (e.clientY - drag[1]) * 0.006));
      drag = [e.clientX, e.clientY]; dirty = true;
      return;
    }
    const who = pick(e.clientX, e.clientY), body = who < 0 ? -1 : Math.floor(who / 4);
    canvas.style.cursor = who < 0 ? 'grab' : 'pointer';
    say.textContent = describe(who);
    if (body !== hot) { hot = body; mesh = build(placed, peak, pale, dark, ring, hot); dirty = true; }
  });
  canvas.addEventListener('pointerup', (e) => {
    const wasClick = drag !== null && moved < 6;
    drag = null;
    if (!wasClick) return;
    const who = pick(e.clientX, e.clientY), part = placed[Math.floor(who / 4)]?.body.parts[who % 4];
    if (who >= 0 && part) open(part.name);
  });
  canvas.addEventListener('pointercancel', () => { drag = null; });
  canvas.addEventListener('pointerleave', () => { if (hot !== -1) { hot = -1; mesh = build(placed, peak, pale, dark, ring, hot); dirty = true; } say.textContent = describe(-1); });
  canvas.tabIndex = 0;
  canvas.addEventListener('keydown', (e) => {
    const keys: Readonly<Record<string, readonly [number, number]>> = { ArrowLeft: [-0.15, 0], ArrowRight: [0.15, 0], ArrowUp: [0, -0.1], ArrowDown: [0, 0.1] };
    const d = keys[e.key];
    if (!d) return;
    e.preventDefault(); touched = true;
    yaw = Math.max(-1.2, Math.min(1.2, yaw + d[0])); pitch = Math.max(-0.7, Math.min(0.7, pitch + d[1])); dirty = true;
  });
  const onResize = (): void => { dirty = true; };
  window.addEventListener('resize', onResize);
  wrap.style.setProperty('--ratio', String(Math.min(0.75, Math.max(0.3, sceneH / Math.max(1, sceneW)))));
  raf = requestAnimationFrame(frame);
  return { destroy: () => { cancelAnimationFrame(raf); window.removeEventListener('resize', onResize); stage.lose(); } };
}
