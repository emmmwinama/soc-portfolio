"""Load an .eml file and run every check on it."""

from __future__ import annotations

from email import policy
from email.message import EmailMessage
from email.parser import BytesParser

from . import attachments, content, headers
from .models import Report


def load(path: str) -> EmailMessage:
    with open(path, "rb") as f:
        return BytesParser(policy=policy.default).parse(f)


def _text(part: EmailMessage) -> str:
    try:
        return part.get_content()
    except (LookupError, UnicodeError, KeyError):  # unknown or lying charset
        payload = part.get_payload(decode=True) or b""
        return payload.decode("utf-8", errors="replace")


def analyse_message(msg: EmailMessage, path: str = "") -> Report:
    report = Report(path=path)
    headers.check_headers(msg, report)

    text_parts, html_parts, files = [], [], []
    for part in msg.walk():
        if part.is_multipart():
            continue
        if part.get_content_type() == "message/rfc822":
            continue  # forwarded mails are analysed separately; see README
        filename = part.get_filename()
        disposition = part.get_content_disposition()
        if filename or disposition == "attachment":
            files.append(part)
        elif part.get_content_type() == "text/plain":
            text_parts.append(_text(part))
        elif part.get_content_type() == "text/html":
            html_parts.append(_text(part))

    content.check_body("\n".join(text_parts), "\n".join(html_parts), report)

    for part in files:
        data = part.get_payload(decode=True) or b""
        name = part.get_filename() or "(unnamed)"
        att = attachments.inspect(name, part.get_content_type(), data)
        report.attachments.append(att)
        # HTML-type attachments are web pages in disguise: scan them like a body.
        if att.detected_type in ("HTML", "SVG image") or name.lower().endswith((".html", ".htm", ".svg", ".shtml")):
            content.check_body("", data.decode("utf-8", errors="replace"), report, source=f"attachment '{name}'")
    return report


def analyse_file(path: str) -> Report:
    return analyse_message(load(path), path)
