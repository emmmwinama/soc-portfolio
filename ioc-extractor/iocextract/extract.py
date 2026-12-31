"""Find IOCs in (refanged) text, validate them, and drop the usual noise."""

from __future__ import annotations

import hashlib
import ipaddress
import re
from dataclasses import dataclass, field
from urllib.parse import urlsplit

from soccommon.net import ip_category, registrable

# ---------- Patterns ----------
URL = re.compile(r"\b(?:https?|ftp)://[^\s<>\"'`]+", re.I)
EMAIL = re.compile(r"\b[a-z0-9._%+-]+@(?:[a-z0-9-]+\.)+[a-z]{2,24}\b", re.I)
DOMAIN = re.compile(r"(?<![\w@.-])(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,23}\b(?![.-]?\w)", re.I)
IPV4 = re.compile(r"(?<![\w.])(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?![\w]|\.\d)")
IPV6 = re.compile(r"(?<![\w:.])(?:[0-9a-f]{1,4}:){2,7}(?::|(?::[0-9a-f]{1,4}){1,6}|[0-9a-f]{1,4})(?![\w:])"
                  r"|(?<![\w:])::(?:[0-9a-f]{1,4}:){0,6}[0-9a-f]{1,4}(?![\w:])", re.I)
HASHES = {  # longest first so a SHA256 is never also read as two MD5s
    "sha512": re.compile(r"(?<![0-9a-f])[0-9a-f]{128}(?![0-9a-f])", re.I),
    "sha256": re.compile(r"(?<![0-9a-f])[0-9a-f]{64}(?![0-9a-f])", re.I),
    "sha1": re.compile(r"(?<![0-9a-f])[0-9a-f]{40}(?![0-9a-f])", re.I),
    "md5": re.compile(r"(?<![0-9a-f])[0-9a-f]{32}(?![0-9a-f])", re.I),
}
CVE = re.compile(r"\bCVE-\d{4}-\d{4,7}\b", re.I)
ATTACK = re.compile(r"\b(?:T[1-9]\d{3}(?:\.\d{3})?|TA00\d\d)\b")
REGISTRY = re.compile(r"\b(?:HKLM|HKCU|HKCR|HKU|HKCC|HKEY_LOCAL_MACHINE|HKEY_CURRENT_USER|HKEY_CLASSES_ROOT|HKEY_USERS)"
                      r"\\[^\s\"'<>|,;]+(?:\\[^\s\"'<>|,;]+)*", re.I)
WINPATH = re.compile(r"(?:\b[a-z]:|%[a-z_]+%)\\(?:[^\\/:*?\"<>|\r\n\s,;]+\\)*[^\\/:*?\"<>|\r\n\s,;]+", re.I)
NIXPATH = re.compile(r"(?<![\w/.])/(?:tmp|etc|var|usr|home|dev/shm|opt|root|bin|sbin|lib|run)/[^\s\"'<>,;)]+")
FILE_EXTS = ("exe|dll|sys|ps1|psm1|bat|cmd|vbs|vbe|js|jse|wsf|hta|lnk|scr|msi|iso|img|vhdx?|zip|rar|7z|docm|xlsm|"
             "pptm|jar|elf|sh|py|bin|so|dmg|apk|one|chm|cpl")
FILENAME = re.compile(rf"(?<![\w\\/.-])[\w-]+(?:\.[\w-]+)*\.(?:{FILE_EXTS})\b(?![\\/]|\.\w)", re.I)
BTC_BECH32 = re.compile(r"\bbc1[ac-hj-np-z02-9]{39,59}\b")
BTC_LEGACY = re.compile(r"\b[13][1-9A-HJ-NP-Za-km-z]{25,34}\b")

# ---------- Reference data ----------
# Real TLDs we accept (plus every 2-letter ccTLD, minus those that are also file extensions).
COMMON_TLDS = set("""com net org info biz edu gov mil int io co me ru cn su xyz top online site club shop app dev
tech live pro cloud store icu buzz cyou rest bar link click work email space website fun host press digital world
today news life services support solutions agency network systems center company global group zone tools money
finance bank capital business email mobi name asia tel travel jobs museum aero coop cat pw ws tk ml ga cf gq cc tv
fm ly am gg vip win bid loan date download racing review stream trade party science cricket accountant faith men
monster sbs cfd quest beauty hair skin lol mom pics boats yachts homes autos motorcycles onion
example test invalid local lan corp internal""".split())  # last line: reserved and internal names (RFC 2606/6761)
FILE_LIKE_CCTLDS = {"py", "sh", "md", "rs", "pl", "ps", "cs", "so", "js", "ts", "go", "rb", "db", "gz", "xz", "7z", "pm", "cc", "hh"}
FILE_EXT_SET = set(FILE_EXTS.replace("vhdx?", "vhd|vhdx").split("|")) | {
    "txt", "log", "dat", "tmp", "cfg", "conf", "ini", "json", "xml", "yml", "yaml", "csv", "doc", "docx", "xls",
    "xlsx", "ppt", "pptx", "pdf", "png", "jpg", "jpeg", "gif", "html", "htm", "php", "asp", "aspx", "jsp", "lock"}

