# Moves the pointer inside one window, for stress.mjs and win.mjs: posted to that window alone, so the person's own pointer stays where it is.
# Each line it reads is `x y` in the window's pixels, `down x y` and `up x y` for its left button, `right-down` and `right-up` for the other, `middle-down` and `middle-up` for the wheel's, `ctrl-move x y` and `ctrl-click x y` with Ctrl held, `wheel x y notches`,
# `type words` for letters into whatever has the keyboard there, `key enter`, `key ctrl-s` and the others in $keys, `size width height` for the window itself, or `active` for it to act as the one in front, and it answers `ok`. `handle` is answered with the window's own number. Windows only: a Mac asks the person before it lets a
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
  public static void Right(IntPtr h, bool down, int x, int y) { PostMessageW(h, down ? 0x204u : 0x205u, down ? (IntPtr)2 : IntPtr.Zero, At(x, y)); }
  public static void Middle(IntPtr h, bool down, int x, int y) { PostMessageW(h, down ? 0x207u : 0x208u, down ? (IntPtr)16 : IntPtr.Zero, At(x, y)); }
  [StructLayout(LayoutKind.Sequential)] struct Point { public int x, y; }
  [StructLayout(LayoutKind.Sequential)] struct Rect { public int left, top, right, bottom; }
  [DllImport("user32.dll")] static extern bool ClientToScreen(IntPtr h, ref Point p);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out Rect r);
  [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr h, out Rect r);
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int t, uint flags);
  // A wheel's spot is one on the screen, where the rest are in the window.
  public static void Wheel(IntPtr h, int x, int y, int notches) {
    var p = new Point { x = x, y = y }; ClientToScreen(h, ref p);
    PostMessageW(h, 0x20A, (IntPtr)((long)(notches * 120) << 16), At(p.x, p.y));
  }
  // Of what's drawn, without the frame around it. It stays where it is, behind the rest and without the keyboard.
  public static void Size(IntPtr h, int w, int t) {
    Rect whole, inside; GetWindowRect(h, out whole); GetClientRect(h, out inside);
    SetWindowPos(h, IntPtr.Zero, 0, 0, w + (whole.right - whole.left) - inside.right, t + (whole.bottom - whole.top) - inside.bottom, 0x16); // SWP_NOMOVE, NOZORDER and NOACTIVATE
  }
  public static void Type(IntPtr h, string words) { foreach (var c in words) PostMessageW(h, 0x102, (IntPtr)c, (IntPtr)1); }
  public static void Key(IntPtr h, int key) { PostMessageW(h, 0x100, (IntPtr)key, (IntPtr)1); PostMessageW(h, 0x101, (IntPtr)key, (IntPtr)0xC0000001L); }
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, IntPtr id);
  [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] static extern bool AttachThreadInput(uint from, uint to, bool on);
  [DllImport("user32.dll")] static extern bool GetKeyboardState(byte[] keys);
  [DllImport("user32.dll")] static extern bool SetKeyboardState(byte[] keys);
  // A posted key says nothing of Ctrl, which a program asks its own keyboard state for. So that window's own state has it down for a moment, and
  // no other window's.
  static void Held(IntPtr h, bool shift, Action does) {
    uint own = GetCurrentThreadId(), its = GetWindowThreadProcessId(h, IntPtr.Zero);
    if (!AttachThreadInput(own, its, true)) return;
    try {
      var was = new byte[256]; GetKeyboardState(was);
      var with = (byte[])was.Clone(); with[0x11] = with[0xA2] = 0x80; if (shift) with[0x10] = with[0xA0] = 0x80;
      SetKeyboardState(with);
      System.Threading.Thread.Sleep(20);
      does();
      System.Threading.Thread.Sleep(20);
      SetKeyboardState(was);
    } finally { AttachThreadInput(own, its, false); }
  }
  static void Read() { System.Threading.Thread.Sleep(80); } // Until it has been.
  public static void Ctrl(IntPtr h, int key, bool shift) {
    Held(h, shift, () => { PostMessageW(h, 0x100, (IntPtr)key, (IntPtr)1); Read(); PostMessageW(h, 0x101, (IntPtr)key, (IntPtr)0xC0000001L); });
  }
  public static void CtrlMove(IntPtr h, int x, int y) { Held(h, false, () => { Move(h, x, y); Read(); }); }
  public static void CtrlClick(IntPtr h, int x, int y) { Held(h, false, () => { Move(h, x, y); Read(); Down(h, x, y); Read(); Up(h, x, y); Read(); }); }
  public static void Active(IntPtr h) { PostMessageW(h, 6, (IntPtr)1, IntPtr.Zero); }
}
"@
# No Ctrl+C, X or V: a private window has the person's own clipboard.
$keys = @{ enter = 13; escape = 27; backspace = 8; tab = 9; up = 38; down = 40; left = 37; right = 39; end = 35 }
$window = (Get-Process -Id $ProcessId -ErrorAction Stop).MainWindowHandle
if ($window -eq [IntPtr]::Zero) { [Console]::Error.WriteLine('pointer.ps1: that program has no window'); exit 1 }
[Console]::Out.WriteLine('ready')
while ($line = [Console]::In.ReadLine()) {
  if ($line -eq 'handle') { [Console]::Out.WriteLine([long]$window); continue }
  if ($line -eq 'active') { [Pointer]::Active($window) }
  elseif ($line -match '^(down|up) (-?\d+) (-?\d+)$') {
    if ($Matches[1] -eq 'down') { [Pointer]::Down($window, $Matches[2], $Matches[3]) } else { [Pointer]::Up($window, $Matches[2], $Matches[3]) }
  }
  elseif ($line -match '^right-(down|up) (-?\d+) (-?\d+)$') { [Pointer]::Right($window, $Matches[1] -eq 'down', $Matches[2], $Matches[3]) }
  elseif ($line -match '^middle-(down|up) (-?\d+) (-?\d+)$') { [Pointer]::Middle($window, $Matches[1] -eq 'down', $Matches[2], $Matches[3]) }
  elseif ($line -match '^ctrl-(move|click) (-?\d+) (-?\d+)$') {
    if ($Matches[1] -eq 'move') { [Pointer]::CtrlMove($window, $Matches[2], $Matches[3]) } else { [Pointer]::CtrlClick($window, $Matches[2], $Matches[3]) }
  }
  elseif ($line -match '^wheel (-?\d+) (-?\d+) (-?\d+)$') { [Pointer]::Wheel($window, $Matches[1], $Matches[2], $Matches[3]) }
  elseif ($line -match '^type (.+)$') { [Pointer]::Type($window, $Matches[1]) }
  elseif ($line -match '^key ctrl-(shift-)?([a-z])$' -and $Matches[2] -notin 'c', 'v', 'x') { [Pointer]::Ctrl($window, [int][char]$Matches[2].ToUpper(), [bool]$Matches[1]) }
  elseif ($line -match '^key ([a-z]+)$' -and $keys[$Matches[1]]) { [Pointer]::Key($window, $keys[$Matches[1]]) }
  elseif ($line -match '^size (\d+) (\d+)$') { [Pointer]::Size($window, $Matches[1], $Matches[2]) }
  else {
    $x, $y = $line.Split(' ')
    [Pointer]::Move($window, $x, $y)
  }
  [Console]::Out.WriteLine('ok')
}
