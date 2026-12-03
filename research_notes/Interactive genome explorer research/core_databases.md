# Core scientific databases: suitability for a static-first, open educational "Google Earth for DNA" platform

State as of 2 December 2026. All "observed" header results are from `curl` probes run on 2026-12-02 with a generic user agent and `Origin: https://example.org` (no credentials, no API keys). "ACAO" = `Access-Control-Allow-Origin`. Anything marked UNVERIFIED could not be confirmed from a primary source in this session.

Quick matrix (details and citations in the sections below):

| Resource | Data licence (not software/website) | Redistribution from own CDN | Browser CORS (observed) | Range requests (observed) | Documented rate limit |
|---|---|---|---|---|---|
| GenBank / INSDC | No licence; INSDC "free and unrestricted"; NCBI "no restrictions" but submitters may claim rights | Permitted by INSDC/NCBI policy; third-party-rights caveat | E-utilities ACAO `*` | ftp.ncbi.nlm.nih.gov: 206, ACAO `*` | 3 req/s (header `x-ratelimit-limit: 3`) |
| NCBI Datasets / RefSeq | Same NCBI molecular-data policy | Same | ACAO echoes Origin; preflight allows `api-key` header | as above (FTP) | 5 rps default, 10 rps with key |
| Ensembl | "no restrictions on access to, or use of, the data"; third-party constraints possible; code Apache 2.0 | Permitted (EMBL-EBI: no additional restrictions on redistribution) | REST ACAO `*`; new GraphQL ACAO `*` | ftp.ensembl.org and ftp.ebi.ac.uk/pub/ensemblorganisms: 206, ACAO `*` | 55,000 req/hour per IP (REST) |
| UniProt | CC BY 4.0 | Permitted with attribution | ACAO `*` | ftp.uniprot.org: 206, ACAO `*` | None found documented |
| AlphaFold DB | CC BY 4.0 (stated in every mmCIF file) | Permitted with attribution | API and files ACAO `*` | /files/: NOT honoured (200); EBI FTP: 206 | None found documented |
| RCSB PDB / wwPDB | CC0 1.0 | Permitted; attribution "encouraged" | data/search/files/models.rcsb.org ACAO `*`; files.wwpdb.org sends NO ACAO | files.rcsb.org `.cif.gz` 206; files.wwpdb.org 206; models.rcsb.org bcif 200 | Unquantified; 429 on excess |
| Nucleome Data Bank | NONE STATED (Terms page is a placeholder) | Not established - needs written permission | No ACAO observed | 206 on .cndb | None documented |

## 1. What is the exact licence or usage policy for the data, is third-party CDN redistribution of derived subsets permitted, and what attribution is required?

### Takeaway
Six of the seven resources permit redistribution of reformatted subsets from a third-party CDN: PDB is CC0, UniProt and AlphaFold DB are CC BY 4.0 (attribution mandatory), and GenBank/RefSeq/Ensembl carry no licence at all but an explicit "no restrictions" policy with a standing caveat that third parties/submitters may hold rights. The Nucleome Data Bank publishes no licence or terms at all (its Terms page literally reads "insert terms here"), so redistribution is not cleared.

### Cited Findings

