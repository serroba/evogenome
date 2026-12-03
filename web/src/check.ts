// Checks data from the network against a schema, so its TypeScript type is earned, not assumed.
// Everything the app fetches as JSON goes through `parse`. No library: the browser loads these files as they are.

/** Thrown when data does not have the shape the code expects. */
export class DataError extends Error {
  override name = 'DataError';
}

/** A schema: checks a value and returns it typed, or throws DataError saying where it went wrong. */
export type Schema<T> = (v: unknown, path: string) => T;
/** The type a schema checks for. */
export type Infer<S> = S extends Schema<infer T> ? T : never;

const fail = (path: string, want: string, v: unknown): never => {
  const got = v === null ? 'null' : Array.isArray(v) ? 'an array' : typeof v;
  throw new DataError(`${path || 'value'}: expected ${want}, got ${got}`);
};

export const str: Schema<string> = (v, p) => (typeof v === 'string' ? v : fail(p, 'a string', v));
export const num: Schema<number> = (v, p) => (typeof v === 'number' && Number.isFinite(v) ? v : fail(p, 'a number', v));
export const int: Schema<number> = (v, p) => (Number.isInteger(v) ? (v as number) : fail(p, 'a whole number', v));
export const bool: Schema<boolean> = (v, p) => (typeof v === 'boolean' ? v : fail(p, 'true or false', v));

/** One of a fixed set of strings or numbers. */
export function oneOf<const T extends readonly (string | number)[]>(...values: T): Schema<T[number]> {
  return (v, p) => (values.includes(v as T[number]) ? (v as T[number]) : fail(p, `one of ${values.join(', ')}`, v));
}

export function arr<T>(item: Schema<T>): Schema<T[]> {
  return (v, p) => (Array.isArray(v) ? v.map((x: unknown, i) => item(x, `${p}[${String(i)}]`)) : fail(p, 'an array', v));
}

type Tuple<S extends readonly Schema<unknown>[]> = { -readonly [K in keyof S]: Infer<S[K]> };
/** A fixed-length array; extra items are allowed and ignored, so files can grow new columns. */
export function tuple<const S extends readonly Schema<unknown>[]>(...items: S): Schema<Tuple<S>> {
  return (v, p) => {
    if (!Array.isArray(v) || v.length < items.length) return fail(p, `an array of ${String(items.length)}`, v);
    return items.map((s, i) => s(v[i], `${p}[${String(i)}]`)) as Tuple<S>;
  };
}

export function record<T>(value: Schema<T>): Schema<Record<string, T>> {
  return (v, p) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) return fail(p, 'an object', v);
    const out: Record<string, T> = {};
    for (const [k, x] of Object.entries(v)) out[k] = value(x, `${p}.${k}`);
    return out;
  };
}

/** Marks a field of `obj` that may be missing (or null). Missing comes back as undefined. */
export interface Optional<T> { optional: Schema<T> }
export const optional = <T>(s: Schema<T>): Optional<T> => ({ optional: s });

type Fields = Record<string, Schema<unknown> | Optional<unknown>>;
type Obj<F extends Fields> = { [K in keyof F as F[K] extends Optional<unknown> ? never : K]: Infer<F[K]> } & {
  [K in keyof F as F[K] extends Optional<unknown> ? K : never]?: F[K] extends Optional<infer T> ? T : never;
};
/** An object with these fields. Fields not listed are allowed and dropped. */
export function obj<F extends Fields>(fields: F): Schema<Obj<F>> {
  return (v, p) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) return fail(p, 'an object', v);
    const src = v as Record<string, unknown>, out: Record<string, unknown> = {};
    for (const [k, s] of Object.entries(fields)) {
      const x = src[k];
      if (typeof s === 'function') out[k] = s(x, `${p}.${k}`);
      else if (x !== undefined && x !== null) out[k] = s.optional(x, `${p}.${k}`);
    }
    return out as Obj<F>;
  };
}

export const nullable = <T>(s: Schema<T>): Schema<T | null> => (v, p) => (v === null ? null : s(v, p));

/** Checks parsed JSON against a schema. `what` names the source in error messages. */
export const parse = <T>(schema: Schema<T>, value: unknown, what: string): T => schema(value, what);
