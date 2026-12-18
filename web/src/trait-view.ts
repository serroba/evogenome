import { ancientProteins } from './ancient-proteins.ts';
import { asset, el, put, fmt } from './ui.ts';
import { sites, version, type Site } from './trait-sites.ts';
import { molecule } from './trait-model.ts';
import type { Human } from './human-atlas.ts';

const labels = { human: 'Homo sapiens', neandertal: 'Neandertal', denisovan: 'Denisovan' };
const levels = ['Trait', 'Cell', 'DNA', 'Protein'] as const;
type Level = (typeof levels)[number];

function sample(id: Human, s: Site, portrait: boolean): HTMLElement {
  const modern = id === 'human';
  const call = id === 'neandertal' ? s.altai : s.denisova;
  const value = modern
    ? s.count === null
      ? 'G variant'
      : ((100 * s.count) / 5008).toFixed(1) + '% ' + s.letter
    : call.split('').join(' · ');
  return el(
    'div',
    { class: 'trait-sample ' + id },
    el('strong', {}, labels[id]),
    portrait ? el('img', { src: asset(id + '.jpg'), alt: 'Imagined portrait' }) : null,
    el('small', {}, modern ? '2,504 people' : id === 'neandertal' ? 'Altai · toe bone' : 'Denisova 3 · finger'),
    el('b', {}, value),
    el('span', {}, modern ? (s.count === null ? 'Frequency unknown' : 'of DNA copies') : version(s, call.charAt(0)).name),
  );
}

function cell(s: Site, go: (l: Level) => void): HTMLElement {
  const neuron = s.gene === 'SCN9A',
    brush = s.gene === 'LCT',
    taste = s.gene === 'TAS2R38';
  const art = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  art.setAttribute('viewBox', '0 0 340 207');
  art.setAttribute('aria-hidden', 'true');
  const shape = brush
    ? 'M95 35 Q165 24 239 35 L230 176 Q161 192 103 176Z'
    : taste
      ? 'M155 27 C157 64 84 111 131 170 Q169 201 202 166 C241 103 176 68 179 27Z'
      : 'M112 80 Q127 40 175 53 Q210 52 223 91 Q248 126 207 148 Q155 178 119 143 Q87 119 112 80Z';
  const branches =
    brush || taste
      ? ''
      : neuron
        ? 'M127 88 Q78 88 54 45 L23 36 M54 45 L64 16 M132 116 Q65 110 42 172 L18 180 M42 172 L62 194 M207 111 Q252 78 343 107 M155 65 L123 20 L96 12'
        : 'M123 90 Q57 101 32 42 M129 136 Q78 143 50 190 M198 140 Q223 183 309 172 M210 88 Q249 50 309 57 M164 70 L146 14';
  // Only fixed drawing commands and numeric coordinates are interpolated.
  art.innerHTML = `<defs><radialGradient id="cyto"><stop stop-color="#63d8bf"/><stop offset="1" stop-color="#24635e"/></radialGradient></defs>
    <path d="${branches}" fill="none" stroke="#57a99a" stroke-width="12" stroke-linecap="round"/>
    <path d="${shape}" stroke="#95ebcf" stroke-width="2" fill="url(#cyto)"/>
    ${brush || taste ? Array.from({ length: brush ? 32 : 6 }, (_, i) => `<path d="M${(brush ? 95 : 155) + i * 4.5} 35v-18" stroke="#9febce" stroke-width="3"/>`).join('') : ''}
    ${Array.from({ length: 56 }, (_, i) => `<ellipse cx="${167 + Math.cos(i * 2.4) * (taste ? 32 : 48) * Math.sqrt(i / 56)}" cy="${104 + Math.sin(i * 2.4) * 47 * Math.sqrt(i / 56)}" rx="3.5" ry="2.2" fill="${brush || taste || neuron ? '#bafbe388' : '#633d26'}"/>`).join('')}
    <circle cx="165" cy="114" r="27" fill="#4f3b76" stroke="#d7b7ff" stroke-width="2"/>
    <path d="M152 117q9-28 19-8t-14 13t19-16" fill="none" stroke="#d5abff" stroke-width="3"/>
    <path d="M141 121L85 151H46" fill="none" stroke="#dec3ff" stroke-width="1.5"/></svg>`;
  return el(
    'div',
    {},
    el(
      'div',
      { class: 'trait-cell' },
      art,
      el(
        'button',
        {
          type: 'button',
          onclick: () => {
            go('DNA');
          },
        },
        'Nucleus ↗',
      ),
      el(
        'button',
        {
          type: 'button',
          class: 'cell-protein',
          onclick: () => {
            go('Protein');
          },
        },
        'Protein ↗',
      ),
    ),
    el('p', {}, s.role),
    el('p', { class: 'fine' }, 'Shared cell diagram · Tap the nucleus to inspect the DNA inside.'),
    el('a', { href: '#/cell?stop=1' }, 'Explore a whole cell in 3D ↗'),
  );
}

