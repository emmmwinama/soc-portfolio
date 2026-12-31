# Detection: <rule title>

| | |
|---|---|
| **Rule** | [`detections/windows/<file>.yml`](../../detections/) |
| **ATT&CK** | T#### <technique name> |
| **Log source** | Security 4732 / Sysmon 1 / PowerShell 4104 / ... |
| **Tested on** | home lab, YYYY-MM-DD |
| **Result** | Fired / Did not fire / Fired with false positives |

## What the attacker does
One paragraph: the technique, and why an attacker uses it.

## How to trigger it safely
The exact benign steps used in the lab:

```powershell
# commands
```

## The event it produces
Key fields only. Remove anything unnecessary.

```xml
<Data Name="TargetSid">S-1-5-32-544</Data>
```

## The rule
Why each condition is there. What you matched on, and what you deliberately avoided (e.g. group names that change by language).

## Test results

| Test | Expected | Actual |
|---|---|---|
| Trigger with the steps above | Alert | |
| Normal admin activity | No alert, or a documented false positive | |
| Wazuh | Rule ID / level | |
| Log analyzer | Finding | |

## False positives and tuning
What legitimate activity looks the same, and how you would separate it.

## Response
If this fires in production, the first three things an analyst should check.
