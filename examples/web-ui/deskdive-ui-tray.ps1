$ErrorActionPreference = 'SilentlyContinue'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$Project = 'C:\Users\rcurr\deskdive-ui'
$Url = 'http://127.0.0.1:8787/'
$Port = 8787
$Node = 'C:\Program Files\nodejs\node.exe'
if (-not (Test-Path -LiteralPath $Node)) { $Node = 'node.exe' }

function Test-UiUp {
    try {
        $r = Invoke-WebRequest -Uri ($Url + 'api/health') -UseBasicParsing -TimeoutSec 2
        return ($r.StatusCode -eq 200)
    } catch { return $false }
}

function Start-UiServer {
    if (Test-UiUp) { return }
    # Kill any stale listener on the UI port (e.g. old cmd-started server).
    Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue |
        Select-Object -ExpandProperty OwningProcess -Unique |
        ForEach-Object { Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue }
    Start-Sleep -Milliseconds 400
    $si = New-Object System.Diagnostics.ProcessStartInfo
    $si.FileName = $Node
    $si.Arguments = 'server.js'
    $si.WorkingDirectory = $Project
    $si.WindowStyle = [System.Diagnostics.ProcessWindowStyle]::Hidden
    $si.UseShellExecute = $false
    $si.CreateNoWindow = $true
    [void][System.Diagnostics.Process]::Start($si)
    for ($i = 0; $i -lt 20; $i++) {
        Start-Sleep -Milliseconds 250
        if (Test-UiUp) { break }
    }
}

function Open-Ui {
    Start-UiServer
    Start-Process $Url
}

$notify = New-Object System.Windows.Forms.NotifyIcon
$notify.Text = 'DeskDive UI'
$notify.Visible = $true

# Icon: amber rounded square with a D, drawn at runtime (no asset needed).
$bmp = New-Object System.Drawing.Bitmap 32, 32
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$brush = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(229, 163, 60))
$g.FillRoundedRectangle($brush, 2, 2, 28, 28, 7)
$font = New-Object System.Drawing.Font('Segoe UI', 16, [System.Drawing.FontStyle]::Bold)
$textBrush = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(33, 26, 12))
$sf = New-Object System.Drawing.StringFormat
$sf.Alignment = [System.Drawing.StringAlignment]::Center
$sf.LineAlignment = [System.Drawing.StringAlignment]::Center
$g.DrawString('D', $font, $textBrush, [System.Drawing.RectangleF]::new(0, 0, 32, 32), $sf)
$g.Dispose()
$notify.Icon = [System.Drawing.Icon]::FromHandle($bmp.GetHicon())

$menu = New-Object System.Windows.Forms.ContextMenuStrip

$itemOpen = $menu.Items.Add('Open DeskDive UI')
$itemOpen.Add_Click({ Open-Ui })

$itemRestart = $menu.Items.Add('Restart server')
$itemRestart.Add_Click({
    Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue |
        Select-Object -ExpandProperty OwningProcess -Unique |
        ForEach-Object { Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue }
    Start-Sleep -Milliseconds 500
    Start-UiServer
    Open-Ui
})

$menu.Items.Add('-') | Out-Null
$itemQuit = $menu.Items.Add('Quit DeskDive UI')
$itemQuit.Add_Click({
    $notify.Visible = $false
    $notify.Dispose()
    [System.Windows.Forms.Application]::Exit()
})

$notify.ContextMenuStrip = $menu
$notify.Add_MouseDoubleClick({
    if ($_.Button -eq [System.Windows.Forms.MouseButtons]::Left) { Open-Ui }
})

Start-UiServer
[System.Windows.Forms.Application]::Run()