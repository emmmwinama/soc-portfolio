<#
.SYNOPSIS
  Creates one Generation 2 Hyper-V VM attached to the lab switch, booting from an ISO.
.DESCRIPTION
  Run in an elevated PowerShell. Download the ISOs yourself first (see README):
    - Windows Server 2022/2025 and Windows 11 Enterprise evaluations (Microsoft Evaluation Center)
    - Ubuntu Server 24.04 LTS (ubuntu.com)
.EXAMPLE
  .\02-New-LabVM.ps1 -Name DC01    -Iso D:\ISO\server-eval.iso -MemoryGB 4 -DiskGB 60
  .\02-New-LabVM.ps1 -Name WS01    -Iso D:\ISO\win11-ent-eval.iso -MemoryGB 4 -DiskGB 64
  .\02-New-LabVM.ps1 -Name WAZUH01 -Iso D:\ISO\ubuntu-24.04-live-server.iso -MemoryGB 8 -DiskGB 60 -Linux
#>
param(
    [Parameter(Mandatory)][string]$Name,
    [Parameter(Mandatory)][string]$Iso,
    [int]$MemoryGB = 4,
    [int]$DiskGB = 60,
    [int]$Cpu = 2,
    [string]$SwitchName = "LabPrivate",
    [string]$VmRoot = "C:\HyperV\Lab",
    [switch]$Linux
)
$ErrorActionPreference = "Stop"

if (-not (Test-Path $Iso)) { throw "ISO not found: $Iso" }
if (-not (Get-VMSwitch -Name $SwitchName -ErrorAction SilentlyContinue)) { throw "Run 01-New-LabNetwork.ps1 first." }
if (Get-VM -Name $Name -ErrorAction SilentlyContinue) { throw "A VM named $Name already exists." }

$vhd = Join-Path $VmRoot "$Name\$Name.vhdx"
New-Item -ItemType Directory -Force -Path (Split-Path $vhd) | Out-Null

New-VM -Name $Name -Generation 2 -MemoryStartupBytes ($MemoryGB * 1GB) `
       -NewVHDPath $vhd -NewVHDSizeBytes ($DiskGB * 1GB) -SwitchName $SwitchName -Path $VmRoot | Out-Null
Set-VMProcessor -VMName $Name -Count $Cpu
Set-VMMemory -VMName $Name -DynamicMemoryEnabled $false   # predictable performance for a DC/SIEM
Add-VMDvdDrive -VMName $Name -Path $Iso
$dvd = Get-VMDvdDrive -VMName $Name
Set-VMFirmware -VMName $Name -FirstBootDevice $dvd

if ($Linux) {
    # Ubuntu boots under Secure Boot with the Microsoft UEFI CA template.
    Set-VMFirmware -VMName $Name -SecureBootTemplate MicrosoftUEFICertificateAuthority
} else {
    # Windows 11 needs a TPM.
    Set-VMKeyProtector -VMName $Name -NewLocalKeyProtector
    Enable-VMTPM -VMName $Name
}
Enable-VMIntegrationService -VMName $Name -Name "Guest Service Interface"   # lets 03-Copy-ToLabVM.ps1 copy files in
Set-VM -Name $Name -AutomaticCheckpointsEnabled $false

Write-Host "Created $Name ($MemoryGB GB RAM, $Cpu vCPU, $DiskGB GB disk) on '$SwitchName'."
Write-Host "Start it and install the OS:  Start-VM $Name; vmconnect localhost $Name"
Write-Host "Tip: after the OS is installed, take a clean checkpoint:  Checkpoint-VM $Name -SnapshotName clean-install"
