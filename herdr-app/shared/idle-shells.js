// Whether terminals hold nothing but idle shells, so a space of them can close without asking (close-tab.js). A shell is idle
// when all of this holds, and anything that can't be told counts as not idle, since a wrong "idle" loses work:
// - Herdr's core says a shell is in front, one you type into and not one running a script.
// - No other program belongs to its terminal. No one list has them all, so each is asked: who is on the terminal, who was
//   started by whom, and who has the terminal's address in its environment, as all that starts there does. Only the first has a
//   job in Git Bash, and only the last a hidden server whose starter has ended.
// - The last line on it is an empty prompt. A loop typed at the prompt runs inside the shell, so only the screen shows it,
//   and words typed but not run are worth asking about too.
// - A PowerShell says itself that it has one runspace, as a thread job is another, and that nothing in it waits for an event,
//   as a timer or a watcher does.
// - All that was so before the look is still so after it, since something can start meanwhile.

import { exec, hc } from "herdr";

// Past this the answer is "can't tell", since someone is waiting for the space to close.
const ASK_MS = 5000,
  LATE_MS = 7000; // For the look at programs, and for all of it, as `hc` has no limit of its own.
const HISTORY = "5000"; // Lines above the screen.
// What else can go on inside a PowerShell, by the words that start it.
const THREADS = /ThreadJob|-AsJob|Register-\w*Event|BeginInvoke/i;

