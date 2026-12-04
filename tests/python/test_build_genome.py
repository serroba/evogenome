"""Tests for pipeline/build_genome.py: a whole build of two tiny made-up assemblies, then checks of what it wrote.

Everything is generated in a temporary folder (the module reads EVOGENOME_DATA_DIR at import), so the slugs
"human" and "bonobo" here are tiny fixtures with the real folder names, not real data. Standard library only.
"""

import contextlib
import gzip
import importlib
import io
import json
import os
import runpy
import sys
import tempfile
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SCRIPT = os.path.join(ROOT, "pipeline", "build_genome.py")
sys.path.insert(0, os.path.join(ROOT, "pipeline"))


def fresh(module, data_dir):
    """Import a pipeline module with EVOGENOME_DATA_DIR pointing at data_dir (it is read at import)."""
    os.environ["EVOGENOME_DATA_DIR"] = data_dir
    sys.modules.pop(module, None)
    return importlib.import_module(module)


# ----- chromosome 1 of the tiny "human": 60 letters, every gene placed by hand (0-based, half-open) -----
CHR1 = (
    "ATGGCT"  # 0-6    GENEA exon 1 / CDS 1
    "GGGG"  # 6-10   intron
    "TGGTAA"  # 10-16  GENEA exon 2 / CDS 2: ATG GCT TGG TAA = MAW*
    "CCCCCCCCCCCCCC"  # 16-30  GENEA's longer second transcript runs to 22; pseudogene, lncRNA
    "TTATTTCAT"  # 30-39  GENEB on the minus strand: ATG AAA TAA = MK*
    "ATGCCCTGA"  # 39-48  GENEC: MP*, but NCBI says MQ, so the check fails and flags it
    "ATGAAATAA"  # 48-57  GENED (translation exception) and GENEE (protein missing)
    "ACG"  # 57-60
)
MT = "ATGTGATAA" + "A" * 15  # table 2: TGA is Trp, so MW*
ECOLI = "ATGAAATAGCCC"  # a bacterial gene whose CDS hangs straight off the gene
PLASMID = "acgtacgt"  # lower case in the FASTA, upper case in the output
assert len(CHR1) == 60

REPORT = """# Assembly name:  TinyRef1
# Organism name:  Homo sapiens (human)
# Date:           2024-01-31
# RefSeq assembly accession: GCF_TINY.1
# a comment line without a colon
# Sequence-Name\tSequence-Role\tAssigned-Molecule\tAssigned-Molecule-Location/Type\t...
1\tassembled-molecule\t1\tChromosome\tCM1\t=\tNC_1\tPrimary\t60\tchr1
un1\tunlocalized-scaffold\t1\tChromosome\tGL1\t=\tNT_1\tPrimary\t5\tna
Y\tassembled-molecule\tY\tChromosome\tCMY\t<>\tna\tPrimary\t99\tchrY
MT\tassembled-molecule\tMT\tMitochondrion\tCMM\t=\tNC_M\tnon-nuclear\t24\tchrM
ANONYMOUS\tassembled-molecule\tna\tChromosome\tCME\t=\tNC_E\tPrimary\t12\tna
pX\tassembled-molecule\tna\tPlasmid\tCMP\t=\tNC_P\tPrimary\t8\tna
"""


def gff_line(seqid, ftype, start, end, strand, attrs):
    """One GFF3 feature; start/end are 0-based half-open here and written 1-based inclusive, as NCBI does."""
    return f"{seqid}\tRefSeq\t{ftype}\t{start + 1}\t{end}\t.\t{strand}\t.\t{attrs}"


