import { test } from 'node:test';
import assert from 'node:assert/strict';
import { collect, onRequest } from '../../functions/telemetry.ts';
import { isProduction } from '../../web/src/telemetry-schema.ts';

const origin = 'https://evogenome.bio';
const event = { name: 'page.load', ms: 1234, chapter: 'tree' };
const batch = { device: 'small', release: '0123456789ab', events: [event] };
const env = { HONEYCOMB_INGEST_KEY: 'fake-test-key' };
function post(input: unknown, headers: Record<string, string> = {}, host = origin): Request {
  const body = typeof input === 'string' ? input : JSON.stringify(input);
  return new Request(host + '/telemetry', {
    method: 'POST', body,
    headers: { origin: host, 'content-type': 'application/json', 'content-length': String(Buffer.byteLength(body)), ...headers },
  });
}

test('only the two production origins can report', () => {
  assert.ok(isProduction(origin) && isProduction('https://www.evogenome.bio'));
  for (const url of ['http://evogenome.bio', 'https://evogenome.bio.example', 'https://evogenome.pages.dev',
    'https://serroba.github.io', 'http://localhost:8000', 'null']) assert.ok(!isProduction(url));
});

test('Pages accepts only same-origin, bounded batches with known dimensions', async () => {
  const invalid: [Request, number][] = [
    [new Request(origin + '/telemetry'), 405],
    [post(batch, { origin: 'https://other.example' }), 403],
    [post(batch, {}, 'https://evogenome.pages.dev'), 403],
    [post(batch, { 'content-type': 'text/plain' }), 415],
    [post(batch, { 'content-encoding': 'gzip' }), 415],
    [post(batch, { 'content-length': '' }), 413], [post('x'.repeat(2049)), 413],
    [post('{'), 400], [post(null), 400], [post({ ...batch, release: 'latest' }), 400],
    [post({ ...batch, device: 'browser' }), 400], [post({ ...batch, events: [] }), 400],
    [post({ ...batch, events: Array.from({ length: 9 }, () => event) }), 400],
  ];
  const frame = { blockingMs: 56, scriptMs: 98, source: 'protein' };
  for (const bad of [{ name: 'secret' }, { chapter: 'tree?gene=HBB' }, { ms: -1 }, { ms: 2.5 }, { ms: 60001 },
    { frame }, { resource: 'cell' }, { name: 'error.resource', resource: '/secret.svg' },
    { name: 'render.slow_frame', frame: { ...frame, source: 'secret.js' } },
    { name: 'render.slow_frame', frame: { ...frame, blockingMs: '56' } },
    { name: 'render.slow_frame', frame: { ...frame, startMs: 'secret' } },
    { name: 'render.slow_frame', frame: { ...frame, beforeRenderMs: -1 } },
    { name: 'render.slow_frame', frame: { ...frame, scriptMs: 60001 } }]) {
    invalid.push([post({ ...batch, events: [event, { ...event, ...bad }] }), 400]);
  }
  for (const [request, status] of invalid) {
    assert.equal((await collect({ request, env }, () => assert.fail('forwarded invalid batch'))).status, status);
  }
  assert.equal((await onRequest({ request: post(batch), env: {} })).status, 503);
});

test('OTLP carries the release, duration and error category without visitor-controlled fields or headers', async () => {
  const request = post({ ...batch, url: 'sensitive', events: [
    { ...event, search: 'sensitive' }, { ...event, name: 'error.script', ms: 0, message: 'sensitive' },
    { ...event, name: 'error.resource', ms: 0, resource: 'portrait', url: 'sensitive' },
    { ...event, name: 'render.slow_frame', frame: { source: 'clock', scriptMs: 9, blockingMs: 0, startMs: 8, beforeRenderMs: 549, url: 'sensitive' } },
  ] }, { cookie: 'sensitive', referer: 'sensitive', 'x-forwarded-for': 'sensitive' });
  let outbound: Request | undefined;
  const result = await collect({ request, env }, (url, options) => {
    outbound = new Request(url, options);
    return Promise.resolve(new Response('upstream response'));
  });
  assert.equal(result.status, 204);
  assert.equal(await result.text(), '');
  assert.ok(outbound);
  assert.equal(outbound.url, 'https://api.honeycomb.io/v1/traces');
  assert.equal(outbound.redirect, 'manual');
  assert.equal(outbound.headers.get('x-honeycomb-team'), env.HONEYCOMB_INGEST_KEY);
  assert.deepEqual([...outbound.headers.keys()], ['content-type', 'x-honeycomb-team']);
  const json = await outbound.text();
  assert.doesNotMatch(json, /sensitive|fake-test-key/);
  assert.match(json, /evogenome-web/);
  assert.match(json, /0123456789ab/);
  const spans = (JSON.parse(json) as { resourceSpans: [{ scopeSpans: [{ spans: {
    name: string; startTimeUnixNano: string; endTimeUnixNano: string; attributes: { key: string; value: unknown }[];
    status: { code: number }; traceId: string; spanId: string;
  }[] }] }] }).resourceSpans[0].scopeSpans[0].spans;
  const [load, error] = spans;
  assert.ok(load && error);
  assert.deepEqual(spans.map(s => s.name), ['page.load', 'error.script', 'error.resource', 'render.slow_frame']);
  assert.deepEqual(spans[2]?.attributes.find(a => a.key === 'app.resource.kind')?.value, { stringValue: 'portrait' });
  assert.deepEqual(spans[3]?.attributes.filter(a => a.key.startsWith('app.frame.')), [
    { key: 'app.frame.longest_script', value: { stringValue: 'clock' } },
    { key: 'app.frame.blocking_ms', value: { intValue: '0' } },
    { key: 'app.frame.script_ms', value: { intValue: '9' } },
    { key: 'app.frame.start_ms', value: { intValue: '8' } },
    { key: 'app.frame.before_render_ms', value: { intValue: '549' } },
  ]);
  assert.equal(BigInt(load.endTimeUnixNano) - BigInt(load.startTimeUnixNano), 1234000000n);
  assert.match(load.traceId, /^[0-9a-f]{32}$/);
  assert.match(load.spanId, /^[0-9a-f]{16}$/);
  assert.notEqual(load.traceId, error.traceId);
  assert.equal(error.status.code, 2);
});

test('frames from older pages still work and missing render times stay absent', async () => {
  const frame = { source: 'other', scriptMs: 16, blockingMs: 0 };
  const older = { ...event, name: 'render.slow_frame', ms: 561, frame };
  const request = post({ ...batch, events: [older, { ...older, frame: { ...frame, startMs: 0 } }] });
  let sent = '';
  const result = await collect({ request, env }, async (url, options) => {
    sent = await new Request(url, options).text();
    return new Response(null, { status: 204 });
  });
  assert.equal(result.status, 204);
  assert.equal(sent.match(/app\.frame\.start_ms/g)?.length, 1);
  assert.doesNotMatch(sent, /app\.frame\.before_render_ms/);
});

test('Honeycomb redirects and failures stay private and are never followed or retried', async () => {
  for (const fail of [
    () => Promise.resolve(Response.redirect('https://other.example/', 307)),
    () => Promise.reject(new Error('timeout')),
    () => Promise.resolve(new Response('details', { status: 401 })),
  ]) {
    let calls = 0;
    const response = await collect({ request: post(batch), env }, () => { calls++; return fail(); });
    assert.equal(calls, 1);
    assert.equal(response.status, 502);
    assert.equal(await response.text(), '');
  }
});
