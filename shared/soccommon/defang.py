"""Defang IOCs for safe sharing, and refang the styles threat reports use.

    defang("https://evil.example/a.b")  ->  "hxxps://evil[.]example/a.b"
    defang("user@evil.example")         ->  "user[@]evil[.]example"
    refang("hxxps://evil[.]example")    ->  "https://evil.example"
"""

from __future__ import annotations

import re

# Values that are never defanged: hashes and identifiers can't be clicked.
NO_DEFANG = {"md5", "sha1", "sha256", "sha512", "cve", "attack", "btc", "registry", "filepath", "filename"}

_RULES: list = [
    # Schemes: hxxp, hXXps, h**p, hxxp[s], fxp
    (re.compile(r"\bh(?:xx|\*\*)p(s?)(\[s\])?", re.I), lambda m: "https" if (m.group(1) or m.group(2)) else "http"),
    (re.compile(r"\bfxp(?=s?\s*\[?:)", re.I), "ftp"),
    # Scheme separators: [:]//  [://]  (:)//  :[/][/]
    (re.compile(r"\[\s*:\s*\]\s*//|\(\s*:\s*\)\s*//|\[\s*://\s*\]|:\s*\[/\]\s*\[/\]"), "://"),
    # Dots: [.] (.) {.} [dot] (dot) {dot}. Only bracketed forms, never a bare " dot "
    (re.compile(r"\s?[\[\(\{]\s*(?:\.|dot)\s*[\]\)\}]\s?", re.I), "."),
    (re.compile(r"\\\."), "."),
    # At signs: [@] (@) {@} [at] (at)
    (re.compile(r"\s?[\[\(\{]\s*(?:@|at)\s*[\]\)\}]\s?", re.I), "@"),
    # Slashes: [/]
    (re.compile(r"\[/\]"), "/"),
]


def refang(text: str) -> str:
    """Turn defanged IOCs back into real values so they can be parsed."""
    for pattern, replacement in _RULES:
        text = pattern.sub(replacement, text)
    return text


def defang(value: str, kind: str = "") -> str:
    """Make one IOC safe to paste into a ticket or chat.

    URLs keep their path readable (only the scheme and host change); domains, IPs and emails have
    every dot and @ bracketed. Hashes, CVEs and similar identifiers are returned unchanged.
    """
    if kind in NO_DEFANG:
        return value
    value = re.sub(r"(?i)^http", "hxxp", value)
    value = re.sub(r"(?i)^ftp", "fxp", value)
    m = re.match(r"(?i)^([a-z]+://)([^/?#]*)(.*)$", value)
    if m:
        return m.group(1) + m.group(2).replace(".", "[.]").replace("@", "[@]") + m.group(3)
    return value.replace(".", "[.]").replace("@", "[@]")
