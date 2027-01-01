// A lazy file browser for a session's folder, with go-to-file, search in files and
// files you can read and make a small edit in.
//
// Modified by tc from Herdr's shipped `files` mod (version in mod.json), under
// the Apache License 2.0 (herdr-app/LICENSE in the dotfiles repo). Changes:
// - One header row, the same as tc-changes': the session picker (shared/sessions.js), a Files |
//   Search switch, and a View menu (shared/menu.js) with two switches, for wrapping and for the
//   gitignored files, which are dimmed while they show (kept in localStorage). In a panel too
//   narrow for the session's name beside them, Files and Search head that menu, whose button then
//   names the picked one.
// - From 780px, which a side panel at its usual width has, the tree or the search stays in a column
//   beside the open file, laid out as tc-changes' list beside its diff (shared/look.js). A file opened
//   from elsewhere shows in the tree, which opens to it, and with none open the folder's README
//   does. Back shows only when there's a page or Changes to go back to. Narrower, a file takes the
//   tree's place as Herdr's does.
// - Go to file: a box over the tree (Ctrl/Cmd+P while the panel has the keyboard)
//   ranks the checkout's files by name as you type (files.js, tested in
//   files.test.mjs); Up/Down pick and Enter opens. The box, and Search's, is the one our mods
//   share (shared/field.js), with an x that empties it once something is typed.
// - Search in files: `git grep` over tracked and untracked files, ignoring case,
//   with hits grouped by file, the query tinted, and a cap with a note; a file with
//   more hits than the 20 it lists reads "20+"; clicking a hit opens the file with
//   that line selected.
// - The preview has a file header with a back button, a pencil and a "…" menu with "Open in VS Code" at the
//   line. A long name cuts before it reaches them.
// - A small edit in place: the pencil or a double click turns the open file into one you can type in, and Ctrl/Cmd+S saves
//   it (editing.js, which is all of it but where it's drawn; drafts.js keeps what isn't saved, edit.js works out the words).
// - Code you read is drawn line by line (code-view.js), not in Herdr's code box, which shows nothing between or beside its
//   lines and never says how far it's scrolled. It looks the same, down to where a line wraps (code-lines.js). The box takes
//   its place only while you type, at the same spot, and gives it back there (code-place.js).
//   A file is cut at 400,000 characters. Over 100,000 the box has no colors, since they held the window for seconds. The line
//   numbers sit close to the code and off the panel's edge, as in tc-changes' diff.
// - A small square of it stands before each color the code names (shared/color-spots.js).
// - A press on a line of code says who wrote it, in a card under the line (who-wrote.js, code-card.js): its commit, the session that made
//   it and what that had been asked, which who-asked.mjs finds in this computer's activity log. From there one press opens the commit in
//   Changes, the session's doc, or the file's history, in the tree's place (history.js, side-list.js). A second press on the line, Esc, a
//   scroll or a press elsewhere takes it down.
// - Ctrl held over a name in the code, Cmd on a Mac, shows its definition's first lines and how often it's used (name-peek.js). A click goes
//   there, with its uses in the tree's place, and Back returns to the same spot. It goes by the words alone, with Git's search for the other files
//   (names.js), so nothing has to run for it, and a name it can't place has no line under it. An import's path opens that file.
// - What the project's own checks say about the open file stands under its line, in plain words, with a wavy line under the letters it's
//   about (problems.js). The type checker, the linter and Dart's analyzer are run by check-file.mjs, once a file you read has stood still for
//   a moment, never while you type, and only in a project you've told Claude Code to trust, since a linter's settings are code. A press on a
//   note shows the check's own words. The header says how many there are, and a press on that goes to the next. "Check for problems" in
//   the "…" menu does it again, and its tooltip says how the last one went.
// - Ctrl+F, Cmd on a Mac, finds in the code you're reading, in the same bar as Changes' (find-in-code.js).
// - Ctrl+P with nothing typed lists the files you had open last.
// - Ctrl+L types where the lines you picked are into this folder's session, unsent, for you to go on from.
// - Page or Code: a Markdown file opens as a page, drawn as Docs draws one (shared/page.js), with a
//   switch to its source, remembered for each file until the panel reloads. A link to another file
//   opens it here, and Back returns to the page it was on, at the same place. A search's line is
//   tinted on the page, or opens as code when the page leaves its words out, like ones in a comment.
//   A page follows its file as it changes, and says so when the file goes away. Pictures on the web are links,
//   so opening a file fetches nothing. A file over PAGE_LIMIT characters or PAGE_BLOCKS pieces opens as Code.
// - Code you're reading follows its file as it changes, with the line at the top and what you picked where they were.
// - Wrap lines: a switch in View wraps lines too long for the preview instead of
//   scrolling sideways. One setting with tc-changes' diff and every copy of either panel, kept in Herdr's shared
//   state, and on unless turned off.
// - The tree is a virtual list, and its padding sits inside the scroll.
// - A refresh due only to the timer, while the folder watch is live, reruns git
//   status but lists the open folders again only once a minute.
// - On Windows a folder in the home folder is read by Herdr itself, not by PowerShell, which takes a second to
//   start on a busy PC (ownDirectory), and a refresh lists the open folders side by side.
// - tc-changes' "Open in Files" hands over its session and file through shared state,
//   and the preview's back button then reads "Back to changes" and hands them back.
// - What Go to file and search found is counted inside the box, and nothing found is said under it, with a
//   button that clears it; those counts and the hit counts draw tabular digits (shared/figures.js).
// - Code draws in the terminal's font and weight (shared/code-font.js).
// - Look: the first panel in the approved look, which is all in shared/look.js; the rows, text box,
//   switch, buttons and menus are the shared pieces that read it (shared/row.js, field.js, buttons.js,
//   menu.js). The open file's row has a clearly stronger fill than one under the pointer, and its name
//   keeps its weight. Bare in the layout's sheet (no border, corners
//   or fill); elsewhere, as a tab, a filled background without
//   the old card's border. One text size, so a name and its details differ by color; empty,
//   loading and error lines sit in the slot of the first row of the list they stand in for
//   (shared/notice.js). The back button is the chevron, as in tc-changes; a
//   pressed control takes the selected color, a press response that moves nothing; a file's
//   change mark sits in a fixed 14px slot, so names don't shift when one comes or goes. The
//   header is padded 6px, not Herdr's 14, and so is the file header, so their chips and
//   buttons share the rows' edges below.
// - Holding still: while a folder loads, the Go to file box shows as it did on this
//   folder's last visit (and assumes a checkout for a folder not seen yet), so the tree
//   doesn't jump when git answers.
// - Commands for keys.json or `herdr-app do tc-files.<command>`: quick-open,
//   quick-open=<text>, search, search=<text>, show-files, show-search,
//   toggle-ignored, toggle-wrap, open=<path>[:line], back, find, find=<text>, edit, save, open-editor,
//   show-page, show-code, next-session, prev-session; and debug-delay=<ms>, a test tool that holds each
//   folder listing and file read that long so the loading state can be shot (send it
//   while the panel shows: a hidden one drops it).
//   The refresh icon and the file kinds' are in the list all our panels share (herdr-app/icons.mjs).
// - A file's icon says what kind it is, in the tree, Go to file and Search (KINDS in files.js), and an
//   open folder's is drawn open, tipping there as its files slide in. On Windows a listing has what's in
//   its folders too (AHEAD), so a press on one has them at once.
// - The file header reads name first, then its folder, dim, as tc-changes' does. A long name cuts in
//   the middle and a folder at its start, so siblings with a long
//   shared start keep the ends that tell them apart. Go to file cuts a name too long for its
//   row whole, without its marks; one that fits keeps them, and should it still run over,
//   its longest plain run gives way, never a one-letter mark (which left no ellipsis).
// - `herdr-app check` renders the first load only: its 500ms timer and command loop start
//   in a live window, so the check has no task left waiting to report as stranded.

import { View, div, svg } from "gpui-kit";
import {
  v_flex,
  h_flex,
  Editor,
  EditorState,
  InputState,
  v_virtual_list,
  ScrollHandle,
  VirtualListScrollHandle,
} from "gpui-base";
import {
  spaces,
  panes,
  exec,
  home,
  readTextFile,
  theme,
  settings,
  window,
  nextCommand,
  shared,
  props,
  run,
  checking,
} from "herdr";
import { keepBoxes } from "./shared/one-box.js";
import { focused, setShared, terminals } from "./shared/one-read.js";
import { readdir } from "fs/promises";
import {
  kindOf,
  rankFiles,
  namesFile,
  isIgnored,
  parseGrep,
  grepPlan,
  matchRanges,
  hitText,
  lineNow,
  lineRange,
  editorCommand,
  wslAddress,
  LIMITS,
} from "./files.js";
import {
  machineOf,
  basename,
  isAgent,
  savedRoots,
  resolveRoots,
  sessionList,
  SessionPicker,
  PICKER_FLOOR,
} from "./shared/sessions.js";
import { figures, figuresPx } from "./shared/figures.js";
import { byName, count, thousands } from "./shared/format.js";
import { drawnPx, folderIn, textPx, overflows } from "./shared/lines.js";
import { failed, notice, quoted, trouble } from "./shared/notice.js";
import { iconButton, textButton, toggleButton, switcher, switchPx } from "./shared/buttons.js";
import { pressed } from "./shared/counted.js";
import { Menu, MENU_BUTTON_PX } from "./shared/menu.js";
import { statusColor } from "./shared/status.js";
import { saysIn } from "./shared/link-says.js";
import {
  literal,
  pageOf,
  pieceLines,
  resolvePath,
  sectionIn,
  sectionLink,
  withoutAddresses,
} from "./shared/markdown.js";
import {
  TEXT_WIDTH,
  pageFont,
  titled,
  titleSize,
  drawPiece,
  showsImage,
  markedWords,
  topsOf,
  scrollToTop,
  Pieces,
  SectionLinks,
  CodeButtons,
} from "./shared/page.js";
import { textLayout } from "./shared/reading-font.js";
import { COVERED, PlainPairs } from "./shared/pairs.js";
import { atMost } from "./shared/at-most.js";
import { codeBeside, codeFont, codeWords, codeWordsPx } from "./shared/code-font.js";
import { imageCopier, pictureIn, sameSize, waits } from "./shared/doc-images.js";
import {
  codeColors,
  WORDS_TALL,
  TEXT,
  ROW,
  BAR,
  BESIDE_AT,
  SIDE_WIDTH,
  listColumn,
  layoutAt,
  ICON,
  dress,
  lookOf,
  mix,
  textStyle,
  titleLine,
  FADE,
  onSelected,
  distance,
  EDGE,
} from "./shared/look.js";
import { uiFont } from "./shared/interface-font.js";
import { PANE_STRIP } from "./shared/folded.js";
import { row as listRow } from "./shared/row.js";
import { panelInSight } from "./shared/sidebar.js";
import { field } from "./shared/field.js";
import { KeepTyping } from "./shared/keep-typing.js";
import { HeldList } from "./shared/held-list.js";
import { panelKeys, Motion, NEXT, foldArrow, folderIcon, lights } from "./shared/motion.js";
import { offersCopy } from "./shared/open-menu.js";
import { goesTo, isFolder, isOtherAddress, mayBeFolder, openFile, partsOf } from "./shared/open-file.js";
import { pressPull } from "./shared/open-pull.js";
import { openOut, outArrow } from "./shared/outward.js";
import { changeFrom, openChange } from "./shared/open-changes.js";
import { pathTip } from "./shared/tip-face.js";
import { CODE_ROUND, marksLayer, softly } from "./shared/soft-marks.js";
import { tipOn, tipRoom } from "./shared/tip.js";
import { findKey } from "./shared/shortcut.js";
import { find as sessionAt, typeInto } from "./shared/type-into.js";
import { ROWS } from "./shared/skeleton.js";
import { Waits, codeBars, pageBars, rowBars } from "./shared/waits.js";
import { Widths } from "./shared/widths.js";
import { watchedPath } from "./shared/watched-path.js";
import { scrollBar } from "./shared/scroll-bar.js";
import { nameTabPane, openedOn } from "./shared/panel-tab.js";
import { pastes } from "./shared/paste.js";
import { drafts, isUnsaved, loadDrafts, samePath } from "./drafts.js";
import { CodePlace } from "./code-place.js";
import { CodeView, LEFT, TOP, codePitch } from "./code-view.js";
import { lastChanged, stretch } from "./edit.js";
import { Editing, unsavedDot, wasOpen } from "./editing.js";
import { History } from "./history.js";
import { Problems } from "./problems.js";
import { FindInCode } from "./find-in-code.js";
import { NamePeek } from "./name-peek.js";
import { SideList } from "./side-list.js";
import { WhoWrote } from "./who-wrote.js";
import { chooses, copiesPlainly } from "./shared/pretty.js";
import { linux, openOnPc, watchFolder } from "./shared/where.js";

// The panels share data in one VM, but their host tasks belong to separate copies.
const scans = (globalThis[Symbol.for("herdr.repoStatus.v2")] ??= new Map());

async function repoStatus(root, on, { after, visiting, urgent, allowInactive }, cx, current) {
  const repo = JSON.stringify([on, root]),
    now = Date.now();
  for (const [key, scan] of scans) {
    if (scan.pollAt <= now || (!scan.pollAt && scan.task.is_done())) scans.delete(key);
  }
  while (current()) {
    let scan = scans.get(repo);
    const pending = scan && !scan.pollAt && !scan.task.is_done();
    const reusable =
      scan?.status?.code === 0 &&
      Date.now() < scan.pollAt &&
      (scan.started >= after || (!urgent && Date.now() < scan.watchAt));
    if (!reusable && (!pending || (visiting && scan.started !== undefined && scan.started < after))) {
      if (!allowInactive && window()?.active === false) return null;
      const next = {};
      next.task = cx.spawn(async (cx) => {
        await cx.sleep(25); // Let both listeners for a watch batch join before starting Git.
        if (!allowInactive && window()?.active === false) return;
        next.started = Date.now();
        try {
          next.status = await exec(
            "git",
            [
              "--no-optional-locks",
              "-c",
              "core.fsmonitor=false",
              "status",
              "--porcelain=v1",
              "-z",
              "--no-renames",
              "--untracked-files=all",
            ],
            { cwd: root, on },
          );
        } catch (error) {
          next.error = error;
        } finally {
          const finished = Date.now(),
            duration = finished - next.started;
          const delay = duration < 500 ? 0 : Math.min(60000, 5 * duration);
          next.watchAt = finished + delay;
          next.pollAt = finished + Math.max(10000, delay);
          if (next.status?.code !== 0 && scans.get(repo) === next) scans.delete(repo);
        }
      });
      scans.set(repo, next);
      scan = next;
    }
    // Resume through our own host task, so another copy's close cannot cancel our follow-up work.
    while (current() && !scan.pollAt && !scan.task.is_done()) await cx.sleep(50);
    if (!current()) return null;
    if (!scan.pollAt) continue; // The scanning copy closed or reloaded.
    return scan;
  }
  return null;
}

// The mark before a file's name, by what kind of file it is (KINDS in files.js). On the picked or open
// row its gray is the look's stronger one, as in the row's other details.
const fileIcon = (name, t, on = false) => {
  const { icon, color, gray } = kindOf(name),
    quiet = on ? lookOf(t).faint : t.dim;
  return svg(`mods/tc-files/${icon}.svg`)
    .size(ICON)
    .flex_none()
    .text_color(gray ? mix(t[color], quiet, gray) : color ? t[color] : quiet);
};
// A path under a root, without doubling the slash a root like "C:/" or "/" already ends in.
const under = (root, path) => `${root.endsWith("/") ? root : root + "/"}${path}`;
// What sits before a file's name: its folder, with a trailing slash.
const folderOf = (path) => (path.includes("/") ? path.slice(0, path.lastIndexOf("/") + 1) : "");
// Windows, where VS Code installs a .cmd launcher. A drive-letter home too,
// since tc-changes found os.platform() doesn't say win32 here.
const onWindows = () => window()?.platform === "windows" || /^[a-z]:[\\/]/i.test(home());

// Code lines sit as close as the terminal's rows and tc-changes' diff rows: 18px for 14px
// text at terminal_line_height 1 (the pitch tc-changes measured).

// Wrapping long lines is one setting with tc-changes' diff, kept in Herdr's shared state so every
// copy of both panels follows it; on unless turned off, as there (WRAP_KEY in its diff.js).
const WRAP_KEY = "tc.wrapLines";
const wrapping = () => shared(WRAP_KEY) !== false;

