// The schema checks every fetched JSON file goes through (web/src/check.ts): what they accept, what they
// return, and that a file of the wrong shape is refused with a message saying where.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DataError, arr, bool, int, nullable, num, obj, oneOf, optional, parse, record, str, tuple } from '../../web/src/check.ts';

const refused = (f: () => unknown, message: string): void => {
  assert.throws(f, (e: unknown) => e instanceof DataError && e.name === 'DataError' && e.message === message);
};

test('values of the right shape come back as they are', () => {
  const gene = obj({ n: str, s: int, w: num, ok: bool, b: oneOf('protein_coding', 'lncRNA'), tags: arr(str),
    at: tuple(str, int), extra: record(int), note: optional(str), alias: optional(str), up: nullable(int) });
  const v = { n: 'FOXP2', s: 3, w: 0.5, ok: true, b: 'lncRNA', tags: ['a'], at: ['7', 10, 'more'], extra: { x: 1 }, note: 'hi', alias: null, up: null, dropped: 1 };
  assert.deepEqual(parse(gene, v, 'gene.json'),
    { n: 'FOXP2', s: 3, w: 0.5, ok: true, b: 'lncRNA', tags: ['a'], at: ['7', 10], extra: { x: 1 }, note: 'hi', up: null });
});

test('a value of the wrong shape is refused, saying where and what it was', () => {
  refused(() => parse(str, 5, ''), 'value: expected a string, got number');
  refused(() => parse(num, Infinity, 'x'), 'x: expected a number, got number');
  refused(() => parse(int, 1.5, 'x'), 'x: expected a whole number, got number');
  refused(() => parse(bool, 'yes', 'x'), 'x: expected true or false, got string');
  refused(() => parse(oneOf('a', 1), 'b', 'x'), 'x: expected one of a, 1, got string');
  refused(() => parse(arr(int), { length: 1 }, 'x'), 'x: expected an array, got object');
  refused(() => parse(arr(int), [1, 'two'], 'x'), 'x[1]: expected a whole number, got string');
  refused(() => parse(tuple(str, int), ['a'], 'x'), 'x: expected an array of 2, got an array');
  refused(() => parse(record(int), [1], 'x'), 'x: expected an object, got an array');
  refused(() => parse(record(int), { a: null }, 'x'), 'x.a: expected a whole number, got null');
  refused(() => parse(obj({ n: str }), null, 'f.json'), 'f.json: expected an object, got null');
  refused(() => parse(obj({ n: str }), {}, 'f.json'), 'f.json.n: expected a string, got undefined');
  refused(() => parse(obj({ n: optional(str) }), { n: 1 }, 'f.json'), 'f.json.n: expected a string, got number');
});
