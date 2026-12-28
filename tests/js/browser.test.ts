// The site itself, in headless Chrome: every page and chapter step is opened, driven a little (clicks, drags,
// keys, typing), and must load with no uncaught error and nothing logged as an error. It runs on the made-up
// data of tests/contract/showcase.ts (the contract fixtures plus what each chapter needs to show everything),
// served with Range support like the real host, by the local server's handler (tools/serve.ts).
//
// Chrome is driven through its DevTools protocol with Node's own WebSocket, so there is no browser-automation
// dependency. Chrome's coverage of web/js/*.js is written where c8 collects coverage (NODE_V8_COVERAGE) and
// mapped back to web/src/*.ts through the compiler's source maps, so these runs count toward the floor.
//
// Needs: Google Chrome or Chromium (set CHROME to its path if it is not found), the release binary of
// rust/ and the built web/js (scripts/check does both first).
import { test as register, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn, type ChildProcess } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { checkFiles, walk } from './data-files.ts';
import { forks, species } from '../../web/src/tree-model.ts';
import { handler } from '../../tools/serve.ts';
import { build } from '../../tools/site.ts';
import { buildShowcase } from '../contract/showcase.ts';

// Each runner owns a separate Chrome profile and showcase. Assign new tests automatically.
const shard = process.env['BROWSER_SHARD'] ?? '1/1';
const [part = 0, total = 0] = shard.split('/').map(Number);
if (!/^\d+\/\d+$/.test(shard) || part < 1 || part > total || !Number.isSafeInteger(total)) throw new Error('Expected BROWSER_SHARD=i/n with 1 <= i <= n');
// Three tests take most of the time (about 170, 115 and 100 s in CI, against about 60 s for all the others), so each
// gets a runner of its own and the rest are dealt round the runners in turn. A renamed slow test only loses its own
// runner: it is still run, by the round, just less evenly.
const SLOW = [
  'a cell to explore: clicked, zoomed, slid, and every kind of part visited close up',
  'every step of Inside a cell, turned, zoomed and played',
  'every step of Compare two, turned and clicked, and the pair the other way round',
];
let index = 0;
/** The runner (0-based) that runs a test: a slow one its own, any other the next in turn. */
function runnerFor(name: string, count: number, slow: readonly string[] = SLOW): number {
  const own = slow.indexOf(name);
  return own >= 0 ? own % count : (index++ + slow.length) % count;
}
function test(name: string, body: () => void | Promise<void>): void {
  if (runnerFor(name, total) === part - 1) void register(name, body);
}

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const WEB = path.join(ROOT, 'web');
let dir = '', data = '', base = '', server: http.Server | null = null, chrome: ChildProcess | null = null;
let page: Cdp;
const problems: string[] = [];
const previewArtRequests: string[] = [];

// ---------- the smallest DevTools-protocol client that does the job ----------
interface Message { id?: number; method?: string; params?: Record<string, unknown>; result?: Record<string, unknown>; error?: { message: string } }
class Cdp {
  private next = 1;
  private waiting = new Map<number, { ok: (v: Record<string, unknown>) => void; fail: (e: Error) => void }>();
  private readonly ws: WebSocket;
  private readonly onEvent: (m: Message) => void;
  private constructor(ws: WebSocket, onEvent: (m: Message) => void) {
    this.ws = ws; this.onEvent = onEvent;
    ws.addEventListener('message', (e: MessageEvent<string>) => {
      const msg = JSON.parse(e.data) as Message;
      if (msg.id === undefined) { this.onEvent(msg); return; }
      const w = this.waiting.get(msg.id);
      this.waiting.delete(msg.id);
      if (msg.error) w?.fail(new Error(msg.error.message)); else w?.ok(msg.result ?? {});
    });
  }
  static open(url: string, onEvent: (m: Message) => void): Promise<Cdp> {
    const ws = new WebSocket(url);
    return new Promise((ok, fail) => { ws.addEventListener('open', () => { ok(new Cdp(ws, onEvent)); }); ws.addEventListener('error', () => { fail(new Error(`cannot connect to ${url}`)); }); });
  }
  send(method: string, params: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
    const id = this.next++;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((ok, fail) => this.waiting.set(id, { ok, fail }));
  }
  /** Evaluates an expression in the page and returns its value (awaiting promises). */
  async run(expression: string): Promise<unknown> {
    const r = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r['exceptionDetails'] !== undefined) throw new Error(`in page: ${JSON.stringify(r['exceptionDetails'])}`);
    return (r['result'] as { value?: unknown } | undefined)?.value;
  }
  close(): void { this.ws.close(); }
}

function findChrome(): string {
  const candidates = [process.env['CHROME'], '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
  const found = candidates.find((c) => c !== undefined && c !== '' && fs.existsSync(c));
  assert.ok(found !== undefined, 'Chrome not found: set CHROME to the path of Google Chrome or Chromium');
  return found;
}

function describe(m: Message): string | null {
  const p = m.params ?? {};
  if (m.method === 'Runtime.exceptionThrown') return `uncaught: ${JSON.stringify((p['exceptionDetails'] as { exception?: { description?: string } } | undefined)?.exception?.description ?? p)}`;
  if (m.method === 'Runtime.consoleAPICalled' && (p['type'] === 'error' || p['type'] === 'warning')) return `console.${p['type']}: ${JSON.stringify((p['args'] as { value?: unknown; description?: string }[]).map((a) => a.value ?? a.description))}`;
  // Network errors are not counted: the site looks for optional files (an archaic individual's gene, say)
  // and copes when they are missing. What it cannot read properly, it reports with console.warn or .error.
  return null;
}

before(async () => {
  assert.ok(fs.existsSync(path.join(WEB, 'js', 'app.js')), 'web/js is not built: npx tsc -p tsconfig.json');
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'evo-browser-'));
  buildShowcase(dir);
  data = path.join(dir, 'build', 'v0');
  const full = handler(WEB, data);
  const preview = handler(path.join(dir, 'preview'), path.join(dir, 'no-data'));
  server = http.createServer((req, res) => {
    const url = req.url ?? '/';
    if (url === '/telemetry') {
      // Exercise the browser's real POST headers against the same constraints as Pages.
      const valid = req.method === 'POST' && req.headers.origin === base && req.headers.referer === undefined &&
        req.headers.cookie === undefined && req.headers['content-type'] === 'application/json' &&
        Number(req.headers['content-length']) > 0 && Number(req.headers['content-length']) <= 2048;
      req.resume();
      res.writeHead(valid ? 204 : 403).end();
      return;
    }
    if (!url.startsWith('/preview/')) { full(req, res); return; }
    // Simulate one interrupted illustration load. A persistent network block
    // would deny the recovery request as well.
    if (url.startsWith('/preview/js/abcdef123456/cell.svg')) {
      previewArtRequests.push(url);
      if (previewArtRequests.length === 1) {
        res.writeHead(503, { 'Cache-Control': 'no-store' }).end();
        return;
      }
    }
    req.url = url.slice('/preview'.length);
    preview(req, res);
  });
  await new Promise<void>((ok) => server?.listen(0, '127.0.0.1', ok));
  const addr = server.address();
  assert.ok(addr !== null && typeof addr === 'object');
  base = `http://127.0.0.1:${String(addr.port)}`;

  chrome = spawn(findChrome(), ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${path.join(dir, 'profile')}`,
    '--no-first-run', '--no-default-browser-check', '--enable-unsafe-swiftshader', '--use-angle=swiftshader',
    '--window-size=1200,900', '--overscroll-history-navigation=0', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const browserWs = await new Promise<string>((ok, fail) => {
    let err = '';
    chrome?.stderr?.on('data', (b: Buffer) => { err += b.toString(); const m = /DevTools listening on (ws:\S+)/.exec(err); if (m?.[1] !== undefined) ok(m[1]); });
    chrome?.on('exit', () => { fail(new Error(`Chrome exited: ${err}`)); });
  });
  const list = await (await fetch(`http://${new URL(browserWs).host}/json/list`)).json() as { type: string; webSocketDebuggerUrl: string }[];
  const target = list.find((t) => t.type === 'page');
  assert.ok(target);
  page = await Cdp.open(target.webSocketDebuggerUrl, (m) => { const d = describe(m); if (d !== null) problems.push(d); });
  for (const domain of ['Page', 'Runtime', 'Profiler']) await page.send(`${domain}.enable`);
  await page.send('Profiler.startPreciseCoverage', { callCount: true, detailed: true });
  await page.send('Page.navigate', { url: `${base}/#/` });
  await ready();
});

// Chrome drops the previous document's counters on a reload or full navigation.
// Save each document separately so c8 merges all of them, including the public build.
let snapshotNumber = 0;
async function snapshot(): Promise<void> {
  const cov = await page.send('Profiler.takePreciseCoverage');
  const out = process.env['BROWSER_COVERAGE_DIR'] ?? process.env['NODE_V8_COVERAGE'];
  if (out === undefined || out === '') return;
  fs.mkdirSync(out, { recursive: true });
  const result = (cov['result'] as { url: string }[])
    .filter((s) => s.url.startsWith(`${base}/js/`) || s.url.startsWith(`${base}/preview/js/`))
    .map((s) => ({ ...s, url: pathToFileURL(path.join(WEB, 'js', path.basename(new URL(s.url).pathname))).href }));
  assert.ok(result.length > 0, 'Chrome returned no coverage for the app');
  fs.writeFileSync(path.join(out, `coverage-browser-${String(part)}-${String(process.pid)}-${String(++snapshotNumber)}.json`), JSON.stringify({ result }));
}

after(async () => {
  try {
    await snapshot();
  } finally {
    page.close();
    const exited = new Promise((ok) => chrome?.once('exit', ok));
    chrome?.kill();
    await exited;   // Chrome writes to its profile until it has gone
    server?.close();
    if (dir) fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  }
});

const sleep = (ms: number): Promise<void> => new Promise((ok) => setTimeout(ok, ms));
/** Waits until the page has finished loading its view, then lets a few frames draw. */
async function ready(): Promise<void> {
  for (let i = 0; i < 200; i++) {
    const done = await page.run(`(() => { const v = document.getElementById('view'); return document.readyState === 'complete' && v !== null && !v.classList.contains('loading') && v.childElementCount > 0; })()`).catch(() => false);
    if (done === true) break;
    await sleep(25);
  }
  await page.run('new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(ok, 150))))');
}
async function go(hash: string): Promise<void> {
  await page.run(`location.hash = ${JSON.stringify(hash)}`);
  await ready();
}
/** Takes the problems reported so far, so each test fails only for its own. */
function take(): string[] { return problems.splice(0); }

// ---------- input ----------
test('who had an X and a Y: a phone visitor picks people and compares their X and their Y', async () => {
  const click = async (selector: string, label: RegExp): Promise<void> => {
    assert.equal(await page.run(`(() => { const b = [...document.querySelectorAll(${JSON.stringify(selector)})].find((x) => ${String(label)}.test(x.textContent)); b?.click(); return Boolean(b); })()`), true, `no ${String(label)}`);
  };
  await page.send('Network.enable');
  // The made-up genome store has a file of its own; without it the page shows the one the public site ships.
  await page.send('Network.setBlockedURLs', { urls: ['*data/sex-chromosomes.json*'] });
  await page.send('Emulation.setDeviceMetricsOverride', { width: 320, height: 720, deviceScaleFactor: 1, mobile: true });
  try {
    await go('#/humans');
    await click('.atlas-tabs button', /^X and Y$/);
    await waitForElement('.sex-row');
    assert.equal(await page.run('document.documentElement.scrollWidth <= innerWidth'), true);
    assert.ok(await shows(/His Y is closer to ours than to a Denisovan’s/));
    assert.equal(await page.run('document.querySelectorAll(".sex-group button").length'), 10);
    assert.doesNotMatch(String(await page.run('document.querySelector(".sex-view").textContent')), /Denisova 25/);
    await click('.sex-group button', /^Altai/);
    assert.ok(await shows(/She had no Y/));
    assert.equal(await page.run('document.querySelectorAll(".sex-row").length'), 0);
    await click('.sex-view .orbit-tools button', /X$/);
    assert.ok(await shows(/Her X is closer to a Denisovan’s than to ours/));
    assert.ok(await shows(/How we know she was a woman/));
    assert.match(String(await page.run('location.hash')), /view=xy.*person=altai.*chr=X/);
    assert.equal(await page.run('[...document.querySelectorAll(".sex-row i")].every((b) => b.getBoundingClientRect().width > 0)'), true);
    assert.equal(await page.run('document.documentElement.scrollWidth <= innerWidth'), true);
    await go('#/humans?view=xy&person=denisova8&chr=Y');
    await waitForElement('.sex-row');
    assert.match(String(await page.run('document.querySelector(".sex-group button[aria-pressed=true]").textContent')), /^Denisova 8/);
    assert.deepEqual(take(), []);
    await page.send('Network.setBlockedURLs', { urls: ['*sex-chromosomes.json*'] });
    await go('#/humans?view=xy&person=altai');
    assert.ok(await shows(/could not be loaded/));
  } finally {
    take();
    await page.send('Network.setBlockedURLs', { urls: [] });
    await page.send('Emulation.clearDeviceMetricsOverride');
  }
});
test('human family fits a phone and explains missing genome counts', async () => {
  await page.send('Network.enable');
  await page.send('Network.setBlockedURLs', { urls: ['*three/genome.json*'] });
  await page.send('Emulation.setDeviceMetricsOverride', { width: 375, height: 800, deviceScaleFactor: 1, mobile: true });
  try {
    await go('#/humans');
    assert.ok(await shows(/genome counts are unavailable/));
    assert.equal(await page.run('document.documentElement.scrollWidth <= innerWidth'), true);
    assert.deepEqual(take(), []);
  } finally {
    await page.send('Network.setBlockedURLs', { urls: [] });
    await page.send('Emulation.clearDeviceMetricsOverride');
  }
});

