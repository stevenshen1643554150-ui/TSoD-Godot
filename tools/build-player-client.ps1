param(
    [string] $ServerUrl = '',
    [string] $AssetsDirectory,
    [string] $InnoCompiler,
    [string] $WebViewSdk,
    [string] $WebViewBootstrapper,
    [string] $Version,
    [string] $OutputDirectory,
    [switch] $ReportProgress,
    [switch] $SteamOnly
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$work = Join-Path $root '.launcher\player-client-build'
$output = if ($OutputDirectory) { $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutputDirectory) } else { Join-Path $root 'dist-player-client' }
$sources = Join-Path $PSScriptRoot 'player-client'
$icon = Join-Path $sources 'DimensionSummon.ico'
$defaultServerUrl = 'https://game.tsod.app/'
if (!$ServerUrl) { $ServerUrl = $defaultServerUrl }
if ($ReportProgress) { [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false) }
function Report-InstallerPhase([string] $Phase) {
    if ($ReportProgress) { Write-Output "TSOD_INSTALLER_PHASE $Phase" }
}
if (!$Version) {
    $Version = [TimeZoneInfo]::ConvertTimeBySystemTimeZoneId([DateTimeOffset]::UtcNow,'China Standard Time').ToString('yyyyMMddHHmmss',[Globalization.CultureInfo]::InvariantCulture)
}
if ($Version -notmatch '^[0-9]{14}$') { throw 'Expected a 14 digit TSOD version.' }
if (!$AssetsDirectory) {
    $releaseRoot = if ($env:TSOD_RELEASES_DIR) { $env:TSOD_RELEASES_DIR } else { Join-Path $root 'online-releases' }
    $activeFile = Join-Path $releaseRoot 'active.json'
    if (Test-Path -LiteralPath $activeFile) {
        $release = (Get-Content -LiteralPath $activeFile -Raw | ConvertFrom-Json).id
        if ($release -notmatch '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$') { throw 'Invalid active release ID.' }
        $AssetsDirectory = Join-Path $releaseRoot "$release\client\assets"
    } else { $AssetsDirectory = Join-Path $root 'dist-online\assets' }
}
if (!$InnoCompiler) { $InnoCompiler = Join-Path $work 'inno\ISCC.exe' }
if (!$WebViewSdk) { $WebViewSdk = Join-Path $work 'webview2' }
if (!$WebViewBootstrapper) { $WebViewBootstrapper = Join-Path $work 'webview2-bootstrapper.exe' }
if ($ServerUrl) {
    $uri = $null
    if (![uri]::TryCreate($ServerUrl, [UriKind]::Absolute, [ref]$uri) -or $uri.Scheme -notin @('http','https') -or $uri.UserInfo) {
        throw 'The default server address must be an HTTP or HTTPS URL without embedded credentials.'
    }
    $ServerUrl = $uri.AbsoluteUri
}

$compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$core = Join-Path $WebViewSdk 'lib\net462\Microsoft.Web.WebView2.Core.dll'
$winForms = Join-Path $WebViewSdk 'lib\net462\Microsoft.Web.WebView2.WinForms.dll'
$loader = Join-Path $WebViewSdk 'runtimes\win-x64\native\WebView2Loader.dll'
foreach ($file in @($compiler, $InnoCompiler, $WebViewBootstrapper, $core, $winForms, $loader, $icon)) {
    if (!(Test-Path -LiteralPath $file -PathType Leaf)) { throw "Build dependency not found: $file" }
}
Import-Module (Join-Path $PSHOME 'Modules\Microsoft.PowerShell.Security')
$signature = Get-AuthenticodeSignature -LiteralPath $WebViewBootstrapper
if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notmatch 'Microsoft Corporation') {
    throw 'WebView2 Runtime Bootstrapper must be signed by Microsoft.'
}

