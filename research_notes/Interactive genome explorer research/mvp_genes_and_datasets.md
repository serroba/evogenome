# MVP reference datasets and candidate genes for an educational genome explorer

Research date: 2026-12-02. How to read the verification status in these notes:

- **API-verified** = I queried the database programmatically on 2026-12-02 (Ensembl REST release 116, NCBI Datasets v2, NCBI E-utilities for Gene/ClinVar/Nuccore/PubMed, UniProt REST, MANE v1.5 summary file) and the value below is what came back.
- **Citation-verified** = the paper's PMID, first author, year, journal and title were confirmed in PubMed. Unless an abstract is quoted, the scientific detail attached to it is my summary of well-known content of that paper and was **not re-read in full this session**.
- **UNVERIFIED** = stated from background knowledge only; check before shipping.
- URL patterns for every identifier: Ensembl `https://www.ensembl.org/id/<ENSG|ENST>`, NCBI Gene `https://www.ncbi.nlm.nih.gov/gene/<GeneID>`, UniProt `https://www.uniprot.org/uniprotkb/<acc>`, AlphaFold DB `https://alphafold.ebi.ac.uk/entry/<acc>`, PDB `https://www.rcsb.org/structure/<id>`, ClinVar `https://www.ncbi.nlm.nih.gov/clinvar/variation/<id>/`, dbSNP `https://www.ncbi.nlm.nih.gov/snp/<rsID>`, PubMed `https://pubmed.ncbi.nlm.nih.gov/<PMID>/`.

## 1. Reference datasets per organism (assembly, accession, sizes, gene counts, organelles, annotation source, licence)

### Takeaway
Use GRCh38.p14 (not T2T-CHM13) as the human coordinate system because MANE Select, ClinVar HGVS names, GENCODE 50 and Ensembl 116 are all defined on it; use the standard RefSeq reference assemblies for the other four (ASM584v2, R64, TAIR10.1, Release 6). The one moving target is Arabidopsis: TAIR switched its default to TAIR12 on the Col-CC.v2 T2T assembly in November 2026, but NCBI RefSeq and Ensembl still serve TAIR10/Araport11, so pin TAIR10.1 for the MVP and plan a migration.

### Cited Findings

