// Which docs there are, with when each was saved and how big it is. Herdr's own file calls don't say when, so the system lists them.

import { exec, home, window } from "herdr";
import { linux } from "./shared/where.js";
import * as fs from "fs/promises";
import { parseListing } from "./docs.js";
import { isSplit } from "./shared/pull-address.js";

const windows = () => !linux() && (window()?.platform === "windows" || /^[a-z]:/i.test(home()));

// Each script ends in `exit 0`, so any other code means the system didn't run it.
function listed({ code, stdout, stderr }) {
  if (code !== 0) throw new Error(stderr.trim().split("\n")[0] || `Listing the files ended with code ${code}.`);
  return parseListing(stdout);
}

// One "<bytes> <date> <time> <path>" line per file, in UTC and in the same form in every language. Null when there's anything else
// in it, like an error, a letter robocopy can't write or one that no name can have, and when two files come out under one name.
export function parseRobocopy(out) {
  const files = [],
    seen = new Set();
  for (const line of out.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const m =
      /^\s*(\d+) (\d{4})\/(\d\d)\/(\d\d) (\d\d):(\d\d):(\d\d)\t([A-Za-z]:[^":*<>?|\x00-\x1f\x7f-\uffff]+)$/.exec(line);
    if (!m) return null;
    const path = m[8].replace(/\\/g, "/");
    if (seen.has(path)) return null;
    seen.add(path);
    const [size, year, month, day, hour, minute, second] = m.slice(1).map(Number);
    if (/\.md$/i.test(path))
      files.push({
        at: Date.UTC(year, month - 1, day, hour, minute, second),
        size,
        path,
      });
  }
  return files;
}
// Windows' own copier asked only to list (/L), which it does in a quarter of the time PowerShell takes just to start. Like
// that, it leaves out hidden files and what's behind a link to a folder, but not what's in a hidden one. It says whole seconds, as macOS does. 8 and up is an error, and
// a folder that isn't there is one too.
const LIST = "/L /S /LEV:2 /XJD /XA:H /TS /FP /BYTES /NC /NDL /NJH /NJS /R:0 /W:0".split(" ");
async function robocopied(dir) {
  const { code, stdout } = await exec("robocopy", [dir.replace(/\//g, "\\"), "C:\\not-a-folder", "*.md", ...LIST]);
  if (code >= 0 && code < 8) return parseRobocopy(stdout);
  return fs.readdir(dir).then(
    () => null,
    () => [],
  );
}

// It writes a dash or a curly quote in a name as a plain one, so a doc it lists can turn out not to be there. Then this copy of the
// code asks PowerShell from there on.
let trusted = true;
export const trustNoMore = () => (trusted = false);
async function onWindows(dirs) {
  const quick = trusted ? await Promise.all(dirs.map((dir) => robocopied(dir).catch(() => null))) : [null];
  if (quick.every(Boolean)) return { files: quick.flat(), sure: false };
  const list = dirs
    .map(
      (d) =>
        `(-join [char[]](${d
          .split("")
          .map((c) => c.charCodeAt(0))
          .join(",")}))`,
    )
    .join(",");
  const script = `[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
foreach ($root in @(${list})) {
  $dirs = @($root) + @(Get-ChildItem -LiteralPath $root -Directory -Attributes !ReparsePoint -ErrorAction SilentlyContinue | ForEach-Object { $_.FullName })
  Get-ChildItem -LiteralPath $dirs -Filter *.md -File -Attributes !ReparsePoint -ErrorAction SilentlyContinue | ForEach-Object { "$([DateTimeOffset]::new($_.LastWriteTimeUtc).ToUnixTimeMilliseconds()) $($_.Length) $($_.FullName)" }
}
exit 0`;
  const files = listed(await exec("powershell", ["-NoProfile", "-Command", script]));
  // Whole seconds here too, or every doc would seem to be saved again.
  return { files: files.map((file) => ({ ...file, at: Math.floor(file.at / 1000) * 1000 })), sure: true };
}

// One `stat` for them all, since starting one for each of hundreds takes seconds. GNU's and BSD's, on macOS, ask differently, and
// both give whole seconds.
export const SCRIPT = `if stat -c %Y / >/dev/null 2>&1; then set -- -c "%Y000 %s %n" -- "$@"; else set -- -f "%m000 %z %N" -- "$@"; fi
how=$1 form=$2; shift 3
for d; do find -H "$d" -mindepth 1 -maxdepth 2 -name '.*' -prune -o -name '[!.]*.md' -type f -exec stat "$how" "$form" {} + 2>/dev/null; done; exit 0`;

// { files, sure }, where `sure` says that each name is the file's own.
export async function listing(dirs) {
  const { files, sure } = windows()
    ? await onWindows(dirs)
    : { files: listed(await exec("sh", ["-c", SCRIPT, "docs", ...dirs])), sure: true };
  return { files: files.filter(({ path }) => !isSplit(path)), sure };
}
