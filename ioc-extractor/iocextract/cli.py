"""Command-line entry point: python -m iocextract report.txt [...]"""

from __future__ import annotations

import argparse
import os
import sys
from html.parser import HTMLParser

from .extract import Result, extract
from .output import to_csv, to_json, to_stix, to_text
from .refang import refang
from soccommon.term import setup_output


class _HtmlText(HTMLParser):
    """Visible text plus link targets, which reports often hide IOCs in."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.parts: list[str] = []
        self._skip = 0

    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style"):
            self._skip += 1
        if tag in ("p", "br", "div", "li", "tr", "h1", "h2", "h3", "h4", "pre", "td"):
            self.parts.append("\n")
        for k, v in attrs:
            if k in ("href", "src") and v and not v.startswith(("#", "mailto:", "javascript:")):
                self.parts.append(f"\n{v}\n")

    def handle_endtag(self, tag):
        if tag in ("script", "style") and self._skip:
            self._skip -= 1

    def handle_data(self, data):
        if not self._skip:
            self.parts.append(data)


def read_source(path: str) -> str:
    if path == "-":
        return sys.stdin.read()
    lower = path.lower()
    if lower.endswith(".pdf"):
        try:
            from pypdf import PdfReader  # optional: pip install pypdf
        except ImportError:
            raise SystemExit("Reading PDFs needs the free pypdf package:  pip install pypdf\n"
                             "Or copy the report's text into a .txt file.")
        return "\n".join(page.extract_text() or "" for page in PdfReader(path).pages)
    with open(path, "rb") as f:
        raw = f.read()
    text = raw.decode("utf-16") if raw.startswith((b"\xff\xfe", b"\xfe\xff")) else raw.decode("utf-8", errors="replace")
    if lower.endswith((".html", ".htm")):
        p = _HtmlText()
        p.feed(text)
        return "".join(p.parts)
    return text


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(
        prog="iocextract",
        description="Extract indicators of compromise from threat reports, including defanged ones.")
    p.add_argument("files", nargs="+", help="text, Markdown, log, CSV, HTML or PDF files; '-' reads stdin")
    p.add_argument("-f", "--format", choices=["text", "csv", "json", "stix"], default="text")
    p.add_argument("-o", "--output", metavar="FILE", help="write to a file instead of the screen")
    p.add_argument("--refang", action="store_true", help="show raw values instead of defanged ones (text and CSV)")
    p.add_argument("--context", action="store_true", help="show the line each IOC was found on")
    p.add_argument("--pivots", action="store_true", help="show a lookup link for each IOC (VirusTotal, AbuseIPDB, NVD, ATT&CK)")
    p.add_argument("--only", metavar="TYPES", help="comma-separated types to keep, e.g. ipv4,domain,sha256")
    p.add_argument("--include-allowlisted", action="store_true", help="keep common benign domains (microsoft.com, github.com, ...)")
    p.add_argument("--no-private", action="store_true", help="drop internal, loopback and reserved IP addresses")
    args = p.parse_args(argv)

    missing = [f for f in args.files if f != "-" and not os.path.isfile(f)]
    if missing:
        p.error("file not found: " + ", ".join(missing))

    result = Result()
    for path in args.files:
        name = "stdin" if path == "-" else os.path.basename(path)
        extract(refang(read_source(path)), name, result,
                include_allowlisted=args.include_allowlisted, include_private=not args.no_private)

    if args.only:
        keep = {t.strip().lower() for t in args.only.split(",")}
        result.iocs = {k: v for k, v in result.iocs.items() if k[0] in keep}

    if args.format == "csv":
        out = to_csv(result, args.refang)
    elif args.format == "json":
        out = to_json(result)
    elif args.format == "stix":
        out = to_stix(result, ", ".join(os.path.basename(f) for f in args.files))
    else:
        out = to_text(result, args.refang, args.context, args.pivots)

    if args.output:
        with open(args.output, "w", encoding="utf-8", newline="") as f:
            f.write(out)
        print(f"Wrote {len(result.iocs)} IOCs to {args.output}")
    else:
        setup_output(no_color=True)
        sys.stdout.write(out)
    return 0 if result.iocs else 1
