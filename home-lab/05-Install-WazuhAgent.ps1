<#
.SYNOPSIS
  RUN INSIDE A WINDOWS LAB VM (elevated). Installs the Wazuh agent and points it at WAZUH01.
.DESCRIPTION
  Download the Windows agent MSI on the host from the Wazuh documentation
  (Installing Wazuh agents > Windows) and copy it in with 03-Copy-ToLabVM.ps1.
  Use the same version as your Wazuh server.
.EXAMPLE
  .\05-Install-WazuhAgent.ps1 -Msi C:\LabTools\wazuh-agent.msi
#>
param(
    [string]$Msi = "C:\LabTools\wazuh-agent.msi",
    [string]$Manager = "10.10.10.30",
    [string]$AgentName = $env:COMPUTERNAME
)
$ErrorActionPreference = "Stop"
if (-not (Test-Path $Msi)) { throw "Agent installer not found: $Msi" }

$msiArgs = "/i `"$Msi`" /q WAZUH_MANAGER=`"$Manager`" WAZUH_AGENT_NAME=`"$AgentName`""
$p = Start-Process msiexec.exe -ArgumentList $msiArgs -Wait -PassThru
if ($p.ExitCode -ne 0) { throw "msiexec failed with exit code $($p.ExitCode)" }

# The service name differs between agent versions, so start whichever exists.
$svc = Get-Service | Where-Object { $_.Name -like "Wazuh*" } | Select-Object -First 1
if (-not $svc) { throw "Agent installed but no Wazuh service found." }
Start-Service $svc.Name
Write-Host "Wazuh agent '$AgentName' installed; service $($svc.Name) is $((Get-Service $svc.Name).Status)."
Write-Host "It should appear as Active in the Wazuh dashboard within a minute."
