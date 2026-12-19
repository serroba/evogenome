// The vertical coordinate is time. Relatives occupy neighbouring sectors of
// the crown. Project the same 3D points for painting, picking and time cuts.
import { descendants, forks, parentOf, treeNodes, type NodeId, type Species } from './tree-model.ts';

interface Point { x: number; z: number; step: number }
interface Screen { x: number; y: number; depth: number }
export interface Camera { yaw: number; tilt: number; zoom: number }
interface Frame {
  camera: Camera; step: number; picked: readonly Species[]; target: number;
  tips: ReadonlyMap<Species, HTMLElement>; nodes: readonly HTMLElement[];
}
const rim: Species[] = ['ecoli', 'archaeon', 'pine', 'arabidopsis', 'yeast', 'human',
  'bonobo', 'mouse', 'zebrafish', 'housespider', 'monarch', 'fly', 'honeybee', 'fireant'];
const color: Record<Species, string> = {
  ecoli: '#61e0d6', archaeon: '#bbaafa', pine: '#a9de76', arabidopsis: '#a9de76', yeast: '#ffb97b',
  mouse: '#fdbe99', zebrafish: '#85dcee', human: '#f292c6', bonobo: '#f292c6', housespider: '#ff9470', fireant: '#ffcf72',
  honeybee: '#ffcf72', fly: '#8cbeff', monarch: '#8cbeff',
};
const positions = new Map<NodeId, Point>();
for (const [i, id] of rim.entries()) {
  const angle = Math.PI + 2 * Math.PI * (i + .5) / rim.length;
  // Leave room between the back and front tiers for the living-species labels.
  const z = Math.sin(angle) * .58 + Math.sign(Math.sin(angle)) * .42;
  positions.set(id, { x: Math.sign(Math.cos(angle)) * Math.sqrt(1 - z * z), z, step: 0 });
}
function position(id: NodeId): Point {
  const p = positions.get(id);
  if (!p) throw new Error('Unknown tree node');
  return p;
}
for (const [i, fork] of forks.entries()) {
  const members = fork.members.map(position);
  const mean = (key: 'x' | 'z'): number => members.reduce((sum, n) => sum + n[key], 0) / members.length;
  // Separate the oldest, widely shared ancestors near the central axis.
  const offsets = [-.13, .07, .08, 0, 0, 0, 0, -.06, .2, -.025, -.18, -.3, 0];
  positions.set(i + 1, { x: mean('x') * .85 + (offsets[i] ?? 0), z: mean('z') * .76 + (i === 0 ? .54 : 0), step: i + 1 });
}

function mix(a: number, b: number, t: number): number { return a + t * (b - a); }
function clamp(n: number, low: number, high: number): number { return Math.max(low, Math.min(high, n)); }

const edges = treeNodes.flatMap(id => {
  const parent = parentOf(id);
  if (parent === undefined) return [];
  const a = position(id), b = position(parent);
  const at = (step: number): Point => {
    const t = (step - a.step) / (b.step - a.step), bend = t * t * (3 - 2 * t);
    return { x: mix(a.x, b.x, bend), z: mix(a.z, b.z, bend), step };
  };
  const members = descendants(id);
  const ink = typeof id === 'string' ? color[id] : members.length === 2 && members[0] ? color[members[0]] : '#80dac6';
  return [{ id, parent, a, b, at, members, ink }];
});

function bead(ctx: CanvasRenderingContext2D, p: Screen, r: number, ink: string, lit: boolean): void {
  if (lit) {
    const light = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 3.7);
    light.addColorStop(0, ink + '99'); light.addColorStop(1, ink + '00');
    ctx.fillStyle = light; ctx.fillRect(p.x - 4 * r, p.y - 4 * r, 8 * r, 8 * r);
  }
  const shade = ctx.createRadialGradient(p.x - r * .25, p.y - r * .4, 0, p.x, p.y, r);
  shade.addColorStop(0, '#ffffff'); shade.addColorStop(.6, ink); shade.addColorStop(1, ink + '99');
  ctx.fillStyle = shade; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 2 * Math.PI); ctx.fill();
  ctx.strokeStyle = lit ? ink : '#032020'; ctx.lineWidth = 1.2; ctx.stroke();
}

function ring(ctx: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number, lit: boolean): void {
  ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, 2 * Math.PI);
  ctx.strokeStyle = lit ? '#79f3ef' : '#98dace38'; ctx.lineWidth = lit ? 1.45 : .85; ctx.stroke();
  if (!lit) return;
  ctx.fillStyle = '#4acce51b'; ctx.fill();
  ctx.beginPath();
  for (let i = -5; i <= 5; i++) {
    const u = i / 6, v = Math.sqrt(1 - u * u);
    ctx.moveTo(cx + rx * u, cy - ry * v); ctx.lineTo(cx + rx * u, cy + ry * v);
    ctx.moveTo(cx - rx * v, cy + ry * u); ctx.lineTo(cx + rx * v, cy + ry * u);
  }
  ctx.strokeStyle = '#9aece527'; ctx.lineWidth = 1; ctx.stroke();
}

function place(el: HTMLElement, x: number, y: number): void {
  el.style.transform = 'translate(' + String(x) + 'px,' + String(y) + 'px) translate(-50%,-50%)';
}

