param(
    [ValidateSet('Window', 'Status', 'StatusAll', 'Start', 'Stop', 'Open')] [string] $Action = 'Window',
    [ValidateSet('Local', 'Online', 'Tunnel', 'FixedTunnel', 'NativeLocal', 'NativeOnline')] [string] $Target = 'Local',
    [string] $ServerUrl
)

$ErrorActionPreference = 'Stop'
$project = Split-Path -Parent $PSScriptRoot
$toolsFolder = Join-Path $project 'tools'
$logs = Join-Path $project '.launcher'
$shareAddressFile = Join-Path $logs 'server-address.txt'
$directAccessFile = Join-Path $logs 'allow-online-direct'
$localPort = if ($env:TSOD_LOCAL_PORT) { [int]$env:TSOD_LOCAL_PORT } else { 5173 }
if ($localPort -lt 1 -or $localPort -gt 65535) { throw '本地测试端口无效。' }
. (Join-Path $PSScriptRoot 'online-port.ps1')
$releasesFolder = if ($env:TSOD_RELEASES_DIR) { [IO.Path]::Combine($project, $env:TSOD_RELEASES_DIR) } else { Join-Path $project 'online-releases' }
$services = [ordered]@{
    Local = @{ Name = '本地测试端'; File = 'start.bat'; Port = $localPort }
    Online = @{ Name = '联机服务器'; File = 'start-online.bat' }
    Tunnel = @{ Name = 'Cloudflare 临时隧道'; File = 'start-cloudflare.bat' }
    FixedTunnel = @{ Name = 'Cloudflare 固定隧道' }
}
$fixedTunnelService = 'cloudflared'

function Get-FixedTunnelStatus {
    try {
        $service = Get-Service -Name $fixedTunnelService -ErrorAction Stop
        try {
            $status = switch ($service.Status) {
                Running { 'Running' }
                Stopped { 'Stopped' }
                StartPending { 'Starting' }
                StopPending { 'Stopping' }
                default { 'Unavailable' }
            }
            return [pscustomobject]@{ Status = $status; StartType = [string] $service.StartType }
        } finally { $service.Dispose() }
    } catch {
        return [pscustomobject]@{ Status = 'Unavailable'; StartType = $null }
    }
}

