// The arrow represents an extended period of gene flow, centred roughly here.
// Iasi et al. (2024), https://doi.org/10.1126/science.adq3010
export const contactAge = 47_000;
export const encounter = '#/humans?pair=living_neandertal&view=time&age=' + String(contactAge);
export const traceDNA = encounter + '&trace=rs1042838';

// One-based GRCh38, forward strand. The Altai genotypes are UNPHASED.
// See web/introgression-sources.md for selection, coordinate conversion and counts.
export const pgr = { start: 101_006_471, end: 101_062_681, chromosomeLength: 135_086_622 };
export const sites = [
  { pos: 101006471, id: 'rs650042', altai: 'TT' },
  { pos: 101007245, id: 'rs485795', altai: 'CC' },
  { pos: 101020088, id: 'rs10501969', altai: 'GG' },
  { pos: 101030035, id: 'rs1545611', altai: 'GG' },
  { pos: 101039579, id: 'rs10895054', altai: 'AT' },
  { pos: 101041229, id: 'rs11571259', altai: 'CG' },
  { pos: 101042717, id: 'rs11224567', altai: 'AA' },
  { pos: 101051471, id: 'rs1042839', altai: 'GA' },
  { pos: 101061881, id: 'rs9282823', altai: 'TC' },
  { pos: 101062681, id: 'rs1042838', altai: 'AA' },
] as const;

// All phased 1000 Genomes phase 3 patterns at these ten sites, in genomic order.
// Letters next to one another in these strings may be thousands of bases apart.
export const patterns = [
  { letters: 'CTTAACGGTC', copies: 4613 },
  { letters: 'TCGGTGAACA', copies: 323 },
  { letters: 'CTTATGAACA', copies: 20 },
  { letters: 'TCGGACGGTC', copies: 17 },
  { letters: 'TCTAACGGTC', copies: 15 },
  { letters: 'CTTAACAGTC', copies: 4 },
  { letters: 'TCTAACAGTA', copies: 4 },
  { letters: 'CTGGTGAACA', copies: 3 },
  { letters: 'CTGGAGAACA', copies: 2 },
  { letters: 'CTTAACGGTA', copies: 1 },
  { letters: 'CTTAACGACA', copies: 1 },
  { letters: 'TCGGACAGTA', copies: 1 },
  { letters: 'TCGGTGAGCA', copies: 1 },
  { letters: 'TCTGTGAACA', copies: 1 },
  { letters: 'TCGGTGAATA', copies: 1 },
  { letters: 'TCGGTGAATC', copies: 1 },
] as const;
export const totalCopies = patterns.reduce((n, row) => n + row.copies, 0);
export const highlighted = patterns[1];

export function copiesAt(index: number): number {
  return patterns.reduce((n, row) => n + (row.letters[index] === highlighted.letters[index] ? row.copies : 0), 0);
}