HUMAN_GFF = "\n".join(
    [
        "##gff-version 3",
        "#!genome-build TinyRef1",
        gff_line("NC_1", "region", 0, 60, "+", "ID=NC_1:1..60"),
        gff_line("NC_1", "centromere", 30, 34, "+", "ID=cen-1;Note=a model"),
        gff_line("NC_M", "region", 0, 24, "+", "ID=NC_M:1..24;Is_circular=true;genome=mitochondrion"),
        gff_line("NC_1", "match", 0, 10, "+", "ID=m1"),
        "too\tshort",
        gff_line("NT_1", "gene", 0, 5, "+", "ID=gene-skip;Name=SKIP"),  # not an assembled chromosome
        # GENEA: MANE transcript (12 coding letters) beats a longer one (18)
        gff_line(
            "NC_1",
            "gene",
            0,
            16,
            "+",
            "ID=gene-A;Dbxref=GeneID:101,HGNC:5;Name=GENEA;gene_biotype=protein_coding;description=alpha%3B globin",
        ),
        gff_line("NC_1", "mRNA", 0, 16, "+", "ID=rna-A1;Parent=gene-A;transcript_id=NM_1.1;tag=MANE Select;product=a"),
        gff_line("NC_1", "exon", 0, 6, "+", "ID=exon-A1-1;Parent=rna-A1"),
        gff_line("NC_1", "exon", 10, 16, "+", "ID=exon-A1-2;Parent=rna-A1"),
        gff_line("NC_1", "CDS", 0, 6, "+", "ID=cds-A1;Parent=rna-A1;protein_id=NP_1.1;product=alpha protein"),
        gff_line("NC_1", "CDS", 10, 16, "+", "ID=cds-A1;Parent=rna-A1;protein_id=NP_1.1;product=alpha protein"),
        gff_line("NC_1", "mRNA", 0, 22, "+", "ID=rna-A2;Parent=gene-A;transcript_id=XM_2.1"),
        gff_line("NC_1", "exon", 0, 6, "+", "ID=exon-A2-1;Parent=rna-A2"),
        gff_line("NC_1", "exon", 10, 22, "+", "ID=exon-A2-2;Parent=rna-A2"),
        gff_line("NC_1", "CDS", 0, 6, "+", "ID=cds-A2;Parent=rna-A2;protein_id=XP_2.1"),
        gff_line("NC_1", "CDS", 10, 22, "+", "ID=cds-A2;Parent=rna-A2;protein_id=XP_2.1"),
        # GENEB, minus strand
        gff_line("NC_1", "gene", 30, 39, "-", "ID=gene-B;Name=GENEB;gene_biotype=protein_coding;description=beta"),
        gff_line("NC_1", "mRNA", 30, 39, "-", "ID=rna-B1;Parent=gene-B;transcript_id=NM_B.1"),
        gff_line("NC_1", "exon", 30, 39, "-", "ID=exon-B1;Parent=rna-B1"),
        gff_line("NC_1", "CDS", 30, 39, "-", "ID=cds-B1;Parent=rna-B1;protein_id=NP_B.1"),
        # GENEC: named by the gene= attribute; its translation disagrees with NCBI's protein
        gff_line("NC_1", "gene", 39, 48, "+", "ID=gene-C;gene=GENEC;gene_biotype=protein_coding"),
        gff_line("NC_1", "mRNA", 39, 48, "+", "ID=rna-C1;Parent=gene-C;transcript_id=NM_C.1"),
        gff_line("NC_1", "CDS", 39, 48, "+", "ID=cds-C1;Parent=rna-C1;protein_id=NP_C.1"),
        # GENED: a translation exception, so the self-check skips it
        gff_line("NC_1", "gene", 48, 57, "+", "ID=gene-D;Name=GENED;gene_biotype=protein_coding"),
        gff_line("NC_1", "mRNA", 48, 57, "+", "ID=rna-D1;Parent=gene-D;transcript_id=NM_D.1"),
        gff_line("NC_1", "CDS", 48, 57, "+", "ID=cds-D1;Parent=rna-D1;protein_id=NP_D.1;exception=ribosomal slippage"),
        # GENEE: partial, and its protein is not in the protein file
        gff_line("NC_1", "gene", 48, 57, "+", "ID=gene-E;Name=GENEE;gene_biotype=protein_coding"),
        gff_line("NC_1", "mRNA", 48, 57, "+", "ID=rna-E1;Parent=gene-E;transcript_id=NM_E.1"),
        gff_line("NC_1", "CDS", 48, 57, "+", "ID=cds-E1;Parent=rna-E1;protein_id=NP_NONE.1;partial=true"),
        # GENEF: no transcripts at all; named by its locus tag
        gff_line("NC_1", "gene", 16, 20, "+", "ID=gene-F;locus_tag=LT_F;gene_biotype=protein_coding"),
        # a pseudogene without a biotype, and an lncRNA whose description comes from its transcript
        gff_line("NC_1", "pseudogene", 20, 28, "+", "ID=gene-P;Name=PSEU1"),
        gff_line("NC_1", "gene", 22, 29, "+", "ID=gene-L;Name=LINC1;gene_biotype=lncRNA"),
        gff_line("NC_1", "lnc_RNA", 22, 29, "+", "ID=rna-L1;Parent=gene-L;transcript_id=NR_L.1;product=long RNA"),
        gff_line("NC_1", "exon", 22, 25, "+", "ID=exon-L1-1;Parent=rna-L1"),
        gff_line("NC_1", "exon", 26, 29, "+", "ID=exon-L1-2;Parent=rna-L1"),
        gff_line("NC_1", "exon", 26, 29, "+", "ID=exon-orphan;Parent=rna-nowhere"),  # parent unknown: ignored
        gff_line("NC_1", "tRNA", 22, 29, "+", "ID=rna-orphan;Parent=gene-nowhere"),  # ditto
        # mitochondrion: CDS straight off the gene, translation table 2
        gff_line("NC_M", "gene", 0, 9, "+", "ID=gene-M;Name=MT-X;gene_biotype=protein_coding"),
        gff_line("NC_M", "CDS", 0, 9, "+", "ID=cds-M;Parent=gene-M;protein_id=YP_M.1;transl_table=2"),
        # the bacterium-like chromosome: no Name, no biotype, no exons
        gff_line("NC_E", "gene", 0, 9, "+", "ID=gene-E1;locus_tag=b0001"),
        gff_line("NC_E", "CDS", 0, 9, "+", "ID=cds-E1x;Parent=gene-E1;protein_id=NP_E.1;product=a thing"),
    ]
)

