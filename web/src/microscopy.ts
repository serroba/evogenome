// Measured spots in individual cells. Keep all chromosome copies together.
// No connecting curve or inferred gene location between measured points.
import { arr, DataError, int, obj, parse, record, tuple, type Infer } from './check.ts';
import { type References } from './chromosome-model.ts';
import { type Pose } from './chromosome-scene.ts';
import { portrait } from './draw.ts';
import { gestures } from './ribosome.ts';
import { names } from './tree-model.ts';
import { el, fmt, put } from './ui.ts';

const sample = obj({ cell: int, spots: record(arr(tuple(int, int, int))) });
const schema = obj({ human: arr(sample), mouse: arr(sample) });
type Sample = Infer<typeof sample>;
type Animal = 'human' | 'mouse';
type Point = [number, number, number];
const sides = [0, 1] as const;

export function microscopyData(raw: unknown): Infer<typeof schema> {
  const data = parse(schema, raw, 'chromosome-cells.json');
  for (const animal of ['human', 'mouse'] as const) {
    const count = animal === 'human' ? 23 : 20;
    if (data[animal].length !== 3) throw new DataError('Missing cell');
    for (const row of data[animal]) {
      const labels = Array.from({ length: count }, (_, i) => (i === count - 1 ? 'X' : String(i + 1)));
      if (Object.keys(row.spots).length !== count || labels.some(name => (row.spots[name]?.length ?? 0) === 0))
        throw new DataError('Missing chromosome in cell');
    }
  }
  return data;
}

interface Cloud {
  points: { x: number; y: number; z: number; active: boolean }[];
  radius: number;
}
export function pointSet(cell: Sample, selected: string, isolate: boolean): Cloud {
  const points = Object.entries(cell.spots).flatMap(([name, coords]) =>
    isolate && name !== selected ? [] : coords.map(p => ({ p, active: name === selected }))
  );
  const centre: Point = [0, 0, 0];
  for (const { p } of points) for (const i of [0, 1, 2] as const) centre[i] += p[i] / points.length;
  const centred = points.map(({ p: [x, y, z], active }) => ({ x: x - centre[0], y: y - centre[1], z: z - centre[2], active }));
  const radius = Math.max(1, ...centred.map(p => Math.hypot(p.x, p.y, p.z)));
  return { points: centred, radius };
}

function draw(canvas: HTMLCanvasElement, cloud: Cloud, pose: Pose, scale: number, right: boolean): void {
  const context = canvas.getContext('2d'),
    w = canvas.clientWidth,
    h = canvas.clientHeight;
  if (!context || w === 0 || h === 0) return;
  const dpi = Math.min(2, devicePixelRatio);
  if (canvas.width !== Math.round(w * dpi)) canvas.width = Math.round(w * dpi);
  if (canvas.height !== Math.round(h * dpi)) canvas.height = Math.round(h * dpi);
  context.setTransform(dpi, 0, 0, dpi, 0, 0);
  context.clearRect(0, 0, w, h);
  const ca = Math.cos(pose.yaw),
    sa = Math.sin(pose.yaw),
    cb = Math.cos(pose.tilt),
    sb = Math.sin(pose.tilt);
  const projected = cloud.points
    .map(p => {
      const x = p.x * ca + p.z * sa,
        z = p.z * ca - p.x * sa;
      return {
        x: w / 2 + scale * x,
        y: h / 2 + scale * (p.y * cb - z * sb),
        z: (p.y * sb + z * cb) / cloud.radius,
        active: p.active,
      };
    })
    .sort((a, b) => a.z - b.z);
  const accent = right ? '#86c9ff' : '#74f7d3';
  for (const highlight of [false, true]) {
    context.fillStyle = highlight ? accent : '#93b7bd';
    context.shadowBlur = highlight ? 9 : 0;
    context.shadowColor = accent;
    for (const p of projected) {
      if (p.active !== highlight) continue;
      const r = highlight ? 3.9 : 1.45;
      context.globalAlpha = highlight ? 0.88 + 0.12 * p.z : 0.33 + 0.23 * p.z;
      context.beginPath();
      context.arc(p.x, p.y, r, 0, Math.PI * 2);
      context.fill();
    }
  }
  context.shadowBlur = 0;
  context.globalAlpha = 1;
  // The bar measures projected physical distance. Never scale a single axis.
  const microns = [5, 2, 1, 0.5, 0.2, 0.1].find(n => n * 1000 * scale < w * 0.27) ?? 0.1;
  const bar = microns * 1000 * scale;
  context.fillStyle = '#edf6e5';
  context.fillRect(14, h - 17, bar, 2);
  context.font = '13px system-ui,sans-serif';
  context.fillText(String(microns) + ' µm', 14, h - 24);
}

