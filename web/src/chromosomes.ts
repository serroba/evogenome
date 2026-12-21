import {
  bandAt,
  stainOpacity,
  chromosomeName,
  chromosomeReferences,
  locationURL,
  scaleLimits,
  type Address,
  type Chromosome,
  type Genome,
  type References,
} from './chromosome-model.ts';
import { drawChromosome, type Pose } from './chromosome-scene.ts';
import { traceDNA } from './introgression.ts';
import { showMicroscopy } from './microscopy.ts';
import { portrait } from './life.ts';
import { type Family } from './life-model.ts';
import { gestures } from './ribosome.ts';
import { names, species, type Species } from './tree-model.ts';
import { asset, bp, el, fmt, put } from './ui.ts';

const sides = [0, 1] as const;
type Side = (typeof sides)[number];
type Pair = [Species, Species];
const jobs: [Family, string, string][] = [
  ['RPS3', 'Building proteins', 'the gene for uS3, part of the machine that builds proteins'],
  ['ATP5F1B', 'Supplying energy', 'a gene for part of a machine that makes ATP, a cell’s energy supply'],
  ['GAPDH', 'Breaking down sugar', 'a gene for an enzyme that helps process sugar'],
];
const button = (text: string, action: () => void, label = text) =>
  el('button', { type: 'button', onclick: action, 'aria-label': label }, text);
const pressed = (b: HTMLButtonElement, active: boolean): void => {
  b.setAttribute('aria-pressed', String(active));
};
const title = (g: Genome, c: Chromosome): string => chromosomeName(g, c) + ' · ' + fmt(c.length) + ' letters';

export function showChromosomes(view: HTMLElement, q: URLSearchParams): () => void {
  const abort = new AbortController();
  let dispose: (() => void) | undefined;
  window.scrollTo(0, 0);
  put(view, el('p', { role: 'status', class: 'ribo-loading' }, 'Opening chromosome maps…'));
  async function read(file: string): Promise<unknown> {
    const response = await fetch(asset(file), { signal: abort.signal });
    if (!response.ok) throw new Error('Missing reference');
    return response.json();
  }
  const scope = q.get('scope') === '1';
  void Promise.all([
    read('life.json'),
    read('tree-examples.json'),
    read('chromosome-maps.json'),
    scope ? read('chromosome-cells.json') : null,
  ])
    .then(([life, extra, maps, images]) => {
      if (abort.signal.aborted) return;
      const refs = chromosomeReferences(life, extra, maps);
      dispose = scope ? showMicroscopy(view, q, refs, images) : mount(view, q, refs);
    })
    .catch(() => {
      if (!abort.signal.aborted)
        put(
          view,
          el(
            'p',
            { role: 'alert', class: 'ribo-loading' },
            'The chromosome maps could not load. ',
            el('a', { href: '#/tree' }, 'Back to the tree')
          )
        );
    });
  return () => {
    abort.abort();
    dispose?.();
  };
}

function count(g: Genome): string {
  if (g.kind === 'chloroplast') return 'Chloroplast DNA only';
  if (g.kind === 'circular') return '1 circular chromosome';
  if (g.id === 'human' || g.id === 'mouse' || g.id === 'bonobo') return '1–' + String(g.chromosomes.length - 2) + ', X and Y';
  return String(g.chromosomes.length) + ' chromosomes shown';
}