function letters(s: Site, active: string, choose?: (base: string) => void): HTMLElement {
  const comparison = el('div', { class: 'letter-pair' });
  for (const base of [s.dna.charAt(16), s.letter]) {
    const v = version(s, base);
    const card = choose
      ? el('button', {
          type: 'button',
          'aria-pressed': String(base === active),
          onclick: () => {
            choose(base);
            for (const item of comparison.children) item.setAttribute('aria-pressed', String(item === card));
          },
        })
      : el('div');
    comparison.append(card);
    put(
      card,
      el('b', {}, base),
      v.codon
        ? [el('code', {}, v.codon), v.name]
        : base === s.letter
          ? s.gene === 'LCT'
            ? 'More adult lactase'
            : 'Less OCA2'
          : 'Reference switch',
    );
  }
  return comparison;
}

function dna(s: Site, initial: string, remember: (base: string) => void): HTMLElement {
  const strip = el('div', { class: 'dna-window' });
  let selected = initial;
  const result = el('output', { 'aria-live': 'polite' });
  const zoom = el('input', { type: 'range', min: 3, max: 16, value: 7, 'aria-label': 'DNA letters on each side' });
  function draw(): void {
    const n = zoom.valueAsNumber;
    strip.style.fontSize = 'min(' + String(44 / (n + 1)) + 'vw, ' + String(280 / (n + 1)) + 'px)';
    put(strip, s.dna.slice(16 - n, 16), el('mark', {}, selected), s.dna.slice(17, 17 + n));
    const v = version(s, selected);
    result.textContent =
      (selected === s.dna.charAt(16) ? 'Reference' : 'Alternative') +
      ' · ' +
      selected +
      (v.codon ? ' → ' + v.codon + ' → ' + v.name : ' · regulatory switch');
  }
  zoom.oninput = draw;
  draw();
  return el(
    'div',
    {},
    el('p', {}, 'Chromosome ' + String(s.chr) + ' · ' + fmt(s.pos) + ' · GRCh37'),
    strip,
    zoom,
    result,
    el('p', { class: 'fine' }, 'Slide to zoom. Tap a letter below to change only this site in the reference DNA.'),
    letters(s, selected, (base) => {
      selected = base;
      remember(base);
      draw();
    }),
    el(
      'p',
      {},
      s.residue > 0
        ? (s.reverse
            ? 'This gene is read on the opposite strand. The triplets below the letters use that strand. '
            : 'Each three-letter word encodes one amino acid. ') +
            'Compare the two versions at protein position ' +
            String(s.residue) +
            '.'
        : 'This switch affects how much protein the cell makes. There is no amino acid substitution at this site.',
    ),
  );
}

