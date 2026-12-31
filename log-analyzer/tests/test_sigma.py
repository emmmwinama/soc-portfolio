"""Sigma support: the YAML subset parser, the condition language, modifiers, and the repo's own rules."""

import unittest
from pathlib import Path

from loganalyzer import sigma
from loganalyzer.cli import analyse
from loganalyzer.detections.common import Settings
from loganalyzer.models import Event

ROOT = Path(__file__).resolve().parents[2]
SAMPLES = ROOT / "log-analyzer" / "samples"
DETECTIONS = ROOT / "detections"


def win(event_id, channel="Security", provider="Microsoft-Windows-Security-Auditing", **fields):
    f = {"event_id": str(event_id), "channel": channel, "provider": provider}
    f.update(fields)
    return Event(timestamp=None, source="windows", kind=f"win_{event_id}", host="WS01", fields=f, raw=f"{event_id} test")


def rule(detection, logsource=None, **extra):
    doc = {"title": "t", "logsource": logsource or {"product": "windows", "service": "security"}, "detection": detection}
    doc.update(extra)
    return sigma._rule_from(doc, "test.yml")


class TestYaml(unittest.TestCase):
    def test_sigma_shapes(self):
        text = """
title: Example  # trailing comment
id: 1234
tags:
  - attack.t1059.001
  - attack.execution
description: |
  Line one.
  Line two: with a colon.
logsource:
  product: windows
detection:
  sel:
    Image|endswith:
      - '\\powershell.exe'
      - "\\\\pwsh.exe"
    CommandLine|contains: [' -enc ', ' -ec ']
  filter:
    - User: SYSTEM
    - User: 'NT AUTHORITY\\SYSTEM'
  condition: sel and not filter
level: high
"""
        d = sigma.parse_yaml(text)
        self.assertEqual(d["title"], "Example")
        self.assertEqual(d["id"], 1234)
        self.assertEqual(d["tags"], ["attack.t1059.001", "attack.execution"])
        self.assertEqual(d["description"], "Line one.\nLine two: with a colon.")
        self.assertEqual(d["detection"]["sel"]["Image|endswith"], ["\\powershell.exe", "\\pwsh.exe"])
        self.assertEqual(d["detection"]["sel"]["CommandLine|contains"], [" -enc ", " -ec "])
        self.assertEqual(d["detection"]["filter"], [{"User": "SYSTEM"}, {"User": "NT AUTHORITY\\SYSTEM"}])
        self.assertEqual(d["detection"]["condition"], "sel and not filter")

    def test_same_indent_list_and_null(self):
        d = sigma.parse_yaml("keywords:\n- a\n- b\nempty:\nnone: null\n")
        self.assertEqual(d, {"keywords": ["a", "b"], "empty": None, "none": None})


class TestMatching(unittest.TestCase):
    def test_and_or_not(self):
        r = rule({"a": {"EventID": 4625}, "b": {"TargetUserName": "guest"}, "condition": "a and not b"})
        self.assertTrue(sigma.evaluate(r, win(4625, TargetUserName="alice")))
        self.assertFalse(sigma.evaluate(r, win(4625, TargetUserName="guest")))
        self.assertFalse(sigma.evaluate(r, win(4624, TargetUserName="alice")))

    def test_one_of_and_all_of(self):
        det = {"sel_a": {"X": "1"}, "sel_b": {"Y": "2"}}
        any_r = rule(dict(det, condition="1 of sel_*"))
        all_r = rule(dict(det, condition="all of them"))
        e = win(1, X="1", Y="9")
        self.assertTrue(sigma.evaluate(any_r, e))
        self.assertFalse(sigma.evaluate(all_r, e))

    def test_modifiers_and_wildcards(self):
        e = win(4688, CommandLine="C:\\Tools\\PowerShell.exe -NoP -Enc AAAA", NewProcessName="C:\\Windows\\System32\\cmd.exe")
        self.assertTrue(sigma.evaluate(rule({"s": {"CommandLine|contains": " -enc "}, "condition": "s"}), e))   # case-insensitive
        self.assertFalse(sigma.evaluate(rule({"s": {"CommandLine|contains|cased": " -enc "}, "condition": "s"}), e))
        self.assertTrue(sigma.evaluate(rule({"s": {"CommandLine|contains|all": ["-nop", "-enc"]}, "condition": "s"}), e))
        self.assertTrue(sigma.evaluate(rule({"s": {"CommandLine": "*powershell*"}, "condition": "s"}), e))
        self.assertTrue(sigma.evaluate(rule({"s": {"CommandLine|re": r"-Enc\s+[A-Z]{4}"}, "condition": "s"}), e))
        self.assertFalse(sigma.evaluate(rule({"s": {"CommandLine|re": r"-enc\s"}, "condition": "s"}), e))   # re is case-sensitive, per the Sigma spec
        self.assertTrue(sigma.evaluate(rule({"s": {"Missing": None}, "condition": "s"}), e))

    def test_process_creation_maps_4688_fields(self):
        r = rule({"s": {"Image|endswith": "\\cmd.exe"}, "condition": "s"}, logsource={"product": "windows", "category": "process_creation"})
        self.assertTrue(sigma.evaluate(r, win(4688, NewProcessName="C:\\Windows\\System32\\cmd.exe")))
        self.assertFalse(sigma.evaluate(r, win(4624, NewProcessName="C:\\Windows\\System32\\cmd.exe")))

    def test_unsupported_rules_are_refused(self):
        with self.assertRaises(sigma.UnsupportedRule):
            rule({"s": {"X|base64offset|contains": "a"}, "condition": "s"})
        with self.assertRaises(sigma.UnsupportedRule):
            rule({"s": {"X": "a"}, "condition": "s | count() > 5"})
        r = rule({"s": {"X": "a"}, "condition": "s and nope"})
        self.assertEqual(len(sigma.check_rules([r])), 1)


class TestRepoRules(unittest.TestCase):
    def test_every_detection_loads(self):
        rules, notes = sigma.load_rules([str(DETECTIONS)])
        notes += sigma.check_rules(rules)
        self.assertEqual(notes, [])
        self.assertGreaterEqual(len(rules), 6)

    def test_each_rule_fires_once_on_the_samples(self):
        rules, _ = sigma.load_rules([str(DETECTIONS)])
        findings, _ = analyse([str(SAMPLES / "auth.log"), str(SAMPLES / "windows_events.xml")], Settings(), year=2026, rules=rules)
        fired = [f.rule for f in findings if f.rule.startswith("sigma:")]
        for r in rules:
            with self.subTest(rule=Path(r.path).name):
                self.assertEqual(fired.count("sigma:" + r.id), 1)


if __name__ == "__main__":
    unittest.main()
