// A small reader for the Zarr v3 stores written by `evo zarr` (rust/evo/src/zarr.rs).
//
// Supports exactly what we write: uint32 arrays stored as one shard (`sharding_indexed`, index at the
// start), inner chunks encoded as little-endian bytes then gzip. Reading a box fetches the shard index once
// (one byte-range request), then only the inner chunks the box touches, each unpacked with the browser's
// own DecompressionStream. Anything else in the metadata is refused, not guessed at.

const nodes = new Map();      // url -> Promise<metadata>
const indexes = new Map();    // array url -> Promise<DataView>
const blocks = new Map();     // chunk key -> Promise<Uint32Array | null>
const MAX_BLOCKS = 400;

function node(url) {
  if (!nodes.has(url)) {
    nodes.set(url, fetch(`${url}/zarr.json`).then((r) => {
      if (!r.ok) throw new Error(`${url}/zarr.json: ${r.status}`);
      return r.json();
    }).catch((e) => { nodes.delete(url); throw e; }));
  }
  return nodes.get(url);
}

async function range(url, start, length) {
  const r = await fetch(url, { headers: { Range: `bytes=${start}-${start + length - 1}` } });
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  const buf = new Uint8Array(await r.arrayBuffer());
  return r.status === 206 ? buf : buf.slice(start, start + length);   // a server that ignores Range sends it all
}

async function gunzip(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** The attributes of a group (or array). */
export async function attributes(url) { return (await node(url)).attributes || {}; }

/** Opens an array: checks the metadata is a layout this reader understands. */
export async function open(url) {
  const m = await node(url);
  const shard = m.codecs?.[0];
  const inner = shard?.configuration;
  const ok = m.zarr_format === 3 && m.node_type === 'array' && m.data_type === 'uint32'
    && m.chunk_grid?.name === 'regular' && m.chunk_key_encoding?.configuration?.separator === '/'
    && m.codecs.length === 1 && shard.name === 'sharding_indexed' && inner.index_location === 'start'
    && inner.index_codecs.length === 1 && inner.index_codecs[0].name === 'bytes'
    && inner.codecs.length === 2 && inner.codecs[0].name === 'bytes' && inner.codecs[0].configuration?.endian === 'little'
    && inner.codecs[1].name === 'gzip'
    && m.chunk_grid.configuration.chunk_shape.every((s, d) => s >= m.shape[d]);   // one shard holds everything
  if (!ok) throw new Error(`${url}: not a layout this reader supports`);
  const chunk = inner.chunk_shape, grid = m.chunk_grid.configuration.chunk_shape.map((s, d) => s / chunk[d]);
  return { url, shape: m.shape, chunk, grid, fill: m.fill_value ?? 0, attributes: m.attributes || {} };
}

function shardIndex(a) {
  if (!indexes.has(a.url)) {
    const n = a.grid.reduce((x, y) => x * y, 1);
    indexes.set(a.url, range(`${a.url}/c/${a.shape.map(() => 0).join('/')}`, 0, n * 16)
      .then((b) => new DataView(b.buffer, b.byteOffset, b.byteLength))
      .catch((e) => { indexes.delete(a.url); throw e; }));
  }
  return indexes.get(a.url);
}

/** One inner chunk as a Uint32Array in C order, or null if it holds only the fill value. */
function block(a, at) {
  const key = `${a.url}|${at.join(',')}`;
  if (blocks.has(key)) { const p = blocks.get(key); blocks.delete(key); blocks.set(key, p); return p; }
  const p = shardIndex(a).then(async (index) => {
    const k = at.reduce((acc, c, d) => acc * a.grid[d] + c, 0);
    const lo = index.getUint32(k * 16, true), hi = index.getUint32(k * 16 + 4, true);
    if (lo === 0xffffffff && hi === 0xffffffff) return null;
    const offset = hi * 2 ** 32 + lo, length = Number(index.getBigUint64(k * 16 + 8, true));
    const raw = await gunzip(await range(`${a.url}/c/${a.shape.map(() => 0).join('/')}`, offset, length));
    const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength), out = new Uint32Array(raw.byteLength / 4);
    for (let i = 0; i < out.length; i++) out[i] = view.getUint32(i * 4, true);
    return out;
  }).catch((e) => { blocks.delete(key); throw e; });
  blocks.set(key, p);
  while (blocks.size > MAX_BLOCKS) blocks.delete(blocks.keys().next().value);
  return p;
}

/**
 * Reads the box [from[d], to[d]) of an array, in C order. Only the chunks it touches are fetched.
 * @returns {Promise<{data: Uint32Array, shape: number[]}>}
 */
export async function read(a, from, to) {
  const dims = a.shape.length, shape = from.map((f, d) => Math.max(0, Math.min(to[d], a.shape[d]) - f));
  const out = new Uint32Array(shape.reduce((x, y) => x * y, 1)).fill(a.fill);
  if (!out.length) return { data: out, shape };
  const lo = from.map((f, d) => Math.floor(f / a.chunk[d])), hi = shape.map((s, d) => Math.floor((from[d] + s - 1) / a.chunk[d]));
  const todo = [];
  const walk = (d, at) => {
    if (d === dims) { todo.push(at.slice()); return; }
    for (let c = lo[d]; c <= hi[d]; c++) { at[d] = c; walk(d + 1, at); }
  };
  walk(0, []);
  await Promise.all(todo.map(async (at) => {
    const b = await block(a, at);
    if (!b) return;
    // copy the overlap of this chunk and the box
    const start = at.map((c, d) => Math.max(from[d], c * a.chunk[d])), stop = at.map((c, d) => Math.min(from[d] + shape[d], (c + 1) * a.chunk[d]));
    const idx = start.slice();
    for (;;) {
      let src = 0, dst = 0;
      for (let d = 0; d < dims; d++) { src = src * a.chunk[d] + (idx[d] - at[d] * a.chunk[d]); dst = dst * shape[d] + (idx[d] - from[d]); }
      out[dst] = b[src];
      let d = dims - 1;
      while (d >= 0 && ++idx[d] >= stop[d]) { idx[d] = start[d]; d--; }
      if (d < 0) break;
    }
  }));
  return { data: out, shape };
}
