// What files the site reads from data/, and the schema each JSON file must match (web/src/schemas.ts).
// Shared by the contract test (on the pipeline's fixture output) and the browser test (on its showcase data).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { arr, parse, type Schema } from '../../web/src/check.ts';
import * as s from '../../web/src/schemas.ts';

// Which schema each JSON file must match, by its path under data/. Zarr metadata is checked by opening the store.
export const JSON_FILES: [RegExp, Schema<unknown>][] = [
  [/^catalog\.json$/, arr(s.organismSchema)],
  [/^[a-z]+\/meta\.json$/, s.metaSchema],
  [/^[a-z]+\/genes\/[^/]+\.json$/, arr(s.geneSchema)],
  [/^[a-z]+\/search\/index\.json$/, s.searchIndexSchema],
  [/^[a-z]+\/search\/n\/\d+\.json$/, s.searchNameFileSchema],
  [/^[a-z]+\/search\/w\/\d+\.json$/, s.searchWordFileSchema],
  [/^archaic\/genome\.json$/, s.genomeSchema],
  [/^archaic\/letters\/index\.json$/, s.archaicLettersSchema],
  [/^archaic\/letters\/windows\.json$/, s.archaicWindowsSchema],
  [/^archaic\/[^/.]+\/index\.json$/, s.archaicIndexSchema],
  [/^archaic\/[^/.]+\/[^/]+\.json$/, s.archaicGeneSchema],
  [/^chimp\/synteny\.json$/, s.syntenySchema],
  [/^structures\/[^/]+\.json$/, s.structureSchema],
  [/^compare\/index\.json$/, s.compareIndexSchema],
  [/^compare\/[a-z]+__[a-z]+\.json$/, s.comparePairSchema],
  [/^three\/genome\.json$/, s.threeSchema],
  [/^three\/traits\.json$/, s.traitsSchema],
  [/^sex-chromosomes(\.public)?\.json$/, s.sexChromosomesSchema],
  [/^reading\/index\.json$/, s.readingIndexSchema],
  [/^reading\/(?!index\.)[^/]+\.json$/, s.readingSchema],
];
export const SEQ = /^[a-z]+\/seq\/[^/]+\.seq2$/;
/** The archaic genomes letter by letter (archaic_letters.rs): binary, read in parts. */
export const ARC = /^archaic\/letters\/[A-Za-z]+\/[^/]+\.arc$/;
// Working files, kept so a rerun only redoes what changed; the site does not read them: those of `evo build matches`
// and `evo build three`, and the one-byte letters (.seq) that `evo build letters` packs and the build steps still read.
export const WORK = /^(compare\/(raw\/[a-z]+__[a-z]+\.tsv|proteins\/[a-z]+\.fa)|three\/(raw\/[^/]+\.tsv|chimp\/[^/]+\.bin)|[a-z]+\/seq\/[^/]+\.seq)$/;
export const ZARR = /^archaic\/archaic\.zarr\/(.+\/)?(zarr\.json|c\/[\d/]+)$/;

/** Every file under `d`, as paths relative to it with / between parts. */
export function walk(d: string, rel = ''): string[] {
  return fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => {
    const r = rel ? `${rel}/${e.name}` : e.name;
    return e.isDirectory() ? walk(path.join(d, e.name), r) : [r];
  });
}

/** Checks every file under `built`: each is of a kind the site reads, and each JSON file has its shape. */
export function checkFiles(built: string, files: readonly string[]): void {
  for (const f of files) {
    if (SEQ.test(f) || ARC.test(f) || ZARR.test(f) || WORK.test(f)) continue;
    const rule = JSON_FILES.find(([re]) => re.test(f));
    assert.ok(rule, `${f}: no schema for this file; add one to web/src/schemas.ts and to tests/js/data-files.ts`);
    parse(rule[1], JSON.parse(fs.readFileSync(path.join(built, f), 'utf8')), f);
  }
}