// Highlighting runs on the UI thread at about 6 ms per KB of code (an 85 KB file held the
// window for half a second, a 400 KB one for five), so longer files show as plain text.
const HIGHLIGHT_LIMIT = 100000;
// The theme's colors for code, the same as tc-changes' diff uses.
// The editor's own colors for the kinds left out are made for a dark page, too pale on a light one.
const syntaxColors = (t) => {
  const { plain, ...code } = codeColors(t);
  return { ...code, "string.escape": code.string, boolean: code.constant, operator: plain, punctuation: plain };
};
const isMarkdown = (path) => /\.(md|markdown)$/i.test(path);
const PAGE_LIMIT = 200000;
// Each draw has the whole page, which takes up to 36ms at this many pieces, and Herdr stops one past about 50ms.
const PAGE_BLOCKS = 800;
const copyImage = imageCopier("files-images"); // Apart from Docs' copies, since each starts by emptying its folder.
const LANG = {
  ts: "js",
  tsx: "js",
  mts: "js",
  cts: "js",
  jsx: "js",
  mjs: "js",
  toml: "yaml",
  jsonc: "json",
  svelte: "html",
  vue: "html",
};
const PER_FOLDER = 500,
  TOTAL = 5000;
// The least room worth showing a dim folder in, as tc-changes keeps.
const FOLDER_MIN = 40;
// The gap between a name and its folder, as there.
const FOLDER_GAP = 8;
const TREE_PAD = 6; // Around the rows, inside their scroll.
const UNSAVED_MAX = 4; // Rows for files with unsaved words before those scroll.
// The VS Code button: 8px padding each side, its words, a gap and the arrow.
const switchWidth = () => switchPx(["Page", "Code"]);
// What a text box's line, padding, icon, x and gaps take of the panel, and the least it leaves for the words.
const BOX_TAKES = 79,
  QUERY_MIN = 100;
const VIEWS = { files: "Files", search: "Search" };
// The header's gap, as in tc-changes.
const HEADER_GAP = 8;
// Go to file reads the checkout's file list again when it's older than this.
const LIST_TTL = 15000;
// The tree lists its open folders again at least this often, even with a quiet folder watch.
const RELIST_TTL = 60000;
// A test tool: `herdr-app do tc-files.debug-delay=3000` holds every folder listing and file
// read that long, so a screenshot can catch the loading state; `debug-delay=0` ends it.
const debugDelay = () => Number(localStorage.getItem("tc.debug.delay")) || 0;
// What tc-changes' "Open in Files" leaves for this panel: it reads this once.
const HANDOFF = "tc-files.open";
// What "Back to changes" leaves for tc-changes: the session and file to show again.
const BACK_HANDOFF = "tc-changes.back";
// Reads write nothing under .git, so the folder watch doesn't see the panel's own git calls.
const READ = ["--no-optional-locks", "-c", "core.fsmonitor=false"];

// Starting PowerShell takes about 350ms here, and three times that on a busy PC, so one listing also has what is
// `inside` each of its first folders. A press on one of those then has its files at once, and they open along with its
// arrow.
const AHEAD = 40;
// How many open folders are listed at the same time in a refresh.
const LISTED_AT_ONCE = 6;
// In each piece's id, as in a doc's page: Herdr doesn't say the size of one it knew before a reload.
const LOADED = Date.now();
// Herdr reads a folder itself in a few milliseconds, with no program, but only in the home folder. It calls a link to a
// folder a file, so each file is read as a folder too, and says it isn't one. That takes about 2ms, so past ASKED files
// only the ones that could be a folder by name are asked, and past that many of those it's left to PowerShell, which
// knows at once. What's listed ahead goes by names alone, since it's listed again when it opens. `each` runs the asking, so many at
// a time over a whole refresh, which can come to thousands (atMost).
const ASKED = 100;
const NO_FOLDER = /os error 267\b|\bENOTDIR\b/;
async function ownDirectory(path, each, ahead = AHEAD) {
  const at = path.replace(/(?<!:)[\\/]+$/, ""), // C: alone is the folder the app was started in.
    linked = /[\\/]node_modules([\\/]|$)/i.test(at),
    entries = [];
  for (const entry of await each(() => readdir(at, { withFileTypes: true })))
    if (entry.name.toLowerCase() !== ".git") entries.push({ name: entry.name, dir: entry.isDirectory() });
  const files = entries.filter((entry) => !entry.dir),
    all = ahead > 0 && files.length <= ASKED,
    unsure = files.filter((entry) => all || linked || !namesFile(entry.name));
  if (unsure.length > (ahead ? ASKED : 10)) throw new Error("Too many to ask about");
  await Promise.all(
    unsure.map(async (entry) => {
      try {
        await each(() => readdir(`${at}/${entry.name}`));
        entry.dir = true;
      } catch (e) {
        // Otherwise it's a link to nowhere, or out of the home folder, where PowerShell can follow it.
        if (!NO_FOLDER.test(String(e))) throw e;
      }
    }),
  );
  // Folders first and by name, as PowerShell has them, since only so many are shown.
  if (entries.length > PER_FOLDER) entries.sort((a, b) => (a.name.toUpperCase() < b.name.toUpperCase() ? -1 : 1));
  const folders = entries.filter((entry) => entry.dir),
    some = [...folders, ...entries.filter((entry) => !entry.dir)].slice(0, PER_FOLDER + 1);
  await Promise.all(
    folders.slice(0, ahead).map(async (entry) => {
      entry.inside = await ownDirectory(`${at}/${entry.name}`, each, 0).catch(() => undefined);
    }),
  );
  return some;
}

