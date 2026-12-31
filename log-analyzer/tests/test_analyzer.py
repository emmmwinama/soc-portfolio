"""Run with:  python -m unittest discover tests"""

import unittest
from datetime import datetime
from pathlib import Path

from loganalyzer.cli import analyse
from loganalyzer.detections.common import Settings, busiest_window, match_indicators
from loganalyzer.detections.windows import decode_powershell
from loganalyzer.parsers import authlog
from loganalyzer.parsers.windows import parse_xml_text

SAMPLES = Path(__file__).resolve().parent.parent / "samples"


class TestAuthLogParser(unittest.TestCase):
    def test_classic_failed_password(self):
        line = "Oct  1 08:12:10 web01 sshd[1002]: Failed password for invalid user admin from 203.0.113.45 port 40002 ssh2"
        [e] = authlog.parse_lines([line], year=2026)
        self.assertEqual(e.kind, "ssh_failed")
        self.assertEqual(e.get("user"), "admin")
        self.assertEqual(e.get("ip"), "203.0.113.45")
        self.assertEqual(e.timestamp, datetime(2026, 10, 1, 8, 12, 10))

    def test_iso_timestamp(self):
        line = "2026-10-01T08:12:10.123456789+00:00 web01 sshd[1]: Accepted publickey for bob from 10.0.0.9 port 2222 ssh2"
        [e] = authlog.parse_lines([line])
        self.assertEqual(e.kind, "ssh_accepted")
        self.assertEqual(e.timestamp, datetime(2026, 10, 1, 8, 12, 10, 123456))

    def test_year_rolls_back_for_future_dates(self):
        # A December line read in January belongs to last year.
        ts = authlog.parse_classic_time("Dec", "31", "23:59:00", None, now=datetime(2027, 1, 2))
        self.assertEqual(ts.year, 2026)

    def test_sudo_with_problem(self):
        line = "Oct  1 10:22:05 web01 sudo[9]: intern : user NOT in sudoers ; TTY=pts/2 ; PWD=/home/intern ; USER=root ; COMMAND=/bin/cat /etc/shadow"
        [e] = authlog.parse_lines([line], year=2026)
        self.assertEqual(e.kind, "sudo_command")
        self.assertEqual(e.get("problem"), "user NOT in sudoers")
        self.assertEqual(e.get("command"), "/bin/cat /etc/shadow")

    def test_unrelated_lines_are_skipped(self):
        lines = ["-- Boot 1a2b --", "Oct  1 08:00:00 web01 CRON[5]: pam_unix(cron:session): session closed for user root"]
        self.assertEqual(list(authlog.parse_lines(lines, year=2026)), [])


class TestWindowsParser(unittest.TestCase):
    def test_userdata_fields_for_1102(self):
        text = (SAMPLES / "windows_events.xml").read_text(encoding="utf-8")
        cleared = [e for e in parse_xml_text(text) if e.kind == "win_1102"]
        self.assertEqual(cleared[0].get("SubjectUserName"), "Administrator")

    def test_seven_digit_fractions(self):
        events = list(parse_xml_text((SAMPLES / "windows_events.xml").read_text(encoding="utf-8")))
        self.assertTrue(all(e.timestamp is not None for e in events))


class TestBuildingBlocks(unittest.TestCase):
    def test_busiest_window(self):
        base = datetime(2026, 1, 1, 12, 0, 0)
        times = [base.replace(minute=m) for m in (0, 1, 2, 30, 31, 32, 33)]
        count, start, end = busiest_window(times, minutes=5)
        self.assertEqual(count, 4)
        self.assertEqual((start.minute, end.minute), (30, 33))

    def test_indicators(self):
        names = [h[0] for h in match_indicators("certutil.exe -urlcache -split -f http://x/y.exe y.exe")]
        self.assertIn("Certutil download", names)
        self.assertEqual(match_indicators('"WINWORD.EXE" /n report.docx'), [])

    def test_decode_powershell(self):
        # "whoami" encoded as UTF-16LE Base64, the way -EncodedCommand expects it
        self.assertEqual(decode_powershell("powershell -enc dwBoAG8AYQBtAGkAIAAvAGEAbABsAA=="), "whoami /all")


class TestSamples(unittest.TestCase):
    """The sample logs contain a known attack story; every step should be caught."""

    @classmethod
    def setUpClass(cls):
        cls.findings, _ = analyse([str(SAMPLES / "auth.log"), str(SAMPLES / "windows_events.xml")], Settings(), year=2026)
        cls.rules = [(f.rule, f.host) for f in cls.findings]

    def assertCaught(self, rule, host, times=1):
        self.assertEqual(self.rules.count((rule, host)), times, f"{rule} on {host}")

    def test_linux_story(self):
        self.assertCaught("brute_force", "web01", 2)
        self.assertCaught("password_spray", "web01")
        self.assertCaught("success_after_failures", "web01")
        self.assertCaught("root_ssh_login", "web01")
        self.assertCaught("user_created", "web01")
        self.assertCaught("privileged_group_add", "web01")
        self.assertCaught("sudo_not_allowed", "web01")
        self.assertCaught("sudo_root_shell", "web01")

    def test_windows_story(self):
        host = "WS01.lab.local"
        self.assertCaught("brute_force", host)
        self.assertCaught("success_after_failures", host)
        self.assertCaught("log_cleared", host)
        self.assertCaught("scheduled_task", host)
        self.assertCaught("privileged_group_add", host)
        self.assertCaught("suspicious_command", host, 3)  # encoded PS, script block, LSASS dump

    def test_benign_service_is_low(self):
        google = [f for f in self.findings if "GoogleUpdater" in f.summary]
        self.assertEqual([f.severity for f in google], ["low"])

    def test_deploy_user_restart_is_not_flagged(self):
        self.assertFalse(any("systemctl restart nginx" in f.summary for f in self.findings))


if __name__ == "__main__":
    unittest.main()
