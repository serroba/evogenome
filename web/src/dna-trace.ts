import { svg } from './draw.ts';
import { copiesAt, encounter, highlighted, patterns, pgr, sites, totalCopies } from './introgression.ts';
import { el, fmt, put } from './ui.ts';

// The top strip locates the interval on chromosome 11. The second strip
// preserves distances within it. Only the columns below are equally spaced.
function magnifier(): SVGElement {
  const x = 500 * (pgr.start + pgr.end) / (2 * pgr.chromosomeLength);
  return svg('svg', { viewBox: '0 0 500 85', class: 'trace-lens', 'aria-hidden': 'true' },
    svg('path', { d: 'M10 13H188L198 17L207 13H490', stroke: '#86dbc4', 'stroke-width': 15, 'stroke-linecap': 'round', fill: 'none' }),
    svg('path', { d: `M${x} 13L5 51H495Z`, fill: '#ffbf6928', stroke: '#ffbf6990' }),
    svg('rect', { x: x - 3, y: 1, width: 6, height: 24, rx: 3, fill: '#ffbf69' }),
    svg('path', { d: 'M5 51H495', stroke: '#b27b43', 'stroke-width': 4 }),
    ...sites.map((s,i) => {
      const at = 5 + 490 * (s.pos - pgr.start) / (pgr.end - pgr.start);
      return svg('g', {}, svg('path', { d: `M${at} 51L${25 + i * 50} 84`, stroke: '#fcd59680' }),
        svg('path', { d: `M${at} 45V57`, stroke: '#ffbf69', 'stroke-width': 4 }));
    }));
}

export function dnaTrace(q: URLSearchParams, save: () => void): HTMLElement {
  const detail = el('div', { class: 'trace-detail', 'aria-live': 'polite' });
  const count = el('strong');
  const lens = magnifier();
  const rows = [highlighted, patterns[2], patterns[0]];
  const grid = el('div', { class: 'trace-grid', role: 'group', 'aria-label': 'Choose a DNA site' },
    ['Altai Neandertal · both copies', ...rows.map(r => 'Today · ' + fmt(r.copies) + ' copies')].map((text,i) =>
      el('span', { style: 'grid-row:' + String(1 + 2 * i), 'aria-hidden': 'true' }, text)));
  const columns = sites.map((s,i) => {
    const mark = highlighted.letters.charAt(i);
    const base = (letter: string) => el('b', { class: letter === mark ? 'gold' : '' }, letter);
    return el('button', {
      type: 'button', style: 'grid-column:' + String(i + 1),
      'aria-label': `Site ${i + 1}, ${s.id}. Altai ${s.altai[0]} and ${s.altai[1]}. ` +
        rows.map(r => `${fmt(r.copies)} copies show ${r.letters.charAt(i)}.`).join(' '),
      onclick: () => { choose(i); },
    }, el('span', {}, Array.from(s.altai, base)), rows.map(r => base(r.letters.charAt(i))));
  });
  grid.append(...columns);
  const pins = lens.querySelectorAll('g');
  function choose(i: number): void {
    const s = sites[i];
    if (!s) return;
    columns.forEach((btn,j) => { btn.setAttribute('aria-pressed', String(i === j)); });
    pins.forEach((pin,j) => { pin.classList.toggle('selected', i === j); });
    const letter = highlighted.letters.charAt(i);
    const copies = s.altai === letter + letter ? 'both copies' : 'one copy';
    count.textContent = `Site ${i + 1} · ${letter} on ${fmt(copiesAt(i))} of ${fmt(totalCopies)} copies`;
    put(detail, el('strong', {}, `Position ${fmt(s.pos)}`),
      el('a', { href: 'https://www.ncbi.nlm.nih.gov/snp/' + s.id }, s.id + ' ↗'),
      el('p', {}, 'The Altai woman had ', el('strong', {}, letter), ' on ' + copies +
        '. In the modern sample, ' + fmt(copiesAt(i) - highlighted.copies) + ' copies carry this letter without the full gold pattern.'),
      s.id === 'rs1042838' ? el('p', {}, 'Here an A in place of C changes one building block of the progesterone receptor protein, from valine to leucine.') :
      s.id === 'rs1042839' ? el('p', {}, 'Here an A in place of G changes the spelling of the gene, but the protein still has the same building block, histidine.') : null);
    q.set('trace', s.id);
    save();
  }
  const initial = sites.findIndex(s => s.id === q.get('trace'));
  choose(initial < 0 ? sites.length - 1 : initial);
  return el('section', { class: 'atlas-panel trace' },
    el('div', { class: 'atlas-night' },
      el('a', { class: 'trace-back', href: encounter }, '← Family tree'),
      el('h2', {}, 'Chromosome 11 · PGR'),
      el('p', {}, '10 sites across ' + fmt(pgr.end - pgr.start + 1) + ' DNA letters'),
      lens, grid, el('p', { class: 'trace-tip' }, count, 'Tap a column to compare. Gaps between sites vary.')),
    el('div', { class: 'atlas-caption' },
      el('h2', {}, 'A pattern passed down together'),
      el('p', {}, 'One matching letter could come from our distant common ancestor. ', el('strong', {}, 'A long run of matches'),
        ' is a clue that the two groups met again much later.'),
      el('p', {}, 'Look at the gold letters. Among 2,504 people, we found all ten together on ' + fmt(highlighted.copies) + ' chromosome copies. Another ' + fmt(patterns[2].copies) + ' share just the last six.'),
      detail,
      el('a', { href: '#/change?step=4&gen=80' }, 'Why do pieces get shorter? →')),
    el('details', { class: 'trace-sources' }, el('summary', {}, 'How do we know it came from Neandertals?'),
      el('p', {}, 'Every generation, chromosome copies can swap pieces. A long matching stretch is unlikely to have stayed together since the ancient split between our lineages.'),
      el('p', {}, 'Researchers tested that explanation using 28 variants around PGR. The length and pattern support later interbreeding. ',
        el('a', { href: 'https://doi.org/10.1093/molbev/msaa119' }, 'Zeberg and colleagues (2020) ↗')),
      el('p', {}, 'We selected ten sites that vary together in the modern sample and where the Altai woman carried the highlighted letter. Her two letters at each site are shown together. We don’t know which ones ran together on one chromosome.'),
      el('p', {}, 'The three most common patterns are shown. Another 52 copies have other combinations. Each person contributed two chromosome copies. These counts depend on how researchers inferred which letters travelled together.'),
      el('p', {}, `GRCh38 · chromosome 11 · ${fmt(pgr.start)}–${fmt(pgr.end)} · forward strand. `,
        el('a', { href: 'https://doi.org/10.1038/nature12886' }, 'Altai genome ↗'), ' · ',
        el('a', { href: 'https://doi.org/10.1038/nature15393' }, '1000 Genomes Phase 3 ↗'))));
}
