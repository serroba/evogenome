// tools/site.ts, the public site build: only the modules the preview loads go out, stamped with the commit.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { build, closure, imports } from '../../tools/site.ts';

function webFolder(files: Record<string, string>): string {
  const web = fs.mkdtempSync(path.join(os.tmpdir(), 'evo-site-'));
  for (const [name, body] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(web, name)), { recursive: true });
    fs.writeFileSync(path.join(web, name), body);
  }
  return web;
}

const PAGE = '<meta name="evogenome-commit" content="__COMMIT__"><script type="module">import {showExplore} from \'./js/explore.js?v=__COMMIT__\';</script>';

test('imports: static relative imports only, each once', () => {
  const js = 'import { a } from "./ui.js";\nimport "./gl.js";\nimport * as d from \'./data.js\';\nexport { b } from "./ui.js";\n'
    + 'const s = "from ./nope.js"; const t = \' from \'; import("./lazy.js"); import x from "node:fs";';
  assert.deepEqual(imports(js), ['data.js', 'gl.js', 'ui.js']);
});

test('closure: follows imports through cycles and leaves out the rest', () => {
  const web = webFolder({ 'js/explore.js': 'import "./a.js";', 'js/a.js': 'import "./b.js";', 'js/b.js': 'import "./a.js";', 'js/app.js': '' });
  assert.deepEqual(closure(path.join(web, 'js'), 'explore.js'), ['a.js', 'b.js', 'explore.js']);
});

test('closure: a missing module is an error', () => {
  const web = webFolder({ 'js/explore.js': 'import "./gone.js";' });
  assert.throws(() => closure(path.join(web, 'js'), 'explore.js'), /gone\.js is imported/);
});

test('build: the page, its style and its modules, stamped with the commit', () => {
  const web = webFolder({
    'preview.html': PAGE, 'style.css': 'body{}', 'index.html': 'the full app',
    'js/explore.js': 'import { el } from "./ui.js";', 'js/ui.js': 'export const el = 1;', 'js/ui.js.map': '{}', 'js/app.js': 'data',
    'data/catalog.json': '[]',
  });
  const out = path.join(web, 'out');
  fs.mkdirSync(out);
  fs.writeFileSync(path.join(out, 'stale.txt'), 'left from before');
  const commit = '0123456789abcdef0123456789abcdef01234567';
  assert.deepEqual(build(web, out, commit), ['.nojekyll', 'index.html', 'style.css', 'js/explore.js', 'js/ui.js']);
  assert.deepEqual(fs.readdirSync(out, { recursive: true }).map(String).sort(), ['.nojekyll', 'index.html', 'js', 'js/explore.js', 'js/ui.js', 'style.css']);
  const page = fs.readFileSync(path.join(out, 'index.html'), 'utf8');
  assert.match(page, /content="0123456789ab"/);
  assert.doesNotMatch(page, /__COMMIT__/);
  assert.equal(fs.readFileSync(path.join(out, 'js', 'explore.js'), 'utf8'), 'import { el } from "./ui.js?v=0123456789ab";');
});

test('build: refuses a bad commit or a page without the stamp', () => {
  const web = webFolder({ 'preview.html': '<p>no stamp</p>', 'style.css': '', 'js/explore.js': '' });
  assert.throws(() => build(web, path.join(web, 'out'), 'main; rm -rf /'), /not a commit hash/);
  assert.throws(() => build(web, path.join(web, 'out'), 'abcdef1'), /no __COMMIT__/);
});

test('build: the real preview page builds from the compiled app', { skip: !fs.existsSync(new URL('../../web/js/explore.js', import.meta.url)) }, () => {
  const web = new URL('../../web', import.meta.url).pathname;
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'evo-site-real-'));
  const files = build(web, out, 'abcdef1234567');
  assert.ok(files.includes('js/explore.js'));
  assert.ok(!files.includes('js/app.js'), 'the full app (which needs the genome data) stays off the public site');
  assert.ok(files.every((f) => !f.endsWith('.map')));
});
