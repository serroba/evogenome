// Builds the public site (the cell preview) into a folder, ready to push to the gh-pages branch.
//
// gh-pages is what GitHub Pages serves, and evogenome.bio (behind Cloudflare) serves the same branch, so publishing
// is a push to gh-pages: the publish workflow (.github/workflows/publish.yml) runs this after `check` passes on main.
//
// The page is web/preview.html with the commit stamped in (a <meta> the live-site check reads, and ?v= on every
// script so returning visitors get the new code). Only the compiled modules that page loads go out, found by
// following their static imports from js/explore.js: no source maps, no data, nothing else under web/.
// Usage: npm run build && node --experimental-strip-types tools/site.ts <out-folder> <commit>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/** The relative modules one compiled file imports statically (`from "./x.js"`, `import "./x.js"`). */
export function imports(js: string): string[] {
  const found = new Set<string>();
  for (const m of js.matchAll(/(?:\bfrom|\bimport)\s*["'](\.\/[\w.-]+\.js)["']/g)) if (m[1] !== undefined) found.add(m[1].slice(2));
  return [...found].sort();
}

/** Every module reachable from `entry` in the folder `js`, entry included, sorted. Throws on a missing one. */
export function closure(js: string, entry: string): string[] {
  const seen = new Set<string>(), todo = [entry];
  for (let name = todo.pop(); name !== undefined; name = todo.pop()) {
    if (seen.has(name)) continue;
    const file = path.join(js, name);
    if (!fs.existsSync(file)) throw new Error(`${name} is imported but ${file} does not exist: run npm run build first`);
    seen.add(name);
    todo.push(...imports(fs.readFileSync(file, 'utf8')));
  }
  return [...seen].sort();
}

/** Writes the site for `commit` into `out` (emptied first) from the `web` folder; returns the files written. */
export function build(web: string, out: string, commit: string): string[] {
  if (!/^[0-9a-f]{7,40}$/.test(commit)) throw new Error(`not a commit hash: ${commit}`);
  const short = commit.slice(0, 12);
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(path.join(out, 'js'), { recursive: true });
  const stamp = (s: string): string => s.replace(/(\bfrom\s*["']\.\/[\w.-]+\.js)(["'])/g, `$1?v=${short}$2`);
  const page = fs.readFileSync(path.join(web, 'preview.html'), 'utf8');
  if (!page.includes('__COMMIT__')) throw new Error('web/preview.html has no __COMMIT__ to stamp');
  const written = ['.nojekyll', 'index.html', 'style.css'];
  fs.writeFileSync(path.join(out, '.nojekyll'), '');
  fs.writeFileSync(path.join(out, 'index.html'), page.replaceAll('__COMMIT__', short));
  fs.copyFileSync(path.join(web, 'style.css'), path.join(out, 'style.css'));
  for (const name of closure(path.join(web, 'js'), 'explore.js')) {
    fs.writeFileSync(path.join(out, 'js', name), stamp(fs.readFileSync(path.join(web, 'js', name), 'utf8')));
    written.push(`js/${name}`);
  }
  return written;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const [out, commit] = process.argv.slice(2);
  if (out === undefined || commit === undefined) {
    console.error('Usage: node --experimental-strip-types tools/site.ts <out-folder> <commit>');
    process.exit(2);
  }
  const web = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'web');
  const files = build(web, out, commit);
  process.stdout.write(`${files.join('\n')}\n${String(files.length)} files written to ${out}\n`);
}
