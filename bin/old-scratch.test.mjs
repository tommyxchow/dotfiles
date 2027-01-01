import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import fs, {
  appendFileSync,
  chmodSync,
  closeSync,
  existsSync,
  linkSync,
  mkdirSync,
  openSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, sep } from "node:path";
import test from "node:test";
import { tempFolder } from "../herdr-app/test/temp-folder.mjs";
import { folderOf, oldScratch } from "./old-scratch.mjs";

// A file's change time can't be set, so what's old here is what was there before the clock moved on.
const DAY = 864e5,
  LATER = Date.now() + 20 * DAY;
const { DatabaseSync } = process.getBuiltinModule("node:sqlite");
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
// A picture's first bytes, or it would be text with a picture's name.
const PICTURE = "\x89PNG\r\n\x1a\n\0\0\0\rIHDR";
const write = (file, text = PICTURE) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
  return file;
};
const git = (at, ...args) =>
  execFileSync(
    "git",
    ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", "-c", "core.autocrlf=false"]
      .concat(args)
      .map(String),
    { cwd: at, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
  ).trim();
const database = (file, table) => {
  mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`create table ${table} (id text, value text)`);
  db.close();
  return file;
};

// A home with a repo in ~/Developer, one recent chat that names its scratch, and two old sessions.
const place = (now = LATER) => {
  const home = tempFolder("old-scratch-"),
    temp = join(home, "temp"),
    claude = join(temp, "claude"),
    chats = join(home, ".claude/projects/app"),
    repo = join(home, "Developer/app");
  const chat = (id, at = now, says = join(claude, "s", folderOf(id), "scratchpad")) => {
    const file = write(join(chats, `${id}.jsonl`), `${JSON.stringify({ text: `Scratchpad directory: ${says}` })}\n`);
    utimesSync(file, new Date(at), new Date(at));
  };
  write(join(repo, "tool.mjs"), "export const saved = true;\n");
  git(repo, "init", "-q", "-b", "main");
  git(repo, "add", ".");
  git(repo, "commit", "-qm", "first");
  chat(uuid(1));
  // The other sessions' chats are there too, and old.
  for (let n = 2; n < 100; n++) chat(uuid(n), now - 40 * DAY);
  const pad = join(claude, "s", folderOf(uuid(2)), "scratchpad"),
    trial = join(claude, "0123456789abcdef", uuid(90));
  write(join(pad, "shot.png"));
  write(join(trial, "shot.png"));
  const store = join(home, ".local/share/opencode/opencode.db");
  mkdirSync(dirname(store), { recursive: true });
  const db = new DatabaseSync(store);
  db.exec(`create table session_v2 (id text, parent_id text, time_updated integer, directory text, fork_session_id text);
    create table session_message (session_id text, time_created integer, data text);
    create table session_inbox (session_id text, payload text);
    create table session_part (session_id text, time_created integer, data text)`);
  db.prepare("insert into session_v2 (id, parent_id, time_updated) values (?, ?, ?)").run("ses_now", null, now);
  db.close();
  const run = (more = {}) =>
    oldScratch({ home, temp, now, really: true, programs: async () => "node server.js", ...more });
  return { home, temp, claude, chats, repo, chat, pad, trial, store, run, state: join(home, ".local/state/disk-care") };
};
const names = (at) => (existsSync(at) ? readdirSync(at).sort() : []);

test("what a session left goes once nothing in it was touched for 14 days, with its path and size in the log", async () => {
  const { temp, claude, pad, trial, run, state } = place(),
    tasks = write(join(claude, "fedcba9876543210", uuid(3), "tasks/a.output"), "out");
  write(join(pad, "deep/er/film.mp4"), `${PICTURE}12345`);
  // None of these is a folder of Claude's sessions.
  const codes = write(join(temp, "opencode/trial-7/a.png"));
  write(join(claude, "bundled-skills/a.png"));
  write(join(claude, "s/notes/a.png"));
  const early = place(Date.now() + 13 * DAY);
  assert.deepEqual([await early.run(), existsSync(early.pad)], [{ go: [], stays: [], stopped: "" }, true]);
  await run();
  assert.ok(existsSync(codes));
  assert.deepEqual([pad, trial, dirname(dirname(tasks))].map(existsSync), [false, false, false]);
  assert.deepEqual(
    [names(claude), names(join(claude, "s"))],
    [["0123456789abcdef", "bundled-skills", "fedcba9876543210", "s"], ["notes"]],
  );
  const log = readFileSync(join(state, "deleted.log"), "utf8").trim().split("\n");
  assert.equal(log.length, 3);
  assert.ok(log.some((line) => line.endsWith(`\t${2 * Buffer.byteLength(PICTURE) + 5}\t2\t${dirname(pad)}`)));
});

test("looking only deletes nothing and writes nothing", async () => {
  const { pad, run, state } = place();
  const { go } = await run({ really: false });
  assert.deepEqual([go.length, existsSync(pad), existsSync(state)], [2, true, false]);
});

test("one new file keeps the whole folder", async () => {
  const { pad, trial, run } = place();
  const late = write(join(pad, "a/b/new.png"));
  utimesSync(late, new Date(LATER - DAY), new Date(LATER - DAY));
  await run();
  assert.deepEqual([names(pad), existsSync(trial)], [["a", "shot.png"], false]);
});

