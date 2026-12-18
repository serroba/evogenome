import { test } from 'node:test';
import assert from 'node:assert/strict';
import { features, projectFeature } from '../../web/src/landmarks.ts';

for (const id of ['human','neandertal','denisovan'] as const) {
  test(id + ' exposes each region at its teaching angle and hides the far side', () => {
    for (const { key, angle } of features) {
      for (const sign of [-1,1]) {
        assert.ok(projectFeature(id,key,sign*angle,0,270));
        assert.ok(projectFeature(id,key,sign*90,0,270));
      }
    }
    assert.equal(projectFeature(id,'rear',0,0,270), null);
    assert.equal(projectFeature(id,'brow',180,0,270), null);
    assert.equal(projectFeature(id,'jaw',-180,0,270), null);
    const normal = projectFeature(id,'vault',72,0,270);
    const enlarged = projectFeature(id,'vault',72,0,180);
    assert.ok(normal && enlarged);
    for (const axis of [0,1] as const) {
      assert.ok(Math.abs((normal[axis]-.5)*1.5 - (enlarged[axis]-.5)) < 1e-6);
    }
  });
}