function Invoke-FixedTunnelAction([string] $command) {
    $current = Get-FixedTunnelStatus
    switch ($command) {
        Start { $arguments = "start $fixedTunnelService"; $message = '已请求启动固定隧道。' }
        Stop { $arguments = "stop $fixedTunnelService"; $message = '已请求停止固定隧道。' }
        ToggleStartup {
            if (!$current.StartType) { throw '无法读取固定隧道的启动类型。' }
            if ($current.StartType -eq 'Manual') {
                $arguments = "config $fixedTunnelService start= auto"
                $message = '固定隧道已设为开机自启。'
            } else {
                $arguments = "config $fixedTunnelService start= demand"
                $message = '固定隧道已设为手动启动。'
            }
        }
        default { throw '不支持此固定隧道操作。' }
    }
    $process = Start-Process -FilePath "$env:SystemRoot\System32\sc.exe" -ArgumentList $arguments `
        -Verb RunAs -WindowStyle Hidden -Wait -PassThru
    if ($process.ExitCode -ne 0) { throw "固定隧道操作失败（Windows 错误 $($process.ExitCode)）。" }
    return $message
}

function Find-Argument($process, [string] $argument) {
    return $process.CommandLine -match ('(?:^|[\s"])' + [regex]::Escape($argument) + '(?:"|\s|$)')
}

function Get-Services {
    $onlinePort = Get-TsodOnlinePort
    $services.Online.Port = $onlinePort
    $processes = @(Get-CimInstance Win32_Process -Filter "Name='node.exe' OR Name='cmd.exe' OR Name='powershell.exe'")
    $listening = [System.Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners().Port
    $localNode = Join-Path $project 'node_modules\vite\bin\vite.js'
    $onlineNode = Join-Path $toolsFolder 'run-online.mjs'
    $onlineService = Join-Path $toolsFolder 'online-server.mjs'
    $tunnelScript = Join-Path $toolsFolder 'cloudflare-tunnel.ps1'
    $result = @{}
    foreach ($key in $services.Keys) {
        if ($key -eq 'FixedTunnel') {
            $result[$key] = Get-FixedTunnelStatus
            continue
        }
        $definition = $services[$key]
        $batch = Join-Path $project $definition.File
        # Keep the wrapper while it is installing dependencies or building.
        $process = $processes | Where-Object {
            $_.Name -eq 'cmd.exe' -and $_.CommandLine -match '\s--background(?:"|\s|$)' -and (Find-Argument $_ $batch) -and
                ($key -ne 'Local' -or (Find-Argument $_ ([string] $localPort)) -or
                    ($localPort -eq 5173 -and $_.CommandLine -match '--background"?\s*$'))
        } | Select-Object -First 1
        if (!$process -and $key -eq 'Local') {
            $process = $processes | Where-Object { $_.Name -eq 'node.exe' -and (Find-Argument $_ $localNode) -and
                $_.CommandLine -match ('\s--port(?:=|\s+)"?' + $localPort + '(?:"|\s|$)') } | Select-Object -First 1
        }
        if (!$process -and $key -eq 'Online') {
            $process = $processes | Where-Object { $_.Name -eq 'node.exe' -and (Find-Argument $_ $onlineNode) } | Select-Object -First 1
            if (!$process) {
                $child = $processes | Where-Object { $_.Name -eq 'node.exe' -and (Find-Argument $_ $onlineService) } | Select-Object -First 1
                if ($child) {
                    $process = $processes | Where-Object {
                        $_.ProcessId -eq $child.ParentProcessId -and $_.Name -eq 'node.exe' -and $_.CommandLine -match 'tools[/\\]run-online\.mjs(?:"|\s|$)'
                    } | Select-Object -First 1
                    if (!$process) { $process = $child }
                }
            }
        }
        if (!$process -and $key -eq 'Tunnel') {
            $process = $processes | Where-Object { $_.Name -eq 'powershell.exe' -and (Find-Argument $_ $tunnelScript) } | Select-Object -First 1
        }

        $portOpen = $definition.Port -and $definition.Port -in $listening
        $url = ''
        $urlFile = $null
        if ($key -eq 'Tunnel' -and $process) {
            $tunnel = $processes | Where-Object {
                $_.Name -eq 'powershell.exe' -and (Find-Argument $_ $tunnelScript) -and
                ($_.ProcessId -eq $process.ProcessId -or $_.ParentProcessId -eq $process.ProcessId)
            } | Select-Object -First 1
            if ($tunnel) {
                $urlFile = Join-Path $logs ('Tunnel-' + $tunnel.ProcessId + '.url')
                if (Test-Path -LiteralPath $urlFile -PathType Leaf) {
                    $value = Get-Content -LiteralPath $urlFile -Raw -ErrorAction SilentlyContinue
                    if ($value -match '^https://[a-z0-9-]+\.trycloudflare\.com$') { $url = $Matches[0] }
                }
            }
        }
        $status = if ($process) {
            if ($portOpen -or $url) { 'Running' } else { 'Starting' }
        } elseif ($portOpen) { 'Occupied' } else { 'Stopped' }
        if ($status -eq 'Running' -and $key -ne 'Tunnel') { $url = 'http://127.0.0.1:' + $definition.Port + '/' }
        $result[$key] = [pscustomobject]@{ Status = $status; ProcessId = $process.ProcessId; Url = $url; UrlFile = $urlFile; Players = $null }
    }
    if ($result.Online.Url) {
        try {
            $running = Get-Content -LiteralPath (Join-Path $releasesFolder 'running.json') -Raw -ErrorAction Stop | ConvertFrom-Json
            if ($running.port -eq $onlinePort -and
                [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() - [long] $running.time -le 10000) {
                if ($null -ne $running.load.onlinePlayers) { $result.Online.Players = [int] $running.load.onlinePlayers }
                if ($result.Tunnel.Url -and $null -ne $running.publicPlayers) {
                    $hostName = ([uri] $result.Tunnel.Url).Host
                    $counter = $running.publicPlayers.PSObject.Properties[$hostName]
                    $result.Tunnel.Players = if ($counter) { [int] $counter.Value } else { 0 }
                }
            }
        } catch {
            # The online service has not published a fresh count yet.
        }
    }
    return $result
}

function Start-ServiceProcess([string] $key, [int] $onlineProcessId = 0) {
    New-Item -Path $logs -ItemType Directory -Force | Out-Null
    $batch = Join-Path $project $services[$key].File
    $arguments = '/d /s /c ""' + $batch + '" --background'
    if ($key -eq 'Local') { $arguments += ' ' + $localPort }
    if ($key -eq 'Online' -and (Test-Path -LiteralPath $directAccessFile -PathType Leaf)) {
        $arguments += ' --lan'
    }
    if ($onlineProcessId) { $arguments += ' ' + $onlineProcessId }
    $logName = if ($key -eq 'Local' -and $localPort -ne 5173) { "Local-$localPort" } else { $key }
    Start-Process -FilePath $env:ComSpec -ArgumentList ($arguments + '"') -WorkingDirectory $project -PassThru `
        -WindowStyle Hidden -RedirectStandardOutput (Join-Path $logs ($logName + '.stdout.log')) `
        -RedirectStandardError (Join-Path $logs ($logName + '.stderr.log'))
}

function Open-DesktopClient([string] $key) {
    $mode = 'remote'
    if ($ServerUrl) {
        $url = $ServerUrl
    } elseif ($key -eq 'Local') {
        $mode = 'local'
        $url = "http://127.0.0.1:$localPort/"
    } elseif ($key -eq 'Online') {
        $mode = 'online'
        $null = Invoke-ServiceAction 'Start' 'Online'
        $url = 'http://127.0.0.1:' + (Get-TsodOnlinePort) + '/'
    } else {
        $all = Get-Services
        $url = $all.Tunnel.Url
        if (!$url -or !$all.Online.Url) { throw '联机服务器和公网隧道尚未就绪。' }
    }
    $address = $null
    if (![uri]::TryCreate($url, [UriKind]::Absolute, [ref] $address) -or
        $address.Scheme -notin @('http','https') -or $address.UserInfo) { throw '客户端地址无效。' }
    $executable = & (Join-Path $toolsFolder 'build-workspace-client.ps1')
    Start-Process -FilePath $executable -ArgumentList @("--workspace-mode=$mode", ('"--server=' + $address.AbsoluteUri + '"')) `
        -WorkingDirectory $project -WindowStyle Normal
}

