# Phish Analyzer

A triage tool for suspicious emails. Give it an `.eml` file and it checks the **headers**, **links** and **attachments** the way a SOC analyst would, then returns a scored verdict and a defanged list of IOCs ready for a ticket.

Pure Python standard library. **Attachments are hashed and inspected as bytes only. Nothing is ever opened, extracted to disk or run.**

```
   LIKELY PHISHING   score 205  (suspicious at 25, likely phishing at 60)

  Authentication: SPF=softfail  DKIM=none  DMARC=fail

  [HIGH  ] Sender domain imitates Microsoft
           micros0ft-security.example spells the brand with look-alike characters, but the brand does not own this domain
  [HIGH  ] Link text and real destination differ
           Reader sees 'hxxps://account[.]microsoft[.]com/security', link goes to login.micros0ft-security.example
```

## Quick start

```bash
cd phish-analyzer
python -m phishanalyzer samples/credential-phish.eml samples/attachment-phish.eml samples/legitimate-newsletter.eml
```

| Sample (synthetic, `.example` domains only) | Verdict |
|---|---|
| `credential-phish.eml`: Microsoft 365 "password expires" lure, look-alike domain, Gmail Reply-To, DMARC fail | Likely phishing |
| `attachment-phish.eml`: "overdue invoice" with an HTML credential page and a password-protected ZIP holding `Invoice.pdf.js` | Likely phishing |
| `legitimate-newsletter.eml`: authenticated internal newsletter | No strong indicators |

Options: `--json results.json` (full raw results), `--all` (also list clean links), `--no-color`.
The exit code is `2` for likely phishing, `1` for suspicious and `0` otherwise.

## Getting an .eml file

Put real messages in a folder called `inbox/`. It is git-ignored, so real mail never reaches your public repo.

- **Outlook on the web:** open the message → `...` → *Download* (saves as `.eml`).
- **Outlook desktop:** saves `.msg`, which this tool doesn't read yet. Open the same mailbox in Outlook on the web and download from there, or see exercise 1 below.
- **Gmail:** open the message → `⋮` → *Download message*.
- **Thunderbird:** *File → Save As → File*.

Only analyse mail you're allowed to handle. At work, report suspicious mail through your organisation's own reporting process first.

## What it checks

| Area | Checks |
|---|---|
| **Authentication** | SPF, DKIM and DMARC results from the receiving server's `Authentication-Results` header |
| **Sender** | Display name showing a different address · display name claiming a brand · look-alike sender domain · Reply-To to another domain (worse if it's free webmail) · mismatched Return-Path |
| **Delivery path** | Every `Received` hop, and the originating IP (the oldest external hop) |
| **Links** | Text says one site, link goes to another · look-alike brand domains (character swaps like `0`→`o` and `rn`→`m`, Cyrillic homoglyphs, one-letter typos, brand in a subdomain) · punycode · bare IPs · `user@host` tricks · shorteners · `javascript:` and `data:` links · risky TLDs · odd ports |
| **HTML** | Password forms and where they submit · obfuscated script (`atob`, `eval`, `fromCharCode`) · meta-refresh redirects |
| **Attachments** | MD5/SHA1/SHA256 · real file type from magic bytes vs extension and MIME type · executables and scripts · double extensions (`.pdf.exe`) · right-to-left override filenames · macro-capable Office · ISO/IMG/VHD · HTML/SVG/OneNote carriers · ZIP contents and **password protection** |
| **Language** | Urgency, deadlines, threats of lockout, verification and password lures, invoice and payment-change requests, a password given for an attachment |

HTML and SVG attachments are scanned like a web page, because that's what they are when the victim opens them.

## How the score works

Each finding has a weight: high = 30, medium = 15, low = 5, info = 0. **25** or more is *Suspicious*; **60** or more is *Likely phishing*.

The score is a triage aid, not a verdict. Two caveats to remember:
- **Passing SPF/DKIM/DMARC doesn't mean safe.** It proves which domain sent the mail, and attackers register their own domains (see the attachment sample, which passes SPF and DKIM).
- **Only the top `Authentication-Results` header is trustworthy.** Your own mail server added it. Anything below it could have been written by the sender.

## Layout

```
phishanalyzer/
  analyzer.py     loads the .eml and walks its MIME parts
  headers.py      authentication, sender identity, Received chain
  content.py      links, HTML forms and scripts, pressure language
  attachments.py  hashing, magic-byte sniffing, ZIP inspection
  domains.py      registrable domains, brand look-alikes, defanging
  models.py       Indicator, UrlInfo, Attachment, Report and scoring
  cli.py          report and JSON output
samples/          synthetic emails + the script that generates them
tests/            unit and end-to-end tests (python -m unittest discover tests)
```

## Practising with it

- **Your own spam folder:** download a few obvious spam messages and run them. Compare the verdict with your own judgement.
- **Phishing datasets:** public phishing corpora on GitHub. Search for "phishing eml dataset" and read each repository's licence and warnings first. Never click links or open attachments from them.
- **Write-ups:** analyse one message per week with the challenge template in `../writeups/templates/` and record each verdict and IOC.

## Exercises to extend it

1. **.msg support:** add the free `extract-msg` package as an optional dependency, like `python-evtx` in the log analyzer.
2. **Domain age:** newly registered domains are a strong signal. Add an optional WHOIS lookup.
3. **QR codes:** "quishing" hides the link in an image. Detect image-only bodies, then decode QR codes with a free library.
4. **Brand list:** add the brands your organisation's staff actually receive lures for (local banks, mobile money, government portals).
5. **Forwarded mail:** analyse `message/rfc822` parts (an email attached to an email) recursively.
6. **Reputation lookups:** query VirusTotal or URLhaus with your own free API key, behind a `--lookup` flag that's off by default.
