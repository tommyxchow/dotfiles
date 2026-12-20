// Tests for activity.mjs and herdr-app/shared/activity.js. Run: node --test bin/activity.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { appendFileSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { append, entriesOn, leaves, storyIn } from "./activity.mjs";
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

// ---- what programs write

const iso = (hour, minute = 0) => new Date(at(19, hour, minute)).toISOString();
const closed = (id, hour, minute, more) => line({ id, at: iso(hour, minute), kind: undefined, closed: true, session: "s1", repo: "app", title: `Work ${id}`, ...more });
const push = (sha, result, hour, minute, more) => line({ id: `push-${sha}`, at: iso(hour, minute), kind: undefined, push: result, since: iso(hour, minute - 5), session: "s1", branch: "main", repo: "app", title: `feat: ${sha}`, ...more });
const told = (...lines) => only(...lines).map((entry) => `${entry.kind}: ${entry.title}`);

test("a closing message counts as shipped once a push of its session passed, whichever came first", () => {
  assert.deepEqual(told(closed("a", 9, 0)), [], "not live yet");
  assert.deepEqual(told(push("1", "passed", 9, 10), closed("a", 9, 20)), ["shipped: Work a"]);
  assert.deepEqual(told(closed("a", 9, 7), push("1", "passed", 9, 10)), ["shipped: Work a"], "it closed while CI ran");
  const [entry] = only(closed("a", 9, 7), push("1", "passed", 9, 10));
  assert.equal(entry.at, at(19, 9, 10), "its time is when it went live");
});

test("a push speaks for no other work", () => {
  const pass = push("1", "passed", 9, 10);
  assert.deepEqual(told(pass, closed("a", 9, 20), closed("b", 11, 0)), ["shipped: Work a"], "work it closes later");
  assert.deepEqual(told(closed("a", 8, 0), pass), [], "work it closed before it pushed");
  assert.deepEqual(told(pass, closed("a", 9, 20, { session: "s2" })), [], "another session's");
  assert.deepEqual(told(pass, closed("a", 9, 20, { session: "" }), push("2", "passed", 9, 12, { session: "" })), [], "two with no session");
  assert.deepEqual(told(pass, closed("a", 9, 20, { repo: "docs" })), [], "another repo's");
  assert.deepEqual(told(push("1", "failed", 9, 10), closed("a", 9, 20)), ["wrong: CI failed on a push to main in app"]);
});

test("work that waits to be pushed is never shipped by another push", () => {
  const pass = push("1", "passed", 9, 10, { sha: "one" }), waits = { ahead: 1, sha: "two" };
  assert.deepEqual(told(closed("a", 9, 7, waits), pass), [], "closed while CI ran");
  assert.deepEqual(told(pass, closed("a", 9, 20, waits)), [], "closed after it");
  assert.deepEqual(told(pass, closed("a", 9, 20, waits), closed("b", 9, 30)), ["shipped: Work b"], "and it doesn't use the push up");
  assert.deepEqual(told(pass, push("2", "failed", 9, 20), closed("a", 9, 25)), ["wrong: CI failed on a push to main in app"], "the later push is what it's about");
});

test("a message that waited for a go ships when its own commit does, whoever pushed it", () => {
  const asks = closed("a", 8, 0, { ahead: 1, sha: "one" });
  assert.deepEqual(told(asks, push("1", "passed", 9, 10, { sha: "one" })), ["shipped: Work a"]);
  assert.deepEqual(told(asks, push("1", "passed", 9, 10, { sha: "one", session: "hq" })), ["shipped: Work a"]);
  assert.deepEqual(told(asks, push("1", "failed", 9, 10, { sha: "one" })), ["wrong: CI failed on a push to main in app"]);
  assert.deepEqual(told(asks, push("1", "passed", 9, 10, { sha: "one" }), closed("b", 9, 12)), ["shipped: Work b"], "its session's next message says it better");
});

test("watching a commit again is the same push", () => {
  const failed = push("1", "failed", 9, 10);
  assert.equal(only(failed, push("1", "failed", 9, 40))[0].title, "CI failed on a push to main in app");
  assert.deepEqual(told(failed, closed("a", 9, 12), push("1", "passed", 9, 40)), ["shipped: Work a", "wrong: CI failed on a push to main in app"]);
  const [entry] = only(push("1", "passed", 9, 10), closed("a", 9, 12), push("1", "passed", 15, 0));
  assert.equal(entry.at, at(19, 9, 12), "and doesn't move what it shipped");
});

