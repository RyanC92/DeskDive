# DeskDive UI — legacy alias. Prefer uninstall.ps1 (asks per option).
# This kept for backward compatibility: removes Startup + Desktop shortcuts.
$ErrorActionPreference = 'Stop'
$Project = $PSScriptRoot
if (-not $Project) { $Project = 'C:\Users\rcurr\deskdive-ui' }
$uninstall = Join-Path $Project 'uninstall.ps1'
if (Test-Path -LiteralPath $uninstall) {
    & $uninstall -Startup -Desktop -NonInteractive
} else {
    Write-Host 'uninstall.ps1 not found next to this script; nothing done.'
}