test('human family follows gene flow into real DNA and back on a small phone', async () => {
  await page.send('Emulation.setDeviceMetricsOverride', { width: 320, height: 760, deviceScaleFactor: 1, mobile: true });
  try {
    await go('#/humans?age=45000');
    assert.ok(await shows(/About 47,000 years ago/));
    await page.run('document.querySelector(".atlas-night input").focus()');
    await key('ArrowLeft');
    assert.equal(await page.run('getComputedStyle(document.querySelector(".atlas-flow")).visibility'), 'hidden');
    await key('ArrowRight');
    await page.run('document.querySelector(".atlas-scale button:last-child").click()');
    assert.ok(await shows(/1–2% Neandertal DNA/));
    assert.equal(await page.run('getComputedStyle(document.querySelector(".atlas-flow")).visibility'), 'visible');
    await page.run('document.querySelector(".trace-open").click()');
    await ready();
    assert.ok(await shows(/56,211 DNA letters/));
    assert.ok(await shows(/A on 358 of 5,008/));
    assert.equal(await page.run('document.querySelectorAll(".trace-grid button").length'), 10);
    await page.run('document.querySelectorAll(".trace-grid button")[7].focus()');
    await key('Enter');
    assert.ok(await shows(/352 of 5,008/));
    assert.ok(await shows(/histidine/));
    assert.match(String(await page.run('location.hash')), /trace=rs1042839/);
    await page.run('document.querySelector(".trace-sources summary").click()');
    assert.ok(await shows(/28 variants/));
    await page.run('document.querySelector(".trace button.trace-open").click()');
    assert.equal(await page.run('document.activeElement.tagName'), 'H2');
    assert.equal(await page.run('document.querySelectorAll(".evidence-row b").length'), 3);
    await page.run('document.querySelector(".evidence-reveal").click()');
    assert.equal(await page.run('document.querySelectorAll(".evidence-row b").length'), 30);
    assert.ok(await shows(/another 34 match/));
    await page.run('document.querySelector(".evidence-next").click()');
    assert.equal(await page.run('document.querySelectorAll(".evidence-dots .gold").length'), 2);
    await page.run('document.querySelector(".evidence-rates button:last-child").click()');
    assert.ok(await shows(/21 in 100/));
    assert.equal(await page.run('document.querySelectorAll(".evidence-dots .gold").length'), 21);
    await page.run('document.querySelector(".evidence-next").click()');
    assert.equal(await page.run('document.querySelectorAll(".evidence-fossil i").length'), 7);
    await page.run('document.querySelectorAll(".evidence-fossil button")[3].click()');
    assert.ok(await shows(/27.7 and 26.0 million/));
    await page.run('document.querySelector(".evidence-steps button").click()');
    assert.equal(await page.run('document.querySelector(".evidence-reveal").getAttribute("aria-expanded")'), 'true');
    assert.equal(await page.run('document.documentElement.scrollWidth <= innerWidth'), true);
    await page.run('document.querySelector(".trace-back").click()');
    await ready();
    assert.ok(await shows(/When our branches met again/));
    await go('#/humans?trace=invalid');
    assert.match(String(await page.run('location.hash')), /trace=rs1042838/);
    await page.run('document.querySelectorAll(".human-pairs a")[1].click()');
    await ready();
    assert.doesNotMatch(String(await page.run('location.hash')), /trace=/);
    assert.equal(await page.run('document.querySelector(".trace")'), null);
    assert.deepEqual(take(), []);
  } finally { await page.send('Emulation.clearDeviceMetricsOverride'); }
});

test('human family switches pairs and opens the matching gene comparison', async () => {
  await go('#/humans?pair=unknown');
  for (const [i, pair] of ['human&b=neandertal', 'human&b=denisovan', 'neandertal&b=denisovan'].entries()) {
    await page.run(`document.querySelectorAll('.human-pairs a')[${String(i)}].click()`);
    await ready();
    assert.ok(await shows(/comparable positions/));
    assert.equal(await page.run('document.querySelectorAll(".human-rate").length'), 2);
    assert.equal(await page.run(`document.querySelector('.human-links a[href^="#/relatives?step="]')?.hash`), '#/relatives?step=' + (i === 2 ? '4' : '3'));
    assert.equal(await page.run('document.querySelector(".human-links a").hash'), '#/compare?step=3&a=' + pair);
  }
  assert.ok(await shows(/Denny/));
  await page.run('history.back()');
  await ready();
  assert.ok(await shows(/Papua New Guinea/));
  await page.run('document.querySelector(".human-links a").click()');
  await ready();
  assert.ok(await shows(/protein-coding genes compared/));
  assert.deepEqual(take(), []);
});

test('human family local scans share one camera and ruler without external access', async () => {
  await page.send('Network.enable');
  await page.send('Network.setBlockedURLs', { urls: ['https://*'] });
  await page.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  try {
    for (const pair of ['living_neandertal', 'living_denisovan', 'neandertal_denisovan']) {
      await go('#/humans?view=anatomy&pair=' + pair);
      assert.ok(await shows(/Linked rotation/));
      const recorded = pair.endsWith('denisovan');
      assert.equal(await page.run('document.querySelectorAll(".cast-box canvas").length'), recorded ? 1 : 2);
      assert.equal(await page.run('document.querySelectorAll("iframe").length'), 0);
      const ratio = 'document.querySelector(".cast-ruler").getBoundingClientRect().width / document.querySelector(".cast-box").getBoundingClientRect().width';
      assert.ok(Math.abs(Number(await page.run(ratio)) - 50/270) < 0.001);
      await page.run('document.querySelectorAll(".cast-stage .orbit-tools button")[2].click()');
      await ready();
      assert.equal(await page.run('document.querySelector(".cast-slide output").textContent'), '90°');
      const point = await page.run(`(() => {
        const pin = document.querySelector('.cast-item:first-child [data-point=jaw]');
        pin.scrollIntoView({block:'center', behavior:'instant'});
        const r = pin.getBoundingClientRect();
        return {x:r.x+r.width/2, y:r.y+r.height/2};
      })()`);
      await page.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
      await page.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await ready();
      assert.equal(await page.run('document.querySelector(".feature-note h2").textContent'), 'Upper jaw');
      assert.equal(await page.run('document.querySelectorAll(".feature-note dd").length'), 3);
      assert.equal(await page.run('document.querySelectorAll(".feature-pin[data-point=jaw][aria-pressed=true]:not([hidden])").length'), 2);
      assert.match(String(await page.run('location.hash')), /feature=jaw/);
      await page.run('document.querySelector(".feature-toggle").click()');
      assert.equal(await page.run('document.querySelectorAll(".feature-pin:not([hidden])").length'), 0);
      await page.run('document.querySelector(".feature-choices button:last-child").click()');
      assert.equal(await page.run('document.querySelector(".cast-slide output").textContent'), '108°');
      assert.equal(await page.run('document.querySelectorAll(".feature-pin[data-point=rear]:not([hidden])").length'), 2);
      assert.equal(await page.run('document.querySelectorAll(".feature-pin[data-point=brow]:not([hidden])").length'), 0);
      await page.run('document.querySelectorAll(".feature-choices button")[1].click()');
      if (recorded) {
        assert.match(String(await page.run('document.querySelector(".cast-box video").src')), /127\.0\.0\.1.*fossils\/harbin\.mp4/);
        assert.ok(Math.abs(Number(await page.run('document.querySelector(".cast-box video").currentTime')) - 50.25/7) < .02);
      }
      await page.run('document.querySelectorAll(".cast-stage .orbit-tools button")[4].click()');
      assert.ok(Math.abs(Number(await page.run(ratio)) - 50/180) < 0.001);
      await page.run('document.querySelector(".cast-slide input").focus()');
      await key('ArrowLeft');
      assert.equal(await page.run('document.querySelector(".cast-slide input").value'), recorded ? '86.4' : '89');
      assert.equal(await page.run('document.documentElement.scrollWidth <= innerWidth'), true);
      assert.deepEqual(take(), []);
    }
  } finally {
    await page.send('Network.setBlockedURLs', { urls: [] });
    await page.send('Emulation.clearDeviceMetricsOverride');
  }
});

test('human family timeline, fossil pins and anatomy keep the selected pair', async () => {
  await page.send('Emulation.setDeviceMetricsOverride', { width: 360, height: 800, deviceScaleFactor: 1, mobile: true });
  try {
    await go('#/humans?pair=neandertal_denisovan&age=450000');
    assert.ok(await shows(/Two sister lineages/));
    await page.run('document.querySelector(".atlas-night input").focus()');
    await key('ArrowRight');
    assert.ok(await shows(/A toe bone/));
    await page.run('document.querySelectorAll(".atlas-pin")[3].click()');
    assert.equal(await page.run('document.querySelector(".atlas-caption a").hash'), '#/relatives?step=4');
    await page.run('document.querySelectorAll(".atlas-tabs button")[1].click()');
    await page.run('document.querySelector(".atlas-map [title=Xiahe]").click()');
    assert.ok(await shows(/Tibetan Plateau/));
    await page.run('document.querySelectorAll(".human-pairs a")[1].click()');
    await ready();
    assert.ok(await shows(/Tibetan Plateau/));
    assert.equal(await page.run('document.documentElement.scrollWidth <= innerWidth'), true);
    await page.run('document.querySelectorAll(".atlas-tabs button")[2].click()');
    assert.ok(await shows(/Mladeč 1/));
    assert.ok(await shows(/Harbin/));
    assert.equal(await page.run('document.querySelectorAll(".scan-card iframe, .scan-card video").length'), 0);
    await page.send('Network.setBlockedURLs', { urls: ['*sketchfab.com/*', '*pmc-oa-opendata.s3.amazonaws.com/*'] });
    try {
      await page.run('document.querySelector(".scan-load").click()');
      assert.match(String(await page.run('document.querySelector(".scan-card iframe").src')), /509f150ada6d4e92962bba97d50fffe7/);
      assert.match(String(await page.run('document.querySelector(".scan-card video").src')), /mmc2\.mp4/);
      await page.run('document.querySelectorAll(".scan-axis button")[1].click()');
      assert.match(String(await page.run('document.querySelector(".scan-card video").src')), /mmc3\.mp4/);
      await page.run('document.querySelector(".scan-load").click()');
      assert.equal(await page.run('document.querySelectorAll(".scan-card iframe, .scan-card video").length'), 0);
    } finally {
      await page.send('Network.setBlockedURLs', { urls: [] });
    }
    await page.run('document.querySelectorAll(".anatomy-switch button")[1].click()');
    await page.run('Promise.all([...document.querySelectorAll(".portraits img")].map(i => i.decode()))');
    assert.equal(await page.run('document.querySelectorAll(".portraits img").length'), 2);
    await page.run('document.querySelectorAll(".anatomy-switch button")[2].click()');
    assert.ok(await shows(/Large molars/));
    await ready();
    assert.equal(await page.run('Array.from(document.querySelectorAll(".atlas-bones img")).every(i => i.naturalWidth > 0)'), true);
    await page.run('document.querySelectorAll(".atlas-tabs button")[3].click()');
    await ready();
    assert.ok(await shows(/Across Eurasia/));
    const globe = 'document.querySelector(".globe canvas")';
    const initial = await page.run(globe + '.toDataURL().slice(-1800)');
    await page.run(globe + '.focus()');
    await key('ArrowRight');
    await ready();
    assert.notEqual(await page.run(globe + '.toDataURL().slice(-1800)'), initial);
    await page.run('document.querySelector(".globe button").click()');
    await page.run('document.querySelector(".globe input").focus()');
    await key('ArrowLeft');
    assert.ok(await shows(/Separate journeys/));
    assert.equal(await page.run('document.documentElement.scrollWidth <= innerWidth'), true);
    await page.run('document.querySelector(".atlas-tabs button").click()');
    assert.ok(await shows(/90,000 years ago/));
    await page.run('document.querySelector("#atlas-menu").click()');
    assert.equal(await page.run('document.querySelector("#chapters").offsetHeight > 0'), true);
    assert.deepEqual(take(), []);
  } finally {
    await page.send('Emulation.clearDeviceMetricsOverride');
  }
});

