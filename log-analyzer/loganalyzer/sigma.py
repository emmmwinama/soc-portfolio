"""Run Sigma rules (https://sigmahq.io) against parsed events.

Supported, which covers most single-event Sigma rules:
  logsource   product windows (service security / system / powershell / sysmon, category process_creation)
              and product linux (service auth / sshd / sudo, or any linux rule)
  detection   maps of field: value (AND across fields), lists of values (OR), lists of maps (OR),
              keyword lists matched against the whole event, null for "field is empty or missing"
  modifiers   contains, startswith, endswith, all, re, cased, exists
  wildcards   * and ? in plain values
  condition   and / or / not, parentheses, "1 of x*", "all of x*", "1 of them", "all of them"
Not supported: correlation rules, aggregation ("| count() > 5"), and the base64/windash/cidr modifiers.
A rule that uses them is skipped with a note rather than half-applied.

YAML: uses PyYAML when installed (pip install PyYAML); otherwise a small built-in parser that handles the
YAML subset Sigma rules are written in.
"""

from __future__ import annotations

import fnmatch
import re
from dataclasses import dataclass, field
from pathlib import Path

from .models import Event, Finding

LEVELS = {"informational": "low", "low": "low", "medium": "medium", "high": "high", "critical": "critical"}


# ---------------------------------------------------------------- YAML subset parser
class YamlError(ValueError):
    pass


def _strip_comment(line: str) -> str:
    out, quote = [], None
    for i, ch in enumerate(line):
        if quote:
            if ch == quote:
                quote = None
        elif ch in "'\"":
            quote = ch
        elif ch == "#" and (i == 0 or line[i - 1] in " \t"):
            break
        out.append(ch)
    return "".join(out).rstrip()


def _scalar(text: str):
    t = text.strip()
    if t == "":
        return None
    if t[0] == "'" and t.endswith("'") and len(t) >= 2:
        return t[1:-1].replace("''", "'")
    if t[0] == '"' and t.endswith('"') and len(t) >= 2:
        return bytes(t[1:-1], "utf-8").decode("unicode_escape")
    if t.startswith("[") and t.endswith("]"):
        inner = t[1:-1].strip()
        return [_scalar(x) for x in _split_flow(inner)] if inner else []
    low = t.lower()
    if low in ("null", "~"):
        return None
    if low in ("true", "false"):
        return low == "true"
    if re.fullmatch(r"-?\d+", t):
        return int(t)
    return t


def _split_flow(s: str) -> list[str]:
    parts, cur, quote = [], [], None
    for ch in s:
        if quote:
            cur.append(ch)
            if ch == quote:
                quote = None
        elif ch in "'\"":
            quote = ch
            cur.append(ch)
        elif ch == ",":
            parts.append("".join(cur))
            cur = []
        else:
            cur.append(ch)
    parts.append("".join(cur))
    return [p.strip() for p in parts]


def _key_value(content: str):
    """Split 'key: value' at the first colon that is followed by a space or the end (outside quotes)."""
    quote = None
    for i, ch in enumerate(content):
        if quote:
            if ch == quote:
                quote = None
        elif ch in "'\"":
            quote = ch
        elif ch == ":" and (i + 1 == len(content) or content[i + 1] in " \t"):
            key = content[:i].strip().strip("'\"")
            return key, content[i + 1:].strip()
    return None


def parse_yaml(text: str):
    lines = []
    raw = text.replace("\t", "    ").splitlines()
    i = 0
    while i < len(raw):
        line = raw[i]
        if line.strip() in ("---", "..."):
            if lines:
                break   # only the first document of a multi-document file
            i += 1
            continue
        stripped = _strip_comment(line)
        if stripped.strip():
            lines.append((len(stripped) - len(stripped.lstrip(" ")), stripped.strip(), i, raw))
        i += 1
    value, _ = _block(lines, 0, lines[0][0] if lines else 0)
    return value


