param([switch] $Attach)

$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;

public static class OnlineWindowJob
{
    [StructLayout(LayoutKind.Sequential)]
    private struct BasicLimits
    {
        public long ProcessTime, JobTime;
        public uint Flags;
        public UIntPtr MinWorkingSet, MaxWorkingSet;
        public uint ActiveProcesses;
        public UIntPtr Affinity;
        public uint Priority, SchedulingClass;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct ExtendedLimits
    {
        public BasicLimits Basic;
        public ulong ReadCount, WriteCount, OtherCount, ReadBytes, WriteBytes, OtherBytes;
        public UIntPtr ProcessMemory, JobMemory, PeakProcessMemory, PeakJobMemory;
    }

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern SafeFileHandle CreateJobObject(IntPtr attributes, string name);
    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool AssignProcessToJobObject(SafeFileHandle job, IntPtr process);
    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool SetInformationJobObject(SafeFileHandle job, int infoClass, ref ExtendedLimits info, int size);

    public static SafeFileHandle Create(Process supervisor, Process existingChild)
    {
        var job = CreateJobObject(IntPtr.Zero, "Local\\TSoD-Online-" + supervisor.Id);
        int error = Marshal.GetLastWin32Error();
        if (job.IsInvalid) throw new Win32Exception(error);
        if (error == 183) {
            job.Dispose();
            return null;
        }
        try {
            Assign(job, supervisor);
            if (existingChild != null) Assign(job, existingChild);
            var limits = new ExtendedLimits();
            limits.Basic.Flags = 0x2000; // JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
            if (!SetInformationJobObject(job, 9, ref limits, Marshal.SizeOf(typeof(ExtendedLimits))))
                throw new Win32Exception(Marshal.GetLastWin32Error());
            return job;
        } catch {
            job.Dispose();
            throw;
        }
    }

    private static void Assign(SafeFileHandle job, Process process)
    {
        if (!AssignProcessToJobObject(job, process.Handle)) throw new Win32Exception(Marshal.GetLastWin32Error());
    }
}
'@

. (Join-Path $PSScriptRoot 'online-port.ps1')
$onlinePort = Get-TsodOnlinePort
$nodeExe = (Get-Command node.exe -ErrorAction Stop).Source
$supervisor = $null
$job = $null
try {
    if ($Attach) {
        $expectedService = [regex]::Escape((Join-Path $PSScriptRoot 'online-server.mjs'))
        $serviceArgument = '(?:^|[\s"])' + $expectedService + '(?:"|\s|$)'
        $listener = @(Get-NetTCPConnection -LocalPort $onlinePort -State Listen -ErrorAction SilentlyContinue |
            ForEach-Object { Get-CimInstance Win32_Process -Filter "ProcessId=$($_.OwningProcess)" } |
            Where-Object { $_.Name -eq 'node.exe' -and $_.CommandLine -match $serviceArgument } |
            Sort-Object ProcessId -Unique)
        if ($listener.Count -ne 1) { throw 'Could not identify the running online service for this installation.' }
        $service = $listener[0]
        $parent = Get-CimInstance Win32_Process -Filter "ProcessId=$($service.ParentProcessId)"
        if ($parent.Name -ne 'node.exe' -or $parent.CommandLine -notmatch 'tools[/\\]run-online\.mjs(?:"|\s|$)') {
            throw 'The existing service is not running under the online launcher.'
        }
        $supervisor = Get-Process -Id $parent.ProcessId
        $job = [OnlineWindowJob]::Create($supervisor, (Get-Process -Id $service.ProcessId))
        if ($null -eq $job) {
            Write-Host 'The online service is already managed. Close its original window to stop it.'
            return
        }
    } else {
        $startInfo = [System.Diagnostics.ProcessStartInfo]::new($nodeExe, 'tools/run-online.mjs --window-owned')
        $startInfo.WorkingDirectory = Split-Path -Parent $PSScriptRoot
        $startInfo.UseShellExecute = $false
        $startInfo.RedirectStandardInput = $true
        $supervisor = [System.Diagnostics.Process]::Start($startInfo)
        try {
            $job = [OnlineWindowJob]::Create($supervisor, $null)
            $supervisor.StandardInput.WriteLine('start')
        } finally {
            $supervisor.StandardInput.Close()
        }

        # Open the desktop client outside the service's job.
        $listenAddress = if ($env:TSOD_BIND -in @('0.0.0.0', '::')) {
            if ($env:TSOD_BIND -eq '::') { '::1' } else { '127.0.0.1' }
        } elseif ($env:TSOD_BIND) { $env:TSOD_BIND } else { '127.0.0.1' }
        while (!$supervisor.HasExited) {
            $probe = New-Object System.Net.Sockets.TcpClient
            try {
                $probe.Connect($listenAddress, $onlinePort)
                & $nodeExe tools/check-online-port.mjs --open-existing
                if ($LASTEXITCODE -eq 2) { break }
            } catch [System.Net.Sockets.SocketException] {
                Start-Sleep -Milliseconds 200
            } finally {
                $probe.Dispose()
            }
        }
    }

    Write-Host 'Close this window to stop the online service.'
    while (!$supervisor.WaitForExit(250)) { }
    exit $supervisor.ExitCode
} finally {
    if ($job) { $job.Dispose() }
    if ($supervisor) { $supervisor.Dispose() }
}
