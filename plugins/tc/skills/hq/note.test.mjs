// That what HQ has to act on reaches it at once, that the rest waits for its next news round, and that no note is ever lost.
// Run: node --test plugins/tc/skills/hq/note.test.mjs
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { tempFolder } from "../../../../herdr-app/test/temp-folder.mjs";
import { clearNotes, readNotes } from "./news.mjs";
import { keep, noteOf, notesIn, pass } from "./note.mjs";

// An HQ in terminal t1. `send` stands for what hc does with the words, and gives null when it can't type them.
function desk({ hqs = ["t1"], send = () => "" } = {}) {
  const folder = notesIn(tempFolder("note-")),
    typed = [],
    printed = [];
  let now = Date.now(); // Each a moment after the one before, since two in the same one have no order.
  const hc = async (what, ...rest) => {
    if (what === "ls") return hqs && JSON.stringify({ terminals: hqs.map((address) => ({ address, state: "live" })) });
    const said = await send(rest);
    if (said !== null) typed.push(rest);
    return said;
  };
  const print = async (text) => void printed.push(text);
  return {
    folder,
    typed,
    say: (kind, text) => pass(folder, "nav", kind, text, hc, now++),
    // A round of news.mjs, in its order. `room` is what it can still show.
    round: async (more, show = print) => {
      printed.length = 0;
      await readNotes(folder, show, { urgent: true, ...more });
      await readNotes(folder, show, more);
      return printed.join("").replace(/\d+:\d\d[ap]m/g, "NOW");
    },
    waiting: () => (fs.existsSync(folder) ? fs.readdirSync(folder).filter((name) => noteOf(name)) : []),
  };
}

