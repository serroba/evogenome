# Which hormone came first? Sources and method

The chapter asks whether oestrogen or testosterone is older. Hormones leave no fossils, so it follows the genes for
their receptors, the proteins that let a cell read each hormone. This note lists what was compared and how.

## The proteins

Fourteen receptor sequences from [UniProt](https://www.uniprot.org/) (CC BY 4.0), read in December 2026. Each was cut
to begin at the first cysteine of the DNA-binding domain (the pattern `C..C.{13}C..C`) and kept to its end. The stretch
before it varies too much between these proteins to compare. The cut sequences are in
[`web/receptors.fa`](https://github.com/serroba/evogenome/blob/main/web/receptors.fa), with the positions kept.

| Name on the page | UniProt | Species |
|---|---|---|
| Human, oestrogen | P03372 | *Homo sapiens* |
| Human, testosterone | P10275 | *Homo sapiens* |
| Human, progesterone | P06401 | *Homo sapiens* |
| Human, cortisol | P04150 | *Homo sapiens* |
| Shark, oestrogen | A0A4W3HD21 | *Callorhinchus milii*, the elephant shark, a chimaera |
| Shark, testosterone | Q56VU2 | *Squalus acanthias*, the spiny dogfish |
| Lamprey, oestrogen | A0A1I9VZF4 | *Petromyzon marinus* |
| Lamprey, progesterone | A0ACM8BIK6 | *Petromyzon marinus* |
| Lamprey, cortisol | A0ACM8BHJ8 | *Petromyzon marinus* |
| Hagfish, oestrogen | A0A0M4RG34 | *Eptatretus burgeri* |
| Hagfish, cortisol | Q1KXY6 | *Myxine glutinosa* |
| Lancelet, first lock | B5L586 | *Branchiostoma floridae* |
| Lancelet, second lock | B5SVV7 | *Branchiostoma floridae* |
| Outside relative, not shown | P11474 | *Homo sapiens*, oestrogen-related receptor alpha |

UniProt's automatic label for A0ACM8BHJ8 is "Androgen receptor", which is another name for the testosterone receptor.
We show it as a cortisol receptor because its closest match is the hagfish corticoid receptor, and it joins that
protein in the tree. Jawless fish have one receptor where we have two, for cortisol and aldosterone.

## The comparison and the tree

`evo family web/receptors.fa human-related > web/receptors.json` makes the file the page reads.

1. Every two proteins are aligned (Smith-Waterman, BLOSUM62, gaps 11/1). Positions with a gap are left out. The
   percentages on the page are the matching positions out of those compared.
2. The share that differs becomes a distance that allows for repeated changes (Kimura 1983).
3. Neighbour joining (Saitou and Nei 1987) turns the distances into a tree. It hangs from the oestrogen-related
   receptor, which belongs to a neighbouring family.

The side-by-side letters are the first 66 of each cut protein, which line up without a gap in the human receptors.
"Chance alone" is the number of matches expected if one row were shuffled.

**What the tree supports.** The page relies on three splits: the oestrogen receptors part from the rest first, the
lancelet's second receptor branches off before the testosterone, progesterone and cortisol receptors part, and the
shark and human testosterone receptors belong together. The method always gives a complete tree, even where the
evidence is weak. The order among the testosterone, progesterone and cortisol receptors is one of those places, and
the page says so. Nor does this method measure how sure each split is. Baker's review (below) places the same three
events in the same order.

**What it cannot show.** A tree of genes says nothing about which hormone an extinct receptor answered to.

## The studies

- Baker, *Steroid receptors and vertebrate evolution* (2019), [arXiv:1901.09944](https://arxiv.org/abs/1901.09944).
  Which animals have which receptors. The lancelet's second receptor answers to the oestrogens estradiol and estrone
  and not to testosterone. Lancelets have aromatase. Lampreys make testosterone, but no androgen receptor has been
  found in them.
- Paris et al., *An amphioxus orthologue of the estrogen receptor that does not bind estradiol* (2008),
  [BMC Evolutionary Biology 8:219](https://doi.org/10.1186/1471-2148-8-219). The lancelet's first receptor does not
  bind estradiol; the lamprey's oestrogen receptor does. The authors argue that the earliest receptor did not either.
- Aromatase, the enzyme that turns testosterone into estradiol: [UniProt P11511](https://www.uniprot.org/uniprotkb/P11511/entry).

The two studies disagree about the earliest receptor. Baker's review takes it to have answered to an oestrogen, with
the lancelet's first receptor losing that later. The page gives both views.

The text has not been reviewed by a biologist.
