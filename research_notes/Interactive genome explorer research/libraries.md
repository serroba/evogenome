# Open-source web libraries for an educational genomics / molecular biology / evolution platform (state as of 2 December 2026)

**How the numbers below were obtained (read first).**
- *Version, release date, npm licence field, npm maintainer count, unpacked size*: read from the public npm registry document for each package on 2026-12-02 (`https://registry.npmjs.org/<package>`). "Maintainers" means npm accounts with publish rights, a proxy only, not a count of active developers.
- *Repository licence, last push, open issue count, stars*: read from the public GitHub REST API (`https://api.github.com/repos/<owner>/<repo>`) on 2026-12-02. The licence there is GitHub's automatic classification of the repository LICENSE file. Where GitHub returned `NOASSERTION`, the LICENSE file was read directly (marked "LICENSE read"). "Open issues" from this API **includes open pull requests**.
- *Bundle sizes*: measured on 2026-12-02 by downloading the published browser bundle from jsDelivr and compressing with gzip level 6. These are the pre-built "everything" bundles; a tree-shaken ESM import can be smaller. Bundlephobia was not used.
- Anything not confirmed in this session is listed under **Gaps**, or explicitly labelled "unverified / background knowledge" under **Inferences**.

---

## 1. Per-library evaluation: can each be embedded in a TypeScript SPA with a heavily simplified educational UI, and which should be embedded, wrapped, or built custom?

### Takeaway
Almost every candidate is permissively licensed and embeddable, but nearly all impose a researcher-oriented UI by default; the ones that are cheap to hide behind a custom UI are those exposing a headless or config-driven mode (igv.js show* flags, Mol* `PluginContext` on a bare canvas, PDBe Molstar `hideControls`, JBrowse v5 `@jbrowse/display-ui`, 3Dmol.js, phylotree.js, Ideogram, the @gmod parsers). Licence blockers for a permissively licensed platform are concentrated in phylogenetics (Auspice AGPL-3.0, Taxonium GPL-3.0, Archaeopteryx.js LGPL-3.0, OneZoom custom non-profit source-available licence) plus Allen Institute content terms and UCSC browser code.

### Cited Findings

#### 1a. Genome browsers and genome-scale viewers

| Library | Version / date | Licence | Health signals | Bundle (raw / gzip) | Embedding model |
|---|---|---|---|---|---|
| JBrowse 2 embedded LGV (`@jbrowse/react-linear-genome-view2`) | 4.3.0, 2026-05-21 (`latest`); 5.0.0-beta.23 on `next` | npm field MIT; repo Apache-2.0; `@jbrowse/core` Apache-2.0 | repo pushed 2026-12-02; 40 open issues+PRs; 301 stars; 3 npm maintainers | UMD 5.72 MB / 1.36 MB | React component; script bundle with own React; imperative controllers |
| JBrowse 2 circular (`@jbrowse/react-circular-genome-view2`) | 4.3.0, 2026-05-21 | MIT (npm) | same repo | UMD 4.39 MB / 1.06 MB | as above |
| JBrowse 2 full app (`@jbrowse/react-app2`) | 4.3.0, 2026-05-21 | MIT (npm) | same repo | UMD 7.40 MB / 1.71 MB | as above |
| igv.js (`igv`) | 3.8.10, 2026-10-14 (GitHub latest release tag v3.8.9) | MIT | repo pushed 2026-11-30; 87 open issues+PRs; 738 stars; 1 npm maintainer; 157 published versions | `igv.esm.min.js` 1.50 MB / 434 kB | plain JS (ES module or script tag), `igv.createBrowser(div, config)` |
| Gosling.js | 1.0.7, 2025-12-10 (`latest`); 2.0.0-alpha.11 on `alpha` | MIT | repo pushed 2026-10-29; 44 open; 197 stars | `dist/gosling.js` 1.97 MB / 381 kB | JS / React, grammar (JSON spec) driven |
| HiGlass | 2.3.5, 2026-06-17 | MIT | repo pushed 2026-11-07; 44 open; 345 stars; 1 npm maintainer | `hglib.min.js` 2.08 MB / 535 kB (plus React, PixiJS externals) | `hglib.viewer(element, config, options)` or React `HiGlassComponent` |
| GenomeSpy (`@genome-spy/core`) | 1.3.0, 2026-11-04 | MIT | repo pushed 2026-12-02; 92 open; 249 stars; 1 npm maintainer | bundle 1.52 MB / 540 kB (ES build 655 kB / 185 kB) | JS, grammar driven, WebGL |
| Nightingale (EBI) | 5.12.0, 2026-11-30 | repo MIT; npm field ISC | repo pushed 2026-12-01; 27 open; 151 stars; 6 npm maintainers | `nightingale-sequence` 61 kB / 20 kB per element | standard web components (custom elements) |
| ProtVista (`protvista-uniprot`) | 5.0.0, 2026-11-23 | MIT | 7 npm maintainers | 1.93 MB / 515 kB; structure chunk 3.30 MB / 805 kB | web component |
| Ideogram.js | 1.53.0, 2025-05-20 | CC0-1.0 (LICENSE read) | repo last pushed 2025-05-20 (about 18 months idle); 35 open; 320 stars; 1 npm maintainer | `ideogram.min.js` 355 kB / 112 kB | plain JS |
| pileup.js | 0.7.0, 2021-03-07 | Apache-2.0 | repo last pushed 2021-10-26; 83 open | not measured | React-era JS |
| SynVisio | no npm package | MIT | repo pushed 2026-07-30; 9 open; 94 stars | n/a | standalone web app |

