#!/usr/bin/env node
// cloud-sessions: the sessions that run in the cloud, for Herdr's sidebar and for HQ's wait, and what the cloud is on this computer:
// Claude's, off, or a system of its owner's. ~/.config/cloud-sessions.json says which, as docs/cloud.md shows, and with no file it's off.
//
//   cloud-sessions list [--ask | --soon]   those that aren't over, as JSON. With --ask GitHub is asked for each one's last push
//                                    and pull request, in one question for all, at most every three minutes. With --soon
//                                    another system's list gets four seconds, for a hook
//   cloud-sessions wait [--looks]    for hq-wait.sh: prints one that waits on the person, once, and with --looks asks for a new
//                                    look when the last is old. Exit 0 with something to say, 3 while one may still run, 1 with none
//                                    or only idle ones
//   cloud-sessions unread            for inbox-check.sh: each that ended over an hour ago and whose last words no session here has read
//                                    since, as "<what says which end it was><tab><what to say>"
//   cloud-sessions add <id> <name> <title> <goal> <folder> [branch]   start-cloud.sh notes one it started
//   cloud-sessions which             for start-cloud.sh: "claude" or "another", then the name it has here if any, or exit 1 with why it's off
//   cloud-sessions hand-over <name> <goal> <folder> <branch> <model> <effort>   for start-cloud.sh too: gives another system the brief on
//                                    stdin and prints the new session's id and page. Exit 1 means nothing was started, and 4 that one may run
//   cloud-sessions note <branch> <step> [--waits] <words>   for a session in the cloud itself, in its checkout: leaves on GitHub how it
//                                    stands, which `list` reads along with its last push. `step` is one of NOTE_STEPS
//
// Nothing tells a script here how a cloud session stands: `claude agents --json`, `claude mcp serve` and `claude -p` list only this
// computer's (2.1.358, tried 2026-12-25). An open session's ListAgents tool does say it, and Claude Code writes that answer in the
// session's own log, so the last such answer is read from there, with its time. No sign-in is read and nothing at Anthropic is asked.
// Once `claude agents --json` lists cloud sessions, that can take the logs' place.
import { execFile, execFileSync, spawnSync } from "node:child_process";
import {
  closeSync,
  fstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { listTranscripts } from "../plugins/tc/skills/hq/transcripts.mjs";
import { replaceFile } from "./replace-file.mjs";
import { tempFolder } from "../herdr-app/test/temp-folder.mjs";

const MIN = 60_000,
  HOUR = 60 * MIN;
// How old a look may get while a session runs before HQ is asked for another. A turn of HQ's costs a little of the plan's limit, and a
// prompt nobody sees costs the session's whole wait.
export const LOOK_MS = 20 * MIN;
const ASK_MS = 3 * MIN;
// One this new may not be in the cloud's list yet.
const NEW_MS = MIN;
// With no look and no push for this long, nobody can say it still runs, so it goes. One that waits on the person stays: it does so until
// it's answered.
export const QUIET_MS = 12 * HOUR;
// One that waits on the person stays far longer. But once no session is left in the cloud a look says nothing, so without this it never went.
const FORGOT_MS = 7 * 24 * HOUR;
// A log is read only from its end the first time: HQ's was 169 MB on 2026-12-25.
const FIRST = 4 << 20;
const NEEDS = "requires_action",
  RUNS = "running";
// Any other name, like "pending", is one that's still there.
const isLive = (row) => Boolean(row) && row.status !== "idle";

export const isId = (id) => /^(?:session|cse)_[A-Za-z0-9]+$/.test(id);
export const urlOf = (id) => `https://claude.ai/code/${id ?? ""}`;
const clean = (words) =>
  String(words ?? "")
    .replace(/[\p{Cc}\p{Cf}]+/gu, " ")
    .trim();

// ---- which cloud this computer has

const settingIn = (home) => path.join(home, ".config/cloud-sessions.json");
// A program and its words, as a list. Nothing goes through a shell, so no word of a brief or a path is ever run.
const isCommand = (it) => Array.isArray(it) && it.every((word) => typeof word === "string") && Boolean(it[0]);

// What a person reads for the cloud in a sentence: its own name on this computer, as short as a heading, or "the cloud".
// The marks that join an emoji or a word's letters stay, which `clean` takes out.
const LONGEST = 40;
const nameIn = (it) => {
  if (typeof it !== "string") return null;
  const name = it
      .replace(/(?![\u200c\u200d])[\p{Cc}\p{Cf}]|\s/gu, " ")
      .replace(/ +/g, " ")
      .trim(),
    letters = Array.from(new Intl.Segmenter().segment(name), ({ segment }) => segment);
  if (!/[^\s\u200c\u200d]/u.test(name)) return null;
  return letters.length > LONGEST
    ? `${letters
        .slice(0, LONGEST - 1)
        .join("")
        .trim()}…`
    : name;
};
const called = (name) => name ?? "the cloud";

// { claude: true }, { start, list } for another system, where `list` can be null, or { off: why }. Whatever isn't clear is off.
// `name` is there beside any of them where the owner gave the cloud one.
export function cloudOf(home) {
  const { name, ...cloud } = settingOf(home);
  return { ...cloud, ...(nameIn(name) && { name: nameIn(name) }) };
}
function settingOf(home) {
  const file = settingIn(home);
  let text, cloud, name;
  try {
    text = readFileSync(file, "utf8");
  } catch (error) {
    return { off: error.code === "ENOENT" ? `since ${file} isn't there` : `since ${file} can't be read` };
  }
  try {
    ({ cloud, name } = JSON.parse(text.replace(/^\uFEFF/, "")));
  } catch {}
  if (cloud === "claude") return { claude: true, name };
  if (cloud === "off") return { off: `since ${file} says so`, name };
  const { start, list = null } = cloud ?? {};
  return isCommand(start) && (list === null || isCommand(list))
    ? { start, list, name }
    : { off: `since ${file} can't be read`, name };
}

// A hook of HQ's has ten seconds for all it does.
const SOON_MS = 4000;
// From home, since Windows looks for a program in the folder it's run in first, which here is somebody's repo.
const runTheirs = ([program, ...words], home, minutes, input = "") =>
  spawnSync(program, words, {
    ...{ cwd: home, input, encoding: "utf8", windowsHide: true },
    ...{ timeout: minutes * MIN, killSignal: "SIGKILL", maxBuffer: 16 << 20 },
  });
const whyOf = ({ error, status, stderr }) =>
  clean(stderr).slice(-300) || error?.message || (status === null ? "it was stopped" : `it ended with ${status}`);
const pageOf = (url) => {
  try {
    const { protocol, href } = new URL(url);
    return ["https:", "http:"].includes(protocol) ? href : null;
  } catch {
    return null;
  }
};

// Another system's session in the shape of ours, or null for one with no id, name or page. What it leaves out or has wrong is null, as
// the sidebar draws a row without.
function theirs(one, now) {
  const words = (it) => (["string", "number"].includes(typeof it) && clean(it)) || null,
    time = (it) => (Number.isFinite(it) && it > 0 ? it : null),
    id = words(one?.id),
    name = words(one?.name),
    url = pageOf(one?.url);
  if (!id || !name || !url) return null;
  const { push, pr, repo } = one,
    started = time(one.started);
  return {
    id,
    name,
    title: words(one.title) ?? name,
    goal: words(one.goal),
    started,
    repo:
      words(repo?.owner) && words(repo.repo)
        ? { host: words(repo.host), owner: words(repo.owner), repo: words(repo.repo) }
        : null,
    branch: words(one.branch),
    url,
    state: ["needs", "idle"].includes(one.state) ? one.state : "running",
    since: time(one.since) ?? started,
    seen: time(one.seen) ?? now, // It's asked now, where Claude's are as an open session last saw them.
    push: time(push?.at) && words(push.title) ? { at: push.at, title: words(push.title), url: pageOf(push.url) } : null,
    pr:
      Number.isInteger(pr?.number) && words(pr.title) && pageOf(pr.url)
        ? { number: pr.number, title: words(pr.title), url: pageOf(pr.url), draft: pr.draft === true }
        : null,
    note: noteOf(one.note),
    other: true,
  };
}
function theirList(command, home, now, soon) {
  const said = runTheirs(command, home, soon ? SOON_MS / MIN : 1);
  if (said.status !== 0) throw new Error(`the list command failed: ${whyOf(said)}`);
  let sessions;
  try {
    ({ sessions } = JSON.parse(said.stdout));
  } catch {}
  if (!Array.isArray(sessions)) throw new Error("the list command didn't print its sessions as docs/cloud.md shows");
  return { at: now, checked: now, sessions: inOrder(sessions.flatMap((one) => theirs(one, now) ?? [])), unread: [] };
}

// Hands another system a new session as JSON on its stdin, which takes any text at any length. Returns its id and page.
export function handOver(home, start, session, minutes = 5) {
  const fail = (code, why) => Object.assign(new Error(why), { code });
  // Check the actual fields before JSON escaping can disguise a match.
  const checker = fileURLToPath(new URL("leak-check.mjs", import.meta.url));
  const checked = spawnSync(process.execPath, [checker, "cloud", session.repo ?? ""], {
    input: Object.values(session).join("\n"),
    encoding: "utf8",
    windowsHide: true,
  });
  if (checked.status !== 0) throw fail(1, `nothing was started: ${checked.stdout || "the leak check couldn't run"}`);
  for (const line of checked.stdout.split(/\r?\n/)) if (line.startsWith("leak-check: check ")) console.error(line);
  const said = runTheirs(start, home, minutes, JSON.stringify(session));
  // Stopped halfway, for its time or for saying too much, it can have started one, and the same task would run twice.
  if (said.pid && (said.status === null || ["ETIMEDOUT", "ENOBUFS"].includes(said.error?.code)))
    throw fail(
      4,
      `the start command was stopped (${said.error?.code ?? said.signal}), so a session may be running there`,
    );
  if (said.status !== 0) throw fail(1, `nothing was started, since the start command failed: ${whyOf(said)}`);
  const [id = "", page] = said.stdout.split(/\r?\n|\r/).filter(Boolean),
    url = pageOf(page);
  if (!/^\w[\w.:/-]*$/.test(id) || !url)
    throw fail(4, "the start command printed no id and page, so look whether a session may be running there");
  return { id, url };
}

// ---- what an open session last saw

// The cloud's rows in a line of a session's log, as { at, rows: [{ title, ref, status }], whole }, or null for any other line. An answer
// with no cloud session in it says nothing of them, since a session with no way to the cloud gives the same one. `whole` is whether it
// had every row there is.
export function lookIn(line) {
  if (!line.includes('"type":"cloud"') || !line.includes('"sections"')) return null;
  let it;
  try {
    it = JSON.parse(line);
  } catch {
    return null;
  }
  const sections = it.toolUseResult?.sections,
    at = Date.parse(it.timestamp);
  if (!Array.isArray(sections) || !at) return null;
  const rows = sections
    .flatMap((one) => (Array.isArray(one?.rows) ? one.rows : []))
    .filter((row) => row?.type === "cloud" && typeof row.name === "string");
  if (!rows.length) return null;
  return {
    at,
    rows: rows.map(({ name, ref, status }) => ({ title: clean(name), ref: String(ref ?? ""), status: String(status) })),
    whole: sections.every((one) => !(one?.total > (one?.rows?.length ?? 0))),
  };
}

// The new look, where one that still stands as it did keeps the time that was first seen. A page of a longer list says nothing of what it
// leaves out, so one that waited on the person before it is kept as it was last seen, however many pages leave it out.
export function joined(was, look) {
  const keyOf = (row) => `${row.ref} ${row.title}`,
    before = new Map((was?.rows ?? []).map((row) => [keyOf(row), row]));
  const rows = look.rows.map((row) => {
    const old = before.get(keyOf(row));
    before.delete(keyOf(row));
    return { ...row, since: old?.status === row.status ? old.since : look.at };
  });
  // One that's there under another name is no other one.
  const refs = new Set(look.rows.map(({ ref }) => ref)),
    left = [...(look.whole ? [] : before.values())]
      .filter(({ ref }) => !ref || !refs.has(ref))
      .map((row) => ({ ...row, seen: seenOf(row, was) }));
  return {
    ...look,
    rows: [...rows, ...left.filter(({ status, seen }) => status === NEEDS && look.at - seen < FORGOT_MS)],
  };
}
const seenOf = (row, look) => row?.seen ?? look?.at ?? 0;

// The cloud session whose words a line of a session's log asked for, as { at, ids }, or null for any other line.
export function readIn(line) {
  if (!line.includes("__list_events") || !line.includes('"tool_use"')) return null;
  let it;
  try {
    it = JSON.parse(line);
  } catch {
    return null;
  }
  const at = Date.parse(it.timestamp),
    ids = (Array.isArray(it.message?.content) ? it.message.content : [])
      .filter((one) => one?.type === "tool_use" && one.name?.endsWith("__list_events") && isId(one.input?.session_id))
      .map((one) => one.input.session_id);
  return at && ids.length ? { at, ids } : null;
}

// Reads what the logs gained since the last time, and returns { files, look, reads }: `reads` is when each session's words were last
// asked for, and `from`, since when that is kept.
export function scan(projects, was = {}, now = Date.now()) {
  const reads = { from: was.reads?.from ?? now, by: { ...was.reads?.by } },
    files = {},
    found = [];
  for (const { file, size } of listTranscripts(projects, now - QUIET_MS)) {
    const known = was.files?.[file],
      from = known <= size ? known : Math.max(0, size - FIRST);
    files[file] = from;
    if (from === size) continue;
    let fd;
    try {
      fd = openSync(file, "r");
    } catch {
      continue; // It went since it was listed.
    }
    try {
      const bytes = Buffer.alloc(Math.max(0, fstatSync(fd).size - from)),
        text = bytes.subarray(0, readSync(fd, bytes, 0, bytes.length, from)),
        end = text.lastIndexOf(10) + 1; // A line still being written waits.
      files[file] = from + end;
      for (const line of text.toString("utf8", 0, end).split("\n")) {
        const look = lookIn(line);
        if (look) found.push(look);
        const read = readIn(line);
        for (const id of read?.ids ?? []) reads.by[id] = Math.max(reads.by[id] ?? 0, read.at);
      }
    } finally {
      closeSync(fd);
    }
  }
  let look = was.look ?? null;
  for (const one of found.sort((a, b) => a.at - b.at)) if (!(look?.at >= one.at)) look = joined(look, one);
  return { files, look, reads };
}

// ---- which ones there are

// Each noted one with its row in the last look, the newest first, so of two with one title the later one gets the row that runs.
function rowsOf(noted, look) {
  const taken = new Set();
  return [...noted]
    .sort((a, b) => b.started - a.started)
    .map((one) => {
      const looked = look && look.at > one.started,
        same = (looked ? look.rows : []).filter(
          (row) => !taken.has(row) && [one.title, one.name].includes(row.title) && seenOf(row, look) > one.started,
        ),
        row = same.find(({ status }) => status === NEEDS) ?? same.find(isLive) ?? same[0];
      if (row) taken.add(row);
      return { one, looked, row };
    });
}

// Since when one is idle: as old as the look that first saw it so, or its last push or note where it went on and stopped again between two looks.
const lastOf = ({ push, note } = {}) => Math.max(push?.at ?? 0, note?.at ?? 0);
const idleSince = (one, row, github) => Math.max(row.since, lastOf(github[one.id]));
// Whether a session here has asked for its words since then. HQ can read one it knows is over right before that look. What stopped before
// the reading was kept says nothing, so it counts as read.
const wasRead = (one, since, reads) => !reads || since < reads.from || reads.by[one.id] >= since - 2 * MIN;

// Those that ended over an hour ago with nobody here having asked for their words since, each { key, name, url }.
export function unreadOf({ noted = [], look = null, reads = null, github = {} }, now = Date.now()) {
  return rowsOf(noted, look).flatMap(({ one, row }) => {
    if (!row || isLive(row)) return [];
    const since = idleSince(one, row, github);
    if (wasRead(one, since, reads) || now - since < HOUR) return [];
    return [{ key: `${one.id} ${since}`, name: one.name, url: urlOf(one.id) }];
  });
}

// Those that aren't over: the ones that wait on the person first, the idle ones last, and in each the oldest first, so none moves as others
// come. Each is { id, name, title, goal, started, url, state, since, seen, push, pr, note }: `state` is "needs", "running" or "idle" as of `seen`,
// or null where nobody has looked since it started or last pushed. Idle isn't over: it can wait for its tests or a review, so it stays until a
// session here has read its last words. One nobody noted has no id, and its url is the list of them all.
export function sessionsNow({ noted = [], look = null, reads = null, github = {} }, now = Date.now()) {
  const rows = rowsOf(noted, look),
    taken = new Set(rows.map(({ row }) => row));
  const own = rows.flatMap(({ one, looked, row }) => {
    const { push = null, pr = null, over = null, note = null } = github[one.id] ?? {};
    // It can go on after its pull request closed, which only a look from later says.
    const at = seenOf(row, look);
    if (over > one.started && !(isLive(row) && at > over)) return [];
    const settled = looked && look.at > one.started + NEW_MS,
      moved = lastOf(github[one.id]) > at, // It did something since that look.
      seen = isLive(row) || (settled && (row || look.whole)) ? at : null,
      stopped = Boolean(seen) && !moved && !isLive(row),
      idle = stopped && row ? idleSince(one, row, github) : null;
    if (stopped && (!row || wasRead(one, idle, reads))) return [];
    const state = !seen || moved ? null : stopped ? "idle" : row.status === NEEDS ? "needs" : "running";
    const last = Math.max(one.started, seen ?? 0, lastOf(github[one.id]));
    if (now - last > (state === "needs" ? FORGOT_MS : QUIET_MS)) return [];
    return [{ ...one, url: urlOf(one.id), state, since: state ? (idle ?? row.since) : null, seen, push, pr, note }];
  });
  const others = (look?.rows ?? [])
    .filter(
      (row) =>
        !taken.has(row) &&
        (row.status === NEEDS ? now - seenOf(row, look) < FORGOT_MS : row.status === RUNS && now - look.at < QUIET_MS),
    )
    .map((row) => ({
      id: null,
      ref: row.ref,
      name: row.title,
      title: row.title,
      goal: null,
      started: null,
      url: urlOf(),
      state: row.status === NEEDS ? "needs" : "running",
      since: row.since,
      seen: seenOf(row, look),
      push: null,
      pr: null,
    }));
  return inOrder([...own, ...others]);
}
function inOrder(sessions) {
  const first = ({ state }) => ["needs", "running", "idle"].indexOf(state ?? "running");
  return sessions.sort((a, b) => first(a) - first(b) || (a.started ?? a.since) - (b.started ?? b.since));
}

// ---- the note a session leaves of how it stands

// A cloud session can reach nothing of its owner's but GitHub, so there it says how it stands: a small file for each work branch, on one branch of the same
// repo that's never merged. No push of a work branch or a pull request says anything between two pushes.
export const NOTE_STEPS = ["plan", "build", "review", "uat", "shipped"]; // The sidebar's (herdr-app/shared/steps.js).
const NOTES = "cloud-notes",
  SAYS_LONG = 90,
  NOTE_TRIES = 12;
const fileOf = (branch) => `${branch}.json`;
const before = (step, done) => {
  const at = NOTE_STEPS.indexOf(step);
  return NOTE_STEPS.filter((one, i) => i < at && done.includes(one));
};
// One as { at, step, since, done, waits, says }, or null for what's no note, or one from before `from`. It's only ever shown, and anyone who can push there writes it.
function noteOf(one, from = 0) {
  const isTime = (it) => Number.isFinite(it) && it > from;
  if (!NOTE_STEPS.includes(one?.step) || !isTime(one.at) || one.at > Date.now() + 5 * MIN) return null;
  return {
    at: one.at,
    step: one.step,
    since: isTime(one.since) && one.since <= one.at ? one.since : one.at,
    done: before(one.step, Array.isArray(one.done) ? one.done : []),
    waits: one.waits === true,
    says: (typeof one.says === "string" && clean(one.says).slice(0, SAYS_LONG)) || null,
  };
}
function noteIn(text, from) {
  try {
    return noteOf(JSON.parse(text), from);
  } catch {
    return null;
  }
}
// The one after `was`. The step it was at is behind it once it's at a later one.
export function nextNote(was, { step, waits, says }, now = Date.now()) {
  const known = NOTE_STEPS.includes(was?.step) ? was : null;
  return {
    at: now,
    step,
    since: known?.step === step ? known.since : now,
    done: before(step, known ? [...known.done, known.step] : []),
    waits,
    says,
  };
}
// The repo can be public, so a note is plain words. A list of what gives something away always missed some, and any folder, link or address has one of
// these. bin/leak-check.mjs has the rest.
const NOT_WORDS = /[\\/~$%@<>`]|\w\.[a-z]|\d\.\d+\.\d/i,
  AN_ID = /(?=\w*\d)(?=\w*[a-z])\w{16,}|[\da-f]{8}-[\da-f]{4}-/i,
  A_KEY = /(?=[\w-]*\d)(?=[\w-]*[a-z])[\w-]{16,}/i; // In the words alone, since a branch can be named like that.
function leaveNote(folder, branch, said) {
  const git = (words, more = {}) =>
    execFileSync("git", words, {
      ...{ cwd: folder, encoding: "utf8", timeout: MIN, windowsHide: true, stdio: ["pipe", "pipe", "pipe"], ...more },
      env: { ...process.env, GIT_TERMINAL_PROMPT: "0", ...more.env },
    }).trim();
  const head = () => git(["ls-remote", "origin", `refs/heads/${NOTES}`]).split(/\s/)[0] || null;
  const own = tempFolder("cloud-note-"),
    env = { GIT_INDEX_FILE: path.join(own, "index") }; // Its own, so what the session has staged stays.
  try {
    for (let tries = 1; ; tries++) {
      const on = head(),
        file = fileOf(branch);
      let was = null;
      if (on) {
        git(["fetch", "--quiet", "--no-tags", "--no-write-fetch-head", "origin", `refs/heads/${NOTES}`]);
        try {
          was = noteIn(git(["show", `${on}:${file}`]));
        } catch {} // Its first.
      }
      git(["read-tree", on ?? "--empty"], { env });
      const blob = git(["hash-object", "-w", "--stdin"], { input: `${JSON.stringify(nextNote(was, said))}\n` });
      git(["update-index", "--add", "--cacheinfo", `100644,${blob},${file}`], { env });
      const tree = git(["write-tree"], { env }),
        commit = git(["commit-tree", tree, ...(on ? ["-p", on] : []), "-m", `note: ${branch} is at ${said.step}`]);
      const checked = spawnSync(
        process.execPath,
        [fileURLToPath(new URL("leak-check.mjs", import.meta.url)), "outgoing", commit],
        { cwd: folder, encoding: "utf8", windowsHide: true },
      );
      if (checked.status !== 0)
        throw new Error(`the leak check found something in it: ${checked.stdout || whyOf(checked)}`);
      try {
        return git(["push", "--quiet", "origin", `${commit}:refs/heads/${NOTES}`]);
      } catch (error) {
        // Another session's came first, so this one goes on top of it. Anything else won't get better by itself.
        if (tries === NOTE_TRIES || head() === on) throw error;
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100 + Math.random() * 300 * tries);
      }
    }
  } finally {
    rmSync(own, { recursive: true, force: true });
  }
}
function note(words) {
  const [branch = "", step, ...rest] = words.filter((one) => one !== "--waits"),
    says = clean(rest.join(" "));
  try {
    if (!/^[\w][\w./-]*$/.test(branch) || branch.includes("..")) throw new Error(`"${branch}" is no branch's name`);
    if (!NOTE_STEPS.includes(step)) throw new Error(`the step is one of ${NOTE_STEPS.join(", ")}`);
    if (!says || says.length > SAYS_LONG) throw new Error(`it takes a few words, at most ${SAYS_LONG} letters`);
    if (NOT_WORDS.test(says)) throw new Error("it takes plain words, with no slash, file, folder or link");
    if (AN_ID.test(says) || AN_ID.test(branch)) throw new Error("it can't have a session's id in it");
    if (A_KEY.test(says)) throw new Error("it can't have what looks like a key in it");
    leaveNote(process.cwd(), branch, { step, waits: words.includes("--waits"), says });
    return 0;
  } catch (error) {
    const why = (clean(error.stderr) || error.message.trim()).replace(/\/\/[^\s/@]*@/g, "//"); // Git's can have a sign-in in an address.
    console.error(`The note wasn't left: ${why}. Go on with the work.`);
    return 1;
  }
}

