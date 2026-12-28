//! `evo build sex-chromosomes`: how the X and the Y differ between individual people, ancient and living.
//!
//! A woman has two X chromosomes, a man one X and one Y. So the X can be compared between everybody, and the Y
//! between men only. Everything is on hg19/GRCh37, which all the inputs share.
//!
//! X: the ancient genomes are read from their compact copies (`evo build calls`), at the letters the 1000 Genomes
//!    strict mask marks as reliable, leaving out the two ends (PAR1, PAR2) where the X and the Y still swap pieces
//!    and a man has two copies too. Living people are the 1000 Genomes panel, through the share of copies that
//!    carry each letter.
//! Y: genotypes published with Petr et al. (2020), Science 369:1653: one letter per man and the number of reads
//!    behind it, at the 6.9 million letters of the Y they targeted. As in the study, a letter counts when three
//!    reads or more cover it, and no more than the 98th percentile of that file (piled-up reads come from repeats).
//!    Living people are the present-day men of the same study, reported only as an average over all of them.
//!
//! For every two people, over the letters readable in both: the chance that one copy picked from each differs,
//! summed over those letters (a man has one copy, so for him it is simply his letter). A man's X or Y cannot hold
//! two different letters at one place, so such a call is left out as unreadable. How many there are is reported
//! for the X, where it tells women from men.
//! For a Neandertal, a Denisovan and living people together, with the chimpanzee's letter as the older one:
//! how many newer letters exactly two of the three share, which says who is closer to whom.
//!
//! Output: <build>/sex-chromosomes.json          everyone
//!         <build>/sex-chromosomes.public.json   without the people in PEOPLE marked `hold`, and without the
//!                                               sample names of living men
//! <build> is $EVOGENOME_DATA_DIR/build/v0. A person whose files are missing is left out, and the log says so.

use std::collections::HashMap;
use std::fs;
use std::io::{self, Write};
use std::path::{Path, PathBuf};

use serde_json::{json, Map, Value};

use crate::build_calls::thousands;
use crate::calls::{Calls, Held, References};
use crate::provenance;
use crate::three::{Living, Mask, People};
use crate::vcf::{self, Input, Source, MIN_GQ};

/// The ends of the X (0-based, end excluded, GRCh37) that pair with the Y.
const PAR_X: [(u64, u64); 2] = [(60_000, 2_699_520), (154_931_043, 155_260_560)];
const MIN_READS: u32 = 3;
const READS_QUANTILE: f64 = 0.98;
/// More rows than this share disagreeing with the reference letters means a different reference.
const MAX_MISMATCH: f64 = 0.001;
const LIVING: &str = "living";
const PHASE3: &str = "raw/1000genomes/phase3";
const ARCHIVE: &str = "raw/archaic-ychr/calls/data";

/// Where a man's Y letters are, under the data folder.
#[derive(Clone, Copy)]
enum YFile {
    /// One letter and its number of reads (GT:DP).
    Reads(&'static str),
    /// Two-letter genotypes with a quality (the MPI-EVA files).
    Quality(&'static str),
}

struct Person {
    id: &'static str,
    group: &'static str,
    male: bool,
    /// The folder of the person's compact copies, when the X is read.
    x: Option<&'static str>,
    y: Option<YFile>,
    /// Not in the public file: the people who made the data ask to publish on it first.
    hold: bool,
}

const fn person(id: &'static str, group: &'static str, male: bool, x: Option<&'static str>, y: Option<YFile>) -> Person {
    Person { id, group, male, x, y, hold: false }
}

const PEOPLE: [Person; 10] = [
    person("altai", "neandertal", false, Some("Altai"), None),
    person("vindija", "neandertal", false, Some("Vindija33.19"), None),
    person("mezmaiskaya2", "neandertal", true, None, Some(YFile::Reads("full_mez2.vcf.gz"))),
    person("spy94a", "neandertal", true, None, Some(YFile::Reads("full_spy1.vcf.gz"))),
    person("sidron1253", "neandertal", true, None, Some(YFile::Reads("lippold_elsidron2.vcf.gz"))),
    person("denisova3", "denisovan", false, Some("Denisova"), None),
    person("denisova4", "denisovan", true, None, Some(YFile::Reads("full_den4.vcf.gz"))),
    person("denisova8", "denisovan", true, None, Some(YFile::Reads("full_den8.vcf.gz"))),
    Person {
        hold: true,
        ..person(
            "denisova25",
            "denisovan",
            true,
            Some("Denisova25"),
            Some(YFile::Quality("raw/mpi-eva/VCF/Denisova25/Denisova25.chrY.L35MQ25.B30.map35_100.vcf.gz")),
        )
    },
    person("ustishim", "human", true, Some("Ust_Ishim"), Some(YFile::Reads("full_ustishim.vcf.gz"))),
];

fn invalid(msg: impl Into<String>) -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, msg.into())
}

// ---------- letters ----------

/// What one person carries at every compared position: UNREAD, or 1 + 4a + b for the letters a and b (0-3) of the
/// two copies (the same letter twice for a man).
type Track = Vec<u8>;
const UNREAD: u8 = 0;
/// Living people carry more than one letter here; see `Panel::mixed`.
const MIXED: u8 = 17;

fn index_of(letter: u8) -> Option<u8> {
    b"ACGT".iter().position(|&c| c == letter).map(|i| i as u8)
}

fn code(a: u8, b: u8) -> u8 {
    1 + 4 * a + b
}