# Domains that show up in nearly every report but are almost never IOCs.
ALLOWLIST = {
    "microsoft.com", "windows.com", "live.com", "office.com", "google.com", "gmail.com", "youtube.com", "github.com",
    "githubusercontent.com", "mitre.org", "attack.mitre.org", "virustotal.com", "twitter.com", "x.com", "linkedin.com",
    "facebook.com", "wikipedia.org", "apple.com", "amazon.com", "w3.org", "schemas.microsoft.com", "example.com",
    "example.net", "example.org", "cisa.gov", "nist.gov", "nvd.nist.gov", "mozilla.org", "cloudflare.com",
    "abuse.ch", "urlhaus.abuse.ch", "bazaar.abuse.ch", "shodan.io", "any.run", "hybrid-analysis.com", "otx.alienvault.com",
}
# Legitimate Windows programs attackers abuse. Worth knowing, but not IOCs on their own.
SYSTEM_BINARIES = {
    "powershell.exe", "pwsh.exe", "cmd.exe", "rundll32.exe", "regsvr32.exe", "mshta.exe", "wscript.exe",
    "cscript.exe", "certutil.exe", "bitsadmin.exe", "msiexec.exe", "wmic.exe", "schtasks.exe", "explorer.exe",
    "svchost.exe", "lsass.exe", "services.exe", "winlogon.exe", "conhost.exe", "reg.exe", "net.exe", "net1.exe",
    "whoami.exe", "nltest.exe", "vssadmin.exe", "wevtutil.exe", "msbuild.exe", "installutil.exe", "taskkill.exe",
}
# Hashes of an empty file: technically valid, never an IOC.
EMPTY_HASHES = {hashlib.md5(b"").hexdigest(), hashlib.sha1(b"").hexdigest(),
                hashlib.sha256(b"").hexdigest(), hashlib.sha512(b"").hexdigest()}

ORDER = ["url", "domain", "ipv4", "ipv6", "email", "md5", "sha1", "sha256", "sha512", "cve", "attack",
         "btc", "filename", "filepath", "registry"]
LABELS = {"url": "URLs", "domain": "Domains", "ipv4": "IPv4 addresses", "ipv6": "IPv6 addresses", "email": "Email addresses",
          "md5": "MD5 hashes", "sha1": "SHA1 hashes", "sha256": "SHA256 hashes", "sha512": "SHA512 hashes",
          "cve": "CVEs", "attack": "MITRE ATT&CK IDs", "btc": "Bitcoin addresses", "filename": "File names",
          "filepath": "File paths", "registry": "Registry keys"}


@dataclass
class IOC:
    kind: str
    value: str
    count: int = 0
    context: str = ""  # first line it appeared on
    sources: list[str] = field(default_factory=list)
    note: str = ""  # e.g. "internal IP"


@dataclass
class Result:
    iocs: dict[tuple[str, str], IOC] = field(default_factory=dict)
    dropped: dict[str, int] = field(default_factory=dict)  # reason -> count

    def add(self, kind: str, value: str, line: str, source: str, note: str = "") -> None:
        key = (kind, value)
        ioc = self.iocs.get(key)
        if ioc is None:
            ioc = self.iocs[key] = IOC(kind, value, context=_clip(line), note=note)
        ioc.count += 1
        if source not in ioc.sources:
            ioc.sources.append(source)

    def drop(self, reason: str) -> None:
        self.dropped[reason] = self.dropped.get(reason, 0) + 1

    def by_kind(self) -> dict[str, list[IOC]]:
        out: dict[str, list[IOC]] = {k: [] for k in ORDER}
        for ioc in self.iocs.values():
            out[ioc.kind].append(ioc)
        for k in out:
            out[k].sort(key=lambda i: (-i.count, i.value))
        return {k: v for k, v in out.items() if v}


def _clip(line: str, limit: int = 160) -> str:
    line = " ".join(line.split())
    return line if len(line) <= limit else line[:limit] + "..."


# ---------- Validation helpers ----------
def is_allowlisted(host: str) -> bool:
    host = host.lower().rstrip(".")
    return host in ALLOWLIST or registrable(host) in ALLOWLIST


def valid_domain(host: str, trusted_context: bool = False) -> bool:
    """Is this a plausible internet domain, not a filename or a version string?"""
    host = host.lower().rstrip(".")
    labels = host.split(".")
    if len(labels) < 2 or any(not l or len(l) > 63 for l in labels):
        return False
    tld = labels[-1]
    if tld.isdigit():
        return False
    if tld in COMMON_TLDS:
        # "invoice.zip" and "loader.sh" style names: only when seen in a URL or email.
        return trusted_context or not (len(labels) == 2 and tld in FILE_EXT_SET)
    if len(tld) == 2 and tld.isalpha():
        if tld in FILE_LIKE_CCTLDS:
            return trusted_context or len(labels) >= 3
        return True
    # There are 1,400+ TLDs. Inside a URL or email we know it's a domain, so any alphabetic TLD is fine.
    return trusted_context and tld.isalpha()