test("a folder of a recent or open chat stays", async () => {
  const { home, claude, chat, chats, run } = place(),
    pad = (n) => write(join(claude, "s", folderOf(uuid(n)), "scratchpad/a.png")),
    tasks = (n) => write(join(claude, "slug", uuid(n), "tasks/a.output"));
  const [recent, forked, open, resumed, over] = [4, 5, 6, 7, 8].map(pad),
    work = [4, 6, 7, 8].map(tasks);
  chat(uuid(4), LATER - 13 * DAY);
  chat(uuid(9), LATER, dirname(forked)); // A fork goes on in the first one's folder.
  const late = pad(10),
    file = join(chats, `${uuid(11)}.jsonl`);
  // It can say so far down, and across the end of a part that's read at once.
  writeFileSync(file, `${"y".repeat(4 * 2 ** 20 - 30)}Scratchpad directory: ${dirname(late)}`);
  utimesSync(file, new Date(LATER), new Date(LATER));
  for (const n of [6, 7, 8]) chat(uuid(n), LATER - 15 * DAY);
  write(join(home, ".claude/sessions/1.json"), JSON.stringify({ pid: process.pid, sessionId: uuid(6) }));
  write(join(home, ".claude/sessions/2.json"), JSON.stringify({ pid: 2 ** 30, sessionId: uuid(8) }));
  const first = pad(12);
  chat(uuid(13), LATER - 15 * DAY, dirname(first)); // An open fork nobody has touched since.
  write(join(home, ".claude/sessions/3.json"), JSON.stringify({ pid: process.pid, sessionId: uuid(13) }));
  await run({ programs: async () => `claude --resume ${uuid(7)}` });
  assert.ok(existsSync(first));
  assert.deepEqual([recent, forked, late, open, resumed, over].map(existsSync), [true, true, true, true, true, false]);
  assert.deepEqual(work.map(existsSync), [true, true, true, false]);
});

test("on a Mac a session's folder has its own id, and a fork's has the first one's", async () => {
  const { claude, chat, run } = place(),
    pad = (n) => join(claude, "-Users-me-app", uuid(n), "scratchpad"),
    [forked, past] = [3, 4].map((n) => write(join(pad(n), "a.png")));
  chat(uuid(1), LATER, pad(1));
  chat(uuid(5), LATER, pad(5));
  chat(uuid(6), LATER, pad(3));
  await run();
  assert.deepEqual([forked, past].map(existsSync), [true, false]);
});

test("nothing outside the Temp it was given is looked at, unless it's told where a Mac keeps them", async () => {
  const { home: actual, chat, run } = place(),
    home = join(tempFolder("alias-"), "home"),
    temp = join(home, "temp"),
    mac = join(dirname(home), "claude-501"),
    theirs = join(mac, "-Users-me-app", uuid(3), "scratchpad/a.png");
  symlinkSync(actual, home, "junction");
  write(theirs);
  chat(uuid(1), LATER, join(mac, "-Users-me-app", uuid(1), "scratchpad"));
  const was = Object.getOwnPropertyDescriptor(process, "platform");
  const seen = [],
    { readdirSync: list } = fs;
  fs.readdirSync = (at, ...more) => (seen.push(String(at)), list(at, ...more));
  Object.defineProperty(process, "platform", { ...was, value: "darwin" });
  try {
    const { stopped } = await run({ home, temp, really: false });
    assert.equal(stopped, "");
  } finally {
    Object.defineProperty(process, "platform", was);
    fs.readdirSync = list;
  }
  // The chat check resolves the home path, like /var becoming /private/var on a Mac.
  const root = fs.realpathSync(home);
  const outside = seen.map((at) => fs.realpathSync(at)).filter((at) => at !== root && !at.startsWith(root + sep));
  assert.deepEqual([seen.length > 3, outside, existsSync(theirs)], [true, [], true]);
  await run({ home, temp, mac });
  assert.ok(!existsSync(theirs));
});

test("when the log can't be written nothing goes, and it says so", async () => {
  const { pad, trial, run, state } = place();
  mkdirSync(join(state, "deleted.log"), { recursive: true });
  const { go, stopped } = await run();
  assert.deepEqual([go, existsSync(pad), existsSync(trial)], [[], true, true]);
  assert.match(stopped, /deleted\.log/);
});

test("nothing of Claude's goes when it can't tell whose folder is whose", async () => {
  const { home, chat, chats, pad, trial, run } = place();
  const kept = async (why) => {
    const { stopped } = await run();
    assert.ok(existsSync(pad), why);
    assert.match(stopped, /recent/);
  };
  chat(uuid(1), LATER, join(home, "temp/claude/s/123456789012/scratchpad")); // The number is made another way now.
  await kept("another number");
  chat(uuid(1), LATER - 30 * DAY);
  await kept("no recent chat to learn it from");
  renameSync(chats, `${chats}-gone`);
  renameSync(dirname(chats), join(home, "elsewhere"));
  await kept("no chats");
});

