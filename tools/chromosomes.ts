// Build the two small, offline chromosome datasets. See web/chromosome-sources.md for inputs.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { parse } from '../web/src/check.ts';
import { lifeSchema } from '../web/src/life-model.ts';

const dir = process.argv[2];
assert.ok(dir, 'Pass a directory containing the source tables');
function read(name: string): string {
  const bytes = readFileSync(join(dir ?? '', name));
  return (name.endsWith('.gz') ? gunzipSync(bytes) : bytes).toString('utf8');
}
const library = parse(lifeSchema, JSON.parse(readFileSync('web/life.json', 'utf8')), 'life.json');
type Region = [number, number];
interface Track {
  length: number;
  bands: [number, string, string][];
  centromere?: Region;
}
const tracks: Record<string, Track> = {};
for (const [species, db, assembly] of [
  ['human', 'hg38', 'GCF_000001405.40'],
  ['mouse', 'mm39', 'GCF_000001635.27'],
  ['yeast', 'sacCer3', 'GCF_000146045.2'],
] as const) {
  const ref = library[species];
  assert.ok(ref?.accession === assembly);
  const bands =
    db === 'sacCer3'
      ? []
      : read(db + '.tsv')
          .trim()
          .split(/\r?\n/)
          .map(row => row.split('\t'));
  const locations =
    db === 'hg38'
      ? []
      : read(db === 'mm39' ? 'mm39.gaps.gz' : 'yeast.gz')
          .trim()
          .split(/\r?\n/)
          .map(row => row.split('\t'));
  for (const chr of ref.chromosomes) {
    if (chr.name === 'MT') continue;
    const name = 'chr' + chr.name;
    const track: Track = { length: chr.length, bands: [] };
    let from = 0;
    for (const [id, start, end, label, stain] of bands) {
      if (id !== name) continue;
      assert.ok(label && stain && Number(start) === from && Number(end) > from);
      if (stain === 'acen') track.centromere = [track.centromere?.[0] ?? from, Number(end)];
      track.bands.push([Number(end), label, stain]);
      from = Number(end);
    }
    if (bands.length > 0) assert.equal(from, chr.length);
    for (const row of locations) {
      if (row[1] !== name) continue;
      if (
        db === 'mm39'
          ? row[7] === 'centromere'
          : row[4] !== undefined && /^CEN\d+$/.test(row[4]) && row[7] === row[4] + ', Chromosome ' + chr.name + ' centromere'
      ) {
        assert.equal(track.centromere, undefined);
        track.centromere = [Number(row[2]), Number(row[3])];
      }
    }
    if (db !== 'mm39' || chr.name !== 'Y') assert.ok(track.centromere, name);
    tracks[chr.acc] = track;
  }
}

// Retain all finite detections for these cells. No interpolation, deconvolution,
// homolog assignment or stretching. Both studies are expressed in nanometres.
function samples(species: 'human' | 'mouse') {
  const human = species === 'human';
  const rows = read(human ? 'human.tsv' : 'mouse.csv')
    .split(/\r?\n/)
    .slice(1);
  return (human ? [1, 2, 3] : [1, 2, 4]).map(cell => {
    const spots: Record<string, number[][]> = {};
    for (const row of rows) {
      const fields = row.split(human ? '\t' : ',');
      if (human ? Number(fields[5]) > 3 : Number(fields[1]) > 4) break;
      if (human ? fields[6] !== '1' || Number(fields[5]) !== cell : fields[0] !== '0' || Number(fields[1]) !== cell) continue;
      const chr = fields[3]?.match(/^chr(\d+|X)[:-]/)?.[1];
      assert.ok(chr);
      const [x, y, z] = human
        ? [Number(fields[1]), Number(fields[2]), Number(fields[0])]
        : [Number(fields[4]) * 103, Number(fields[5]) * 103, Number(fields[6]) * 250];
      if ([x, y, z].every(Number.isFinite)) (spots[chr] ??= []).push([Math.round(x), Math.round(y), Math.round(z)]);
    }
    assert.equal(Object.keys(spots).length, human ? 23 : 20);
    // Expected counts protect against incomplete downloads, including partial cells.
    const expected = human ? [0, 1829, 1825, 1829] : [0, 1275, 1432, 0, 1731];
    assert.equal(Object.values(spots).flat().length, expected[cell]);
    return { cell, spots };
  });
}
const images = { human: samples('human'), mouse: samples('mouse') };
writeFileSync('web/chromosome-maps.json', JSON.stringify(tracks) + '\n');
writeFileSync('web/chromosome-cells.json', JSON.stringify(images) + '\n');
