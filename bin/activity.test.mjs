// Tests for activity.mjs and herdr-app/shared/activity.js. Run: node --test bin/activity.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { append, entriesOn } from "./activity.mjs";
import { KEEP_DAYS, dayIn, dayOf, entriesIn, firstDay } from "../herdr-app/shared/activity.js";

const SCRIPT = fileURLToPath(new URL("activity.mjs", import.meta.url));
const temp = () => mkdtempSync(join(tmpdir(), "activity-"));
const at = (day, hour, minute = 0) => new Date(2026, 11, day, hour, minute).getTime();
const line = (fields) => JSON.stringify({ id: "a", at: new Date(at(19, 15)).toISOString(), kind: "shipped", title: "A title", ...fields });
const only = (...lines) => entriesIn([lines.join("\n")]);

// Runs the command with a home folder of its own, and outside Herdr unless told otherwise.
function cli(args, { home = temp(), input = "", env = {}, cwd } = {}) {
  const r = spawnSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8", input, cwd, env: { ...process.env, HOME: home, USERPROFILE: home, HC_TERMINAL_ID: "", ...env } });
  return { ...r, home, log: join(home, ".local/state/activity") };
}

test("an entry's later lines change only what they name, and move it to the top", () => {
  const [first, second, ...rest] = only(
    line({ more: "The story", by: "nav", links: ["https://a.test"] }),
    line({ id: "b", title: "Another", at: new Date(at(19, 16)).toISOString() }),
    line({ title: "A better title", at: new Date(at(19, 17)).toISOString() }),
  );
  assert.deepEqual(rest, []);
  assert.deepEqual(first, { id: "a", at: at(19, 17), kind: "shipped", title: "A better title", more: "The story", by: "nav", repo: "", links: ["https://a.test"], report: "" });
  assert.equal(second.title, "Another");
});

test("a change on a later day carries over from the day it began", () => {
  const [entry] = entriesIn([line({ more: "The story" }), line({ at: new Date(at(20, 9)).toISOString() })]);
  assert.deepEqual([entry.more, dayOf(entry.at)], ["The story", "2026-12-20"]);
});

test("a line that can't be read costs only itself", () => {
  const good = line({ id: "good" });
  for (const bad of [good.slice(0, 40), "", "null", "[]", "3", line({ id: "" }), line({ id: 7 }), line({ at: "soon" }), line({ at: undefined }), line({ at: { toString: 1, valueOf: 1 } }), line({ at: 5 }), line({ id: "b", kind: "nope" }), line({ id: "b", title: " " }), line({ id: "b", title: { a: 1 } })]) {
    assert.deepEqual(only(bad, good, bad).map((entry) => entry.id), ["good"], bad);
  }
});

test("a field that isn't what it should be is left out, and never takes away a good one", () => {
  const [entry] = only(line({ more: "Kept", links: ["https://a.test"] }), line({ more: 5, links: "https://b.test", by: ["x"], report: "../../secrets.md" }));
  assert.deepEqual([entry.more, entry.links, entry.by, entry.report], ["Kept", ["https://a.test"], "", ""]);
  assert.deepEqual(only(line({ links: ["", 3, "https://a.test"] }))[0].links, ["https://a.test"]);
});

test("control characters never reach a screen, and emoji and other scripts do", () => {
  const [entry] = only(line({ title: "\u001b[2JRed\u202e  and\tblue\n家 👩‍💻", more: "One\r\nTwo\u0007" }));
  assert.equal(entry.title, "[2JRed and blue 家 👩‍💻");
  assert.equal(entry.more, "One\nTwo");
});

test("only the log's own files have a day", () => {
  assert.deepEqual(["2026-12-19.jsonl", "2026-12-19-mk3-ab12.md", "notes.md", "2026-12-19.jsonl.bak", "2026-12-19-../x.md"].map(dayIn), ["2026-12-19", "2026-12-19", null, null, null]);
});