Sources for the table: [npm registry: react-linear-genome-view2](https://registry.npmjs.org/@jbrowse%2freact-linear-genome-view2); [npm registry: @jbrowse/core](https://registry.npmjs.org/@jbrowse%2fcore); [GitHub API: GMOD/jbrowse-components](https://api.github.com/repos/GMOD/jbrowse-components); [jsDelivr: JBrowse LGV UMD](https://cdn.jsdelivr.net/npm/@jbrowse/react-linear-genome-view2@4.3.0/dist/react-linear-genome-view.umd.production.min.js); [jsDelivr: JBrowse CGV UMD](https://cdn.jsdelivr.net/npm/@jbrowse/react-circular-genome-view2@4.3.0/dist/react-circular-genome-view.umd.production.min.js); [jsDelivr: JBrowse app UMD](https://cdn.jsdelivr.net/npm/@jbrowse/react-app2@4.3.0/dist/react-app.umd.production.min.js); [npm registry: igv](https://registry.npmjs.org/igv); [GitHub API: igvteam/igv.js](https://api.github.com/repos/igvteam/igv.js); [igv.js latest release](https://github.com/igvteam/igv.js/releases/latest); [jsDelivr: igv.esm.min.js](https://cdn.jsdelivr.net/npm/igv@3.8.10/dist/igv.esm.min.js); [npm registry: gosling.js](https://registry.npmjs.org/gosling.js); [GitHub API: gosling.js](https://api.github.com/repos/gosling-lang/gosling.js); [jsDelivr: gosling.js](https://cdn.jsdelivr.net/npm/gosling.js@1.0.7/dist/gosling.js); [npm registry: higlass](https://registry.npmjs.org/higlass); [GitHub API: higlass](https://api.github.com/repos/higlass/higlass); [jsDelivr: hglib.min.js](https://cdn.jsdelivr.net/npm/higlass@2.3.5/dist/hglib.min.js); [npm registry: @genome-spy/core](https://registry.npmjs.org/@genome-spy%2fcore); [GitHub API: genome-spy](https://api.github.com/repos/genome-spy/genome-spy); [npm registry: nightingale-sequence](https://registry.npmjs.org/@nightingale-elements%2fnightingale-sequence); [GitHub API: nightingale](https://api.github.com/repos/ebi-webcomponents/nightingale); [npm registry: protvista-uniprot](https://registry.npmjs.org/protvista-uniprot); [npm registry: ideogram](https://registry.npmjs.org/ideogram); [Ideogram LICENSE](https://raw.githubusercontent.com/eweitz/ideogram/master/LICENSE); [GitHub API: ideogram](https://api.github.com/repos/eweitz/ideogram); [npm registry: pileup](https://registry.npmjs.org/pileup); [GitHub API: pileup.js](https://api.github.com/repos/hammerlab/pileup.js); [GitHub API: synvisio](https://api.github.com/repos/kiranbandi/synvisio).

Further findings:
- **JBrowse package-name trap**: the unsuffixed `@jbrowse/react-linear-genome-view`, `@jbrowse/react-circular-genome-view` and `@jbrowse/react-app` have `latest` = 3.1.0 published 2025-03-14; current releases are published under the `…2` names (4.3.0, 2026-05-21; `next` = 5.0.0-beta.23). — [npm registry: react-linear-genome-view](https://registry.npmjs.org/@jbrowse%2freact-linear-genome-view); [npm registry: react-linear-genome-view2](https://registry.npmjs.org/@jbrowse%2freact-linear-genome-view2)
- JBrowse v5 is described in release notes as "GPU rendering and a near-complete rewrite of the codebase"; v5 betas 18 to 23 were published between 27 Oct and 25 Nov (year not shown on the page; the repo was pushed 2026-12-02), and v4.3.0 remains the release marked "Latest". — [JBrowse releases](https://github.com/GMOD/jbrowse-components/releases)
- The JBrowse embedded-components documentation (written for v5 beta; it states `latest` v4 "has no `@jbrowse/display-ui/embed`") lists: `<LinearGenomeView>`, `<CircularGenomeView>`, `<JBrowse>` (whole app, "All of them, plugins included"), a build-your-own UI via `@jbrowse/display-ui` with `createViewState`, and imperative controllers with no JSX (`createLinearGenomeView`, `createCircularGenomeView`, `createApp`). "React 19 or newer is the only peer dependency"; a `<script>` bundle "includes its own React". — [JBrowse embedded components docs](https://jbrowse.org/jb2/docs/embedded_components/)
- JBrowse embedded UI simplification options: `hideHeader: true`; `menuBar` off by default; `disableAddTracks`; `chrome="material"` vs plain overlay set; components set `all: initial` on their root to isolate host CSS; "Sessions and track manipulation are left to the embedding application." — [JBrowse embedded components docs](https://jbrowse.org/jb2/docs/embedded_components/)
- JBrowse embedded docs make no statement on mobile/touch or bundle size; the only accessibility technique mentioned is making the loading view `inert` so "keyboard focus and screen readers stay out of a view nobody can see yet". — [JBrowse embedded components docs](https://jbrowse.org/jb2/docs/embedded_components/)
- JBrowse issue tracker: "Add touch events for LGV" (#1026) was closed 28 Sep 2026; "Cannot tab through jbrowse dropdown menus" (#3841) closed 5 Aug 2026; "Create ctrl+k interface for keyboard shortcuts" (#4514) still open; no issues found on screen readers or ARIA. — [JBrowse issue search](https://github.com/GMOD/jbrowse-components/issues?q=is%3Aissue+mobile+OR+touch+OR+accessibility+OR+keyboard)
- JBrowse funding: NIH R01 HG004483 "Enhancements to the GMOD Suite of Genome Annotation and Visualization Tools", UC Berkeley, PI Ian Holmes, project period 2024-03-01 to 2027-12-31 (from a third-party mirror of NIH RePORTER, not checked on RePORTER itself). — [grant mirror](https://api.ai-analytics.org/grant/nih/10801225)
- **igv.js** is "a single JavaScript file with no external dependencies", MIT licensed, embedded via `igv.createBrowser(div, config)`; requires only ES2015 support. — [igv.js README](https://github.com/igvteam/igv.js); [igv.js docs](https://igv.org/doc/igvjs/)
- igv.js UI can be reduced by config flags: `showNavigation`, `showIdeogram`, `showRuler`, `showChromosomeWidget`, `showSVGButton`, `showCenterGuide`, `showCursorTrackGuide`, `showSampleNames`; `locus` accepts an array (one viewport per locus); `queryParametersSupported` (default false) enables initialisation from URL query parameters. — [igv.js Browser Creation](https://igv.org/doc/igvjs/Browser-Creation/)
- igv.js track types documented: Annotation, Wig, Alignment, Variant, Mutations, Segmented Copy Number, GWAS, Interact, QTL, Junctions, CNVPytor, Merged Wig, RNA Structure. — [igv.js docs](https://igv.org/doc/igvjs/)
- igv.js funding: NIH/NCI U24CA210004 and U24CA258406 (to Mesirov and Robinson; UC San Diego and Broad Institute); U24CA258406 was awarded September 2021 as a five-year project. — [igv.js paper (PMC)](https://pmc.ncbi.nlm.nih.gov/articles/PMC9825295); [grant record](https://www.highergov.com/grant/U24CA258406)
- igv.js issue search for mobile/touch/accessibility/keyboard surfaced only one clearly relevant visible title (#884, keyboard shortcuts for jumping between features, closed June 2024). — [igv.js issue search](https://github.com/igvteam/igv.js/issues?q=is%3Aissue+mobile+OR+touch+OR+accessibility+OR+keyboard)
- **HiGlass** embedding example loads React 16.6, react-dom 16.6, PixiJS 5, Bootstrap 3.3.7 CSS and react-bootstrap 0.32.1; `editable: false` hides view headers; API offers `zoomTo`, `getLocation`, `on('location', …)`; the docs describe server-backed tile requests (`higlass.io/api/v1`). — [HiGlass JavaScript API](https://docs.higlass.io/javascript_api.html)
- **Gosling accessibility**: AltGosling (MIT, npm `altgosling`) automatically generates text descriptions of Gosling visualisations, including a tree-structured navigable panel, and was co-designed with a blind screen-reader user. — [AltGosling paper (PMC)](https://pmc.ncbi.nlm.nih.gov/articles/PMC11630506); [AltGosling docs](https://gosling-lang.github.io/altgosling/docs)
- **Nightingale** is described as web components that "can be added or removed to customize the protein viewer"; used by UniProt and InterPro; MIT. A FOSDEM 2026 talk covers ProtVista as reusable web components. — [Nightingale paper (PubMed)](https://pubmed.ncbi.nlm.nih.gov/37359723/); [FOSDEM 2026 talk](https://fosdem.org/2026/schedule/event/protvista-protein-visualisation-web-components)
- **Ensembl**: legal page points to Apache 2.0 for all code generated by the project; the site announced a transition in summer 2026 to the new platform at beta.ensembl.org. — [Ensembl legal](https://metazoa.ensembl.org/info/about/legal/)
- **UCSC Genome Browser**: a licence is required for commercial download/installation of the browser binaries and source; some directories carry non-commercial licences. — [UCSC licence page](https://genome.ucsc.edu/license/)

#### 1b. Low-level genomic data access in the browser

| Package | Version / date | Licence | Unpacked (npm) / measured file | Notes |
|---|---|---|---|---|
| `@gmod/indexedfasta` | 5.0.14, 2026-10-27 | MIT | 61 kB unpacked; core file 6 kB / 2.2 kB gz | 3 npm maintainers |
| `@gmod/twobit` | 6.0.14, 2026-10-11 | MIT | 64 kB unpacked; core file 11 kB / 3.6 kB gz | |
| `@gmod/tabix` | 3.13.1, 2026-10-30 | MIT | 588 kB unpacked; pre-built bundle 196 kB / 71 kB gz | |
| `@gmod/bgzf-filehandle` | 6.8.5, 2026-11-15 | MIT | 606 kB unpacked | |
| `@gmod/bbi` (BigWig/BigBed) | 12.2.0, 2026-10-31 | MIT | 599 kB unpacked; includes an inlined WASM inflate module 61 kB / 24 kB gz | |
| `@gmod/bam` | 10.3.0, 2026-11-15 | MIT | 910 kB unpacked | |
| `@gmod/cram` | 14.6.0, 2026-11-29 | MIT | 4.0 MB unpacked | |
| `@gmod/gff` | 2.1.0, 2026-03-17 | MIT | 241 kB unpacked; parse.js 12.5 kB / 3.1 kB gz | |
| `@gmod/vcf` | 7.4.0, 2026-10-14 | MIT | 301 kB unpacked | |
| `@gmod/bed` | 2.3.3, 2026-10-14 | MIT | 129 kB unpacked | |
| `@gmod/hic` | 3.0.0, 2026-11-19 | MIT | 320 kB unpacked | package created 2026-08-15 |
| `generic-filehandle2` | 2.5.1, 2026-10-11 | MIT | 150 kB unpacked | 1 npm maintainer |
| `hic-straw` (Aiden lab) | 4.0.1, 2026-09-27 | MIT | 2.1 MB unpacked | |
| `genbank-parser` (cheminfo) | 3.0.0, 2026-03-06 | MIT | 48 kB unpacked | |
| `@teselagen/bio-parsers` | 0.4.38, 2026-04-22 | npm field empty; tg-oss repo LICENSE is MIT (LICENSE read) | 2.3 MB unpacked | repo pushed 2026-11-26 |
| `seqparse` (Lattice Automation) | 0.2.2, 2026-03-27 | MIT | 351 kB unpacked | |
| `seqviz` (sequence/plasmid viewer) | 3.10.26, 2026-11-04 | MIT | min bundle 631 kB / 188 kB gz | React; repo 332 stars |
| noodles (Rust) | repo only | MIT | n/a | repo pushed 2026-11-23; 735 stars |

Sources: [indexedfasta](https://registry.npmjs.org/@gmod%2findexedfasta); [twobit](https://registry.npmjs.org/@gmod%2ftwobit); [tabix](https://registry.npmjs.org/@gmod%2ftabix); [bgzf-filehandle](https://registry.npmjs.org/@gmod%2fbgzf-filehandle); [bbi](https://registry.npmjs.org/@gmod%2fbbi); [bam](https://registry.npmjs.org/@gmod%2fbam); [cram](https://registry.npmjs.org/@gmod%2fcram); [gff](https://registry.npmjs.org/@gmod%2fgff); [vcf](https://registry.npmjs.org/@gmod%2fvcf); [bed](https://registry.npmjs.org/@gmod%2fbed); [hic](https://registry.npmjs.org/@gmod%2fhic); [generic-filehandle2](https://registry.npmjs.org/generic-filehandle2); [hic-straw](https://registry.npmjs.org/hic-straw); [genbank-parser](https://registry.npmjs.org/genbank-parser); [bio-parsers](https://registry.npmjs.org/@teselagen%2fbio-parsers); [tg-oss LICENSE](https://raw.githubusercontent.com/TeselaGen/tg-oss/master/LICENSE); [seqparse](https://registry.npmjs.org/seqparse); [seqviz](https://registry.npmjs.org/seqviz); [jsDelivr: seqviz.min.js](https://cdn.jsdelivr.net/npm/seqviz@3.10.26/dist/seqviz.min.js); [GitHub API: noodles](https://api.github.com/repos/zaeleus/noodles); file sizes via [jsDelivr package listings](https://www.jsdelivr.com/package/npm/@gmod/tabix).

- `igv-utils` is **not published on the npm registry** (registry lookup returned no package); it is a GitHub-only dependency of igv.js. — [npm registry lookup](https://registry.npmjs.org/igv-utils)
- Old pure-JS sequence utility libraries are stagnant: `bionode-seq` 0.1.1 (single release, 2014-09-02), `ntseq` 1.1.0 (2017-01-17). — [bionode-seq](https://registry.npmjs.org/bionode-seq); [ntseq](https://registry.npmjs.org/ntseq)

#### 1c. Molecular structure viewers
See section 4 for the detailed table and findings.

#### 1d. 3D / custom rendering engines

| Library | Version / date | Licence | Health | Bundle (raw / gzip) |
|---|---|---|---|---|
| three.js | 0.187.0 (r187), 2026-10-30 | MIT | repo pushed 2026-12-02; 411 open; 120k stars | `three.core.js` 1.47 MB / 292 kB (unminified); `three.webgpu.js` 1.35 MB / 266 kB (unminified) |
| React Three Fiber | 9.8.2, 2026-10-14 (v10 alpha/canary tags exist) | MIT | repo pushed 2026-10-21; 31 open; 34k stars | 2.4 MB unpacked |
| `@react-three/drei` | 10.7.9, 2026-09-25 | MIT | | 1.75 MB unpacked |
| Babylon.js | 9.38.1, 2026-12-01 | Apache-2.0 | repo pushed 2026-12-02; 67 open; 26.6k stars | UMD `babylon.js` 8.96 MB / 1.95 MB |
| regl | 2.1.1, 2024-11-12 | MIT | repo pushed 2026-12-01; 128 open; 5.6k stars | `regl.min.js` 87 kB / 29 kB |
| PixiJS | 8.23.0, 2026-11-11 | MIT | repo pushed 2026-12-01; 482 open; 49k stars | `pixi.min.js` 913 kB / 256 kB |
| deck.gl | 9.4.2, 2026-11-24 (10.0.0-alpha.3 on `beta`) | MIT | repo pushed 2026-12-02; 676 open; 14.9k stars | `dist.min.js` 2.09 MB / 581 kB |

Sources: [three](https://registry.npmjs.org/three); [GitHub API: three.js](https://api.github.com/repos/mrdoob/three.js); [jsDelivr: three.core.js](https://cdn.jsdelivr.net/npm/three@0.187.0/build/three.core.js); [jsDelivr: three.webgpu.js](https://cdn.jsdelivr.net/npm/three@0.187.0/build/three.webgpu.js); [@react-three/fiber](https://registry.npmjs.org/@react-three%2ffiber); [drei](https://registry.npmjs.org/@react-three%2fdrei); [@babylonjs/core](https://registry.npmjs.org/@babylonjs%2fcore); [jsDelivr: babylon.js](https://cdn.jsdelivr.net/npm/babylonjs@9.38.1/babylon.js); [regl](https://registry.npmjs.org/regl); [jsDelivr: regl.min.js](https://cdn.jsdelivr.net/npm/regl@2.1.1/dist/regl.min.js); [pixi.js](https://registry.npmjs.org/pixi.js); [jsDelivr: pixi.min.js](https://cdn.jsdelivr.net/npm/pixi.js@8.23.0/dist/pixi.min.js); [deck.gl](https://registry.npmjs.org/deck.gl); [jsDelivr: deck.gl dist.min.js](https://cdn.jsdelivr.net/npm/deck.gl@9.4.2/dist.min.js).

#### 1e. Chromatin / 3D genome, cell models, single-cell viewers

| Library | Version / date | Licence | Health | Size / embedding |
|---|---|---|---|---|
| Spacewalk (igvteam) | release tag r15.3; no npm | MIT | repo last pushed 2025-11-08; 1 open; 12 stars | standalone web app |
| uchimata (HMS DBMI; successor name to `chromospace`) | 0.4.4, 2026-02-04 | MIT | repo pushed 2026-11-16; 10 open; 10 stars; 1 npm maintainer | `uchimata.js` 801 kB / 266 kB; JS library |
| `chromospace` (older name) | 0.1.7, 2025-03-25 | MIT | superseded on npm by `uchimata` (created 2025-07-16) | |
| Nucleome Browser `nb-dispatch` | 0.0.13, 2022-03-18 | BSD-3-Clause | repo last pushed 2022-03-18; 3 stars | cross-panel messaging library |
| Vol-E core (`@aics/vole-core`; formerly `@aics/volume-viewer`, last 3.12.3 on 2024-12-17) | 4.10.4, 2026-11-16 | npm field BSD-3-Clause (old package: MIT) | 1 npm maintainer | ES modules on three.js; 857 kB unpacked |
| Simularium viewer (`@aics/simularium-viewer`) | 3.10.5, 2026-02-23 | npm field MIT; GitHub classifies repo as Apache-2.0 (conflict) | repo pushed 2026-11-17; 58 open; 4 stars | React component; 506 kB unpacked |
| cellPACK (`mesoscope/cellpack`) | Python package | MIT | repo pushed 2026-12-01; 30 open; 8 stars | packing engine, not a web viewer |
| CZ cellxgene | repo | MIT | repo pushed 2026-11-30; 138 open; 792 stars | full app (server + client) |
| Vitessce | 4.3.1, 2026-12-01 | MIT | repo pushed 2026-12-01; 538 open; 276 stars; 3 npm maintainers | React component; 23 MB unpacked |
| Viv (`@vivjs/viewers`) | 0.23.0, 2026-09-23 | MIT | 2 npm maintainers | deck.gl layers for OME-TIFF/Zarr imaging |

Sources: [GitHub API: spacewalk](https://api.github.com/repos/igvteam/spacewalk); [spacewalk latest release](https://github.com/igvteam/spacewalk/releases/latest); [uchimata](https://registry.npmjs.org/uchimata); [GitHub API: uchimata](https://api.github.com/repos/hms-dbmi/uchimata); [jsDelivr: uchimata.js](https://cdn.jsdelivr.net/npm/uchimata@0.4.4/dist/uchimata.js); [chromospace](https://registry.npmjs.org/chromospace); [nb-dispatch](https://registry.npmjs.org/@nucleome%2fnb-dispatch); [GitHub API: nb-dispatch](https://api.github.com/repos/nucleome/nb-dispatch); [vole-core](https://registry.npmjs.org/@aics%2fvole-core); [volume-viewer](https://registry.npmjs.org/@aics%2fvolume-viewer); [simularium-viewer](https://registry.npmjs.org/@aics%2fsimularium-viewer); [GitHub API: simularium-viewer](https://api.github.com/repos/simularium/simularium-viewer); [GitHub API: cellpack](https://api.github.com/repos/mesoscope/cellpack); [cellPACK on PyPI](https://pypi.org/project/cellpack/); [GitHub API: cellxgene](https://api.github.com/repos/chanzuckerberg/cellxgene); [vitessce](https://registry.npmjs.org/vitessce); [GitHub API: vitessce](https://api.github.com/repos/vitessce/vitessce); [@vivjs/viewers](https://registry.npmjs.org/@vivjs%2fviewers).

- Nucleome Browser is described as a series of web components with synchronised operations (genome browser, 3D structure display, others); custom pages link in through the `nb-dispatch` library using a Chrome extension or the Broadcast Channel API. — [Nucleome Browser paper (PMC)](https://pmc.ncbi.nlm.nih.gov/articles/PMC9357120); [Nucleome Browser docs](https://nb-docs.readthedocs.io/)
- **Allen Institute content terms**: the Terms of Use generally limit use of Allen Institute content to research or other non-commercial purposes, with commercial use requiring written permission, and a citation policy applies. This governs *data/content* (e.g. Allen Cell imaging and integrated-cell models), separately from the MIT/BSD/Apache code licences above. — [Allen Institute terms of use](https://alleninstitute.org/terms-of-use/); [Allen Institute citation policy](https://alleninstitute.org/citation-policy)

#### 1f. Phylogenetic trees

| Library | Version / date | Licence | Health | Bundle (raw / gzip) | Embedding |
|---|---|---|---|---|---|
| phylotree.js | 2.7.0, 2026-11-18 | repo MIT (npm field empty) | repo pushed 2026-12-01; 1 open; 204 stars; 3 npm maintainers | `phylotree.min.js` 224 kB / 69 kB | D3-based JS, SVG |
| Phylocanvas.gl | 1.64.1, 2026-07-13 | MIT (npm field; source on GitLab) | 1 npm maintainer; 71 versions | `bundle.min.js` 637 kB / 175 kB | JS on deck.gl / WebGL |
| TidyTree (CDC) | 0.8.1, 2026-11-20 | Apache-2.0 | repo pushed 2026-11-20; 33 open; 24 stars; 6 npm maintainers | `tidytree.min.js` 141 kB / 42 kB | D3-based JS |
| Taxonium (`taxonium-component`) | 2.1.24, 2026-02-04 | **GPL-3.0** (LICENSE read; npm field empty) | repo pushed 2026-11-12; 134 open; 135 stars; 1 npm maintainer | UMD 10.4 MB / 2.83 MB | React component |
| Auspice (Nextstrain) | 3.2.0, 2026-10-29 | **AGPL-3.0-only** | repo pushed 2026-12-01; 293 open; 312 stars; 3 npm maintainers | multi-chunk app (largest chunks 1.10 MB / 288 kB and 514 kB / 119 kB) | full app, not a small widget |
| Archaeopteryx.js | 3.28.0, 2026-10-11 | **LGPL-3.0-or-later** | repo pushed 2026-11-06; 0 open; 44 stars; 1 npm maintainer | `archaeopteryx.js` 1.04 MB / 278 kB plus `forester.js` 506 kB / 138 kB | D3-based JS |
| OneZoom (OZtree) | release tag 4.2; no npm | **custom "OneZoom non-profit source-available licence v1"** (not OSI) | repo pushed 2026-11-14; 300 open; 114 stars | n/a | iframe embed |
| Open Tree of Life (`opentree`) | repo | BSD-2-Clause | repo last pushed 2026-06-09; 305 open; 131 stars | n/a | web app + APIs |
| d3-hierarchy | 3.1.3, 2026-11-03 | ISC | 2 npm maintainers | 105 kB unpacked | layout primitives only |
| phylojs (Newick/Nexus parsing) | 1.12.0, 2025-05-18 | MIT | 1 npm maintainer | 317 kB unpacked | parser/utility |

Sources: [phylotree](https://registry.npmjs.org/phylotree); [GitHub API: phylotree.js](https://api.github.com/repos/veg/phylotree.js); [jsDelivr: phylotree.min.js](https://cdn.jsdelivr.net/npm/phylotree@2.7.0/dist/phylotree.min.js); [phylocanvas.gl](https://registry.npmjs.org/@phylocanvas%2fphylocanvas.gl); [jsDelivr: phylocanvas bundle](https://cdn.jsdelivr.net/npm/@phylocanvas/phylocanvas.gl@1.64.1/dist/bundle.min.js); [tidytree](https://registry.npmjs.org/tidytree); [GitHub API: TidyTree](https://api.github.com/repos/CDCgov/TidyTree); [taxonium-component](https://registry.npmjs.org/taxonium-component); [Taxonium LICENSE](https://raw.githubusercontent.com/theosanderson/taxonium/master/LICENSE); [GitHub API: taxonium](https://api.github.com/repos/theosanderson/taxonium); [jsDelivr: taxonium UMD](https://cdn.jsdelivr.net/npm/taxonium-component@2.1.24/dist/taxonium-component.umd.js); [auspice](https://registry.npmjs.org/auspice); [GitHub API: auspice](https://api.github.com/repos/nextstrain/auspice); [archaeopteryx](https://registry.npmjs.org/archaeopteryx); [GitHub API: archaeopteryx-js](https://api.github.com/repos/cmzmasek/archaeopteryx-js); [GitHub API: OZtree](https://api.github.com/repos/OneZoom/OZtree); [OZtree latest release](https://github.com/OneZoom/OZtree/releases/latest); [GitHub API: opentree](https://api.github.com/repos/OpenTreeOfLife/opentree); [d3-hierarchy](https://registry.npmjs.org/d3-hierarchy); [phylojs](https://registry.npmjs.org/phylojs).

- OneZoom `license.txt`: software is copyright 2020 OneZoom CIO under "the OneZoom Licence, Version 1"; two 2015 predecessor versions (V1.0/V1.2) are MIT; files in `/static/images` are explicitly not licensed for reuse. — [OZtree license.txt](https://raw.githubusercontent.com/OneZoom/OZtree/main/license.txt)
- The licence is catalogued as the "OneZoom Non-Profit Source Available Licence"; its FAQ answers business use with "Not based on this license, but please contact us to discuss your proposal." — [ScanCode licence DB](https://scancode-licensedb.aboutcode.org/onezoom-np-sal-v1.LICENSE); [OneZoom licence FAQ](https://onezoom.org/extinct/static/downloads/OneZoom_License_V1_FAQ.pdf)
- OneZoom embedding is supported without installing software: an embed editor emails an iframe snippet; `/life_noninteractive/` hides all OneZoom UI; start node via `@Aves`-style paths; `?highlight=`, `?tour=` and `?lang=` parameters; run-time control through `onezoom.controller.set_treestate()`. — [OneZoom embedding docs](https://www.onezoom.org/developer/embedding)
- Taxonium component: props `backendUrl`, `sourceData`, `configDict`; `sourceData` can hold an inline Newick tree or a URL to a `.jsonl` file (examples omit a backend); docs state "This component is new and in flux"; the standalone example loads React 19. — [Taxonium component docs](https://docs.taxonium.org/en/latest/component.html)

#### 1g. Sequence alignment viewers

| Library | Version / date | Licence | Health | Bundle |
|---|---|---|---|---|
| react-msaview (GMOD "JBrowseMSA") | 11.2.0, 2026-11-25 | MIT | 1 npm maintainer; 129 versions | standalone bundle 1.42 MB / 481 kB |
| jbrowse-plugin-msaview | 5.20.0, 2026-11-25 | MIT | 1 npm maintainer | 5.3 MB unpacked |
| AlignmentViewer 2.0 (`alignment-viewer-2`) | 2.0.0-beta-23, 2024-04-05 | MIT | repo last pushed 2024-05-15; 35 open; 28 stars | standalone 1.09 MB / 317 kB |
| MSAViewer (`msa`, BioJS) | 1.0.3, 2016-07-17 | BSL-1.0 | repo **archived**, last pushed 2022-05-22 | not measured |
| react-msa-viewer (Plotly) | 1.0.1, 2018-11-11 | MIT | GitHub repo `plotly/react-msa-viewer` returned Not Found | 3.3 MB unpacked |
| biomsa (pure-JS MSA) | 0.3.3, 2024-01-07 | MIT | 1 npm maintainer | 161 kB unpacked |

Sources: [react-msaview](https://registry.npmjs.org/react-msaview); [jsDelivr: react-msaview bundle](https://cdn.jsdelivr.net/npm/react-msaview@11.2.0/bundle/index.js); [jbrowse-plugin-msaview](https://registry.npmjs.org/jbrowse-plugin-msaview); [alignment-viewer-2](https://registry.npmjs.org/alignment-viewer-2); [GitHub API: AlignmentViewer2.0](https://api.github.com/repos/sanderlab/AlignmentViewer2.0); [msa](https://registry.npmjs.org/msa); [GitHub API: wilzbach/msa](https://api.github.com/repos/wilzbach/msa); [react-msa-viewer](https://registry.npmjs.org/react-msa-viewer); [biomsa](https://registry.npmjs.org/biomsa).

#### 1h. Browser-side bioinformatics, WASM, and data tiling

| Library | Version / date | Licence | Health | Size |
|---|---|---|---|---|
| Aioli (`@biowasm/aioli`) | 3.2.4, 2026-10-26 | MIT | repo pushed 2026-10-29; 0 open; 121 stars; 1 npm maintainer | `aioli.js` 18 kB / 8.6 kB (tools fetched separately as WASM) |
| biowasm (tool builds) | CDN v3 | MIT | repo pushed 2026-12-02; 1 open; 281 stars | per tool |
| BioJS (`biojs`) | 2.0.0, 2015-02-09 | Apache-2.0 | repo last pushed 2021-10-11; 57 open | stagnant |
| Pyodide | 314.0.8, 2026-11-13 | MPL-2.0 | repo pushed 2026-12-02; 403 open; 15k stars | `pyodide.asm.wasm` 9.6 MB / 3.5 MB gz plus `python_stdlib.zip` 2.5 MB |
| DuckDB-WASM | 1.33.1-dev57.0, 2026-06-22 (npm `latest` is a dev build) | MIT | repo pushed 2026-12-01; 224 open; 2.2k stars | WASM binaries 35.6 to 41.3 MB raw (gzip not measured) |
| sql.js | 1.17.0, 2026-11-19 | MIT (LICENSE read) | repo pushed 2026-11-30; 140 open; 13.7k stars | `sql-wasm.wasm` 688 kB / 337 kB + JS 64 kB / 22 kB |
| `@sqlite.org/sqlite-wasm` (official) | 3.54.1-build1, 2026-10-19 | Apache-2.0 (npm field) | 2 npm maintainers | `sqlite3.wasm` 879 kB / 408 kB + `index.mjs` 657 kB / 179 kB |
| sql.js-httpvfs | 0.8.12, 2022-09-23 | Apache-2.0 | repo last pushed 2024-08-06; 14 open; 3.7k stars | 1.7 MB unpacked |
| sqlite-wasm-http | 1.2.0, 2023-12-12 | ISC | repo pushed 2026-12-01; 7 open; 161 stars; 1 npm maintainer | 15 MB unpacked |
| zarrita | 0.7.7, 2026-11-27 | MIT | repo pushed 2026-12-01; 18 open; 163 stars; 1 npm maintainer | 1.2 MB unpacked |
| zarr.js (`zarr`) | 0.6.3, 2024-03-20 | Apache-2.0 | no release since March 2024 | 5.7 MB unpacked |
| PMTiles | 4.5.0, 2026-08-10 | BSD-3-Clause for implementations; spec is public domain/CC0 (LICENSE read) | repo pushed 2026-12-01; 21 open; 3.3k stars | `pmtiles.js` 20 kB / 8 kB |
| Apache Arrow JS | 21.2.0, 2026-07-21 | Apache-2.0 | 9 npm maintainers | 5.8 MB unpacked |
| parquet-wasm | 0.9.0, 2026-09-25 | MIT OR Apache-2.0 | 1 npm maintainer | 16 MB unpacked |
| hyparquet (pure JS) | 1.34.0, 2026-12-01 | MIT | 2 npm maintainers; 152 versions | 311 kB unpacked |
| edlib (C/C++) | repo only; no npm package named `edlib` | MIT | repo last pushed 2025-05-13; 70 open; 612 stars | n/a |

Sources: [aioli](https://registry.npmjs.org/@biowasm%2faioli); [GitHub API: aioli](https://api.github.com/repos/biowasm/aioli); [GitHub API: biowasm](https://api.github.com/repos/biowasm/biowasm); [jsDelivr: aioli.js](https://cdn.jsdelivr.net/npm/@biowasm/aioli@3.2.4/dist/aioli.js); [biojs](https://registry.npmjs.org/biojs); [GitHub API: biojs](https://api.github.com/repos/biojs/biojs); [pyodide](https://registry.npmjs.org/pyodide); [jsDelivr: pyodide.asm.wasm](https://cdn.jsdelivr.net/npm/pyodide@314.0.8/pyodide.asm.wasm); [duckdb-wasm](https://registry.npmjs.org/@duckdb%2fduckdb-wasm); [GitHub API: duckdb-wasm](https://api.github.com/repos/duckdb/duckdb-wasm); [jsDelivr: duckdb-wasm files](https://www.jsdelivr.com/package/npm/@duckdb/duckdb-wasm); [sql.js](https://registry.npmjs.org/sql.js); [sql.js LICENSE](https://raw.githubusercontent.com/sql-js/sql.js/master/LICENSE); [jsDelivr: sql-wasm.wasm](https://cdn.jsdelivr.net/npm/sql.js@1.17.0/dist/sql-wasm.wasm); [sqlite-wasm](https://registry.npmjs.org/@sqlite.org%2fsqlite-wasm); [sql.js-httpvfs](https://registry.npmjs.org/sql.js-httpvfs); [GitHub API: sql.js-httpvfs](https://api.github.com/repos/phiresky/sql.js-httpvfs); [sqlite-wasm-http](https://registry.npmjs.org/sqlite-wasm-http); [GitHub API: sqlite-wasm-http](https://api.github.com/repos/mmomtchev/sqlite-wasm-http); [zarrita](https://registry.npmjs.org/zarrita); [zarr](https://registry.npmjs.org/zarr); [pmtiles](https://registry.npmjs.org/pmtiles); [PMTiles LICENSE](https://raw.githubusercontent.com/protomaps/PMTiles/main/LICENSE); [jsDelivr: pmtiles.js](https://cdn.jsdelivr.net/npm/pmtiles@4.5.0/dist/pmtiles.js); [apache-arrow](https://registry.npmjs.org/apache-arrow); [parquet-wasm](https://registry.npmjs.org/parquet-wasm); [hyparquet](https://registry.npmjs.org/hyparquet); [GitHub API: edlib](https://api.github.com/repos/Martinsos/edlib).

- **biowasm CDN (v3) lists 49 packages**, including: samtools 1.21, htslib 1.21, bcftools 1.10, bedtools 2.31.0, minimap2 2.22 (SIMD), bwa 0.7.19, bowtie2 2.4.2, mafft 7.520, muscle 5.1.0, kalign 3.3.1, blast 2.17.0, diamond 2.2.8 (SIMD), hmmer 3.4, infernal 1.1.5, lastz, mummer4, seqtk 1.4, seqkit 2.14.0, fastp, fasttree 2.2.0, hyphy 2.5.57, mash 2.3, tn93, gffread, kentutils 437, ssw, seq-align. MMseqs2 is not listed. — [biowasm CDN listing](https://biowasm.com/cdn/v3/)
- Foldseek release notes list "Enabled WebAssembly (WASM) compilation for Foldseek" as pending on a dependency fix; an independent developer demo compiles BLAST (`makeblastdb`, `blastp`) to WASM with Emscripten. — [Foldseek releases](https://www.github.com/steineggerlab/foldseek/releases); [BLAST WASM demo](https://antvaset.pages.dev/blast-wasm)
- Pyodide's built-package list includes Biopython (1.81 in the stable docs list; newer wheels 1.83 to 1.85 on the pyodide Anaconda channel). — [Pyodide packages](https://pyodide.readthedocs.io/en/stable/usage/packages-in-pyodide.html); [pyodide channel: biopython](https://anaconda.org/pyodide/biopython/files)

### Inferences
- **Embed with a custom shell (low restyling effort)**: igv.js (flags remove nearly all chrome; single dependency-free file), Mol* headless `PluginContext` or PDBe Molstar with `hideControls`, 3Dmol.js, phylotree.js / TidyTree / d3-hierarchy, Ideogram.js, Nightingale elements, PMTiles/zarrita/hyparquet, all @gmod parsers. **Wrap behind a facade and lazy-load** (large, researcher-oriented UI): JBrowse 2 (1.36 to 1.7 MB gzip), HiGlass, Gosling, react-msaview, Vitessce, Taxonium. **Avoid embedding the code / iframe only**: OneZoom (non-OSI licence), Auspice (AGPL), UCSC browser. **Stagnant, do not adopt**: pileup.js (2021), BioJS registry (2015/2021), MSAViewer `msa` (archived), react-msa-viewer (2018; repo gone), zarr.js (2024), sql.js-httpvfs (2022/2024), bionode-seq, ntseq, Nucleome `nb-dispatch` (2022). **Watch**: Ideogram.js (no commits since May 2025; single maintainer), AlignmentViewer 2.0 (beta since 2024), Spacewalk (idle since Nov 2025).
- **Licence / governance flags for the project owner to review**: (1) GPL-3.0 (Taxonium), AGPL-3.0 (Auspice) and LGPL-3.0 (Archaeopteryx.js) would impose copyleft obligations if bundled into the SPA; AGPL in particular extends to network use. (2) OneZoom's licence restricts use to non-profit contexts and its images are not reusable. (3) Allen Institute content is under non-commercial terms even though the viewer code is permissive. (4) iCn3D contains a DelPhi component barred from commercial use without permission (see section 4). (5) JBrowse mixes MIT (product packages) and Apache-2.0 (core, plugins), both permissive but Apache-2.0 carries NOTICE/patent terms. (6) Simularium and vole-core show npm-vs-repo licence metadata mismatches that should be resolved by reading the LICENSE files before adoption.
- **Security / privacy implications (audience is minors in schools)**: iframe embeds (OneZoom, iCn3D hosted, Ensembl/UCSC) and CDN-loaded bundles or remote data (EBI/RCSB/AlphaFold, biowasm CDN, higlass.io tiles) disclose student IP addresses and usage to third parties and create availability dependencies; self-hosting pinned bundles and data, Subresource Integrity, and a strict Content-Security-Policy would mitigate this. WASM toolchains that use threads need cross-origin isolation headers (COOP/COEP), which constrain static hosts and third-party embeds (general web-platform knowledge, not verified per tool here). Several key dependencies have a single npm publisher (igv, HiGlass, GenomeSpy, Ideogram, Aioli, zarrita, Phylocanvas.gl, react-msaview), which is a supply-chain concentration risk; pin exact versions and use lockfiles.
- Background knowledge, not verified in this session: JBrowse 2 and igv.js both read indexed FASTA, 2bit, BigWig/BigBed, tabix-indexed GFF/BED/VCF, BAM and CRAM directly over HTTP range requests; the @gmod packages are the parsers JBrowse itself uses.

### Gaps
- Contributor counts and commit-frequency graphs were not collected (GitHub unauthenticated API budget); "npm maintainers" and last-push date are the only activity proxies used.
- Mobile/touch behaviour and WCAG conformance are **not documented by any of the genome browsers examined**; no vendor accessibility statement was found for JBrowse 2, igv.js, HiGlass, GenomeSpy, Nightingale or any tree viewer. Real-device testing is needed.
- Not evaluated for lack of time: Jalview JS, iTOL (known closed), SynVisio internals, JBrowse synteny views in embedded form, Chrom3D/HiC-3DViewer, cellPACK "Mesoscope" web tool licence, Open Tree of Life widget embeddability, parasail WASM builds, MMseqs2 WASM, codon-translation libraries beyond the stagnant `bionode-seq`/`ntseq`, Biotite under Pyodide (not found in search results).
- Phylocanvas.gl licence is taken from the npm field (MIT); its GitLab LICENSE file was not read. vole-core's LICENSE file was not read (npm field says BSD-3-Clause). Simularium viewer licence conflict (npm MIT vs GitHub Apache-2.0) unresolved.
- Ensembl's new platform (post summer-2026 transition) embeddable-widget options and UCSC's official stance on iframe embedding were not established from primary sources.
- Nucleome Browser repository licences beyond `nb-dispatch` were not found.

---

## 2. Which libraries are well-maintained and funded versus stagnant? Any licence concerns?

### Takeaway
Actively released within the last ~2 months and institutionally backed: JBrowse 2 (Berkeley/GMOD, NIH R01 through 2027), igv.js (UCSD/Broad, NCI U24), Mol* and PDBe Molstar, 3Dmol.js (Pittsburgh, NIGMS R35), iCn3D (NCBI), Nightingale/ProtVista (EMBL-EBI), the @gmod parsers, three.js/Babylon/PixiJS/deck.gl, Auspice, phylotree.js, biowasm, Pyodide. Stagnant or abandoned: pileup.js, BioJS, MSAViewer, react-msa-viewer, zarr.js, sql.js-httpvfs, Nucleome nb-dispatch; several others are single-maintainer academic projects.

### Cited Findings
- Release recency (npm `latest`): @gmod/cram 2026-11-29; Nightingale 2026-11-30; react-msaview 2026-11-25; deck.gl 2026-11-24; protvista-uniprot 2026-11-23; 3dmol 2026-11-22; tidytree 2026-11-20; sql.js 2026-11-19; phylotree 2026-11-18; vole-core 2026-11-16; icn3d 2026-11-13; pyodide 2026-11-13; pixi.js 2026-11-11; GenomeSpy 2026-11-04; three 2026-10-30; auspice 2026-10-29; aioli 2026-10-26; igv 2026-10-14; molstar 2026-10-08; ngl 2026-09-03; higlass 2026-06-17; JBrowse stable 2026-05-21; pdbe-molstar 2026-04-24; uchimata 2026-02-04; taxonium-component 2026-02-04; gosling.js stable 2025-12-10; ideogram 2025-05-20. — [npm registry](https://registry.npmjs.org/) (per-package documents linked in section 1)
- Stagnant: pileup 0.7.0 (2021-03-07); biojs 2.0.0 (2015-02-09; repo last pushed 2021-10-11); msa 1.0.3 (2016; repo archived); react-msa-viewer 1.0.1 (2018-11-11); zarr 0.6.3 (2024-03-20); sql.js-httpvfs 0.8.12 (2022-09-23); alignment-viewer-2 beta (2024-04-05); nb-dispatch (2022-03-18). — [pileup](https://registry.npmjs.org/pileup); [biojs](https://registry.npmjs.org/biojs); [GitHub API: wilzbach/msa](https://api.github.com/repos/wilzbach/msa); [react-msa-viewer](https://registry.npmjs.org/react-msa-viewer); [zarr](https://registry.npmjs.org/zarr); [sql.js-httpvfs](https://registry.npmjs.org/sql.js-httpvfs); [alignment-viewer-2](https://registry.npmjs.org/alignment-viewer-2); [nb-dispatch](https://registry.npmjs.org/@nucleome%2fnb-dispatch)
- Funding evidence: JBrowse/GMOD R01 HG004483 (2024-03-01 to 2027-12-31) — [grant mirror](https://api.ai-analytics.org/grant/nih/10801225). igv.js NCI U24CA210004 and U24CA258406 — [igv.js paper](https://pmc.ncbi.nlm.nih.gov/articles/PMC9825295). IGV site also credits NCI ITCR and the Starr Cancer Consortium — [igv.org](https://igv.org). 3Dmol.js NIH/NIGMS R35GM140753 — [3Dmol.js docs](https://3dmol.csb.pitt.edu/doc/index.html). iCn3D is a US Government work by NCBI/NLM staff — [iCn3D LICENSE.md](https://raw.githubusercontent.com/ncbi/icn3d/master/LICENSE.md). OneZoom is a UK charity (no. 1163559) — [OneZoom embedding page footer](https://www.onezoom.org/developer/embedding).
- Copyleft / restricted licences found: Auspice AGPL-3.0-only — [auspice](https://registry.npmjs.org/auspice); Taxonium GPL-3.0 — [Taxonium LICENSE](https://raw.githubusercontent.com/theosanderson/taxonium/master/LICENSE); Archaeopteryx.js LGPL-3.0-or-later — [archaeopteryx](https://registry.npmjs.org/archaeopteryx); Pyodide MPL-2.0 (file-level copyleft) — [pyodide](https://registry.npmjs.org/pyodide); OneZoom custom non-profit licence — [OZtree license.txt](https://raw.githubusercontent.com/OneZoom/OZtree/main/license.txt); UCSC browser commercial licence requirement — [UCSC licence](https://genome.ucsc.edu/license/); Allen Institute non-commercial content terms — [Allen terms](https://alleninstitute.org/terms-of-use/).
- Public-domain-equivalent code: Ideogram.js is CC0 — [Ideogram LICENSE](https://raw.githubusercontent.com/eweitz/ideogram/master/LICENSE); iCn3D (minus DelPhi) is a public-domain US Government work with a citation request — [iCn3D LICENSE.md](https://raw.githubusercontent.com/ncbi/icn3d/master/LICENSE.md).

### Inferences
- The igv.js grant U24CA258406 began September 2021 as a five-year award, so its original term would end around autumn 2026; whether it was renewed was not established. Releases continued through October/November 2026, so there is no visible slowdown, but funding continuity is a question to check.
- JBrowse is mid-way through a major rewrite (v5 beta cadence of roughly one beta per week in Oct/Nov) with stable v4 frozen since May 2026; adopting now means choosing between a stable line that is about to be superseded and a beta whose APIs (package folds/renames in beta.19/20) are still moving.
- US federal science funding conditions in 2026 (NIH unified funding strategy) are general context, not evidence about any specific tool; several tools here (JBrowse, igv.js, 3Dmol.js, iCn3D) depend on NIH support.

### Gaps
- Mol*'s current funding and core-team size were not retrieved (docs landing page only covered installation). No funding information was gathered for HiGlass, Gosling, GenomeSpy, phylotree.js, Phylocanvas, biowasm, uchimata.
- The JBrowse grant record comes from a third-party mirror, not NIH RePORTER directly.
- Open issue counts include pull requests and were not split.

---

## 3. JBrowse 2 versus IGV.js for static-hosted data, bundle size, mobile, accessibility and deep links

### Takeaway
For a static-first educational site, igv.js is the lighter and simpler embed (one dependency-free 434 kB-gzip file, flag-based UI reduction, opt-in query-parameter init), while JBrowse 2 is 3 to 4 times heavier (1.36 MB gzip for the linear view alone) but offers a richer architecture (plugins, synteny/circular/MSA views, a v5 build-your-own-UI layer and built-in URL/session parameters in JBrowse Web). Neither documents mobile/touch behaviour or accessibility conformance.

### Cited Findings
- Bundle size (measured): igv.js `igv.esm.min.js` 1,503,917 bytes raw / 434,043 gzip; JBrowse LGV UMD 5,716,337 / 1,361,603; JBrowse CGV UMD 4,394,890 / 1,057,926; JBrowse app UMD 7,402,093 / 1,705,073. — [jsDelivr: igv](https://cdn.jsdelivr.net/npm/igv@3.8.10/dist/igv.esm.min.js); [jsDelivr: JBrowse LGV](https://cdn.jsdelivr.net/npm/@jbrowse/react-linear-genome-view2@4.3.0/dist/react-linear-genome-view.umd.production.min.js); [jsDelivr: JBrowse CGV](https://cdn.jsdelivr.net/npm/@jbrowse/react-circular-genome-view2@4.3.0/dist/react-circular-genome-view.umd.production.min.js); [jsDelivr: JBrowse app](https://cdn.jsdelivr.net/npm/@jbrowse/react-app2@4.3.0/dist/react-app.umd.production.min.js)
- Static hosting, igv.js: the data server must "support HTTP Range requests in order to allow retrieval of a subset of the data in the file" and data must "include CORS headers unless the data file is served from the same host as the web page." — [igv.js Data Server Requirements](https://igv.org/doc/igvjs/Data-Server-Requirements/)
- Static hosting, JBrowse: v4.1.15 "replaces http-range-fetcher to fix HTTP 416 errors", confirming range-request based access; indexed-format parsers are published as standalone MIT packages by GMOD (see 1b). — [JBrowse releases](https://github.com/GMOD/jbrowse-components/releases); [@gmod/tabix](https://registry.npmjs.org/@gmod%2ftabix)
- Deep links, JBrowse Web: supports `?config=`, `&assembly=`, `&loc=` (coordinates or gene name with a text index), `&tracks=`, `&sessionTracks=`, `&highlight=`, `&nav=` (hide navigation bar), `&tracklist=`, `&hubURL=`, `&renderer=` (`webgpu`, `webgl` or `canvas2d`), and `&session=` with prefixes `spec-`, `share-`, `encoded-`, `json-`, `local-`; "The Share button writes every link as a hash URL". — [JBrowse URL params docs](https://jbrowse.org/jb2/docs/urlparams/)
- Deep links, JBrowse embedded components: "The page owns the URL"; LGV/CGV have "No built-in saving or loading" of sessions; callbacks `onLocationChange`, `onFeatureSelect`, `onSessionChange` let the host app persist state; `location` and `highlight` shorthands apply over a session. — [JBrowse embedded components docs](https://jbrowse.org/jb2/docs/embedded_components/)
- Deep links, igv.js: `queryParametersSupported` (default false) enables initialisation from page query parameters; `locus` sets initial position(s). — [igv.js Browser Creation](https://igv.org/doc/igvjs/Browser-Creation/)
- UI reduction: igv.js `showNavigation`, `showIdeogram`, `showRuler`, `showChromosomeWidget`, `showSVGButton` etc. — [igv.js Browser Creation](https://igv.org/doc/igvjs/Browser-Creation/). JBrowse `hideHeader`, `menuBar` off, `disableAddTracks`, and (v5) `@jbrowse/display-ui` to assemble a custom UI. — [JBrowse embedded components docs](https://jbrowse.org/jb2/docs/embedded_components/)
- Rendering: JBrowse v5 is "GPU rendering and a near-complete rewrite" with a URL switch between `webgpu`, `webgl` and `canvas2d` backends. — [JBrowse releases](https://github.com/GMOD/jbrowse-components/releases); [JBrowse URL params docs](https://jbrowse.org/jb2/docs/urlparams/)
- Framework coupling: JBrowse embedded components require React 19+ (or a script bundle with its own React); igv.js has no external dependencies. — [JBrowse embedded components docs](https://jbrowse.org/jb2/docs/embedded_components/); [igv.js README](https://github.com/igvteam/igv.js)
- Mobile/accessibility evidence: JBrowse closed "Add touch events for LGV" (#1026) on 28 Sep 2026 and fixed tab-navigation of menus (#3841) in Aug 2026; no screen-reader/ARIA issues found. igv.js issue search surfaced no visible mobile, touch or screen-reader issues. — [JBrowse issue search](https://github.com/GMOD/jbrowse-components/issues?q=is%3Aissue+mobile+OR+touch+OR+accessibility+OR+keyboard); [igv.js issue search](https://github.com/igvteam/igv.js/issues?q=is%3Aissue+mobile+OR+touch+OR+accessibility+OR+keyboard)

### Inferences
- Both browsers render tracks to canvas/WebGL, so track content is opaque to screen readers by construction; an educational platform would need to supply its own text alternatives (in the manner of AltGosling for Gosling) regardless of which is embedded.
- JBrowse's touch-event issue being closed only in late September 2026 suggests touch support landed in the v5 beta line rather than stable v4.3.0 (May 2026); this should be tested, not assumed.
- JBrowse "share-" short links imply a key held by a server-side store (the docs mention keeping "a short link's key out of the web server's logs"); for a static-first site, self-contained `spec-`/`encoded-` sessions or app-owned URL state are the safe options.
- For hiding "tracks and coordinates until the user is ready", igv.js gets close with flags alone but still presents a track-stack metaphor; JBrowse v5 `display-ui` is architecturally the more flexible route to a bespoke UI but is beta and heavy.

### Gaps
- No documentation statement on touch gestures (pinch zoom, pan) or minimum mobile hardware for either browser; no measured performance on phones.
- igv.js session-file/share-URL features and its custom-track extension API were not confirmed from docs pages fetched in this session.
- Whether JBrowse `share-` links depend on a JBrowse-hosted service was not confirmed (docs page truncated).
- Tree-shaken ESM bundle sizes (versus the UMD "everything" bundles measured) were not measured for JBrowse.

---

## 4. Is Mol* clearly the best choice for structures? Bundle size, mobile limits, lighter options

### Takeaway
Mol* is the most capable and best-backed viewer and has genuine headless modes for a custom UI, but its pre-built viewer is about 1.5 MB gzipped (PDBe Molstar 1.76 MB), roughly nine times 3Dmol.js (169 kB gzipped). For phones and simple "show this protein, highlight this residue" interactions, 3Dmol.js is the credible lightweight option, with documented touch gestures; Mol* is justified where BinaryCIF, large structures, AlphaFold confidence themes or MolViewSpec storytelling are needed.

### Cited Findings

| Viewer | Version / date | Licence | Health | Bundle (raw / gzip) | Embedding |
|---|---|---|---|---|---|
| Mol* (`molstar`) | 5.13.1, 2026-10-08 (GitHub release v5.13.0) | MIT | repo pushed 2026-11-30; 102 open; 1,049 stars; 2 npm maintainers; 330 versions | `build/viewer/molstar.js` 5.27 MB / 1.51 MB + CSS 73 kB / 17 kB; `mvs-stories.js` 3.94 MB / 1.12 MB | Viewer wrapper; React plugin UI; headless `PluginContext`; bare `Canvas3D` |
| PDBe Molstar | 3.12.0, 2026-04-24 | Apache-2.0 | repo pushed 2026-11-30; 17 open; 143 stars; 4 npm maintainers | plugin 6.10 MB / 1.76 MB; web component 6.11 MB / 1.77 MB | JS plugin or web component |
| NGL | 2.5.0, 2026-09-03 (GitHub "latest release" tag is the old v0.9.3) | MIT | repo pushed 2026-09-03; **204 open**; 736 stars | `ngl.js` 1.29 MB / 358 kB; ESM 813 kB / 233 kB | plain JS (three.js based) |
| 3Dmol.js | 3.0.0, 2026-11-22 | BSD-3-Clause (LICENSE read) | repo pushed 2026-11-23; 45 open; 1,040 stars; 2 npm maintainers | `3Dmol-min.js` 580 kB / 169 kB | script tag, npm, hosted viewer URL |
| iCn3D (NCBI) | 3.55.0, 2026-11-13 | public-domain US Government work, except DelPhi component (no commercial use without permission) | repo pushed 2026-11-13; 10 open; 178 stars; 267 versions | `icn3d.min.js` 2.33 MB / 575 kB (plus jQuery, jQuery UI, three.js) | iframe or JS library |
| MolViewSpec | repo `molstar/mol-view-spec`; Python package `molviewspec` on PyPI (not on npm) | MIT | repo last pushed 2026-09-22; 17 open | n/a | declarative scene spec consumed by Mol* |

Sources: [molstar](https://registry.npmjs.org/molstar); [GitHub API: molstar](https://api.github.com/repos/molstar/molstar); [molstar latest release](https://github.com/molstar/molstar/releases/latest); [jsDelivr: molstar.js](https://cdn.jsdelivr.net/npm/molstar@5.13.1/build/viewer/molstar.js); [jsDelivr: mvs-stories.js](https://cdn.jsdelivr.net/npm/molstar@5.13.1/build/mvs-stories/mvs-stories.js); [pdbe-molstar](https://registry.npmjs.org/pdbe-molstar); [GitHub API: pdbe-molstar](https://api.github.com/repos/molstar/pdbe-molstar); [jsDelivr: pdbe-molstar-plugin.js](https://cdn.jsdelivr.net/npm/pdbe-molstar@3.12.0/build/pdbe-molstar-plugin.js); [ngl](https://registry.npmjs.org/ngl); [GitHub API: ngl](https://api.github.com/repos/nglviewer/ngl); [jsDelivr: ngl.js](https://cdn.jsdelivr.net/npm/ngl@2.5.0/dist/ngl.js); [3dmol](https://registry.npmjs.org/3dmol); [3Dmol LICENSE](https://raw.githubusercontent.com/3dmol/3Dmol.js/master/LICENSE); [GitHub API: 3Dmol.js](https://api.github.com/repos/3dmol/3Dmol.js); [jsDelivr: 3Dmol-min.js](https://cdn.jsdelivr.net/npm/3dmol@3.0.0/build/3Dmol-min.js); [icn3d](https://registry.npmjs.org/icn3d); [iCn3D LICENSE.md](https://raw.githubusercontent.com/ncbi/icn3d/master/LICENSE.md); [jsDelivr: icn3d.min.js](https://cdn.jsdelivr.net/npm/icn3d@3.55.0/icn3d.min.js); [GitHub API: mol-view-spec](https://api.github.com/repos/molstar/mol-view-spec).

- Mol* offers four instantiation levels: (1) `molstar.Viewer.create()` with options such as `layoutShowControls: false`, `layoutShowLog: false`, `viewportShowAnimation: false`; (2) `createPluginUI` with a `PluginUISpec` and React (`renderReact18`); (3) "The PluginContext can be instantiated without using the default React UI" on a `<canvas>`; (4) `Canvas3D` alone without state management. — [Mol* Creating Instance docs](https://molstar.org/docs/v5/plugin/instance/)
- Mol* bundle-size guidance: the pre-built viewer "increases the bundle size significantly, especially by including the video-export" (mp4 export is almost 0.5 MB compressed); to shrink, clone, edit the extensions file and run `npm run build:apps`. — [Mol* Creating Instance docs](https://molstar.org/docs/v5/plugin/instance/)
- PDBe Molstar options: `hideControls` (hides all control panels), `hideCanvasControls` (`'expand'`, `'controlToggle'`, `'controlInfo'`, `'selection'`, `'animation'`, `'trajectory'`), `reactive` (layout by window size), `sequencePanel`, `alphafoldView` (applies the AlphaFold confidence-score colour theme), `customData { url, format, binary }`, `encoding` `'bcif' | 'cif'`, `selection { data, nonSelectedColor }`, `granularity` (default `'residue'`), `subscribeEvents`. Helper methods are documented on a separate wiki page. — [PDBe Molstar wiki](https://github.com/molstar/pdbe-molstar/wiki/1.-PDBe-Molstar-as-JS-plugin)
- MolViewSpec is "a toolkit for standardized description of reproducible molecular visualizations": components by chain/sequence position, representations, colours, labels, tooltips, camera focus, annotation-driven colouring, and multi-state "stories"; the Mol* extension is the reference implementation; Python builder on PyPI. — [MolViewSpec docs](https://molstar.org/mol-view-spec-docs/)
- 3Dmol.js: formats include PDB, mmCIF, BinaryCIF, SDF, MOL2, XYZ; styles sphere/stick/line/cross/cartoon/surface; "clickable interactivity"; core viewer needs no jQuery global; optional UI is a separate bundle; touch: single touch rotates, pinch zooms, triple touch translates; "Device graphics memory and browser limits can restrict the size of structures and surfaces"; requires WebGL. — [3Dmol.js docs](https://3dmol.csb.pitt.edu/doc/index.html)
- iCn3D: embeddable by iframe (always the latest version) or as a JS library requiring jQuery, jQuery UI and three.js; loads AlphaFold models by UniProt ID (`afid`); formats PDB, mmCIF, Mol2, SDF, XYZ; the npm package is intended for Node.js batch scripts. — [iCn3D README](https://github.com/ncbi/icn3d)
- RCSB maintains an "NGL to Mol* UI migration guide", i.e. RCSB has moved from NGL to Mol*. — [RCSB migration guide](https://www1.rcsb.org/docs/3d-viewers/ngl-to-mol*-ui-migration-guide)

### Inferences
- "Clearly best" holds for capability and institutional backing (PDBe, RCSB and AlphaFold DB ecosystems use it), not for payload: a custom Mol* build without extensions is the documented way to reduce size, but no measured figure for a minimal headless build was obtained.
- Linking genomic positions to residues: PDBe Molstar's `selection`/`granularity: 'residue'` options and MolViewSpec's sequence-position selectors provide declarative residue highlighting; 3Dmol.js supports it through atom-property selections (residue index), which is enough for "this codon maps to this residue" interactions.
- pLDDT colouring: built in via PDBe Molstar `alphafoldView`. In 3Dmol.js it would need a custom colour function over the B-factor field, where AlphaFold stores pLDDT (the B-factor convention is confirmed by third-party docs; the exact 3Dmol.js API was not verified).
- A two-tier strategy is plausible: 3Dmol.js (or a pre-rendered image) as the default on phones, with Mol* lazy-loaded on demand for richer views.
- NGL is still released (2.5.0, Sept 2026) but carries 204 open issues and has been displaced at RCSB; it offers little over 3Dmol.js (smaller) or Mol* (more capable).

### Gaps
- **No primary-source statement on Mol* mobile/iOS behaviour or memory limits was found**; the GitHub issue search request failed. Needs device testing.
- Mol* tree-shaken/headless bundle size not measured; `mvs-stories` web-component usage not confirmed from docs.
- PDBe Molstar helper methods (`visual.select`, `visual.highlight`, `visual.focus`) are on a wiki page that was not fetched; names are unverified.
- 3Dmol.js declarative `data-` attribute embedding and its exact B-factor colour-scheme API were not confirmed.
- Accessibility (keyboard, screen reader) of all structure viewers: nothing found.

---

## 5. Is a custom lightweight gene/sequence view (Canvas/SVG + @gmod parsers) a credible alternative to embedding a full genome browser?

### Takeaway
Yes on the evidence available: the data-access layer is available as small, MIT-licensed, actively released standalone packages (a few kB to tens of kB each), so a bespoke Canvas/SVG gene view avoids 0.43 to 1.7 MB of browser bundle and the researcher UI, while retaining range-request access to the same static file formats. The cost is that rendering, interaction, accessibility and layout must be built in-house.

### Cited Findings
- Parser sizes (measured core files): `@gmod/indexedfasta` 6 kB / 2.2 kB gz; `@gmod/twobit` 11.5 kB / 3.6 kB gz; `@gmod/gff` parse module 12.5 kB / 3.1 kB gz; `@gmod/bbi` core 16.6 kB / 4.7 kB gz plus block-view 35 kB / 9 kB and an inlined WASM inflate 61 kB / 24 kB; `@gmod/tabix` pre-built bundle 196 kB / 71 kB gz. — [jsDelivr: @gmod/indexedfasta](https://www.jsdelivr.com/package/npm/@gmod/indexedfasta); [jsDelivr: @gmod/twobit](https://www.jsdelivr.com/package/npm/@gmod/twobit); [jsDelivr: @gmod/gff](https://www.jsdelivr.com/package/npm/@gmod/gff); [jsDelivr: @gmod/bbi](https://www.jsdelivr.com/package/npm/@gmod/bbi); [jsDelivr: @gmod/tabix](https://www.jsdelivr.com/package/npm/@gmod/tabix)
- All listed @gmod packages are MIT and were released between March and November 2026 (most in Oct/Nov 2026), with three npm maintainers each. — [@gmod/bbi](https://registry.npmjs.org/@gmod%2fbbi); [@gmod/tabix](https://registry.npmjs.org/@gmod%2ftabix); [@gmod/indexedfasta](https://registry.npmjs.org/@gmod%2findexedfasta); [@gmod/twobit](https://registry.npmjs.org/@gmod%2ftwobit); [@gmod/gff](https://registry.npmjs.org/@gmod%2fgff)
- By comparison, the smallest full browser bundle is igv.js at 434 kB gzip and JBrowse LGV is 1.36 MB gzip. — [jsDelivr: igv](https://cdn.jsdelivr.net/npm/igv@3.8.10/dist/igv.esm.min.js); [jsDelivr: JBrowse LGV](https://cdn.jsdelivr.net/npm/@jbrowse/react-linear-genome-view2@4.3.0/dist/react-linear-genome-view.umd.production.min.js)
- JBrowse itself is moving towards composable pieces: v5 `@jbrowse/display-ui` with `createViewState` is described as "a build-your-own UI". — [JBrowse embedded components docs](https://jbrowse.org/jb2/docs/embedded_components/)
- Reusable intermediate components exist: SeqViz (MIT, 188 kB gzip, React; linear/circular sequence viewer) and Nightingale custom elements (about 20 kB gzip per element, e.g. `nightingale-sequence`). — [seqviz](https://registry.npmjs.org/seqviz); [jsDelivr: seqviz.min.js](https://cdn.jsdelivr.net/npm/seqviz@3.10.26/dist/seqviz.min.js); [jsDelivr: nightingale-sequence](https://cdn.jsdelivr.net/npm/@nightingale-elements/nightingale-sequence@5.12.0/dist/index.js)
- Ideogram.js (CC0, 112 kB gzip) covers the chromosome-level overview. — [Ideogram LICENSE](https://raw.githubusercontent.com/eweitz/ideogram/master/LICENSE); [jsDelivr: ideogram.min.js](https://cdn.jsdelivr.net/npm/ideogram@1.53.0/dist/js/ideogram.min.js)
- Single-file range-request archives beyond genomics formats: PMTiles (8 kB gzip client; spec public domain), zarrita (Zarr v2/v3 client), hyparquet (pure-JS Parquet reader, 311 kB unpacked). — [PMTiles LICENSE](https://raw.githubusercontent.com/protomaps/PMTiles/main/LICENSE); [zarrita](https://registry.npmjs.org/zarrita); [hyparquet](https://registry.npmjs.org/hyparquet)

### Inferences
- A layered design is supported by the evidence: custom SVG/Canvas "gene story" views fed by @gmod parsers for the default learner path (SVG being natively focusable and labelable for keyboard and screen-reader access), with a lazily loaded full browser (igv.js for weight, or JBrowse for breadth) as an optional "researcher mode".
- An educational site with a curated set of genes could go further and pre-extract per-gene JSON at build time, needing no binary parsers at all on the learner path; parsers then matter only for free exploration.
- Risk of custom: re-implementing feature layout (collision packing, zoom levels, strand/exon glyphs) and coordinate handling is where genome browsers have years of edge-case fixes; scope should be kept deliberately narrow (single gene/transcript, sequence, variants).
- Because GFF3/BED tabix and BigBed access all rely on HTTP range requests, the static host/CDN must honour `Range` and expose CORS headers (stated explicitly by igv.js docs for its own use; the same mechanism applies to @gmod parsers).

### Gaps
- No published case study of an educational platform choosing custom views over an embedded browser was found in this session; the conclusion rests on size/licence/maintenance evidence and architecture reasoning.
- Total tree-shaken size of a realistic parser set (indexedfasta + bbi + tabix + gff + generic-filehandle2) was not measured as one bundle.
- `@gmod/bbi` ships an inlined WASM inflate module; whether this affects strict CSP (`wasm-unsafe-eval`) was not checked.

---

## 6. What existing 3D double-helix / nucleosome / chromosome / cell renderings or assets are openly licensed and reusable?

### Takeaway
NIH 3D hosts reusable nucleosome and DNA meshes with per-entry licences that vary (public domain, CC-BY 4.0, and CC-BY-NC), so each asset must be checked individually; cell-scale content from the Allen Institute is under non-commercial terms. Procedurally generating helices/nucleosomes from PDB coordinates with an MIT-licensed viewer or three.js sidesteps asset licensing entirely.

### Cited Findings
- NIH 3D entry 3DPX-015090: surface model of the nucleosome core particle with 146 bp DNA (PDB 1AOI), licensed CC BY 4.0. — [NIH 3D 3DPX-015090](https://3d.nih.gov/entries/3DPX-015090)
- Search results (not individually opened) report: 3DPX-003684 flexible nucleosome model split into DNA and protein surfaces listed as public domain; 3DPX-012095 nucleosome DNA model listed as CC-BY; 3DPX-023475 multicolour nucleosome with GLB/STL/OBJ downloads listed as **CC-BY-NC**. — [NIH 3D 3DPX-003684](https://3d.nih.gov/entries/3DPX-003684); [NIH 3D 12095](https://3d.nih.gov/entries/12095/2); [NIH 3D 3DPX-023475](https://3d.nih.gov/entries/3dpx-023475)
- Commercial marketplaces (CGTrader, TurboSquid) offer DNA/histone models under "royalty free" or paid licences, not Creative Commons. — [CGTrader DNA helix](https://www.cgtrader.com/3d-models/science/medical/the-dna-helix); [TurboSquid histone](https://www.turbosquid.com/3d-models/histone-structure-3d-model-2128642)
- Allen Institute Terms of Use generally limit content to research or non-commercial use; commercial use needs written permission; citation policy applies. — [Allen Institute terms](https://alleninstitute.org/terms-of-use/); [citation policy](https://alleninstitute.org/citation-policy)
- Code for cell/volume viewers is permissive: cellPACK MIT; vole-core BSD-3-Clause (npm field); Simularium viewer MIT (npm) / Apache-2.0 (GitHub classification). — [cellPACK PyPI](https://pypi.org/project/cellpack/); [vole-core](https://registry.npmjs.org/@aics%2fvole-core); [simularium-viewer](https://registry.npmjs.org/@aics%2fsimularium-viewer)
- 3D genome model viewers that render chromatin from coordinate data: uchimata (MIT, 266 kB gzip, active Nov 2026) and Spacewalk (MIT, idle since Nov 2025). — [uchimata](https://registry.npmjs.org/uchimata); [GitHub API: spacewalk](https://api.github.com/repos/igvteam/spacewalk)
- OneZoom's tree images carry per-image Creative Commons / public-domain licences, but files in the code repo's `/static/images` are not licensed for reuse. — [OneZoom developer page](https://onezoom.org/developer); [OZtree license.txt](https://raw.githubusercontent.com/OneZoom/OZtree/main/license.txt)

### Inferences
- NIH 3D models are frequently authored for 3D printing (STL-first, dense meshes); they would likely need decimation and conversion to glTF/GLB with Draco/meshopt compression before use on phones.
- For the DNA double helix and nucleosome, generating geometry at run time from PDB entries (e.g. 1AOI for the nucleosome, as used by the NIH 3D model) via Mol*/3Dmol.js, or a parametric helix in three.js, avoids third-party asset licences and keeps the visual scientifically accurate; PDB coordinate data licensing should be confirmed by the researcher covering data sources.
- Any CC-BY asset requires visible attribution; CC-BY-NC assets are a compliance risk if the platform ever has commercial partners or paid tiers, and should be excluded by policy.

### Gaps
- Sketchfab, Wikimedia Commons and PDB-101 asset licences were not surveyed (searches returned only NIH 3D).
- No openly licensed, web-ready (glTF) whole-chromosome or mitotic-chromosome model was identified.
- cellPACK/Mesoscope recipe and model-output licences, and the licence of Allen integrated-cell 3D models specifically, were not found; only the general Allen terms were.
- No "open BioRender alternative" was researched.
- Three of the four NIH 3D licences above come from search-result summaries, not from opening each entry.

---

## 7. WebGPU readiness in late 2026: should WebGL2 remain the baseline?

### Takeaway
WebGPU is enabled by default in Chromium (desktop since 113, most Android 12+ devices since 121), Safari 26 on macOS/iOS/iPadOS/visionOS, and Firefox on Windows (141) and Apple-silicon macOS (145/147), with caniuse reporting about 88.6% global support; but Firefox on Linux, Android and Intel Macs, and some Android/Linux GPU classes in Chrome, are still not shipped. For a school audience (older Android phones, Chromebooks, Linux, managed devices), WebGL2 should remain the baseline with WebGPU as progressive enhancement.

### Cited Findings
- caniuse global WebGPU support: 88.63% (86.83% full + 1.8% partial). Chrome 113+, Edge 113+, Chrome for Android, Samsung Internet 24+, Safari iOS 26.0+ supported; Safari macOS 26.0+ shown as partial; Firefox desktop and Firefox for Android shown as disabled by default. — [caniuse: WebGPU](https://caniuse.com/webgpu)
- gpuweb implementation status (last edited 2 Oct 2026): Chromium supported on Mac/Windows x86-64/ChromeOS since 113; Android 12+ on ARM/Qualcomm/Intel GPUs since 121; Imagination GPUs on Android 16+ since 139; Samsung Xclipse and other Android GPUs "TBD"; Linux Intel Gen12+ since 144 and NVIDIA on Wayland since 147, other Linux GPUs behind a flag; Windows ARM64 behind a flag. — [gpuweb Implementation Status](https://github.com/gpuweb/gpuweb/wiki/Implementation-Status)
- Firefox: Windows since 141; Apple-silicon Mac since 145 (macOS 26+) and 147 (all macOS versions); Intel Mac and Linux in Nightly only; Android behind a flag, disabled by default. — [gpuweb Implementation Status](https://github.com/gpuweb/gpuweb/wiki/Implementation-Status)
- Safari: WebGPU enabled by default in version 26 on macOS, iOS/iPadOS and visionOS. — [gpuweb Implementation Status](https://github.com/gpuweb/gpuweb/wiki/Implementation-Status); [web.dev, 25 Nov 2025](https://web.dev/blog/webgpu-supported-major-browsers)
- **Source conflict**: caniuse marks Firefox desktop as "disabled by default" for all versions and Safari macOS as "partial", whereas the gpuweb wiki and web.dev state Firefox ships WebGPU by default on Windows (141) and Apple-silicon macOS, and Safari 26 ships it by default. The likely explanation is that caniuse's single per-browser cell cannot express per-OS rollout; the gpuweb wiki is the more granular primary source. — [caniuse](https://caniuse.com/webgpu); contradicted in part by [gpuweb wiki](https://github.com/gpuweb/gpuweb/wiki/Implementation-Status)
- Library readiness: three.js r187 ships separate `three.webgpu.js` (1.35 MB / 266 kB gzip, unminified) and TSL builds alongside the core. — [jsDelivr: three.webgpu.js](https://cdn.jsdelivr.net/npm/three@0.187.0/build/three.webgpu.js)
- Community reports (forum/blog, lower confidence): three.js `WebGPURenderer` falls back to WebGL 2 automatically, but WebGPU-only features such as compute must be avoided if the fallback is required. — [three.js forum](https://discourse.threejs.org/t/webgpurenderer-forcewebgl-true-vs-webglrenderer/87805/2)
- JBrowse v5 exposes `&renderer=webgpu|webgl|canvas2d`, i.e. a genome browser shipping WebGPU with WebGL and Canvas2D fallbacks. — [JBrowse URL params docs](https://jbrowse.org/jb2/docs/urlparams/)
- Mol* is described by its site as providing "high quality WebGL based molecular data visualization"; 3Dmol.js requires WebGL. — [molstar.org](https://molstar.org); [3Dmol.js docs](https://3dmol.csb.pitt.edu/doc/index.html)

### Inferences
- The domain libraries that matter most here (Mol*, 3Dmol.js, NGL, HiGlass/PixiJS, deck.gl-based viewers, igv.js on Canvas) run on WebGL or Canvas today, so a WebGL2 baseline loses nothing in library compatibility; WebGPU-only code would exclude Firefox on Android/Linux and a tail of Android GPUs, which are plausible devices in schools.
- Safari 26 is tied to the OS 26 generation, so iPhones/iPads/Macs that cannot or have not upgraded remain WebGL-only; school-managed devices often lag OS updates.
- If custom 3D is built on three.js, using `WebGPURenderer` with its WebGL2 backend and avoiding compute shaders gives one code path for both; this pattern is reported by the community but was not confirmed from official three.js documentation in this session.
- The roughly 11% of global usage without WebGPU (per caniuse) is likely over-represented among low-end and older devices, which matters for an equity-minded education product.

### Gaps
- The official three.js manual page on `WebGPURenderer` returned 404, so its official maturity status ("experimental" versus stable) is unverified; the same applies to Babylon.js, PixiJS v8 and deck.gl v9 WebGPU backend status.
- No data on WebGPU availability specifically on school Chromebooks or managed Android devices.
- Mozilla's stated expectation of shipping Linux/Android "in 2026" had not been reflected as shipped in the wiki as of its 2 Oct 2026 edit; status for Firefox 162+ on those platforms is unknown.
- WebGL2 global support percentage was not retrieved for comparison.