function Invoke-ServiceAction([string] $command, [string] $key) {
    if ($key -eq 'FixedTunnel') { return Invoke-FixedTunnelAction $command }
    $name = $services[$key].Name
    if ($command -eq 'Open') {
        Open-DesktopClient $key
        return "正在打开${name}的桌面客户端。"
    }
    $projectHash = [Security.Cryptography.SHA256]::Create()
    try { $hash = [BitConverter]::ToString($projectHash.ComputeHash([Text.Encoding]::UTF8.GetBytes($project.ToUpperInvariant()))) }
    finally { $projectHash.Dispose() }
    $mutex = [Threading.Mutex]::new($false, 'Local\TSoD-Game-Launcher-' + $hash)
    try {
        try { $acquired = $mutex.WaitOne(5000) }
        catch [Threading.AbandonedMutexException] { $acquired = $true }
        if (!$acquired) { throw '已有另一个启动操作正在处理，请稍后重试。' }
        $all = Get-Services
        $current = $all[$key]
        if ($command -eq 'Stop') {
            if (!$current.ProcessId) { return "$name 未启动。" }
            $output = & "$env:SystemRoot\System32\taskkill.exe" /PID $current.ProcessId /T /F 2>&1
            if ($LASTEXITCODE -ne 0 -and (Get-Services)[$key].ProcessId) { throw ($output -join "`n") }
            if ($current.UrlFile) { Remove-Item -LiteralPath $current.UrlFile -ErrorAction SilentlyContinue }
            return "$name 已停止。"
        }
        if ($current.Status -eq 'Occupied') { throw "$name 的端口已被其他进程占用。" }
        if ($key -eq 'Tunnel') {
            if ($all.Online.Status -eq 'Occupied') { throw '联机端的端口已被其他进程占用，无法开启公网隧道。' }
            $onlineProcessId = $all.Online.ProcessId
            if (!$onlineProcessId) { $onlineProcessId = (Start-ServiceProcess 'Online').Id }
            if ($current.ProcessId) {
                if (!$all.Online.ProcessId) { return '已检测到公网隧道，正在启动联机端。' }
                return "$name 已在运行或启动中。"
            }
            $null = Start-ServiceProcess 'Tunnel' $onlineProcessId
            if ($all.Online.Status -ne 'Running') { return '正在启动联机端，就绪后自动连接公网隧道。' }
            return "正在启动$name。"
        }
        if ($current.ProcessId) { return "$name 已在运行或启动中。" }
        $null = Start-ServiceProcess $key
        return "正在启动$name。"
    } finally {
        if ($acquired) { $mutex.ReleaseMutex() }
        $mutex.Dispose()
    }
}