fn one(letter: u8) -> u8 {
    index_of(letter).map_or(UNREAD, |i| code(i, i))
}

fn both(c: u8) -> [u8; 2] {
    [(c - 1) / 4, (c - 1) % 4]
}

/// C and T, or A and G: the changes that damage to old DNA can imitate.
fn transition(a: u8, b: u8) -> bool {
    a != b && (a + b).is_multiple_of(2)
}

/// How each letter is spread over the copies.
fn shares(c: u8) -> [f64; 4] {
    let mut f = [0.0; 4];
    for l in both(c) {
        f[l as usize] += 0.5;
    }
    f
}

/// The chance that one copy from each side differs, and the part of it that damage cannot imitate.
fn apart(a: &[f64; 4], b: &[f64; 4]) -> (f64, f64) {
    let (mut all, mut solid) = (0.0, 0.0);
    for (i, x) in a.iter().enumerate() {
        for (j, y) in b.iter().enumerate() {
            if i != j {
                all += x * y;
                if !transition(i as u8, j as u8) {
                    solid += x * y;
                }
            }
        }
    }
    (all, solid)
}

// ---------- the compared positions ----------

/// The compared positions of one chromosome: spans (0-based, end excluded) in order, numbered from 0 throughout.
struct Targets {
    spans: Vec<(u64, u64)>,
    first: Vec<usize>,
    n: usize,
}

impl Targets {
    fn new(spans: &[(u64, u64)], leave_out: &[(u64, u64)]) -> Targets {
        let mut kept: Vec<(u64, u64)> = Vec::new();
        for &(s, e) in spans {
            let mut s = s.max(kept.last().map_or(0, |k| k.1)); // spans may touch or overlap
            for &(a, b) in leave_out {
                if s < b && a < e {
                    if s < a {
                        kept.push((s, a));
                    }
                    s = b;
                }
            }
            if s < e {
                kept.push((s, e));
            }
        }
        let (mut first, mut n) = (Vec::with_capacity(kept.len()), 0);
        for &(s, e) in &kept {
            first.push(n);
            n += (e - s) as usize;
        }
        Targets { spans: kept, first, n }
    }

    /// Asks for positions in increasing order.
    fn walk(&self) -> Walk<'_> {
        Walk { t: self, i: 0 }
    }

    /// `letters` (byte i is position i + 1) at the compared positions.
    fn pick(&self, letters: &[u8]) -> Track {
        let at = |p: u64| letters.get(p as usize).map_or(UNREAD, |&c| one(c));
        self.spans.iter().flat_map(|&(s, e)| (s..e).map(at)).collect()
    }
}

struct Walk<'a> {
    t: &'a Targets,
    i: usize,
}

impl Walk<'_> {
    /// The number of 1-based position `pos`, if it is compared.
    fn at(&mut self, pos: u64) -> Option<usize> {
        let z = pos.checked_sub(1)?;
        while self.t.spans.get(self.i).is_some_and(|s| s.1 <= z) {
            self.i += 1;
        }
        let s = self.t.spans.get(self.i)?.0;
        (s <= z).then(|| self.t.first[self.i] + (z - s) as usize)
    }
}

// ---------- reading people ----------

/// One person's letters, and at how many compared positions a confident call holds two different letters.
struct Read {
    track: Track,
    two_letters: u64,
}

impl Read {
    fn letters(&self) -> u64 {
        self.track.iter().filter(|&&c| c != UNREAD).count() as u64
    }
}

/// The X from a compact copy.
fn read_calls(path: &Path, refs: &mut References, t: &Targets, male: bool) -> io::Result<Read> {
    let mut calls = Calls::open(&path.to_string_lossy(), refs)?;
    let reference = calls.reference_letters();
    let (mut walk, mut track, mut two_letters) = (t.walk(), vec![UNREAD; t.n], 0);
    while let Some(run) = calls.next_run()? {
        for pos in run.start..run.start + run.len {
            let Some(i) = walk.at(pos) else { continue };
            let r = reference.get((pos - 1) as usize).copied().unwrap_or(b'N');
            track[i] = match run.held {
                Held::Same => one(r),
                Held::Both(l) => one(l),
                Held::One(l) => {
                    two_letters += 1;
                    match (index_of(r), index_of(l)) {
                        (Some(a), Some(b)) if !male => code(a, b),
                        _ => UNREAD,
                    }
                }
                Held::Other => UNREAD,
            };
        }
    }
    Ok(Read { track, two_letters })
}

/// The value below which a share `q` of the numbers lies, between two of them if need be (as R's quantile()).
fn quantile(sorted: &[u32], q: f64) -> f64 {
    let Some(last) = sorted.len().checked_sub(1) else { return 0.0 };
    let h = last as f64 * q;
    let i = h.floor() as usize;
    let (a, b) = (f64::from(sorted[i]), f64::from(sorted[(i + 1).min(last)]));
    a + (h - h.floor()) * (b - a)
}

