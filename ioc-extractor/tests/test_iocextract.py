"""Run with:  python -m unittest discover tests"""

import json
import unittest
from pathlib import Path

from iocextract.cli import _HtmlText
from iocextract.extract import Result, extract, valid_btc_legacy, valid_domain
from iocextract.output import to_stix
from iocextract.refang import defang, refang

SAMPLE = Path(__file__).resolve().parent.parent / "samples" / "threat-report.md"


def run(text, **kw):
    r = Result()
    extract(refang(text), "test", r, **kw)
    return {(k, v) for k, v in r.iocs}, r


class TestRefang(unittest.TestCase):
    def test_common_styles(self):
        cases = {
            "hxxps://evil[.]example/a": "https://evil.example/a",
            "hXXp://evil(.)example": "http://evil.example",
            "hxxp[:]//1.2.3[.]4/x": "http://1.2.3.4/x",
            "evil[dot]example": "evil.example",
            "admin[@]evil{.}example": "admin@evil.example",
            "admin(at)evil[.]example": "admin@evil.example",
            "hxxp[s]://evil[.]example": "https://evil.example",
            "h**p://evil[.]example": "http://evil.example",
            "evil\\.example": "evil.example",
        }
        for defanged, expected in cases.items():
            with self.subTest(defanged):
                self.assertEqual(refang(defanged), expected)

    def test_defang_round_trip(self):
        url = "https://cdn.evil.example/a.ps1"
        self.assertEqual(defang(url, "url"), "hxxps://cdn[.]evil[.]example/a.ps1")
        self.assertEqual(refang(defang(url, "url")), url)

    def test_prose_dot_is_left_alone(self):
        self.assertEqual(refang("connect the dots"), "connect the dots")


class TestExtraction(unittest.TestCase):
    def test_url_brings_its_domain_and_ip(self):
        found, _ = run("got http://203.0.113.9:8080/a and https://c2.evil.example/b).")
        self.assertIn(("url", "https://c2.evil.example/b"), found)  # trailing ')' and '.' trimmed
        self.assertIn(("domain", "c2.evil.example"), found)
        self.assertIn(("ipv4", "203.0.113.9"), found)

    def test_hashes_do_not_overlap(self):
        sha256 = "6f1c4a0e9b2d7c3f58a1e4b96d0c2f7a83e5b1d94c6a0f2e7b38d5c1a9e4f067"
        found, _ = run(f"hash {sha256}")
        self.assertEqual({k for k, _ in found}, {"sha256"})

    def test_noise_is_dropped(self):
        found, r = run("Version 1.401.1234.0 at 14:30:55, MAC 00:1a:2b:3c:4d:5e, read config.json and README.md, "
                       "empty e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855, see https://github.com/x/y")
        self.assertEqual(found, set())
        self.assertIn("empty-file hash", r.dropped)
        self.assertIn("allowlisted domain", r.dropped)

    def test_filename_vs_domain(self):
        found, _ = run("It dropped update.exe and loader.sh, then called evil.example.")
        self.assertIn(("filename", "update.exe"), found)
        self.assertIn(("filename", "loader.sh"), found)
        self.assertIn(("domain", "evil.example"), found)
        self.assertNotIn(("domain", "loader.sh"), found)

    def test_valid_domain(self):
        self.assertTrue(valid_domain("evil.co.uk"))
        self.assertTrue(valid_domain("portal.gov.mw"))
        self.assertFalse(valid_domain("report.pdf"))
        self.assertFalse(valid_domain("readme.md"))
        self.assertTrue(valid_domain("files.evil.md"))  # 3 labels: Moldovan domain, not a Markdown file
        self.assertTrue(valid_domain("evil.lat", trusted_context=True))

    def test_private_ips_marked_or_dropped(self):
        found, r = run("from 10.1.2.3 to 8.8.8.8")
        notes = {i.value: i.note for i in r.iocs.values()}
        self.assertEqual(notes["10.1.2.3"], "internal")
        self.assertEqual(notes["8.8.8.8"], "")
        found, _ = run("from 10.1.2.3 to 8.8.8.8", include_private=False)
        self.assertEqual(found, {("ipv4", "8.8.8.8")})

    def test_ipv6(self):
        found, _ = run("fallback 2001:db8:85a3::8a2e:370:7344 and time 10:30:45")
        self.assertEqual(found, {("ipv6", "2001:db8:85a3::8a2e:370:7344")})

    def test_bitcoin_checksum(self):
        self.assertTrue(valid_btc_legacy("1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa"))
        self.assertFalse(valid_btc_legacy("1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNb"))

    def test_registry_and_paths(self):
        found, _ = run(r"wrote C:\Users\Public\a.exe and HKLM\Software\Run\X, then /tmp/.x/k")
        kinds = {k for k, _ in found}
        self.assertTrue({"filepath", "registry"} <= kinds)
        self.assertIn(("filepath", "/tmp/.x/k"), found)

    def test_html_hrefs_are_read(self):
        p = _HtmlText()
        p.feed('<p>Download <a href="https://evil.example/x.zip">here</a></p><script>var x="http://ignore.example";</script>')
        text = "".join(p.parts)
        self.assertIn("https://evil.example/x.zip", text)
        self.assertNotIn("ignore.example", text)


class TestSample(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.found, cls.result = run(SAMPLE.read_text(encoding="utf-8"))

    def test_expected_iocs(self):
        expected = {
            ("url", "https://cdn.paper-lantern.example/s/stage2.ps1"),
            ("url", "https://files-share.paper-lantern.example/u?id=7731"),
            ("domain", "update-check.paper-lantern.example"),
            ("ipv4", "198.51.100.23"),
            ("email", "billing@northwind-invoices.example"),
            ("sha256", "6f1c4a0e9b2d7c3f58a1e4b96d0c2f7a83e5b1d94c6a0f2e7b38d5c1a9e4f067"),
            ("cve", "CVE-2024-21413"),
            ("attack", "T1566.001"),
            ("btc", "bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq"),
            ("filename", "Invoice_2291.pdf.lnk"),
            ("registry", r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run\SvcHelper"),
        }
        self.assertTrue(expected <= self.found, f"missing: {expected - self.found}")

    def test_no_noise(self):
        values = {v for _, v in self.found}
        for noise in ("github.com", "config.json", "README.md", "agent.log", "1.401.1234.0", "attack.mitre.org"):
            self.assertNotIn(noise, values)

    def test_stix_bundle(self):
        bundle = json.loads(to_stix(self.result, "threat-report.md"))
        self.assertEqual(bundle["type"], "bundle")
        patterns = [o["pattern"] for o in bundle["objects"] if o["type"] == "indicator"]
        self.assertIn("[domain-name:value = 'update-check.paper-lantern.example']", patterns)
        self.assertFalse(any("10.10.20" in p for p in patterns), "internal IPs must not be shared")
        self.assertFalse(any("powershell.exe" in p for p in patterns), "built-ins must not be shared")


if __name__ == "__main__":
    unittest.main()