export function drawTree(canvas: HTMLCanvasElement, frame: Frame): void {
  const ctx = canvas.getContext('2d'), w = canvas.clientWidth, h = canvas.clientHeight;
  if (!ctx || w === 0 || h === 0) return;
  const dpi = Math.min(devicePixelRatio, 2);
  if (canvas.width !== Math.round(w * dpi)) canvas.width = Math.round(w * dpi);
  if (canvas.height !== Math.round(h * dpi)) canvas.height = Math.round(h * dpi);
  ctx.setTransform(dpi, 0, 0, dpi, 0, 0); ctx.clearRect(0, 0, w, h);
  const { camera, step, picked, target } = frame;
  const small = w < 560, count = forks.length, cx = w / 2;
  const radius = Math.min(w * .406, h * .62) * camera.zoom;
  const sin = Math.sin(camera.yaw), cos = Math.cos(camera.yaw);
  const depthRadius = Math.min(radius, h * .405 * camera.zoom) * Math.sin(camera.tilt);
  const rise = clamp(h - (small ? 67 : 84) - 2 * depthRadius / camera.zoom, h * .4, h * .68) * Math.cos(camera.tilt) * camera.zoom;
  const yAt = (s: number): number => h * .54 + (s / count - .5) * rise;
  const project = (p: Point): Screen => {
    const z = p.x * sin + p.z * cos;
    return { x: cx + radius * (p.x * cos - p.z * sin), y: yAt(p.step) + depthRadius * z, depth: z };
  };
  for (let i = 0; i <= count; i++) ring(ctx, cx, yAt(i), radius, depthRadius, false);
  ring(ctx, cx, yAt(step), radius, depthRadius, true);
  const chosen = Number.isInteger(step) && step > 0 ? descendants(step) : [];
  const projected = edges.map(e => {
    const selected = picked.length > 0 ? picked.some(s => e.members.includes(s)) && (target === 0 || e.parent <= target)
      : chosen.length > 0 && e.members.every(s => chosen.includes(s));
    const parent = project(e.b), tip = project(e.a);
    return { ...e, selected, parent, tip, depth: (tip.depth + parent.depth) / 2 };
  }).sort((a,b) => a.selected === b.selected ? a.depth - b.depth : Number(a.selected) - Number(b.selected));
  ctx.lineCap = 'round';
  for (const e of projected) {
    const ink = e.selected ? '#ffda83' : e.ink;
    ctx.globalAlpha = e.selected ? 1 : picked.length > 0 ? .28 : .77 + e.depth * .17;
    ctx.lineWidth = e.selected ? 3.1 : 1.65 + e.depth * .38;
    ctx.strokeStyle = ink;
    ctx.beginPath(); ctx.moveTo(e.tip.x, e.tip.y);
    const mid = (e.b.step - e.a.step) * rise / count / 3;
    // This cubic has linear time and smooth horizontal motion. Its intersection
    // with the plane is exactly project(e.at(step)), even while tilted.
    ctx.bezierCurveTo(e.tip.x, e.tip.y + mid, e.parent.x, e.parent.y - mid, e.parent.x, e.parent.y);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  for (const e of projected) {
    if (e.a.step < step && e.b.step > step) {
      const cut = project(e.at(step));
      bead(ctx, cut, e.selected ? 5.2 : 3.8, e.selected ? '#ffda83' : '#70f8ef', true);
    }
  }
  for (const [i, node] of frame.nodes.entries()) {
    const p = project(position(i + 1)), current = step === i + 1;
    place(node, p.x, p.y);
    node.style.zIndex = current ? '12' : String(Math.round(5 + p.depth * 3));
    const r = current ? 8 : small ? 4.6 : 5.7;
    bead(ctx, p, r, current ? '#ffda83' : '#f2c67c', current);
    if (current) {
      ctx.beginPath(); ctx.arc(p.x,p.y,r + 5,0,Math.PI * 2);
      ctx.strokeStyle = '#fff1bc'; ctx.lineWidth = 1.6; ctx.stroke();
    }
  }

  // Give each portrait its own slot on the front or back half of the crown.
  // The projected point stays fixed, with a short line out to the label.
  for (const front of [false, true]) {
    const row = Array.from(frame.tips, ([id, button]) => ({ id, button, p: project(position(id)) }))
      .filter(tip => (tip.p.depth >= 0) === front).sort((a,b) => a.p.x - b.p.x);
    for (const [i, { id, button, p }] of row.entries()) {
      const slot = w / row.length;
      const x = clamp(mix((i + .5) * slot, p.x, small ? 0 : .13), slot * .45, w - slot * .45);
      const height = small ? 43 : 55;
      const back = Math.max(height / 2 + 5, yAt(0) - depthRadius * .95 - height * .58);
      const tier = front ? Math.max(yAt(0) - 6, back + height + 7) : back;
      const y = clamp(tier, height / 2 + 5, h - height / 2);
      place(button, x, y);
      const active = picked.includes(id) || picked.length === 0 && chosen.includes(id);
      const ink = active ? '#ffda83' : color[id];
      ctx.strokeStyle = ink + '9c'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(p.x,p.y); ctx.lineTo(x,y + height / 2); ctx.stroke();
      bead(ctx, p, active ? 5.6 : 4.3, ink, step === 0 || active);
    }
  }
}
