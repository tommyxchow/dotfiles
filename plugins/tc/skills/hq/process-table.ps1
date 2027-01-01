# For process-table.sh --full on Windows: prints every process as
# "<pid>\t<parent pid>\t<age in seconds>\t<name>\t<working folder>\t<command line>\t<start ticks>".
# Win32_Process has no working folder, so it is read from each process's own
# memory, the way Task Manager's tools do: the PEB points to the process
# parameters, which hold the current directory. A process this user can't open,
# or a 32-bit one, gets an empty folder. Windows keeps a dead parent's pid as
# the parent pid and may hand it to a newer process. Only a parent newer than its child prints as 0.
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class HqProcessFolder {
  [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(int access, bool inherit, int pid);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
  [DllImport("kernel32.dll")] static extern bool IsWow64Process(IntPtr handle, out bool wow);
  [DllImport("kernel32.dll")] static extern bool ReadProcessMemory(IntPtr handle, IntPtr at, byte[] buffer, IntPtr size, out IntPtr read);
  [DllImport("ntdll.dll")] static extern int NtQueryInformationProcess(IntPtr handle, int infoClass, IntPtr[] info, int size, out int returned);
  static byte[] Read(IntPtr handle, long at, int size) {
    var buffer = new byte[size];
    IntPtr read;
    return ReadProcessMemory(handle, new IntPtr(at), buffer, new IntPtr(size), out read) && read.ToInt64() == size ? buffer : null;
  }
  // Offsets are for 64-bit processes: PEB.ProcessParameters at 0x20, and
  // RTL_USER_PROCESS_PARAMETERS.CurrentDirectory.DosPath at 0x38.
  public static string Of(int pid) {
    // PROCESS_QUERY_INFORMATION | PROCESS_VM_READ
    IntPtr handle = OpenProcess(0x0410, false, pid);
    if (handle == IntPtr.Zero) return "";
    try {
      bool wow;
      if (IntPtr.Size != 8 || (IsWow64Process(handle, out wow) && wow)) return "";
      var info = new IntPtr[6];
      int returned;
      if (NtQueryInformationProcess(handle, 0, info, IntPtr.Size * 6, out returned) != 0) return "";
      var parameters = Read(handle, info[1].ToInt64() + 0x20, 8);
      if (parameters == null) return "";
      var folder = Read(handle, BitConverter.ToInt64(parameters, 0) + 0x38, 16);
      if (folder == null) return "";
      int length = BitConverter.ToUInt16(folder, 0);
      var text = Read(handle, BitConverter.ToInt64(folder, 8), length);
      return text == null ? "" : System.Text.Encoding.Unicode.GetString(text);
    } finally { CloseHandle(handle); }
  }
}
'@
$now = Get-Date
$all = @(Get-CimInstance Win32_Process -ErrorAction Stop)
$started = @{}
foreach ($p in $all) { $started[[int]$p.ProcessId] = $p.CreationDate }
$lines = foreach ($p in $all) {
  $id = [int]$p.ProcessId
  $parent = [int]$p.ParentProcessId
  if (!$started.ContainsKey($parent) -or ($p.CreationDate -and $started[$parent] -gt $p.CreationDate)) { $parent = 0 }
  $age = if ($p.CreationDate) { [int]($now - $p.CreationDate).TotalSeconds } else { 0 }
  $command = if ($p.CommandLine) { $p.CommandLine -replace '[\t\r\n]', ' ' } else { '' }
  "{0}`t{1}`t{2}`t{3}`t{4}`t{5}`t{6}" -f $id, $parent, $age, $p.Name, [HqProcessFolder]::Of($id), $command, $p.CreationDate.Ticks
}
[Console]::OutputEncoding = [Text.Encoding]::UTF8
[Console]::Out.Write(($lines -join "`n") + "`n")