function notes(g: Genome, selected: Chromosome): HTMLElement {
  const ncbi = 'https://www.ncbi.nlm.nih.gov/';
  const ref = g.kind === 'nuclear' ? 'datasets/genome/' + g.accession + '/' : 'nuccore/' + g.accession;
  return el(
    'section',
    {},
    el('strong', {}, names[g.id] + ' · '),
    el('a', { href: ncbi + ref }, g.accession + ' ↗'),
    el('p', {}, title(g, selected)),
    selected.parts.map(p =>
      el(
        'div',
        {},
        p.name + ' · ',
        p.acc.split('+').map(acc => el('a', { href: ncbi + 'nuccore/' + acc }, acc + ' ↗ '))
      )
    ),
    selected.track
      ? el(
          'p',
          {},
          g.id === 'yeast'
            ? el(
                'a',
                { href: 'https://hgdownload.soe.ucsc.edu/goldenPath/sacCer3/database/sgdOther.txt.gz' },
                'SGD centromeres via UCSC ↗'
              )
            : el(
                'a',
                { href: 'https://genome.ucsc.edu/cgi-bin/hgTrackUi?g=cytoBand&db=' + (g.id === 'human' ? 'hg38' : 'mm39') },
                'UCSC chromosome bands ↗'
              ),
          g.id === 'mouse' && selected.track.centromere
            ? el('a', { href: 'https://genome.ucsc.edu/cgi-bin/hgTrackUi?g=gap&db=mm39' }, ' · Centromere gaps ↗')
            : null
        )
      : null,
    g.id === 'fly'
      ? el(
          'p',
          {},
          'The two arms of chromosomes 2 and 3 are drawn together. Gene coordinates count from the start of the named arm.'
        )
      : null,
    g.id === 'pine'
      ? el(
          'p',
          {},
          'This reference covers the chloroplast, a small part of the cell with its own DNA. It leaves out the pine’s nuclear chromosomes.'
        )
      : null,
    g.id === 'human'
      ? el(
          'p',
          {},
          'The human reference lists 1–22, X and Y. Most human cells have ',
          el(
            'a',
            { href: 'https://www.genome.gov/about-genomics/fact-sheets/Chromosome-Abnormalities-Fact-Sheet' },
            '23 pairs ↗'
          ),
          '.'
        )
      : null
  );
}

function finding(pair: Pair, selected: [Chromosome, Chromosome]): string {
  const [a, b] = selected;
  const large = a.length >= b.length ? 0 : 1,
    small = large === 0 ? 1 : 0;
  const ratio = selected[large].length / selected[small].length;
  const amount = ratio > 10 ? fmt(ratio) : String(Number(ratio.toFixed(2)));
  if (ratio < 1.01) return 'The selected DNA lengths differ by less than 1%.';
  const label = (i: Side): string => {
    const id = pair[i],
      name = id === 'ecoli' ? names[id] : names[id].toLowerCase();
    if (id === 'pine') return name + ' chloroplast DNA';
    if (id === 'ecoli' || id === 'archaeon') return name + '’s circular chromosome';
    const chr = selected[i].name;
    return name + ' ' + (chr.startsWith('LG') ? 'linkage group ' + chr.slice(2) : 'chromosome ' + chr);
  };
  const first = label(large);
  return first.charAt(0).toUpperCase() + first.slice(1) + ' has about ' + amount + '× as much DNA as ' + label(small) + '.';
}

