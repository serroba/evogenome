// The one page that says where everything comes from has to stay honest about itself:
// every entry complete, every link real, and every methods note actually served.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { GROUPS, NUMBERS } from '../../web/src/sources.ts';

const web = (file: string): URL => new URL('../../web/' + file, import.meta.url);
const items = GROUPS.flatMap((g) => g.items.map((s) => [g, s] as const));

test('every group is a real section with something in it', () => {
  assert.ok(GROUPS.length >= 5, `only ${String(GROUPS.length)} groups`);
  assert.equal(new Set(GROUPS.map((g) => g.id)).size, GROUPS.length, 'two groups share an id');
  for (const g of GROUPS) {
    assert.match(g.id, /^[a-z]+$/, `${g.id}: an id has to work as an element id`);
    assert.ok(g.items.length > 0, `${g.id}: lists no sources`);
    assert.ok(g.blurb.length >= 40 && g.blurb.endsWith('.'), `${g.id}: ${g.blurb}`);
  }
});

test('a listed source says what it is and what we take, unless the group is a plain list', () => {
  for (const [g, s] of items) {
    assert.ok(s.name.length > 0, `${g.id}: a source has no name`);
    if (g.compact === true) {
      assert.equal(s.what, undefined, `${g.id}/${s.name}: a plain list carries no description`);
      assert.equal(s.use, undefined, `${g.id}/${s.name}: a plain list carries no description`);
      continue;
    }
    // "What it is" and "what we take from it" are different claims, and both are owed.
    assert.ok(s.what?.endsWith('.') === true, `${g.id}/${s.name}: what: ${String(s.what)}`);
    assert.ok(s.use?.endsWith('.') === true, `${g.id}/${s.name}: use: ${String(s.use)}`);
    assert.notEqual(s.what, s.use, `${g.id}/${s.name}: repeats itself`);
  }
});

test('every link is a real address, and no source is listed twice', () => {
  const urls = [...items.map(([, s]) => s.url), ...NUMBERS.map((n) => n.url)];
  for (const url of urls) assert.match(url, /^https:\/\/\w/, `not a secure address: ${url}`);
  assert.deepEqual(urls.filter((u, i) => urls.indexOf(u) !== i), [], 'a link is listed twice');
  for (const [g, s] of items) {
    if (s.termsUrl !== undefined) assert.ok(s.terms !== undefined, `${g.id}/${s.name}: a licence link with no licence`);
  }
});

test('every published number names the study it came from', () => {
  assert.ok(NUMBERS.length >= 4, `only ${String(NUMBERS.length)} numbers`);
  for (const n of NUMBERS) {
    assert.match(n.study, /\d{4}$/, `${n.study}: a study is cited with its year`);
    assert.ok(n.claim.length >= 40 && n.claim.endsWith('.'), `${n.study}: ${n.claim}`);
  }
});

test('the methods notes exist and are served to the public preview', () => {
  const site = fs.readFileSync(new URL('../../tools/site.ts', import.meta.url), 'utf8');
  const notes = GROUPS.flatMap((g) => g.methods === undefined ? [] : [g.methods.href]);
  assert.ok(notes.length >= 3, `only ${String(notes.length)} methods notes are linked`);
  for (const note of notes) {
    assert.ok(fs.existsSync(web(note)), `web/${note} is linked but not there`);
    assert.ok(site.includes(`'${note}'`), `web/${note} is linked but the preview does not ship it`);
  }
});

test('the page uses the project’s curly apostrophe', () => {
  const prose = [
    ...GROUPS.flatMap((g) => [g.title, g.blurb, ...g.items.flatMap((s) => [s.name, s.what ?? '', s.use ?? ''])]),
    ...NUMBERS.flatMap((n) => [n.claim, n.study]),
  ];
  for (const line of prose) assert.doesNotMatch(line, /\w'\w/, `use ’ for an apostrophe: ${line}`);
});
