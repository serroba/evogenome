// The logic of the "Three kinds of human" chapter: groups, the tree, pairs, chromosome windows and gene letters.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  GROUPS, GROUP_ORDER, TIPS, TIP_X, PAIRS, LANES, groupOf, perMillion, treeLayout, timeLengths, countLengths, perTenThousand,
  chromosomesOf, rates, lettersAt, siteGroup, pickGene, geneCounts, geneColumns, type BranchId,
} from '../../web/src/kinship.ts';
import type { ThreeGene, ThreeSite } from '../../web/src/schemas.ts';

test('who carries the newer letter: the same groups as the pipeline', () => {
  assert.equal(groupOf(0, 0, 0), null);
  assert.equal(groupOf(2, 2, 2), 'everyone');
  assert.equal(groupOf(0, 0, 2), 'us_all');
  assert.equal(groupOf(0, 0, 1), 'us_some');
  assert.deepEqual([groupOf(1, 0, 0), groupOf(0, 2, 0), groupOf(2, 1, 0), groupOf(1, 0, 1), groupOf(0, 1, 2), groupOf(2, 2, 1)],
    ['nean', 'deni', 'archaic', 'nean_us', 'deni_us', 'all_partly']);
  // every combination lands in a group, and every group is reached
  const seen = new Set<string>();
  for (let n = 0; n < 3; n++) for (let d = 0; d < 3; d++) for (let s = 0; s < 3; s++) { const g = groupOf(n, d, s); if (g) seen.add(g); }
  assert.deepEqual([...seen].sort(), [...GROUP_ORDER].sort());
  for (const g of GROUP_ORDER) assert.match(GROUPS[g].colour, /^#[0-9a-f]{6}$/);
});

test('per million letters compared, ignoring groups it does not know', () => {
  const pm = perMillion({ compared: 2_000_000, groups: { nean: 400, us_all: 10, none: 1_999_000, unknown: 5 } });
  assert.equal(pm.nean, 200);
  assert.equal(pm.us_all, 5);
  assert.equal(pm.deni, 0);
  assert.equal(perMillion({ compared: 0, groups: { nean: 3 } }).nean, 0);
});

test('the tree: each line as long as asked, the joins level, the tips in order', () => {
  const len: Record<BranchId, number> = { chimp: 3, stem: 2, us: 0.5, archaic: 0.25, nean: 1, deni: 1.5 };
  const { lines, joins } = treeLayout(len);
  for (const [id, p] of Object.entries(lines)) {
    assert.equal(p.a[0], p.b[0], `${id} is upright`);
    assert.equal(p.b[1] - p.a[1], len[id as BranchId], `${id} is as long as asked`);
  }
  assert.equal(lines.us.a[1], 2, 'ours starts where the stem ends');
  assert.equal(lines.nean.a[1], 2.25);
  assert.deepEqual(TIPS.map((t) => t.id), ['chimp', 'us', 'nean', 'deni']);
  assert.ok(TIP_X.deni < TIP_X.nean && TIP_X.nean < TIP_X.us && TIP_X.us < TIP_X.chimp);
  for (const j of joins) assert.equal(j.a[1], j.b[1]);
  // in time, every tip reaches today
  const tl = treeLayout(timeLengths()).lines;
  for (const id of ['us', 'nean', 'deni'] as const) assert.ok(Math.abs(tl[id].b[1] - tl.chimp.b[1]) < 1e-12, id);
  // in letters, to one scale, with the long lines cut to a fixed length and the shortest still visible
  const c = countLengths({ everyone: 11000, us_all: 5, us_some: 20000, nean: 200, deni: 400, archaic: 0, nean_us: 1, deni_us: 1, all_partly: 1 }, 0.01, 0.9);
  assert.deepEqual([c.len.nean, c.len.deni, c.len.us, c.len.archaic, c.len.stem, c.len.chimp], [2, 4, 0.05, 0.02, 0.9, 0.9]);
  assert.equal(c.count.stem, 11000);
});

test('how alike: differences in 10,000 letters, for each pair', () => {
  assert.equal(perTenThousand({ differ_per_1000: { living_living: 0.99 } }, 'living_living'), 9.9);
  assert.equal(perTenThousand({ differ_per_1000: {} }, 'living_living'), 0);
  assert.equal(new Set(PAIRS.map((p) => p.key)).size, PAIRS.length);
});

test('along the chromosomes: rates per window, in chromosome order, blank where little was compared', () => {
  const t = { group_order: ['everyone', 'nean'], chromosomes: { X: [[100_000, 1, 2]], 2: [[200_000, 0, 50], [10, 0, 1]], 10: [] } };
  assert.deepEqual(chromosomesOf(t), ['2', '10', 'X']);
  assert.deepEqual(rates(t, '2', 'nean'), [250, null]);
  assert.deepEqual(rates(t, '2', 'deni'), [null, null], 'a group with no column');
  assert.deepEqual(rates(t, '9', 'nean'), []);
});

const site = (n: number, d: number, s: number, share: number, coding = false): ThreeSite => [100, 'A', 'A', 'G', n, d, s, share, coding];

test('inside one gene: the letters each lane shows, and the counts', () => {
  const l = lettersAt(site(1, 2, 1, 0.25));
  assert.deepEqual(l.chimp, { first: 'A', second: 'A', newer: 0 });
  assert.deepEqual(l.nean, { first: 'G', second: 'A', newer: 0.5 });
  assert.deepEqual(l.deni, { first: 'G', second: 'G', newer: 1 });
  assert.deepEqual(l.us, { first: 'A', second: 'A', newer: 0.25 }, 'most living people still carry the older letter');
  assert.equal(lettersAt(site(0, 0, 2, 1)).us.first, 'G');
  assert.equal(siteGroup(site(0, 0, 0, 0)), null);
  assert.deepEqual(LANES.map((x) => x.id), ['chimp', 'nean', 'deni', 'us']);
  const gene = (name: string, sites: ThreeSite[]): ThreeGene => ({ gene: name, chrom: '7', start: 0, end: 10, cds: [], sites });
  const apoe = gene('APOE', []), foxp2 = gene('FOXP2', [site(1, 0, 0, 0, true), site(1, 0, 0, 0), site(0, 0, 1, 0.1), site(0, 0, 0, 0)]);
  assert.equal(pickGene([apoe, foxp2], 'apoe'), apoe);
  assert.equal(pickGene([apoe, foxp2], null), foxp2, 'FOXP2 first');
  assert.equal(pickGene([apoe], 'nope'), apoe);
  assert.equal(pickGene([], null), null);
  const c = geneCounts(foxp2);
  assert.deepEqual(c.nean, { all: 2, coding: 1 });
  assert.deepEqual(c.us_some, { all: 1, coding: 0 });
  // the columns shown: without the letters only some living people carry, unless asked
  assert.equal(geneColumns(foxp2, true).length, 4);
  assert.deepEqual(geneColumns(foxp2, false), [foxp2.sites[0], foxp2.sites[1], foxp2.sites[3]]);
});
