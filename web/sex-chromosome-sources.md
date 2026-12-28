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
phase 3 (2,504 people). On the Y it is 19 present-day men in the archive of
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

**The bars.** At each letter readable in both, we take the chance that one copy picked from
each differs. For two Ys that is simply whether the letters differ. The bars count only
differences that damage to old DNA cannot imitate: anything but C against T or G against A
(`transversions` in the data file). They are given per 100,000 letters. All differences together
are about three times as many, and are in the file too (`differ` and `per_1000`).

This matters most for Spy 94a. Counting every difference puts his Y further from the other
Neandertals than theirs are from ours. Without the kinds that damage makes, he is
closest to them.

A comparison over fewer than 200,000 letters is marked "Only" and striped.

**The sentence above the bars.** It does not rest on the bars. We take one Neandertal, one
Denisovan and people today, and count the changes that two of them share and the third lacks. The
chimpanzee tells us which letter is the older one. Damage hits one old bone at a time, so it
hardly ever makes two of them agree. We name a closest pair only when it shares at
least twice as many changes as any other pair, over at least 200,000 letters.

| Chromosome | Neandertal and Denisovan compared | Letters | Neandertal and us | Denisovan and us | Neandertal and Denisovan |
| --- | --- | --- | --- | --- | --- |
| X | Altai, Denisova 3 | 80,272,643 | 5,142 | 4,377 | **14,598** |
| X | Vindija 33.19, Denisova 3 | 80,277,974 | 5,183 | 4,394 | **14,357** |
| Y | Mezmaiskaya 2, Denisova 8 | 3,268,723 | **620** | 26 | 19 |
| Y | Mezmaiskaya 2, Denisova 4 | 1,042,518 | **160** | 10 | 6 |
| Y | Spy 94a, Denisova 8 | 344,570 | **51** | 5 | 4 |
| Y | El Sidrón 1253, Denisova 8 | 290,148 | **58** | 5 | 3 |

This is what Petr et al. found with their own method. They date the split between the Denisovan Y
and the others to about 700,000 years ago, and the split between Neandertal and modern
human Ys to about 370,000. They suggest that early relatives of modern humans passed their Y
to Neandertals, where it replaced the older one.

## What to be careful about

- **Few reads.** Spy 94a, Denisova 4 and Denisova 8 are covered thinly. Where only a few
  reads cover a letter, letters that differ from ours are lost more often than letters that
  match. So the bars of the two Denisovan men are probably too short. Ours
  put Denisova 8 about 1.4 times as far from men today as Mezmaiskaya 2 is; the dates in the
  study suggest nearly twice. The missing letters would make the Denisovan Ys look
  more distant, not less, so they do not explain the result.
- **The bars are not dates.** We do not turn differences into years.
- **A lineage is not a population.** The Y passes only from father to son. It can tell
  a different story from the rest of the genome, and here it does.
- **Few people.** Each ancient person is one person. Two Denisovan men are not
  "the Denisovans".
