# Evogenome

Evogenome helps anyone understand how genomes evolve over time. Its central question is how we can
reconstruct the past from DNA we can read today. A visitor should be able to follow a change, see how
common it becomes, and explain why a molecular clock gives an estimate with uncertainty.

Every supporting exhibit should help answer a question about that history. Cells and proteins show what
changes in DNA can do. Ancient genomes and fossils show what survives, what we can compare and where
our evidence runs out.

The site names its data sources and labels illustrations and simulations. Every chapter ends with
**What this doesn't show**: the limits of its data, its models and its simulations, in the footer beside the
sources, so they are read where a conclusion is formed rather than buried here. The lines live in
`web/src/limits.ts`, one entry per chapter, and `tests/js/limits.test.ts` fails if a chapter has none.

Every footer also links **[Where this comes from](https://evogenome.bio/#/sources)**, one page listing every
dataset, study and material the site reads, what we take from each, and the terms it carries. It is built in
`web/src/sources.ts` from the site's own data — the dated forks come from `tree-model.ts` and the assembly
list from the same files the chapters read — so the page cannot drift from what the site actually does.
The four methods notes it links (`web/chromosome-sources.md`, `web/introgression-sources.md`,
`web/fossils/sources.txt`, `web/proteins/sources.txt`) give the exact inputs, rows and conversions.
No account is needed.
The browser loads static files and fetches just the pieces it needs with HTTP range requests.
On evogenome.bio, you can turn off [site diagnostics](#site-diagnostics) in the footer.

**Status: prototype.** The teaching text and models have not yet been reviewed by experts.

## Explore the stories

- **Compare chromosomes** at `#/chromosomes` places two of the fourteen species side by side. Pick a gene by its job, compare chromosome lengths on a shared DNA scale or rotate the maps to inspect annotated bands and centromeres. Open **Human & mouse microscopy** for [measured 3D positions in six cells](web/chromosome-sources.md) on a shared physical scale. The maps use named RefSeq records and 1-based inclusive NCBI Gene spans in `web/src/gene-loci.ts`, including the archived GRCz11 zebrafish locations. Counts refer to reference labels. The pine sample covers chloroplast DNA only. Nuclear maps exclude organelles and combine the two arms of fly chromosomes 2 and 3.
- **Shared DNA journey** at `#/trail` follows a human and baker’s yeast back to their shared ancestor, then returns to living cells, ribosomes, the uS3 protein and the DNA behind it. Choose **New spelling** to see how a letter can change without changing an amino acid. Switch to mouse or zebrafish at any stop. The comparisons use modern sequences. The dates come from independent studies.
- **Tree of life** at `#/tree` traces 14 living species in 3D. Drag to rotate or tilt, pinch to zoom and tap two species to see their paths meet. Try `#/tree?a=fireant&b=honeybee`. Choose a fork and follow its older parent or either younger branch. **Travel back** moves a plane through the tree, with each of the 13 forks given equal space. Each fork links to [a published estimate](web/src/tree-model.ts) and range. Branch lengths are illustrative.
- **One protein we all share** follows the same part of the ribosome in all 14 references. Tap a species to read its uS3 protein one building block at a time, inspect the DNA behind each block and open the NCBI records. **Show all 14** returns to the comparison. The opening example shows eight DNA spellings for the same pair of amino acids.
- **Compare cells** at `#/cells?a=human&b=ecoli` shows one representative cell per species. Drag either model to rotate both. Tap DNA, ribosomes, energy or the boundary to explore differences. The tree carries the selected pair into this view. The illustrations are simplified and enlarged separately.
- **Inside the ribosome** at `#/cells?a=human&b=ecoli&zoom=ribosome` highlights uS3 in gold. Zoom in to compare the two chains at the same scale. Tap a position to see the amino acid and DNA triplet in each species. Coral marks differences, green marks matches and grey marks regions with no paired position. Five chains come from experimental structures and one from an AlphaFold prediction. Six species show their own sequences on explicitly labelled reference structures. See the [coordinate sources and processing notes](web/proteins/sources.txt).
- **Compare species** at [#/life](https://evogenome.bio/#/life) pairs human DNA with a bonobo, house mouse, zebrafish, fruit fly, honey bee, monarch butterfly, fire ant, house spider, baker’s yeast, thale cress or *E. coli*. [Try the monarch’s sugar-processing gene](https://evogenome.bio/#/life?species=monarch&gene=GAPDH). Tap a group of three letters to see what it spells, then change genes and see how the count changes. The dates and ranges come from [published studies](web/src/lineages.ts). A separate example lets you change the calibration of a molecular clock.
- The **molecular clock** on the home page follows two simulated copies of a million DNA letters. Scrub through generations, change the assumed rate, then rerun the same time span. The simple clock dates shared DNA ancestry. It cannot directly date a population split. The model rounds a [measured human mutation rate](https://www.nature.com/articles/nature11396) to one change per 100 million letters per generation and assumes 25 years per generation to illustrate the conversion to years.
- **Genetic drift** at `#/variation` follows one existing DNA variant over 40 generations in small and large groups. **How DNA changes** at `#/change` connects inheritance, a second clock based on the lengths of inherited stretches, and the differences measured between genomes. Illustrations are labeled when the genome store is missing.
- **Which hormone came first?** at `#/hormones` asks whether oestrogen or testosterone is older. Six short steps compare the genes for their receptors in people, sharks, jawless fish and lancelets, then look at lab tests of the oldest ones. The similarities and the family tree come from [fourteen published proteins](web/hormone-sources.md) and are worked out by `evo family`.
- Open `#/skulls` to turn two fossil casts together. Choose an answer to see the profiles and follow the highlighted detail. The three clues cover the brow, missing teeth and the bump at the back of the skull. A link such as `#/skulls?clue=2` opens a particular question. Devices without WebGL2 get still views of the same casts.
- Open **Human family** at `#/humans`. Follow the gold arrow from Neandertals into Homo sapiens, then tap a column to inspect [ten sites around PGR on chromosome 11](web/introgression-sources.md). The timeline illustrates gene flow. The letters and sample counts come from the Altai genome and 1000 Genomes phase 3.
- In **Human family → X and Y** (`#/humans?view=xy`), see which ancient people were women and which were men, then pick one and compare their X or Y with everybody else’s. [How the X and the Y were compared](web/sex-chromosome-sources.md).
- Follow **Denny’s story** at `#/denny`. Spin the globe to Denisova Cave, explore three different finds and see how one girl's DNA connected two branches of the human family. The cave and bones are illustrations. Each step has a shareable URL.
- Use **Chapters** for the full collection. The index below the stories also links to places saved on this device. The clock, genetic drift, skull comparison and cave story run entirely from the files in `web/` after compilation, without the external genome store.

## What is here

| Path | What it is |
|---|---|
| `web/` | The site: strict TypeScript in `web/src` (compiled to `web/js`) and our own WebGL2 renderer, no frameworks or runtime dependencies |
| `rust/` | `evo`, the native data tool: every build step that turns downloads into the files the site reads |
| `scripts/` | Download scripts (resumable, checksum-verified) and `scripts/check` |
| `tests/` | TypeScript tests (`node --test`): the site in headless Chrome, the build output against the site, and Zarr interoperability |
| `tools/serve.ts` | A small local server with range-request support (`npm run serve`) |
| `reports/`, `research_notes/` | The background research behind the design |

## Languages

Every language here has to earn its place. Two do:

- **Rust**, for everything that handles data: downloads turned into files the site reads, counting, comparing,
  file formats. It is fast, its types catch mistakes, and one binary (`evo`) runs anywhere without a runtime.
- **TypeScript**, because the site runs in a browser.

Anything else needs a reason that Rust or TypeScript cannot meet. Today that leaves:

- **Shell**, for the download scripts on the NAS: thin wrappers around `curl` and checksum tools.

Rust may use a small number of well-known crates (for now `serde_json`, to read JSON), each pinned to a version;
everything else, gzip and Zarr included, is written here from the specifications.

## Running it

To try the local stories, run `npm ci`, `npm run build` and `npm run serve -- --preview`. Open
[the explorer](http://127.0.0.1:8737/). Preview mode serves the thirteen standalone chapters without the genome store.
Restart the preview after rebuilding. See [Publishing](#publishing) to package the same site.

The full explorer needs data built from public sources (genomes, protein structures, archaic genomes). Downloads are
large, from a few GB for the reference genomes to hundreds of GB for the archaic and 1000 Genomes data, so they
are kept outside the repository. Point `EVOGENOME_DATA_DIR` at a folder with plenty of space:

```sh
export EVOGENOME_DATA_DIR=/path/to/evogenome-data
scripts/fetch_reference_genomes.sh          # NCBI RefSeq genomes
cargo build --release --manifest-path rust/Cargo.toml
rust/target/release/evo build genome        # all organisms, or name some: evo build genome human
rust/target/release/evo build letters       # the letters the site reads, two bits each (a quarter of the size)
rust/target/release/evo build matches       # matched genes of every pair of organisms (slow: uses every core)
npm ci && npm run build                     # compile web/src to web/js (or `npm run watch` while editing)
npm run serve                               # http://127.0.0.1:8737 (npm run serve -- 9001 --lan: another port, other devices)
```

The public comparison reads [a small reference library](web/life.json) with three coding sequences per species.
To regenerate it after building genomes and matches, run
`node --experimental-strip-types tools/life.ts "$EVOGENOME_DATA_DIR/build/v0"`.
The script reads the matched genes for human ATP5F1B, GAPDH and RPS3 from the RefSeq assemblies.
The script preserves two curated examples outside that store. We used the coding regions of RefSeq transcripts
for [house mouse](https://www.ncbi.nlm.nih.gov/datasets/genome/GCF_000001635.27/) (NM_016774.3, NM_008084.4, NM_012052.2)
and [zebrafish](https://www.ncbi.nlm.nih.gov/datasets/genome/GCF_000002035.6/) (NM_001024429.2, NM_001115114.1, NM_201153.1).
Their chromosome lists and totals cover assembled nuclear chromosomes in the linked NCBI sequence reports.
The browser aligns the proteins and compares corresponding DNA letters, skipping gaps and the final stop.
Counts describe only the aligned part of that gene. Each comparison links to the full NCBI assemblies and records.

The tree adds two [uS3 coding sequences](web/tree-examples.json) to these twelve references. They come from the
[shortleaf pine chloroplast](https://www.ncbi.nlm.nih.gov/gene/74190282) and the
[vent archaeon Methanocaldococcus jannaschii](https://www.ncbi.nlm.nih.gov/gene/1451323).
The protein view aligns each sequence to human uS3 and marks identical amino acids at comparable sites.
The chloroplast has its own bacterial ancestry. This one protein illustrates a shared function and cannot
date the species tree. The oldest archaeal split shown uses a related lineage and is especially uncertain.

The other `scripts/fetch_*.sh` files fetch the data of the protein and archaic-genome chapters;
each explains its own usage at the top. The steps already moved to Rust are commands of `evo` (`evo` with no
arguments lists them): `evo build three` makes the "Three kinds of human" chapter from the archaic genomes,
1000 Genomes and the chimpanzee alignment. Run `evo build calls` once before it: it reads each archaic genome's VCF
(about 50 GB each) a last time and keeps a compact copy, about 50 MB, which `evo build three` then reads instead,
with the same result. 1000 Genomes (about 15 GB) is still read in full, so a rebuild over a network share is slow.
`evo build synteny` reads the same chimpanzee alignment for the relatives chapter: which chimpanzee chromosome
matches each million letters of every human one. `evo build relatives` turns the archaic window counts (`evo vcf
count` and `evo vcf pair`, in `build/v0/archaic/counts/w1m`) into the chapter's genome-wide numbers.
`evo build structures 2HHB` and `evo build structures 2HBS --onto 2HHB` make the 3D haemoglobins of the protein
chapter from Protein Data Bank files, the sickle-cell one laid onto the normal one.
`evo build archaic Altai` (or `Denisova`, `Vindija33.19`) reads a few genes of an archaic genome through the VCF's
tabix index, finds each gene's hg19 to GRCh38 shift from the letters themselves, and writes its differences from
the human reference to `build/v0/archaic/<who>/`.
`evo build archaic-letters` puts the Altai Neandertal and the Denisovan on GRCh38, letter by letter, so the
"Compare two" chapter can show them beside the human reference at the same positions. It reads the compact copies
from `evo build calls`, moves them from hg19 with UCSC's chain file (`scripts/fetch_liftover.sh`), and writes
`build/v0/archaic/letters/` and their matched genes in `build/v0/compare/` (about 160 MB, 8 minutes over a network share).
`evo build sex-chromosomes` compares the X and the Y of individual ancient people. Its data comes from
`scripts/fetch_sex_chromosomes.sh` (about 17 GB); run `evo build calls --who Vindija33.19,Ust_Ishim,Denisova25 --chroms X`
before it. It writes two files. Only `build/v0/sex-chromosomes.public.json` may be copied to `web/sex-chromosomes.json`:
it leaves out Denisova 25, whose producers ask others not to publish a genome-wide analysis before they do, and the
sample names of living men.

`evo build genome` turns each NCBI RefSeq assembly into the files the site reads: the organism's `meta.json`, its
genes with one representative transcript each (MANE Select where NCBI tags one), the gene search index, and the
catalog. It translates every representative coding sequence and compares it with NCBI's own protein, and records
the match rate. `evo build letters` packs each chromosome's one-byte letters (`<organism>/seq/<chrom>.seq`, written by
`evo build genome`) into `<chrom>.seq2`, two bits a letter with a short list of everything that is not A, C, G or T,
and checks it unpacks to the same letters (format: `rust/evo/src/letters.rs`). The site reads only the `.seq2`
files: 1.65 GB for every genome instead of 6.6 GB. Every build step reads the `.seq2` too when it is current, so the
`.seq` files are needed only until `evo build letters` has packed them.

## Checks

```sh
./scripts/check        # formats, linters, types, tests and coverage floors for Rust and TypeScript; shellcheck
./scripts/check --fix  # let rustfmt and eslint fix what they can first
```

GitHub Actions runs these checks on pull requests, merge groups and pushes to `main`. You can also run
[`check`](.github/workflows/check.yml) manually. The required status on `main` is still `check`. It fails if
any job fails or is skipped.

Rust tests and coverage, static analysis and the release build run in parallel. The Node tests and four Chrome
jobs use the same compiled app, source maps and Rust executable. Each Chrome job starts with a clean profile
and synthetic data. A final job combines all five coverage reports before enforcing the TypeScript floor.
The build and coverage artifacts expire after three days. If they have expired, rerun the whole workflow.
CI needs no NAS connection or deployment credentials. Publishing is a separate workflow (below).

To reproduce one Chrome job after `./scripts/check --build`, run for example
`BROWSER_SHARD=2/4 node --experimental-strip-types --test tests/js/browser.test.ts`.
Leave `BROWSER_SHARD` unset for the full browser suite.

The local check script needs cargo with rustfmt
and clippy (rustup installs the version pinned in `rust-toolchain.toml`, the one CI uses),
[cargo-llvm-cov](https://github.com/taiki-e/cargo-llvm-cov), Node 22.15 or later with `npm ci` run, shellcheck, and
Google Chrome or Chromium for the browser test.

**Types.** The browser code is TypeScript with every strictness option on (`strict`, `noUncheckedIndexedAccess`,
`exactOptionalPropertyTypes` and the rest; see `tsconfig.json`), linted with typescript-eslint's strict type-checked
rules, which also forbid `any`, non-null assertions and `@ts-` comments. Data fetched as JSON is checked against a
schema when it arrives (`web/src/check.ts`), so its types are earned, not assumed.

**Coverage.** `scripts/check` fails if line coverage falls below a floor for each language (`MIN_TS` and `MIN_RUST` at
its top). The floors only go up; the goal is 90% everywhere. `tests/js/zarr-interop.test.ts` checks that the Zarr
stores our Rust tool writes can be read by an independent implementation, [zarrita](https://github.com/manzt/zarrita.js)
(a test-only dependency, pinned), not only by our own reader.

**The site, in a browser.** `tests/js/browser.test.ts` opens every page and every chapter step in headless Chrome
(set `CHROME` if it is not found), turns, zooms, clicks and types, and fails on any uncaught error or anything the site
logs as an error or warning. It drives Chrome over the DevTools protocol with no extra dependency, and its coverage of
the compiled `web/js` is mapped back to `web/src` through the source maps, so it counts toward `MIN_TS`.

**Pipeline and site agree.** `tests/contract/fixtures.ts` runs every pipeline step on tiny made-up inputs into
one data folder, and `tests/js/contract.test.ts` checks every file in it against the schemas the browser code uses
(`web/src/schemas.ts`), the links between files, and reads it back through the site's own loaders. A field renamed on
one side only, or a new kind of output without a schema, fails the check.

**Provenance.** Every metadata file the pipeline writes (`meta.json`, the archaic `index.json` and `genome.json`,
`synteny.json`, each structure) carries a `provenance` object listing the exact input files (size, MD5, source URL
and retrieval time, from the `manifest.tsv` the download scripts write) and the code that built it (the `evo`
binary's SHA-256, and the git commit when built from a checkout). See `rust/evo/src/provenance.rs`.

## Publishing

The public site includes thirteen chapters that run without a genome store. The build marks the shared
`web/index.html` as a preview, versions the JavaScript directory and includes only the listed media.
Cloudflare Pages copies `index.html`, `style.css` and `js/` from that branch. The build inlines the styles
marked `data-initial` so Home can draw the clock without waiting for a stylesheet request. The first
chapter opened loads the remaining CSS alongside its code. Modules and media live under `js/<commit>/`.
CI runs the public preview with exactly these files.
The two fossil meshes are compressed losslessly to stay below the file size limit. The site is published by
[`publish`](.github/workflows/publish.yml), which runs by itself after `check` passes on a push to `main`, so
merging a pull request is all it takes. You can also run it manually from `main`.

The workflow builds the site with `tools/site.ts`, stamps the commit into the page and pushes the result to the
`gh-pages` branch. GitHub Pages serves that branch at serroba.github.io/evogenome, and
[evogenome.bio](https://evogenome.bio) (behind Cloudflare) serves the same branch. Publishing therefore needs only
the repository's own token: no Cloudflare login or secret. The last step waits until both addresses serve the new
commit, and fails the run if they do not within 10 minutes. To see which commit is live, read the page's
`evogenome-commit` meta tag.

To build the site locally: `npm run build && node --experimental-strip-types tools/site.ts /tmp/site $(git rev-parse HEAD)`.
Don't push to `gh-pages` by hand: the next publish replaces every file on it.

The build also writes `_headers`, the security headers Cloudflare Pages sends with every page: a content security
policy that allows only the site's own files, no framing by other sites, and no camera, microphone or location
access. A new chapter that loads anything from another site needs an entry there (`HEADERS` in `tools/site.ts`).
How to report a security problem: [SECURITY.md](SECURITY.md).

## Site diagnostics

Every chapter uses a fragment of the root URL. The build sets `Cache-Control: no-transform` on
`/` so Cloudflare [leaves its Web Analytics beacon out of the HTML](https://developers.cloudflare.com/web-analytics/get-started/).
The script would otherwise fail the site's same-origin policy. Assets keep their normal compression.

On **evogenome.bio** and **www.evogenome.bio**, the footer’s **Privacy and site diagnostics**
checkbox controls reporting to Honeycomb. Turning it off clears pending reports and saves the preference
in local storage. The site honors Do Not Track and Global Privacy Control. Local builds, previews on
pages.dev, the GitHub Pages mirror and the full genome explorer do not report.

The browser sends chapter opens, selected feature uses, page load and first paint timings, the first
slow frame (at least 100 ms, where supported), and error categories. Slow frames include main-thread
blocking time, total reported script time and a category for the longest script (clock, protein, other
or none). The frame start time is relative to navigation, capped at 60 seconds. When the browser
reports a rendering update, the time before it began includes both waits and script execution.
Resource errors include a fixed category such as a stylesheet or a Home illustration.
Each signal counts at most once
per chapter visit, up to 40 reports per page load. The site groups viewport widths below 768 pixels
as small. These are counts of events, unsuitable for counting people or reconstructing sessions.

The [Pages Function](functions/telemetry.ts) accepts small same-origin batches at `/telemetry`.
It constructs independent OpenTelemetry spans for the `evogenome-web` service with the release commit,
production environment and [approved fields](web/src/telemetry-schema.ts). Cloudflare handles the
incoming request. The function sends Honeycomb no visitor IP, cookies, URLs, search text, gene choices,
error messages, stack traces or persistent IDs. Delivery is best effort and never blocks exploration.

The publish workflow copies the function and shared schema to `gh-pages` for Cloudflare to compile
separately. Configure `HONEYCOMB_INGEST_KEY` once as an encrypted **production** variable in the
`evogenome` Pages project, using an ingest key for Honeycomb’s `evogenome-web` environment.
Keep the key out of Git, client builds and GitHub Actions. After rotating it, redeploy through CI.
Without the key the endpoint returns 503. Verify a release in Honeycomb by filtering on
`service.version` (first 12 commit characters) and grouping by `name` and `app.chapter`.

## Data sources

The genome datasets live outside the repository. Their sources and terms are listed below.

The human family explorer (`#/humans`) also includes local teaching assets that work without the genome store.

- Genes compares seven trait-linked sites across all three pairs. Follow a trait into a cell, swap a DNA letter and inspect the protein. The local [variant calls, protein sequences and structure credits](web/proteins/sources.txt) are independent of the optional genome store. UniProt sequences are CC BY 4.0 and PDB coordinates are CC0.
- In Genes → Protein, choose Neandertals + Denisovans and SCN9A or MC1R to compare translations of ancient coding DNA. Drag either human template to rotate both. Zoom to compare illustrative side chains. Missing codons stay unknown and differences without structural coordinates remain sequence-only.
- The globe and fossil map use public-domain [Natural Earth land polygons](https://www.naturalearthdata.com/downloads/110m-physical-vectors/110m-land/). Arrows illustrate possible directions of dispersal. They do not trace known journeys.
- Anatomy → Skulls loads independent University of Liège scans of the Cro-Magnon 1 and La Ferrassie 1 casts (CC BY 4.0) and the original Harbin CT yaw video by Ni et al. (CC BY-NC-ND 4.0). These local assets are excluded from the code licence. The Harbin recording is for noncommercial use only. See [asset credits, calibration and uncertainties](web/fossils/sources.txt).
- Under Other specimens, readers can load optional external viewers. Sketchfab hosts the [Mladeč 1 surface scan](https://sketchfab.com/models/509f150ada6d4e92962bba97d50fffe7) from the Natural History Museum Vienna and a [Guattari 1 CT model](https://sketchfab.com/models/793f3265779a4114803f698d8544ca79) uploaded by paleoGlasnost. [Ni et al. (2021)](https://pmc.ncbi.nlm.nih.gov/articles/PMC8454562/) supply Harbin CT rotations S1 and S2 through the NCBI archive. The additional viewers use their providers’ terms. These optional views require internet access. Third-party requests begin only on reader action.
- The three clay-style portraits are AI-generated artistic interpretations. Hair, expression and soft tissue are speculative.

Genome and protein data sources

- Genomes and gene annotations: [NCBI RefSeq](https://www.ncbi.nlm.nih.gov/refseq/)
- Protein structures: [Protein Data Bank](https://www.rcsb.org/) entries 2HHB and 2HBS (CC0)
- Hormone receptors: fourteen [UniProt](https://www.uniprot.org/) sequences (CC BY 4.0), [cut to their working part](web/hormone-sources.md)
- Neandertal and Denisovan genomes: [Max Planck Institute for Evolutionary Anthropology](https://www.eva.mpg.de/genetics/genome-projects/)
  (Prüfer et al. 2014, 2017; Meyer et al. 2012)
- Archaic Y chromosomes: [Petr et al. 2020](https://doi.org/10.1126/science.abb6460), and Ust’-Ishim: [Fu et al. 2014](https://doi.org/10.1038/nature13810)
- Present-day genomes: [1000 Genomes Project](https://www.internationalgenome.org/) phase 3
- Chimpanzee alignment: [UCSC Genome Browser](https://genome.ucsc.edu/) hg19 vs panTro6

## Licence

The code is open source. The bundled [Harbin CT recording](web/fossils/harbin.mp4) is separately licensed under [CC BY-NC-ND 4.0](https://creativecommons.org/licenses/by-nc-nd/4.0/). For noncommercial redistribution, keep the original video unchanged and include [its credits and licence notice](web/fossils/sources.txt). For a commercial distribution, omit the video or obtain separate permission.

Except for third-party assets listed above, the project is licensed under either of

- Apache License, Version 2.0 ([LICENSE-APACHE](LICENSE-APACHE))
- MIT License ([LICENSE-MIT](LICENSE-MIT))

at your option. Unless you explicitly state otherwise, any contribution you submit for inclusion in this work, as
defined in the Apache-2.0 licence, is dual licensed as above, without any additional terms or conditions.
