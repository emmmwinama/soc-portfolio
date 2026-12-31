# Log Analyzer

A small, readable Python tool that hunts for attacker activity in **Linux auth logs** and **Windows event logs**, and maps every finding to **MITRE ATT&CK**.

It is a learning project. Each detection is a few lines of plain Python, so you can see exactly what a SIEM rule does under the hood. It only needs the Python standard library (plus `python-evtx` if you want to read `.evtx` files directly).

```
[CRITICAL] SSH login succeeded after repeated failures  T1078
    2026-10-01 08:16:02  web01
    203.0.113.45 logged in as 'root' after 12 failed attempts. Treat the account as compromised until proven otherwise.
      > Oct  1 08:15:17 web01 sshd[1013]: Failed password for root from 203.0.113.45 port 40011 ssh2
      > Oct  1 08:16:02 web01 sshd[1014]: Accepted password for root from 203.0.113.45 port 40031 ssh2
```

## Quick start

```bash
cd log-analyzer
python -m loganalyzer samples/auth.log samples/windows_events.xml
```

The two sample files are synthetic and contain a complete attack story each (all IPs are private or reserved documentation ranges):

| Sample | Story |
|---|---|
| `samples/auth.log` | SSH brute force → successful root login → backdoor user → added to `sudo` → `curl \| sh` as root. A separate source sprays usernames. |
| `samples/windows_events.xml` | Brute force on Administrator → network logon → PsExec service → encoded PowerShell download cradle → LSASS dump → new admin account → malicious scheduled task → Security log cleared. |

Options:

```
--threshold 5       failed logins that count as brute force
--window 10         ...within this many minutes
--spray-users 5     distinct accounts from one source that count as spraying
--year 2026         year for auth.log lines (they don't record one)
--min-severity high hide anything lower
--json out.json     save findings for a report or another tool
--type authlog|evtx|winxml   override the guess made from the file extension
```

The exit code is `2` when anything high or critical is found and `0` otherwise, so it can be used in scripts.

## Getting real logs

**Linux** (your own machine, a lab VM or a cloud VM you own):
```bash
sudo cp /var/log/auth.log ~/auth.log          # Debian / Ubuntu
sudo cp /var/log/secure ~/secure.log          # RHEL / Fedora / Rocky
journalctl -u ssh -u sudo --output=short-iso > ~/auth.log   # systemd-only systems
```
A VM with SSH open to the internet collects real brute-force attempts within hours. That's a free source of real attack data, as long as you use strong keys and disable password login.

**Windows** (run in an elevated PowerShell on a machine you own):
```powershell
wevtutil qe Security /c:5000 /rd:true /f:xml > security.xml
wevtutil qe System   /c:2000 /rd:true /f:xml > system.xml
wevtutil qe Microsoft-Windows-PowerShell/Operational /c:2000 /rd:true /f:xml > powershell.xml
```
Or read `.evtx` files directly after `pip install python-evtx`.

