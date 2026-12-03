"""Where a built file came from: the exact input files and the exact code, recorded next to what was built.

Every build step adds a "provenance" object to the metadata it writes:

  {"built_utc": "...",
   "code": {"script": "pipeline/build_genome.py", "sha256": "...", "git": "<commit>" | null, "git_dirty": bool | null},
   "inputs": [{"file": "raw/ncbi/.../x_genomic.fna.gz", "bytes": 123, "md5": "...",
               "source_url": "https://..." | null, "retrieved_utc": "..." | null}, ...]}

An input's MD5, source and retrieval time come from the manifest.tsv the download scripts write next to each
download (they checked the MD5 against the provider's own when downloading), so nothing large is read again.
When no manifest lists the file at its current size (files fetched by hand, or files we built ourselves), the
MD5 is computed here and source_url and retrieved_utc are null.

The script's SHA-256 identifies the code even on the NAS, which runs copies of the scripts outside git.
Standard library only; runs on Python 3.8.
"""

import csv
import hashlib
import os
import subprocess
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def digest(path, algorithm):
    h = hashlib.new(algorithm)
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def manifest_row(path, data_dir):
    """The last manifest.tsv row describing `path`, looking in its folder and the folders above it (up to data_dir)."""
    path = os.path.abspath(path)
    stop = os.path.abspath(data_dir)
    d = os.path.dirname(path)
    while True:
        m = os.path.join(d, "manifest.tsv")
        if os.path.exists(m):
            rel = os.path.relpath(path, d).replace(os.sep, "/")
            with open(m, newline="") as f:
                rows = [r for r in csv.DictReader(f, delimiter="\t") if r.get("file") == rel]
            if rows:
                return rows[-1]
        if d == stop or os.path.dirname(d) == d:
            return None
        d = os.path.dirname(d)


def input_record(path, data_dir):
    size = os.path.getsize(path)
    rel = os.path.relpath(os.path.abspath(path), os.path.abspath(data_dir)).replace(os.sep, "/")
    row = manifest_row(path, data_dir)
    if row and row.get("bytes") == str(size) and row.get("md5"):
        return {"file": rel, "bytes": size, "md5": row["md5"], "source_url": row.get("source_url") or None,
                "retrieved_utc": row.get("retrieved_utc") or None}  # fmt: skip
    return {"file": rel, "bytes": size, "md5": digest(path, "md5"), "source_url": None, "retrieved_utc": None}


def git(*args):
    try:
        r = subprocess.run(["git", "-C", ROOT, *args], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=10)
    except (OSError, subprocess.SubprocessError):
        return None
    return r.stdout.decode().strip() if r.returncode == 0 else None


def code_record(script):
    script = os.path.abspath(script)
    # only this project's own repository counts (the scripts could be copied into some other one)
    top = git("rev-parse", "--show-toplevel")
    ours = top is not None and os.path.realpath(top) == os.path.realpath(ROOT)
    commit = git("rev-parse", "HEAD") if ours else None
    status = git("status", "--porcelain", "--", "pipeline") if commit else None
    dirty = None if status is None else status != ""
    return {"script": os.path.relpath(script, ROOT).replace(os.sep, "/"), "sha256": digest(script, "sha256"),
            "git": commit, "git_dirty": dirty}  # fmt: skip


def record(script, inputs, data_dir):
    """The provenance object for a file built by `script` from the files `inputs` (paths under data_dir)."""
    return {
        "built_utc": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "code": code_record(script),
        "inputs": [input_record(p, data_dir) for p in sorted(set(inputs))],
    }
