"""Shared data types: one parsed log Event, one detection Finding."""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime

# Ordered lowest to highest so severities can be compared by index.
SEVERITIES = ["low", "medium", "high", "critical"]


def severity_rank(severity: str) -> int:
    return SEVERITIES.index(severity)


@dataclass
class Event:
    """One normalised log record, whatever file format it came from.

    kind     -- what happened, e.g. "ssh_failed" or "win_4625"
    fields   -- everything else we pulled out (user, ip, command line, ...)
    raw      -- the original line or a short description, kept as evidence
    """

    timestamp: datetime | None
    source: str
    kind: str
    host: str = ""
    fields: dict[str, str] = field(default_factory=dict)
    raw: str = ""

    def get(self, key: str, default: str = "") -> str:
        return self.fields.get(key, default) or default


@dataclass
class Finding:
    """Something an analyst should look at."""

    rule: str
    title: str
    severity: str
    technique: str  # MITRE ATT&CK technique ID, e.g. "T1110.001"
    timestamp: datetime | None
    host: str
    summary: str
    evidence: list[str] = field(default_factory=list)

    def to_dict(self) -> dict:
        return {
            "rule": self.rule,
            "title": self.title,
            "severity": self.severity,
            "technique": self.technique,
            "technique_url": attack_url(self.technique),
            "timestamp": self.timestamp.isoformat() if self.timestamp else None,
            "host": self.host,
            "summary": self.summary,
            "evidence": self.evidence,
        }


def attack_url(technique: str) -> str:
    """T1110.001 -> https://attack.mitre.org/techniques/T1110/001/"""
    return "https://attack.mitre.org/techniques/" + technique.replace(".", "/") + "/"