HUMAN_PROTEINS = {
    "NP_1.1": "MAW",
    "XP_2.1": "MAWXX",
    "NP_B.1": "MK",
    "NP_C.1": "MQ",
    "NP_D.1": "MK",
    "YP_M.1": "MW",
    "NP_E.1": "MK",
}

# The tiny "bonobo": its GENEA has two transcripts and no MANE tag. Guided by human GENEA (12 coding letters),
# it must pick the 12-letter one, not the longer 18-letter one.
BONOBO_SEQ = "ATGGCTTGGTAACCCCCCAAAAAAAAAAAA"
BONOBO_REPORT = """# Assembly name:  TinyPan1
# Organism name:  Pan paniscus (bonobo)
1\tassembled-molecule\t1\tChromosome\tCMB\t=\tNC_B1\tPrimary\t30\tchr1
"""
BONOBO_GFF = "\n".join(
    [
        gff_line("NC_B1", "gene", 0, 30, "+", "ID=gene-A;Name=GENEA;gene_biotype=protein_coding;description=alpha"),
        gff_line("NC_B1", "mRNA", 0, 18, "+", "ID=rna-X1;Parent=gene-A;transcript_id=XM_B1.1"),
        gff_line("NC_B1", "CDS", 0, 18, "+", "ID=cds-X1;Parent=rna-X1;protein_id=XP_B1.1"),
        gff_line("NC_B1", "mRNA", 0, 30, "+", "ID=rna-X2;Parent=gene-A;transcript_id=XM_B2.1"),
        gff_line("NC_B1", "exon", 0, 12, "+", "ID=exon-X2-1;Parent=rna-X2"),
        gff_line("NC_B1", "exon", 19, 30, "+", "ID=exon-X2-2;Parent=rna-X2"),
        gff_line("NC_B1", "CDS", 0, 12, "+", "ID=cds-X2;Parent=rna-X2;protein_id=XP_B2.1"),
    ]
)


