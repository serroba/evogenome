// Each row follows the same human protein position back to its own DNA.
import { asset, el, put } from './ui.ts';
import { portrait } from './life.ts';
import { AMINO } from './genetics.ts';
import { sharedProtein, type ProteinRow, type SharedProtein } from './shared-protein.ts';
import { names, species, type Species } from './tree-model.ts';

const amino = (letter: string): string => AMINO[letter]?.[1] ?? letter;

function record(id: Species, row: ProteinRow, start: number): HTMLElement {
  const gene = row.gene, box = el('details', { class: 'protein-record' });
  const readout = el('p', { class: 'protein-codon', 'aria-live': 'polite' });
  const strand = el('div', { class: 'protein-strand' });
  const slider = el('input', { type: 'range', min: 1, max: row.sequence.length,
    'aria-label': 'Position in the ' + names[id] + ' protein' });
  function inspect(i: number): void {
    slider.value = String(i + 1);
    const codon = gene.dna.slice(3 * i, 3 * i + 3);
    const block = amino(row.sequence.charAt(i));
    slider.setAttribute('aria-valuetext', String(i + 1) + ' · ' + block);
    put(readout, 'At position ' + String(i + 1) + ', ', el('b', {}, codon), ' spells ', el('strong', {}, block), '.');
    const from = Math.min(row.sequence.length - 7, Math.max(0, i - 3));
    put(strand, Array.from({ length: 7 }, (_, n) => {
      const j = from + n;
      return el('button', { type: 'button', 'aria-pressed': String(i === j), onclick: () => { inspect(j); } },
        el('small', {}, gene.dna.slice(3 * j, 3 * j + 3)), el('b', {}, row.sequence.charAt(j)));
    }));
  }
  slider.oninput = () => { inspect(slider.valueAsNumber - 1); };
  inspect(start);
  const ncbi = 'https://www.ncbi.nlm.nih.gov/';
  box.append(el('summary', {}, 'Read the protein · ' + names[id]),
    el('em', {}, row.scientific), el('p', {}, id === 'pine' ? 'This copy comes from a chloroplast, the part of the pine cell that captures sunlight. ' : '',
      'Each group of three DNA letters spells one protein building block. Drag to read the chain.'),
    strand, slider, readout, el('p', {}, String(row.sequence.length) + ' building blocks · ',
      el('a', { href: ncbi + 'protein/' + gene.protein }, gene.protein + ' ↗')),
    el('details', {}, el('summary', {}, 'Full protein and coding DNA'),
      el('b', {}, 'Protein · uS3'), el('code', {}, row.sequence),
      el('a', { href: ncbi + 'gene/' + gene.id }, 'DNA · ' + gene.name + ' ↗'), el('code', {}, gene.dna)));
  return box;
}