**Human**
- GRCh38.p14 = RefSeq GCF_000001405.40 / GenBank GCA_000001405.29; total length 3,099,441,038 bp (2,948,318,359 ungapped); 24 nuclear chromosomes (1–22, X, Y) + MT. NCBI RefSeq annotation RS_2026_11 (dated 2026-11-07): 59,807 genes, of which 20,054 protein-coding, 22,245 non-coding, 17,097 pseudogenes. API-verified — [NCBI Datasets GCF_000001405.40](https://www.ncbi.nlm.nih.gov/datasets/genome/GCF_000001405.40/)
- GRCh38 chromosome lengths (RefSeq accession: bp): 1 NC_000001.11: 248,956,422; 2 NC_000002.12: 242,193,529; 3 NC_000003.12: 198,295,559; 4 NC_000004.12: 190,214,555; 5 NC_000005.10: 181,538,259; 6 NC_000006.12: 170,805,979; 7 NC_000007.14: 159,345,973; 8 NC_000008.11: 145,138,636; 9 NC_000009.12: 138,394,717; 10 NC_000010.11: 133,797,422; 11 NC_000011.10: 135,086,622; 12 NC_000012.12: 133,275,309; 13 NC_000013.11: 114,364,328; 14 NC_000014.9: 107,043,718; 15 NC_000015.10: 101,991,189; 16 NC_000016.10: 90,338,345; 17 NC_000017.11: 83,257,441; 18 NC_000018.10: 80,373,285; 19 NC_000019.10: 58,617,616; 20 NC_000020.11: 64,444,167; 21 NC_000021.9: 46,709,983; 22 NC_000022.11: 50,818,468; X NC_000023.11: 156,040,895; Y NC_000024.10: 57,227,415. API-verified — [NCBI Datasets GCF_000001405.40](https://www.ncbi.nlm.nih.gov/datasets/genome/GCF_000001405.40/)
- Human mtDNA: NC_012920.1 (GenBank J01415.2), 16,569 bp, "Homo sapiens mitochondrion, complete genome" (the revised Cambridge Reference Sequence). The older NC_001807.4 (16,571 bp) is flagged "suppressed" at NCBI — do not use it. API-verified — [NC_012920.1](https://www.ncbi.nlm.nih.gov/nuccore/NC_012920.1); rCRS paper citation-verified — [Andrews 1999, PMID 10508508](https://pubmed.ncbi.nlm.nih.gov/10508508/)
- T2T-CHM13v2.0 = GCF_009914755.1 / GCA_009914755.4; 3,117,275,501 bp with zero gaps (ungapped = total); assembly level "Complete Genome"; RefSeq annotation RS_2026_11: 58,589 genes, 20,051 protein-coding. Chromosome 1 is NC_060925.1 (248,387,328 bp) … Y is NC_060948.1 (62,460,029 bp, vs 57,227,415 in GRCh38). API-verified — [NCBI Datasets GCF_009914755.1](https://www.ncbi.nlm.nih.gov/datasets/genome/GCF_009914755.1/); papers citation-verified — [Nurk 2022, PMID 35357919](https://pubmed.ncbi.nlm.nih.gov/35357919/), [Rhie 2023 (Y), PMID 37612512](https://pubmed.ncbi.nlm.nih.gov/37612512/)
- Ensembl REST reports release 116 with human default assembly GRCh38 (GRCh38.p14, GCA_000001405.29) and genebuild "GENCODE50". API-verified — [Ensembl REST info/genomes](https://rest.ensembl.org/info/genomes/homo_sapiens?content-type=application/json)
- GENCODE human page lists Release 50 on GRCh38.p14 with files at the EBI FTP `Gencode_human/release_50/`; the page states no explicit licence and links to EBI Terms of Use — [GENCODE human](https://www.gencodegenes.org/human/)
- MANE: current file on NCBI FTP is `MANE.GRCh38.v1.5.summary.txt.gz` — i.e. MANE is defined on GRCh38. The summary gives, per gene, NCBI GeneID, Ensembl gene, HGNC ID, RefSeq NM_/NP_, Ensembl ENST/ENSP, status (MANE Select / Plus Clinical) and GRCh38 coordinates. API-verified — [NCBI MANE FTP](https://ftp.ncbi.nlm.nih.gov/refseq/MANE/MANE_human/current/)
- MANE rationale (abstract, quoted): "The MANE Select set identifies a representative transcript for each human protein-coding gene … Each MANE transcript represents an exact match between the exonic sequences of an Ensembl/GENCODE transcript and its counterpart in RefSeq such that the identifiers can be used synonymously." — [Morales 2022, PMID 35388217](https://pubmed.ncbi.nlm.nih.gov/35388217/)
- A 2025 Genome Research study of 1,000 Swedish genomes reported lower mean mismatch rate on T2T-CHM13 (0.54%) than GRCh38 (0.65%) (search-snippet level, not read in full) — [Genome Res 35:2377](https://genome.cshlp.org/content/35/11/2377)
- Reference-genome artefacts that matter for teaching (all API-verified via Ensembl VEP/variation on GRCh38): (a) the GRCh38 chr9 primary sequence carries the **ABO O-type deletion** — rs8176719 is represented as an insertion "-/C" at 9:133257521-133257522, and the ABO MANE Select transcript NM_020469.4/ENST00000644422.3 is placed on patch scaffold NW_009646201.1, not on NC_000009.12; (b) at SLC24A5 rs1426654 the reference allele A encodes **Thr111** (the derived allele), so VEP names the ancestral variant p.Thr111Ala; (c) at TAS2R38 the reference encodes Ala49/Ala262/Ile296. — [MANE v1.5 summary](https://ftp.ncbi.nlm.nih.gov/refseq/MANE/MANE_human/current/), [rs8176719](https://www.ncbi.nlm.nih.gov/snp/rs8176719), [rs1426654](https://www.ncbi.nlm.nih.gov/snp/rs1426654)

**Escherichia coli K-12 MG1655**
- ASM584v2 = GCF_000005845.2 / GCA_000005845.2; one circular chromosome NC_000913.3 = U00096.3, 4,641,652 bp; no plasmid in the assembly; RefSeq annotation (dated 2026-09-02): 4,651 genes, 4,290 protein-coding, 215 non-coding, 145 pseudogenes. API-verified — [NCBI Datasets GCF_000005845.2](https://www.ncbi.nlm.nih.gov/datasets/genome/GCF_000005845.2/), [U00096.3](https://www.ncbi.nlm.nih.gov/nuccore/U00096.3)
- Genome papers citation-verified — [Blattner 1997, PMID 9278503](https://pubmed.ncbi.nlm.nih.gov/9278503/); [Riley 2006 annotation snapshot, PMID 16397293](https://pubmed.ncbi.nlm.nih.gov/16397293/)
- Reference plasmids for teaching: F plasmid AP001918.1 (99,159 bp, "Escherichia coli K-12 plasmid F DNA"); cloning vector pBR322 J01749.1 (4,361 bp). API-verified — [AP001918.1](https://www.ncbi.nlm.nih.gov/nuccore/AP001918.1), [J01749.1](https://www.ncbi.nlm.nih.gov/nuccore/J01749.1)
- EcoCyc/BioCyc licensing: BioCyc data files need a licence plus a paid subscription, with the stated exception that EcoCyc data files are free but still require a licence click-through (search-snippet of the BioCyc download page) — [EcoCyc flat-file licence page](https://ecocyc.org/download-flatfiles.shtml)

**Saccharomyces cerevisiae S288C**
- R64 = GCF_000146045.2 / GCA_000146045.2 (UCSC sacCer3; Ensembl name R64-1-1); total 12,071,326 bp; 16 nuclear chromosomes + mitochondrion; NCBI lists annotation "SGD R64-5-1" (dated 2026-07-10): 6,477 genes, 6,021 protein-coding, 438 non-coding, 18 pseudogenes. API-verified — [NCBI Datasets GCF_000146045.2](https://www.ncbi.nlm.nih.gov/datasets/genome/GCF_000146045.2/)
- Chromosome lengths (RefSeq: bp): I NC_001133.9: 230,218; II NC_001134.8: 813,184; III NC_001135.5: 316,620; IV NC_001136.10: 1,531,933; V NC_001137.3: 576,874; VI NC_001138.5: 270,161; VII NC_001139.9: 1,090,940; VIII NC_001140.6: 562,643; IX NC_001141.2: 439,888; X NC_001142.9: 745,751; XI NC_001143.9: 666,816; XII NC_001144.5: 1,078,177; XIII NC_001145.3: 924,431; XIV NC_001146.8: 784,333; XV NC_001147.6: 1,091,291; XVI NC_001148.4: 948,066; mitochondrion NC_001224.1 (KP263414.1): 85,779. API-verified — [NCBI Datasets GCF_000146045.2](https://www.ncbi.nlm.nih.gov/datasets/genome/GCF_000146045.2/)
- Papers citation-verified — [Goffeau 1996 "Life with 6000 genes", PMID 8849441](https://pubmed.ncbi.nlm.nih.gov/8849441/); [Engel 2014 "then and now", PMID 24374639](https://pubmed.ncbi.nlm.nih.gov/24374639/); [Foury 1998 mito genome, PMID 9872396](https://pubmed.ncbi.nlm.nih.gov/9872396/)

**Arabidopsis thaliana Col-0**
- TAIR10.1 = GCF_000001735.4 / GCA_000001735.2; 5 nuclear chromosomes totalling 119,146,348 bp (118,960,704 ungapped): 1 NC_003070.9: 30,427,671; 2 NC_003071.7: 19,698,289; 3 NC_003074.8: 23,459,830; 4 NC_003075.7: 18,585,056; 5 NC_003076.8: 26,975,502. Annotation "submitted by TAIR and Araport" (2022-10-20): 38,312 genes, 27,562 protein-coding, 5,884 non-coding, 4,851 pseudogenes. NCBI still tags this as the RefSeq "reference genome" for taxon 3702 as of 2026-12-02. API-verified — [NCBI Datasets GCF_000001735.4](https://www.ncbi.nlm.nih.gov/datasets/genome/GCF_000001735.4/)
- Organelles in TAIR10.1: chloroplast NC_000932.1 (AP000423.1), 154,478 bp; mitochondrion NC_037304.1 (BK010421.1), 367,808 bp, "ecotype Col-0". API-verified — [NC_000932.1](https://www.ncbi.nlm.nih.gov/nuccore/NC_000932.1), [NC_037304.1](https://www.ncbi.nlm.nih.gov/nuccore/NC_037304.1). The TAIR FAQ notes TAIR10.1 "updated the mitochondrial genome from C24 to Col-0" — [TAIR FAQ](https://phoenixbioinformatics.atlassian.net/wiki/spaces/COM/pages/42216127/FAQ); correction paper citation-verified — [Sloan 2018, PMID 29519893](https://pubmed.ncbi.nlm.nih.gov/29519893/); plastome paper — [Sato 1999, PMID 10574454](https://pubmed.ncbi.nlm.nih.gov/10574454/)
- Araport11 reannotation paper citation-verified — [Cheng 2017, PMID 27862469](https://pubmed.ncbi.nlm.nih.gov/27862469/). Ensembl REST (release 116) still serves Arabidopsis genes on assembly "TAIR10" (API-verified via lookups, e.g. AT5G10140) — [Ensembl Plants annotation page](https://plants.ensembl.org/Arabidopsis_thaliana/Info/Annotation)
- **New in 2026:** TAIR's FAQ states that in November 2026 TAIR changed its default gene annotation from Araport11 to **TAIR12**, which sits on the **Col-CC.v2** assembly (GenBank GCA_028009825.2), described as "essentially complete from telomere to telomere"; some genes were obsoleted/merged/split (tracked in `TAIR12_locushistory.txt`); TAIR10 and Araport11 remain available; users are warned not to mix coordinates between assemblies; GenBank accession mappings for TAIR12 "will be available once the sequences are fully integrated into GenBank". — [TAIR FAQ](https://phoenixbioinformatics.atlassian.net/wiki/spaces/COM/pages/42216127/FAQ)
- Col-CC (GCA_028009825.2): 142,481,245 bp in 5 contigs, level "Complete Genome", released 2023-10-18, no annotation attached at NCBI and no paired RefSeq assembly as of 2026-12-02. API-verified — [NCBI Datasets GCA_028009825.2](https://www.ncbi.nlm.nih.gov/datasets/genome/GCA_028009825.2/). So the T2T assembly is ~23 Mb larger than TAIR10 (centromeres, rDNA).
- Other long-read Col-0 assemblies, citation-verified: Col-CEN — [Naish 2021, PMID 34762468](https://pubmed.ncbi.nlm.nih.gov/34762468/); Col-XJTU — [Wang 2022, PMID 34487862](https://pubmed.ncbi.nlm.nih.gov/34487862/)
- TAIR licensing: files in TAIR's `Public_Data_Releases` folder are CC BY 4.0; `Subscriber_Data_Releases` fall under subscription terms; redistribution of "substantial subsets of the Data" needs written permission; attribution by citing a TAIR publication is required — [TAIR Licensing](https://phoenixbioinformatics.atlassian.net/wiki/spaces/COM/pages/42216420)

**Drosophila melanogaster**
- "Release 6 plus ISO1 MT" = GCF_000001215.4 / GCA_000001215.4 (UCSC dm6; Ensembl name BDGP6.54); 143,706,478 bp (142,553,500 ungapped); molecules: X NC_004354.4: 23,542,271; 2L NT_033779.5: 23,513,712; 2R NT_033778.4: 25,286,936; 3L NT_037436.4: 28,110,227; 3R NT_033777.3: 32,079,331; 4 NC_004353.4: 1,348,131; Y NC_024512.1: 3,667,352; mitochondrion NC_024511.2 (KJ947872.2): 19,524. NCBI annotation = "FlyBase Release 6.54" (2023-12-26): 17,872 genes, 13,962 protein-coding, 3,543 non-coding, 339 pseudogenes. API-verified — [NCBI Datasets GCF_000001215.4](https://www.ncbi.nlm.nih.gov/datasets/genome/GCF_000001215.4/)
- Papers citation-verified — [Adams 2000, PMID 10731132](https://pubmed.ncbi.nlm.nih.gov/10731132/); [Hoskins 2015 Release 6, PMID 25589440](https://pubmed.ncbi.nlm.nih.gov/25589440/)

**Cross-cutting licences (verified pages)**
- NCBI: "NCBI itself places no restrictions on the use or distribution of the data contained therein", with the caveat that some original submitters may claim rights — [NCBI policies](https://www.ncbi.nlm.nih.gov/home/about/policies/)
- UniProt: CC BY 4.0 "to all copyrightable parts of our databases" — [UniProt licence](https://rest.uniprot.org/help/license)
- PDB: archive files and RCSB APIs are CC0 1.0 — [RCSB usage policy](https://www.rcsb.org/pages/usage-policy)
- EMBL-EBI policy prefers CC0 / lowest-barrier terms across its resources (policy level, not Ensembl-specific) — [EMBL-EBI licensing](https://www.ebi.ac.uk/licencing)

### Inferences
- **GRCh38.p14 over T2T-CHM13 for the MVP.** Reasons: (1) MANE Select is distributed on GRCh38 only, and it is the cleanest "one transcript per gene" rule for novices; (2) every ClinVar title and dbSNP mapping verified here is expressed on GRCh38/NM_ transcripts; (3) Ensembl 116/GENCODE 50 default is GRCh38. T2T-CHM13 is the better *story* ("the first truly complete human genome, 2022; ~18 Mb more sequence, a 62.5 Mb vs 57.2 Mb Y") and is worth a sidebar/"how complete is a reference?" exhibit, not the coordinate backbone.
- **Canonical-transcript rule:** human = MANE Select (RefSeq NM_ ≡ Ensembl ENST); for non-coding/pseudogene loci without MANE (HBBP1, GULOP, CMAHP, MT genes) fall back to Ensembl canonical. For yeast and E. coli one gene = one transcript, so no rule needed; for fly and Arabidopsis use Ensembl canonical / the `.1` representative gene model and say so explicitly.
- **"Reference ≠ normal/ancestral/healthy" must be designed in**, because three of the best teaching loci (ABO, SLC24A5, TAS2R38) have a reference allele that is the "interesting" one. The explorer should label the reference as "the sequence of the reference assembly", never "wild type" for human.
- **Arabidopsis: pin TAIR10.1 + Araport11 now.** RefSeq (NC_0030xx), Ensembl Plants, UniProt cross-references and all literature coordinates are TAIR10; TAIR12/Col-CC lacks GenBank/RefSeq integration as of today. Store AGI locus IDs (ATxGxxxxx) as the stable key, since those are what survive a later move to TAIR12.
- Licence posture: build the bundled dataset from NCBI RefSeq/GenBank (no restrictions), UniProt (CC BY 4.0) and PDB (CC0). Avoid redistributing bulk TAIR subscriber files, EcoCyc flat files (click-through licence) and OMIM content; link out instead.
- Gene-count messaging for students: quote counts with their source and date (e.g. "about 20,000 protein-coding genes; 20,054 in NCBI RefSeq annotation of Nov 2026"), since Ensembl/RefSeq/GENCODE differ slightly.

### Gaps
- Licence wording for **Ensembl** ("no restrictions" disclaimer), **AlphaFold DB** (believed CC BY 4.0), **SGD** (believed CC BY 4.0), **FlyBase** and the **Alliance of Genome Resources** could not be fetched this session (redirect/JS/404) — UNVERIFIED; check each site's licence page before bundling data.
- GENCODE 50 release date and matching Ensembl release: the GENCODE page gave no date; a search snippet said "June 2026" while another said Ensembl 116 was "Q1-2026" and the last release on the current Ensembl platform. Not reconciled.
- TAIR12 gene counts and whether TAIR12 changes the organelle sequences: not on the FAQ (it points to a "TAIR12: What Changed" page I did not fetch). The TAIR12 *Genetics* 2026 paper was mentioned by a search summary but not located/verified.
- Whether MANE or ClinVar now provide official T2T-CHM13 coordinates: no source found; I found no formal body recommendation (ACMG/ClinGen/GA4GH) to switch references.
- Current FlyBase release number (FB2026_xx) and whether a post-6.54 annotation exists: not checked; NCBI and Ensembl both show 6.54.
- Yeast 2-micron plasmid accession and the CHM13 mitochondrial sequence accession: not checked.
- OMIM terms (page returned 403): treat OMIM as link-out only.

## 2. Additional organisms and sequences for specific stories — availability and licences

### Takeaway
Every "guest" sequence needed for the bioluminescence, photosynthesis-origin, mitochondrial-origin, virus and plasmid stories exists as a small, stable INSDC/RefSeq record that NCBI distributes without use restrictions; add them as single-record "mini-genomes" rather than as full organisms.

### Cited Findings
- *Aequorea victoria* GFP mRNA: M62653.1 (966 bp, "green-fluorescent protein mRNA, complete cds"; the Prasher 1992 sequence) and L29345.1 (922 bp). API-verified — [M62653.1](https://www.ncbi.nlm.nih.gov/nuccore/M62653.1). UniProt P42212 (GFP_AEQVI, 238 aa), 674 PDB cross-references incl. 1EMA and 1GFL (both API-verified as cross-referenced) — [P42212](https://www.uniprot.org/uniprotkb/P42212)
- Firefly *Photinus pyralis* luciferase gene: M15077.1 (2,387 bp, "P.pyralis (firefly) luciferase gene, complete cds"). UniProt P08659 (LUCI_PHOPY, 550 aa); PDB 1LCI verified. — [M15077.1](https://www.ncbi.nlm.nih.gov/nuccore/M15077.1), [P08659](https://www.uniprot.org/uniprotkb/P08659); paper citation-verified [de Wet 1987, PMID 3821727](https://pubmed.ncbi.nlm.nih.gov/3821727/)
- *Aliivibrio fischeri* lux: AF170104.1 (8,654 bp, "regulatory protein LuxR (luxR) gene, complete cds; LuxICDABEG operon, complete sequence") is a compact single-record lux regulon; full genome ES114 chromosome I NC_006840.2 (2,897,536 bp) and chromosome II NC_006841.2 (1,330,333 bp). API-verified — [AF170104.1](https://www.ncbi.nlm.nih.gov/nuccore/AF170104.1). UniProt: LuxI P12747 (193 aa), LuxR P12746 (250 aa), LuxA P19907 (354 aa), LuxB P19908 (326 aa) — all API-verified as *A. fischeri* reviewed entries — [P12747](https://www.uniprot.org/uniprotkb/P12747). (Note: P19839/P19840 are *Photorhabdus luminescens* LuxA/LuxB — do not confuse.)
- *Synechocystis* sp. PCC 6803 chromosome: NC_000911.1 (3,573,470 bp). UniProt psbA2 P16033 (PSBA2_SYNY3, 360 aa, 8 PDB), rbcL P54205 (470 aa). API-verified — [NC_000911.1](https://www.ncbi.nlm.nih.gov/nuccore/NC_000911.1)
- *Rickettsia prowazekii* Madrid E: NC_000963.1 (1,111,523 bp). Paper citation-verified: "The genome sequence of Rickettsia prowazekii and the origin of mitochondria" — [Andersson 1998, PMID 9823893](https://pubmed.ncbi.nlm.nih.gov/9823893/); [NC_000963.1](https://www.ncbi.nlm.nih.gov/nuccore/NC_000963.1)
- Viruses: phage lambda NC_001416.1 (48,502 bp); phage phiX174 NC_001422.1 (5,386 bp); SARS-CoV-2 Wuhan-Hu-1 NC_045512.2 (29,903 bp). API-verified — [NC_001416.1](https://www.ncbi.nlm.nih.gov/nuccore/NC_001416.1), [NC_045512.2](https://www.ncbi.nlm.nih.gov/nuccore/NC_045512.2)
- Plasmid pBR322: J01749.1, 4,361 bp (carries *bla* TEM-1 and *tet*). API-verified — [J01749.1](https://www.ncbi.nlm.nih.gov/nuccore/J01749.1); bla sequence paper citation-verified — [Sutcliffe 1978, PMID 358200](https://pubmed.ncbi.nlm.nih.gov/358200/)
- Comparative mitochondrial genomes (all API-verified titles/lengths): chimpanzee NC_001643.1 (16,554 bp); Neanderthal NC_011137.1 (16,565 bp, "Homo sapiens neanderthalensis mitochondrion"); Denisovan NC_013993.1 (16,570 bp, "Homo sp. Altai mitochondrion"); mouse NC_005089.1 (16,299 bp); zebrafish NC_002333.2 (16,596 bp) — [NC_011137.1](https://www.ncbi.nlm.nih.gov/nuccore/NC_011137.1), [NC_013993.1](https://www.ncbi.nlm.nih.gov/nuccore/NC_013993.1)
- Ortholog proteins verified in UniProt: zebrafish slc24a5 Q49SH1 (513 aa); mouse Pax6 P63015 (422 aa); mouse Foxp2 P58463 (714 aa); chimp FOXP2 Q8MJA0 (716 aa); chimp HBB P68873 (147 aa); mouse Gulo P58710 and rat Gulo P10867 (440 aa each); soybean leghaemoglobin P02238 (LGB3_SOYBN, 144 aa; PDB 1BIN, 1FSL); sperm-whale myoglobin P02185 (154 aa; 1MBN verified); horse cytochrome c P00004 (1HRC verified); *S. pombe* cdc2 P04551 (297 aa); phage λ cI repressor P03034 (1LMB verified) — [UniProt](https://www.uniprot.org/uniprotkb/P02185)
- NCBI places no restrictions on use/redistribution of these records — [NCBI policies](https://www.ncbi.nlm.nih.gov/home/about/policies/)

### Inferences
- Minimum useful guest set: GFP (M62653.1), lux regulon (AF170104.1), firefly luciferase (M15077.1), pBR322 (J01749.1), Neanderthal + chimp mtDNA, *R. prowazekii* and *Synechocystis* as protein/rRNA comparison sources only (no need to ship the full bacterial genomes — a handful of genes: 16S rRNA, cox1, cob, psbA, rbcL).
- Phage lambda (48.5 kb) is a good "whole genome you can read end to end" and a second gene-regulation classic (cI/cro switch); SARS-CoV-2 is recognisable to students but adds an RNA-genome/health-sensitive framing burden — optional, not MVP.
- AF170104.1 is labelled "Vibrio fischeri" (old genus name); display as *Aliivibrio fischeri* with a note.

### Gaps
- No sequences/IDs were verified for koala retrovirus (KoRV), *Drosophila* gypsy, yeast Ty1, or Arabidopsis transposons; they are story-only candidates here (KoRV paper citation-verified: [Tarlinton 2006, PMID 16823453](https://pubmed.ncbi.nlm.nih.gov/16823453/)).
- Individual INSDC submitters can in principle assert rights; NCBI's policy page notes this. No such claims were checked per record.
- Mouse/zebrafish/chimp nuclear assemblies (GRCm39, GRCz11/GRCz12, panTro) were not looked up; only protein and mtDNA records were verified.

## 3. Candidate genes and gene families (identifiers, story, variants, orthologs, caveats)

### Takeaway
About 35 candidates were vetted; nearly all proposed identifiers verified cleanly, with a handful of traps: ABO (reference carries the O deletion; MANE on a patch), MYH16 (now annotated protein-coding with a MANE Select — drop as a "pseudogene"), legacy vs HGVS residue numbering (HBB E6V = p.Glu7Val; ALDH2 E487K = p.Glu504Lys; APOE C112R = p.Cys130Arg), AMY1A's new UniProt accession, and several commonly-cited PDB IDs that belong to other species.

### Cited Findings

**3.1 Human gene identifier table (all API-verified: Ensembl 116 + MANE v1.5 + UniProt; coordinates are the MANE Select transcript span on GRCh38, strand in brackets)**

| Symbol | HGNC | NCBI Gene | Ensembl gene | MANE Select (RefSeq = Ensembl) | GRCh38 location | UniProt (aa) | Verified PDB examples; AlphaFold |
|---|---|---|---|---|---|---|---|
| HBB | 4827 | 3043 | ENSG00000244734 | NM_000518.5 = ENST00000335295.4 | 11:5,225,464-5,227,071 (−) | P68871 (147) | 1A3N, 2HHB, 4HHB, 2HBS (HbS); AF-P68871 |
| HBA1 | 4823 | 3039 | ENSG00000206172 | NM_000558.5 = ENST00000320868.9 | 16:176,680-177,522 (+) | P69905 (142) | same Hb entries; AF-P69905 |
| HBA2 | 4824 | 3040 | ENSG00000188536 | NM_000517.6 = ENST00000251595.11 | 16:172,876-173,710 (+) | — | — |
| HBG1 | 4831 | 3047 | ENSG00000213934 | NM_000559.3 = ENST00000330597.5 | 11:5,248,269-5,249,857 (−) | P69891 (147) | 1I3D, 1I3E (1FDH is HBG2 P69892) |
| HBD | 4829 | 3045 | ENSG00000223609 | NM_000519.4 = ENST00000650601.1 | 11:5,232,838-5,234,483 (−) | — | — |
| HBE1 | 4830 | 3046 | ENSG00000213931 | NM_005330.4 = ENST00000396895.3 | 11:5,268,345-5,269,945 (−) | — | — |
| HBBP1 (pseudogene) | — | 3044 | ENSG00000229988 | none (Ensembl canonical ENST00000433329.1) | 11:5,242,120-5,243,537 (−) | — | — |
| MB | 6915 | 4151 | ENSG00000198125 | NM_005368.3 = ENST00000397326.7 | 22:35,606,764-35,617,329 (−) | P02144 (154) | 3RGK; AF-P02144 |
| NGB / CYGB | 14077 / 16505 | 58157 / 114757 | ENSG00000165553 / ENSG00000161544 | NM_021257.4 / NM_134268.5 | 14:77,265,483-77,271,206 (−) / 17:76,527,356-76,537,709 (−) | — | — |
| CFTR | 1884 | 1080 | ENSG00000001626 | NM_000492.4 = ENST00000003084.11 | 7:117,480,025-117,668,665 (+) | P13569 (1480) | 5UAK, 6MSM, 1XMI; AF-P13569 |
| ABO | 79 | 28 | ENSG00000175164 (chr9 primary); MANE gene ENSG00000281879 | NM_020469.4 = ENST00000644422.3 **on patch NW_009646201.1** | primary-assembly gene 9:133,233,278-133,276,024 (−) | P16442 (354) | 1LZ0, 1LZI; AF-P16442 |
| LCT | 6530 | 3938 | ENSG00000115850 | NM_002299.4 = ENST00000264162.7 | 2:135,787,850-135,837,184 (−) | P09848 (1927) | no PDB; AF-P09848 |
| MCM6 | 6949 | 4175 | ENSG00000076003 | NM_005915.6 = ENST00000264156.3 | 2:135,839,626-135,876,443 (−) | — | — |
| MC1R | 6929 | 4157 | ENSG00000258839 | NM_002386.4 = ENST00000555147.2 | 16:89,918,862-89,920,972 (+) | Q01726 (317) | 7F4D; AF-Q01726 |
| OCA2 | 8101 | 4948 | ENSG00000104044 | NM_000275.3 = ENST00000354638.8 | 15:27,754,875-28,099,315 (−) | Q04671 (838) | no PDB; AF-Q04671 |
| HERC2 | 4868 | 8924 | ENSG00000128731 | NM_004667.6 = ENST00000261609.13 | 15:28,111,040-28,322,179 (−) | O95714 (4834) | domain structures only; **no AlphaFold DB entry** |
| SLC24A5 | 20611 | 283652 | ENSG00000188467 | NM_205850.3 = ENST00000341459.8 | 15:48,120,990-48,142,672 (+) | Q71RS6 (500) | no PDB; AF-Q71RS6 |
| TYR | 12442 | 7299 | ENSG00000077498 | NM_000372.5 = ENST00000263321.6 | 11:89,177,875-89,295,759 (+) | P14679 (529) | 7RK7; AF-P14679 |
| OPN1LW | 9936 | 5956 | ENSG00000102076 | NM_020061.6 = ENST00000369951.9 | X:154,144,243-154,159,032 (+) | P04000 (364) | 8IU2 |
| OPN1MW | 4206 | 2652 | ENSG00000268221 | NM_000513.2 = ENST00000595290.6 | X:154,182,596-154,196,861 (+) | P04001 (364) | 8Y01 |
| OPN1SW | 1012 | 611 | ENSG00000128617 | NM_001385125.1 = ENST00000249389.3 | 7:128,772,485-128,775,794 (−) | P03999 (345) | 8Y02 |
| RHO | 10012 | 6010 | ENSG00000163914 | NM_000539.3 = ENST00000296271.4 | 3:129,528,639-129,535,344 (+) | P08100 (348) | 4ZWJ |
| AMY1A | 474 | 276 | ENSG00000237763 | NM_004038.4 = ENST00000370083.9 | 1:103,655,760-103,664,554 (+) | **P0DUB6** (511) | 1SMD; AF-P0DUB6 |
| AMY2A | 477 | 279 | ENSG00000243480 | NM_000699.4 = ENST00000414303.7 | 1:103,617,427-103,625,780 (+) | — | — |
| GULOP (unitary pseudogene) | — | 2989 | ENSG00000234770 | none (ENST00000454030.1) | 8:27,560,274-27,589,073 (+) | — | — |
| CMAHP (pseudogene) | — | 8418 | ENSG00000168405 | none (ENST00000377993.8) | 6:25,081,862-25,138,081 (−) | — | — |
| ERVW-1 (syncytin-1) | 13525 | 30816 | ENSG00000242950 | NM_001130925.2 = ENST00000603053.2 | 7:92,468,380-92,477,946 (−) | Q9UQF0 (538) | 5HA6, 6RX1; AF-Q9UQF0 |
| ERVFRD-1 (syncytin-2) | 33823 | 405754 | ENSG00000244476 | NM_207582.3 = ENST00000472091.2 | 6:11,102,489-11,111,725 (−) | P60508 (538) | 1Y4M; AF-P60508 |
| FOXP2 | 13875 | 93986 | ENSG00000128573 | NM_014491.4 = ENST00000350908.9 | 7:114,414,815-114,693,765 (+) | O15409 (715) | 2A07; AF-O15409 |
| EPAS1 | 3374 | 2034 | ENSG00000116016 | NM_001430.5 = ENST00000263734.5 | 2:46,297,407-46,386,697 (+) | Q99814 (870) | 1P97 |
| CCR5 | 1606 | 1234 | ENSG00000160791 | NM_001394783.1 = ENST00000292303.5 | 3:46,370,946-46,376,206 (+) | P51681 (352) | 4MBS; AF-P51681 |
| ALDH2 | 404 | 217 | ENSG00000111275 | NM_000690.4 = ENST00000261733.7 | 12:111,766,933-111,817,532 (+) | P05091 (517) | 1O02, 3N80; AF-P05091 |
| TAS2R38 | 9584 | 5726 | ENSG00000257138 | NM_176817.5 = ENST00000547270.1 | 7:141,972,631-141,973,773 (−) | P59533 (333) | no PDB; AF-P59533 |
| ABCC11 | 14639 | 85320 | ENSG00000121270 | NM_001370497.1 = ENST00000356608.7 | 16:48,165,773-48,247,539 (−) | Q96J66 (1382) | no PDB; AF-Q96J66 |
| ACTN3 | 165 | 89 | ENSG00000248746 | NM_001104.4 = ENST00000513398.2 | 11:66,546,903-66,563,334 (+) | Q08043 (901) | 1TJT, 1WKU, 3LUE |
| HEXA | 4878 | 3073 | ENSG00000213614 | NM_000520.6 = ENST00000268097.10 | 15:72,340,924-72,376,014 (−) | P06865 (529) | 2GJX |
| HTT | 4851 | 3064 | ENSG00000197386 | NM_001388492.1 = ENST00000355072.11 | 4:3,074,681-3,243,957 (+) | P42858 (3142) | 6EZ8; **no AlphaFold DB entry** |
| BRCA1 | 1100 | 672 | ENSG00000012048 | NM_007294.4 = ENST00000357654.9 | 17:43,044,295-43,125,364 (−) | P38398 (1863) | 1JM7, 1T15 |
| APOE | 613 | 348 | ENSG00000130203 | NM_000041.4 = ENST00000252486.9 | 19:44,905,796-44,909,393 (+) | P02649 (317) | 1NFN, 2L7B |
| TP53 | 11998 | 7157 | ENSG00000141510 | NM_000546.6 = ENST00000269305.9 | 17:7,668,421-7,687,490 (−) | P04637 (393) | 1TUP, 1TSR, 2OCJ |
| INS | 6081 | 3630 | ENSG00000254647 | NM_000207.3 = ENST00000381330.5 | 11:2,159,779-2,161,209 (−) | P01308 (110) | 3I40, 1MSO (4INS is pig) |
| PAX6 | 8620 | 5080 | ENSG00000007372 | NM_001368894.2 = ENST00000640368.2 | 11:31,789,026-31,811,322 (−) | P26367 (422) | 6PAX, 2CUE |
| CDK1 | 1722 | 983 | ENSG00000170312 | NM_001786.5 = ENST00000395284.8 | 10:60,778,478-60,794,852 (+) | P06493 (297) | 4YC6, 4YC3 |
| CYCS | 19986 | 54205 | ENSG00000172115 | NM_018947.6 = ENST00000305786.7 | 7:25,118,656-25,125,260 (−) | P99999 (105) | 3ZCF, 1J3S |
| H3C1 / H4C1 | 4766 / 4781 | 8350 / 8359 | ENSG00000275714 / ENSG00000278637 | NM_003529.3 / NM_003538.4 | 6:26,020,451-26,020,958 (+) / 6:26,021,649-26,022,050 (+) | P68431 (136) / P62805 (103) | 2CV5 (human nucleosome) |
| ACTB | 132 | 60 | ENSG00000075624 | NM_001101.5 = ENST00000646664.1 | 7:5,527,148-5,530,601 (−) | P60709 (375) | — |
| UBB / UBC | 12463 / 12468 | 7314 / 7316 | ENSG00000170315 / ENSG00000150991 | NM_018955.4 / NM_021009.7 | 17:16,381,091-16,382,740 (+) / 12:124,911,646-124,914,650 (−) | P0CG47 (229) / P0CG48 (685) | 1UBQ is cross-referenced under P0CG48 (UBC), not P0CG47 |
| EEF1A1 | 3189 | 1915 | ENSG00000156508 | NM_001402.6 = ENST00000309268.11 | 6:73,515,750-73,521,032 (−) | P68104 (462) | — |
| TUBB | 20778 | 203068 | ENSG00000196230 | NM_178014.4 = ENST00000327892.13 | 6:30,720,352-30,725,422 (+) | P07437 (444) | — |
| ATP5F1B | 830 | 506 | ENSG00000110955 | NM_001686.4 = ENST00000262030.8 | 12:56,638,175-56,645,984 (−) | P06576 (529) | 8H9E |
| LYZ / LALBA | 6740 / 6480 | 4069 / 3906 | ENSG00000090382 / ENSG00000167531 | NM_000239.3 / NM_002289.3 | 12:69,348,381-69,354,234 (+) / 12:48,567,684-48,570,046 (−) | P61626 (148) / P00709 (142) | 1LZ1 / 1A4V, 1B9O |
| HOXA1 / HOXB7 | 5099 / 5118 | 3198 / 3217 | ENSG00000105991 / ENSG00000260027 | NM_005522.5 / NM_004502.4 | 7:27,092,993-27,096,000 (−) / 17:48,607,232-48,611,017 (−) | — | — |
| MT-CO1 | — | 4512 | ENSG00000198804 | none (ENST00000361624.2) | MT:5,904-7,445 (+) | P00395 (513) | 5Z62 |
| MT-CYB | — | 4519 | ENSG00000198727 | none (ENST00000361789.2) | MT:14,747-15,887 (+) | P00156 (380) | 5XTE |
| MT-ND1 | — | 4535 | ENSG00000198888 | none (ENST00000361390.2) | MT:3,307-4,262 (+) | P03886 (318) | 5XTC |
| MT-ATP6 | — | 4508 | ENSG00000198899 | none (ENST00000361899.2) | MT:8,527-9,207 (+) | P00846 (226) | 8H9F |
| MT-RNR1 (12S) / MT-RNR2 (16S) | — | 4549 / 4550 | ENSG00000211459 / ENSG00000210082 | none | MT:648-1,601 / MT:1,671-3,229 (+) | — | — |

Sources for the table: [MANE v1.5 summary](https://ftp.ncbi.nlm.nih.gov/refseq/MANE/MANE_human/current/); [Ensembl REST lookup](https://rest.ensembl.org/documentation/info/symbol_post); [UniProt REST](https://rest.uniprot.org/uniprotkb/search?query=accession:P68871).

**3.2 Verified human variants (GRCh38 plus-strand position and alleles from Ensembl variation; HGVS on MANE Select from Ensembl VEP; ClinVar VCV titles from NCBI)**

| rsID | Gene | GRCh38 (+ strand ref/alt) | HGVS on MANE Select | Legacy name | ClinVar |
|---|---|---|---|---|---|
| rs334 | HBB | 11:5,227,002 T>A | c.20A>T p.Glu7Val | E6V, HbS | VCV000015333 "NM_000518.5(HBB):c.20A>T (p.Glu7Val)" Pathogenic |
| rs33930165 | HBB | 11:5,227,003 C>T | c.19G>A p.Glu7Lys | E6K, HbC | VCV000015126 Pathogenic/Likely pathogenic |
| rs11549407 | HBB | 11:5,226,774 G>A | c.118C>T p.Gln40Ter | "codon 39 (C>T)" β0-thalassaemia | VCV000015402 Pathogenic |
| rs113993960 | CFTR | 7:117,559,591-117,559,594 TCTT>T | c.1521_1523del p.Phe508del (inframe_deletion) | ΔF508 | VCV000007105 Pathogenic |
| rs113993959 | CFTR | 7:117,587,778 G>T | c.1624G>T p.Gly542Ter | G542X | VCV000007115 Pathogenic |
| rs75527207 | CFTR | 7:117,587,806 G>A | c.1652G>A p.Gly551Asp | G551D | (not looked up) |
| rs8176719 | ABO | 9:133,257,521^133,257,522 −>C (reference = deletion) | frameshift on primary-assembly transcripts; MANE is on a patch | c.261delG, O allele | no ClinVar record found by rs search |
| rs8176746 / rs8176747 | ABO | 9:133,255,935 G>T / 9:133,255,928 C>G | c.796C>A p.Leu266Met / c.803G>C p.Gly268Ala | A vs B specificity | benign/"affects" |
| rs4988235 | MCM6 intron 13 (LCT enhancer) | 2:135,851,076 G>A | MCM6 c.1917+326C>T | LCT −13910 C>T | VCV000007685, titled "NM_002299.2(LCT):c.-13907C>T", "association" |
| rs182549 | MCM6 intron 9 | 2:135,859,184 C>T | MCM6 c.1362+117G>A | LCT −22018 G>A | association |
| rs145946881 | MCM6 intron 13 | 2:135,851,176 C>G | MCM6 c.1917+226G>C | LCT −14010 G>C (East African) | association |
| rs12913832 | HERC2 intron 86 | 15:28,120,472 A>G | HERC2 c.13272+874T>C | blue/brown eye SNP | VCV000004745 "association" |
| rs1800407 | OCA2 | 15:27,985,172 C>T | c.1256G>A p.Arg419Gln | R419Q | VCV000000963 Benign |
| rs1426654 | SLC24A5 | 15:48,134,287 A>G (reference A = Thr) | c.331A>G p.Thr111Ala | "A111T" (ancestral Ala → derived Thr) | benign/association |
| rs16891982 | SLC45A2 | 5:33,951,588 C>G | missense (not on MANE in VEP output) | L374F | benign/association |
| rs1805007 / rs1805008 / rs1805009 | MC1R | 16:89,919,709 C>T / 16:89,919,736 C>T / 16:89,920,138 G>C | c.451C>T p.Arg151Cys / c.478C>T p.Arg160Trp / c.880G>C p.Asp294His | R151C, R160W, D294H "red hair" alleles | R151C: VCV000014312 "Conflicting classifications" |
| rs1042602 / rs1126809 | TYR | 11:89,178,528 C>A / 11:89,284,793 G>A | c.575C>A p.Ser192Tyr / c.1205G>A p.Arg402Gln | S192Y, R402Q | mixed |
| rs333 | CCR5 | 3:46,373,453-46,373,487 (32-bp deletion) | c.554_585del p.Ser185IlefsTer32 (frameshift) | CCR5-Δ32 | VCV000008184 "Benign" (also risk factor/protective) |
| rs671 | ALDH2 | 12:111,803,962 G>A | c.1510G>A p.Glu504Lys | E487K, ALDH2*2 | VCV000018390 "drug response" |
| rs1229984 | ADH1B | 4:99,318,162 T>C | c.143A>G p.His48Arg | Arg47His / ADH1B*2 (reference T = His) | protective |
| rs713598 / rs1726866 / rs10246939 | TAS2R38 | 7:141,973,545 C>G / 7:141,972,905 G>A / 7:141,972,804 T>C | c.145G>C p.Ala49Pro / c.785C>T p.Ala262Val / c.886A>G p.Ile296Val | PAV (taster) vs AVI (non-taster) haplotypes | drug response |
| rs17822931 | ABCC11 | 16:48,224,287 C>T | c.538G>A p.Gly180Arg | 538G>A, dry earwax | VCV000003558 Benign |
| rs1815739 | ACTN3 | 11:66,560,624 C>T | c.1729C>T p.Arg577Ter (stop_gained) | R577X | VCV000018312 **Benign** |
| rs387906309 | HEXA | 15:72,346,580-72,346,583 dup | c.1274_1277dup p.Tyr427IlefsTer5 | 1278insTATC | VCV000003889 Pathogenic |
| rs80357906 | BRCA1 | 17:43,057,063-43,057,065 dup | ClinVar: c.5266dup p.Gln1756fs | 5382insC | VCV000017677 Pathogenic |
| rs80357914 | BRCA1 | 17:43,124,028-43,124,031 del | c.68_69del p.Glu23ValfsTer17 | 185delAG | pathogenic |
| rs429358 / rs7412 | APOE | 19:44,908,684 T>C / 19:44,908,822 C>T | c.388T>C p.Cys130Arg / c.526C>T p.Arg176Cys | C112R (ε4), R158C (ε2) | VCV000017864 / VCV000017848 |
| rs28934578 / rs28934576 | TP53 | 17:7,675,088 C>T / 17:7,673,802 C>T | c.524G>A p.Arg175His / c.818G>A p.Arg273His | R175H, R273H hotspots | R175H: VCV000012374 Pathogenic |
| rs121908377 | FOXP2 | 7:114,662,075 G>A | c.1658G>A p.Arg553His | KE-family mutation | VCV000005067 Pathogenic/Likely pathogenic |

Sources: [Ensembl variation/VEP REST](https://rest.ensembl.org/documentation/info/vep_id_post); [ClinVar VCV000015333](https://www.ncbi.nlm.nih.gov/clinvar/variation/15333/); [ClinVar VCV000007105](https://www.ncbi.nlm.nih.gov/clinvar/variation/7105/); [ClinVar VCV000007685](https://www.ncbi.nlm.nih.gov/clinvar/variation/7685/); [ClinVar VCV000018312](https://www.ncbi.nlm.nih.gov/clinvar/variation/18312/).

**3.3 E. coli K-12 MG1655 genes (NCBI Gene, on NC_000913.3; 1-based coordinates derived from NCBI esummary start/stop +1; CDS lengths cross-checked against UniProt protein lengths)**

| Gene | b-number | NCBI Gene | Coordinates (strand) | UniProt (aa) | Verified PDB |
|---|---|---|---|---|---|
| lacZ | b0344 | 945006 | 363,231-366,305 (−) | P00722 (1024) | 1DP0, 1JZ7 |
| lacY | b0343 | 949083 | 361,926-363,179 (−) | P02920 (417) | 1PV7, 1PV6 |
| lacA | b0342 | 945674 | 361,249-361,860 (−) | — | — |
| lacI | b0345 | 945007 | 366,428-367,510 (−) | P03023 (360) | 1LBG, 1LBI, 1EFA |
| crp (CAP) | b3357 | 947867 | 3,486,120-3,486,752 (+) | P0ACJ8 (210) | 1CGP |
| trpR | b4393 | 948917 | 4,632,760-4,633,086 (+) | P0A881 (108) | 1TRO |
| trpE | b1264 | 945846 | 1,321,384-1,322,946 (−) | — | — |
| rpoB | b3987 | 948488 | 4,181,245-4,185,273 (+) | P0A8V2 (1342) | 4KMU, 5UAC |
| gyrA | b2231 | 946614 | 2,336,793-2,339,420 (−) | P0AES4 (875) | 1AB4 |
| rpsL | b3342 | 947845 | 3,474,178-3,474,552 (−) | P0A7S3 (124) | 4V4Q (ribosome) |
| acrB | b0462 | 945108 | 481,254-484,403 (−) | P31224 (1049) | 1IWG |
| acrA / tolC | b0463 / b3035 | 945112 / 947521 | 484,426-485,619 (−) / 3,178,115-3,179,596 (+) | — | — |
| tufA (EF-Tu) | b3339 | 947838 | 3,470,145-3,471,329 (−) | P0CE47 (394) | 1EFC |
| ftsZ | b0095 | 944786 | 105,305-106,456 (+) | P0A9A6 (383) | 1F47, 5HAW |
| atpD (F1 β) | b3732 | 948244 | 3,915,993-3,917,375 (−) | P0ABB4 (460) | 1D8S, 3OAA |
| rrsA (16S rRNA) | b3851 | 948332 | 4,035,531-4,037,072 (+) | — | — |
| recA | b2699 | 947170 | 2,822,708-2,823,769 (−) | P0A7G6 (353) | 1REA |
| bla TEM-1 (plasmid, not in MG1655) | — | — | on pBR322 J01749.1 | P62593 (BLAT_ECOLX, 286) | 1BTL, 1ZG4 |

Source: [NCBI Gene 945006 (lacZ)](https://www.ncbi.nlm.nih.gov/gene/945006); [NCBI Gene 948488 (rpoB)](https://www.ncbi.nlm.nih.gov/gene/948488); [NCBI Gene 945108 (acrB)](https://www.ncbi.nlm.nih.gov/gene/945108); [UniProt P62593](https://www.uniprot.org/uniprotkb/P62593). Trap: searching NCBI Gene for symbol "acrB" in MG1655 returns **gyrB** first (acrB is an old gyrB alias) — use b0462/GeneID 945108.

**3.4 Yeast S288C genes (Ensembl 116, assembly R64-1-1; systematic name = stable ID)**

| Gene | Systematic | Location (strand) | UniProt (aa) | PDB |
|---|---|---|---|---|
| CDC28 | YBR160W | II:560,078-560,974 (+) | P00546 (298) | none |
| CYC1 (iso-1-cytochrome c) | YJR048W | X:526,335-526,664 (+) | P00044 (109) | 1YCC |
| CYC7 (iso-2, WGD paralog of CYC1 — paralogy origin UNVERIFIED) | YEL039C | V:79,636-79,977 (−) | — | — |
| ACT1 | YFL039C | VI:53,260-54,696 (−) | P60010 (375) | 1YAG |
| HHT1 (H3) / HHF1 (H4) | YBR010W / YBR009C | II:256,331-256,741 (+) / II:255,373-255,684 (−) | P61830 (136) / P02309 (103) | 1ID3 |
| ADE2 | YOR128C | XV:564,476-566,191 (−) | P21264 (571) | none |
| GAL1 / GAL3 | YBR020W / YDR009W | II:279,021-280,607 (+) / IV:463,434-464,996 (+) | P04385 (528) / P13045 (520) | 2AJ4 / 3V2U |
| GAL4 | YPL248C | XVI:79,711-82,356 (−) | P04386 (881) | 1D66 |
| GAL10 | YBR019C | II:276,253-278,352 (−) | — | — |
| ADH1 / ADH2 | YOL086C / YMR303C | XV:159,548-160,594 (−) / XIII:873,291-874,337 (−) | — | — |
| TEF1 (EF-1α) | YPR080W | XVI:700,594-701,970 (+) | P02994 (458) | 1F60 |
| TUB2 | YFL037W | VI:56,336-57,709 (+) | P02557 (457) | — |
| UBI4 | YLL039C | XII:64,062-65,207 (−) | P0CG63 (381) | — |
| URA3 | YEL021W | V:116,167-116,970 (+) | — | — |
| COX1 (mito) | Q0045 | Mito:13,818-26,701 (+) (introns) | P00401 (534) | 6HU9 |

Source: [Ensembl REST lookup, S. cerevisiae](https://rest.ensembl.org/lookup/symbol/saccharomyces_cerevisiae/CDC28?content-type=application/json); [UniProt P00546](https://www.uniprot.org/uniprotkb/P00546).

**3.5 Drosophila genes (Ensembl 116, assembly BDGP6.54 = Release 6)**

| Gene | FlyBase ID | Location (strand) | UniProt (aa) | PDB |
|---|---|---|---|---|
| white (w) | FBgn0003996 | X:2,790,599-2,796,466 (−) | P10090 (687) | none |
| yellow (y) | FBgn0004034 | X:356,509-361,245 (+) | P09957 (541) | none |
| ebony (e) | FBgn0000527 | 3R:21,229,839-21,237,177 (−) | Q9VDC6 (EBO_DROME, 879) | — |
| eyeless (ey) | FBgn0005558 | 4:697,689-721,173 (+) | O18381 (857) | none |
| twin of eyeless (toy) | FBgn0019650 | 4:989,725-1,007,922 (+) | — | — |
| Antennapedia (Antp) | FBgn0260642 | 3R:6,896,253-6,999,228 (−) | P02833 (378) | 9ANT, 1AHD |
| Ultrabithorax (Ubx) | FBgn0003944 | 3R:16,656,623-16,734,426 (−) | P83949 (389) | 1B8I |
| bicoid (bcd) | FBgn0000166 | 3R:6,755,842-6,759,466 (−) | P09081 (494) | 1ZQ3 |
| even skipped (eve) | FBgn0000606 | 2R:9,979,319-9,980,795 (+) | P06602 (376) | 1JGG |
| hunchback (hb) / Krüppel (Kr) | FBgn0001180 / FBgn0001325 | 3R:8,690,980-8,697,822 (−) / 2R:25,226,611-25,231,394 (+) | — | — |
| Cdk1 | FBgn0004106 | 2L:10,384,739-10,386,262 (−) | P23572 (297) | none |
| Cyt-c-p | FBgn0284248 | 2L:16,719,932-16,722,644 (+) | P84029 (108) | none |
| Adh | FBgn0000055 | 2L:14,615,552-14,618,902 (+) | — | — |
| mt:CoI | FBgn0013674 | mitochondrion:1,474-3,009 (+) | P00399 (511) | none |
| Act5C / His3 | FBgn0000042 / — | X:5,900,861-5,905,399 (+) | P10987 (376) / P02299 (136) | — |

Source: [Ensembl REST lookup, D. melanogaster](https://rest.ensembl.org/lookup/symbol/drosophila_melanogaster/w?content-type=application/json). Traps found: O76878 is *Rilpl*, not ebony; P04657 is Cyt-c-**d** (distal, testis-biased), the somatic one is Cyt-c-p P84029.

**3.6 Arabidopsis genes (Ensembl 116, assembly TAIR10; AGI code = stable ID)**

| Gene | AGI | Location (strand) | UniProt (aa) | PDB |
|---|---|---|---|---|
| rbcL (chloroplast) | ATCG00490 | Pt:54,958-56,397 (+) | O03042 (479) | 5IU0 |
| RBCS1A | AT1G67090 | 1:25,048,158-25,049,667 (−) | P10795 (180) | 9L58 |
| RBCS1B / RBCS2B / RBCS3B (tandem array) | AT5G38430 / AT5G38420 / AT5G38410 | 5:15,383,167-15,385,320 / 5:15,380,907-15,382,071 / 5:15,376,988-15,378,642 (all −) | P10796 (181; in 5IU0) / — / P10798 (181) | 5IU0 |
| psbA (D1, chloroplast) | ATCG00020 | Pt:383-1,444 (−) | P83755 (353) | 5MDX, 7OUI |
| CAB1 / LHCB1.3 | AT1G29930 | 1:10,477,885-10,479,114 (+) | (LHCB1.1 is P0CJ48, 267 aa — different locus) | 4YZH? UNVERIFIED mapping |
| TT4 (chalcone synthase, CHS) | AT5G13930 | 5:4,488,476-4,490,264 (+) | P13114 (395) | 6DXB |
| TT5 (CHI) / F3H (TT6) / DFR (TT3) | AT3G55120 / AT3G51240 / AT5G42800 | 3:20,430,059-20,431,597 (−) / 3:19,025,192-19,026,872 (+) / 5:17,164,093-17,166,032 (−) | — / — / P51102 (382) | — |
| TT8 (bHLH) / TTG1 (WD40) / PAP1 = MYB75 | AT4G09820 / AT5G24520 / AT1G56650 | 4:6,181,881-6,186,523 (+) / 5:8,370,317-8,372,847 (−) / 1:21,233,555-21,235,292 (−) | Q9FT81 (518) / Q9XGN1 (341) / Q9FE25 (248) | none |
| FLC | AT5G10140 | 5:3,173,382-3,179,448 (−) | Q9S7Q7 (196) | none |
| FRI | AT4G00650 | 4:268,901-271,503 (+) | P0DH90 (FRIGI_ARATH, 609) and Q67Z93 (FRIG0, 314) — two UniProt entries, see caveat | none |
| FT | AT1G65480 | 1:24,331,373-24,333,999 (+) | **Q9SXZ2** (175) | 1WKP |
| AGAMOUS (AG) | AT4G18960 | 4:10,382,856-10,388,539 (+) | P17839 (252) | 8CRA |
| AP1 / AP3 / PI | AT1G69120 / AT3G54340 / AT5G20240 | 1:25,982,294-25,986,349 (−) / 3:20,119,140-20,121,314 (−) / 5:6,828,904-6,831,515 (+) | P35631 (256) / P35632 (232) / P48007 (208) | none |
| PHYB | AT2G18790 | 2:8,139,756-8,144,461 (+) | P14713 (1172) | 4OUR |
| cox1 (mito) | ATMG01360 | Mt:349,830-351,413 (−) | P60620 (527) | none |
| ACT2 / histone H3 (HTR2) | AT3G18780 / — | 3:6,474,710-6,477,204 (+) | Q96292 (377) / P59226 (136) | — |

Source: [Ensembl REST lookup, A. thaliana](https://rest.ensembl.org/lookup/id/AT5G10140?content-type=application/json); [UniProt Q9SXZ2](https://www.uniprot.org/uniprotkb/Q9SXZ2). Trap: Q9SXZ0 is a carrot protein, not FT.

**3.7 Stories, key citations and accuracy caveats (citations verified in PubMed; narrative detail from background knowledge unless quoted)**

*Point mutations / indels*
- **HBB & the globin family.** Sickle haemoglobin differs from normal by one amino acid — [Ingram 1957, PMID 13464827](https://pubmed.ncbi.nlm.nih.gov/13464827/); "a molecular disease" — [Pauling 1949, PMID 15395398](https://pubmed.ncbi.nlm.nih.gov/15395398/); geographic confirmation of the malaria hypothesis — [Piel 2010, PMID 21045822](https://pubmed.ncbi.nlm.nih.gov/21045822/); review of malaria-driven selection — [Kwiatkowski 2005, PMID 16001361](https://pubmed.ncbi.nlm.nih.gov/16001361/); globin gene-family evolution — [Hardison 2012, PMID 23209182](https://pubmed.ncbi.nlm.nih.gov/23209182/), [Opazo 2008, PMID 18216242](https://pubmed.ncbi.nlm.nih.gov/18216242/); gene-editing therapy — [Frangoul 2021, PMID 33283989](https://pubmed.ncbi.nlm.nih.gov/33283989/). One locus gives missense (rs334), an alternative missense at the same codon (HbC, rs33930165), a nonsense (p.Gln40Ter, rs11549407), a pseudogene (HBBP1), developmental paralogs (HBE1→HBG1/2→HBD/HBB, all within chr11:5.22–5.27 Mb), a second cluster on chr16 (HBA1/HBA2), and distant paralogs MB/NGB/CYGB. *Caveats:* (i) numbering — "E6V" counts from the mature protein; HGVS/ClinVar say p.Glu7Val; show both. (ii) HBB is on the minus strand: the genome-browser change is T>A, the coding change A>T (GAG>GTG). (iii) Heterozygote advantage is protection against *severe P. falciparum malaria*, not immunity; sickle cell trait is not symptom-free in all circumstances. (iv) The allele tracks malaria geography (sub-Saharan Africa, parts of the Mediterranean, Middle East, India), not "race". (v) Plant leghaemoglobin (soybean P02238) shares the globin fold; plant/animal globins are deeply homologous, but "leghaemoglobin evolved from animal haemoglobin" would be wrong.
- **CFTR.** Gene identification — [Kerem 1989, PMID 2570460](https://pubmed.ncbi.nlm.nih.gov/2570460/), [Riordan 1989, PMID 2475911](https://pubmed.ncbi.nlm.nih.gov/2475911/); modulator therapy for people with one F508del allele — [Middleton 2019, PMID 31697873](https://pubmed.ncbi.nlm.nih.gov/31697873/). *Caveats:* F508del is an **in-frame** 3-bp deletion (c.1521_1523delCTT) that removes Phe508 and — because the deleted bases straddle codons 507/508 — leaves Ile507 encoded by a different codon (ATC→ATT); it is NOT a frameshift, which makes it the ideal contrast with ABO/CCR5/HEXA frameshifts. VEP labels it `inframe_deletion`. Contrast G542X (nonsense) and G551D (missense, gating) to show three mechanisms in one gene. >2,000 CFTR variants exist; severity varies (UNVERIFIED count).
- **ABO.** Molecular basis — [Yamamoto 1990, PMID 2333095](https://pubmed.ncbi.nlm.nih.gov/2333095/); locus diversity — [Chester 2001, PMID 11471121](https://pubmed.ncbi.nlm.nih.gov/11471121/), [Olsson 2001, PMID 11532186](https://pubmed.ncbi.nlm.nih.gov/11532186/). O = single-G deletion (c.261delG) → frameshift → truncated, inactive glycosyltransferase; A vs B differ by a few missense changes incl. p.Leu266Met and p.Gly268Ala (API-verified). Benign, familiar, non-stigmatising. *Caveats:* GRCh38 chr9 itself has the deletion, so in the explorer the "mutation experiment" on the primary assembly is an **insertion that restores function**; either use the MANE Select mRNA NM_020469.4 (A-allele-like, on patch NW_009646201.1) as the working sequence or make the reference quirk the lesson. Other O alleles exist (not all O is 261delG).
- **CCR5-Δ32** — [Dean 1996, PMID 8791590](https://pubmed.ncbi.nlm.nih.gov/8791590/). 32-bp deletion → frameshift p.Ser185IlefsTer32 (API-verified). *Caveats:* avoid the debunked "selected by the Black Death" claim as fact (UNVERIFIED which hypothesis is currently favoured); homozygotes are highly resistant to R5-tropic HIV-1 but not all strains; ClinVar calls it benign/protective/risk factor simultaneously — a good "context matters" example.
- **ACTN3 R577X** — [Yang 2003, PMID 12879365](https://pubmed.ncbi.nlm.nih.gov/12879365/); [MacArthur 2007, PMID 17828264](https://pubmed.ncbi.nlm.nih.gov/17828264/). Common nonsense variant, ClinVar "Benign" (API-verified): proves "nonsense ≠ disease". *Caveat:* never call it "the sprint gene"; effect on performance is small and statistical.
- **ALDH2 rs671** — [Yoshida 1984, PMID 6582480](https://pubmed.ncbi.nlm.nih.gov/6582480/). Missense with a dominant-negative effect in a tetrameric enzyme (alcohol flush). *Caveats:* legacy E487K vs HGVS p.Glu504Lys; frame by biochemistry, not by ethnicity; alcohol topic may be age-sensitive.
- **TAS2R38 (PTC tasting)** — [Kim 2003, PMID 12595690](https://pubmed.ncbi.nlm.nih.gov/12595690/). Three missense SNPs form PAV/AVI haplotypes. *Caveats:* the paper's own title calls it a *quantitative trait locus* — not a clean Mendelian dominant/recessive trait as old textbooks say; reference sequence is neither PAV nor AVI (Ala/Ala/Ile, API-verified).
- **ABCC11 rs17822931 (earwax type)** — [Yoshiura 2006, PMID 16444273](https://pubmed.ncbi.nlm.nih.gov/16444273/). One of the few genuinely near-Mendelian visible human traits; benign.
- **HEXA, BRCA1, HTT, APOE, TP53** — identifiers and classic variants verified above (HEXA c.1274_1277dup frameshift; BRCA1 c.68_69del and c.5266dup frameshifts; APOE ε2/ε4 missense; TP53 R175H/R273H). *Caveat:* severe/adult-onset/predictive-testing conditions; recommend excluding from a high-school MVP sandbox or confining to a teacher-mediated module (see §5). HTT's CAG repeat cannot be modelled as a point mutation and has no AlphaFold DB model.

*Regulatory variation / recent human evolution*
- **LCT/MCM6 lactase persistence.** Variant discovery — [Enattah 2002, PMID 11788828](https://pubmed.ncbi.nlm.nih.gov/11788828/); selection signature — [Bersaglieri 2004, PMID 15114531](https://pubmed.ncbi.nlm.nih.gov/15114531/); convergent African variants — [Tishkoff 2007, PMID 17159977](https://pubmed.ncbi.nlm.nih.gov/17159977/); ancient-DNA timing — [Mathieson 2015, PMID 26595274](https://pubmed.ncbi.nlm.nih.gov/26595274/); review — [Ségurel 2017, PMID 28426286](https://pubmed.ncbi.nlm.nih.gov/28426286/). The causal SNP lies in an intron of the neighbouring gene MCM6 (c.1917+326C>T, API-verified), ~14 kb upstream of LCT. *Caveats:* persistence is the derived state; non-persistence ("lactose intolerance") is the ancestral mammalian norm, not a disorder; different variants (−13910*T in Europe; −14010*C etc. in East Africa) = convergent evolution; ClinVar's name for the same SNP is "c.-13907C>T" (naming differs from the literature's "−13910").
- **FOXP2.** KE family — [Lai 2001, PMID 11586359](https://pubmed.ncbi.nlm.nih.gov/11586359/); two human-lineage amino-acid changes and inferred sweep — [Enard 2002, PMID 12192408](https://pubmed.ncbi.nlm.nih.gov/12192408/); revision — Atkinson 2018 abstract: "We do not find evidence of recent positive or balancing selection at FOXP2. Instead, the original signal appears to have been due to sample composition… a substantial revision to the adaptive history of FOXP2" — [Atkinson 2018, PMID 30078708](https://pubmed.ncbi.nlm.nih.gov/30078708/); the abstract also notes the two substitutions are present in archaic hominins. *Caveat:* not "the language gene"; use only as a "science self-corrects" example.
- **EPAS1** — [Yi 2010, PMID 20595611](https://pubmed.ncbi.nlm.nih.gov/20595611/); Denisovan-like haplotype — [Huerta-Sánchez 2014, PMID 25043035](https://pubmed.ncbi.nlm.nih.gov/25043035/). *Caveat:* signal is a non-coding haplotype, not a codon change — unsuited to the codon sandbox; good for the archaic-introgression story. Archaic context — [Green 2010, PMID 20448178](https://pubmed.ncbi.nlm.nih.gov/20448178/), [Krings 1997, PMID 9230299](https://pubmed.ncbi.nlm.nih.gov/9230299/).

*Pigmentation*
- **SLC24A5** — title: "SLC24A5, a putative cation exchanger, affects pigmentation in zebrafish and humans" — [Lamason 2005, PMID 16357253](https://pubmed.ncbi.nlm.nih.gov/16357253/). Zebrafish *golden* ortholog Q49SH1 verified.
- **HERC2/OCA2 eye colour** — [Sturm 2008, PMID 18252222](https://pubmed.ncbi.nlm.nih.gov/18252222/) (title: "A single SNP in an evolutionary conserved region within intron 86 of the HERC2 gene determines human blue-brown eye color"); mechanism (chromatin loop to the OCA2 promoter) — [Visser 2012, PMID 22234890](https://pubmed.ncbi.nlm.nih.gov/22234890/); prediction is probabilistic and multi-SNP — [Walsh 2012 IrisPlex, PMID 21813346](https://pubmed.ncbi.nlm.nih.gov/21813346/).
- **MC1R** — [Valverde 1995, PMID 7581459](https://pubmed.ncbi.nlm.nih.gov/7581459/); review — [Rees 2003, PMID 14616056](https://pubmed.ncbi.nlm.nih.gov/14616056/); animal parallels — [Nachman 2003 pocket mice, PMID 12704245](https://pubmed.ncbi.nlm.nih.gov/12704245/), [Hoekstra 2006 beach mice, PMID 16825572](https://pubmed.ncbi.nlm.nih.gov/16825572/).
- **Polygenic architecture and diversity within Africa** — [Sulem 2007, PMID 17952075](https://pubmed.ncbi.nlm.nih.gov/17952075/); [Crawford 2017, PMID 29025994](https://pubmed.ncbi.nlm.nih.gov/29025994/) ("Loci associated with skin pigmentation identified in African populations").
- *Pigmentation caveats:* (i) eye colour is NOT a single-gene Mendelian trait — despite the Sturm title's word "determines", rs12913832 is the strongest single predictor, and two blue-eyed parents can have a brown-eyed child (latter statement UNVERIFIED this session); (ii) the causal SNP is in a HERC2 intron but acts on OCA2 — "nearest gene ≠ target gene"; (iii) MC1R "red-hair" alleles are common and benign with variable expressivity; ClinVar shows "conflicting classifications" for R151C; (iv) skin pigmentation is polygenic, a continuous trait, and both light and dark alleles are old and vary within Africa — never map to racial categories; (v) for SLC24A5 the reference genome carries the derived Thr111 allele.
- **Drosophila white / yellow / ebony.** First sex-linked mutant — [Morgan 1910, PMID 17759620](https://pubmed.ncbi.nlm.nih.gov/17759620/); regulatory evolution of pigmentation — [Wittkopp 2002 (yellow), PMID 12372246](https://pubmed.ncbi.nlm.nih.gov/12372246/), [Rebeiz 2009 (ebony enhancer), PMID 20019281](https://pubmed.ncbi.nlm.nih.gov/20019281/). *Caveat:* white encodes an ABC transporter subunit that imports pigment precursors (UniProt P10090) — it is not "the gene for red pigment"; the classic w¹ allele is a deletion (UNVERIFIED), so it is not a point-mutation exemplar.
- **Arabidopsis flavonoid/anthocyanin (transparent testa) pathway** — [Shirley 1995, PMID 8528278](https://pubmed.ncbi.nlm.nih.gov/8528278/). TT4 (CHS, single-copy, first committed step) is the cleanest single gene; TT8/TTG1/PAP1 form the regulatory MBW complex (regulation story). *Caveat:* plant "pigmentation" here = seed-coat proanthocyanidins/anthocyanins, unrelated biochemically to animal melanin — a useful "same word, different pathway" point.
- **Yeast ADE2** (YOR128C): loss-of-function gives red colonies on low-adenine medium — a visible microbial pigment phenotype (story UNVERIFIED this session; identifiers verified).

*Gene regulation*
- **lac operon** — [Jacob & Monod 1961, PMID 13718526](https://pubmed.ncbi.nlm.nih.gov/13718526/). lacI-lacZ-lacY-lacA are contiguous on the minus strand at 361.2–367.5 kb (API-verified), so the whole regulon fits one browser view; structures exist for every part (LacI 1LBG/1EFA, β-gal 1DP0, LacY 1PV7, CAP 1CGP). *Caveats:* the inducer in vivo is allolactose (made by β-galactosidase itself), IPTG is a lab analogue; regulation is dual (LacI repression + CAP-cAMP activation) and three operators (O1–O3) with DNA looping, not one (UNVERIFIED this session); lacI has its own promoter and is not part of the operon. trpR (b4393) is located far from the trp operon (trpE b1264) — repressors need not be adjacent.
- **eve stripe 2 enhancer** — Small, Blair & Levine 1992 (PMID candidates 1327756 / 1322296 — title not confirmed this session; UNVERIFIED) and bicoid gradient — [Driever & Nüsslein-Volhard 1988, PMID 3383245](https://pubmed.ncbi.nlm.nih.gov/3383245/). eve gene body is only ~1.5 kb (2R:9,979,319-9,980,795); the lesson is in the flanking non-coding DNA.
- **Arabidopsis FLC/FRI/FT** — [Michaels & Amasino 1999, PMID 10330478](https://pubmed.ncbi.nlm.nih.gov/10330478/); [Johanson 2000, PMID 11030654](https://pubmed.ncbi.nlm.nih.gov/11030654/) ("FRIGIDA, a major determinant of natural variation in Arabidopsis flowering time"). *Caveat critical for a Col-0 reference:* the Col-0 FRI allele is a naturally occurring loss-of-function (deletion) allele, which is why Col-0 flowers early without vernalisation (from Johanson 2000; detail not re-read) — consistent with UniProt holding two FRI entries of different length (P0DH90, 609 aa; Q67Z93, 314 aa). FLC's regulation is epigenetic (cold-induced silencing), which sequence alone cannot show.
- **ABC model (AG, AP1, AP3, PI)** — [Coen & Meyerowitz 1991, PMID 1715520](https://pubmed.ncbi.nlm.nih.gov/1715520/); [Yanofsky 1990, PMID 1973265](https://pubmed.ncbi.nlm.nih.gov/1973265/). *Caveat:* plant MADS-box homeotic genes are functionally analogous to animal Hox genes but not homologous — different protein families.

*Antibiotic resistance (textbook level)*
- **rpoB (rifampicin)** — [Jin & Gross 1988, PMID 3050121](https://pubmed.ncbi.nlm.nih.gov/3050121/); [Garibyan 2003, PMID 12713816](https://pubmed.ncbi.nlm.nih.gov/12713816/) (title: "Use of the rpoB gene to determine the specificity of base substitution mutations on the Escherichia coli chromosome"). Single missense changes clustered in a short region confer resistance. **gyrA (quinolones)** — [Yoshida 1990, PMID 2168148](https://pubmed.ncbi.nlm.nih.gov/2168148/) (the "quinolone resistance-determining region"; S83L is the classic change — specific residue UNVERIFIED this session). **rpsL (streptomycin)** — identifiers verified; classic K43/K88 changes UNVERIFIED. **bla TEM-1** — [Sutcliffe 1978, PMID 358200](https://pubmed.ncbi.nlm.nih.gov/358200/); [Ambler 1980, PMID 6109327](https://pubmed.ncbi.nlm.nih.gov/6109327/); [Jelsch 1993 structure, PMID 8356032](https://pubmed.ncbi.nlm.nih.gov/8356032/); natural evolution review — [Salverda 2010, PMID 20412308](https://pubmed.ncbi.nlm.nih.gov/20412308/). **acrB** efflux pump (b0462; 1IWG). Fitness cost/compensation — [Andersson & Hughes 2010, PMID 20208551](https://pubmed.ncbi.nlm.nih.gov/20208551/). Experimental evolution context — [Tenaillon 2016, PMID 27479321](https://pubmed.ncbi.nlm.nih.gov/27479321/), [Blount 2008, PMID 18524956](https://pubmed.ncbi.nlm.nih.gov/18524956/). *Caveats:* mutations arise randomly and are selected by the drug — antibiotics do not "cause" the right mutation; bacteria become resistant, not people; residue numbering differs between species (E. coli RpoB S531 ≈ *M. tuberculosis* S450) and between precursor/Ambler numbering for TEM.

*Bioluminescence / fluorescence*
- **GFP** — [Shimomura 1962, PMID 13911999](https://pubmed.ncbi.nlm.nih.gov/13911999/); [Prasher 1992, PMID 1347277](https://pubmed.ncbi.nlm.nih.gov/1347277/); [Chalfie 1994, PMID 8303295](https://pubmed.ncbi.nlm.nih.gov/8303295/); [Ormö 1996 structure, PMID 8703075](https://pubmed.ncbi.nlm.nih.gov/8703075/); [Tsien 1998 review, PMID 9759496](https://pubmed.ncbi.nlm.nih.gov/9759496/). *Caveats:* GFP is **fluorescent**, not bioluminescent (in the jellyfish, aequorin makes the light); the chromophore forms autocatalytically from Ser65-Tyr66-Gly67 and needs O2; lab "EGFP" differs from wild-type M62653 (S65T, F64L, codon-optimised) so sequences found online will not match the reference. Single mutations with famous outcomes (Y66H → blue; S65T → brighter) are a well-documented sandbox (specific mutations from Tsien 1998; not re-read).
- **lux operon / quorum sensing** — [Engebrecht 1983, PMID 6831560](https://pubmed.ncbi.nlm.nih.gov/6831560/); [Fuqua 1994, PMID 8288518](https://pubmed.ncbi.nlm.nih.gov/8288518/) (coined "quorum sensing"). luxR + luxICDABEG in one 8.65-kb record (AF170104.1). **Firefly luciferase** P08659 is unrelated in sequence to bacterial LuxAB — bioluminescence evolved independently many times (a convergent-evolution point; count UNVERIFIED).

*Photosynthesis / endosymbiosis*
- **rbcL / RBCS** — endosymbiotic gene transfer review — [Timmis 2004, PMID 14735123](https://pubmed.ncbi.nlm.nih.gov/14735123/); cyanobacterial ancestry of nuclear genes — [Martin 2002, PMID 12218172](https://pubmed.ncbi.nlm.nih.gov/12218172/). rbcL is in the chloroplast genome (ATCG00490); the small subunit is a nuclear four-gene family (RBCS1A on chr1; RBCS1B/2B/3B tandem on chr5 within ~8.3 kb, API-verified) — one enzyme, two genomes, plus a tandem-duplication example; Arabidopsis RuBisCO structure 5IU0 contains rbcL + RBCS1B. psbA (D1; ATCG00020) vs *Synechocystis* psbA2 P16033 for the cyanobacterial-origin comparison.
- **Mitochondria** — [Andersson 1998, PMID 9823893](https://pubmed.ncbi.nlm.nih.gov/9823893/); [Lang 1997, PMID 9168110](https://pubmed.ncbi.nlm.nih.gov/9168110/); [Gray 2012, PMID 22952398](https://pubmed.ncbi.nlm.nih.gov/22952398/); [Roger 2017, PMID 29112874](https://pubmed.ncbi.nlm.nih.gov/29112874/); NUMTs — [Hazkani-Covo 2010, PMID 20168995](https://pubmed.ncbi.nlm.nih.gov/20168995/); DNA barcoding with COI — [Hebert 2003, PMID 12614582](https://pubmed.ncbi.nlm.nih.gov/12614582/). COX1 is present in the mtDNA of all four eukaryotes in the MVP (human MT-CO1; yeast Q0045, 12.9 kb with introns; fly mt:CoI; Arabidopsis ATMG01360) — API-verified — and the mito genomes span 16.6 kb (human) → 19.5 kb (fly) → 85.8 kb (yeast) → 367.8 kb (Arabidopsis). *Caveats:* the translator must switch genetic code per genome (vertebrate mito table 2: UGA=Trp, AUA=Met, AGA/AGG=stop; yeast mito table 3; invertebrate mito table 5; plant mito/plastid use the standard table 1/11 but with RNA editing) — table numbers UNVERIFIED this session; *Rickettsia* is a relative within Alphaproteobacteria, not the ancestor, and the exact sister group is unresolved; yeast COX1 has introns; plant organelle transcripts are C→U edited so DNA≠mRNA.
- **Cytochrome c (CYCS / CYC1 / Cyt-c-p)** — [Fitch & Margoliash 1967, PMID 5334057](https://pubmed.ncbi.nlm.nih.gov/5334057/). ~105-aa nuclear-encoded protein present in all four eukaryotes (human P99999 105 aa; yeast P00044 109 aa; fly P84029 108 aa). *Caveats:* absent from E. coli as a direct ortholog; human and chimp cytochrome c are identical (UNVERIFIED this session) — a zero-difference result students must interpret correctly; molecular clocks are protein-specific.

*Conserved machinery*
- **CDK1 / CDC28 / cdc2** — title: "Complementation used to clone a human homologue of the fission yeast cell cycle control gene cdc2" — [Lee & Nurse 1987, PMID 3553962](https://pubmed.ncbi.nlm.nih.gov/3553962/); large-scale confirmation — [Kachroo 2015, PMID 25999509](https://pubmed.ncbi.nlm.nih.gov/25999509/) ("Systematic humanization of yeast genes reveals conserved functions…"). All are ~297–298 aa (API-verified). *Caveat:* Lee & Nurse rescued **fission** yeast (*S. pombe* cdc2, P04551), not the MVP's budding yeast; CDC28 (YBR160W) is the *S. cerevisiae* ortholog — say "yeast" carefully.
- **PAX6 / eyeless** — [Quiring 1994, PMID 7914031](https://pubmed.ncbi.nlm.nih.gov/7914031/); [Halder 1995, PMID 7892602](https://pubmed.ncbi.nlm.nih.gov/7892602/). *Caveats:* ectopic expression induces **fly** eyes (mouse Pax6 in flies makes fly compound eyes, not mouse eyes); Drosophila has two Pax6 genes (ey and toy, both on chr 4, API-verified); "master control gene" is an oversimplification — it sits in a network; eye structures themselves evolved multiple times on a shared genetic toolkit.
- **Hox (Antp, Ubx; HOXA–D)** — [Lewis 1978, PMID 103000](https://pubmed.ncbi.nlm.nih.gov/103000/); [McGinnis 1990, PMID 1979526](https://pubmed.ncbi.nlm.nih.gov/1979526/). Antp spans ~103 kb and Ubx ~78 kb (API-verified) for homeodomains of 60 aa — good "genes are mostly not coding" example. *Caveat:* the fly Hox cluster is split (ANT-C / BX-C); humans have four clusters from two rounds of whole-genome duplication.
- **Histones H3/H4** — [Luger 1997, PMID 9305837](https://pubmed.ncbi.nlm.nih.gov/9305837/). H3 is 136 aa and H4 103 aa in human, yeast, fly and Arabidopsis alike (API-verified lengths). *Caveat:* the classic nucleosome structures 1AOI/1KX5 use *Xenopus* histones (not cross-referenced to human P68431); use 2CV5 for human. Bacteria lack histones; use for eukaryote-only comparisons.
- **Universal genes for all five organisms** (identifiers verified): 16S/18S rRNA (E. coli rrsA; human mt 12S MT-RNR1), EF-Tu/EF-1α (tufA P0CE47; TEF1 P02994; EEF1A1 P68104), ATP synthase β (atpD P0ABB4; ATP5F1B P06576), RNA polymerase β (rpoB). Tubulin/FtsZ and actin are eukaryote-vs-bacterial distant homolog pairs (structural homology, low sequence identity — UNVERIFIED figures).
- **Ubiquitin** (UBB/UBC/UBI4): polyubiquitin genes encode tandem repeats; 1UBQ maps to UBC (P0CG48).
- **TP53, INS:** verified identifiers. INS (110-aa preproinsulin → A/B chains) is a compact DNA→RNA→protein→processing example with a biotech tie-in (recombinant insulin in E. coli/yeast; UNVERIFIED this session). TP53 has no yeast/plant ortholog — not a "universal" gene.

*Gene duplication and divergence*
- **Opsins** — [Nathans 1986, PMID 2937147](https://pubmed.ncbi.nlm.nih.gov/2937147/); [Deeb 2005, PMID 15811001](https://pubmed.ncbi.nlm.nih.gov/15811001/); [Jacobs & Nathans 2009, PMID 19363921](https://pubmed.ncbi.nlm.nih.gov/19363921/). OPN1LW and OPN1MW are both 364 aa and sit ~38 kb apart head-to-tail on Xq28 (X:154,144,243 and X:154,182,596, API-verified); OPN1SW is on chr7, RHO on chr3. *Caveats:* red-green colour-vision deficiency mostly arises from unequal recombination/hybrid genes, not point mutations; OPN1MW copy number varies between people and the reference shows one arrangement; say "colour vision deficiency", not "colour blind".
- **AMY1 copy number** — [Perry 2007, PMID 17828263](https://pubmed.ncbi.nlm.nih.gov/17828263/); later work complicates the story — [Usher 2015, PMID 26098870](https://pubmed.ncbi.nlm.nih.gov/26098870/), [Inchley 2016, PMID 27853181](https://pubmed.ncbi.nlm.nih.gov/27853181/), [Bolognini 2024, PMID 39232174](https://pubmed.ncbi.nlm.nih.gov/39232174/), [Yilmaz 2024, PMID 39418342](https://pubmed.ncbi.nlm.nih.gov/39418342/) ("ancient duplications seeding modern-day variation"). *Caveat:* the "agriculture drove AMY1 duplication" narrative has been substantially revised (2024 titles indicate duplications predate farming); a linear reference shows a fixed copy number; UniProt accession changed to P0DUB6.
- **Yeast whole-genome duplication** — [Wolfe & Shields 1997, PMID 9192896](https://pubmed.ncbi.nlm.nih.gov/9192896/); [Kellis 2004, PMID 15004568](https://pubmed.ncbi.nlm.nih.gov/15004568/); browser — [Byrne & Wolfe 2005, PMID 16169922](https://pubmed.ncbi.nlm.nih.gov/16169922/). **GAL1/GAL3** — [Hittinger & Carroll 2007, PMID 17928853](https://pubmed.ncbi.nlm.nih.gov/17928853/) ("Gene duplication and the adaptive evolution of a classic genetic switch"): enzyme (GAL1, 528 aa) vs regulator (GAL3, 520 aa) subfunctionalised paralogs; also a second regulation classic (GAL4, 1D66).
- **Lysozyme / α-lactalbumin** (LYZ 148 aa, LALBA 142 aa, both chr12; 1LZ1, 1A4V): same fold, new function (lactose synthesis). Story citation not verified this session.

*Pseudogenes*
- **GULOP** — [Nishikimi 1994, PMID 8175804](https://pubmed.ncbi.nlm.nih.gov/8175804/); [Ohta & Nishikimi 1999, PMID 10572964](https://pubmed.ncbi.nlm.nih.gov/10572964/); [Drouin 2011, PMID 22294879](https://pubmed.ncbi.nlm.nih.gov/22294879/). Ensembl biotype "unitary_pseudogene" (API-verified); functional orthologs mouse P58710 / rat P10867 (440 aa). *Caveats:* loss is shared by haplorhine primates, and independently in guinea pigs, some bats and birds (independent losses differ in their lesions); present as "evidence consistent with common ancestry" plus diet relaxed constraint.
- **CMAHP** — [Chou 1998, PMID 9751737](https://pubmed.ncbi.nlm.nih.gov/9751737/) ("A mutation in human CMP-sialic acid hydroxylase occurred after the Homo-Pan divergence"): human-specific exon deletion. **Uricase (UOX)** — [Kratzer 2014, PMID 24550457](https://pubmed.ncbi.nlm.nih.gov/24550457/); Ensembl lists human UOX as transcribed_unitary_pseudogene ENSG00000240520 (1:84,365,428-84,397,831). **Olfactory receptors** — [Gilad 2004, PMID 14737185](https://pubmed.ncbi.nlm.nih.gov/14737185/), [Nei 2008, PMID 19002141](https://pubmed.ncbi.nlm.nih.gov/19002141/). Unitary pseudogene catalogue — [Zhang 2010, PMID 20210993](https://pubmed.ncbi.nlm.nih.gov/20210993/).
- **MYH16 — drop.** Stedman's inactivation hypothesis — [Stedman 2004, PMID 15042088](https://pubmed.ncbi.nlm.nih.gov/15042088/) — but as of MANE v1.5 / Ensembl 116 MYH16 is annotated **protein_coding** with MANE Select NM_001431356.1 = ENST00000716970.3 (GeneID 84176, ENSG00000293560) (API-verified). The database status now contradicts the textbook "pseudogene" label, so it would confuse students.
- *General caveat:* "pseudogene" ≠ "junk"; many are transcribed (HBBP1 and CMAHP are annotated "transcribed" pseudogenes in Ensembl, API-verified).

*Endogenous retroviruses / mobile elements*
- **Syncytin-1 (ERVW-1)** — [Mi 2000, PMID 10693809](https://pubmed.ncbi.nlm.nih.gov/10693809/) ("Syncytin is a captive retroviral envelope protein involved in human placental morphogenesis"); **syncytin-2 (ERVFRD-1)** — [Blaise 2003, PMID 14557543](https://pubmed.ncbi.nlm.nih.gov/14557543/); reviews — [Dupressoir 2012, PMID 22695103](https://pubmed.ncbi.nlm.nih.gov/22695103/), [Lavialle 2013, PMID 23938756](https://pubmed.ncbi.nlm.nih.gov/23938756/); ongoing endogenisation — [Tarlinton 2006 (koala), PMID 16823453](https://pubmed.ncbi.nlm.nih.gov/16823453/). Both syncytins are 538 aa, have MANE Select transcripts and PDB fragments (API-verified). *Caveats:* different mammal lineages captured **different, unrelated** env genes for placentation (convergent domestication) — do not say "the placenta came from one virus"; ERVs are ~8% of the human genome (figure UNVERIFIED this session) but almost all are inactive fragments.

### Inferences
- Coverage check per organism: human is over-supplied; E. coli has lac + resistance + universal genes; yeast has CDC28, CYC1, GAL1/GAL3 (WGD), ADE2, COX1; fly has w/y/e, ey, Antp/Ubx, eve/bcd; Arabidopsis has rbcL/RBCS/psbA, TT4 pathway, FLC/FRI/FT, AG. Each organism therefore supports at least four experiment themes.
- Best "five-organism" genes for the homolog comparison experiment: EF-Tu/EF-1α, ATP synthase β, rRNA small subunit, RNA polymerase β (all five incl. E. coli); cytochrome c, histone H3/H4, actin, CDK1, COX1 (four eukaryotes + bacterial outgroup for COX1 via *Rickettsia*).
- Structure display policy: prefer an experimental PDB entry that is cross-referenced from the organism's own UniProt accession (so residue numbering matches); otherwise AlphaFold DB (CC BY 4.0, UNVERIFIED licence) — note HERC2 and HTT have no AlphaFold DB model and LCT/OCA2/SLC24A5/TAS2R38/ABCC11/white/yellow/FLC have no PDB.
- Numbering policy: store HGVS (MANE) numbering as canonical and attach the legacy alias (E6V, ΔF508, E487K, C112R, 5382insC, −13910) as a display synonym; students will meet both.
- Biosafety/dual-use assessment (my judgement): rpoB/gyrA/rpsL point mutations, TEM-1 on pBR322 and AcrB are in every microbiology textbook and in a BSL-1 K-12 strain; presenting them descriptively is low-risk. Keep the sandbox descriptive (what known textbook mutations do) rather than generative/predictive (do not offer "design a variant that resists drug X", do not include extended-spectrum/carbapenemase engineering pathways, pathogen-specific resistance determinants, or toxin/virulence genes). SARS-CoV-2 adds little and is better left out of the mutation sandbox.

### Gaps
- UNVERIFIED items flagged inline (specific resistance residues for gyrA/rpsL, mitochondrial codon-table details, GFP colour mutants, w¹ lesion, human/chimp cytochrome c identity, ERV genome fraction, CFTR variant count, lac operator details) come from background knowledge and need a source before publication.
- SGD IDs (SGD:S0000…), TAIR locus-page IDs, FlyBase CG annotation symbols, NCBI Gene IDs for non-human eukaryote genes, and HGNC IDs for pseudogenes/MT genes were not retrieved.
- ClinVar IDs not retrieved for: CFTR G551D, BRCA1 c.68_69del, TP53 R273H, HbC confirmed only by title (VCV000015126), TAS2R38 SNPs, SLC24A5. rs8176719 (ABO) returned no ClinVar record via rs search.
- Human UOX: NCBI Gene symbol search returned two IDs (391051 and 7377); which is current was not resolved.
- Small/Levine 1992 eve-stripe-2 paper and Allison 1954 malaria paper: PMIDs not confirmed (candidates 1327756/1322296 and 13208024/13187561/13115700).
- No primary citation verified this session for: lysozyme/α-lactalbumin divergence, ADE2 red-colony phenotype, recombinant insulin history, Neanderthal-introgressed pigmentation/immune variants, olfactory-receptor counts, HTT repeat thresholds.
- AlphaFold DB entries were confirmed only via UniProt cross-references, not by calling the AlphaFold API; model version numbers not checked.
- CAB1/LHCB1.3 (AT1G29930) UniProt accession not resolved; P0CJ48 is LHCB1.1.

## 4. Sandbox suitability: where sequence → consequence is deterministic vs where outcome is not predictable from sequence

### Takeaway
Separate two layers in the UI: the codon-level consequence (always deterministic and computable) and the organism-level outcome (documented only for specific, curated variants). HBB, CFTR, ABO, ACTN3, ALDH2, ABCC11, GFP, rpoB and TT4 are the strongest "deterministic and well-documented" set; HERC2/OCA2, LCT/MCM6, MC1R, TAS2R38, FOXP2, EPAS1, FLC, APOE and BRCA1 are the strongest "sequence alone does not tell you" set.

### Cited Findings
- Deterministic consequence classes confirmed by Ensembl VEP on MANE transcripts: missense (HBB c.20A>T p.Glu7Val), stop-gained (HBB c.118C>T p.Gln40Ter; CFTR c.1624G>T p.Gly542Ter; ACTN3 c.1729C>T p.Arg577Ter), in-frame deletion (CFTR c.1521_1523del p.Phe508del), frameshift deletion (CCR5 c.554_585del p.Ser185IlefsTer32), frameshift duplication (HEXA c.1274_1277dup p.Tyr427IlefsTer5), intronic/regulatory (MCM6 c.1917+326C>T; HERC2 c.13272+874T>C) — [Ensembl VEP REST](https://rest.ensembl.org/documentation/info/vep_id_post)
- VEP also reports alternative alleles at the same position, giving ready-made "what if a different base?" comparisons: rs334 position → p.Glu7Val / p.Glu7Gly / p.Glu7Ala; adjacent rs33930165 → p.Glu7Lys (HbC) / p.Glu7Gln / p.Glu7Ter; rs1815739 → p.Arg577Ter or synonymous p.Arg577= ; rs8176746 → p.Leu266Met or synonymous p.Leu266= — [Ensembl VEP REST](https://rest.ensembl.org/documentation/info/vep_id_post)
- Same variant class, opposite clinical meaning: ACTN3 nonsense is ClinVar "Benign" — [VCV000018312](https://www.ncbi.nlm.nih.gov/clinvar/variation/18312/); CFTR nonsense G542X is "Pathogenic" — [VCV000007115](https://www.ncbi.nlm.nih.gov/clinvar/variation/7115/); CCR5 frameshift is "Benign" — [VCV000008184](https://www.ncbi.nlm.nih.gov/clinvar/variation/8184/); HEXA frameshift is "Pathogenic" — [VCV000003889](https://www.ncbi.nlm.nih.gov/clinvar/variation/3889/)
- Non-coding variants with documented phenotype associations are classified only as "association" in ClinVar: LCT enhancer — [VCV000007685](https://www.ncbi.nlm.nih.gov/clinvar/variation/7685/); HERC2 — [VCV000004745](https://www.ncbi.nlm.nih.gov/clinvar/variation/4745/)
- Context-dependent or conflicting classifications: MC1R R151C "Conflicting classifications of pathogenicity" — [VCV000014312](https://www.ncbi.nlm.nih.gov/clinvar/variation/14312/); APOE ε4 "Conflicting classifications; other; risk factor" — [VCV000017864](https://www.ncbi.nlm.nih.gov/clinvar/variation/17864/); ALDH2 rs671 "drug response" — [VCV000018390](https://www.ncbi.nlm.nih.gov/clinvar/variation/18390/)
- Eye-colour prediction requires multiple SNPs and yields probabilities, not certainties — [Walsh 2012, PMID 21813346](https://pubmed.ncbi.nlm.nih.gov/21813346/); the HERC2 SNP acts by modulating a chromatin loop to OCA2 — [Visser 2012, PMID 22234890](https://pubmed.ncbi.nlm.nih.gov/22234890/)
- PTC tasting is a quantitative trait locus — [Kim 2003, PMID 12595690](https://pubmed.ncbi.nlm.nih.gov/12595690/)
- FOXP2: sequence-based selection inference was overturned on re-analysis — [Atkinson 2018, PMID 30078708](https://pubmed.ncbi.nlm.nih.gov/30078708/)
- rpoB is an established experimental system in which defined single base substitutions give a selectable phenotype — [Garibyan 2003, PMID 12713816](https://pubmed.ncbi.nlm.nih.gov/12713816/)

### Inferences
- **Tier A — deterministic codon change + well-documented real-world outcome (use in the "change a nucleotide" sandbox):** HBB (missense/nonsense at codons 7 and 40; short 147-aa protein, 3 exons, abundant structures incl. HbS fibre 2HBS); CFTR (in-frame deletion vs nonsense vs missense); ABO (frameshift; benign); ACTN3 (benign nonsense); ALDH2 (missense, dominant-negative); ABCC11 (missense, visible benign trait); CCR5 (large frameshift deletion); SLC24A5 (single missense with large effect on a polygenic trait — bridge to Tier B); GFP (chromophore residues 65–67; single-copy, 238 aa, non-human, no sensitivity); rpoB/gyrA (resistance hotspots); TEM-1 (catalytic Ser70 — residue UNVERIFIED); TT4/CHS and Drosophila *white* (loss of function → visible colour change; real mutant alleles to be sourced); INS (processing).
- **Tier B — demonstrates that outcome is NOT predictable from sequence alone:** HERC2/OCA2 (regulatory, distal, probabilistic); LCT/MCM6 (regulatory in a neighbouring gene; convergent alleles; phenotype depends on diet/microbiome/culture); MC1R (variable expressivity, many alleles, conflicting classifications); skin-pigmentation set SLC24A5/SLC45A2/OCA2/TYR (polygenic, continuous); TAS2R38 (haplotypes, QTL); APOE and BRCA1 (risk, incomplete penetrance — teacher-mediated only); FOXP2 and EPAS1 (non-coding/selection inference); FLC (epigenetic state and environment); eve stripe 2 and lac operon (logic lives in non-coding DNA and protein–DNA binding, not codons); AMY1 and OPN1LW/MW (copy number/structural variation invisible in a single linear reference); TTG1/TT8/PAP1 (regulators: one mutation, many downstream effects).
- Explicit "prediction boundary" messaging: the tool can truthfully compute codon → amino acid → (stop/frameshift) and can *look up* curated outcomes; it must not imply it can predict phenotype for arbitrary edits. For un-curated edits show "consequence known; effect on the organism unknown — this is what researchers test experimentally".
- Synonymous changes should be labelled "usually no effect on the protein" rather than "silent/no effect" (splicing/codon-usage exceptions exist; no source verified here).
- Good paired contrasts for lessons: CFTR F508del (3 bp, in-frame) vs ABO 261delG (1 bp, frameshift); ACTN3 R577X (benign nonsense) vs HBB Q40X/CFTR G542X (pathogenic nonsense); HBB E7V vs E7K (same codon, different disease) vs E7 synonymous.

### Gaps
- Curated real mutant alleles (with sequence-level definitions) for non-human sandbox genes were not collected: Drosophila *w*, *y*, *e* classical alleles; Arabidopsis *tt4* alleles; yeast *ade2*, *cdc28-ts* alleles; lacI/lacZ classical mutants; specific TEM-1 and GFP residue changes. FlyBase, TAIR and SGD allele pages should be mined.
- No quantitative penetrance/effect-size figures were verified for Tier B genes.

## 5. Framing for sensitive human examples (determinism, essentialism, race/ancestry, language)

### Takeaway
The best-evidenced guidance is BSCS's "humane genomics" research (Donovan et al.): Mendelian-only, single-gene, between-group framings can increase genetic-essentialist and racial-bias beliefs, whereas teaching multifactorial inheritance and the structure of human variation reduces them. ASHG and NHGRI statements supply the supporting rules: no biologically distinct races, race/ethnicity are not proxies for genetic ancestry, and genetics is not the main driver of human outcomes.

### Cited Findings
- Donovan BM, Weindling M, Amemiya J, et al. "Humane genomics education can reduce racism." Science 383(6685):818-822, 23 Feb 2024, doi:10.1126/science.adi7895; summary line: "Moving instruction 'beyond Mendel' can counter inaccurate, essentialist views." Authors are at BSCS Science Learning. Citation-verified — [PMID 38386735](https://pubmed.ncbi.nlm.nih.gov/38386735/)
- A Donovan-led review states that genetics education as typically taught "does little to prevent the development of genetic essentialism, and it may even exacerbate belief in it", and that a "humane" genetics education designed to expose the flaws in essentialist arguments can reduce such belief (search-result summary of the review; not read in full) — [PMC8756492](https://pmc.ncbi.nlm.nih.gov/articles/PMC8756492)
- BSCS reported that its more complex Humane Genomics instruction did not cause students greater frustration, anxiety or confusion than basic Mendelian genetics (search-result summary; the BSCS news URL returned 404 when fetched) — [BSCS news item](https://bscs.org/news/bscs-paper-published-in-science-humane-genomics-education-can-reduce-racism/)
- Genetic essentialism defined as "the belief that genetic make-up is the source of inherent, immutable, and essential characteristics of individuals"; randomised trials found that learning about group differences "can unintentionally increase belief in genetic essentialism among middle and high school students" (search-result summaries) — [PMC7557306](https://pmc.ncbi.nlm.nih.gov/articles/PMC7557306), [PMC9727614](https://pmc.ncbi.nlm.nih.gov/articles/PMC9727614)
- ASHG: "Genetics demonstrates that humans cannot be divided into biologically distinct subcategories or races, and any efforts to claim the superiority of humans based on any genetic ancestry have no scientific evidence"; ASHG also rejects treating genetics as the main driver of human outcomes, pointing to education, environment, wealth and healthcare access (search-result summary of ASHG statements) — [ASHG statement](https://ashg.org/?p=1051), [ASHG "good genes" statement](https://ashg.org/?p=12538)
- ASHG's K-12 policy says genetics education should cover patterns of inheritance, gene expression, genetic variation, evolution and ethical, legal and social issues; ASHG produced an educator webinar on cultural awareness around race, ancestry and genetics; ASHG uses geographic-ancestry terms rather than racialised labels while acknowledging those are imperfect — [ASHG classroom resource](https://new.ashg.org/?p=18219), [ASHG race tag](https://ashg.org/tag/race)
- NHGRI: "race and ethnicity are not valid or reliable proxies for genetic ancestry"; genetic ancestry = biological relationships from inheriting DNA from common ancestors; ethnicity is not a biological characteristic; in healthcare race and ethnicity "have been improperly treated as biological or innate characteristics" (search-result summary) — [NHGRI population descriptors](https://www.genome.gov/about-genomics/policy-issues/population-descriptors-in-genomics)
- A 2024 Science commentary discusses the socio-political dimension of human-genetics education (located, not read) — [Reiss/Duncan et al. 2024](https://discovery.ucl.ac.uk/10188367/2/Reiss_Duncan%20et%20al%202024%20Science%20The%20socio-political%20in%20human%20genetics%20education.pdf)
- Data points that support non-essentialist framing: skin-pigmentation loci vary within African populations — [Crawford 2017, PMID 29025994](https://pubmed.ncbi.nlm.nih.gov/29025994/); sickle allele distribution follows malaria geography — [Piel 2010, PMID 21045822](https://pubmed.ncbi.nlm.nih.gov/21045822/); lactase persistence arose independently in Europe and Africa — [Tishkoff 2007, PMID 17159977](https://pubmed.ncbi.nlm.nih.gov/17159977/)

### Inferences
Design rules for the explorer derived from the above (my synthesis, not quoted guidance):
- Lead human-variation content with multifactorial/regulatory examples (eye colour, skin pigmentation, lactase) alongside, not after, single-gene disease examples; never present a human visible trait as a one-gene Mendelian switch.
- Describe allele frequency by geography and selective environment ("common where malaria has been endemic", "common in populations with a long history of dairying"), not by race labels; show within-group variation (e.g. pigmentation diversity within Africa; lactase persistence in East African pastoralists).
- Avoid "normal/mutant/defective/wild-type" for people; use "reference allele / variant allele", "common/less common", and note that the reference genome is not a standard of health or ancestry (ABO, SLC24A5 and TAS2R38 give concrete proof).
- Use person-first, non-pitying language: "people with sickle cell disease", "people with cystic fibrosis", "colour vision deficiency"; distinguish sickle cell *trait* from *disease*; mention treatments (hydroxyurea/gene therapy; CFTR modulators) so that a variant is not presented as destiny.
- Separate "what the DNA change does to the protein" (deterministic) from "what happens in a person" (depends on other genes, environment, care) in every human gene card.
- Do not let students "look themselves up": no personal-genotype input, no trait prediction UI for eye/skin/hair; frame IrisPlex-style prediction as probabilistic and as a forensic-ethics discussion point only.
- Exclude or gate (teacher-mediated, with context) adult-onset/predictive and stigma-prone examples: HTT, BRCA1, APOE, HEXA (historical association with specific communities), ALDH2 "Asian flush" naming, ACTN3 "athlete gene", any behaviour/intelligence loci. FOXP2 only as a self-correction case study.
- For ancient DNA/Neanderthal/Denisovan content, avoid ranking populations by "archaic percentage"; present introgression as shared human history.

### Gaps
- No NHGRI document written specifically for K-12 educators on essentialism/determinism was found; NHGRI evidence here is its population-descriptors explainer.
- No authoritative source on person-first language for sickle cell disease or cystic fibrosis was retrieved (e.g. CDC/NHLBI/patient organisations) — the language recommendations above are my inference.
- The Donovan 2024 Science paper's sample size, design and effect sizes were not retrieved (abstract is one line); the BSCS page 404'd. The specific "Humane Genomics" curriculum concepts should be taken from the paper/BSCS materials directly.
- ASHG URLs returned by search are post-ID links (`?p=`) — quotations are from search summaries, not from pages read in full.
- No UK (e.g. Genomics Education Programme, Royal Society of Biology) or IB-specific framing guidance was searched.

## 6. Mapping gene stories to high-school curricula (NGSS, A-level, IB)

### Takeaway
The journey Organism → Chromosome → Gene → DNA → RNA → Protein → Function → Evolution maps directly onto NGSS HS-LS1-1, HS-LS3-1, HS-LS3-2 and HS-LS4-1; only the NGSS texts were verified from primary sources, while A-level and IB alignment rests on secondary revision sites.

### Cited Findings
- HS-LS1-1: "Construct an explanation based on evidence for how the structure of DNA determines the structure of proteins which carry out the essential functions of life through systems of specialized cells." — [CA NGSS HS-LS1-1](https://www2.cde.ca.gov/cacs/id/web/29115)
- HS-LS3-1: "Ask questions to clarify relationships about the role of DNA and chromosomes in coding the instructions for characteristic traits passed from parents to offspring." — [NGSS HS-LS3-1](https://www.nextgenscience.org/pe/hs-ls3-1-heredity-inheritance-and-variation-traits)
- HS-LS3-2: make and defend a claim based on evidence that inheritable genetic variations may result from new genetic combinations through meiosis, among other sources (paraphrased; source text truncated in search) — [CA NGSS standards](https://www2.cde.ca.gov/cacs/id/web/29130)
- HS-LS4-1: "Communicate scientific information that common ancestry and biological evolution are supported by multiple lines of empirical evidence"; clarification: evidence "could include similarities in DNA sequences, anatomical structures, and order of appearance of structures in embryological development"; DCI LS4.A: "DNA sequences vary among species, but there are many overlaps; … the ongoing branching that produces multiple lines of descent can be inferred by comparing the DNA sequences of different organisms. Such information is also derivable from the similarities and differences in amino acid sequences…" — [NGSS HS-LS4-1](https://www.nextgenscience.org/pe/hs-ls4-1-biological-evolution-unity-and-diversity)
- AQA A-level Biology (7402) treats substitution, deletion and insertion as core gene-mutation types, with deletion/insertion causing frameshifts and substitutions sometimes silent (secondary revision source, not the specification) — [Save My Exams AQA 8.1](https://savemyexams.com/a-level/biology/aqa/17/revision-notes/8-the-control-of-gene-expression-a-level-only/8-1-genetic-mutations-a-level-only/8-1-1-genetic-mutations)
- IB DP Biology (first assessment 2025) topic D1.3 "Mutations and gene editing" uses sickle cell as a standard base-substitution case study (secondary sources) — [ThinkIB D1.3](https://thinkib.net/biology/page/56643/base-substitution-mutation-2025)
- BSCS publishes an NGSS-aligned high-school genetics unit (front matter located, not read) — [BSCS STeLLA genetics](https://bscs.org/stella-highschool/wp-content/uploads/sites/32/2024/11/Genetics_Front-Matter.pdf)

### Inferences
Suggested mapping (my synthesis):
- **HS-LS1-1 (DNA structure → protein structure → function):** HBB, CFTR, ABO, GFP, INS, ALDH2, rpoB — the codon sandbox itself.
- **HS-LS3-1 (DNA/chromosomes code for traits; includes regulatory DNA and "not all DNA codes for protein"):** lac operon, LCT/MCM6, HERC2→OCA2, eve stripe 2, FLC; chromosome views of globin clusters and Hox clusters; GULOP/HBBP1 for non-coding/pseudogene DNA.
- **HS-LS3-2 (sources of heritable variation: recombination, replication errors, environmental mutagens):** point/indel sandbox; opsin unequal crossing-over; AMY1 copy number; rpoB spontaneous mutants; yeast WGD.
- **HS-LS3-3 (variation and distribution of traits in populations; not verified here):** rs334, rs4988235, rs1426654 frequencies.
- **HS-LS4-1 (molecular evidence for common ancestry):** cytochrome c, histones, CDK1 rescue, PAX6/ey, COX1 barcodes, GULOP and shared ERVs, rRNA, mitochondrial vs alphaproteobacterial genes, rbcL/psbA vs cyanobacteria.
- **HS-LS4-2/4-4/4-5 (selection and adaptation; not verified here):** sickle/malaria, lactase persistence, EPAS1, antibiotic resistance, pigmentation in mice.
- A-level/IB extras the tool supports: operon control and transcription factors (lac; AQA/OCR), epigenetics (FLC), genome projects and bioinformatics, phylogeny from sequence data (cytochrome c/COI), antibiotic resistance as natural selection, endosymbiosis evidence (IB A2.2), gene editing (sickle cell CRISPR therapy).

### Gaps
- Official AQA/OCR/Edexcel specification text and the official IB 2025 subject guide were not retrieved; A-level and IB claims rest on secondary revision sites. Whether the lac operon and cytochrome c appear by name in each specification is unconfirmed.
- HS-LS3-2 full text, HS-LS3-3 and HS-LS4-2 to 4-5 texts were not verified.
- No non-Anglophone curricula (e.g. Australian Curriculum/VCE/HSC, which may matter for this project) were checked.

## 7. Proposed balanced shortlist (~20) with justification

### Takeaway
A 21-entry shortlist (several entries are small gene sets) covers all five organisms and all fourteen experiment themes using only verified identifiers, with a reserve bench and an explicit "do not use in MVP" list.

### Cited Findings
The shortlist is a synthesis (see Inferences). The facts it relies on are cited in sections 1–4; key anchors:
- HBB MANE Select NM_000518.5 and rs334 = c.20A>T p.Glu7Val, ClinVar VCV000015333 — [ClinVar 15333](https://www.ncbi.nlm.nih.gov/clinvar/variation/15333/)
- CFTR NM_000492.4, c.1521_1523del p.Phe508del = in-frame deletion, ClinVar VCV000007105 — [ClinVar 7105](https://www.ncbi.nlm.nih.gov/clinvar/variation/7105/)
- lac genes contiguous at NC_000913.3:361,249-367,510 — [NCBI Gene 945006](https://www.ncbi.nlm.nih.gov/gene/945006)
- Lee & Nurse 1987 human CDC2 complementation — [PMID 3553962](https://pubmed.ncbi.nlm.nih.gov/3553962/); Halder 1995 ectopic eyes — [PMID 7892602](https://pubmed.ncbi.nlm.nih.gov/7892602/)
- MYH16 now MANE-Select protein-coding (excluded) — [MANE v1.5](https://ftp.ncbi.nlm.nih.gov/refseq/MANE/MANE_human/current/)
- FOXP2 selective-sweep revision (excluded from core) — [Atkinson 2018, PMID 30078708](https://pubmed.ncbi.nlm.nih.gov/30078708/)

### Inferences

**Recommended shortlist**

| # | Gene / set | Organism(s) | Themes covered | Why it earns a slot |
|---|---|---|---|---|
| 1 | HBB + globin family (HBA1/2, HBG1, HBD, HBE1, HBBP1, MB) | Human (+ chimp, soybean leghaemoglobin as guests) | missense, nonsense, selection, duplication/divergence, pseudogene | Flagship; one locus supports five experiments; curriculum staple (IB/A-level/NGSS) |
| 2 | CFTR | Human | in-frame deletion, nonsense, missense; therapy | Corrects the common "ΔF508 is a frameshift" error; three mechanisms in one gene |
| 3 | ABO | Human | frameshift, missense; benign trait | Familiar, non-stigmatising; plus the "reference genome is type O" lesson |
| 4 | LCT / MCM6 enhancer | Human | regulatory region, recent/convergent evolution | Best-documented human regulatory variant; causal SNP inside a neighbouring gene |
| 5 | Pigmentation set: SLC24A5, MC1R, HERC2→OCA2 | Human (+ zebrafish golden, mouse Mc1r) | pigmentation, polygenic traits, regulatory, homolog comparison | Anti-determinism centrepiece; must ship with §5 framing |
| 6 | OPN1LW / OPN1MW (+ OPN1SW, RHO) | Human | duplication and divergence, X-linkage | Tandem 364-aa paralogs 38 kb apart; visible everyday phenotype |
| 7 | GULOP (+ CMAHP as secondary) | Human vs mouse/rat Gulo | pseudogenes, common ancestry | Clean unitary pseudogene with functional orthologs to align |
| 8 | ERVW-1 (syncytin-1) + ERVFRD-1 | Human | endogenous retroviruses, gene domestication | A viral gene humans now need; has MANE transcripts and structures |
| 9 | MT-CO1 and the mitochondrial genome (MT-CYB, MT-RNR1/2) | Human, yeast, fly, Arabidopsis (+ Rickettsia, Neanderthal, chimp guests) | endosymbiosis, alternate genetic code, barcoding, mutation accumulation | Present in all four eukaryotes; tiny genomes are fully browsable |
| 10 | Cytochrome c: CYCS / CYC1 / Cyt-c-p | Human, yeast, fly (+ Arabidopsis ortholog to be added) | mutation accumulation over time, phylogeny | Historic molecular-clock protein; ~105 aa fits on one screen |
| 11 | CDK1 / CDC28 / Cdk1 | Human, yeast, fly | conserved machinery, cross-species rescue | Nobel-level experiment; ~297 aa in all species |
| 12 | PAX6 / eyeless (+ toy) | Human, fly (+ mouse guest) | conserved development, regulatory genes | Striking and memorable; needs "master gene" caveat |
| 13 | Histone H3 / H4 | Human, yeast, fly, Arabidopsis | extreme conservation, purifying selection | 136/103 aa identical lengths in all four; contrast with fast-evolving genes |
| 14 | lac operon (lacI, lacZ, lacY, lacA + CAP site) | E. coli | gene regulation | Universal curriculum classic; whole regulon in ~6.3 kb |
| 15 | rpoB (+ gyrA, rpsL as secondary) | E. coli (universal gene: homolog comparison in all five) | antibiotic resistance by point mutation; conserved machinery | Doubles as RNA polymerase conservation example |
| 16 | bla TEM-1 on pBR322 (+ AcrB efflux as contrast) | E. coli plasmid | horizontal gene transfer, resistance enzyme | Introduces plasmids; 286-aa enzyme with structure 1BTL |
| 17 | GFP + lux regulon (luxR, luxICDABE) (+ firefly luciferase) | A. victoria, A. fischeri, P. pyralis guests | bioluminescence/fluorescence, quorum-sensing regulation, convergent evolution | High engagement; GFP is a safe, fully deterministic sandbox |
| 18 | rbcL + RBCS family (+ psbA) | Arabidopsis (+ Synechocystis guest) | photosynthesis, endosymbiotic gene transfer, tandem duplication | One enzyme encoded by two genomes |
| 19 | TT4 (chalcone synthase) + regulators TT8 / TTG1 / PAP1 | Arabidopsis | plant pigmentation, enzyme vs regulator mutations | Visible seed/seedling colour phenotype; non-human pigment pathway |
| 20 | FLC / FRI / FT | Arabidopsis | regulation, environment and epigenetics, natural variation | Col-0 reference itself carries a natural FRI loss-of-function allele |
| 21 | white, yellow, ebony + eve stripe 2 / bicoid | Drosophila | pigmentation, classic genetics, enhancer logic | Morgan's first mutant; enhancer modularity |
| (22, optional) | GAL1 / GAL3 (+ GAL4) and ADE2 | Yeast | whole-genome duplication, sub-functionalisation, regulation, pigment | Gives yeast a story of its own beyond conservation |

**Theme coverage check:** point mutations (1, 2, 3, 15, 17) · indels/frameshifts (2, 3; reserve CCR5) · homolog comparison (9–13, 15) · mutation accumulation (9, 10, 13) · regulatory regions (4, 5, 14, 20, 21) · pigmentation (5, 19, 21, 22) · bioluminescence (17) · photosynthesis (18) · antibiotic resistance (15, 16) · endosymbiosis (9, 18) · ERVs (8) · duplication/divergence (1, 6, 18, 22) · pseudogenes (1, 7) · conserved machinery (10–13, 15).

**Organism coverage:** human 1–13; E. coli 14–16 (+15 as universal); yeast 9–11, 13, 22; fly 9–13, 21; Arabidopsis 9, 13, 18–20.

**Reserve bench (verified identifiers, good stories, slightly lower priority):** ACTN3 R577X (benign nonsense), ALDH2 rs671 (dominant-negative missense), ABCC11 (near-Mendelian benign trait), CCR5-Δ32 (large frameshift), TAS2R38 (haplotypes), AMY1 (copy number — story recently revised), Hox Antp/Ubx + HOXA/B clusters, AGAMOUS/ABC model, EF-Tu/EF-1α and ATP synthase β (five-organism universals), INS, EPAS1 (archaic introgression), ubiquitin, actin/tubulin/FtsZ.

**Not recommended for the MVP:** MYH16 (no longer annotated as a pseudogene); FOXP2 as a "language gene" (use only as a revision case study); HTT, BRCA1, APOE, HEXA (predictive/adult-onset or stigma risks; HTT is a repeat expansion, no AlphaFold model); TP53 (cancer complexity; no ortholog in yeast/plants); SARS-CoV-2 in the mutation sandbox; uricase/olfactory-receptor pseudogenes (large families, harder to curate) beyond a mention.

**Implementation notes tied to the shortlist**
- Guest sequences to bundle: M62653.1 (GFP), AF170104.1 (lux), M15077.1 (luciferase), J01749.1 (pBR322), NC_011137.1 / NC_001643.1 (Neanderthal/chimp mtDNA), plus single genes from NC_000963.1 (Rickettsia) and NC_000911.1 (Synechocystis).
- Data build: NCBI RefSeq genomes + MANE v1.5 for human transcripts; Ensembl REST for coordinates of yeast/fly/Arabidopsis; UniProt + PDB/AlphaFold for proteins; ClinVar/dbSNP link-outs for curated human variants.
- Every human variant card needs: HGVS + legacy name, strand note, reference-allele note, ClinVar classification text, and the §5 framing line.

### Gaps
- An Arabidopsis cytochrome c ortholog and Arabidopsis/fly/yeast CDK and Hox/MADS comparators were not all ID-verified (Arabidopsis CYTC and CDKA;1 not looked up).
- The shortlist has not been tested against real classroom time budgets or teacher input; priority order is my judgement.
- Curated allele lists for entries 19–22 (non-human visible-phenotype mutants) still need to be sourced from TAIR, FlyBase and SGD (see §4 Gaps).
- All items marked UNVERIFIED in §3 must be sourced before the corresponding gene card is written.