**INSDC / GenBank (data)**
- INSDC policy 1: "The INSD has a uniform policy of free and unrestricted access to all of the data records their databases contain." — [INSDC policy](https://www.insdc.org/policy/)
- INSDC policy 2: "no use restrictions or licensing requirements will be included in any sequence data records" and "no restrictions or licensing fees will be placed on the redistribution or use of the database by any party." — [INSDC policy](https://www.insdc.org/policy/)
- INSDC policy 3: "All database records submitted to the INSD will remain permanently accessible as part of the scientific record." The page presents the policy as published in Science 298(5597):1333, 15 Nov 2002, and lists no later amendments. — [INSDC policy](https://www.insdc.org/policy/)

**NCBI (GenBank, RefSeq, Datasets) (data)**
- NCBI "Molecular Data Usage": NCBI "places no restrictions on the use or distribution of the data contained therein"; however "some submitters of the original data (or the country of origin of such data) may claim patent, copyright, or other intellectual property rights in all or a portion of the data", and NCBI "cannot provide comment or unrestricted permission" concerning use. (Quotes reassembled from fragments returned by the fetch tool; re-read the page before quoting in external-facing text.) — [NCBI Website and Data Usage Policies and Disclaimers](https://www.ncbi.nlm.nih.gov/home/about/policies/)
- NCBI web pages (distinct from molecular data): "Information that is created by or for the US government on this site is within the public domain" and "may be freely distributed and copied"; third-party material on the site needs the copyright holder's permission beyond fair use. — [NCBI policies](https://www.ncbi.nlm.nih.gov/home/about/policies/)
- Condition for services built on NCBI programmatic access: "NCBI's Disclaimer and Copyright notice must be evident to users of your service." — [NCBI policies](https://www.ncbi.nlm.nih.gov/home/about/policies/)

**Ensembl (data vs software)**
- Data: "Ensembl imposes no restrictions on access to, or use of, the data provided and the software used to analyse and present it." and "Ensembl data generated by members of the project are available without restriction." — [Ensembl legal disclaimer (release 116 archive, June 2026)](https://jun2026.archive.ensembl.org/info/about/legal/disclaimer.html)
- Caveat: "Some of the data and software included in the distribution may be subject to third-party constraints." Users "are solely responsible for establishing the nature of and complying with" such constraints. — [Ensembl legal disclaimer](https://jun2026.archive.ensembl.org/info/about/legal/disclaimer.html)
- Software: "Ensembl code written by members of the project is provided under the Apache 2.0 licence". — [Ensembl legal disclaimer](https://jun2026.archive.ensembl.org/info/about/legal/disclaimer.html)
- The disclaimer names no Creative Commons licence and contains no explicit redistribution or attribution clause; it links to a "Citing Ensembl" page. — [Ensembl legal disclaimer](https://jun2026.archive.ensembl.org/info/about/legal/disclaimer.html)
- EMBL-EBI terms (apply to Ensembl, AlphaFold DB, PDBe, UniProt at EBI): EMBL-EBI "places no additional restrictions on the use or redistribution of the data" beyond those of the data owner; "The original data may be subject to rights claimed by third parties, including but not limited to, patent, copyright, other intellectual property rights"; "EMBL-EBI expects attribution (e.g. in publications, services or products)". — [EMBL-EBI Terms of Use](https://www.ebi.ac.uk/about/terms-of-use/)

**UniProt (data)**
- "We have chosen to apply the Creative Commons Attribution 4.0 International (CC BY 4.0) License to all copyrightable parts of our databases." (help article last modified 2024-12-18) — [UniProt License & disclaimer](https://www.uniprot.org/help/license) (text retrieved via [rest.uniprot.org/help/license](https://rest.uniprot.org/help/license))
- Disclaimer: "We cannot provide unrestricted permission regarding the use of the data, as some data may be covered by patents or other rights." and "Any medical or genetic information is provided for research, educational and informational purposes only. It is not in any way intended to be used as a substitute for professional medical advice, diagnosis, treatment or care." — [UniProt License & disclaimer](https://rest.uniprot.org/help/license)
- Citation guidance is on a separate "How to cite us" page linked from the licence article. — [UniProt publications help](https://www.uniprot.org/help/publications)

**AlphaFold DB (data)**
- Each model file carries the licence in `_pdbx_data_usage`: "Data in this file is available under a CC-BY-4.0 license." with URL https://creativecommons.org/licenses/by/4.0/, followed by "ALPHAFOLD DATA, COPYRIGHT (2021) DEEPMIND TECHNOLOGIES LIMITED. THE INFORMATION PROVIDED IS THEORETICAL MODELLING ONLY AND CAUTION SHOULD BE EXERCISED IN ITS USE. IT IS PROVIDED "AS-IS" WITHOUT ANY WARRANTY OF ANY KIND..." (observed in the v6 file for P04637). — [AF-P04637-F1-model_v6.cif](https://alphafold.ebi.ac.uk/files/AF-P04637-F1-model_v6.cif)
- The licence/disclaimer text has lived in `_pdbx_data_usage` since the 2022-07-28 release ("Moved the legal disclaimer ... to `_pdbx_data_usage` and added link to the license file"). — [AlphaFold DB FTP CHANGELOG](https://ftp.ebi.ac.uk/pub/databases/alphafold/CHANGELOG.txt)
- Citation for the current database: Bertoni et al., Nucleic Acids Research 54(D1):D358-D362, published 22 Nov 2025, doi:10.1093/nar/gkaf1226. — [AlphaFold DB 2025 NAR paper](https://pmc.ncbi.nlm.nih.gov/articles/PMC12807749/)

**RCSB PDB / wwPDB (data vs website)**
- "Data files contained in the PDB archive are available under the CC0 1.0 Universal (CC0 1.0) Public Domain Dedication." — [wwPDB usage policies](https://www.wwpdb.org/about/usage-policies)
- "Users of PDB data are encouraged to attribute the original authors of the PDB structure data where possible." wwPDB citation: Nature Structural Biology 10, 980 (2003), doi:10.1038/nsb1203-980. — [wwPDB usage policies](https://www.wwpdb.org/about/usage-policies)
- RCSB: "All data provided by RCSB PDB programmatic APIs are available under the same license."; "Molecular images from RCSB PDB Structure Summary pages are available under the same conditions." — [RCSB PDB usage policy](https://www.rcsb.org/pages/usage-policy)
- Website text is NOT CC0: "All other articles and text on the RCSB PDB site are copyrighted." (permission via info@rcsb.org). — [RCSB PDB usage policy](https://www.rcsb.org/pages/usage-policy)

**Nucleome Data Bank**
- The Terms page body reads only "Terms and Conditions insert terms here"; the Privacy page reads "Privacy Policy insert info here". The footer shows "© Nucleome Data Bank". No data licence appears on the home, Data, format or citation pages. — [NDB Terms](https://ndb.rice.edu/Terms), [NDB Privacy](https://ndb.rice.edu/privacy), [NDB home](https://ndb.rice.edu/)
- Requested citation order: "NDB, OpenMiChroM, TECSAS, PyMEGABASE, MiChroM, and MEGABASE"; core NDB citation is Contessoto et al., Nucleic Acids Research 49(D1):D172-D182 (2021), doi:10.1093/nar/gkaa818. — [NDB Publications & Citations](https://ndb.rice.edu/cite)

### Inferences
- A CDN of reformatted subsets is compatible with CC0 (PDB), CC BY 4.0 (UniProt, AFDB; must credit, link the licence and indicate changes, per the CC BY 4.0 deed) and the no-restriction policies (INSDC, NCBI, Ensembl). CC BY "indicate if changes were made" matters because the platform will reformat/subset.
- Because the platform is "free and open source", any share-alike or non-commercial terms would be a problem; none of the six cleared resources imposes either at database level. Individual records can still be encumbered (NCBI/UniProt/Ensembl all warn of third-party rights), so per-record provenance should be kept.
- Governance flag: NCBI requires its Disclaimer and Copyright notice to be "evident to users" of services built on its programmatic interfaces - the platform needs a visible attribution/disclaimer surface, not just a credits file.
- Governance flag: NDB data should not be redistributed until written permission or a published licence exists; many NDB datasets derive from third-party publications (Bintu 2018, Su 2020, etc.) whose own terms would also apply.

### Gaps
- The new (August 2026) Ensembl site's own legal/licence page could not be located (candidate URLs 404; site is a JS app). The quoted policy is from the release-116 archive disclaimer plus EMBL-EBI terms. Whether the new site restates or changes the policy is UNVERIFIED.
- AlphaFold DB homepage/FAQ licence wording could not be read (JS-rendered); the licence is verified from the model file itself. A search-result summary stated the site says data are "available for academic and commercial use under CC-BY-4.0" - UNVERIFIED verbatim.
- AlphaMissense annotation files exposed by the AFDB API (`amAnnotationsUrl`) may carry a different licence from the structures; not verified.
- OpenMiChroM/TECSAS software licences not verified (GitHub API call returned no data).

## 2. What APIs exist, what are the rate limits and API-key requirements, do they send CORS headers for direct browser fetches, and do file servers support HTTP range requests?

### Takeaway
Every resource except the Nucleome Data Bank (and files.wwpdb.org) returned permissive CORS headers, so live browser calls are technically feasible; limits are per-IP (NCBI 3-5 rps, Ensembl 55,000/hour, RCSB unquantified 429s), which is the real constraint for classrooms behind one NAT address. Range requests work on the NCBI, Ensembl, EBI and UniProt FTP-over-HTTPS servers and on gzip files at files.rcsb.org, but not on AlphaFold DB `/files/` or models.rcsb.org.

### Cited Findings

**NCBI E-utilities**
- Policy: "Limit requests to no more than 3 every 1 second"; run large jobs (>100 requests) on weekends or 9 pm-5 am US Eastern; use the eutils.ncbi.nlm.nih.gov host; include `email` and `tool` parameters (paraphrased by the fetch tool). — [NCBI policies](https://www.ncbi.nlm.nih.gov/home/about/policies/)
- Observed on `esummary.fcgi` and `efetch.fcgi`: `access-control-allow-origin: *`, `x-ratelimit-limit: 3`, `x-ratelimit-remaining`, `access-control-expose-headers: X-RateLimit-Limit,X-RateLimit-Remaining`. OPTIONS preflight returned 200 with `access-control-allow-methods: GET,HEAD,POST` and `access-control-allow-headers: NCBI-PHID,NCBI-SID`. — [eutils esummary probe URL](https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=nuccore&id=NC_045512.2&retmode=json)

**NCBI Datasets v2 REST API and CLI**
- "By default, this rate limit is set at 5 requests per second (rps)."; API keys allow "requests at a rate of 10 rps." Key is passed as `api_key` URL parameter or `api-key` header; CLI uses `--api-key` or `NCBI_API_KEY`. A My NCBI account is needed to create a key. — [NCBI Datasets API keys](https://www.ncbi.nlm.nih.gov/datasets/docs/v2/api/api-keys/)
- Observed on `api.ncbi.nlm.nih.gov/datasets/v2/...`: `access-control-allow-origin: https://example.org` (Origin echoed), `access-control-allow-methods: GET,HEAD,POST,OPTIONS`, `access-control-allow-headers` including `api-key`, `access-control-max-age: 86400`, `x-ratelimit-limit: 5`. Preflight (OPTIONS) returned 200. — [Datasets v2 probe URL](https://api.ncbi.nlm.nih.gov/datasets/v2/gene/symbol/BRCA1/taxon/human)
- `GET /datasets/v2/version` returned `{"version":"18.42.0","major_ver":18,"minor_ver":42}` on 2026-12-02. — [Datasets version endpoint](https://api.ncbi.nlm.nih.gov/datasets/v2/version)
- NCBI FTP over HTTPS: `206 Partial Content`, `Accept-Ranges: bytes`, `Access-Control-Allow-Origin: *`, `Access-Control-Allow-Headers: RANGE, ...`, `Access-Control-Expose-Headers: Content-Length, Content-Range, Content-Type`. — [NCBI FTP probe file](https://ftp.ncbi.nlm.nih.gov/genomes/all/GCF/000/001/405/GCF_000001405.40_GRCh38.p14/GCF_000001405.40_GRCh38.p14_assembly_report.txt)

**Ensembl REST (legacy, frozen), GraphQL and refget (new)**
- REST rate limiting is per IP: example "55000 requests over an hour (3600 seconds)", "an average of 15 requests per second"; on excess a `429` with `Retry-After` ("a floating point second value"). — [Ensembl REST wiki: Rate Limits](https://github.com/Ensembl/ensembl-rest/wiki/Rate-Limits)
- Observed on rest.ensembl.org: `access-control-allow-origin: *`, `x-ratelimit-limit: 55000`, `x-ratelimit-period: 3600`, `x-ratelimit-remaining`, `x-ratelimit-reset`; POST preflight 200 with `access-control-allow-methods: GET, POST, OPTIONS`, `access-control-allow-headers: content-type`. Note `access-control-expose-headers` is empty, so browser JS cannot read the rate-limit headers. — [Ensembl REST probe](https://rest.ensembl.org/lookup/id/ENSG00000139618?content-type=application/json)
- `info/rest` = 15.12, `info/data` = release 116, `info/eg_version` = 63 on 2026-12-02 (i.e. REST still serves the frozen final legacy release). — [rest.ensembl.org/info/data](https://rest.ensembl.org/info/data?content-type=application/json)
- New platform GraphQL endpoint `https://www.ensembl.org/data/graphql`: 200, `access-control-allow-origin: *`; preflight allows `GET, POST` and `Content-Type`; self-reported API version `0.2.0-beta`; query root fields: version, gene, genes, transcript, transcript_search, protein_search, product, overlap_region, region, genomes, genome. — [Ensembl GraphQL endpoint](https://www.ensembl.org/data/graphql)
- New refget service: `https://www.ensembl.org/data/refget/sequence/service-info` returned 200 with `access-control-allow-origin: *`. — [Ensembl refget service-info](https://www.ensembl.org/data/refget/sequence/service-info)
- Legacy FTP `https://ftp.ensembl.org/pub/README`: 206, `Accept-Ranges: bytes`, `Access-Control-Allow-Origin: *`, allowed headers include `Range`. — [ftp.ensembl.org README](https://ftp.ensembl.org/pub/README)
- New FTP `https://ftp.ebi.ac.uk/pub/ensemblorganisms/`: 206 on range request, `Access-Control-Allow-Origin: *`; files are bgzip-compressed with `.fai`/`.gzi`/`.csi` indexes ("Companion .fai and .gzi index files enable random access without decompressing the whole file"). — [ensemblorganisms README](https://ftp.ebi.ac.uk/pub/ensemblorganisms/README.md)

**UniProt**
- APIs: website REST API (rest.uniprot.org; formats "text, XML, RDF, FASTA, GFF, tab-separated"), Proteins REST API (ebi.ac.uk/proteins/api; genomic coordinates, variation, proteomics, antigen), SPARQL endpoint (sparql.uniprot.org), Java API. — [UniProt programmatic access](https://rest.uniprot.org/help/programmatic_access)
- Observed on rest.uniprot.org: `access-control-allow-origin: *`, `access-control-allow-headers` including `Range` and `Authorization`, `access-control-expose-headers: Link, X-Total-Results, X-UniProt-Release, X-UniProt-Release-Date, X-API-Deployment-Date`, `x-uniprot-release: 2026_04`, `x-uniprot-release-date: 04-November-2026`, `cache-control: public, max-age=43200`. No rate-limit headers were sent. — [UniProt REST probe](https://rest.uniprot.org/uniprotkb/P04637.json)
- ftp.uniprot.org over HTTPS: 206, `Accept-Ranges: bytes`, `Access-Control-Allow-Origin: *`. — [UniProt FTP relnotes](https://ftp.uniprot.org/pub/databases/uniprot/current_release/relnotes.txt)

**AlphaFold DB**
- OpenAPI (version 1.0.0) paths: `/prediction/{qualifier}`, `/complex/{qualifier}`, `/uniprot/summary/{qualifier}.json`, `/sequence/summary`, `/annotations/{qualifier}.json`; "All the API endpoints are keyed on UniProt accessions." — [AlphaFold DB OpenAPI](https://alphafold.ebi.ac.uk/api/openapi.json)
- Observed: `/api/prediction/P04637` 200 with `access-control-allow-origin: *` (9 records: canonical plus isoforms); response supplies `bcifUrl`, `cifUrl`, `pdbUrl`, `paeDocUrl`, `plddtDocUrl`, `msaUrl`, `paeImageUrl`, AlphaMissense CSV URLs, `latestVersion: 6`, `sequenceChecksum`, `modelCreatedDate`. — [AFDB prediction API](https://alphafold.ebi.ac.uk/api/prediction/P04637)
- Files `https://alphafold.ebi.ac.uk/files/AF-P04637-F1-model_v6.cif|.bcif`: 200 with `access-control-allow-origin: *`, served from Google storage with `x-goog-stored-content-encoding: gzip`; a `Range: bytes=0-99` request returned 200 (range not honoured). The `_v4` URL for the same entry returned 404. — [AFDB v6 model file](https://alphafold.ebi.ac.uk/files/AF-P04637-F1-model_v6.cif)
- EBI FTP mirror `https://ftp.ebi.ac.uk/pub/databases/alphafold/`: 206 on range, `Access-Control-Allow-Origin: *`; contains `latest/`, `v1/`-`v6/`, `accession_ids.csv`, `diffs.ndjson.gz`, `download_metadata.json`, `sequences.fasta`; also reachable via Globus ("EMBL-EBI Public Data"). — [AFDB FTP README](https://ftp.ebi.ac.uk/pub/databases/alphafold/README.txt)

**RCSB PDB / wwPDB / PDBe**
- RCSB APIs: Data API (data.rcsb.org REST and GraphQL), Search API (search.rcsb.org), ModelServer (models.rcsb.org), VolumeServer (maps.rcsb.org), Sequence Coordinates API, Alignment API. — [RCSB Web APIs overview](https://www.rcsb.org/docs/programmatic-access/web-apis-overview)
- Rate limits: "We recommend starting with a handful of requests per second."; on excess "the service will respond with a 429 HTTP error code"; "While access to static files is not restricted, all RCSB PDB APIs have rate limits in place."; shared public IPs (university networks, VPNs) may hit limits sooner. No API key mechanism is mentioned. — [RCSB Web APIs overview](https://www.rcsb.org/docs/programmatic-access/web-apis-overview)
- Observed `access-control-allow-origin: *` on data.rcsb.org REST, data.rcsb.org/graphql, search.rcsb.org, files.rcsb.org and models.rcsb.org. — [RCSB Data API probe](https://data.rcsb.org/rest/v1/core/entry/4HHB)
- Range: `files.rcsb.org/download/4HHB.cif.gz` returned 206 with `content-range: bytes 0-99/188755`; uncompressed `4HHB.cif` and `models.rcsb.org/4hhb.bcif` returned 200 (range not honoured). — [files.rcsb.org probe](https://files.rcsb.org/download/4HHB.cif.gz)
- `files.wwpdb.org` (S3/CloudFront): 206 and `accept-ranges: bytes`, but NO `access-control-allow-origin` header was returned with or without a Range header. A 404 from `files-beta.wwpdb.org` did carry `access-control-allow-origin: *`. — [files.wwpdb.org probe](https://files.wwpdb.org/pub/pdb/data/structures/divided/mmCIF/hh/4hhb.cif.gz)
- PDBe: `https://www.ebi.ac.uk/pdbe/api/pdb/entry/summary/4hhb` 200 with `access-control-allow-origin: *`; `pdbe/entry-files/download/4hhb.bcif` 206 with ACAO `*` and `Range` in allowed headers. — [PDBe API probe](https://www.ebi.ac.uk/pdbe/api/pdb/entry/summary/4hhb)

**Nucleome Data Bank and alternatives**
- NDB data file `https://ndb.rice.edu/d/Cheng_etal_HUVEC_eLife_2020/HUVEC-C01.cndb`: 206, `Accept-Ranges: bytes`, `Content-Range: bytes 0-99/7338845997` (a single 7.3 GB file), `Vary: Origin` but no `Access-Control-Allow-Origin` returned for the test origin; `Cache-Control: no-store`. — [NDB cndb file](https://ndb.rice.edu/d/Cheng_etal_HUVEC_eLife_2020/HUVEC-C01.cndb)
- NDB documents range streaming only through its Python client: "The embedded index and the NDB server's HTTP Range support allow CNDBTools to request selected chunks instead of transferring the entire file." — [NDB CNDB guide](https://ndb.rice.edu/cndb-guide)
- ENCODE: search API 200 with `access-control-allow-origin: *`; a `.hic` file download redirected (307) to `encode-public.s3.amazonaws.com` and returned 206 with ACAO `*` and `Content-Range: bytes 0-99/20655472689`. — [ENCODE search API probe](https://www.encodeproject.org/search/?type=Experiment&assay_title=Hi-C&limit=1&format=json)
- 4DN portal: search API returned 200 JSON but no `access-control-allow-origin` header; "File download from the 4DN data portal now requires authentication, even if the file is public."; "Yes, we do have a REST API." — [4DN FAQ](https://data.4dnucleome.org/help/user-guide/faq)

### Inferences
- Security implication: never embed an NCBI API key in browser code or a public repo. Keys are tied to a personal My NCBI account; a key in a static site is extractable and its 10 rps quota (and any abuse attribution) is shared by all visitors. Live browser calls should run keyless (3 rps E-utilities, 5 rps Datasets per client IP), or keyed calls should be confined to the build pipeline.
- Per-IP limits mean one classroom behind a school NAT shares a quota: 30 students each issuing a few NCBI calls per second will trip 3-5 rps limits; RCSB itself warns about shared IPs. Pre-baking common views to the platform's CDN and using live APIs only for "long-tail" lookups fits the static-first design.
- Ensembl REST does not expose its rate-limit headers to cross-origin JS (empty `Access-Control-Expose-Headers`), so client code must back off on 429 rather than read remaining quota. UniProt and NCBI do expose theirs.
- For browser random access (igv.js/JBrowse-style): NCBI FTP, Ensembl FTP (legacy and new, bgzip + index), EBI FTP and UniProt FTP are usable directly. AlphaFold DB `/files/` and models.rcsb.org need whole-file fetches (files are small, so acceptable). Structure files should be fetched from files.rcsb.org or PDBe, not files.wwpdb.org, because the latter sent no CORS header.
- NDB files cannot be read cross-origin from a browser as observed, and are multi-GB HDF5; any use would require server-side extraction and (after licence clearance) re-hosting small derived coordinate sets.
- CORS headers are operational configuration, not contractual guarantees; the platform should degrade gracefully if any are withdrawn.

### Gaps
- The official E-utilities guide (NBK25497) was blocked by an NCBI browser check; the "10 requests/second with an API key" figure for E-utilities is therefore UNVERIFIED here (the 3/s keyless limit is confirmed by policy page and header).
- No documented numeric rate limit was found for UniProt REST, AlphaFold DB API, PDBe API or the new Ensembl GraphQL/refget services. Absence of documentation is not absence of limits (EMBL-EBI terms allow blocking users whose usage degrades service for others — [EMBL-EBI Terms of Use](https://www.ebi.ac.uk/about/terms-of-use/)).
- RCSB publishes no numeric limit.
- Ensembl's own "CORS and JSONP" wiki page was not retrieved; CORS support is from observation only.
- The correct file path layout on files-beta.wwpdb.org was not confirmed (probe path returned 404), so range support there is untested.

## 3. What changed recently (2025-2026)?

### Takeaway
The biggest change is Ensembl: www.ensembl.org became an entirely new platform in August 2026, the legacy REST/Perl APIs, MySQL and FTP were frozen at release 116 / Ensembl Genomes 63, and the replacements (GraphQL, refget, a new accession-keyed FTP) are still beta. Also material: UniProtKB shrank from 253 M to about 150 M entries (reference proteomes only), AlphaFold DB moved to v6 with v4 file URLs removed, and wwPDB will switch to 12-character IDs, mmCIF-only and a reorganised archive on 21 July 2027.

### Cited Findings

**Ensembl**
- "Ensembl genome browser and database have moved to a new platform for genome data and annotation this month." (article dated 25 August 2026); URL remains www.ensembl.org; the latest release is named 2026-07 and includes genesets from Ensembl 116 and Ensembl Genomes 63; "the legacy sites remain available via the Ensembl archives", which "are anticipated to be available for several years." — [EMBL-EBI: Ensembl rolls out new website](https://www.ebi.ac.uk/about/news/updates-from-data-resources/ensembl-new-website/)
- Developer notice (8 Sep 2025): "the current Ensembl APIs and public MySQL servers will be frozen"; "all new and updated data will be made available exclusively through the new Ensembl site, beta.ensembl.org"; "in summer 2026, the URL for ensembl.org will redirect"; legacy tool functionality will be sunset "when sufficient parity is offered"; GraphQL and refget are the programmatic services under development; the beta FTP "is under active development and is expected to change." — [ensembl-dev notice, Sept 2025](https://lists.ensembl.org/pipermail/dev_ensembl.org/2025-September/009205.html)
- Observed 2026-12-02: `www.ensembl.org` serves a page titled "Ensembl" with description "The new website of the Ensembl project"; `beta.ensembl.org` 301-redirects to `www.ensembl.org`; the old legal page URL 308-redirects to `jun2026.archive.ensembl.org`. — [www.ensembl.org](https://www.ensembl.org/)
- Observed: rest.ensembl.org still answers and reports data release 116. — [rest.ensembl.org/info/data](https://rest.ensembl.org/info/data?content-type=application/json)
- New FTP organises data by INSDC assembly accession then provider then genebuild date, e.g. `GCA/000/001/405/29/ensembl/2023_03/geneset/genes.gff3.gz`; top level has `GCA/`, `GCF/`, `species.json` (56 MB, modified 2026-11-18) and a `CHANGELOG/` with `integrated_releases/` (modified 2026-10-15) and `partial_releases/` (modified 2026-11-25). — [ensemblorganisms README](https://ftp.ebi.ac.uk/pub/ensemblorganisms/README.md), [ensemblorganisms index](https://ftp.ebi.ac.uk/pub/ensemblorganisms/)
- A June 2026 ensembl-dev post announced FTP updates for the new site; a search summary says the temporary species-name-based structure was to be removed in August 2026 (not read directly). — [ensembl-dev, June 2026](https://lists.ensembl.org/pipermail/dev_ensembl.org/2026-June/009225.html)

**UniProt**
- Phased "reference proteome only" change: release 2025_04 (15 Oct 2025) removed 85 million mainly taxonomically unclassified entries and added 31 million, taking UniProtKB "from 253 million to 199 million"; release 2026_01 (28 Jan 2026) had no major changes; release 2026_02 (10 June 2026) performed "Removal of all remaining non-reference proteome protein entries (except reviewed (Swiss-Prot) or biologically highly relevant protein entries)", "approximately 57 million protein entries, resulting in 150 million protein entries in UniProtKB." Removed entries remain findable in UniParc. — [UniProt: A brief summary of proteomes changes](https://rest.uniprot.org/help/refprot_only_changes)
- Rationale and plan as announced June 2025: "we will restrict the protein space in UniProtKB to those sequences which are part of a Reference Proteome", retaining "the expert reviewed UniProtKB/Swiss-Prot section" and "entries containing additional biologically important data such as a 3D structure". — [Inside UniProt blog, 18 June 2025](https://insideuniprot.blogspot.com/2025/06/capturing-diversity-of-life.html)
- Current release 2026_04 (04-Nov-2026): 154,222,205 UniProtKB entries (Swiss-Prot 576,073; TrEMBL 153,646,132); UniRef100 227,086,028; UniRef90 125,724,408; UniRef50 41,243,524. — [UniProt relnotes.txt](https://ftp.uniprot.org/pub/databases/uniprot/current_release/relnotes.txt)

**AlphaFold DB**
- v6 (release notes dated 21 Oct 2025; FTP changelog entry 2025-09-15) was built "to bring the database in sync with UniProt release 2025_03": 241,070,489 structures including 40,054 isoforms; added 65,711,653, removed 39,324,993, changed 276,539, unchanged 175,082,297 (coordinates carried over from v4, relabelled v6). MSAs (A3M) added per entry. — [AlphaFold DB release notes (PDBe)](https://www.ebi.ac.uk/pdbe/news/alphafold-database-release-notes), [AFDB CHANGELOG](https://ftp.ebi.ac.uk/pub/databases/alphafold/CHANGELOG.txt)
- "The AlphaFold Database website exclusively serves the most current, up-to-date models."; older versions remain as proteome archives on FTP; entry URLs should use the full ID (e.g. `/entry/AF-P40763-F1`). — [AlphaFold DB release notes](https://www.ebi.ac.uk/pdbe/news/alphafold-database-release-notes)
- The prediction API had a "Dual Support Period that will last for 9 months" with old fields sunset on 25-06-2026; the NAR paper also states the legacy API retires in June 2026. — [AlphaFold DB release notes](https://www.ebi.ac.uk/pdbe/news/alphafold-database-release-notes), [AFDB NAR 2025](https://pmc.ncbi.nlm.nih.gov/articles/PMC12807749/)
- File-format changes in v6: CIF occupancy uses 2 decimals; global pLDDT now a per-residue average; `_citation_author.citation_id` uses "primary". — [AFDB CHANGELOG](https://ftp.ebi.ac.uk/pub/databases/alphafold/CHANGELOG.txt)
- No changelog entry later than 2025-09-15 exists on the FTP site as of 2026-12-02; the model file's revision history ends at revision 6 dated 2025-08-01. — [AFDB CHANGELOG](https://ftp.ebi.ac.uk/pub/databases/alphafold/CHANGELOG.txt)

**wwPDB / RCSB PDB**
- "July 21, 2027: PDB Beta Archive Will Replace Current Archive": the beta archive (files-beta.wwpdb.org) "will replace the current PDB main archive"; OneDep will issue only 12-character IDs; data deposited after July 20, 2027 will be released only in PDBx/mmCIF and PDBML and "Legacy PDB formatted files will not be generated for these entries."; "Start using extended IDs and PDBx/mmCIF data files today." (news item dated 04/26, year not shown on page). — [RCSB news](https://rcsb.org/news/69ebcdca1103c56d3f444159)
- Extended ID format: prefix "pdb_" followed by eight alphanumeric characters; existing IDs gain "pdb_0000" (1abc becomes pdb_00001abc); filenames change ("1abc.cif, will transform into pdb_00001abc.cif"); DOIs follow 10.2210/[extended_PDB_ID]/pdb; legacy PDB-format files for existing entries "will be retained and updated at 'beta' archive." — [wwPDB PDB ID extension FAQ](https://www.wwpdb.org/documentation/pdb-id-extension-faq)
- Earlier guidance (16 July 2025): four-character IDs "are expected to be fully assigned before 2028"; "We recommend users fully adopt all of these these changes before the end of 2026." — [PDBe news](https://www.ebi.ac.uk/pdbe/news/transitioning-pdbxmmcif-and-extended-pdb-ids)

**NCBI**
- GenBank release 274.0 (15 October 2026): 269,895,537 sequences / 9,384,961,284,424 bases in traditional records and 6,736,062,960 sequences / 56,003,937,587,326 bases in set-based (WGS/TSA/TLS) records. — [GenBank release notes gbrel.txt](https://ftp.ncbi.nlm.nih.gov/genbank/gbrel.txt)
- RefSeq release 238 announced 17 Nov 2026: 668,141,021 records from 186,115 organisms (as of 9 Nov). Other recent posts concern dbGaP modernisation, CDD, MedGen; none in the latest ten concerns E-utilities or Datasets API retirement. — [NCBI Insights](https://ncbiinsights.ncbi.nlm.nih.gov/)
- NCBI Datasets superseded the legacy Genome and Assembly web resources (effective May 2024) and its v2 API replaced older versions. — [NCBI Insights, Oct 2023](https://ncbiinsights.ncbi.nlm.nih.gov/2023/10/18/ncbi-datasets-access-sequence-data/), [NCBI Insights, Feb 2024](https://ncbiinsights.ncbi.nlm.nih.gov/2024/02/20/updates-ncbi-datasets-apis-command-line-tools/)

**Funding / continuity**
- STAT reported in February 2025 that researchers were alarmed about the integrity of GenBank and SRA amid changes at NIH; a December 2025 STAT special report described unmaintained NIH web pages due to staffing. These are press reports, not NCBI statements. — [STAT, 10 Feb 2025](https://www.statnews.com/2025/02/10/genbank-sra-nih-genetic-databases-trump-impact/), [STAT, 18 Dec 2025](https://www.statnews.com/2025/12/18/trump-nih-cuts-nhgri-special-report-american-science-shattered/)
- RCSB PDB: joint federal funding was renewed for five years in early 2024, with federal funds of $49.4 million through 2028 (Rutgers news; date of item not confirmed). — [Rutgers news](https://www.rutgers.edu/news/protein-data-bank-thrives-its-funding-renewed-increased-levels)

### Inferences
- Ensembl is the highest integration risk: building on rest.ensembl.org means building on a frozen dataset (release 116) with no announced end date but an explicit intention to sunset; building on the new GraphQL means building on a `0.2.0-beta` API. The safest pattern is to consume Ensembl through FTP files (legacy release-116 tree or the new accession-keyed tree) at build time and treat live API calls as optional.
- The new Ensembl FTP keying on GCA/GCF accessions makes Ensembl and NCBI Datasets joinable on assembly accession - useful as the platform's canonical genome key.
- AlphaFold DB hard-removes superseded file versions from `/files/` (v4 URL 404), so hard-coded versioned URLs break at each major release; resolve URLs through the API or pin and mirror files (CC BY allows this).
- UniProt accession-keyed features (and AFDB, which is keyed on UniProt) lost about 100 M non-reference TrEMBL entries; for a teaching platform centred on model organisms and Swiss-Prot this is low impact, but any stored TrEMBL accession may now resolve only in UniParc.
- NCBI services showed normal release cadence through November 2026 (GenBank 274, RefSeq 238, Datasets API 18.42.0), which is evidence of operational continuity, not a guarantee; mirroring the subsets the platform depends on is the practical mitigation, and the licences permit it.
- The PDB transition lands after the platform's likely launch: design ID fields for 12 characters and use mmCIF/BinaryCIF only from the start.

### Gaps
- No 2026 primary-source statement on NCBI/NLM budget or staffing was found; continuity risk is UNVERIFIED either way.
- A search snippet attributed to the GenBank overview page says that effective 16 June 2026 GenBank no longer accepts personal sequence data from private individuals; the page itself could not be read (browser check). UNVERIFIED.
- A search summary mentions NCBI moving the legacy Taxonomy Browser into NCBI Datasets during 2026; not confirmed on a primary page.
- NCBI Insights (as summarised by the fetch tool) gave GenBank 274.0 as about 60.07 trillion bases and 6.68 billion records, which does not match the sum of the two categories in gbrel.txt (about 65.4 trillion bases, about 7.0 billion sequences). The release-notes figures were read directly; the discrepancy is unresolved (possibly different counting scope).
- Whether AFDB's deprecated API fields were actually removed on 25 June 2026 was not established; the live response contains both `entryId` and `modelEntityId`, `isReviewed` and `isUniProtReviewed`, etc., and the list of deprecated fields was not retrieved.
- The Ensembl 2026 NAR paper (gkaf1239) and NCBI 2026 NAR paper (PMC12807769) could not be fetched; genome counts on the new Ensembl site are not reported here.
- The year of the RCSB "July 21, 2027" news item is not shown on the page (inferred April 2026).

## 4. Nucleome Data Bank: maintenance, contents, licence, realism, and alternatives for 3D genome structure data

### Takeaway
NDB is alive and was visibly reworked in mid-2026 (new indexed CNDB v2 format, a 2026 dataset, valid TLS certificate), but it is a small academic lab resource with 29 datasets, multi-gigabyte HDF5 trajectories, no browser CORS, no API documentation beyond a Python client, and no licence or terms. It is usable only as a source for a handful of pre-processed, permission-cleared example structures, not as a live dependency; ENCODE Hi-C is the most integration-friendly alternative for contact data.

### Cited Findings
- Self-description: "A web platform to simulate, browse, visualize, and analyze the three-dimensional architecture of genomes."; it "uses a computational pipeline to create physics-based models of individual chromosomes from chromatin immunoprecipitation input data, and serves as a repository for simulation trajectories generated for ENCODE cell lines." Hosted by the Center for Theoretical Biological Physics, Rice University; contact info.ndb@rice.edu. — [NDB home](https://ndb.rice.edu/)
- Contents: "29 datasets available", described as "curated chromosomal structures from experiments and simulations". Names include Cheng_etal_*_eLife_2020 (H1-hESC, HMEC, HUVEC, HeLa-S3, IMR90, K562), Contessoto_etal_NAR_A549_2020, Contessoto_etal_NatComm_2023, Hoencamp_etal_Science_2021, Harris_etal_NatComm_2023, imaging-derived sets (Bintu_etal_Science_2018, Su_etal_Cell_2020, Nir_etal_PlosGen_2018) and Mello_etal_2026_GM12878 (500 and 50k frames). — [NDB Data](https://ndb.rice.edu/Data)
- `.ndb` format: "stores 3D genome structures, chromatin annotations, genomic coordinates, and optional interaction records in a plain-text representation" with fixed-width fields (element type, index, compartment/sub-compartment such as A1/B1, chain, X/Y/Z, genomic start/end; example beads span 50,000 bp); "A related binary format, .cndb, is used for compact trajectory data." Converters to .pdb/.gro/.spw exist in an NDB-Converters repository. — [NDB format](https://ndb.rice.edu/ndb-format)
- `.cndb`: "New NDB trajectory files use the OpenMiChroM CNDB v2 format" (HDF5-style layout with `/replicaN_chrM/types`, `genomic_position`, `spatial_position/<frame>`, `/_index`); streaming client is installed from a pinned OpenMiChroM development revision (`@b7498f2`); imaging-derived sets contain NaN triplets for unobserved loci. — [NDB CNDB guide](https://ndb.rice.edu/cndb-guide)
- Bulk download is by wget/curl from a URL list file (`NDB_3Dgenome_all.dat`); contributions by email. — [NDB data tutorial](https://ndb.rice.edu/Data_tutorial)
- Maintenance signals observed 2026-12-02: stylesheet versioned `ndb-modern.css?v=20260813-cndb`; data file `Last-Modified: Sat, 15 Aug 2026`; TLS certificate valid to 18 Mar 2027 (issued to Rice University host); server is gunicorn. The WebFetch tool failed TLS verification ("unable to verify the first certificate") although curl validated the chain, suggesting an incomplete intermediate-certificate configuration. — [NDB home](https://ndb.rice.edu/)
- Licence: none; Terms page is a placeholder ("insert terms here"). — [NDB Terms](https://ndb.rice.edu/Terms)
- Reference paper: Contessoto et al. 2021, NAR 49(D1):D172-D182. — [NDB NAR paper (PMC)](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC7778995/)

**Alternatives**
- ENCODE: "External data users may freely download, analyze and publish results based on any ENCODE data without restrictions." Hi-C `.hic` files are served from public S3 with CORS and range support (observed 206 on a 20.6 GB file). — [ENCODE: Citing ENCODE / data use policy](https://www.encodeproject.org/help/citing-encode/)
- 4DN Data Portal: data are "generated by the 4DN Network and made freely available to the scientific community"; downloads require authentication even for public files; formats include `.hic`, `.cool/.mcool` (HDF5) and pairs; microscopy images sit on an OMERO server; portal run by the 4DN DCIC. No explicit licence found. — [4DN FAQ](https://data.4dnucleome.org/help/user-guide/faq)
- NIH Common Fund page (reviewed 14 Jan 2026, per search summary) lists over 2,200 datasets, 52 software packages and 23 protocols on the 4DN portal. — [NIH Common Fund 4DN](https://commonfund.nih.gov/4DNucleome)
- GSDB (Genome Structure Database): over 50,000 3D chromosome/genome models reconstructed from 32 Hi-C datasets with twelve algorithms, resolutions 25 kb-10 Mb; site responded HTTP 200 (plain http) on 2026-12-02. — [GSDB paper, BMC Mol Cell Biol 2020](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC7405446/), [GSDB site](http://sysbio.rnet.missouri.edu/3dgenome/GSDB/)
- 3D Genome Browser (Northwestern) responded HTTP 200 on 2026-12-02; it is a Hi-C contact-map visualiser, not a source of 3D coordinate models. — [3D Genome Browser](https://3dgenome.fsm.northwestern.edu/)

### Inferences
- For high-school use, what matters is one or two illustrative chromosome folds (e.g. a human chromosome coloured by A/B compartment at 50 kb beads). A single frame of a single chromosome from NDB is a few thousand XYZ points - tiny once extracted; the obstacle is legal (no licence) and pedagogical (these are simulation ensembles, not "the" structure), not technical.
- Pragmatic route: email info.ndb@rice.edu for written permission (and preferred attribution) to redistribute a few extracted frames; alternatively use structures deposited with the underlying open-access papers, whose licences are explicit, or generate models with the open-source OpenMiChroM pipeline from ENCODE inputs.
- ENCODE is the only 3D-genome resource tested that combines an explicit no-restriction policy with CORS and range support, so contact maps (not coordinates) could be streamed directly; file sizes (tens of GB) mean only range-indexed access or pre-tiled subsets are practical.
- 4DN's authentication requirement and missing CORS rule it out for live browser use; pre-processing at build time is possible but licence terms need confirming.
- GSDB is served over plain http from a university host; treat as a possibly unmaintained source and mirror anything used (after licence check).

### Gaps
- NDB provides no statement of update policy, versioning, persistence or identifiers for datasets; dataset names are the only identifiers.
- Whether NDB files other than `.cndb` (e.g. plain `.ndb` single structures) are still offered per dataset was not enumerated (file list loads dynamically).
- Licences for GSDB, 4DN data and the 3D Genome Browser were not found. Status of 4DN programme funding/continuity in 2026 is UNVERIFIED.
- Published single-cell 3D genome models (e.g. Dip-C, Stevens et al. 2017) and their licences were not researched in this session; no claims are made about them.
- Licence of the upstream publications behind each NDB dataset was not checked.

## 5. Stable identifier schemes and how to record versions/releases for provenance

### Takeaway
All six mainstream resources have stable, versioned identifiers, but the unit of versioning differs: sequence records version individually (accession.version; Ensembl ID.version; UniProt entry and sequence versions), whereas AlphaFold DB and UniProt also have database-wide releases that silently replace content at unversioned URLs. Provenance should store both the record-level version and the database release/date at retrieval.

### Cited Findings
- NCBI assemblies use `[Prefix]_[9 digits].[Version]` with GCA (ENA/GenBank) and GCF (RefSeq) prefixes; the new Ensembl FTP is keyed on the same accessions. — [ensemblorganisms README](https://ftp.ebi.ac.uk/pub/ensemblorganisms/README.md)
- GenBank releases are numbered (274.0, dated October 15 2026) with a machine-readable `GB_Release_Number` file; RefSeq has `RELEASE_NUMBER` (238) and per-release notes. — [GenBank GB_Release_Number](https://ftp.ncbi.nlm.nih.gov/genbank/GB_Release_Number), [RefSeq RELEASE_NUMBER](https://ftp.ncbi.nlm.nih.gov/refseq/release/RELEASE_NUMBER)
- INSDC records "will remain permanently accessible as part of the scientific record." — [INSDC policy](https://www.insdc.org/policy/)
- Ensembl stable IDs carry versions and history: `archive/id/ENSG00000139618` returned `"latest":"ENSG00000139618.19"`, `"version":19`, `"is_current":"1"`, `"release":"116"`, `"assembly":"GRCh38"`, with a `possible_replacement` field for retired IDs. — [Ensembl REST archive endpoint](https://rest.ensembl.org/archive/id/ENSG00000139618?content-type=application/json)
- Ensembl legacy releases are numbered (116 = June 2026) with every release from 19 onward retained under `ftp.ensembl.org/pub/release-N/`; the new platform names releases by date (2026-07) and FTP directories by genebuild date `YYYY_MM` with dated sub-releases `YYYY_MM_DD` for variation/homology. — [ftp.ensembl.org/pub](https://ftp.ensembl.org/pub/), [ensemblorganisms README](https://ftp.ebi.ac.uk/pub/ensemblorganisms/README.md), [EMBL-EBI news](https://www.ebi.ac.uk/about/news/updates-from-data-resources/ensembl-new-website/)
- UniProt accessions "are stable identifiers and should be used to cite UniProtKB entries"; 6 or 10 alphanumerics matching `[OPQ][0-9][A-Z0-9]{3}[0-9]|[A-NR-Z][0-9]([A-Z][A-Z0-9]{2}[0-9]){1,2}`; merges keep all accessions as secondary, demerges issue new primaries; "An accession number is only deleted when the entry to which it was assigned has been removed from UniProtKB." — [UniProt accession numbers](https://rest.uniprot.org/help/accession_numbers)
- UniProt entries have separate entry and sequence version numbers and a full version archive. — [UniProt entry history](https://rest.uniprot.org/help/entry_history)
- UniProt releases: "published roughly four times a year"; format YYYY_XX; previous releases archived "for at least 2 years. Beyond that time, we archive the first release of a year"; "use the first release of a year if you develop a tool". UniProtKB lags source databases by "8 to 16 weeks". — [UniProt release cycle](https://rest.uniprot.org/help/synchronization)
- UniProt REST returns the release in headers on every response (`X-UniProt-Release: 2026_04`, `X-UniProt-Release-Date`), exposed to browsers. — [UniProt REST probe](https://rest.uniprot.org/uniprotkb/P04637.json)
- AlphaFold DB IDs: `AF-<UniProt accession>-F<n>` plus a version (`accession_ids.csv` columns: UniProt accession, first residue, last residue, AlphaFold DB identifier, latest version); file names embed the version (`AF-P04637-F1-model_v6.cif`); per-release changes are in `diffs.ndjson.gz` ("the canonical per-release diff") with statuses ADDED/REMOVED/CHANGED. — [AFDB FTP README](https://ftp.ebi.ac.uk/pub/databases/alphafold/README.txt)
- AFDB files contain `_pdbx_audit_revision_history` (revisions 1-6, 2021-07-01 to 2025-08-01 for P04637) and the API returns `latestVersion`, `allVersions`, `modelCreatedDate`, `sequenceVersionDate` and `sequenceChecksum`. — [AFDB model file](https://alphafold.ebi.ac.uk/files/AF-P04637-F1-model_v6.cif), [AFDB prediction API](https://alphafold.ebi.ac.uk/api/prediction/P04637)
- PDB IDs: 4-character now, 12-character `pdb_########` from 21 July 2027, with existing IDs mapped by `pdb_0000` prefix; old IDs retained in `_database_2.database_code`; the new archive mirrors the PDB Versioned Archive layout. — [wwPDB PDB ID extension FAQ](https://www.wwpdb.org/documentation/pdb-id-extension-faq)
- RCSB holdings endpoint listed 264,173 current entry IDs on 2026-12-02; the Q2 2026 newsletter reported 251,806 released atomic coordinate entries as of 1 April 2026 (search-summary figure; the two numbers may count different scopes). — [RCSB holdings API](https://data.rcsb.org/rest/v1/holdings/current/entry_ids), [RCSB newsletter Q2 2026](https://cdn.rcsb.org/rcsb-pdb/general_information/news_publications/newsletters/2026q2/home.html)

### Inferences
- Suggested provenance record per cached object: `source`, `identifier with version` (e.g. NC_045512.2; GCF_000001405.40; ENSG00000139618.19; P04637 + entry/sequence version; AF-P04637-F1 v6; 4HHB / pdb_00004hhb), `database release` (GenBank 274.0, RefSeq 238, Ensembl 116 or 2026-07 + genebuild date, UniProt 2026_04, AFDB v6 / UniProt 2025_03 sync, PDB weekly release date), `retrieval timestamp`, `source URL`, `content checksum`, `licence`, and `transformations applied` (needed for CC BY "indicate changes").
- AlphaFold DB models are tied to a specific UniProt sequence version; storing `sequenceChecksum` lets the platform detect when a UniProt entry has diverged from its AFDB model (AFDB is synced to 2025_03 while UniProt is at 2026_04).
- Store PDB IDs in the extended 12-character form internally now and display the 4-character alias while it exists.
- For Ensembl, record whether an ID was resolved against legacy release 116 or the new platform; the dual world will persist "for several years" per EMBL-EBI.

### Gaps
- Stable-ID policy on the new Ensembl platform (whether ENSG/ENST versioning rules are unchanged) was not confirmed from a primary document.
- NCBI's accession.version definition page was not fetched (NCBI web pages were behind a browser check); the scheme is shown only by example identifiers used in successful API calls.
- PDB entry-level versioning (major/minor file versions in the versioned archive) and weekly release cadence were not confirmed from a primary page in this session.
- AFDB fragment numbering (`F1`, `F2`... for very long proteins) is not explained in the sources read.
- NDB has no identifier or versioning scheme.

## 6. Restrictions specific to human data

### Takeaway
None of the seven resources restricts the open human reference data the platform would use (reference genomes, genes, proteins, structures); restrictions attach to individual-level human data, which sits behind controlled access (dbGaP, EGA) and should simply be out of scope. The practical obligations are disclaimers: UniProt and AlphaFold DB explicitly state their content is not medical advice.

### Cited Findings
- EMBL-EBI: access to some human data may require review by a Data Access Committee, and for EGA data rights "may be formalised in Data Access Agreements". — [EMBL-EBI Terms of Use](https://www.ebi.ac.uk/about/terms-of-use/)
- UniProt: "Any medical or genetic information is provided for research, educational and informational purposes only. It is not in any way intended to be used as a substitute for professional medical advice, diagnosis, treatment or care." — [UniProt License & disclaimer](https://rest.uniprot.org/help/license)
- AlphaFold DB files: "THE INFORMATION PROVIDED IS THEORETICAL MODELLING ONLY AND CAUTION SHOULD BE EXERCISED IN ITS USE ... DISCLAIMER: THE INFORMATION IS NOT INTENDED TO BE" (text truncated in the captured output; read the full `_pdbx_data_usage` block before quoting). — [AFDB model file](https://alphafold.ebi.ac.uk/files/AF-P04637-F1-model_v6.cif)
- NCBI: "Specific medical advice will not be provided, and NLM urges you to consult with a qualified physician." — [NCBI policies](https://www.ncbi.nlm.nih.gov/home/about/policies/)
- NCBI operates dbGaP with an Authorized Access system for PIs, Signing Officials and Data Access Committee members (modernised November 2026), i.e. individual-level human data are controlled-access and separate from GenBank/RefSeq. — [NCBI Insights](https://ncbiinsights.ncbi.nlm.nih.gov/)
- AlphaFold DB exposes per-protein AlphaMissense variant-effect files for human proteins (`amAnnotationsUrl`, hg19 and hg38 CSVs). — [AFDB prediction API](https://alphafold.ebi.ac.uk/api/prediction/P04637)
- ENCODE (alternative source): data use "without restrictions" per its external-user policy. — [ENCODE data use policy](https://www.encodeproject.org/help/citing-encode/)

### Inferences
- For a high-school audience, the governance risk is less about licences and more about presentation: variant-effect or disease annotations (UniProt variants, AlphaMissense pathogenicity scores, ClinVar-style content) could be read as personal medical information. Recommend showing the source disclaimers prominently and avoiding any feature that invites students to upload or interpret their own genetic data (privacy and safeguarding implication for minors).
- Keep the platform to reference-level human data (GRCh38/T2T assemblies, RefSeq/Ensembl gene models, Swiss-Prot, PDB/AFDB structures). Anything individual-level (dbGaP, EGA, many 4DN/ENCODE donor-linked raw reads) should be excluded by policy.
- NDB/ENCODE cell-line-derived 3D models (GM12878, IMR90, K562, HeLa-S3, etc.) derive from human donors or patients; HeLa in particular has a known consent history, which is a sensitivity to consider when choosing teaching examples (general knowledge, not from the sources above).

### Gaps
- Licence of AlphaMissense data as redistributed through AFDB was not verified.
- The reported June 2026 GenBank policy on personal sequence submissions is UNVERIFIED (see section 3 gaps).
- Ensembl's human-specific data caveats on the new platform (e.g. for variation/phenotype data from third parties) were not located; the legacy disclaimer only refers generally to "third-party constraints".
- No resource-specific statement on use by or with minors was found for any database.