test("a doc handed over is there to read, until its work ships, and a kind that was named always wins", () => {
  assert.deepEqual(told(closed("a", 9, 0, { doc: true })), ["read: Work a"]);
  assert.deepEqual(told(closed("a", 9, 0, { doc: true }), closed("a", 9, 10, { doc: false })), [], "the last message says");
  assert.deepEqual(told(closed("a", 9, 0, { doc: true }), push("1", "passed", 9, 2)), ["shipped: Work a"]);
  assert.deepEqual(told(closed("a", 9, 0), line({ id: "a", kind: "decided", at: iso(9, 5) })), ["decided: A title"]);
});

test("failed pushes to main are one entry until it passes again", () => {
  const url = (n) => ({ links: [`https://ci.test/${n}`] }), first = push("1", "failed", 12, 4, url(1)), second = push("2", "failed", 12, 6, url(2));
  const [still] = only(first);
  assert.deepEqual([still.title, still.more, still.links], ["CI failed on a push to main in app", "feat: 1\nIt hasn't passed since.", ["https://ci.test/1"]]);
  const [entry, ...rest] = only(first, second, push("3", "passed", 12, 9));
  assert.deepEqual(rest, []);
  assert.deepEqual([entry.title, entry.more, entry.at, entry.links.length], ["CI failed on 2 pushes to main in app", "feat: 1\nfeat: 2\nPassed again at 12:09pm.", at(19, 12, 6), 2]);
  assert.equal(only(first, push("3", "passed", 12, 9), push("4", "failed", 13, 0)).length, 2, "a later one is its own");
  assert.equal(only(first, push("3", "passed", 12, 9, { repo: "docs" }))[0].more, "feat: 1\nIt hasn't passed since.", "another repo's pass says nothing");
  assert.deepEqual(only(push("2", "passed", 12, 9), push("1", "failed", 12, 10, { since: iso(12, 1) })), [], "an older push whose CI ended later is fixed already");
});

test("a closing message becomes its first sentence, the rest of the story, and what it links", () => {
  const story = storyIn("**The nav no longer flickers** on `sign-in`. It waits for [the session](https://a.test/1).\n\n```js\nChecks: no\n```\n\nSecond thing.\n\n- a list\n\nChecks: the local check ran.");
  assert.deepEqual(story, { title: "The nav no longer flickers on sign-in", more: "It waits for the session.\nSecond thing.", links: ["https://a.test/1"] });
  assert.equal(storyIn("# Done\n\nIt's on v2.1, e.g. here ([run](https://a.test)). Next.").title, "It's on v2.1, e.g. here");
  const long = storyIn(`${"word ".repeat(60)}end. After.`);
  assert.ok(long.title.length <= 140 && long.title.endsWith("word…"));
  assert.ok(long.more.startsWith("word word") && long.more.includes("end. After."), "what was cut is in the story");
  assert.deepEqual(storyIn("The doc is at `C:\\Users\\me\\docs\\x\\plan.md`.").links, ["C:/Users/me/docs/x/plan.md"]);
  assert.equal(storyIn("Checks: nothing else.").title, "");
  assert.equal(storyIn("The nav works now.\nChecks: ran.").title, "The nav works now");
  assert.deepEqual(storyIn("## Done\nThe nav works now. It waits.\n\nChecks: ran."), { title: "The nav works now", more: "It waits.", links: [] });
});

test("a link to a doc is the file it opens, however it was written", () => {
  const plan = `${homedir().replaceAll("\\", "/")}/docs/a b/plan.md`;
  for (const link of ["[it](<~/docs/a b/plan.md>)", "[it](~/docs/a%20b/plan.md#two)", "`~/docs/a b/plan.md`", `[it](<${plan}>)`, `[it](file://${plan.startsWith("/") ? "" : "/"}${plan.replace(" ", "%20")})`]) {
    assert.deepEqual(storyIn(`Read ${link}.`).links, [plan], link);
  }
  assert.deepEqual(storyIn("See [it](https://a.test/x%20y.md#two).").links, ["https://a.test/x%20y.md#two"]);
  assert.deepEqual(storyIn("See [it](~/docs/100%.md).").links, [`${homedir().replaceAll("\\", "/")}/docs/100%.md`]);
});

test("a session named as a trial, and a repo that's left out, aren't written down", () => {
  for (const [by, repo, out] of [["test-nav", "app"], ["nav-probe", "app"], ["nav", "app", ["app"]]]) assert.equal(leaves(REPO, by, repo, out), true, by);
  for (const by of ["", "nav", "latest-nav", "probes"]) assert.equal(leaves(REPO, by, "app", []), false, by);
});