def _block_scalar(lines, idx, parent_indent, style):
    """Collect a '|' or '>' block. Returns (text, next_index)."""
    raw_all = lines[idx][3]
    start_raw = lines[idx][2] + 1
    # the block runs until the next parsed line that is not more indented than its key
    j = idx + 1
    while j < len(lines) and lines[j][0] > parent_indent:
        j += 1
    end_raw = lines[j][2] if j < len(lines) else len(raw_all)
    body = [r.rstrip() for r in raw_all[start_raw:end_raw]]
    nonblank = [b for b in body if b.strip()]
    pad = min((len(b) - len(b.lstrip(" ")) for b in nonblank), default=0)
    body = [b[pad:] for b in body]
    while body and not body[-1].strip():
        body.pop()
    text = "\n".join(body) if style.startswith("|") else " ".join(b.strip() for b in body if b.strip())
    return text, j


def _block(lines, idx, indent):
    if idx >= len(lines):
        return None, idx
    if lines[idx][1].startswith("- ") or lines[idx][1] == "-":
        return _list(lines, idx, indent)
    return _map(lines, idx, indent)


def _map(lines, idx, indent):
    out = {}
    while idx < len(lines) and lines[idx][0] == indent and not lines[idx][1].startswith("-"):
        kv = _key_value(lines[idx][1])
        if kv is None:
            raise YamlError(f"line {lines[idx][2] + 1}: expected 'key: value'")
        key, rest = kv
        if rest in ("|", ">", "|-", ">-", "|+", ">+"):
            out[key], idx = _block_scalar(lines, idx, indent, rest)
            continue
        if rest:
            out[key] = _scalar(rest)
            idx += 1
            continue
        idx += 1
        if idx < len(lines) and (lines[idx][0] > indent or (lines[idx][0] == indent and lines[idx][1].startswith("-"))):
            out[key], idx = _block(lines, idx, lines[idx][0])
        else:
            out[key] = None
    return out, idx


def _list(lines, idx, indent):
    out = []
    while idx < len(lines) and lines[idx][0] == indent and (lines[idx][1].startswith("- ") or lines[idx][1] == "-"):
        item = lines[idx][1][1:].strip()
        if not item:
            idx += 1
            val, idx = _block(lines, idx, lines[idx][0]) if idx < len(lines) and lines[idx][0] > indent else (None, idx)
            out.append(val)
            continue
        kv = _key_value(item) if not item.startswith(("'", '"', "[")) else None
        if kv:
            # "- key: value" starts a map whose other keys sit 2 columns further in
            child_indent = indent + 2
            sub = [(child_indent, item, lines[idx][2], lines[idx][3])]
            j = idx + 1
            while j < len(lines) and lines[j][0] > indent:
                sub.append(lines[j])
                j += 1
            val, _ = _map(sub, 0, child_indent)
            out.append(val)
            idx = j
        else:
            out.append(_scalar(item))
            idx += 1
    return out, idx


def load_yaml(text: str):
    try:
        import yaml  # type: ignore
        return yaml.safe_load(text)
    except ImportError:
        return parse_yaml(text)


# ---------------------------------------------------------------- rules
@dataclass
class Rule:
    path: str
    id: str
    title: str
    level: str
    technique: str
    description: str
    logsource: dict
    detection: dict
    condition: str
    falsepositives: list[str] = field(default_factory=list)


class UnsupportedRule(ValueError):
    pass


def load_rules(paths: list[str]) -> tuple[list[Rule], list[str]]:
    """Load .yml/.yaml files (directories are searched recursively). Returns (rules, notes about skipped files)."""
    rules, notes = [], []
    files: list[Path] = []
    for p in paths:
        path = Path(p)
        if path.is_dir():
            files += sorted(x for x in path.rglob("*") if x.suffix.lower() in (".yml", ".yaml"))
        elif path.is_file():
            files.append(path)
        else:
            notes.append(f"{p}: not found")
    for f in files:
        try:
            doc = load_yaml(f.read_text(encoding="utf-8"))
            rules.append(_rule_from(doc, str(f)))
        except (YamlError, UnsupportedRule, ValueError, KeyError, TypeError) as e:
            notes.append(f"{f.name}: skipped ({e})")
    return rules, notes


