# IOC Extractor

Pulls indicators of compromise out of threat reports, blog posts, alerts and logs, **including defanged ones** (`hxxps://evil[.]com`, `1.2.3[.]4`, `user[@]evil(.)com`), and filters out the noise that makes naive regex extraction useless.

Pure Python standard library (PDF input optionally uses the free `pypdf` package).

```
$ python -m iocextract samples/threat-report.md
41 unique IOCs (defanged; use --refang for raw values)

URLs (3)
  hxxps://cdn[.]paper-lantern[.]example/s/stage2.ps1
  ...
Filtered out as noise: 2 allowlisted domain, 1 empty-file hash, 1 placeholder hash (repeated characters)
```

## Quick start

```bash
cd ioc-extractor
python -m iocextract samples/threat-report.md
python -m iocextract samples/threat-report.md --context --pivots
python -m iocextract samples/threat-report.md -f stix -o paper-lantern.stix.json
```

Input can be `.txt`, `.md`, `.log`, `.csv`, `.json`, `.html` (link targets included, scripts ignored) or `.pdf` (`pip install pypdf`). Use `-` to read stdin, e.g. paste a report into the terminal or pipe another tool's output in.

| Option | What it does |
|---|---|
| `-f text\|csv\|json\|stix` | Output format. STIX 2.1 imports into OpenCTI, MISP and most threat-intel platforms. |
| `-o FILE` | Write to a file |
| `--context` | Show the line each IOC came from, defanged |
| `--pivots` | Add a lookup link per IOC (VirusTotal, AbuseIPDB, NVD, ATT&CK). The tool itself never contacts these sites. |
| `--only ipv4,domain,sha256` | Keep only some types, e.g. for a blocklist |
| `--refang` | Print raw values instead of defanged ones |
| `--no-private` | Drop internal, loopback and reserved IPs |
| `--include-allowlisted` | Keep common benign domains (microsoft.com, github.com, ...) |

## What it extracts

URLs · domains · IPv4 · IPv6 · email addresses · MD5 / SHA1 / SHA256 / SHA512 · CVE IDs · MITRE ATT&CK technique and tactic IDs · Bitcoin addresses (checksum-validated) · suspicious file names · Windows and Linux file paths · registry keys

## How it avoids false positives

Extracting IOCs is easy; extracting **only** IOCs is the hard part. This is what the tool does about it:

| Noise | Handling |
|---|---|
| `config.json`, `README.md`, `report.pdf` read as domains | A bare `name.ext` is only a domain if the TLD is real and isn't a common file extension. `.md`, `.sh` and `.py` are real country codes, so those need 3+ labels or to appear in a URL. |
| Version numbers like `1.401.1234.0` | Every IPv4 octet is validated, and dotted numbers that continue are rejected |
| Times (`14:30:55`) and MAC addresses read as IPv6 | Candidates must parse as valid IPv6 |
| A SHA256 matched as two MD5s | Hex runs must be exactly 32/40/64/128 characters with no hex on either side |
| Empty-file and `0000...` hashes from sandbox output | Dropped and counted |
| References to microsoft.com, github.com, attack.mitre.org | Allowlisted by default (`--include-allowlisted` keeps them) |
| Internal IPs (victim network) | Kept but labelled `internal`, never put in STIX, and dropped by `--no-private` |
| `powershell.exe`, `rundll32.exe` | Labelled `Windows built-in` and kept out of STIX. They're abused, but not IOCs on their own. |
| Random strings that look like Bitcoin addresses | Legacy addresses must pass the Base58Check checksum |

Everything filtered is counted at the end of the text report, so nothing disappears silently.

## Using it with the other tools

```bash
python -m phishanalyzer suspicious.eml --json phish.json
python -m iocextract phish.json --only url,domain,ipv4,sha256 -f csv -o blocklist.csv
```

The same works on log analyzer JSON, a pasted Slack alert, or a vendor's PDF report.

## Layout

```
iocextract/
  refang.py   undo defanging (and defang for output)
  extract.py  patterns, validation, allowlists, noise filters
  output.py   text, CSV, JSON and STIX 2.1
  cli.py      reading files (text, HTML, PDF, stdin) and options
samples/threat-report.md   synthetic report with defanged IOCs and deliberate noise
tests/                     python -m unittest discover tests
```

## Practising with it

Run it on real public threat reports: The DFIR Report, CISA advisories, or vendor blogs from Microsoft, Mandiant, Unit 42 and others. Save the page as HTML or the PDF, then:
1. Extract the IOCs and compare them with the report's own IOC appendix. Did the tool miss anything, or add noise?
2. Search your home lab's Wazuh for any of the domains or hashes. In a lab you won't find them, but writing the queries is the skill.
3. Map the ATT&CK IDs it found onto the ATT&CK Navigator.

## Exercises to extend it

1. **Public Suffix List:** replace the simple registrable-domain logic with the real list for correct results on every TLD.
2. **YARA and Sigma:** generate a starter Sigma rule from extracted domains and IPs.
3. **Enrichment:** optional `--enrich` with your own free API keys (VirusTotal, AbuseIPDB, URLhaus), cached, rate-limited and off by default.
4. **More types:** JA3/JA4 fingerprints, Ethereum and Monero wallets, Windows named pipes, mutexes.
5. **Diff mode:** compare two reports and print only what's new.
