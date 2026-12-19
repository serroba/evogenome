// A rotatable reference map. Distance along the axis represents DNA letters.
import { stainOpacity, type Chromosome } from './chromosome-model.ts';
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

export function drawChromosome(
  canvas: HTMLCanvasElement,
  pose: Pose,
  chr: Chromosome,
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
  const centre = chr.track?.centromere;
  const waist = centre ? (centre[0] + centre[1]) / 2 / chr.length : undefined;
  // Sections land exactly at band edges. The notch and gold pointer are
  // symbols centred at the annotated positions, with enlarged widths.
  const n = circular ? 112 : 80;
  const stops = new Set(Array.from({ length: n + 1 }, (_, i) => i / n));
  const bands = chr.track?.bands ?? [];
  for (const [end] of bands) stops.add(end / chr.length);
  if (waist !== undefined) stops.add(waist);
  if (fraction !== undefined) {
    stops.add(Math.max(0, fraction - 0.007));
    stops.add(Math.min(1, fraction + 0.007));
  }
  // Project the surface first, then draw the visible faces back to front.
  const points = Array.from(stops).sort((a, b) => a - b);
  const faces: { quad: Point[]; z: number; colour: string }[] = [];
  const sides = 28;
  let previous: Point[] = [];
  let prev = 0;
  const colour = second ? [126, 193, 255] : [104, 234, 193];
  for (const t of points) {
    const tip = circular ? 1 : Math.sqrt(1 - Math.max(0, 1 - (Math.min(t, 1 - t) * length) / radius) ** 2);
    const pinch = waist === undefined ? 1 : 1 - 0.53 * Math.exp(-(((t - waist) / 0.025) ** 2));
    const r = radius * tip * pinch;
    const ring = Array.from({ length: sides }, (_, i) => {
      const angle = (i * 2 * Math.PI) / sides;
      return project(t, r * Math.cos(angle), (circular ? -1 : 1) * r * Math.sin(angle));
    });
    const mid = (t + prev) / 2;
    const stain = bands.find(([end]) => mid * chr.length < end)?.[2] ?? '';
    const gold = fraction !== undefined && Math.abs(mid - fraction) < 0.007;
    const pigment = gold ? [255, 197, 63] : colour;
    const shade = gold ? 1 : 1 - stainOpacity(stain);
    for (let i = 0; i < sides; i++) {
      const next = (i + 1) % sides;
      const a = previous[i],
        b = ring[i],
        d = previous[next],
        e = ring[next];
      if (!a || !b || !d || !e) continue;
      const ux = e.x - a.x,
        uy = e.y - a.y,
        uz = e.z - a.z;
      const vx = d.x - b.x,
        vy = d.y - b.y,
        vz = d.z - b.z;
      const nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz,
        nz = ux * vy - uy * vx;
      if (nz >= 0) continue;
      const light = Math.max(0, (nx * 0.18 + ny * 0.57 - nz * 0.8) / Math.hypot(nx, ny, nz));
      const rgb = pigment.map(v => Math.min(255, Math.round(v * (0.27 + 0.76 * light) * shade + 52 * light ** 14)));
      faces.push({ quad: [a, b, e, d], z: (a.z + b.z + d.z + e.z) / 4, colour: 'rgb(' + rgb.join(',') + ')' });
    }
    previous = ring;
    prev = t;
  }
  c.lineJoin = 'round';
  c.lineWidth = 0.65;
  for (const face of faces.sort((a, b) => a.z - b.z)) {
    c.beginPath();
    for (const p of face.quad) c.lineTo(p.x, p.y);
    c.closePath();
    c.strokeStyle = c.fillStyle = face.colour;
    c.fill();
    c.stroke();
  }
  if (length < 4) {
    // A fine guide shows where the record lies, without enlarging its length.
    c.fillStyle = second ? '#70b8fa' : '#69e5c0';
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
