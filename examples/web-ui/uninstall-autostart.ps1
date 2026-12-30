# DeskDive UI — remove the launch-at-startup shortcuts.
$ErrorActionPreference = 'SilentlyContinue'

$startup = [Environment]::GetFolderPath('Startup')
$desktop = [Environment]::GetFolderPath('DesktopDirectory')
foreach ($p in @(
    (Join-Path $startup 'DeskDive UI.lnk'),
    (Join-Path $desktop 'DeskDive UI.lnk')
)) {
    if (Test-Path -LiteralPath $p) {
        Remove-Item -LiteralPath $p -Force
        Write-Output ('removed: ' + $p)
    } else {
        Write-Output ('not present: ' + $p)
    }
}
Write-Output 'Launch-at-startup removed. The running tray host/server are untouched.'
