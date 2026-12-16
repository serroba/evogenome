// "Run it yourself": the site's simulations. Not pictures of what a cell does, but the thing itself, run here in the
// browser from the letters a real genome carries. One step so far: a gene read into its protein, in the human
// reference, the Altai Neandertal and the Denisovan, three letters at a time.
//
// The letters come from `evo build reading` (rust/evo/src/build_reading.rs), which sends letters and nothing else:
// no proteins are stored anywhere. The reading itself is simulating.ts, tested in tests/js/simulating.test.ts.
// Hand-written teaching text: NOT yet reviewed by a biologist.
import * as data from './data.ts';
import { readingIndexSchema, readingSchema } from './schemas.ts';
import type { Reading } from './schemas.ts';
import { guide, recap } from './teach.ts';
import { AMINO } from './genetics.ts';
import { el, put, fmt, remember } from './ui.ts';
import { chain, coding, differences, readable, steps as readSteps } from './simulating.ts';

const STEPS = ['Read a gene into protein'] as const;
/** The gene read when it was built; any other gene built is used if this one was not. */
const GENE = 'TAS2R38';

interface Text { lead?: string; see: string; why: string; whyTitle?: string; try: string | HTMLElement; deeper?: string }

export function showRun(view: HTMLElement, params: URLSearchParams): () => void {
  const tabs = el('ol', { class: 'steptabs' }), nav = el('span', { class: 'stepnav' }), tools = el('span', { class: 'stepnav' });
  const figure = el('div', { class: 'readfig' }), panel = el('section', { class: 'step', 'aria-live': 'polite' });
  const btn = (name: string, hint: string, fn: () => void, cls = ''): HTMLButtonElement => el('button', { type: 'button', title: hint, class: cls, onclick: fn }, name);
  put(view,
    el('section', { class: 'intro tight' },
      el('h1', {}, 'Run it yourself'),
      el('p', {}, 'Everything up to here has shown you what is in a genome. This chapter runs it. The letters of a real gene are '
        + 'fed through the same steps a cell takes, here on this page, and what comes out is worked out as you watch, not looked up. '
        + 'Where an ancient genome was never read, you see a gap rather than a guess.')),
    tabs,
    el('div', { class: 'trackwrap' }, el('div', { class: 'controls' }, el('span', { class: 'where' }), tools, nav), figure),
    panel);

  const asked = Math.round(Number(params.get('step') ?? '1'));
  let step = Math.min(STEPS.length, Math.max(1, Number.isFinite(asked) ? asked : 1)) - 1;
  /** A whole number from the address, or 0 when it is missing or not a number. */
  const counted = (name: string): number => { const n = Math.round(Number(params.get(name) ?? '0')); return Number.isFinite(n) ? Math.max(0, n) : 0; };
  let genome = counted('who');    // whose letters are being read
  let codons = counted('read');   // how many threes of them have been read
  let alive = true, loaded = false;
  const gone = (): boolean => !alive;
  let reading: Reading | null = null;

  const address = (): string => {
    const q = new URLSearchParams({ step: String(step + 1) });
    if (genome > 0) q.set('who', String(genome));
    if (codons > 0) q.set('read', String(codons));
    return `#/run?${q.toString()}`;
  };
  function goTo(i: number): void { step = Math.min(STEPS.length - 1, Math.max(0, i)); show(); }

  void (async () => {
    try {
      reading = await findReading();
      if (reading) genome = Math.min(genome, Math.max(0, reading.genomes.length - 1));   // an address naming a genome that is not there
    } catch (e) { console.warn(e); }
    loaded = true;
    if (!gone()) show();
  })();

  /** The gene this chapter reads: the one named above if it was built, else the first that was. */
  async function findReading(): Promise<Reading | null> {
    const idx = await data.optionalJson('reading/index.json', readingIndexSchema);
    const gene = idx?.genes.includes(GENE) === true ? GENE : idx?.genes[0];
    return gene === undefined ? null : data.optionalJson(`reading/${encodeURIComponent(gene)}.json`, readingSchema);
  }

  // ----- the page around the picture -----
  function show(): void {
    history.replaceState(null, '', address());
    remember('run', step, STEPS.length, STEPS[step] ?? '');
    put(tabs, STEPS.map((name, i) => el('li', {}, el('button', { type: 'button', class: i === step ? 'on' : '', 'aria-current': i === step ? 'step' : null, onclick: () => { goTo(i); } },
      el('b', {}, String(i + 1)), el('span', { class: 'name' }, ` ${name}`)))));
    put(nav,
      step > 0 ? btn('Back', `Back to: ${STEPS[step - 1] ?? ''}`, () => { goTo(step - 1); }) : null,
      step < STEPS.length - 1 ? btn(`Next: ${STEPS[step + 1] ?? ''}`, 'Next step', () => { goTo(step + 1); }, 'go')
        : el('a', { class: 'go', href: '#/compare' }, 'Next chapter: Compare two'));
    put(tools, reading ? readTools(reading) : null);
    if (!loaded) { put(figure, el('p', { class: 'hint' }, 'Reading the genomes…')); put(panel); return; }
    const t = [readGene][step]?.() ?? null;
    put(panel,
      el('p', { class: 'count' }, `Step ${step + 1} of ${STEPS.length}`),
      el('h2', {}, STEPS[step]),
      t ? guide(t) : el('p', { class: 'warn' }, 'The letters this step reads have not been built. Run `evo build reading` over the data folder.'),
      t && reading !== null && threes(reading) > 0 && codons >= threes(reading) && step === STEPS.length - 1 ? recap('What you just ran', [
        'A gene is a stretch of letters; reading it three at a time, by a code shared by every living thing, spells out a protein.',
        'That reading was done here, from the letters alone. Nothing about the protein was stored and looked up.',
        'The same gene read from three genomes gives three proteins, and where they differ is a real difference between those people.',
        'An ancient genome is full of holes, and an honest read leaves them as holes.',
      ], [{ href: '#/compare', label: 'Next chapter: Compare two' }, { href: '#/kin?step=6', label: 'Three kinds of human: what she looked like' }]) : null);
  }

  /** A control that stays in place and is turned off when it would do nothing, so no button moves under the pointer. */
  const control = (name: string, hint: string, off: boolean, fn: () => void, cls = ''): HTMLButtonElement =>
    el('button', { type: 'button', title: hint, class: cls, disabled: off ? '' : null, onclick: fn }, name);

  /** How many threes the chosen genome's gene holds, up to and including its stop. */
  function threes(r: Reading): number {
    return readSteps(coding(r.genomes[genome]?.dna ?? '', r.gene), r.gene.table).length;
  }

  /** Picking whose letters to read, and how far. */
  function readTools(r: Reading): (HTMLElement | null)[] {
    const total = threes(r);
    const go = (n: number): void => { codons = Math.max(0, Math.min(total, n)); show(); };
    return [
      ...r.genomes.map((x, i) => el('button', { type: 'button', class: i === genome ? 'on' : '', 'aria-pressed': String(i === genome),
        title: `Read the gene as ${x.name} carries it`, onclick: () => { genome = i; codons = Math.min(codons, total); show(); } }, x.name)),
      control('Read the next three', 'Read the next three letters', codons >= total, () => { go(codons + 1); }, 'go'),
      control('Read to the end', 'Run the whole read to the stop', codons >= total, () => { go(total); }),
      control('Start again', 'Back to before the first three letters', codons === 0, () => { go(0); }),
    ];
  }

  // ----- step 1: a gene read into its protein -----
  function readGene(): Text | null {
    const r = reading;
    const me = r?.genomes[genome];
    if (!r || !me) { put(figure); return null; }
    const g = r.gene;
    const runs = r.genomes.map((x) => readSteps(coding(x.dna, g), g.table));
    const mine = runs[genome] ?? [], total = mine.length;
    const done = Math.min(codons, total), now = done > 0 ? mine[done - 1] : null;
    const aa = (code: string): HTMLElement => {
      const [short, , group] = AMINO[code] ?? ['???', '', 'special'];
      return el('span', { class: `aa ${group}`, title: code === 'X' ? 'A letter here was not read, so this one cannot be worked out' : short }, code);
    };
    put(figure,
      el('p', { class: 'fine' }, `The human ${g.name} gene${g.description ? ` (${g.description})` : ''}, chromosome ${g.chrom}, `
        + `read ${g.strand < 0 ? 'right to left' : 'left to right'} as ${me.name} carries it. `
        + `${fmt(g.end - g.start)} letters, ${fmt(g.exons.length)} ${g.exons.length === 1 ? 'piece' : 'pieces'}, `
        + `${fmt(me.unread)} not read in this genome.`),
      el('div', { class: 'readrun' },
        now
          ? el('div', { class: 'codonnow' },
            el('span', { class: 'lab' }, `Three ${fmt(now.n)} of ${fmt(total)}`),
            el('span', { class: 'tiles' }, ...Array.from(now.codon, (c) => el('span', { class: `base ${c}` }, c))),
            el('span', { class: 'arrow' }, '→'), el('code', { class: 'rna' }, now.rna),
            el('span', { class: 'arrow' }, '→'), aa(now.amino),
            el('span', { class: 'fine' }, now.stop ? 'stop: the read ends here' : (AMINO[now.amino]?.[1] ?? '')))
          : el('p', { class: 'hint' }, 'Nothing read yet. Press "Read the next three".'),
        el('div', { class: 'chain' }, ...Array.from(chain(mine.slice(0, done)), (c) => aa(c)),
          done < total ? el('span', { class: 'rest' }, `+ ${fmt(total - done)} more to read`) : null)),
      done >= total && total > 0 ? el('div', { class: 'readcompare' },
        el('h3', {}, 'The same gene read in all three'),
        ...r.genomes.map((x, i) => {
          const p = chain(runs[i] ?? []), d = differences(chain(runs[0] ?? []), p);
          return el('p', { class: 'cmprow' }, el('b', {}, x.name), ' ',
            el('span', { class: 'fine' }, `${fmt(readable(p))} of ${fmt(p.length)} building blocks read`,
              i === 0 ? '' : d.length === 0 ? ', the same protein as the human reference wherever both could be read'
                : `, different from the human reference at ${d.map((k) => `${k.a}${String(k.at)}${k.b}`).join(', ')}`));
        })) : null);
    const ends = mine.at(-1)?.stop === true;
    const spelled = ends ? `${fmt(total - 1)} building blocks and a stop` : `${fmt(total)} building blocks, with no stop reached`;
    return {
      lead: 'A cell does not look anything up. It takes the letters it has and reads them, three at a time, by a code shared '
        + 'by every living thing on earth. That is all that happens here.',
      see: `The ${g.name} gene as ${me.name} carries it. `
        + (g.exons.length > 1
          ? 'The [[intron|introns]] are cut out and the [[exon|exons]] joined, then the coding stretch is turned the way the cell reads it, each T is copied as U into RNA, and it is read three letters at a time. '
            + 'A cell does the first two the other way round, copying the whole gene into RNA and cutting the introns out of that copy; the letters come out the same, and this order is easier to follow. '
          : 'This gene is one unbroken piece, so there is nothing to cut out. The coding stretch is turned the way the cell reads it, each T is copied as U into RNA, and it is read three letters at a time. ')
        + `Each three calls for one building block; a three holding a letter this genome was not read at gives X, not a guess. The whole gene spells ${spelled}.`,
      whyTitle: 'Why this is a simulation and not a picture',
      why: 'Nothing on this step was stored and looked up. The page was given the letters, the genetic code, and where the gene’s pieces begin and end; the protein is worked out here, letter by letter. '
        + 'Change the letters and the protein changes with them, exactly as it would in a cell. That is the difference between running biology and drawing it, and it is where the rest of this chapter will grow: '
        + 'the same letters, put through more of what a cell and a family actually do.',
      try: el('span', {}, 'Press "Read the next three" to take one step at a time, or "Read to the end" to run the whole gene. Then switch genome and watch where the protein changes. ',
        el('a', { href: '#/read?step=7' }, 'Genes in pieces'), ' shows where the pieces of a gene are.'),
      deeper: 'Read all three genomes and compare. '
        + (g.name === 'TAS2R38'
          ? `${g.name} is a receptor for bitter taste, and both archaic genomes differ from the human reference at the same two building blocks: between them they make the form that tastes bitterness. `
            + 'The chapter "Three kinds of human" reaches that from a single letter; this chapter gets there from the whole gene, the long way round, as a cell would. '
          : '')
        + 'A different protein does not always mean a different person: most changes of one building block do nothing at all, and which ones matter is worked out in the laboratory, not from the letters alone.',
    };
  }

  show();
  return () => { alive = false; };
}
