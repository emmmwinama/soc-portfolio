"""Detection rules for Windows Security, System, PowerShell and Sysmon logs.

Event IDs used (the ones every SOC analyst should know by heart):
  4624  successful logon              4625  failed logon
  4720  user account created          4728/4732/4756  member added to a group
  4688  process created               4698  scheduled task created
  1102  Security log cleared          104   System log cleared
  7045  service installed (System)    4104  PowerShell script block
  Sysmon 1  process created (with full command line and hashes)
"""

from __future__ import annotations

import base64
import re
from collections import defaultdict

from ..models import Event, Finding
from .common import Settings, detect_auth_failures, match_indicators, worst

PRIVILEGED_GROUPS = {
    "administrators", "domain admins", "enterprise admins", "schema admins",
    "account operators", "backup operators", "server operators", "print operators",
    "remote desktop users", "dnsadmins", "group policy creator owners",
}
LOGON_TYPES = {"2": "interactive", "3": "network", "4": "batch", "5": "service",
               "7": "unlock", "8": "network cleartext", "9": "new credentials",
               "10": "remote desktop", "11": "cached interactive"}
SUSPICIOUS_SERVICE = re.compile(
    r"(?i)psexesvc|%comspec%|cmd(?:\.exe)?\s+/c|powershell|\\admin\$|\\temp\\|\\appdata\\|\\users\\public\\|rundll32|mshta")


def _source(e: Event) -> str:
    ip = e.get("IpAddress")
    if ip and ip not in ("-", "::1", "127.0.0.1"):
        return ip
    ws = e.get("WorkstationName")
    return ws if ws and ws != "-" else ""


def _is(e: Event, event_id: int, provider_hint: str = "") -> bool:
    return e.kind == f"win_{event_id}" and provider_hint.lower() in e.get("provider").lower()


def detect(events: list[Event], settings: Settings) -> list[Finding]:
    failures = [e for e in events if _is(e, 4625)]
    # Machine accounts (ending in $) log on constantly; they are not people.
    successes = [e for e in events if _is(e, 4624) and not e.get("TargetUserName").endswith("$")]

    findings = detect_auth_failures(
        failures=failures,
        successes=successes,
        settings=settings,
        source_of=_source,
        user_of=lambda e: e.get("TargetUserName"),
        techniques={"brute": "T1110", "spray": "T1110.003", "valid": "T1078"},
        label="Windows",
    )
    for f in findings:
        if f.rule == "success_after_failures":
            lt = next((e.get("LogonType") for e in successes if f.timestamp == e.timestamp), "")
            if lt:
                f.summary += f" Logon type {lt} ({LOGON_TYPES.get(lt, 'other')})."

    for e in events:
        if _is(e, 4720):
            findings.append(Finding(
                rule="user_created", title="User account created", severity="medium",
                technique="T1136", timestamp=e.timestamp, host=e.host,
                summary=f"'{e.get('SubjectUserName', '?')}' created account '{e.get('TargetUserName')}'.",
                evidence=[e.raw],
            ))
        elif e.kind in ("win_4728", "win_4732", "win_4756"):
            group = e.get("TargetUserName")
            member = next((v for v in (e.get("MemberName"), e.get("MemberSid")) if v and v != "-"), "?")
            if group.lower() in PRIVILEGED_GROUPS:
                findings.append(Finding(
                    rule="privileged_group_add", title="Member added to a privileged group", severity="high",
                    technique="T1098", timestamp=e.timestamp, host=e.host,
                    summary=f"'{e.get('SubjectUserName', '?')}' added {_short_dn(member)} to '{group}'.",
                    evidence=[e.raw],
                ))
        elif _is(e, 1102) or _is(e, 104, "eventlog"):
            which = "Security" if e.kind == "win_1102" else (e.get("channel") or "System")
            findings.append(Finding(
                rule="log_cleared", title="Event log cleared", severity="high",
                technique="T1070.001", timestamp=e.timestamp, host=e.host,
                summary=f"The {which} log was cleared by '{e.get('SubjectUserName', '?')}'. Attackers do this to hide what came before.",
                evidence=[e.raw],
            ))
        elif _is(e, 7045):
            path = e.get("ImagePath")
            bad = bool(SUSPICIOUS_SERVICE.search(path) or SUSPICIOUS_SERVICE.search(e.get("ServiceName")))
            findings.append(Finding(
                rule="service_installed", title="New service installed", severity="high" if bad else "low",
                technique="T1543.003", timestamp=e.timestamp, host=e.host,
                summary=f"Service '{e.get('ServiceName')}' -> {path} (start: {e.get('StartType') or '?'}, account: {e.get('AccountName') or '?'})"
                        + (". The path matches a known lateral-movement or malware pattern." if bad else ""),
                evidence=[e.raw],
            ))
        elif _is(e, 4698):
            content = e.get("TaskContent")
            hits = match_indicators(content)
            findings.append(Finding(
                rule="scheduled_task", title="Scheduled task created", severity=worst([h[2] for h in hits] + ["medium"]),
                technique="T1053.005", timestamp=e.timestamp, host=e.host,
                summary=f"'{e.get('SubjectUserName', '?')}' created task {e.get('TaskName')}"
                        + (f"  [{'; '.join(h[0] for h in hits)}]" if hits else ""),
                evidence=[e.raw],
            ))
        else:
            findings += _command_line(e)
    return findings


def _command_line(e: Event) -> list[Finding]:
    if _is(e, 4688):
        text, who, where = e.get("CommandLine") or e.get("NewProcessName"), e.get("SubjectUserName"), "process 4688"
    elif e.kind == "win_1" and "sysmon" in e.get("provider").lower():
        text, who, where = e.get("CommandLine"), e.get("User"), "Sysmon 1"
    elif _is(e, 4104, "powershell"):
        text, who, where = e.get("ScriptBlockText"), "", "PowerShell 4104"
    else:
        return []
    decoded = decode_powershell(text)
    hits = match_indicators(text) + match_indicators(decoded)
    if not hits:
        return []
    names = list(dict.fromkeys(h[0] for h in hits))  # de-duplicate, keep order
    evidence = [_clip(text)]
    if decoded:
        evidence.append("decoded -enc: " + _clip(decoded))
    return [Finding(
        rule="suspicious_command", title="Suspicious command or script", severity=worst([h[2] for h in hits]),
        technique=hits[0][1], timestamp=e.timestamp, host=e.host,
        summary=f"{where}{' by ' + who if who else ''}: {'; '.join(names)}",
        evidence=evidence + [e.raw],
    )]


ENCODED_ARG = re.compile(r"(?i)\s-e(?:n(?:c(?:odedcommand)?)?)?\s+([A-Za-z0-9+/=]{20,})")


def decode_powershell(command_line: str) -> str:
    """PowerShell -EncodedCommand is Base64 of UTF-16LE text. Return the plain text, or ""."""
    m = ENCODED_ARG.search(command_line or "")
    if not m:
        return ""
    try:
        return base64.b64decode(m.group(1), validate=True).decode("utf-16-le")
    except (ValueError, UnicodeDecodeError):
        return ""


def _clip(text: str, limit: int = 220) -> str:
    return text if len(text) <= limit else text[:limit] + "..."


def _short_dn(member: str) -> str:
    # "CN=svc_backup,CN=Users,DC=lab,DC=local" -> "svc_backup"
    m = re.match(r"(?i)CN=([^,]+)", member or "")
    return m.group(1) if m else (member or "?")