test("a folder any session of OpenCode's names or works in stays, and all do when that can't be read", async () => {
  const { claude, pad, store, run } = place(),
    s = (n) => write(join(claude, "s", folderOf(uuid(n)), "scratchpad/a.png")),
    [works, old, other] = [20, 21, 22].map(s),
    db = new DatabaseSync(store),
    session = db.prepare("insert into session_v2 values (?, ?, ?, ?, ?)"),
    part = db.prepare("insert into session_part values (?, ?, ?)");
  session.run("ses_a", null, LATER - DAY, dirname(works), null);
  session.run("ses_old", null, LATER - 90 * DAY, "/", null);
  part.run("ses_old", Date.now(), JSON.stringify({ filePath: old }));
  part.run("ses_a", Date.now(), JSON.stringify({ filePath: join(pad, "shot.png") }));
  const waiting = s(23);
  db.prepare("insert into session_inbox values (?, ?)").run("ses_a", JSON.stringify({ text: waiting }));
  db.close();
  await run();
  assert.deepEqual([works, old, pad, waiting, other].map(existsSync), [true, true, true, true, false]);
  const again = place();
  writeFileSync(again.store, "not a database");
  assert.match((await again.run()).stopped, /database/);
  assert.ok(existsSync(again.pad));
  // A computer without OpenCode.
  rmSync(again.store);
  await again.run();
  assert.ok(!existsSync(again.pad));
});

test("another session's folder that a recent chat or its helper names or works in stays, but not one a list only showed it", async () => {
  const { home, claude, chats, chat, run } = place(),
    pad = (n) => write(join(claude, "s", folderOf(uuid(n)), "scratchpad/a.png")),
    [typed, ran, worked, helped, late, open, listed, past] = [20, 21, 22, 23, 24, 25, 26, 27].map(pad),
    answered = pad(29),
    linked = write(join(claude, "0123456789abcdef", uuid(30), "a.png")),
    tasks = write(join(claude, "0123456789abcdef", uuid(28), "tasks/a.output"), "out");
  const line = (one) => `${JSON.stringify(one)}\n`,
    add = (n, ...lines) => {
      const file = join(chats, `${uuid(n)}.jsonl`);
      appendFileSync(file, `\n${lines.map(line).join("")}`);
      utimesSync(file, new Date(LATER), new Date(LATER));
    },
    command = (input) => ({ type: "assistant", message: { content: [{ type: "tool_use", name: "Bash", input }] } });
  add(1, { type: "user", message: { content: `look at ${typed}` } }, command({ command: `cp "${ran}" .; ls` }));
  add(1, { type: "user", cwd: dirname(worked) }, command({ file_path: tasks }));
  add(1, {
    type: "user",
    message: { content: [{ type: "tool_result", content: listed }] },
    toolUseResult: { stdout: listed },
  });
  add(1, {
    type: "user",
    message: { content: [{ type: "tool_result", content: `Your answer: ${answered}` }] },
    toolUseResult: { questions: [], answers: { which: answered } },
  });
  add(1, { type: "user", message: { content: encodeURIComponent(linked) } });
  // Past a very long line, as a picture in a chat is.
  add(
    1,
    { type: "user", message: { content: [{ type: "image", data: "A".repeat(9 * 2 ** 20) }] } },
    command({ at: late }),
  );
  // A helper that worked on after the chat it helps.
  for (const n of [2, 3, 4, 5]) chat(uuid(n), LATER - 15 * DAY);
  // Words typed as a command was turned down come back as its result.
  const declined = pad(33),
    relative = write(join(claude, "0123456789abcdef", uuid(34), "a.png")),
    codex = pad(35);
  add(1, {
    type: "user",
    message: {
      content: [
        {
          type: "tool_result",
          is_error: true,
          content: `The user doesn't want to proceed with this tool use. The user said: use ${declined}`,
        },
      ],
    },
    toolUseResult: "User rejected tool use",
  });
  add(1, command({ command: `cp ${uuid(34)}/a.png .` }));
  const archived = pad(36);
  for (const [at, one] of [
    ["sessions/2026/12/a.jsonl", codex],
    ["archived_sessions/b.jsonl", archived],
  ]) {
    const theirs = write(join(home, ".codex", at), line({ cwd: dirname(one) }));
    utimesSync(theirs, new Date(LATER), new Date(LATER));
  }
  // One in another project's folder, and one of the chat a fork came from.
  const [moved, before] = [31, 32].map(pad);
  write(join(home, ".claude/projects/a-first", uuid(1), "subagents/agent-1.jsonl"), line(command({ at: moved })));
  write(join(chats, uuid(5), "subagents/agent-1.jsonl"), line(command({ at: before })));
  chat(uuid(6), LATER, dirname(pad(5)));
  const helper = write(join(chats, uuid(2), "subagents/deep/agent-1.jsonl"), line(command({ at: helped })));
  utimesSync(helper, new Date(LATER), new Date(LATER));
  // One that's open, and one that's over.
  writeFileSync(join(chats, `${uuid(3)}.jsonl`), line(command({ at: open })));
  writeFileSync(join(chats, `${uuid(4)}.jsonl`), line(command({ at: past })));
  for (const n of [3, 4])
    utimesSync(join(chats, `${uuid(n)}.jsonl`), new Date(LATER - 15 * DAY), new Date(LATER - 15 * DAY));
  write(join(home, ".claude/sessions/1.json"), JSON.stringify({ pid: process.pid, sessionId: uuid(3) }));
  await run();
  assert.deepEqual(
    [typed, ran, worked, helped, late, open, answered, linked, tasks].filter((at) => !existsSync(at)),
    [],
  );
  assert.deepEqual([moved, before, declined, relative, codex, archived].map(existsSync), [
    true,
    true,
    true,
    true,
    true,
    true,
  ]);
  assert.deepEqual([listed, past].map(existsSync), [false, false]);
});

