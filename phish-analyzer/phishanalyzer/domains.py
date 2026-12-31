"""Brand look-alike detection. IP, domain and defang helpers come from soccommon (re-exported here)."""

from __future__ import annotations

import re

from soccommon.defang import defang  # noqa: F401  (re-exported)
from soccommon.net import domain_of, is_ip, is_public_ip, registrable, unicode_host  # noqa: F401

# Brands phishers impersonate most, with domains each brand really uses.
BRANDS: dict[str, set[str]] = {
    "microsoft": {"microsoft.com", "microsoftonline.com", "office.com", "office365.com", "live.com",
                  "outlook.com", "sharepoint.com", "onedrive.com", "azure.com", "windows.net", "hotmail.com"},
    "office365": {"office365.com", "office.com", "microsoft.com", "microsoftonline.com"},
    "outlook": {"outlook.com", "live.com", "microsoft.com", "office.com"},
    "onedrive": {"onedrive.com", "live.com", "microsoft.com", "sharepoint.com"},
    "sharepoint": {"sharepoint.com", "microsoft.com"},
    "paypal": {"paypal.com", "paypal.me", "paypalobjects.com"},
    "apple": {"apple.com", "icloud.com", "me.com"},
    "icloud": {"icloud.com", "apple.com"},
    "amazon": {"amazon.com", "amazon.co.uk", "amazonaws.com", "amazon.de", "amazon.in"},
    "google": {"google.com", "gmail.com", "googlemail.com", "youtube.com", "googleusercontent.com",
               "googleapis.com", "goo.gl"},
    "docusign": {"docusign.com", "docusign.net"},
    "dropbox": {"dropbox.com", "dropboxmail.com"},
    "adobe": {"adobe.com", "adobesign.com"},
    "netflix": {"netflix.com"},
    "linkedin": {"linkedin.com", "lnkd.in"},
    "facebook": {"facebook.com", "fb.com", "facebookmail.com", "meta.com"},
    "instagram": {"instagram.com"},
    "whatsapp": {"whatsapp.com", "whatsapp.net"},
    "dhl": {"dhl.com", "dhl.de"},
    "fedex": {"fedex.com"},
    "wellsfargo": {"wellsfargo.com"},
    "chase": {"chase.com", "jpmorganchase.com"},
    "coinbase": {"coinbase.com"},
    "binance": {"binance.com"},
}
FREE_MAIL = {"gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "live.com", "yahoo.com",
             "aol.com", "icloud.com", "proton.me", "protonmail.com", "gmx.com", "mail.com", "yandex.com", "zoho.com"}
SHORTENERS = {"bit.ly", "tinyurl.com", "t.co", "goo.gl", "ow.ly", "is.gd", "buff.ly", "rebrand.ly",
              "cutt.ly", "shorturl.at", "rb.gy", "t.ly", "tiny.cc", "s.id"}
RISKY_TLDS = {"zip", "mov", "top", "xyz", "click", "link", "cam", "rest", "country", "gq", "tk", "ml",
              "cf", "ga", "work", "support", "live", "icu", "buzz", "monster", "sbs", "cfd"}

# Characters swapped in to fool the eye. Cyrillic letters are the classic IDN trick.
_CONFUSABLES = str.maketrans({
    "0": "o", "1": "l", "3": "e", "4": "a", "5": "s", "7": "t", "8": "b", "@": "a", "$": "s",
    "а": "a", "е": "e", "о": "o", "р": "p", "с": "c", "у": "y", "х": "x", "і": "i", "ј": "j",
    "ԁ": "d", "һ": "h", "ӏ": "l", "ѕ": "s", "ɡ": "g",
})


def normalize(text: str) -> str:
    """Lower-case, undo look-alike characters, strip separators: 'Micr0-soft' -> 'microsoft'."""
    text = text.lower().translate(_CONFUSABLES).replace("rn", "m").replace("vv", "w")
    return re.sub(r"[^a-z]", "", text)


def edit_distance(a: str, b: str) -> int:
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i]
        for j, cb in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ca != cb)))
        prev = cur
    return prev[-1]


def is_brand_domain(host: str) -> bool:
    reg = registrable(host)
    return any(reg in legit for legit in BRANDS.values())


def lookalike_brand(host: str) -> tuple[str, str] | None:
    """If a host imitates a known brand without belonging to it, return (brand, how)."""
    if not host or is_ip(host) or is_brand_domain(host):
        return None
    decoded = unicode_host(host.lower())
    reg = registrable(decoded)
    reg_label = reg.split(".")[0]
    reg_tokens = {normalize(t) for t in re.split(r"[-_]", reg_label)}
    sub_tokens = {normalize(t) for t in re.split(r"[-_.]", decoded[: -len(reg)])} if decoded != reg else set()
    for brand in BRANDS:
        b = normalize(brand)  # compare like with like: "office365" -> "officees"
        # Short names ("apple", "chase") hide inside ordinary words ("pineapple",
        # "purchase"), so they must match a whole token. Longer names may be embedded.
        long_name = len(b) >= 6
        in_reg = b in reg_tokens or (long_name and b in normalize(reg_label))
        if in_reg:
            how = "contains the brand name" if brand in reg_label else "spells the brand with look-alike characters"
            return brand, f"{how}, but the brand does not own this domain"
        if long_name and any(edit_distance(t, b) == 1 for t in reg_tokens):
            return brand, "is one character away from the brand name"
        if b in sub_tokens or (long_name and any(b in t for t in sub_tokens)):
            return brand, f"puts the brand name in a subdomain of the unrelated domain {reg}"
    return None


def brand_in_text(text: str) -> str | None:
    """Brand named in free text such as a display name: 'Microsoft 365 Security' -> 'microsoft'."""
    words = [normalize(w) for w in re.findall(r"[^\W_]+", text.lower())]
    joined = "".join(words)
    for brand in BRANDS:
        b = normalize(brand)
        if b in words or (len(b) >= 6 and b in joined):
            return brand
    return None