export function showMicroscopy(view: HTMLElement, q: URLSearchParams, refs: References, raw: unknown): () => void {
  const data = microscopyData(raw);
  const initial: Pose = { yaw: -0.24, tilt: 0.38, zoom: 1 },
    pose = { ...initial };
  const mapQuery = new URLSearchParams(q);
  for (const key of ['scope', 'sample0', 'sample1', 'chr0', 'chr1', 'isolate']) mapQuery.delete(key);
  const samples = (['human', 'mouse'] as const).flatMap(animal => data[animal].map(cell => ({ animal, cell })));
  const controls = el('div', { class: 'chr-camera' });
  const whole = el(
    'button',
    {
      type: 'button',
      onclick: () => {
        isolate = false;
        reset();
        update();
      },
    },
    'All spots'
  );
  const only = el(
    'button',
    {
      type: 'button',
      onclick: () => {
        isolate = true;
        reset();
        update();
      },
    },
    'Selected only'
  );
  let isolate = q.get('isolate') === '1';
  function reset(): void {
    Object.assign(pose, initial);
    render();
  }
  function zoom(factor: number): void {
    pose.zoom = Math.min(4, Math.max(0.55, pose.zoom * factor));
    render();
  }
  function turn(dx: number, dy: number): void {
    pose.yaw += dx;
    pose.tilt += dy;
    render();
  }
  function defaultChr(animal: Animal): string {
    const genome = refs[animal];
    const key = q.get('gene');
    const gene = genome.genes[key === 'ATP5F1B' || key === 'GAPDH' ? key : 'RPS3'];
    const saved = q.get('a') === animal ? q.get('left') : q.get('b') === animal ? q.get('right') : null;
    return saved && Object.hasOwn(data[animal][0]?.spots ?? {}, saved) ? saved : (gene?.chromosome.name ?? '1');
  }
  const panels = sides.map(side => {
    const suffix = String(side);
    const choose = el(
      'select',
      { 'aria-label': side === 0 ? 'First cell' : 'Second cell' },
      samples.map(({ animal, cell }) =>
        el('option', { value: animal + String(cell.cell) }, names[animal] + ' · Cell ' + String(cell.cell))
      )
    );
    const select = el('select', { 'aria-label': side === 0 ? 'First highlighted chromosome' : 'Second highlighted chromosome' });
    const fallback = samples[side === 0 ? 0 : 3];
    if (!fallback) throw new DataError('Missing sample');
    const current = () => samples[choose.selectedIndex] ?? fallback;
    choose.value = q.get('sample' + suffix) ?? '';
    if (choose.selectedIndex < 0) choose.value = fallback.animal + String(fallback.cell.cell);
    const canvas = el('canvas', { tabindex: 0 }),
      summary = el('div', { class: 'chr-summary' }),
      total = el('p'),
      art = el('span');
    const field = el(
      'section',
      { class: 'chr-side' },
      el('div', { class: 'chr-species' }, art, choose),
      summary,
      el('div', { class: 'chr-display' }, canvas),
      el('div', { class: 'chr-choice' }, select),
      total
    );
    function populate(preferred: string | null): void {
      const { animal, cell } = current();
      put(art, portrait(animal));
      put(
        select,
        Object.keys(cell.spots).map(id => el('option', { value: id }, 'Chromosome ' + id))
      );
      select.value = preferred && Object.hasOwn(cell.spots, preferred) ? preferred : defaultChr(animal);
    }
    populate(q.get('chr' + suffix));
    let previous = current().animal;
    choose.onchange = () => {
      const animal = current().animal;
      populate(previous === animal ? select.value : null);
      previous = animal;
      update();
    };
    select.onchange = () => {
      update();
    };
    gestures(canvas, turn, zoom, reset, () => {
      isolate = !isolate;
      update();
    });
    function describe() {
      const { animal, cell } = current(),
        name = select.value;
      summary.textContent = animal === 'human' ? 'Lung fibroblast · IMR-90' : 'Embryonic stem cell · E14';
      const count = cell.spots[name]?.length ?? 0;
      const text = fmt(count) + ' spots on chromosome\u00a0' + name;
      put(total, el('strong', {}, text), ' · ' + fmt(Object.values(cell.spots).flat().length) + ' total');
      canvas.setAttribute('aria-label', names[animal] + '. ' + text + '. Arrow keys rotate, plus and minus zoom, Home resets.');
      return pointSet(cell, name, isolate);
    }
    return { field, choose, select, canvas, describe };
  });
  controls.append(
    el('span', {}, 'Drag to turn both'),
    el(
      'button',
      {
        type: 'button',
        'aria-label': 'Zoom out',
        onclick: () => {
          zoom(0.8);
        },
      },
      '−'
    ),
    el('button', { type: 'button', onclick: reset }, 'Reset'),
    el(
      'button',
      {
        type: 'button',
        'aria-label': 'Zoom in',
        onclick: () => {
          zoom(1.25);
        },
      },
      '+'
    )
  );
  const pair = el(
    'div',
    { class: 'chr-pair' },
    panels.map(p => p.field)
  );
  const unavailableY =
    (q.get('left') === 'Y' && ['mouse', 'human'].includes(q.get('a') ?? '')) ||
    (q.get('right') === 'Y' && ['mouse', 'human'].includes(q.get('b') ?? ''));
  const back = el(
    'a',
    { href: '#/chromosomes' + (mapQuery.size > 0 ? '?' + mapQuery.toString() : '') },
    '← Back to chromosome maps'
  );
  put(
    view,
    el(
      'article',
      { class: 'chr-lab chr-scope' },
      el(
        'header',
        {},
        el('h1', {}, 'Chromosomes inside cells'),
        el(
          'p',
          {},
          'Each dot marks DNA seen through a microscope. The bright dots belong to the chromosome you picked. Switch cells to see how its position varies.'
        )
      ),
      el('div', { class: 'chr-toolbar' }, back, el('div', { class: 'chr-switch' }, whole, only)),
      el(
        'p',
        { class: 'chr-caption' },
        'Both views use the same physical scale. One micrometre (µm) is a thousandth of a millimetre.'
      ),
      unavailableY
        ? el(
            'p',
            { class: 'chr-caption' },
            'These samples have no Y measurements. The starting view highlights the chromosomes carrying the chosen gene instead.'
          )
        : null,
      pair,
      controls,
      el(
        'div',
        { class: 'chr-story' },
        el('strong', {}, 'Why are there gaps? '),
        'Researchers marked short stretches of DNA. The dots show where those stretches sat, including multiple copies of a chromosome. We can’t trace the DNA between dots or pinpoint your gene in the cell.'
      ),
      el(
        'details',
        {},
        el('summary', {}, 'How these cells were measured'),
        el(
          'p',
          {},
          'Each view centres one sample. The human and mouse studies used different cell types and sampled different numbers of regions. Dot counts cannot tell us which chromosome contains more DNA.'
        ),
        el(
          'p',
          {},
          'Both studies recorded 3D positions. We converted the mouse measurements to nanometres, rounded to the nearest nanometre and centred both views. Colour and dot size are visual aids. Neither sample set here includes a Y chromosome.'
        ),
        el(
          'p',
          {},
          'Human lung cells · ',
          el('a', { href: 'https://doi.org/10.1016/j.cell.2020.07.032' }, 'Su et al., Cell (2020)'),
          ' · ',
          el('a', { href: 'https://doi.org/10.5281/zenodo.3928890' }, 'DNA-MERFISH data'),
          ' · experiment 1, cells 1, 2 and 3.'
        ),
        el(
          'p',
          {},
          'Mouse stem cells · ',
          el('a', { href: 'https://doi.org/10.1038/s41586-020-03126-2' }, 'Takei et al., Nature (2021)'),
          ' · ',
          el('a', { href: 'https://doi.org/10.5281/zenodo.3735329' }, 'DNA seqFISH+ data'),
          ' · replicate 1, field 0, cells 1, 2 and 4.'
        ),
        el(
          'p',
          {},
          'Both datasets are licensed under ',
          el('a', { href: 'https://creativecommons.org/licenses/by/4.0/' }, 'CC BY 4.0'),
          '.'
        )
      )
    )
  );
  let clouds: Cloud[] = [];
  function render(): void {
    const radius = Math.max(...clouds.map(c => c.radius));
    const extent = Math.min(...panels.map(p => Math.min(p.canvas.clientWidth, p.canvas.clientHeight)));
    const scale = (0.465 * extent * pose.zoom) / radius;
    panels.forEach(({ canvas }, i) => {
      const cloud = clouds[i];
      if (cloud) draw(canvas, cloud, pose, scale, i === 1);
    });
  }
  function update(save = true): void {
    whole.setAttribute('aria-pressed', String(!isolate));
    only.setAttribute('aria-pressed', String(isolate));
    clouds = panels.map(p => p.describe());
    render();
    if (save) {
      panels.forEach((p, i) => {
        q.set('sample' + String(i), p.choose.value);
        q.set('chr' + String(i), p.select.value);
      });
      if (isolate) q.set('isolate', '1');
      else q.delete('isolate');
      history.replaceState(null, '', '#/chromosomes?' + q.toString());
    }
  }
  update(false);
  const observer = new ResizeObserver(render);
  observer.observe(pair);
  return () => {
    observer.disconnect();
  };
}
