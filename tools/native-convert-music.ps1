param([Parameter(Mandatory = $true)][string]$Manifest)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
$null = [Windows.Media.MediaProperties.MediaEncodingProfile, Windows.Media.MediaProperties, ContentType = WindowsRuntime]
$null = [Windows.Media.Transcoding.MediaTranscoder, Windows.Media.Transcoding, ContentType = WindowsRuntime]
$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetParameters().Length -eq 1
}
$operation = $asTask | Where-Object {
    $_.GetGenericArguments().Length -eq 1 -and $_.GetParameters()[0].ParameterType.Name -like 'IAsyncOperation*'
}
$withProgress = $asTask | Where-Object { $_.GetParameters()[0].ParameterType.Name -like 'IAsyncActionWithProgress*' }

function Wait-Operation($AsyncOperation, [type]$ResultType) {
    $task = $operation.MakeGenericMethod($ResultType).Invoke($null, @($AsyncOperation))
    $task.GetAwaiter().GetResult()
}

$profile = [Windows.Media.MediaProperties.MediaEncodingProfile]::CreateMp3(
    [Windows.Media.MediaProperties.AudioEncodingQuality]::Medium)
$transcoder = New-Object Windows.Media.Transcoding.MediaTranscoder
foreach ($job in (Get-Content -LiteralPath $Manifest -Encoding UTF8 -Raw | ConvertFrom-Json)) {
    $temporary = $job.output + '.tmp.mp3'
    try {
        [System.IO.File]::WriteAllBytes($temporary, [byte[]]@())
        $source = Wait-Operation ([Windows.Storage.StorageFile]::GetFileFromPathAsync($job.source)) ([Windows.Storage.StorageFile])
        $target = Wait-Operation ([Windows.Storage.StorageFile]::GetFileFromPathAsync($temporary)) ([Windows.Storage.StorageFile])
        $prepared = Wait-Operation ($transcoder.PrepareFileTranscodeAsync($source, $target, $profile)) ([Windows.Media.Transcoding.PrepareTranscodeResult])
        if (-not $prepared.CanTranscode) {
            throw ('Cannot transcode ' + $job.source + ': ' + $prepared.FailureReason)
        }
        $task = $withProgress.MakeGenericMethod([double]).Invoke($null, @($prepared.TranscodeAsync()))
        $null = $task.GetAwaiter().GetResult()
        if ((Get-Item -LiteralPath $temporary).Length -lt 1024) { throw 'Empty native music conversion.' }
        if ([System.IO.File]::Exists($job.output)) {
            [System.IO.File]::Replace($temporary, $job.output, $null)
        } else {
            [System.IO.File]::Move($temporary, $job.output)
        }
    } finally {
        if ([System.IO.File]::Exists($temporary)) { [System.IO.File]::Delete($temporary) }
    }
}
