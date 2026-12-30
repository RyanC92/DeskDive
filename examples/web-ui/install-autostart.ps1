# DeskDive UI — install launch-at-startup shortcuts (hidden tray host).
# Creates Startup + Desktop shortcuts pointing at deskdive-ui-tray.ps1
# with -WindowStyle Hidden, so no console window appears at logon.
$ErrorActionPreference = 'Stop'

$Project = 'C:\Users\rcurr\deskdive-ui'
$TrayScript = Join-Path $Project 'deskdive-ui-tray.ps1'
$powershell = Join-Path $env:WINDIR 'System32\WindowsPowerShell\v1.0\powershell.exe'
$startup = [Environment]::GetFolderPath('Startup')
$desktop = [Environment]::GetFolderPath('DesktopDirectory')

if (-not (Test-Path -LiteralPath $TrayScript)) {
    throw "Tray script not found: $TrayScript"
}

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
        $sc.IconLocation = $iconExe + ',0'
    }
    $sc.Description = 'DeskDive UI (tray)'
    $sc.Save()
    Write-Output ('shortcut: ' + $Path)
}

New-DeskDiveShortcut (Join-Path $startup 'DeskDive UI.lnk')
New-DeskDiveShortcut (Join-Path $desktop 'DeskDive UI.lnk')
Write-Output 'Launch-at-startup installed (hidden tray host).'
