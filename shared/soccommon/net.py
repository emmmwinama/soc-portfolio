"""IP addresses and domain names."""

from __future__ import annotations

import ipaddress

# Second-level labels used under country codes: example.co.uk, example.com.au, example.co.mw
SECOND_LEVEL = {"co", "com", "org", "net", "gov", "ac", "edu", "ltd", "plc", "or", "ne", "go"}

_INTERNAL_NETS = [ipaddress.ip_network(n) for n in (
    "10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "100.64.0.0/10", "127.0.0.0/8",
    "169.254.0.0/16", "0.0.0.0/8", "::1/128", "fc00::/7", "fe80::/10")]
_DOCUMENTATION_NETS = [ipaddress.ip_network(n) for n in (
    "192.0.2.0/24", "198.51.100.0/24", "203.0.113.0/24", "2001:db8::/32")]


def _ip(host: str):
    try:
        return ipaddress.ip_address(host.strip("[]"))
    except ValueError:
        return None


def _in(addr, nets) -> bool:
    return any(addr.version == n.version and addr in n for n in nets)


def is_ip(host: str) -> bool:
    return _ip(host) is not None


def is_public_ip(host: str) -> bool:
    """True unless the address is internal (RFC 1918, CGNAT, loopback, link-local).

    Deliberately not ipaddress.is_global: that also excludes the documentation
    ranges (203.0.113.0/24 etc.) which training samples, including ours, use.
    """
    addr = _ip(host)
    return addr is not None and not _in(addr, _INTERNAL_NETS)


def ip_category(ip: str) -> str:
    """'' for an ordinary public address, else 'loopback', 'internal', 'documentation range' or 'reserved'."""
    addr = _ip(ip)
    if addr is None:
        return "reserved"
    if addr.is_loopback:
        return "loopback"
    if _in(addr, _DOCUMENTATION_NETS):
        return "documentation range"
    if addr.is_private and not addr.is_global:
        return "internal"
    if addr.is_multicast or addr.is_reserved or addr.is_unspecified:
        return "reserved"
    return ""


def unicode_host(host: str) -> str:
    """Decode punycode labels: xn--pypal-4ve.com -> pаypal.com (with a Cyrillic а)."""
    try:
        return host.encode("ascii").decode("idna")
    except (UnicodeError, ValueError):
        return host


def registrable(host: str) -> str:
    """Approximate the registrable domain: mail.login.example.co.uk -> example.co.uk.

    Real tools use the Public Suffix List; this covers the common cases without it.
    """
    host = host.lower().strip(".").split(":")[0]
    if is_ip(host):
        return host
    labels = host.split(".")
    if len(labels) >= 3 and len(labels[-1]) == 2 and labels[-2] in SECOND_LEVEL:
        return ".".join(labels[-3:])
    return ".".join(labels[-2:])


def domain_of(address: str) -> str:
    """The domain part of an email address, lower-cased ('' if there is none)."""
    return address.rsplit("@", 1)[-1].lower().strip(" >") if "@" in address else ""