// ---- GitHub

// The repo a remote names, as { host, owner, repo }, or null for one that isn't on a server.
export function repoOf(remote) {
  const [, host, owner, repo] =
    /^(?:https?:\/\/(?:[^/@]+@)?|ssh:\/\/(?:[^/@]+@)?|[^/@:]+@)([^/:]+)(?::\d+)?[/:]([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/.exec(
      remote.trim(),
    ) ?? [];
  return host ? { host, owner, repo } : null;
}
export function questionFor(sessions) {
  const asks = sessions.map(
    (_, i) => `s${i}: repository(owner: $o${i}, name: $r${i}) {
      ref(qualifiedName: $q${i}) { target { ... on Commit { committedDate messageHeadline url } } }
      note: object(expression: $n${i}) { ... on Blob { text } }
      pullRequests(headRefName: $b${i}, first: 1, orderBy: { field: CREATED_AT, direction: DESC }) { nodes { number title url isDraft closedAt } }
    }`,
  );
  const names = sessions.flatMap((_, i) => ["o", "r", "q", "b", "n"].map((one) => `$${one}${i}: String!`));
  return {
    query: `query(${names.join(", ")}) { ${asks.join("\n")} }`,
    fields: sessions.flatMap(({ repo, branch }, i) => [
      `o${i}=${repo.owner}`,
      `r${i}=${repo.repo}`,
      `q${i}=refs/heads/${branch}`,
      `b${i}=${branch}`,
      `n${i}=${NOTES}:${fileOf(branch)}`,
    ]),
  };
}
// What's from before the session started is somebody else's: its branch can be an old one.
export function answerFor(said, { started }) {
  const commit = said?.ref?.target,
    at = Date.parse(commit?.committedDate),
    pr = said?.pullRequests?.nodes?.[0],
    over = Date.parse(pr?.closedAt) || null;
  return {
    push: at > started ? { at, title: commit.messageHeadline, url: commit.url } : null,
    pr: pr && !over ? { number: pr.number, title: pr.title, url: pr.url, draft: pr.isDraft } : null,
    over,
    note: noteIn(said?.note?.text, started),
  };
}
// As herdr-app/mods/tc-side/reviews.mjs asks it, whose notes say why the limit is so long.
const ask = (host, sessions) =>
  new Promise((resolve) => {
    const { query, fields } = questionFor(sessions);
    execFile(
      "gh",
      ["api", "graphql", "--hostname", host, "-f", `query=${query}`, ...fields.flatMap((one) => ["-f", one])],
      // A long note someone left there would otherwise cut the answer off, and then no session has one.
      { timeout: 4 * MIN, encoding: "utf8", windowsHide: true, maxBuffer: 16 << 20 },
      (_error, stdout) => {
        let data = null;
        try {
          ({ data } = JSON.parse(stdout));
        } catch {}
        // A repo it couldn't read is null, and what was known of it stays.
        resolve(sessions.flatMap((one, i) => (data?.[`s${i}`] ? [[one.id, answerFor(data[`s${i}`], one)]] : [])));
      },
    );
  });

// ---- the files

const folderOf = (home) => path.join(home, ".local/state/cloud-sessions");
const read = (file) => {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return null;
  }
};
function write(file, value) {
  mkdirSync(path.dirname(file), { recursive: true });
  const next = `${file}.${process.pid}`;
  writeFileSync(next, `${JSON.stringify(value)}\n`);
  try {
    replaceFile(next, file);
  } catch (error) {
    rmSync(next, { force: true });
    throw error;
  }
}
// Each in a file of its own, so two that start at once never write over each other.
const notedIn = (dir) => {
  try {
    return readdirSync(path.join(dir, "noted"))
      .filter((name) => name.endsWith(".json"))
      .map((name) => read(path.join(dir, "noted", name)))
      .filter((one) => isId(one?.id) && one.started > 0);
  } catch {
    return [];
  }
};

// `place` is on each session where the cloud has a name of its own, so whoever shows one has it.
export async function listNow(home, options = {}, now = Date.now()) {
  const cloud = cloudOf(home),
    found = await sessionsIn(home, cloud, options, now);
  return cloud.name ? { ...found, sessions: found.sessions.map((one) => ({ ...one, place: cloud.name })) } : found;
}
async function sessionsIn(home, { claude, list }, { asks = false, soon = false }, now) {
  if (!claude) return list ? theirList(list, home, now, soon) : { at: null, sessions: [], unread: [] };
  const dir = folderOf(home),
    was = read(path.join(dir, "look.json")) ?? {},
    { files, look, reads } = scan(path.join(home, ".claude/projects"), was, now);
  // Two runs can read the same lines, and the older one's file only means they're read once more.
  if (JSON.stringify(files) !== JSON.stringify(was.files ?? {}))
    write(path.join(dir, "look.json"), { files, look, reads });
  const noted = notedIn(dir),
    kept = path.join(dir, "github.json");
  let github = read(kept) ?? { at: 0, by: {} };
  const known = () => sessionsNow({ noted, look, reads, github: github.by }, now);
  const pushes = known().filter((one) => one.repo && one.branch);
  if (asks && pushes.length && !(now - github.at >= 0 && now - github.at < ASK_MS)) {
    write(kept, { ...github, at: now }); // Before it's asked, so a second window doesn't.
    const hosts = Map.groupBy(pushes, ({ repo }) => repo.host),
      said = await Promise.all([...hosts].map(([host, sessions]) => ask(host, sessions)));
    github = {
      at: now,
      answered: said.flat().length ? now : github.answered,
      by: { ...github.by, ...Object.fromEntries(said.flat()) },
    };
    write(kept, github);
  }
  return {
    at: look?.at ?? null,
    checked: pushes.length ? (github.answered ?? null) : now, // When all that's asked was last answered, for the sidebar's heading.
    sessions: known(),
    unread: unreadOf({ noted, look, reads, github: github.by }, now),
  };
}

// What HQ's wait has to say. A look HQ made itself says who waits already, but one made in another session doesn't reach it.
export function newsOf({ at, sessions }, told = {}, looks = false, now = Date.now()) {
  const waits = sessions.filter(({ state }) => state === "needs"),
    keyOf = ({ id, ref, since }) => `${id ?? ref} ${since}`,
    fresh = waits.filter((one) => !told.waits?.includes(keyOf(one)));
  // From when one could last have been seen: the last look, or the start of the first where nobody has looked yet.
  // An idle one stays as it is until somebody writes to it, and a push after that says so. One that waits on the person can have its answer
  // by now, from any device, and only a look says so.
  const unsure = sessions.filter(({ state }) => state !== "idle"),
    // One that only waits can wait for days, so when no new look comes of asking, it's asked half as often each time from the third on.
    tries = told.at === at ? (told.tries ?? 0) : 0,
    every = LOOK_MS * (unsure.every(({ state }) => state === "needs") ? 2 ** Math.max(0, Math.min(tries, 8) - 2) : 1),
    starts = unsure.flatMap(({ started }) => started ?? []),
    from = Math.max(at ?? 0, told.asked ?? 0, starts.length ? Math.min(...starts) : 0),
    old = looks && unsure.length > 0 && now - from >= every;
  return {
    lines: [
      ...fresh.map(
        ({ name, url, place }) =>
          `${name}: waits${place ? ` in ${place}` : ""} on the person, who can only answer it at ${url}`,
      ),
      ...(old
        ? [
            `look: nobody has looked at ${unsure.map(({ name }) => name).join(", ")} for ${LOOK_MS / MIN} minutes, so call ListAgents`,
          ]
        : []),
    ],
    told: { waits: waits.map(keyOf), asked: old ? now : (told.asked ?? 0), at, tries: tries + (old ? 1 : 0) },
  };
}

async function main([command, ...words]) {
  const home = os.homedir(),
    dir = folderOf(home);
  if (command === "add") {
    const [id, name, title, goal, folder, branch = ""] = words;
    if (!isId(id ?? "") || !name || !folder) throw new Error("add takes <id> <name> <title> <goal> <folder> [branch]");
    let remote = "";
    try {
      remote = execFileSync("git", ["-C", folder, "remote", "get-url", "origin"], { encoding: "utf8" });
    } catch {}
    const one = { id, name: clean(name), title: clean(title) || clean(name), goal: clean(goal), started: Date.now() };
    write(path.join(dir, "noted", `${id}.json`), { ...one, repo: repoOf(remote), branch: branch || null });
    return 0;
  }
  if (command === "note") return note(words);
  if (command === "which" || command === "hand-over") {
    const { off, claude, start, name: place } = cloudOf(home);
    if (off) {
      console.error(
        `${place ?? "The cloud"} is off on this computer, ${off}. Nothing was started, so start the task on this computer instead. Only its owner turns ${called(place)} on.`,
      );
      return 1;
    }
    if (command === "which") {
      console.log([claude ? "claude" : "another", place].filter(Boolean).join("\n"));
      return 0;
    }
    if (claude) throw Object.assign(new Error("the cloud here is Claude's, which start-cloud.sh starts"), { code: 1 });
    const [name, goal, repo, branch, model, effort] = words;
    const { id, url } = handOver(home, start, {
      name,
      goal,
      repo,
      branch,
      model,
      effort,
      brief: readFileSync(0, "utf8"),
    });
    console.log(`${id}\n${url}`);
    return 0;
  }
  if (command === "list") {
    const { at, sessions } = await listNow(home, { asks: words.includes("--ask"), soon: words.includes("--soon") });
    console.log(JSON.stringify({ at, sessions }));
    return 0;
  }
  if (command === "unread") {
    for (const { key, name, url } of (await listNow(home)).unread)
      console.log(
        `${key}\tNobody has read the last words of ${name}, which ended in ${called(cloudOf(home).name)} over an hour ago: ${url}`,
      );
    return 0;
  }
  if (command === "wait") {
    const file = path.join(dir, "told.json"),
      was = read(file) ?? { waits: [], asked: 0 },
      now = await listNow(home),
      // Only Claude's need a look, by a tool of its own.
      { lines, told } = newsOf(now, was, words.includes("--looks") && Boolean(cloudOf(home).claude));
    // Said first, since told twice is better than never.
    if (lines.length) console.log(lines.join("\n"));
    if (JSON.stringify(told) !== JSON.stringify(was)) write(file, told);
    return lines.length ? 0 : now.sessions.some(({ state }) => state !== "idle") ? 3 : 1;
  }
  console.error(
    "usage: cloud-sessions list [--ask | --soon] | wait [--looks] | unread | add <id> <name> <title> <goal> <folder> [branch] | which | hand-over <name> <goal> <folder> <branch> <model> <effort> | note <branch> <step> [--waits] <words>",
  );
  return 64;
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)))
  try {
    process.exitCode = await main(process.argv.slice(2));
  } catch (error) {
    console.error(`cloud-sessions: ${error.message}`);
    process.exitCode = Number.isInteger(error.code) ? error.code : 2;
  }
