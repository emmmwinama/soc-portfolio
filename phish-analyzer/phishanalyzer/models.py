"""Data types shared by every check."""

from __future__ import annotations

from dataclasses import dataclass, field

SEVERITIES = ["info", "low", "medium", "high"]
WEIGHTS = {"info": 0, "low": 5, "medium": 15, "high": 30}

# Score thresholds for the overall verdict.
LIKELY_PHISHING = 60
SUSPICIOUS = 25


@dataclass(frozen=True)
class Indicator:
    """One reason to be suspicious (or, at severity "info", a neutral fact)."""

    category: str  # "auth", "sender", "route", "url", "attachment", "content"
    severity: str
    title: str
    detail: str = ""

    @property
    def weight(self) -> int:
        return WEIGHTS[self.severity]


@dataclass
class UrlInfo:
    url: str
    host: str
    shown_as: str = ""  # the text a reader sees for an HTML link
    source: str = "body"  # "body" or the attachment it came from
    indicators: list[Indicator] = field(default_factory=list)


@dataclass
class Attachment:
    filename: str
    content_type: str
    size: int
    md5: str
    sha1: str
    sha256: str
    detected_type: str
    members: list[str] = field(default_factory=list)  # for archives
    indicators: list[Indicator] = field(default_factory=list)


@dataclass
class Hop:
    from_host: str
    by_host: str
    ip: str
    timestamp: str


@dataclass
class Report:
    path: str
    subject: str = ""
    from_header: str = ""
    from_address: str = ""
    reply_to: str = ""
    return_path: str = ""
    to: str = ""
    date: str = ""
    message_id: str = ""
    auth: dict[str, str] = field(default_factory=dict)
    hops: list[Hop] = field(default_factory=list)
    origin_ip: str = ""
    urls: list[UrlInfo] = field(default_factory=list)
    attachments: list[Attachment] = field(default_factory=list)
    indicators: list[Indicator] = field(default_factory=list)

    def all_indicators(self) -> list[Indicator]:
        """Every indicator once, including those attached to URLs and attachments."""
        seen, out = set(), []
        items = self.indicators + [i for u in self.urls for i in u.indicators] + [
            i for a in self.attachments for i in a.indicators]
        for i in items:
            if i not in seen:
                seen.add(i)
                out.append(i)
        return out

    @property
    def score(self) -> int:
        return sum(i.weight for i in self.all_indicators())

    @property
    def verdict(self) -> str:
        if self.score >= LIKELY_PHISHING:
            return "Likely phishing"
        if self.score >= SUSPICIOUS:
            return "Suspicious"
        return "No strong phishing indicators"