Turn on the logging these rules need (all built in, free):
- **Process creation with command lines** (4688): Group Policy → Audit Process Creation, plus "Include command line in process creation events".
- **PowerShell Script Block Logging** (4104): Group Policy → Administrative Templates → Windows PowerShell.
- **Sysmon**: install it with the [sysmon-modular](https://github.com/olafhartong/sysmon-modular) config.

**Free attack datasets** to practise on:
- [EVTX-ATTACK-SAMPLES](https://github.com/sbousseaden/EVTX-ATTACK-SAMPLES): real `.evtx` files of attacks, organised by ATT&CK tactic. This is the best next step after the samples.
- Your own home lab after running [Atomic Red Team](https://github.com/redcanaryco/atomic-red-team) tests.

Only analyse logs from systems you own or are authorised to examine.

## What it detects

| Rule | Log | Event | ATT&CK |
|---|---|---|---|
| Brute force (N failures in a sliding window) | auth.log, Security | `Failed password`, 4625 | T1110 / T1110.001 |
| Password spraying (many accounts, one source) | auth.log, Security | `Failed password`, 4625 | T1110.003 |
| Username guessing | auth.log | `Invalid user` | T1110.003 |
| **Success after repeated failures** | auth.log, Security | `Accepted`, 4624 | T1078 |
| Direct root SSH login | auth.log | `Accepted ... for root` | T1078.003 |
| sudo: root shell, not in sudoers, bad passwords | auth.log | sudo | T1548.003 |
| Account created | auth.log, Security | useradd, 4720 | T1136 / T1136.001 |
| Added to a privileged group | auth.log, Security | usermod, 4728/4732/4756 | T1098 |
| Event log cleared | Security, System | 1102, 104 | T1070.001 |
| Service installed (PsExec and other suspicious paths rated high) | System | 7045 | T1543.003 |
| Scheduled task created | Security | 4698 | T1053.005 |
| Suspicious command line or script (17 indicators) | Security, Sysmon, PowerShell | 4688, Sysmon 1, 4104 | T1059, T1105, T1003, T1490, ... |

Encoded PowerShell (`-enc <base64>`) is decoded automatically and the decoded text is checked as well.

## Sigma rules

Besides its built-in rules, the analyzer runs [Sigma](https://sigmahq.io) rules, including the ones in this repo's [`detections/`](../detections/) folder:

```bash
python -m loganalyzer samples/auth.log samples/windows_events.xml --rules ../detections
```

Each matching event becomes a finding with the rule's title, level, ATT&CK tag and known false positives. Writing a rule in `detections/` therefore gives you a working detection straight away, and a test in `tests/test_sigma.py` checks that every rule in the folder loads and fires on the samples.

Supported: single-event rules for Windows (Security, System, PowerShell, Sysmon, and `process_creation`, which maps Security 4688 fields onto Sigma's `Image` / `ParentImage`) and Linux auth logs. Modifiers `contains`, `startswith`, `endswith`, `all`, `re`, `cased` and `exists`; `*` and `?` wildcards; keyword lists; `and` / `or` / `not`, parentheses, `1 of x*` and `all of them`. Rules using anything else (aggregations, correlations, `base64offset`, `windash`, `cidr`) are skipped with a note rather than half-applied. Without PyYAML installed, a built-in parser reads the YAML subset Sigma uses.

## How it works

```
loganalyzer/
  models.py              Event (one normalised log record) and Finding
  parsers/authlog.py     regexes that turn syslog lines into Events
  parsers/windows.py     flattens <Event> XML (from .evtx or wevtutil) into Events
  detections/common.py   sliding-window brute force, spraying, command-line indicators
  detections/linux.py    Linux rules
  detections/windows.py  Windows rules
  sigma.py               Sigma rule loader (YAML subset parser) and matcher
  cli.py                 argument parsing and the report
tests/test_analyzer.py   unit tests and end-to-end tests against the samples
```

Parsers and rules are kept separate on purpose, the same split real SIEMs use: parsing normalises messy log formats into one shape, and rules only ever see that shape.

Run the tests:
```bash
python -m unittest discover tests
```

## Limits

- Brute-force thresholds are simple counts. Real attackers go "low and slow" to stay under them. Try `--threshold 3 --window 60` and see how the false positives change.
- Windows times are UTC and auth.log times are the server's local time. Keep that in mind when building a timeline across both.
- Regex indicators are easy to evade with obfuscation (`I''EX`, string concatenation). That's why defenders rely on 4104 script block logging, which records the de-obfuscated script.

## Exercises to extend it

Each of these makes a good portfolio commit:
1. **Logon type 10 from outside your network**: flag RDP logons (4624, `LogonType=10`) from public IPs.
2. **Off-hours logons**: flag successful logons between 22:00 and 06:00.
3. **Kerberoasting**: 4769 with `TicketEncryptionType=0x17` (RC4) for service accounts (T1558.003).
4. **New Sysmon rules**: event 3 (network connection) from `powershell.exe` or `rundll32.exe`.
5. **Sigma**: copy a rule from the [Sigma repo](https://github.com/SigmaHQ/sigma) into `../detections/`, run it with `--rules`, and adjust the sample until it fires. Or add the `cidr` modifier to `sigma.py`.
6. **Output**: add a `--csv` option, or a timeline view that merges both log types in time order.