async function directory(path, on, each = atMost()) {
  const windowsDirectory = async () => {
    // Windows PowerShell otherwise uses the console code page; exec decodes UTF-8.
    // Links keep directory attributes even when dangling; check their target.
    // Other reparse points (OneDrive's folders) have no LinkType and are folders.
    // PowerShell reads curly single quotes as quotes too, so they're doubled like '.
    const r = await exec(
      "powershell",
      [
        "-NoProfile",
        "-Command",
        "[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false); & { param($p) function list($p) { @(Get-ChildItem -LiteralPath $p -Force -ErrorAction Stop | Where-Object Name -ne '.git' | Select-Object -First 501 | ForEach-Object { @{ name=$_.Name; dir=($_.PSIsContainer -and (-not ($_.Attributes -band [IO.FileAttributes]::ReparsePoint) -or -not $_.LinkType -or ($_.Target -and [IO.Directory]::Exists(([IO.Path]::Combine([IO.Path]::GetDirectoryName($_.FullName), $_.Target[0])))))) } }) }; $all = @(list $p); foreach ($e in @($all | Where-Object { $_.dir } | Select-Object -First " +
          AHEAD +
          ")) { try { $e.inside = @(list (Join-Path $p $e.name)) } catch {} }; $all | ConvertTo-Json -Compress -Depth 4 } '" +
          path.replace(/['‘’‚‛]/g, "$&$&") +
          "'",
      ],
      { on },
    );
    if (r.code !== 0) throw new Error(r.stderr || `Listing it ended with code ${r.code}.`);
    const result = JSON.parse(r.stdout || "[]");
    return Array.isArray(result) ? result : [result];
  };
  if (!on && window()?.platform === "windows" && !settings()?.wsl)
    return ownDirectory(path, each).catch(windowsDirectory);
  const script =
    'n=0; for p in "$1"/* "$1"/.[!.]* "$1"/..?*; do [ -e "$p" ] || [ -L "$p" ] || continue; name=${p##*/}; [ "$name" = .git ] && continue; if [ -d "$p" ]; then kind=d; else kind=f; fi; printf "%s\\0%s\\0" "$kind" "$name"; n=$((n+1)); [ "$n" -gt 500 ] && break; done; test -d "$1"';
  let r;
  try {
    r = await exec("sh", ["-c", script, "files", path], { on });
  } catch (e) {
    if (on && String(e).includes("cannot start sh: program not found")) return windowsDirectory();
    throw e;
  }
  if (r.code !== 0) throw new Error(r.stderr || `Listing it ended with code ${r.code}.`);
  const fields = r.stdout.split("\0"),
    out = [];
  for (let i = 0; i + 1 < fields.length; i += 2) out.push({ name: fields[i + 1], dir: fields[i] === "d" });
  return out;
}

const UNREADABLE = "Couldn't show this file. It may be binary or too large.";
// Why a file's text can't be shown, or null when it can. A read gives null for a file that isn't there.
const whyNot = (text) =>
  text === null ? "This file is no longer available" : text.includes("\0") ? "Binary file, no text to show" : null;

// Whether a page leaves out the words a search found on a line of its file, like ones in a comment or in where a link goes.
function leavesOut({ line, mark }, { title, titleLine, blocks, body, above }) {
  const says =
    line === titleLine
      ? title
      : line <= above
        ? (blocks[0]?.rows ?? []).map((row) => row.join(": ")).join("\n")
        : (body.split("\n")[line - 1 - above] ?? "");
  const piece = blocks[pieceLines({ blocks, body, above }).findLastIndex((start) => start <= line)],
    shown = line <= above || piece?.kind === "code" ? says : withoutAddresses(says);
  return !shown.toLowerCase().includes(mark.toLowerCase());
}

// The files opened last in each folder, newest first, for Go to file.
const LAST = "lastOpen",
  LAST_MOST = 8,
  LAST_FOLDERS = 30;
const allOpened = () => {
  try {
    const all = JSON.parse(localStorage.getItem(LAST));
    return Array.isArray(all) ? all : [];
  } catch {
    return [];
  }
};
const lastOpen = (root) => allOpened().find((one) => one.root === root)?.paths ?? [];
function keepOpened(root, path) {
  if (!root || /^(?:[a-z]:)?[\\/]/i.test(path)) return;
  const paths = [path, ...lastOpen(root).filter((one) => one !== path)].slice(0, LAST_MOST),
    others = allOpened().filter((one) => one.root !== root);
  localStorage.setItem(LAST, JSON.stringify([{ root, paths }, ...others].slice(0, LAST_FOLDERS)));
}
const keeps = new KeepTyping("tc-files"); // What's typed stays through a reload.

export default class Files extends View {
  init(_props, cx) {
    this.motion = new Motion();
    this.pairs = new PlainPairs();
    this.waits = { tree: new Waits(), matches: new Waits(), file: new Waits(), results: new Waits() };
    this.still = new HeldList();
    this.saved = new Map();
    this.repos = new Map();
    this.roots = savedRoots();
    this.picker = new SessionPicker(cx);
    this.viewMenu = new Menu("view-menu", cx);
    this.fileMenu = new Menu("file-menu", cx);
    this.edit = new Editing(this, keeps);
    this.who = new WhoWrote(this);
    this.names = new NamePeek(this);
    this.problems = new Problems(this);
    this.find = new FindInCode(this, keeps);
    this.side = new SideList(this);
    this.history = new History(this);
    this.pinned = null;
    this.pressAt = null; // When the press was whose folder it stays on, or null.
    this.handle = cx.focus_handle();
    this.entries = new Map();
    this.folders = new Set();
    this.pending = new Set();
    this.marks = {};
    this.ignored = new Set();
    this.view = localStorage.getItem("view") === "search" ? "search" : "files";
    this.hideIgnored = localStorage.getItem("hideIgnored") === "true";
    this.width = props()?.bare === true ? (shared(SIDE_WIDTH) ?? 0) : 0;
    this.widening = new Widths();
    this.wasColumned = this.columned();
    this.treeScroll = VirtualListScrollHandle.new();
    this.unsavedScroll = ScrollHandle.new();
    this.searchScroll = VirtualListScrollHandle.new();
    this.quick = "";
    this.quickAt = 0;
    this.list = null;
    this.matchScroll = VirtualListScrollHandle.new();
    this.query = "";
    this.results = null;
    this.page = null;
    this.pagesOpened = 0;
    this.asCode = new Set();
    this.links = new SectionLinks((block) =>
      sectionLink(this.page?.title ?? basename(this.file.path), block.text, this.file.abs),
    );
    this.near = new Pieces();
    this.drawnAt = null;
    this.swept = { on: false, pieces: new Set() };
    this.codeButtons = new CodeButtons(new SectionLinks((words) => words));
    this.quickInput = InputState.new({ placeholder: "Go to file" });
    this.quickInput.on("change", (_e, cx) => {
      this.setQuick(this.quickInput.value(), cx);
      cx.notify();
    });
    this.quickInput.on("submit", (_e, cx) => {
      const m = this.matches()[this.quickAt];
      if (m) this.show({ path: m.path }, cx);
      cx.notify();
    });
    const typing = (input, view) =>
      keeps.on(input, () => ({
        view,
        pinned: this.pinned,
        lastFocus: this.lastFocus,
        searched: this.results?.query === this.query,
      }));
    this.quickInput.on("focus", (_e, cx) => {
      this.quickFocused = true;
      typing(this.quickInput, "files");
      this.loadList(cx);
      cx.notify();
    });
    this.quickInput.on("blur", (_e, cx) => {
      this.quickFocused = false;
      keeps.off(this.quickInput);
      // A press on one of them takes the keyboard first.
      if (this.recalls)
        cx.timer.after(400, (cx) => {
          if (this.quickFocused) return;
          this.recalls = null;
          cx.notify();
        });
      cx.notify();
    });
    this.searchInput = InputState.new({ placeholder: "Search in files, Enter to search" });
    this.searchInput.on("change", (_e, cx) => {
      this.query = this.searchInput.value();
      cx.notify();
    });
    this.searchInput.on("submit", (_e, cx) => this.search(cx));
    this.searchInput.on("focus", (_e, cx) => {
      this.searchFocused = true;
      typing(this.searchInput, "search");
      cx.notify();
    });
    this.searchInput.on("blur", (_e, cx) => {
      this.searchFocused = false;
      keeps.off(this.searchInput);
      cx.notify();
    });
    if (props()?.bare !== true) this.lastFocus = openedOn("tc-files");
    // A reload in the middle of an edit opens its file again, in the folder it was open in.
    const left = checking() ? null : wasOpen();
    if (left) this.saved.set(left.key, { folders: [], file: { ...left.file, editing: true, takes: true } });
    this.takeHandoff();
    this.wasTyping = checking() ? null : keeps.back();
    if (this.wasTyping && keeps.mine(this.wasTyping)) this.typeOn(cx);
    else this.refresh(cx);
    // herdr-app check tears the view down after its first render and reports a timer or
    // command loop still waiting as stranded, so a check renders the first load only.
    if (checking()) return;
    cx.spawn(async (cx) => {
      await loadDrafts((ms) => cx.sleep(ms));
      if (drafts().length) cx.notify();
    });
    cx.timer.every(500, (cx) => {
      resolveRoots(this, cx);
      this.edit.tick(cx);
      this.problems.tick(cx);
      this.refreshIfDue(cx);
      this.picker.menu.closeIfLeft(cx);
      this.viewMenu.closeIfLeft(cx);
      this.fileMenu.closeIfLeft(cx);
      if (props()?.bare !== true && this.root) nameTabPane("tc-files", basename(this.root));
    });
    cx.spawn(async (cx) => {
      for (;;) {
        const command = String(await nextCommand()).replace(/^tc-files\./, "");
        try {
          this.runCommand(command, cx);
        }
        // A command that throws mustn't end the loop that listens for the rest.
        catch (e) {
          console.log(`tc-files: ${command} failed: ${e?.message ?? e}`);
        }
        cx.notify();
      }
    });
  }

  runCommand(command, cx) {
    if (command === "next-session") this.step(1, cx);
    else if (command === "prev-session") this.step(-1, cx);
    else if (command === "quick-open") this.openQuick(undefined, cx);
    else if (command.startsWith("quick-open=")) this.openQuick(command.slice(11), cx);
    else if (command === "search") this.openSearch(undefined, cx);
    else if (command.startsWith("search=")) this.openSearch(command.slice(7), cx);
    else if (command === "show-files" || command === "show-search") this.setView(command.slice(5), cx);
    else if (command === "toggle-ignored") this.toggleIgnored();
    else if (command === "toggle-wrap") setShared(WRAP_KEY, !wrapping());
    else if (command.startsWith("open=")) {
      const [, path, line] = command.slice(5).match(/^(.*?)(?::(\d+))?$/);
      this.show({ path, line: line ? Number(line) : null }, cx);
    } else if (command === "show-page" || command === "show-code") this.showAs(command.slice(5), cx);
    else if (command === "back") this.goBack(cx);
    else if (command === "find") this.find.start(cx);
    else if (command.startsWith("find=")) this.find.start(cx, command.slice(5));
    else if (command === "edit") this.edit.start(cx);
    else if (command === "save") cx.spawn((cx) => this.edit.save(cx));
    else if (command === "open-editor") this.openInEditor(cx);
    else if (command.startsWith("debug-delay="))
      localStorage.setItem("tc.debug.delay", String(Number(command.slice(12)) || 0));
  }

  // What was being typed as the panel was reloaded goes on, in the same session's folder.
  typeOn(cx) {
    const typed = this.wasTyping;
    if (!typed || typed.to) return;
    if (typed.waits) {
      const { file } = this;
      // Its file never came, or another was opened meanwhile. The words are kept, for when it opens again.
      if (keeps.overdue(typed) || !file || !samePath(file.abs, typed.was.editing.abs)) {
        this.edit.keepCut(typed, cx);
        keeps.give(typed);
      }
      return;
    }
    if (!keeps.claim(typed)) {
      this.wasTyping = null;
      return;
    } // It was in another tab.
    const { view, pinned, lastFocus, searched, editing } = typed.was;
    Object.assign(this, { view, pinned, lastFocus });
    if (view === "search" && searched) this.query = typed.input.value(); // Its results were up, so the folder is searched again.
    this.refresh(cx);
    if (editing) {
      typed.waits = true; // For its file to be read (show).
      if (!this.file || !samePath(this.file.abs, editing.abs))
        this.show({ ...editing, editing: true, takes: true }, cx);
    } else if (view === "search")
      keeps.give(typed, this.searchInput, (words) => {
        this.query = words;
      });
    else
      keeps.give(typed, this.quickInput, (words) => {
        if (words !== this.quick) this.setQuick(words, cx);
      });
    cx.notify();
  }

  // Wide enough, the tree or a search stays in a column beside the open file; else the file takes its place.
  columned() {
    return this.width >= BESIDE_AT;
  }
  listWidth() {
    return this.columned() ? listColumn(this.width) - 1 : this.width;
  } // The column's own line.
  fileWidth() {
    return this.columned() ? this.width - listColumn(this.width) : this.width;
  }
  // A folder's README opens by itself only in the empty space beside the tree.
  fileShown() {
    return this.file && !(this.file.byItself && !this.columned()) ? this.file : null;
  }

  // The folder shown: the pinned session's, else the focused pane's.
  location() {
    // Opened from what a press shows in Changes: that folder, for as long as the press lasts.
    const press = changeFrom(this.pressAt);
    if (press) return { cwd: press.folder, on: press.on ?? null, target: press.target };
    if (this.pinned) {
      const t = terminals().find((t) => t.address === this.pinned);
      if (isAgent(t) && t.cwd) return { cwd: t.cwd, on: machineOf(t.address), target: t.address };
      this.pinned = null; // It ended: fall back to following focus.
    }
    const space = spaces().find((s) => s.active),
      f = focused();
    if (f?.isComing && this.lastFocus) return this.lastFocus; // A window just opened over the page, and what's in it is known in a frame.
    const pane = f?.pane ? panes().find((p) => p.pane === f.pane) : null;
    // A mod pane has no folder: keep showing the terminal focused before it.
    if (pane?.mod && this.lastFocus) return this.lastFocus;
    const on = f?.pane === null ? machineOf(f.terminal) : (space?.machine ?? null);
    this.lastFocus = { cwd: pane?.cwd || f?.cwd || space?.folder, on, target: f?.terminal ?? null };
    return this.lastFocus;
  }

  key() {
    const { cwd, on } = this.location();
    return JSON.stringify({ cwd, on });
  }

  // The machine a file is on, null for this one.
  onOf(file) {
    return file?.here ? null : this.on;
  }

  // tc-changes' "Open in Files" leaves its session and file; a fresh one is taken once.
  // The file opens now when that folder is already shown, else once refresh visits it.
  takeHandoff(cx) {
    const handoff = shared(HANDOFF);
    if (!handoff) return;
    setShared(HANDOFF, null);
    if (Date.now() - handoff.at > 10000) return;
    const linked = handoff.from === "link"; // To a file on this computer whatever folder is shown. That stays, and so does a pinned session.
    if (!linked) this.pressAt = handoff.press ?? null;
    if (!linked && !this.pressAt) this.pinned = handoff.pinned ?? null;
    if (handoff.location && !handoff.press) this.lastFocus = handoff.location;
    // A file from tc-changes' file header remembers where it came from, so Back returns there.
    const back =
      handoff.from === "changes"
        ? {
            pinned: handoff.pinned ?? null,
            location: handoff.location ?? null,
            path: handoff.path,
            revealed: Boolean(handoff.revealed),
            tab: handoff.tab ?? null,
          }
        : null;
    const { path, line = null, section = null } = handoff,
      want = { abs: under(handoff.root, path), path, line, section, back },
      key = this.key();
    if (linked) {
      const root = this.context?.key === key && this.root ? under(this.root.replace(/\\/g, "/"), "") : null,
        inRoot = root && want.abs.toLowerCase().startsWith(root.toLowerCase());
      Object.assign(want, { here: true, path: inRoot ? want.abs.slice(root.length) : want.abs });
    }
    // Back from a handed-over file goes to the tree, not to an old search or Go to file matches.
    this.view = "files";
    localStorage.setItem("view", "files");
    this.quick = "";
    this.quickInput.set_value("");
    if (cx && this.context?.key === key) this.show(want, cx);
    else this.wantOpen = { ...want, key };
  }

  sessions() {
    return sessionList(this.roots);
  }

  pin(address, cx) {
    this.pressAt = null;
    this.pinned = address;
    this.refresh(cx);
    cx.notify();
  }

  // The session you pinned, which waits while a press's folder is shown.
  picked() {
    return changeFrom(this.pressAt) ? null : this.pinned;
  }
  // Moves through "Follow the active pane" and then each session, wrapping.
  step(by, cx) {
    const order = [null, ...this.sessions().map((s) => s.address)];
    const at = Math.max(0, order.indexOf(this.picked()));
    this.pin(order[(at + by + order.length) % order.length], cx);
  }

  setView(view, cx) {
    this.side.close();
    this.view = view;
    localStorage.setItem("view", view);
    if (!this.columned()) this.show(null, cx);
    if (view === "search" && this.searchAgain && this.isRepo && cx) {
      this.searchAgain = false;
      this.search(cx);
    }
  }

  toggleIgnored() {
    this.hideIgnored = !this.hideIgnored;
    localStorage.setItem("hideIgnored", String(this.hideIgnored));
  }

  openQuick(text, cx) {
    this.side.close();
    if (this.view !== "files" || (this.fileShown() && !this.columned())) this.setView("files", cx);
    if (text !== undefined) {
      this.quickInput.set_value(text);
      this.setQuick(text, cx);
    }
    if (!this.quick && cx) this.recall(cx);
    this.quickInput.focus();
  }

  openSearch(text, cx) {
    this.side.close();
    if (this.view !== "search" || (this.fileShown() && !this.columned())) this.setView("search", cx);
    if (text !== undefined) {
      this.searchInput.set_value(text);
      this.query = text;
      this.search(cx);
    }
    this.searchInput.focus();
  }

  // The files you had open last in this folder, before the one that's open, until you type or go elsewhere.
  recall(cx) {
    const isThere = this.list?.context === this.context && !this.list.failed ? new Set(this.list.paths) : null,
      last = lastOpen(this.root).filter((path) => path !== this.file?.path && (isThere?.has(path) ?? true));
    this.recalls = last.length ? last.map((path) => ({ path, hits: [] })) : null;
    this.quickAt = 0;
    cx.notify();
  }

  setQuick(text, cx) {
    this.recalls = null;
    this.quick = text;
    this.quickAt = 0;
    this.matchScroll.scroll_to_item(0);
    if (text.trim()) this.loadList(cx);
    this.matches(); // Ranked here, since in a big checkout it takes longer than a draw may.
  }

  // Empty again, a box shows what it did before anything was typed: the tree, or what Search looks through.
  clearQuick(cx) {
    this.quickInput.set_value("");
    this.setQuick("", cx);
  }
  clearSearch(cx) {
    this.searchInput.set_value("");
    this.query = "";
    this.results = null;
    cx.notify();
  }

  // The checkout's files under the shown folder, for Go to file, read again when stale.
  loadList(cx) {
    const context = this.context;
    if (!cx || !context || !this.isRepo || this.listing) return;
    if (this.list?.context === context && Date.now() - this.list.at < LIST_TTL) return;
    this.listing = true;
    cx.spawn(async (cx) => {
      try {
        const r = await exec("git", [...READ, "ls-files", "-co", "--exclude-standard", "-z"], {
          cwd: context.cwd,
          on: context.on,
        });
        if (!this.current(context)) return;
        const said = r.code === 0 ? r.stdout : null;
        // The same files as last time keep their list, and what was worked out from it.
        if (said !== null && this.list?.context === context && this.list.said === said) this.list.at = Date.now();
        // A file in a merge conflict is listed once for each side.
        else if (said !== null)
          this.list = { context, at: Date.now(), said, paths: [...new Set(said.split("\0").filter(Boolean))] };
        else this.list = { context, at: Date.now(), paths: [], failed: true };
        this.matches();
      } catch {
        // Recorded like a list, so the retry waits out LIST_TTL instead of running every frame.
        if (this.current(context)) this.list = { context, at: Date.now(), paths: [], failed: true };
      } finally {
        this.listing = false;
        cx.notify();
      }
    });
  }

  matches() {
    if (this.recalls) return this.recalls;
    if (!this.quick.trim() || this.list?.context !== this.context) return [];
    if (this.ranked?.query !== this.quick || this.ranked.list !== this.list) {
      // One past the limit, so the count can tell "50+" from exactly 50.
      const ranked = rankFiles(this.list.paths, this.quick, LIMITS.matches + 1);
      this.ranked = {
        query: this.quick,
        list: this.list,
        matches: ranked.slice(0, LIMITS.matches),
        more: ranked.length > LIMITS.matches,
      };
    }
    return this.ranked.matches;
  }

  search(cx) {
    const query = this.query,
      context = this.context;
    if (!query.trim() || !context?.cwd) return;
    // The empty state already says so; a search here would only be git's error.
    if (!this.isRepo) return;
    const results = { query, context, searching: true };
    this.results = results;
    cx.spawn(async (cx) => {
      try {
        // Two steps keep git's output small: a count per file first, then lines from only the
        // files the first 2,000 hits come from. Lines from every file at once were 32 MB for
        // "e" in a 16,000-file checkout, past exec's 8 MiB.
        const grep = (args) => this.grep(context, ["-i", "-F", ...args], ["--literal-pathspecs"]);
        const { batches, limited, capped } = grepPlan(await grep(["--count", "-e", query]));
        let lines = "";
        for (const batch of batches) {
          if (this.results !== results) return;
          lines += await grep(["-n", "-m", String(LIMITS.searchPerFile), "-e", query, "--", ...batch]);
        }
        if (this.results !== results) return;
        Object.assign(results, parseGrep(lines, undefined, results.query), limited ? { limited } : {});
        // A file with more hits than a search lists reads "20+", and the total gets a "+" too.
        const more = new Set(capped);
        for (const group of results.groups) group.more = more.has(group.path);
        results.more = results.groups.some((g) => g.more);
        results.rows = results.groups.flatMap((g) => [{ group: g }, ...g.hits.map((hit) => ({ path: g.path, hit }))]);
        results.numberChars = String(Math.max(1, ...results.rows.map((row) => row.hit?.line ?? 0))).length;
      } catch (e) {
        if (this.results === results) results.error = failed("Couldn't search these files", e);
      } finally {
        if (this.results === results) results.searching = false;
        cx.notify();
      }
    });
    cx.notify();
  }

  // What Git's search says about the files of a folder. "" when nothing matched.
  async grep({ cwd, on }, args, before = []) {
    const { code, stdout, stderr } = await exec(
      "git",
      [...READ, ...before, "grep", "-I", "-z", "--untracked", "--no-color", ...args],
      { cwd, on, timeout: 60000 },
    );
    if (code > 1) throw new Error(stderr.trim() || `It ended with code ${code}.`);
    return stdout;
  }
  absOf(path) {
    return under(this.root, path);
  }
  isMac() {
    return !onWindows();
  }

  refreshIfDue(cx) {
    const active = window()?.active !== false,
      context = this.context;
    const refocused = active && this.windowActive === false;
    this.windowActive = active;
    if (!context) return;
    if (refocused && (context.dirtyAt || !context.watch)) context.catchUp = true;
    if (!active || this.loading) return;
    const now = Date.now(),
      due = context.catchUp || (context.dirtyAt && now >= context.watchAt) || now >= context.pollAt;
    // A session's commit would move the rows as you go to press one.
    if (!this.still.waits(due) && due) this.refresh(cx);
  }

  watch(root, context, cx) {
    if (context.on || context.watch?.root === root) return;
    context.watch?.pending?.cancel();
    const watch = { root };
    context.watch = watch;
    cx.spawn(async (cx) => {
      try {
        while (this.context === context && context.watch === watch) {
          watch.pending = watchFolder(root, watch);
          const paths = await watch.pending;
          this.noteTouched(context, root, paths);
          if (paths.length && context.watch === watch && this.current(context)) {
            context.dirtyAt = Date.now() + 1;
            this.refreshIfDue(cx);
          }
        }
      } catch {
        if (context.watch === watch) context.watch = null;
      }
    });
  }

  // The folders whose files the watch saw change, in small letters, so the next refresh lists only those. A path is listed by
  // the folder it's in, and may be a folder itself. One that isn't under the root, or is the root, says nothing of where, so all are.
  noteTouched(context, root, paths) {
    const plain = (path) => watchedPath(path).toLowerCase(),
      base = plain(root) + "/";
    context.touched ??= new Set();
    for (const path of paths.map(plain)) {
      if (!path.startsWith(base)) {
        context.listedAt = 0;
        continue;
      }
      const inside = path.slice(base.length);
      context.touched.add(inside).add(inside.slice(0, Math.max(0, inside.lastIndexOf("/"))));
    }
  }

  current(context) {
    return this.context === context && this.key() === context.key;
  }

  // `asked` is the listing, where it was already asked for.
  async loadFolder(path, context, asked = this.listFolder(path, context)) {
    const entries = await asked;
    if (!this.current(context) || (path && !this.folders.has(path))) return;
    this.fill(path, entries);
  }
  async listFolder(path, { on, cwd: root }, each) {
    return directory(path ? under(root, path) : root, on, each);
  }
  // Puts a folder's files in the tree, up to the caps.
  fill(path, entries) {
    const used = [...this.entries.entries()].filter(([p]) => p !== path).reduce((n, [, e]) => n + e.length, 0);
    const shown = entries
      .slice(0, Math.max(0, Math.min(PER_FOLDER, TOTAL - used)))
      .sort((a, b) => Number(b.dir) - Number(a.dir) || byName(a.name, b.name));
    this.entries.set(path, shown);
    if (shown.length < entries.length) this.cutOff.add(shown);
  }
  // The lists that don't have all of their folder, and whether one is in the tree.
  cutOff = new WeakSet();
  get limited() {
    return [...this.entries.values()].some((entries) => this.cutOff.has(entries));
  }

  // Lists an open folder again, or closes one that's gone, which the folder around it no longer
  // lists: an agent deleted or moved it, or a link led into it. Any other folder that can't be read
  // stays as it was until the next poll, so it stops neither the rest of the tree nor git's letters
  // from updating.
  async relistFolder(path, context, asked) {
    try {
      await this.loadFolder(path, context, asked);
    } catch (e) {
      if (!this.current(context)) return;
      if (!path) {
        context.listedAt = 0;
        throw e;
      }
      const name = basename(path),
        around = this.entries.get(path.slice(0, -name.length - 1));
      if (!around?.some((entry) => entry.dir && entry.name === name)) this.closeFolder(path);
      else context.listedAt = 0;
    }
  }

  closeFolder(path) {
    for (const folder of [...this.folders])
      if (folder === path || folder.startsWith(path + "/")) {
        this.folders.delete(folder);
        this.entries.delete(folder);
      }
  }

  refresh(cx) {
    const { cwd, on } = this.location(),
      next = this.key();
    const visiting = next !== this.context?.key;
    if (visiting) {
      this.who.gone();
      this.names.gone();
      this.problems.gone();
      this.side.close();
      if (this.context) {
        this.saved.set(this.context.key, { folders: this.folders, file: this.file });
        this.file = null; // Saved with its scroll, so the page comes back where it was.
        this.context.watch?.pending?.cancel();
      }
      const saved = this.saved.get(next);
      this.context = { key: next, cwd, on, dirtyAt: 0 };
      this.root = cwd;
      this.on = on;
      this.entries = new Map();
      this.folders = new Set(saved?.folders);
      this.moving = null;
      this.pending = new Set();
      this.marks = {};
      this.ignored = new Set();
      this.isRepo = false;
      this.show(null);
      this.error = null;
      this.list = null;
      this.results = null;
      this.quickAt = 0;
      // A query left in the search box searches the new folder once it's known to be a checkout,
      // while the results are on screen; otherwise switching to Search runs it.
      this.searchAgain = Boolean(this.query.trim());
      this.loading = false;
      // The Go to file box while it loads: as this folder last was, and a checkout if it's new,
      // since most are. The last folder's answer says nothing about this one.
      this.boxShown = this.repos.get(next) ?? true;
      const want = this.wantOpen?.key === next ? this.wantOpen : null;
      this.wantOpen = null;
      if (want) for (let left = saved?.file; left; left = left.prev) left.scroll?.release();
      if (want || saved?.file) this.show(want ?? saved.file, cx);
    }
    const context = this.context;
    const now = Date.now();
    if (!cwd) {
      context.catchUp = false;
      context.dirtyAt = 0;
      context.pollAt = now + 10000;
      return;
    }
    if (this.loading) return;
    if (context.catchUp && !context.dirtyAt) context.dirtyAt = now + 1;
    const request = {
      after: visiting ? now + 1 : context.dirtyAt || (context.lastStatus ?? -1) + 1,
      visiting,
      urgent: visiting || context.catchUp,
      allowInactive: visiting,
    };
    // When only the timer is due and the folder watch is live, nothing on disk has been
    // reported to change, so only git status runs again (marks can change without an event
    // when the shown folder is below the checkout's root). Listing a folder starts a PowerShell
    // on Windows, about 330 ms each, so after a save only the folders whose files changed are
    // listed. Still list them all at least once a minute, in case the watch missed something, and
    // an open one that's ignored always, since the watch skips ignored folders on Linux.
    const all =
        visiting ||
        context.catchUp ||
        !context.watch ||
        !context.top ||
        (context.dirtyAt && !context.touched) ||
        now - (context.listedAt ?? 0) >= RELIST_TTL,
      touched = context.touched ?? new Set();
    const lists = (path) =>
      all || touched.has(path.toLowerCase()) || (Boolean(path) && isIgnored(path, true, this.ignored));
    const relist = Boolean(context.dirtyAt) || ["", ...this.folders].some(lists);
    if (all) context.listedAt = now;
    context.touched = new Set();
    context.catchUp = false;
    context.pollAt = context.watchAt = now + 10000;
    this.loading = true;
    cx.spawn(async (cx) => {
      try {
        if (debugDelay()) await cx.sleep(debugDelay());
        this.watch(cwd, context, cx);
        const dirtyAtListing = context.dirtyAt;
        // On each refresh, since a page can be of a file this folder's watch doesn't see.
        if (!visiting) await this.followPage(cx);
        if (relist) {
          // The checkout's root and where this folder sits in it, since status paths start at the root.
          const top = exec("git", ["rev-parse", "--show-toplevel", "--show-prefix"], { cwd, on }).catch(() => null);
          const due = ["", ...this.folders].filter(lists);
          const place = async (some) => {
            for (const { path, asked, had } of some) {
              if (!this.current(context)) return;
              // Closing a folder closes those in it, still ahead in this copy of the list. One opened again since has a newer listing.
              if (!path || (this.folders.has(path) && this.entries.get(path) === had))
                await this.relistFolder(path, context, asked);
            }
          };
          const found = [],
            each = atMost();
          // A few asked for at a time, and put in the tree in order, so each comes after the folder it's in.
          for (let i = 0; i < due.length; i += LISTED_AT_ONCE) {
            const some = due.slice(i, i + LISTED_AT_ONCE).map((path) => {
              const asked = this.listFolder(path, context, each);
              asked.catch(() => {}); // Told where it's put in.
              return { path, asked, had: this.entries.get(path) };
            });
            if (visiting) await place(some);
            else {
              await Promise.allSettled(some.map(({ asked }) => asked));
              found.push(...some);
            }
            if (!this.current(context)) return;
          }
          if (!visiting) {
            // The pointer may have come to the tree since this look began.
            await this.still.settles(cx, () => this.current(context));
            await place(found);
            if (!this.current(context)) return;
          }
          context.top = await top;
        }
        const top = context.top;
        if (!this.current(context)) return;
        const marks = {};
        let below = "";
        let covered = dirtyAtListing,
          ignored = top?.code === 0 ? this.ignored : new Set();
        if (top?.code === 0) {
          const [root, prefix = ""] = top.stdout.split(/\r?\n/);
          below = prefix;
          // Below the checkout's root, the watch can't see the root's .gitignore change.
          const left =
            relist || prefix
              ? exec("git", [...READ, "ls-files", "-o", "-i", "--exclude-standard", "--directory", "-z"], {
                  cwd,
                  on,
                }).catch(() => null)
              : null;
          const scan = await repoStatus(root, on, request, cx, () => this.context === context);
          if (left) {
            const listed = await left;
            ignored = new Set(listed?.code === 0 ? listed.stdout.split("\0").filter(Boolean) : []);
          }
          if (!scan || !this.current(context)) return;
          const { status, started, pollAt, watchAt } = scan;
          context.lastStatus = started;
          context.pollAt = pollAt;
          context.watchAt = watchAt;
          covered = Math.min(dirtyAtListing, started);
          if (request.urgent && request.after > started) context.catchUp = true;
          if (status?.code === 0)
            for (const entry of status.stdout.split("\0").filter(Boolean).slice(0, TOTAL)) {
              const xy = entry.slice(0, 2),
                path = entry.slice(3);
              if (!path.startsWith(prefix)) continue;
              marks[path.slice(prefix.length)] =
                xy === "??" || xy.includes("A") ? "A" : xy.includes("U") ? "U" : xy.includes("D") ? "D" : "M";
            }
        } else {
          context.watchAt = Date.now();
        }
        if (!this.current(context)) return;
        if (context.dirtyAt <= covered) context.dirtyAt = 0;
        this.marks = marks;
        this.below = below; // This folder in its checkout, as "src/", for a file's changes.
        this.ignored = ignored;
        this.isRepo = top?.code === 0;
        this.error = null;
        if (this.searchAgain && this.view === "search") {
          this.searchAgain = false;
          this.search(cx);
        }
        this.fillBeside(cx);
      } catch (e) {
        if (this.current(context)) this.error = String(e);
      } finally {
        if (this.context === context) this.loading = false;
        cx.notify();
      }
    });
  }

  toggle(path, cx) {
    const rows = this.treeRows(),
      moving = this.moving?.path === path && this.motion.folds.has(this.moving.name) ? this.moving : null;
    if (!rows.some((row) => row.path === path)) return; // Gone since it was drawn.
    if (this.folders.has(path)) {
      this.moves(path, false, rows, cx);
      // Opened again halfway, it has them back, since listing it takes longer than the fold. One still being listed stays shut.
      if (this.moving?.path === path)
        this.moving.had = [...this.folders]
          .filter((folder) => folder === path || folder.startsWith(path + "/"))
          .map((folder) => [folder, this.entries.get(folder)])
          .filter(([, entries]) => entries);
      this.closeFolder(path);
      // What's cut off may fit now that this folder is closed: list what's left again.
      if (this.limited && this.context) this.context.catchUp = true;
    } else {
      this.folders.add(path);
      for (const [folder, entries] of moving?.had ?? []) {
        this.folders.add(folder);
        this.entries.set(folder, entries);
      }
      // What the listing it's in said is inside, until its own one is back.
      const listed = this.entries.has(path),
        name = basename(path),
        inside =
          !listed && this.entries.get(path.slice(0, -name.length - 1))?.find((entry) => entry.name === name)?.inside;
      if (inside) this.fill(path, inside);
      this.moves(path, true, this.treeRows(), cx);
      if (!listed && !this.pending.has(path)) {
        const context = this.context;
        this.pending.add(path);
        cx.spawn(async (cx) => {
          try {
            await this.loadFolder(path, context);
            if (!inside && this.context === context && this.folders.has(path))
              this.moves(path, true, this.treeRows(), cx);
          } catch (e) {
            if (this.current(context)) this.error = String(e);
          } finally {
            if (this.context === context) this.pending.delete(path);
            cx.notify();
          }
        });
      }
    }
    cx.notify();
  }

  // The tree draws only the rows in view, each at a place of its own, so nothing in it can fold. While a folder opens or
  // closes, the rows in view are a plain list in the tree's place (movingRows), and then the tree is back, scrolled as it
  // was. `rows` are the tree's with the folder open.
  moves(path, open, rows, cx) {
    const name = `folder-${path}`,
      was = this.moving;
    if (was?.name === name && this.motion.folds.has(name)) {
      // Turned around halfway, with the rows it has.
      if (was.open !== open) {
        was.open = open;
        this.motion.fold(name, open, cx, was.under.length * ROW);
      }
      return;
    }
    const at = rows.findIndex((row) => row.path === path),
      end = rows.findIndex((row, i) => i > at && row.depth <= rows[at]?.depth),
      next = end < 0 ? rows.length : end,
      count = next - at - 1;
    const { y } = this.treeScroll.offset(),
      { height } = this.treeScroll.viewport_size(),
      first = Math.max(0, Math.floor((y - TREE_PAD) / ROW)),
      fit = Math.ceil(height / ROW) + 1;
    // Closed near the tree's end, what's left is too short to stay scrolled where it is, so it goes there at once.
    const short = !open && y > Math.max(0, (rows.length - count) * ROW + 2 * TREE_PAD - height);
    if (at < 0 || at < first || !count || !height || short) return;
    this.moving = {
      name,
      path,
      open,
      top: TREE_PAD + first * ROW - y,
      above: rows.slice(first, at + 1),
      under: rows.slice(at + 1, Math.min(next, at + 1 + fit)),
      after: rows.slice(next, next + fit),
    };
    this.motion.fold(name, open, cx, this.moving.under.length * ROW);
  }

  // Opens a file ({path} under the shown folder, or {abs, path} from tc-changes), with an optional line to select.
  show(target, cx) {
    this.letOldGo(cx);
    this.who.gone();
    this.names.gone();
    this.problems.gone();
    this.find.gone();
    this.recalls = null;
    if (this.side.now) this.side.now.front = false;
    // Back comes to the same words at the same height.
    if (this.file && target?.prev === this.file && this.code instanceof CodeView)
      this.file.view = {
        top: this.code.top(),
        range: this.code.selected_range(),
        went: this.code.wholeLine() !== null,
        room: this.code.height,
      };
    this.edit.leave(cx); // What's typed is kept before its editor goes.
    this.place?.leave();
    this.place = null;
    this.code?.release();
    this.code = null;
    this.page = null;
    this.fileError = null;
    this.launchError = null;
    // The page a link was followed from keeps its scroll, for Back.
    for (let left = this.file; left && left !== target && left !== target?.prev; left = left.prev) {
      left.scroll?.release();
      left.scroll = null;
    }
    this.file = target
      ? {
          abs: target.abs ?? under(this.root, target.path),
          path: target.path,
          line: target.line ?? null,
          mark: target.mark ?? false,
          back: target.back ?? null,
          prev: target.prev ?? null,
          scroll: target.scroll ?? null,
          images: target.images,
          heights: target.heights,
          was: target.was,
          view: target.view ?? null,
          word: target.word ?? null, // The letters to pick in its line, in place of all of it.
          listed: target.listed ?? null, // The list it was opened from.
          byItself: target.byItself ?? false,
          here: target.here ?? target.prev?.here ?? false, // On this computer, though the folder shown is another's.
          editing: target.editing ?? false, // Opens to type in, and `grab` puts the keyboard there. `takes` is for words typed in another tab.
          grab: target.grab ?? false,
          takes: target.takes ?? false,
        }
      : null;
    if (!this.file || !cx) return;
    if (!this.file.byItself && !this.file.here) keepOpened(this.root, this.file.path);
    const file = this.file,
      context = this.context,
      on = this.onOf(file);
    this.reveal(file, cx);
    cx.spawn(async (cx) => {
      try {
        if (debugDelay()) await cx.sleep(debugDelay());
        const [{ text, error }] = await Promise.all([
          readTextFile(file.abs, { on }).then(
            (text) => ({ text, error: whyNot(text) }),
            () => ({ text: null, error: UNREADABLE }),
          ),
          loadDrafts((ms) => cx.sleep(ms)),
        ]);
        if (this.file !== file || !this.current(context)) return;
        // Words you typed and never saved open with it, even where the file itself can't be read any more.
        const typed = this.wasTyping,
          isBack = typed?.waits && !typed.to && samePath(typed.was.editing.abs, file.abs), // From a reload in the middle of it.
          draft = isBack ? this.edit.cutOff(typed) : this.edit.draftFor(file);
        this.fileError = draft ? null : error;
        file.editing = !this.fileError && (Boolean(draft) || (file.editing && !this.edit.isTaken(file)));
        if (this.fileError) return;
        const page = this.pageFrom(file, text ?? draft.text);
        if (page && !file.editing && !(file.mark && leavesOut(file, page))) {
          this.showPage(file, text, page);
          if (target.section) await this.goToSection(target.section, cx);
          else if (file.line && !target.scroll) await this.goToPiece(this.pieceOf(file.line), cx);
          return;
        }
        const value = draft?.text ?? text,
          code = this.readerFor(file, value);
        if (!(await code.ready(cx, () => this.file === file && this.current(context)))) return;
        this.code = code;
        const // Words that were kept open where they were last typed.
          typedAt = draft && !isBack && !file.line ? lastChanged(draft.base, value) : null,
          line = file.line ?? (typedAt === null ? null : value.slice(0, typedAt).split("\n").length),
          place = file.line ? lineRange(value, file.line) : { start: typedAt, end: typedAt };
        this.codeText = value;
        if (file.word) place.end = (place.start += file.word.at) + file.word.long;
        if (line) code.set_selected_range(place);
        if (file.view) {
          code.room = file.view.room;
          code.pick(file.view.range);
          if (file.view.went) code.went = code.caret;
          code.stayAt(file.view.top);
        }
        file.view = file.word = null; // Opened again from here, it's at the line it's on by then.
        if (file.editing) {
          const lost = !error
            ? null
            : text === null && error !== UNREADABLE
              ? "Deleted from disk"
              : "Can't be read from disk";
          this.edit.begin({ disk: error ? null : text, draft, lost, typed: isBack ? typed : null }, cx);
        }
      } catch {
        if (this.file === file && this.current(context)) this.fileError = UNREADABLE;
      } finally {
        cx.notify();
      }
    });
  }

  // The open file as you read it (code-view.js), which stands in for the box you type in.
  readerFor(file, value) {
    this.codeWrap = wrapping();
    return new CodeView(value, file.path, { wraps: this.codeWrap, width: this.fileWidth() });
  }
  // The box takes its place, at the same line and with the caret at `at`, or where you last pressed. `done` is for when it's there. One
  // that goes on after a reload, with `typed`, has its caret from there.
  typeIn(at, typed, cx, done) {
    const view = this.code,
      code = (this.code = this.editorFor(this.file, view.value()));
    this.place = new CodePlace(code, view);
    if (typed) view.release();
    else
      cx.spawn(async (cx) => {
        if (await this.place.arrive(view, at, cx, done)) this.edit.typed(code, cx);
      });
    return code;
  }
  // And back to reading, where the box was scrolled to.
  readAgain() {
    const { code, place } = this,
      view = this.readerFor(this.file, code.value());
    view.room = place.height + BAR;
    view.lay();
    place.leaveTo(view);
    view.pick(code.selected_range());
    this.code = view;
    this.place.leave();
    this.place = null;
    code.release();
  }

  // The box to type in.
  editorFor(file, value) {
    const syntax = syntaxColors(dress(theme())), // As `recolorCode` has them, or it would never be done.
      name = basename(file.path),
      ext = name.includes(".") ? name.split(".").pop() : "txt",
      font = settings();
    this.codeColors = JSON.stringify(syntax);
    // No fold column: it only put three characters of gap between the line numbers and the code.
    this.codeWrap = wrapping();
    const code = EditorState.new({
      // Past the highlight limit the whole file shows as plain text (readTextFile stops at 1 MiB).
      language: value.length > HIGHLIGHT_LIMIT ? "txt" : (LANG[ext] ?? ext),
      folding: false,
      value,
      font_family: font.font_family,
      font_size: font.font_size,
      syntax,
      soft_wrap: this.codeWrap,
    });
    code.on("change", (_e, cx) => this.edit.typed(code, cx));
    code.on("focus", () => this.edit.focus(code));
    code.on("blur", () => this.edit.blur(code));
    return code;
  }

  // An editor of its own for other words of the open file, so Ctrl+Z never goes back to the ones before. `range` is what's selected in it, or
  // the caret stays at its line and its place in that.
  putEditor(old, value, cx, range = null) {
    this.letOldGo(cx);
    const before = old.value(),
      { end } = old.selected_range(),
      start = end && before.lastIndexOf("\n", end - 1) + 1, // From -1 it looks at the first letter.
      line = lineRange(value, lineNow(before, value, before.slice(0, end).split("\n").length)),
      at = Math.min(line.start + end - start, line.end),
      place = range ?? { start: at, end: at },
      code = (this.code = this.editorFor(this.file, value));
    this.place = this.place.next(code);
    this.edit.swap(old, code);
    code.set_selected_range(place);
    this.retire(old, before, code, cx);
    // It scrolls there only once it has been drawn.
    cx.spawn(async (cx) => {
      await cx.sleep(50);
      if (this.code !== code) return;
      const now = code.selected_range();
      if (now.start === place.start && now.end === place.end && code.value() === value) code.set_selected_range(place);
    });
  }

  // Until the new editor has been drawn a letter still goes to the old one, so that one's let go only after. What came to it once `before` was
  // read goes into the new one, ahead of anything typed there since: then, or as soon as that one goes too.
  retire(old, before, code, cx) {
    const leaving = (this.leaving = { old, before, code, fresh: code.value() });
    cx.spawn(async (cx) => {
      for (let i = 0; i < 20 && this.drawnCode !== code && this.leaving === leaving; i++) await cx.sleep(50);
      await cx.sleep(50);
      if (this.leaving === leaving) this.letOldGo(cx);
    });
  }
  letOldGo(cx) {
    if (!this.leaving) return;
    const { old, before, code, fresh } = this.leaving,
      { words } = stretch(before, old.value());
    this.leaving = null;
    old.release();
    if (!words || this.code !== code || this.edit.now?.code !== code) return;
    const now = code.value();
    if (now === fresh) code.replace(words);
    else {
      const { start, end } = code.selected_range(),
        at = Math.min(start, stretch(fresh, now).start);
      code.set_selected_range({ start: at, end: at });
      code.replace(words);
      code.set_selected_range({ start: start + words.length, end: end + words.length });
    }
    if (cx) this.edit.typed(code, cx); // Without, the edit is being left, which keeps them.
  }

  // The space beside the tree starts on the folder's README, as a repo's front page does.
  fillBeside(cx) {
    if (!this.columned() || this.file) return;
    const readme = (this.entries.get("") ?? []).find(
      (entry) => !entry.dir && /^readme\.(md|markdown)$/i.test(entry.name),
    );
    if (readme) this.show({ path: readme.name, byItself: true }, cx);
  }

  // Opens the tree to the file beside it and scrolls there, like one from a search or from Changes.
  reveal(file, cx) {
    const { context } = this,
      parts = file.path.split("/").slice(0, -1);
    if (!this.columned() || file.byItself || /^([a-z]:)?\//i.test(file.path)) return;
    cx.spawn(async (cx) => {
      const still = () => this.file === file && this.current(context);
      await null; // recolorCode opens a file in the middle of a draw, and Herdr turns down another asked for there.
      for (let depth = 0; depth <= parts.length; depth++) {
        const path = parts.slice(0, depth).join("/");
        if (path) this.folders.add(path);
        if (!this.entries.has(path)) await this.relistFolder(path, context).catch(() => {});
        if (!still()) return;
      }
      const at = this.treeRows().findIndex((row) => row.path === file.path);
      if (at >= 0) this.treeScroll.scroll_to_item(at);
      cx.notify();
    });
  }

  // ---- a Markdown file as a page

  // The page a file's text makes, or null when it opens as code.
  pageFrom(file, text) {
    file.long = text.length > PAGE_LIMIT;
    if (file.long || !isMarkdown(file.path)) return null;
    const page = pageOf(text);
    file.long = page.blocks.length > PAGE_BLOCKS;
    return file.long || this.asCode.has(file.abs) ? null : page;
  }

  showPage(file, text, { title, titleLine, blocks, body, above }) {
    // Herdr makes scroll handles only outside a render. One a link was followed from still has its place.
    file.scroll ??= ScrollHandle.new();
    // Its pictures stay with it too, so coming back isn't to a page that's still short. Each is looked at again.
    file.images ??= new Map();
    for (const picture of file.images.values()) picture.old = true;
    // Herdr reports a size only when it isn't what that id's last was, so an opened page needs ids of its own.
    const id = this.page?.id ?? this.pagesOpened++,
      was = new Map(this.page ? [] : [...(file.was ?? []), ...(file.heights ?? [])]);
    // Back on a page, its pieces count as tall as they were until they're drawn, or it'd be too short for its old place.
    file.was = was;
    file.heights = this.page?.heights ?? new Map();
    this.page = {
      id,
      text,
      title,
      titleLine,
      blocks,
      body,
      above,
      starts: pieceLines({ blocks, body, above }),
      heights: file.heights,
      was,
      images: file.images,
    };
    this.drawnAt = null;
  }

  // A page open while its file changes follows it, and stays where it was scrolled to. A file that couldn't be
  // shown is tried again, and one that can't be any more says why. One too long for a page is one again once it fits.
  async followPage(cx) {
    const { file, page, context, fileError } = this;
    if (this.edit.now) {
      await this.checkCode(cx);
      return;
    }
    const long = !page && !fileError && isMarkdown(file?.path ?? "") && file.long;
    if (!page && !fileError && !long) {
      await this.checkCode(cx);
      return;
    }
    let text = null,
      error;
    try {
      text = await readTextFile(file.abs, { on: this.onOf(file) });
      error = whyNot(text);
    } catch {
      if (long) return;
      error = UNREADABLE;
    } // Code keeps its words then, as in checkCode.
    if (this.file !== file || this.page !== page || this.fileError !== fileError || !this.current(context)) return;
    if (error ? error === fileError : text === (long ? this.codeText : page?.text)) {
      return;
    }
    file.mark = false; // The line a search found may be another one now.
    const next = error ? null : this.pageFrom(file, text);
    // Still too long, it's code, and that follows its file too (checkCode).
    if (long && !error && !next) {
      await this.renewCode(text, cx);
      return;
    }
    if (long && error) file.line = this.selectedLine() ?? file.line; // For when it can be read again.
    if (error) {
      this.code?.release();
      this.code = null;
      this.page = null;
      this.fileError = error;
    } else if (next && !long) {
      this.fileError = null;
      this.showPage(file, text, next);
    } else this.show({ ...file, line: page ? null : file.line, scroll: null }, cx);
    cx.notify();
  }

  // Code whose file changed. While you type, the strip under it says so, and else the new words come in.
  async checkCode(cx) {
    const { file, code, context } = this,
      { writes, now } = this.edit;
    if (!code) return;
    let text;
    try {
      text = await readTextFile(file.abs, { on: this.onOf(file) });
    } catch {
      return;
    } // Couldn't look, so nothing is known to have changed.
    if (this.file !== file || this.code !== code || !this.current(context)) return;
    if (this.edit.now !== now || (now && (now.saving || this.edit.writes !== writes))) return; // It read the file halfway through a save.
    if (now) {
      this.edit.seen(text, cx);
      cx.notify();
    } else if (text !== this.codeText) await this.renewCode(text, cx);
  }

  // The new words, with the line at the top and what you picked where they were.
  async renewCode(text, cx) {
    const { file, code, context, codeText: before } = this,
      holds = () => this.file === file && this.code === code && !this.edit.now && this.current(context);
    if (whyNot(text)) {
      this.show({ ...file, line: this.selectedLine(), scroll: null }, cx); // It says why there's nothing to read.
      return;
    }
    const view = this.readerFor(file, text);
    if (!(await view.ready(cx, holds))) {
      view.release();
      return;
    }
    while (code.drags && holds()) await cx.sleep(100); // Not under your hand.
    if (!holds()) {
      view.release();
      return;
    }
    view.follow(code, (line) => lineNow(before, text, line));
    if (file.line) file.line = lineNow(before, text, file.line);
    this.who.follow(code.code, view.code, (line) => lineNow(before, text, line), cx);
    this.names.close(cx);
    this.problems.close(cx);
    this.code = view;
    this.codeText = text;
    this.pageFrom(file, text); // Whether it's too long for a page may have changed too.
    code.release();
    cx.notify();
  }

  // Page or Code, at the same place: the piece at the top of the page, or the line selected in the code.
  showAs(view, cx) {
    const { file } = this;
    if (!file || !isMarkdown(file.path) || file.long || (view === "page") === this.isPage()) return;
    if (this.edit.now?.dirty) return; // A page is of the file as it's saved.
    this.show({ ...file, line: this.lineFor(view), mark: false, scroll: null, editing: false }, cx);
  }
  // The open file as code to type in, at the same place, with any words that were kept.
  showToEdit(cx, found = null) {
    const line = this.lineFor("code");
    this.show(
      { ...this.file, line: found ?? line, mark: false, scroll: null, editing: true, grab: true, takes: true },
      cx,
    );
  }
  // The line the open file is at, for when it's shown as `view` instead.
  lineFor(view) {
    const { file, page } = this;
    let line = file.line ?? null; // Before it's read, there's no other place to keep.
    if (page) {
      const y = file.scroll.offset().y,
        tops = this.tops(),
        at = tops.findLastIndex((top) => top <= y + 1) - 1;
      line = y > 0 && at >= 0 ? page.starts[Math.min(at, page.starts.length - 1)] : null;
    } else if (this.code) line = this.selectedLine();
    if (view === "code") this.asCode.add(file.abs);
    else this.asCode.delete(file.abs);
    return line;
  }

  // The piece a line of the file is in, or -1 for the title.
  pieceOf(line) {
    return line === this.page.titleLine ? -1 : this.page.starts.findLastIndex((start) => start <= line);
  }

  tops() {
    const { heights, was, blocks } = this.page;
    return topsOf([null, ...blocks].map((_block, i) => heights.get(i) ?? was.get(i)));
  }

  // A fresh page's pieces aren't anywhere until they've been drawn once, its pictures included.
  async goToPiece(index, cx) {
    const { page, file } = this;
    if (index < 0) return;
    cx.notify();
    const drawn = () =>
      [null, ...page.blocks].every(
        (block, i) =>
          page.heights.has(i) &&
          (block?.kind !== "image" || (page.images.get(block.src)?.loading === false && this.drawnAt?.pieces.has(i))),
      );
    for (let tries = 0; !drawn() && tries < 100; tries++) await cx.sleep(20);
    if (this.page === page) await scrollToTop(file.scroll, this.tops(), index + 1, cx);
  }

  // Goes to what a link in the page names, or says there's nothing by that name.
  async goToSection(link, cx) {
    const at = sectionIn(this.page, link);
    if (at === null) this.launchError = "Couldn't find that section";
    cx.notify();
    if (at === -1) await scrollToTop(this.file.scroll, this.tops(), 0, cx);
    else if (at !== null) await this.goToPiece(at, cx);
  }

  // What resting on a link says, as `followLink` has it.
  linkSays(t) {
    const { file, page } = this;
    return saysIn(
      t,
      { path: file.abs, title: page.title, blocks: page.blocks },
      { inFiles: true, away: Boolean(this.onOf(file)) },
    );
  }
  // A file's link opens here, where a program it points at is only text. Herdr opens nothing else but the web.
  followLink(url, cx) {
    const { file } = this;
    if (!url) return; // A link by a name Herdr knows and the page doesn't.
    if (this.launchError) cx.notify();
    this.launchError = null; // What the last one said.
    if (url.startsWith("#")) {
      cx.spawn((cx) => this.goToSection(url, cx));
      return;
    }
    if (/^https?:/i.test(url)) {
      if (!pressPull(url)) openOut(url, cx);
      return;
    }
    if (isOtherAddress(url)) {
      this.launchError = `Herdr only opens web links, not ${url}`;
      cx.notify();
      return;
    }
    const isHere = !this.onOf(file),
      { path, line, section } = partsOf(isHere ? url.replace(/^~(?=[\\/])/, home()) : url),
      abs = resolvePath(path, file.abs.replace(/\\/g, "/"));
    if (!abs) return;
    const there = { abs, line, section: section && `#${section}` };
    // What Files can't show opens as from a link anywhere else: a picture large, a folder in its window, a PDF in its program. That also
    // says no to `//host/share`, since reading it would sign in to that host.
    if (abs.startsWith("//") || (isHere && goesTo(abs) !== "files" && goesTo(abs) !== "docs"))
      cx.spawn((cx) => this.openElsewhere(abs, cx));
    else if (isHere && mayBeFolder(abs))
      cx.spawn(async (cx) => {
        const folder = await isFolder(abs);
        if (this.file !== file) return; // Gone elsewhere since.
        if (folder) await this.openElsewhere(abs, cx);
        else this.showFrom(file, there, cx);
      });
    else this.showFrom(file, there, cx);
  }
  async openElsewhere(abs, cx) {
    const { file } = this,
      error = await openFile(abs);
    if (this.file !== file) return; // Gone elsewhere since, where it would be about the wrong file.
    this.launchError = error;
    cx.notify();
  }
  showFrom(file, { abs, line, section }, cx) {
    const root = this.root && under(this.root.replace(/\\/g, "/"), ""); // None with no folder shown.
    this.show(
      {
        abs,
        path: root && abs.toLowerCase().startsWith(root.toLowerCase()) ? abs.slice(root.length) : abs,
        prev: file,
        line,
        section,
      },
      cx,
    );
    cx.notify();
  }

  // Asks for a picture's copy once for each version of the file; the draw after it arrives shows it.
  picture(block, cx) {
    const { page, file } = this,
      known = page.images.get(block.src);
    if (known && !known.old) return known;
    const from = file.abs.replace(/\\/g, "/"),
      asked = { ...(known?.path ? known : waits(block.src, from)), old: false };
    page.images.set(block.src, asked);
    // It can be taller than it was, so where the pieces are waits for the next draw.
    const put = (more, there = false) => {
      const was = page.images.get(block.src);
      page.images.set(block.src, more);
      if (((!there || was.size) && sameSize(was.size, more.size)) || this.page !== page) return;
      // Drawn again, and not forgotten: Herdr says how tall a piece is only when that changes.
      page.blocks.forEach((b, i) => {
        if (!showsImage(this, b, block.src)) return;
        this.drawnAt?.pieces.delete(i + 1);
        if (b.side) this.drawnAt?.pieces.delete(i + 1 - b.nth); // Where both are drawn (pairs.js).
      });
    };
    let now = asked;
    // Another machine's pictures can't be read from here.
    cx.spawn(async (cx) => {
      if (this.onOf(file)) await cx.sleep(0); // With nothing to wait for, this is still the draw that asked, when a redraw can't be.
      const copy = this.onOf(file)
        ? null
        : await pictureIn(copyImage, block.src, from, cx, (more) => {
            if (known?.path || page.images.get(block.src) !== now) return;
            put((now = { ...now, ...more }));
            cx.notify();
          });
      if (page.images.get(block.src) === now) put({ ...copy, loading: false }, true);
      cx.notify();
    });
    return asked;
  }

  // The line a search found, tinted as the search's own hits are.
  markIn(block, index, t) {
    const { file, page } = this;
    const look = lookOf(t).marks.found;
    if (block.kind === "image" || block.kind === "front") return [];
    if (block.line !== undefined) return [[0, block.text.length, look.fill, look]];
    const lines = block.text.split("\n"),
      nth = Math.min(file.line - page.starts[index], lines.length - 1);
    const from = lines.slice(0, nth).join("\n").length + (nth ? 1 : 0);
    return [[from, from + lines[nth].length, look.fill, look]];
  }

  // Whether the open file shows as a page, or will once it's read.
  isPage() {
    const { file } = this;
    return Boolean(
      this.page ||
      (!this.code && !this.fileError && !file.editing && isMarkdown(file.path) && !this.asCode.has(file.abs)),
    );
  }
  // Wide enough, a page has Docs' margins; in a narrow panel its text starts where the rows' does.
  pageRoom() {
    const width = this.fileWidth(),
      pad = width < 480 ? 14 : 36,
      column = Math.min(TEXT_WIDTH, width - 2 * pad);
    return { pad, column, left: Math.round((width - column) / 2) };
  }

  pageView(t, cx) {
    const { file, page } = this,
      zoom = settings().zoom ?? 1,
      marked = file.mark ? this.pieceOf(file.line) : null;
    const { pad, column, left } = this.pageRoom();
    const across = { left, column, reach: left - pad, past: left - pad, height: this.height };
    if (!page.title && !page.blocks.length) return notice("This file is empty", t.dim);
    const child = (i, el) =>
      div()
        .id(`piece-${LOADED}-${page.id}|${i}`)
        .pl(left)
        .w_full()
        .flex_none()
        .on_size_change((size) => {
          page.heights.set(i, size.height / zoom);
        })
        .child(el);
    const { found } = lookOf(t).marks;
    const size = titleSize(column);
    const title = () =>
      div()
        .w(column)
        .pt(page.title ? 32 : 16)
        .pb(page.title ? 10 : 0)
        .text_size(size)
        .line_height(titleLine)
        .map(textStyle.title)
        .text_color(t.foreground)
        .map(titled(size))
        .child(
          softly(
            t,
            `${file.abs}|title`,
            literal(page.title ?? ""),
            marked === -1 && page.title ? [[0, literal(page.title).length, found.fill, { ...found, found: true }]] : [],
            { size, line: titleLine, weight: "title", font: titled(size) },
            // It's all of the title or none of it.
            (left) =>
              markedWords(
                `${file.abs}|title`,
                page.title ?? "",
                left.map(([, , color]) => [0, page.title.length, color]),
                chooses(`${file.abs}|title`, true),
              ),
          ),
        );
    const piece = (block, i) => {
      const pair = this.pairs.inPage(t, file.abs, page.blocks, i, across, (b) => this.picture(b, cx));
      if (pair === COVERED) return div();
      return drawPiece(t, `${file.abs}|${i}`, page.blocks, i, across, {
        owner: this,
        key: file.abs,
        group: pair,
        onLink: (url, cx) => this.followLink(url, cx),
        linkSays: this.linkSays(t),
        picture: (b) => this.picture(b, cx),
        found: marked === i ? this.markIn(block, i, t) : [],
        copy: this.links.at(`${file.abs}|${i}`, block),
        picks: chooses(`${file.abs}|${i}`, true),
        code: block.kind === "code" ? this.codeButtons.at(file.abs, block) : null,
      });
    };
    return div()
      .flex_1()
      .min_h(0)
      .w_full()
      .relative()
      .child(
        v_flex()
          .id(`page-${file.abs}`)
          .map(copiesPlainly)
          .size_full()
          .font_family(uiFont())
          .overflow_y_scroll()
          .track_scroll(file.scroll)
          // What was drawn since a press can be selected, and a selection goes with the text it's in, so that stays until the next press.
          .on_mouse_down("left", () => {
            this.swept = { on: true, pieces: new Set() };
          })
          .children(this.nearPieces(cx, across, (i) => child(i, i ? piece(page.blocks[i - 1], i - 1) : title()))),
      )
      .children(scrollBar(t, `page-${file.abs}`, file.scroll))
      .child(
        div()
          .absolute()
          .size(0)
          .on_window_mouse_up("left", () => {
            this.swept.on = false;
          }),
      )
      .child(this.codeButtons.ruler(cx))
      .children(marksLayer(t, cx));
  }

  // The page's pieces, with only those near the view drawn (shared/page.js), since Herdr lays out all of them again at each
  // step of a scroll. Each of the rest is an empty box as tall as it, so a jump still finds a piece by its number.
  nearPieces(cx, { left, column, height }, make) {
    const { file, page } = this,
      all = page.blocks.length + 1,
      as = [
        left,
        column,
        height,
        pageFont(),
        textLayout(),
        this.codeButtons.char.toFixed(2),
        settings().zoom ?? 1,
      ].join("|");
    if (this.drawnAt?.as !== as) this.drawnAt = { as, pieces: new Set(), drawn: [] };
    const { pieces, drawn } = this.drawnAt,
      { swept } = this,
      tops = this.tops();
    const known = (i) => pieces.has(i) && page.heights.has(i),
      where = () => (this.page === page ? file.scroll.offset().y : null);
    let rest = false;
    for (let i = 0; i < all && !rest; i++) rest = !known(i);
    const { rows, unseen } = this.near.draw(
      cx,
      this.motion,
      {
        now: () => this.tops(),
        known,
        rest,
        views: [where()],
        tall: file.scroll.viewport_size().height || this.height,
        keep: [...swept.pieces].filter((i) => i < all),
        where,
        of: page.id,
        bottom: () => file.scroll.content_size().height - file.scroll.viewport_size().height,
      },
      (i) => {
        drawn.push(i);
        return make(i);
      },
    );
    if (swept.on) for (const { i } of rows) if (i !== undefined) swept.pieces.add(i);
    const empty = (from, to) =>
      Array.from({ length: to - from }, (_, k) =>
        div()
          .h(tops[from + k + 1] - tops[from + k])
          .flex_none(),
      );
    return [
      ...rows.flatMap(({ el, from, to }) => el ?? empty(from, to)),
      div().h(64).flex_none(),
      ...(unseen.length
        ? [
            div()
              .absolute()
              .top(0)
              .left(0)
              .w_full()
              .h(0)
              .overflow_hidden()
              .child(v_flex().absolute().top(0).left(0).w_full().children(unseen)),
          ]
        : []),
    ];
  }

  // The line you're on in the code.
  selectedLine() {
    if (this.code && !this.place) return this.code.line;
    const start = this.code?.selected_range().start ?? 0;
    return start > 0 ? this.code.value().slice(0, start).split("\n").length : null;
  }

  // An editor's syntax colors are fixed when it's made, so a switch between light and dark while you type takes a new one, with the words, the
  // selection and the keyboard of the old one. Herdr makes none while it draws, so that comes right after.
  recolorCode(t, cx) {
    const { code } = this,
      colors = JSON.stringify(syntaxColors(t));
    if (!code || !this.place || this.codeColors === colors) return;
    this.codeColors = colors;
    cx.timer.after(0, (cx) => {
      if (this.code !== code || !this.place) return;
      this.putEditor(code, code.value(), cx, code.selected_range());
      cx.notify();
    });
  }

  // What isn't committed of the open file, at the line you're on, where Changes is told to go by any press (shared/open-changes.js). Its ×
  // comes back here. Null for a file with nothing to show.
  changesOf(file) {
    if (!file || file.back || !this.marks[file.path]) return null;
    const { cwd, on, target } = this.location();
    return () =>
      openChange({
        id: `file-${file.abs}`,
        folder: cwd,
        on,
        target,
        compare: "uncommitted",
        path: `${this.below}${file.path}`,
        line: this.selectedLine() ?? file.line ?? null,
      });
  }

  // Closes the preview. One opened from tc-changes goes back there, to the same session and file.
  // From a Changes tab, that is the tab: the side panel goes back as it was and the tab takes
  // focus, while the tab still shows the file. With the tab gone, the side panel's Changes takes it.
  goBack(cx) {
    const { back, prev } = this.file ?? {};
    if (prev) {
      this.show(prev, cx);
      return;
    }
    this.show(null, cx);
    if (!back) return;
    if (back.tab && panes().some((p) => p.pane === back.tab.pane)) {
      // The view it showed goes back on top even when the panel was hidden, so it opens to it.
      run("layout.select", { stack: "panel-body", child: back.tab.panel.active });
      if (back.tab.panel.hidden) run("layout.hide", { id: "panel" });
      run("pane.focus", { pane: back.tab.pane });
      return;
    }
    const { tab: _tab, ...toSide } = back;
    setShared(BACK_HANDOFF, { ...toSide, at: Date.now() });
    run("layout.select", { stack: "panel-body", child: "changes" });
  }

  openInEditor(cx) {
    const file = this.file;
    if (!file || this.onOf(file)) return;
    const line = this.selectedLine() ?? file.line,
      { cmd, args } = editorCommand(file.abs, line, onWindows()),
      distro = linux();
    this.launchError = null;
    cx.spawn(async (cx) => {
      try {
        if (distro) return await openOnPc(wslAddress(distro, file.abs, line));
        const r = await exec(cmd, args, { cwd: file.here ? file.abs.replace(/[\\/][^\\/]*$/, "") : this.root });
        if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim() || `It ended with code ${r.code}.`);
      } catch (e) {
        if (this.file === file)
          this.launchError = `${failed("Couldn't open VS Code", e).replace(/[.\s]*$/, ".")} Check that its ${cmd} command is installed.`;
      } finally {
        cx.notify();
      }
    });
  }

  // The tree as flat rows, depth first, honoring open folders and the ignored toggle.
  treeRows(prefix = "", depth = 0, out = []) {
    if (out.length >= TOTAL || depth > 40) return out;
    for (const entry of this.entries.get(prefix) ?? []) {
      if (out.length >= TOTAL) break;
      const path = prefix ? `${prefix}/${entry.name}` : entry.name,
        ignored = isIgnored(path, entry.dir, this.ignored);
      if (ignored && this.hideIgnored) continue;
      const open = entry.dir && this.folders.has(path);
      out.push({ path, name: entry.name, dir: entry.dir, depth, ignored, open });
      if (open) this.treeRows(path, depth + 1, out);
    }
    return out;
  }

  // `place` is where it's drawn when that isn't the tree itself, so a folder's icons go on moving from one to the other.
  treeRow(row, t, open = row.open, place = null) {
    const mark = this.marks[row.path],
      here = this.fileShown()?.path === row.path;
    return (
      listRow(t, here)
        .pl(8 + row.depth * 18)
        .when(row.ignored, (el) => el.text_color(here ? lookOf(t).faint : t.dim))
        // The open row's stronger fill leaves the plain amber too faint in light, so its M takes the deeper one.
        // A file's git letter goes in the slot a folder's chevron takes, before its name as in
        // Changes: at the top level that is 14px in, the column Changes' letters sit in.
        .child(
          row.dir
            ? div()
                .flex_none()
                .text_color(t.dim)
                .child(foldArrow(t, `folder-arrow-${row.path}`, open, { place }))
            : div()
                .w(ICON)
                .flex_none()
                .text_size(TEXT)
                .when(Boolean(mark), (el) => el.text_color(statusColor(mark, here ? onSelected(t) : t)).child(mark)),
        )
        // Blue marks what opens further in place, as Changes' "Show 16 lines" does.
        .child(
          row.dir
            ? div()
                .flex_none()
                .text_color(t.folder)
                .child(folderIcon(t, `folder-icon-${row.path}`, open, { place }))
            : fileIcon(row.name, t, here).when(row.ignored, (el) => el.opacity(FADE.rests)),
        )
        .child(div().flex_1().min_w(0).truncate().text_ellipsis_middle().child(row.name))
        .when(!row.dir && !this.on && Boolean(this.root) && isUnsaved(under(this.root, row.path)), (el) =>
          el.child(unsavedDot(t)),
        )
    );
  }

  // What isn't saved in files that aren't open, over the tree.
  unsaved(t) {
    if (!this.root || !drafts().length) return null;
    // One whose own row is in the tree has its dot there.
    const seen = new Set(this.treeRows().map((row) => row.path)),
      rows = this.edit.others(this.root, this.fileShown()?.abs).filter((one) => !(one.inside && seen.has(one.path)));
    if (!rows.length) return null;
    return v_flex()
      .id("unsaved-files")
      .track_scroll(this.unsavedScroll)
      .flex_none()
      .max_h(UNSAVED_MAX * ROW + 2 * TREE_PAD)
      .overflow_y_scroll()
      .p(TREE_PAD)
      .border_t(1)
      .border_color(t.border)
      .children(
        rows.map(({ abs, path, inside }) => {
          const folder = folderOf(path).replace(/\/$/, "");
          return listRow(t)
            .id(`unsaved-${abs}`)
            .map(tipOn(t, `unsaved-${abs}`, { title: path, copy: path }, { cut: TEXT }))
            .on_click((_e, cx) => {
              this.show(inside ? { path, abs } : { path, abs, here: true }, cx);
              cx.notify();
            })
            .child(fileIcon(basename(path), t))
            .child(div().flex_none().max_w_full().truncate().child(basename(path)))
            .child(div().flex_1().min_w(0).truncate().text_ellipsis_start().text_color(t.dim).child(folder))
            .child(unsavedDot(t));
        }),
      )
      .map((el) =>
        div()
          .relative()
          .flex_none()
          .child(el)
          .children(scrollBar(t, "unsaved-files", this.unsavedScroll)),
      );
  }

  // Unlike the tree's own, these take their own presses.
  movingRows({ name, path, open, top, above, under, after }, t) {
    const draw = (row) =>
      this.treeRow(row, t, row.path === path ? open : row.open, "moving")
        .id(`moving-${row.path}`)
        .on_click((_e, cx) => this.press(row, cx));
    return div()
      .flex_1()
      .min_h(0)
      .relative()
      .overflow_hidden()
      .child(
        v_flex()
          .absolute()
          .left(0)
          .right(0)
          .top(top)
          .px(TREE_PAD)
          .children([...above.map(draw), ...this.motion.folded(name, open, () => under.map(draw)), ...after.map(draw)]),
      );
  }
  press(row, cx) {
    if (row.dir) this.toggle(row.path, cx);
    else if (this.file?.path !== row.path || this.fileError || !this.columned()) {
      this.show({ path: row.path }, cx);
      cx.notify();
    }
  }

  // Text with some characters picked out: Go to file's matched letters, or a search hit's query.
  // `cut`: the text is too wide for its room, so it is drawn whole in the kit's middle cut,
  // without marks. Marked pieces each round their own cut to a whole letter, which left a gap
  // after the "…" when a name was split into a head and a tail.
  marked(text, ranges, color, mark, cut = false) {
    if (cut || !ranges.length)
      return div()
        .min_w(0)
        .truncate()
        .when(cut, (e) => e.text_ellipsis_middle())
        .text_color(color)
        .child(text);
    return h_flex()
      .min_w(0)
      .overflow_hidden()
      .whitespace_nowrap()
      .text_color(color)
      .children(this.pieces(text, ranges, mark));
  }

  // The runs of `text` as pieces, marked or plain. Should the text still run over, one piece
  // gives way to an ellipsis: the longest plain run, or the last piece when every run is
  // marked. A one-letter mark left to shrink would vanish with no ellipsis at all.
  pieces(text, ranges, mark) {
    const cuts = [];
    let at = 0;
    for (const [start, end] of ranges) {
      if (start > at) cuts.push([at, start, false]);
      cuts.push([start, end, true]);
      at = end;
    }
    if (at < text.length) cuts.push([at, text.length, false]);
    let gives = cuts.length - 1,
      longest = 0;
    for (const [i, [from, to, marked]] of cuts.entries()) {
      if (!marked && to - from > longest) {
        longest = to - from;
        gives = i;
      }
    }
    return cuts.map(([from, to, marked], i) => {
      const piece = i === gives ? div().min_w(0).truncate() : div().flex_none();
      return marked ? mark(piece.child(text.slice(from, to))) : piece.child(text.slice(from, to));
    });
  }

  // Runs of consecutive hit positions as [start, end) ranges, offset into a slice.
  static runs(hits, from, to) {
    const out = [];
    for (const at of hits) {
      if (at < from || at >= to) continue;
      const last = out[out.length - 1];
      if (last && last[1] === at - from) last[1]++;
      else out.push([at - from, at - from + 1]);
    }
    return out;
  }

  matchRow(m, index, t) {
    const folder = folderOf(m.path),
      name = m.path.slice(folder.length);
    // The row's room past the list's and row's padding, the icon and the gaps; the name takes
    // up to 220 of it and the folder what's left. The name cuts in the middle when it runs over, and the folder at a slash.
    const room = this.listWidth() - 2 * EDGE - 2 * distance.side - ICON - distance.icon,
      nameRoom = Math.min(220, room);
    const nameCut = overflows(name, nameRoom, TEXT);
    const folderRoom = room - (nameCut ? nameRoom : textPx(name, TEXT)) - distance.icon;
    const on = index === this.quickAt,
      dim = on ? lookOf(t).faint : t.dim;
    // The theme's stronger blue on the picked row, whose fill leaves the plain one too close to it.
    const bold = (el) => el.text_color(on ? t.match_words_on : t.match_words).map(textStyle.label);
    return (
      listRow(t, on)
        .child(fileIcon(name, t, on))
        .child(
          div()
            .flex_none()
            .max_w(220)
            .min_w(0)
            .child(this.marked(name, Files.runs(m.hits, folder.length, m.path.length), t.foreground, bold, nameCut)),
        )
        // A folder squeezed under FOLDER_MIN would show only a stray "…", so it drops instead, as in Changes.
        .when(!this.width || folderRoom >= Math.min(FOLDER_MIN, textPx(folder, TEXT)), (el) => {
          const long = overflows(folder, folderRoom, TEXT),
            said = long ? `${folderIn(folder.slice(0, -1), folderRoom - textPx("/", TEXT), TEXT)}/` : folder;
          return el.child(
            div()
              .flex_1()
              .min_w(0)
              .text_size(TEXT)
              .child(this.marked(said, long ? [] : Files.runs(m.hits, 0, folder.length), dim, bold, long)),
          );
        })
    );
  }

  searchRow(row, t, size, results = this.results) {
    if (row.group) {
      const name = basename(row.group.path),
        folder = row.group.path.slice(0, -name.length - 1),
        uses = row.group.uses ?? row.group.hits.length,
        count = uses ? `${thousands(uses)}${row.group.more ? "+" : ""}` : ""; // A name's own file may only define it.
      // As in Go to file, a folder left under FOLDER_MIN drops rather than showing a stray "…".
      const folderRoom =
        this.listWidth() -
        2 * EDGE -
        2 * distance.side -
        ICON -
        distance.icon -
        Math.min(220, textPx(name, TEXT)) -
        distance.icon -
        figuresPx(count, TEXT) -
        distance.icon;
      const showFolder = !this.width || folderRoom >= Math.min(FOLDER_MIN, textPx(folder, TEXT));
      return (
        h_flex()
          .h(ROW)
          .flex_none()
          .px(distance.side)
          .gap(distance.icon)
          .items_center()
          .child(fileIcon(name, t))
          // Free to shrink, or a long name in a narrow list pushes the count off the edge.
          .child(div().min_w(0).max_w(220).truncate().text_ellipsis_middle().map(textStyle.name).child(name))
          // Without its folder the row keeps the space, so the count stays at the right edge.
          .child(
            showFolder
              ? div()
                  .flex_1()
                  .min_w(0)
                  .truncate()
                  .text_ellipsis_start()
                  .text_size(TEXT)
                  .text_color(t.dim)
                  .child(folderIn(folder, this.width ? folderRoom : 0, TEXT))
              : div().flex_1(),
          )
          .child(div().flex_none().text_size(TEXT).text_color(t.dim).child(figures(count, TEXT)))
      );
    }
    // As wide as the results' longest line number (0.64em a digit, as tc-changes measures),
    // and at least the file icon's width, so the text starts under the file name.
    const numberWidth = Math.max(14, Math.ceil(results.numberChars * size * 0.64) + 2);
    // 4px spare: the plain and marked runs each round up to a whole pixel.
    const columns = this.width
      ? Math.floor((this.listWidth() - 2 * EDGE - 2 * distance.side - distance.icon - numberWidth - 4) / (size * 0.6)) -
        (row.hit.isMade ? 9 : 0)
      : 0;
    const text = hitText(row.hit.text.replace(/	/g, "  ").trimStart(), results.query, columns, results.whole);
    const tint = (el) => el.bg(lookOf(t).marks.found.fill).rounded(CODE_ROUND);
    const file = this.columned() ? this.file : null,
      here = file?.path === row.path && file.line === row.hit.line;
    return (
      listRow(t, here)
        .map(codeFont())
        .text_size(size)
        .child(
          div()
            .w(numberWidth)
            .flex_none()
            .text_right()
            .text_color(here ? lookOf(t).faint : t.dim)
            .child(String(row.hit.line)),
        )
        // A flex row, so the marked line shrinks to the row's padding and cuts there.
        .child(
          h_flex()
            .flex_1()
            .min_w(0)
            .child(this.marked(text, matchRanges(text, results.query, results.whole), t.foreground, tint)),
        )
        .children(
          row.hit.isMade
            ? [
                div()
                  .flex_none()
                  .ml(distance.next)
                  .font_family(uiFont())
                  .text_size(TEXT)
                  .text_color(t.dim)
                  .child("Defined"),
              ]
            : [],
        )
    );
  }

  // The text box over the list, with a note at its right edge. Its icon and its note start and end 14px
  // in, where the rows below do, so a summary and a "Loading files…" line up with them. Beside a file it
  // sits in a band level with the file's header, as Changes' filter does.
  box(id, state, focusedNow, note, clear, t) {
    return div()
      .flex_none()
      .px(EDGE)
      .pt(distance.near)
      .h(this.columned() ? BAR : BAR - 1)
      .when(this.columned(), (e) => e.border_b(1).border_color(t.border))
      .child(field(t, id, state, focusedNow, { note, clear }));
  }

  // A scroll area whose padding sits inside the scroll, so rows run to the border at both ends.
  // Rows of a virtual list can't hold their own click handlers, so the list hands over the row's key.
  scrollList(t, id, count, keyOf, renderRange, onItem, scroll, tall = ROW) {
    return div()
      .flex_1()
      .min_h(0)
      .relative()
      .child(
        div()
          .id(`${id}-rows`)
          .absolute()
          .inset_0()
          .map((el) => this.still.on(el))
          .child(
            v_virtual_list(id, count, tall, keyOf, renderRange)
              .size_full()
              .p(TREE_PAD)
              .on_item_click((key, cx) => {
                pressed(id, cx);
                onItem(key, cx);
              })
              .track_scroll(scroll),
          ),
      )
      .children(scrollBar(t, id, scroll, { right: -1 })); // Its rows end 6px in, where others end 8.
  }

  fileHeader(t) {
    const file = this.file,
      path = folderOf(file.path),
      name = file.path.slice(path.length),
      remote = Boolean(this.onOf(file));
    // The path's room: the row less its padding, the buttons and the gaps. As in Changes, a folder left under FOLDER_MIN drops rather than showing a stub "d…/".
    // Beside the list, Back only returns to what led here: a page's link or Changes.
    const goesBack = !this.columned() || Boolean(file.prev || file.back),
      pages = isMarkdown(file.path),
      // The one you're on, which the box you type in shows by itself.
      at = this.page || this.place ? null : this.code ? this.code.pickedLine : file.line,
      line = at > 1 ? `:${at}` : "",
      changes = this.changesOf(file),
      edits = this.edit.now,
      problems = this.problems.count(),
      canEdit = !remote && Boolean(this.code || this.page);
    const room =
      this.fileWidth() -
      12 -
      2 * (goesBack ? 6 : 8) -
      (goesBack ? ROW + 2 : 0) -
      (pages ? switchWidth() + 2 + 2 : 0) -
      (changes ? ROW + 2 : 0) -
      (problems ? problems.wide + 2 : 0) -
      2 * (ROW + 2);
    const folder =
      !this.width ||
      room - codeWordsPx(name) - codeWordsPx(line) - FOLDER_GAP >= Math.min(FOLDER_MIN, codeWordsPx(path))
        ? path.replace(/\/$/, "")
        : "";
    // Over the whole path a tooltip would only repeat it.
    const whole =
      !this.width ||
      codeWordsPx(name) + codeWordsPx(line) + (path ? FOLDER_GAP + codeWordsPx(path.replace(/\/$/, "")) : 0) <= room;
    return (
      h_flex()
        .h(BAR)
        .flex_none()
        .px(EDGE)
        .gap(distance.set)
        .items_center()
        .border_b(1)
        .border_color(t.border)
        .text_size(TEXT)
        .line_height(WORDS_TALL)
        .when(goesBack, (e) =>
          e.child(
            iconButton(
              "file-back",
              "mods/tc-docs/chevron-left.svg",
              true,
              t,
              (cx) => {
                this.goBack(cx);
                cx.notify();
              },
              file.prev
                ? `Back to ${basename(file.prev.path)}`
                : file.back
                  ? "Back to changes"
                  : this.view === "search"
                    ? "Back to results"
                    : "Back to files",
            ),
          ),
        )
        // The folder gives way first; then, at the panel's narrowest, the name cuts rather than
        // drawing over the buttons.
        .child(
          h_flex()
            .id("file-path")
            .flex_1()
            .min_w(0)
            .px(goesBack ? 6 : 8)
            .overflow_hidden()
            .map(codeBeside())
            .map(tipOn(t, "file-path", !whole && pathTip(`${file.path}${line}`)))
            .map(offersCopy("Copy path", file.path))
            // Beside its folder the name fits whole, and takes no part in the squeeze, as in Changes' rows.
            .child(
              div()
                .min_w(0)
                .when(Boolean(folder) && this.width > 0, (e) => e.flex_none())
                .truncate()
                .text_ellipsis_middle()
                .map(textStyle.label)
                .child(name),
            )
            .when(Boolean(line), (e) => e.child(div().flex_none().text_color(t.dim).child(line)))
            .when(Boolean(folder), (e) =>
              e.child(
                div()
                  .min_w(0)
                  .flex_shrink(1000)
                  .ml(FOLDER_GAP)
                  .map(textStyle.label)
                  .text_color(t.dim)
                  .truncate()
                  .text_ellipsis_start()
                  .child(
                    folderIn(
                      folder,
                      this.width ? room - codeWordsPx(name) - codeWordsPx(line) - FOLDER_GAP : 0,
                      TEXT,
                      codeWordsPx,
                    ),
                  ),
              ),
            ),
        )
        .when(pages, (e) =>
          e.child(
            div()
              .flex_none()
              .mr(distance.set)
              .when(Boolean(file.long || edits?.dirty), (e) => e.opacity(FADE.off))
              .child(
                switcher(
                  "as",
                  [
                    {
                      id: "page",
                      label: "Page",
                      tip: file.long
                        ? "Too long to show as a page"
                        : edits?.dirty
                          ? "Save or discard your edits first"
                          : undefined,
                    },
                    { id: "code", label: "Code" },
                  ],
                  this.isPage() ? "page" : "code",
                  t,
                  (as, cx) => {
                    this.showAs(as, cx);
                    cx.notify();
                  },
                ),
              ),
          ),
        )
        .when(Boolean(problems), (e) =>
          e.child(
            textButton(
              "file-problems",
              problems.label,
              t,
              (cx) => this.problems.next(cx),
              div()
                .size(6)
                .flex_none()
                .rounded_full()
                .bg(problems.isWarning ? t.changed : t.error),
              true,
            ),
          ),
        )
        .when(Boolean(changes), (e) =>
          e.child(
            iconButton("file-changes", "mods/tc-docs/git-branch.svg", true, t, changes, "See what changed in it"),
          ),
        )
        .child(
          canEdit
            ? toggleButton(
                "edit-file",
                "mods/tc-docs/pencil.svg",
                Boolean(edits),
                edits ? null : { title: "Edit", lesson: { name: "edit-file", under: "Or double-click the code" } },
                t,
                (cx) => (edits && !edits.dirty ? this.edit.stop(cx) : this.edit.start(cx)),
              )
            : iconButton(
                "edit-file",
                "mods/tc-docs/pencil.svg",
                false,
                t,
                () => {},
                remote ? { title: "Can't edit this", under: "It works only for files on this computer" } : "Edit",
              ),
        )
        .child(
          this.fileMenu.render(
            t,
            svg("mods/tc-docs/ellipsis.svg").size(ICON),
            [
              {
                id: "open-editor",
                label: "Open in VS Code",
                mark: outArrow(t, t.dim),
                ...(remote
                  ? { tip: "It works only for files on this computer" }
                  : { action: (cx) => this.openInEditor(cx) }),
              },
              { id: "copy-path", label: "Copy path", action: (cx) => cx.write_to_clipboard(file.path) },
              ...(this.code ? [this.pointRow()] : []),
              ...(this.find.view
                ? [{ id: "find-in-file", label: "Find", note: findKey(), action: (cx) => this.find.start(cx) }]
                : []),
              ...(this.problems.view
                ? [
                    {
                      id: "check-again",
                      label: "Check for problems",
                      action: (cx) => this.problems.again(cx),
                      tip: this.problems.verdict,
                    },
                  ]
                : []),
            ],
            { width: 200, align: "right", icon: true, tip: "More" },
          ),
        )
    );
  }

  preview(t, cx) {
    const font = settings();
    // The setting may have changed in tc-changes or another copy since the editor was made.
    if (this.code && this.codeWrap !== wrapping()) {
      this.codeWrap = wrapping();
      this.code.set_soft_wrap(this.codeWrap);
    }
    const both = this.edit.now?.both,
      strip = this.edit.strip(t);
    return v_flex()
      .flex_1()
      .min_h(0)
      .child(this.fileHeader(t))
      .when(Boolean(this.launchError), (e) => e.child(trouble(t, this.launchError).border_b(1).border_color(t.border)))
      .children(this.find.bar(t))
      .child(
        this.waits.file.look(!this.page && !this.code && !this.fileError, t.motion.cx).over(
          "file-wait",
          this.page
            ? this.width
              ? this.pageView(t, cx)
              : div()
            : both
              ? this.edit.bothView(t, this.fileWidth())
              : this.code
                ? this.codeBox(t, cx)
                : this.fileError
                  ? notice(
                      this.fileError,
                      t.muted,
                      this.fileError === UNREADABLE &&
                        textButton("file-again", "Try again", t, (cx) => {
                          this.show(this.file, cx);
                          cx.notify();
                        }),
                    )
                  : v_flex().flex_1(),
          (come) =>
            this.isPage()
              ? pageBars(t, {
                  ...this.pageRoom(),
                  title:
                    come && this.page?.title ? drawnPx(this.page.title, titleSize(this.pageRoom().column)) : undefined,
                })
              : codeBars(t, {
                  real: come && this.code ? this.codeText.split("\n", ROWS) : null,
                  wraps: this.codeWrap ? Math.floor((this.fileWidth() - 26) / (font.font_size * 0.6)) - 4 : undefined,
                  numbers: 1 + 4 * font.font_size * 0.6,
                  left: 10 + 4 * font.font_size * 0.6,
                  line: codePitch(),
                  size: font.font_size,
                  top: 6,
                }),
        ),
      )
      .children(strip ? [strip] : []);
  }

  // The code, to read or to type in.
  codeBox(t, cx) {
    const read = (view) => {
      const { card } = this.who,
        peek = this.names.card,
        shows = view === this.code && !this.place;
      if (!shows && card.isUp) this.who.close(cx);
      if (!shows && peek.isUp) this.names.close(cx);
      if (shows) {
        this.problems.lay(view, t);
        this.find.lay(view);
      }
      view.lit = shows && card.isUp && card.now.lit ? card.now.line : null;
      return view.draw(t, cx, {
        width: this.fileWidth(),
        press: (e, cx) => this.pressCode(e, cx),
        clicked: (line, cx) => this.who.clicked(line, cx),
        moved: (e, cx) => {
          if (!shows) return;
          this.names.moved(e, cx);
          this.problems.moved(e, cx);
        },
        takes: (e, cx) => shows && (this.names.press(e, cx) || this.problems.press(e, cx)),
        scrolled: (cx) => {
          this.who.close(cx);
          this.names.close(cx);
          this.problems.close(cx);
        },
        over: (view) => (shows ? [card, peek, this.problems.card].flatMap((one) => one.draw(t, view)) : []),
      });
    };
    if (!this.place) return read(this.code);
    const size = settings().font_size;
    return v_flex()
      .flex_1()
      .min_h(0)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()) // Or the panel would take the keyboard from it.
      .child(
        this.place.draw(
          t,
          cx,
          Editor.new((this.drawnCode = this.code))
            .map(codeFont())
            .text_size(size)
            .line_height(`${codePitch()}px`)
            .flex_1()
            .min_h(0)
            .pl(LEFT)
            .pt(TOP),
          read,
        ),
      );
  }
  // Types where the lines you picked are into this folder's session, and leaves them there for you to go on from.
  pointAt(cx) {
    const to = sessionAt(this.location().target);
    if (to && this.code) cx.spawn((cx) => typeInto(to, this.linesPicked(), null, cx));
  }
  linesPicked() {
    const { start, end } = this.code.selected_range(),
      text = this.code.value(),
      lineOf = (at) => text.slice(0, at).split("\n").length,
      // With none picked it's the line you're on, or the first one in view.
      first = (end > start ? null : this.selectedLine()) ?? lineOf(start),
      // One picked down to the start of a line leaves that line out.
      last = end > start ? lineOf(text[end - 1] === "\n" ? end - 1 : end) : first;
    return `${this.file.path}:${first}${last > first ? `-${last}` : ""} `;
  }
  pointRow() {
    const row = { id: "point-at", label: "Point session here" };
    return sessionAt(this.location().target)
      ? { ...row, note: this.isMac() ? "⌘L" : "Ctrl+L", action: (cx) => this.pointAt(cx) }
      : { ...row, tip: "No session is open here" };
  }
  pressCode(e, cx) {
    this.names.close(cx);
    this.problems.close(cx);
    this.who.press(e, cx);
    // Once the press is over: what it's on takes the keyboard last, and the box would have lost it again.
    if (e.click_count === 2) cx.timer.after(0, (cx) => this.edit.start(cx, true));
  }

  filesView(t) {
    const quick = this.quick.trim(),
      matches = this.matches();
    // The box shows in a checkout. While a folder loads it keeps what refresh guessed for it, so the
    // tree doesn't jump when git answers; once known, the answer is kept for the next visit.
    if (!this.loading) {
      this.boxShown = this.isRepo;
      if (this.root) this.repos.set(this.context.key, this.isRepo);
    }
    const waiting = !this.list || this.list.context !== this.context;
    this.waits.matches.look(Boolean(quick && this.isRepo && waiting), t.motion.cx);
    const none = Boolean(quick && this.isRepo && !matches.length && !waiting && !this.list.failed);
    const note =
      quick && matches.length
        ? this.ranked.more
          ? `${thousands(LIMITS.matches)}+ matches`
          : count(matches.length, "match", "matches")
        : this.recalls
          ? "Opened last"
          : "";
    const box =
      (this.boxShown ?? true)
        ? this.box(
            "quick-open",
            this.quickInput,
            this.quickFocused,
            note,
            this.quick ? (cx) => this.clearQuick(cx) : null,
            t,
          )
        : null;
    if ((quick || this.recalls) && this.isRepo) {
      return v_flex()
        .flex_1()
        .min_h(0)
        .child(box)
        .child(
          this.waits.matches.over(
            "matches-wait",
            none
              ? notice(
                  `No files match ${quoted(quick)}`,
                  t.muted,
                  textButton("quick-none", "Clear", t, (cx) => this.clearQuick(cx)),
                )
              : matches.length
                ? this.scrollList(
                    t,
                    "files-matches",
                    matches.length,
                    (i) => matches[i].path,
                    (range) =>
                      matches.slice(range.start, range.end).map((m, k) => this.matchRow(m, range.start + k, t)),
                    (path, cx) => {
                      this.quickAt = Math.max(
                        0,
                        matches.findIndex((m) => m.path === path),
                      );
                      this.show({ path }, cx);
                      cx.notify();
                    },
                    this.matchScroll,
                  )
                : waiting
                  ? v_flex().flex_1()
                  : trouble(
                      t,
                      "Couldn't list this repository's files",
                      textButton("quick-again", "Try again", t, (cx) => {
                        this.list = null;
                        this.loadList(cx);
                      }),
                    ),
            (come) =>
              rowBars(t, {
                real: come ? matches.slice(0, ROWS).map(({ path }) => ({ name: drawnPx(basename(path), TEXT) })) : [],
              }),
          ),
        );
    }
    const rows = this.treeRows(),
      moving = this.moving && this.motion.folds.has(this.moving.name) ? this.moving : (this.moving = null);
    return v_flex()
      .flex_1()
      .min_h(0)
      .when(Boolean(box), (e) => e.child(box))
      .child(
        this.waits.tree.look(this.loading && !rows.length && !this.error, t.motion.cx).over(
          "tree-wait",
          moving
            ? this.movingRows(moving, t)
            : rows.length
              ? this.scrollList(
                  t,
                  "files-tree",
                  rows.length,
                  (i) => rows[i].path,
                  (range) => rows.slice(range.start, range.end).map((row) => this.treeRow(row, t)),
                  (path, cx) => {
                    const row = rows.find((r) => r.path === path);
                    if (row) this.press(row, cx);
                  },
                  this.treeScroll,
                )
              : this.error
                ? trouble(
                    t,
                    failed("Couldn't read this folder", this.error),
                    textButton("files-again", "Try again", t, (cx) => {
                      this.context.dirtyAt = Date.now();
                      this.refresh(cx);
                    }),
                  )
                : this.loading
                  ? v_flex().flex_1()
                  : notice(this.root ? "This folder is empty" : "No folder to show files from", t.muted),
          (come) =>
            rowBars(t, {
              left: distance.side + ICON + distance.icon, // Past the slot of a folder's chevron.
              real: come
                ? rows.slice(0, ROWS).map(({ name, depth }) => ({ name: drawnPx(name, TEXT), inset: depth * 18 }))
                : [],
            }),
        ),
      )
      .children([this.unsaved(t)].filter(Boolean)) // At the foot, so no row moves under the pointer.
      .when(this.limited, (e) =>
        e.child(
          div()
            .flex_none()
            .px(distance.box)
            .py(distance.ends)
            .text_size(TEXT)
            .text_color(t.dim)
            .border_t(1)
            .border_color(t.border)
            .child("Showing up to 500 items in each folder and 5,000 in all"),
        ),
      );
  }

  searchView(t) {
    const r = this.results?.context === this.context ? this.results : null,
      size = settings().font_size;
    const note = !r
      ? ""
      : r.searching
        ? "Searching…"
        : r.error
          ? ""
          : r.count
            ? `${r.limited || r.more ? `${thousands(r.count)}+ results` : count(r.count, "result", "results")} in ${count(r.groups.length, "file", "files")}`
            : "";
    // Where the box has no room for the count beside the words, it goes over the results: in the column
    // always, and in a narrow panel when it would leave less than QUERY_MIN to type in.
    const none = r && !r.searching && !r.error && !r.count,
      under =
        Boolean(note) &&
        (this.columned() || (this.width > 0 && this.width - BOX_TAKES - figuresPx(note, TEXT) < QUERY_MIN));
    return v_flex()
      .flex_1()
      .min_h(0)
      .child(
        this.box(
          "search-text",
          this.searchInput,
          this.searchFocused,
          under ? "" : note,
          this.query ? (cx) => this.clearSearch(cx) : null,
          t,
        ),
      )
      .when(under, (e) =>
        e.child(
          div()
            .id("search-summary")
            .flex_none()
            .px(distance.box)
            .pt(distance.next)
            .text_color(t.dim)
            .child(figures(note, TEXT)),
        ),
      )
      .child(
        this.waits.results.look(Boolean(r?.searching && !r.rows?.length), t.motion.cx).over(
          "results-wait",
          r?.error
            ? trouble(
                t,
                r.error,
                textButton("search-again", "Try again", t, (cx) => this.search(cx)),
              )
            : r?.rows?.length
              ? this.scrollList(
                  t,
                  "search-results",
                  r.rows.length,
                  (i) => (r.rows[i].group ? `g:${r.rows[i].group.path}` : `h:${r.rows[i].path}:${r.rows[i].hit.line}`),
                  (range) => r.rows.slice(range.start, range.end).map((row) => this.searchRow(row, t, size)),
                  (key, cx) => {
                    const hit = r.rows.find((row) => row.hit && `h:${row.path}:${row.hit.line}` === key);
                    if (hit) {
                      this.show({ path: hit.path, line: hit.hit.line, mark: r.query }, cx);
                      cx.notify();
                    }
                  },
                  this.searchScroll,
                )
              : none
                ? notice(
                    `Nothing in these files matches ${quoted(r.query)}`,
                    t.muted,
                    textButton("search-none", "Clear", t, (cx) => this.clearSearch(cx)),
                  )
                : notice(
                    !r
                      ? this.isRepo
                        ? "Searches every file Git doesn't ignore. Capitals don't matter."
                        : this.root
                          ? "Search only works in a Git repository"
                          : "No folder to search"
                      : "",
                    t.dim,
                  ),
          () => rowBars(t),
        ),
      )
      .when(Boolean(r?.limited), (e) =>
        e.child(
          div()
            .flex_none()
            .px(distance.box)
            .py(distance.ends)
            .text_size(TEXT)
            .text_color(t.dim)
            .border_t(1)
            .border_color(t.border)
            .child(`Showing the first ${thousands(LIMITS.searchHits)} results. Narrow the search to see the rest.`),
        ),
      );
  }

  // The same row as tc-changes' header: the session first, then what the panel shows, and View last.
  header(t) {
    const { target, cwd } = this.location(),
      here = { target, folder: this.root ?? cwd },
      sessions = this.sessions();
    const pickerPx = this.picker.px(sessions, this.picked(), here),
      menuPx = (label) => MENU_BUTTON_PX + textPx(label, TEXT);
    const room = this.width - 2 * EDGE - switchPx(Object.values(VIEWS)) - menuPx("View") - 2 * HEADER_GAP;
    // In a panel too narrow for the session's name beside them, Files and Search head the View menu,
    // whose button names the picked one, as Changes' compare choices do.
    const merged = this.width > 0 && room < Math.min(pickerPx, PICKER_FLOOR);
    const choose = (view, cx) => {
      this.setView(view, cx);
      if (view === "search") this.searchInput.focus();
      cx.notify();
    };
    return h_flex()
      .id("files-header")
      .h(PANE_STRIP + 1) // Its line. The row is on one line with the bars over the panes beside it.
      .flex_none()
      .px(EDGE)
      .gap(HEADER_GAP)
      .items_center()
      .border_b(1)
      .border_color(t.border)
      .text_size(TEXT)
      .line_height(WORDS_TALL)
      .child(
        h_flex()
          .flex_1()
          .min_w(0)
          .overflow_hidden()
          .gap(HEADER_GAP)
          .child(
            this.picker.render(t, sessions, this.picked(), here, {
              room: !this.width
                ? undefined
                : merged
                  ? this.width - 2 * EDGE - menuPx(VIEWS[this.view]) - HEADER_GAP
                  : room,
              width: this.width,
              onPin: (address, cx) => this.pin(address, cx),
            }),
          )
          .when(!merged, (e) =>
            e.child(
              switcher(
                "view",
                Object.entries(VIEWS).map(([id, label]) => ({ id, label })),
                this.view,
                t,
                choose,
              ),
            ),
          ),
      )
      .child(
        this.viewMenu.render(
          t,
          div()
            .flex_none()
            .child(merged ? VIEWS[this.view] : "View"),
          [
            ...(merged
              ? Object.entries(VIEWS).map(([id, label]) => ({
                  id: `view-${id}`,
                  label,
                  checked: this.view === id,
                  line: id === "search",
                  action: (cx) => choose(id, cx),
                }))
              : []),
            {
              id: "wrap-lines",
              label: "Wrap long lines",
              on: wrapping(),
              action: () => setShared(WRAP_KEY, !wrapping()),
            },
            { id: "show-ignored", label: "Ignored files", on: !this.hideIgnored, action: () => this.toggleIgnored() },
          ],
          { width: 200, align: "right" },
        ),
      );
  }

  close() {
    keepBoxes();
  }
  render(cx) {
    // A draw that Herdr cuts off gets no further, and nothing it drew was measured.
    if (this.drawnAt) this.drawnAt.drawn = [];
    const el = this.motion.drawing(cx, () => this.draw(cx));
    for (const i of this.drawnAt?.drawn.splice(0) ?? []) this.drawnAt.pieces.add(i);
    return el;
  }
  draw(cx) {
    this.widening.now();
    if (shared(HANDOFF)) this.takeHandoff(cx);
    if (this.wasTyping && !this.wasTyping.to) cx.timer.after(0, (cx) => this.typeOn(cx));
    if (this.key() !== this.context?.key) this.refresh(cx);
    else this.refreshIfDue(cx);
    // A query typed before the folder was known to be a checkout still gets its file list.
    if (this.quick.trim()) this.loadList(cx);
    const t = dress(this.motion.on(theme(), cx)),
      searching = this.view === "search";
    this.recolorCode(t, cx);
    // Bare in the layout's sheet, as Herdr's own panels are; anywhere else, on a filled background.
    const bare = props()?.bare === true;
    return (
      v_flex()
        .id("files")
        .map(tipRoom(t, "files", 6))
        .size_full()
        .when(bare && panelInSight(), (e) => e.max_w(panelInSight()))
        .min_h(0)
        .overflow_hidden()
        .when(!bare, (e) => e.bg(t.background))
        .text_color(t.foreground)
        .text_size(TEXT)
        .track_focus(this.handle)
        .children(
          this.wasTyping
            ? [
                keeps.stand(this.wasTyping, cx, () => {
                  this.wasTyping = null;
                }),
              ]
            : [],
        )
        // Go to file splits a long name for its cut from this width; 0 until the first layout.
        .on_size_change((size, cx) => {
          const zoom = settings().zoom ?? 1,
            width = size.width / zoom,
            height = size.height / zoom;
          if (height !== this.height) {
            this.height = height;
            if (this.page) cx.notify();
          }
          if (width === this.width && !this.widening.next) return;
          this.widening.change(
            cx,
            () => {
              this.width = width;
            },
            (cx, drawn) => {
              // Saved to disk, so only when the layout changes rather than on every step of a drag.
              if (bare && layoutAt(this.width) !== layoutAt(shared(SIDE_WIDTH) ?? 0)) setShared(SIDE_WIDTH, this.width);
              if (!drawn) cx.notify();
              const comes = this.columned() && !this.wasColumned;
              this.wasColumned = this.columned();
              if (comes) {
                if (this.file) this.reveal(this.file, cx);
                else this.fillBeside(cx);
              }
            },
          );
        })
        .on_mouse_down("left", () => this.handle.focus())
        .on_modifiers_changed((e, cx) => this.names.modifiers(e, cx))
        .on_scroll_wheel(() => {}) // Heard as a sign that you're reading (shared/use-count.js).
        .map(
          panelKeys(t, (e, cx) => {
            if (pastes(e, cx)) return;
            const inList = this.quickFocused || this.searchFocused || this.find.focused,
              mod = /^(?:ctrl|cmd)-(\w)$/.exec(e.keystroke)?.[1];
            if (mod === "f" && this.fileShown() && this.find.view) {
              this.find.start(cx);
              cx.stop_propagation();
              return;
            }
            if (mod === "l" && this.fileShown() && this.code && !inList) {
              this.pointAt(cx);
              cx.stop_propagation();
              return;
            }
            if (e.key === "escape" && this.find.open && this.find.view) {
              this.find.close(cx);
              cx.stop_propagation();
              return;
            }
            if (this.edit.early(e) || (!this.place && !inList && this.fileShown() && this.code?.key(e, cx))) {
              cx.stop_propagation();
              return;
            }
            if (this.edit.now && (e.keystroke === "ctrl-s" || e.keystroke === "cmd-s")) {
              cx.spawn((cx) => this.edit.save(cx));
              cx.stop_propagation();
              return;
            }
            if (
              e.key === "escape" &&
              ([this.who, this.names, this.problems].some(({ card }) => card.isUp) || this.side.now) &&
              !this.edit.now
            ) {
              if (this.problems.card.isUp) this.problems.close(cx);
              else if (this.names.card.isUp) this.names.close(cx);
              else if (this.who.card.isUp) this.who.close(cx);
              else this.side.close();
              this.handle.focus();
              cx.stop_propagation();
              cx.notify();
              return;
            }
            if (e.key === "escape" && this.edit.now && (this.edit.focused || this.edit.now.both)) {
              this.edit.escape(cx);
              cx.stop_propagation();
              return;
            }
            if (e.keystroke === "ctrl-p" || e.keystroke === "cmd-p") {
              this.openQuick(undefined, cx);
              cx.stop_propagation();
              cx.notify();
              return;
            }
            if (this.quickFocused && (e.key === "down" || e.key === "up")) {
              const count = this.matches().length;
              if (count) {
                this.quickAt = (this.quickAt + (e.key === "down" ? 1 : -1) + count) % count;
                this.matchScroll.scroll_to_item(this.quickAt);
              }
              cx.stop_propagation();
              cx.notify();
              return;
            }
            if (e.key !== "escape") return;
            if (this.quickFocused && this.recalls) {
              this.recalls = null;
              this.quickInput.blur();
            } else if (this.quickFocused && this.quick) this.clearQuick(cx);
            else if (this.searchFocused && this.searchInput.value()) this.clearSearch(cx);
            else if (this.columned() ? this.file?.prev || this.file?.back : this.fileShown()) this.goBack(cx);
            else {
              this.quickInput.blur();
              this.searchInput.blur();
            }
            this.handle.focus();
            cx.stop_propagation();
            cx.notify();
          }),
        )
        .child(this.header(t))
        .when(!this.columned(), (e) =>
          e.child(
            this.side.isFront
              ? this.side.view(t)
              : this.fileShown()
                ? this.preview(t, cx)
                : searching
                  ? this.searchView(t)
                  : this.filesView(t),
          ),
        )
        // h_flex centers its children, so each side takes the full height itself.
        .when(this.columned(), (e) =>
          e.child(
            h_flex()
              .flex_1()
              .min_h(0)
              .child(
                v_flex()
                  .id("list-column")
                  .w(listColumn(this.width))
                  .h_full()
                  .flex_none()
                  .border_r(1)
                  .border_color(t.border)
                  .child(this.side.now ? this.side.view(t) : searching ? this.searchView(t) : this.filesView(t)),
              )
              .child(
                v_flex()
                  .flex_1()
                  .min_w(0)
                  .h_full()
                  .child(
                    this.file
                      ? this.preview(t, cx)
                      : this.loading || !this.root || this.error
                        ? div()
                        : notice("Select a file to read it", t.dim),
                  ),
              ),
          ),
        )
    );
  }
}
