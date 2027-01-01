// Opens a file on this computer from a link, wherever the link was pressed: a terminal, a doc, Activity or Home. It's only ever opened to be
// read. A Markdown file goes to Docs, a picture opens large, any text goes to Files, and what Herdr can't show goes to its usual program.
//
// Only the kinds in FOR_PROGRAMS (outward.js) are handed to the system, which would run a script or an app. Any other file is shown by Files,
// which says so when it has no words in it.

import { exec, home, notify, run, window } from "herdr";
import { setShared } from "./one-read.js";
import { pictureKind } from "./doc-images.js";
import { slash } from "./doc-paths.js";
import { openDoc, openPicture } from "./open-page.js";
import { usesProgram } from "./outward.js";
import { linux, openOnPc, readdir, seenOnPc } from "./where.js";

const FILES_HANDOFF = "tc-files.open"; // What tc-files opens next (its takeHandoff).

export const goesTo = (path) =>
  path.endsWith("/")
    ? "folder"
    : /\.md$/i.test(path)
      ? "docs"
      : pictureKind(path)
        ? "picture"
        : usesProgram(path)
          ? "program"
          : "files";

// Files shows text, and one with no ending can be a file or a folder, which only a look tells.
export const mayBeFolder = (path) => goesTo(path) === "files" && !/[^/]\.[^./]+$/.test(path);

