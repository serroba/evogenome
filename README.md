# Evogenome

A free, open "Google Earth for DNA" for high-school students and anyone new to biology. Start with one cell
from your cheek, zoom in until you can read the letters of your DNA, watch them build a protein, and then meet
your ancient relatives: the Neandertals and Denisovans whose genomes have been read from bones.

Everything shown comes from real, published data with its source named on the page. No accounts, no tracking,
and no server-side code: the site is static files, and the browser fetches just the pieces it needs with HTTP
range requests.

**Status: prototype.** The teaching text and models have not yet been reviewed by experts.

## What is here

| Path | What it is |
|---|---|
| `web/` | The site: plain JavaScript modules and our own WebGL2 renderer, no frameworks |
| `rust/` | `evo`, the native data tool: VCF counting, a gzip writer, and a Zarr v3 writer |
| `pipeline/` | Python build steps that turn downloaded data into the files the site reads |
| `scripts/` | Download scripts (resumable, checksum-verified) and `scripts/check` |
| `tests/` | JavaScript (`node --test`) and Python (`unittest`) tests, including a zarr-python interoperability test |
| `tools/serve.py` | A small local server with range-request support |
| `reports/`, `research_notes/` | The background research behind the design |

## Running it

The site needs data built from public sources (genomes, protein structures, archaic genomes). Downloads are
large, from a few GB for the reference genomes to hundreds of GB for the archaic and 1000 Genomes data, so they
are kept outside the repository. Point `EVOGENOME_DATA_DIR` at a folder with plenty of space:

```sh
export EVOGENOME_DATA_DIR=/path/to/evogenome-data
scripts/fetch_reference_genomes.sh          # NCBI RefSeq genomes
python3 -I pipeline/build_genome.py         # all organisms, or name some: build_genome.py human
python3 tools/serve.py                      # http://127.0.0.1:8737
```

The other `scripts/fetch_*.sh` and `pipeline/build_*.py` files build the protein and archaic-genome chapters;
each explains its own usage at the top.

## Checks

```sh
./scripts/check        # Rust format, clippy, tests; eslint and JS tests; ruff and Python tests; shellcheck
./scripts/check --fix  # let rustfmt, eslint and ruff fix what they can first
```

The same script runs on every push and pull request (`.github/workflows/check.yml`). It needs cargo with rustfmt
and clippy, Node 20 or later, eslint, shellcheck, Python 3, and [uv](https://docs.astral.sh/uv/), which runs the
pinned versions of ruff (Python lint and format) and zarr-python. The zarr-python test checks that the Zarr stores
our Rust tool writes can be read by the reference implementation, not only by our own reader.

## Data sources

The repository holds no third-party data. The data the site uses keeps its own terms:

- Genomes and gene annotations: [NCBI RefSeq](https://www.ncbi.nlm.nih.gov/refseq/)
- Protein structures: [Protein Data Bank](https://www.rcsb.org/) entries 2HHB and 2HBS (CC0)
- Neandertal and Denisovan genomes: [Max Planck Institute for Evolutionary Anthropology](https://www.eva.mpg.de/genetics/genome-projects/)
  (Prüfer et al. 2014, 2017; Meyer et al. 2012)
- Present-day genomes: [1000 Genomes Project](https://www.internationalgenome.org/) phase 3
- Chimpanzee alignment: [UCSC Genome Browser](https://genome.ucsc.edu/) hg19 vs panTro6

## Licence

Licensed under either of

- Apache License, Version 2.0 ([LICENSE-APACHE](LICENSE-APACHE))
- MIT License ([LICENSE-MIT](LICENSE-MIT))

at your option. Unless you explicitly state otherwise, any contribution you submit for inclusion in this work, as
defined in the Apache-2.0 licence, is dual licensed as above, without any additional terms or conditions.
