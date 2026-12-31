"""Run with:  python -m unittest discover tests"""

import unittest
from email.message import EmailMessage
from pathlib import Path

from phishanalyzer.analyzer import analyse_file, analyse_message
from phishanalyzer.attachments import inspect, sniff
from phishanalyzer.content import analyse_url
from phishanalyzer.domains import brand_in_text, defang, lookalike_brand, registrable

SAMPLES = Path(__file__).resolve().parent.parent / "samples"


def titles(items):
    return {i.title for i in items}


class TestDomains(unittest.TestCase):
    def test_registrable(self):
        self.assertEqual(registrable("login.mail.example.co.uk"), "example.co.uk")
        self.assertEqual(registrable("a.b.contoso.com"), "contoso.com")
        self.assertEqual(registrable("www.ppda.mw"), "ppda.mw")
        self.assertEqual(registrable("portal.example.co.mw"), "example.co.mw")

    def test_lookalikes_caught(self):
        for host in ["micros0ft-security.example", "paypa1.com", "rnicrosoft.com",
                     "microsoft.account-verify.example", "secure-paypal-login.example",
                     "xn--pypal-4ve.com"]:  # Cyrillic 'а' in paypal
            with self.subTest(host=host):
                self.assertIsNotNone(lookalike_brand(host))

    def test_real_and_innocent_domains_not_flagged(self):
        for host in ["login.microsoftonline.com", "www.paypal.com", "purchase-orders.example",
                     "pineapple.example", "contoso.example", "chaser.example"]:
            with self.subTest(host=host):
                self.assertIsNone(lookalike_brand(host))

    def test_brand_in_display_name(self):
        self.assertEqual(brand_in_text("Microsoft 365 Security"), "microsoft")
        self.assertEqual(brand_in_text("PayPaI Service"), None)  # capital I is not l; caught via domain instead
        self.assertIsNone(brand_in_text("Accounts Payable"))

    def test_defang(self):
        self.assertEqual(defang("https://evil.example/a.b"), "hxxps://evil[.]example/a.b")
        self.assertEqual(defang("user@evil.example"), "user[@]evil[.]example")


class TestUrls(unittest.TestCase):
    def test_text_and_link_mismatch(self):
        u = analyse_url("http://evil.example/login", shown="https://account.microsoft.com")
        self.assertIn("Link text and real destination differ", titles(u.indicators))

    def test_matching_text_is_fine(self):
        u = analyse_url("https://contoso.example/news", shown="contoso.example/news")
        self.assertEqual(u.indicators, [])

    def test_userinfo_trick_and_ip(self):
        u = analyse_url("http://www.microsoft.com@198.51.100.9/login")
        self.assertIn("Credentials trick in URL", titles(u.indicators))
        self.assertIn("Link points to a bare IP address", titles(u.indicators))

    def test_javascript_link(self):
        self.assertIn("javascript: link", titles(analyse_url("javascript:alert(1)").indicators))


class TestAttachments(unittest.TestCase):
    def test_double_extension(self):
        a = inspect("invoice.pdf.exe", "application/octet-stream", b"MZ\x90\x00")
        self.assertIn("Double extension", titles(a.indicators))

    def test_disguised_executable(self):
        a = inspect("report.pdf", "application/pdf", b"MZ\x90\x00rest")
        self.assertIn("Executable disguised as another file type", titles(a.indicators))

    def test_rlo_filename(self):
        a = inspect("invoice‮fdp.exe", "application/octet-stream", b"MZ")
        self.assertIn("Filename uses a right-to-left override character", titles(a.indicators))

    def test_plain_pdf_is_clean(self):
        a = inspect("report.pdf", "application/pdf", b"%PDF-1.7\n...")
        self.assertEqual(a.indicators, [])

    def test_sniff(self):
        self.assertEqual(sniff(b"<!DOCTYPE html><html>"), "HTML")
        self.assertEqual(sniff(b"PK\x03\x04...."), "ZIP container (also .docx/.xlsx/.pptx/.jar)")


class TestMessages(unittest.TestCase):
    def test_display_name_with_other_address(self):
        m = EmailMessage()
        m["From"] = '"support@paypal.com" <x@cheap-host.example>'
        m["Subject"] = "hello"
        m.set_content("hi")
        r = analyse_message(m)
        self.assertIn("Display name shows a different email address", titles(r.all_indicators()))

    def test_samples(self):
        cases = {
            "credential-phish.eml": ("Likely phishing", {"DMARC failed", "Sender domain imitates Microsoft",
                                                         "Link text and real destination differ",
                                                         "Reply-To goes to a different domain"}),
            "attachment-phish.eml": ("Likely phishing", {"Password form", "Password-protected archive",
                                                         "Double extension", "Link points to a bare IP address"}),
            "legitimate-newsletter.eml": ("No strong phishing indicators", {"SPF, DKIM and DMARC all passed"}),
        }
        for name, (verdict, expected) in cases.items():
            with self.subTest(sample=name):
                r = analyse_file(str(SAMPLES / name))
                self.assertEqual(r.verdict, verdict)
                self.assertTrue(expected <= titles(r.all_indicators()),
                                f"missing: {expected - titles(r.all_indicators())}")

    def test_newsletter_has_no_warnings(self):
        r = analyse_file(str(SAMPLES / "legitimate-newsletter.eml"))
        self.assertEqual([i for i in r.all_indicators() if i.severity != "info"], [])


if __name__ == "__main__":
    unittest.main()
