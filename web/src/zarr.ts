// A small reader for the Zarr v3 stores written by `evo zarr` (rust/evo/src/zarr.rs).
//
// Supports exactly what we write: uint32 arrays stored as one shard (`sharding_indexed`, index at the
// start), inner chunks encoded as little-endian bytes then gzip. Reading a box fetches the shard index once
// (one byte-range request), then only the inner chunks the box touches, each unpacked with the browser's
// own DecompressionStream. Anything else in the metadata is refused, not guessed at.

import { arr, int, nullable, obj, oneOf, optional, parse, record, str, type Infer, type Schema } from './check.ts';

// Only the fields this reader needs; `open` then checks they describe a layout it supports.
const named = <T>(config: Schema<T>) => obj({ name: str, configuration: optional(config) });
const bytesConfig = obj({ endian: optional(str) });
const metaSchema = obj({
  zarr_format: int, node_type: oneOf('group', 'array'),
  attributes: optional(record((v: unknown) => v)),
  shape: optional(arr(int)), data_type: optional(str), fill_value: optional(nullable(int)),
  chunk_grid: optional(obj({ name: str, configuration: obj({ chunk_shape: arr(int) }) })),
  chunk_key_encoding: optional(obj({ name: str, configuration: optional(obj({ separator: optional(str) })) })),
  codecs: optional(arr(named(obj({
    chunk_shape: arr(int), index_location: str,
    index_codecs: arr(named(bytesConfig)), codecs: arr(named(bytesConfig)),
  })))),
});
type Metadata = Infer<typeof metaSchema>;
/** An open array: what `read` needs to find and unpack its chunks. */
export interface ZarrArray { url: string; shape: number[]; chunk: number[]; grid: number[]; fill: number; attributes: Record<string, unknown> }

const nodes = new Map<string, Promise<Metadata>>();
const indexes = new Map<string, Promise<DataView>>();
const blocks = new Map<string, Promise<Uint32Array | null>>();
const MAX_BLOCKS = 400;

function node(url: string): Promise<Metadata> {
  let p = nodes.get(url);
  if (!p) {
    p = fetch(`${url}/zarr.json`).then(async (r) => {
      if (!r.ok) throw new Error(`${url}/zarr.json: ${String(r.status)}`);
      return parse(metaSchema, await r.json(), `${url}/zarr.json`);
    }).catch((e: unknown) => { nodes.delete(url); throw e; });
    nodes.set(url, p);
  }
  return p;
}

async function range(url: string, start: number, length: number): Promise<Uint8Array<ArrayBuffer>> {
  const r = await fetch(url, { headers: { Range: `bytes=${String(start)}-${String(start + length - 1)}` } });
  if (!r.ok) throw new Error(`${url}: ${String(r.status)}`);
  const buf = new Uint8Array(await r.arrayBuffer());
  return r.status === 206 ? buf : buf.slice(start, start + length);   // a server that ignores Range sends it all
}

