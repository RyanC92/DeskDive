# DeskDive UI — uninstall launch options (PATH / Start Menu / Startup / Desktop).
# Prompts per option; defaults: remove what is installed, keep the rest.
# Non-interactive:  uninstall.ps1 -All
param(
    [switch]$Path,
    [switch]$StartMenu,
    [switch]$Startup,
    [switch]$Desktop,
    [switch]$All,
    [switch]$NonInteractive
)

$ErrorActionPreference = 'Stop'

$Project = $PSScriptRoot
if (-not $Project) { $Project = 'C:\Users\rcurr\deskdive-ui' }
$AppName = 'DeskDive UI'
$script:HasChanged = $false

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

function Remove-Shortcut([string]$Path) {
    if (Test-Path -LiteralPath $Path) {
        Remove-Item -LiteralPath $Path -Force
        Write-Host "  removed: $Path"
        $script:HasChanged = $true
    }
}

function Uninstall-PathOption {
    $userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
    if (-not $userPath) { return }
    $parts = $userPath -split ';' | Where-Object { $_ -ne '' -and $_ -ne $Project }
    if (($parts -join ';') -ne $userPath) {
        [Environment]::SetEnvironmentVariable('Path', ($parts -join ';'), 'User')
        Write-Host "  Removed from user PATH: $Project"
        $script:HasChanged = $true
    }
}

$programs = [Environment]::GetFolderPath('Programs')
$startupDir = [Environment]::GetFolderPath('Startup')
$desktopDir = [Environment]::GetFolderPath('DesktopDirectory')

$doPath = $false; $doStartMenu = $false; $doStartup = $false; $doDesktop = $false

if ($NonInteractive -or $All) {
    if ($All) { $doPath = $doStartMenu = $doStartup = $doDesktop = $true }
    else {
        $doPath = [bool]$Path; $doStartMenu = [bool]$StartMenu
        $doStartup = [bool]$Startup; $doDesktop = [bool]$Desktop
    }
} else {
    Write-Host ''
    Write-Host 'DeskDive UI — uninstall options'
    Write-Host 'Choose what to remove (Enter accepts the default):'
    if (Ask-YesNo '  Remove folder from user PATH?' $true) { $doPath = $true }
    if (Ask-YesNo '  Remove Start Menu shortcut?' $true) { $doStartMenu = $true }
    if (Ask-YesNo '  Remove launch-at-startup shortcut?' $true) { $doStartup = $true }
    if (Ask-YesNo '  Remove Desktop shortcut?' $true) { $doDesktop = $true }
    Write-Host ''
}

if ($doPath) { Write-Host '[PATH]'; Uninstall-PathOption }
if ($doStartMenu) { Write-Host '[Start Menu]'; Remove-Shortcut (Join-Path $programs "$AppName.lnk") }
if ($doStartup) { Write-Host '[Startup]'; Remove-Shortcut (Join-Path $startupDir "$AppName.lnk") }
if ($doDesktop) { Write-Host '[Desktop]'; Remove-Shortcut (Join-Path $desktopDir "$AppName.lnk") }

Write-Host ''
if ($script:HasChanged) {
    Write-Host 'Done. The running tray host/server are untouched (quit from the tray icon to stop them).'
} else {
    Write-Host 'Nothing changed.'
}
