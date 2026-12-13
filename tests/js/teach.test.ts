// The shared teaching parts: marked words, and the word list against every chapter's text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pieces, plain } from '../../web/src/teach.ts';
import { WORDS } from '../../web/src/words.ts';

test('marked words: [[word]] and [[word|shown]]', () => {
  assert.deepEqual(pieces('Your [[genome]] holds about 20,000 [[gene|genes]].'), [
    { text: 'Your ' }, { word: 'genome', shown: 'genome' }, { text: ' holds about 20,000 ' }, { word: 'gene', shown: 'genes' }, { text: '.' }]);
  assert.deepEqual(pieces('No words here.'), [{ text: 'No words here.' }]);
  assert.deepEqual(pieces(''), []);
  assert.deepEqual(pieces('[[dna]]'), [{ word: 'dna', shown: 'dna' }]);
  assert.equal(plain('The [[reference genome]] is a map; [[two copies|your two copies]] differ.'), 'The reference genome is a map; your two copies differ.');
  assert.throws(() => pieces('a [[nosuchword]]'), /not in the word list/);
  assert.equal(plain('a [single] bracket and [[ spaced ]] stays'), 'a [single] bracket and [[ spaced ]] stays', 'only a well-formed mark is a word');
});

test('the word list: every entry plain and short, every word used in a chapter listed', () => {
  for (const [key, w] of Object.entries(WORDS)) {
    assert.match(key, /^[a-z][a-z -]*$/, `${key}: keys are lower case`);
    assert.ok(w.plain.length > 20 && w.plain.length <= 220, `${key}: one or two plain sentences`);
    assert.ok(w.more === undefined || w.more.length <= 160, `${key}: the second line is short`);
  }
  const src = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../web/src');
  for (const f of fs.readdirSync(src).filter((n) => n.endsWith('.ts'))) {
    for (const m of fs.readFileSync(path.join(src, f), 'utf8').matchAll(/\[\[([a-z][a-z -]*)(?:\|[^\]]+)?\]\]/g)) {
      assert.ok((m[1] ?? '') in WORDS, `${f}: [[${m[1] ?? ''}]] is not in words.ts`);
    }
  }
});
