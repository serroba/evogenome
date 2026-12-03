//! Builds the archaic window-count store: per chromosome, a pyramid of zoom levels.
//!
//!   <out>/zarr.json                    group: what the numbers mean, who is in it, which chromosomes each has
//!   <out>/<chrom>/zarr.json            group
//!   <out>/<chrom>/<level>/             uint32 array [individual, window, field]
//!
//! Level 0 is the counting window (for example 10 kb); each next level is 10 times wider, made by
//! adding up the level below. Fields: confident letters, letters where one copy differs from the
//! reference, letters where both copies differ.
//!
//! Input: <counts>/<individual>/<chrom>.tsv as written by `evo vcf count --window <size>`.

use crate::zarr::{js, write_group, write_u32_array};
use std::collections::BTreeMap;
use std::fs;
use std::io;
use std::path::Path;

pub const CHROMS: [&str; 23] =
    ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12", "13", "14", "15", "16", "17", "18", "19", "20", "21", "22", "X"];
const FIELDS: usize = 3;
const INNER_WINDOWS: u64 = 1024;
const ZOOM: u64 = 10;
const COARSEST: u64 = 10_000_000;

fn read_counts(path: &Path) -> io::Result<Vec<[u32; FIELDS]>> {
    let text = fs::read_to_string(path)?;
    let mut rows: Vec<[u32; FIELDS]> = Vec::new();
    for (n, line) in text.lines().enumerate().filter(|(_, l)| !l.trim().is_empty()) {
        let f: Vec<&str> = line.split('\t').collect();
        let bad = || io::Error::new(io::ErrorKind::InvalidData, format!("{}:{}: expected 5 numeric columns", path.display(), n + 1));
        if f.len() != 5 {
            return Err(bad());
        }
        let k: usize = f[1].parse().map_err(|_| bad())?;
        if rows.len() <= k {
            rows.resize(k + 1, [0; FIELDS]);
        }
        for i in 0..FIELDS {
            rows[k][i] = f[2 + i].parse().map_err(|_| bad())?;
        }
    }
    Ok(rows)
}

pub fn build(counts: &Path, out: &Path, individuals: &[&str], window: u64) -> io::Result<()> {
    let mut levels = vec![window];
    while levels.last().copied().unwrap_or(COARSEST) * ZOOM <= COARSEST {
        levels.push(levels.last().unwrap() * ZOOM);
    }
    let mut present: BTreeMap<&str, Vec<&str>> = BTreeMap::new();
    let mut chroms_written = Vec::new();
    let mut total = 0u64;
    for chrom in CHROMS {
        let per: Vec<Option<Vec<[u32; FIELDS]>>> = individuals
            .iter()
            .map(|who| {
                let p = counts.join(who).join(format!("{chrom}.tsv"));
                p.exists().then(|| read_counts(&p)).transpose()
            })
            .collect::<io::Result<_>>()?;
        if per.iter().all(Option::is_none) {
            continue;
        }
        for (who, rows) in individuals.iter().zip(&per) {
            if rows.is_some() {
                present.entry(who).or_default().push(chrom);
            }
        }
        let n0 = per.iter().flatten().map(Vec::len).max().unwrap_or(0) as u64;
        let dir = out.join(chrom);
        write_group(&dir, "{}")?;
        // level 0, then each coarser level by adding up groups of ZOOM windows
        let mut cur: Vec<Vec<[u32; FIELDS]>> = per
            .into_iter()
            .map(|r| {
                let mut r = r.unwrap_or_default();
                r.resize(n0 as usize, [0; FIELDS]);
                r
            })
            .collect();
        for (li, &size) in levels.iter().enumerate() {
            let n = cur[0].len() as u64;
            let flat: Vec<u32> = cur.iter().flat_map(|rows| rows.iter().flat_map(|f| f.iter().copied())).collect();
            let attrs = format!("{{\"window\":{size}}}");
            total += write_u32_array(
                &dir.join(li.to_string()),
                &[individuals.len() as u64, n, FIELDS as u64],
                &[1, INNER_WINDOWS.min(n.max(1)), FIELDS as u64],
                &["individual", "window", "field"],
                &attrs,
                &flat,
            )?;
            cur = cur
                .iter()
                .map(|rows| {
                    rows.chunks(ZOOM as usize)
                        .map(|g| {
                            g.iter().fold([0u32; FIELDS], |mut acc, f| {
                                for i in 0..FIELDS {
                                    acc[i] += f[i];
                                }
                                acc
                            })
                        })
                        .collect()
                })
                .collect();
        }
        chroms_written.push(chrom);
        eprintln!("chromosome {chrom}: {n0} windows of {window} letters");
    }
    let quoted = |v: &[&str]| v.iter().map(|s| js(s)).collect::<Vec<_>>().join(",");
    let present_json = present.iter().map(|(who, cs)| format!("{}:[{}]", js(who), quoted(cs))).collect::<Vec<_>>().join(",");
    let levels_json = levels.iter().enumerate().map(|(i, w)| format!("{{\"path\":\"{i}\",\"window\":{w}}}")).collect::<Vec<_>>().join(",");
    let attrs = format!(
        concat!(
            "{{\"evogenome\":{{\"kind\":\"archaic-window-counts\",\"version\":1,",
            "\"description\":\"Per window of the human reference: letters with a confident call (genotype quality 30 or more), letters where one of the two copies differs from the reference, and letters where both copies differ (single-letter sites only).\",",
            "\"reference\":\"hg19/GRCh37\",\"min_gq\":30,",
            "\"source\":\"MPI-EVA archaic genome VCFs (Prüfer et al. 2014, 2017; Meyer et al. 2012), *_mq25_mapab100 files\",",
            "\"individuals\":[{who}],\"fields\":[\"confident\",\"one_copy_differs\",\"both_copies_differ\"],",
            "\"chromosomes\":[{chroms}],\"levels\":[{levels}],\"present\":{{{present}}}}}}}"
        ),
        who = quoted(individuals),
        chroms = quoted(&chroms_written),
        levels = levels_json,
        present = present_json,
    );
    write_group(out, &attrs)?;
    eprintln!("wrote {} chromosomes, {:.1} MB of shards, to {}", chroms_written.len(), total as f64 / 1e6, out.display());
    Ok(())
}
