# Hidden window on this thread only. Windows 11 can give it a real snapped position
# distinct from the normal one without taking the keyboard or using the pointer.
$ErrorActionPreference = 'Stop'
$script = "$PSScriptRoot/../mods/tc-tabs/window-place.ps1"
. $script
Add-Type @'
using System;
using System.Runtime.InteropServices;
public class Snapped {
  [StructLayout(LayoutKind.Sequential)] struct Action {
    public int kinds, modifiers, visible, x, y, width, height; public IntPtr after;
    public int state, left, top, right, bottom, wx, wy, wr, wb, dpi, mx, my, topology;
  }
  [DllImport("user32.dll")] static extern bool ApplyWindowAction(IntPtr h, ref Action action);
  [DllImport("user32.dll")] static extern bool GetWindowPlacement(IntPtr h, [In,Out] int[] p);
  public static string Normal(IntPtr h) {
    var p = new int[11]; p[0] = 44;
    if (!GetWindowPlacement(h,p)) throw new Exception("placement failed");
    return String.Join(",",p[7],p[8],p[9]-p[7],p[10]-p[8],0);
  }
  [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
  [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern IntPtr CreateWindowEx(int ex,string cls,string title,int style,int x,int y,int w,int h,IntPtr owner,IntPtr menu,IntPtr instance,IntPtr data);
  [DllImport("user32.dll")] public static extern bool DestroyWindow(IntPtr h);
  public static IntPtr Indicator() {
    var z = IntPtr.Zero;
    return CreateWindowEx(0x08000080,"STATIC","",unchecked((int)0x80000000),0,0,0,0,z,z,z,z);
  }
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  public static IntPtr Make() {
    SetThreadDpiAwarenessContext((IntPtr)(-4));
    IntPtr z = IntPtr.Zero;
    var h = CreateWindowEx(0x08000080,"STATIC","",unchecked((int)0x80000000),22,4,1280,614,z,z,z,z);
    var snap = new Action { kinds=0x26, state=3, width=1918, height=2159 };
    try { if (ApplyWindowAction(h,ref snap)) return h; } catch (EntryPointNotFoundException) {}
    DestroyWindow(h);
    // Older Windows has no arrangement API. Exercise the same rectangle there.
    return CreateWindowEx(0x08000080,"STATIC","",unchecked((int)0x80000000),0,0,1918,2159,z,z,z,z);
  }
}
'@
$window = [Snapped]::Make()
try {
  if ([Snapped]::Normal($window) -notin '22,4,1280,614,0','0,0,1918,2159,0') { throw 'Unexpected normal rectangle' }
  $saved = [WindowPlace]::Read($window)
  $saved
  $overlay = [Snapped]::Indicator()
  try {
    if ([WindowPlace]::Larger($window,$overlay) -ne $window -or [WindowPlace]::Larger($overlay,$window) -ne $window) {
      throw 'Picked an input indicator instead of the window'
    }
  } finally { [void][Snapped]::DestroyWindow($overlay) }
  $area = [Windows.Forms.Screen]::FromRectangle([Drawing.Rectangle]::new(0,0,1918,2159)).WorkingArea
  $smaller = "$($area.X),$($area.Y),320,240,0"
  [WindowPlace]::Restore($window,$smaller)
  if ([WindowPlace]::Read($window) -ne $smaller) { throw 'The window did not move' }
  [WindowPlace]::Restore($window,$saved)
  $expected = [WindowPlace]::Fit($saved,$area.X,$area.Y,$area.Width,$area.Height)
  if ([WindowPlace]::Read($window) -ne $expected) { throw 'The snapped size was not restored' }
  if ([Snapped]::GetForegroundWindow() -eq $window) { throw 'The move took focus' }
  [WindowPlace]::Fit('-1900,32,1200,760,0', -1920,0,1920,1080)
  [WindowPlace]::Fit('3840,0,1918,2159,1', 0,40,1366,728)
  [WindowPlace]::Fit('-1700,-100,900,600,0', 0,40,1366,728)
} finally { [void][Snapped]::DestroyWindow($window) }

# The WSL bridge starts PowerShell through exactly these two programs.
function Get-CimInstance($ClassName,$Filter) {
  $id = [int]($Filter.Split('=')[1])
  if ($id -eq $PID) { $id = 30 }
  @{ Name = @{30='powershell.exe';20='node.exe';10='wscript.exe';0='herdr-app.exe'}[$id]
     ProcessId = $id; ParentProcessId = $id - 10; CreationDate = $id }
}
if ((WindowOwner) -ne 0) { throw 'Wrong owner through the Linux bridge' }

# Exercise CreateProcess without a desktop app. No arguments or shell are involved.
$dir = New-Item -ItemType Directory -Path (Join-Path $env:TEMP ([Guid]::NewGuid().ToString()))
try {
  $exe = Join-Path $dir.FullName 'trial.exe'
  Add-Type -OutputAssembly $exe -OutputType WindowsApplication -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public class Trial {
  [DllImport("kernel32.dll",CharSet=CharSet.Unicode)] static extern void GetStartupInfo(IntPtr p);
  public static void Main() {
    var p = Marshal.AllocHGlobal(104);
    GetStartupInfo(p);
    int flags = IntPtr.Size == 8 ? 60 : 44;
    if ((Marshal.ReadInt32(p,flags)&1)==1 && Marshal.ReadInt16(p,flags+4)==7)
      System.IO.File.WriteAllText("started","no activation");
  }
}
'@
  $child = [WindowPlace]::Open($exe)
  $process = Get-Process -Id $child -ErrorAction SilentlyContinue
  if ($process -and !$process.WaitForExit(10000)) { throw 'Test launch stalled' }
  if (!(Test-Path "$dir/started")) { throw 'The launcher did not ask for a background window' }
} finally { Remove-Item $dir.FullName -Recurse -Force }
