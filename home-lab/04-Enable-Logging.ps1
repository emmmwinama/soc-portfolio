<#
.SYNOPSIS
  RUN INSIDE A WINDOWS LAB VM (elevated). Turns on the telemetry a SOC relies on.
.DESCRIPTION
  - Process creation auditing (4688) with full command lines
  - Logon, account management, group membership and scheduled task auditing
  - PowerShell Script Block Logging (4104) and Module Logging
  - Bigger Security and PowerShell logs so events are not overwritten in an hour
  - Sysmon with the sysmon-modular config, if Sysmon files are in C:\LabTools
  On DC01 these settings can go in a GPO instead; doing it locally is fine for learning.
.EXAMPLE
  .\04-Enable-Logging.ps1 -SysmonZip C:\LabTools\Sysmon.zip -SysmonConfig C:\LabTools\sysmonconfig.xml
#>
param(
    [string]$SysmonZip = "C:\LabTools\Sysmon.zip",
    [string]$SysmonConfig = "C:\LabTools\sysmonconfig.xml"
)
$ErrorActionPreference = "Stop"

Write-Host "Audit policy..."
$subcategories = @(
    "Process Creation", "Logon", "Logoff", "Special Logon", "Account Lockout",
    "User Account Management", "Security Group Management", "Other Object Access Events",
    "Kerberos Authentication Service", "Kerberos Service Ticket Operations", "Security System Extension"
)
foreach ($s in $subcategories) { auditpol /set /subcategory:"$s" /success:enable /failure:enable | Out-Null }

Write-Host "Command lines in 4688..."
$audit = "HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System\Audit"
New-Item -Path $audit -Force | Out-Null
Set-ItemProperty -Path $audit -Name ProcessCreationIncludeCmdLine_Enabled -Value 1 -Type DWord

Write-Host "PowerShell logging (4104, 4103)..."
$ps = "HKLM:\SOFTWARE\Policies\Microsoft\Windows\PowerShell"
New-Item -Path "$ps\ScriptBlockLogging" -Force | Out-Null
Set-ItemProperty -Path "$ps\ScriptBlockLogging" -Name EnableScriptBlockLogging -Value 1 -Type DWord
New-Item -Path "$ps\ModuleLogging\ModuleNames" -Force | Out-Null
Set-ItemProperty -Path "$ps\ModuleLogging" -Name EnableModuleLogging -Value 1 -Type DWord
Set-ItemProperty -Path "$ps\ModuleLogging\ModuleNames" -Name "*" -Value "*"

Write-Host "Log sizes..."
wevtutil sl Security /ms:1073741824                                  # 1 GB
wevtutil sl "Microsoft-Windows-PowerShell/Operational" /ms:268435456 # 256 MB

if ((Test-Path $SysmonZip) -and (Test-Path $SysmonConfig)) {
    Write-Host "Sysmon..."
    $dir = "C:\LabTools\Sysmon"
    Expand-Archive -Path $SysmonZip -DestinationPath $dir -Force
    $exe = Join-Path $dir "Sysmon64.exe"
    if (Get-Service -Name Sysmon64 -ErrorAction SilentlyContinue) {
        & $exe -c $SysmonConfig          # already installed: just load the new config
    } else {
        & $exe -accepteula -i $SysmonConfig
    }
} else {
    Write-Host "Sysmon skipped: copy Sysmon.zip and sysmonconfig.xml to C:\LabTools first (see README)." -ForegroundColor Yellow
}

Write-Host "`nDone. Check with: auditpol /get /subcategory:`"Process Creation`"" -ForegroundColor Green