test("what HQ has to act on is typed at once, and progress waits for its news round", async () => {
  const d = desk();
  for (const kind of ["blocked", "question", "failed", "ready"])
    assert.equal(await d.say(kind, `A ${kind} note`), "Sent to HQ.");
  assert.deepEqual(d.typed[0], ["t1", "nav, blocked: A blocked note"]);
  assert.match(await d.say("progress", "Half way.\n\nThe rest follows."), /^Kept for HQ's next news round/);
  assert.equal(d.typed.length, 4, "progress wakes nobody");
  const said = await d.round();
  assert.match(said, /^Typed to you at NOW by nav, blocked: A blocked note\n/);
  assert.match(said, /== nav, progress, NOW\nHalf way\.\n\nThe rest follows\.\n\n$/);
  assert.equal(await d.round(), "", "each is told once");
});

test("one that can't be typed, is still read", async () => {
  for (const at of [{ hqs: [] }, { hqs: ["t1", "t2"] }, { hqs: null }, { send: () => null }]) {
    const d = desk(at);
    assert.match(await d.say("blocked", "The build needs a key"), /couldn't be typed to HQ just now/);
    assert.equal(await d.round(), "== nav, blocked, NOW\nThe build needs a key\n\n");
  }
});

// Runs `work` and has it die at its n-th step on disk, before or after that step is done. Nothing it tries after that gets anywhere. Gives
// whether it got that far.
async function dyingAt(t, n, isAfter, work) {
  const steps = ["mkdirSync", "writeFileSync", "renameSync", "utimesSync"];
  let count = 0,
    isDead = false;
  const step = (does) => {
    if (!isDead && ++count === n) {
      if (isAfter) does();
      isDead = true;
    }
    if (isDead) throw new Error("stopped");
    return does();
  };
  const mocks = steps.map((name) => {
    const real = fs[name];
    return t.mock.method(fs, name, (...args) => step(() => real.apply(fs, args)));
  });
  await work(step).catch((error) => assert.equal(error.message, "stopped"));
  for (const mock of mocks) mock.mock.restore();
  return isDead;
}

test("a stop before or after any step, of the one who writes or of the news, loses no note", async (t) => {
  let tried = 0;
  for (const kind of ["question", "progress"])
    for (const isAfter of [false, true])
      for (let write = 1, isWriting = true; isWriting; write++)
        for (let read = 1, isReading = true; isReading; read++) {
          const d = desk(),
            printed = [];
          isWriting = await dyingAt(t, write, isAfter, (step) =>
            pass(d.folder, "nav", kind, "Which one?", async (what) =>
              step(() => (what === "ls" ? '{"terminals":[{"address":"t1"}]}' : "")),
            ),
          );
          const isKept = d.waiting().length === 1;
          assert.ok(isKept || isWriting, "one that ran to its end is kept");
          isReading = await dyingAt(t, read, isAfter, (step) =>
            d.round({}, async (text) => step(() => void printed.push(text))),
          );
          const said = printed.join("") + (await d.round());
          assert.equal(
            said.includes("Which one?"),
            isKept,
            `${kind}, ${isAfter ? "after" : "before"} ${write}, then ${read}`,
          );
          assert.deepEqual(d.waiting(), []);
          tried++;
        }
  assert.ok(tried > 20, `${tried} ways`);
});

test("news.mjs prints what HQ has to act on first, then closes, then progress, and files all of it", () => {
  const home = tempFolder("note-"),
    state = path.join(home, ".local/state/hq"),
    at = Date.now() - 8 * 864e5; // Nobody looked for over a week.
  keep(notesIn(home), "nav", "progress", `${"word ".repeat(5000)}the end`, at);
  keep(notesIn(home), "nav", "blocked", "The build needs a key", at + 1);
  for (const name of fs.readdirSync(notesIn(home))) fs.utimesSync(path.join(notesIn(home), name), at / 1000, at / 1000);
  fs.mkdirSync(path.join(state, "closes"));
  fs.writeFileSync(path.join(state, "closes/search.md"), "Search is live.");
  const news = () =>
    spawnSync(process.execPath, [fileURLToPath(new URL("news.mjs", import.meta.url))], {
      encoding: "utf8",
      env: { ...process.env, HOME: home, PATH: "" },
    }).stdout;
  const said = news();
  assert.match(said, /^== nav, blocked, [^]*== search\nSearch is live\.[^]*== nav, progress, /);
  assert.match(
    fs.readFileSync(/\(the rest is in (.+)\)/.exec(said)[1], "utf8"),
    /the end$/,
    "one cut short is still there",
  );
  assert.doesNotMatch(news(), /==/);
});

test("a note that comes while HQ reads the news waits for the next round", async () => {
  const d = desk();
  await d.say("progress", "first");
  let told = "";
  await d.round({}, async (text) => {
    told += text;
    if (d.waiting().length < 2) await d.say("progress", "second");
  });
  assert.match(told, /first/);
  assert.doesNotMatch(told, /second/);
  assert.match(await d.round(), /second/);
});

test("one that's typed just as the news prints it is told twice, never lost, and ends no round", async () => {
  let sent;
  const d = desk({ send: () => new Promise((resolve) => (sent = () => resolve(""))) }),
    says = d.say("failed", "main is red");
  while (!sent) await new Promise(setImmediate);
  const first = [];
  await readNotes(
    d.folder,
    async (text) => {
      first.push(text);
      sent();
      await says;
    },
    { urgent: true },
  );
  assert.match(first.join(""), /main is red/);
  assert.match(await d.round(), /^Typed to you at NOW by nav, failed: main is red\n$/);
});

test("a print that fails files nothing, and what doesn't fit is named and comes next", async () => {
  const d = desk();
  for (const n of [1, 2, 3]) await d.say("progress", `${n}`.repeat(100));
  await assert.rejects(d.round({}, () => Promise.reject(new Error("closed"))));
  assert.equal(d.waiting().length, 3);
  assert.match(await d.round({ room: 300 }), /^== [^]*== [^]*\n1 more of the workers' notes: run news\.mjs again\.\n$/);
  assert.match(await d.round(), /3{100}/);
});

test("a long one names the file that holds the rest, and read ones go after a week", async () => {
  const d = desk();
  await d.say("progress", `${"word ".repeat(5000)}the end`);
  const where = /\(the rest is in (.+)\)/.exec(await d.round())[1];
  assert.match(fs.readFileSync(where, "utf8"), /the end$/);
  await d.say("progress", "unread");
  clearNotes(d.folder, Date.now() + 8 * 864e5);
  assert.equal(fs.existsSync(where), false);
  assert.match(await d.round(), /unread/, "one nobody read stays, however old");
});

test("a note of no kind is refused, and words arrive as they were typed", () => {
  const home = tempFolder("note-"),
    script = fileURLToPath(new URL("note.mjs", import.meta.url)),
    run = (args, input) =>
      spawnSync(process.execPath, [script, ...args], {
        input,
        encoding: "utf8",
        env: { ...process.env, HOME: home, PATH: "" },
      });
  for (const args of [
    ["nav", "All done"],
    ["nav", "progress", "two", "parts"],
    ["../x", "progress", "a"],
    ["nav", "progress", " "],
  ])
    assert.equal(run(args).status, 64);
  assert.equal(fs.existsSync(notesIn(home)), false);
  assert.match(run(["nav", "progress", "-"], 'It says "no" to `a` & $b\n').stdout, /^Kept/);
  const [file] = fs.readdirSync(notesIn(home));
  assert.equal(fs.readFileSync(path.join(notesIn(home), file), "utf8"), 'It says "no" to `a` & $b');
});