test("a clock that's far ahead makes nothing old", async () => {
  const { pad, trial, run } = place();
  const { stopped } = await run({ now: LATER + 400 * DAY });
  assert.deepEqual([existsSync(pad), existsSync(trial)], [true, true]);
  assert.match(stopped, /recent/);
});

test("a clock that's behind makes nothing old, and says so", async () => {
  const { chat, pad, trial, run } = place();
  const now = Date.now() - 2 * DAY;
  chat(uuid(1), now);
  await run({ now });
  assert.deepEqual([existsSync(pad), existsSync(trial)], [true, true]);
  // Behind what the chats say, but not behind the folders.
  const again = place();
  again.chat(uuid(1), LATER + 2 * DAY);
  const { stopped } = await again.run();
  assert.deepEqual([existsSync(again.pad), existsSync(again.trial)], [true, true]);
  assert.match(stopped, /clock/);
});

test("a new doc link during the cache interval protects its picture", async () => {
  const { home, trial, run } = place();
  await run({
    before: (at) => {
      if (at === trial) write(join(home, "docs/last.md"), `see ${trial}/shot.png`);
    },
  });
  assert.ok(existsSync(join(trial, "shot.png")));
});

test("what's opened or named while it runs is seen before the next folder goes", async () => {
  const { home, claude, chat, chats, pad, trial, store, run } = place(),
    make = (n) => write(join(claude, "s", folderOf(uuid(n)), "scratchpad/a.png")),
    [written, taken, joined, told, other] = [20, 21, 22, 23, 24].map(make),
    moved = dirname(write(join(home, "elsewhere/a.md"), told)),
    db = new DatabaseSync(store);
  // Long enough ago that a doc's own time doesn't say it's new.
  await new Promise((done) => setTimeout(done, 2100));
  await run({
    fresh: 0,
    before: (at) => {
      if (at === trial) write(join(home, "docs/late.md"), `see ${trial}/shot.png`);
      write(join(home, "docs/new.md"), `see ${written}`);
      if (existsSync(moved)) renameSync(moved, join(home, "docs/moved")); // Its files keep their old times.
      const says = join(chats, `${uuid(1)}.jsonl`);
      appendFileSync(says, `\n${JSON.stringify({ cwd: dirname(joined) })}`);
      utimesSync(says, new Date(LATER), new Date(LATER));
      // One that only now takes up an old folder, in a step whose end the session's own time waits for.
      db.prepare("insert into session_part values (?, ?, ?)").run("ses_now", LATER, `cd ${taken}`);
      chat(uuid(2)); // The one that's about to go.
    },
  });
  db.close();
  assert.deepEqual(
    [pad, trial, written, taken, joined, told].filter((at) => !existsSync(at)),
    [],
  );
  assert.ok(!existsSync(other));
});

test("a folder a running program names stays, and all do when the programs can't be listed", async () => {
  const { pad, trial, run } = place();
  const failed = await run({
    programs: async () => {
      throw new Error("no list");
    },
  });
  assert.match(failed.stopped, /no list/);
  assert.ok(existsSync(pad) && existsSync(trial));
  await run({ programs: async () => `node "${pad.replaceAll("\\", "\\\\").toUpperCase()}\\\\serve.mjs"` });
  assert.deepEqual([existsSync(pad), existsSync(trial)], [true, false]);
});

test("a repo stays whole, saved or not, also a bare one, a broken one and a folder of one", async () => {
  const { repo, pad, run } = place(),
    clone = (name, ...how) => git(repo, "clone", "-q", ...how, repo, join(pad, name));
  clone("saved");
  clone("bare", "--bare");
  clone("broken");
  rmSync(join(pad, "broken/.git/objects"), { recursive: true });
  git(repo, "worktree", "add", "-q", "--detach", join(pad, "linked"));
  write(join(pad, "other/.jj/x"));
  for (const name of ["saved", "bare", "broken", "linked", "other"]) write(join(pad, name, "deep/new.png"));
  write(join(pad, "beside/a.png"));
  await run();
  assert.deepEqual(names(pad), ["bare", "broken", "linked", "other", "saved"]);
  for (const name of names(pad)) assert.ok(existsSync(join(pad, name, "deep/new.png")), name);
});

test("a repo around the sessions' folders keeps them all", async () => {
  const { temp, trial, pad, run } = place();
  git(temp, "init", "-q", temp);
  await run();
  assert.deepEqual([trial, pad, join(temp, ".git/HEAD")].map(existsSync), [true, true, true]);
});

test("what isn't a picture, film, font or compiled file stays, whatever its name says", async () => {
  const { pad, run } = place();
  const mine = [
    "f1.py",
    "a/idea.md",
    "a/fix.patch",
    "tmp.Ab3dE6/loose.sh",
    "brief.txt",
    "Makefile",
    "odd.xyz",
    "run.log",
  ]
    .concat("drawing.svg", "all.zip", "all.tar", "paper.pdf", "model.fbx", "node_modules/x/logo.png", "empty.png")
    .concat("voice.wav", "song.mp3", "app.jar", "tasks/a.output", "set-aside-1/a.png");
  for (const name of mine) write(join(pad, name), name.startsWith("empty") ? "" : undefined);
  write(join(pad, "note.png"), "only here: \u00e9\r\n\tand so on");
  write(join(pad, "note.exe"), Buffer.from("\ufeffonly here", "utf16le"));
  const goes = ["b.JPG", "c.mp4", "d.ttf", "e.exe", "f.node", "deep/er/g.webp"];
  for (const name of goes) write(join(pad, name));
  await run();
  for (const name of [...mine, "note.png", "note.exe"]) assert.ok(existsSync(join(pad, name)), name);
  for (const name of goes) assert.ok(!existsSync(join(pad, name)), name);
});