export interface ProteinPanel {
  root: HTMLElement;
  show: (ids: readonly Species[]) => void;
  dispose: () => void;
}
export function proteinPanel(pick: (id: Species) => void, reset: () => void, startHere = false): ProteinPanel {
  const root = el('section', { class: 'tree-protein', id: 'proteins', 'aria-label': 'Shared protein' });
  let data: SharedProtein | undefined, alive = true, group: readonly Species[] = species;
  // Positions 180 and 181 in human uS3 have adjacent matches in all fourteen.
  let columns = [179, 180];
  const rows = el('div', { class: 'protein-rows' });
  const fact = el('p', { class: 'protein-fact', 'aria-live': 'polite' });
  const records = el('div'), heading = el('h2'), actions = el('div', { class: 'protein-actions' });
  const zoom = el('a', { class: 'protein-zoom' }, 'Compare uS3 in 3D →');
  const next = (list: number[]): number => list.find(i => i > (columns.at(-1) ?? 0)) ?? list[0] ?? 179;
  function show(ids: readonly Species[]): void {
    group = ids;
    if (!data) return;
    const library = data;
    const all = group.length === species.length;
    const first = all ? 'human' : group[0] ?? 'human';
    const second = all ? 'ecoli' : group[1] ?? (first === 'human' ? 'ecoli' : 'human');
    zoom.href = '#/cells?a=' + first + '&b=' + second + '&zoom=protein';
    put(heading, all ? 'One protein we all share' : group.length === 1 ? names[group[0] ?? 'human'] + ' · uS3' : 'One protein across this fork');
    const strings = new Set<string>();
    const words = new Set<string>();
    const overview: Species[] = ['human', 'pine', 'monarch', 'yeast', 'archaeon', 'ecoli'];
    const ordered = all ? [...overview, ...species.filter(id => !overview.includes(id))] : group;
    const items = ordered.map(id => {
      const row = library.rows[id];
      const dna = columns.map(i => row.aligned[i]?.right ?? '');
      const blocks = columns.map(i => row.aligned[i]?.bb ?? '');
      strings.add(dna.join('')); words.add(blocks.map(amino).join(' and '));
      return el('button', { type: 'button', class: 'protein-row', 'data-protein': id, onclick: () => { pick(id); } },
        portrait(id), el('span', {}, names[id]),
        el('code', {}, dna.map(triplet => el('span', {}, triplet.slice(0, 2), el('b', {}, triplet.charAt(2))))),
        el('span', { class: 'protein-arrow' }, '→'),
        el('span', { class: 'protein-blocks' }, blocks.map((letter, i) =>
          el('b', { title: amino(letter), class: library.shared.includes(columns[i] ?? -1) ? 'universal' : '' }, AMINO[letter]?.[0] ?? letter))));
    });
    put(rows, items);
    const spellings = strings.size === 1 ? 'One DNA spelling' : String(strings.size) + ' DNA spellings';
    fact.textContent = words.size === 1 ? (group.length === 1 ? 'These letters spell ' : spellings + ', one result. Every row spells ') + Array.from(words).join('') + '.'
      : spellings + ' give ' + String(words.size) + ' different building blocks here. Compare the last column.';
    const different = library.positions.filter(i => new Set(group.map(id => library.rows[id].aligned[i]?.bb)).size > 1);
    function choose(c: number[]): void { columns = c; show(group); }
    put(actions,
      el('button', { type: 'button', onclick: () => { choose([next(library.shared)]); } }, 'Next shared site'),
      different.length > 0 ? el('button', { type: 'button', onclick: () => { choose([next(different)]); } }, 'See a difference') : null,
      !all ? el('button', { type: 'button', onclick: () => { columns = [179,180]; reset(); } }, 'Show all 14') :
        columns.length === 1 ? el('button', { type: 'button', onclick: () => { choose([179,180]); } }, 'Start over') : null);
    put(records, group.length <= 2 ? group.map(id => {
      const row = library.rows[id], col = row.aligned[columns[0] ?? 179];
      const box = record(id, row, ((col?.b ?? 1) - 1) / 3);
      if (group.length === 1) box.setAttribute('open', '');
      return box;
    }) : null);
  }
  async function read(file: string): Promise<unknown> {
    const response = await fetch(asset(file));
    if (!response.ok) throw new Error('Missing reference');
    return response.json();
  }
  put(root, el('p', {}, 'Reading the DNA…'));
  void Promise.all([read('life.json'),read('tree-examples.json')]).then(([life, extra]) => {
    if (!alive) return;
    data = sharedProtein(life, extra);
    put(root, heading, el('p', {}, 'Cells use tiny machines called ribosomes to build proteins. All 14 species carry DNA for a part called uS3.'),
      fact, actions, zoom,
      el('div', { class: 'protein-head' }, el('span', {}, 'Species'), el('span', {}, 'DNA'), el('span', {}, 'Protein')),
      rows, records,
      el('details', { class: 'protein-method' }, el('summary', {}, 'How were these letters matched?'),
        el('p', {}, 'We translate one DNA reference per species and line up each protein with human uS3. Of ' + String(data.positions.length) + ' positions we can compare across all 14, ' + String(data.shared.length) + ' have the same building block in every example. Gold marks those matches.'),
        el('p', {}, 'Gly and Val stand for glycine and valine. The opening pair is at positions 180 and 181 in the human protein. Tap a species to see its own sequence and source.'),
        el('p', {}, 'The pine example comes from a chloroplast, the part of a plant cell that captures sunlight. Chloroplasts descended from bacteria, so this gene has its own history. Dates on the tree come from separate studies.')));
    show(group);
    if (startHere) root.scrollIntoView();
  }).catch(() => {
    if (alive) put(root, el('p', {}, 'The protein references could not load. The tree is still available.'));
  });
  return { root, show, dispose: () => { alive = false; } };
}
