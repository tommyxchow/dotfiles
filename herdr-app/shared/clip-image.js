// A picture on the system's clipboard. Herdr lets a mod put only words there, and says nothing of a picture that's on it, so the
// system's own tools do both.

import { appHome, exec, window } from "herdr";
import * as fs from "fs/promises";
import { onPc, seenOnPc } from "./where.js";

// Both read the file and put it there as a PNG, which keeps its see-through parts and which browsers, chat
// and office apps take. Windows also gets a plain bitmap, for older apps, and is asked to keep both once this ends.
// The path is given as numbers, since PowerShell takes several kinds of quote for the end of one.
const SETUP = "$ErrorActionPreference = 'Stop'; Add-Type -AssemblyName PresentationCore, WindowsBase",
  numbersOf = (words) =>
    words
      .split("")
      .map((unit) => unit.charCodeAt(0))
      .join(","),
  inPowerShell = (path) => `(-join [char[]](${numbersOf(path)}))`;
const forWindows = (path) => `${SETUP}
$bytes = [IO.File]::ReadAllBytes(${inPowerShell(path)})
$frame = [Windows.Media.Imaging.BitmapFrame]::Create([IO.MemoryStream]::new($bytes), 'None', 'OnLoad')
$png = [Windows.Media.Imaging.PngBitmapEncoder]::new(); $png.Frames.Add($frame); $out = [IO.MemoryStream]::new(); $png.Save($out)
$data = [Windows.DataObject]::new(); $data.SetImage($frame); $data.SetData('PNG', $out, $false)
[Windows.Clipboard]::SetDataObject($data, $true)`;
const FOR_MAC = `ObjC.import("AppKit"); ObjC.import("stdlib"); // For $.exit.
function run([path]) {
  const picture = $.NSBitmapImageRep.imageRepWithContentsOfFile(path);
  if (picture.isNil()) throw new Error("This isn't a picture it can read.");
  const png = picture.representationUsingTypeProperties(4, $.NSDictionary.dictionary); // 4 is PNG.
  const board = $.NSPasteboard.generalPasteboard;
  board.clearContents;
  if (!board.setDataForType(png, "public.png")) throw new Error("The clipboard didn't take it.");
}`;
const runs = (platform, windows, mac, ...args) =>
  platform === "windows"
    ? onPc("powershell", ["-NoProfile", "-STA", "-Command", windows], { timeout: 15000 })
    : exec("osascript", ["-l", "JavaScript", "-e", mac, ...args], { timeout: 15000 });

export async function copyPicture(path, platform = window()?.platform) {
  const { code, stderr } = await runs(platform, forWindows(seenOnPc(path)), FOR_MAC, path);
  if (code !== 0) throw new Error(stderr.trim().split("\n")[0] || `It ended with code ${code}.`);
}

// The other way: what's copied goes to a file, to be put back once the clipboard was needed for something else. The PNG an app left
// there is taken as it is, since the plain bitmap has lost its see-through parts. Files copied in a folder aren't a picture.
const NONE = 3; // How both say there's no picture.
const saveWindows = (path) => `${SETUP}
if ([Windows.Clipboard]::ContainsFileDropList()) { exit ${NONE} }
$png = [Windows.Clipboard]::GetData('PNG'); $file = ${inPowerShell(path)}
if ($png -is [IO.MemoryStream]) { [IO.File]::WriteAllBytes($file, $png.ToArray()); exit 0 }
$frame = [Windows.Clipboard]::GetImage(); if (-not $frame) { exit ${NONE} }
$to = [Windows.Media.Imaging.PngBitmapEncoder]::new(); $to.Frames.Add([Windows.Media.Imaging.BitmapFrame]::Create($frame))
$out = [IO.File]::Create($file); $to.Save($out); $out.Close()`;
const SAVE_MAC = `ObjC.import("AppKit"); ObjC.import("stdlib"); // For $.exit.
function run([path]) {
  const board = $.NSPasteboard.generalPasteboard;
  if (!board.dataForType("public.file-url").isNil()) $.exit(${NONE});
  const data = board.dataForType("public.png"), tiff = board.dataForType("public.tiff");
  if (data.isNil() && tiff.isNil()) $.exit(${NONE});
  const png = data.isNil() ? $.NSBitmapImageRep.imageRepWithData(tiff).representationUsingTypeProperties(4, $.NSDictionary.dictionary) : data;
  if (!png.writeToFileAtomically(path, true)) throw new Error("Couldn't keep it.");
}`;
// Puts it back where `words`, which took its place for a moment, are what's copied still. Something copied since is left alone, so
// that's asked in the same breath: starting these tools takes long enough to copy something. Long words are told by their length
// and both ends, since a command line has no room for all of them. The ends go as numbers, since a cut can halve an emoji.
const NEWER = 4,
  ENDS = 200;
const endsOf = (words) => {
  const plain = words.replace(/\r/g, "");
  return [plain.length, plain.slice(0, ENDS), plain.slice(-ENDS)];
};
const backOnWindows = (path, words) => {
  const [length, start, end] = endsOf(words);
  return `${SETUP}
$now = [Windows.Clipboard]::GetText() -replace "\`r", ''
if ($now.Length -ne ${length} -or -not $now.StartsWith(${inPowerShell(start)}, 'Ordinal') -or -not $now.EndsWith(${inPowerShell(end)}, 'Ordinal')) { exit ${NEWER} }
${forWindows(path)}`;
};
const BACK_MAC = FOR_MAC.replace(
  "function run([path]) {",
  `function run([path, length, start, end]) {
  const said = (numbers) => String.fromCharCode(...numbers.split(","));
  const text = $.NSPasteboard.generalPasteboard.stringForType("public.utf8-plain-text");
  const now = text.isNil() ? "" : text.js.replace(/\\r/g, "");
  if (now.length !== Number(length) || !now.startsWith(said(start)) || !now.endsWith(said(end))) $.exit(${NEWER});`,
);
// Gives { path, back, drop }, or null with no picture there. `back(words)` puts it back and deletes the file, or throws and keeps it.
export async function heldPicture(platform = window()?.platform) {
  const path = `${appHome().replace(/\\/g, "/")}/held-picture-${Date.now()}.png`,
    drop = () => fs.unlink(path).catch(() => {});
  try {
    const { code } = await runs(platform, saveWindows(path), SAVE_MAC, path);
    if (code === 0) {
      const back = async (words) => {
        const { code, stderr } = await runs(
          platform,
          backOnWindows(path, words),
          BACK_MAC,
          path,
          ...endsOf(words).map((one) => (typeof one === "number" ? `${one}` : numbersOf(one))),
        );
        if (code !== 0 && code !== NEWER)
          throw new Error(stderr.trim().split("\n")[0] || `It ended with code ${code}.`);
        await drop();
      };
      return { path, back, drop };
    }
  } catch {} // The system's tool isn't there or took too long.
  await drop();
  return null;
}