/// A man's Y from a VCF of either kind.
fn read_y(path: &Path, kind: YFile, t: &Targets, reference: &[u8]) -> io::Result<Read> {
    let mut rows = vcf::VcfRows::new(Input::open(&path.to_string_lossy())?);
    let (mut walk, mut two_letters, mut seen, mut wrong) = (t.walk(), 0, 0u64, 0u64);
    let (mut found, mut depths): (Vec<(usize, u8, u32)>, Vec<u32>) = (Vec::new(), Vec::new());
    let mut last = 0;
    while let Some(r) = rows.next_row()? {
        if rows.chrom() != b"Y" && rows.chrom() != b"chrY" {
            return Err(invalid(format!("{}: a row that is not on the Y", path.display())));
        }
        let first = r.pos > last;
        if r.pos < last {
            return Err(invalid(format!("{}: position {} comes after {last}", path.display(), r.pos)));
        }
        last = r.pos;
        let reads = r.gq as u32; // the last number of a GT:DP row
        if matches!(kind, YFile::Reads(_)) {
            depths.push(reads);
        }
        if !r.single || !first {
            continue;
        }
        if let Some(l) = reference.get((r.pos - 1) as usize).copied().filter(|&l| index_of(l).is_some()) {
            seen += 1;
            if l != r.reference {
                wrong += 1;
                continue;
            }
        }
        let Some(i) = walk.at(r.pos) else { continue };
        match kind {
            YFile::Reads(_) if matches!(r.g1, b'0' | b'1') => found.push((i, one(vcf::allele(r.g1, &r)), reads)),
            YFile::Quality(_) if r.gq >= MIN_GQ => {
                if r.g1 == r.g2 && matches!(r.g1, b'0' | b'1') {
                    found.push((i, one(vcf::allele(r.g1, &r)), MIN_READS));
                } else {
                    two_letters += 1;
                }
            }
            _ => {}
        }
    }
    Box::new(rows).finish()?;
    if wrong as f64 > seen as f64 * MAX_MISMATCH {
        return Err(invalid(format!("{}: {wrong} of {seen} letters disagree with the reference", path.display())));
    }
    depths.sort_unstable();
    let most = if depths.is_empty() { f64::INFINITY } else { quantile(&depths, READS_QUANTILE) };
    let mut track = vec![UNREAD; t.n];
    for (i, c, reads) in found {
        if reads >= MIN_READS && f64::from(reads) <= most {
            track[i] = c;
        }
    }
    Ok(Read { track, two_letters })
}

// ---------- living people ----------

/// The 1000 Genomes panel at the compared positions.
struct Panel {
    track: Track,
    /// Where the track says MIXED: the share of copies carrying each letter.
    mixed: HashMap<usize, [f64; 4]>,
}

fn read_panel(path: &Path, t: &Targets, reference: &[u8]) -> io::Result<Panel> {
    let mut people = People::open(&path.to_string_lossy())?;
    let (mut track, mut mixed) = (t.pick(reference), HashMap::new());
    let mut walk = t.walk();
    while let Some((pos, living)) = people.next_position()? {
        let Some(i) = walk.at(pos) else { continue };
        track[i] = match living {
            Living::Absent => continue,
            Living::Unclear => UNREAD,
            Living::Snp { reference: r, alt, ac, an } => match (index_of(r), index_of(alt)) {
                (Some(r), Some(a)) if track[i] == code(r, r) => {
                    let share = ac as f64 / an as f64;
                    let mut f = [0.0; 4];
                    f[r as usize] = 1.0 - share;
                    f[a as usize] = share;
                    mixed.insert(i, f);
                    MIXED
                }
                _ => UNREAD,
            },
        };
    }
    people.finish()?;
    Ok(Panel { track, mixed })
}

/// Living people as a group: a panel of letter shares, or separate men who are only ever averaged.
enum Group {
    Panel(Panel),
    Men(Vec<Track>),
}

impl Group {
    /// How the letters are spread among living people at compared position `i`; None where too few can be read.
    fn at(&self, i: usize) -> Option<[f64; 4]> {
        match self {
            Group::Panel(p) => match p.track[i] {
                UNREAD => None,
                MIXED => p.mixed.get(&i).copied(),
                c => Some(shares(c)),
            },
            Group::Men(men) => {
                let (mut f, mut n) = ([0.0; 4], 0);
                for c in men.iter().map(|m| m[i]).filter(|&c| c != UNREAD) {
                    f[both(c)[0] as usize] += 1.0;
                    n += 1;
                }
                (2 * n >= men.len() && n > 0).then(|| f.map(|x| x / f64::from(n as u32)))
            }
        }
    }
}

// ---------- comparing ----------

/// Letters compared, the sum of the chances that they differ, and the part damage cannot imitate.
#[derive(Clone, Copy, Default, Debug, PartialEq)]
struct Pair {
    compared: f64,
    differ: f64,
    solid: f64,
}

impl Pair {
    fn add(&mut self, (all, solid): (f64, f64)) {
        self.compared += 1.0;
        self.differ += all;
        self.solid += solid;
    }

    /// The average of several comparisons, weighted by their letters.
    fn mean(pairs: &[Pair]) -> Pair {
        let sum = |f: fn(&Pair) -> f64| pairs.iter().map(f).sum::<f64>() / pairs.len().max(1) as f64;
        Pair { compared: sum(|p| p.compared), differ: sum(|p| p.differ), solid: sum(|p| p.solid) }
    }
}

fn compare(a: &Track, b: &Track) -> Pair {
    let mut p = Pair::default();
    for (&x, &y) in a.iter().zip(b) {
        if x == UNREAD || y == UNREAD {
            continue;
        }
        if x == y && both(x)[0] == both(x)[1] {
            p.compared += 1.0;
        } else {
            p.add(apart(&shares(x), &shares(y)));
        }
    }
    p
}

