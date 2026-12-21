import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ancestralTail, copiesAt, focalIndex, highlighted, oase, patterns, pgr, singleSiteCopies, singleSitePattern, sites, totalCopies } from '../../web/src/introgression.ts';

test('PGR sites preserve the published interval and the two Altai calls per position', () => {
  assert.equal(pgr.start - 129269, 100877202);
  assert.equal(pgr.end - 129269, 100933412);
  assert.equal(pgr.end - pgr.start + 1, 56211);
  assert.equal(sites[0].pos, pgr.start);
  assert.equal(sites.at(-1)?.pos, pgr.end);
  assert.equal(sites.length, 10);
  for (const [i, site] of sites.entries()) {
    assert.ok(site.pos > (sites[i-1]?.pos ?? 0));
    assert.match(site.altai, /^[ACGT]{2}$/);
    assert.ok(site.altai.includes(highlighted.letters.charAt(i)));
  }
  assert.deepEqual(sites[7], { id: 'rs1042839', altai: 'GA', pos: 101051471 });
  assert.deepEqual(sites[9], { id: 'rs1042838', altai: 'AA', pos: 101062681 });
});

test('counts of letters include all phased patterns, even those outside the three examples', () => {
  assert.equal(totalCopies, 2 * 2504);
  assert.equal(new Set(patterns.map(p => p.letters)).size, 16);
  assert.equal(patterns.slice(3).reduce((n,p) => n + p.copies, 0), 52);
  for (const p of patterns) assert.match(p.letters, /^[ACGT]{10}$/);
  assert.deepEqual(sites.map((_, i) => copiesAt(i)), [364, 364, 349, 350, 350, 352, 361, 352, 351, 358]);
  assert.equal(highlighted.copies, 323);
  assert.equal(patterns[2].copies, 20);
  assert.equal(patterns[2].letters.slice(4), highlighted.letters.slice(4));
  assert.equal(patterns[2].letters.slice(0, 4), patterns[0].letters.slice(0, 4));
});

test('a single A can occur without any of the other nine highlighted letters', () => {
  assert.equal(focalIndex, 9);
  assert.equal(singleSitePattern, 'CTTAACGGTA');
  assert.equal(singleSiteCopies, 1);
  assert.equal(copiesAt(focalIndex) - highlighted.copies - singleSiteCopies, 34);
});

test('conditional length model reproduces the published rounded tail and rate sensitivity', () => {
  assert.equal(ancestralTail(1).toFixed(2), '0.02');
  assert.equal(ancestralTail(0.5).toFixed(2), '0.21');
});

test('the seven inferred Oase segments stay on the five hg19 chromosome tracks', () => {
  assert.deepEqual(oase.map(row => row.chromosome), [4, 5, 6, 9, 12]);
  assert.equal(oase.reduce((sum,row) => sum + row.spans.length, 0), 7);
  for (const row of oase) {
    assert.ok(row.length <= oase[0].length);
    let previous = 0;
    for (const [start,end] of row.spans) {
      assert.ok(previous < start && start < end && end <= row.length);
      previous = end;
    }
  }
});