def ip_note(ip: str) -> str:
    return ip_category(ip)


_B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"


def valid_btc_legacy(addr: str) -> bool:
    """Base58Check: the last 4 bytes must equal the double-SHA256 of the rest."""
    n = 0
    for ch in addr:
        n = n * 58 + _B58.index(ch)
    raw = n.to_bytes(25, "big") if n.bit_length() <= 200 else b""
    if len(raw) != 25:
        return False
    return hashlib.sha256(hashlib.sha256(raw[:-4]).digest()).digest()[:4] == raw[-4:]


def _clean_url(url: str) -> str:
    url = url.rstrip(".,;:!?'\"")
    # Drop a closing bracket only if it isn't balanced inside the URL: "(see http://x/a)"
    for open_, close in (("(", ")"), ("[", "]"), ("{", "}")):
        while url.endswith(close) and url.count(close) > url.count(open_):
            url = url[:-1].rstrip(".,;:!?")
    return url


# ---------- Extraction ----------
def extract(text: str, source: str, result: Result, include_allowlisted: bool = False,
            include_private: bool = True) -> None:
    for line in text.splitlines():
        if line.strip():
            _extract_line(line, source, result, include_allowlisted, include_private)


def _extract_line(line: str, source: str, r: Result, keep_allowed: bool, keep_private: bool) -> None:
    consumed: list[tuple[int, int]] = []  # spans already claimed by URLs, emails and paths

    def free(m: re.Match) -> bool:
        return not any(s <= m.start() < e for s, e in consumed)

    # URLs first: their hosts become domains/IPs too.
    for m in URL.finditer(line):
        url = _clean_url(m.group(0))
        host = (urlsplit(url).hostname or "").lower()
        consumed.append((m.start(), m.start() + len(url)))
        if not host:
            continue
        if is_allowlisted(host) and not keep_allowed:
            r.drop("allowlisted domain")
            continue
        r.add("url", url, line, source)
        _add_host(host, line, source, r, keep_private)

    for m in EMAIL.finditer(line):
        if not free(m):
            continue
        consumed.append(m.span())
        email = m.group(0).lower()
        domain = email.split("@", 1)[1]
        if is_allowlisted(domain) and not keep_allowed:
            r.drop("allowlisted domain")
            continue
        r.add("email", email, line, source)
        if valid_domain(domain, trusted_context=True):
            r.add("domain", domain, line, source)

    for pattern, kind in ((REGISTRY, "registry"), (WINPATH, "filepath"), (NIXPATH, "filepath")):
        for m in pattern.finditer(line):
            if free(m):
                consumed.append(m.span())
                r.add(kind, m.group(0).rstrip(".)"), line, source)

    for kind, pattern in HASHES.items():
        for m in pattern.finditer(line):
            value = m.group(0).lower()
            if value in EMPTY_HASHES:
                r.drop("empty-file hash")
            elif len(set(value)) < 4:
                r.drop("placeholder hash (repeated characters)")
            else:
                r.add(kind, value, line, source)

    for m in IPV4.finditer(line):
        if free(m):
            _add_ip(m.group(0), line, source, r, keep_private)
    for m in IPV6.finditer(line):
        if free(m):
            try:
                ip = str(ipaddress.IPv6Address(m.group(0)))
            except ValueError:
                continue
            if ip.count(":") >= 2 and any(c.isalpha() for c in ip) or "::" in ip:
                _add_ip(ip, line, source, r, keep_private)

    for m in FILENAME.finditer(line):
        if free(m):
            name = m.group(0)
            r.add("filename", name, line, source, "Windows built-in" if name.lower() in SYSTEM_BINARIES else "")
            consumed.append(m.span())

    for m in DOMAIN.finditer(line):
        if not free(m):
            continue
        host = m.group(0).lower().rstrip(".")
        if not valid_domain(host):
            continue
        if is_allowlisted(host) and not keep_allowed:
            r.drop("allowlisted domain")
            continue
        r.add("domain", host, line, source)

    for m in CVE.finditer(line):
        r.add("cve", m.group(0).upper(), line, source)
    for m in ATTACK.finditer(line):
        r.add("attack", m.group(0), line, source)
    for m in BTC_BECH32.finditer(line):
        r.add("btc", m.group(0), line, source)
    for m in BTC_LEGACY.finditer(line):
        if valid_btc_legacy(m.group(0)):
            r.add("btc", m.group(0), line, source)


def _add_host(host: str, line: str, source: str, r: Result, keep_private: bool) -> None:
    try:
        ipaddress.ip_address(host)
        _add_ip(host, line, source, r, keep_private)
    except ValueError:
        if valid_domain(host, trusted_context=True):
            r.add("domain", host, line, source)


def _add_ip(ip: str, line: str, source: str, r: Result, keep_private: bool) -> None:
    note = ip_note(ip)
    if note in ("internal", "loopback", "reserved") and not keep_private:
        r.drop(f"{note} IP")
        return
    kind = "ipv6" if ":" in ip else "ipv4"
    r.add(kind, ip, line, source, note)