// The prompt of each shell with nothing after it. Only one sign that ends a prompt can be on the line, or typed words that end
// as one does would pass, like `grep 'foo$`. A folder with such a sign in its name asks, then.
const ANY = /^([^$%#>❯➜λ]*\s)?[❯➜λ]$/,
  POWERSHELL = /^(\([^)]*\) )?PS [^>]*>$/,
  CMD = /^(\([^)]*\) )?[A-Za-z]:\\[^>]*>$/,
  UNIX = /^[^$%#>❯➜λ]*[$%#]$/;
// A line a program prints can end as one of the short ones does: "Progress:50%", "Copied 5 %", "# # #". PowerShell's and cmd's
// have to be the whole line, so a count can't pass for one, and their folder can end in a number.
const PRINTED = /\d%$|(^|\s)[\d.,]+\s*[$%#>]$|[$%#>]\s*[$%#>]$/;
const PROMPTS = {
  pwsh: POWERSHELL,
  powershell: POWERSHELL,
  cmd: CMD,
  bash: UNIX,
  zsh: UNIX,
  sh: UNIX,
  dash: UNIX,
  ksh: UNIX,
  fish: /^[^$%#>❯➜λ]*>$/,
};

const shellOf = (name) =>
  String(name ?? "")
    .toLowerCase()
    .replace(/^-/, "")
    .replace(/\.exe$/, "");
// Whether it was started to be typed into. Herdr starts PowerShell with a command of its own and -NoExit.
function typedInto(shell, args) {
  if (shell === "pwsh" || shell === "powershell")
    return (
      args.every((arg) => /^-(nologo|noprofile|login|l|nop)$/i.test(arg)) || args.some((arg) => /^-noexit$/i.test(arg))
    );
  if (shell === "cmd") return !args.length;
  return args.every((arg) => /^--?[a-z-]+$/i.test(arg) && (arg.startsWith("--") || !arg.includes("c")));
}

// { <pid>: all that belongs to its terminal }, for each { pid, address }, from what lookWindows and lookUnix print: "on <pid> <pid>..."
// for a console, "env <pid> <address>@<its core's socket>", and "<pid> <parent> <terminal>" for a program. A terminal of "-", "?" or "??" is none.
export function besides(printed, shells) {
  const consoles = new Map(),
    kids = new Map(),
    on = new Map(),
    ttys = new Map(),
    named = new Map();
  const add = (map, key, pid) => map.set(key, [...(map.get(key) ?? []), pid]);
  for (const line of printed.split(/\r?\n/)) {
    const [first, second, third, ...rest] = line.trim().split(/\s+/);
    if (first === "on") consoles.set(Number(second), [third, ...rest].map(Number));
    else if (first === "env") add(named, third, Number(second));
    else if (/^\d+$/.test(first) && /^\d+$/.test(second)) {
      add(kids, Number(second), Number(first));
      ttys.set(Number(first), third);
      if (third && !/^[-?]/.test(third)) add(on, third, Number(first));
    }
  }
  return new Map(
    shells.map(({ pid, address }) => {
      const near = consoles.get(pid) ?? on.get(ttys.get(pid)) ?? [];
      if (!near.includes(pid)) return [pid, null]; // It has ended, or its terminal can't be told.
      // Each core counts its terminals from t1, so the address alone could be another core's. macOS doesn't show the environment
      // of its own shells, and then it has to do.
      const own = [...named].find(([, who]) => who.includes(pid))?.[0],
        same = [...named]
          .filter(([name]) => (own ? name === own : name.split("@")[0] === address))
          .flatMap(([, who]) => who);
      const all = new Set([...near, ...same]);
      for (const one of all) for (const kid of kids.get(one) ?? []) all.add(kid); // It goes on into those it adds.
      return [pid, all];
    }),
  );
}

// Windows keeps no list of who is on a console but tells a program that joins it, so this joins each for a moment. It
// types and prints nothing there. A program's environment is read from its own memory, at the places 64-bit Windows keeps it,
// and one that isn't yours is passed over. `powershells` are asked for their runspaces and what in
// those waits for an event, printed together as "runs <pid> <how many>".
// No double quotes: they don't survive the way to PowerShell.
/** @returns {[string, string[]]} */
export const lookWindows = (pids, powershells = []) => [
  "powershell.exe",
  [
    "-NoProfile",
    "-NonInteractive",
    "-Command",
    `
$ErrorActionPreference = 'Stop'
$b = [AppDomain]::CurrentDomain.DefineDynamicAssembly((New-Object Reflection.AssemblyName 'tc'), 'Run').DefineDynamicModule('tc').DefineType('K', 'Public')
function Add-Call($name, $back, [type[]]$takes, $dll = 'kernel32.dll') { $b.DefinePInvokeMethod($name, $dll, 'Public,Static,PinvokeImpl', 'Standard', $back, $takes, 'Winapi', 'Auto').SetImplementationFlags('PreserveSig') }
Add-Call 'FreeConsole' ([bool]) @()
Add-Call 'AttachConsole' ([bool]) @([uint32])
Add-Call 'GetConsoleProcessList' ([uint32]) @([uint32[]], [uint32])
Add-Call 'OpenProcess' ([IntPtr]) @([int], [bool], [int])
Add-Call 'CloseHandle' ([bool]) @([IntPtr])
Add-Call 'ReadProcessMemory' ([bool]) @([IntPtr], [IntPtr], [byte[]], [IntPtr], [IntPtr])
Add-Call 'NtQueryInformationProcess' ([int]) @([IntPtr], [int], [IntPtr[]], [int], [IntPtr]) 'ntdll.dll'
$k = $b.CreateType()
foreach ($p in @(${pids.join(",")})) {
  [void]$k::FreeConsole(); $ids = New-Object 'uint32[]' 256
  if ($k::AttachConsole([uint32]$p)) { $n = $k::GetConsoleProcessList($ids, 256); if ($n -gt 0 -and $n -le 256) { 'on ' + $p + ' ' + (($ids[0..($n - 1)] | Where-Object { $_ -ne $PID }) -join ' ') } }
}
[void]$k::FreeConsole()
foreach ($p in @(${powershells.join(",")})) {
  try {
    $to = New-Object Management.Automation.Runspaces.NamedPipeConnectionInfo ([int]$p)
    $to.OpenTimeout = 1000
    $there = [Management.Automation.Runspaces.RunspaceFactory]::CreateRunspace($to); $there.Open()
    try { $asks = [PowerShell]::Create(); $asks.Runspace = $there; 'runs ' + $p + ' ' + @($asks.AddScript('Get-Runspace | Where-Object { $_.Name -ne ''RemoteHost'' } | ForEach-Object { 1; $_.Events.Subscribers | ForEach-Object { 1 } }').Invoke()).Count } finally { $there.Dispose() }
  } catch {}
}
function Read-Long($h, $at) { $bytes = New-Object 'byte[]' 8; if ($k::ReadProcessMemory($h, [IntPtr]$at, $bytes, [IntPtr]8, [IntPtr]::Zero)) { [BitConverter]::ToInt64($bytes, 0) } else { 0 } }
foreach ($one in Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,CommandLine) {
  '{0} {1} -' -f $one.ProcessId, $one.ParentProcessId
  if ($one.CommandLine -match 'fsmonitor--daemon') { continue }
  $h = $k::OpenProcess(0x410, $false, [int]$one.ProcessId)
  if ($h -eq [IntPtr]::Zero) { continue }
  $info = New-Object 'IntPtr[]' 6
  if ($k::NtQueryInformationProcess($h, 0, $info, 48, [IntPtr]::Zero) -eq 0 -and $info[1] -ne [IntPtr]::Zero) {
    $own = Read-Long $h ($info[1].ToInt64() + 0x20)
    if ($own) {
      $at = Read-Long $h ($own + 0x80); $size = Read-Long $h ($own + 0x3F0)
      if ($at -and $size -gt 0 -and $size -lt 1MB) {
        $bytes = New-Object 'byte[]' $size
        if ($k::ReadProcessMemory($h, [IntPtr]$at, $bytes, [IntPtr]$size, [IntPtr]::Zero)) {
          $all = [Text.Encoding]::Unicode.GetString($bytes); $id = [regex]::Match($all, '(?:^|\\0)HC_TERMINAL_ID=([^\\0]+)')
          if ($id.Success) { 'env ' + $one.ProcessId + ' ' + $id.Groups[1].Value + '@' + ([regex]::Match($all, '(?:^|\\0)HC_TERMINAL_SOCKET=([^\\0]+)').Groups[1].Value -replace '\\s', '_') }
        }
      }
    }
  }
  [void]$k::CloseHandle($h)
}`,
  ],
];
// The environment is macOS's -E, which other systems don't have; only the address in it is ever printed. Git's file watcher
// stays for the next git and loses nothing, here and above.
/** @returns {[string, string[]]} */
export const lookUnix = () => [
  "sh",
  [
    "-c",
    `ps -A -o pid= -o ppid= -o tty= || exit 1
ps -A -E -ww -o pid= -o command= 2>/dev/null | grep -v fsmonitor--daemon | awk '{ id = at = ""; for (i = 2; i <= NF; i++) { if ($i ~ /^HC_TERMINAL_ID=/) id = substr($i, 16); if ($i ~ /^HC_TERMINAL_SOCKET=/) at = substr($i, 20) } if (id) print "env", $1, id "@" at }'
exit 0`,
  ],
];

const ask = async (args) => {
  const { code, stdout } = await hc(args);
  if (code !== 0) throw new Error("hc");
  return JSON.parse(stdout);
};

// What's in front in one terminal when it's a shell at an empty prompt, or null.
async function atPrompt(address) {
  const [k, read] = await Promise.all([
    ask(["get", address, "--json"]),
    ask(["read", address, "--lines", HISTORY, "--json"]),
  ]);
  const front = k.foreground,
    shell = shellOf(front?.name),
    prompt = PROMPTS[shell],
    text = String(read.text ?? "").trimEnd(),
    last = text.split("\n").at(-1).trimEnd();
  if (
    k.state !== "live" ||
    read.complete === false ||
    k.status ||
    !Number.isInteger(k.pid) ||
    !Number.isInteger(front?.pid) ||
    !prompt ||
    !typedInto(shell, (front.argv ?? []).slice(1))
  )
    return null;
  if (
    !((prompt.test(last) && (prompt === POWERSHELL || prompt === CMD || !PRINTED.test(last))) || ANY.test(last)) ||
    (prompt === POWERSHELL && THREADS.test(text))
  )
    return null;
  // Git's bash on Windows is two programs, a starter and the shell itself.
  const windows = /\.exe$/i.test(front.name),
    both = windows && shell === "bash" && front.pid !== k.pid;
  return {
    pid: k.pid,
    address,
    windows,
    powershell: prompt === POWERSHELL,
    own: both ? [k.pid, front.pid] : [k.pid],
    shell: both ? front.pid : k.pid,
    front: front.pid,
    text,
  };
}

async function look(addresses) {
  const all = await Promise.all(addresses.map(atPrompt));
  if (!all.every((one) => one && one.front === one.shell)) return false;
  const pids = all.map(({ pid }) => pid),
    asked = all.filter((one) => one.powershell && one.windows).map(({ pid }) => pid),
    [command, args] = all[0].windows ? lookWindows(pids, asked) : lookUnix();
  const { code, stdout } = await exec(command, args, { timeout: ASK_MS });
  if (code !== 0) return false;
  // Off Windows a PowerShell can't be asked, so it isn't known to be idle.
  if (!all.every((one) => !one.powershell || stdout.split(/\r?\n/).includes(`runs ${one.pid} 1`))) return false;
  const found = besides(stdout, all);
  if (
    !all.every(({ pid, own }) => {
      const near = found.get(pid);
      return near && near.size === own.length && own.every((one) => near.has(one));
    })
  )
    return false;
  const now = await Promise.all(addresses.map(atPrompt));
  return all.every(({ pid, front, text }, i) => now[i]?.pid === pid && now[i].front === front && now[i].text === text);
}

// `timer` is the one of the context it's asked from, as a mod has no other.
export async function idleShells(addresses, timer) {
  if (!addresses.length) return true;
  let late;
  const tooLate = new Promise((resolve) => {
    late = timer.after(LATE_MS, () => resolve(false));
  });
  try {
    return await Promise.race([look(addresses), tooLate]);
  } catch {
    return false;
  } finally {
    late?.cancel();
  }
}
