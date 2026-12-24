# Newcomer walk-through

Part of [#40](https://github.com/serroba/evogenome/issues/40), for [#41](https://github.com/serroba/evogenome/issues/41).

Every chapter of the site, read step by step as someone with no biology would meet it: where they would stall, why, and the
step in between that would carry them over. Taken from the live site on 2026-12-13, reading the real data (all 52 pages:
the home page, 11 + 5 steps of Inside a cell, 5 of How a genome is read, 14 of Meet the relatives, 5 of Three kinds of
human, 4 of Compare two, and the genome pages).

> Written by Claude from the site's own text. **Not reviewed by a biologist.** The suggested facts and hooks in particular
> need checking before they go on the site.

## The reader

Curious, reads the news, did some biology at school and forgot it. Will give a chapter ten minutes if every step pays off.
Is not afraid of a real number or a real word, but leaves the first time two new words and an unexplained chart arrive
together. Is on a phone as often as on a laptop.

## What works, and stays

- **Inside a cell** is the model for the rest: one new thing per step, a size anchor on every step ("about 2 metres of
  thread"), a guess-first exercise (fill in the paired letters; how many letters spell 147 blocks?), and a real payoff
  (one letter, sickle-cell disease). It ends with a recap. Its 3D is right: these are physical things.
- **Real data everywhere.** Readers will not be told a number the site did not measure or cite. Keep it.
- **The chromosome 2 story** (Meet the relatives, 9–11) is the best piece of reasoning on the site: guess, predict,
  look, find the tips in the middle. It already does what the epic asks for.
- **"How alike"** (Three kinds of human, 3) as a plain table: "one living person and another: 99.92% the same; a living
  person and a chimpanzee: 98.83%". It is the most readable data on the site.
- The **zoom ladder** on a chromosome page ("everything → a neighbourhood of genes → one typical gene → …") and the
  scale line ("if each letter were one millimetre wide, this view would be 249 km across").

## Across the whole site

These come up in every chapter, so they are fixed once, in the shared parts ([#42](https://github.com/serroba/evogenome/issues/42)).

1. **Three questions are never answered, and almost everything after the first chapter needs them.**
   - *How do we get the letters at all?* From a cheek swab, a blood sample, a 45,000-year-old bone. Reading DNA in short
     pieces and putting them together is never shown. Meet the relatives asks readers to trust genomes read from a finger
     bone "smaller than a fingernail" without saying how that is possible.
   - *What is "the reference genome"?* It is used in Meet the relatives (9, 10, 14), Three kinds of human and the genome
     pages ("a mosaic of several people") without being introduced. Readers will take "she differs from the reference" to
     mean "she differs from me".
   - *How does DNA change, and how is it passed on?* "Newer letters", "one copy from each parent", "pieces of Neandertal
     DNA in living people", "her parents were closely related" all rest on copying mistakes, two parents, and chromosomes
     shuffled in pieces each generation. None of it is taught.

   These three need steps of their own. See [the new steps](#new-steps-between-chapters).

2. **The text box puts the essentials and the detail in one heap.** Every step has "What you are looking at / Why it is
   drawn this way / Try this", 100 to 250 words. The one sentence a newcomer needs is often in the middle of the second
   box, next to a citation and a caveat about the drawing. Fix: one plain sentence first (what this shows, and why you
   should care), then the picture, then "Try this"; the method, the caveats, the citations and the exact counts go into
   "Go deeper". Nothing is deleted.

   Shipped differently in Meet the relatives ([#87](https://github.com/serroba/evogenome/pull/87)): the second layer is not
   folded but set beside the step, in a narrower grey column headed "The evidence". Folding hid it twice over — the "Go
   deeper" link sat below the diagram and the controls, so a reader met it only once they had finished with the step and had
   no reason left to open it. The column keeps what this point asks for, a plain story that reads on its own with the detail
   visibly secondary, and adds something folding cannot: the reader sees that the step *has* backing without clicking for it.
   It is the `paired` flag on `guide()` in `web/src/teach.ts`, opt-in per chapter; every other chapter still folds. Judge it
   running before deciding which way the rest should go.

3. **The headings disagree:** "Why it is drawn this way", "Why it matters", "How we know", "What it means", "Make a
   guess". Pick three and keep them: *What you see*, *Why it matters*, *Try this*, plus a fourth for the detail — folded
   behind *Go deeper*, or set beside the step as "The evidence", which is what Meet the relatives now does.

4. **Numbers with nothing to hold them.** "1.43 per 1,000", "7.6 per million", "10,164 per million", "1,749,815,574
   letters compared". Each needs a human-scale anchor ("about one typo per page of a book"), and the long exact figure
   belongs in Go deeper.

5. **One word, several meanings.** "Copy" means the RNA copy of a gene (Inside a cell 8, How a genome is read 4), the two
   copies of each chromosome (one from each parent), the copies made before a cell divides (the centromere), and several
   copies of a gene in one genome (How a genome is read 5). A reader cannot tell them apart. Fix: "RNA copy" always for the
   first; "your two copies, one from each parent" for the second; avoid the word for the others.

6. **Words used before they are explained.** The word list for [#42](https://github.com/serroba/evogenome/issues/42),
   with where each first appears today:

   | Word | First used | Explained there? |
   |---|---|---|
   | gene | Inside a cell 7 ("a human gene called HBB") | No: never defined |
   | genome | How a genome is read, title | No: never defined |
   | chromosome | Inside a cell 3 | Yes |
   | amino acid / building block | Inside a cell 9 | Yes |
   | protein | Home page | Partly (Inside a cell 9–10) |
   | RNA | Inside a cell 8 | Yes |
   | centromere | How a genome is read 1 | Yes, in passing, with another new word |
   | exon, intron | How a genome is read 4 | Yes |
   | reference genome | Meet the relatives 9 | No |
   | population | Meet the relatives 1 | Yes, in passing |
   | interbreeding | Meet the relatives 2 | Yes, in passing |
   | genus *Homo* | Meet the relatives 6 | No |
   | alignment ("lined up") | Meet the relatives 10 | No |
   | newer / older letter | Three kinds of human 1 | Yes, but in one dense paragraph |
   | counterpart / matched gene | How a genome is read 5 | Yes |
   | mutation | nowhere | The site avoids the word, but readers know it and will look for it |

7. **Chapter ends.** Only Inside a cell and the mitochondria side path end with a recap. Every chapter should end with
   three things to remember and where to go next.

8. **3D where it does not teach.** See [2D or 3D](#2d-or-3d).

## Chapter by chapter

### 1. Inside a cell (11 steps) and the mitochondria side path (5)

Works. Small changes only:

- **Step 7** names "a human gene called HBB" and never says what a gene is. Add one sentence: *a gene is a stretch of
  letters that spells one thing the cell makes, here one chain of haemoglobin*.
- **The recap** should say the word *genome*: *all your letters together, about three billion on each set of 23
  chromosomes, are your genome*. The next chapter's title uses it.
- **Step 3** says 23 chromosomes from each parent. This is the place to plant the idea the later chapters need: *your
  two copies are not identical; that is why you are not a copy of either parent*. One sentence now saves a step later.

### 2. How a genome is read (5 steps)

The chapter is new and mostly at the right level. Three places to stall:

- **Before step 1: how the letters are read.** The chapter's title promises it and the chapter starts at the finished
  result. Add one step (A1 below).
- **Step 3, Finding a gene**, asks the reader to take in three reading frames, starts, stops, a probability and 3,451
  real letters at once. Add a step before it: twelve made-up letters, read in threes by hand, from the first, second
  and third letter. Guess first: *which way of cutting finds a start and a stop?* Then the real stretch.
- **Step 5, The same gene in two**, assumes the reader knows *why* yeast and people would share a gene at all. Add one
  sentence before the comparison, and a step that lines up two spellings of a word first ("colour" and "color") so that
  "lining up" is understood before the proteins are. The scoring method (best partner both ways) goes into Go deeper;
  the sketch stays.

### 3. Meet the relatives (14 steps), the pilot

The richest chapter and the steepest. It tells two stories: our extinct relatives (1–8, 12–14), and how we know we
share an ancestor with chimpanzees (9–11). Both are good; the jump between them is the problem.

Where the rows below send something "to Go deeper", read it as the evidence column this chapter now has (point 2 above).
The wording stands either way: which of the two layers a line belongs in is the same question whichever way the second
layer is shown.

| Step | Where a newcomer stalls | Step in between, or change |
|---|---|---|
| 1 Today | "Each tube is a population" before any reason to care. | Open with the question: *Neandertals were real people. Some of their DNA is in you. How can anyone know that?* |
| 2 45,000 years ago | "Carry Neandertal DNA" and "2% of their DNA" before saying how DNA is read from bones or how a piece is recognised as Neandertal. | New step before it: **reading DNA from a bone** (ancient DNA is broken into short, damaged pieces; the reading in A1, done on fragments). Citations to Go deeper. |
| 3 Denny | "For almost every chromosome, one copy is Neandertal and the other Denisovan" needs the two copies from two parents. | Uses A2 (how DNA is passed on). With it, this is a great guess-first: *what would the DNA of a child of a Neandertal and a Denisovan look like?* |
| 4–7 the timeline | Readable. Many dates, each with a citation. | Keep one sentence each; citations to Go deeper. Show a running "how far back" bar in human terms (generations: 45,000 years is about 1,800 generations). |
| 6 How we know they were human | "Genus *Homo*" undefined; the strongest argument ("they had children with us") was on step 2. | Rewrite around the question in plain words; definition of genus in the word list. |
| 8 The whole family | Good: the tubes turn into a tree. | In 2D it simply *is* the tree (see below). |
| 9–11 Chromosome 2 | Excellent, but arrives without warning in a chapter about Neandertals. | A one-step bridge: *Before Neandertals, a bigger question: do we really share an ancestor with chimpanzees? Here is a test you can run yourself.* Step 10's source names (hg19, panTro6, UCSC) to Go deeper. "Reference genome" needs A1 first. |
| 12 Ten thousand letters | 3D field of pins; nothing says why one bar matters. Numbers measured here and numbers published side by side. | 2D: a 100 × 100 grid of letters, differences marked. Anchor: *1.4 per 1,000 is about one typo every page and a half of a book.* Guess first: *how many of these 10,000 letters differ between you and a chimpanzee?* |
| 13 Gene by gene | FOXP2 is a strong hook. "Raised letter", "grey letter" and codons in one go. | Keep; lead with the story (*the "language gene": did Neandertals have our version?*), then the letters. |
| 14 Where she differs | "The reference genome" undefined; "her own two copies differ at 0.20 in 1,000, her parents were closely related" is a striking fact buried at the end of a long paragraph. | Give the inbreeding finding its own step, with A2 behind it: *your two copies differ at about 1 in 1,000 letters; hers at 1 in 5,000. Why?* Guess first. Stale line: "Coming next: genomes of present-day people" (they are now in Three kinds of human). |

### 4. Three kinds of human (5 steps)

The hardest chapter for a newcomer. The ideas are good; they arrive five at a time.

- **Step 1** explains, in one paragraph, why the chimpanzee tells old letters from new. That deserves a step of its own,
  with a toy example before the real data: four rows of ten letters (chimpanzee, Neandertal, Denisovan, you), one column
  different. Guess first: *on whose line did this letter change?*
- **Step 2** puts nine groups, a tree with numbers (332, 190, 29, 7.6 per million) and about 250 words on one screen.
  Split it into three steps: (a) letters only one of the three has, (b) letters two share, and so a shared history,
  (c) the letters that do not fit the tree, which is where interbreeding shows. Step (c) is the payoff and should feel
  like one.
- **Step 3, How alike**, is the easiest data on the site. Move it to step 2: it tells the reader what they came for
  (*how close were they?*) before the method. It also repeats Meet the relatives 12 with slightly different figures
  (13.3 vs 14 per 10,000, because only letters read in all four count). A newcomer will see two answers to one
  question. Use one set of numbers, or say why they differ.
- **Step 4, Along the chromosomes**, shows Neandertal DNA in living people as clusters. *Why would it come in long
  stretches?* needs A2 (chromosomes are passed on in pieces, and the pieces get shorter each generation). Then this is
  a satisfying step: you can see the pieces.
- **Step 5, Inside one gene**, is an expert's view. Keep it as the last step, called something like *explore one gene*,
  and say so.

### 5. Compare two (4 steps)

- **Before step 1:** the chapter never says *why* any two living things would share genes. One sentence, or A3 below.
- **Step 1, Two cells:** good, and 3D is right.
- **Step 2, The chromosomes, to scale:** a 2D drawing (and How a genome is read 2 already teaches this; link back).
- **Step 3, Zoom through both genomes:** threads between matched genes. The idea of a matched gene comes from How a genome
  is read 5; the reader may arrive here first from the home page. Open with a guess: *how many of yeast's genes have a
  partner in you?* (34%). In 2D.
- **Step 4, One gene, letter by letter:** shows the same CYC1 and CYCS pair as How a genome is read 5. Teach it there;
  here, open on a different gene, or let the reader pick from "most alike" and "least alike" straight away.

### 6. Real genomes

- The list page is good: blurbs in plain words, one scale.
- **A first-visit guide**: three things to try ("find the gene for haemoglobin", "zoom until you can read letters",
  "compare a bee and you"), so a newcomer has a goal.
- The genome page's "Self-check: reproduced 19,788 of 19,788 proteins exactly as NCBI lists them" to Go deeper.
- The karyotype ("Drag to turn them") in 2D.

## New steps between chapters

Three short sequences, about four steps each, carry most of the load. Where they go (their own chapters, or opening
steps of the chapters that need them) is decided while building the shared parts. The suggestion is in brackets.

**A1. From a cheek swab to letters on a screen** *(the first steps of How a genome is read)*
1. A swab, a few thousand cells, their DNA. Too small to see, too long to read in one go.
2. The DNA is broken into millions of short pieces and each piece is read. Guess first: *how long is one piece?*
3. The pieces overlap, so they can be put back in order like a jigsaw puzzle. The first finished human puzzle is the
   **reference genome**: a mosaic of a few people, used as the map everyone else is compared to.
4. Ancient DNA: the same method on pieces that are much shorter and damaged, from bones tens of thousands of years old.

**A2. How DNA changes and is passed on** *(a short new chapter between How a genome is read and the comparisons)*
1. Each copy of DNA has a few mistakes. You carry about 60 new letters that neither parent had. Guess first.
2. You got one copy of each chromosome from each parent; each of their copies was itself a shuffle, in pieces, of the
   two they got from their parents.
3. Over generations the pieces get shorter, and the new letters pile up. Two groups that stop meeting each other keep
   adding different ones.
4. So counting differences tells how long ago two groups parted, and the size of the pieces tells how long ago they met
   again.

**A3. Why would a yeast and you share a gene?** *(the first step of Compare two)*
One step: all life comes from one ancestor; genes that every cell needs, such as the ones that make energy, were kept
for over a billion years and still do the same job. A hook to check with a biologist: in experiments, hundreds of yeast
genes could be swapped for their human versions and the yeast still lived.

## Suggested order of the chapters

From the cell outward, then from all life inward to our closest relatives:

1. Inside a cell
2. How a genome is read (with A1 at the start)
3. **How DNA changes and is passed on (A2, new)**
4. Compare two (with A3 at the start): all of life
5. Meet the relatives: our closest kin
6. Three kinds of human: the same three, letter by letter
7. Real genomes: explore freely

Today Compare two comes after Three kinds of human. Moving it earlier means the broadest comparison comes first, and each
chapter after it zooms in.

## 2D or 3D

3D stays only where the thing has a real shape in space. The rest is redrawn in 2D in the same PR as the chapter's new
steps.

| Where | Today | Proposal | Why |
|---|---|---|---|
| Inside a cell, all steps; mitochondria path | 3D | Keep 3D | A cell, a helix, a folded protein: real shapes |
| How a genome is read | 2D | Keep | Already 2D |
| Meet the relatives 1–8, the time tubes | 3D | **Decide** (see below) | A picture of history, not of a thing |
| Meet the relatives 9–11, chromosomes and the join | 3D rods | 2D | Lengths and colours, read flat |
| Meet the relatives 12, ten thousand letters | 3D pins | 2D grid | A count; the 3D field hides it |
| Meet the relatives 13, one gene | 3D | 2D rows of letters | Letters are read flat |
| Meet the relatives 14, along the chromosomes | 3D bars | 2D bars | A chart |
| Three kinds of human 1–2, the tree | 3D | 2D tree | A chart |
| Three kinds of human 3, how alike | 3D beads + table | 2D bars + table | A count |
| Three kinds of human 4–5 | 3D | 2D | Charts and letters |
| Compare two 1, two cells | 3D | Keep 3D | Real shapes |
| Compare two 2–4 | 3D | 2D | Charts, maps, letters |
| Genome page karyotype | 3D | 2D | Lengths |
| Chromosome page zoom to the helix | 2D, then 3D at the end | Keep | Ends on a real shape |

**The time tubes need a decision.** By the rule they are a chart (a family tree seen from inside) and should be flat. But
flying back through time is the most memorable thing in the chapter for a newcomer, and it turns into the 2D tree at
step 8 anyway. Two options for the pilot:
- *Keep the tubes* for steps 1–7 as the one place where 3D is used for a story, and make everything after it 2D.
- *Make it 2D throughout*: a tree that grows to the left as you go back, with the same stops.

## What this means for the issues

| Issue | What it now includes |
|---|---|
| [#42](https://github.com/serroba/evogenome/issues/42) Shared parts | The word list above (with one meaning for "copy"); Go deeper; Guess first; Recap; three fixed headings; the one-sentence opener |
| [#43](https://github.com/serroba/evogenome/issues/43) Bridge from the cell | Inside a cell's small changes; A1 at the start of How a genome is read; the reading-in-threes warm-up; A2 as a new chapter |
| [#44](https://github.com/serroba/evogenome/issues/44) Meet the relatives (pilot) | The table above; 2D for 9–14; the decision on the tubes |
| [#45](https://github.com/serroba/evogenome/issues/45) Three kinds of human | The toy example; step 2 in three; How alike first; one set of numbers |
| [#46](https://github.com/serroba/evogenome/issues/46) Compare two | A3; 2D for 2–4; a different gene at step 4; moved before Meet the relatives |
| [#47](https://github.com/serroba/evogenome/issues/47) Real genomes | The first-visit guide; the self-check to Go deeper; the karyotype in 2D |
| [#48](https://github.com/serroba/evogenome/issues/48) Biologist review | Every new fact and hook above, A1–A3 above all |

Because A1 and A2 are needed by Meet the relatives, the pilot cannot come first after all: the order becomes
#42 (shared parts) → #43 (the bridge, with A1 and A2) → #44 (the pilot) → the rest.
