# For leftovers.mjs, on Windows.
#
#   leftovers.ps1                      every program, a line each: number, the one that started it, when it started, bytes, work,
#                                      name, folder, command line, then the MARKS below that its environment has, or "?" where that
#                                      can't be read
#   leftovers.ps1 -End 12@17000,13@..  ends each of these that is still the one that started then
#
# Windows says nothing of a program's environment or folder, so they're read from its own memory, as process-table.ps1 in the hq
# skill reads the folder. An environment holds passwords, so nothing but these few names ever leaves the function that reads it.
param([string]$End = '')
$ErrorActionPreference = 'SilentlyContinue'
$epoch = 621355968000000000
if ($End) {
  foreach ($one in $End.Split(',')) {
    $id, $at = $one.Split('@')
    $p = [Diagnostics.Process]::GetProcessById([int]$id)
    if (-not $p) { continue }
    # From here on Windows keeps the number for this one, so it can't become another program's between the look and the end.
    $null = $p.Handle
    $began = [Math]::Floor(($p.StartTime.ToUniversalTime().Ticks - $epoch) / 10000)
    if ($p.StartTime -and [Math]::Abs($began - [long]$at) -le 1) { $p.Kill() }
  }
  exit 0
}
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public static class TcProgram {
  [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(int access, bool inherit, int pid);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
  [DllImport("kernel32.dll")] static extern bool IsWow64Process(IntPtr handle, out bool wow);
  [DllImport("kernel32.dll")] static extern bool ReadProcessMemory(IntPtr handle, IntPtr at, byte[] buffer, IntPtr size, out IntPtr read);
  [DllImport("ntdll.dll")] static extern int NtQueryInformationProcess(IntPtr handle, int infoClass, IntPtr[] info, int size, out int returned);
  static readonly HashSet<string> Marks = new HashSet<string> {
    "CLAUDECODE", "CLAUDE_PID", "CLAUDE_CODE_SESSION_ID", "OPENCODE", "HC_TERMINAL_ID", "HC_SESSION", "HERDR_APP_HOME",
    "CLAUDE_CONFIG_DIR"
  };
  static byte[] Read(IntPtr handle, long at, long size) {
    if (size <= 0 || size > 1 << 22) return null;
    var buffer = new byte[size];
    IntPtr read;
    return ReadProcessMemory(handle, new IntPtr(at), buffer, new IntPtr(size), out read) && read.ToInt64() == size ? buffer : null;
  }
  // Offsets are for 64-bit programs: PEB.ProcessParameters at 0x20, and in it CurrentDirectory.DosPath at 0x38, Environment at
  // 0x80 and EnvironmentSize at 0x3F0. Returns the folder and then the marks, or null.
  public static string Of(int pid) {
    IntPtr handle = OpenProcess(0x0410, false, pid); // PROCESS_QUERY_INFORMATION | PROCESS_VM_READ
    if (handle == IntPtr.Zero) return null;
    try {
      bool wow;
      if (IntPtr.Size != 8 || (IsWow64Process(handle, out wow) && wow)) return null;
      var info = new IntPtr[6];
      int returned;
      if (NtQueryInformationProcess(handle, 0, info, IntPtr.Size * 6, out returned) != 0) return null;
      var pointer = Read(handle, info[1].ToInt64() + 0x20, 8);
      if (pointer == null) return null;
      var from = BitConverter.ToInt64(pointer, 0);
      var folder = Read(handle, from + 0x38, 16);
      var place = Read(handle, from + 0x80, 8);
      var size = Read(handle, from + 0x3F0, 8);
      if (folder == null || place == null || size == null) return null;
      var path = Read(handle, BitConverter.ToInt64(folder, 8), BitConverter.ToUInt16(folder, 0));
      var all = Read(handle, BitConverter.ToInt64(place, 0), BitConverter.ToInt64(size, 0));
      if (all == null) return null;
      var said = new StringBuilder(path == null ? "" : Encoding.Unicode.GetString(path));
      foreach (var one in Encoding.Unicode.GetString(all).Split('\0')) {
        var cut = one.IndexOf('=');
        if (cut > 0 && Marks.Contains(one.Substring(0, cut))) said.Append('\t').Append(one.Replace('\t', ' '));
      }
      return said.ToString();
    } finally { CloseHandle(handle); }
  }
}
'@
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$lines = foreach ($p in Get-CimInstance Win32_Process -Property ProcessId, ParentProcessId, CreationDate, WorkingSetSize, PrivatePageCount, KernelModeTime, UserModeTime, ReadTransferCount, WriteTransferCount, OtherTransferCount, Name, CommandLine) {
  $at = if ($p.CreationDate) { [Math]::Floor(($p.CreationDate.ToUniversalTime().Ticks - $epoch) / 10000) } else { 0 }
  $said = [TcProgram]::Of([int]$p.ProcessId)
  $folder, $marks = if ($null -eq $said) { '', '?' } else { $said.Split("`t") }
  $command = "$($p.CommandLine)" -replace '[\t\r\n]', ' '
  # Its time on the processor and all it read, wrote and sent, in one sum: what matters is only whether it grew.
  $work = $p.KernelModeTime + $p.UserModeTime + $p.ReadTransferCount + $p.WriteTransferCount + $p.OtherTransferCount
  (@($p.ProcessId, $p.ParentProcessId, $at, [Math]::Min($p.WorkingSetSize, $p.PrivatePageCount), $work, $p.Name, $folder, $command) + @($marks | Where-Object { $_ })) -join "`t"
}
[Console]::Out.Write($lines -join "`n")
