# Starts a program as Herdr's `process.run` does for a panel, with no console to share, and prints a line for each window that shows
# before it ends and a second after, however briefly: "<its program> <class> <title>". Then "code <n>", what the program ended with.
#
#   pwsh -NoProfile -File new-windows.ps1 <program> <arguments>...
#
# Only windows of what it started count, and those of a terminal that Windows hands a console to. Never give it a program that has a
# console on a computer somebody sits at: that window is a real one, on their screen.
$program, $rest = $args
Add-Type -TypeDefinition @'
using System; using System.Collections.Generic; using System.Runtime.InteropServices; using System.Text; using System.Threading;
public static class Shown {
  delegate void Told(IntPtr hook, uint what, IntPtr window, int part, int child, uint thread, uint time);
  [DllImport("user32.dll")] static extern IntPtr SetWinEventHook(uint from, uint to, IntPtr module, Told told, uint process, uint thread, uint flags);
  [DllImport("user32.dll")] static extern bool PeekMessage(out Message message, IntPtr window, uint from, uint to, uint remove);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
  [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr window, uint which);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr window, StringBuilder to, int most);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr window, StringBuilder to, int most);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool CreateProcess(string name, StringBuilder line, IntPtr a, IntPtr b, bool inherit, uint flags, string env, string folder, ref Startup startup, out Started started);
  [DllImport("kernel32.dll")] static extern uint WaitForSingleObject(IntPtr handle, uint ms);
  [DllImport("kernel32.dll")] static extern bool GetExitCodeProcess(IntPtr handle, out uint code);
  [StructLayout(LayoutKind.Sequential)] struct Message { public IntPtr window; public uint what; public IntPtr w, l; public uint time; public int x, y; }
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct Startup { public int size; public string a, desktop, title; public int x, y, w, h, cw, ch, fill, flags; public short show, more; public IntPtr b, i, o, e; }
  [StructLayout(LayoutKind.Sequential)] struct Started { public IntPtr process, thread; public uint pid, tid; }
  static string Quote(string one) { return "\"" + one.Replace("\"", "\\\"") + "\""; }
  public static void Run(string program, string[] args) {
    var lines = new List<string>(); var before = DateTime.Now; var seen = new HashSet<IntPtr>();
    Told told = (hook, what, window, part, child, thread, time) => {
      if (window == IntPtr.Zero || part != 0 || GetAncestor(window, 2) != window || !IsWindowVisible(window) || !seen.Add(window)) return;
      uint pid; GetWindowThreadProcessId(window, out pid);
      var kind = new StringBuilder(200); GetClassName(window, kind, 200); var title = new StringBuilder(200); GetWindowText(window, title, 200);
      string name = "?"; bool isNew = true;
      try { var its = System.Diagnostics.Process.GetProcessById((int)pid); name = its.ProcessName; isNew = its.StartTime >= before; } catch {}
      if (isNew) lines.Add(name + " " + kind + " " + title);
    };
    SetWinEventHook(0x8002, 0x8002, IntPtr.Zero, told, 0, 0, 0);
    var line = new StringBuilder(Quote(program)); foreach (var one in args) line.Append(' ').Append(Quote(one));
    var startup = new Startup(); startup.size = Marshal.SizeOf(typeof(Startup)); Started started;
    // A console of its own, which is what a program with one gets from a window that has none. An empty environment, as Herdr gives.
    if (!CreateProcess(program, line, IntPtr.Zero, IntPtr.Zero, false, 0x10 | 0x400, "\0\0", null, ref startup, out started)) throw new Exception("couldn't start " + program);
    var clock = System.Diagnostics.Stopwatch.StartNew(); long ended = -1;
    while (clock.ElapsedMilliseconds < 30000 && (ended < 0 || clock.ElapsedMilliseconds - ended < 1000)) {
      Message message; while (PeekMessage(out message, IntPtr.Zero, 0, 0, 1)) {}
      if (ended < 0 && WaitForSingleObject(started.process, 0) == 0) ended = clock.ElapsedMilliseconds;
      Thread.Sleep(5);
    }
    uint code; GetExitCodeProcess(started.process, out code); GC.KeepAlive(told);
    foreach (var one in lines) Console.WriteLine(one);
    Console.WriteLine("code " + code);
  }
}
'@
[Shown]::Run($program, [string[]]@($rest))
