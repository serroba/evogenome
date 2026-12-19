// A schematic fibre follows a straight or circular reference axis. Only the
// length along the axis and the gene position are data. The coils are illustrative.
export interface Pose {
  yaw: number;
  tilt: number;
  zoom: number;
}
interface Point {
  x: number;
  y: number;
  z: number;
}

// Keep the three small textures between frames while dragging.
const textures = new Map<string, HTMLCanvasElement>();

export function drawChromosome(
  canvas: HTMLCanvasElement,
  pose: Pose,
  size: number,
  circular: boolean,
  fraction: number | undefined,
  second: boolean
): { x: number; y: number } | undefined {
  const c = canvas.getContext('2d'),
    w = canvas.clientWidth,
    h = canvas.clientHeight;
  if (!c || w === 0 || h === 0) return;
  const dpi = Math.min(2, devicePixelRatio);
  if (canvas.width !== Math.round(w * dpi)) canvas.width = Math.round(w * dpi);
  if (canvas.height !== Math.round(h * dpi)) canvas.height = Math.round(h * dpi);
  c.setTransform(dpi, 0, 0, dpi, 0, 0);
  c.clearRect(0, 0, w, h);
  const length = pose.zoom * size * (circular ? Math.min(w, h) * 0.68 : Math.min(w * 0.81, h * 1.83));
  const radius = Math.min(24 * pose.zoom, length * (circular ? 0.087 : 0.065));
  const ca = Math.cos(pose.yaw),
    sa = Math.sin(pose.yaw);
  const cb = Math.cos(pose.tilt),
    sb = Math.sin(pose.tilt);
  function project(t: number, offset: number, depth: number): Point {
    const theta = 2 * Math.PI * t;
    const x = circular ? Math.sin(theta) * (length / 2 + offset) : (t - 0.5) * length;
    const y = circular ? -Math.cos(theta) * (length / 2 + offset) : offset;
    const u = x * ca + depth * sa,
      z = depth * ca - x * sa;
    const v = y * cb - z * sb;
    return { x: w / 2 + u * 0.965 + v * 0.262, y: h / 2 + v * 0.965 - u * 0.262, z: z * cb + y * sb };
  }
  const ink = second ? ['#d9eeff', '#70b8fa', '#30659c', '#143454'] : ['#cfffee', '#69e5c0', '#258c81', '#0a474d'];
  // Pre-shaded beads are sorted by depth, including the gold band around the
  // gene. The pointer stays visible even when that side turns away.
  const beads: { p: Point; r: number; gold: boolean }[] = [];
  const turns = circular ? 52 : 17;
  const n = turns * 18;
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      angle = t * turns * 2 * Math.PI;
    const r = radius * (0.67 + 0.055 * Math.cos(3 * angle));
    beads.push({ p: project(t, r * Math.sin(angle), r * Math.cos(angle)), r: radius * 0.41, gold: false });
    beads.push({ p: project(t, 0, 0), r: radius * 0.67, gold: false });
  }
  if (fraction !== undefined)
    for (let i = 0; i < 48; i++) {
      const a = (i * Math.PI) / 24;
      beads.push({
        p: project(fraction, radius * 1.17 * Math.cos(a), radius * 1.17 * Math.sin(a)),
        r: radius * 0.19,
        gold: true,
      });
    }
  function sprite(colours: string[]): HTMLCanvasElement {
    const key = colours.join('');
    const cached = textures.get(key);
    if (cached) return cached;
    const texture = document.createElement('canvas');
    texture.width = texture.height = 80;
    const pen = texture.getContext('2d');
    if (!pen) return texture;
    const fill = pen.createRadialGradient(28, 22, 2, 40, 40, 40);
    colours.forEach((colour, i) => {
      fill.addColorStop(i / 3, colour);
    });
    pen.fillStyle = fill;
    pen.beginPath();
    pen.arc(40, 40, 40, 0, 2 * Math.PI);
    pen.fill();
    textures.set(key, texture);
    return texture;
  }
  const normal = sprite(ink),
    gold = sprite(['#fffade', '#ffdc79', '#e19a38', '#a46a15']);
  if (length >= 1)
    for (const { p, r, gold: mark } of beads.sort((a, b) => a.p.z - b.p.z)) {
      c.globalAlpha = mark ? 1 : 0.78 + 0.22 * Math.tanh(p.z / (radius * 2));
      c.drawImage(mark ? gold : normal, p.x - r, p.y - r, r * 2, r * 2);
    }
  c.globalAlpha = 1;
  if (length < 4) {
    // A fine guide shows where the record lies, without enlarging its length.
    c.fillStyle = ink[1] ?? '#fff';
    c.fillRect(w / 2 - 0.5, h / 2 - 3, 1, 6);
    c.font = '14px system-ui,sans-serif';
    c.textAlign = 'center';
    c.fillText('Too small to see. Try “Fit each”.', w / 2, h / 2 - 25);
  }
  if (fraction === undefined) return;
  const pt = project(fraction, 0, 0);
  const direction = length >= 4 && pt.y > h / 2 ? -1 : 1;
  if (pt.x < 0 || pt.x > w || pt.y < 0 || pt.y > h) return;
  // Keep the tag outside a ring when there is room beside it.
  const beside = circular && length / 2 + 115 < w / 2;
  const x = beside ? w / 2 + (pt.x > w / 2 ? 1 : -1) * (length / 2 + 62) : Math.min(w - 66, Math.max(66, pt.x));
  const y = Math.min(h - 21, Math.max(21, beside ? pt.y : pt.y + direction * (radius * 1.35 + 38)));
  c.strokeStyle = '#ffe1a1';
  c.lineWidth = 1.6;
  c.beginPath();
  c.moveTo(pt.x, pt.y);
  c.lineTo(x, y);
  c.stroke();
  return { x, y };
}
