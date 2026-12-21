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
];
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
];
export const totalCopies = patterns.reduce((n, row) => n + row.copies, 0);
export const highlighted = patterns[1];
export function copiesAt(index) {
    return patterns.reduce((n, row) => n + (row.letters[index] === highlighted.letters[index] ? row.copies : 0), 0);
}
// Hold the A at rs1042838 fixed, then examine the other nine selected sites.
// A match at just that site is consistent with several histories, including recombination.
export const focalIndex = sites.findIndex(site => site.id === 'rs1042838');
export const focalLetter = highlighted.letters.charAt(focalIndex);
export const singleSitePattern = patterns[0].letters.slice(0, focalIndex) + focalLetter +
    patterns[0].letters.slice(focalIndex + 1);
export const singleSiteCopies = patterns.find(p => p.letters === singleSitePattern)?.copies ?? 0;
// Zeberg et al. (2020), Evidence for Introgression. Given a shared site
// inherited before the split, the distances to the first break on its two
// sides are modelled as independent exponentials. Their sum has a gamma(2)
// distribution. This is a conditional tail probability, not ancestry odds.
export function ancestralTail(rateFactor) {
    const generations = (200_000 + 100_000) / 25;
    const breaksPerBase = rateFactor * 0.87 / 100 / 1_000_000;
    const x = (pgr.end - pgr.start + 1) * breaksPerBase * generations;
    return (1 + x) * Math.exp(-x);
}
// Fu et al. (2015), supplementary table S5.1. Approximate physical endpoints
// and hg19 chromosome lengths in millions of bases. These are separate from PGR.
export const oase = [
    { chromosome: 4, length: 191.154276, spans: [[90.094, 115.953]] },
    { chromosome: 5, length: 180.915260, spans: [[85.046, 147.953]] },
    { chromosome: 6, length: 171.115067, spans: [[6.005, 17.957], [72.044, 88]] },
    { chromosome: 9, length: 141.213431, spans: [[0.257, 27.978], [88.025, 113.983]] },
    { chromosome: 12, length: 133.851895, spans: [[26.037, 91.946]] },
];
