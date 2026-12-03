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

#[cfg(test)]
mod tests {
    use super::*;
    use crate::zarr::read_u32_array;
    use std::path::PathBuf;

    /// A fresh, empty temporary folder for one test.
    fn tmp(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("evo-archaic-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }
    fn counts(dir: &Path, who: &str, chrom: &str, text: &str) {
        fs::create_dir_all(dir.join("counts").join(who)).unwrap();
        fs::write(dir.join("counts").join(who).join(format!("{chrom}.tsv")), text).unwrap();
    }

    #[test]
    fn levels_add_up_and_the_group_says_what_is_there() {
        let d = tmp("levels");
        // A: 25 windows of chromosome 21 with a gap (windows 3..=4 missing) and a blank line; and chromosome X.
        let mut a21 = String::new();
        for k in (0..25).filter(|k| !(3..=4).contains(k)) {
            a21 += &format!("21\t{k}\t{}\t{}\t{}\n", 1000 + k, k % 3, k % 2);
        }
        a21 += "\n";
        counts(&d, "A", "21", &a21);
        counts(&d, "A", "X", "X\t0\t7\t1\t0\n");
        // B: only 12 windows of 21, and no X
        counts(&d, "B", "21", &(0..12).map(|k| format!("21\t{k}\t5\t0\t1\n")).collect::<String>());
        let out = d.join("s.zarr");
        build(&d.join("counts"), &out, &["A", "B"], 1_000_000).unwrap();

        // 1 Mb windows: levels 1 Mb, then 10 Mb
        let group = fs::read_to_string(out.join("zarr.json")).unwrap();
        for want in [
            r#""individuals":["A","B"]"#,
            r#""chromosomes":["21","X"]"#,
            r#""levels":[{"path":"0","window":1000000},{"path":"1","window":10000000}]"#,
            r#""present":{"A":["21","X"],"B":["21"]}"#,
            r#""kind":"archaic-window-counts""#,
        ] {
            assert!(group.contains(want), "{want} missing from {group}");
        }
        assert!(!out.join("1").exists(), "chromosomes with no data are not written");

        let (shape, v) = read_u32_array(&out.join("21").join("0"));
        assert_eq!(shape, vec![2, 25, 3]);
        let at = |i: usize, k: usize, f: usize| v[(i * 25 + k) * 3 + f];
        assert_eq!((at(0, 0, 0), at(0, 2, 1), at(0, 24, 2)), (1000, 2, 0));
        assert_eq!((at(0, 3, 0), at(0, 4, 0)), (0, 0), "missing windows are zero");
        assert_eq!((at(1, 11, 0), at(1, 12, 0)), (5, 0), "B is padded to A's length");

        let (shape, v1) = read_u32_array(&out.join("21").join("1"));
        assert_eq!(shape, vec![2, 3, 3]);
        let want: u32 = (0..10).filter(|k| !(3..=4).contains(k)).map(|k| 1000 + k).sum();
        assert_eq!(v1[0], want, "level 1 window 0 of A sums level 0 windows 0..10");
        assert_eq!(v1[3 * 3], 50, "B's first ten windows");
        assert_eq!(v1[3 * 3 + 2 * 3], 0, "B has nothing past window 12");
        let (shape, vx) = read_u32_array(&out.join("X").join("0"));
        assert_eq!((shape, &vx[..]), (vec![2, 1, 3], &[7, 1, 0, 0, 0, 0][..]));
        fs::remove_dir_all(&d).unwrap();
    }

    #[test]
    fn a_small_window_gives_four_levels() {
        let d = tmp("small");
        counts(&d, "A", "22", "22\t0\t1\t0\t0\n22\t1500\t2\t0\t0\n");
        let out = d.join("s.zarr");
        build(&d.join("counts"), &out, &["A"], 10_000).unwrap();
        let group = fs::read_to_string(out.join("zarr.json")).unwrap();
        assert!(group.contains(r#"{"path":"3","window":10000000}"#), "{group}");
        let (shape, v) = read_u32_array(&out.join("22").join("0"));
        assert_eq!(shape, vec![1, 1501, 3]);
        assert_eq!((v[0], v[1500 * 3]), (1, 2));
        let meta = fs::read_to_string(out.join("22").join("0").join("zarr.json")).unwrap();
        assert!(meta.contains(r#""chunk_shape":[1,1024,3]"#), "inner chunks of 1,024 windows: {meta}");
        let (shape, v3) = read_u32_array(&out.join("22").join("3"));
        assert_eq!((shape, v3), (vec![1, 2, 3], vec![1, 0, 0, 2, 0, 0]));
        fs::remove_dir_all(&d).unwrap();
    }

    #[test]
    fn nobody_present_writes_an_empty_store() {
        let d = tmp("empty");
        fs::create_dir_all(d.join("counts")).unwrap();
        build(&d.join("counts"), &d.join("s.zarr"), &["A"], 1_000_000).unwrap();
        let group = fs::read_to_string(d.join("s.zarr").join("zarr.json")).unwrap();
        assert!(group.contains(r#""chromosomes":[]"#) && group.contains(r#""present":{}"#), "{group}");
        fs::remove_dir_all(&d).unwrap();
    }

    #[test]
    fn bad_count_files_are_refused_with_the_line_number() {
        let d = tmp("bad");
        for (name, text) in [("cols", "21\t0\t1\t2\n"), ("num", "21\t0\t1\tx\t3\n"), ("window", "21\t-1\t1\t2\t3\n")] {
            counts(&d, name, "21", &format!("21\t0\t1\t2\t3\n{text}"));
            let e = build(&d.join("counts"), &d.join("s.zarr"), &[name], 1_000_000).unwrap_err();
            assert_eq!(e.kind(), io::ErrorKind::InvalidData);
            assert!(e.to_string().contains("21.tsv:2: expected 5 numeric columns"), "{name}: {e}");
        }
        fs::remove_dir_all(&d).unwrap();
    }
}