export function traitView(a: Human, b: Human, q: URLSearchParams, save: () => void): HTMLElement {
  let site = sites.find((s) => s.gene === q.get('gene')) ?? sites[0];
  const select = el(
    'select',
    { 'aria-label': 'Choose a gene and trait' },
    sites.map((s) => el('option', { value: s.gene }, s.gene + ' · ' + s.trait)),
  );
  select.value = site.gene;
  const pair = el('div', { class: 'trait-pair' }),
    body = el('section', { class: 'trait-body' });
  const controls = levels.map((l) =>
    el(
      'button',
      {
        type: 'button',
        onclick: () => {
          go(l);
        },
      },
      l,
    ),
  );
  const nav = el('div', { class: 'trait-levels', role: 'group', 'aria-label': 'Explore a trait' }, controls);
  function remember(base: string): void {
    q.set('base', base);
    save();
  }
  function go(level: Level): void {
    const base = q.get('base') === site.letter ? site.letter : site.dna.charAt(16);
    q.set('gene', site.gene);
    q.set('level', level.toLowerCase());
    save();
    controls.forEach((c, i) => {
      c.setAttribute('aria-pressed', String(level === levels[i]));
    });
    const ancient = level === 'Protein' && a === 'neandertal' && b === 'denisovan' && !!site.pdb;
    pair.hidden = ancient;
    put(
      pair,
      [a, b].map((id) => sample(id, site, level === 'Trait')),
    );
    const next = levels[levels.indexOf(level) + 1] ?? 'Trait';
    const title = { Trait: site.trait, Cell: site.cell, DNA: site.rs || 'MC1R · Arg307Gly', Protein: site.protein };
    put(
      body,
      el('h2', {}, ancient ? site.protein + ' · Ancient DNA' : title[level]),
      ancient
        ? ancientProteins(site)
        : level === 'Trait'
          ? [
              el('p', {}, site.effect),
              el(
                'p',
                { class: 'fine' },
                'Imagined portraits. Each ancient genome represents one person.' +
                  (a === 'human' ? ' The living sample shows a population frequency.' : ''),
              ),
            ]
          : level === 'Cell'
            ? cell(site, go)
            : level === 'DNA'
              ? dna(site, base, remember)
              : [
                  molecule(site, base),
                  site.residue > 0
                    ? letters(site, base, (value) => {
                        remember(value);
                        go('Protein');
                      })
                    : el('p', {}, 'The switch changes the amount made, leaving the protein sequence unchanged.'),
                  el('p', {}, site.role),
                ],
      el(
        'button',
        {
          type: 'button',
          class: 'trait-next',
          onclick: () => {
            go(next);
            nav.scrollIntoView({ block: 'nearest' });
          },
        },
        { Trait: 'Back to the trait', Cell: 'Zoom into the cell', DNA: 'Inspect the DNA', Protein: 'Explore the protein' }[
          next
        ] + ' →',
      ),
      el(
        'details',
        {},
        el('summary', {}, 'Evidence and sources'),
        el(
          'p',
          {},
          site.rs || 'MC1R Arg307Gly',
          ' · ',
          site.count === null
            ? 'No population frequency supplied for this variant.'
            : String(site.count) + ' of 5,008 copies carry ' + site.letter + ' in 1000 Genomes phase 3.',
        ),
        site.gene === 'SCN9A'
          ? el(
              'p',
              {},
              'M932L in the study corresponds to M943L in this longer protein sequence. The two other changes studied were V991L and D1908G.',
            )
          : null,
        el(
          'div',
          { class: 'human-links' },
          el('a', { href: 'https://pubmed.ncbi.nlm.nih.gov/' + site.study + '/' }, 'Trait study'),
          el('a', { href: 'https://www.uniprot.org/uniprotkb/' + site.accession + '/entry' }, 'UniProt'),
          el('a', { href: asset('proteins/sources.txt') }, 'Data and methods'),
        ),
      ),
    );
  }
  select.onchange = () => {
    site = sites.find((s) => s.gene === select.value) ?? site;
    q.delete('base');
    go(levels.find((l) => l.toLowerCase() === q.get('level')) ?? 'Trait');
  };
  go(levels.find((l) => l.toLowerCase() === q.get('level')) ?? 'Trait');
  return el('section', { class: 'trait-view' }, select, nav, pair, body);
}
