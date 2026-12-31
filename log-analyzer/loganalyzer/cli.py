"""Command-line entry point: python -m loganalyzer <files> [options]"""

from __future__ import annotations

import argparse
import json
import os
from collections import Counter
from datetime import datetime

from . import sigma
from .detections import linux, windows
from .detections.common import Settings
from .models import SEVERITIES, Finding, attack_url, severity_rank
from .parsers import authlog
from .parsers import windows as winparse
from soccommon.term import DIM, painter, setup_output

COLORS = {"low": "\033[36m", "medium": "\033[33m", "high": "\033[31m", "critical": "\033[1;37;41m"}


def detect_type(path: str) -> str:
    lower = path.lower()
    if lower.endswith(".evtx"):
        return "evtx"
    if lower.endswith(".xml"):
        return "winxml"
    return "authlog"


def analyse(paths: list[str], settings: Settings, file_type: str = "auto", year: int | None = None,
            rules: list | None = None):
    """Parse every file, run the built-in rules and any Sigma rules. Returns (findings, event count)."""
    linux_events, windows_events = [], []
    for path in paths:
        kind = detect_type(path) if file_type == "auto" else file_type
        if kind == "authlog":
            linux_events += list(authlog.parse_file(path, year=year, keep_other=bool(rules)))
        elif kind == "winxml":
            windows_events += list(winparse.parse_xml_file(path))
        elif kind == "evtx":
            windows_events += list(winparse.parse_evtx_file(path))
    findings = linux.detect(linux_events, settings) + windows.detect(windows_events, settings)
    if rules:
        findings += sigma.run(rules, linux_events + windows_events)
    relevant = [e for e in linux_events if e.kind != "other"] + windows_events
    return findings, len(relevant)


def sort_findings(findings: list[Finding]) -> list[Finding]:
    # Worst first; within a severity, oldest first so the story reads in order.
    return sorted(findings, key=lambda f: (-severity_rank(f.severity), f.timestamp or datetime.max))


def print_report(findings: list[Finding], event_count: int, color: bool) -> None:
    c = painter(color)
    counts = Counter(f.severity for f in findings)
    print(f"\nParsed {event_count} security-relevant events, {len(findings)} findings: "
          + ", ".join(f"{counts.get(s, 0)} {s}" for s in reversed(SEVERITIES)))
    if not findings:
        print("Nothing matched. That can mean a quiet log, or that the events you need are not being logged.")
        return
    for f in findings:
        when = f.timestamp.strftime("%Y-%m-%d %H:%M:%S") if f.timestamp else "unknown time"
        print()
        print(f"{c(COLORS[f.severity], f'[{f.severity.upper()}]')} {f.title}  {c(DIM, f.technique)}")
        print(f"    {when}  {f.host}")
        print(f"    {f.summary}")
        for line in f.evidence:
            print(c(DIM, f"      > {line}"))
    techniques = sorted({f.technique for f in findings if f.technique})
    print("\nATT&CK techniques seen:")
    for t in techniques:
        print(f"  {t}  {attack_url(t)}")


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(
        prog="loganalyzer",
        description="Find attacker activity in Linux auth logs and Windows event logs.",
    )
    p.add_argument("files", nargs="+", help="auth.log / secure files, .evtx files, or wevtutil .xml exports")
    p.add_argument("--type", choices=["auto", "authlog", "evtx", "winxml"], default="auto",
                   help="file type (default: guess from the extension)")
    p.add_argument("--threshold", type=int, default=5, help="failed logins that count as brute force (default 5)")
    p.add_argument("--window", type=int, default=10, help="brute-force time window in minutes (default 10)")
    p.add_argument("--spray-users", type=int, default=5, help="distinct accounts from one source that count as spraying (default 5)")
    p.add_argument("--year", type=int, help="year for auth.log lines, which do not record one (default: current year)")
    p.add_argument("--min-severity", choices=SEVERITIES, default="low", help="hide findings below this severity")
    p.add_argument("--json", metavar="FILE", help="also write findings to a JSON file")
    p.add_argument("--rules", metavar="PATH", action="append",
                   help="Sigma rule file or folder (searched recursively); repeat for more. e.g. --rules ../detections")
    p.add_argument("--no-color", action="store_true", help="plain output")
    args = p.parse_args(argv)

    missing = [f for f in args.files if not os.path.isfile(f)]
    if missing:
        p.error("file not found: " + ", ".join(missing))

    rules, notes = [], []
    if args.rules:
        rules, notes = sigma.load_rules(args.rules)
        notes += sigma.check_rules(rules)

    settings = Settings(threshold=args.threshold, window_minutes=args.window, spray_users=args.spray_users)
    findings, event_count = analyse(args.files, settings, args.type, args.year, rules)
    findings = sort_findings([f for f in findings if severity_rank(f.severity) >= severity_rank(args.min_severity)])

    color = setup_output(args.no_color)
    if args.rules:
        print(f"Loaded {len(rules)} Sigma rule{'' if len(rules) == 1 else 's'}" + (":" if notes else "."))
        for n in notes:
            print(f"  {n}")
    print_report(findings, event_count, color)

    if args.json:
        with open(args.json, "w", encoding="utf-8") as f:
            json.dump([x.to_dict() for x in findings], f, indent=2)
        print(f"\nWrote {len(findings)} findings to {args.json}")

    # Exit code 2 when something high or critical was found, so scripts can react.
    return 2 if any(severity_rank(f.severity) >= severity_rank("high") for f in findings) else 0
