"""Parser for Linux authentication logs.

Handles /var/log/auth.log (Debian/Ubuntu), /var/log/secure (RHEL/Fedora)
and `journalctl --output=short` / `--output=short-iso` exports.

Two timestamp styles exist in the wild:
    classic:  Oct  1 08:12:33 web01 sshd[1234]: Failed password for root from ...
    ISO 8601: 2026-10-01T08:12:33.123456+00:00 web01 sshd[1234]: Failed password ...
The classic style has no year, so we assume one (see `parse_classic_time`).
"""

from __future__ import annotations

import re
from datetime import datetime
from typing import Iterator

from ..models import Event

CLASSIC = re.compile(
    r"^(?P<mon>[A-Z][a-z]{2})\s+(?P<day>\d{1,2})\s+(?P<time>\d{2}:\d{2}:\d{2})\s+"
    r"(?P<host>\S+)\s+(?P<proc>[^\s\[:]+)(?:\[(?P<pid>\d+)\])?:\s+(?P<msg>.*)$"
)
ISO = re.compile(
    r"^(?P<ts>\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?)\s+"
    r"(?P<host>\S+)\s+(?P<proc>[^\s\[:]+)(?:\[(?P<pid>\d+)\])?:\s+(?P<msg>.*)$"
)

# Each message pattern maps to an event kind. The first match wins, so more
# specific patterns go first.
MESSAGE_PATTERNS: list[tuple[str, re.Pattern]] = [
    ("ssh_failed", re.compile(
        r"Failed (?:password|publickey|none|keyboard-interactive/pam) for "
        r"(?P<invalid>invalid user )?(?P<user>\S*) from (?P<ip>\S+) port (?P<port>\d+)")),
    ("ssh_accepted", re.compile(
        r"Accepted (?P<method>\S+) for (?P<user>\S+) from (?P<ip>\S+) port (?P<port>\d+)")),
    ("ssh_invalid_user", re.compile(
        r"Invalid user (?P<user>\S*) from (?P<ip>\S+)")),
    ("sudo_command", re.compile(
        r"^\s*(?P<user>\S+) : (?:(?P<problem>[^;]*?) ; )?TTY=(?P<tty>\S+) ; PWD=(?P<pwd>.*?) ; "
        r"USER=(?P<runas>\S+) ; (?:.*?; )?COMMAND=(?P<command>.*)$")),
    ("user_created", re.compile(
        r"new user: name=(?P<user>[^,]+), UID=(?P<uid>\d+)")),
    ("group_add", re.compile(
        r"add '(?P<user>[^']+)' to (?:shadow )?group '(?P<group>[^']+)'")),
    ("group_add", re.compile(
        r"user (?P<user>\S+) added by (?P<by>\S+) to group (?P<group>\S+)")),
    ("su_session", re.compile(
        r"pam_unix\(su(?:-l)?:session\): session opened for user (?P<user>\S+?)(?:\(uid=\d+\))? by (?P<by>\S*)")),
]

MONTHS = {m: i for i, m in enumerate(
    ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], start=1)}


def parse_classic_time(mon: str, day: str, time: str, year: int | None, now: datetime) -> datetime | None:
    """Build a datetime for a year-less syslog timestamp.

    With no explicit year we use the current one, and step back a year if
    that would put the event in the future (a December log read in January).
    """
    month = MONTHS.get(mon)
    if month is None:
        return None
    hh, mm, ss = (int(x) for x in time.split(":"))
    guess_year = year if year is not None else now.year
    try:
        ts = datetime(guess_year, month, int(day), hh, mm, ss)
    except ValueError:
        return None
    if year is None and ts > now:
        ts = ts.replace(year=guess_year - 1)
    return ts


def parse_iso_time(text: str) -> datetime | None:
    # Keep at most 6 fractional digits so fromisoformat accepts it, then drop
    # the timezone: auth logs are compared with each other, all from one host.
    text = re.sub(r"(\.\d{6})\d+", r"\1", text).replace("Z", "+00:00")
    try:
        return datetime.fromisoformat(text).replace(tzinfo=None)
    except ValueError:
        return None


def classify(message: str) -> tuple[str, dict[str, str]]:
    for kind, pattern in MESSAGE_PATTERNS:
        m = pattern.search(message)
        if m:
            fields = {k: v for k, v in m.groupdict().items() if v is not None}
            return kind, fields
    return "other", {}


def parse_lines(lines, year: int | None = None, now: datetime | None = None, keep_other: bool = False) -> Iterator[Event]:
    """Yield Events for the lines the rules care about. keep_other=True also yields every other syslog
    line (kind "other"), for Sigma keyword rules that search whole lines."""
    now = now or datetime.now()
    for line in lines:
        line = line.rstrip("\r\n")
        if not line:
            continue
        m = CLASSIC.match(line)
        if m:
            ts = parse_classic_time(m["mon"], m["day"], m["time"], year, now)
        else:
            m = ISO.match(line)
            if not m:
                continue  # not a syslog line (e.g. journalctl "-- Boot ..." banners)
            ts = parse_iso_time(m["ts"])
        kind, fields = classify(m["msg"])
        if kind == "other" and not keep_other:
            continue
        fields["process"] = m["proc"]
        yield Event(timestamp=ts, source="authlog", kind=kind, host=m["host"], fields=fields, raw=line)


def parse_file(path: str, year: int | None = None, keep_other: bool = False) -> Iterator[Event]:
    with open(path, encoding="utf-8", errors="replace") as f:
        yield from parse_lines(f, year=year, keep_other=keep_other)
