# Moves the pointer inside one window, for stress.mjs: posted to that window alone, so the person's own pointer stays where it is.
# Each line it reads is `x y` in the window's pixels, `down x y` and `up x y` for its left button, or `active` for it to act as the one in front, and it answers `ok`. Windows only: a Mac asks the person before it lets a
# program do this.
param([int]$ProcessId)
Add-Type @"
using System; using System.Runtime.InteropServices;
public static class Pointer {
  [DllImport("user32.dll")] static extern bool PostMessageW(IntPtr h, uint m, IntPtr w, IntPtr l);
  static IntPtr held = IntPtr.Zero; // MK_LBUTTON, which each move says while the button is down.
  static IntPtr At(int x, int y) { return (IntPtr)(((y & 0xffff) << 16) | (x & 0xffff)); }
  public static void Move(IntPtr h, int x, int y) { PostMessageW(h, 0x200, held, At(x, y)); }
  public static void Down(IntPtr h, int x, int y) { held = (IntPtr)1; PostMessageW(h, 0x201, held, At(x, y)); }
  public static void Up(IntPtr h, int x, int y) { held = IntPtr.Zero; PostMessageW(h, 0x202, held, At(x, y)); }
  public static void Active(IntPtr h) { PostMessageW(h, 6, (IntPtr)1, IntPtr.Zero); }
}
"@
$window = (Get-Process -Id $ProcessId -ErrorAction Stop).MainWindowHandle
if ($window -eq [IntPtr]::Zero) { [Console]::Error.WriteLine('pointer.ps1: that program has no window'); exit 1 }
[Console]::Out.WriteLine('ready')
while ($line = [Console]::In.ReadLine()) {
  if ($line -eq 'active') { [Pointer]::Active($window) }
  elseif ($line -match '^(down|up) (-?\d+) (-?\d+)$') {
    if ($Matches[1] -eq 'down') { [Pointer]::Down($window, $Matches[2], $Matches[3]) } else { [Pointer]::Up($window, $Matches[2], $Matches[3]) }
  }
  else {
    $x, $y = $line.Split(' ')
    [Pointer]::Move($window, $x, $y)
  }
  [Console]::Out.WriteLine('ok')
}