const long = "y".repeat(9 * 2 ** 20);
const SPOKEN = {
  diff: "diff --git a/x b/x\n--- a/x\n+++ b/x\n",
  mail: `From ${"0".repeat(40)} Mon Sep 17 00:00:00 2001\n`,
  block: "*** Begin Patch\n*** Update File: x\n",
  script: "\ufeff#!/bin/sh\necho hi\n",
  key: `${"-".repeat(5)}BEGIN OPENSSH PRIVATE KEY${"-".repeat(5)}\n`, // In parts, or the leak check takes it for one.
  grant: '{"access_token":"FAKE-not-a-real-one"}',
  spaced: '{ "refresh_token" : "FAKE-not-a-real-one" }',
  named: "OPENAI_API_KEY=FAKE-not-a-real-one\n",
  header: "Authorization: Bearer FAKE-not-a-real-one\n",
  cookies: '{"cookies": [ {"name": "FAKE"} ]}',
  plainDiff: "3,4c3\n< mine\n---\n> theirs\n",
  address: "postgres://me:FAKE@db.example.com/x\n",
};
// Ways the same words get into a file.
const WAYS = {
  plain: (text) => text,
  utf16: (text) => Buffer.from(`\ufeff${text}`, "utf16le"),
  coloured: (text) => text.replace(/[ -]/g, "$&\x1b[1;32m"),
  json: (text) => JSON.stringify({ out: `x\n${text}` }),
  jsonTwice: (text) => JSON.stringify({ out: JSON.stringify({ out: text }) }),
  late: (text) => `${long}\n${text}`,
  across: (text) => `${"y".repeat(4 * 2 ** 20 - 8)}${text}`,
};

test("what a session's commands printed goes, but not with a patch, a script or a sign-in in it, however it's written", async () => {
  const { claude, run } = place(),
    tasks = join(claude, "0123456789abcdef", uuid(3), "tasks");
  for (const [name, text] of Object.entries(SPOKEN))
    for (const [way, put] of Object.entries(WAYS)) write(join(tasks, `${name}-${way}.output`), put(text));
  const goes = ["ok", "empty", "tokens"].map((name) => join(tasks, `${name}.output`));
  write(goes[0], "31 tests pass\n");
  write(goes[1], "");
  write(goes[2], "it took 12,000 tokens: fine\n");
  await run();
  const gone = Object.keys(SPOKEN).flatMap((name) =>
    Object.keys(WAYS)
      .map((way) => `${name}-${way}`)
      .filter((one) => !existsSync(join(tasks, `${one}.output`))),
  );
  assert.deepEqual([gone, goes.filter(existsSync)], [[], []]);
});

test("a browser's profile stays whole, and so does a database under any name", async () => {
  const { pad, run } = place();
  const stay = [
    "chrome/Local State",
    "chrome/Cache/data.png",
    "one/Default/Login Data",
    "one/Default/Cache/data.png",
    "two/Network/Cookies",
    "two/data.png",
    "three/Local Storage/data.png",
    "four/leveldb/data.png",
    "four/data.png",
    "fox/key4.db",
    "fox/data.png",
  ];
  for (const name of stay) write(join(pad, name));
  for (const name of ["copy.png", "copy.node"]) stay.push(name) && database(join(pad, name), "credential");
  for (const name of ["live.png-wal", "auth.json", ".env"]) stay.push(name) && write(join(pad, name));
  write(join(pad, "auth-page.png"));
  await run();
  for (const name of stay) assert.ok(existsSync(join(pad, name)), name);
  assert.ok(!existsSync(join(pad, "auth-page.png")));
});

test("unchanged docs are listed once and a last-minute edit or new note protects each folder", async (t) => {
  const { home, run, pad, trial } = place(),
    docs = join(home, "docs"),
    file = write(join(docs, "plan.md"), "before");
  const readdir = fs.readdirSync;
  let lists = 0;
  t.mock.method(fs, "readdirSync", (dir, ...args) => {
    if (dir === docs) lists++;
    return readdir(dir, ...args);
  });
  await run({
    before(at) {
      if (at === dirname(pad)) write(file, pad);
      if (at === trial) write(join(home, ".local/state/hq/late.md"), trial);
    },
  });
  assert.ok(existsSync(pad) && existsSync(trial));
  assert.equal(lists, 1);
});

