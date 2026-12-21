// Cloudflare Pages Function. Construct fresh OTLP spans, never proxy visitor requests or headers.
import { batchSize, isProduction, isReading, isRelease } from '../web/src/telemetry-schema.ts';
import type { Reading } from '../web/src/telemetry-schema.ts';

interface Context { request: Request; env: { HONEYCOMB_INGEST_KEY?: string } }
const attribute = (key: string, stringValue: string) => ({ key, value: { stringValue } });
const timing = (key: string, ms: number | undefined) =>
  ms === undefined ? [] : [{ key: 'app.frame.' + key, value: { intValue: String(ms) } }];
const randomId = () => crypto.randomUUID().replaceAll('-', '');
const reply = (status: number) => new Response(null, { status, headers: { 'Cache-Control': 'no-store' } });

function span({ name, chapter, ms, resource, frame }: Reading, device: string, now: number) {
  const error = name.startsWith('error.');
  return {
    traceId: randomId(), spanId: randomId().slice(0, 16), name, kind: 1,
    startTimeUnixNano: String(now - ms) + '000000', endTimeUnixNano: String(now) + '000000',
    attributes: [attribute('app.chapter', chapter), attribute('app.viewport', device),
      ...(resource ? [attribute('app.resource.kind', resource)] : []),
      ...(frame ? [attribute('app.frame.longest_script', frame.source),
        ...timing('blocking_ms', frame.blockingMs), ...timing('script_ms', frame.scriptMs),
        ...timing('start_ms', frame.startMs), ...timing('before_render_ms', frame.beforeRenderMs)] : []),
      { key: 'error', value: { boolValue: error } }],
    status: { code: error ? 2 : 1 },
  };
}

export async function collect({ request, env }: Context, send: typeof fetch): Promise<Response> {
  const { origin } = new URL(request.url);
  const headers = request.headers;
  if (request.method !== 'POST') return reply(405);
  if (!isProduction(origin) || headers.get('Origin') !== origin) return reply(403);
  if (headers.get('Content-Type') !== 'application/json' || headers.has('Content-Encoding')) return reply(415);
  // Pages sets Content-Length from the incoming body. Decline unbounded/chunked uploads.
  const size = Number(headers.get('Content-Length'));
  if (!Number.isInteger(size) || size < 1 || size > 2048) return reply(413);
  const body: unknown = await request.json().catch(() => null);
  if (typeof body !== 'object' || body === null ||
      !('release' in body) || !isRelease(body.release) ||
      !('device' in body) || (body.device !== 'small' && body.device !== 'large') ||
      !('events' in body) || !Array.isArray(body.events) || body.events.length < 1 ||
      body.events.length > batchSize || !body.events.every(isReading)) return reply(400);
  const key = env.HONEYCOMB_INGEST_KEY;
  if (!key) return reply(503);
  const { device, release, events } = body;
  const now = Date.now();
  const resourceSpans = [{
    resource: { attributes: [attribute('service.name', 'evogenome-web'), attribute('service.version', release),
      attribute('deployment.environment.name', 'production')] },
    scopeSpans: [{ scope: { name: 'evogenome.web' }, spans: events.map(event => span(event, device, now)) }],
  }];
  try {
    const result = await send('https://api.honeycomb.io/v1/traces', {
      // Pages does not support redirect: 'error' by default. Never forward the key to a redirect target.
      method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(5000),
      headers: { 'Content-Type': 'application/json', 'x-honeycomb-team': key },
      body: JSON.stringify({ resourceSpans }),
    });
    return reply(result.ok ? 204 : 502);
  } catch {
    return reply(502);
  }
}

export const onRequest = (context: Context): Promise<Response> => collect(context, fetch);
