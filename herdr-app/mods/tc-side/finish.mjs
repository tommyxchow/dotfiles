// Tells which resting Claude Code sessions are finished, and closes the ones asked for. The sidebar's "Close finished"
// (finished.js) runs it as `node finish.mjs look|close <sessions>`, each { address, turn }: the terminal, and the turn the
// sidebar saw it rest at. It prints { <address>: { why, note } }: `why` is null for a finished one, else the first thing
// that says it isn't, a key of WHY in shared/session-stands.js, and `note` is where its work went or what's in the way.
//
// Finished: at rest, its last turn answered and asking nothing, no words waiting in its input, nothing it started still
// running or due, its checkout clean, and every commit it made on the default branch, in a merged pull request, or taken by
// the session that lands several branches together (joined.mjs). What can't be told counts as not finished. `close` looks at each again first, then ends only the session: it changes no
// file, branch or worktree, and leaves a shell the session was started from.

import { execFile, spawn } from "node:child_process";
import {
  closeSync,
  existsSync,
  fstatSync,
  openSync,
  readFileSync,
  readSync,
  readdirSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { joinedInto } from "./joined.mjs";
import { letFinish } from "./let-finish.mjs";
import { locked } from "./owner-lock.mjs";
import { connect } from "../tc-docs/no-handle.mjs";

// Git and GitHub answer in under a second here; past this they aren't going to.
const ASK_MS = 10_000;
// How many are looked at together. More only queue behind the disk, and this runs beside work.
const AT_ONCE = 4;
// The end of a transcript, which holds the last turn and the folders worked in lately. A long session's runs to hundreds of megabytes.
const TAIL = 4 * 1024 * 1024;

const run = (command, args, { cwd, env = {}, timeout = ASK_MS } = {}) =>
  new Promise((resolve, reject) => {
    execFile(
      command,
      args,
      {
        cwd,
        timeout,
        encoding: "utf8",
        windowsHide: true,
        maxBuffer: 32 * 1024 * 1024,
        env: { ...process.env, ...env },
      },
      (error, stdout, stderr) => (error ? reject(Object.assign(error, { stderr })) : resolve(stdout)),
    );
  });
// A session's own git could be waiting on the index, so nothing here takes its lock.
const git = async (folder, ...args) =>
  (await run("git", ["-C", folder, ...args], { env: { GIT_OPTIONAL_LOCKS: "0", LC_ALL: "C" } })).trim();
const says = (folder, ...args) =>
  git(folder, ...args).then(
    () => true,
    () => false,
  );
// What a test stands in for: every call to hc and to HQ's scripts, and the look at a terminal.
// A session takes a second or two to quit on /exit, and longer on a busy computer, hence `quitMs`.
export const io = { run, paintOf: (...asked) => paintOf(...asked), quitMs: 12_000 };
const APP = fileURLToPath(new URL("../..", import.meta.url)); // The home of the window that ran this, two folders above its mod.
const lines = (text) => text.split(/\r?\n/).filter(Boolean);
const home = () => homedir().replace(/\\/g, "/");
const isFolder = (path) => {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
};

// ---- what it said last

export function tailOf(file, most = TAIL) {
  const fd = openSync(file, "r");
  try {
    const { size } = fstatSync(fd),
      length = Math.min(size, most),
      buffer = Buffer.alloc(length);
    readSync(fd, buffer, 0, length, size - length);
    return buffer.toString("utf8").split("\n");
  } finally {
    closeSync(fd);
  }
}

const parts = (one) =>
  typeof one.message?.content === "string"
    ? [{ type: "text", text: one.message.content }]
    : (one.message?.content ?? []);
const words = (one) =>
  parts(one)
    .filter((part) => part.type === "text")
    .map((part) => part.text)
    .join("\n");

// How a transcript's last turn ended: `fresh` with none yet, `cut` when it was interrupted, failed or never got an
// answer, else all it `said` since a person last wrote, a message each.
export function lastTurn(transcript) {
  const said = [];
  let local = false; // Whether what was just passed is what a command like /model printed.
  for (let i = transcript.length - 1; i >= 0; i--) {
    if (!/"type":"(assistant|user)"/.test(transcript[i])) continue;
    let one;
    try {
      one = JSON.parse(transcript[i]);
    } catch {
      continue;
    } // The first line of a tail starts partway through.
    if ((one.type !== "assistant" && one.type !== "user") || one.isSidechain || one.isMeta || one.isCompactSummary)
      continue; // A summary Claude Code wrote of what came before is stored as if you had.
    const text = words(one);
    if (one.type === "assistant") {
      if (!said.length && (one.isApiErrorMessage || !text.trim())) return { cut: true };
      if (text.trim()) said.unshift(text);
      continue;
    }
    // A background command that finished, or another session, writes here too, and answers nothing it asked you.
    if (
      one.origin?.kind === "task-notification" ||
      one.origin?.kind === "peer" ||
      /^\s*<task-notification>/.test(text)
    ) {
      if (!said.length) return { cut: true };
      continue;
    }
    if (/^\s*<(local-command|bash-)/.test(text)) {
      local = true;
      continue;
    }
    if (local && /^\s*<command-/.test(text)) {
      local = false;
      continue;
    }
    if (!said.length) return { cut: true };
    if (text.trim()) break; // An answer to a tool has no words of its own.
  }
  return said.length ? { said } : { fresh: true };
}

// Whether a turn asks something, as HQ judges a worker's close (close_asks in finished-workers.sh): a Next block, a
// choice marked recommended, or a question at the end. In any of its messages, since a short note can follow the one that asks.
export const asks = (said) =>
  said.some((message) => {
    const text = message.replace(/\r/g, ""),
      last =
        text
          .trim()
          .split(/\n\s*\n/)
          .at(-1) ?? "";
    return (
      /^[*_# ]*Next[*_]*( \(|:|[*_ ]*$)/m.test(text) ||
      /(^|\s)[*_`]*a[.)][*_`]*\s.*recommended/im.test(text) ||
      /\?(["')*_\s]|$)|(^|[^a-z\d])(tell me|let me know|still open|want me to|should I|do you want|shall I)([^a-z\d]|$)/i.test(
        last,
      )
    );
  });

// The lines of a whole transcript about a prompt it set itself for later, with the answers to those calls. They can be
// anywhere in it, so it's read a piece at a time and only these are kept.
export function timersIn(file, piece = TAIL) {
  const fd = openSync(file, "r"),
    buffer = Buffer.alloc(piece),
    about = ["CronCreate", "CronDelete", "ScheduleWakeup"],
    found = [];
  try {
    for (let rest = Buffer.alloc(0), read = piece; read > 0;) {
      read = readSync(fd, buffer, 0, piece, null);
      const all = Buffer.concat([rest, buffer.subarray(0, read)]),
        end = read > 0 ? all.lastIndexOf(10) + 1 : all.length,
        whole = all.subarray(0, end);
      rest = all.subarray(end);
      if (!about.some((word) => whole.includes(word))) continue;
      for (const line of whole.toString("utf8").split("\n")) {
        if (!about.some((word) => line.includes(word))) continue;
        found.push(line);
        try {
          for (const part of parts(JSON.parse(line)))
            if (part.type === "tool_use" && part.name.startsWith("Cron")) about.push(part.id);
        } catch {}
      }
    }
  } finally {
    closeSync(fd);
  }
  return found;
}

// When a schedule made at `at` runs for the last time: 30 days on, when Claude Code drops it, or the one time it was for.
// One time on a day of the week isn't worked out, so that one counts for the 30 days too.
const MONTH = 30 * 86_400_000;
function lastRun({ cron, recurring }, at) {
  const [minute, hour, day, month, weekday] = String(cron).trim().split(/\s+/),
    number = /^\d+$/;
  if (
    recurring !== false ||
    weekday !== "*" ||
    ![minute, hour].every((part) => number.test(part)) ||
    ![day, month].every((part) => number.test(part) || part === "*")
  )
    return at + MONTH;
  const from = new Date(at),
    run = new Date(
      from.getFullYear(),
      month === "*" ? from.getMonth() : month - 1,
      day === "*" ? from.getDate() : day,
      hour,
      minute,
    );
  if (run < at - 120_000) {
    if (day === "*") run.setDate(run.getDate() + 1);
    else if (month === "*") run.setMonth(run.getMonth() + 1);
    else run.setFullYear(run.getFullYear() + 1);
  }
  return +run + 10 * 60_000; // It waits for the session to be at rest.
}

// Whether it still has a prompt of its own to come, which would end with the session. A wakeup is due for as long as it
// asked for, and Claude Code can be a minute late with it. A schedule goes once it's taken back by its id, after 30 days, or
// when it was for one time and that's past.
export function scheduled(found, now = Date.now()) {
  const jobs = new Map(),
    dropped = new Map();
  let due = 0;
  for (const line of found) {
    let one;
    try {
      one = JSON.parse(line);
    } catch {
      continue;
    }
    const at = Date.parse(one.timestamp) || now;
    for (const { type, name, id, input, tool_use_id, content, is_error } of parts(one)) {
      if (type === "tool_use" && name === "ScheduleWakeup")
        due = input?.stop ? 0 : at + ((input?.delaySeconds ?? 3600) + 120) * 1000;
      else if (type === "tool_use" && name === "CronCreate")
        jobs.set(id, { until: lastRun(input ?? {}, at), says: "" });
      else if (type === "tool_use" && name === "CronDelete") {
        dropped.set(
          id,
          [...jobs].filter(([, { says }]) => input?.id && says.includes(input.id)),
        );
        for (const [key] of dropped.get(id)) jobs.delete(key);
      } else if (type === "tool_result" && is_error)
        for (const [key, job] of dropped.get(tool_use_id) ?? []) jobs.set(key, job); // It was refused, so it still runs.
      else if (type === "tool_result" && jobs.has(tool_use_id)) jobs.get(tool_use_id).says = JSON.stringify(content);
    }
  }
  return due > now || [...jobs.values()].some(({ until }) => until > now);
}

// ---- the words waiting in its input

// The part of a painted row left of a column, with every color code kept. A wide character, like an emoji, takes two columns.
const WIDE = /[\p{Emoji_Presentation}\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\uff00-\uff60]/u;
function within(row, edge) {
  let at = 0;
  return row.replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b\[[\d;:?<=>]*[ -/]*[@-~]|./gsu, (one) => {
    if (one[0] === "\x1b" || /[\p{M}\u200d]/u.test(one)) return one;
    at += WIDE.test(one) ? 2 : 1;
    return at > edge ? "" : one;
  });
}

function plain(row) {
  return row
    .replace(/\x1b\][^\x07\x1b]*(\x07|\x1b\\)/g, "")
    .replace(/\x1b\[[\d;:?<=>]*[ -/]*[@-~]/g, "")
    .replace(/\xa0/g, " ");
}

// The box's bottom edge is all line, and so is its top one but for the session's name near its right end, however narrow the window.
const isEdge = (row) => /^─{20,}|^─{2,} \S.* ─+\s*$/.test(plain(row));

// What `hc attach --observe` paints, with its colors. Null when no input box is on it, like under a menu. Claude Code's
// own suggestion sits in the box too, and only being dim tells it from typed words. A shell command keeps its !, so none reads
// as nothing typed or as our own /exit.
export function typedIn(paint) {
  const rows = paint.split(/\r?\n/);
  // Every row of what's typed is indented, so a line drawn in it isn't an edge of the box.
  const rules = rows.map((row, i) => (isEdge(row) ? i : -1)).filter((i) => i >= 0),
    [top, bottom] = rules.slice(-2);
  const mark = bottom === undefined ? "" : plain(rows[top + 1])[0];
  if (mark !== "❯" && mark !== "!") return null;
  // Claude Code's /buddy pet stands past the box's right edge, in its rows. It leaves on January 3, and `within` can go then.
  const edge = Math.max(...[top, bottom].map((i) => plain(rows[i]).match(/^─+/)[0].length));
  const box = rows
    .slice(top + 1, bottom)
    .map((row) => within(row, edge))
    .join("\n")
    .replace(/\x1b\[2m[\s\S]*?(\x1b\[(?:0|22)?m|$)/g, "");
  return plain(box)
    .slice(mark === "!" ? 0 : 1)
    .trim();
}

// The words in OpenCode's box, in its full window or in Mini, or null when they can't be told.
//
// `hc attach --observe` paints the whole screen first, a row a line, then puts the cursor in its place, and marks the end with what
// the agent is doing. Of a program that takes the whole window, like the full one or vim, the shell's screen comes before its own.
// The prompt is the bar the cursor is right behind. Under a menu, a dialog or a question the cursor is elsewhere, and a draft can be
// behind those. The full window's box has the model on its last row and a foot under it, and Mini's is at the left edge.
const PLACEHOLDER = /^Ask anything(, \/ for commands, @ for context…|… "[^"]*")$/;
// The first picture, or null until all of it is in.
function firstOf(paint) {
  const end = paint.indexOf("\x1b]7501;");
  return end < 0 ? null : paint.slice(0, end);
}
// Claude Code and OpenCode turn 2031, news of a light or dark theme, off for as long as an editor they opened is in front (Claude Code
// 2.1.358). It's written down nowhere. If that ends, no box shows as empty, so nothing is sent or closed, rather than a draft lost.
const hasEditor = (first) => !first.includes("\x1b[?2031h");
// The rows of the screen in front, with their colors, and the row the cursor is in. The shell's own comes before it in the picture, and can
// have what an earlier session left there.
function inFront(first) {
  const screen = first
      .split("\x1b[?1049h")
      .at(-1)
      .replace(/^[^]*\x1b\[H/, ""),
    [, row, column] = [...screen.matchAll(/\x1b\[(\d+);(\d+)H/g)].at(-1) ?? [];
  return { screen, cursor: row - 1, column: Number(column) };
}
function exactCommand(paint, command) {
  const { screen, cursor, column } = inFront(firstOf(paint) ?? ""),
    rows = screen.split(/\r?\n/),
    bottom = rows.findLastIndex(isEdge);
  if (bottom <= cursor) return false;
  const edge = plain(rows[bottom]).match(/^─+/)[0].length;
  return column === 3 + command.length && plain(within(rows[cursor] ?? "", edge)).trimEnd() === `❯ ${command}`;
}
// The words in Claude Code's box, or null when nothing proves what they are. The cursor is in the box whenever typing goes there
// (360 of 360 looks at six sessions at work, 2026-12-31), and elsewhere under a menu, so another box on the screen doesn't count.
function typedInClaude(first) {
  const { screen, cursor } = inFront(first),
    [top, bottom] = screen
      .split(/\r?\n/)
      .flatMap((row, i) => (isEdge(row) ? [i] : []))
      .slice(-2);
  return cursor > top && cursor < bottom ? typedIn(screen) : null;
}
// Whether a draft is put away in Claude Code, by Ctrl+S, or null when that can't be told. Its box looks empty then, and it's back in there after
// the next message, so only closing the session loses it. The row over the box says so for as long as it's away, in every window that shows
// the box, down to 21 columns (Claude Code 2.1.358, tried 2026-12-31). In a very low window that row isn't there, and one that's cut off can't say.
// Nor can the menu of commands, which covers it until Esc closes that. The one that's picked there has a mark, further in than your own words above it.
const MENU_ROWS = 12;
function hasPutAway(first) {
  const rows = inFront(first).screen.split(/\r?\n/),
    [top] = rows.flatMap((row, i) => (isEdge(row) ? [i] : [])).slice(-2);
  if (!(top > 0) || rows.slice(Math.max(0, top - MENU_ROWS), top).some((row) => /^ +❯ \//.test(plain(row))))
    return null;
  const over = plain(rows[top - 1]);
  return /\bdraft stash/.test(over) || (over.trimEnd().endsWith("…") ? null : false);
}
// Claude Code leaves it on for an editor like Notepad, and says so where its box was. This only picks the words for it, since there's no box.
function waitsOnEditor(first) {
  const rows = inFront(first).screen.split(/\r?\n/).map(plain),
    [top, bottom] = rows.flatMap((row, i) => (isEdge(row) ? [i] : [])).slice(-2);
  return (
    bottom !== undefined &&
    /^\s*Save and close the editor to continue/.test(
      rows
        .slice(top + 1, bottom)
        .join(" ")
        .replace(/\s+/g, " "),
    )
  );
}
function typedInOpenCode(first) {
  const screen = first
      .split("\x1b[?1049h")
      .at(-1)
      .replace(/^[^]*\x1b\[H/, ""),
    from = screen.indexOf("\r\n"),
    cursor = from < 0 ? null : /\x1b\[(\d+);(\d+)H/.exec(screen.slice(from));
  if (!cursor) return null;
  const rows = screen
    .slice(0, from + cursor.index)
    .split("\r\n")
    .map(plain);
  let at = cursor[1] - 1,
    bar = rows[at]?.search(/(?<=^ *)┃/) ?? -1;
  const isHere = bar >= 0;
  if (!isHere) {
    // Words that still show beside a menu are words all the same.
    at = rows.findLastIndex((row) => /╹▀{20}/.test(row)) - 1;
    bar = rows[at + 1]?.indexOf("╹") ?? -1;
    if (rows[at]?.[bar] !== "┃") return null;
  }
  let top = at,
    foot = at + 1;
  while (rows[top - 1]?.[bar] === "┃") top--;
  while (rows[foot]?.[bar] === "┃") foot++;
  const under = rows[foot]?.slice(bar).match(/^╹▀+/)?.[0];
  if (!under && bar > 0) return null;
  const box = rows
      .slice(top, under ? foot - 1 : foot)
      .map((row) => row.slice(bar + 1, under && bar + under.length).trim()),
    words = box.join("\n").trim(),
    isAtStart = isHere && cursor[2] - 1 - bar <= (under ? 3 : 2);
  if (words && !((isAtStart || !isHere) && PLACEHOLDER.test(words.replace(/\s+/g, " ")))) return words;
  // An empty prompt can stay behind an editor, and with the cursor hidden the box may be half drawn. Blank rows can be the end of a
  // longer draft, whose words are scrolled out of the box. A low window shows one row of any, and leaves out the blank rows Mini has
  // around its box, which is at the top of the window after Clear screen.
  const isCursorHidden = first.lastIndexOf("\x1b[?25l") > first.lastIndexOf("\x1b[?25h"),
    isLow = under ? !top : foot < 3 && Boolean(rows[0].trim() || rows[2]?.trim());
  return isAtStart && !hasEditor(first) && !isCursorHidden && !isLow && (words || box.length <= (under ? 3 : 1))
    ? ""
    : null;
}

// What a session's box holds, as { box, words }. Of Claude Code and OpenCode, "empty" and "draft" are proof: all of the first picture is
// there, with no editor in front, and the box is on it. Only on those is anything sent or closed. The rest say what's in the way:
// "editor" for one the agent opened, "covered" for a menu or a prompt, "unknown" for a picture that isn't all there. "none" is another
// program, with no box to read.
//
// "stashed" is an empty box with a draft that's put away, and "low" one that can have that where the window is too low to say so. A message
// can go in all the same, and only closing the session loses the draft. `away` is that too, whatever the box has.
//
// Each has a reader of its own, since a conversation can show the other's box. Where Herdr doesn't name OpenCode ("hidden"), no box is empty.
export function lookIn(paint, app) {
  const has = (words) => ({ box: words ? "draft" : "empty", words });
  if (!["claude-code", "opencode", "hidden"].includes(app)) {
    const words = typedIn(paint);
    return words === null ? { box: paint.trim() ? "none" : "unknown" } : has(words);
  }
  // The end mark is what the program said it's doing. An OpenCode without a name has said nothing, but the cursor comes after all the rows,
  // so its box can't be told from less than all of them.
  const first = firstOf(paint) ?? (app === "hidden" && paint ? paint : null);
  if (first === null) return { box: "unknown" };
  if (hasEditor(first) || (app === "claude-code" && waitsOnEditor(first))) return { box: "editor" };
  const words = app === "claude-code" ? typedInClaude(first) : typedInOpenCode(first);
  if (app === "hidden" && words === "") return { box: "none" };
  if (words === null) return { box: "covered" };
  const away = app === "claude-code" && hasPutAway(first);
  return { ...has(words), away, ...(!words && away !== false && { box: away ? "stashed" : "low" }) };
}
export const boxOf = (paint, app) => lookIn(paint, app).box;
// Whether Claude Code's question about work that would stop with it is what's open. Only after /exit does that say anything.
function asksToQuit(paint) {
  const [, menu = ""] = plain(inFront(firstOf(paint)).screen).match(/.*^\s*▔{20,}([^]*)$/ms) ?? [];
  return /^\s*The following will stop when you exit/m.test(menu);
}

const isWhole = (paint) => firstOf(paint) !== null;
// Watches a terminal, without typing or resizing, until its first full picture is in.
// `enough` says when what's there will do. A session at work never stops painting, and its first picture is the whole screen.
const paintOf = (address, enough = null) =>
  new Promise((resolve) => {
    const watch = spawn("hc", ["attach", "--observe", address], {
      stdio: ["ignore", "pipe", "ignore"],
      windowsHide: true,
    });
    let paint = "",
      quiet = null;
    const end = () => {
        clearTimeout(quiet);
        clearTimeout(late);
        watch.kill();
        resolve(paint);
      },
      late = setTimeout(end, 5000);
    watch.stdout.setEncoding("utf8").on("data", (more) => {
      paint += more;
      clearTimeout(quiet);
      quiet = setTimeout(end, 250);
      if (enough?.(paint)) end();
    });
    watch.on("error", end).on("close", end);
  });

// ---- where its work is

// The branch everyone's work ends up on, as this checkout last saw it. With no remote, the local one.
async function mainOf(folder) {
  const remote = Boolean(await git(folder, "remote").catch(() => ""));
  const head = remote && (await git(folder, "symbolic-ref", "--short", "refs/remotes/origin/HEAD").catch(() => ""));
  if (head) return { remote, main: head };
  for (const name of remote ? ["origin/main", "origin/master"] : ["main", "master"])
    if (await says(folder, "rev-parse", "--verify", "--quiet", name)) return { remote, main: name };
  return { remote, main: null };
}

// The branches with a commit made in this checkout since `since` at their end, besides the one it's on. Git's log of
// what the checkout did tells those from branches it only visited.
async function leftBehind(folder, head, since) {
  const made = new Set();
  for (const line of lines(
    await git(folder, "log", "-g", "-300", "--format=%H%x09%ct%x09%gs", "HEAD").catch(() => ""),
  )) {
    const [sha, at, did] = line.split("\t");
    if (
      Number(at) * 1000 >= since &&
      /^(commit|cherry-pick|revert|am)\b|^(rebase|pull)\b.*\((pick|continue|reword|edit|squash|fixup)\)|Merge made by/.test(
        did,
      )
    )
      made.add(sha);
  }
  return lines(await git(folder, "for-each-ref", "--format=%(objectname) %(refname:short)", "refs/heads"))
    .map((line) => [line.slice(0, 40), line.slice(41)])
    .filter(([sha]) => sha !== head && made.has(sha));
}

// A squash merge leaves the branch's own commits off the main one, so only GitHub knows. Null when it can't say.
const pullsOf = (folder, branch) =>
  letFinish(
    "gh",
    ["pr", "list", "--head", branch, "--state", "all", "--limit", "20", "--json", "number,state,headRefOid"],
    { cwd: folder },
  )
    .then(JSON.parse)
    .catch(() => null);

// { why, note } for one end of a branch.
async function wentWhere(folder, sha, branch, { remote, main }, pulls) {
  if (main && (await says(folder, "merge-base", "--is-ancestor", sha, main)))
    return { why: null, note: `On ${main.replace(/^origin\//, "")}` };
  if (!remote) return { why: main ? "unmerged" : "unsure" };
  const unpushed = (await git(folder, "rev-list", "--count", sha, "--not", "--remotes")) !== "0";
  const found = branch ? await pulls(folder, branch) : null;
  const open = found?.find((pr) => pr.state === "OPEN");
  if (open) return { why: "open", note: `#${open.number}` };
  for (const pr of found?.filter((one) => one.state === "MERGED") ?? []) {
    if (pr.headRefOid === sha || (await says(folder, "merge-base", "--is-ancestor", sha, pr.headRefOid)))
      return { why: null, note: `#${pr.number} merged` };
  }
  const into = unpushed && joinedInto(folder, sha, branch);
  if (into) return branch && !found ? { why: "unsure" } : { why: null, note: `In ${into}` }; // GitHub couldn't say whether a pull request is open.
  return { why: unpushed ? "unpushed" : branch && !found ? "unsure" : "unmerged" };
}

export async function workIn(folder, since = 0, pulls = pullsOf) {
  if (!isFolder(folder)) return { why: "gone" };
  if (!(await says(folder, "rev-parse", "--show-toplevel"))) return { why: "nogit" };
  const head = await git(folder, "rev-parse", "--verify", "HEAD").catch(() => null);
  if (!head) return { why: "unsure" };
  const loose = lines(await git(folder, "status", "--porcelain")).filter(
    (line) => !/^\?\? (.*\/)?\.DS_Store$/.test(line),
  );
  if (loose.length) return { why: "edits" };
  const at = await mainOf(folder),
    branch = await git(folder, "branch", "--show-current");
  const here = await wentWhere(folder, head, branch, at, pulls);
  if (here.why) return here;
  for (const [sha, name] of await leftBehind(folder, head, since)) {
    const there = await wentWhere(folder, sha, name, at, pulls);
    if (there.why) return there;
  }
  return here;
}

// The checkouts a session worked in, its own first, as { top, linked }: linked for a worktree, like one it made for itself.
export async function placesOf(transcript, own) {
  const seen = new Set([
      own,
      ...transcript
        .map((line) => /"cwd":("(?:[^"\\]|\\.)*")/.exec(line)?.[1])
        .filter(Boolean)
        .map((text) => JSON.parse(text)),
    ]),
    found = new Map();
  for (const folder of [...seen].filter(isFolder)) {
    const [top, dir, common] = await git(
      folder,
      "rev-parse",
      "--path-format=absolute",
      "--show-toplevel",
      "--git-dir",
      "--git-common-dir",
    )
      .then(lines)
      .catch(() => []);
    if (top) found.set(top, { top, linked: dir !== common });
  }
  return [...found.values()];
}
// Claude Code takes a clean worktree it made itself along when the session in it ends, with its branch and ignored files.
export const goesToo = ({ top, linked }) => linked && /[\\/]\.claude[\\/]worktrees[\\/]/.test(top);

// ---- what it left running

// HQ's own look for that. Its bash comes from Git, since a bare `bash` on Windows can be WSL's.
const HQ = () => `${home()}/.claude/skills/hq`;
const script = (name, args, env) =>
  io.run("git", ["-c", "alias.tc-run=!bash", "tc-run", `${HQ()}/${name}`, ...args], { env, timeout: 30_000 });
// The list of processes takes a second to make, so the sessions share one.
async function processTable() {
  const file = join(tmpdir(), `tc-finish-${process.pid}.table`);
  writeFileSync(file, await script("process-table.sh", ["--full"]));
  return file;
}

// ---- one session

// Whether HQ is done with one it started: it has read its close, which it then moves to closes/seen, has no newer one, and
// isn't leaving it open for a reason of its own, which it writes in `kept`. "unread" when it hasn't read the close. One whose HQ is gone but left a close is HQ's too.
function hqHolds(k, above) {
  const state = `${home()}/.local/state/hq`,
    name = k.name || k.labels?.["tc.agent"] || "",
    plain = /^[\w-]+$/.test(name);
  const has = (folder, file = `${name}.md`) => {
    try {
      return plain && statSync(`${state}/${folder}/${file}`).mtimeMs >= k.created_ms;
    } catch {
      return false;
    }
  };
  const pending = () => {
    if (!plain) return false;
    try {
      const suffix = /^-pending-\d{13}-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.md$/;
      return readdirSync(`${state}/closes`).some(
        (file) => file.startsWith(name) && suffix.test(file.slice(name.length)) && has("closes", file),
      );
    } catch {
      return false;
    }
  };
  const kept = () => {
    try {
      if (locked(`${state}/kept.lock`)) return true;
      return lines(readFileSync(`${state}/kept`, "utf8")).some((line) => line.split("\t")[0] === k.address);
    } catch (error) {
      return error.code !== "ENOENT";
    }
  };
  const unread = has("closes") || pending(),
    read = has("closes/seen");
  return above?.labels?.["tc.agent"] === "hq" || unread || read ? (unread ? "unread" : !read || kept()) : false;
}
const planAsks = async (path) => {
  // Installed helpers have their own shared folder. HQ can also run this file from the checkout.
  const installed = existsSync(new URL("./shared/markdown.js", import.meta.url));
  const { outsideCode, withoutComments, splitFront } = await (installed
    ? import("./shared/markdown.js")
    : import("../../shared/markdown.js"));
  const { verdictAt } = await (installed ? import("./shared/verdict.js") : import("../../shared/verdict.js"));
  try {
    const { source } = splitFront(readFileSync(path.replace(/^~/, home()), "utf8").slice(0, 2000)),
      lines = withoutComments(source.split("\n"));
    for (const i of outsideCode(lines)) {
      const found = verdictAt(lines, i);
      if (found) return found.verdict.kind === "needs";
    }
    return false;
  } catch {
    return false;
  }
};
// Linked accounts point to the same file, so read it once.
function distinctFiles(paths) {
  const files = new Set();
  for (const path of paths) {
    try {
      files.add(realpathSync.native(path));
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
  return [...files];
}
const accounts = () => [join(home(), ".claude"), join(home(), ".claude2")];
function sessionOf(k) {
  const pid = k.foreground?.pid;
  if (!Number.isInteger(pid)) throw new Error("unknown process");
  const [first, second] = distinctFiles(accounts().map((dir) => join(dir, "sessions", `${pid}.json`))).map((file) =>
    JSON.parse(readFileSync(file, "utf8")),
  );
  if (!first) throw new Error("unknown session");
  if (
    second &&
    (!Number.isFinite(first.startedAt) || !Number.isFinite(second.startedAt) || first.startedAt === second.startedAt)
  )
    throw new Error("conflicting sessions");
  // Even the newest file can predate this terminal. The status line updates tc.session asynchronously after /clear.
  const session = second && second.startedAt > first.startedAt ? second : first;
  if (session.startedAt < k.created_ms) throw new Error("stale session");
  return session;
}
function transcriptOf(id) {
  if (!/^[\w-]+$/.test(id ?? "")) return null;
  const files = distinctFiles(
    accounts().flatMap((dir) => {
      const projects = join(dir, "projects");
      try {
        return readdirSync(projects, { withFileTypes: true })
          .filter((entry) => entry.isDirectory() || entry.isSymbolicLink())
          .map(({ name }) => join(projects, name, `${id}.jsonl`));
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
        return [];
      }
    }),
  );
  if (files.length > 1) throw new Error("conflicting Claude files");
  return files[0] ?? null;
}
// How a message is among the lines of what a session got, both without their spaces: "whole" when it has lines of its own there, also
// under a draft it was sent with, "part" where it may have gone in right behind other words, or null. "9a" in "19a" is "part": it's the answer to
// 19, or to 9 behind a draft of "1".
function among(wanted, lines) {
  const all = lines.join(""),
    starts = new Set();
  let its = null,
    length = 0;
  for (const line of lines) {
    starts.add(length);
    length += line.length;
  }
  for (let at = all.indexOf(wanted); at >= 0; at = all.indexOf(wanted, at + 1)) {
    const end = at + wanted.length;
    if (starts.has(at) && (end === all.length || starts.has(end))) return "whole";
    its = "part";
  }
  return its;
}
// Whether `words` have reached a session since `since`: "yes", "no", or "unknown" where nothing here can tell. Claude Code writes down
// each message as it gets it, also one that waits behind the turn it's in. Spaces are left out, since a terminal can change those,
// and so are pictures, which Claude Code takes out of a message it's pasted in. One that only begins the same can't be told apart.
// It throws where it couldn't look, which can be a busy computer.
export async function arrived(address, since, words) {
  if (address.includes("/")) return "unknown"; // Its files are on another machine.
  const k = await get(address);
  if (k.state !== "live" || k.status?.app !== "claude-code") return "unknown";
  const { sessionId } = sessionOf(k),
    file = transcriptOf(sessionId),
    bare = (text) =>
      String(text ?? "")
        .replace(/\[Image[^\]]*\]|(?:[A-Za-z]:|~)?[\\/][^\n]*?\.(?:png|jpe?g|gif|webp)\b/gi, "")
        .replace(/\s+/g, ""),
    wanted = bare(words),
    opens = bare(words.trim().split("\n")[0]);
  if (!file || !wanted) return "unknown";
  let whole = false, // Whether it goes back far enough. One begun since, as /clear does, can't say what the one before it got.
    close = false;
  for (const line of tailOf(file)) {
    let one;
    try {
      one = JSON.parse(line);
    } catch {
      continue; // The first line of a tail is cut.
    }
    const at = Date.parse(one.timestamp);
    if (!at) continue;
    if (at < since) {
      whole = true;
      continue;
    }
    const got =
      one.type === "user"
        ? parts(one)
            .filter(({ type }) => type === "text")
            .map(({ text }) => text)
        : one.type === "queue-operation" && one.operation === "enqueue"
          ? [one.content]
          : [];
    for (const text of got) {
      const its = among(
        wanted,
        String(text ?? "")
          .split("\n")
          .map(bare),
      );
      if (its === "whole") return "yes";
      if (its || (opens && bare(text).startsWith(opens))) close = true;
    }
  }
  return whole && !close ? "no" : "unknown";
}
const get = async (address) => JSON.parse(await io.run("hc", ["get", address, "--json"]));
// Which agent a terminal runs. Herdr can name none, like while an editor OpenCode opened is in front, and a draft can be behind that.
const appOf = ({ status, argv, foreground }) =>
  status?.app ??
  ([argv, foreground?.argv].some((args) => {
    const program = args?.find((arg) => !/(^|[\\/])env(\.exe)?$|^\w+=/i.test(arg));
    return /(^|[\\/])opencode(\.exe)?$/i.test(program ?? "");
  })
    ? "hidden"
    : "");
// What's in each session's box now, for the panels: what `lookIn` says, "blocked" for one covered by a prompt, or "gone" for a terminal that
// has closed. The look comes last and takes each at once, since what's typed after it is never seen. An agent's is told from the first
// picture, once all of it is in.
export async function boxesAt(addresses) {
  const all = await Promise.all(
    addresses.map((address) =>
      get(address).catch((e) => ({ is: /"not_found"/.test(`${e?.message}${e?.stderr}`) ? "gone" : "unknown" })),
    ),
  );
  return Promise.all(
    addresses.map(async (address, i) => {
      const k = all[i];
      if (k.is) return k.is;
      if ((k.state ?? "live") !== "live") return "gone";
      const app = appOf(k),
        box = boxOf(
          await io.paintOf(
            address,
            (paint) => isWhole(paint) || ["empty", "draft", "stashed", "low"].includes(boxOf(paint, app)),
          ),
          app,
        );
      return box === "covered" && k.status?.state === "blocked" ? "blocked" : box;
    }),
  );
}
const lookAt = async (address) => lookIn(await io.paintOf(address, isWhole), "claude-code");
const resting = (k, turn) =>
  k.state === "live" &&
  k.turn === turn &&
  ["idle", "done"].includes(k.status?.state) &&
  !Object.values(k.records ?? {}).some((record) => record?.state === "working");

export async function judge({ address, turn }, all, table) {
  const k = await get(address);
  if (k.state !== "live" || k.turn !== turn || !["idle", "done"].includes(k.status?.state)) return { why: "working" };
  if (!resting(k, turn)) return { why: "running" };
  if (k.status.app !== "claude-code") return { why: "other" };
  if (k.labels?.["tc.agent"] === "hq") return { why: "hq" };
  const held = hqHolds(k, k.parent ? await get(k.parent).catch(() => null) : null);
  if (held) return { why: "hq", ...(held === "unread" && { note: held }) };
  if (all.some((one) => one.parent === address && (one.state ?? "live") === "live")) return { why: "running" };

  // Claude Code writes down which session each of its processes runs, and whether it's at rest.
  const pid = k.foreground?.pid,
    session = sessionOf(k);
  if (session.status === "shell") return { why: "running" };
  if (session.status !== "idle") return { why: "working" };
  const file = transcriptOf(session.sessionId),
    transcript = file ? tailOf(file) : [],
    last = lastTurn(transcript);
  if (last.fresh) return { why: "fresh" };
  if (last.cut) return { why: "cut" };
  if (asks(last.said) || (k.labels?.["tc.plan"] && (await planAsks(k.labels["tc.plan"])))) return { why: "asks" };
  if (scheduled(timersIn(file))) return { why: "timer" };
  const { box } = await lookAt(address);
  if (box === "draft" || box === "stashed") return { why: "typed" };
  if (box !== "empty") return { why: "unsure" };

  const work = await workIn(session.cwd, k.created_ms);
  if (work.why) return work;
  const places = await placesOf(transcript, session.cwd),
    [own] = places;
  if (places.some(goesToo)) return { why: "itsown" };
  // A main checkout is shared, so what's loose in one it only visited could be anyone's.
  for (const { top } of places.filter((place) => place !== own && place.linked)) {
    const there = await workIn(top, k.created_ms);
    if (there.why) return there;
  }
  for (const folder of new Set([session.cwd.replace(/\\/g, "/"), ...places.map(({ top }) => top)])) {
    if (
      (
        await script("orphans.sh", ["--started", folder, String(pid), "0"], {
          ORPHANS_TABLE: await table(),
          ORPHANS_ANYWHERE: "1",
        })
      ).trim()
    )
      return { why: "running" };
  }
  return work;
}

// Whether you're looking at it: closing many takes a minute, in which you can open one that's still to go.
const onScreen = async (address) =>
  JSON.parse(await io.run("herdr-app", ["ls"], { env: { HERDR_APP_HOME: APP } })).spaces.some(
    (space) =>
      space.active &&
      space.tabs.some((tab) => tab.active && tab.terminals.some(({ terminal }) => terminal === address)),
  );

// Ends one session the way a person would, with /exit, so Claude Code also closes its page on claude.ai. The looks before
// it take seconds, in which someone can type, pin it or give it a turn, so all that is read again right before, and the
// box once more before Enter, which would send whatever is in it.
export async function quit({ address, turn }, inspected) {
  const before = await get(address);
  const same = (k, known = before) =>
    k.created_ms > 0 &&
    k.pid > 0 &&
    k.foreground?.pid > 0 &&
    k.created_ms === known.created_ms &&
    k.pid === known.pid &&
    k.foreground.pid === known.foreground?.pid &&
    k.status?.app === "claude-code" &&
    !k.labels?.["herdr.pinned"] &&
    resting(k, turn);
  if (!resting(before, turn)) return { why: "working" };
  if (before.labels?.["herdr.pinned"]) return { why: "pinned" };
  if (!same(before, inspected)) return { why: "unsure" };
  if (await onScreen(address)) return { why: "front" };
  if ((await lookAt(address)).box !== "empty") return { why: "typed" };
  if (!same(await get(address))) return { why: "working" };
  if ((await lookAt(address)).box !== "empty") return { why: "typed" };
  await io.run("hc", ["keys", address, "/", "e", "x", "i", "t"]);
  let now = {},
    isShut = false;
  // It's drawn a moment after it's typed. Esc closes the menu of commands, which covers what says that a draft is put away, and that can be done while the
  // keys wait to go in. Not a space: with words you type after that it still quits. Esc would stop a turn that began meanwhile.
  for (let i = 0; i < 8 && !(now.words === "/exit" && now.away != null) && "/exit".startsWith(now.words ?? ""); i++) {
    await new Promise((resolve) => setTimeout(resolve, io.quitMs / 40));
    now = await lookAt(address);
    if (isShut || now.words !== "/exit" || now.away !== null) continue;
    if (!same(await get(address))) return { why: "working" };
    await io.run("hc", ["keys", address, "escape"]);
    isShut = true;
  }
  const { words = "", away } = now;
  if (words !== "/exit" || away !== false) {
    return { why: words || away ? "typed" : "stuck" };
  }
  const paint = await io.paintOf(address, isWhole);
  if (!exactCommand(paint, "/exit") || lookIn(paint, "claude-code").away !== false) return { why: "typed" };
  if (!same(await get(address))) return { why: "working" };
  await io.run("hc", ["keys", address, "enter"]);
  const gone = (k) => k.state !== "live" || k.foreground?.pid !== before.foreground?.pid;
  let k = before;
  for (const until = Date.now() + io.quitMs; Date.now() < until && !gone(k);) {
    await new Promise((resolve) => setTimeout(resolve, io.quitMs / 40));
    k = await get(address);
  }
  if (gone(k)) return { why: null };
  if (!resting(k, turn)) return { why: "working" };
  // It's never ended by force: Claude Code asks first when something would stop with it, and that's for you to answer.
  const left = await lookAt(address);
  return { why: left.away || (left.words && left.words !== "/exit") ? "typed" : "stuck" };
}

// Only one that got as far as its leftovers needs the list of processes.
let table = null;
const each = async (list, does) => {
  const waiting = [...list];
  await Promise.all(
    Array.from({ length: AT_ONCE }, async () => {
      for (let one = waiting.shift(); one; one = waiting.shift()) await does(one);
    }),
  );
};

async function main(what, sessions) {
  const all = JSON.parse(await io.run("hc", ["ls", "--json"])).terminals,
    out = {};
  try {
    await each(sessions, async (one) => {
      try {
        const inspected = what === "close" && (await get(one.address));
        out[one.address] = await judge(one, all, () => (table ??= processTable()));
        if (inspected && !out[one.address].why) out[one.address] = await quit(one, inspected);
      } catch (error) {
        out[one.address] = { why: "unsure", note: String(error.message).split("\n")[0] };
      }
    });
  } finally {
    if (table) rmSync(await table.catch(() => ""), { force: true });
  }
  console.log(JSON.stringify(out));
}

// The panel also cleans up, but can be reloaded while hc is still waiting.
function takeWords(path) {
  const text = readFileSync(path, "utf8");
  if (/[/\\]send-\d+-[a-z0-9]+\.txt$/.test(path)) rmSync(path);
  return text;
}

async function sendFile(terminal, path, timeout) {
  let text;
  try {
    text = takeWords(path);
  } catch {
    return "not prepared";
  }
  const { call, stop } = connect();
  // End hc itself before Herdr ends this helper, even if a new draft holds it.
  const timer = setTimeout(stop, timeout - 2000);
  try {
    const result = await call("terminal.send", { terminal, text });
    return Number.isInteger(result?.turn) ? "sent" : "unknown";
  } catch (error) {
    if (error.failedStart) return "not prepared";
    if (!error.kind) return "unknown";
    console.error(JSON.stringify({ error: { kind: error.kind, message: error.message } }));
    return "refused";
  } finally {
    clearTimeout(timer);
    stop();
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  // HQ's quit.sh hands over a picture it took itself and which agent it's of, and gets the words, or a failure when nothing proves what they
  // are: 3 while the picture isn't all there, 4 for Claude Code's question before it quits, 5 for an editor it opened. With 6 a draft is
  // put away besides, and with 7 that can't be told.
  if (process.argv[2] === "typed") {
    const paint = readFileSync(0, "utf8"),
      { box, words, away } = lookIn(paint, process.argv[3]);
    if (words && words === process.argv[4] && !exactCommand(paint, words)) process.exitCode = 1;
    else if (words !== undefined) {
      console.log(words);
      process.exitCode = away ? 6 : away === null ? 7 : 0;
    } else if (box === "unknown") process.exitCode = 3;
    else if (box === "editor") process.exitCode = 5;
    else process.exitCode = process.argv[3] === "claude-code" && asksToQuit(paint) ? 4 : 1;
  } else if (process.argv[2] === "box") process.stdout.write((await boxesAt(process.argv.slice(3))).join("\n"));
  else if (process.argv[2] === "arrived")
    process.stdout.write(await arrived(process.argv[3], Number(process.argv[4]), process.argv[5]));
  else if (process.argv[2] === "arrived-file")
    process.stdout.write(await arrived(process.argv[3], Number(process.argv[4]), takeWords(process.argv[5])));
  else if (process.argv[2] === "send-file")
    process.stdout.write(await sendFile(process.argv[3], process.argv[4], Number(process.argv[5])));
  else await main(process.argv[2], JSON.parse(process.argv[3]));
}