test("a folder that a doc, an HQ note or a memory names stays whole, however that's written", async () => {
  const { home, claude, pad, trial, run } = place(),
    s = (n) => write(join(claude, "s", folderOf(uuid(n)), "scratchpad/a.png")),
    [doc, hq, json, memory, encoded, linked, bare, wide, past] = [20, 21, 22, 23, 24, 25, 26, 27, 28].map(s),
    [work, coded] = [29, 30].map((n) => write(join(claude, "0123456789abcdef", uuid(n), "tasks/a.output"), "out"));
  // Another picture by its bare name, later in the words.
  write(join(dirname(doc), "after.png"));
  write(join(home, "docs/x/plan.md"), `![a](<${doc}>) and after.png. Session ${folderOf(uuid(26))} too.`);
  write(join(home, ".local/state/hq/board.md"), hq.toUpperCase());
  write(join(home, ".local/state/hq/closes/a.json"), JSON.stringify({ at: `${json}\nNext` }));
  write(join(home, ".claude/projects/app/memory/m.md"), `${memory.replaceAll("\\", "/")}. Then ${work.toUpperCase()}`);
  write(join(home, "docs/x/from-powershell.md"), Buffer.from(`\ufeff${wide}`, "utf16le"));
  write(join(home, "docs/x/b.md"), `${encodeURI(encoded.replaceAll("\\", "/"))} ${encodeURIComponent(coded)}`);
  symlinkSync(dirname(write(join(home, "elsewhere/a.md"), linked)), join(home, "docs/x/linked"), "junction");
  // A list of what may go isn't a doc that wants it kept.
  write(join(home, "docs/x/lists/go.tsv"), `1\t${past}\n1\t${trial}`);
  await run();
  const named = [doc, hq, json, memory, encoded, linked, bare, wide, work, coded, join(dirname(doc), "after.png")];
  assert.deepEqual(
    named.filter((at) => !existsSync(at)),
    [],
  );
  assert.deepEqual([past, trial, pad].filter(existsSync), []);
});

test("nothing goes while the docs, or what says which chats are open, can't be read, and it says where", async () => {
  const { home, pad, run } = place(),
    elsewhere = join(home, "drive/docs"),
    kept = async (where) => {
      const { stopped } = await run();
      assert.ok(existsSync(pad), where);
      assert.match(stopped, new RegExp(where));
    };
  mkdirSync(elsewhere, { recursive: true });
  symlinkSync(elsewhere, join(home, "docs"), "junction");
  renameSync(join(home, "drive"), join(home, "gone"));
  await kept("docs");
  renameSync(join(home, "gone"), join(home, "drive"));
  const open = join(home, ".claude/sessions/77.json");
  for (const text of ["", JSON.stringify({ pid: process.pid })]) {
    write(open, text);
    await kept("77.json");
  }
  rmSync(open);
  await run();
  assert.ok(!existsSync(pad));
});

test("what was made with Blender stays, since a picture can take hours there", async () => {
  const { claude, chat, chats, run } = place(),
    pad = (n) => write(join(claude, "s", folderOf(uuid(n)), "scratchpad/out/a.png")),
    [script, file, ran, other] = [20, 21, 22, 23].map(pad),
    tasks = write(join(claude, "0123456789abcdef", uuid(22), "a.png"));
  write(join(dirname(script), "../models/house.py"), "import bpy\n");
  write(join(dirname(file), "../scene.blend"));
  const more = {
    24: "blender --factory-startup -b house.blend",
    25: "blender house.blend -b -f 1",
    26: 'spawn("blender", ["-b", "house"])',
    27: '"$BLENDER_BIN" --background house',
  };
  const others = Object.keys(more).map(pad);
  const says = (n, command) => {
    const at = join(chats, `${uuid(n)}.jsonl`);
    appendFileSync(at, `${JSON.stringify({ message: { content: [{ type: "tool_use", input: { command } }] } })}\n`);
    utimesSync(at, new Date(LATER - 20 * DAY), new Date(LATER - 20 * DAY));
  };
  says(22, '"C:\\Program Files\\Blender\\blender.exe" --background --python render.py');
  says(23, "echo the blender is loud");
  for (const [n, command] of Object.entries(more)) says(n, command);
  await run();
  assert.deepEqual(others.map(existsSync), [true, true, true, true]);
  assert.deepEqual([script, file, ran, tasks, other].map(existsSync), [true, true, true, true, false]);
});

test("a folder whose own chat is gone stays, since nothing says any more what made it, unless it's empty", async () => {
  const { claude, pad, chats, run } = place(),
    empty = join(claude, "0123456789abcdef", uuid(30)),
    helped = write(join(claude, "0123456789abcdef", uuid(31), "a.png")),
    helper = write(join(chats, uuid(31), "subagents/agent-a.jsonl"), "{}\n");
  utimesSync(helper, new Date(LATER - 40 * DAY), new Date(LATER - 40 * DAY));
  mkdirSync(empty);
  for (const n of [2, 30, 31]) rmSync(join(chats, `${uuid(n)}.jsonl`));
  const { stays } = await run();
  assert.deepEqual([pad, helped, empty].map(existsSync), [true, true, false]);
  assert.deepEqual(
    stays.map(({ why }) => why),
    ["its chat is gone", "its chat is gone"],
  );
});

test("a link stays, and nothing behind one is looked at or deleted", async () => {
  const { home, claude, pad, run } = place(),
    outside = dirname(write(join(home, "elsewhere/mine.png")));
  symlinkSync(outside, join(pad, "out.png"), "junction");
  // One to a file takes a right on Windows that not every computer gives.
  const toFile = process.platform !== "win32" && join(pad, "out-1.png");
  if (toFile) symlinkSync(join(outside, "mine.png"), toFile);
  symlinkSync(outside, join(claude, "s", folderOf(uuid(3))), "junction");
  await run();
  assert.deepEqual([names(pad), names(outside)], [[...(toFile ? ["out-1.png"] : []), "out.png"], ["mine.png"]]);
  assert.ok(existsSync(join(claude, "s", folderOf(uuid(3)))));
  // Also when the tool's whole folder is one.
  const other = place();
  renameSync(other.claude, join(other.home, "moved"));
  symlinkSync(join(other.home, "moved"), other.claude, "junction");
  await other.run();
  assert.equal(names(join(other.home, "moved/s")).length, 1);
});