// The line a link's path ends in, as `a.js:12`, `a.js:12:3`, `a.js:5-12` or `a.js#L12`, and the path without it.
export function lineIn(link) {
  const [, path, hash, colon] =
    /^(.+?)(?:#L(\d+)(?:C\d+)?(?:-L?\d+(?:C\d+)?)?|(?<=[^:/\\]):(\d+)(?:[:-]\d+)?)$/.exec(link) ?? [];
  return path ? { path, line: Number(hash ?? colon) } : { path: link, line: null };
}
// The same with the heading or the page it goes to, which follows a file's ending, as a folder can have a # in its name.
export function partsOf(link) {
  const { path, line } = lineIn(link),
    [, file = path, section = null] = /^(.*\.[a-z0-9]+)#([^/\\]*)$/i.exec(path) ?? [];
  return { path: file, line, section: section || null };
}

// The path in a link, whichever way it's written, as `file:///C:/a%20b.md`, `C:\a b.md` or `~/a b.md`.
const plainly = (link) => {
  try {
    return /^file:/i.test(link) ? decodeURIComponent(link) : link;
  } catch {
    return link; // A lone % in a name.
  }
};
export const pathIn = (link) =>
  plainly(link)
    .replace(/^file:\/\/\/?(?=[A-Z]:|\/)/i, "")
    .replace(/^~(?=[\\/])/, home())
    .replaceAll("\\", "/");
// Whether a link names a file whole. One that starts from a folder nobody says can only be copied.
// So can one on another computer, whose host isn't asked.
export const isWhole = (link) => /^(?:[A-Z]:)?\/(?!\/)/i.test(pathIn(link));

// Another kind of address than a file's or a web page's, like `mailto:`. The name of a file beside the page looks like one with a line
// after it, `a.js:12`, and is known by the ending before that line.
export const isOtherAddress = (link) =>
  /^(?!file:)[a-z][a-z0-9+.-]+:/i.test(link) && !/^[^:/\\]+\.[^.:/\\]+:\d+(?:[:-]\d+)?$/.test(link);

const nameOf = (path) => path.replace(/\/+$/, "").split("/").at(-1),
  // Most docs are called that, so alone it says nothing.
  toldName = (path) => (nameOf(path) === "plan.md" ? path.split("/").slice(-2).join("/") : nameOf(path));

// Whether a file or a folder is missing, as far as can be told: Herdr lets a mod look only in the home folder, so one
// anywhere else isn't called missing. The folder it's in says so without reading it, in whatever case the disk has its
// name, and with its accents written either way, as a Mac takes them.
const sameName = (name) => name.normalize().toLowerCase(),
  isOutside = (e) => /granted read root/.test(e?.message ?? e);
export async function isMissing(path) {
  const bare = path.replace(/\/+$/, ""),
    at = bare.lastIndexOf("/") + 1;
  try {
    return !(await readdir(bare.slice(0, at) || "/")).some((name) => sameName(name) === sameName(bare.slice(at)));
  } catch (e) {
    return !isOutside(e);
  }
}
// Whether macOS would ask the person before anything looks at `path`, for what no press asked for. One in the same folder as `from`, a doc that's
// open, has its yes already.
const ASKED_FOR = ["downloads", "desktop", "documents", "pictures", "movies", "music", "library"];
export function isAskedFor(path, from, { home: at = home(), platform = window()?.platform } = {}) {
  const topOf = (one) => {
    const [is, own] = [one ?? "", at].map((it) => it.replaceAll("\\", "/").toLowerCase());
    return is.startsWith(`${own}/`) ? is.slice(own.length + 1).split("/")[0] : null;
  };
  return platform === "macos" && ASKED_FOR.includes(topOf(path)) && topOf(path) !== topOf(from);
}
// Which of some paths are missing for sure, with each folder read once. One that can't be read says nothing of what's in it, unless it's missing itself.
const NOT_THERE = /os error [23]\b|no such|cannot find|not found|ENOENT|ENOTDIR/i;
export const isNotThere = (e) => !isOutside(e) && NOT_THERE.test(String(e?.message ?? e));
export async function missingOf(paths) {
  const folders = new Map(),
    namesIn = (folder) =>
      folders.get(folder) ??
      folders
        .set(
          folder,
          readdir(folder).then(
            (names) => new Set(names.map(sameName)),
            (e) => (isNotThere(e) ? new Set() : null),
          ),
        )
        .get(folder),
    missing = await Promise.all(
      paths.map(async (path) => {
        const bare = path.replace(/\/+$/, ""),
          at = bare.lastIndexOf("/") + 1,
          names = bare && !/^[a-z]:$/i.test(bare) ? await namesIn(bare.slice(0, at) || "/") : null;
        return names && !names.has(sameName(bare.slice(at)));
      }),
    );
  return new Set(paths.filter((_, i) => missing[i]));
}
// Where a mod can't look, a program can still be started only in a folder.
export const isFolder = (path) =>
  readdir(path).then(
    () => true,
    (e) =>
      isOutside(e) &&
      exec("git", ["--version"], { cwd: path }).then(
        ({ code }) => code === 0,
        () => false,
      ),
  );

// PowerShell takes curly single quotes for straight ones, and any of them twice is one that's part of the name.
const quoted = (path) => `'${path.replaceAll("/", "\\").replace(/['\u2018\u2019\u201a\u201b]/g, "$&$&")}'`;
// With the system's usual program, or its folder window. Windows takes a folder's name for that of a script beside it, `setup` for
// `setup.cmd`, unless it ends in a backslash. An app on a Mac is a folder, which `open` would start, so any folder is only pointed out there.
const GONE = 3;
// On a Mac `open` goes by what a link leads to, so `guide.pdf` in a cloned repo can be a script. The file it leads to is what opens, and
// where that's of another kind, or can't be told, it's only pointed out.
async function howOnMac(path) {
  const { code, stdout } = await exec("readlink", ["-f", path], { timeout: 20000 }).catch(() => ({
      code: 1,
      stdout: "",
    })),
    real = code === 0 ? stdout.replace(/\n$/, "") : "";
  return usesProgram(real) || pictureKind(real) ? [real] : ["-R", path];
}
export async function openOutside(path, isDir = false, platform = window()?.platform) {
  if (linux()) {
    if (path.includes("\\")) return `Windows can't open a file with a backslash in its name`; // It would take that for a folder.
    return openOnPc(seenOnPc(path).replaceAll("/", "\\")).then(
      () => null,
      () => `Nothing on this computer opens ${nameOf(path)}`,
    );
  }
  const file = quoted(isDir ? `${path.replace(/\/+$/, "")}/` : path);
  const [cmd, args] =
    platform === "windows"
      ? [
          "powershell",
          [
            "-NoProfile",
            "-Command",
            `$ErrorActionPreference = 'Stop'; if (!(Test-Path -LiteralPath ${file})) { exit ${GONE} }; Invoke-Item -LiteralPath ${file}`,
          ],
        ]
      : ["open", isDir ? ["-R", path] : await howOnMac(path)];
  const { code, stderr } = await exec(cmd, args, { timeout: 20000 }).catch(() => ({ code: 1, stderr: "" }));
  if (code === 0) return null;
  return code === GONE || /does not exist/.test(stderr)
    ? `Couldn't find ${nameOf(path)}`
    : `Nothing on this computer opens ${nameOf(path)}`;
}

export function openInFiles(path, line = null) {
  const at = path.lastIndexOf("/");
  setShared(FILES_HANDOFF, { root: path.slice(0, at), path: path.slice(at + 1), line, from: "link", at: Date.now() });
  run("layout.select", { stack: "panel-body", child: "files" });
  run("layout.show", { id: "panel" });
}

// Opens it, and gives the line to say when it couldn't, or null. `path` is whole, and `section` is a heading's part of a link to a doc.
export async function openFile(path, { line = null, section = null } = {}) {
  const file = slash(path).replace(/^[a-z](?=:)/, (drive) => drive.toUpperCase()); // Else one doc is two, with its own marks each.
  if (file.startsWith("//")) return "Herdr only opens files on this computer"; // Looking for `//host/share` would sign in to that host.
  if (await isMissing(file)) return `Couldn't find ${toldName(file)}`;
  if (await isFolder(file)) return openOutside(file, true);
  const to = goesTo(file);
  if (to === "program") return openOutside(file);
  if (to === "docs") openDoc(file, section, line);
  else if (to === "picture") openPicture(file);
  else openInFiles(file, line);
  return null;
}
// The same where there's no place of its own for that line.
export async function openOrSay(path, how) {
  const says = await openFile(path, how);
  if (says) notify({ title: says, level: "info" });
}
// From a link pressed in a terminal, which Herdr runs in an engine of its own: what the panels only tell each other, like which page is up,
// isn't known there and doesn't get out of there. So it's passed on to the panels, and `openPassed` opens it as if pressed in one of them.
const PASSED = "file=";
export const passOn = (path, how) => run(`tc-docs.${PASSED}${JSON.stringify({ path, ...how })}`);
export const isPassed = (command) => command.startsWith(PASSED);
export function openPassed(command) {
  const { path, ...how } = JSON.parse(command.slice(PASSED.length));
  return openOrSay(path, how);
}
// A link by its address alone. Herdr finds no file for one that ends in a doc's heading, so that's read here.
export async function openLink(link) {
  const { path, line, section } = partsOf(pathIn(link));
  if (isWhole(link)) await openOrSay(path, { line, section });
  else notify({ title: `Couldn't find ${link}`, level: "info" });
}
