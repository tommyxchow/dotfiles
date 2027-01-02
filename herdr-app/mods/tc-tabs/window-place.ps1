# The installer waits for an approved close. The restart button runs read and
# restore as children of the two windows. Neither path chooses a window by title.
param([ValidateSet('wait','open','read','restore')][string]$Action, [string]$Value, [long]$After)
$ErrorActionPreference = 'Stop'
function WindowOwner {
  # onPc uses Herdr -> wscript -> node -> PowerShell when sessions run in WSL.
  $child = Get-CimInstance Win32_Process -Filter "ProcessId=$PID"
  foreach ($bridge in 'node.exe','wscript.exe','') {
    $parent = Get-CimInstance Win32_Process -Filter "ProcessId=$($child.ParentProcessId)"
    if (!$parent -or $parent.CreationDate -gt $child.CreationDate) { break }
    if ($parent.Name -eq 'herdr-app.exe') { return $parent.ProcessId }
    if ($parent.Name -ne $bridge) { break }
    $child = $parent
  }
  throw 'No Herdr window started this helper'
}
Add-Type -ReferencedAssemblies System.Windows.Forms,System.Drawing -TypeDefinition @'
using System;
using System.Diagnostics;
using System.Drawing;
using System.Runtime.InteropServices;
using System.Windows.Forms;
public static class WindowPlace {
  [StructLayout(LayoutKind.Sequential)] struct Rect { public int left, top, right, bottom; }
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)] struct Startup {
    public int cb; public string a, desktop, title; public int x,y,w,h,cw,ch,fill,flags; public short show,b; public IntPtr c,input,output,error;
  }
  [StructLayout(LayoutKind.Sequential)] struct Info { public IntPtr process, thread; public int pid, tid; }
  [DllImport("kernel32.dll",CharSet=CharSet.Unicode)] static extern bool CreateProcessW(string exe,string args,IntPtr pa,IntPtr ta,bool inherit,uint flags,IntPtr env,string dir,ref Startup s,out Info i);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
  [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr h,out Rect r);
  [DllImport("user32.dll")] static extern bool ClientToScreen(IntPtr h,ref Point p);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h,out Rect r);
  [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h,IntPtr after,int x,int y,int w,int t,int flags);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h,int show);
  [DllImport("user32.dll")] static extern bool GetWindowPlacement(IntPtr h,[In,Out] int[] placement);
  [DllImport("user32.dll")] static extern bool SetWindowPlacement(IntPtr h,int[] placement);
  delegate bool Visit(IntPtr h,IntPtr data);
  [DllImport("user32.dll")] static extern bool EnumThreadWindows(int thread,Visit visit,IntPtr data);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern int GetWindowThreadProcessId(IntPtr h,out int pid);
  [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h,int command);

  // MainWindowHandle sometimes returns a zero-size input indicator. Look only
  // on this process's threads. A minimized window still has an outer rectangle.
  static long Area(IntPtr h) {
    Rect r;
    return h!=IntPtr.Zero && GetWindowRect(h,out r) ? (long)(r.right-r.left)*(r.bottom-r.top) : 0;
  }
  public static IntPtr Larger(IntPtr a,IntPtr b) { return Area(b)>Area(a) ? b : a; }
  public static IntPtr Find(Process app) {
    var best=IntPtr.Zero;
    foreach(ProcessThread thread in app.Threads) {
      EnumThreadWindows(thread.Id,(h,data)=>{
        int owner;
        GetWindowThreadProcessId(h,out owner);
        if(owner==app.Id && IsWindowVisible(h) && GetWindow(h,4)==IntPtr.Zero) best=Larger(best,h);
        return true;
      },IntPtr.Zero);
    }
    return best;
  }

  // GetWindowPlacement reports the old unsnapped size even when showCmd is normal.
  static Rectangle Client(IntPtr h) {
    Rect r; var p=new Point();
    if(!GetClientRect(h,out r) || !ClientToScreen(h,ref p) || r.right<=0 || r.bottom<=0) throw new Exception("No window bounds");
    return new Rectangle(p.X,p.Y,r.right,r.bottom);
  }
  static string Saved(Rectangle r,bool max) { return String.Join(",",r.X,r.Y,r.Width,r.Height,max?1:0); }
  public static string Read(IntPtr h) { return IsIconic(h) ? null : Saved(Client(h),IsZoomed(h)); }
  static Rectangle Bounds(string value) {
    var a=Array.ConvertAll(value.Split(','),Int32.Parse);
    if(a.Length!=5 || a[2]<=0 || a[3]<=0) throw new Exception("Invalid window bounds");
    return new Rectangle(a[0],a[1],a[2],a[3]);
  }
  public static string Fit(string value,int x,int y,int width,int height) {
    var r=Bounds(value);
    r.Width=Math.Min(r.Width,width); r.Height=Math.Min(r.Height,height);
    r.X=Math.Max(x,Math.Min(r.X,x+width-r.Width));
    r.Y=Math.Max(y,Math.Min(r.Y,y+height-r.Height));
    return Saved(r,value.EndsWith(",1"));
  }
  public static void Restore(IntPtr h,string value) {
    var area=Screen.FromRectangle(Bounds(value)).WorkingArea;
    var wanted=Fit(value,area.X,area.Y,area.Width,area.Height);
    bool max=wanted.EndsWith(",1");
    if(max && IsZoomed(h) && Screen.FromHandle(h).WorkingArea==area) return;
    if(IsIconic(h) || IsZoomed(h)) ShowWindow(h,4); // SW_SHOWNOACTIVATE
    var r=Bounds(wanted);
    // Recheck the frame after moving between displays with different scaling.
    for(int i=0;i<2;i++) {
      Rect outer; var c=Client(h);
      if(c==r || (max && Screen.FromHandle(h).WorkingArea==area)) break;
      if(!GetWindowRect(h,out outer) || !SetWindowPos(h,IntPtr.Zero,r.X+outer.left-c.X,r.Y+outer.top-c.Y,
        r.Width+outer.right-outer.left-c.Width,r.Height+outer.bottom-outer.top-c.Height,0x14)) throw new Exception("Cannot move Herdr");
    }
    if(max && !IsZoomed(h)) {
      // SW_MAXIMIZE would activate it. Restore from minimized with WPF_RESTORETOMAXIMIZED.
      var p=new int[11]; p[0]=44;
      if(!GetWindowPlacement(h,p)) throw new Exception("No restore position");
      p[1]=2; p[2]=7;
      if(!SetWindowPlacement(h,p)) throw new Exception("Cannot maximize Herdr");
      ShowWindow(h,4);
    }
  }
  public static int Open(string exe) {
    // As in try.sh: Start-Process -WindowStyle Minimized still takes the keyboard.
    var s=new Startup { cb=Marshal.SizeOf(typeof(Startup)), flags=1, show=7 };
    Info i;
    if(!CreateProcessW(exe,null,IntPtr.Zero,IntPtr.Zero,false,0x08000000,IntPtr.Zero,System.IO.Path.GetDirectoryName(exe),ref s,out i))
      throw new Exception("Cannot start Herdr");
    CloseHandle(i.process); CloseHandle(i.thread);
    return i.pid;
  }
}
'@
[void][WindowPlace]::SetThreadDpiAwarenessContext(-4)
if (!$Action) { return }
if ($Action -eq 'open') {
  $owner = [WindowPlace]::Open((Get-Command herdr-app.exe -CommandType Application).Source)
  'started'
} elseif ($Action -eq 'wait') {
  $owner = [int]$Value
} else {
  $owner = WindowOwner
}
$app = Get-Process -Id $owner -ErrorAction SilentlyContinue
if (!$app) { throw 'The Herdr process is no longer running' }
if ($app.ProcessName -ne 'herdr-app') { throw 'Expected a Herdr window' }
if ($Action -eq 'restore' -and ([DateTimeOffset]$app.StartTime).ToUnixTimeMilliseconds() -lt $After) { return }
if ($Action -eq 'open') {
  $clock = [Diagnostics.Stopwatch]::StartNew()
  # IntPtr.Zero is truthy in PowerShell, even while the window is still being created.
  do {
    if ($app.WaitForExit(50)) { throw 'Herdr closed during startup' }
    if ($clock.ElapsedMilliseconds -gt 30000) { throw 'Herdr did not finish opening' }
    $app.Refresh()
    $window = [WindowPlace]::Find($app)
  } until ($window -ne [IntPtr]::Zero)
} else { $window = [WindowPlace]::Find($app) }
if ($window -eq [IntPtr]::Zero) { throw 'No Herdr window found' }
switch ($Action) {
  'read' { [WindowPlace]::Read($window) }
  'wait' {
    $last = [WindowPlace]::Read($window)
    if (!$last) { throw 'Restore the minimized window before installing' }
    [Console]::Error.WriteLine('Waiting for Herdr to close. The installer will not close it.')
    $clock = [Diagnostics.Stopwatch]::StartNew()
    while (!$app.WaitForExit(200)) {
      if ($clock.ElapsedMilliseconds -gt 45000) { throw 'Herdr is still open. Nothing installed.' }
      try {
        $now = [WindowPlace]::Read($window)
        if ($now) { $last = $now }
      } catch { if (!$app.WaitForExit(2000)) { throw } }
    }
    $last
  }
  default { [WindowPlace]::Restore($window,$Value) }
}
