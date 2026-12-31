"""Attachment checks. Files are hashed and inspected as bytes; nothing is ever opened or run."""

from __future__ import annotations

import hashlib
import io
import zipfile

from .models import Attachment, Indicator

EXECUTABLE = {"exe", "scr", "com", "pif", "bat", "cmd", "js", "jse", "vbs", "vbe", "wsf", "wsh", "hta",
              "ps1", "msi", "msix", "appx", "lnk", "cpl", "jar", "reg", "chm", "dll", "xll", "url", "scf"}
DISK_IMAGE = {"iso", "img", "vhd", "vhdx"}        # used to dodge Mark-of-the-Web
MACRO_OFFICE = {"docm", "dotm", "xlsm", "xltm", "xlam", "pptm", "potm", "ppam", "doc", "xls", "ppt"}
ARCHIVE = {"zip", "rar", "7z", "gz", "tgz", "cab", "ace", "arj", "tar"}
SCRIPTED_DOC = {"html", "htm", "shtml", "svg", "xhtml", "one"}  # can carry forms, scripts or embedded files
DECOY = {"pdf", "doc", "docx", "xls", "xlsx", "jpg", "jpeg", "png", "txt", "csv"}

MAGIC = [
    (b"MZ", "Windows executable"),
    (b"%PDF", "PDF"),
    (b"PK\x03\x04", "ZIP container (also .docx/.xlsx/.pptx/.jar)"),
    (b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1", "OLE compound file (old Office, .msi, .msg)"),
    (b"Rar!\x1a\x07", "RAR archive"),
    (b"7z\xbc\xaf\x27\x1c", "7-Zip archive"),
    (b"\x1f\x8b", "gzip"),
    (b"CD001", "ISO disk image"),  # checked at offset 0x8001 below
    (b"\x89PNG", "PNG image"),
    (b"\xff\xd8\xff", "JPEG image"),
    (b"GIF8", "GIF image"),
]
RLO = "‮"  # right-to-left override: "invoice‮fdp.exe" displays as "invoiceexe.pdf"


def sniff(data: bytes) -> str:
    if len(data) > 0x8006 and data[0x8001:0x8006] == b"CD001":
        return "ISO disk image"
    for magic, name in MAGIC:
        if data.startswith(magic):
            return name
    head = data[:512].lstrip().lower()
    if head.startswith((b"<!doctype html", b"<html", b"<head", b"<script", b"<form")):
        return "HTML"
    if head.startswith(b"<svg") or b"<svg" in head[:200]:
        return "SVG image"
    return "unknown"


def _ext(name: str) -> str:
    return name.rsplit(".", 1)[-1].lower() if "." in name else ""


def _name_checks(name: str, where: str) -> list[Indicator]:
    out = []
    ext = _ext(name)
    if RLO in name:
        out.append(Indicator("attachment", "high", "Filename uses a right-to-left override character",
                             f"{where}'{name}' displays differently from its real extension .{ext}"))
    parts = name.lower().split(".")
    if len(parts) >= 3 and parts[-2] in DECOY and ext in EXECUTABLE | SCRIPTED_DOC | DISK_IMAGE:
        out.append(Indicator("attachment", "high", "Double extension",
                             f"{where}'{name}' pretends to be .{parts[-2]} but is .{ext}"))
    if ext in EXECUTABLE:
        out.append(Indicator("attachment", "high", f"Executable or script attachment (.{ext})", where + name))
    elif ext in DISK_IMAGE:
        out.append(Indicator("attachment", "high", f"Disk image attachment (.{ext})",
                             f"{where}{name}: disk images are used to bypass Mark-of-the-Web protections"))
    elif ext in MACRO_OFFICE:
        out.append(Indicator("attachment", "medium", f"Office file that can contain macros (.{ext})", where + name))
    elif ext in SCRIPTED_DOC:
        out.append(Indicator("attachment", "medium", f".{ext} attachment",
                             f"{where}{name}: HTML, SVG and OneNote files are common credential-phishing and smuggling carriers"))
    return out


def inspect(filename: str, content_type: str, data: bytes) -> Attachment:
    att = Attachment(
        filename=filename, content_type=content_type, size=len(data),
        md5=hashlib.md5(data).hexdigest(), sha1=hashlib.sha1(data).hexdigest(),
        sha256=hashlib.sha256(data).hexdigest(), detected_type=sniff(data),
    )
    add = att.indicators.append
    att.indicators.extend(_name_checks(filename, ""))
    ext = _ext(filename)

    # What the bytes say vs. what the name and MIME type say.
    if att.detected_type == "Windows executable" and ext not in EXECUTABLE:
        add(Indicator("attachment", "high", "Executable disguised as another file type",
                      f"'{filename}' starts with an 'MZ' executable header"))
    elif ext == "pdf" and att.detected_type not in ("PDF", "unknown"):
        add(Indicator("attachment", "medium", "File content doesn't match its extension",
                      f"'{filename}' is really: {att.detected_type}"))
    if content_type == "application/pdf" and att.detected_type not in ("PDF", "unknown") and ext != "pdf":
        add(Indicator("attachment", "medium", "MIME type doesn't match content",
                      f"Declared application/pdf, content is {att.detected_type}"))

    if att.detected_type.startswith("ZIP") and ext in ARCHIVE | {"zip"}:
        _inspect_zip(att, data)
    elif ext in ARCHIVE:
        add(Indicator("attachment", "low", f"Archive attachment (.{ext})",
                      f"{filename}: contents not inspected for this archive type"))
    return att


def _inspect_zip(att: Attachment, data: bytes) -> None:
    add = att.indicators.append
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as zf:
            infos = zf.infolist()
    except zipfile.BadZipFile:
        add(Indicator("attachment", "medium", "Damaged or unusual ZIP", att.filename))
        return
    att.members = [i.filename for i in infos]
    if any(i.flag_bits & 0x1 for i in infos):
        add(Indicator("attachment", "high", "Password-protected archive",
                      f"{att.filename}: encryption stops mail filters scanning the contents"))
    for i in infos:
        att.indicators.extend(_name_checks(i.filename, f"inside {att.filename}: "))
