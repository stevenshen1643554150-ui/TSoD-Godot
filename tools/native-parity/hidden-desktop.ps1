param([string]$Game, [string]$Arguments)
$ErrorActionPreference = 'Stop'
Add-Type @"
using System;
using System.Runtime.InteropServices;
using System.Text;
using System.ComponentModel;
public static class IsolatedPreview {
 [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)]
 public struct Startup { public int size; public string reserved, desktop, title; public int x,y, xSize,ySize, xChars,yChars, fill, flags; public short show, reserved2; public IntPtr bytes, input, output, error; }
 [StructLayout(LayoutKind.Sequential)]
 public struct ProcessInfo { public IntPtr process, thread; public int id, threadId; }
 [DllImport("user32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
 static extern IntPtr CreateDesktop(string name, string device, IntPtr mode, int flags, uint access, IntPtr security);
 [DllImport("user32.dll")] static extern bool CloseDesktop(IntPtr desktop);
 [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
 static extern bool CreateProcess(string app, StringBuilder cmd, IntPtr pa, IntPtr ta, bool inherit, uint flags, IntPtr env, string cwd, ref Startup startup, out ProcessInfo process);
 [DllImport("kernel32.dll")] static extern uint WaitForSingleObject(IntPtr handle, uint timeout);
 [DllImport("kernel32.dll")] static extern bool TerminateProcess(IntPtr handle, uint code);
 [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
 [DllImport("kernel32.dll")] static extern bool GetExitCodeProcess(IntPtr handle, out uint exit);
 public static uint Run(string app, string args) {
   var name = "TSOD_Preview_" + Guid.NewGuid().ToString("N");
   var desktop = CreateDesktop(name, null, IntPtr.Zero, 0, 0x01ff, IntPtr.Zero);
   if (desktop == IntPtr.Zero) throw new Win32Exception();
   try {
     Startup startup = new Startup(); startup.size = Marshal.SizeOf(typeof(Startup)); startup.desktop = "WinSta0\\" + name;
     ProcessInfo process;
     if (!CreateProcess(app, new StringBuilder("\"" + app + "\" " + args), IntPtr.Zero, IntPtr.Zero, false,
       0x08000000, IntPtr.Zero, null, ref startup, out process)) throw new Win32Exception();
     try {
       if (WaitForSingleObject(process.process, 45000) == 258) { TerminateProcess(process.process, 1); throw new TimeoutException(); }
       uint code; GetExitCodeProcess(process.process, out code); return code;
     } finally { CloseHandle(process.thread); CloseHandle(process.process); }
   } finally { CloseDesktop(desktop); }
 }
}
"@
if (Test-Path -LiteralPath $Arguments -PathType Leaf -ErrorAction SilentlyContinue) { $Arguments=Get-Content -LiteralPath $Arguments -Raw }
exit [IsolatedPreview]::Run($Game, $Arguments)
