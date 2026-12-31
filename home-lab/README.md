# Hyper-V SOC Lab

A small, isolated detection lab on Hyper-V: a Windows domain, a Windows client with full logging and Sysmon, and a Wazuh SIEM. It's built from free software and evaluation licences.

> **Work-laptop rules.** This laptop belongs to an organisation. Run the lab only with IT's written approval, and keep the lab on the **private switch** so it never touches the corporate network. Tell IT which tools you'll run so endpoint protection alerts aren't mistaken for a real incident.

## Layout

```
 Host (Hyper-V)                      switch: LabPrivate  (VMs only, no internet, no host)
 ├─ DC01     10.10.10.10  Windows Server eval   AD domain lab.local + DNS     4 GB
 ├─ WS01     10.10.10.20  Windows 11 Ent eval   Sysmon + Wazuh agent          4 GB
 └─ WAZUH01  10.10.10.30  Ubuntu Server 24.04   Wazuh all-in-one              8 GB
                                                                     total ≈ 16 GB of 32
```

## What you need (all free)

| Item | Where |
|---|---|
| Windows Server 2022 or 2025 evaluation ISO (180 days) | Microsoft Evaluation Center |
| Windows 11 Enterprise evaluation ISO (90 days) | Microsoft Evaluation Center |
| Ubuntu Server 24.04 LTS ISO | ubuntu.com/download/server |
| Sysmon (`Sysmon.zip`) | Microsoft Sysinternals |
| `sysmonconfig.xml` | github.com/olafhartong/sysmon-modular (pre-built config in the repo root) |
| Wazuh Windows agent MSI (same version as the server) | Wazuh docs → Installing the Wazuh agent → Windows |

Keep downloads in one folder on the host, for example `C:\LabFiles`.

## Steps

All host scripts need an **elevated** PowerShell. If scripts are blocked, run `Set-ExecutionPolicy -Scope Process Bypass` in that window only.

**1. Check the host**
```powershell
.\00-Check-Host.ps1
```

**2. Create the isolated network**
```powershell
.\01-New-LabNetwork.ps1
```

**3. Create the VMs** (then install each OS through `vmconnect`)
```powershell
.\02-New-LabVM.ps1 -Name DC01    -Iso C:\LabFiles\server-eval.iso   -MemoryGB 4 -DiskGB 60
.\02-New-LabVM.ps1 -Name WS01    -Iso C:\LabFiles\win11-ent-eval.iso -MemoryGB 4 -DiskGB 64
.\02-New-LabVM.ps1 -Name WAZUH01 -Iso C:\LabFiles\ubuntu-server.iso  -MemoryGB 8 -DiskGB 60 -Cpu 4 -Linux
```
Set the static IPs from the layout inside each VM. Checkpoint each VM once its OS is installed (`Checkpoint-VM DC01 -SnapshotName clean-install`), so you can always roll back.

**4. Build the domain (on DC01)**
```powershell
Install-WindowsFeature AD-Domain-Services -IncludeManagementTools
Install-ADDSForest -DomainName lab.local -InstallDns
```
After the reboot, join WS01 to `lab.local` (`Add-Computer -DomainName lab.local -Restart`) and create a couple of ordinary users in Active Directory Users and Computers.

**5. Install Wazuh (on WAZUH01)**

The installer needs the internet, so give WAZUH01 a temporary second network adapter on Hyper-V's NAT `Default Switch` (on the host):
```powershell
Add-VMNetworkAdapter -VMName WAZUH01 -SwitchName "Default Switch" -Name Temp
```
Then, inside WAZUH01, follow the Wazuh **Quickstart** in the official docs (an all-in-one install with one script). Save the admin password it prints. When it finishes, remove the temporary adapter on the host:
```powershell
Get-VMNetworkAdapter -VMName WAZUH01 -Name Temp | Remove-VMNetworkAdapter
```
The dashboard is at `https://10.10.10.30`, reachable from the lab VMs (open it from WS01's browser).

**6. Turn on logging and the agent (on WS01, then DC01)**

Copy the files in from the host:
```powershell
.\03-Copy-ToLabVM.ps1 -VMName WS01 -Source C:\LabFiles\Sysmon.zip         -Destination C:\LabTools\Sysmon.zip
.\03-Copy-ToLabVM.ps1 -VMName WS01 -Source C:\LabFiles\sysmonconfig.xml   -Destination C:\LabTools\sysmonconfig.xml
.\03-Copy-ToLabVM.ps1 -VMName WS01 -Source C:\LabFiles\wazuh-agent.msi    -Destination C:\LabTools\wazuh-agent.msi
.\03-Copy-ToLabVM.ps1 -VMName WS01 -Source .\04-Enable-Logging.ps1        -Destination C:\LabTools\04-Enable-Logging.ps1
.\03-Copy-ToLabVM.ps1 -VMName WS01 -Source .\05-Install-WazuhAgent.ps1    -Destination C:\LabTools\05-Install-WazuhAgent.ps1
.\03-Copy-ToLabVM.ps1 -VMName WS01 -Source .\06-Test-Detections.ps1       -Destination C:\LabTools\06-Test-Detections.ps1
```
Then, inside WS01 (elevated):
```powershell
C:\LabTools\04-Enable-Logging.ps1
C:\LabTools\05-Install-WazuhAgent.ps1
```
To make Wazuh collect Sysmon and PowerShell logs, add them as `<localfile>` entries in the agent's `ossec.conf`. See "Collecting Windows event channels" in the Wazuh docs.

**7. Prove it works**
```powershell
C:\LabTools\06-Test-Detections.ps1
```
This creates **harmless** events: a test user added to Administrators, failed logons, a scheduled task that runs `whoami`, and an encoded `whoami`. It then exports the logs to `C:\LabTools\export`. To bring the export back to the host, connect to WS01 in an Enhanced Session with your local drives shared (vmconnect → Show Options → Local Resources → More → Drives), then copy the folder across. On the host:
```bash
python -m loganalyzer security.xml powershell.xml
```
Clean up afterwards with `C:\LabTools\06-Test-Detections.ps1 -Cleanup`.

## Your first write-up

For each test event, note:
1. Did it reach Wazuh? Which Wazuh rule fired, and at what level?
2. Did the log analyzer flag it? If not, why not? (Hint: look at what `IpAddress` and `WorkstationName` contain on the local failed logons.)
3. Which ATT&CK technique does it represent?
4. What would make the detection better?

This is the "detection validation" loop real detection engineers run. Put each answer in your portfolio.

## Housekeeping
- Shut the lab down when you're not using it: `Get-VM DC01,WS01,WAZUH01 | Stop-VM`
- Evaluation licences expire. Rebuild from the clean checkpoints or new ISOs.
- To remove everything: `Get-VM DC01,WS01,WAZUH01 | Remove-VM -Force`, then delete `C:\HyperV\Lab` and the `LabPrivate` switch.