$assetPattern = '-[A-Za-z0-9_-]{8}\.(png|jpe?g|webp|avif|gif|svg|ico|mp3|wav|ogg|oga|opus|m4a|aac|flac|weba|woff2?|ttf|otf)$'
$assets = @(Get-ChildItem -LiteralPath $AssetsDirectory -File | Where-Object { $_.Name -match $assetPattern })
if (!$assets.Count) { throw "No versioned media in $AssetsDirectory" }
$stage = Join-Path $work ('stage-' + [guid]::NewGuid().ToString('N'))
$media = Join-Path $stage 'sealed-assets'
$stagedOutput = Join-Path $stage 'output'
New-Item -ItemType Directory -Path $media, $stagedOutput, $output -Force | Out-Null
try {
    Report-InstallerPhase 'sealing'
    $assetCipher = Join-Path $sources 'SealedAssets.cs'
    $keySource = Join-Path $stage 'AssetKeys.generated.cs'
    $manifest = Join-Path $stage 'asset-inputs.txt'
    $sealTool = Join-Path $stage 'seal-assets.exe'
    [IO.File]::WriteAllLines($manifest, [string[]]$assets.FullName, [Text.UTF8Encoding]::new($false))
    & $compiler /nologo /target:exe /platform:x64 /optimize+ /codepage:65001 "/out:$sealTool" $assetCipher (Join-Path $sources 'AssetSealBuilder.cs')
    if ($LASTEXITCODE -ne 0) { throw 'Asset sealing tool compilation failed.' }
    & $sealTool $manifest $media $keySource $Version
    if ($LASTEXITCODE -ne 0) { throw 'Asset sealing failed.' }
    foreach ($file in @($core, $winForms, $loader)) { Copy-Item -LiteralPath $file -Destination $stage }
    Copy-Item -LiteralPath $icon -Destination $stage
    Copy-Item -LiteralPath $WebViewBootstrapper -Destination (Join-Path $stage 'webview2-bootstrapper.exe')
    Copy-Item -LiteralPath (Join-Path $WebViewSdk 'LICENSE.txt') -Destination (Join-Path $stage 'WebView2-LICENSE.txt')
    Copy-Item -LiteralPath (Join-Path $WebViewSdk 'NOTICE.txt') -Destination (Join-Path $stage 'WebView2-NOTICE.txt')
    [IO.File]::WriteAllText((Join-Path $stage 'server.txt'), $ServerUrl)
    $exe = Join-Path $stage 'TSOD.exe'
    Report-InstallerPhase 'compiling'
    $compile = @('/nologo', '/target:winexe', '/platform:x64', '/optimize+', '/codepage:65001', "/out:$exe",
        "/win32icon:$icon", "/r:$core", "/r:$winForms", '/r:System.Drawing.dll', '/r:System.Windows.Forms.dll',
        (Join-Path $sources 'PlayerClient.cs'), $assetCipher, $keySource)
    $fileName = 'TSOD-Player-Setup-x64.exe'
    $built = Join-Path $stagedOutput $fileName
    if (!$SteamOnly) {
        & $compiler @compile
        if ($LASTEXITCODE -ne 0) { throw 'Player client compilation failed.' }
        $setup = Join-Path $stage 'PlayerSetup.iss'
        [IO.File]::WriteAllText($setup, [IO.File]::ReadAllText((Join-Path $sources 'PlayerSetup.iss')), [Text.UTF8Encoding]::new($true))
        Report-InstallerPhase 'packaging'
        $verbosity = if ($ReportProgress) { '/Q' } else { '/Qp' }
        & $InnoCompiler $verbosity "/DStageDir=$stage" "/DBuildOutput=$stagedOutput" "/DClientVersion=$Version" $setup
        if ($LASTEXITCODE -ne 0) { throw 'Player installer compilation failed.' }
    }
    # Keep the standalone installer on its existing web update channel.
    if ($SteamOnly) { Report-InstallerPhase 'packaging' }
    $client = Split-Path -Parent (Resolve-Path -LiteralPath $AssetsDirectory).Path
    $frontend = Join-Path $stage 'frontend'
    & node (Join-Path $sources 'steam-frontend.mjs') $client $frontend $manifest
    if ($LASTEXITCODE -ne 0) { throw 'Steam frontend staging failed.' }
    & $compiler @compile /define:STEAM_CLIENT
    if ($LASTEXITCODE -ne 0) { throw 'Steam client compilation failed.' }
    $steamFile = "TSOD-Steam-Windows-x64-$Version.zip"
    $steamBuilt = Join-Path $stagedOutput $steamFile
    Copy-Item -LiteralPath (Join-Path $sources 'steam-install.vdf') -Destination $stage
    $steamContents = @('TSOD.exe', 'DimensionSummon.ico', 'server.txt', 'sealed-assets', 'frontend',
        'Microsoft.Web.WebView2.Core.dll', 'Microsoft.Web.WebView2.WinForms.dll', 'WebView2Loader.dll',
        'WebView2-LICENSE.txt', 'WebView2-NOTICE.txt', 'webview2-bootstrapper.exe', 'steam-install.vdf')
    & tar.exe -a -cf $steamBuilt -C $stage @steamContents
    if ($LASTEXITCODE -ne 0) { throw 'Steam depot archive compilation failed.' }
    $steamDirectory = Join-Path $output 'steam'
    New-Item -ItemType Directory -Force -Path $steamDirectory | Out-Null
    $steamFinal = Join-Path $steamDirectory $steamFile
    if (Test-Path -LiteralPath $steamFinal) {
        [IO.File]::Replace($steamBuilt, $steamFinal, [System.Management.Automation.Language.NullString]::Value)
    } else {
        [IO.File]::Move($steamBuilt, $steamFinal)
    }
    if ($SteamOnly) {
        $result = [pscustomobject]@{ SteamDepot = $steamFinal; Version = $Version; SizeMiB = [math]::Round((Get-Item -LiteralPath $steamFinal).Length / 1MB, 1); EncryptedAssets = $assets.Count }
    } else {
        $final = Join-Path $output $fileName
        if (Test-Path -LiteralPath $final) {
            [IO.File]::Replace($built, $final, [System.Management.Automation.Language.NullString]::Value)
        } else {
            [IO.File]::Move($built, $final)
        }
        $installer = Get-Item -LiteralPath $final
        $result = [pscustomobject]@{ Installer = $installer.FullName; SteamDepot = $steamFinal; Version = $Version; SizeMiB = [math]::Round($installer.Length / 1MB, 1); EncryptedAssets = $assets.Count }
    }
} finally {
    $resolvedWork = (Resolve-Path -LiteralPath $work).Path
    $resolvedStage = (Resolve-Path -LiteralPath $stage).Path
    if ((Split-Path -Parent $resolvedStage) -eq $resolvedWork -and (Split-Path -Leaf $resolvedStage) -match '^stage-[a-f0-9]{32}$') {
        Remove-Item -LiteralPath $resolvedStage -Recurse -Force
    }
}
if ($ReportProgress) {
    Write-Output ''
    'TSOD_INSTALLER_RESULT ' + ($result | ConvertTo-Json -Compress)
}
else { $result }