test("what changed after it was looked at stays whole, under its own name", async () => {
  const { pad, trial, run } = place();
  write(join(pad, "z.png"));
  await run({ before: (at) => at === dirname(pad) && appendFileSync(join(pad, "z.png"), "more") });
  assert.deepEqual([names(pad), existsSync(trial)], [["shot.png", "z.png"], false]);
  assert.equal(readdirSync(dirname(dirname(pad))).length, 1);
});

test("what a cut-off run had set aside gets its name back, also when there's a new one by now", async () => {
  const aside = (at) => join(dirname(at), `.disk-care-going-${at.slice(dirname(at).length + 1)}`),
    { pad, run } = place(),
    unit = dirname(pad),
    again = place(),
    its = dirname(again.pad);
  renameSync(unit, aside(unit));
  renameSync(its, aside(its));
  write(join(its, "new.png"));
  await run({ now: Date.now() });
  await again.run({ now: Date.now() });
  assert.deepEqual([names(dirname(unit)).length, names(pad)], [1, ["shot.png"]]);
  assert.deepEqual([names(its), names(dirname(its)).length], [["new.png", "set-aside-1"], 1]);
  // Nobody looks for it there, so it's never deleted.
  await again.run();
  assert.deepEqual(names(its), ["set-aside-1"]);
});

test("a file marked read-only goes too, and another name of it stays as it was", async () => {
  const { home, pad, run } = place(),
    file = write(join(pad, "ro.png")),
    other = join(home, "same.png");
  linkSync(file, other);
  chmodSync(file, 0o444);
  await run();
  assert.ok(!existsSync(pad));
  assert.equal(statSync(other).mode & 0o222, 0);
});

test(
  "one a program is in stays whole",
  { skip: process.platform !== "win32" && "elsewhere the list of programs says so" },
  async () => {
    const { claude, pad, trial, run } = place(),
      held = join(claude, "s", folderOf(uuid(20)));
    // Something that stays opens up the folder, and what's beside it is still in use.
    write(join(pad, "mine.md"), "only here");
    const picture = write(join(held, "deep/a.png"));
    write(join(held, "mine.md"), "only here");
    write(join(held, "b.png"));
    const file = openSync(picture, "r");
    const child = spawn(process.execPath, ["-e", "console.log('up'); setInterval(() => {}, 1e3)"], { cwd: pad });
    await once(child.stdout, "data");
    try {
      await run();
      assert.deepEqual([names(pad), existsSync(trial)], [["mine.md", "shot.png"], false]);
      assert.deepEqual(names(held), ["b.png", "deep", "mine.md"]);
    } finally {
      closeSync(file);
      child.kill();
      await once(child, "exit");
    }
  },
);

test("what stays isn't looked through again for 14 days, and the notes on that and the log keep their size", async () => {
  const { chat, pad, trial, store, run, state } = place();
  write(join(trial, "mine.md"), "only here");
  write(join(pad, "mine.md"), "only here");
  let looked = 0;
  const count = { before: () => looked++ };
  await run(count);
  assert.equal(looked, 2);
  const log = join(state, "deleted.log");
  writeFileSync(log, "x".repeat(5 * 2 ** 20));
  // Nothing in them can be made old by now, so a clock further on stands in for it.
  const seen = JSON.parse(readFileSync(join(state, "looked.json"), "utf8"));
  assert.equal(Object.keys(seen).length, 2);
  write(join(pad, "more.png"));
  const db = new DatabaseSync(store),
    on = async (days) => {
      chat(uuid(1), LATER + days * DAY);
      db.exec(`update session_v2 set time_updated = ${LATER + days * DAY}`);
      await run({ ...count, now: LATER + days * DAY });
    };
  await on(13);
  assert.equal(looked, 2);
  await on(15);
  db.close();
  assert.equal(looked, 3);
  assert.deepEqual(names(pad), ["mine.md"]);
  assert.ok(statSync(log).size < 1000 && statSync(`${log}.old`).size === 5 * 2 ** 20);
});

test("a new clone, which gives an old one's files another name, doesn't make that one new", async () => {
  const { home, pad } = place(Date.now() + 14 * DAY),
    file = join(pad, "shot.png"),
    soon = () => new Promise((done) => setTimeout(done, 50)),
    { ctimeMs } = statSync(dirname(pad));
  await soon();
  const between = Date.now();
  await soon();
  linkSync(file, join(home, "again.png"));
  assert.ok(ctimeMs < between && statSync(file).ctimeMs > between);
  const { go } = await oldScratch({
    home,
    temp: join(home, "temp"),
    now: between + 14 * DAY,
    programs: async () => `claude --resume ${uuid(1)}`,
  });
  assert.ok(go.some(({ at }) => at === dirname(pad)));
});

