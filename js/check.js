// Checks data from the network against a schema, so its TypeScript type is earned, not assumed.
// Everything the app fetches as JSON goes through `parse`. No library: the browser loads these files as they are.
/** Thrown when data does not have the shape the code expects. */
export class DataError extends Error {
    name = 'DataError';
}
const fail = (path, want, v) => {
    const got = v === null ? 'null' : Array.isArray(v) ? 'an array' : typeof v;
    throw new DataError(`${path || 'value'}: expected ${want}, got ${got}`);
};
export const str = (v, p) => (typeof v === 'string' ? v : fail(p, 'a string', v));
export const num = (v, p) => (typeof v === 'number' && Number.isFinite(v) ? v : fail(p, 'a number', v));
export const int = (v, p) => (Number.isInteger(v) ? v : fail(p, 'a whole number', v));
export const bool = (v, p) => (typeof v === 'boolean' ? v : fail(p, 'true or false', v));
/** One of a fixed set of strings or numbers. */
export function oneOf(...values) {
    return (v, p) => (values.includes(v) ? v : fail(p, `one of ${values.join(', ')}`, v));
}
export function arr(item) {
    return (v, p) => (Array.isArray(v) ? v.map((x, i) => item(x, `${p}[${String(i)}]`)) : fail(p, 'an array', v));
}
/** A fixed-length array; extra items are allowed and ignored, so files can grow new columns. */
export function tuple(...items) {
    return (v, p) => {
        if (!Array.isArray(v) || v.length < items.length)
            return fail(p, `an array of ${String(items.length)}`, v);
        return items.map((s, i) => s(v[i], `${p}[${String(i)}]`));
    };
}
export function record(value) {
    return (v, p) => {
        if (typeof v !== 'object' || v === null || Array.isArray(v))
            return fail(p, 'an object', v);
        const out = {};
        for (const [k, x] of Object.entries(v))
            out[k] = value(x, `${p}.${k}`);
        return out;
    };
}
export const optional = (s) => ({ optional: s });
/** An object with these fields. Fields not listed are allowed and dropped. */
export function obj(fields) {
    return (v, p) => {
        if (typeof v !== 'object' || v === null || Array.isArray(v))
            return fail(p, 'an object', v);
        const src = v, out = {};
        for (const [k, s] of Object.entries(fields)) {
            const x = src[k];
            if (typeof s === 'function')
                out[k] = s(x, `${p}.${k}`);
            else if (x !== undefined && x !== null)
                out[k] = s.optional(x, `${p}.${k}`);
        }
        return out;
    };
}
export const nullable = (s) => (v, p) => (v === null ? null : s(v, p));
/** Checks parsed JSON against a schema. `what` names the source in error messages. */
export const parse = (schema, value, what) => schema(value, what);
//# sourceMappingURL=check.js.map