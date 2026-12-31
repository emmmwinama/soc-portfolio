"""Parser for Windows event logs.

Two inputs are supported:
  * .evtx files, read with the free `python-evtx` package (pip install python-evtx)
  * XML exported with Windows' own wevtutil, which needs nothing extra:
        wevtutil qe Security /c:2000 /rd:true /f:xml > security.xml

Both produce the same <Event> XML per record, which we flatten into an Event:
EventID, time, computer, channel, provider, plus every <Data Name="...">
value from EventData (and leaf elements of UserData, which event 1102 uses).
"""

from __future__ import annotations

import re
import xml.etree.ElementTree as ET
from datetime import datetime
from typing import Iterator

from ..models import Event

NS = "{http://schemas.microsoft.com/win/2004/08/events/event}"

# Fields worth showing in an evidence line, most useful first.
EVIDENCE_FIELDS = ["TargetUserName", "SubjectUserName", "IpAddress", "WorkstationName", "LogonType",
                   "MemberName", "MemberSid", "ServiceName", "TaskName", "Image", "ParentImage",
                   "ParentProcessName", "Status", "SubStatus"]


def _strip_ns(tag: str) -> str:
    return tag.split("}", 1)[-1]


def parse_system_time(text: str) -> datetime | None:
    # Windows writes 7 fractional digits ("...33.1234567Z"); Python takes 6.
    text = re.sub(r"(\.\d{6})\d+", r"\1", text.strip()).replace("Z", "+00:00")
    try:
        return datetime.fromisoformat(text).replace(tzinfo=None)  # times are UTC
    except ValueError:
        return None


def event_from_element(elem: ET.Element) -> Event | None:
    system = elem.find(f"{NS}System")
    if system is None:
        return None
    id_el = system.find(f"{NS}EventID")
    if id_el is None or not (id_el.text or "").strip().isdigit():
        return None
    event_id = int(id_el.text.strip())

    time_el = system.find(f"{NS}TimeCreated")
    ts = parse_system_time(time_el.get("SystemTime", "")) if time_el is not None else None
    provider_el = system.find(f"{NS}Provider")

    fields: dict[str, str] = {
        "event_id": str(event_id),
        "channel": (system.findtext(f"{NS}Channel") or "").strip(),
        "provider": provider_el.get("Name", "") if provider_el is not None else "",
    }

    event_data = elem.find(f"{NS}EventData")
    if event_data is not None:
        for i, data in enumerate(event_data.findall(f"{NS}Data")):
            # Most events name their values; a few older ones are positional.
            fields[data.get("Name") or f"Data{i}"] = (data.text or "").strip()

    user_data = elem.find(f"{NS}UserData")
    if user_data is not None:
        for leaf in user_data.iter():
            if len(leaf) == 0 and leaf.text and leaf.text.strip():
                fields[_strip_ns(leaf.tag)] = leaf.text.strip()

    host = (system.findtext(f"{NS}Computer") or "").strip()
    # A one-line evidence string an analyst can read without opening the XML.
    shown = [f"{k}={fields[k]}" for k in EVIDENCE_FIELDS if fields.get(k) not in (None, "", "-")][:4]
    raw = f"{event_id} {fields['channel']} on {host}" + (": " + " ".join(shown) if shown else "")
    return Event(timestamp=ts, source="windows", kind=f"win_{event_id}", host=host, fields=fields, raw=raw)


def _decode(data: bytes) -> str:
    # PowerShell 5.1's ">" redirect writes UTF-16; cmd.exe writes the ANSI code page.
    if data.startswith((b"\xff\xfe", b"\xfe\xff")):
        return data.decode("utf-16")
    try:
        return data.decode("utf-8-sig")
    except UnicodeDecodeError:
        return data.decode("cp1252", errors="replace")


def parse_xml_text(text: str) -> Iterator[Event]:
    # wevtutil prints <Event> elements back to back with no root element,
    # and Event Viewer's "Save as XML" wraps them in <Events>. Handle both.
    text = re.sub(r"<\?xml[^>]*\?>", "", text).strip()
    if not text.startswith("<Events"):
        text = f"<Events>{text}</Events>"
    root = ET.fromstring(text)
    for elem in root.iter(f"{NS}Event"):
        event = event_from_element(elem)
        if event:
            yield event


def parse_xml_file(path: str) -> Iterator[Event]:
    with open(path, "rb") as f:
        yield from parse_xml_text(_decode(f.read()))


def parse_evtx_file(path: str) -> Iterator[Event]:
    try:
        import Evtx.Evtx as evtx  # provided by the python-evtx package
    except ImportError:
        raise SystemExit(
            "Reading .evtx needs the free python-evtx package:\n"
            "    pip install python-evtx\n"
            "Or export the log as XML with wevtutil and pass the .xml file instead."
        )
    with evtx.Evtx(path) as log:
        for record in log.records():
            try:
                elem = ET.fromstring(record.xml())
            except ET.ParseError:
                continue  # a damaged record; skip it rather than stop
            event = event_from_element(elem)
            if event:
                yield event