test("the day's first line deletes what is older than the log keeps, and nothing else", () => {
  const dir = temp(), now = at(19, 12), oldest = firstDay(now), gone = dayOf(new Date(2026, 11, 19 - KEEP_DAYS, 12));
  mkdirSync(join(dir, "reports"));
  for (const name of [`${gone}.jsonl`, `${oldest}.jsonl`, "notes.txt", `${gone}-my-notes.md`, `reports/${gone}.jsonl`, `reports/${gone}-a.md`, `reports/${oldest}-a.md`, "reports/mine.md"]) writeFileSync(join(dir, name), "x");
  append({ id: "a", kind: "shipped", title: "A" }, now, dir);
  assert.deepEqual(readdirSync(dir).sort(), [`${oldest}.jsonl`, "2026-12-19.jsonl", "notes.txt", `${gone}-my-notes.md`, "reports"].sort());
  assert.deepEqual(readdirSync(join(dir, "reports")).sort(), [`${gone}.jsonl`, `${oldest}-a.md`, "mine.md"].sort());
});

test("an entry is on the local day it last changed", () => {
  const dir = temp();
  append({ id: "a", kind: "shipped", title: "Late", more: "Story" }, at(19, 23, 59), dir);
  append({ id: "b", kind: "read", title: "Stays" }, at(19, 23, 59), dir);
  append({ id: "a", kind: "shipped", title: "Early" }, at(20, 0, 1), dir);
  assert.deepEqual(entriesOn("2026-12-19", dir).map((entry) => entry.title), ["Stays"]);
  assert.deepEqual(entriesOn("2026-12-20", dir).map((entry) => [entry.title, entry.more]), [["Early", "Story"]]);
  assert.deepEqual(entriesOn("2026-12-20", join(dir, "nowhere")), []);
});

test("a line a full disk cut off doesn't take the next one with it", () => {
  const dir = temp(), now = at(19, 12);
  append({ id: "a", kind: "shipped", title: "Before" }, now, dir);
  const file = join(dir, "2026-12-19.jsonl");
  writeFileSync(file, readFileSync(file, "utf8") + line({ id: "cut" }).slice(0, 30));
  append({ id: "b", kind: "shipped", title: "After" }, now, dir);
  assert.deepEqual(entriesOn("2026-12-19", dir).map((entry) => entry.title).sort(), ["After", "Before"]);
});

test("a folder with a day's name is no day, and a log that can't be read says so", () => {
  const { home, log } = cli(["add", "shipped", "A"]);
  mkdirSync(join(log, "2026-12-01.jsonl"));
  assert.equal(JSON.parse(cli(["--json"], { home }).stdout).title, "A");
  const broken = temp();
  mkdirSync(join(broken, ".local/state"), { recursive: true });
  writeFileSync(join(broken, ".local/state/activity"), "not a folder");
  const r = cli([], { home: broken });
  assert.deepEqual([r.status, r.stdout], [1, ""]);
  assert.match(r.stderr, /^activity: ENOTDIR/);
});

test("changing an entry keeps who wrote it, and a new one with an id of its own gets its writer", () => {
  const home = temp(), bin = join(home, "bin"), env = { HC_TERMINAL_ID: "t1", PATH: `${bin}${delimiter}${process.env.PATH}` };
  mkdirSync(bin);
  // Stands in for Herdr's hc, which on Windows has to be a real program: Node by that name, asked to
  // run a file called "get".
  const answer = '{"name":null,"labels":{"tc.agent":"nav"}}';
  if (process.platform === "win32") copyFileSync(process.execPath, join(bin, "hc.exe"));
  else writeFileSync(join(bin, "hc"), `#!/bin/sh\necho '${answer}'\n`, { mode: 0o755 });
  writeFileSync(join(home, "get"), `console.log(${JSON.stringify(answer)})`);
  cli(["add", "shipped", "Mine", "--id", "rules"], { home, env, cwd: home });
  cli(["add", "shipped", "Theirs", "--id", "menu", "--by", "formats"], { home, env, cwd: home });
  cli(["add", "shipped", "Theirs, better", "--id", "menu"], { home, env, cwd: home });
  assert.deepEqual(Object.fromEntries(cli(["--json"], { home }).stdout.trim().split("\n").map((l) => JSON.parse(l)).map((entry) => [entry.title, entry.by])), { Mine: "nav", "Theirs, better": "formats" });
});