fn compare_living(a: &Track, living: &Group) -> Pair {
    match living {
        Group::Men(men) => Pair::mean(&men.iter().map(|m| compare(a, m)).collect::<Vec<_>>()),
        Group::Panel(panel) => {
            let mut p = compare(a, &panel.fixed());
            for (&i, f) in &panel.mixed {
                if a[i] != UNREAD {
                    p.add(apart(&shares(a[i]), f));
                }
            }
            p
        }
    }
}

impl Panel {
    /// The track with only the letters everyone shares.
    fn fixed(&self) -> Track {
        self.track.iter().map(|&c| if c == MIXED { UNREAD } else { c }).collect()
    }
}

/// Two living people picked at random.
fn within_living(living: &Group) -> Pair {
    match living {
        Group::Men(men) => {
            let pairs: Vec<Pair> =
                (0..men.len()).flat_map(|i| (0..i).map(move |j| (i, j))).map(|(i, j)| compare(&men[i], &men[j])).collect();
            Pair::mean(&pairs)
        }
        Group::Panel(p) => {
            let mut all = Pair { compared: p.track.iter().filter(|&&c| c != UNREAD && c != MIXED).count() as f64, ..Pair::default() };
            for f in p.mixed.values() {
                all.add(apart(f, f));
            }
            all
        }
    }
}

/// Newer letters that exactly two of the three share, where all three and the chimpanzee can be read.
#[derive(Default, Debug, PartialEq)]
struct Shared {
    compared: u64,
    living_neandertal: f64,
    living_denisovan: f64,
    neandertal_denisovan: f64,
}

fn shared(nean: &Track, deni: &Track, living: &Group, chimp: &Track) -> Shared {
    let mut s = Shared::default();
    for i in 0..chimp.len() {
        if chimp[i] == UNREAD || nean[i] == UNREAD || deni[i] == UNREAD {
            continue;
        }
        if chimp[i] == nean[i] && nean[i] == deni[i] && matches!(living, Group::Panel(p) if p.track[i] == chimp[i]) {
            s.compared += 1; // the same letter in all four, as almost everywhere
            continue;
        }
        let Some(l) = living.at(i) else { continue };
        let (n, d, old) = (shares(nean[i]), shares(deni[i]), both(chimp[i])[0] as usize);
        let newer: Vec<usize> = (0..4).filter(|&k| k != old && (n[k] > 0.0 || d[k] > 0.0 || l[k] > 0.0)).collect();
        if newer.len() > 1 {
            continue; // three different letters
        }
        s.compared += 1;
        if let [k] = newer[..] {
            s.living_neandertal += l[k] * n[k] * (1.0 - d[k]);
            s.living_denisovan += l[k] * d[k] * (1.0 - n[k]);
            s.neandertal_denisovan += n[k] * d[k] * (1.0 - l[k]);
        }
    }
    s
}

// ---------- one chromosome ----------

struct Chromosome<'a> {
    name: &'static str,
    targets: usize,
    people: Vec<(&'a Person, Read)>,
    living: Option<Group>,
    chimp: Track,
}

fn round3(x: f64) -> f64 {
    (x * 1000.0).round() / 1000.0
}

fn pair_json(a: &str, b: &str, p: Pair) -> Option<Value> {
    (p.compared > 0.0).then(|| {
        json!({
            "a": a,
            "b": b,
            "compared": p.compared.round() as u64,
            "differ": round3(p.differ),
            "per_1000": round3(1000.0 * p.differ / p.compared),
            "transversions": round3(p.solid),
        })
    })
}

impl Chromosome<'_> {
    fn summary(&self, public: bool) -> Value {
        let people: Vec<&(&Person, Read)> = self.people.iter().filter(|(p, _)| !(public && p.hold)).collect();
        let read: Map<String, Value> = people
            .iter()
            .map(|(p, r)| {
                let mut v = json!({"letters": r.letters()});
                if self.name == "X" {
                    v["two_letters"] = json!(r.two_letters);
                }
                (p.id.to_string(), v)
            })
            .collect();
        let mut pairs = Vec::new();
        for (i, (p, r)) in people.iter().enumerate() {
            pairs.extend(people[..i].iter().filter_map(|(q, s)| pair_json(q.id, p.id, compare(&s.track, &r.track))));
        }
        if let Some(l) = &self.living {
            pairs.extend(people.iter().filter_map(|(p, r)| pair_json(p.id, LIVING, compare_living(&r.track, l))));
            pairs.extend(pair_json(LIVING, LIVING, within_living(l)));
        }
        let of = |group: &'static str| people.iter().filter(move |(p, _)| p.group == group);
        let mut triples = Vec::new();
        for (l, n, d) in self.living.iter().flat_map(|l| of("neandertal").flat_map(move |n| of("denisovan").map(move |d| (l, n, d)))) {
            let s = shared(&n.1.track, &d.1.track, l, &self.chimp);
            triples.push(json!({
                "neandertal": n.0.id,
                "denisovan": d.0.id,
                "compared": s.compared,
                "living_neandertal": round3(s.living_neandertal),
                "living_denisovan": round3(s.living_denisovan),
                "neandertal_denisovan": round3(s.neandertal_denisovan),
            }));
        }
        let men = match &self.living {
            Some(Group::Men(m)) => json!(m.len()),
            _ => Value::Null,
        };
        json!({"targets": self.targets, "living_men": men, "read": read, "pairs": pairs, "shared": triples})
    }
}

