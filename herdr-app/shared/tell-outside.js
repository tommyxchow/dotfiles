// Something needs you while another app is in front: a notification of the system's own, with Herdr's name and picture. It makes no
// sound, since Herdr's own is played either way. Herdr has no way for a mod to send one, so the system's own tools do it.
// The release after 0.1.21 has one, `systemNotify`, silent on both by its code. It can take their place once the Mac's permission for it
// has been tried: Herdr asks for that only from Send a test notification in its settings.

import { exec, window } from "herdr";
import { tell, told } from "./tell.js";
import { onPc } from "./where.js";

// HQ is on autopilot, so the person is away or asleep: what comes in waits in the Inbox with no sound and no notification. The Inbox
// says so, since it reads HQ's folder (mods/tc-side/inbox.js).
// One that came on by itself, since nobody had touched the computer, stays on until HQ hears from the person. They can be back long
// before that, so `isBack` looks each time something comes in. One they asked for stays quiet until they end it.
const AWAY = "tc.autopilot";
export const sayAway = (on, now = Date.now(), byItself = false) =>
  tell(AWAY, { on, byItself: on ? byItself : told(AWAY)?.byItself === true, ended: on ? null : now }); // Once off, how it was.
export const awayState = () => told(AWAY);
export const isAway = () => awayState()?.on === true;
export const isByItself = () => isAway() && told(AWAY).byItself === true;
// Or was until just now: the board and the docs are each read a moment after they change, so what came in while it was on can be new after.
const LATE_MS = 15_000;
export const wasAway = (now = Date.now()) => isAway() || now - (told(AWAY)?.ended ?? -Infinity) < LATE_MS;

// How long since the last key or move of the pointer, in seconds. Neither needs a permission.
/** @type {Record<string, [string, string[]]>} */
const IDLE = {
  windows: [
    "powershell",
    [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      `$last = Add-Type -PassThru -Namespace TC -Name Last -MemberDefinition '[DllImport("user32.dll")] public static extern bool GetLastInputInfo(uint[] info); [DllImport("user32.dll")] public static extern short GetAsyncKeyState(int key);'
$info = [uint32[]](8, 0)
foreach ($button in 1,2,4,5,6) { if ($last::GetAsyncKeyState($button) -lt 0) { 0; exit } }
if ($last::GetLastInputInfo($info)) { [math]::Floor((([Environment]::TickCount - $info[1]) -band 0xffffffffL) / 1000) }`,
    ],
  ],
  macos: ["sh", ["-c", `ioreg -c IOHIDSystem | awk '/"HIDIdleTime"/ { print int($NF / 1000000000); exit }'`]],
};
const THERE_S = 120;
export async function idleSeconds() {
  const how = IDLE[window()?.platform];
  if (!how) return null;
  try {
    const { code, stdout } = await onPc(...how, { timeout: 15000 });
    return code === 0 && /^\d+$/.test(stdout.trim()) ? Number(stdout) : null;
  } catch {
    return null;
  }
}
export async function isBack() {
  return Boolean(told(AWAY)?.byItself) && ((await idleSeconds()) ?? Infinity) < THERE_S;
}

// A newer one takes the place of the last, so the system's list never has more than one of ours: the Inbox has them all.
// The words are given as numbers, since PowerShell takes several kinds of quote for the end of one.
const asNumbers = (words) =>
  words && `(-join [char[]](${Array.from({ length: words.length }, (_, i) => words.charCodeAt(i)).join(",")}))`;
const forWindows = (title, body) => `$ErrorActionPreference = 'Stop'
$from = (Get-StartApps | Where-Object Name -eq 'Herdr' | Select-Object -First 1).AppID
if (!$from) { throw 'Herdr is not in the Start menu.' }
[void][Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]
[void][Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom, ContentType = WindowsRuntime]
$title = [Security.SecurityElement]::Escape(${asNumbers(title) || "''"}); $body = [Security.SecurityElement]::Escape(${asNumbers(body) || "''"})
$xml = [Windows.Data.Xml.Dom.XmlDocument]::new()
$xml.LoadXml("<toast><visual><binding template='ToastGeneric'><text>$title</text><text>$body</text></binding></visual><audio silent='true'/></toast>")
$toast = [Windows.UI.Notifications.ToastNotification]::new($xml); $toast.Tag = 'needs-you'
[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($from).Show($toast)`;
// A word of ours comes first, or osascript would take one of theirs that starts with - as an option of its own.
const FOR_MAC = `on run argv
  display notification (item 3 of argv) with title (item 2 of argv)
end run`;
// Longer than the system shows. No control character can be in it, since XML takes none.
const MOST = 240;
const plain = (words) =>
  String(words ?? "")
    .replace(/[\p{Cc}\p{Cs}\uFFFE\uFFFF\s]+/gu, " ")
    .trim()
    .slice(0, MOST)
    .toWellFormed();

// `isHere` is for one that has asked `isBack` already.
export async function tellOutside(title, body = "", isHere = false) {
  const { active, platform } = window() ?? {};
  if (active !== false || (isAway() && !isHere && !(await isBack()))) return;
  const words = [plain(title), plain(body)];
  try {
    const { code, stderr } =
      platform === "windows"
        ? await onPc("powershell", ["-NoProfile", "-NonInteractive", "-Command", forWindows(...words)], {
            timeout: 15000,
          })
        : platform === "macos"
          ? await exec("osascript", ["-e", FOR_MAC, "herdr", ...words], { timeout: 15000 })
          : { code: 0 };
    if (code !== 0) throw new Error(stderr.trim().split("\n")[0] || `It ended with code ${code}.`);
  } catch (e) {
    console.log(`tell-outside: ${e?.message ?? e}`);
  }
}