const REPO = fileURLToPath(new URL("..", import.meta.url));
const DONE = "The nav no longer flickers. It waits for the session now.\n\nChecks: ran.";
// The end of a turn, as Claude Code tells its hook.
const ended = (home, message, more = {}, env = {}) => cli(["close"], { home, env, input: JSON.stringify({ hook_event_name: "Stop", session_id: "s1", cwd: REPO, last_assistant_message: message, ...more }) });
const written = (log) => (existsSync(log) ? readdirSync(log).filter((name) => name.endsWith(".jsonl")).flatMap((name) => readFileSync(join(log, name), "utf8").split("\n").filter(Boolean).map((text) => JSON.parse(text))) : []);

test("a finished task's last message is written down whole, and the next one within half an hour changes it", () => {
  const home = temp(), { status, stdout, stderr, log } = ended(home, DONE);
  assert.deepEqual([status, stdout, stderr], [0, "", ""]);
  const [first] = written(log);
  assert.deepEqual([first.title, first.more, first.session, first.closed, first.doc], ["The nav no longer flickers", "It waits for the session now.", "s1", true, false]);
  assert.ok(first.repo);
  assert.equal(readFileSync(join(log, "reports", first.report), "utf8"), DONE);
  ended(home, "It's live. Nothing is left.\n\n**Checks:** ran.");
  ended(home, DONE, { session_id: "s2" });
  const [, second, other] = written(log);
  assert.deepEqual([second.id, second.report, second.title], [first.id, first.report, "It's live"]);
  assert.notEqual(other.id, first.id);
  assert.equal(readdirSync(join(log, "reports")).length, 2);
});

test("after half an hour the same session's next message is new work", () => {
  const home = temp(), log = join(home, ".local/state/activity");
  append({ id: "old", closed: true, session: "s1", title: "Earlier" }, Date.now() - 31 * 60_000, log);
  ended(home, DONE);
  assert.equal(new Set(written(log).map((said) => said.id)).size, 2);
});

test("a turn that finished nothing, a trial session, and what isn't a message write nothing", () => {
  for (const [why, run] of Object.entries({
    "no Checks line": (home) => ended(home, "Which one do you want?"),
    "Checks in passing": (home) => ended(home, "The Checks: line is missing from it."),
    "no message": (home) => ended(home, undefined),
    "a Checks line it only quotes": (home) => ended(home, "Should it end like this?\n\n```\nChecks: ran.\n```"),
    "only a Checks line": (home) => ended(home, "Checks: nothing."),
    "a trial's folder": (home) => ended(home, DONE, { cwd: temp() }),
    "an error": (home) => ended(home, DONE, { hook_event_name: "StopFailure", error: "overloaded" }),
  })) {
    const { status, log } = run(temp());
    assert.equal(status, 0, why);
    assert.deepEqual(written(log), [], why);
  }
  assert.equal(cli(["close"], { input: "not json" }).status, 1);
});

test("a usage limit is one entry a day, however many sessions it stops", () => {
  const home = temp(), stop = (session_id) => ended(home, "You've hit your limit, it resets at 8:20pm", { hook_event_name: "StopFailure", error: "rate_limit", session_id });
  stop("s1"); stop("s2");
  const { stdout } = cli(["--json"], { home });
  const [entry, ...rest] = stdout.trim().split("\n").map((text) => JSON.parse(text));
  assert.deepEqual([entry.kind, entry.title, entry.more, rest.length], ["wrong", "The usage limit stopped work", "You've hit your limit, it resets at 8:20pm", 0]);
});

// A repo of one commit that origin has. The command's own temp folder is somewhere else, so this one
// doesn't count as a trial.
function project() {
  const home = temp(), folder = join(temp(), "app"), env = { CLAUDE_CODE_SESSION_ID: "s1", TMPDIR: home, TEMP: home, TMP: home };
  mkdirSync(folder);
  const git = (...args) => { const r = spawnSync("git", args, { cwd: folder, encoding: "utf8" }); assert.equal(r.status, 0, r.stderr); return r.stdout.trim(); };
  const commit = (title) => { git("-c", "user.name=t", "-c", "user.email=t@t.test", "commit", "-q", "--allow-empty", "-m", title); return git("rev-parse", "HEAD"); };
  const push = () => git("update-ref", "refs/remotes/origin/main", "HEAD");
  git("init", "-q", "-b", "main");
  const first = commit("feat(nav): wait");
  push();
  return {
    home, folder, env, git, commit, push, first,
    pushed: (...args) => cli(["pushed", ...args], { home, env, cwd: folder }),
    close: (message, cwd = folder) => ended(home, message, { cwd }, env),
    said: () => written(join(home, ".local/state/activity")),
    list: () => cli(["--json"], { home }).stdout.split("\n").filter(Boolean).map((text) => JSON.parse(text)).map((entry) => `${entry.kind}: ${entry.title}`),
  };
}