test("a run past its time stops between two, and the rest goes the next day", async () => {
  const { pad, trial, run } = place();
  const { stopped } = await run({ until: 0 });
  assert.match(stopped, /time/);
  // Also when finding them was quick and the rest is what takes long.
  const until = Date.now() + 1000,
    slow = await run({
      until,
      programs: async () => new Promise((done) => setTimeout(done, until + 5 - Date.now(), "")),
    });
  assert.match(slow.stopped, /time/);
  assert.ok(existsSync(pad) && existsSync(trial));
  await run();
  assert.ok(!existsSync(pad) && !existsSync(trial));
});

// The kind of flaw a rule for each case misses: something precious in a place nobody thought of.
test("wherever something precious lies, it stays", async (t) => {
  const seed = Number(process.env.SEED) || Math.floor(Math.random() * 1e9);
  t.diagnostic(`SEED=${seed}`);
  let state = seed;
  const next = (n) => ((state = (Math.imul(state, 1103515245) + 12345) >>> 0) >>> 8) % n,
    pick = (list) => list[next(list.length)];
  const { home, claude, repo, chat, chats, store, pad, trial, run } = place();
  const tasks = join(claude, "0123456789abcdef", uuid(3), "tasks"),
    lender = join(pad, "lender");
  const around = [
    ...[
      "a",
      "deep/er",
      "node_modules/.cache",
      "x/.git/extra",
      "x/.git/refs/heads",
      "tc-tests-123-aB3dE6",
      "build",
      "logs",
    ],
    ...[
      "refs",
      "objects",
      ".hidden",
      "Default",
      "tmp.Ab3dE6",
      "bare.git/more",
      "s",
      "out.log",
      "shot.png.d",
      "saved/src",
    ],
  ];
  const text = () => pick(Object.values(WAYS))(`${pick(Object.values(SPOKEN))}${next(1e6)}`),
    kinds = ["f1.py", "idea.md", "n.txt", "x.log", "run.out", "a.json", "HEAD", "auth.json", ".env", "me.pem"].concat(
      ["shot.png", "tool.exe", "a.svg", "a.pack", "a.output"], // Text is text under these too.
    ),
    precious = [
      (at) => write(join(at, pick(kinds)), `only ${next(1e6)}`),
      (at) => write(join(at, pick(["fix.patch", "fix.log", "a.jsonl", "dump.txt"])), text()),
      () => write(join(tasks, `b${next(1e9)}.output`), text()),
      (at) => database(join(at, pick(["copy.db", "a.bin", "b.json", "c.png", "d.exe", "e"])), "credential"),
      (at) =>
        write(join(at, pick(["Login Data", "key4.db", "Local State"]), "../data.png")) && write(join(at, "Cookies")),
      (at) => {
        const its = join(at, "mine");
        // One that borrows from the other needs it there.
        git(repo, "clone", "-q", ...pick([[], ["--bare"], ["--shared"]]), pick([repo, lender]), its);
        return write(join(its, "deep/new.png"), `${PICTURE}${next(1e6)}`);
      },
      () => {
        // A folder of its own that words name, or a session.
        const n = 100 + kept.length + 100 * next(1e4),
          open = write(join(claude, "s", folderOf(uuid(n)), "scratchpad", pick(around), "a.png"), `${PICTURE}${n}`);
        pick([
          () => write(join(home, "docs", `${n}.md`), pick([encodeURI, JSON.stringify, String, plainly])(open)),
          // Far along a line, and after others.
          () => said.run("ses_now", Date.now(), `cd ${claude}/s; for d in ${"000000000000 ".repeat(next(90))} ${open}`),
          () => chat(uuid(n), LATER - next(13) * DAY),
          () =>
            appendFileSync(
              join(chats, `${uuid(40)}.jsonl`),
              `\n${JSON.stringify({ cwd: pick([dirname, String])(open) })}`,
            ),
          () => chat(uuid(n + 1e7), LATER, join(claude, "s", folderOf(uuid(n)), "scratchpad")),
          () =>
            write(join(home, `.claude/sessions/${n}.json`), JSON.stringify({ pid: process.pid, sessionId: uuid(n) })),
        ])();
        return open;
      },
    ],
    plainly = (at) => at.replaceAll("\\", "/").toUpperCase(),
    db = new DatabaseSync(store),
    said = db.prepare("insert into session_part values (?, ?, ?)");
  for (const name of ["x", "saved"]) git(repo, "clone", "-q", repo, join(pad, name));
  git(repo, "clone", "-q", repo, lender);
  // Enough ordinary ones that forks are the exception.
  for (let n = 40; n < 80; n++) chat(uuid(n));
  git(repo, "clone", "-q", "--bare", repo, join(trial, "bare.git"));
  const kept = [];
  for (let n = 0; n < 60; n++) {
    // Each in a folder of its own, or one could be what keeps another.
    const at = join(pick([pad, trial]), pick(["", "x", "saved"]), pick(around), `${n}`, pick(["", pick(around)]));
    write(join(at, "shot.png"));
    kept.push(pick(precious)(at));
  }
  db.close();
  utimesSync(join(chats, `${uuid(40)}.jsonl`), new Date(LATER), new Date(LATER));
  const was = kept.map((at) => readFileSync(at));
  const { go, stopped } = await run();
  assert.equal(stopped, "");
  assert.ok(go.length > 5);
  for (const [i, at] of kept.entries())
    assert.ok(existsSync(at) && readFileSync(at).equals(was[i]), `SEED=${seed} ${at}`);
});
