param([switch]$PlanOnly, [switch]$Apply)

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$releaseRoot = Join-Path $root 'online-releases'
$launcherRoot = Join-Path $root '.launcher'
$dependenciesRoot = Join-Path $root 'node_modules'
$cacheRoot = Join-Path $root 'node_modules\.cache'
$settledBefore = (Get-Date).AddMinutes(-10)
$releasePattern = '^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$'

function Get-ProtectedReleases {
    foreach ($name in 'active.json','pending.json') {
        $file = Join-Path $releaseRoot $name
        if (!(Test-Path -LiteralPath $file -PathType Leaf)) { continue }
        $state = Get-Content -LiteralPath $file -Raw | ConvertFrom-Json
        if ($state.id -notmatch $releasePattern) { throw "无法读取 $name，清理已停止。" }
        $state.id
        if ($state.previous) { $state.previous }
        if ($state.replacement.building) { $state.replacement.building }
        if ($state.replacement.id) { $state.replacement.id }
    }
}

function Get-GeneratedSize($item) {
    if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { return }
    if (!$item.PSIsContainer) { return $item.Length }
    $bytes = 0L
    foreach ($child in Get-ChildItem -LiteralPath $item.FullName -Force) {
        $size = Get-GeneratedSize $child
        if ($null -eq $size) { return }
        $bytes += $size
    }
    return $bytes
}

function Get-AllowedParent([string]$path) {
    if (!(Test-Path -LiteralPath $path -PathType Container)) { return }
    $absolute = (Resolve-Path -LiteralPath $path).Path
    $cursor = Get-Item -LiteralPath $absolute -Force
    while ($cursor -and $cursor.FullName -ne $root) {
        if ($cursor.Attributes -band [IO.FileAttributes]::ReparsePoint) { return }
        $cursor = $cursor.Parent
    }
    if ($cursor) { return $absolute }
}

function Get-Candidate($item, [string]$parent, [string]$group, $processPaths) {
    if ($item.LastWriteTime -ge $settledBefore) { return }
    if ($processPaths.Where({ $_.IndexOf($item.FullName, [StringComparison]::OrdinalIgnoreCase) -ge 0 }, 'First').Count) { return }
    $size = Get-GeneratedSize $item
    if ($null -ne $size) {
        [pscustomobject]@{ Path=$item.FullName; Parent=$parent; Group=$group; Bytes=$size }
    }
}

try {
    $processPaths = @(Get-CimInstance Win32_Process | ForEach-Object {
        if ($_.CommandLine) { $_.CommandLine.Replace('/','\') }
    })
} catch {
    throw '无法检查哪些目录正在使用。请在 Windows 本机运行清理工具后重试。'
}

$protected = @(Get-ProtectedReleases)
$candidates = @(
    $parent = Get-AllowedParent $releaseRoot
    if ($parent -and (Test-Path -LiteralPath (Join-Path $parent 'active.json'))) {
        foreach ($item in Get-ChildItem -LiteralPath $parent -Directory -Force) {
            if ($item.Name -match $releasePattern -and $protected -notcontains $item.Name) {
                Get-Candidate $item $parent '旧联机发布' $processPaths
            }
        }
    }
    $parent = Get-AllowedParent $cacheRoot
    if ($parent) {
        foreach ($item in Get-ChildItem -LiteralPath $parent -Force) {
            if ($item.Name -ne 'wrangler') { Get-Candidate $item $parent '依赖目录下的缓存' $processPaths }
        }
    }
    $parent = Get-AllowedParent $dependenciesRoot
    if ($parent) {
        foreach ($name in '.browser-qa','.skin-review') {
            $item = Get-Item -LiteralPath (Join-Path $parent $name) -Force -ErrorAction SilentlyContinue
            if ($item -and $item.PSIsContainer) { Get-Candidate $item $parent '浏览器测试目录' $processPaths }
        }
    }
    $parent = Get-AllowedParent $launcherRoot
    if ($parent) {
        foreach ($item in Get-ChildItem -LiteralPath $parent -Directory -Force) {
            if ($item.Name -match '-(?:qa|browser|preview|fixture|browser-.+|capture-.+)$') {
                Get-Candidate $item $parent '启动器测试目录' $processPaths
            }
        }
    }
)

if (!$candidates.Count) { Write-Host '没有可清理的旧发布或测试缓存。'; exit 0 }
$candidates | Group-Object Group | ForEach-Object {
    '{0}  ·  {1} 项  ·  {2:N2} GiB' -f $_.Name, $_.Count, (($_.Group | Measure-Object Bytes -Sum).Sum / 1GB)
}
Write-Host '当前版、上一版、待发布版、玩家存档和本地备份会保留。近十分钟更新的目录也会跳过。'
if ($PlanOnly) { exit 0 }
if (!$Apply -and (Read-Host '确认清理以上内容？输入 Y 后按回车') -ne 'Y') { exit 0 }

$freed = 0L
$removed = 0
$skipped = 0
foreach ($candidate in $candidates) {
    if (!(Test-Path -LiteralPath $candidate.Path)) { continue }
    $item = Get-Item -LiteralPath $candidate.Path -Force
    $resolved = (Resolve-Path -LiteralPath $item.FullName).Path
    if ((Get-AllowedParent $candidate.Parent) -ne $candidate.Parent -or
        [IO.Path]::GetDirectoryName($resolved) -ne $candidate.Parent) {
        throw "发现工作区之外的路径，清理已停止：$resolved"
    }
    if (($candidate.Group -eq '旧联机发布' -and (@(Get-ProtectedReleases) -contains $item.Name -or
        !(Test-Path -LiteralPath (Join-Path $releaseRoot 'active.json')))) -or
        $item.LastWriteTime -ge $settledBefore -or $null -eq (Get-GeneratedSize $item)) { $skipped++; continue }
    try { Remove-Item -LiteralPath $resolved -Recurse -Force -ErrorAction Stop }
    catch { $skipped++; Write-Warning ('有文件仍占用，跳过：' + $item.Name); continue }
    $removed++
    $freed += $candidate.Bytes
}
Write-Host ('清理完成。删除 {0} 项，释放约 {1:N2} GiB，跳过 {2} 项。' -f $removed, ($freed / 1GB), $skipped)
