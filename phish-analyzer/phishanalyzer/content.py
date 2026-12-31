"""Body checks: links, HTML forms and scripts, and pressure language."""

from __future__ import annotations

import re
from html.parser import HTMLParser
from urllib.parse import urlsplit

from .domains import (RISKY_TLDS, SHORTENERS, is_ip, lookalike_brand, registrable, unicode_host)
from .models import Indicator, Report, UrlInfo

URL_IN_TEXT = re.compile(r"(?i)\b(?:https?://|www\.)[^\s<>\"'()\[\]{}]+")
LOOKS_LIKE_URL = re.compile(r"(?i)^(?:https?://)?(?:[a-z0-9-]+\.)+[a-z]{2,}(?:[/:?#]\S*)?$")

# Phrases that push the reader to act before thinking. (pattern, label)
PRESSURE = [
    (r"\burgent(?:ly)?\b|\bimmediate(?:ly)?\b|\bas soon as possible\b", "urgency"),
    (r"within \d+ (?:hours?|hrs?|days?)|\b24 hours\b|\btoday only\b|\bfinal (?:notice|warning|reminder)\b", "deadline"),
    (r"\b(?:account|mailbox|access) (?:will be |has been |is )?(?:suspended|locked|disabled|deactivated|terminated|closed)\b", "threat of losing access"),
    (r"\bverify (?:your )?(?:account|identity|information|details|email)\b|\bconfirm your (?:account|identity|password|details)\b", "verification request"),
    (r"\bpassword (?:expires?|expired|expiry|expiration)\b|\breset your password\b|\bupdate your password\b", "password lure"),
    (r"\bunusual (?:sign-?in|activity|login)\b|\bsuspicious (?:activity|login|sign-?in)\b", "security alert lure"),
    (r"\bgift ?cards?\b|\bwire transfer\b|\bbank details (?:have )?changed\b|\bnew bank account\b|\bupdated? (?:banking|payment) (?:details|information)\b", "payment or gift-card request"),
    (r"\b(?:invoice|payment|remittance) (?:attached|overdue|due|advice)\b|\boverdue invoice\b", "invoice lure"),
    (r"\bshared a (?:file|document) with you\b|\bsecure (?:message|document)\b|\bvoicemail\b", "file-share or voicemail lure"),
    (r"\bpassword\s*(?:is|:)\s*\S+", "password supplied for an attachment"),
]


