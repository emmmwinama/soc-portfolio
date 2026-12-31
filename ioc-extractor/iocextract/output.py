"""Write results as text, CSV, JSON or a STIX 2.1 bundle."""

from __future__ import annotations

import csv
import io
import json
import uuid
from datetime import datetime, timezone

from .extract import LABELS, Result
from .refang import defang

# Where an analyst would look each type up next (opened by hand, never fetched by this tool).
PIVOTS = {
    "ipv4": "https://www.abuseipdb.com/check/{v}",
    "domain": "https://www.virustotal.com/gui/domain/{v}",
    "md5": "https://www.virustotal.com/gui/file/{v}",
    "sha1": "https://www.virustotal.com/gui/file/{v}",
    "sha256": "https://www.virustotal.com/gui/file/{v}",
    "cve": "https://nvd.nist.gov/vuln/detail/{v}",
    "attack": "https://attack.mitre.org/techniques/{v}/",
}


def _pivot(kind: str, value: str) -> str:
    if kind == "attack":
        value = value.replace(".", "/")
        if value.startswith("TA"):
            return f"https://attack.mitre.org/tactics/{value}/"
    tpl = PIVOTS.get(kind)
    return tpl.format(v=value) if tpl else ""


def _safe_context(text: str, values: list[str], refanged: bool) -> str:
    if refanged:
        return text
    for v in sorted(values, key=len, reverse=True):  # longest first so URLs win over their domains
        text = text.replace(v, defang(v, "url" if "://" in v else ""))
    return text


def to_text(result: Result, refanged: bool = False, context: bool = False, pivots: bool = False) -> str:
    groups = result.by_kind()
    all_values = [i.value for i in result.iocs.values() if i.kind in ("url", "domain", "ipv4", "ipv6", "email")]
    out = io.StringIO()
    total = sum(len(v) for v in groups.values())
    out.write(f"{total} unique IOCs" + (" (defanged; use --refang for raw values)" if not refanged else "") + "\n")
    for kind, items in groups.items():
        out.write(f"\n{LABELS[kind]} ({len(items)})\n")
        for i in items:
            shown = i.value if refanged else defang(i.value, kind)
            extra = []
            if i.count > 1:
                extra.append(f"x{i.count}")
            if i.note:
                extra.append(i.note)
            out.write(f"  {shown}" + (f"   [{', '.join(extra)}]" if extra else "") + "\n")
            if context and i.context:
                out.write(f"      > {_safe_context(i.context, all_values, refanged)}\n")
            if pivots and _pivot(kind, i.value):
                out.write(f"      {_pivot(kind, i.value)}\n")
    if result.dropped:
        out.write("\nFiltered out as noise: " + ", ".join(f"{n} {reason}" for reason, n in sorted(result.dropped.items())) + "\n")
    return out.getvalue()


def to_csv(result: Result, refanged: bool = False) -> str:
    out = io.StringIO()
    w = csv.writer(out, lineterminator="\n")
    w.writerow(["type", "value", "count", "note", "sources", "context"])
    for kind, items in result.by_kind().items():
        for i in items:
            w.writerow([kind, i.value if refanged else defang(i.value, kind), i.count, i.note, ";".join(i.sources), i.context])
    return out.getvalue()


def to_json(result: Result) -> str:
    data = {kind: [{"value": i.value, "defanged": defang(i.value, kind), "count": i.count, "note": i.note,
                    "sources": i.sources, "context": i.context, "pivot": _pivot(kind, i.value)} for i in items]
            for kind, items in result.by_kind().items()}
    return json.dumps({"iocs": data, "filtered": result.dropped}, indent=2)


# STIX 2.1 patterns per IOC type. Values are raw (refanged): STIX consumers expect real values.
_STIX = {
    "ipv4": "[ipv4-addr:value = '{v}']",
    "ipv6": "[ipv6-addr:value = '{v}']",
    "domain": "[domain-name:value = '{v}']",
    "url": "[url:value = '{v}']",
    "email": "[email-addr:value = '{v}']",
    "md5": "[file:hashes.MD5 = '{v}']",
    "sha1": "[file:hashes.'SHA-1' = '{v}']",
    "sha256": "[file:hashes.'SHA-256' = '{v}']",
    "sha512": "[file:hashes.'SHA-512' = '{v}']",
    "filename": "[file:name = '{v}']",
    "registry": "[windows-registry-key:key = '{v}']",
}


def to_stix(result: Result, name: str) -> str:
    now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")
    objects = []
    identity_id = f"identity--{uuid.uuid4()}"
    objects.append({"type": "identity", "spec_version": "2.1", "id": identity_id, "created": now, "modified": now,
                    "name": "ioc-extractor", "identity_class": "system"})
    for kind, items in result.by_kind().items():
        for i in items:
            if kind in _STIX:
                if kind in ("ipv4", "ipv6", "filename") and i.note:
                    continue  # internal IPs and Windows built-ins are not shareable indicators
                value = i.value.replace("\\", "\\\\").replace("'", "\\'")
                objects.append({
                    "type": "indicator", "spec_version": "2.1", "id": f"indicator--{uuid.uuid4()}",
                    "created": now, "modified": now, "valid_from": now, "created_by_ref": identity_id,
                    "name": f"{LABELS[kind][:-1] if LABELS[kind].endswith('s') else LABELS[kind]}: {i.value}"[:250],
                    "pattern": _STIX[kind].format(v=value), "pattern_type": "stix",
                    "indicator_types": ["malicious-activity"],
                    "description": f"Extracted from {', '.join(i.sources)}. Context: {i.context}",
                })
            elif kind == "cve":
                objects.append({
                    "type": "vulnerability", "spec_version": "2.1", "id": f"vulnerability--{uuid.uuid4()}",
                    "created": now, "modified": now, "name": i.value, "created_by_ref": identity_id,
                    "external_references": [{"source_name": "cve", "external_id": i.value}],
                })
    bundle = {"type": "bundle", "id": f"bundle--{uuid.uuid4()}", "objects": objects}
    report_note = f"IOCs extracted from {name}"
    objects[0]["description"] = report_note
    return json.dumps(bundle, indent=2)
