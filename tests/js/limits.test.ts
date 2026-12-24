// Every chapter has to say what it does not show, and each line has to read like a sentence.
// The chapter list is read from home.ts as text: that module builds DOM at import time.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { LIMITS } from '../../web/src/limits.ts';

const source = fs.readFileSync(new URL('../../web/src/home.ts', import.meta.url), 'utf8');
/** The section name the router sets for each chapter: Home's empty route is "home". */
const sections = [...source.matchAll(/\{ route: '([\w-]*)'/g)].map((m) => {
  const route = m[1] ?? '';
  return route === '' ? 'home' : route;
});

/** Routes that are not chapters but still state their limits. Kept in step with `pages` in app.ts. */
const pages = ['sources'];

test('every chapter is listed, and nothing is listed that is not a page', () => {
  assert.ok(sections.length >= 18, `found only ${String(sections.length)} chapters in home.ts`);
  const known = [...sections, ...pages];
  assert.deepEqual(sections.filter((s) => !(s in LIMITS)), []);
  assert.deepEqual(Object.keys(LIMITS).filter((k) => !known.includes(k)), []);
});

test('the routes that are not chapters are the ones app.ts says they are', () => {
  const app = fs.readFileSync(new URL('../../web/src/app.ts', import.meta.url), 'utf8');
  const listed = /^const pages = \[(.*)\];$/m.exec(app)?.[1];
  assert.equal(listed, pages.map((p) => `'${p}'`).join(', '));
  for (const page of pages) assert.ok(page in LIMITS, `${page} states no limits`);
});

test('each chapter states two to four limits, each one a plain sentence', () => {
  for (const [section, lines] of Object.entries(LIMITS)) {
    assert.ok(lines.length >= 2 && lines.length <= 4, `${section}: ${String(lines.length)} lines`);
    assert.equal(new Set(lines).size, lines.length, `${section}: a line is repeated`);
    for (const line of lines) {
      assert.ok(line.length >= 40 && line.length <= 300, `${section}: ${String(line.length)} characters: ${line}`);
      assert.match(line, /^[A-Z“]/, `${section}: does not start a sentence: ${line}`);
      assert.match(line, /\.$/, `${section}: does not end in a full stop: ${line}`);
      assert.doesNotMatch(line, /'/, `${section}: use ’ for an apostrophe: ${line}`);
    }
  }
});

test('the limits say what is missing, not how good the chapter is', () => {
  // "best-scoring match" is what a reciprocal best hit is, so the words of praise are listed exactly.
  const claims = /\b(accurate|authoritative|rigorous|definitive|world-class|state of the art)\b/i;
  for (const [section, lines] of Object.entries(LIMITS)) {
    for (const line of lines) assert.doesNotMatch(line, claims, `${section}: ${line}`);
  }
});