def fasta(records, width=7):
    """FASTA text with short, wrapped lines, as NCBI's are (just shorter)."""
    out = []
    for name, seq in records:
        out.append(f">{name} some description")
        out += [seq[i : i + width] for i in range(0, len(seq), width)]
    return "\n".join(out) + "\n"


def write_assembly(raw, folder, report, records, gff, proteins):
    d = os.path.join(raw, "ncbi", folder)
    os.makedirs(d)
    with open(os.path.join(d, folder + "_assembly_report.txt"), "w", encoding="utf-8") as f:
        f.write(report)
    for suffix, text in (
        ("_genomic.fna.gz", fasta(records)),
        ("_genomic.gff.gz", gff + "\n"),
        ("_protein.faa.gz", fasta(proteins.items(), width=2)),
    ):
        with gzip.open(os.path.join(d, folder + suffix), "wt") as f:
            f.write(text)
    with open(os.path.join(d, folder + "_unrelated.txt"), "w") as f:  # other files in the folder are ignored
        f.write("x")


def quiet():
    return contextlib.redirect_stdout(io.StringIO())


class Built(unittest.TestCase):
    """Builds both tiny organisms once, then each test reads what was written."""

    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.dir = cls.tmp.name
        cls.g = g = fresh("build_genome", cls.dir)
        write_assembly(
            os.path.join(cls.dir, "raw"),
            g.ORGANISMS["human"]["dir"],
            REPORT,
            [("NC_1", CHR1.lower()), ("NT_1", "AAAAA"), ("NC_M", MT), ("NC_E", ECOLI), ("NC_P", PLASMID)],
            HUMAN_GFF,
            HUMAN_PROTEINS,
        )
        write_assembly(
            os.path.join(cls.dir, "raw"),
            g.ORGANISMS["bonobo"]["dir"],
            BONOBO_REPORT,
            [("NC_B1", BONOBO_SEQ)],
            BONOBO_GFF,
            {"XP_B1.1": "MAWPP", "XP_B2.1": "MAW"},
        )
        cls.out = os.path.join(cls.dir, "build", "v0")
        with quiet() as cls.log:
            g.build("human")
            g.build("bonobo")

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def read(self, *parts):
        with open(os.path.join(self.out, *parts)) as f:
            return json.load(f)

    def genes(self, slug="human", chrom="1"):
        return {g["n"]: g for g in self.read(slug, "genes", chrom + ".json")}

    # ----- sequences -----
    def test_sequences_are_written_upper_case_and_only_for_assembled_molecules(self):
        seq = os.path.join(self.out, "human", "seq")
        self.assertEqual(sorted(os.listdir(seq)), ["1.seq", "MT.seq", "chromosome.seq", "pX.seq"])
        with open(os.path.join(seq, "1.seq"), "rb") as f:
            self.assertEqual(f.read().decode(), CHR1)
        with open(os.path.join(seq, "pX.seq"), "rb") as f:
            self.assertEqual(f.read(), b"ACGTACGT")

    # ----- meta.json -----
    def test_meta_describes_the_assembly(self):
        m = self.read("human", "meta.json")
        self.assertEqual(
            (m["slug"], m["scientific"], m["assembly"], m["accession"], m["assembly_date"]),
            ("human", "Homo sapiens", "TinyRef1", "GCF_TINY.1", "2024-01-31"),
        )
        self.assertEqual(m["source_dir"], self.g.ORGANISMS["human"]["dir"])
        self.assertEqual(m["length"], 60 + 24 + 12 + 8)
        self.assertEqual(m["genes"], {"protein_coding": 7, "pseudogene": 1, "lncRNA": 1, "other": 1})
        names = [(c["name"], c["acc"], c["type"], c["length"]) for c in m["chromosomes"]]
        self.assertEqual(
            names,
            [
                ("1", "NC_1", "Chromosome", 60),
                ("MT", "NC_M", "Mitochondrion", 24),
                ("chromosome", "NC_E", "Chromosome", 12),  # no assigned name: called "chromosome"
                ("pX", "NC_P", "Plasmid", 8),  # no assigned name and not a chromosome: its sequence name
            ],
        )
        shapes = [(c["name"], c.get("circular", False), c.get("cen")) for c in m["chromosomes"]]
        self.assertEqual(
            shapes,
            [("1", False, [30, 34]), ("MT", True, None), ("chromosome", False, None), ("pX", False, None)],
            "circles and centromeres come from the annotation; nothing is assumed where it says nothing",
        )
        c1 = m["chromosomes"][0]
        self.assertEqual((c1["genes"], c1["coding"]), (8, 6))
        self.assertEqual(len(c1["density"]), self.g.BINS)
        self.assertEqual(sum(c1["density"]), 6)
        # GENEA's middle is letter 8 of 60, so bin 8 * 240 // 60 = 32
        self.assertEqual(c1["density"][32], 1)

    def test_translations_are_checked_against_ncbi(self):
        # checked: GENEA, GENEB, GENEC, MT-X, b0001. GENEC disagrees; GENED is skipped; GENEE has no NCBI protein
        self.assertEqual(
            self.read("human", "meta.json")["translation_check"], {"checked": 5, "matched": 4, "skipped_exceptions": 1}
        )

    # ----- genes -----
    def test_mane_transcript_wins_over_a_longer_one(self):
        a = self.genes()["GENEA"]
        self.assertEqual((a["id"], a["s"], a["e"], a["st"], a["ntx"]), ("101", 0, 16, 1, 2))
        self.assertEqual(a["d"], "alpha; globin")  # %3B unescaped
        self.assertEqual(
            a["tx"], {"id": "NM_1.1", "ex": [[0, 6], [10, 16]], "cds": [[0, 6], [10, 16]], "pid": "NP_1.1", "mane": 1}
        )
        self.assertNotIn("guided", a)

    def test_minus_strand_gene(self):
        b = self.genes()["GENEB"]
        self.assertEqual((b["st"], b["tx"]["cds"]), (-1, [[30, 39]]))
        self.assertNotIn("x", b["tx"])  # MK, as NCBI says

    def test_names_and_flags(self):
        genes = self.genes()
        self.assertEqual(genes["GENEC"]["tx"]["x"], 1, "a protein the simple model gets wrong is flagged")
        self.assertEqual(genes["GENED"]["tx"]["x"], 1, "a translation exception is flagged")
        self.assertEqual(genes["GENEE"]["tx"]["x"], 1, "a partial CDS is flagged")
        f = genes["LT_F"]
        self.assertEqual((f["lt"], f["ntx"], f["b"]), ("LT_F", 0, "protein_coding"))
        self.assertNotIn("tx", f)
        self.assertEqual(genes["PSEU1"]["b"], "pseudogene")
        linc = genes["LINC1"]
        self.assertEqual((linc["d"], linc["tx"]["cds"], linc["tx"]["ex"]), ("long RNA", [], [[22, 25], [26, 29]]))
        self.assertNotIn("SKIP", genes)
        self.assertEqual(list(genes), sorted(genes, key=lambda n: (genes[n]["s"], genes[n]["e"])))

    def test_mitochondrial_and_bacterial_genes(self):
        mt = self.genes(chrom="MT")["MT-X"]
        self.assertEqual(mt["tx"], {"id": "", "ex": [[0, 9]], "cds": [[0, 9]], "pid": "YP_M.1", "tt": 2})
        e = self.genes(chrom="chromosome")["b0001"]
        self.assertEqual((e["b"], e["d"], e["tx"]["ex"]), ("other", "a thing", [[0, 9]]))
        self.assertEqual(self.read("human", "genes", "pX.json"), [])

    def test_guided_choice_in_a_close_relative(self):
        a = self.genes("bonobo")["GENEA"]
        self.assertEqual(a["guided"], 1)
        self.assertEqual(a["tx"]["id"], "XM_B2.1")
        self.assertEqual(a["tx"]["cds"], [[0, 12]])
        self.assertEqual(self.read("bonobo", "meta.json")["translation_check"]["matched"], 1)

    # ----- search index and catalog -----
    def test_search_index_finds_every_gene(self):
        idx = self.read("human", "search", "index.json")
        self.assertEqual((idx["version"], idx["genes"], idx["rows"], idx["names"]), (1, 10, 512, ["b0001"]))
        rows = self.read("human", "search", "n", "0.json")
        self.assertEqual([r[0] for r in rows], sorted((r[0] for r in rows), key=str.lower))
        self.assertIn(["GENEA", "1", 0, 16, "alpha; globin", "protein_coding"], rows)
        words = dict(self.read("human", "search", "w", "0.json"))
        self.assertEqual([rows[k][0] for k in words["globin"]], ["GENEA"])

    def test_catalog_lists_both_in_order(self):
        cat = self.read("catalog.json")
        self.assertEqual([o["slug"] for o in cat], ["bonobo", "human"])
        human = cat[1]
        self.assertEqual((human["chromosomes"], human["length"], human["common"]), (4, 104, "Human"))
        self.assertNotIn("translation_check", human)

    def test_rebuild_reuses_sequences_and_replaces_the_catalog_entry(self):
        with quiet() as log:
            self.g.build("human")
        self.assertIn("sequences already built", log.getvalue())
        self.assertEqual([o["slug"] for o in self.read("catalog.json")], ["bonobo", "human"])

    def test_search_only_rebuilds_the_same_index(self):
        before = self.read("human", "search", "index.json"), self.read("human", "search", "n", "0.json")
        os.remove(os.path.join(self.out, "human", "search", "index.json"))
        with quiet():
            self.g.search_only("human")
        self.assertEqual(
            (self.read("human", "search", "index.json"), self.read("human", "search", "n", "0.json")), before
        )

    def test_command_line(self):
        argv = sys.argv
        try:
            sys.argv = ["build_genome.py", "--search-only", "human"]
            with quiet() as log:
                runpy.run_path(SCRIPT, run_name="__main__")
            self.assertIn("search index for 10 genes", log.getvalue())
            sys.argv = ["build_genome.py", "dodo"]
            with self.assertRaises(SystemExit) as e:
                runpy.run_path(SCRIPT, run_name="__main__")
            self.assertIn("unknown organism 'dodo'", str(e.exception))
        finally:
            sys.argv = argv