async function gunzip(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** The attributes of a group (or array). */
export async function attributes(url: string): Promise<Record<string, unknown>> { return (await node(url)).attributes ?? {}; }

/** Opens an array: checks the metadata is a layout this reader understands. */
export async function open(url: string): Promise<ZarrArray> {
  const m = await node(url);
  const shard = m.codecs?.[0], inner = shard?.configuration, shape = m.shape, outer = m.chunk_grid?.configuration.chunk_shape;
  const ok = m.zarr_format === 3 && m.node_type === 'array' && m.data_type === 'uint32' && shape && outer && inner
    && m.chunk_grid?.name === 'regular' && m.chunk_key_encoding?.configuration?.separator === '/'
    && m.codecs?.length === 1 && shard.name === 'sharding_indexed' && inner.index_location === 'start'
    && inner.index_codecs.length === 1 && inner.index_codecs[0]?.name === 'bytes'
    && inner.codecs.length === 2 && inner.codecs[0]?.name === 'bytes' && inner.codecs[0].configuration?.endian === 'little'
    && inner.codecs[1]?.name === 'gzip'
    && outer.length === shape.length && inner.chunk_shape.length === shape.length
    && outer.every((s, d) => s >= (shape[d] ?? 0));   // one shard holds everything
  if (ok !== true) throw new Error(`${url}: not a layout this reader supports`);
  const chunk = inner.chunk_shape, grid = outer.map((s, d) => s / (chunk[d] ?? 1));
  return { url, shape, chunk, grid, fill: m.fill_value ?? 0, attributes: m.attributes ?? {} };
}

const shardUrl = (a: ZarrArray): string => `${a.url}/c/${a.shape.map(() => 0).join('/')}`;
function shardIndex(a: ZarrArray): Promise<DataView> {
  let p = indexes.get(a.url);
  if (!p) {
    const n = a.grid.reduce((x, y) => x * y, 1);
    p = range(shardUrl(a), 0, n * 16)
      .then((b) => new DataView(b.buffer, b.byteOffset, b.byteLength))
      .catch((e: unknown) => { indexes.delete(a.url); throw e; });
    indexes.set(a.url, p);
  }
  return p;
}

/** One inner chunk as a Uint32Array in C order, or null if it holds only the fill value. */
function block(a: ZarrArray, at: number[]): Promise<Uint32Array | null> {
  const key = `${a.url}|${at.join(',')}`;
  const cached = blocks.get(key);
  if (cached) { blocks.delete(key); blocks.set(key, cached); return cached; }
  const p = shardIndex(a).then(async (index) => {
    const k = at.reduce((acc, c, d) => acc * (a.grid[d] ?? 1) + c, 0);
    const lo = index.getUint32(k * 16, true), hi = index.getUint32(k * 16 + 4, true);
    if (lo === 0xffffffff && hi === 0xffffffff) return null;
    const offset = hi * 2 ** 32 + lo, length = Number(index.getBigUint64(k * 16 + 8, true));
    const raw = await gunzip(await range(shardUrl(a), offset, length));
    const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength), out = new Uint32Array(raw.byteLength / 4);
    for (let i = 0; i < out.length; i++) out[i] = view.getUint32(i * 4, true);
    return out;
  }).catch((e: unknown) => { blocks.delete(key); throw e; });
  blocks.set(key, p);
  for (const old of blocks.keys()) { if (blocks.size <= MAX_BLOCKS) break; blocks.delete(old); }
  return p;
}

/**
 * Reads the box [from[d], to[d]) of an array, in C order. Only the chunks it touches are fetched.
 */
export async function read(a: ZarrArray, from: readonly number[], to: readonly number[]): Promise<{ data: Uint32Array; shape: number[] }> {
  if (from.length !== a.shape.length || to.length !== a.shape.length) throw new Error(`${a.url}: a box needs ${String(a.shape.length)} dimensions`);
  // every per-dimension array below has length dims, so `at(x, d)` only guards the type checker
  const at = (x: readonly number[], d: number): number => x[d] ?? 0;
  const dims = a.shape.length, shape = from.map((f, d) => Math.max(0, Math.min(at(to, d), at(a.shape, d)) - f));
  const out = new Uint32Array(shape.reduce((x, y) => x * y, 1)).fill(a.fill);
  if (out.length === 0) return { data: out, shape };
  const lo = from.map((f, d) => Math.floor(f / at(a.chunk, d))), hi = shape.map((s, d) => Math.floor((at(from, d) + s - 1) / at(a.chunk, d)));
  const todo: number[][] = [];
  const walk = (d: number, pos: number[]): void => {
    if (d === dims) { todo.push(pos.slice()); return; }
    for (let c = at(lo, d); c <= at(hi, d); c++) { pos[d] = c; walk(d + 1, pos); }
  };
  walk(0, []);
  await Promise.all(todo.map(async (pos) => {
    const b = await block(a, pos);
    if (!b) return;
    // copy the overlap of this chunk and the box
    const start = pos.map((c, d) => Math.max(at(from, d), c * at(a.chunk, d)));
    const stop = pos.map((c, d) => Math.min(at(from, d) + at(shape, d), (c + 1) * at(a.chunk, d)));
    const idx = start.slice();
    for (;;) {
      let src = 0, dst = 0;
      for (let d = 0; d < dims; d++) {
        src = src * at(a.chunk, d) + (at(idx, d) - at(pos, d) * at(a.chunk, d));
        dst = dst * at(shape, d) + (at(idx, d) - at(from, d));
      }
      out[dst] = b[src] ?? a.fill;
      let d = dims - 1;
      while (d >= 0 && (idx[d] = at(idx, d) + 1) >= at(stop, d)) { idx[d] = at(start, d); d--; }
      if (d < 0) break;
    }
  }));
  return { data: out, shape };
}
