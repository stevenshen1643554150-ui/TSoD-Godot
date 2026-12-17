$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$source = Join-Path $PSScriptRoot 'player-client'
$cache = Join-Path $root '.launcher\desktop-client'
$sdk = Join-Path $root '.launcher\player-client-build\webview2'
$references = @(
    'lib\net462\Microsoft.Web.WebView2.Core.dll'
    'lib\net462\Microsoft.Web.WebView2.WinForms.dll'
    'runtimes\win-x64\native\WebView2Loader.dll'
)

$mutex = [Threading.Mutex]::new($false, 'Local\TSoD-WorkspaceClient-Build')
try {
    try { $acquired = $mutex.WaitOne(120000) }
    catch [Threading.AbandonedMutexException] { $acquired = $true }
    if (!$acquired) { throw '桌面客户端仍在构建，请稍后重试。' }
    if (@($references | Where-Object { !(Test-Path -LiteralPath (Join-Path $sdk $_) -PathType Leaf) }).Count) {
        New-Item -ItemType Directory -Force -Path $cache | Out-Null
        $sdk = Join-Path $cache 'webview2-1.0.3856.49'
        if (@($references | Where-Object { !(Test-Path -LiteralPath (Join-Path $sdk $_) -PathType Leaf) }).Count) {
            $package = Join-Path $cache ('webview2-' + [guid]::NewGuid().ToString('N') + '.zip')
            try {
                Invoke-WebRequest -UseBasicParsing -TimeoutSec 55 -OutFile $package `
                    -Uri 'https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.3856.49/microsoft.web.webview2.1.0.3856.49.nupkg'
                if ((Get-FileHash -LiteralPath $package -Algorithm SHA256).Hash -ne 'BC0F76EB911B569838DC4AA8F8D325269B966BEDB592863D26211AEF3A099F1A') {
                    throw '下载的 WebView2 SDK 校验失败。'
                }
                Expand-Archive -LiteralPath $package -DestinationPath $sdk -Force
            } finally {
                if (Test-Path -LiteralPath $package) { Remove-Item -LiteralPath $package }
            }
        }
    }

    $files = @('PlayerClient.cs', 'WorkspaceClient.cs', 'DimensionSummon.ico') | ForEach-Object { Join-Path $source $_ }
    $libraries = $references | ForEach-Object { Join-Path $sdk $_ }
    # Windows PowerShell 5.1 does not bind piped path strings to Get-FileHash.
    $identity = (Get-FileHash -LiteralPath ($files + $libraries + @($PSCommandPath)) -Algorithm SHA256).Hash -join ''
    $hash = [Security.Cryptography.SHA256]::Create()
    try { $version = [BitConverter]::ToString($hash.ComputeHash([Text.Encoding]::ASCII.GetBytes($identity))).Replace('-', '').Substring(0, 20) }
    finally { $hash.Dispose() }
    $directory = Join-Path $cache $version
    $executable = Join-Path $directory 'TSOD-Workspace.exe'
    $fileNames = $libraries | ForEach-Object { Split-Path -Leaf $_ }
    if ((Test-Path -LiteralPath $executable -PathType Leaf) -and
        @($fileNames | Where-Object { !(Test-Path -LiteralPath (Join-Path $directory $_) -PathType Leaf) }).Count -eq 0) {
        return $executable
    }
    New-Item -ItemType Directory -Force -Path $directory | Out-Null
    foreach ($library in $libraries) { Copy-Item -LiteralPath $library -Destination $directory -Force }
    $compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
    $result = & $compiler /nologo /target:winexe /platform:x64 /optimize+ /codepage:65001 /define:WORKSPACE_CLIENT `
        /main:DimensionSummon.WorkspaceClient "/out:$executable" "/win32icon:$($files[2])" `
        "/r:$($libraries[0])" "/r:$($libraries[1])" /r:System.Drawing.dll /r:System.Windows.Forms.dll /r:System.Net.Http.dll $files[0] $files[1] 2>&1
    if ($LASTEXITCODE -ne 0) { throw ("桌面客户端编译失败。`n" + ($result -join "`n")) }
    $executable
} finally {
    if ($acquired) { $mutex.ReleaseMutex() }
    $mutex.Dispose()
}
