import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

test('Harbin uses the original Ni et al. video S1 with its separate licence notice', () => {
  const folder = new URL('../../web/fossils/', import.meta.url);
  const video = readFileSync(new URL('harbin.mp4', folder));
  const credits = readFileSync(new URL('sources.txt', folder), 'utf8');
  const sha256 = 'a3f506572f91d5b9f8324ade9a3a3579368cf8298420910bccaf49836c52845f';
  assert.equal(createHash('sha256').update(video).digest('hex'), sha256);
  assert.ok(credits.includes(sha256));
  assert.ok(credits.includes('https://doi.org/10.1016/j.xinn.2021.100130'));
  assert.ok(credits.includes('https://creativecommons.org/licenses/by-nc-nd/4.0/'));
});