test('human family follows a trait from ancient samples to a protein offline', async () => {
  await page.send('Network.enable');
  await page.send('Network.setBlockedURLs', { urls: ['https://*'] });
  await page.send('Emulation.setDeviceMetricsOverride', { width: 360, height: 820, deviceScaleFactor: 2, mobile: true });
  const click = async (selector: string): Promise<void> => {
    await page.run(`document.querySelector("${selector}").click()`);
  };
  try {
    await go('#/humans?view=genes&pair=neandertal_denisovan');
    assert.deepEqual(await page.run('Array.from(document.querySelectorAll(".trait-sample b"), n=>n.textContent)'), ['G · G','T · T']);
    await click('.trait-next');
    await click('.trait-cell button');
    await click('.letter-pair button:last-child');
    assert.ok(await shows(/G → CTG → leucine/));
    assert.equal(await page.run('document.querySelector(".dna-window mark").textContent'), 'G');
    await click('.trait-next');
    assert.ok(await shows(/Zoom to site/));
    const snapshots = 'Array.from(document.querySelectorAll(".ancient-pair canvas"), c=>c.toDataURL())';
    const beforeTurn = await page.run(snapshots) as string[];
    assert.equal(beforeTurn.length, 2);
    await click('.protein-stage button:first-child');
    const afterTurn = await page.run(snapshots) as string[];
    for (const i of [0,1]) assert.ok(beforeTurn[i] !== afterTurn[i]);
    await click('.protein-stage button:nth-child(2)');
    assert.ok(await shows(/Full view/));
    assert.ok(await shows(/sulfur atom/));
    await click('.ancient-sites button:first-child');
    assert.ok(await shows(/Sequence only/));
    assert.equal(await page.run('document.querySelector(".protein-stage button:nth-child(2)").disabled'),true);
    await page.run(`(() => { const s=document.querySelector('.trait-view select'); s.value='MC1R'; s.dispatchEvent(new Event('change')); })()`);
    assert.ok(await shows(/1 difference across 317/));
    assert.equal(await page.run('document.documentElement.scrollWidth <= innerWidth'), true);
    await go('#/humans?view=genes&pair=neandertal_denisovan&gene=SCN9A&base=G&level=protein');
    await click('.human-pairs a');
    await ready();
    assert.ok(await shows(/943 of 1988 · leucine/));
    await click('.letter-pair button:first-child');
    assert.ok(await shows(/943 of 1988 · methionine/));
    assert.ok(await shows(/3.3% G/));
    assert.equal(await page.run('document.documentElement.scrollWidth <= innerWidth'), true);
    for (const gene of ['HERC2','LCT','TAS2R38','MC1R','SLC24A5','SLC45A2']) {
      await page.run(`(() => { const s = document.querySelector('.trait-view select'); s.value='${gene}'; s.dispatchEvent(new Event('change')); })()`);
      await click('.trait-levels button:nth-child(3)');
      if (gene==='HERC2'||gene==='LCT') assert.equal(await page.run('document.querySelector(".letter-pair code")'),null);
      await click('.trait-next');
      assert.ok(await shows(/Human reference sequence/));
      assert.equal(await page.run('document.documentElement.scrollWidth <= innerWidth'), true);
    }
    assert.deepEqual(take(), []);
  } finally {
    await page.send('Network.setBlockedURLs', { urls: [] });
    await page.send('Emulation.clearDeviceMetricsOverride');
  }
});

// Keys and typing go through Chrome's own input pipeline. Pointer, wheel and key events on the 3D canvases are
// dispatched in the page instead: Chrome holds real input until it can draw a frame, and its software GPU cannot
// keep up with the animated scenes in a headless test. The app's handlers run the same either way.
async function key(k: string): Promise<void> {
  const code: Record<string, number> = { Enter: 13, Escape: 27, ArrowRight: 39, ArrowLeft: 37 };
  // Native button and link activation also needs the character generated by Enter.
  for (const type of ['keyDown', 'keyUp']) await page.send('Input.dispatchKeyEvent', {
    type, key: k, windowsVirtualKeyCode: code[k] ?? 0, text: type === 'keyDown' && k === 'Enter' ? '\r' : '',
  });
}
/** Every canvas in the view: hover, drag across it, scroll, ctrl-scroll, click along its middle, double-click, and the keys. */
const POKE = `(async () => {
  const frame = () => new Promise((ok) => requestAnimationFrame(() => ok()));
  for (const c of document.querySelectorAll('#view canvas')) {
    if (!c.isConnected) continue;
    c.scrollIntoView({ block: 'center' });
    const r = c.getBoundingClientRect();
    if (r.width < 20 || r.height < 20) continue;
    const at = (f, g) => ({ clientX: r.left + r.width * f, clientY: r.top + r.height * g, bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, pointerType: 'mouse' });
    const send = (type, init) => c.dispatchEvent(type.startsWith('pointer') ? new PointerEvent(type, init) : type === 'wheel' ? new WheelEvent(type, init) : new MouseEvent(type, init));
    send('pointermove', at(0.5, 0.5));
    send('pointerdown', { ...at(0.5, 0.5), buttons: 1 });
    for (let k = 1; k <= 4; k++) send('pointermove', { ...at(0.5 + k * 0.02, 0.5 + k * 0.01), buttons: 1 });
    send('pointerup', at(0.58, 0.54));
    await frame();
    for (const [dx, dy, ctrlKey] of [[0, 120, false], [0, -240, false], [80, 0, false], [0, 60, false], [0, -50, true]]) send('wheel', { ...at(0.5, 0.5), deltaX: dx, deltaY: dy, ctrlKey });
    await frame();
    for (const f of [0.1, 0.3, 0.5, 0.7, 0.9]) for (const g of [0.35, 0.5, 0.65]) { send('pointerdown', { ...at(f, g), buttons: 1 }); send('pointerup', at(f, g)); }
    send('pointercancel', at(0.5, 0.5));
    send('dblclick', at(0.5, 0.5));
    for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', '+', '=', '-', 'x']) c.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    // a pinch: two fingers spread then close. A made-up second pointer cannot really be captured, so capture is a no-op here.
    c.setPointerCapture = () => undefined;
    send('pointerdown', { ...at(0.45, 0.5), buttons: 1 }); send('pointerdown', { ...at(0.55, 0.5), pointerId: 2, pointerType: 'touch', buttons: 1 });
    send('pointermove', { ...at(0.7, 0.5), pointerId: 2, pointerType: 'touch', buttons: 1 }); send('pointermove', { ...at(0.3, 0.5), pointerId: 2, pointerType: 'touch', buttons: 1 });
    send('pointerup', { ...at(0.3, 0.5), pointerId: 2, pointerType: 'touch' }); send('pointerup', at(0.45, 0.5));
    delete c.setPointerCapture;
    await frame();
  }
})()`;
/** Waits (up to two seconds) for text to appear in the view; true if it did. */
async function shows(re: RegExp): Promise<boolean> {
  for (let i = 0; i < 80; i++) {
    if (re.test(String(await page.run(`document.getElementById('view').textContent`)))) return true;
    await sleep(25);
  }
  return false;
}
async function poke(): Promise<void> {
  await page.run(POKE);
  await ready();
}
/** Clicks every button in the view, one at a time (a click may change what is shown). The step navigation (the rail,
 * Next and Back) is left out: every step is visited directly anyway. */
const BUTTONS = `#view button:not(.mark):not(.go):not([title^="Back to"])`;
async function pressButtons(): Promise<void> {
  for (let i = 0; i < 40; i++) {
    const more = await page.run(`(() => { const b = [...document.querySelectorAll(${JSON.stringify(BUTTONS)})][${String(i)}]; if (!b) return false; b.click(); return true; })()`);
    if (more !== true) break;
    await ready();
  }
}

test('the showcase data has the shapes the site expects', () => {
  checkFiles(data, walk(data));
});

test('the home page and the list of genomes', async () => {
  await go('#/');
  assert.match(String(await page.run('document.querySelector("h1")?.textContent')), /\w/);
  // Every chapter ends by saying what it does not show, and the list follows the chapter.
  const limits = async (): Promise<string[]> =>
    await page.run('[...document.querySelectorAll("#limits li")].map(li => li.textContent)') as string[];
  const onHome = await limits();
  assert.ok(onHome.length >= 2 && onHome.some(line => line.includes('simulated')), JSON.stringify(onHome));
  assert.equal(await page.run('document.querySelector("#limits h2").textContent'), 'What this doesn’t show');
  assert.match(String(await page.run('document.querySelector(".library a[href$=MC1R]").textContent')), /Hair pigment/);
  await page.run('document.querySelector(".evidence a[href*=faces]").click()');
  await ready();
  assert.equal(await page.run('document.querySelectorAll(".portraits img").length'), 2);
  await page.run('document.querySelector(".wordmark").click()');
  await ready();
  await page.run('document.querySelector(".evidence a[href*=explore]").click()');
  await ready();
  assert.equal(await page.run('location.hash'), '#/cell?path=explore');
  await page.run('document.querySelector("#atlas-menu").click()');
  await page.run('document.querySelector("#chapters a[data-route=genomes]").click()');
  await ready();
  assert.equal(await page.run('document.querySelector("#chapters").offsetHeight'), 0);
  assert.ok(Number(await page.run('document.querySelectorAll(".organism").length')) >= 2);
  const onGenomes = await limits();
  assert.ok(onGenomes.length >= 2 && onGenomes.every(line => !onHome.includes(line)), JSON.stringify(onGenomes));
  assert.deepEqual(take(), []);
});

test('every page points at the sources, and the list is built from the site’s own data', async () => {
  await go('#/tree');
  // The footer of each chapter is the way in, so a reader never has to go looking.
  await page.run(`document.querySelector('#source a[href="#/sources"]').click()`);
  await ready();
  assert.equal(await page.run('location.hash'), '#/sources');
  assert.equal(await page.run('document.querySelector("h1").textContent'), 'Where this comes from');
  // Each dated fork is listed with the study behind it, read from the tree's own data.
  assert.equal(await page.run('document.querySelectorAll("#dates tbody tr").length'), forks.length);
  assert.equal(await page.run('document.querySelectorAll("#dates tbody tr td:last-child a[href^=http]").length'), forks.length);
  // The references come from the same two files the chapters read.
  await waitForElement('#genomes tbody tr');
  assert.equal(await page.run('document.querySelectorAll("#genomes tbody tr").length'), species.length);
  // The page states its own limits, and does not link to itself.
  assert.ok(Number(await page.run('document.querySelectorAll("#limits li").length')) >= 2);
  assert.equal(await page.run(`document.querySelectorAll('#source a[href="#/sources"]').length`), 0);
  // Jumping to a section scrolls rather than leaving the page.
  await page.run('[...document.querySelectorAll(".src-jump button")].at(-1).click()');
  assert.equal(await page.run('location.hash'), '#/sources');
  // Two wide tables on a phone: neither may push the page sideways.
  await page.send('Emulation.setDeviceMetricsOverride', { width: 360, height: 780, deviceScaleFactor: 1, mobile: true });
  try {
    await go('#/sources');
    await waitForElement('#genomes tbody tr');
    assert.equal(await page.run('document.documentElement.scrollWidth <= innerWidth'), true);
  } finally {
    await page.send('Emulation.clearDeviceMetricsOverride');
  }
  assert.deepEqual(take(), []);
});

async function waitForElement(selector: string, timeoutMs = 4000): Promise<void> {
  const deadline = performance.now() + timeoutMs;
  while (performance.now() < deadline) {
    if (await page.run(`document.querySelector(${JSON.stringify(selector)}) !== null`) === true) return;
    await sleep(25);
  }
  assert.fail('Missing element ' + selector);
}

test('the molecular clock keeps the same differences when rewound and changing the assumed rate', async () => {
  await page.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  try {
    await go('#/');
    const slider = 'document.querySelector(".clock-scrub input")';
    const setTime = (t: number): Promise<unknown> => page.run(`(() => {
      const el = ${slider}; el.value = ${String(t)}; el.dispatchEvent(new Event('input')); el.dispatchEvent(new Event('change'));
    })()`);
    assert.equal(await page.run('document.querySelectorAll(".skull-layer").length'), 0);
    assert.equal(await page.run('document.querySelector("a.clock-next").offsetHeight'), 0);
    const image = 'document.querySelector(".clock-figure canvas").toDataURL()';
    const first = await page.run(image);
    assert.ok(await shows(/6 differences in 1 million/));
    await page.run('document.querySelector(".clock-inspect").click()');
    assert.ok(await shows(/Letter .* changed from/));
    await setTime(0);
    assert.notEqual(await page.run(image), first);
    assert.ok(await shows(/0 differences in 1 million/));
    await page.run('document.querySelector(".clock-next").click()');
    assert.ok(await shows(/No differences yet/));
    await page.run('document.querySelector(".clock-steps button").click()');
    await page.run('document.querySelector(".clock-play").click()');
    await ready();
    await page.run('document.querySelector(".clock-play").click()');
    assert.ok(Number(await page.run(slider + '.value')) > 0);
    await setTime(300);
    assert.equal(await page.run(image), first);
    await page.run('document.querySelector(".clock-next").click()');
    assert.ok(await shows(/About 300 generations/));
    assert.ok(await shows(/share an ancestor/));
    assert.ok(await shows(/called a molecular clock/));
    await page.run('document.querySelector(\'[data-interval="50"]\').click()');
    assert.ok(await shows(/About 150 generations/));
    assert.ok(await shows(/6 differences in 1 million/));
    await page.run('document.querySelector(".clock-next").click()');
    await page.run('document.querySelector(".clock-rerun").click()');
    assert.ok(await shows(/Last run had 6 differences. This run had 3 differences/));
    assert.equal(await page.run('document.documentElement.scrollWidth <= innerWidth'), true);
    await page.run('document.querySelector("a.clock-next").click()');
    await ready();
    assert.ok(await shows(/4 of 20 are A/));
    await page.run('document.querySelector(".drift-run").click()');
    assert.ok(await shows(/20 of 20 are A/));
    await page.run('document.querySelector(".drift-time input").value = 0; document.querySelector(".drift-time input").dispatchEvent(new Event("input"))');
    assert.ok(await shows(/100 of 200 are A/));
    assert.equal(await page.run('document.documentElement.scrollWidth <= innerWidth'), true);
    assert.deepEqual(take(), []);
  } finally { await page.send('Emulation.clearDeviceMetricsOverride'); }
});