class HtmlScan(HTMLParser):
    """Collect links with their visible text, forms, scripts and redirects."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.links: list[tuple[str, str]] = []
        self.forms: list[dict] = []
        self.scripts = 0
        self.meta_refresh = ""
        self.text: list[str] = []
        self._href: str | None = None
        self._link_text: list[str] = []
        self._form: dict | None = None

    def handle_starttag(self, tag, attrs):
        a = {k.lower(): (v or "") for k, v in attrs}
        if tag == "a" and a.get("href"):
            self._href, self._link_text = a["href"].strip(), []
        elif tag == "form":
            self._form = {"action": a.get("action", ""), "password": False}
            self.forms.append(self._form)
        elif tag == "input" and a.get("type", "").lower() == "password":
            if self._form is None:
                self._form = {"action": "", "password": False}
                self.forms.append(self._form)
            self._form["password"] = True
        elif tag == "script":
            self.scripts += 1
        elif tag == "meta" and a.get("http-equiv", "").lower() == "refresh":
            self.meta_refresh = a.get("content", "")

    def handle_endtag(self, tag):
        if tag == "a" and self._href is not None:
            self.links.append((self._href, " ".join("".join(self._link_text).split())))
            self._href = None
        elif tag == "form":
            self._form = None

    def handle_data(self, data):
        if self._href is not None:
            self._link_text.append(data)
        self.text.append(data)


def analyse_url(url: str, shown: str = "", source: str = "body") -> UrlInfo:
    raw = url.strip()
    if raw.lower().startswith("www."):
        raw = "http://" + raw
    parts = urlsplit(raw)
    scheme = parts.scheme.lower()
    host = (parts.hostname or "").lower()
    info = UrlInfo(url=url, host=host, shown_as=shown, source=source)
    add = info.indicators.append

    if scheme in ("javascript", "data", "vbscript"):
        add(Indicator("url", "high", f"{scheme}: link", f"A link runs code or embeds content instead of opening a page: {url[:80]}"))
        return info
    if scheme not in ("http", "https") or not host:
        return info  # mailto:, tel:, #anchors and similar

    if "@" in parts.netloc:
        add(Indicator("url", "high", "Credentials trick in URL",
                      f"Everything before '@' is ignored by browsers; this really goes to {host}"))
    if is_ip(host):
        add(Indicator("url", "high", "Link points to a bare IP address", host))
    if "xn--" in host:
        add(Indicator("url", "medium", "Internationalised (punycode) domain",
                      f"{host} displays as {unicode_host(host)}"))
    look = lookalike_brand(host)
    if look:
        add(Indicator("url", "high", f"Link domain imitates {look[0].title()}", f"{host} {look[1]}"))
    reg = registrable(host)
    if reg in SHORTENERS:
        add(Indicator("url", "medium", "URL shortener hides the destination",
                      f"{reg}: expand it safely with a service like unshorten.it, never by clicking"))
    tld = host.rsplit(".", 1)[-1]
    if tld in RISKY_TLDS:
        add(Indicator("url", "low", f"Frequently abused top-level domain .{tld}", host))
    if host.count(".") - reg.count(".") >= 3:
        add(Indicator("url", "low", "Unusually deep subdomain chain", host))
    if parts.port and parts.port not in (80, 443):
        add(Indicator("url", "low", "Non-standard port", f"{host}:{parts.port}"))

    # The classic: the text says one place, the link goes to another.
    if shown and LOOKS_LIKE_URL.match(shown):
        shown_host = (urlsplit(shown if "://" in shown else "http://" + shown).hostname or "").lower()
        if shown_host and registrable(shown_host) != reg:
            add(Indicator("url", "high", "Link text and real destination differ",
                          f"Reader sees '{shown}', link goes to {host}"))
    return info


def check_body(text: str, html: str, report: Report, source: str = "body") -> HtmlScan | None:
    seen: set[str] = {u.url for u in report.urls}
    scan = None
    if html:
        scan = HtmlScan()
        try:
            scan.feed(html)
        except Exception:  # malformed HTML is common in phishing; keep what was parsed
            pass
        for href, shown in scan.links:
            if href not in seen:
                seen.add(href)
                report.urls.append(analyse_url(href, shown, source))
        _check_forms(scan, report, source)
        if scan.meta_refresh and "url=" in scan.meta_refresh.lower():
            target = scan.meta_refresh.split("=", 1)[-1].strip(" '\"")
            report.indicators.append(Indicator("content", "medium", "Automatic redirect", f"{source} redirects to {target}"))
        if re.search(r"(?i)\batob\s*\(|unescape\s*\(|fromCharCode|eval\s*\(|document\.write\s*\(|window\.location|location\.href\s*=", html):
            report.indicators.append(Indicator("content", "high" if source != "body" else "medium",
                                               "Obfuscated or redirecting script",
                                               f"{source} decodes or rewrites content in the browser (HTML smuggling, credential pages)"))
        text = text + "\n" + " ".join(scan.text)

    for m in URL_IN_TEXT.finditer(text):
        url = m.group(0).rstrip(".,;:!?")
        if url not in seen:
            seen.add(url)
            report.urls.append(analyse_url(url, "", source))

    if source == "body":
        _check_language(report.subject + "\n" + text, report)
    return scan


def _check_forms(scan: HtmlScan, report: Report, source: str) -> None:
    for form in scan.forms:
        action = form["action"]
        where = urlsplit(action).hostname if action.startswith("http") else ""
        if where and action not in {u.url for u in report.urls}:
            # Where the typed password goes is the most important IOC in the mail.
            report.urls.append(analyse_url(action, "form destination", source))
        if form["password"]:
            report.indicators.append(Indicator(
                "content", "high", "Password form",
                f"{source} contains a form asking for a password" + (f" that sends it to {where}" if where else "")))
        elif where:
            report.indicators.append(Indicator("content", "medium", "Form that submits to a website", f"{source} posts to {where}"))


def _check_language(text: str, report: Report) -> None:
    hits = []
    for pattern, label in PRESSURE:
        m = re.search(pattern, text, re.I)
        if m:
            hits.append(f"{label} ('{m.group(0)}')")
    if not hits:
        return
    severity = "medium" if len(hits) >= 3 else "low"
    report.indicators.append(Indicator("content", severity, f"Pressure language ({len(hits)} kinds)", "; ".join(hits)))
