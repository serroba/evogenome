# Educational and public-facing genomics, molecular biology and evolution platforms: competitive and capability analysis

State as of 2 December 2026.

Verification key used throughout:
- **[fetched]** = I opened the primary page and read the relevant text.
- **[snippet]** = taken from a search-engine summary of the linked page; the page itself was not opened. Treat as probable but re-check before quoting.
- Anything with no source is in a Gaps list and labelled "unverified background knowledge".

Coverage caveat for the report writer: the brief listed about 60 platforms. I verified about 25 against sources. The rest are listed in the Gaps of the first section with what I could not confirm. Do not present those as researched.

---

## 1. Platform profiles: audience, interactivity, real data, scale-linking, licence, registration, maintenance status

### Takeaway
The landscape splits cleanly into two groups that almost never overlap: (a) school-level resources that are illustrated or simulated and usually have restrictive or unclear reuse terms (Learn.Genetics, HHMI BioInteractive, DNALC sites), and (b) real-data research tools with permissive licences but undergraduate-or-above usability (Ensembl, UCSC, JBrowse 2, Mol*, Nextstrain). The most reusable assets are code and data (Mol* / RCSB data CC0, JBrowse 2 Apache-2.0, Open Tree data CC0, PhET CC BY sims, yourgenome.org CC BY text, NHGRI public-domain media), while the best-known school content (Learn.Genetics) explicitly forbids embedding.

### Cited Findings