def _rule_from(doc: dict, path: str) -> Rule:
    if not isinstance(doc, dict) or "detection" not in doc:
        raise UnsupportedRule("no detection section")
    if "correlation" in doc:
        raise UnsupportedRule("correlation rules are not supported")
    det = dict(doc["detection"])
    condition = det.pop("condition", None)
    if isinstance(condition, list):
        condition = " or ".join(f"({c})" for c in condition)
    if not condition:
        raise UnsupportedRule("no condition")
    if "|" in condition:
        raise UnsupportedRule("aggregation conditions are not supported")
    for name, sel in det.items():
        for key in _keys(sel):
            mods = key.split("|")[1:]
            bad = [m for m in mods if m not in ("contains", "startswith", "endswith", "all", "re", "cased", "exists")]
            if bad:
                raise UnsupportedRule(f"modifier '{bad[0]}' in {name} is not supported")
    tags = [str(t).lower() for t in (doc.get("tags") or [])]
    techniques = [t.split(".", 1)[1].upper() for t in tags if re.fullmatch(r"attack\.t\d{4}(\.\d{3})?", t)]
    return Rule(
        path=path, id=str(doc.get("id") or Path(path).stem), title=str(doc.get("title") or Path(path).stem),
        level=LEVELS.get(str(doc.get("level") or "medium").lower(), "medium"),
        technique=techniques[0] if techniques else "",
        description=" ".join(str(doc.get("description") or "").split()),
        logsource={k: str(v).lower() for k, v in (doc.get("logsource") or {}).items()},
        detection=det, condition=str(condition), falsepositives=[str(x) for x in (doc.get("falsepositives") or [])],
    )


def _keys(sel) -> list[str]:
    if isinstance(sel, dict):
        return list(sel.keys())
    if isinstance(sel, list):
        return [k for item in sel if isinstance(item, dict) for k in item.keys()]
    return []


# ---------------------------------------------------------------- event view
# Field names Sigma uses, mapped onto what our parsers produce.
PROCESS_4688 = {"Image": "NewProcessName", "ParentImage": "ParentProcessName", "User": "SubjectUserName"}


def event_fields(e: Event) -> dict[str, str]:
    f = dict(e.fields)
    if e.source == "windows":
        f.setdefault("EventID", f.get("event_id", ""))
        f.setdefault("Channel", f.get("channel", ""))
        f.setdefault("Provider_Name", f.get("provider", ""))
        f.setdefault("Computer", e.host)
        if f.get("event_id") == "4688":
            for sigma_name, ours in PROCESS_4688.items():
                if ours in f:
                    f.setdefault(sigma_name, f[ours])
    else:
        f.setdefault("host", e.host)
    return f


def logsource_matches(ls: dict, e: Event) -> bool:
    product, service, category = ls.get("product"), ls.get("service"), ls.get("category")
    if e.source == "windows":
        if product and product != "windows":
            return False
        ch, prov, eid = e.get("channel").lower(), e.get("provider").lower(), e.get("event_id")
        if category == "process_creation":
            return (eid == "4688" and ch == "security") or (eid == "1" and "sysmon" in prov)
        if category:
            return False   # other categories (network_connection, registry_set …) need Sysmon mappings not built yet
        if service:
            return {"security": ch == "security", "system": ch == "system", "sysmon": "sysmon" in prov,
                    "powershell": "powershell" in ch, "application": ch == "application"}.get(service, False)
        return True
    if e.source == "authlog":
        if product and product != "linux":
            return False
        if service in (None, "auth", "sshd", "sudo", "syslog"):
            return category is None
        return False
    return False


# ---------------------------------------------------------------- matching
def _value_match(actual: str | None, expected, mods: list[str]) -> bool:
    if "exists" in mods:
        return (actual not in (None, "")) == bool(expected)
    if expected is None:
        return actual in (None, "")
    if actual is None:
        return False
    a, x = str(actual), str(expected)
    if "re" in mods:
        return re.search(x, a) is not None
    if "cased" not in mods:
        a, x = a.lower(), x.lower()
    if "contains" in mods:
        return x in a
    if "startswith" in mods:
        return a.startswith(x)
    if "endswith" in mods:
        return a.endswith(x)
    if "*" in x or "?" in x:
        return fnmatch.fnmatchcase(a, x)
    return a == x


def _field_match(fields: dict, key: str, expected) -> bool:
    name, *mods = key.split("|")
    actual = fields.get(name)
    values = expected if isinstance(expected, list) else [expected]
    if "all" in mods:
        return all(_value_match(actual, v, mods) for v in values)
    return any(_value_match(actual, v, mods) for v in values)


