# Chromosome maps and 3D microscopy

## Maps

Positions on the maps follow the reference sequence. Width, tip shape, stripe colours, degree of narrowing and gene marker size are visual aids. A map is a diagram of DNA order. The separate microscopy view shows measured positions inside individual cells.

The local file `chromosome-maps.json` keys each track by RefSeq accession and version in `life.json`. Band ends and centromere intervals use zero-based, half-open coordinates. Gene spans in `src/gene-loci.ts` use one-based, inclusive coordinates. A gold marker points to the midpoint of that span. Band names come from the approximate band containing the midpoint.

| Source | Local input for the converter | Use |
| --- | --- | --- |
| [UCSC hg38 chromosome bands](https://hgdownload.soe.ucsc.edu/goldenPath/hg38/database/cytoBand.txt.gz) | Uncompressed as `hg38.tsv` | Human staining bands. The paired acen bands estimate the centromere region. |
| [UCSC mm39 chromosome bands](https://hgdownload.soe.ucsc.edu/goldenPath/mm39/database/cytoBand.txt.gz) | Uncompressed as `mm39.tsv` | Approximate mouse staining bands |
| [UCSC mm39 assembly gaps](https://hgdownload.soe.ucsc.edu/goldenPath/mm39/database/gap.txt.gz) | `mm39.gaps.gz` | Placeholder intervals annotated as centromeres. No estimate for mouse Y. |
| [Saccharomyces Genome Database via UCSC sacCer3](https://hgdownload.soe.ucsc.edu/goldenPath/sacCer3/database/sgdOther.txt.gz) | `yeast.gz` | Whole CEN features for yeast, excluding individual sub-elements |

The mark uses the midpoint of each interval. See [UCSC’s band documentation](https://genome.ucsc.edu/cgi-bin/hgTrackUi?db=mm39&g=cytoBand) for the staining data. Missing landmarks stay unmarked.

## Microscopy

The local file `chromosome-cells.json` contains a subset of each study. Both datasets are distributed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The repository’s software licences apply to the code.

- [Su, Zheng, Kinrot, Bintu and Zhuang, Cell (2020)](https://doi.org/10.1016/j.cell.2020.07.032), [genome-scale DNA-MERFISH data](https://doi.org/10.5281/zenodo.3928890). Use `genomic-scale.tsv` as `human.tsv`. The first 4,000,001 bytes include all rows for experiment 1, cells 1–3. The input order is z, x, y in nm. We retain finite x, y, z locations for both chromosome copies together.
- [Takei et al., Nature (2021)](https://doi.org/10.1038/s41586-020-03126-2), [integrated spatial genomics data](https://doi.org/10.5281/zenodo.3735329). From `DNAseqFISH+.zip` use `DNAseqFISH+/DNAseqFISH+1Mbloci-E14-replicate1.csv` as `mouse.csv`. Use field 0, cells 1, 2 and 4, the first three with at least 1,000 detections. Convert pixels to nm using 103 for x and y and 250 for z as documented by the authors. Round each position to the nearest nm.

Only the source chromosome label and 3D coordinates are retained within each sample. Neither table supplies a continuous path. We do not infer an exact 3D gene position, align individual dots across species or treat detection counts as a measure of DNA length. The samples differ in cell type, imaging method and sampling density. No inference about species-wide differences can be made from these six cells alone.

The viewer centres each set of spots, rotates both views together and uses one common number of pixels per nanometre. Selecting only one chromosome centres that subset and updates both scale bars. Brightness and dot radius are display choices.

## Rebuilding

Place the six inputs in one directory. From the repository root run `node --experimental-strip-types tools/chromosomes.ts /path/to/inputs`. The converter verifies the assembly versions, band coverage, cell counts and spot counts. The public site serves only the two compact local files.