if ($Target -eq 'NativeLocal' -or $Target -eq 'NativeOnline') {
    $Target = if ($Target -eq 'NativeLocal') { 'Local' } else { 'Online' }
    if ($Action -eq 'Start') { $Action = 'Open' }
}
if ($Action -eq 'Status') { (Get-Services)[$Target] | ConvertTo-Json -Compress; return }
if ($Action -eq 'StatusAll') { Get-Services; return }
if ($Action -ne 'Window') { Invoke-ServiceAction $Action $Target; return }

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;

public static class LauncherWindow
{
    [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
    private static extern int SetCurrentProcessExplicitAppUserModelID(string appId);
    [DllImport("user32.dll")]
    private static extern bool SetWindowPos(IntPtr window, IntPtr after, int x, int y, int width, int height, uint flags);

    public static void UseTaskbarIdentity()
    {
        Marshal.ThrowExceptionForHR(SetCurrentProcessExplicitAppUserModelID("TSoD.ServiceConsole"));
    }

    public static void Reveal(IntPtr window)
    {
        const uint keepPositionAndSize = 0x0007; // SWP_NOSIZE | SWP_NOMOVE | SWP_NOZORDER
        const uint showWindow = 0x0040; // SWP_SHOWWINDOW
        SetWindowPos(window, IntPtr.Zero, 0, 0, 0, 0, keepPositionAndSize | showWindow);
    }
}
'@
[LauncherWindow]::UseTaskbarIdentity()
[Windows.Forms.Application]::EnableVisualStyles()

$form = [Windows.Forms.Form]::new()
$form.Text = '次元召唤 · 服务控制台'
$launcherIconPath = Join-Path $toolsFolder 'player-client\DimensionSummon.ico'
if (Test-Path -LiteralPath $launcherIconPath -PathType Leaf) {
    $form.Icon = [Drawing.Icon]::new($launcherIconPath)
}
$form.StartPosition = 'CenterScreen'
$form.ClientSize = [Drawing.Size]::new(650, 425)
$form.AutoScaleMode = 'Font'
$form.FormBorderStyle = 'FixedSingle'
$form.MaximizeBox = $false
$form.Font = [Drawing.Font]::new('Microsoft YaHei UI', 10)

function New-Control([string] $type, [string] $text, [int] $x, [int] $y, [int] $width, [int] $height) {
    $control = New-Object ('Windows.Forms.' + $type)
    $control.Text = $text
    $control.SetBounds($x, $y, $width, $height)
    $form.Controls.Add($control)
    return $control
}

$rows = @{}
$rowY = 12
foreach ($key in $services.Keys) {
    $null = New-Control Label $services[$key].Name 16 ($rowY + 8) 198 24
    $stateLabel = New-Control Label '检查中…' 215 ($rowY + 8) 123 24
    $start = New-Control Button '启动' 342 $rowY 82 34
    $stop = New-Control Button '停止' 432 $rowY 82 34
    $open = New-Control Button '打开客户端' 522 $rowY 112 34
    $start.Tag = $key
    $stop.Tag = $key
    $open.Tag = $key
    $rows[$key] = @{ State = $stateLabel; Start = $start; Stop = $stop; Open = $open }
    $rowY += 46
}
$null = New-Control Label '临时公网地址' 16 203 124 24
$playerCount = New-Control Label '公网在线 · —' 350 203 284 24
$playerCount.TextAlign = 'TopRight'
$publicAddress = New-Control TextBox '' 16 231 494 27
$publicAddress.ReadOnly = $true
$copy = New-Control Button '复制地址' 522 227 112 33
$copy.Enabled = $false
$null = New-Control Label '自定义联机地址' 16 271 170 24
$shareAddress = New-Control TextBox '' 16 298 494 27
$shareAddress.MaxLength = 512
if (Test-Path -LiteralPath $shareAddressFile -PathType Leaf) {
    $shareAddress.Text = ([string](Get-Content -LiteralPath $shareAddressFile -Raw)).Trim()
}
$saveAddress = New-Control Button '保存并复制' 522 294 112 33
$directAccess = New-Control CheckBox '允许外部直连（联机服务器重启后生效）' 16 335 494 27
$directAccess.Checked = Test-Path -LiteralPath $directAccessFile -PathType Leaf
$notice = New-Control Label '关闭面板后，后台服务会继续运行。' 16 385 500 33
$notice.AutoEllipsis = $true
$openLogs = New-Control Button '查看日志' 522 378 112 33

$statusLabels = @{ Running = '运行中'; Starting = '启动中'; Stopping = '停止中'; Occupied = '端口被占用'; Stopped = '已停止'; Unavailable = '不可用' }
$startTypeLabels = @{ Manual = '手动'; Automatic = '自动'; Disabled = '禁用' }
function Set-WindowStatuses($all) {
    foreach ($key in $services.Keys) {
        $status = $all[$key].Status
        $row = $rows[$key]
        $row.State.Text = $statusLabels[$status]
        if ($key -eq 'Online' -and $status -eq 'Running' -and $null -ne $all.Online.Players) {
            $row.State.Text += ' · 在线 ' + $all.Online.Players
        }
        $row.State.ForeColor = if ($status -eq 'Running') { [Drawing.Color]::ForestGreen }
            elseif ($status -eq 'Occupied') { [Drawing.Color]::Firebrick } else { [Drawing.Color]::DimGray }
        if ($key -eq 'FixedTunnel') {
            $startType = $all.FixedTunnel.StartType
            if ($startType -and $startTypeLabels.ContainsKey($startType)) { $row.State.Text += ' · ' + $startTypeLabels[$startType] }
            $row.Start.Enabled = $status -eq 'Stopped' -and $startType -in @('Manual', 'Automatic')
            $row.Stop.Enabled = $status -eq 'Running'
            $row.Open.Text = if ($startType -eq 'Manual') { '改为自动' } else { '改为手动' }
            $row.Open.Enabled = $startType -in @('Manual', 'Automatic', 'Disabled')
            continue
        }
        $row.Start.Enabled = if ($key -eq 'Tunnel') {
            $all.Online.Status -ne 'Occupied' -and ($status -eq 'Stopped' -or $all.Online.Status -eq 'Stopped')
        } else { $status -eq 'Stopped' }
        $row.Stop.Enabled = [bool] $all[$key].ProcessId
        $row.Open.Enabled = if ($key -eq 'Tunnel') { [bool] $all.Tunnel.Url -and $all.Online.Status -eq 'Running' }
            else { $status -in @('Stopped', 'Starting', 'Running') }
    }
    $url = if ($all.Online.Status -eq 'Running') { $all.Tunnel.Url } else { '' }
    $publicAddress.Text = if ($url) { $url }
        elseif (!$all.Tunnel.ProcessId) { '隧道尚未开启' }
        elseif ($all.Online.Status -eq 'Starting') { '正在等待联机端启动…' }
        elseif ($all.Online.Status -ne 'Running') { '联机端当前未就绪' }
        else { '正在获取公网地址…' }
    $copy.Enabled = [bool] $url
    $playerCount.Text = if ($url -and $null -ne $all.Tunnel.Players) { '公网在线 · ' + $all.Tunnel.Players + ' 人' }
        elseif ($url) { '公网在线 · 暂无数据' }
        else { '公网在线 · —' }
    $openLogs.Enabled = Test-Path -LiteralPath $logs
}

$statusPipeline = [PowerShell]::Create()
[void] $statusPipeline.AddCommand((Join-Path $toolsFolder 'game-launcher.ps1')).AddParameter('Action', 'StatusAll')
$refresh = @{ Pending = $null; Next = [datetime]::MinValue }
function Update-StatusPoll {
    if ($refresh.Pending) {
        if (!$refresh.Pending.IsCompleted) { return }
        try {
            $result = $statusPipeline.EndInvoke($refresh.Pending)
            if ($result.Count) { Set-WindowStatuses $result[0] }
            elseif ($statusPipeline.Streams.Error.Count) { throw $statusPipeline.Streams.Error[0] }
        } finally {
            $refresh.Pending = $null
            $statusPipeline.Streams.Error.Clear()
            $refresh.Next = [datetime]::UtcNow.AddSeconds(2)
        }
        return
    }
    if ([datetime]::UtcNow -ge $refresh.Next) { $refresh.Pending = $statusPipeline.BeginInvoke() }
}

$timer = [Windows.Forms.Timer]::new()
$timer.Interval = 100
$timer.Add_Tick({ try { Update-StatusPoll } catch { $notice.Text = $_.Exception.Message } })
foreach ($key in $services.Keys) {
    $rows[$key].Start.Enabled = $false
    $rows[$key].Stop.Enabled = $false
    $rows[$key].Open.Enabled = $false
    if ($key -eq 'FixedTunnel') { $rows[$key].Open.Text = '启动类型' }
    $rows[$key].Start.Add_Click({ param($sender, $eventArgs)
        try {
            $notice.Text = Invoke-ServiceAction 'Start' $sender.Tag
            $refresh.Next = [datetime]::MinValue
        }
        catch { $notice.Text = $_.Exception.Message }
    })
    $rows[$key].Stop.Add_Click({ param($sender, $eventArgs)
        try {
            $notice.Text = Invoke-ServiceAction 'Stop' $sender.Tag
            $refresh.Next = [datetime]::MinValue
        }
        catch { $notice.Text = $_.Exception.Message }
    })
    $rows[$key].Open.Add_Click({ param($sender, $eventArgs)
        try {
            $command = if ($sender.Tag -eq 'FixedTunnel') { 'ToggleStartup' } else { 'Open' }
            $notice.Text = Invoke-ServiceAction $command $sender.Tag
            $refresh.Next = [datetime]::MinValue
        }
        catch { $notice.Text = $_.Exception.Message }
    })
}
$copy.Add_Click({ [Windows.Forms.Clipboard]::SetText($publicAddress.Text); $notice.Text = '公网地址已复制。' })
$saveAddress.Add_Click({
    try {
        $text = $shareAddress.Text.Trim()
        if (!$text) {
            if (Test-Path -LiteralPath $shareAddressFile -PathType Leaf) { Remove-Item -LiteralPath $shareAddressFile }
            $notice.Text = '已清除自定义联机地址。'
            return
        }
        $uri = $null
        if (![uri]::TryCreate($text, [UriKind]::Absolute, [ref]$uri) -or $uri.Scheme -notin @('http','https') -or
            !$uri.Host -or $uri.UserInfo -or $uri.Query -or $uri.Fragment -or $uri.AbsolutePath -ne '/') {
            throw '请输入完整的 HTTP 或 HTTPS 联机地址，无需附加路径和账号信息。'
        }
        New-Item -Path $logs -ItemType Directory -Force | Out-Null
        [IO.File]::WriteAllText($shareAddressFile, $uri.AbsoluteUri)
        $shareAddress.Text = $uri.AbsoluteUri
        [Windows.Forms.Clipboard]::SetText($uri.AbsoluteUri)
        $notice.Text = '联机地址已保存并复制。'
    } catch { $notice.Text = $_.Exception.Message }
})
$directAccess.Add_CheckedChanged({
    $saved = Test-Path -LiteralPath $directAccessFile -PathType Leaf
    if ($directAccess.Checked -eq $saved) { return }
    try {
        if ($directAccess.Checked) {
            New-Item -Path $logs -ItemType Directory -Force | Out-Null
            [IO.File]::WriteAllText($directAccessFile, '1')
        } else {
            Remove-Item -LiteralPath $directAccessFile -ErrorAction Stop
        }
        $notice.Text = '直连设置已保存，下次启动联机端时生效。'
    } catch {
        $directAccess.Checked = $saved
        $notice.Text = '无法保存直连设置。' + $_.Exception.Message
    }
})
$openLogs.Add_Click({ Invoke-Item -LiteralPath $logs })
$form.Add_Shown({
    # WScript hides the PowerShell console and can also hide the first WinForms window.
    [LauncherWindow]::Reveal($form.Handle)
    $form.Activate()
    $timer.Start()
})
try { [Windows.Forms.Application]::Run($form) }
finally { $timer.Dispose(); $statusPipeline.Dispose(); $form.Dispose() }
