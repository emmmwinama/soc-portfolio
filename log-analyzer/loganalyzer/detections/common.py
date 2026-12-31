"""Building blocks shared by the Linux and Windows rules."""

from __future__ import annotations

import re
from collections import defaultdict
from dataclasses import dataclass
from datetime import datetime, timedelta

from ..models import Event, Finding, severity_rank


@dataclass
class Settings:
    threshold: int = 5        # failed logins that count as brute force...
    window_minutes: int = 10  # ...inside this many minutes
    spray_users: int = 5      # distinct accounts tried from one source = spraying


def busiest_window(times: list[datetime], minutes: int) -> tuple[int, datetime, datetime]:
    """Largest number of timestamps that fit in any `minutes`-long window.

    Classic two-pointer sliding window over the sorted times. Returns
    (count, window start, window end).
    """
    times = sorted(times)
    span = timedelta(minutes=minutes)
    best = (0, times[0], times[0]) if times else (0, datetime.min, datetime.min)
    left = 0
    for right, t in enumerate(times):
        while t - times[left] > span:
            left += 1
        count = right - left + 1
        if count > best[0]:
            best = (count, times[left], t)
    return best


def detect_auth_failures(
    failures: list[Event],
    successes: list[Event],
    settings: Settings,
    source_of,
    user_of,
    techniques: dict[str, str],
    label: str,
) -> list[Finding]:
    """Brute force, password spraying and success-after-failures.

    The same three rules apply to SSH and to Windows logons; only the field
    names differ, so callers pass `source_of` / `user_of` to pull them out.
    """
    findings: list[Finding] = []
    by_source: dict[str, list[Event]] = defaultdict(list)
    for e in failures:
        if e.timestamp and source_of(e):
            by_source[source_of(e)].append(e)

    flagged: set[str] = set()
    for src, events in by_source.items():
        events.sort(key=lambda e: e.timestamp)
        users = sorted({user_of(e) for e in events if user_of(e)})
        count, start, end = busiest_window([e.timestamp for e in events], settings.window_minutes)
        host = events[0].host

        if count >= settings.threshold:
            flagged.add(src)
            findings.append(Finding(
                rule="brute_force", title=f"{label} brute force", severity="high",
                technique=techniques["brute"], timestamp=start, host=host,
                summary=(f"{src} failed {count} logins between {start:%H:%M:%S} and {end:%H:%M:%S} "
                         f"({len(events)} failures in total) against {_list(users)}"),
                evidence=[e.raw for e in events[:3]] + ([f"... {len(events) - 3} more"] if len(events) > 3 else []),
            ))

        if len(users) >= settings.spray_users:
            flagged.add(src)
            findings.append(Finding(
                rule="password_spray", title=f"{label} password spraying", severity="high",
                technique=techniques["spray"], timestamp=events[0].timestamp, host=host,
                summary=f"{src} tried {len(users)} different accounts: {_list(users)}",
                evidence=[e.raw for e in events[:3]],
            ))

    # The most important follow-up: did a noisy source eventually get in?
    for e in successes:
        src = source_of(e)
        if src not in flagged or not e.timestamp:
            continue
        prior = [f for f in by_source[src] if f.timestamp <= e.timestamp]
        if prior:
            findings.append(Finding(
                rule="success_after_failures", title=f"{label} login succeeded after repeated failures",
                severity="critical", technique=techniques["valid"], timestamp=e.timestamp, host=e.host,
                summary=f"{src} logged in as '{user_of(e)}' after {len(prior)} failed attempts. Treat the account as compromised until proven otherwise.",
                evidence=[prior[-1].raw, e.raw],
            ))
    return findings


def _list(items: list[str], limit: int = 6) -> str:
    if len(items) <= limit:
        return ", ".join(items) or "(no usernames recorded)"
    return ", ".join(items[:limit]) + f" and {len(items) - limit} more"


# Command-line and script indicators. Each: (name, regex, technique, severity).
# Used for Linux sudo commands, Windows 4688 / Sysmon 1 / PowerShell 4104.
COMMAND_INDICATORS: list[tuple[str, re.Pattern, str, str]] = [
    ("Encoded PowerShell command", re.compile(r"(?i)\s-e(?:n(?:c(?:odedcommand)?)?)?\s+[A-Za-z0-9+/=]{40,}"), "T1059.001", "high"),
    ("Invoke-Expression", re.compile(r"(?i)\b(?:iex|invoke-expression)\b"), "T1059.001", "medium"),
    ("Download cradle", re.compile(r"(?i)downloadstring|downloadfile|net\.webclient|invoke-webrequest|\biwr\b|start-bitstransfer"), "T1105", "high"),
    ("Base64 decoding in script", re.compile(r"(?i)frombase64string"), "T1027", "medium"),
    ("Hidden window", re.compile(r"(?i)-w(?:indowstyle)?\s+hid(?:den)?\b"), "T1564.003", "medium"),
    ("Certutil download", re.compile(r"(?i)certutil(?:\.exe)?\b.*-urlcache"), "T1105", "high"),
    ("Bitsadmin transfer", re.compile(r"(?i)bitsadmin(?:\.exe)?\b.*/transfer"), "T1197", "high"),
    ("Mshta remote script", re.compile(r"(?i)mshta(?:\.exe)?\s+[\"']?(?:https?:|javascript:|vbscript:)"), "T1218.005", "high"),
    ("Rundll32 script execution", re.compile(r"(?i)rundll32(?:\.exe)?\b.*javascript:"), "T1218.011", "high"),
    ("Credential dumping tool", re.compile(r"(?i)mimikatz|sekurlsa|lsadump::|invoke-mimikatz"), "T1003", "critical"),
    ("LSASS memory dump", re.compile(r"(?i)procdump.*lsass|comsvcs(?:\.dll)?.*minidump"), "T1003.001", "critical"),
    ("Registry hive export", re.compile(r"(?i)reg(?:\.exe)?\s+save\s+hklm\\(?:sam|system|security)\b"), "T1003.002", "critical"),
    ("Shadow copy deletion", re.compile(r"(?i)vssadmin(?:\.exe)?\s+delete\s+shadows|wmic(?:\.exe)?\s+shadowcopy\s+delete"), "T1490", "critical"),
    ("Event log clearing", re.compile(r"(?i)wevtutil(?:\.exe)?\s+cl\b|clear-eventlog"), "T1070.001", "high"),
    ("Account added from command line", re.compile(r"(?i)\bnet1?(?:\.exe)?\s+(?:user|localgroup)\b.*\s/add\b"), "T1136.001", "high"),
    ("Reverse shell", re.compile(r"/dev/tcp/|\bnc(?:at)?\b.*\s-e\s|bash -i >&|python3? -c .*socket"), "T1059.004", "critical"),
    ("Download and execute", re.compile(r"(?:curl|wget)\b[^|;]*\|\s*(?:ba)?sh\b"), "T1105", "high"),
]


def match_indicators(text: str) -> list[tuple[str, str, str]]:
    """Return (name, technique, severity) for every indicator found in text."""
    return [(name, tech, sev) for name, rx, tech, sev in COMMAND_INDICATORS if rx.search(text or "")]


def worst(severities: list[str]) -> str:
    return max(severities, key=severity_rank)