test("what CI said of a push is kept for a repo's main branch only, and joins the session's message", () => {
  const { home, folder, pushed, close, said, commit, first } = project();
  assert.equal(pushed("passed", "--branch", "nav").status, 0);
  assert.equal(cli(["pushed", "passed", "--branch", "main"], { home, cwd: folder }).status, 0, "a trial's folder");
  assert.deepEqual(said(), []);
  commit("feat: made while CI ran");
  const { status, stdout } = pushed("passed", "--branch", "main", "--commit", first, "--since", String(Math.floor(Date.now() / 1000) - 60), "--link", "https://ci.test/1");
  assert.deepEqual([status, stdout], [0, ""]);
  const [push] = said();
  assert.deepEqual([push.push, push.repo, push.branch, push.session, push.title, push.sha, push.links], ["passed", "app", "main", "s1", "feat(nav): wait", first, ["https://ci.test/1"]]);
  for (const bad of [[], ["maybe", "--branch", "main"], ["passed"], ["passed", "--branch", "main", "--commit", "nope"]]) assert.equal(pushed(...bad).status, 64);
  close(DONE);
  assert.equal(said().at(-1).ahead, 1);
});

test("new work after a push keeps what shipped, and waits for its own", () => {
  const { pushed, close, commit, push, list } = project();
  commit("feat: nav");
  close("The nav is built. Want me to push it?\n\nChecks: ran.");
  assert.deepEqual(list(), []);
  push(); pushed("passed", "--branch", "main");
  assert.deepEqual(list(), ["shipped: The nav is built"]);
  commit("feat: search");
  close("Search is built on a branch. It isn't pushed.\n\nChecks: ran.");
  assert.deepEqual(list(), ["shipped: The nav is built"]);
});

test("a doc is there to read when no commit waits, and work in a worktree is its repo's", () => {
  const { home, close, commit, list, said, git } = project(), message = `The plan is at \`${join(home, "docs", "nav", "plan.md")}\`.\n\nChecks: none.`;
  close(message);
  assert.equal(list().length, 1);
  assert.match(list()[0], /^read: The plan is at/);
  commit("feat: nav");
  close(message);
  assert.equal(said().at(-1).doc, false);
  const tree = join(temp(), "nav-tree");
  git("worktree", "add", "-q", tree);
  close(DONE, tree);
  assert.equal(said().at(-1).repo, "app");
});

test("OpenCode's add-on writes down a finished task, and not a question or a stopped turn", async () => {
  const { home, folder, env, said } = project(), bin = join(home, ".local/bin");
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(bin, "activity"), `require("node:child_process").spawnSync(process.execPath, [${JSON.stringify(SCRIPT)}, ...process.argv.slice(2)], { stdio: "inherit" });`);
  // The add-on asks its own program for a session's last reply with \`api\`, which here is Node and this file.
  const replies = { asks: "Which one?", stopped: "It was stopped.\n\nChecks: ran.", done: DONE };
  writeFileSync(join(folder, "api"), `const of = process.argv.find((arg) => arg.startsWith("sessionID="))?.slice(10);
    console.log(JSON.stringify({ data: process.argv[2] === "session.message.list" ? [{ type: "assistant", content: [{ type: "reasoning", text: "hidden" }, { type: "text", text: ${JSON.stringify(replies)}[of] ?? "" }] }] : [] }));`);
  const drive = `const { default: plugin } = await import(${JSON.stringify(new URL("../opencode/tc-context/tui.js", import.meta.url).href)});
    let shown;
    const listeners = [], tell = (said) => listeners.forEach((fn) => fn(said));
    plugin.setup({ ui: { router: { current: () => ({ type: "session", sessionID: shown }) } }, data: { listen: (fn) => { listeners.push(fn); return () => {}; } } });
    for (const [sessionID, how] of [["asks", "succeeded"], ["stopped", "interrupted"], ["done", "succeeded"]]) { shown = sessionID; tell({ details: { type: "session.execution." + how, data: { sessionID } } }); }`;
  // Without hc, so it can't reach a Herdr that runs on this machine.
  const PATH = process.env.PATH.split(delimiter).filter((dir) => !["hc", "hc.exe", "hc.cmd"].some((name) => existsSync(join(dir, name)))).join(delimiter);
  const tui = spawn(process.execPath, ["--input-type=module", "-e", drive], { cwd: folder, stdio: ["ignore", "ignore", "inherit"], env: { ...process.env, ...env, PATH, HOME: home, USERPROFILE: home, CLAUDE_CODE_SESSION_ID: "", HC_TERMINAL_ID: "t1" } });
  try {
    for (const until = Date.now() + 20_000; !said().length && Date.now() < until;) await new Promise((resolve) => setTimeout(resolve, 50));
  } finally { tui.kill(); }
  assert.deepEqual(said().map((one) => [one.title, one.session, one.repo]), [["The nav no longer flickers", "t1", "app"]]);
});
