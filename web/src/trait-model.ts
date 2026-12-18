import { asset, el, put } from './ui.ts';
import { AMINO } from './genetics.ts';
import { version, type Site } from './trait-sites.ts';

type Atom = [number, number, number, number];

// A depth-sorted alpha-carbon trace. Never connect across an unresolved loop.
function backbone(atoms: Atom[], site: Site): HTMLElement {
  const canvas = el('canvas', {
    width: 960,
    height: 580,
    role: 'img',
    'aria-label': site.protein + ' backbone with position ' + String(site.residue) + ' highlighted',
  });
  const ctx = canvas.getContext('2d');
  const target = atoms.find((a) => a[0] === site.residue);
  if (!ctx || !target) return el('p', {}, '3D view unavailable.');
  const [cx, cy, cz] = [1, 2, 3].map((k) => atoms.reduce((sum, a) => sum + (a[k] ?? 0), 0) / atoms.length) as [
    number,
    number,
    number,
  ];
  const radius = Math.max(...atoms.map(([, x, y, z]) => Math.hypot(x - cx, y - cy, z - cz)));
  let yaw = -0.5,
    pitch = 0.5,
    close = false;
  function draw(): void {
    if (!ctx || !target) return;
    const scale = (close ? 580 : 270) / radius;
    const points = atoms.map(([n, u, v, w]) => {
      const x = u - (close ? target[1] : cx),
        y = v - (close ? target[2] : cy),
        z = w - (close ? target[3] : cz);
      const d = z * Math.cos(yaw) - x * Math.sin(yaw);
      return {
        n,
        x: 480 + scale * (x * Math.cos(yaw) + z * Math.sin(yaw)),
        y: 290 - scale * (y * Math.cos(pitch) - d * Math.sin(pitch)),
        z: (d * Math.cos(pitch) + y * Math.sin(pitch)) / radius,
      };
    });
    ctx.clearRect(0, 0, 960, 580);
    ctx.lineCap = 'round';
    const lines = points.flatMap((a, i) => {
      const b = points[i + 1];
      return a.n + 1 === b?.n ? [{ a, b }] : [];
    });
    for (const { a, b } of lines.sort((u, v) => u.a.z - v.a.z)) {
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.lineWidth = scale * 1.9 + 3;
      ctx.strokeStyle = '#0a201f';
      ctx.stroke();
      ctx.lineWidth -= 3;
      ctx.strokeStyle =
        Math.abs(a.n - site.residue) < 5
          ? '#ffc66b'
          : 'hsl(' +
            String(164 + (20 * a.n) / atoms.length) +
            ' 56% ' +
            String(Math.min(84, Math.max(20, 52 + a.z * 36))) +
            '%)';
      ctx.stroke();
    }
    const p = points.find((a) => a.n === site.residue);
    if (p) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 16, 0, Math.PI * 2);
      ctx.fillStyle = '#ffbd56';
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#fff';
      ctx.stroke();
    }
  }
  let x = 0,
    y = 0;
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId);
    x = e.clientX;
    y = e.clientY;
  };
  canvas.onpointermove = (e) => {
    if (!canvas.hasPointerCapture(e.pointerId)) return;
    yaw += (e.clientX - x) * 0.015;
    pitch += (e.clientY - y) * 0.015;
    x = e.clientX;
    y = e.clientY;
    draw();
  };
  const zoom = el(
    'button',
    {
      type: 'button',
      onclick: () => {
        close = !close;
        zoom.textContent = close ? 'Full view' : 'Zoom to site';
        draw();
      },
    },
    'Zoom to site',
  );
  draw();
  return el(
    'div',
    { class: 'protein-stage' },
    canvas,
    el(
      'div',
      { class: 'orbit-tools' },
      el(
        'button',
        {
          type: 'button',
          onclick: () => {
            yaw -= 0.5;
            draw();
          },
          'aria-label': 'Turn left',
        },
        '↶',
      ),
      zoom,
      el(
        'button',
        {
          type: 'button',
          onclick: () => {
            yaw += 0.5;
            draw();
          },
          'aria-label': 'Turn right',
        },
        '↷',
      ),
    ),
    el('small', {}, 'Drag to rotate · Gold marks position ' + String(site.residue)),
  );
}

export function molecule(s: Site, base: string): HTMLElement {
  const structure = el('div'),
    chain = el('div', {}, 'Loading protein…');
  if (s.pdb) {
    const id = s.pdb;
    void fetch(asset('proteins/' + id + '.json'))
      .then(async (r) => {
        const atoms = (await r.json()) as Atom[];
        put(
          structure,
          backbone(atoms, s),
          el(
            'p',
            { class: 'fine' },
            'Human reference structure · ',
            el('a', { href: 'https://www.rcsb.org/structure/' + id }, 'PDB ' + id),
            '. Gaps are unresolved regions. The dot stays visible through the fold.',
          ),
        );
      })
      .catch(() => {
        put(structure, '3D structure unavailable.');
      });
  }
  void fetch(asset('proteins/sequences.json'))
    .then(async (r) => {
      const reference = ((await r.json()) as Record<string, string>)[s.accession];
      if (!reference) throw new Error();
      const change = version(s, base);
      const seq = s.residue > 0 ? reference.slice(0, s.residue - 1) + change.amino + reference.slice(s.residue) : reference;
      const title = seq === reference ? 'Human reference sequence' : 'One substitution in the human sequence';
      const row = el('div', { class: 'aa-row' }),
        text = el('output');
      const slider = el('input', {
        type: 'range',
        min: 1,
        max: seq.length,
        value: Math.max(1, s.residue),
        'aria-label': 'Amino acid position',
      });
      function update(): void {
        const n = slider.valueAsNumber;
        put(
          row,
          Array.from({ length: 11 }, (_, i) => el('span', { class: i === 5 ? 'current' : '' }, seq.charAt(n + i - 6))),
        );
        text.textContent = String(n) + ' of ' + String(seq.length) + ' · ' + (AMINO[seq.charAt(n - 1)]?.[1] ?? '');
      }
      slider.oninput = update;
      update();
      put(
        chain,
        el('strong', {}, title),
        row,
        slider,
        text,
        s.residue > 0
          ? el(
              'button',
              {
                type: 'button',
                onclick: () => {
                  slider.value = String(s.residue);
                  update();
                },
              },
              'Return to ' + String(s.residue),
            )
          : null,
      );
    })
    .catch(() => {
      put(chain, 'Sequence unavailable.');
    });
  return el('div', {}, structure, el('div', { class: 'protein-chain' }, chain));
}
