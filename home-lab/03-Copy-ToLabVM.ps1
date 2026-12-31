<#
.SYNOPSIS
  Copies a file from the host into a running lab VM.
.DESCRIPTION
  The lab network has no internet, so installers (Sysmon, the Wazuh agent, configs)
  are downloaded on the host and pushed in with Hyper-V Guest Services.
  Windows guests only. For the Ubuntu VM, attach files as an ISO or use the README's method.
  Run in an elevated PowerShell.
.EXAMPLE
  .\03-Copy-ToLabVM.ps1 -VMName WS01 -Source .\downloads\Sysmon.zip -Destination C:\LabTools\Sysmon.zip
#>
param(
    [Parameter(Mandatory)][string]$VMName,
    [Parameter(Mandatory)][string]$Source,
    [Parameter(Mandatory)][string]$Destination
)
$ErrorActionPreference = "Stop"
if (-not (Test-Path $Source)) { throw "Not found: $Source" }
Copy-VMFile -Name $VMName -SourcePath (Resolve-Path $Source) -DestinationPath $Destination `
            -FileSource Host -CreateFullPath -Force
Write-Host "Copied $Source -> ${VMName}:$Destination"