function mount(view: HTMLElement, q: URLSearchParams, refs: References): () => void {
  const a = species.find(id => id === q.get('a')) ?? 'human';
  const b = species.find(id => id === q.get('b') && id !== a) ?? (a === 'yeast' ? 'human' : 'yeast');
  const pair: Pair = [a, b];
  let family = jobs.find(([id]) => id === q.get('gene'))?.[0] ?? 'RPS3';
  let shared = q.get('scale') === 'same',
    detail = q.get('view') === '3d';
  let selected: [Chromosome, Chromosome], genes: [Address, Address];
  const initial = (): Pose => ({ yaw: -0.18, tilt: 0.36, zoom: 1 });
  const pose = initial();
  const genome = (i: Side): Genome => refs[pair[i]];
  const intro = el('p'),
    caption = el('p', { class: 'chr-caption' }),
    result = el('p', { class: 'chr-result', 'aria-live': 'polite' });
  const source = el('div', { class: 'chr-records' }),
    follow = el('div', { class: 'chr-follow' });
  let expanded = false;
  function toggleFacts(): void {
    expanded = !expanded;
    update();
  }
  const locate = button('Find the gene', () => {
    chooseGenes();
    update();
  });
  const jobButtons = jobs.map(([key, label]) =>
    button(label, () => {
      family = key;
      chooseGenes();
      Object.assign(pose, initial());
      update();
    })
  );
  const all = button('All chromosomes', () => {
    detail = false;
    update();
  });
  const zoomIn = button('3D map', () => {
    detail = true;
    reset();
    update();
  });
  const fit = button('Fit each', () => {
    shared = false;
    update();
  });
  const same = button('Same scale', () => {
    shared = true;
    update();
  });
  const camera = el(
    'div',
    { class: 'chr-camera' },
    el('span', {}, 'Drag to turn both'),
    button(
      '−',
      () => {
        zoom(0.8);
      },
      'Zoom out'
    ),
    button('Reset', reset),
    button(
      '+',
      () => {
        zoom(1.25);
      },
      'Zoom in'
    )
  );
  const scopeLink = el('a', { class: 'chr-microscope' }, 'Human & mouse microscopy →');
  const pairView = el('div', { class: 'chr-pair' });
  const panels = sides.map(i => {
    const art = el('span'),
      select = el(
        'select',
        { 'aria-label': i === 0 ? 'First species' : 'Second species' },
        species.map(id => el('option', { value: id }, names[id]))
      );
    select.onchange = () => {
      const id = species.find(s => s === select.value);
      if (!id) return;
      const j = i === 0 ? 1 : 0;
      if (id === pair[j]) pair[j] = pair[i];
      pair[i] = id;
      chooseGenes();
      reset();
      update();
    };
    const summary = el('div', { class: 'chr-summary' }),
      grid = el('div', { class: 'chr-grid' });
    const canvas = el('canvas', { tabindex: 0 });
    const pin = button('', toggleFacts);
    pin.className = 'chr-pin';
    const facts = el('p', { class: 'chr-facts', id: 'gene-facts-' + String(i) });
    pin.setAttribute('aria-controls', facts.id);
    gestures(canvas, turn, zoom, reset, () => {
      if (selected[i] === genes[i].chromosome) toggleFacts();
    });
    const choice = el('select', { 'aria-label': i === 0 ? 'First chromosome' : 'Second chromosome' });
    choice.onchange = () => {
      pick(i, choice.selectedIndex);
    };
    const landmark = el('div', { class: 'chr-landmark' });
    const length = el('strong'),
      address = el('div', { class: 'chr-address' });
    const prev = button(
      '‹',
      () => {
        cycle(i, -1);
      },
      'Previous chromosome on the ' + (i === 0 ? 'left' : 'right')
    );
    const next = button(
      '›',
      () => {
        cycle(i, 1);
      },
      'Next chromosome on the ' + (i === 0 ? 'left' : 'right')
    );
    const root = el(
      'section',
      { class: 'chr-side' },
      el('div', { class: 'chr-species' }, art, select),
      summary,
      el('div', { class: 'chr-display' }, grid, canvas, pin),
      facts,
      el('div', { class: 'chr-choice' }, prev, choice, next),
      length,
      landmark,
      address
    );
    pairView.append(root);
    return { select, art, summary, grid, choice, canvas, pin, facts, length, landmark, address, prev, next };
  });
  const story = el('div', { class: 'chr-story' });
  const page = el(
    'article',
    { class: 'chr-lab' },
    el('header', {}, el('h1', {}, 'Compare chromosomes'), intro),
    el('div', { class: 'chr-jobs', role: 'group', 'aria-label': 'Find a gene by its job' }, jobButtons),
    el(
      'div',
      { class: 'chr-toolbar' },
      el('div', { class: 'chr-switch', role: 'group', 'aria-label': 'View' }, all, zoomIn),
      scopeLink,
      el('div', { class: 'chr-switch', role: 'group', 'aria-label': 'Length scale' }, fit, same)
    ),
    caption,
    pairView,
    camera,
    el('div', { class: 'chr-conclusion' }, result, locate),
    follow,
    story,
    el(
      'details',
      {},
      el('summary', {}, 'How to read these maps and check the sources'),
      el(
        'p',
        {},
        'Each label represents one chromosome in a reference, even if a cell has several copies. We show both X and Y where listed. Nuclear totals omit mitochondrial and chloroplast DNA. Assembly gaps and missing pieces can affect lengths.'
      ),
      el(
        'p',
        {},
        'Numbers are local to each species. Two chromosomes called “1” need not contain the same genes. A shared gene is one clue to ancestry. Chromosome length alone cannot date a split.'
      ),
      el(
        'p',
        {},
        'The gold pin marks the middle of the whole gene, including any intervening DNA. The coordinates start at 1 on the named record. The DNA reader counts only the letters that code for the protein. The 3D maps show the order of DNA along a reference. Width and marker sizes are illustrative. See microscopy for actual measurements inside cells.'
      ),
      el(
        'p',
        {},
        'Shaded stripes show approximate bands seen when chromosomes are stained. A white mark on the overview and a narrow waist on the 3D map show a centromere, where the cell attaches machinery to separate chromosome copies. The human positions use band estimates and the mouse ones use gaps in the reference. Yeast positions come from annotated DNA. We leave unrecorded landmarks blank.'
      ),
      source
    )
  );
  put(view, page);

  function chooseGenes(restore = false): void {
    if (!genome(0).genes[family] || !genome(1).genes[family]) family = 'RPS3';
    const left = genome(0).genes[family],
      right = genome(1).genes[family];
    if (!left || !right) throw new Error('Missing address');
    genes = [left, right];
    const target = (i: Side, key: string): Chromosome =>
      (restore ? genome(i).chromosomes.find(c => c.name === q.get(key)) : undefined) ?? genes[i].chromosome;
    selected = [target(0, 'left'), target(1, 'right')];
    if (pair.includes('pine') || pair.includes('archaeon')) {
      intro.textContent = pair.includes('pine')
        ? 'The pine sample covers only chloroplast DNA. Gold marks the one gene we can compare here. It codes for uS3, part of the machine that builds proteins.'
        : 'Gold marks the shared gene for uS3. The archaeon has a circular chromosome. Only this gene is available for this pair.';
    } else
      intro.textContent =
        'Chromosomes are long packages of DNA. Gold marks ' +
        (jobs.find(([k]) => k === family)?.[2] ?? 'the selected gene') +
        '.';
  }
  function pick(i: Side, index: number): void {
    const c = genome(i).chromosomes[index];
    if (!c) return;
    selected[i] = c;
    update();
  }
  function cycle(i: Side, by: number): void {
    const list = genome(i).chromosomes;
    pick(i, (list.indexOf(selected[i]) + list.length + by) % list.length);
  }
  function turn(dx: number, dy: number): void {
    pose.yaw += dx;
    pose.tilt += dy;
    draw();
  }
  function zoom(factor: number): void {
    pose.zoom = Math.min(2.6, Math.max(0.6, pose.zoom * factor));
    draw();
  }
  function reset(): void {
    Object.assign(pose, initial());
    draw();
  }
  function draw(): void {
    if (!detail) return;
    const limits = scaleLimits([[selected[0]], [selected[1]]], shared);
    for (const i of sides) {
      const panel = panels[i];
      if (!panel) continue;
      const point = drawChromosome(
        panel.canvas,
        pose,
        selected[i],
        selected[i].length / limits[i],
        !shared && genome(i).kind !== 'nuclear',
        genes[i].chromosome === selected[i] ? genes[i].fraction : undefined,
        i === 1
      );
      panel.pin.hidden = !point;
      if (point) {
        panel.pin.style.left = String(point.x) + 'px';
        panel.pin.style.top = String(point.y) + 'px';
      }
    }
  }
  function describeSide(i: Side, limit: number): void {
    const panel = panels[i],
      g = genome(i),
      address = genes[i],
      chosen = selected[i];
    if (!panel) return;
    const gene = address.gene;
    const here = chosen === address.chromosome;
    const valid = panel.grid.dataset['species'] === g.id;
    panel.select.value = g.id;
    put(panel.art, portrait(g.id));
    put(panel.summary, el('strong', {}, count(g)), el('span', {}, bp(g.length)));
    panel.prev.disabled = panel.next.disabled = panel.choice.disabled = g.chromosomes.length === 1;
    panel.choice.setAttribute('aria-label', names[g.id] + ' chromosome');
    if (!valid) {
      panel.grid.dataset['species'] = g.id;
      panel.grid.classList.toggle('single', g.chromosomes.length <= 10);
      put(
        panel.choice,
        g.chromosomes.map(c => el('option', { value: c.name }, chromosomeName(g, c)))
      );
      const columns = g.chromosomes.length > 10 ? Math.ceil(g.chromosomes.length / 2) : g.chromosomes.length;
      panel.grid.style.setProperty('--cols', String(columns));
      put(
        panel.grid,
        g.chromosomes.map((c, k) => {
          const key = button(
            '',
            () => {
              if (c === genes[i].chromosome) {
                detail = true;
                Object.assign(pose, initial());
              }
              pick(i, k);
              if (detail) panel.pin.focus({ preventScroll: true });
            },
            title(g, c)
          );
          key.dataset['chromosome'] = c.name;
          return key;
        })
      );
    }
    panel.choice.value = chosen.name;
    Array.from(panel.grid.children).forEach((item, k) => {
      const c = g.chromosomes[k];
      if (!c || !(item instanceof HTMLButtonElement)) return;
      const host = c === address.chromosome;
      const bar = el('span', { class: 'chr-bar' });
      bar.style.height = String((100 * c.length) / limit) + '%';
      bar.classList.toggle('tiny', c.length / limit < 0.01);
      if (c.track) {
        let start = 0;
        for (const [end, , stain] of c.track.bands) {
          const alpha = stainOpacity(stain);
          if (alpha > 0) {
            const stripe = el('span');
            stripe.style.top = String((100 * start) / c.length) + '%';
            stripe.style.height = String((100 * (end - start)) / c.length) + '%';
            stripe.style.opacity = String(alpha);
            bar.append(stripe);
          }
          start = end;
        }
        if (c.track.centromere) {
          const mark = el('em');
          mark.style.top = String((50 * (c.track.centromere[0] + c.track.centromere[1])) / c.length) + '%';
          bar.append(mark);
        }
      }
      if (host) {
        const pin = el('i');
        pin.style.top = String(address.fraction * 100) + '%';
        bar.append(pin);
      }
      item.classList.toggle('host', host);
      item.title = title(g, c) + (host ? ' · See ' + gene.name + ' in 3D' : '');
      item.setAttribute('aria-label', item.title);
      pressed(item, c === chosen);
      const label = g.kind === 'chloroplast' ? 'Chloroplast' : g.kind === 'circular' ? 'Chromosome' : c.name.replace(/^LG/, '');
      put(item, el('span', { class: 'chr-track' }, bar), el('b', {}, label));
    });
    panel.grid.hidden = detail;
    panel.canvas.hidden = !detail;
    panel.pin.hidden = !detail || !here;
    panel.pin.textContent = gene.name + (expanded ? ' −' : ' +');
    panel.pin.setAttribute('aria-label', (expanded ? 'Hide' : 'Show') + ' gene details for ' + gene.name + ' in ' + names[g.id]);
    panel.pin.setAttribute('aria-expanded', String(expanded));
    const span = address.end - address.start + 1,
      coding = gene.dna.length;
    panel.facts.hidden = !detail || !here || !expanded;
    put(
      panel.facts,
      el('strong', {}, gene.name + ' spans ' + fmt(span) + ' letters. '),
      span === coding
        ? 'The protein instructions run through this whole stretch.'
        : 'This version uses ' + fmt(coding) + ' of them for the protein instructions. The rest includes DNA the cell skips.'
    );
    panel.canvas.setAttribute('aria-label', title(g, chosen) + '. Arrows turn both models. Plus and minus zoom. Home resets.');
    panel.length.textContent = fmt(chosen.length) + ' letters';
    const band = here ? bandAt(chosen, address.fraction) : undefined;
    const centre = chosen.track?.centromere;
    const position = centre ? Math.round((50 * (centre[0] + centre[1])) / chosen.length) : undefined;
    const centromere = position !== undefined ? 'Centromere about ' + String(position) + '% along' : '';
    panel.landmark.textContent =
      [band ? 'Gene near band ' + band : '', centromere].filter(Boolean).join(' · ') ||
      (g.kind === 'nuclear'
        ? (chosen.track?.bands.length ?? 0) > 0
          ? 'Approximate staining bands'
          : 'Length map · no band data'
        : g.kind === 'chloroplast'
          ? 'Circular chloroplast reference'
          : 'Circular reference');
    put(
      panel.address,
      here
        ? [
            el('a', { href: 'https://www.ncbi.nlm.nih.gov/gene/' + gene.id }, gene.name),
            ' · ' + (chosen.parts.length > 1 ? gene.chrom + ' · ' : ''),
            el('a', { href: locationURL(address) }, fmt(address.start) + '–' + fmt(address.end) + ' ↗'),
          ]
        : button('Find ' + gene.name + ' on ' + address.chromosome.name, () => {
            pick(i, g.chromosomes.indexOf(address.chromosome));
          })
    );
  }
  function update(save = true): void {
    const limits = scaleLimits([genome(0).chromosomes, genome(1).chromosomes], shared);
    const special = pair.some(id => refs[id].kind !== 'nuclear');
    jobButtons.forEach((item, i) => {
      const key = jobs[i]?.[0] ?? 'RPS3';
      item.disabled = !genome(0).genes[key] || !genome(1).genes[key];
      pressed(item, key === family);
    });
    pressed(all, !detail);
    pressed(zoomIn, detail);
    pressed(fit, !shared);
    pressed(same, shared);
    camera.hidden = !detail;
    page.classList.toggle('detail', detail);
    if (detail) {
      const tip = selected.some((c, i) => c === genes[i]?.chromosome)
        ? ' Tap a gold tag to explore the gene.'
        : ' Use “Find the gene” to return to the marked chromosomes.';
      caption.textContent = shared
        ? 'Both maps use the same DNA length scale.' + (special ? ' Circular DNA is drawn straight.' : '')
        : 'The maps show DNA order. Each is enlarged separately.' + tip;
    } else {
      const tiny = sides.some(i => genome(i).chromosomes.some(c => c.length / limits[i] < 0.01));
      const ruler = shared ? 'Both maps use one scale.' : 'Each map fits its longest chromosome.';
      const tip = tiny ? ' A thin line marks a chromosome shorter than one pixel.' : ' Tap a gold bar for its 3D map.';
      caption.textContent = ruler + tip + (special ? ' Circular records are shown straight.' : '');
    }
    for (const i of sides) describeSide(i, limits[i]);
    draw();
    result.textContent = finding(pair, selected);
    locate.hidden = selected.every((c, i) => c === genes[i]?.chromosome);
    const params = new URLSearchParams({ a: pair[0], b: pair[1] });
    const other = pair[0] === 'human' ? pair[1] : pair[1] === 'human' ? pair[0] : undefined;
    put(
      follow,
      el('a', { href: '#/tree?' + params.toString() }, 'Shared ancestor →'),
      el('a', { href: '#/cells?' + params.toString() }, 'Compare cells →'),
      other && other !== 'archaeon' && other !== 'pine'
        ? el('a', { href: '#/life?species=' + other + '&gene=' + family }, 'Read the DNA →')
        : null,
      family === 'RPS3' ? el('a', { href: '#/cells?' + params.toString() + '&zoom=protein' }, 'See the protein →') : null
    );
    put(
      source,
      sides.map(i => notes(genome(i), selected[i]))
    );
    put(story);
    if (other === 'bonobo') {
      put(
        story,
        el('strong', {}, 'Humans usually have 23 pairs, bonobos 24. Why? '),
        'Two ancestral chromosomes joined end to end. The DNA in the middle of human chromosome 2 still carries traces of those old ends. ',
        el('a', { href: 'https://pubmed.ncbi.nlm.nih.gov/1924367/' }, 'See the evidence ↗')
      );
    } else if (other === 'mouse' || other === 'yeast' || other === 'zebrafish') {
      put(
        story,
        el('strong', {}, 'Try changing jobs. '),
        'The energy and sugar genes both sit on human chromosome 12. In ' +
          names[other].toLowerCase() +
          ', they sit on different chromosomes.'
      );
    }
    if (other && other !== 'bonobo')
      story.append(
        el(
          'p',
          {},
          'Most human cells have 23 pairs. This map shows each numbered chromosome once, plus X and Y. ',
          el('a', { href: '#/chromosomes?a=human&b=bonobo&gene=' + family }, 'Why do bonobos have one more pair? →')
        )
      );
    if (sides.some(i => genome(i).id === 'human' && selected[i].name === '11')) {
      story.append(el('p', {}, 'Elsewhere on human chromosome 11, some people carry a stretch of Neandertal DNA. ',
        el('a', { href: traceDNA }, 'Find it near the PGR gene →')));
    }
    const target = new URLSearchParams(params);
    target.set('gene', family);
    for (const i of sides) if (selected[i] !== genes[i].chromosome) target.set(i === 0 ? 'left' : 'right', selected[i].name);
    if (shared) target.set('scale', 'same');
    if (detail) target.set('view', '3d');
    scopeLink.href = '#/chromosomes?' + target.toString() + '&scope=1';
    if (save) history.replaceState(null, '', '#/chromosomes?' + target.toString());
  }
  chooseGenes(true);
  update(false);
  const observer = new ResizeObserver(() => {
    draw();
  });
  observer.observe(pairView);
  return () => {
    observer.disconnect();
  };
}
