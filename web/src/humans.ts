// A pair can be explored without WebGL or a mounted genome store.
import { optionalJson } from './data.ts';
import { threeSchema } from './schemas.ts';
import { traceDNA } from './introgression.ts';
import { atlas, type Human } from './human-atlas.ts';
import { perTenThousand } from './kinship.ts';
import { el, fmt, publicPreview, put } from './ui.ts';

const groups = {
  human: { name: 'Homo sapiens', sample: '2,504 living people', detail: 'Their DNA comes from the 1000 Genomes Project. At a single position, different people can carry different letters.' },
  neandertal: { name: 'Neandertals', sample: 'One toe bone', detail: 'A toe bone from Denisova Cave in Siberia gave us the genome of a Neandertal woman known as the Altai Neandertal.' },
  denisovan: { name: 'Denisovans', sample: 'One finger bone', detail: 'DNA from a small finger bone in Denisova Cave in Siberia revealed a distinct human lineage. Here we read the genome of that Denisovan girl.' },
};

const pairs = [
  { a: 'human', b: 'neandertal', key: 'living_neandertal', group: 'nean_us',
    title: 'A trace of an encounter', story: 'Some stretches of DNA in people alive today closely match Neandertal DNA. Their length helps researchers estimate when our ancestors had children together.',
    study: 'https://doi.org/10.1038/s41586-024-08420-x', author: 'Sümer et al. (2024)' },
  { a: 'human', b: 'denisovan', key: 'living_denisovan', group: 'deni_us',
    title: 'A connection across continents', story: 'The finger bone came from Siberia. Yet some of the strongest evidence of Denisovan ancestry today comes from people in Papua New Guinea. A fossil’s location tells only part of the story.',
    study: 'https://doi.org/10.1126/science.1224344', author: 'Meyer et al. (2012)' },
  { a: 'neandertal', b: 'denisovan', key: 'neandertal_denisovan', group: 'archaic',
    title: 'A daughter of both groups', story: 'A different bone fragment from Denisova Cave belonged to a girl nicknamed Denny. She inherited one set of chromosomes from a Neandertal mother and the other from a Denisovan father.',
    study: 'https://pubmed.ncbi.nlm.nih.gov/30135579/', author: 'Slon et al. (2018)' },
] as const;

function profile(id: Human): HTMLElement {
  const g = groups[id];
  return el('section', { class: 'human-profile ' + id }, el('h2', {}, g.name), el('strong', {}, g.sample), el('p', {}, g.detail));
}

export function showHumans(view: HTMLElement, params: URLSearchParams): void {
  const pair = pairs.find(p => p.key === params.get('pair')) ?? pairs[0];
  const { a, b, key } = pair;
  const sisters = a === 'neandertal';
  params.set('pair', key);
  const rates = el('div', { class: 'human-rates', 'aria-live': 'polite' }, 'Loading DNA comparisons…');
  const nav = el('nav', { class: 'human-pairs', 'aria-label': 'Choose a pair' }, pairs.map(p =>
    el('a', { 'data-pair': p.key, href: '#/humans?pair=' + p.key, 'aria-current': p === pair ? 'page' : null },
      el('span', {}, groups[p.a].name), el('span', {}, '+ ' + groups[p.b].name))));
  const restoreFocus = document.activeElement?.closest('.human-pairs');
  const followTrace = view.querySelector('.humans') !== null && (params.has('trace') || view.querySelector('.trace') !== null);
  put(view, el('article', { class: 'humans' },
    el('h1', {}, 'The human family'), nav, atlas(a, b, params, nav),
    el('details', { class: 'human-samples' }, el('summary', {}, 'Whose DNA are we comparing?'),
      el('p', {}, 'These groups represent lineages. Scientists still debate where to draw species boundaries.'),
      el('div', { class: 'human-profiles' }, profile(a), profile(b))),
    publicPreview ? null : el('section', { class: 'human-evidence' }, el('h2', {}, 'How often does a DNA letter differ?'), rates,
      el('p', {}, 'Each ancient genome represents one person. A difference here could also vary within a group.'),
      el('div', { class: 'human-links' },
        el('a', { href: '#/compare?step=3&a=' + a + '&b=' + b }, 'Compare their genes'),
        el('a', { href: '#/kin?step=4&group=' + pair.group }, 'Find shared letters on chromosomes'),
        el('a', { href: '#/kin?step=6' }, 'Explore clues to appearance'))),
    el('section', { class: 'human-story' }, el('h2', {}, pair.title), el('p', {}, pair.story),
      el('div', { class: 'human-links' },
        b === 'neandertal' ? el('a', { href: traceDNA }, 'Read the letters on chromosome 11 →') : null,
        publicPreview ? (sisters ? el('a', { href: '#/denny' }, 'Meet Denny →') : null)
          : el('a', { href: '#/relatives?step=' + (sisters ? '4' : '3') }, 'See where the branches meet again'),
        el('a', { href: pair.study }, pair.author)))));
  if (restoreFocus) nav.querySelector<HTMLAnchorElement>('a[aria-current]')?.focus({ preventScroll: true });
  else if (followTrace) {
    const panel = view.querySelector<HTMLElement>('.atlas-panel');
    if (panel) {
      panel.tabIndex = -1;
      panel.focus({ preventScroll: true });
      panel.scrollIntoView({ block: 'nearest' });
    }
  }
  if (publicPreview) return;

  void optionalJson('three/genome.json', threeSchema).then(t => {
    if (t === null || t.compared === 0 || t.differ_per_1000[key] === undefined || t.differ_per_1000['living_living'] === undefined) {
      put(rates, 'The genome counts are unavailable. The family history above can be explored without them.');
      return;
    }
    const selected = perTenThousand(t, key), baseline = perTenThousand(t, 'living_living');
    const row = (label: string, n: number): HTMLElement => el('div', { class: 'human-rate' },
      el('span', {}, label), el('span', { class: 'human-bar' }, el('i', { style: 'width:' + String(100 * n / Math.max(selected, baseline, 0.01)) + '%' })),
      el('strong', {}, n.toFixed(1)));
    put(rates, el('p', {}, 'Average differences per 10,000 letters when we pick one DNA copy from each side.'),
      row(groups[a].name + ' + ' + groups[b].name, selected), row('Two living people', baseline),
      el('p', { class: 'fine' }, 'Based on ' + fmt(t.compared) + ' comparable positions. ', el('a', { href: '#/kin?step=3' }, 'See every pair')));
  });
}