def _keyword_text(e: Event) -> str:
    return (e.raw + " " + " ".join(str(v) for v in e.fields.values())).lower()


def _selection_match(sel, e: Event, fields: dict) -> bool:
    if isinstance(sel, dict):
        return all(_field_match(fields, k, v) for k, v in sel.items())
    if isinstance(sel, list):
        if all(isinstance(x, dict) for x in sel):
            return any(_selection_match(x, e, fields) for x in sel)
        text = _keyword_text(e)   # keyword list: any keyword anywhere in the event
        return any(str(k).lower().strip("*") in text for k in sel if k is not None)
    if isinstance(sel, (str, int)):
        return str(sel).lower().strip("*") in _keyword_text(e)
    return False


class _Cond:
    """Recursive-descent evaluator for Sigma condition strings."""

    def __init__(self, text: str, names: list[str]):
        self.toks = re.findall(r"\(|\)|[^\s()]+", text)
        self.names = names
        self.i = 0

    def evaluate(self, truth) -> bool:
        self.i, self.truth = 0, truth
        val = self._or()
        if self.i != len(self.toks):
            raise UnsupportedRule(f"cannot parse condition near '{' '.join(self.toks[self.i:])}'")
        return val

    def _peek(self):
        return self.toks[self.i].lower() if self.i < len(self.toks) else None

    def _or(self):
        val = self._and()
        while self._peek() == "or":
            self.i += 1
            rhs = self._and()
            val = val or rhs
        return val

    def _and(self):
        val = self._not()
        while self._peek() == "and":
            self.i += 1
            rhs = self._not()
            val = val and rhs
        return val

    def _not(self):
        if self._peek() == "not":
            self.i += 1
            return not self._not()
        return self._atom()

    def _atom(self):
        tok = self._peek()
        if tok is None:
            raise UnsupportedRule("condition ends too early")
        if tok == "(":
            self.i += 1
            val = self._or()
            if self._peek() != ")":
                raise UnsupportedRule("missing ')' in condition")
            self.i += 1
            return val
        if tok in ("1", "all", "any") and self.i + 2 < len(self.toks) and self.toks[self.i + 1].lower() == "of":
            quant, target = tok, self.toks[self.i + 2]
            self.i += 3
            names = self.names if target.lower() == "them" else [n for n in self.names if fnmatch.fnmatchcase(n, target)]
            if not names:
                raise UnsupportedRule(f"'{target}' matches no selection")
            results = [self.truth(n) for n in names]
            return all(results) if quant == "all" else any(results)
        name = self.toks[self.i]
        self.i += 1
        if name not in self.names:
            raise UnsupportedRule(f"condition names unknown selection '{name}'")
        return self.truth(name)


def evaluate(rule: Rule, e: Event) -> bool:
    if not logsource_matches(rule.logsource, e):
        return False
    fields = event_fields(e)
    cache: dict[str, bool] = {}

    def truth(name: str) -> bool:
        if name not in cache:
            cache[name] = _selection_match(rule.detection[name], e, fields)
        return cache[name]

    return _Cond(rule.condition, list(rule.detection.keys())).evaluate(truth)


def check_rules(rules: list[Rule]) -> list[str]:
    """Parse every condition once up front, so a broken rule is reported instead of failing mid-run."""
    problems = []
    for r in list(rules):
        try:
            _Cond(r.condition, list(r.detection.keys())).evaluate(lambda n: False)
        except UnsupportedRule as ex:
            problems.append(f"{Path(r.path).name}: skipped ({ex})")
            rules.remove(r)
    return problems


def run(rules: list[Rule], events: list[Event]) -> list[Finding]:
    findings = []
    for rule in rules:
        hits = [e for e in events if evaluate(rule, e)]
        for e in hits:
            findings.append(Finding(
                rule="sigma:" + rule.id, title=rule.title, severity=rule.level, technique=rule.technique,
                timestamp=e.timestamp, host=e.host,
                summary=(rule.description or "Sigma rule matched.") + (f" Known false positives: {'; '.join(rule.falsepositives)}." if rule.falsepositives else ""),
                evidence=[e.raw, f"rule: {Path(rule.path).name}"],
            ))
    return findings
