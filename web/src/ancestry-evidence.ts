import {
  ancestralTail, copiesAt, focalIndex, highlighted, oase, patterns, singleSiteCopies, singleSitePattern,
} from './introgression.ts';
import { el, fmt, put } from './ui.ts';

function oneChange(): HTMLElement {
  const chart = el('div', { class: 'evidence-letters' });
  const explanation = el('div', { 'aria-live': 'polite' });
  const note = el('p', { class: 'evidence-note' });
  const toggle = el('button', { type: 'button', class: 'evidence-reveal',
    onclick: () => { show(toggle.getAttribute('aria-expanded') !== 'true'); } });
  const total = copiesAt(focalIndex);
  function show(reveal: boolean): void {
    const row = (label: string, letters: string) => el('div', {}, label,
      el('div', { class: 'evidence-row' }, Array.from(letters, (letter, i) =>
        !reveal && i !== focalIndex ? el('span', { 'aria-hidden': 'true' }, '·') :
          el('b', { class: letter === highlighted.letters.charAt(i) ? 'gold' : '' }, letter))));
    put(chart,
      row('Most common pattern', patterns[0].letters),
      row(reveal ? 'Only site 10 in gold · ' + fmt(singleSiteCopies) + ' copy' : 'Example 1', singleSitePattern),
      row(reveal ? 'All ten gold letters · ' + fmt(highlighted.copies) + ' copies' : 'Example 2', highlighted.letters));
    toggle.setAttribute('aria-expanded', String(reveal));
    toggle.textContent = reveal ? 'Hide the other nine sites' : 'Reveal the other nine sites';
    note.textContent = reveal ? `Of the ${fmt(total)} copies with A, another ${fmt(total - highlighted.copies - singleSiteCopies)} match some of the other nine sites.` : 'Only site 10 is visible. The other nine sites are hidden.';
    put(explanation, reveal ? [
      el('p', {}, 'Changing just C to A in the common pattern would give the first example. Shuffling inherited DNA could also produce it.'),
      el('p', {}, 'In the second, nine other letters go along with A. One new mutation alone can’t explain that whole pattern.'),
      el('p', {}, 'We picked sites that travel together and match the Altai woman. They can’t count as ten independent tests. Could both groups have inherited the whole stretch from a common ancestor?'),
    ] : [
      el('p', {}, 'Yes. The same DNA letter can arise independently in two groups. Both examples have an A at site 10, just as the Altai Neandertal did.'),
      el('p', {}, 'If a C changed to A in our lineage, what would you expect to see at the other nine sites?'),
    ]);
  }
  show(false);
  return el('div', { class: 'atlas-panel' },
    el('div', { class: 'atlas-night' }, el('h3', {}, 'Same A, same history?'),
      el('p', {}, 'Three patterns from the 1000 Genomes sample · PGR'), chart, toggle, note),
    el('div', { class: 'atlas-caption' }, el('h3', {}, 'Could the A have arisen in us?'), explanation,
      el('a', { href: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC5018207/' }, 'How mutations can repeat ↗')));
}

function olderInheritance(): HTMLElement {
  const dots = el('div', { class: 'evidence-dots', 'aria-hidden': 'true' });
  const result = el('div', { class: 'evidence-result', 'aria-live': 'polite' });
  const rates = ([1, 0.5] as const).map(factor => el('button', { type: 'button', onclick: () => { show(factor); } },
    factor === 1 ? 'Study rate' : 'Half as often'));
  function show(factor: 1 | 0.5): void {
    const n = Math.round(100 * ancestralTail(factor));
    rates.forEach((button,i) => { button.setAttribute('aria-pressed', String(factor === (i === 0 ? 1 : 0.5))); });
    put(dots, Array.from({ length: 100 }, (_,i) => el('i', { class: i < n ? 'gold' : '' })));
    put(result, el('strong', {}, 'About ' + fmt(n) + ' in 100'),
      el('p', {}, 'shared stretches would be at least as long as this one.'),
      el('span', {}, factor === 1 ? 'Using the local rate from the PGR study.' : 'What if DNA shuffled less often? Longer pieces would survive more easily.'));
  }
  show(1);
  return el('div', { class: 'atlas-panel' },
    el('div', { class: 'atlas-night' },
      el('h3', {}, 'Suppose the groups never met again'),
      el('p', {}, 'Start with a letter both groups inherited from their common ancestor. How often would the shared stretch around it still span at least 56,211 letters?'),
      el('div', { class: 'evidence-model' }, dots, result),
      el('div', { class: 'evidence-rates', role: 'group', 'aria-label': 'How often chromosome copies swap pieces' }, rates)),
    el('div', { class: 'atlas-caption' },
      el('h3', {}, 'Could both groups have kept the same stretch?'),
      el('p', {}, 'Yes. But every generation gives chromosomes another chance to swap pieces. A stretch inherited more recently has had less time to break up.'),
      el('p', {}, 'The PGR study used 28 variants to identify this stretch. Its unusual length favours later contact. Try halving the shuffling rate to see what would weaken that argument.'),
      el('p', {}, 'The dots show how often the model predicts a stretch this long. They can’t tell us the probability that interbreeding happened.'),
      el('details', {}, el('summary', {}, 'What assumptions matter?'),
        el('p', {}, 'The study assumed 25 years per generation and used conservative spans of 200,000 and 100,000 years on the two branches. It estimated local shuffling at 0.87 centimorgans per million letters. The half-rate setting is a what-if example.'),
        el('p', {}, 'This calculation models the distance to a break on either side of a shared site. It tests inheritance from an older population. A new mutation is a separate question.')),
      el('a', { href: 'https://doi.org/10.1093/molbev/msaa119' }, 'Read the PGR study ↗')));
}

function fossil(): HTMLElement {
  const lengths = el('p', { class: 'evidence-lengths', 'aria-live': 'polite' });
  const descriptions = oase.map(({ chromosome, spans }) =>
    'Chromosome ' + String(chromosome) + ' · ' + spans.map(([start,end]) => (end - start).toFixed(1)).join(' and ') + ' million letters');
  function choose(index: number): void {
    rows.forEach((row,i) => { row.setAttribute('aria-pressed', String(index === i)); });
    lengths.textContent = descriptions[index] ?? '';
  }
  const rows = oase.map(({ chromosome, length, spans }, i) => {
    return el('button', { type: 'button', 'aria-label': descriptions[i], onclick: () => { choose(i); } }, String(chromosome),
      el('span', { style: 'width:' + String(100 * length / oase[0].length) + '%' },
      spans.map(([start,end]) => el('i', { style: `left:${100 * start / length}%;width:${100 * (end - start) / length}%` }))));
  });
  choose(oase.length - 1);
  return el('div', { class: 'atlas-panel' },
    el('div', { class: 'atlas-night' }, el('h3', {}, 'Oase 1 · Romania'),
      el('p', {}, 'Tap a chromosome. Gold marks seven stretches researchers identified as likely Neandertal DNA.'),
      el('div', { class: 'evidence-fossil' }, rows), lengths,
      el('p', { class: 'evidence-note' }, 'Estimated boundaries · same DNA scale · human reference GRCh37')),
    el('div', { class: 'atlas-caption' },
      el('h3', {}, 'Did the two groups have children together?'),
      el('p', {}, 'A jawbone from Romania belonged to a Homo sapiens who lived about 40,000 years ago. His DNA contained several exceptionally long stretches matching Neandertals.'),
      el('p', {}, 'Their lengths point to a Neandertal ancestor just ', el('strong', {}, 'four to six generations'), ' before him. The team used a genetic map to account for how often each region shuffles.'),
      el('p', {}, 'That tells us the groups had children together. It can’t tell us how the particular A on chromosome 11 got here.'),
      el('a', { href: 'https://doi.org/10.1038/nature14558' }, 'The Oase 1 study ↗'),
      el('a', { href: 'https://doi.org/10.1126/science.adq3010' }, 'Evidence from over 300 genomes ↗')));
}

export function ancestryEvidence(): HTMLElement {
  const body = el('div');
  const title = el('h2', { tabIndex: -1 }, 'Could this have happened in Homo sapiens alone?');
  const root = el('section', { class: 'evidence-lab', 'aria-label': 'Compare explanations' }, title,
    el('p', {}, 'The Altai Neandertal and some people today share an A at site 10 on chromosome 11. How did it get there?'));
  const steps = [oneChange(), olderInheritance(), fossil()];
  const buttons = ['1 · One change', '2 · Older DNA', '3 · A fossil'].map((label,i) =>
    el('button', { type: 'button', onclick: () => { select(i); } }, label));
  function select(i: number): void {
    buttons.forEach((button,j) => { button.setAttribute('aria-pressed', String(i === j)); });
    put(body, steps[i]);
  }
  const next = ['Could the whole stretch be older? →', 'Check a different fossil →'];
  next.forEach((label,i) => {
    steps[i]?.querySelector('.atlas-caption')?.append(el('button', { type: 'button', class: 'evidence-next', onclick: () => {
      select(i + 1);
      buttons[i + 1]?.focus({ preventScroll: true });
      root.scrollIntoView({ block: 'start' });
    } }, label));
  });
  root.append(el('div', { class: 'evidence-steps', role: 'group', 'aria-label': 'Look at the evidence' }, buttons), body);
  select(0);
  return root;
}