fn need(path: PathBuf) -> io::Result<PathBuf> {
    if path.exists() {
        Ok(path)
    } else {
        Err(io::Error::new(io::ErrorKind::NotFound, format!("{}: no such file", path.display())))
    }
}

/// The files of `dir` whose names start and end so, in order.
fn named(dir: &Path, start: &str, end: &str) -> Vec<PathBuf> {
    let mut found: Vec<PathBuf> = fs::read_dir(dir).map(|d| d.filter_map(|e| e.ok().map(|e| e.path())).collect()).unwrap_or_default();
    found.retain(|p| p.file_name().and_then(|n| n.to_str()).is_some_and(|n| n.starts_with(start) && n.ends_with(end)));
    found.sort();
    found
}

/// Files read, with whether the public file leaves them out: those of a person who is held back, and those of
/// living men, whose sample names would say who stands behind the average.
type Inputs = Vec<(PathBuf, bool)>;

fn chromosome_x(data: &Path, inputs: &mut Inputs, log: &mut impl Write) -> io::Result<Chromosome<'static>> {
    let build = data.join("build/v0");
    let reference = need(build.join("reference/GRCh37/X.bin"))?;
    let mask = need(data.join(PHASE3).join("20141020.strict_mask.whole_genome.bed"))?;
    let chimp = need(build.join("three/chimp/X.bin"))?;
    let targets = Targets::new(Mask::load(&mask.to_string_lossy(), b"X")?.spans(), &PAR_X);
    let mut refs = References::new(&build.join("reference/GRCh37"));
    let mut people = Vec::new();
    for p in &PEOPLE {
        let Some(folder) = p.x else { continue };
        let path = build.join("calls").join(folder).join("X.calls");
        if !path.exists() {
            writeln!(log, "X: {} is left out, no {}", p.id, path.display())?;
            continue;
        }
        let read = read_calls(&path, &mut refs, &targets, p.male)?;
        writeln!(log, "X: {}: {} letters, {} with two different letters", p.id, thousands(read.letters()), thousands(read.two_letters))?;
        people.push((p, read));
        inputs.push((path, p.hold));
    }
    let letters = fs::read(&reference)?;
    let living = match named(&data.join(PHASE3), "ALL.chrX.phase3_", ".genotypes.vcf.gz").pop() {
        Some(path) => {
            let panel = read_panel(&path, &targets, &letters)?;
            inputs.push((path, false));
            Some(Group::Panel(panel))
        }
        None => None,
    };
    let chimp_letters = targets.pick(&fs::read(&chimp)?);
    inputs.extend([reference, mask, chimp].map(|p| (p, false)));
    Ok(Chromosome { name: "X", targets: targets.n, people, living, chimp: chimp_letters })
}

fn chromosome_y(data: &Path, inputs: &mut Inputs, log: &mut impl Write) -> io::Result<Chromosome<'static>> {
    let build = data.join("build/v0");
    let archive = data.join(ARCHIVE);
    let reference = need(build.join("reference/GRCh37/Y.bin"))?;
    let chimp = need(build.join("three/chimp/Y.bin"))?;
    let bed = need(archive.join("coord/capture_full.bed"))?;
    let targets = Targets::new(Mask::load(&bed.to_string_lossy(), b"Y")?.spans(), &[]);
    let letters = fs::read(&reference)?;
    let mut people = Vec::new();
    for p in &PEOPLE {
        let Some(kind) = p.y else { continue };
        let path = match kind {
            YFile::Reads(name) => archive.join("vcf").join(name),
            YFile::Quality(file) => data.join(file),
        };
        if !path.exists() {
            writeln!(log, "Y: {} is left out, no {}", p.id, path.display())?;
            continue;
        }
        let read = read_y(&path, kind, &targets, &letters)?;
        writeln!(log, "Y: {}: {} letters", p.id, thousands(read.letters()))?;
        people.push((p, read));
        inputs.push((path, p.hold));
    }
    let mut men = Vec::new();
    for path in named(&archive.join("vcf"), "full_S_", ".vcf.gz") {
        men.push(read_y(&path, YFile::Reads(""), &targets, &letters)?.track);
        inputs.push((path, true));
    }
    writeln!(log, "Y: {} living men, only as an average", men.len())?;
    let chimp_letters = targets.pick(&fs::read(&chimp)?);
    inputs.extend([reference, chimp, bed].map(|p| (p, false)));
    let living = (men.len() > 1).then_some(Group::Men(men));
    Ok(Chromosome { name: "Y", targets: targets.n, people, living, chimp: chimp_letters })
}

