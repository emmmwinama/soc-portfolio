<#
.SYNOPSIS
  RUN INSIDE WS01 (elevated). Creates harmless events to prove your logging and detections work.
.DESCRIPTION
  Every action is benign and reversed by -Cleanup. It produces the same Event IDs
  that real intrusions produce, so you can check that each one reaches Wazuh and
  that the log analyzer flags it:
    4720  a test user is created           4732  it is added to Administrators
    4698  a scheduled task that runs whoami 4688/4104  an encoded PowerShell 'whoami'
    4625  a few failed logons for the test user
  It then exports the Security and PowerShell logs to C:\LabTools\export for the analyzer.
.EXAMPLE
  .\06-Test-Detections.ps1
  .\06-Test-Detections.ps1 -Cleanup
#>
param([switch]$Cleanup)
$ErrorActionPreference = "Stop"
$user = "lab_testuser"
$task = "LabDetectionTest"

if ($Cleanup) {
    Unregister-ScheduledTask -TaskName $task -Confirm:$false -ErrorAction SilentlyContinue
    Remove-LocalUser -Name $user -ErrorAction SilentlyContinue
    Write-Host "Removed $user and task $task."
    return
}

# Random password for the test account; it is deleted again by -Cleanup.
$pw = ConvertTo-SecureString ([guid]::NewGuid().ToString() + "aA1!") -AsPlainText -Force

Write-Host "4720 + 4732: create a test user and add it to Administrators"
New-LocalUser -Name $user -Password $pw -Description "Detection test - safe to delete" | Out-Null
Add-LocalGroupMember -Group Administrators -Member $user

Write-Host "4625: five failed logons for $user (wrong password)"
Add-Type -AssemblyName System.DirectoryServices.AccountManagement
$ctx = New-Object System.DirectoryServices.AccountManagement.PrincipalContext("Machine")
1..5 | ForEach-Object { [void]$ctx.ValidateCredentials($user, "wrong-password-$_") }

Write-Host "4698: scheduled task that runs whoami"
$action = New-ScheduledTaskAction -Execute "cmd.exe" -Argument "/c whoami > NUL"
Register-ScheduledTask -TaskName $task -Action $action -Description "Detection test" | Out-Null

Write-Host "4688 + 4104: encoded PowerShell running whoami"
$encoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes("whoami /groups"))
powershell.exe -NoProfile -EncodedCommand $encoded | Out-Null

$out = "C:\LabTools\export"
New-Item -ItemType Directory -Force -Path $out | Out-Null
cmd /c "wevtutil qe Security /c:500 /rd:true /f:xml > `"$out\security.xml`""
cmd /c "wevtutil qe Microsoft-Windows-PowerShell/Operational /c:200 /rd:true /f:xml > `"$out\powershell.xml`""

Write-Host "`nDone. Now:" -ForegroundColor Green
Write-Host "  1. In the Wazuh dashboard, search for these events on agent $env:COMPUTERNAME."
Write-Host "  2. Copy $out to the host and run: python -m loganalyzer security.xml powershell.xml"
Write-Host "  3. Write up what fired, what didn't, and why. Then run: .\06-Test-Detections.ps1 -Cleanup"
