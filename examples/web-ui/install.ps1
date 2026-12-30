# DeskDive UI — interactive installer (Windows).
#
# Asks which launch options to enable, then applies exactly those:
#   [1] Add install folder to user PATH   (so `deskdive-ui` runs anywhere)
#   [2] Start Menu shortcut               (%APPDATA%\...\Start Menu\Programs)
#   [3] Launch at startup                 (Startup folder, hidden tray host)
#   [4] Desktop shortcut                  (optional extra)
# Defaults: PATH + Start Menu + Startup ON, Desktop OFF.
# Non-interactive:  install.ps1 -Path:$false -StartMenu:$true -Startup:$false
#
# Everything installed points at the hidden tray host
# (deskdive-ui-tray.ps1), so no console window appears.

# --- options (switchable for automation) -----------------------------------
param(
    [switch]$Path,
    [switch]$StartMenu,
    [switch]$Startup,
    [switch]$Desktop,
    [switch]$NonInteractive
)

$ErrorActionPreference = 'Stop'

$script:HasChanged = $false

$Project = $PSScriptRoot
if (-not $Project) { $Project = 'C:\Users\rcurr\deskdive-ui' }
$TrayScript = Join-Path $Project 'deskdive-ui-tray.ps1'
$powershell = Join-Path $env:WINDIR 'System32\WindowsPowerShell\v1.0\powershell.exe'
$AppName = 'DeskDive UI'

if (-not (Test-Path -LiteralPath $TrayScript)) {
    throw "Tray script not found: $TrayScript (run from the deskdive-ui folder)"
}

# --- prompt helpers ---------------------------------------------------------
function Ask-YesNo([string]$Question, [bool]$Default) {
    $suffix = if ($Default) { '[Y/n]' } else { '[y/N]' }
    while ($true) {
        $a = Read-Host "$Question $suffix"
        $a = ($a -as [string]).Trim().ToLowerInvariant()
        if ($a -eq '') { return $Default }
        if ($a -in @('y', 'yes')) { return $true }
        if ($a -in @('n', 'no')) { return $false }
        Write-Host '  Please answer y or n.'
    }
}

# --- PATH -------------------------------------------------------------------
function Install-PathOption {
    $userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
    $parts = @()
    if ($userPath) { $parts = $userPath -split ';' | Where-Object { $_ -ne '' } }
    if ($parts -contains $Project) {
        Write-Host "  PATH already contains $Project"
        return
    }
    $parts += $Project
    [Environment]::SetEnvironmentVariable('Path', ($parts -join ';'), 'User')
    Write-Host "  Added to user PATH: $Project (new terminals pick it up)"
    $script:HasChanged = $true
}

function Uninstall-PathOption {
    $userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
    if (-not $userPath) { return }
    $parts = $userPath -split ';' | Where-Object { $_ -ne '' -and $_ -ne $Project }
    [Environment]::SetEnvironmentVariable('Path', ($parts -join ';'), 'User')
    Write-Host "  Removed from user PATH: $Project"
    $script:HasChanged = $true
}

