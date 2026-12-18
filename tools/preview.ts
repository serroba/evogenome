// Build the public static site in a new directory. Only include the app and its
// tracked media. Never publish the mounted genome store, tests or development files.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export function buildPreview(out: string): void {
  const web = fileURLToPath(new URL('../web/', import.meta.url));
  const files = execFileSync('git', ['ls-files', '-z', '--', '*.css', '*.jpg', '*.svg', 'fossils/', 'proteins/', 'src/*.ts'],
    { cwd: web, encoding: 'utf8' }).split('\0').filter(Boolean);
  const modules = new Map<string, string>();
  const hash = createHash('sha256');
  fs.mkdirSync(out);
  for (const file of files) {
    if (file.startsWith('src/')) {
      const name = path.basename(file, '.ts') + '.js';
      const js = fs.readFileSync(path.join(web, 'js', name), 'utf8').replace(/\/\/# sourceMappingURL=.*$/, '');
      hash.update(name).update(js);
      modules.set(name, js);
    } else {
      const bytes = fs.readFileSync(path.join(web, file));
      hash.update(file).update(bytes);
      fs.mkdirSync(path.dirname(path.join(out, file)), { recursive: true });
      fs.writeFileSync(path.join(out, file), bytes);
    }
  }
  // A returning visitor must load the same version of every module, including imports.
  const version = hash.digest('hex').slice(0, 12);
  const folder = 'js-' + version;
  fs.mkdirSync(path.join(out, folder));
  for (const [name, js] of modules) fs.writeFileSync(path.join(out, folder, name), js);
  const index = fs.readFileSync(path.join(web, 'index.html'), 'utf8')
    .replace('<html ', '<html data-preview ')
    .replaceAll('.css"', '.css?v=' + version + '"')
    .replace('src="js/app.js"', 'src="' + folder + '/app.js"');
  if (!modules.has('app.js') || !index.includes('data-preview') || !index.includes(folder)) throw new Error('Missing preview entry point');
  fs.writeFileSync(path.join(out, 'index.html'), index);
  fs.writeFileSync(path.join(out, '.nojekyll'), '');
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const out = process.argv[2];
  if (!out) throw new Error('Provide a new output directory for the public preview');
  buildPreview(out);
}
