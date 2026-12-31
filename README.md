# Emmanuel Mwinama · Blue Team Portfolio

SOC analyst in training. I build detection tooling, run an isolated detection lab, and write up every investigation I do. All of it uses free and open-source tools.

**Focus:** security monitoring, log analysis, detection engineering, incident response
**Frameworks:** MITRE ATT&CK · NIST CSF · NIST SP 800-61

## Projects

| Project | What it shows |
|---|---|
| [SOC Path](app/) | My study app, built on the same architecture as my FluentPath app: plain JavaScript, no build step, content as data. 12-month plan, a 12-module attack track (how each attack works, what it leaves in the logs, how to stop it), notes on the cyber and data protection law in Malawi, spaced-repetition flashcards, log-reading drills, a 236-book reading list, a lab log with an ATT&CK coverage map, job tracking and study-time analytics. Runs locally in the browser. |
| [Log Analyzer](log-analyzer/) | Python tool (plus a Sigma rule engine for the rules in [detections](detections/)) that finds brute force, password spraying, persistence, credential dumping and log tampering in Linux auth logs and Windows event logs. Each finding is mapped to ATT&CK. Has unit tests and sample attack data. |
| [Phish Analyzer](phish-analyzer/) | Email triage tool. Checks SPF/DKIM/DMARC, sender spoofing, look-alike domains (homoglyphs, typos, punycode), link-text mismatches, credential forms, and attachments by magic bytes (double extensions, encrypted ZIPs, disguised executables). Outputs a scored verdict and defanged IOCs. 17 tests. |
| [IOC Extractor](ioc-extractor/) | Extracts IOCs from threat reports (text, HTML, PDF), including defanged ones, with noise filtering for filenames, version numbers, placeholder hashes and benign domains. Exports text, CSV, JSON and STIX 2.1. 16 tests. |
| [Hyper-V SOC Lab](home-lab/) | Scripted, isolated detection lab: Active Directory, Sysmon, Wazuh SIEM, full Windows audit logging, and a benign detection-validation script. |
| [Detections](detections/) | Detection rules in Sigma format, each with a test and a write-up. |

## Training plan

[TRAINING-PLAN.md](TRAINING-PLAN.md) is my 52-week route from the basics to SOC analyst, using only free material: what to do, read and finish in each two-week block. `node library/fetch-books.mjs` downloads the free books it uses from their official sites, and `node library/index-books.mjs` makes a clickable list of every book on this computer.

## Install the tools

Everything Python here is one package with no required dependencies:

```bash
pip install -e .
soc logs auth.log security.xml --rules detections
soc phish suspicious.eml
soc iocs report.pdf -f stix -o iocs.json
```

Each tool also still runs from its own folder (`python -m loganalyzer …`). Optional extras: `pip install -e ".[evtx,pdf,sigma]"`. Tests run on every push via GitHub Actions.

## Write-ups

Investigations of free blue-team labs and challenges (CyberDefenders, Blue Team Labs Online, malware-traffic-analysis, Splunk BOTS), plus home-lab validation reports. See the [index](writeups/).

| Date | Write-up | Platform | ATT&CK |
|---|---|---|---|
| _coming soon_ | | | |

## Credentials

| Credential | Issuer | Year |
|---|---|---|
| Certified in Cybersecurity (CC) | ISC2 | 2023 |
| Cybersecurity Compliance Framework & System Administration | IBM | 2022 |
| Cybersecurity Roles, Processes & Operating System Security | IBM | 2022 |
| Introduction to Cybersecurity Tools & Cyber Attacks | IBM | 2021 |
| Introduction to Networking | IBM | |

## Skills

| Area | Tools and techniques |
|---|---|
| SIEM and monitoring | Wazuh, Splunk (BOTS), Windows Event Logs, Sysmon |
| Log analysis | Python, regex, Windows Event IDs (4624/4625/4688/4720/4732/1102/7045/4104) |
| Email security | SPF, DKIM, DMARC, header analysis, phishing triage, IOC extraction and defanging |
| Threat intelligence | IOC extraction and validation, STIX 2.1, ATT&CK mapping, enrichment pivots |
| Network | TCP/IP, Wireshark, packet analysis |
| Systems | Windows Server, Active Directory, Linux, PowerShell, Hyper-V |
| Governance | NIST CSF, compliance frameworks, incident response process |

## Contact

- GitHub: [emmmwinama](https://github.com/emmmwinama)
- Website: [emmmwinama.bytebridgemw.tech](https://emmmwinama.bytebridgemw.tech)

---
<sub>Everything here was built and tested in isolated lab environments. No data from real organisations is included.</sub>