test("twelve writers at once lose nothing", async () => {
  const dir = temp(), WRITERS = 12, EACH = 200;
  // Long enough to cross a disk block, so a torn write would show.
  const code = `import { append } from ${JSON.stringify(pathToFileURL(SCRIPT).href)};
    const { WHO: who, DIR: dir } = process.env;
    process.stdin.once("data", () => {
      for (let i = 0; i < ${EACH}; i++) append({ id: who + "-" + i, kind: "shipped", title: "Entry " + i, more: who.repeat(3000) }, Date.now(), dir);
      process.exit();
    });
    console.log("ready");`;
  const writers = Array.from({ length: WRITERS }, (_, i) => spawn(process.execPath, ["--input-type=module", "-e", code], { env: { ...process.env, WHO: String.fromCharCode(97 + i), DIR: dir }, stdio: ["pipe", "pipe", "inherit"] }));
  await Promise.all(writers.map((w) => new Promise((resolve, reject) => { w.stdout.once("data", resolve); w.once("exit", () => reject(new Error("a writer ended before it began"))); })));
  const done = writers.map((w) => new Promise((resolve) => w.once("exit", resolve)));
  for (const w of writers) w.stdin.write("go\n"); // All at once, with the folder not made yet.
  assert.deepEqual(await Promise.all(done), writers.map(() => 0));
  const entries = entriesIn(readdirSync(dir).filter(dayIn).sort().map((name) => readFileSync(join(dir, name), "utf8")));
  assert.equal(entries.length, WRITERS * EACH);
  assert.ok(entries.every((entry) => entry.more.length === 3000));
});

test("the command adds an entry, changes it by its id, and lists the day", () => {
  const { home, stdout, status } = cli(["add", "decided", "Times stay like 3:40pm", "--more", "ISO lost.", "--by", "formats", "--link", "https://a.test/x"]);
  assert.equal(status, 0);
  const id = stdout.trim();
  assert.equal(cli(["add", "shipped", "Times read like 3:40pm", "--id", id], { home }).stdout.trim(), id);
  const [entry, ...rest] = cli(["--json"], { home }).stdout.trim().split("\n").map((l) => JSON.parse(l));
  assert.deepEqual(rest, []);
  assert.deepEqual([entry.kind, entry.title, entry.more, entry.by, entry.links], ["shipped", "Times read like 3:40pm", "ISO lost.", "formats", ["https://a.test/x"]]);
  assert.match(cli([], { home }).stdout, /^ *\d+:\d\d[ap]m  Shipped     Times read like 3:40pm  \(formats\)\n$/);
  assert.match(cli(["2026-01-02"], { home }).stdout, /^Nothing in the log for 2026-01-02/);
});

test("text from stdin and a file's path arrive whole", () => {
  const home = temp(), doc = join(home, "a plan.md");
  writeFileSync(doc, "# Plan");
  cli(["add", "read", "The plan is ready", "--more", "-", "--link", "~/a plan.md"], { home, input: 'Uses `code`, $HOME and "quotes".\nTwo lines.\n' });
  const entry = JSON.parse(cli(["--json"], { home }).stdout);
  assert.equal(entry.more, 'Uses `code`, $HOME and "quotes".\nTwo lines.');
  assert.deepEqual(entry.links, [doc.replaceAll("\\", "/")]);
});

test("what the command can't use is refused, with nothing written", () => {
  for (const [args, says, env] of [
    [["add"], /a kind is missing, use shipped, decided, wrong, read/],
    [["add", "done", "A"], /"done" isn't a kind/],
    [["add", "shipped"], /a title is missing/],
    [["add", "shipped", " "], /a title is missing/],
    [["add", "shipped", "Two", "words"], /one title, in quotes, not also "words"/],
    [["add", "shipped", "x".repeat(141)], /the title has 141 characters and 140 is the most/],
    [["add", "shipped", "A", "--link", "nowhere.md"], /neither a web address nor a file/],
    [["add", "shipped", "A", "--link", "javascript:alert(1)"], /neither a web address nor a file/],
    [["add", "shipped", "A", "--nope"], /--nope/],
    [["add", "shipped", "A", "--more", " "], /--more is empty/],
    [["add", "shipped", "C:/Program Files/Git/usage works"], /which Git Bash makes of text that starts with a \//, { MSYSTEM: "MINGW64" }],
    [["yesterday"], /"yesterday" isn't a day/],
  ]) {
    const r = cli(args, { env });
    assert.equal(r.status, 64, args.join(" "));
    assert.match(r.stderr, says);
    assert.equal(existsSync(r.log), false);
  }
});

test("an entry is added outside Herdr, and when Herdr doesn't answer", () => {
  for (const env of [{}, { HC_TERMINAL_ID: "t1", PATH: "" }]) {
    const { home, status } = cli(["add", "shipped", "A"], { env });
    assert.equal(status, 0);
    assert.equal(JSON.parse(cli(["--json"], { home }).stdout).by, "");
  }
});
