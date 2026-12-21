# Neandertal ancestry at PGR

[Zeberg, Kelso & Pääbo (2020)](https://doi.org/10.1093/molbev/msaa119) report a
56.2 kb interval at chr11:100877202–100933412 (hg19), including rs1042838.
The authors used 28 variants and evaluated whether a block of this length
could have survived from the population before the split. The ten teaching
sites are our own reproducible selection from that interval. The evidence
for introgression comes from the study. Selecting matching letters and
counting them alone cannot establish ancestry or date an encounter.

## Reproducing the three displayed rows

Use the indexed interval 11:100877202-100933412 in both VCFs below. Coordinates
are one-based and inclusive. Keep allele order on the forward chromosome strand.

1. Use the phased [1000 Genomes phase 3 chromosome 11 VCF](https://1000genomes.s3.amazonaws.com/release/20130502/ALL.chr11.phase3_shapeit2_mvncall_integrated_v5a.20130502.genotypes.vcf.gz)
   and [sample panel](https://1000genomes.s3.amazonaws.com/release/20130502/integrated_call_samples_v3.20130502.ALL.panel).
   Match sample names to the VCF header. Keep biallelic single-base sites.
   Treat each phased copy separately, preserving its position across sites.
2. Take the squared Pearson correlation of each site's 5,008 binary calls with
   the calls at rs1042838. Keep sites with r² > 0.8, including rs1042838.
   Highlight the allele associated with A at rs1042838 (REF if negatively
   correlated). Require its absence from the 216 YRI copies in this panel,
   following the study's comparison sample. This filter says nothing about
   its absence in a whole population.
3. Require a called genotype containing that allele in the
   [Altai genome](https://cdna.eva.mpg.de/neandertal/Vindija/VCF/Altai/chr11_mq25_mapab100.vcf.gz).
   Decode using the ancient file's own REF and ALT. Each pair of letters describes
   one site. Which letters occurred together on her two chromosomes is unknown.
   The calls at rs1042838 and rs1042839 also agree with the paper's table S2.
4. Concatenate the ten retained sites in increasing position for each present-day
   chromosome copy and count identical strings. All 16 aggregate counts are in
   [introgression.ts](src/introgression.ts). The three most frequent patterns
   cover 4,956 copies. Counts are specific to this sample and depend on statistical
   phasing. They are neither population estimates nor individual ancestry calls.
5. For the display, the [UCSC hg19 to hg38 chain](https://hgdownload.soe.ucsc.edu/goldenPath/hg19/liftOver/hg19ToHg38.over.chain.gz)
   maps the whole span in one aligned block on the forward strand. Add 129,269
   to each position. The interval is chr11:101006471–101062681 on GRCh38.
   The chromosome length and centromere come from the site's NC_000011.10 map.

[Iasi et al. (2024)](https://doi.org/10.1126/science.adq3010) estimate the main
shared period of gene flow at about 50,500–43,500 years ago from many genomes.
The arrow marks its approximate midpoint. It represents populations, without
identifying a particular parent, a single event or all contacts between groups.

## What else could explain a match?

The comparison fixes A at rs1042838 (site 10) and looks at the same nine
other markers on each of 358 inferred copies. One copy has the common
pattern at all nine, 323 have the highlighted pattern at all nine, and 34
have a mixture. A single substitution could turn the common pattern into the
first example. This observation alone cannot distinguish mutation, shuffling
of inherited material or errors in phasing. [Lek et al. (2016)](https://pmc.ncbi.nlm.nih.gov/articles/PMC5018207/)
describe recurrent mutations in human populations generally.

The older inheritance exercise follows the length test in the PGR study above.
Given a site shared through inheritance before the split, the model treats
distances to breakpoints on either side as independent exponential variables.
Their sum follows a gamma distribution of shape two. See the supplementary
methods of [Huerta-Sánchez et al. (2014)](https://doi.org/10.1038/nature13408).
For length L, recombination rate r per base per generation and combined
branch duration t generations, the upper tail is (1 + x) exp(−x), with x = Lrt.

Using the PGR paper's conservative branch durations (200,000 and 100,000
years), 25 years per generation, 0.87 cM/Mb and the 56,211-base span gives
0.0194, consistent with the authors' rounded 0.02. Halving the rate gives
0.2092. This second setting is a sensitivity check. Neither value estimates
the odds of interbreeding or the rate of repeated mutation. The 100 dots
display the rounded conditional model prediction.

## Evidence from a different genome

[Fu et al. (2015)](https://doi.org/10.1038/nature14558) inferred seven large
segments in Oase 1. The map uses the approximate physical endpoints in
[supplementary table S5.1](https://pmc.ncbi.nlm.nih.gov/articles/instance/4537386/bin/NIHMS688129-supplement-1.pdf#page=15)
and GRCh37 chromosome lengths from the UCSC hg19 chain. The five bars share
a base-pair scale. The study used genetic lengths and simulations for the
estimate of four to six generations. The seven intervals were selected for
clarity and do not capture all Neandertal ancestry in this individual.
This provides a separate line of evidence for contact between the groups.
It does not assign the PGR variant to a particular ancestor.
