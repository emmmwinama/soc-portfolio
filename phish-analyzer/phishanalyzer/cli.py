"""Command-line entry point: python -m phishanalyzer message.eml [...]"""

from __future__ import annotations

import argparse
import json
import os
from dataclasses import asdict

from .analyzer import analyse_file
from .content import URL_IN_TEXT
from .domains import SHORTENERS, defang, is_brand_domain, is_ip, registrable
from .models import LIKELY_PHISHING, SUSPICIOUS, Report, SEVERITIES
from soccommon.term import BOLD, DIM, painter, setup_output

COLOR = {"info": "\033[2m", "low": "\033[36m", "medium": "\033[33m", "high": "\033[31m"}
VERDICT_COLOR = {"Likely phishing": "\033[1;37;41m", "Suspicious": "\033[1;30;43m", "No strong phishing indicators": "\033[1;37;42m"}


def iocs(report: Report) -> dict[str, list[str]]:
    """Indicators of compromise worth blocking or searching for in other mailboxes."""
    suspicious_urls = [u for u in report.urls if any(i.severity in ("medium", "high") for i in u.indicators)]
    # Never suggest blocking a whole shortener or brand domain; the full URL is the IOC there.
    domains = sorted({u.host for u in suspicious_urls if u.host and not is_ip(u.host)
                      and registrable(u.host) not in SHORTENERS and not is_brand_domain(u.host)})
    ips = sorted({u.host for u in suspicious_urls if is_ip(u.host)} | ({report.origin_ip} if report.origin_ip else set()))
    flagged_files = [a for a in report.attachments if any(i.severity in ("medium", "high") for i in a.indicators)]
    return {
        "sender": [report.from_address] if report.from_address else [],
        "urls": [u.url for u in suspicious_urls],
        "domains": domains,
        "ips": ips,
        "sha256": [a.sha256 for a in flagged_files],
    }


def print_report(report: Report, color: bool, show_safe: bool = False) -> None:
    c = painter(color)
    print("=" * 78)
    print(c(BOLD, report.path))
    print(f"  Subject : {report.subject}")
    print(f"  From    : {report.from_header}")
    if report.reply_to:
        print(f"  Reply-To: {report.reply_to}")
    if report.return_path:
        print(f"  Return  : {report.return_path}")
    print(f"  To      : {report.to}")
    print(f"  Date    : {report.date}")
    print(f"\n  {c(VERDICT_COLOR[report.verdict], f' {report.verdict.upper()} ')}  score {report.score}"
          f"  {c(DIM, f'(suspicious at {SUSPICIOUS}, likely phishing at {LIKELY_PHISHING})')}")

    if report.auth:
        auth = "  ".join(f"{k.upper()}={report.auth[k]}" for k in ("spf", "dkim", "dmarc") if k in report.auth)
        print(f"\n  Authentication: {auth or 'not recorded'}")

    indicators = sorted(report.all_indicators(), key=lambda i: -SEVERITIES.index(i.severity))
    print(f"\n{c(BOLD, '  Findings')}")
    for i in indicators:
        tag = c(COLOR[i.severity], f"[{i.severity.upper():<6}]")
        detail = defang_text(i.detail)
        print(f"  {tag} {i.title}" + (f"\n           {c(DIM, detail)}" if detail else ""))

    if report.hops:
        print(f"\n{c(BOLD, '  Delivery path')} {c(DIM, '(oldest last; the bottom hop is nearest the sender)')}")
        for n, h in enumerate(report.hops, 1):
            print(f"  {n:>2}. from {h.from_host or '?'} [{h.ip or '?'}] by {h.by_host or '?'}  {c(DIM, h.timestamp)}")

    urls = report.urls if show_safe else [u for u in report.urls if u.indicators]
    if report.urls:
        hidden = len(report.urls) - len(urls)
        print(f"\n{c(BOLD, '  Links')} ({len(report.urls)} found" + (f", {hidden} with no findings hidden; --all shows them" if hidden else "") + ")")
        for u in urls:
            print(f"  - {defang(u.url)}" + (f"  {c(DIM, 'shown as: ' + u.shown_as)}" if u.shown_as and u.shown_as != u.url else ""))

    if report.attachments:
        print(f"\n{c(BOLD, '  Attachments')}")
        for a in report.attachments:
            print(f"  - {a.filename}  ({a.size:,} bytes, declared {a.content_type}, looks like {a.detected_type})")
            print(c(DIM, f"      SHA256 {a.sha256}"))
            print(c(DIM, f"      Look up: https://www.virustotal.com/gui/file/{a.sha256}"))
            for m in a.members:
                print(c(DIM, f"      contains: {m}"))

    found = iocs(report)
    if report.score >= SUSPICIOUS and any(found.values()):
        print(f"\n{c(BOLD, '  IOCs')} {c(DIM, '(defanged; JSON output has raw values)')}")
        for kind, values in found.items():
            for v in values:
                print(f"  {kind:<8} {defang(v) if kind != 'sha256' else v}")
    print()


def defang_text(text: str) -> str:
    """Defang URLs that appear inside a free-text detail line."""
    return URL_IN_TEXT.sub(lambda m: defang(m.group(0)), text)


def to_json(report: Report) -> dict:
    data = asdict(report)
    data["score"] = report.score
    data["verdict"] = report.verdict
    data["iocs"] = iocs(report)
    return data


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(prog="phishanalyzer", description="Triage suspicious emails saved as .eml files.")
    p.add_argument("files", nargs="+", help=".eml files")
    p.add_argument("--json", metavar="FILE", help="write full results (raw, not defanged) to a JSON file")
    p.add_argument("--all", action="store_true", help="also list links with no findings")
    p.add_argument("--no-color", action="store_true")
    args = p.parse_args(argv)

    missing = [f for f in args.files if not os.path.isfile(f)]
    if missing:
        p.error("file not found: " + ", ".join(missing))

    color = setup_output(args.no_color)

    reports = [analyse_file(f) for f in args.files]
    for r in reports:
        print_report(r, color, args.all)
    if args.json:
        with open(args.json, "w", encoding="utf-8") as f:
            json.dump([to_json(r) for r in reports], f, indent=2)
        print(f"Wrote results to {args.json}")

    worst = max(r.score for r in reports)
    return 2 if worst >= LIKELY_PHISHING else 1 if worst >= SUSPICIOUS else 0
