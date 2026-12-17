function Get-TsodOnlinePort {
    if ($env:PORT) { return [int]$env:PORT }
    $projectRoot = Split-Path -Parent $PSScriptRoot
    $releaseRoot = if ($env:TSOD_RELEASES_DIR) { [IO.Path]::Combine($projectRoot, $env:TSOD_RELEASES_DIR) }
        else { Join-Path $projectRoot 'online-releases' }
    $settings = Join-Path $releaseRoot 'server-port.json'
    if (Test-Path -LiteralPath $settings -PathType Leaf) {
        $port = (Get-Content -LiteralPath $settings -Raw | ConvertFrom-Json).port
        if ($port -is [ValueType] -and $port -ge 1 -and $port -le 65535 -and $port -eq [int]$port) { return [int]$port }
    }
    return 5180
}