#### DNA Subway and DNA Learning Center (CSHL)
- A sunset notice on the DNA Subway domain says the current DNA Subway site will be removed in early 2026; the team was investigating extended Red Line guest support, but that too would be removed by June 2026 [snippet] — [DNA Subway sunset notice](https://dnasubway.cyverse.org/sunset)
- The old `dnasubway.cyverse.org` host now 301-redirects to `dnasubway.org`, and both the home page and `/sunset` on the new host return only the page title "DNA Subway 2.0" to a non-JavaScript fetch [fetched]. So a "2.0" site exists at the new address, but I could not read its content, lines, or login rules — [dnasubway.org](https://dnasubway.org/)
- In the legacy version, guests could use only the Red, Yellow and Blue lines with some Red Line functions disabled, guest work was not saved, and full access needed a CyVerse account requested through the CyVerse user portal [snippet; guide may be outdated] — [CyVerse DNA Subway guide](https://cyverse-learning-materials.github.io/dnasubway_guide/step1)
- CyVerse announced on 9 September 2025 that inactive accounts would be removed [snippet] — [CyVerse DNA Subway page](https://cyverse.org/dna-subway)
- DNALC describes DNA Subway as a "Fast Track to Gene Annotation and Genome Analysis" [snippet] — [DNALC DNA Subway page](https://dnalc.cshl.edu/websites/dnasubway.html)
- The English "DNA from the Beginning" was rebuilt in HTML5 and no longer needs Flash or the Ruffle emulator; some translated editions are no longer available because of the end of Flash [snippet] — [DNA from the Beginning language page](https://dnaftb.org/language.html)
- "Genes to Cognition Online" is retired (a standalone 3D Brain page survives), and myDNAi / Lesson Builder (the DNA Interactive teacher tool) is retired; much animation content remains in the DNALC Resources section [snippet] — [DNALC websites list](https://dnalc.cshl.edu/websites/)

#### PDB-101 / RCSB PDB
- PDB archive data files and API data are CC0 1.0 [fetched] — [RCSB PDB usage policy](https://www.rcsb.org/pages/usage-policy)
- Molecular images from Structure Summary pages are available under the same terms as the data; attribution to structure authors and RCSB PDB is "encouraged" [fetched] — [RCSB PDB usage policy](https://www.rcsb.org/pages/usage-policy)
- Molecule of the Month illustrations are CC-BY-4.0, with attribution to David S. Goodsell and the RCSB PDB [fetched] — [RCSB PDB usage policy](https://www.rcsb.org/pages/usage-policy)
- Molecule of the Month article text is copyrighted; it can be reprinted only with permission, with attribution, and unchanged. Other articles and text on the RCSB site are also copyrighted [fetched] — [RCSB PDB usage policy](https://www.rcsb.org/pages/usage-policy)
- RCSB software is distributed under MIT or Apache 2.0 [fetched] — [RCSB PDB usage policy](https://www.rcsb.org/pages/usage-policy)
- The usage policy does not state a separate licence for other PDB-101 materials (Guide to Understanding PDB Data, curricula, posters) [fetched] — [RCSB PDB usage policy](https://www.rcsb.org/pages/usage-policy)

#### Learn.Genetics (University of Utah Genetic Science Learning Center)
- Site sections are Genetics, Cell Biology, Plants, Ecology, Evolution, Human Health, Neuroscience, Science Tools, Earth Science and Career Exploration; footer copyright is 2026, University of Utah; the home page carries a donation link and no funding statement [fetched] — [Learn.Genetics home](https://learn.genetics.utah.edu/)
- The permissions policy grants only a "revocable license to download and print hard copy versions of the material ... for your personal use"; classroom use by individual teachers and students is allowed if no fee is charged and credit plus URL is given [fetched] — [Learn.Genetics permissions policy](https://learn.genetics.utah.edu/policies/permission/)
- Ordinary hyperlinks are allowed, but "you cannot use inline links to any of the content of our website", "nor may you incorporate into another website or other product or service any intellectual property" [fetched] — [Learn.Genetics permissions policy](https://learn.genetics.utah.edu/policies/permission/)
- Modification, copying, distribution, transmission, performance, broadcast and publication all need written permission, requested by post, with a stated four-to-six-week response time; no Creative Commons licence is named [fetched] — [Learn.Genetics permissions policy](https://learn.genetics.utah.edu/policies/permission/)

#### Ensembl
- Ensembl is moving to a new platform. EBI says the browser and database have moved with the URL still at www.ensembl.org and a 2026-07 release; other Ensembl pages say the beta site "will become the default" in summer 2026, with the legacy release kept at jun2026.archive.ensembl.org. Sources disagree on whether the switch is complete [snippet] — [EBI: Ensembl rolls out new website](https://www.ebi.ac.uk/about/news/updates-from-data-resources/ensembl-new-website/); tense conflict with [Ensembl Metazoa platform transition notice](https://metazoa.ensembl.org/info/website/browsers.html)
- The new site hosts over 5,200 genomes across animals, plants, bacteria, archaea and fungi [snippet] — [Ensembl Metazoa platform transition notice](https://metazoa.ensembl.org/info/website/browsers.html)
- Ensembl's educator materials are pitched at "Beginner (BSc./MSc.)" and currently cover Ensembl versions up to 116; materials for the new site are to follow [snippet] — [Ensembl for Educators](https://training.ensembl.org/educators)

#### UCSC Genome Browser
- "Support for the GBiB product ended in 2025." UCSC recommends its Dockerfile instead, or Genome Browser in the Cloud (GBiC) [fetched] — [UCSC GBiB help page](https://genome.ucsc.edu/goldenPath/help/gbib.html)
- GBiB was free for non-profit academic research and personal use; corporate use requires a licence, a setup fee and an annual payment [fetched] — [UCSC GBiB help page](https://genome.ucsc.edu/goldenPath/help/gbib.html)
- A licence is required for commercial download and installation of Genome Browser binaries and source [snippet] — [UCSC licence page](https://genome.ucsc.edu/license/)
- In May 2025 UCSC announced an education module of short stories "written by undergraduates for undergraduates" using the Browser as the display device [snippet] — [UCSC Genomics Institute announcement](https://genomics.ucsc.edu/?p=223431)
- UCSC's teaching deck describes about 20 self-contained, undergraduate-level interactive modules plus videos on its Education portal [snippet] — [UCSC Tutorial 5: teaching](https://www.genome.ucsc.edu/docs/slideDecks/tutorial5-teaching/presentation/); portal at [UCSC education](https://genome.ucsc.edu/training/education/)
- The Genomics Education Partnership maintains a module introducing the Browser and the DNA / pre-mRNA / protein relationship, updated 29 December 2025 [snippet] — [GEP](https://thegep.org/?p=3305)
- A published undergraduate curriculum built six active-learning modules around the UCSC Browser to teach eukaryotic gene structure (self-reported gains, not a controlled study) [snippet] — [CourseSource 2017](https://www.doi.org/10.24918/CS.2017.13)
- No high-school-specific UCSC module was found [snippet] — [UCSC training](https://genome.ucsc.edu/training/)

#### Why research genome browsers are hard for novices
- A karyogram/synteny teaching paper states that "little has been done to facilitate intuitive, large-scale, whole-genome comparisons for novice users or students" [snippet] — [PMC6599602](https://pmc.ncbi.nlm.nih.gov/articles/PMC6599602)
- A University of Oslo thesis specifically asks whether a genome browser can serve non-expert learners and reports the challenges of building one (abstract only seen) [snippet] — [Oslo thesis](https://duo.uio.no/handle/10852/9887)
- G-OnRamp was built to lower the technical barriers to creating genome browsers for classroom annotation projects [snippet] — [PLoS Comput Biol 2020](https://doaj.org/article/6ac526cd02704a7ab58da10ddfe2195a)
- I did not find a controlled usability study that measures where novices fail in Ensembl or UCSC [snippet-level search only] — [PMC6599602](https://pmc.ncbi.nlm.nih.gov/articles/PMC6599602)

#### HHMI BioInteractive
- HHMI's Terms of Use (updated 15 May 2023) let educators download and display BioInteractive resources for educational purposes; commercial use needs express permission from HHMI and all other copyright owners; resource-specific terms take precedence where they exist [snippet] — [HHMI terms](https://www.hhmi.org/node/2736)
- No Creative Commons or open-source licence was found for the Click & Learn interactives [snippet] — [HHMI terms](https://www.hhmi.org/node/2736)

#### yourgenome.org (Wellcome Connecting Science)
- Content created and hosted on the site is licensed CC BY 4.0 [snippet] — [yourgenome copyright information](https://yourgenome.org/copyright-information)
- The site is produced by Wellcome Connecting Science, the Sanger Institute's learning, training and engagement programme [snippet] — [yourgenome about](https://yourgenome.org/about-us)
- "Zoom in on DNA" is a short animation going from a whole human through organs and cells to DNA; it is not interactive [snippet] — [yourgenome: Zoom in on DNA](https://www.yourgenome.org/theme/zoom-in-on-dna/)

#### NHGRI and Genome: Unlocking Life's Code
- NHGRI Image Gallery: "unless otherwise noted, images are in the public domain and may be used, linked or reproduced without permission"; a credit to NHGRI is requested [snippet] — [NHGRI image gallery](https://www.genome.gov/image-gallery)
- genome.gov material is public domain unless it carries a third-party credit line [snippet] — [NHGRI copyright policy](https://www.genome.gov/about-nhgri/policies-guidance/copyright)
- The glossary is now the "Talking Glossary of Genomic and Genetic Terms"; NHGRI says the previous version contained obsolete language [snippet] — [NHGRI glossary acknowledgements](https://www.genome.gov/genetics-glossary/acknowledgements)
- unlockinglifescode.org states its information is public domain, with commercial or beyond-fair-use reuse needing written permission (the two statements sit awkwardly together) [snippet] — [Unlocking Life's Code copyright](https://www.unlockinglifescode.org/node/181)

#### Nature Scitable
- Scitable pages carry a banner "This page has been archived and is no longer updated" [snippet; seen via a Nature URL title and a third-party mirror, not a Nature announcement] — [Nature terms page title](https://www.nature.com/wls/viewTermsOfUse); [mirror of Scitable topics](https://arrahmah.netlify.app/host-http-www.nature.com/scitable/topics)

#### Khan Academy
- Khan Academy videos and exercises used off-site fall under CC BY-NC-SA, with required attribution and link; the platform itself is not licensable and some partner videos are excluded [snippet] — [Khan Academy help](https://support.khanacademy.org/hc/en-us/articles/202262954-Can-I-use-Khan-Academy-s-videos-name-materials-links-)

#### LabXchange (Harvard / Amgen Foundation)
- The library and simulations can be viewed without an account; accounts are free and limited to ages 13+ [snippet] — [LabXchange help: Do I need an account?](https://help.labxchange.org/en/articles/7200257)
- Content licence terms sit in part four of the Terms of Service, which I could not retrieve [snippet] — [EdTechBooks guide](https://edtechbooks.org/onlinetools/labxchange)

#### Concord Consortium (Geniventure, Geniverse, ConnectedBio)
- ConnectedBio (Concord + Michigan State) is a set of free online high-school lessons in five units built on one multi-level simulation of deer-mouse fur colour, letting students move from population level down to DNA [snippet] — [ConnectedBio feature article](https://concord.org/wp-content/uploads/publications/connectedbio-an-integrative-technology-enhanced-approach-to-evolution-education-for-high-school.pdf); [Connected Biology](https://learn.concord.org/connectedbio)
- Geniventure is a free dragon-genetics game covering heredity and the protein-to-trait relationship, with an integrated intelligent tutoring system [snippet] — [Geniventure](https://learn.concord.org/geniventure)
- The predecessor Geniverse has been retired because NSF funding ended and it became too difficult to maintain [snippet] — [Geniverse Lab](https://geniverse-lab.concord.org)
- In-game Geniventure performance correlated significantly with summative test scores; gain figures were not found [snippet] — [Concord research summary](https://concord.org/?p=28078)
- Code licences for Geniventure and ConnectedBio were not confirmed; an older Concord "Lab" project was offered under BSD/MIT/Apache [snippet, unofficial mirror] — [Concord open source perspective](https://concord.org/wp-content/uploads/2016/12/pdf/perspective_open_source.pdf)

#### PhET
- PhET HTML simulation files are licensed individually under CC BY 4.0, attribution "PhET Interactive Simulations, University of Colorado Boulder" [snippet] — [PhET HTML licensing](https://phet.colorado.edu/en/licensing/html)
- Simulation source code is stated as GPLv3 in current terms, while another version of the terms says MIT; check each repository's licence file [snippet] — [PhET HTML licensing](https://phet.colorado.edu/en/licensing/html)
- One PhET licensing page is flagged as applying to simulations released before 29 March 2026, implying the terms changed in 2026 [snippet] — [PhET HTML licensing (localised copy)](https://phet.colorado.edu/sk/licensing/html)

#### Tree-of-life and phylogeny tools
- OneZoom's main code is under the "OneZoom Non-Profit Source Available Licence", which OneZoom itself says is not OSI-approved and "cannot be called an 'open source' license"; some older components are MIT [snippet] — [OneZoom licence FAQ](https://onezoom.org/extinct/static/downloads/OneZoom_License_V1_FAQ.pdf); [OneZoom developer page](https://onezoom.org/developer)
- Open Tree of Life data are published under CC0 unless pre-existing terms apply; its software is BSD-2, MIT or GPL-2 [snippet] — [Open Tree data rights](https://tree.opentreeoflife.org/about/licenses)
- TimeTree data may be used for personal research and teaching; other uses need a request and redistribution of the data is not permitted [snippet] — [TimeTree](https://www.timetree.org/book.php)
- Lifemap offers a public site and a "Lifemap on GitHub" link; its code licence was not confirmed [snippet] — [Lifemap](https://lifemap.univ-lyon1.fr)
- Nextstrain source is "typically AGPL-3.0 or MIT"; Auspice is AGPL; screenshots are CC-BY-4.0 with attribution [snippet] — [Auspice repository](https://github.com/nextstrain/auspice); [Auspice docs](https://docs.nextstrain.org/projects/auspice)
- Berkeley's Understanding Evolution hosts "The Tree Room", including a page cataloguing tree misinterpretations [snippet] — [Understanding Evolution](https://evolution.berkeley.edu/the-tree-room/tree-misinterpretations)

#### Structure and cell-scale viewers
- Mesoscale Explorer is a web app built on Mol* for models "ranging from viruses to cell organelles", rendering models of billions of atoms; published in Protein Science 2024 by Rose, Sehnal, Goodsell and Autin; live at molstar.org/me [snippet] — [Mesoscale Explorer paper](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC11409463/); [Mesoscale Explorer](https://molstar.org/me)
- Mol* is described as "a modern web-based open-source toolkit" and is the default viewer at RCSB PDB [snippet] — [Mol*](https://molstar.org)
- iCn3D is NCBI's WebGL structure viewer with public source on GitHub; its licence field reads "SEE LICENSE IN LICENSE" and was not confirmed [snippet] — [iCn3D repository](https://WWW.GITHUB.COM/ncbi/icn3d)
- Allen Cell Explorer offers a web 3D Cell Viewer and describes its tools as open; specific code licence not found, and a citation format is required [snippet] — [Allen Cell tools](https://www.allencell.org/tools-and-resources-overview.html); [Allen citation policy](https://alleninstitute.org/citation-policy)

#### Embeddable genome browser components
- JBrowse 2 is Apache-2.0, "runs on the web, on the desktop, and embedded in your own app", and can be hosted as a static site; it offers linear, circular, dotplot and synteny views [snippet] — [JBrowse](https://jbrowse.org/)

#### Citizen-science games
- Foldit has been a standalone desktop program since 2008 and is described as hard to learn relative to other online games [snippet] — [PMC4888823](https://pmc.ncbi.nlm.nih.gov/articles/PMC4888823)
- EteRNA is a browser-based RNA design game [snippet] — [citizenscience.gov: Eterna](https://www.citizenscience.gov/eterna)
- Borderlands Science is a tile-matching puzzle inside Borderlands 3 using fragments of microbial 16S rRNA gene sequences [snippet] — [Nature Biotechnology 2020](https://www.doi.org/10.1038/S41587-020-0694-X)

### Inferences
- **Reuse map.** Safe to build on (subject to re-checking the snippet-level items): PDB data and structure images (CC0), Goodsell illustrations (CC BY), yourgenome.org text (CC BY), NHGRI media (public domain), Open Tree data (CC0), PhET sim files (CC BY), JBrowse 2 (Apache-2.0), RCSB/Mol* software. Link only, do not embed: Learn.Genetics (explicit prohibition), HHMI BioInteractive (educational display only, no open licence), TimeTree data (no redistribution). Licence incompatible with a permissive open-source project unless isolated: Nextstrain Auspice (AGPL), PhET source if GPLv3, OneZoom (non-commercial source-available, not open source).
- **Durability lesson.** Geniverse, GBiB, myDNAi, Genes to Cognition, legacy DNA Subway and Scitable all show the same failure pattern: grant-funded build, no maintenance funding, retirement. Server-side accounts and bespoke runtimes (Flash, VMs, CyVerse back end) accelerated it. A static, account-free, client-side architecture is a direct mitigation.
- **Audience gap in real-data tools.** Every Ensembl and UCSC teaching resource found is pitched at undergraduates or above. None targets high school.
- **No-registration is a real differentiator against DNA Subway** (CyVerse account for full use) and a partial one against LabXchange (account needed to save, 13+ only).
- ConnectedBio is the closest pedagogical precedent for multi-level linking (population → organism → cell → protein → DNA) but uses a single curated, simulated case, not real genomic data or free exploration.

### Gaps
Not researched or not confirmed. Everything in this list is **unverified background knowledge** or simply unknown:
- **DNA Subway 2.0**: content, lines, login rules and whether the sunset timetable held. The site needs JavaScript; a manual browser check is required.
- **DNALC**: status of DNA Interactive (dnai.org), the 3D animation library and Gene Screen app; content licence.
- **PDB-101**: mobile support; licence of non–Molecule of the Month materials.
- **Learn.Genetics**: whether "Cell Size and Scale" and other interactives are fully HTML5 and mobile-friendly.
- **HHMI BioInteractive**: per-resource terms for "Central Dogma and Genetic Medicine" and the Lizard Evolution Virtual Lab; whether these are real-data or illustrative (my unverified understanding: illustrative, with real case studies).
- **Not researched at all**: BioMan Biology, NOVA Evolution Lab, Phylo, Proteopedia licence, Protein Data Bank Japan educational tools, CellPAINT, Cells Alive, BioDigital, Visible Body, Smart Biology, WEHI.TV / Drew Berry animations, DNAdots, 23andMe-style consumer genome tools, NCBI Genome Data Viewer education pages, Benchling for Education, SnapGene Viewer, Rosalind, Galaxy Training Network, CyVerse Learning, Nucleome Browser, WashU Epigenome Browser, museum "Genome in 3D" exhibits, Darwin Tree of Life and EBI/Sanger Tree of Life portals, GeniConnect.
- **Current operating status in 2026** of Foldit, EteRNA, Borderlands Science and Phylo.
- **Mobile support** was not tested for any platform.
- **Scitable**: no primary Nature statement on archive date or long-term hosting.

---

## 2. What is "CF Genome"?

### Takeaway
I could not identify a product called "CF Genome". Confidence that it is a distinct, findable educational platform under that exact name: low. The brief's author should be asked.

### Cited Findings
- An exact-phrase search returned no product, site or tool named "CF Genome" [snippet] — search results led instead to [EMBL ELLS "From DNA to therapy"](https://www.embl.org/ells/teachingbase/from-dna-to-therapy/)
- The closest educational match is EMBL's "From DNA to therapy", a computer-based activity set for ages 16–19 built around cystic fibrosis, in which students use BLAST and ClinVar to find CFTR mutations and match mutation types to therapies [snippet] — [EMBL ELLS](https://www.embl.org/ells/teachingbase/from-dna-to-therapy/)
- Other CF-based teaching uses of real genome tools exist as worksheets, for example a Davidson College exercise locating the CF gene on chromosome 7 in the UCSC browser, and a Science Buddies tutorial using CFTR in NCBI Gene [snippet] — [Davidson exercise](https://www.bio.davidson.edu/campbell/Hope/DQ/prob9left.html); [Science Buddies](https://www.sciencebuddies.org/science-fair-projects/references/ncbi-gene-snp-tutorial)

### Inferences
- Candidate readings, none confirmed: (a) a cystic fibrosis / CFTR teaching resource such as the EMBL one; (b) a typo or abbreviation for another product (for example a "Genome Explorer" or a comparative-genomics tool); (c) an internal shorthand of the brief's author.
- Whatever it refers to, CFTR is evidently the default worked example across genomics teaching, which makes it a strong candidate first gene for the new project but also the least novel one.

### Gaps
- Identity of "CF Genome" unresolved. I did not search for CFTR mutation databases (CFTR2) or CF Foundation education pages.

---

## 3. Landscape gaps: does anything take a novice continuously from organism to real coordinates, sequence, mutation sandbox, real structure and homologs?

### Takeaway
I found nothing that does the full chain. The pieces exist separately, and the nearest attempts each cover only a slice: ConnectedBio links levels but on one simulated case; DNAView zooms real human genome data but stops at the double helix; Mesoscale Explorer covers molecule-to-organelle but has no genome; tree explorers have no genes.

### Cited Findings
- DNAView (GitHub `roshank/dnaview`) is a GPU-accelerated browser explorer of the human genome with zoom levels genome → chromosome → chromatin region → gene → double helix, using GRCh38 data from the UCSC Genome Browser API (cytoBand, ncbiRefSeqSelect, dbSnp155, gwasCatalog, sequence). It self-describes as an "Educational prototype. Not medical or ancestry advice." It has 17 commits, 0 stars, no stated licence, and a live GitHub Pages demo [fetched] — [roshank/dnaview](https://github.com/roshank/dnaview)
- chromatin.net offers interactive explorers, including a DNA-packaging model zooming from DNA through nucleosomes to condensed chromosomes [snippet] — [chromatin.net explorers](https://chromatin.net/explore/)
- Amino Bio sells an NGSS-aligned browser-based 3D "DNA, Genes and Chromosomes Viewer" (commercial) [snippet] — [Amino Bio](https://amino.bio/products/dna-viewer)
- yourgenome's "Zoom in on DNA" covers human → organ → cell → DNA as a non-interactive animation [snippet] — [yourgenome](https://www.yourgenome.org/theme/zoom-in-on-dna/)
- ConnectedBio's multi-level simulation lets students move from the population level down to DNA for deer-mouse fur colour [snippet] — [ConnectedBio article](https://concord.org/wp-content/uploads/publications/connectedbio-an-integrative-technology-enhanced-approach-to-evolution-education-for-high-school.pdf)
- Mesoscale Explorer handles viruses to organelles at atomic detail, not genomes or evolution [snippet] — [Mesoscale Explorer paper](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC11409463/)
- JBrowse 2 covers linear, circular, dotplot and synteny views but no 3D or organism-to-cell context [snippet] — [JBrowse](https://jbrowse.org/)
- Research browsers (UCSC, NCBI GDV, others) zoom from whole chromosomes to base pairs with real data but are aimed at researchers [snippet] — [UCSC user guide](https://genome.ucsc.edu/goldenpath/help/hgTracksHelp.html); [NCBI GDV help](https://www.ncbi.nlm.nih.gov/gdv/browser/help/)

### Inferences
- **The gap is the joins, not the parts.** Unoccupied territory, on the evidence gathered: (1) organism/cell context above the genome for more than one species; (2) a mutation sandbox on a real gene with a consequence shown on the real protein structure; (3) a pivot from a gene to its homologs on a tree of life; (4) all of it in one continuous, account-free, school-level interface.
- **DNAView is a direct small-scale precedent** for the genome-to-helix segment and shows a single developer can ship it on static hosting with UCSC API data. It is human-only, trait-led, unlicensed and apparently unadopted, so it is a design reference, not a competitor or a dependency. Its GWAS-trait framing ("pick a trait") risks reinforcing "a gene for X" thinking (see section 5).
- The product thesis (discovery over lookup) is consistent with what was found: every real-data tool starts from a search box or a coordinate; every discovery-oriented tool is illustrative.
- A defensible non-duplicative claim would be "first open, real-data, cross-scale explorer for school audiences", but it should be worded as "we found none" given that my search was not exhaustive.

### Gaps
- I did not check museum exhibits, Nucleome Browser, WashU Epigenome Browser, or commercial/consumer products, so "nothing exists" is not proven.
- Not checked: whether Ensembl's new site or NCBI's Comparative Genome Viewer added novice-oriented modes in 2026.
- DNAView's activity date and author intent are unknown.

---

## 4. What is already adequately provided (link or embed rather than rebuild)

### Takeaway
Do not rebuild a molecular viewer, a genome track renderer, a whole-tree-of-life navigator, explanatory encyclopaedia text, or classroom genetics simulations; mature options exist for each. Licence terms decide which can be embedded and which can only be linked.

### Cited Findings
- 3D structure rendering: Mol* is open-source, web-based and already the RCSB default viewer; PDB data are CC0 [snippet / fetched] — [Mol*](https://molstar.org); [RCSB usage policy](https://www.rcsb.org/pages/usage-policy)
- Protein explanations and art: Molecule of the Month illustrations are CC BY 4.0 (reusable with credit); article text is not reusable without permission [fetched] — [RCSB usage policy](https://www.rcsb.org/pages/usage-policy)
- Linear genome rendering: JBrowse 2 is Apache-2.0 and designed to be embedded [snippet] — [JBrowse](https://jbrowse.org/)
- Tree-of-life navigation: OneZoom and Lifemap exist as dedicated explorers; OneZoom's code is non-commercial source-available, not open source [snippet] — [OneZoom developer page](https://onezoom.org/developer); [Lifemap](https://lifemap.univ-lyon1.fr)
- Tree topology data: Open Tree of Life is CC0 [snippet] — [Open Tree data rights](https://tree.opentreeoflife.org/about/licenses)
- Divergence times: TimeTree permits teaching use but not redistribution [snippet] — [TimeTree](https://www.timetree.org/book.php)
- Plain-language genomics text: yourgenome.org is CC BY 4.0; NHGRI glossary and images are public domain unless otherwise credited [snippet] — [yourgenome copyright](https://yourgenome.org/copyright-information); [NHGRI image gallery](https://www.genome.gov/image-gallery)
- Mechanism simulations: PhET sims are CC BY 4.0 as files [snippet] — [PhET licensing](https://phet.colorado.edu/en/licensing/html)
- Cell-size and scale intuition, pedigrees, classic interactives: Learn.Genetics covers these but may only be hyperlinked [fetched] — [Learn.Genetics permissions](https://learn.genetics.utah.edu/policies/permission/)
- Pathogen evolution in real time: Nextstrain (AGPL code, CC BY screenshots) [snippet] — [Auspice](https://github.com/nextstrain/auspice)
- Authentic annotation and bioinformatics workflows for students: DNA Subway (in transition) and GEP [snippet] — [DNALC DNA Subway](https://dnalc.cshl.edu/websites/dnasubway.html); [GEP](https://thegep.org/?p=3305)

### Inferences
- Suggested division of labour:
  - **Embed as a library**: Mol* (structures), possibly JBrowse 2 components (tracks) if a custom lightweight renderer proves insufficient.
  - **Consume as data**: PDB (CC0), Open Tree (CC0), Ensembl/UCSC/NCBI APIs for sequence, annotation and homology (data licences not checked here).
  - **Quote with attribution**: yourgenome.org, NHGRI glossary, Goodsell art.
  - **Deep-link out**: Learn.Genetics, HHMI BioInteractive, OneZoom, TimeTree, Nextstrain, Ensembl/UCSC ("see this gene in a research browser").
  - **Build**: the cross-scale navigation, the novice framing, the mutation sandbox, the gene-to-homolog pivot.
- A "graduate to the real tool" exit link to Ensembl/UCSC at every gene view is cheap and positions the project as an on-ramp, not a rival.
- Runtime dependence on third-party APIs repeats the fragility that killed earlier projects. Pre-baked static data for a curated gene set would reduce that risk.

### Gaps
- Data licences and rate limits for Ensembl REST, UCSC API, NCBI, UniProt and AlphaFold DB were out of my scope and not checked.
- Mol* licence was described as "open-source" in sources; the specific licence (MIT is my unverified recollection) was not confirmed.
- Whether OneZoom offers a sanctioned iframe embed for non-profits was not confirmed.

---

## 5. Education research: misconceptions, simulations, multi-scale representations, curriculum mapping

### Takeaway
The literature supports the project's multi-scale premise (students hold tangled gene/DNA/chromosome hierarchies and fail to carry molecular knowledge across levels) and supports interactive simulations in general (moderate-to-large positive effects when well integrated). It also carries a warning: single-gene, deterministic, disease-led examples can entrench determinism and essentialism, so the choice and framing of showcase genes matters as much as the interface.

### Cited Findings

#### Genetics misconceptions
- Students who have not yet studied genetics often give explanations implying "genes are traits or carry traits" (CBE—LSE study of ninth graders, 2018) [snippet] — [PMC6234820](https://pmc.ncbi.nlm.nih.gov/articles/PMC6234820)
- A 2025 Journal of Biological Education review of secondary-school genetics misconceptions identifies genetic essentialism and genetic determinism among the core ones and notes textbooks often present genetic disease through a direct causal model [snippet] — [Focant et al.](https://research.dial.uclouvain.be/server/api/core/bitstreams/c94d9a28-83e5-4194-a5eb-75333a0d7dd7/content)
- A 2025 Cold Spring Harbor Perspectives piece argues that "naive" school Mendelian genetics "has to go" in favour of teaching developmental complexity [snippet] — [PubMed 39500622](https://pubmed.ncbi.nlm.nih.gov/39500622/)
- In a randomised trial with high-school students, a racially framed textbook passage on genetic disease within a Mendelian unit produced stronger essentialist conceptions of race than a non-racial version [snippet] — [Donovan, NSF PAR](https://par.nsf.gov/biblio/10182697)
- Donovan's group reports that learning about monogenic diseases such as sickle cell and cystic fibrosis in racialised terms can increase belief in genetic essentialism, and that a "humane genomics" curriculum on multifactorial inheritance and population variation reduced it [snippet] — [PMC8756492](https://pmc.ncbi.nlm.nih.gov/articles/PMC8756492); [news summary](https://www.edweek.org/teaching-learning/genetics-lessons-can-spark-racism-in-students-this-change-can-prevent-it/2019/03)
- "Mutations are usually harmful" was identified as a misconception reinforced by high-school textbooks [snippet] — [Cho et al. summary](https://wordpressua.uark.edu/scimap/?p=403)
- Students frequently write that one mutation always causes one disease [snippet] — [PMC3509460](https://pmc.ncbi.nlm.nih.gov/articles/PMC3509460)
- After targeted instruction, 40% of students still chose a response saying mutations were caused by a change in the environment [snippet] — [PMC6755322](https://pmc.ncbi.nlm.nih.gov/articles/PMC6755322)

#### Scale and level confusion
- In a 2025 JMBE study of student DNA drawings, 77% made errors in representing scale and 86% in representing abstraction [snippet] — [PMC11463503](https://pmc.ncbi.nlm.nih.gov/articles/PMC11463503)
- Grade 10–12 students produced inverted hierarchies such as "genes make up DNA and DNA makes chromosomes" and "gene is inside chromosome, DNA is inside gene" [snippet] — [University of Athens study](https://pergamos.lib.uoa.gr/uoa/dl/frontend/file/lib/default/data/1315551/theFile)
- Students have molecular-level knowledge of DNA but do not use it to explain chromosome-level phenomena such as meiosis [snippet] — [PMC3516798](https://pmc.ncbi.nlm.nih.gov/articles/PMC3516798)
- Many students think different cells contain different DNA [snippet] — [Science Learning Hub](https://www.sciencelearn.org.nz/resources/216-alternative-conceptions-about-genetics)
- The "yo-yo" strategy (Knippels & Waarlo) addresses this by repeatedly reframing one phenomenon across levels of organisation; it was later extended to the molecular level [snippet] — [Education Sciences 2018](https://mdpi.com/2227-7102/8/3/129)
- Follow-on design guidelines: start with a central complex problem, have students visualise it in a systems model, and assist step-by-step reasoning within and between levels [snippet] — [CBE—LSE, Gilissen et al.](https://dspace.library.uu.nl/bitstream/handle/1874/413053/cbe.20_05_0088.pdf?sequence=1)

#### Evolution and tree thinking
- Gregory (2009) concludes misconceptions about natural selection "are the rule, whereas a working understanding is the rare exception" [snippet] — [Evolution: Education and Outreach](https://evolution-outreach.biomedcentral.com/track/pdf/10.1007/s12052-009-0128-1)
- Teleological reasoning (organisms get the traits they need) sits at the core of many of these and persists into adulthood [snippet] — [PMC7328066](https://pmc.ncbi.nlm.nih.gov/articles/PMC7328066)
- A course with an explicit anti-teleology intervention reduced teleological endorsement and increased understanding and acceptance of natural selection versus a control [snippet] — [Evolution: Education and Outreach 2022](https://link.springer.com/content/pdf/10.1186/s12052-022-00162-6.pdf)
- A 2020 essay argues teleological phrasing is not inherently wrong; the problem is the underlying design stance [snippet] — [Evolution: Education and Outreach 2020](https://link.springer.com/10.1186/s12052-020-00127-7)
- Gregory (2008) catalogues ten common misreadings of evolutionary trees [snippet] — [Understanding Evolutionary Trees](https://link.springer.com/doi/10.1007/s12052-008-0035-x)
- Documented tree errors: reading tip proximity as relatedness, node counting, reading left-to-right as ancestor-to-descendant ("ladder thinking"), and equating similarity with relatedness; the ladder and similarity errors resisted change through an undergraduate degree [snippet] — [Kummer et al. 2016](https://pmc.ncbi.nlm.nih.gov/articles/PMC5134942); [Meisel 2010](https://pmc.ncbi.nlm.nih.gov/articles/PMC3092386)

#### Effectiveness of simulations and multiple representations
- SRI's 2014 meta-analysis of K–12 STEM simulations found that simulations beat comparable instruction without them, g+ = 0.69 (p < .001, 12 effect sizes), reported as a 26% improvement index [snippet; subgroup figure] — [SRI brief](https://www.sri.com/wp-content/uploads/2022/04/simulations-for-stem-learning-brief.pdf); [full report](https://www.sri.com/wp-content/uploads/2021/12/simulations-for-stem-learning-full-report.pdf)
- Rutten, van Joolingen & van der Veen (2012) reviewed a decade of (quasi-)experimental studies and found simulations can enhance traditional instruction [snippet] — [Computers & Education](https://learntechlib.org/p/50686)
- Smetana & Bell (2012) found simulations effective when teacher guidance was present [snippet] — [summary](https://eepro.naaee.org/research/eeresearch/computer-simulations-support-science-teaching)
- PhET-specific meta-analyses report moderate-to-large effects (for example 0.723 across 26 senior-high physics studies), but they are mostly physics, from small heterogeneous studies in regional journals [snippet] — [Pillar of Physics Education 2022](https://ejournal.unp.ac.id/students/index.php/pfis/article/view/12625); [iJOE meta-analysis](https://online-journals.org/index.php/i-joe/article/view/59007)
- Ainsworth's DeFT framework explains why multiple representations sometimes help and sometimes do not: they can complement, constrain or help construct understanding, but translating between representations is itself a known difficulty that depends on prior knowledge and spatial ability [snippet] — [DeFT, Learning and Instruction 2006](https://nottingham-repository.worktribe.com/output/23577631/deft-a-conceptual-framework-for-considering-learning-with-multiple-representations)

#### Curriculum standards
- NGSS HS-LS1-1: "Construct an explanation based on evidence for how the structure of DNA determines the structure of proteins which carry out the essential functions of life through systems of specialized cells." [snippet] — [NGSS, National Academies](https://nap.nationalacademies.org/read/18290/chapter/4)
- NGSS HS-LS3-1: "Ask questions to clarify relationships about the role of DNA and chromosomes in coding the instructions for characteristic traits passed from parents to offspring." [snippet] — [NGSS, National Academies](https://nap.nationalacademies.org/read/18290/chapter/4)
- NGSS HS-LS4-1: "Communicate scientific information that common ancestry and biological evolution are supported by multiple lines of empirical evidence." (DCI LS4.A) [snippet] — [California NGSS](https://www2.cde.ca.gov/cacs/science?page=19)

### Inferences
- **Design implications that follow directly from the evidence:**
  - Keep a persistent "where am I" scale indicator (organism / cell / chromosome / gene / base) and make zoom continuous. This targets the inverted-hierarchy and scale errors and is a software form of yo-yo reasoning.
  - Start each journey from a concrete phenomenon or question, matching the Gilissen/Knippels guideline, which also fits the "discover" thesis.
  - Mutation sandbox defaults should make silent and neutral outcomes the common case, so the tool does not teach "mutations are harmful". Random placement, not user-chosen "need", counters the "environment causes the mutation it needs" idea.
  - Avoid "the gene for X" labels. Show multiple genes per trait and multiple effects per gene where data allow.
  - Be careful with CFTR/sickle-cell as the hero example and with any population-frequency display; Donovan's work shows racialised monogenic-disease framing has measurable harm.
  - Tree views should support branch rotation and avoid a "humans at the far right/top" default, to counter ladder reading.
  - Linked representations need explicit visual correspondence (same highlight across sequence, structure, tree) because translation between views is the hard part (DeFT).
- Evidence for simulations is strongest when teacher-guided, so teacher-facing guides and standards mappings are part of effectiveness, not marketing.
- The three NGSS expectations map almost one-to-one onto the planned scale chain: LS3-1 (chromosome/DNA → traits), LS1-1 (DNA → protein), LS4-1 (homologs as evidence of common ancestry).

### Gaps
- **Curriculum mapping incomplete.** I retrieved wording only for HS-LS1-1, HS-LS3-1 and HS-LS4-1. Not retrieved: HS-LS3-2, HS-LS3-3, HS-LS4-2 to LS4-5; UK GCSE and A-level (AQA/OCR/Edexcel) specification points; IB Biology (2025 first-assessment guide); Australian Curriculum senior Biology units. These need a dedicated pass.
- **Cognitive load and progressive disclosure**: no source retrieved. Mayer's multimedia principles, Sweller's cognitive load theory and split-attention findings are the expected references (unverified background knowledge, not checked here).
- **Duncan & Reiser (2007)** on the "hybrid hierarchical" nature of molecular genetics reasoning: searched for, not found.
- No evidence was found specifically on genome-browser-style or zoomable multi-scale tools improving school learning; the effect-size evidence is for simulations generally and physics in particular.
- Most findings here are from search summaries of the papers, not from the full texts. Percentages (77%/86%, 40%, g+ = 0.69) should be checked against the originals before publication.
- Overall effect size in the SRI meta-analysis was not found; only a subgroup figure.

---

## 6. Accessibility, inclusion and child-privacy regulation for a no-registration site used by minors

### Takeaway
Privacy: the regulatory direction in the US, UK and Australia all tightened in 2025–2026, and the cleanest compliance position is to collect no personal data at all (no accounts, no third-party analytics, no advertising identifiers). Accessibility: canvas/WebGL content is invisible to assistive technology by default, so a parallel DOM layer and non-colour encodings must be designed in from the start; I found no established colour-blind-safe nucleotide palette standard.

### Cited Findings

#### United States: COPPA
- The FTC's amended COPPA Rule was published 22 April 2025, took effect 23 June 2025, and most operators had until 22 April 2026 to comply [snippet] — [Federal Register](https://www.federalregister.gov/documents/2025/04/22/2025-05904/childrens-online-privacy-protection-rule)
- The amendments add a requirement for separate verifiable parental consent before disclosing children's personal information to third parties for targeted advertising [snippet] — [Latham & Watkins summary](https://www.lw.com/en/insights/2025/05/ftc-publishes-updates-to-coppa-rule)
- The "support for internal operations" exception, which lets an operator collect a persistent identifier and no other personal information without parental consent, was left in place [snippet] — [Hunton summary](https://www.hunton.com/privacy-and-cybersecurity-law-blog/ftc-publishes-final-coppa-rule-amendments)
- Commentary from mid-2026 describes the rule as fully in force and an FTC enforcement priority [snippet] — [Davis Polk](https://www.davispolk.com/insights/client-update/ftc-prioritizes-coppa-enforcement-new-compliance-obligations-take-effect)

#### United Kingdom: Age Appropriate Design Code (Children's Code)
- The Code is a statutory data-protection code of practice for online services "likely to be accessed by children", with 15 standards including default settings, profiling, nudge techniques and online tools; summaries describe high-privacy defaults and profiling off by default [snippet] — [ICO code](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/childrens-information/childrens-code-guidance-and-resources/age-appropriate-design-a-code-of-practice-for-online-services)
- Where a service cannot establish age with certainty proportionate to risk, it can apply the standards and high privacy by default to all users [snippet] — [ICO age-assurance toolkit](https://ico.org.uk/for-organisations/advice-and-services/audits/data-protection-audit-framework/toolkits/age-appropriate-design/age-assurance/)
- UK GDPR Article 8 sets the age of digital consent at 13 [snippet] — [ICO: ISS and consent](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/childrens-information/children-and-the-uk-gdpr/what-are-the-rules-about-an-iss-and-consent)
- The Data (Use and Access) Act received Royal Assent on 19 June 2025 [snippet] — [gov.uk child online safety guidance](https://gov.uk/guidance/child-online-safety-data-protection-and-privacy)

#### European Union: GDPR Article 8
- A child can consent to information society services from 16; member states may lower this, but not below 13 [snippet] — [GDPR Art. 8](https://gdpr-info.eu/art-8-)
- Member states have set different ages within that range [snippet] — [EU Fundamental Rights Agency](https://fra.europa.eu/en/publication/2017/mapping-minimum-age-requirements-concerning-rights-child-eu/consent-use-data-children)

#### Australia: Children's Online Privacy Code
- The Code is required by the Privacy and Other Legislation Amendment Act 2024 and must be finalised and registered by 10 December 2026 [snippet] — [OAIC Children's Online Privacy Code](https://www.oaic.gov.au/privacy/privacy-registers/privacy-codes/childrens-online-privacy-code)
- The OAIC released an exposure draft, the Privacy (Children's Online Privacy) Code 2026, on 31 March 2026, with consultation to 5 June 2026 and 135 unique written submissions [snippet] — [OAIC media release](https://www.oaic.gov.au/news/media-centre/oaic-releases-exposure-draft-of-the-childrens-online-privacy-code); [exposure draft PDF](https://www.oaic.gov.au/__data/assets/pdf_file/0020/262631/Exposure-Draft-Childrens-Online-Privacy-Code.pdf)
- As of 2 December 2026 I found no announcement that the final Code has been registered; it may also commence later than registration [snippet] — [Mallesons](https://www.mallesons.com/au/en/insights/latest-thinking/oaic-consults-on-new-childrens-online-privacy-code.html)

#### Accessibility of canvas / WebGL visualisations
- Canvas content has no built-in semantics; what is drawn is essentially invisible to accessibility APIs [snippet] — [Bridging WebGL and Accessibility](https://javascript.plainenglish.io/bridging-webgl-and-accessibility-55e6d7802403)
- Figma's pattern for a canvas application: maintain parallel DOM elements so that selecting a canvas node moves focus to the matching DOM element and screen-reader navigation updates the canvas selection [snippet] — [Figma engineering blog](https://www.figma.com/blog/building-accessibility-into-a-canvas-based-product/)
- `@react-three/a11y` provides focus indication, tab order, keyboard navigation and screen-reader text for React Three Fiber scenes [snippet] — [react-three a11y docs](https://a11y.docs.pmnd.rs/introduction)

#### Colour
- Kunzmann, Mayer & Hamacher (BMC Bioinformatics 2020) generate alignment colour schemes from substitution matrices in CIE L*a*b* space, including a red-green-deficiency-adapted scheme [snippet] — [PMC7245768](https://pmc.ncbi.nlm.nih.gov/articles/PMC7245768)
- A molecular-visualisation guidance preprint notes roughly 8% of people have a colour vision deficiency and recommends pairs such as green/purple or blue/yellow, always with a key, and ColorBrewer palettes [snippet] — [bioRxiv 2020](https://www.biorxiv.org/content/10.1101/2020.09.22.308593v1.full.pdf)
- Conventional schemes (ClustalX amino-acid colours; WebLogo's nucleotide colours with G orange, T/U red, C blue) are the de facto defaults, with no statement that they are colour-blind-safe [snippet] — [WebLogo colour scheme source](https://sources.debian.org/src/python-weblogo/3.8.0-3/weblogo/colorscheme.py)

### Inferences
- **Privacy architecture.** A static site with no accounts, no cookies, no third-party scripts, fonts, embeds or analytics, and no free-text input that could capture personal data, avoids most of the obligations above. Third-party embeds are the hidden risk: a Mol* or JBrowse library bundled locally is fine, but a YouTube iframe, a CDN-hosted font or a hosted analytics script hands persistent identifiers to third parties. This is my reading of the rules, not legal advice, and should go to a qualified reviewer.
- If usage metrics are needed, cookieless server-side aggregate counts are the lowest-risk option; whether IP-address processing in server logs triggers obligations in each jurisdiction needs legal review.
- Because the target audience is explicitly high-school students, the UK Code and the Australian Code (once in force) will treat the service as directed at children with no need for the "likely to be accessed" test. High-privacy-by-default for everyone is the simplest stance.
- The Australian Code is the live uncertainty: registration was due eight days after this note was written.
- **Accessibility architecture.** Sequence and track views are better rendered in DOM/SVG where feasible; reserve WebGL for the 3D and whole-genome views and mirror their state into focusable DOM elements with text descriptions. Every colour encoding (A/C/G/T, amino-acid class, conservation) needs a redundant channel: the letter itself, shape or pattern.
- There is an opening to publish a tested colour-blind-safe nucleotide palette, since none was found as a standard.

### Gaps
- **WCAG 2.2 specifics were not retrieved.** Unverified background knowledge: WCAG 2.2 became a W3C Recommendation in October 2023 and added criteria relevant here, including Dragging Movements (2.5.7), Target Size Minimum (2.5.8) and Focus Not Obscured (2.4.11); non-text contrast (1.4.11) and use of colour (1.4.1) come from earlier versions. Verify against w3.org before citing.
- No source found on accessible genome browsers specifically, or on screen-reader strategies for sequence data.
- Whether analytics can rely on legitimate interests for child users under EU/UK GDPR: not answered by the sources retrieved.
- What the Data (Use and Access) Act 2025 changes for children's services: not established.
- Not researched: US state laws (for example California's Age-Appropriate Design Code Act and its litigation status), FERPA and school procurement expectations, EU Digital Services Act Article 28 minor-protection guidelines, and the Australian under-16 social media minimum-age regime's relevance (likely none for a non-social site, unverified).
- The final text and commencement date of the Australian Children's Online Privacy Code.
- Inclusion topics beyond colour and screen readers (reading level, language/translation, low-bandwidth and low-end device support, representation in examples) were not researched.