test('the clock lesson labels examples if genome counts are missing', async () => {
  await go('#/');
  await page.send('Network.enable');
  await page.send('Network.setBlockedURLs', { urls: ['*data/*'] });
  try {
    await snapshot();
    await page.send('Page.reload', { ignoreCache: true });
    await ready();
    await go('#/change?step=5');
    await waitForElement('[data-clock-source=illustration]');
    assert.ok(await shows(/invented numbers/));
    assert.deepEqual(take(), []);
  } finally {
    await page.send('Network.setBlockedURLs', { urls: [] });
  }
});

test('the skull story turns both scans, reveals three clues and leads into the atlas', async () => {
  await page.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  try {
    await go('#/skulls?clue=invalid');
    await waitForElement('.skull-story[data-scans=ready]');
    assert.equal(await page.run('document.querySelectorAll(".skull-layer canvas").length'), 2);
    assert.equal(await page.run('document.querySelector("#chapters").offsetHeight'), 0);
    await page.run('document.querySelector("#atlas-menu").click()');
    assert.equal(await page.run('document.querySelector("#chapters").offsetHeight > 0'), true);
    await key('Escape');
    assert.equal(await page.run('document.activeElement.id'), 'atlas-menu');
    const slider = 'document.querySelector(".skull-turn input")';
    await page.run(slider + '.focus()');
    await key('ArrowRight');
    assert.equal(await page.run(slider + '.valueAsNumber'), 47);
    const point = await page.run(`(() => {
      const {left, top} = document.querySelector('.skull-pair').getBoundingClientRect();
      return { x: left + 60, y: top + 60 };
    })()`) as { x: number; y: number };
    await page.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
    await page.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: point.x + 50, y: point.y }] });
    await page.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await ready();
    assert.ok(Number(await page.run(slider + '.value')) > 47);
    for (const [i, reveal] of [/eyebrow/, /missing from this cast/, /occipital bun/].entries()) {
      if (i > 0) {
        await page.run('document.querySelector(".skull-next").click()');
        assert.equal(await page.run('location.hash'), '#/skulls?clue=' + String(i + 1));
        await waitForElement('.skull-pair:not(.in-profile)');
      }
      await page.run('document.querySelector(".skull-answers button").click()');
      assert.ok(await shows(reveal));
      // Headless Chrome renders both meshes in software. Wait for the actual end pose.
      await waitForElement('.skull-pair.in-profile', 15000);
      assert.equal(await page.run(slider + '.value'), '90');
      assert.equal(await page.run('document.documentElement.scrollWidth <= innerWidth'), true);
    }
    await page.run('document.querySelector(".skull-next").click()');
    await ready();
    assert.ok(await shows(/Linked rotation/));
    assert.equal(await page.run('scrollY'), 0);
    assert.deepEqual(take(), []);
  } finally {
    await page.send('Emulation.clearDeviceMetricsOverride');
  }
});

test('a missing 3D scan keeps both still views and the clues usable', async () => {
  await page.send('Network.enable');
  await page.send('Network.setBlockedURLs', { urls: ['*la-ferrassie.bin*', '*data/*', 'https://*'] });
  try {
    await go('#/?clue=3');
    await waitForElement('.skull-story[data-scans=static]');
    await page.run('Promise.all([...document.querySelectorAll(".skull-model img")].map(i => i.decode()))');
    assert.equal(await page.run('document.querySelectorAll(".skull-model img").length'), 2);
    assert.equal(await page.run('document.querySelector(".skull-turn").hidden'), true);
    await page.run('document.querySelector(".skull-answers button").click()');
    assert.ok(await shows(/occipital bun/));
    await page.run('document.querySelector(".skull-restart").click()');
    assert.equal(await page.run('location.hash'), '#/skulls?clue=1');
    assert.deepEqual(take(), []);
  } finally {
    await page.send('Network.setBlockedURLs', { urls: [] });
  }
});

test('a phone visitor follows a cave pin to Denny’s family and the evidence', async () => {
  await page.send('Emulation.setDeviceMetricsOverride', { width: 320, height: 690, deviceScaleFactor: 1, mobile: true });
  await page.send('Network.enable');
  await page.send('Network.setBlockedURLs', { urls: ['*data/*', 'https://*'] });
  try {
    await go('#/');
    await page.run('document.querySelector(".discovery[href*=denny]").click()');
    await ready();
    await waitForElement('.denny-pin:not([hidden])');
    assert.equal(await page.run('scrollY'), 0);
    const pin = 'document.querySelector(".denny-pin")';
    const left = await page.run(pin + '.style.left');
    await page.run('document.querySelector(".denny-globe canvas").focus()');
    await key('ArrowRight');
    await ready();
    assert.notEqual(await page.run(pin + '.style.left'), left);
    await page.run('document.querySelector(".denny-hint button").click()');
    await ready();
    assert.equal(await page.run(pin + '.style.left'), left);
    await page.run(pin + '.click()');
    assert.ok(await shows(/Neandertal woman/));
    await page.run('document.querySelector("[data-find=finger]").click()');
    assert.ok(await shows(/Denisovans/));
    await page.run('document.querySelector(".denny-next").click()');
    assert.equal(await page.run('location.hash'), '#/denny?step=4');
    assert.equal(await page.run('document.querySelector("[data-find=fragment]").getAttribute("aria-pressed")'), 'true');
    await page.run('document.querySelector(".denny-next").click()');
    assert.ok(await shows(/Neandertal mother and a Denisovan father/));
    await page.run('document.querySelector(".denny-evidence summary").click()');
    assert.ok(await shows(/mitochondrial DNA/));
    assert.equal(await page.run('document.documentElement.scrollWidth <= innerWidth'), true);
    await page.run('document.querySelector(".denny-back").click()');
    await go('#/');
    await page.run('document.querySelector(".continue[href*=denny]").click()');
    await ready();
    assert.equal(await page.run('location.hash'), '#/denny?step=4');
    await page.run('document.querySelector(".denny-next").click()');
    await page.run('document.querySelector(".denny-next").click()');
    await ready();
    assert.ok(await shows(/A daughter of both groups/));
    assert.equal(await page.run('document.querySelector(".atlas-caption a[href*=denny]").hash'), '#/denny');
    assert.deepEqual(take(), []);
  } finally {
    await page.send('Network.setBlockedURLs', { urls: [] });
    await page.send('Emulation.clearDeviceMetricsOverride');
  }
});

test('which hormone came first: a phone visitor guesses, follows the four clues and gets the answer', async () => {
  await page.send('Emulation.setDeviceMetricsOverride', { width: 320, height: 720, deviceScaleFactor: 1, mobile: true });
  const click = async (selector: string, n = 0): Promise<void> => { await page.run(`document.querySelectorAll(${JSON.stringify(selector)})[${String(n)}].click()`); };
  const next = async (step: number): Promise<void> => {
    await click('.horm-next');
    assert.equal(await page.run('location.hash'), '#/hormones?step=' + String(step));
    assert.equal(await page.run('document.activeElement.tagName'), 'H1');
    assert.equal(await page.run('document.documentElement.scrollWidth <= innerWidth'), true, `step ${String(step)} is wider than the phone`);
  };
  try {
    await go('#/hormones?step=99');
    assert.ok(await shows(/Which came first, oestrogen or testosterone/));
    assert.equal(await page.run('document.documentElement.scrollWidth <= innerWidth'), true);
    await click('.horm-cell button', 1);
    assert.ok(await shows(/fits a different lock/));
    await click('.horm-cell button');
    assert.equal(await page.run('document.querySelector(".horm-cell svg").dataset.sent'), 'oestrogen');
    await click('.horm-guess button', 1);
    assert.ok(await shows(/come back to that at the end/));
    await next(2);
    assert.equal(await page.run('document.querySelectorAll(".horm-letters span").length'), 66);
    assert.ok(await shows(/39 of 66 building blocks match/));
    await click('.horm-choices button', 1);
    assert.ok(Number(await page.run('document.querySelectorAll(".horm-letters .same").length')) > 39);
    await next(3);
    assert.ok(await shows(/A lancelet has two locks/));
    await click('.horm-animal', 1);
    assert.ok(await shows(/closest to the hagfish’s cortisol lock \(66%\)/));
    await click('.horm-animal', 2);
    assert.ok(await shows(/matches ours at 71%/));
    await next(4);
    assert.equal(await page.run('document.querySelectorAll(".event").length'), 4);
    await click('.horm-tree button', 1);
    assert.equal(await page.run('document.querySelectorAll(".event.on").length'), 2);
    await click('.horm-tree button', 2);
    assert.ok(await shows(/One of those copies became the testosterone lock/));
    await next(5);
    assert.equal(await page.run('document.querySelectorAll(".horm-lab .yes").length'), 1);
    await next(6);
    assert.ok(await shows(/You guessed testosterone\. As an ingredient/));
    assert.equal(await page.run('document.querySelector("a.horm-next").hash'), '#/tree');
    await click('.horm-back');
    assert.equal(await page.run('location.hash'), '#/hormones?step=5');
    assert.deepEqual(take(), []);
  } finally { await page.send('Emulation.clearDeviceMetricsOverride'); }
});

test('a genome as 3D chromosomes: turned, hovered, and one chosen', async () => {
  for (const slug of ['human', 'bonobo']) {
    await go(`#/${slug}`);
    assert.ok(Number(await page.run(`document.querySelectorAll('#view canvas.karyo').length`)) === 1, `${slug}: no 3D chromosomes`);
    await page.run(`document.querySelector('canvas.karyo').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }))`);
    await poke();
    // a click across the middle, left to right, until one lands on a chromosome and opens it
    await page.run(`(() => { const c = document.querySelector('canvas.karyo'); if (!c) return; const r = c.getBoundingClientRect();
      for (let f = 0.02; f < 1 && /^#\\/[a-z]+$/.test(location.hash); f += 0.01) for (const type of ['pointerdown', 'pointerup']) {
        c.dispatchEvent(new PointerEvent(type, { clientX: r.left + r.width * f, clientY: r.top + r.height * 0.3, bubbles: true, pointerId: 1, isPrimary: true, buttons: type === 'pointerdown' ? 1 : 0 }));
      } })()`);
    await ready();
    assert.match(String(await page.run('location.hash')), new RegExp(`^#/${slug}/`), `${slug}: choosing a chromosome did not open it`);
  }
  await go('#/human');
  await page.run(`(() => { const c = document.querySelector('canvas.karyo'); c.dispatchEvent(new PointerEvent('pointerleave', { bubbles: true })); })()`);
  assert.match(String(await page.run(`document.querySelector('.karyohint').textContent`)), /Drag to turn/);
  assert.deepEqual(take(), []);
});

test('a genome, a chromosome and a gene, explored', async () => {
  await go('#/human');
  // chromosome 3 is crowded: whole, it shows gene density; 7 is zoomed onto FOXP2, so clicks land on the gene
  for (const where of ['#/human/1', '#/human/1?s=0&e=30', '#/human/MT', '#/bonobo/1', '#/human/3', '#/human/7?s=290&e=1300']) {
    await go(where);
    await poke();
    await pressButtons();
  }
  for (const gene of ['#/human/1/gene/GENEA', '#/human/1/gene/GENEB', '#/human/1/gene/GENEC', '#/human/1/gene/GENED', '#/human/MT/gene/MT-X', '#/bonobo/1/gene/GENEA',
    '#/human/1/gene/PSEU1', '#/human/1/gene/LINC1', '#/human/7/gene/FOXP2', '#/human/19/gene/APOE', '#/human/11/gene/HBB']) {
    await go(gene);
    await poke();
    await pressButtons();
  }
  await go('#/human/11/gene/HBB');   // the story of this gene: one letter changed
  assert.equal(await page.run(`(() => { const b = [...document.querySelectorAll('#view button')].find((x) => x.textContent === 'Make the sickle-cell change'); b?.click(); return b !== undefined; })()`), true);
  assert.ok(await shows(/sickle-cell disease/));
  // untwisted, the ladder lies flat with a line between each codon
  await page.run(`(() => { const u = document.getElementById('untwist'); u.value = '1'; u.dispatchEvent(new Event('input')); })()`);
  await ready();
  assert.deepEqual(take(), []);
});

