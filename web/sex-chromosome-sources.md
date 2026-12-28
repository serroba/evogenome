# Who had an X and a Y

Women usually have two X chromosomes, and men an X and a Y. The view "X and Y" in
Human family shows which ancient people had which, and how far apart their copies are.
All positions are on hg19/GRCh37. The numbers are made by `evo build sex-chromosomes`
([source](https://github.com/serroba/evogenome/blob/main/rust/evo/src/build_sex_chromosomes.rs)).

## The people

| Person | Group | Sex | X | Y |
| --- | --- | --- | --- | --- |
| Altai (Denisova 5) | Neandertal | XX | [Prüfer et al. 2014](https://doi.org/10.1038/nature12886) | none |
| Vindija 33.19 | Neandertal | XX | [Prüfer et al. 2017](https://doi.org/10.1126/science.aao1887) | none |
| Mezmaiskaya 2 | Neandertal | XY | not read | [Petr et al. 2020](https://doi.org/10.1126/science.abb6460) |
| Spy 94a | Neandertal | XY | not read | Petr et al. 2020 |
| El Sidrón 1253 | Neandertal | XY | not read | Petr et al. 2020 |
| Denisova 3 | Denisovan | XX | [Meyer et al. 2012](https://doi.org/10.1126/science.1224344) | none |
| Denisova 4 | Denisovan | XY | not read | Petr et al. 2020 |
| Denisova 8 | Denisovan | XY | not read | Petr et al. 2020 |
| Ust’-Ishim | early modern human | XY | [Fu et al. 2014](https://doi.org/10.1038/nature13810) | Petr et al. 2020 |

The sex of each person is the one the studies report. The X data agrees wherever we have it.
A woman’s two X copies differ at thousands of letters: 8,023 for Altai, 7,307 for
Vindija 33.19 and 8,852 for Denisova 3, out of about 82 million read. Ust’-Ishim had one X.
Only 298 of his letters look double, and those are errors.

"Not read" means that no
genome-wide X is published at a depth we can compare: for these men, researchers
fished out only pieces of the Y.

A third Denisovan man, Denisova 25, is not shown. The people who made his genome ask others
not to publish a genome-wide analysis of it before they do.

People today appear only as an average. On the X that is the 1000 Genomes Project,
phase 3 (2,504 people). On the Y it is the present-day men in the archive of
Petr et al. 2020. The published file gives their number and nothing about any one of them.

## How the letters are chosen

**X.** We read the genotypes published by the Max Planck Institute for Evolutionary
Anthropology and keep calls with a quality of 30 or more, inside the 1000 Genomes strict
mask. The two ends of the X, where it still swaps pieces with the Y (positions
60,001–2,699,520 and 154,931,044–155,260,560), are left out. A man has one X, so a
call with two different letters there is an error and is not used.

**Y.** Petr et al. targeted about 6.9 million letters of the Y. El Sidrón 1253 was read
at a smaller set of about 0.56 million. We take the study's own genotypes, one letter per
position, and keep those that rest on three or more reads and on no more than the 98th
percentile of that person's file, because piled-up reads come from repeats.

## How two people are compared

At each letter readable in both, we take the chance that one copy picked from each
differs, add these up, and give them per 1,000 letters. For a man that is simply whether
his letter is the same. A comparison over fewer than 100,000 letters is marked "Only" and
striped, and is left out of the sentence above it.

## What to be careful about

- **Old DNA is damaged.** Damage turns C into T and G into A. It adds differences that
  were never there, most of all where few reads cover a letter. The data file also
  counts the differences that damage cannot imitate (`transversions`).
- **A lineage is not a population.** The Y passes only from father to son. It can tell
  a different story from the rest of the genome, and here it does.
- **Few people.** Each ancient person is one person. Two Denisovan men are not
  "the Denisovans".

