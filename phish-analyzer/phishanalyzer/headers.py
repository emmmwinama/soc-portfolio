"""Header checks: authentication results, sender identity, and the delivery path."""

from __future__ import annotations

import re
from email.message import EmailMessage
from email.utils import getaddresses, parseaddr

from .domains import FREE_MAIL, BRANDS, brand_in_text, domain_of, is_public_ip, lookalike_brand, registrable
from .models import Hop, Indicator, Report

AUTH_RESULT = re.compile(r"\b(spf|dkim|dmarc|arc|compauth)\s*=\s*([a-z]+)", re.I)
AUTH_FIELD = re.compile(r"\b(smtp\.mailfrom|header\.from|header\.d|header\.i)\s*=\s*([^\s;]+)", re.I)
RECEIVED_FROM = re.compile(r"\bfrom\s+(\S+)", re.I)
RECEIVED_BY = re.compile(r"\bby\s+(\S+)", re.I)
RECEIVED_IP = re.compile(r"\[(\d{1,3}(?:\.\d{1,3}){3}|[0-9a-f:]+:[0-9a-f:]+)\]|\((?:[^()]*?\s)?(\d{1,3}(?:\.\d{1,3}){3})\)", re.I)


def _h(msg: EmailMessage, name: str) -> str:
    value = msg.get(name)
    return " ".join(str(value).split()) if value is not None else ""


def check_headers(msg: EmailMessage, report: Report) -> None:
    report.subject = _h(msg, "Subject")
    report.from_header = _h(msg, "From")
    report.to = _h(msg, "To")
    report.date = _h(msg, "Date")
    report.message_id = _h(msg, "Message-ID")
    report.reply_to = _h(msg, "Reply-To")
    report.return_path = _h(msg, "Return-Path").strip("<>")

    name, addr = parseaddr(report.from_header)
    report.from_address = addr
    _check_sender(report, name, addr)
    _check_auth(msg, report)
    _check_route(msg, report)


def _check_sender(report: Report, name: str, addr: str) -> None:
    add = report.indicators.append
    from_domain = domain_of(addr)
    if not from_domain:
        add(Indicator("sender", "medium", "No valid From address", report.from_header))
        return

    # 1. The display name hides a different address: "support@paypal.com" <x@evil.example>
    shown = re.search(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+", name or "")
    if shown and registrable(domain_of(shown.group(0))) != registrable(from_domain):
        add(Indicator("sender", "high", "Display name shows a different email address",
                      f"Reader sees '{shown.group(0)}', but the mail is really from {addr}"))

    # 2. The display name claims a brand the sending domain doesn't belong to.
    brand = brand_in_text(name or "")
    if brand and registrable(from_domain) not in BRANDS[brand]:
        free = registrable(from_domain) in FREE_MAIL
        add(Indicator("sender", "high" if free else "medium", f"Display name claims to be {brand.title()}",
                      f"'{name}' sent from {from_domain}" + (", a free webmail domain" if free else "")))

    # 3. The From domain itself imitates a brand.
    look = lookalike_brand(from_domain)
    if look:
        add(Indicator("sender", "high", f"Sender domain imitates {look[0].title()}", f"{from_domain} {look[1]}"))

    # 4. Replies go somewhere else.
    if report.reply_to:
        replies = [a for _, a in getaddresses([report.reply_to]) if a]
        for r in replies:
            rd = domain_of(r)
            if rd and registrable(rd) != registrable(from_domain):
                free = registrable(rd) in FREE_MAIL
                add(Indicator("sender", "high" if free else "medium", "Reply-To goes to a different domain",
                              f"Replies go to {r}" + (" (free webmail)" if free else "") + f", not {from_domain}"))

    # 5. Envelope sender differs. Common for legitimate bulk mail, so it only adds a little.
    rp = domain_of(report.return_path)
    if rp and registrable(rp) != registrable(from_domain):
        add(Indicator("sender", "low", "Return-Path domain differs from From",
                      f"Bounces go to {rp}. Normal for newsletters sent through a mailing service; odd for a personal message."))

    # 6. Message-ID created by a different domain.
    mid = re.search(r"@([^>\s]+)", report.message_id)
    if mid and registrable(mid.group(1)) != registrable(from_domain):
        add(Indicator("sender", "info", "Message-ID domain differs from From",
                      f"{mid.group(1)}. Often just the mail service used; useful for pivoting."))


def _check_auth(msg: EmailMessage, report: Report) -> None:
    add = report.indicators.append
    # The top Authentication-Results header was added by the receiving server, the
    # one you can trust. Lower ones may have been forged by the sender.
    headers = msg.get_all("Authentication-Results") or msg.get_all("ARC-Authentication-Results") or []
    if not headers:
        spf = _h(msg, "Received-SPF")
        if spf:
            report.auth["spf"] = spf.split()[0].lower()
        else:
            add(Indicator("auth", "info", "No Authentication-Results header",
                          "SPF/DKIM/DMARC results unknown. The message may have been saved before delivery."))
            return
    else:
        text = " ".join(str(headers[0]).split())
        for mech, result in AUTH_RESULT.findall(text):
            report.auth.setdefault(mech.lower(), result.lower())
        for key, value in AUTH_FIELD.findall(text):
            report.auth.setdefault(key.lower(), value.lower().strip(";"))

    spf, dkim, dmarc = report.auth.get("spf"), report.auth.get("dkim"), report.auth.get("dmarc")
    if dmarc == "fail":
        add(Indicator("auth", "high", "DMARC failed",
                      "The From domain's owner says mail like this is not from them."))
    elif dmarc in ("none", None) and (spf not in ("pass",) or dkim not in ("pass",)):
        add(Indicator("auth", "low", "No DMARC protection", "The From domain does not publish a DMARC policy, or it was not checked."))
    if spf in ("fail", "softfail"):
        add(Indicator("auth", "medium" if spf == "fail" else "low", f"SPF {spf}",
                      f"The sending server is not authorised to send for {report.auth.get('smtp.mailfrom', 'the envelope domain')}."))
    if dkim == "fail":
        add(Indicator("auth", "medium", "DKIM signature failed", "The message was altered, or the signature is forged."))
    if spf == "pass" and dkim == "pass" and dmarc == "pass":
        add(Indicator("auth", "info", "SPF, DKIM and DMARC all passed",
                      "The sending domain is authenticated. That proves who sent it, not that it is safe: attackers register their own domains."))


def _check_route(msg: EmailMessage, report: Report) -> None:
    received = msg.get_all("Received") or []
    for raw in received:  # newest (closest to you) first
        text = " ".join(str(raw).split())
        head, _, ts = text.rpartition(";")
        f = RECEIVED_FROM.search(head)
        b = RECEIVED_BY.search(head)
        ip_match = RECEIVED_IP.search(head)
        ip = (ip_match.group(1) or ip_match.group(2)) if ip_match else ""
        report.hops.append(Hop(f.group(1) if f else "", b.group(1) if b else "", ip, ts.strip()))
    # The oldest hop with a public IP is the best guess at where the mail entered the internet.
    for hop in reversed(report.hops):
        if hop.ip and is_public_ip(hop.ip):
            report.origin_ip = hop.ip
            break
    if report.origin_ip:
        report.indicators.append(Indicator("route", "info", "Originating IP", report.origin_ip))
