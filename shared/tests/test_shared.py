"""soccommon helpers and the `soc` dispatcher. Run from the repo root:  python -m unittest discover -s shared/tests"""

import contextlib
import io
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
for p in ("shared", "log-analyzer", "phish-analyzer", "ioc-extractor"):
    sys.path.insert(0, str(ROOT / p))

from soc import cli as soc  # noqa: E402
from soccommon.defang import defang, refang  # noqa: E402
from soccommon.net import ip_category, is_public_ip, registrable  # noqa: E402


class TestDefang(unittest.TestCase):
    def test_round_trip(self):
        for value in ["https://cdn.evil.example/a.ps1", "http://203.0.113.9:8080/x", "ftp://files.evil.example/a"]:
            with self.subTest(value=value):
                self.assertEqual(refang(defang(value)), value)

    def test_kinds(self):
        self.assertEqual(defang("user@evil.example"), "user[@]evil[.]example")
        self.assertEqual(defang("https://evil.example/a.b"), "hxxps://evil[.]example/a.b")   # path stays readable
        self.assertEqual(defang("6f1c4a0e9b2d7c3f", "sha256"), "6f1c4a0e9b2d7c3f")


class TestNet(unittest.TestCase):
    def test_categories(self):
        self.assertEqual(ip_category("10.1.2.3"), "internal")
        self.assertEqual(ip_category("203.0.113.5"), "documentation range")
        self.assertEqual(ip_category("127.0.0.1"), "loopback")
        self.assertEqual(ip_category("8.8.8.8"), "")
        self.assertTrue(is_public_ip("203.0.113.5"))   # documentation ranges count as external in samples
        self.assertFalse(is_public_ip("192.168.1.1"))

    def test_registrable(self):
        self.assertEqual(registrable("a.b.example.co.mw"), "example.co.mw")
        self.assertEqual(registrable("mail.contoso.com"), "contoso.com")


class TestSoc(unittest.TestCase):
    def run_soc(self, *args):
        out = io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(out):
            code = soc.main(list(args))
        return code, out.getvalue()

    def test_help_and_unknown(self):
        code, text = self.run_soc()
        self.assertEqual(code, 0)
        self.assertIn("logs", text)
        code, text = self.run_soc("nope")
        self.assertEqual(code, 2)

    def test_dispatch(self):
        code, text = self.run_soc("iocs", str(ROOT / "ioc-extractor" / "samples" / "threat-report.md"), "--only", "cve")
        self.assertEqual(code, 0)
        self.assertIn("CVE-2023-23397", text)


if __name__ == "__main__":
    unittest.main()
