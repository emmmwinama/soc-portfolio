<#
.SYNOPSIS
  Creates an isolated Hyper-V switch for the lab.
.DESCRIPTION
  A Private switch connects lab VMs to each other only: no host, no corporate
  network, no internet. That is the safe default on a work laptop.
  Run in an elevated PowerShell.
.EXAMPLE
  .\01-New-LabNetwork.ps1
#>
param([string]$SwitchName = "LabPrivate")

if (Get-VMSwitch -Name $SwitchName -ErrorAction SilentlyContinue) {
    Write-Host "Switch '$SwitchName' already exists. Nothing to do."
    return
}
New-VMSwitch -Name $SwitchName -SwitchType Private | Out-Null
Write-Host "Created private switch '$SwitchName'. Lab VMs on it can only reach each other."
Write-Host @"

Plan the lab addresses (set statically inside each VM):
  10.10.10.10  DC01     Windows Server (domain controller, DNS)   lab.local
  10.10.10.20  WS01     Windows 11 Enterprise client
  10.10.10.30  WAZUH01  Ubuntu Server running Wazuh
  Subnet 255.255.255.0, DNS 10.10.10.10, no gateway.
"@
