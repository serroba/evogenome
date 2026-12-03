"""Tests for tools/serve.py: the local server must serve both roots, honour Range, and never leave its roots.

Runs the real server on a free localhost port in a background thread.
Run: python3 -I -m unittest discover -s tests/python
"""

import contextlib
import http.client
import http.server
import importlib
import io
import os
import runpy
import sys
import tempfile
import threading
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SCRIPT = os.path.join(ROOT, "tools", "serve.py")
sys.path.insert(0, os.path.join(ROOT, "tools"))

SEQ = b"ACGT" * 2500  # 10,000 letters


class Server(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        t = cls.tmp.name
        web, data = os.path.join(t, "web"), os.path.join(t, "data", "build", "v0")
        for d in (os.path.join(web, "js"), os.path.join(web, "empty"), os.path.join(data, "human", "seq")):
            os.makedirs(d)
        files = {
            os.path.join(web, "index.html"): b"<!doctype html><title>home</title>",
            os.path.join(web, "js", "app.js"): b"export {};",
            os.path.join(web, "js", "index.html"): b"js index",
            os.path.join(web, "style.css"): b"body{}",
            os.path.join(web, "blob.zzqq"): b"?",
            os.path.join(web, "nothing.txt"): b"",
            os.path.join(data, "catalog.json"): b"[]",
            os.path.join(data, "human", "seq", "1.seq"): SEQ,
            os.path.join(t, "secret.txt"): b"outside both roots",
        }
        for p, body in files.items():
            with open(p, "wb") as f:
                f.write(body)
        os.symlink(os.path.join(t, "secret.txt"), os.path.join(web, "leak.txt"))  # points outside the root
        os.symlink(os.path.join(web, "style.css"), os.path.join(web, "alias.css"))  # stays inside: fine
        os.environ["EVOGENOME_DATA_DIR"] = os.path.join(t, "data")
        sys.modules.pop("serve", None)
        cls.serve = importlib.import_module("serve")
        cls.serve.WEB = web  # the app folder is fixed next to the script; point it at the test folder
        cls.httpd = http.server.ThreadingHTTPServer(("127.0.0.1", 0), cls.serve.Handler)
        cls.port = cls.httpd.server_address[1]
        cls.thread = threading.Thread(target=cls.httpd.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.httpd.shutdown()
        cls.httpd.server_close()
        cls.thread.join()
        cls.tmp.cleanup()

    def get(self, path, method="GET", headers=None):
        """Sends the path exactly as given (no client-side clean-up of .. or %2e)."""
        c = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        try:
            c.request(method, path, headers=headers or {})
            r = c.getresponse()
            return r.status, dict(r.getheaders()), r.read()
        finally:
            c.close()

    def test_data_folder_is_read_from_the_environment(self):
        self.assertEqual(self.serve.DATA, os.path.join(self.tmp.name, "data", "build", "v0"))

    def test_app_and_data_files_with_their_types(self):
        for path, body, kind in [
            ("/", b"<!doctype html><title>home</title>", "text/html"),
            ("/js/app.js", b"export {};", "text/javascript"),
            ("/style.css", b"body{}", "text/css"),
            ("/data/catalog.json", b"[]", "application/json"),
            ("/data/human/seq/1.seq", SEQ, "application/octet-stream"),
            ("/blob.zzqq", b"?", "application/octet-stream"),
            ("/js/app.js?v=3#top", b"export {};", "text/javascript"),
            ("/alias.css", b"body{}", "text/css"),
        ]:
            status, h, got = self.get(path)
            self.assertEqual(status, 200, path)
            self.assertEqual(got, body, path)
            self.assertEqual(h["Content-Type"], kind, path)
            self.assertEqual(h["Content-Length"], str(len(body)), path)
            self.assertEqual(h["Accept-Ranges"], "bytes")
            self.assertEqual(h["Cache-Control"], "no-cache")

    def test_a_folder_serves_its_index(self):
        self.assertEqual(self.get("/js/")[2], b"js index")
        self.assertEqual(self.get("/js")[2], b"js index")
        self.assertEqual(self.get("/empty/")[0], 404, "a folder without index.html")

    def test_an_empty_file(self):
        status, h, body = self.get("/nothing.txt")
        self.assertEqual((status, h["Content-Length"], body), (200, "0", b""))

    def test_head_sends_headers_only(self):
        status, h, body = self.get("/data/human/seq/1.seq", "HEAD")
        self.assertEqual((status, h["Content-Length"], body), (200, "10000", b""))
        status, h, body = self.get("/data/human/seq/1.seq", "HEAD", {"Range": "bytes=10-19"})
        self.assertEqual((status, h["Content-Range"], body), (206, "bytes 10-19/10000", b""))
        status, h, body = self.get("/missing", "HEAD")
        self.assertEqual((status, body), (404, b""))

    def test_ranges(self):
        cases = [
            ("bytes=0-3", 206, SEQ[0:4], "bytes 0-3/10000"),
            ("bytes=4097-4200", 206, SEQ[4097:4201], "bytes 4097-4200/10000"),
            ("bytes=9990-", 206, SEQ[9990:], "bytes 9990-9999/10000"),
            ("bytes=9990-20000", 206, SEQ[9990:], "bytes 9990-9999/10000"),  # end past the file: cut to it
        ]
        for rng, status, body, content_range in cases:
            got_status, h, got = self.get("/data/human/seq/1.seq", headers={"Range": rng})
            self.assertEqual((got_status, got, h["Content-Range"]), (status, body, content_range), rng)
            self.assertEqual(h["Content-Length"], str(len(body)), rng)

    def test_ranges_it_cannot_satisfy_or_does_not_understand(self):
        for rng in ("bytes=10000-", "bytes=50-10"):
            status, h, body = self.get("/data/human/seq/1.seq", headers={"Range": rng})
            self.assertEqual(
                (status, h["Content-Range"], h["Content-Length"], body), (416, "bytes */10000", "0", b""), rng
            )
        for rng in ("bytes=-5", "items=0-3", "bytes=0-3,8-9", "nonsense"):  # not supported: the whole file instead
            status, h, body = self.get("/data/human/seq/1.seq", headers={"Range": rng})
            self.assertEqual((status, len(body)), (200, 10000), rng)
            self.assertNotIn("Content-Range", h)

    def test_missing_files(self):
        for path in ("/nope.html", "/data/nope.json", "/data/", "/data"):
            status, h, body = self.get(path)
            self.assertEqual((status, body), (404, b"Not found"), path)

    def test_never_leaves_its_two_roots(self):
        attempts = [
            "/../secret.txt",
            "/js/../../secret.txt",
            "/%2e%2e/secret.txt",
            "/%2E%2E%2Fsecret.txt",
            "/..%2fsecret.txt",
            "/data/../../../secret.txt",
            "/data/%2e%2e/%2e%2e/%2e%2e/secret.txt",
            "/data/..%2f..%2f..%2fsecret.txt",
            "//etc/passwd",
            "/%2Fetc%2Fpasswd",
            "/data//etc/passwd",
            "/leak.txt",  # a symlink inside the root that points outside it
            f"/{self.tmp.name}/secret.txt",
            "/data/../index.html",  # from the data root into the web root is still refused
        ]
        for path in attempts:
            status, _, body = self.get(path)
            self.assertEqual(status, 404, path)
            self.assertNotIn(b"outside both roots", body, path)
            self.assertNotIn(b"root:", body, path)

    def test_quiet_unless_asked_to_log(self):
        argv = sys.argv
        try:
            for flags, logged in (([], False), (["-v"], True)):
                sys.argv = ["serve.py", *flags]
                err = io.StringIO()
                with contextlib.redirect_stderr(err):
                    self.get("/style.css")
                self.assertEqual('"GET /style.css HTTP/1.1" 200' in err.getvalue(), logged, flags)
        finally:
            sys.argv = argv


class CommandLine(unittest.TestCase):
    """The __main__ block: port, host and the data-folder check, without actually serving."""

    def run_script(self, *args, data_dir):
        started = []

        class FakeServer:
            def __init__(self, address, handler):
                started.append(address)

            def serve_forever(self):
                pass

        real, argv = http.server.ThreadingHTTPServer, sys.argv
        http.server.ThreadingHTTPServer = FakeServer
        os.environ["EVOGENOME_DATA_DIR"] = data_dir
        sys.argv = [SCRIPT, *args]
        try:
            with contextlib.redirect_stdout(io.StringIO()) as out:
                runpy.run_path(SCRIPT, run_name="__main__")
        finally:
            http.server.ThreadingHTTPServer, sys.argv = real, argv
        return started, out.getvalue()

    def test_listens_on_localhost_by_default_and_on_the_lan_only_when_asked(self):
        with tempfile.TemporaryDirectory() as tmp:
            os.makedirs(os.path.join(tmp, "build", "v0"))
            self.assertEqual(self.run_script(data_dir=tmp)[0], [("127.0.0.1", 8737)])
            started, printed = self.run_script("9001", data_dir=tmp)
            self.assertEqual(started, [("127.0.0.1", 9001)])
            self.assertIn("http://127.0.0.1:9001/", printed)
            self.assertEqual(self.run_script("--lan", "9002", data_dir=tmp)[0], [("0.0.0.0", 9002)])

    def test_refuses_to_start_without_the_data_folder(self):
        with tempfile.TemporaryDirectory() as tmp:
            with self.assertRaises(SystemExit) as e:
                self.run_script(data_dir=os.path.join(tmp, "missing"))
        self.assertIn("not found", str(e.exception.code))


if __name__ == "__main__":
    unittest.main()
