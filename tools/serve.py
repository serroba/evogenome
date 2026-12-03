#!/usr/bin/env python3
"""Local development server for the explorer.

  /            -> web/                      (the app)
  /data/...    -> $EVOGENOME_DATA_DIR/build/v0/   (genome files on the NAS)

Unlike `python -m http.server` it honours HTTP Range requests, which is how
the app reads a few hundred bases out of a 250 MB chromosome file. That is the
same mechanism the hosted version would use against object storage.

Listens on 127.0.0.1 only unless --lan is given; read-only, and refuses paths outside the two roots.
Usage: tools/serve.py [port] [--lan]   (default 8737)
"""

import mimetypes
import os
import re
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import unquote, urlsplit

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WEB = os.path.join(ROOT, "web")
DATA = os.path.join(os.environ.get("EVOGENOME_DATA_DIR", "/Volumes/home/evogenome-data"), "build", "v0")
mimetypes.add_type("text/javascript", ".js")
mimetypes.add_type("application/octet-stream", ".seq")


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def resolve(self):
        path = unquote(urlsplit(self.path).path)
        base, rel = (DATA, path[len("/data/") :]) if path.startswith("/data/") else (WEB, path.lstrip("/"))
        full = os.path.realpath(os.path.join(base, rel or "index.html"))
        if os.path.isdir(full):
            full = os.path.join(full, "index.html")
        inside = full == os.path.realpath(base) or full.startswith(os.path.realpath(base) + os.sep)
        return full if inside and os.path.isfile(full) else None

    def do_GET(self, head=False):
        full = self.resolve()
        if not full:
            body = b"Not found"
            self.send_response(404)
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            if not head:
                self.wfile.write(body)
            return
        size = os.path.getsize(full)
        start, end, status = 0, size - 1, 200
        m = re.fullmatch(r"bytes=(\d+)-(\d*)", self.headers.get("Range", ""))
        if m:
            start = int(m.group(1))
            end = min(int(m.group(2)) if m.group(2) else size - 1, size - 1)
            if start > end:
                self.send_response(416)
                self.send_header("Content-Range", f"bytes */{size}")
                self.send_header("Content-Length", "0")
                self.end_headers()
                return
            status = 206
        self.send_response(status)
        self.send_header("Content-Type", mimetypes.guess_type(full)[0] or "application/octet-stream")
        self.send_header("Content-Length", str(end - start + 1))
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Cache-Control", "no-cache")
        if status == 206:
            self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
        self.end_headers()
        if head:
            return
        with open(full, "rb") as f:
            f.seek(start)
            left = end - start + 1
            while left > 0:
                chunk = f.read(min(left, 1 << 16))
                if not chunk:
                    break
                self.wfile.write(chunk)
                left -= len(chunk)

    def do_HEAD(self):
        self.do_GET(head=True)

    def log_message(self, fmt, *args):
        if "-v" in sys.argv:
            super().log_message(fmt, *args)


if __name__ == "__main__":
    port = int(next((a for a in sys.argv[1:] if a.isdigit()), 8737))
    if not os.path.isdir(DATA):
        sys.exit(f"Data folder {DATA} not found - is the NAS mounted, and has pipeline/build_genome.py run?")
    # --lan: also answer other devices on the local network (a phone, say).
    # Read-only, no login: only use on a network you trust.
    host = "0.0.0.0" if "--lan" in sys.argv else "127.0.0.1"
    print(f"Explorer at http://{host}:{port}/   (data from {DATA})")
    ThreadingHTTPServer((host, port), Handler).serve_forever()
