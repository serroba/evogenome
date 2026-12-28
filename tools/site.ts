// Builds the standalone chapters into a folder, ready to push to the gh-pages branch.
//
// gh-pages is what GitHub Pages serves, and evogenome.bio (behind Cloudflare) serves the same branch, so publishing
// is a push to gh-pages: the publish workflow (.github/workflows/publish.yml) runs this after `check` passes on main.
//
// The public page shares web/index.html with the full explorer. Stamp the commit into the page and module
// directory so even nested imports update for returning visitors. Only ship reachable code and approved assets.
// Usage: npm run build && node --experimental-strip-types tools/site.ts <out-folder> <commit>
import fs from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';

/** The relative modules one compiled file imports statically (`from "./x.js"`, `import "./x.js"`). */
export function imports(js: string): string[] {
  const found = new Set<string>();
  for (const m of js.matchAll(/(?:\bfrom|\bimport)\s*["'](\.\/[\w.-]+\.js)["']/g)) if (m[1] !== undefined) found.add(m[1].slice(2));
  return [...found].sort();
}

/** Package literal dynamic imports too, but leave them out of the initial preload list. */
export function closure(js: string, entry: string, includeLazy = true): string[] {
  const seen = new Set<string>(), todo = [entry];
  for (let name = todo.pop(); name !== undefined; name = todo.pop()) {
    if (seen.has(name)) continue;
    const file = path.join(js, name);
    if (!fs.existsSync(file)) throw new Error(`${name} is imported but ${file} does not exist: run npm run build first`);
    seen.add(name);
    const source = fs.readFileSync(file, 'utf8');
    todo.push(...imports(source));
    if (includeLazy) {
      for (const match of source.matchAll(/\bimport\(\s*["']\.\/([\w.-]+\.js)["']\s*\)/g)) {
        if (match[1] !== undefined) todo.push(match[1]);
      }
    }
  }
  return [...seen].sort();
}

const media = [
  'life.svg', 'life.json', 'tree-examples.json', 'chromosome-maps.json', 'chromosome-cells.json',
  'chromosome-sources.md', 'introgression-sources.md', 'hormone-sources.md', 'receptors.json',
  'sex-chromosome-sources.md', 'sex-chromosomes.json',
  'cave.svg', 'cell.svg', 'drift.svg', 'pieces.svg', 'land.svg', 'earth.svg',
  'human.svg', 'human.jpg', 'neandertal.svg', 'neandertal.jpg', 'denisovan.svg', 'denisovan.jpg',
  'fossils/cro-magnon.webp', 'fossils/la-ferrassie.webp', 'fossils/harbin.mp4', 'fossils/sources.txt',
  'fossils/cro-magnon.bin', 'fossils/la-ferrassie.bin',
  'proteins/6J8J.json', 'proteins/7F4D.json', 'proteins/MC1R.json', 'proteins/SCN9A.json',
  'proteins/sequences.json', 'proteins/sources.txt', 'proteins/ribosome.json',
];

/** Security headers for every page, in Cloudflare Pages' `_headers` format (GitHub Pages ignores the file).
 * Everything the site loads comes from itself; style attributes set from code need 'unsafe-inline' for styles only. */
export const HEADERS = `/*
  Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self'; connect-src 'self'; font-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; upgrade-insecure-requests
  X-Frame-Options: DENY
  Cross-Origin-Opener-Policy: same-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()
  Referrer-Policy: strict-origin-when-cross-origin

# Chapter links use fragments, so only the root document needs protection
# against automatic Web Analytics injection. Keep asset compression enabled.
/
  Cache-Control: public, max-age=0, must-revalidate, no-transform
`;

/** Writes the site for `commit` into `out` (emptied first) from the `web` folder; returns the files written. */
export function build(web: string, out: string, commit: string, assets: readonly string[] = media): string[] {
  if (!/^[0-9a-f]{7,40}$/.test(commit)) throw new Error(`not a commit hash: ${commit}`);
  const short = commit.slice(0, 12);
  // Cloudflare Pages copies index.html, style.css, js/ and _headers from gh-pages.
  // Keep every dependency under that directory, versioned with the entry point.
  const folder = 'js/' + short;
  const page = fs.readFileSync(path.join(web, 'index.html'), 'utf8');
  // Home can paint before any chapter CSS is fetched. The local explorer
  // continues to use the same stylesheets directly from the source template.
  const initial: string[] = [], styles: string[] = [];
  const index = page.replace('<html ', '<html data-preview data-chapter-styles="style.css?v=' + short + '" ')
    .replace('<head>', '<head>\n<meta name="evogenome-commit" content="' + short + '">')
    .replace(/<link rel="stylesheet" href="([\w-]+\.css)"( data-initial)?>\n?/g, (_, name: string, inline?: string) => {
      (inline ? initial : styles).push(name);
      return '';
    })
    .replace('src="js/app.js"', 'src="' + folder + '/app.js"');
  if (styles.length === 0 || !index.includes('data-preview') || !index.includes('evogenome-commit') || !index.includes(folder + '/app.js')) {
    throw new Error('web/index.html is missing the preview entry point or stamp');
  }
  const modules = closure(path.join(web, 'js'), 'app.js');
  const preload = closure(path.join(web, 'js'), 'app.js', false)
    .map(name => '<link rel="modulepreload" href="' + folder + '/' + name + '">').join('\n');
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(path.join(out, folder), { recursive: true });
  const written = ['.nojekyll', '_headers', 'index.html', 'style.css'];
  fs.writeFileSync(path.join(out, '.nojekyll'), '');
  fs.writeFileSync(path.join(out, '_headers'), HEADERS);
  const css = (files: string[]) => files.map(file => fs.readFileSync(path.join(web, file), 'utf8')).join('\n')
    .replace(/url\((['"]?)([\w.-]+\.svg)\1\)/g, 'url("' + folder + '/$2")');
  fs.writeFileSync(path.join(out, 'index.html'), index.replace('</head>', () => preload + '\n<style>' + css(initial) + '</style>\n</head>'));
  fs.writeFileSync(path.join(out, 'style.css'), css(styles));
  for (const file of assets) {
    const bytes = fs.readFileSync(path.join(web, file));
    // Lossless transfer keeps both original meshes below the publisher's 5 MiB limit.
    const compress = file.endsWith('.bin');
    const name = folder + '/' + file + (compress ? '.gz' : '');
    fs.mkdirSync(path.dirname(path.join(out, name)), { recursive: true });
    fs.writeFileSync(path.join(out, name), compress ? gzipSync(bytes) : bytes);
    written.push(name);
  }
  for (const name of modules) {
    const js = fs.readFileSync(path.join(web, 'js', name), 'utf8').replace(/\/\/# sourceMappingURL=.*$/, '');
    fs.writeFileSync(path.join(out, folder, name), js);
    written.push(folder + '/' + name);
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
