"""Detection rules for Linux auth logs."""

from __future__ import annotations

import re
from collections import defaultdict

from ..models import Event, Finding
from .common import Settings, detect_auth_failures, match_indicators, worst

PRIVILEGED_GROUPS = {"sudo", "wheel", "admin", "root", "adm", "docker", "lxd", "disk", "shadow"}
SHELL_COMMAND = re.compile(r"(?:^|/)(?:ba|z|da|k|c|tc|fi)?sh(?:\s+-[il]+)?\s*$|(?:^|/)su(?:\s+-)?(?:\s+root)?\s*$")


def detect(events: list[Event], settings: Settings) -> list[Finding]:
    by_kind: dict[str, list[Event]] = defaultdict(list)
    for e in events:
        by_kind[e.kind].append(e)

    findings = detect_auth_failures(
        failures=by_kind["ssh_failed"],
        successes=by_kind["ssh_accepted"],
        settings=settings,
        source_of=lambda e: e.get("ip"),
        user_of=lambda e: e.get("user"),
        techniques={"brute": "T1110.001", "spray": "T1110.003", "valid": "T1078"},
        label="SSH",
    )
    findings += _user_enumeration(by_kind["ssh_invalid_user"], settings)

    for e in by_kind["ssh_accepted"]:
        if e.get("user") == "root":
            findings.append(Finding(
                rule="root_ssh_login", title="Direct root login over SSH", severity="medium",
                technique="T1078.003", timestamp=e.timestamp, host=e.host,
                summary=f"root logged in from {e.get('ip')} using {e.get('method')}. Most hardening guides set PermitRootLogin no.",
                evidence=[e.raw],
            ))

    for e in by_kind["sudo_command"]:
        findings += _sudo(e)

    for e in by_kind["user_created"]:
        findings.append(Finding(
            rule="user_created", title="Local account created", severity="medium",
            technique="T1136.001", timestamp=e.timestamp, host=e.host,
            summary=f"New user '{e.get('user')}' (UID {e.get('uid')}). Confirm it matches a change request.",
            evidence=[e.raw],
        ))

    for e in by_kind["group_add"]:
        group = e.get("group")
        if group in PRIVILEGED_GROUPS:
            findings.append(Finding(
                rule="privileged_group_add", title="User added to a privileged group", severity="high",
                technique="T1098", timestamp=e.timestamp, host=e.host,
                summary=f"'{e.get('user')}' was added to '{group}', which grants root-level access.",
                evidence=[e.raw],
            ))

    for e in by_kind["su_session"]:
        by = e.get("by").split("(")[0]
        if e.get("user") == "root" and by and by != "root":
            findings.append(Finding(
                rule="su_to_root", title="su to root", severity="low",
                technique="T1548.003", timestamp=e.timestamp, host=e.host,
                summary=f"'{by}' switched to root with su.",
                evidence=[e.raw],
            ))
    return findings


def _user_enumeration(events: list[Event], settings: Settings) -> list[Finding]:
    by_ip: dict[str, set[str]] = defaultdict(set)
    first: dict[str, Event] = {}
    for e in events:
        by_ip[e.get("ip")].add(e.get("user"))
        first.setdefault(e.get("ip"), e)
    out = []
    for ip, users in by_ip.items():
        if len(users) >= settings.spray_users:
            e = first[ip]
            out.append(Finding(
                rule="user_enumeration", title="SSH username guessing", severity="medium",
                technique="T1110.003", timestamp=e.timestamp, host=e.host,
                summary=f"{ip} tried {len(users)} usernames that do not exist on this host (e.g. {', '.join(sorted(users)[:5])}).",
                evidence=[e.raw],
            ))
    return out


def _sudo(e: Event) -> list[Finding]:
    out = []
    problem = e.get("problem")
    command = e.get("command")
    if "NOT in sudoers" in problem:
        out.append(Finding(
            rule="sudo_not_allowed", title="sudo attempt by a user without rights", severity="medium",
            technique="T1548.003", timestamp=e.timestamp, host=e.host,
            summary=f"'{e.get('user')}' tried to run '{command}' as {e.get('runas')} but is not in sudoers.",
            evidence=[e.raw],
        ))
    elif "incorrect password" in problem:
        out.append(Finding(
            rule="sudo_bad_password", title="sudo password failures", severity="low",
            technique="T1548.003", timestamp=e.timestamp, host=e.host,
            summary=f"'{e.get('user')}': {problem} running '{command}'.",
            evidence=[e.raw],
        ))
    elif e.get("runas") == "root" and SHELL_COMMAND.search(command):
        out.append(Finding(
            rule="sudo_root_shell", title="Interactive root shell via sudo", severity="medium",
            technique="T1548.003", timestamp=e.timestamp, host=e.host,
            summary=f"'{e.get('user')}' opened a root shell: {command}",
            evidence=[e.raw],
        ))

    hits = match_indicators(command)
    if hits:
        out.append(Finding(
            rule="suspicious_command", title="Suspicious command run with sudo", severity=worst([h[2] for h in hits]),
            technique=hits[0][1], timestamp=e.timestamp, host=e.host,
            summary=f"'{e.get('user')}' ran: {command}  [{'; '.join(h[0] for h in hits)}]",
            evidence=[e.raw],
        ))
    return out
