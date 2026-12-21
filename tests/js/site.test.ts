// tools/site.ts, the public site build: only the modules the preview loads go out, stamped with the commit.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { build, closure, imports, HEADERS } from '../../tools/site.ts';

function webFolder(files: Record<string, string>): string {
  const web = fs.mkdtempSync(path.join(os.tmpdir(), 'evo-site-'));
  for (const [name, body] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(web, name)), { recursive: true });
    fs.writeFileSync(path.join(web, name), body);
  }
  return web;
}

const PAGE = '<html lang="en"><head><link rel="stylesheet" href="style.css"></head><script type="module" src="js/app.js"></script></html>';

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

test('lazy chapters and their dependencies ship without preloading them on Home', () => {
  const web = webFolder({
    'index.html': PAGE, 'style.css': '',
    'js/app.js': 'import "./home.js"; const open = () => import("./lazy.js");',
    'js/home.js': '', 'js/lazy.js': 'import "./renderer.js";', 'js/renderer.js': '',
  });
  const out = path.join(web, 'out');
  const files = build(web, out, '0123456789ab', []);
  const page = fs.readFileSync(path.join(out, 'index.html'), 'utf8');
  assert.match(page, /rel="modulepreload" href="js\/0123456789ab\/home\.js"/);
  for (const name of ['lazy.js', 'renderer.js']) {
    assert.ok(files.includes('js/0123456789ab/' + name));
    assert.ok(!page.includes(name));
  }
  fs.writeFileSync(path.join(web, 'js/lazy.js'), 'import("./missing.js")');
  assert.throws(() => build(web, out, '0123456789ab', []), /missing\.js is imported/);
});

test('build: the page, its style and its modules, stamped with the commit', () => {
  const web = webFolder({
    'index.html': PAGE, 'style.css': 'body{}',
    'js/app.js': 'import { el } from "./ui.js";', 'js/ui.js': 'export const el = 1;', 'js/ui.js.map': '{}', 'js/unused.js': 'data',
    'data/catalog.json': '[]',
  });
  const out = path.join(web, 'out');
  fs.mkdirSync(out);
  fs.writeFileSync(path.join(out, 'stale.txt'), 'left from before');
  const commit = '0123456789abcdef0123456789abcdef01234567';
  const folder = 'js/0123456789ab';
  const files = ['.nojekyll', '_headers', 'index.html', 'style.css', folder + '/app.js', folder + '/ui.js'];
  assert.deepEqual(build(web, out, commit, []), files);
  assert.deepEqual(fs.readdirSync(out, { recursive: true }).map(String).sort(), [...files, 'js', folder].sort());
  const page = fs.readFileSync(path.join(out, 'index.html'), 'utf8');
  const headers = fs.readFileSync(path.join(out, '_headers'), 'utf8');
  assert.match(headers, /^\/\n {2}Cache-Control: public, max-age=0, must-revalidate, no-transform$/m);
  assert.equal(headers.match(/no-transform/g)?.length, 1, 'keep no-transform off the asset paths');
  assert.match(page, /content="0123456789ab"/);
  assert.match(page, /<html data-preview /);
  assert.match(page, /style\.css\?v=0123456789ab/);
  assert.ok(page.includes(folder + '/app.js'));
  assert.equal(fs.readFileSync(path.join(out, folder, 'app.js'), 'utf8'), 'import { el } from "./ui.js";');
});

test('build: refuses a bad commit or a page without the stamp', () => {
  const web = webFolder({ 'index.html': '<p>no stamp</p>', 'style.css': '', 'js/app.js': '' });
  assert.throws(() => build(web, path.join(web, 'out'), 'main; rm -rf /'), /not a commit hash/);
  assert.throws(() => build(web, path.join(web, 'out'), 'abcdef1'), /missing the preview entry point/);
});

test('build: the real preview page builds from the compiled app', { skip: !fs.existsSync(new URL('../../web/js/explore.js', import.meta.url)) }, () => {
  const web = new URL('../../web', import.meta.url).pathname;
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'evo-site-real-'));
  const files = build(web, out, 'abcdef1234567');
  assert.deepEqual(fs.readdirSync(out).sort(), ['.nojekyll', '_headers', 'index.html', 'js', 'style.css']);
  const folder = 'js/abcdef123456/';
  for (const mod of ['app', 'explore', 'dna-clock', 'variation', 'life', 'tree', 'tree-protein', 'cells', 'cell-scene', 'cell-model',
    'ribosome', 'ribosome-model', 'ribosome-scene', 'trail', 'trail-model', 'trail-scene',
    'chromosomes', 'chromosome-model', 'chromosome-scene', 'microscopy', 'gene-loci']) assert.ok(files.includes(folder + mod + '.js'));
  for (const asset of ['life.json', 'life.svg', 'tree-examples.json', 'chromosome-maps.json', 'chromosome-cells.json', 'proteins/ribosome.json']) {
    assert.deepEqual(fs.readFileSync(path.join(out, folder + asset)), fs.readFileSync(path.join(web, asset)));
  }
  const css = fs.readFileSync(path.join(out, 'style.css'), 'utf8');
  const page = fs.readFileSync(path.join(out, 'index.html'), 'utf8');
  assert.doesNotMatch(page, /<link rel="stylesheet"/);
  assert.match(page, /data-chapter-styles="style\.css\?v=abcdef123456"/);
  for (const file of ['base.css', 'home.css', 'dna-clock.css']) {
    const initial = fs.readFileSync(path.join(web, file), 'utf8').trim();
    assert.ok(page.includes(initial) && !css.includes(initial), file);
  }
  assert.ok(css.includes('.tree-stage') && !page.includes('.tree-stage'));
  for (const image of ['land.svg', 'cave.svg']) assert.ok(css.includes(folder + image) && files.includes(folder + image));
  assert.ok(files.every((f) => !f.endsWith('.map') && !f.startsWith('data/') && fs.statSync(path.join(out, f)).size <= 5 * 1024 * 1024));
  for (const cast of ['cro-magnon', 'la-ferrassie']) {
    const file = 'fossils/' + cast + '.bin';
    assert.deepEqual(gunzipSync(fs.readFileSync(path.join(out, folder + file + '.gz'))), fs.readFileSync(path.join(web, file)));
  }
});

test('build: security headers go out for Cloudflare Pages, and the page loads nothing from elsewhere', () => {
  assert.match(HEADERS, /^\/\*\n {2}Content-Security-Policy: default-src 'self'; script-src 'self';/);
  assert.match(HEADERS, /frame-ancestors 'none'/);
  const page = fs.readFileSync(new URL('../../web/index.html', import.meta.url), 'utf8');
  assert.doesNotMatch(page, /<script(?![^>]*\bsrc=)[^>]*>/, 'an inline script would be blocked by script-src');
  assert.doesNotMatch(page, /(?:src|href)="https?:/, 'scripts, styles and images come from the site itself');
});