/// Builds both files under <data>/build/v0.
pub fn run(data: &Path, log: &mut impl Write) -> io::Result<()> {
    let mut inputs = Inputs::new();
    let chromosomes = [chromosome_x(data, &mut inputs, log)?, chromosome_y(data, &mut inputs, log)?];
    for (file, public) in [("sex-chromosomes.json", false), ("sex-chromosomes.public.json", true)] {
        let known = |p: &&Person| !(public && p.hold) && chromosomes.iter().any(|c| c.people.iter().any(|(q, _)| q.id == p.id));
        let people: Vec<Value> = PEOPLE
            .iter()
            .filter(known)
            .map(|p| json!({"id": p.id, "group": p.group, "sex": if p.male { "male" } else { "female" }}))
            .collect();
        let files: Vec<PathBuf> = inputs.iter().filter(|(_, private)| !(public && *private)).map(|(p, _)| p.clone()).collect();
        let out = json!({
            "built_utc": provenance::utc_now(),
            "reference": "hg19/GRCh37",
            "people": people,
            "chromosomes": chromosomes.iter().map(|c| (c.name.to_string(), c.summary(public))).collect::<Map<_, _>>(),
            "provenance": provenance::record("evo build sex-chromosomes", &files, data)?,
        });
        let dest = data.join("build/v0").join(file);
        let part = dest.with_extension("part");
        fs::write(&part, serde_json::to_string(&out).map_err(io::Error::other)?)?;
        fs::rename(&part, &dest)?;
        writeln!(log, "wrote {}: {} people", dest.display(), people.len())?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::gzip::gzip;

    fn tmp(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("evo-sex-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }

    fn put(path: &Path, bytes: &[u8]) {
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, bytes).unwrap();
    }

    fn track(letters: &str) -> Track {
        letters.bytes().map(one).collect()
    }

    const HEAD: &str = "##fileformat=VCFv4.1\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tS\n";

    /// A Y file of the study: `letters` from position 1 on, `.` for no row, with the same number of reads throughout.
    fn reads(reference: &str, letters: &str, n: u32) -> Vec<u8> {
        let rows: String = reference
            .chars()
            .zip(letters.chars())
            .enumerate()
            .filter(|(_, (_, l))| *l != '.')
            .map(|(i, (r, l))| {
                let (alt, gt) = if r == l { ('.', 0) } else { (l, 1) };
                format!("Y\t{}\t.\t{r}\t{alt}\t.\t.\t.\tGT:DP\t{gt}:{n}\n", i + 1)
            })
            .collect();
        gzip(format!("{HEAD}{rows}").as_bytes())
    }

    /// Twenty letters of X from position 2,699,521 on (the first after PAR1), and twenty of Y from position 1.
    ///               0         1
    ///               01234567890123456789
    const X: &str = "ACGTACGTACGTACGTACGT";
    const Y: &str = "ACGTACGTACGTACGTACGT";
    const X0: usize = 2_699_520;

    /// One compact copy of the X, from the letters of the two copies.
    fn plant_x(d: &Path, who: &str, first: &str, second: &str) {
        let rows: String = (0..X.len())
            .filter(|&i| &first[i..=i] != ".")
            .map(|i| {
                let (r, a, b) = (&X[i..=i], &first[i..=i], &second[i..=i]);
                let alt = [a, b].into_iter().find(|&l| l != r).unwrap_or(".");
                format!("X\t{}\t.\t{r}\t{alt}\t.\t.\t.\tGT:GQ\t{}/{}:50\n", X0 + i + 1, u8::from(a != r), u8::from(b != r))
            })
            .collect();
        // one row inside PAR1, where everybody would differ if it counted
        let rows = format!("X\t100000\t.\tA\tC\t.\t.\t.\tGT:GQ\t0/1:50\n{rows}");
        let build = d.join("build/v0");
        let mut report = Vec::new();
        crate::calls::compact(
            format!("{HEAD}{rows}").as_bytes(),
            &build.join("reference/GRCh37"),
            &build.join("calls").join(who),
            &mut report,
        )
        .unwrap();
    }

    fn plant(d: &Path) {
        let build = d.join("build/v0");
        let mut x = vec![b'N'; X0];
        x[99_999] = b'A';
        x.extend(X.bytes());
        put(&build.join("reference/GRCh37/X.bin"), &x);
        put(&build.join("three/chimp/X.bin"), &x);
        put(&build.join("reference/GRCh37/Y.bin"), Y.as_bytes());
        put(&build.join("three/chimp/Y.bin"), Y.as_bytes());
        put(
            &d.join(PHASE3).join("20141020.strict_mask.whole_genome.bed"),
            format!("chrX\t90000\t{}\nchrX\t{}\t{}\n", X0 + 10, X0 + 10, X0 + 20).as_bytes(),
        );
        // half of the living carry T at the first letter; the second letter has three forms, so it is left out
        put(
            &d.join(PHASE3).join("ALL.chrX.phase3_test.genotypes.vcf.gz"),
            &gzip(
                format!(
                    "{HEAD}X\t100000\t.\tA\tC\t.\t.\tAC=1;AN=2\tGT\t0\nX\t{}\t.\tA\tT\t.\t.\tAC=2;AN=4\tGT\t0\nX\t{}\t.\tC\tA,G\t.\t.\tAC=1,1;AN=4\tGT\t0\n",
                    X0 + 1,
                    X0 + 2
                )
                .as_bytes(),
            ),
        );
        //                       ACGTACGTACGTACGTACGT
        plant_x(d, "Altai", "ACGTACGTACGTACGTACGA", "ACGTACGTACGTACGTACTA"); // T>A on both, G>T on one
        plant_x(d, "Denisova", "ACGTACGTACGTACGTACGA", "ACGTACGTACGTACGTACGA"); // T>A on both
        plant_x(d, "Denisova25", "ACGTACGTACGTACGTACG.", "ACGTACGTACGTACGTACG.");
        plant_x(d, "Ust_Ishim", "ACCTACGTACGTACGTACGT", "ACCTACGTACGTACGTACTT"); // G>C; a man's G/T cannot be

        let vcf = d.join(ARCHIVE).join("vcf");
        put(&d.join(ARCHIVE).join("coord/capture_full.bed"), b"Y\t0\t18\n");
        //                                          ACGTACGTACGTACGTACGT
        put(&vcf.join("full_mez2.vcf.gz"), &reads(Y, "TCGTACGTACGTACGTACGT", 5)); // A>T, as the living
        put(&vcf.join("full_spy1.vcf.gz"), &reads(Y, "TTTTTTTTTTTTTTTTTTTT", 2)); // too few reads
        put(&vcf.join("full_den8.vcf.gz"), &reads(Y, "ATGTACGTACGTACGTACAA", 4)); // C>T; the last two are outside
        put(&vcf.join("full_ustishim.vcf.gz"), &reads(Y, "TCGTACGTACGTACGTAC..", 9));
        put(&vcf.join("full_S_One-1.vcf.gz"), &reads(Y, "TCGTACGTACGTACGTAC..", 20));
        put(&vcf.join("full_S_Two-1.vcf.gz"), &reads(Y, "TCCTACGTACGTACGTAC..", 20));
        let q = |pos: usize, r: &str, alt: &str, gt: &str, gq: u32| format!("Y\t{pos}\t.\t{r}\t{alt}\t.\t.\t.\tGT:DP:GQ\t{gt}:7:{gq}\n");
        let rows = [q(1, "A", "T", "1/1", 40), q(2, "C", "T", "0/1", 40), q(3, "G", ".", "0/0", 10), q(4, "T", ".", "0/0", 30)].concat();
        put(&d.join("raw/mpi-eva/VCF/Denisova25/Denisova25.chrY.L35MQ25.B30.map35_100.vcf.gz"), &gzip(format!("{HEAD}{rows}").as_bytes()));
    }

    fn pair<'a>(c: &'a Value, a: &str, b: &str) -> &'a Value {
        c["pairs"].as_array().unwrap().iter().find(|p| p["a"] == a && p["b"] == b).unwrap_or_else(|| panic!("no {a}-{b}"))
    }

    #[test]
    fn compares_everyone_on_the_x_and_men_on_the_y() {
        let d = tmp("run");
        plant(&d);
        let mut log = Vec::new();
        run(&d, &mut log).unwrap();
        let log = String::from_utf8(log).unwrap();
        assert!(log.contains("X: vindija is left out") && log.contains("Y: denisova4 is left out"), "{log}");
        assert!(log.contains("Y: 2 living men, only as an average"), "{log}");
        let v: Value = serde_json::from_slice(&fs::read(d.join("build/v0/sex-chromosomes.json")).unwrap()).unwrap();
        let (x, y) = (&v["chromosomes"]["X"], &v["chromosomes"]["Y"]);

        // the ten thousand letters inside PAR1 do not count
        assert_eq!(x["targets"], 20);
        assert_eq!(x["read"]["altai"], json!({"letters": 20, "two_letters": 1}));
        assert_eq!(x["read"]["ustishim"], json!({"letters": 19, "two_letters": 1}), "a man's two-letter call is not read");
        // Altai's one odd copy makes half a difference, and G against T is not a change damage makes
        let p = pair(x, "altai", "denisova3");
        assert_eq!(
            (&p["compared"], &p["differ"], &p["per_1000"], &p["transversions"]),
            (&json!(20), &json!(0.5), &json!(25.0), &json!(0.5))
        );
        // Denisova against Ust'-Ishim: G>C and T>A over 19 letters
        assert_eq!(pair(x, "denisova3", "ustishim")["differ"], 2.0);
        // against living people: the three-form letter is out, half of them carry T at the first, all carry the last T
        let p = pair(x, "denisova3", LIVING);
        assert_eq!((&p["compared"], &p["differ"]), (&json!(19), &json!(1.5)));
        assert_eq!(pair(x, LIVING, LIVING)["differ"], 0.5);
        // the Neandertal and the Denisovan share the newer A at the end, which no living person has
        let s = x["shared"].as_array().unwrap().iter().find(|s| s["denisovan"] == "denisova3").unwrap();
        assert_eq!((&s["compared"], &s["neandertal_denisovan"], &s["living_neandertal"]), (&json!(19), &json!(1.0), &json!(0.0)));

        assert_eq!((&y["targets"], &y["living_men"]), (&json!(18), &json!(2)));
        assert!(y["read"].get("altai").is_none(), "a woman has no Y");
        assert_eq!(y["read"]["spy94a"], json!({"letters": 0}), "two reads are too few");
        assert_eq!(y["read"]["denisova25"], json!({"letters": 2}), "a two-letter call and a poor one are not read");
        // Mezmaiskaya 2 is like the first living man and one letter from the second; Denisova 8 is two and three away
        assert_eq!(pair(y, "mezmaiskaya2", LIVING)["differ"], 0.5);
        assert_eq!(pair(y, "denisova8", LIVING)["differ"], 2.5);
        assert_eq!(pair(y, "mezmaiskaya2", "denisova8")["transversions"], 1.0, "C against T could be damage");
        assert_eq!(pair(y, LIVING, LIVING)["differ"], 1.0);
        let s =
            y["shared"].as_array().unwrap().iter().find(|s| s["neandertal"] == "mezmaiskaya2" && s["denisovan"] == "denisova8").unwrap();
        assert_eq!((&s["living_neandertal"], &s["neandertal_denisovan"], &s["living_denisovan"]), (&json!(1.0), &json!(0.0), &json!(0.0)));
        assert!(!y["pairs"].as_array().unwrap().iter().any(|p| p["a"] == "spy94a" || p["b"] == "spy94a"), "nothing to compare");
        fs::remove_dir_all(d).unwrap();
    }

    #[test]
    fn the_public_file_leaves_out_whoever_is_held_back() {
        let d = tmp("public");
        plant(&d);
        run(&d, &mut Vec::new()).unwrap();
        let all = fs::read_to_string(d.join("build/v0/sex-chromosomes.json")).unwrap();
        let public = fs::read_to_string(d.join("build/v0/sex-chromosomes.public.json")).unwrap();
        assert!(all.contains("denisova25") && all.contains("Denisova25.chrY"));
        assert!(!public.to_lowercase().contains("denisova25") && !public.contains("Den25"), "not even among the inputs");
        assert!(public.contains("denisova8") && public.contains("full_den8.vcf.gz"));
        assert!(all.contains("full_S_One-1.vcf.gz") && !public.contains("full_S_"), "no living man by name");
        assert!(public.contains("\"living_men\":2"));
        fs::remove_dir_all(d).unwrap();
    }

    #[test]
    fn missing_or_wrong_files_stop_the_step() {
        let d = tmp("bad");
        let go = |d: &Path| run(d, &mut Vec::new()).unwrap_err().to_string();
        assert!(go(&d).contains("X.bin: no such file"));
        plant(&d);
        let y = d.join(ARCHIVE).join("vcf/full_mez2.vcf.gz");
        put(&y, &reads("CATGCATGCATGCATGCATG", "CATGCATGCATGCATGCATG", 5));
        assert!(go(&d).contains("20 of 20 letters disagree with the reference"));
        let row = |c: &str, pos: u32| format!("{c}\t{pos}\t.\tA\t.\t.\t.\t.\tGT:DP\t0:5\n");
        put(&y, &gzip((row("Y", 5) + &row("Y", 1)).as_bytes()));
        assert!(go(&d).contains("position 1 comes after 5"));
        put(&y, &gzip(row("X", 5).as_bytes()));
        assert!(go(&d).contains("not on the Y"));
        fs::remove_dir_all(d).unwrap();
    }

    #[test]
    fn without_living_people_the_ancient_are_still_compared() {
        let d = tmp("alone");
        plant(&d);
        fs::remove_file(d.join(PHASE3).join("ALL.chrX.phase3_test.genotypes.vcf.gz")).unwrap();
        fs::remove_file(d.join(ARCHIVE).join("vcf/full_S_One-1.vcf.gz")).unwrap();
        run(&d, &mut Vec::new()).unwrap();
        let v: Value = serde_json::from_slice(&fs::read(d.join("build/v0/sex-chromosomes.json")).unwrap()).unwrap();
        for c in ["X", "Y"] {
            let c = &v["chromosomes"][c];
            assert!(!c["pairs"].as_array().unwrap().is_empty() && !c.to_string().contains(LIVING_PAIR), "{c}");
            assert_eq!(c["shared"], json!([]));
        }
        fs::remove_dir_all(d).unwrap();
    }
    const LIVING_PAIR: &str = "\"living\"";

    #[test]
    fn compared_positions_are_numbered_across_spans() {
        let t = Targets::new(&[(0, 5), (3, 8), (10, 20), (30, 31)], &[(12, 15), (19, 40)]);
        assert_eq!(t.spans, [(0, 5), (5, 8), (10, 12), (15, 19)]);
        assert_eq!(t.n, 14);
        let mut w = t.walk();
        assert_eq!(
            [0, 1, 8, 9, 11, 13, 16, 19, 20, 99].map(|p| w.at(p)),
            [None, Some(0), Some(7), None, Some(8), None, Some(10), Some(13), None, None]
        );
        assert_eq!(t.pick(b"ACGTNACGTACG").len(), 14);
    }

    #[test]
    fn the_read_limit_matches_the_studys() {
        // R: quantile(c(1, 2, 3, 4), 0.98) is 3.94, and quantile(5, 0.98) is 5
        assert!((quantile(&[1, 2, 3, 4], 0.98) - 3.94).abs() < 1e-9);
        assert_eq!((quantile(&[5], 0.98), quantile(&[], 0.98)), (5.0, 0.0));
    }

    #[test]
    fn living_men_are_read_where_half_of_them_can_be() {
        let men = Group::Men(vec![track("AAN"), track("ACN"), track("ANG"), track("ANN")]);
        assert_eq!(men.at(0), Some([1.0, 0.0, 0.0, 0.0]));
        assert_eq!(men.at(1), Some([0.5, 0.5, 0.0, 0.0]));
        assert_eq!(men.at(2), None);
        assert_eq!(Group::Men(Vec::new()).at(0), None);
    }

    #[test]
    fn a_position_with_three_letters_tells_nothing_about_sharing() {
        let panel = Panel { track: track("AAN"), mixed: HashMap::new() };
        let s = shared(&track("CCA"), &track("GCA"), &Group::Panel(panel), &track("AAA"));
        assert_eq!(s, Shared { compared: 1, neandertal_denisovan: 1.0, ..Shared::default() });
    }

    #[test]
    fn damage_can_only_imitate_two_kinds_of_change() {
        let kinds: Vec<(u8, u8)> = (0..4).flat_map(|a| (0..4).map(move |b| (a, b))).filter(|&(a, b)| transition(a, b)).collect();
        assert_eq!(kinds, [(0, 2), (1, 3), (2, 0), (3, 1)]);
    }
}
