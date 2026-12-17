param([int] $OnlineProcessId = 0)

. (Join-Path $PSScriptRoot 'online-port.ps1')
$port = Get-TsodOnlinePort
$origin = 'http://127.0.0.1:' + $port
$root = Split-Path -Parent $PSScriptRoot
$exe = (Get-Command cloudflared.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1).Source
if (!$exe) {
    $exe = @('cloudflared.exe', 'cloudflared-windows-amd64.exe') | ForEach-Object { Join-Path $root $_ } |
        Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1
}
if (!$exe) {
    # Explorer can retain an older PATH after the MSI updates the registered PATH.
    $exe = @('Machine', 'User') | ForEach-Object { [Environment]::GetEnvironmentVariable('Path', $_) -split ';' } |
        ForEach-Object {
            $directory = [Environment]::ExpandEnvironmentVariables($_.Trim().Trim('"'))
            if ($directory -and [IO.Path]::IsPathRooted($directory)) { [IO.Path]::Combine($directory, 'cloudflared.exe') }
        } | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1
}
if (!$exe) { Write-Warning 'Install cloudflared or place cloudflared.exe in the game folder.'; return }
$startupTimer = [Diagnostics.Stopwatch]::StartNew()
$game = $null
while (!$game) {
    try { $game = Invoke-RestMethod -Uri ($origin + '/api/version') -TimeoutSec 3 -ErrorAction Stop }
    catch { $game = $null }
    if ($game) { break }
    if (!$OnlineProcessId) { Write-Warning 'Start the online game server first.'; return }
    if (!(Get-Process -Id $OnlineProcessId -ErrorAction SilentlyContinue)) { throw 'The online server stopped before it was ready. Check the online server logs.' }
    if ($startupTimer.Elapsed.TotalMinutes -ge 5) { throw 'The online server has not become ready after five minutes. Check the online server logs.' }
    Start-Sleep -Milliseconds 500
}
if ($game.game -ne 'dimension-summon') { Write-Warning 'The origin port is not serving the game.'; return }
Write-Host 'Share the https://...trycloudflare.com address when the tunnel is ready.'
$stateDirectory = Join-Path $root '.launcher'
New-Item -Path $stateDirectory -ItemType Directory -Force | Out-Null
$stateFile = Join-Path $stateDirectory ('Tunnel-' + $PID + '.url')
if (Test-Path -LiteralPath $stateFile) { Remove-Item -LiteralPath $stateFile }
$publicUrl = ''
try {
    & $exe tunnel --url $origin 2>&1 | ForEach-Object {
        $line = $_.ToString()
        Write-Host $line
        if ($line -match 'https://[a-z0-9-]+\.trycloudflare\.com\b') { $publicUrl = $Matches[0] }
        if ($publicUrl -and $line -match 'Registered tunnel connection') {
            [IO.File]::WriteAllText($stateFile, $publicUrl)
        }
    }
} finally {
    if (Test-Path -LiteralPath $stateFile) { Remove-Item -LiteralPath $stateFile }
}

