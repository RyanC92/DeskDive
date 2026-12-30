# DeskDive UI — legacy alias. Prefer install.ps1 (asks for PATH /
# Start Menu / Startup / Desktop). This kept for backward compatibility:
# installs the Startup shortcut only.
$ErrorActionPreference = 'Stop'
$Project = $PSScriptRoot
if (-not $Project) { $Project = 'C:\Users\rcurr\deskdive-ui' }
$install = Join-Path $Project 'install.ps1'
if (Test-Path -LiteralPath $install) {
    & $install -Startup -NonInteractive
} else {
    Write-Host 'install.ps1 not found next to this script; nothing done.'
}
