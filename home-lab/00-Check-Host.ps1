<#
.SYNOPSIS
  Read-only readiness check for the Hyper-V lab. Changes nothing.
.EXAMPLE
  .\00-Check-Host.ps1
#>
$ok = $true
function Report($name, $pass, $detail) {
    $mark = if ($pass) { "[ OK ]" } else { "[FAIL]"; $script:ok = $false }
    Write-Host ("{0} {1,-28} {2}" -f $mark, $name, $detail)
}

$cs   = Get-CimInstance Win32_ComputerSystem
$os   = Get-CimInstance Win32_OperatingSystem
$ram  = [math]::Round($cs.TotalPhysicalMemory / 1GB)
$free = [math]::Round((Get-PSDrive C).Free / 1GB)
$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
           [Security.Principal.WindowsBuiltInRole]::Administrator)

Report "Windows edition"     ($os.Caption -match "Pro|Enterprise|Education") $os.Caption
Report "Memory (16 GB min)"  ($ram -ge 16) "$ram GB"
Report "Free disk (150 GB)"  ($free -ge 150) "$free GB on C:"
Report "Hypervisor running"  $cs.HypervisorPresent "needed for Hyper-V"
Report "Running as admin"    $admin "Hyper-V cmdlets need an elevated PowerShell"

$hv = $null
try { $hv = Get-Command Get-VM -ErrorAction Stop } catch {}
Report "Hyper-V PowerShell"  ([bool]$hv) $(if ($hv) { "available" } else { "enable the 'Hyper-V' Windows feature (IT/admin)" })

if (-not $ok) { Write-Host "`nFix the FAIL items before running the other scripts." -ForegroundColor Yellow }
else { Write-Host "`nReady. Next: .\01-New-LabNetwork.ps1" -ForegroundColor Green }
