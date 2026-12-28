import { mountClock } from './dna-clock.ts';
import { portrait } from './draw.ts';
import { asset, el, link, publicPreview, put, recall } from './ui.ts';

// The navigation and the chapter index use the same titles. Saved places stay on this device.
export const chapters = [
  { route: '', title: 'Molecular clock', prompt: 'Estimate time from differences in DNA.' },
  { route: 'trail', title: 'Shared DNA journey', prompt: 'Follow a human and a fungus to their common ancestor and into a gene.' },
  { route: 'tree', title: 'Tree of life', prompt: 'Travel back through the shared history of fourteen species in 3D.' },
  { route: 'cells', title: 'Compare cells', prompt: 'Where do fourteen species keep their DNA?' },
  { route: 'chromosomes', title: 'Compare chromosomes', prompt: 'Where does the same gene sit in different species?' },
  { route: 'life', title: 'Compare species', prompt: 'See where eleven species meet us on the family tree.' },
  { route: 'change', title: 'How DNA changes', prompt: 'Follow DNA from parents to children.' },
  { route: 'variation', title: 'Genetic drift', prompt: 'Watch a DNA variant spread or disappear by chance.' },
  { route: 'cell', title: 'Inside a cell', prompt: 'Explore the parts of a cheek cell in 3D.' },
  { route: 'hormones', title: 'Which hormone came first?', prompt: 'Trace oestrogen and testosterone back through their genes.' },
  { route: 'humans', title: 'Human family', prompt: 'Trace Neandertal DNA into people alive today.' },
  { route: 'denny', title: 'Denny’s story', prompt: 'Discover a family in a Siberian cave.' },
  { route: 'skulls', title: 'Compare skulls', prompt: 'See which clues bones preserve.' },
  ...(publicPreview ? [] : [
    { route: 'read', title: 'How a genome is read', prompt: 'Piece together short stretches of DNA.' },
    { route: 'run', title: 'Run it yourself', prompt: 'Watch a gene build a protein.' },
    { route: 'compare', title: 'Compare two', prompt: 'What do you and a plant share?' },
    { route: 'relatives', title: 'Meet the relatives', prompt: 'Follow the branches of our family tree.' },
    { route: 'kin', title: 'Three kinds of human', prompt: 'Compare ancient DNA with ours today.' },
    { route: 'genomes', title: 'Real genomes', prompt: 'Read the DNA letters of different species.' },
  ]),
];

const genes = [
  ['HBB', '11', 'Oxygen in blood'],
  ['FOXP2', '7', 'Speech and language'],
  ['APOE', '19', 'Moving fats'],
  ['MC1R', '16', 'Hair pigment'],
  ['INS', '11', 'Insulin'],
] as const;

function chapterIndex(): HTMLElement {
  const index = el('ul', { class: 'chapter-index' });
  let continuing = false;
  for (const c of chapters) {
    const was = recall(c.route);
    const item = el('li', {},
      el('a', { href: '#/' + c.route }, el('strong', {}, c.title), el('span', {}, c.prompt)));
    if (was && was.step > 1 && was.step <= was.of) {
      continuing = true;
      const key = c.route === 'cell' ? 'stop' : 'step';
      item.append(el('a', { class: 'continue', href: '#/' + c.route + '?' + key + '=' + String(was.step) },
        'Carry on at step ' + String(was.step) + ' · ' + was.name));
    }
    index.append(item);
  }
  return el('details', { class: 'library', open: continuing },
    el('summary', {}, continuing ? 'Chapters and saved places' : 'Browse all chapters'), index,
    publicPreview ? null : el('div', { class: 'starters' }, el('strong', {}, 'Jump to a gene'),
      genes.map(([g, chr, topic]) => el('a', { class: 'chip', href: link('human', chr, g) },
        topic, ' · ', el('code', {}, g)))));
}

const illustrations = {
  drift: 'drift.svg', pieces: 'pieces.svg', cave: 'cave.svg', cell: 'cell.svg',
  skulls: 'fossils/cro-magnon.webp', faces: 'neandertal.jpg',
};
function artwork(name: keyof typeof illustrations, lazy = false): HTMLImageElement {
  const src = asset(illustrations[name]);
  const image = el('img', { alt: '', 'data-art': name, loading: lazy ? 'lazy' : 'eager' });
  // A single fresh request can recover from an interrupted or cached failed load.
  image.addEventListener('error', () => {
    if (image.isConnected) image.src = src + '?retry=1';
  }, { once: true });
  image.src = src;
  return image;
}

function story(href: string, image: keyof typeof illustrations, label: string, question: string): HTMLElement {
  return el('a', { class: 'discovery', href },
    el('span', { class: 'discovery-art' }, artwork(image, true)),
    el('span', { class: 'discovery-copy' }, el('span', { class: 'discovery-label' }, label),
      el('strong', {}, question)), el('span', { class: 'discovery-arrow', 'aria-hidden': 'true' }, '→'));
}

export function showHome(view: HTMLElement, q: URLSearchParams, skulls?: HTMLElement): (() => void) | null {
  const exhibit = el('div', { class: 'exhibit' });
  put(view, el('div', { class: 'home' }, exhibit,
    el('section', { class: 'discoveries', 'aria-labelledby': 'discover-title' },
      el('a', { class: 'trail-invite', href: '#/trail' },
        el('span', {}, ['human', 'yeast'].map(portrait)),
        el('div', {}, el('small', {}, 'Guided 3D journey'), el('strong', {}, 'What DNA do you share with a fungus?')),
        el('b', { 'aria-hidden': 'true' }, '→')),
      el('div', { class: 'tree-discovery' },
        el('a', { class: 'life-ribbon', href: '#/life' },
          el('span', {}, ['bonobo', 'monarch'].map(portrait)),
          el('strong', {}, 'Compare human DNA with eleven species'), el('b', { 'aria-hidden': 'true' }, '→')),
        el('a', { class: 'life-ribbon', href: '#/tree' },
          el('span', {}, ['arabidopsis', 'honeybee'].map(portrait)),
          el('strong', {}, 'Travel back through the 3D tree of life'), el('b', { 'aria-hidden': 'true' }, '→'))),
      el('h2', { id: 'discover-title' }, skulls ? 'What can DNA tell us?' : 'More clues in our DNA'),
      el('div', { class: 'stories' },
        story('#/variation', 'drift', 'Genetic drift', 'Can a change spread by chance alone?'),
        story('#/change?step=4&gen=80', 'pieces', 'A second clock', 'How can a piece of DNA date an encounter?'),
        story('#/denny', 'cave', 'Denny’s story', 'What happens when two branches meet again?')),
      el('nav', { class: 'evidence', 'aria-label': 'Supporting exhibits' },
        el('a', { href: '#/cell?path=explore' }, artwork('cell'), 'Find DNA inside a cell'),
        skulls ? el('a', { href: '#/' }, 'Try the molecular clock →') :
          el('a', { href: '#/skulls' }, artwork('skulls'), 'Compare two skulls'),
        el('a', { href: '#/humans?view=anatomy&model=faces' }, artwork('faces', true), 'Explore imagined faces')),
      chapterIndex())));
  if (skulls) { put(exhibit, skulls); return null; }
  return mountClock(exhibit, q);
}