test('gene search: typing, choosing, and nothing found', async () => {
  await go('#/human');
  const type = async (text: string): Promise<void> => {
    await page.run(`(() => { const q = document.getElementById('q'); q.value = ''; q.focus(); })()`);
    await page.send('Input.insertText', { text });
    await page.run('new Promise((ok) => setTimeout(ok, 150))');
  };
  await type('gene');
  assert.ok(Number(await page.run(`document.querySelectorAll('#hits a').length`)) > 0, 'no hits for "gene"');
  await key('Escape');
  await type('zzzzqq');
  assert.match(String(await page.run(`document.getElementById('hits').textContent`)), /No gene/);
  await type('g');   // too short to search
  await type('genea');
  await key('Enter');
  await ready();
  assert.match(String(await page.run('location.hash')), /gene\/GENEA/);
  await page.run(`document.body.click()`);
  assert.deepEqual(take(), []);
});

test('every step of Inside a cell, turned, zoomed and played', async () => {
  for (let i = 1; i <= 11; i++) {   // steps count from 1
    await go(`#/cell?stop=${String(i)}`);
    await poke();
    await pressButtons();
  }
  // the steps with no task of their own have the pairing game: answer every letter, once wrong then right
  for (const stop of [7]) {
    await go(`#/cell?stop=${String(stop)}`);
    for (let i = 0; i < 40 && !await shows(/Every rung is complete/); i++) {
      await page.run(`(() => { for (const ch of ['A', 'T', 'C', 'G']) { const b = document.querySelector('.pairbuttons .base.' + ch); if (b) { b.click(); if (/Yes/.test(document.querySelector('.pairgame .hint')?.textContent ?? '')) return; } } })()`);
    }
    assert.ok(await shows(/Every rung is complete/), `stop ${String(stop)}: the game was not finished`);
  }
  // the depth gauge: jump in, then back out
  for (const n of [11, 3, 8, 1]) {
    await page.run(`document.querySelectorAll('#view .mark')[${String(n - 1)}]?.click()`);
    await ready();
  }
  await go('#/cell?stop=10&p=0.5');   // part way through a played step
  await go('#/cell?w=1e-6');         // a zoom level of its own
  await go('#/?stop=3');   // an old link to the journey
  assert.match(String(await page.run('location.hash')), /^#\/cell\?stop=3/);
  assert.deepEqual(take(), []);
});

test('the teaching parts: a word that explains itself, a guess, a recap', async () => {
  await go('#/cell?stop=7');
  const tip = `(() => { const t = document.getElementById('wordtip'); return t && t.matches(':popover-open') ? t.textContent : null; })()`;
  const word = (w: string): string => `[...document.querySelectorAll('#view button.term')].find((b) => b.textContent === ${JSON.stringify(w)})`;
  assert.equal(await page.run(`${word('gene')}?.getAttribute('aria-expanded')`), 'false');
  await page.run(`${word('gene')}.click()`);
  assert.match(String(await page.run(tip)), /^Gene.*stretch of DNA letters/);
  assert.equal(await page.run(`${word('gene')}.getAttribute('aria-expanded')`), 'true');
  await page.run(`${word('gene')}.click()`);   // the same word again closes it
  assert.equal(await page.run(tip), null);
  assert.equal(await page.run(`${word('gene')}.getAttribute('aria-expanded')`), 'false');
  await page.run(`${word('gene')}.click()`);
  await key('Escape');                             // and so does Escape
  assert.equal(await page.run(tip), null);
  await go('#/cell?stop=9');                       // a guess: the right answer is marked once any is picked
  await page.run(`[...document.querySelectorAll('#view .guess button')].find((b) => b.textContent === '147').click()`);
  assert.ok(await shows(/one letter for each block/));
  assert.equal(await page.run(`[...document.querySelectorAll('#view .guess button.right')].map((b) => b.textContent).join()`), '441');
  assert.equal(await page.run(`document.querySelector('#view .guess button[aria-pressed="true"]').textContent`), '147');
  await go('#/cell?stop=11');
  assert.ok(Number(await page.run(`document.querySelectorAll('#view .recap a').length`)) >= 2, 'no way on at the end of the chapter');
  assert.deepEqual(take(), []);
});

test('the side path into a power station: every step, turned and zoomed', async () => {
  await go('#/cell?stop=1');
  await page.run(`document.querySelector('.sidepath a').click()`);
  await ready();
  assert.match(String(await page.run('location.hash')), /^#\/cell\?path=mito&stop=/);   // it zooms in from the whole cell
  for (let i = 1; i <= 5; i++) {
    await go(`#/cell?path=mito&stop=${String(i)}`);
    await poke();
    await pressButtons();
  }
  await go('#/cell?path=mito&stop=4');
  assert.ok(await shows(/MT-X/), 'the ring has no gene links');
  for (let n = 5; n >= 1; n--) {   // the depth gauge, out and back in
    await page.run(`document.querySelectorAll('#view .mark')[${String(n - 1)}]?.click()`);
    await ready();
  }
  await go('#/cell?path=mito&stop=5');
  await page.run(`document.querySelector('#view .stepnav button')?.click()`);   // back from a played step
  await ready();
  assert.deepEqual(take(), []);
});

test('every cell part can reach the same maximum zoom and return to its own view', async () => {
  await go('#/cell?path=explore&at=mito&n=1');
  const labels = await page.run(`(async () => {
    const labels = [];
    const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
    const control = text => [...document.querySelectorAll('.controls button')].find(b => b.textContent.startsWith(text));
    for (let i = 0; i < 12; i++) {
      document.querySelectorAll('.partlist button')[i].click();
      control('Max zoom').click();
      await frame();
      control('+').click();
      await frame();
      labels.push(document.querySelector('.where').textContent);
    }
    control('Fit part').click();
    return labels;
  })()`) as string[];
  assert.equal(new Set(labels).size, 12);
  for (const label of labels) assert.match(label, /simplified model · 5\.6 nm wide$/);
  assert.match(labels[5] ?? '', /Mitochondrial DNA/);
  await go('#/cell?path=explore');
  assert.deepEqual(take(), []);
});

test('a cell to explore: clicked, zoomed, slid, and every kind of part visited close up', async () => {
  await go('#/cell?stop=1');
  await page.run(`document.querySelector('.sidepath a:not(.go)').click()`);   // from the guided path's first step
  await ready();
  assert.match(String(await page.run('location.hash')), /^#\/cell\?path=explore/);
  await poke();            // a click on the picture flies to the part under it
  await pressButtons();    // and so does each name in the list
  for (const kind of ['nucleus', 'nucleolus', 'rer', 'ser', 'golgi', 'mito', 'lyso', 'perox', 'vesicle', 'centrosome', 'ribosome', 'membrane']) {
    await go(`#/cell?path=explore&at=${kind}&n=1`);
    assert.ok(await shows(/What it does/), `${kind}: no card`);
    await poke();
  }
  // slide the view with Shift held, leave the picture, then fly back out to the whole cell from the card and from the keyboard
  await go('#/cell?path=explore&at=ribosome&n=7');
  await page.run(`(() => { const c = document.querySelector('#view canvas.helix'), r = c.getBoundingClientRect();
    const at = (f) => ({ clientX: r.left + r.width * f, clientY: r.top + r.height / 2, bubbles: true, pointerId: 1, buttons: 1, shiftKey: true });
    c.dispatchEvent(new PointerEvent('pointerdown', at(0.5))); c.dispatchEvent(new PointerEvent('pointermove', at(0.6))); c.dispatchEvent(new PointerEvent('pointerup', at(0.6)));
    c.dispatchEvent(new PointerEvent('pointerleave', at(0.6)));
    document.querySelector('#view .sidepath button').click();
    c.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true })); })()`);
  await ready();
  assert.equal(await page.run('location.hash'), '#/cell?path=explore');
  await go('#/cell?path=explore&at=nosuch&n=3');   // a part that does not exist: the whole cell
  await go('#/cell?path=explore&at=mito&n=999');   // a number too high: the first of that kind
  assert.ok(await shows(/A mitochondrion/));
  assert.deepEqual(take(), []);
});

test('every step of Meet the relatives, turned and clicked', async () => {
  for (let i = 1; i <= 16; i++) {   // steps count from 1
    await go(`#/relatives?step=${String(i)}`);
    if (i === 13) assert.ok(await shows(/Counted in these letters/), 'the letters at the chromosome 2 join were not counted');
    await poke();
    await pressButtons();
  }
  // the genome-wide map, for the other individual and for one chromosome close up
  for (const q of ['step=16&who=Denisova', 'step=16&chrom=21', 'step=16&chrom=X&still', 'step=15&gene=FOXP2', 'step=15&gene=APOE', 'step=15&gene=SLC24A5', 'step=15&gene=MC1R']) {
    await go(`#/relatives?${q}`);
    await poke();
  }
  // DNA from a bone: the pieces drawn, worn letters marked, and the guess answered
  await go('#/relatives?step=2');
  assert.ok(Number(await page.run('document.querySelectorAll("#view .bonefig .piece").length')) >= 5, 'the pieces are drawn');
  assert.ok(Number(await page.run('document.querySelectorAll("#view .bonefig .worn").length')) >= 1, 'worn letters are marked');
  await page.run(`[...document.querySelectorAll('#view .guess button')].find((b) => b.textContent === 'About 50 letters').click()`);
  assert.ok(await shows(/hundreds of millions of these pieces/));
  await go('#/relatives?step=4');   // Denny: guess first
  await page.run(`[...document.querySelectorAll('#view .guess button')].find((b) => b.textContent === 'One copy Neandertal, one Denisovan').click()`);
  assert.ok(await shows(/not a later descendant/));
  await go('#/relatives?step=16');   // the end: a recap and the way on
  assert.ok(Number(await page.run(`document.querySelectorAll('#view .recap a[href="#/kin"]').length`)) === 1, 'the recap leads to Three kinds of human');
  assert.deepEqual(take(), []);
});

test('Meet the relatives shows its evidence beside each step instead of folding it away', async () => {
  const box = async (sel: string): Promise<{ x: number; y: number; w: number } | null> =>
    await page.run(`(() => { const e = document.querySelector(${JSON.stringify(sel)});
      if (!e) return null; const r = e.getBoundingClientRect();
      return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width) }; })()`) as { x: number; y: number; w: number } | null;

  await go('#/relatives?step=2');
  // Nothing is hidden behind "Go deeper": the sources read without a click.
  assert.equal(await page.run('document.querySelectorAll("#view details.deeper").length'), 0);
  assert.ok(await shows(/often well over 90%/), 'the evidence for step 2 is not on the page');
  const story = await box('#view .guide.paired .story'), evidence = await box('#view .evidence');
  assert.ok(story && evidence, 'the step and its evidence are not both there');
  // Beside, not below: the evidence starts to the right of the step and level with it.
  assert.ok(evidence.x > story.x + story.w - 10, `evidence at ${String(evidence.x)}, story ends ${String(story.x + story.w)}`);
  assert.ok(Math.abs(evidence.y - story.y) < 120, `evidence at ${String(evidence.y)}, story at ${String(story.y)}`);
  // "Try this" keeps the full width, so its diagrams are not squeezed into a column.
  const doing = await box('#view .guide.paired .doing');
  assert.ok(doing && doing.w > story.w + 200, `"Try this" is ${String(doing?.w)} wide, the step ${String(story.w)}`);

  // A step with no sources of its own holds the column open, so the text does not jump about.
  await go('#/relatives?step=1');
  assert.equal(await page.run('document.querySelectorAll("#view .evidence.bare").length'), 1);
  const bare = await box('#view .guide.paired .story');
  assert.deepEqual([bare?.w], [story.w], 'the step changes width between steps');

  // Narrow: one column, in the order it is written, and nothing pushed sideways.
  await page.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  try {
    await go('#/relatives?step=2');
    const order = await page.run(`[...document.querySelectorAll('#view .guide.paired > *')]
      .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)
      .map((e) => e.className)`);
    assert.deepEqual(order, ['story', 'doing', 'evidence']);
    assert.equal(await page.run('document.documentElement.scrollWidth <= innerWidth'), true);
  } finally {
    await page.send('Emulation.clearDeviceMetricsOverride');
  }
  assert.deepEqual(take(), []);
});

test('every step of How a genome is read, with its choices, drawn flat from the data', async () => {
  for (let i = 1; i <= 8; i++) {
    await go(`#/read?step=${String(i)}`);
    assert.ok(await shows(/What you are looking at/), `step ${String(i)}: no text`);
    assert.ok(Number(await page.run('document.querySelectorAll("#view .readfig svg, #view .readfig .aln, #view .readfig .readpieces, #view .readfig .toyrow").length')) > 0, `step ${String(i)}: nothing drawn`);
    await pressButtons();
  }
  for (const q of ['step=4&scale=same', 'step=6&genes=1', 'step=3&chr=1', 'step=2&put=1', 'step=5&cut=1', 'step=5&cut=7',
    'step=9', 'step=x']) await go(`#/read?${q}`);
  assert.deepEqual(take(), []);
});

test('Run it yourself: a gene read into its protein, three letters at a time, in each genome', async () => {
  await go('#/run');
  assert.ok(await shows(/What you are looking at/), 'no text');
  assert.equal(await page.run('document.querySelectorAll("#view .codonnow").length'), 0, 'nothing read until asked');
  await page.run(`[...document.querySelectorAll('#view .stepnav button')].find((b) => b.textContent === 'Read the next three').click()`);
  await ready();
  assert.equal(await page.run('document.querySelectorAll("#view .codonnow .base").length'), 3, 'the three letters being read');
  assert.equal(await page.run('document.querySelectorAll("#view .chain .aa").length'), 1, 'one building block so far');
  assert.match(String(await page.run('location.hash')), /read=1/, 'how far the read has got is in the address');
  // the controls stay in place, so reading three at a time twice does not land on another button
  await page.run(`[...document.querySelectorAll('#view .stepnav button')].find((b) => b.textContent === 'Read the next three').click()`);
  await ready();
  assert.match(String(await page.run('location.hash')), /read=2/, 'a second three, not a jump to the end');
  await page.run(`[...document.querySelectorAll('#view .stepnav button')].find((b) => b.textContent === 'Read to the end').click()`);
  await ready();
  assert.ok(await shows(/The same gene read in all three/), 'the proteins are compared once the read is done');
  assert.ok(await shows(/What you just ran/), 'the chapter ends with a recap');
  // the same gene as another genome carries it, then back to the start
  await page.run(`[...document.querySelectorAll('#view .stepnav button')].find((b) => b.textContent === 'Altai Neandertal')?.click()`);
  await ready();
  assert.match(String(await page.run('location.hash')), /who=1/);
  await page.run(`[...document.querySelectorAll('#view .stepnav button')].find((b) => b.textContent === 'Start again').click()`);
  await ready();
  assert.equal(await page.run('document.querySelectorAll("#view .codonnow").length'), 0, 'back to nothing read');
  for (const q of ['step=1&who=9&read=99', 'step=1&who=x&read=-4', 'step=2', 'step=x']) await go(`#/run?${q}`);
  assert.deepEqual(take(), []);
});

test('every step of How DNA changes: a new letter, two parents, the shuffle, pieces, the clock', async () => {
  for (let i = 1; i <= 5; i++) {
    await go(`#/change?step=${String(i)}`);
    assert.ok(await shows(/What you are looking at/), `step ${String(i)}: no text`);
    assert.ok(Number(await page.run('document.querySelectorAll("#view .readfig svg, #view .readfig .copyrow").length')) > 0, `step ${String(i)}: nothing drawn`);
    await pressButtons();
  }
  await go('#/change?step=1');   // the child's copy has one new letter
  assert.equal(await page.run('document.querySelectorAll("#view .copyrow .new").length'), 1);
  await go('#/change?step=3');   // another child: a different shuffle, and its number in the address
  const firstChild = String(await page.run(`document.querySelector('#view svg.family')?.getAttribute('aria-label')`));
  await page.run(`[...document.querySelectorAll('#view button')].find((b) => b.textContent === 'Another child').click()`);
  await ready();
  assert.match(String(await page.run('location.hash')), /child=2/);
  assert.notEqual(String(await page.run(`document.querySelector('#view svg.family')?.getAttribute('aria-label')`)), firstChild);
  await go('#/change?step=4&gen=1700');   // many generations: many short pieces
  assert.match(String(await page.run(`document.querySelector('#view svg.family')?.getAttribute('aria-label')`)), /1,700 generations: \d{2,} pieces/);
  await go('#/change?step=5');
  await waitForElement('[data-clock-source=measured]');
  assert.ok(Number(await page.run('document.querySelectorAll("#view .recap a").length')) >= 1, 'no way on at the end');
  for (const q of ['step=3&child=x', 'step=4&gen=5', 'step=9', 'step=x']) await go(`#/change?${q}`);
  assert.deepEqual(take(), []);
});

test('every step of Compare two, turned and clicked, and the pair the other way round', async () => {
  for (let i = 1; i <= 4; i++) {   // steps count from 1
    await go(`#/compare?step=${String(i)}&a=bonobo&b=human`);
    await poke();
    await pressButtons();
    await go(`#/compare?step=${String(i)}&a=human&b=bonobo`);   // the other way round: drawn, not driven
  }
  // finding a matched gene by name, and a name with no match
  for (const name of ['GENEA', 'nosuchgene']) {
    await go('#/compare?step=3&a=bonobo&b=human');
    assert.equal(await page.run(`(() => { const q = document.querySelector('#view input[type=search]'); if (!q) return false;
      q.value = ${JSON.stringify(name)}; q.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); return true; })()`), true, 'no gene search at step 3');
    await ready();
  }
  // zoomed in on a matched gene: its card, the next difference, letter by letter, and a saved stretch
  for (const q of ['step=3&gene=GENEA', 'step=3&gene=GENEA&at=1:0-40', 'step=3&at=1:0-20', 'step=3&at=nosuch:5-1', 'step=3&gene=NOSUCH']) {
    await go(`#/compare?a=bonobo&b=human&${q}`);
    await poke();
    await pressButtons();
  }
  for (const q of ['step=2&scale=true', 'step=2&on=a:1', 'step=1&a=human&b=human', 'step=4&gene=GENEA', 'step=4&gene=NOSUCH', 'step=9', 'step=x']) {
    await go(`#/compare?a=bonobo&b=human&${q}`);
    await poke();
  }
  assert.deepEqual(take(), []);
});

test('Compare two with the archaic genomes: the same positions, their differences, and through the human reference', async () => {
  for (const pair of ['a=neandertal&b=denisovan', 'a=human&b=neandertal', 'a=neandertal&b=bonobo']) {
    for (let i = 1; i <= 4 && pair === 'a=neandertal&b=denisovan'; i++) {   // every step once; the other pairs' genes below
      await go(`#/compare?step=${String(i)}&${pair}`);
      await poke();
      await pressButtons();
    }
    for (const q of ['step=3&gene=GENEA', 'step=3&gene=GENEA&at=1:0-40', 'step=4&gene=GENEA']) {
      await go(`#/compare?${pair}&${q}`);
      await poke();
      await pressButtons();
    }
  }
  await go('#/compare?a=neandertal&b=denisovan&step=3');
  assert.ok(await shows(/protein-coding genes compared/), 'the same-positions summary is missing');
  await go('#/compare?a=neandertal&b=denisovan&step=3&gene=GENEA&at=1:0-40');
  assert.ok(await shows(/the same gene, at the same place/), 'the same-positions card is missing');
  await page.run(`document.querySelector('#view canvas')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'n', bubbles: true }))`);
  await ready();
  await go('#/compare?a=neandertal&b=bonobo&step=3&gene=GENEA');
  assert.ok(await shows(/matched through the human reference/), 'an archaic genome with another: no word that genes went through the human reference');
  assert.deepEqual(take(), []);
});

test('every step of Three kinds of human, turned and clicked', async () => {
  for (let i = 1; i <= 6; i++) {   // steps count from 1
    await go(`#/kin?step=${String(i)}`);
    await poke();
    await pressButtons();
  }
  for (const q of ['step=2&group=nean_us', 'step=4&group=archaic&chr=1', 'step=4&chr=99', 'step=5&gene=TST', 'step=5&gene=NOSUCH', 'step=9', 'step=x&group=nosuch']) {
    await go(`#/kin?${q}`);
    await poke();
  }
  // step 6 has no 3D picture: the letters linked to looks, a card per site, and a guess first
  await go('#/kin?step=6');
  assert.ok(await shows(/What did she look like/), 'step 6: no heading');
  assert.equal(await page.run(`document.querySelector('#view .trackwrap').hidden`), true);
  assert.ok(Number(await page.run(`document.querySelectorAll('#view .trait').length`)) > 0, 'step 6: no trait cards');
  assert.equal(await page.run(`document.querySelector('#view .traits').parentElement.hidden`), true, 'step 6: the letters show before the guess');
  await page.run(`[...document.querySelectorAll('#view .guess button')].find((b) => /brown/.test(b.textContent)).click()`);
  assert.ok(await shows(/best guess/), 'step 6: no reply to the guess');
  assert.equal(await page.run(`document.querySelector('#view .traits').parentElement.hidden`), false, 'step 6: the letters stay hidden after the guess');
  assert.ok(Number(await page.run(`document.querySelectorAll('#view .trait .base.mut').length`)) > 0, 'step 6: no trait letter marked');
  await go('#/kin?step=5');
  await go('#/kin?step=6');   // a new visit asks again; the skip link shows the letters at once
  await page.run(`[...document.querySelectorAll('#view button.linkish')].find((b) => /Skip the question/.test(b.textContent)).click()`);
  assert.equal(await page.run(`document.querySelector('#view .traits').parentElement.hidden`), false, 'step 6: skipping did not show the letters');
  await page.run(`document.querySelector('#view .stepnav.below button').click()`);
  assert.equal(await page.run(`document.querySelector('#view .trackwrap').hidden`), false);
  assert.deepEqual(take(), []);
});

test('coming back home offers to carry on where you left off', async () => {
  await go('#/kin?step=5');
  await go('#/');
  assert.match(String(await page.run(`document.getElementById('view').textContent`)), /Carry on at step/);
  assert.deepEqual(take(), []);
});

test('a page that cannot be loaded says so, and how to get back', async () => {
  for (const where of ['#/human/nosuchpiece', '#/nosuchgenome']) {
    await go(where);
    assert.equal(await page.run('document.querySelector("#view h1")?.textContent'), 'That page could not be loaded');
    const logged = take();
    assert.equal(logged.length, 1, logged.join('\n'));
    assert.match(logged[0] ?? '', /^console\.error/);
  }
});

test('without WebGL2, each 3D view says what it needs and offers a way on', async () => {
  // each view asks for a fresh WebGL2 context when it is shown, so refusing it from here on is enough
  await page.run(`(() => { const p = HTMLCanvasElement.prototype; p.realGetContext = p.getContext;
    p.getContext = function (kind, ...rest) { return kind === 'webgl2' ? null : this.realGetContext(kind, ...rest); }; })()`);
  try {
    await go("#/humans?view=anatomy");
    assert.ok(await shows(/Scan unavailable/));
    await page.run('document.querySelectorAll(".anatomy-switch button")[2].click()');
    assert.ok(await shows(/Follow the slope/));
    for (const where of ['#/cell', '#/cell?path=mito', '#/cell?path=explore', '#/compare?a=bonobo&b=human', '#/relatives', '#/kin', '#/human/11/gene/HBB']) {
      await go(where);
      assert.ok(await shows(/WebGL2/), `${where}: no word about WebGL2`);
    }
    for (const p of take()) assert.match(p, /^console\.warn/);   // the failed 3D set-up is reported, as a warning
  } finally {
    await page.run(`(() => { const p = HTMLCanvasElement.prototype; p.getContext = p.realGetContext; delete p.realGetContext; })()`);
  }
});

test('Honeycomb diagnostics omit selections, respect browser privacy and discard pending reports on opt-out', async () => {
  await snapshot();
  try {
    // Use a distinct document so leaving the fixture discards its listeners and restores the app.
    await page.send('Page.navigate', { url: base + '/?diagnostics=fixture#/' });
    await ready();
    const result = await page.run(`(async () => {
      const { startMonitoring } = await import('/js/telemetry.js');
      const reports = [], send = window.fetch.bind(window);
      window.fetch = (url, options) => {
        const delivery = send(url, options);
        reports.push([url, options, delivery]);
        return delivery;
      };
      const prod = 'https://evogenome.bio';
      const unstamped = startMonitoring(prod);
      document.head.insertAdjacentHTML('beforeend', '<meta name="evogenome-commit" content="abcdef012345">');
      const local = startMonitoring();
      const privacy = (name, value) => Object.defineProperty(navigator, name, { configurable: true, value });
      privacy('globalPrivacyControl', true);
      const gpc = startMonitoring(prod);
      privacy('globalPrivacyControl', false);
      privacy('doNotTrack', '1');
      const dnt = startMonitoring(prod);
      privacy('doNotTrack', '0');
      // Supply the same entries regardless of host speed or browser support.
      let observe;
      window.PerformanceObserver = class {
        static supportedEntryTypes = ['long-animation-frame'];
        constructor(callback) { observe = callback; }
        observe() {}
      };
      const monitoring = startMonitoring(prod);
      const setting = document.querySelector('footer input:enabled');
      monitoring.open('tree');
      monitoring.open('secret?gene=HBB');
      const button = document.createElement('button');
      button.className = 'tree-tip';
      button.textContent = 'secret';
      document.body.append(button);
      button.click();
      button.click();
      button.dispatchEvent(new Event('error'));
      const image = document.querySelector('img[data-art=cell]');
      image.dispatchEvent(new Event('error'));
      observe({ getEntries: () => [
        { entryType: 'long-animation-frame', duration: 99 },
        { entryType: 'long-animation-frame', startTime: 8.1, renderStart: 115.8, duration: 125, blockingDuration: 61.8, scripts: [
          { duration: 6, sourceURL: 'secret?gene=HBB' },
          { duration: 87.3, sourceURL: 'https://example.com/secret/ribosome.js' },
        ] },
      ] });
      document.dispatchEvent(new Event('webglcontextlost'));
      window.dispatchEvent(new Event('pagehide'));
      monitoring.open('home');
      setting.click();
      monitoring.routeError();
      window.dispatchEvent(new Event('pagehide'));
      const persisted = localStorage.getItem('evogenome.telemetry.off');
      localStorage.removeItem('evogenome.telemetry.off');
      const [url, options, response] = reports[0];
      return [!unstamped && !local && !gpc && !dnt, persisted, reports.length, url, options, (await response).status];
    })()`);
    const [blocked, stored, count, url, options, status] = result as [boolean, string, number, string, RequestInit, number];
    assert.equal(status, 204);
    assert.deepEqual([blocked, stored, count, url], [true, '1', 1, '/telemetry']);
    assert.equal(options.credentials, 'omit');
    assert.equal(options.referrerPolicy, 'no-referrer');
    assert.ok(typeof options.body === 'string');
    assert.doesNotMatch(options.body, /secret|HBB|\.js|\.svg/);
    const body = JSON.parse(options.body) as { events: { chapter: string; name: string }[] };
    assert.deepEqual(body.events.map(e => [e.chapter, e.name]), [
      ['tree', 'chapter.open'], ['tree', 'feature.tree'], ['tree', 'error.resource'],
      ['tree', 'render.slow_frame'], ['tree', 'error.webgl_lost'],
    ]);
    assert.deepEqual(body.events[2], { chapter: 'tree', name: 'error.resource', ms: 0, resource: 'cell' });
    assert.deepEqual(body.events[3], { chapter: 'tree', name: 'render.slow_frame', ms: 125,
      frame: { blockingMs: 62, scriptMs: 93, startMs: 8, beforeRenderMs: 108, source: 'protein' } });
    assert.deepEqual(take(), []);
  } finally {
    await snapshot();
    await page.send('Page.navigate', { url: base + '/#/' });
    await ready();
  }
});

test('the packaged public preview works under a subpath with only the files Cloudflare Pages copies', async () => {
  const site = path.join(dir, 'site');
  build(WEB, site, 'abcdef123456');
  const out = path.join(dir, 'preview');
  fs.mkdirSync(out);
  for (const file of ['index.html', 'style.css', 'js']) fs.cpSync(path.join(site, file), path.join(out, file), { recursive: true });
  for (const file of ['src', 'data']) assert.ok(!fs.existsSync(path.join(out, file)));
  await snapshot();
  try {
    await page.send('Page.navigate', { url: base + '/preview/#/' });
    await ready();
    await waitForElement('img[data-art=cell][src$="?retry=1"]');
    assert.deepEqual(previewArtRequests, ['/preview/js/abcdef123456/cell.svg', '/preview/js/abcdef123456/cell.svg?retry=1']);
    assert.ok(await shows(/How does DNA tell time/));
    assert.equal(await page.run('document.querySelector("footer input")'), null);
    assert.equal(await page.run('getComputedStyle(document.querySelector(".clock-figure")).display'), 'flex');
    assert.equal(await page.run('getComputedStyle(document.querySelector(".tree-discovery")).display'), 'grid');
    assert.equal(await page.run('document.querySelector("link[rel=stylesheet]")'), null);
    await page.run('Promise.all([...document.images].map(i => i.decode()))');
    assert.equal(await page.run('document.querySelectorAll("#chapters a").length'), 13);
    assert.equal(await page.run('document.querySelector(".starters")'), null);
    assert.deepEqual(await page.run(`performance.getEntriesByType('resource')
      .filter(e => e.name.includes('style.css') || ['life.js', 'align.js', 'tree.js', 'ribosome.js', 'gene.js',
        'data.js', 'skull-story.js', 'explore.js'].includes(e.name.split('/').pop())).map(e => e.name)`), []);
    await page.run(`document.querySelector('.life-ribbon[href="#/tree"]').click()`);
    await waitForElement('.protein-row');
    await ready(); // Wait for the initial canvas resize before comparing pixels.
    assert.equal(await page.run('getComputedStyle(document.querySelector(".tree-stage")).position'), 'relative');
    assert.equal(await page.run('document.querySelectorAll(".tree-tip").length'), 14);
    assert.equal(await page.run('document.querySelectorAll(".tree-node").length'), 13);
    assert.equal(await page.run('document.querySelector(".tree-count").textContent'), '14 branches');
    assert.equal(await page.run('document.querySelectorAll(".protein-row").length'), 14);
    assert.equal(await page.run('new Set([...document.querySelectorAll(".protein-row code")].map(c => c.textContent)).size'), 8);
    assert.match(String(await page.run('document.querySelector(".protein-fact").textContent')), /8 DNA spellings.*glycine and valine/);
    assert.deepEqual(await page.run(`(() => {
      const canvas = document.querySelector('.tree-stage canvas'), initial = canvas.toDataURL();
      document.querySelector('[aria-label="Rotate right"]').click();
      const rotated = canvas.toDataURL();
      document.querySelector('[aria-label="Zoom in"]').click();
      const zoomed = canvas.toDataURL();
      document.querySelector('[aria-label="Reset view"]').click();
      return [initial !== rotated, rotated !== zoomed, initial === canvas.toDataURL()];
    })()`), [true, true, true]);
    await page.run('document.querySelector("[data-protein=pine]").click()');
    assert.equal(await page.run('location.hash'), '#/tree?a=pine');
    assert.equal(await page.run('document.querySelector(".protein-record[open] a").href'), 'https://www.ncbi.nlm.nih.gov/protein/YP_010449266.1');
    const selected = await page.run('document.querySelector(".protein-strand small").textContent');
    await page.run('document.querySelector(".protein-strand button").click()');
    assert.equal(await page.run('document.querySelector(".protein-codon b").textContent'), selected);
    assert.equal(await page.run('document.querySelector(".protein-strand button[aria-pressed=true] small").textContent'), selected);
    // Walk from the pine to its older forks, then back out to the other branch.
    const follow = async (id: number | string): Promise<void> => {
      await page.run(`document.querySelector('[data-follow="${id}"]').click()`);
      assert.equal(await page.run('location.hash'), '#/tree?' + (typeof id === 'number' ? 'stop=' : 'a=') + String(id));
    };
    await follow(5);
    assert.deepEqual(await page.run('Array.from(document.querySelectorAll(".protein-row"), row => row.dataset.protein).sort()'), ['arabidopsis', 'pine']);
    await follow(11);
    await follow(12);
    await follow('archaeon');
    assert.equal(await page.run('document.querySelector(".protein-record[open] a").href'), 'https://www.ncbi.nlm.nih.gov/protein/WP_010869961.1');
    await page.run('document.querySelector(".tree-clear").click()');
    await page.run('document.querySelector("[data-tip=honeybee]").click(); document.querySelector("[data-tip=fireant]").click()');
    assert.equal(await page.run('location.hash'), '#/tree?a=honeybee&b=fireant');
    assert.equal(await page.run('document.querySelector(".tree-node[aria-pressed=true]").dataset.fork'), '3');
    assert.equal(await page.run('document.querySelector(".tree-count").textContent'), '11 branches');
    await page.run('document.querySelector(".tree-dna").click()');
    await waitForElement('.life-total');
    assert.equal(await page.run('location.hash'), '#/life?species=honeybee&gene=RPS3');
    await go('#/');
    await page.run(`document.querySelector('.life-ribbon[href="#/life"]').click()`);
    await waitForElement('.life-total');
    assert.ok(await shows(/9 differences in 1,587 letters/));
    assert.equal(await page.run('document.querySelectorAll(".life-picker button").length'), 11);
    await page.run('document.querySelector(".life-jump").click()');
    assert.equal(await page.run('location.hash.includes("group=")'), true);
    await page.run('document.querySelector("[data-species=yeast]").click()');
    assert.ok(await shows(/1.08 billion years ago/));
    await page.run('document.querySelector(".life-clock summary").click()');
    await page.run('(() => { const r = document.querySelector(".life-example input"); r.value = 8; r.dispatchEvent(new Event("input")); })()');
    assert.ok(await shows(/16 million years ago/));
    await page.send('Emulation.setDeviceMetricsOverride', { width: 320, height: 720, deviceScaleFactor: 1, mobile: true });
    try {
      await go('#/trail');
      await waitForElement('.trail-stage');
      assert.equal(await page.run('document.querySelector(".trail select").value'), 'yeast');
      const advance = async (): Promise<void> => { await page.run('document.querySelector(".trail-next").click()'); };
      await advance();
      assert.ok(await shows(/1.08 billion years ago/));
      for (let i=3; i<=6; i++) {
        await advance();
        assert.equal(await page.run('document.querySelector(".trail").dataset.stop'), String(i));
        assert.equal(await page.run('document.documentElement.scrollWidth'), 320);
      }
      assert.ok(await shows(/55 of 223/));
      await page.run('document.querySelector(".trail-examples button:nth-child(2)").click()');
      assert.ok(await shows(/GTG and GTT both spell valine/));
      const letters = 'Array.from(document.querySelectorAll(".trail-legend b"), el => el.textContent)';
      assert.deepEqual(await page.run(letters), ['GTG','GTT']);
      await page.run('document.querySelector(".trail-examples button:nth-child(3)").click()');
      assert.ok(await shows(/different building block/));
      for (const id of ['mouse','zebrafish']) {
        await page.run('(() => {const s = document.querySelector(".trail select"); s.value="'+id+'"; s.dispatchEvent(new Event("change"));})()');
        assert.equal(await page.run('document.querySelector(".trail").dataset.stop'), '6');
        assert.equal(await page.run('document.documentElement.scrollWidth'), 320);
        await page.run('document.querySelector(".trail-more a").click()');
        await waitForElement('.life-total');
        assert.equal(await page.run('document.querySelector(".life-mobile select").value'),id);
        await go('#/trail?species='+id+'&step=6&site=180');
        await waitForElement('.trail-stage');
        assert.deepEqual(await page.run(letters), ['GGT','GGT']);
      }
      await page.run('document.querySelector(".trail-chromosomes").click()');
      await waitForElement('.chr-grid button');
      const chromosomeChoices = 'Array.from(document.querySelectorAll(".chr-choice select"), el => el.value)';
      assert.deepEqual(await page.run(chromosomeChoices), ['11','18']);
      assert.equal(await page.run('document.documentElement.scrollWidth'), 320);
      await page.run('document.querySelector(".chr-jobs button:nth-child(2)").click()');
      assert.deepEqual(await page.run(chromosomeChoices), ['12','11']);
      await page.run('document.querySelector(".chr-grid button").click()');
      assert.deepEqual(await page.run(chromosomeChoices), ['1','11']);
      await page.run('document.querySelector(".chr-switch:last-child button:last-child").click()');
      assert.equal(await page.run('location.hash'), '#/chromosomes?a=human&b=zebrafish&gene=ATP5F1B&left=1&scale=same');
      await page.run('document.querySelector(".chr-conclusion button").click()');
      await page.run('document.querySelector(".chr-grid button.host").click()');
      assert.deepEqual(await page.run(chromosomeChoices), ['12','11']);
      assert.equal(await page.run('location.hash.endsWith("&scale=same&view=3d")'), true);
      assert.deepEqual(await page.run(`(() => {
        const views = [...document.querySelectorAll('.chr-side canvas')];
        const snapshots = views.map(canvas => canvas.toDataURL());
        views[1].dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight'}));
        return views.map((canvas,i) => canvas.toDataURL() !== snapshots[i]);
      })()`), [true,true]);
      await page.run('document.querySelector(".chr-pin").click()');
      assert.ok(await shows(/ATP5F1B spans 7,810 letters/));
      await go('#/chromosomes?a=pine&b=archaeon&gene=GAPDH&view=3d');
      await waitForElement('.chr-pin');
      assert.ok(await shows(/Chloroplast DNA only/));
      assert.equal(await page.run('document.querySelectorAll(".chr-jobs button:disabled").length'), 2);
      assert.equal(await page.run('document.documentElement.scrollWidth'), 320);
      // A switch between two species with 16 chromosomes still needs new labels.
      await go('#/chromosomes?a=human&b=honeybee&gene=RPS3');
      await waitForElement('.chr-grid button');
      assert.deepEqual(await page.run(chromosomeChoices), ['11','LG2']);
      assert.match(String(await page.run('document.querySelector(".chr-story a[href*=trace]").hash')), /trace=rs1042838/);
      await page.run(`(() => {
        const species = document.querySelectorAll(".chr-species select")[1];
        species.value = 'fireant';
        species.dispatchEvent(new Event('change'));
      })()`);
      assert.deepEqual(await page.run(chromosomeChoices), ['11','5']);
      await page.run('document.querySelector(".chr-choice button:last-child").click()');
      assert.deepEqual(await page.run(chromosomeChoices), ['12','5']);
      assert.equal(await page.run('document.querySelector(".chr-story a[href*=trace]")'), null);
      await page.run('document.querySelector(".chr-address button").click()');
      assert.deepEqual(await page.run(chromosomeChoices), ['11','5']);
      await go('#/chromosomes?a=human&b=yeast&left=X&right=III&scale=same');
      await waitForElement('.chr-grid button');
      assert.deepEqual(await page.run(chromosomeChoices), ['X','III']);
      assert.equal(await shows(/172×/), false);
      await page.run('document.querySelector(".chr-conclusion button").click()');
      assert.ok(await shows(/172×/));
      assert.ok(await shows(/Gene near band q13.4/));
      const mapHash = await page.run('location.hash');
      await page.run('document.querySelector(".chr-microscope").click()');
      await waitForElement('.chr-scope');
      assert.equal(await page.run('document.documentElement.scrollWidth'),320);
      assert.deepEqual(await page.run(chromosomeChoices), ['11','7']);
      assert.equal(await page.run('document.querySelectorAll(".chr-pin").length'),0);
      assert.equal(await page.run('document.querySelectorAll(".chr-species select option").length'),12);
      assert.deepEqual(await page.run(`(() => {
        const views = [...document.querySelectorAll('.chr-side canvas')];
        const snapshots = views.map(canvas => canvas.toDataURL());
        views[0].dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft'}));
        return views.map((canvas,i) => canvas.toDataURL() !== snapshots[i]);
      })()`), [true,true]);
      await page.run(`(() => {
        const cell = document.querySelectorAll('.chr-species select')[1];
        cell.value='human2'; cell.dispatchEvent(new Event('change'));
        document.querySelector('.chr-switch button:last-child').click();
      })()`);
      assert.deepEqual(await page.run(chromosomeChoices), ['11','11']);
      assert.ok(await shows(/80 spots on chromosome/));
      assert.equal(await page.run('location.hash.includes("isolate=1")'),true);
      await page.run('document.querySelector(".chr-toolbar a").click()');
      await waitForElement('.chr-grid button');
      assert.equal(await page.run('location.hash'),mapHash);
      await page.run(`document.querySelector('.chr-follow a[href^="#/life"]').click()`);
      await waitForElement('.life-note');
      assert.equal(await page.run('location.hash'), '#/life?species=yeast&gene=RPS3');
      await go('#/life?species=honeybee&gene=RPS3&group=78');
      await waitForElement('.life-note');
      assert.ok(await shows(/A gap here/));
      assert.equal(await page.run('document.querySelector(".life-mobile select").value'), 'honeybee');
      await page.run('document.querySelector(".life-mobile button:last-child").click()');
      await page.run('document.querySelector("[data-family=GAPDH]").click()');
      assert.equal(await page.run('location.hash'), '#/life?species=monarch&gene=GAPDH');
      assert.ok(await shows(/302 differences in 990 letters/));
      assert.equal(await page.run('document.documentElement.scrollWidth'), 320);
      assert.equal(await page.run('document.querySelector(".life-record:last-child a").href'), 'https://www.ncbi.nlm.nih.gov/datasets/genome/GCF_018135715.1/');
      await page.run('document.querySelector(".tree-link").click()');
      await waitForElement('.tree-date');
      assert.equal(await page.run('document.querySelector(".tree-date").textContent'), '634 million years ago');
      assert.equal(await page.run('document.documentElement.scrollWidth'), 320);
      await go('#/tree?step=11');
      await waitForElement('.protein-row');
      assert.equal(await page.run('document.querySelector(".tree-count").textContent'), '1 ancestral branch');
      await page.run('document.querySelector(".tree-play").click()');
      await ready();
      assert.equal(await page.run('document.querySelector(".tree-play").textContent'), 'Pause');
      await page.run('document.querySelector(".tree-play").click()');
      assert.equal(await page.run('document.querySelector(".tree-play").textContent'), 'Travel back');
      await page.run(`(() => {
        const r = document.querySelector(".tree-track input");
        r.value = 9.95; r.dispatchEvent(new Event("input")); r.dispatchEvent(new Event("change"));
      })()`);
      assert.equal(await page.run('location.hash'), '#/tree?stop=10');
      assert.equal(await page.run('document.querySelector(".tree-date").textContent'), '1.08 billion years ago');

      await go('#/tree');
      await page.run('document.querySelector(".tree-cells").click()');
      await waitForElement('.cell-pair');
      assert.equal(await page.run('location.hash'), '#/cells?a=human&b=ecoli');
      assert.deepEqual(await page.run('Array.from(document.querySelectorAll(".cell-pair select"), s => [s.value, s.options.length])'), [['human', 14], ['ecoli', 14]]);
      assert.equal(await page.run('document.querySelectorAll(".cell-side canvas").length'), 2);
      const cellImages = 'Array.from(document.querySelectorAll(".cell-side canvas"), c => c.toDataURL())';
      const beforeTurn = await page.run(cellImages) as string[];
      await page.run('document.querySelector(".cell-side canvas").dispatchEvent(new KeyboardEvent("keydown", {key:"ArrowRight"}))');
      const afterTurn = await page.run(cellImages) as string[];
      assert.ok(beforeTurn.every((image, i) => image !== afterTurn[i]));
      await page.run('document.querySelector(".cell-instructions button").click()');
      assert.ok(await page.run('document.querySelector(".cell-side canvas").toDataURL()') === beforeTurn[0]);
      const kinds = 'Array.from(document.querySelectorAll(".cell-kind"), k => k.textContent)';
      assert.deepEqual(await page.run(kinds), ['Eukaryote', 'Prokaryote']);
      for (const [side, id] of [[0, 'archaeon'], [1, 'pine']] as const) {
        await page.run(`(() => {
          const s = document.querySelectorAll(".cell-pair select")[${side}];
          s.value = "${id}"; s.dispatchEvent(new Event("change"));
        })()`);
      }
      assert.deepEqual(await page.run(kinds), ['Prokaryote', 'Eukaryote']);
      await go('#/tree?a=pine&b=archaeon');
      await page.run('document.querySelector(".tree-cells").click()');
      await waitForElement('.cell-pair');
      assert.equal(await page.run('location.hash'), '#/cells?a=pine&b=archaeon');
      const explanations = new Set<string>();
      for (const feature of ['energy', 'dna', 'boundary', 'ribosomes']) {
        await page.run(`document.querySelector("[data-feature=${feature}]").click()`);
        assert.equal(await page.run('document.querySelector("[data-feature][aria-pressed=true]").dataset.feature'), feature);
        explanations.add(String(await page.run('document.querySelector(".cell-explanation").textContent')));
        assert.equal(await page.run('document.documentElement.scrollWidth'), 320);
      }
      assert.equal(explanations.size, 4);
      assert.equal(await page.run('location.hash'), '#/cells?a=pine&b=archaeon&feature=ribosomes');
      await page.run('document.querySelector(".cell-zoom").click()');
      await waitForElement('.ribo-panel');
      assert.equal(await page.run('location.hash'), '#/cells?a=pine&b=archaeon&zoom=ribosome');
      assert.equal(await page.run('document.documentElement.scrollWidth'), 320);
      assert.deepEqual(await page.run('Array.from(document.querySelectorAll(".ribo-source"), s=>s.textContent)'),
        ['Spinach chloroplast template ↗', 'AlphaFold prediction ↗']);
      await page.run('document.querySelector(".ribo-enter button").click()');
      await waitForElement('.ribo-compare:not([hidden])');
      await page.run(`document.querySelector('[aria-label="Reset both views"]').click()`);
      const plots = 'Array.from(document.querySelectorAll(".ribo-panel canvas"), c => c.toDataURL())';
      const original = await page.run(plots) as string[];
      assert.equal(original.length,2);
      await page.run('document.querySelector(".ribo-panel canvas").dispatchEvent(new KeyboardEvent("keydown", {key:"ArrowLeft"}))');
      await sleep(250);
      const rotated = await page.run(plots) as string[];
      assert.ok(original.every((image,i) => image !== rotated[i]));
      await page.run('document.querySelector(".ribo-actions button:last-child").click()');
      assert.match(String(await page.run('document.querySelector(".ribo-fact").textContent')), /All 14 species/);
      assert.equal(await page.run('new Set(Array.from(document.querySelectorAll(".ribo-letter strong"), el => el.textContent)).size'), 1);
      await page.run('document.querySelector(".ribo-actions button").click()');
      assert.equal(await page.run('new Set(Array.from(document.querySelectorAll(".ribo-letter strong"), el => el.textContent)).size'), 2);
      assert.equal(await page.run('document.documentElement.scrollWidth'), 320);
      await page.run('document.querySelector(".ribo-back").click()');
      await waitForElement('.cell-pair');
      assert.equal(await page.run('location.hash'), '#/cells?a=pine&b=archaeon&feature=ribosomes');
      await page.run('document.querySelector(".cell-protein").click()');
      await waitForElement('.protein-record[open]');
      assert.equal(await page.run('location.hash'), '#/tree?a=pine&view=protein');
      await page.run(`(() => {
        performance.clearResourceTimings();
        const ctx = CanvasRenderingContext2D.prototype, put = ctx.putImageData;
        window.paints = 0;
        ctx.putImageData = function (...args) {
          if (this.canvas.closest('.ribo-panel')) window.paints++;
          return put.apply(this, args);
        };
        window.restorePaint = () => { ctx.putImageData = put; };
        document.querySelector(".protein-zoom").click();
      })()`);
      await waitForElement('.ribo-panel');
      await ready();
      assert.equal(await page.run('window.restorePaint(); window.paints'), 2);
      assert.deepEqual(await page.run(`performance.getEntriesByType('resource')
        .filter(e => e.name.endsWith('life.json') || e.name.endsWith('tree-examples.json')).map(e => e.name)`), []);
      assert.equal(await page.run('location.hash'), '#/cells?a=pine&b=human&zoom=protein');
      // Moving only the ring must match a fresh render of the new selection.
      assert.deepEqual(await page.run(`(async () => {
        const capture = () => ${plots};
        const before = capture();
        document.querySelector('.ribo-actions button').click();
        const stepped = capture();
        document.querySelector('[aria-label="Zoom in"]').click();
        await new Promise(requestAnimationFrame);
        document.querySelector('[aria-label="Reset both views"]').click();
        return capture().map((image, i) => image === stepped[i] && image !== before[i]);
      })()`), [true, true]);
    } finally { await page.send('Emulation.clearDeviceMetricsOverride'); }
    await go('#/tree?a=human');
    await waitForElement('.tree-family:not([hidden])');
    await page.run('document.querySelector(".tree-family").click()');
    await ready();
    assert.ok(await shows(/When our branches met again/));
    await page.run('document.querySelector(".atlas-flow").focus()');
    await key('Enter');
    await waitForElement('.trace-grid');
    assert.ok(await shows(/A on 358 of 5,008/));
    await page.run('document.querySelector(".trace-detail + a").click()');
    await ready();
    assert.equal(await page.run('location.hash'), '#/change?step=4&gen=80');
    await go('#/change?step=5');
    await waitForElement('[data-clock-source=illustration]');
    await go('#/humans?view=anatomy&model=faces');
    await page.run('Promise.all([...document.querySelectorAll(".portraits img")].map(i => i.decode()))');
    assert.equal(await page.run('document.querySelector(".human-evidence")'), null);
    await go('#/skulls');
    await waitForElement('.skull-story[data-scans=ready]', 15000);
    await go('#/cell');
    assert.ok(await shows(/Explore a cell/));
    await go('#/genomes');
    await waitForElement('.life-total');
    assert.equal(await page.run('location.hash'), '#/life');
    await go('#/compare?a=human&b=ecoli');
    await waitForElement('.life-total');
    assert.ok(await shows(/4.2 billion years ago/));
    await go('#/human/11/gene/HBB');
    assert.ok(await shows(/needs the full genome collection/));
    // A page that is not a chapter makes no claim, so it carries no list of limits either.
    assert.equal(await page.run('document.querySelector("#limits").childElementCount'), 0);
    assert.equal(await page.run('document.querySelectorAll("link[rel=stylesheet]").length'), 1);
    assert.deepEqual(await page.run('performance.getEntriesByType("resource").filter(r => r.name.includes("/data/") || r.responseStatus >= 400).map(r => r.name)'), []);
    // A fresh deep link must load its own styles without visiting Home first.
    await snapshot();
    await page.send('Page.navigate', { url: base + '/preview/?direct#/life?species=ecoli' });
    await ready();
    await waitForElement('.life-total');
    assert.equal(await page.run('getComputedStyle(document.querySelector(".life-total")).marginTop'), '6px');
    assert.deepEqual(await page.run('performance.getEntriesByType("resource").filter(r => r.name.includes("/data/") || r.responseStatus >= 400).map(r => r.name)'), []);
    assert.deepEqual(take(), []);
  } finally {
    await snapshot();
    await page.send('Page.navigate', { url: base + '/#/' });
    await ready();
  }
});