class Pieces(unittest.TestCase):
    """The helpers on their own."""

    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.g = fresh("build_genome", cls.tmp.name)

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def test_translate_with_each_table(self):
        t = self.g.translate
        self.assertEqual(t("ATGGTGCATCTGACTCCTGAG", 1), "MVHLTPE")
        self.assertEqual(t("TGAAGAATACTT", 1), "*RIL")
        self.assertEqual(t("TGAAGAATA", 2), "W*M")
        self.assertEqual(t("CTTATA", 3), "TM")
        self.assertEqual(t("TGA", 4), "W")
        self.assertEqual(t("AGGTGA", 5), "SW")
        self.assertEqual(t("TGA", 11), "*")
        self.assertEqual(t("ANGATGA", 1), "XM", "unknown letters give X; a trailing part codon is dropped")

    def test_search_words(self):
        self.assertEqual(self.g.search_words("Beta-2 microglobulin, a (MHC) I"), ["beta", "microglobulin", "mhc"])

    def test_search_index_splits_into_files(self):
        g = self.g
        rows = [[f"G{k:03d}", "1", k, k + 1, f"kinase {k % 3} alpha", "protein_coding"] for k in range(25)]
        old = g.SEARCH_ROWS, g.SEARCH_POSTINGS
        g.SEARCH_ROWS, g.SEARCH_POSTINGS = 10, 20
        try:
            files = g.search_index(rows)
        finally:
            g.SEARCH_ROWS, g.SEARCH_POSTINGS = old
        idx = files["index.json"]
        self.assertEqual(idx["names"], ["g000", "g010", "g020"])
        self.assertEqual([len(files[f"n/{i}.json"]) for i in range(3)], [10, 10, 5])
        # "alpha" and "kinase" hold 25 genes each: each fills a word file on its own
        self.assertEqual(idx["words"], ["alpha", "kinase"])
        self.assertEqual(files["w/0.json"], [["alpha", list(range(25))]])
        self.assertEqual(files["w/1.json"], [["kinase", list(range(25))]])
        self.assertNotIn("w/2.json", files)
        self.assertEqual(g.search_index([])["index.json"]["words"], [])

    def test_parse_attrs(self):
        self.assertEqual(self.g.parse_attrs("ID=a;Note=x%2Cy=z;flag"), {"ID": "a", "Note": "x,y=z"})

    def test_find_wants_exactly_one_file(self):
        d = os.path.join(self.tmp.name, "asm")
        os.makedirs(d)
        with self.assertRaises(SystemExit) as e:
            self.g.find(d, "_genomic.fna.gz")
        self.assertIn("expected one *_genomic.fna.gz", str(e.exception))
        open(os.path.join(d, "asm_genomic.fna.gz"), "w").close()
        self.assertEqual(self.g.find(d, "_genomic.fna.gz"), os.path.join(d, "asm_genomic.fna.gz"))

    def test_sequence_length_must_match_the_report(self):
        d = self.tmp.name
        fna = os.path.join(d, "short.fna.gz")
        with gzip.open(fna, "wt") as f:
            f.write(">NC_X\nACGT\n")
        seqs = os.path.join(d, "seqs")
        with quiet(), self.assertRaises(AssertionError):
            self.g.write_sequences(fna, [dict(name="x", acc="NC_X", length=5)], seqs)
        self.assertEqual(os.listdir(seqs), [], "a wrong-length sequence is not kept, not even as a temp file")

    def test_a_broken_download_is_an_error(self):
        d = os.path.join(self.tmp.name, "broken")
        os.makedirs(d)
        fna = os.path.join(d, "cut.fna.gz")
        with gzip.open(fna, "wt") as f:
            f.write(">NC_A\n" + "ACGT" * 5000 + "\n")
        with open(fna, "rb") as f:
            whole = f.read()
        with open(fna, "wb") as f:
            f.write(whole[: len(whole) // 2])  # a download cut off half way
        with quiet(), self.assertRaises((RuntimeError, AssertionError)):
            self.g.write_sequences(fna, [dict(name="a", acc="NC_A", length=20000)], os.path.join(d, "seq"))
        self.assertFalse(os.path.exists(os.path.join(d, "seq", "a.seq")))

    def test_unwanted_last_sequence_and_empty_protein_file(self):
        d = os.path.join(self.tmp.name, "last")
        fna, faa = os.path.join(d, "a.fna.gz"), os.path.join(d, "a.faa.gz")
        os.makedirs(d)
        with gzip.open(fna, "wt") as f:
            f.write(">NC_A\nAC\ngt\n>NT_UNWANTED\nNNNN\n")
        with gzip.open(faa, "wt") as f:
            f.write("")
        with quiet():
            self.g.write_sequences(fna, [dict(name="a", acc="NC_A", length=4)], os.path.join(d, "seq"))
        with open(os.path.join(d, "seq", "a.seq"), "rb") as f:
            self.assertEqual(f.read(), b"ACGT")
        self.assertEqual(os.listdir(os.path.join(d, "seq")), ["a.seq"], "no temporary files left behind")
        self.assertEqual(self.g.read_proteins(faa), {})


if __name__ == "__main__":
    unittest.main()