# --- shortcuts --------------------------------------------------------------
function New-DeskDiveShortcut([string]$Path) {
    $shell = New-Object -ComObject WScript.Shell
    $sc = $shell.CreateShortcut($Path)
    $sc.TargetPath = $powershell
    $sc.Arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$TrayScript`""
    $sc.WorkingDirectory = $Project
    $sc.WindowStyle = 7
    $ico = Join-Path $Project 'deskdive-ui.ico'
    if (Test-Path -LiteralPath $ico) {
        $sc.IconLocation = $ico + ',0'
    } else {
        $iconExe = 'C:\Users\rcurr\deskdive-rust\target\release\deskdive-ui.exe'
        if (-not (Test-Path -LiteralPath $iconExe)) { $iconExe = (Join-Path $env:LOCALAPPDATA 'DeskDive\bin\deskdive.exe') }
        if (Test-Path -LiteralPath $iconExe) { $sc.IconLocation = $iconExe + ',0' }
    }
    $sc.Description = 'DeskDive UI (tray)'
    $sc.Save()
    Write-Host "  shortcut: $Path"
    $script:HasChanged = $true
}

function Remove-Shortcut([string]$Path) {
    if (Test-Path -LiteralPath $Path) {
        Remove-Item -LiteralPath $Path -Force
        Write-Host "  removed: $Path"
        $script:HasChanged = $true
    }
}

function Test-Installed {
    $userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
    $onPath = $false
    if ($userPath) { $onPath = (($userPath -split ';') -contains $Project) }
    $programs = [Environment]::GetFolderPath('Programs')
    $startup = [Environment]::GetFolderPath('Startup')
    $desktop = [Environment]::GetFolderPath('DesktopDirectory')
    [pscustomobject]@{
        Path      = $onPath
        StartMenu = (Test-Path -LiteralPath (Join-Path $programs "$AppName.lnk"))
        Startup   = (Test-Path -LiteralPath (Join-Path $startup "$AppName.lnk"))
        Desktop   = (Test-Path -LiteralPath (Join-Path $desktop "$AppName.lnk"))
    }
}

# --- main -------------------------------------------------------------------
Write-Host ''
Write-Host 'DeskDive UI installer'
Write-Host "Folder: $Project"
Write-Host ''

$current = Test-Installed
Write-Host 'Current state:'
Write-Host ("  PATH        : " + $(if ($current.Path) { 'installed' } else { 'not installed' }))
Write-Host ("  Start Menu  : " + $(if ($current.StartMenu) { 'installed' } else { 'not installed' }))
Write-Host ("  Startup     : " + $(if ($current.Startup) { 'installed' } else { 'not installed' }))
Write-Host ("  Desktop     : " + $(if ($current.Desktop) { 'installed' } else { 'not installed' }))
Write-Host ''

$doPath = $false; $doStartMenu = $false; $doStartup = $false; $doDesktop = $false
$removePath = $false; $removeStartMenu = $false; $removeStartup = $false; $removeDesktop = $false

if ($NonInteractive) {
    $doPath = [bool]$Path
    $doStartMenu = [bool]$StartMenu
    $doStartup = [bool]$Startup
    $doDesktop = [bool]$Desktop
} else {
    Write-Host 'Choose what to set up (Enter accepts the default):'
    if (Ask-YesNo '  [1] Add folder to user PATH (run deskdive-ui from anywhere)' $true) { $doPath = $true }
    if (Ask-YesNo '  [2] Start Menu shortcut' $true) { $doStartMenu = $true }
    if (Ask-YesNo '  [3] Launch at startup (hidden tray host, no console window)' $true) { $doStartup = $true }
    if (Ask-YesNo '  [4] Desktop shortcut' $false) { $doDesktop = $true }

    Write-Host ''
    if ($current.Path -and -not $doPath) {
        if (Ask-YesNo '  Remove folder from PATH?' $false) { $removePath = $true }
    }
    if ($current.StartMenu -and -not $doStartMenu) {
        if (Ask-YesNo '  Remove Start Menu shortcut?' $false) { $removeStartMenu = $true }
    }
    if ($current.Startup -and -not $doStartup) {
        if (Ask-YesNo '  Remove launch-at-startup shortcut?' $false) { $removeStartup = $true }
    }
    if ($current.Desktop -and -not $doDesktop) {
        if (Ask-YesNo '  Remove Desktop shortcut?' $false) { $removeDesktop = $true }
    }
    Write-Host ''
}

$programs = [Environment]::GetFolderPath('Programs')
$startupDir = [Environment]::GetFolderPath('Startup')
$desktopDir = [Environment]::GetFolderPath('DesktopDirectory')

if ($doPath) { Write-Host '[PATH]'; Install-PathOption }
if ($doStartMenu) { Write-Host '[Start Menu]'; New-DeskDiveShortcut (Join-Path $programs "$AppName.lnk") }
if ($doStartup) { Write-Host '[Startup]'; New-DeskDiveShortcut (Join-Path $startupDir "$AppName.lnk") }
if ($doDesktop) { Write-Host '[Desktop]'; New-DeskDiveShortcut (Join-Path $desktopDir "$AppName.lnk") }

if ($removePath) { Write-Host '[PATH remove]'; Uninstall-PathOption }
if ($removeStartMenu) { Write-Host '[Start Menu remove]'; Remove-Shortcut (Join-Path $programs "$AppName.lnk") }
if ($removeStartup) { Write-Host '[Startup remove]'; Remove-Shortcut (Join-Path $startupDir "$AppName.lnk") }
if ($removeDesktop) { Write-Host '[Desktop remove]'; Remove-Shortcut (Join-Path $desktopDir "$AppName.lnk") }

Write-Host ''
if ($script:HasChanged) {
    Write-Host 'Done. Launch with: deskdive-ui  (or the Start Menu shortcut)'
} else {
    Write-Host 'Nothing changed.'
}
