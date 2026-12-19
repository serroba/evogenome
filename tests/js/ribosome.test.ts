import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DataError } from '../../web/src/check.ts';
import { sharedProtein } from '../../web/src/shared-protein.ts';
import { compareSites, modelLink, readModels } from '../../web/src/ribosome-model.ts';
import { project, scaleFor } from '../../web/src/ribosome-scene.ts';
import { species } from '../../web/src/tree-model.ts';

const load = (name: string): unknown => JSON.parse(readFileSync(new URL('../../web/' + name + '.json', import.meta.url), 'utf8'));
const library = sharedProtein(load('life'),load('tree-examples'));
const raw = load('proteins/ribosome');
const models = readModels(raw,library);

test('measured chains and the high confidence part of the prediction agree with the DNA', () => {
  assert.deepEqual(Object.values(models).filter(m => m.evidence === 'measured').map(m => m.code).sort(),
    ['4V88','6QZP','6XU6','7K00','7OYA','9H3G','9KDW']);
  assert.equal(models.archaeon.evidence, 'prediction');
  assert.equal(models.archaeon.shape.trace.length,196);
  assert.equal(models.pine.evidence,'template');
  assert.equal(models.pine.origin,'Spinach chloroplast');
  for (const model of Object.values(models)) {
    const { shape, evidence, row, code } = model;
    assert.ok(modelLink(model).endsWith(code));
    if (evidence !== 'template') assert.ok(row.sequence.includes(shape.seq));
    for (const [i,p] of shape.trace.entries()) {
      const prev = shape.trace[i-1];
      if (!prev) continue;
      // C-alpha spacing in tenths of an angstrom. A gap must never be joined.
      const length = Math.hypot(p[0]-prev[0],p[1]-prev[1],p[2]-prev[2]);
      assert.ok(length>35 && length<41);
    }
    assert.ok(shape.cloud.length>4000);
    assert.ok(shape.cloud.every(p => p[3] === 0 || p[3] === 1));
  }
});

test('all 91 pairs compare the same tree columns and retain the 12 shared sites', () => {
  let count = 0;
  for (const [i,id] of species.entries()) for (const other of species.slice(i+1)) {
    const left = models[id], right = models[other], sites = compareSites(left,right,library.shared);
    assert.deepEqual(sites.filter(s => s.universal).map(s => s.column),library.shared);
    assert.ok(sites.length>100);
    for (const side of [0,1] as const) {
      const indices = sites.map(s => s.indices[side]);
      assert.equal(new Set(indices).size,sites.length);
      const m = side === 0 ? left : right;
      for (const s of sites) {
        const triplet = m.row.aligned[s.column];
        assert.ok(triplet && triplet.b !== null);
        assert.ok(m.shape.trace[s.indices[side]]);
        if (m.evidence !== 'template') assert.equal(m.shape.seq[s.indices[side]],triplet.bb);
        assert.equal(s.same,left.row.aligned[s.column]?.bb === right.row.aligned[s.column]?.bb);
      }
    }
    count++;
  }
  assert.equal(count,91);
  assert.ok(compareSites(models.human,models.bonobo,library.shared).every(s => s.same));
  const yeast = compareSites(models.human,models.yeast,library.shared);
  assert.equal(yeast.length,223);
  assert.equal(yeast.filter(s => !s.same).length,71);
});

test('the two projections share a physical scale even when one model is smaller', () => {
  for (const detail of [0,.5,1]) {
    const frames = [models.human,models.ecoli].map(m => project(m,{ yaw:.3, tilt:.4, zoom:1, detail },50));
    const scale = scaleFor(frames,142,168,1);
    assert.ok(scale>0 && Number.isFinite(scale));
    assert.equal(scaleFor(frames,142,168,2),scale*2);
    for (const {frame} of frames) {
      assert.ok(frame.width*scale<=142.001);
      assert.ok(frame.height*scale<=168.001);
    }
  }
});

test('missing, malformed or mismatched coordinates fail closed', () => {
  assert.throws(() => readModels({},library),DataError);
  const altered = structuredClone(raw) as Record<string,{seq:string}>;
  const human = altered['6QZP'];
  assert.ok(human);
  human.seq = 'X' + human.seq.slice(1);
  assert.throws(() => readModels(altered,library),/disagrees/);
  assert.throws(() => readModels({ invalid: {trace: ['nonsense']} },library),DataError);
});
