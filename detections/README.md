# Detections

Detection rules written in [Sigma](https://github.com/SigmaHQ/sigma), the open, vendor-neutral format that converts to Splunk, Elastic, Sentinel, Wazuh and other SIEM queries.

Every rule runs in the [log analyzer](../log-analyzer/) (`--rules ../detections`), so a rule here is a working detection, not just a file. The goal is for each one to also be triggered in the [home lab](../home-lab/) and written up.

| Rule | ATT&CK | Level | Fires on samples | Lab tested | Write-up |
|---|---|---|---|---|---|
| [Member added to local Administrators](windows/local_admin_group_member_added.yml) | T1098 | medium | yes | not yet | |
| [Security event log cleared](windows/security_log_cleared.yml) | T1070.001 | high | yes | not yet | |
| [PsExec service installed](windows/psexec_service_installed.yml) | T1569.002 | medium | yes | not yet | |
| [PowerShell with an encoded command](windows/powershell_encoded_command.yml) | T1059.001 | high | yes | not yet | |
| [LSASS dump via comsvcs.dll](windows/lsass_dump_comsvcs.yml) | T1003.001 | critical | yes | not yet | |
| [Direct root login over SSH](linux/ssh_root_login.yml) | T1078.003 | medium | yes | not yet | |

"Fires on samples" is checked automatically: the log analyzer runs every rule here against its sample logs in CI (`python -m loganalyzer … --rules ../detections`). "Lab tested" means triggered for real in the home lab.

## Adding a rule

1. Copy an existing rule. Generate a new `id` with `[guid]::NewGuid()` in PowerShell.
2. Trigger the behaviour in the lab and confirm the event fields match the rule's `detection` block.
3. Run it against the samples: `python -m loganalyzer samples/*.log samples/*.xml --rules ../detections` from `log-analyzer/`. Then convert and test it in a SIEM. [sigconverter.io](https://sigconverter.io) is free and runs in the browser, or use `pip install sigma-cli`.
4. Write it up with [the detection template](../writeups/templates/detection-writeup.md) and add a row to the table above.
