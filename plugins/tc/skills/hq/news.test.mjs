// That a close is never filed unread, and what the other lines say.
// Run: node --test plugins/tc/skills/hq/news.test.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { tempFolder } from "../../../../herdr-app/test/temp-folder.mjs";
import { releaseLock, takeLock } from "../../../../herdr-app/mods/tc-side/owner-lock.mjs";
import { fileRead, mainSays, readCloses, readWaits, waitSaid, whoRests } from "./news.mjs";

const NOW = 1_798_000_000_000,
  ID = "0a1b2c3d-0000-4000-8000-0123456789ab";

function closes(files) {
  const folder = tempFolder("news-");
  let at = NOW / 1000 - 500;
  const save = (name, text) => {
    fs.mkdirSync(path.dirname(path.join(folder, name)), { recursive: true });
    fs.writeFileSync(path.join(folder, name), text);
    fs.utimesSync(path.join(folder, name), ++at, at);
  };
  for (const [name, text] of Object.entries(files)) save(name, text);
  const printed = [];
  return {
    folder,
    save,
    printed,
    print: async (text) => void printed.push(text),
    said: () => printed.join(""),
    // What nobody has read yet, by its words, whatever its file is called.
    unread: () =>
      fs
        .readdirSync(folder)
        .filter((one) => one.endsWith(".md"))
        .map((one) => fs.readFileSync(path.join(folder, one), "utf8")),
    seen: (name) => fs.readFileSync(path.join(folder, "seen", name), "utf8"),
    seenNames: () => fs.readdirSync(path.join(folder, "seen")),
  };
}

test("each close is printed whole, oldest first, and then it's filed", async () => {
  const c = closes({
    "nav.md": "Nav is live.\n\nChecks: ran.",
    "search.md": "Search finds ünïcode.",
    "seen/nav.md": "older",
  });
  await readCloses(c.folder, c.print, NOW);
  assert.equal(c.said(), "== nav\nNav is live.\n\nChecks: ran.\n\n== search\nSearch finds ünïcode.\n\n");
  assert.deepEqual(c.unread(), []);
  assert.equal(c.seen("nav.md"), "Nav is live.\n\nChecks: ran.");
});

test("one that couldn't be printed stays unread, and the next run has it", async () => {
  const c = closes({ "nav.md": "Nav is live." });
  await assert.rejects(
    readCloses(c.folder, async () => Promise.reject(new Error("EPIPE")), NOW),
    /EPIPE/,
  );
  assert.deepEqual(c.unread(), ["Nav is live."]);
  await readCloses(c.folder, c.print, NOW + 60_000);
  assert.match(c.said(), /== nav\nNav is live\./);
  assert.deepEqual(c.unread(), []);
});

test("what a worker saves while its close is printed is still unread after, and neither goes over the other", async () => {
  const c = closes({ "nav.md": "First." });
  await readCloses(c.folder, async (text) => (c.print(text), c.save("nav.md", "CI failed.")), NOW);
  assert.deepEqual(c.unread(), ["CI failed."]);
  await readCloses(c.folder, c.print, NOW + 1000);
  assert.deepEqual(c.unread(), []);
  assert.deepEqual(c.seenNames().map(c.seen).sort(), ["CI failed.", "First."]);
});

test("closes past what one command shows wait for the next run", async () => {
  const long = (letter) => letter.repeat(14_000),
    c = closes({ "a.md": long("a"), "b.md": long("b"), "c.md": "short" });
  await readCloses(c.folder, c.print, NOW);
  assert.match(c.said(), /aaa\n\n== c\nshort\n\n1 more close waits: run news\.mjs again\./);
  assert.deepEqual(c.unread(), [long("b")]);
  await readCloses(c.folder, c.print, NOW);
  assert.deepEqual(c.unread(), []);
});

test("one too long for any command is filed only once all of it was read", async () => {
  const c = closes({ "big.md": "x".repeat(40_000) });
  await readCloses(c.folder, c.print, NOW);
  assert.match(c.said(), /big\.md, then run: news\.mjs read big 40000/);
  c.save("big.md", `${"x".repeat(40_000)}\n\n## After that\n\nCI failed.`);
  assert.match(fileRead(c.folder, "big", 40_000, NOW), /read it again/);
  assert.equal(c.unread().length, 1);
  c.save("other.md", "y".repeat(30_000));
  assert.equal(fileRead(c.folder, "other", 30_000, NOW), null);
  assert.equal(c.seen("other.md").length, 30_000);
  assert.match(fileRead(c.folder, "../other", 1, NOW), /isn't a close's name/);
});

test("a worker's note while it still works stays, and so does a reply that's being joined", async () => {
  const c = closes({
    "busy.md": "Turn waits on background work, with no close. It said:\n\nTests run. Which color?",
    [`nav-pending-${NOW - 2000}-${ID}.md`]: "Joining.",
    [`old-pending-${NOW - 20_000}-${ID}.md`]: "Left by a stop.",
  });
  await readCloses(c.folder, c.print, NOW);
  assert.match(c.said(), /busy still works, so its note stays\. It ends: .*Which color\?/);
  assert.match(c.said(), /== old\nLeft by a stop\./);
  assert.equal(c.unread().length, 2);
  assert.equal(c.seen(`old-pending-${NOW - 20_000}-${ID}.md`), "Left by a stop.");
});

test("a slow writer keeps its pending reply until the lock goes", async () => {
  const pending = `nav-pending-${NOW - 20_000}-${ID}.md`;
  const c = closes({ [pending]: "Still joining." });
  const lock = path.join(c.folder, ".nav.lock");
  const owner = takeLock(lock);
  await readCloses(c.folder, c.print, NOW);
  assert.equal(c.said(), "");
  assert.deepEqual(c.unread(), ["Still joining."]);
  releaseLock(lock, owner);
  await readCloses(c.folder, c.print, NOW);
  assert.equal(c.seen(pending), "Still joining.");
});

test("a wait's JSON becomes who and how, and its other lines stay", () => {
  const news = {
    reason: "children",
    children: [
      { terminal: "t7", status: "done" },
      { terminal: "t8", status: null, reason: "exit" },
    ],
  };
  assert.equal(
    waitSaid(
      `${JSON.stringify(news)}\nreason: answered\n  7a: Keep it?\n{"children":[{"terminal":"t7","status":"done"}],"reason":"timeout"}\n`,
      (at) => (at === "t7" ? "nav (t7)" : at),
    ),
    "nav (t7): done\nt8: exit\nreason: answered\n  7a: Keep it?\nreason: timeout",
  );
});

test("only HQ's own live agents count", () => {
  const one = (address, more) => ({
    address,
    name: address,
    parent: "t1",
    agent: "claude-code",
    state: "live",
    status: "working",
    ...more,
  });
  assert.equal(
    whoRests(
      [
        one("a"),
        one("b", { status: "idle" }),
        one("c", { status: null }),
        one("d", { parent: "t9" }),
        one("e", { agent: "node" }),
        one("f", { state: "exited" }),
      ],
      "t1",
    ),
    "1 working. Not working: b (b) idle, c (c) starting.",
  );
});

test("main's check is never called green for another commit's run", () => {
  const sha = (letter) => letter.repeat(40),
    run = (letter, conclusion, status = "completed") => ({ headSha: sha(letter), conclusion, status, databaseId: 5 });
  assert.match(
    mainSays({ tip: sha("a"), runs: [run("a", "success")], installed: sha("a") }),
    /its check is green\. It's installed\.$/,
  );
  assert.match(
    mainSays({
      tip: sha("a"),
      runs: [run("a", "", "in_progress"), run("c", "cancelled"), run("b", "failure")],
      installed: sha("b"),
      behind: "2",
    }),
    /its check runs, and the last one that ended was bbbbbbbbb, RED \(run 5\)\. Installed: bbbbbbbbb, 2 behind\.$/,
  );
  assert.match(
    mainSays({ tip: sha("a"), runs: [run("b", "success")] }),
    /hasn't started, and the last one that ended was bbbbbbbbb, green/,
  );
  assert.match(mainSays({ tip: sha("a"), runs: null }), /GitHub didn't answer/);
});

test("what the waits said takes its room from the closes, and what doesn't fit stays for the next run", async () => {
  const c = closes({ "nav.md": "n".repeat(19_000), "wait-said-10-7": "second\n", "wait-said-9-8": "first\n" }),
    wait = (name, text) => fs.writeFileSync(path.join(c.folder, name), text),
    waits = () =>
      fs
        .readdirSync(c.folder)
        .filter((one) => one.startsWith("wait-said"))
        .sort();
  wait("wait-said-11-7", "w".repeat(15_000));
  wait("wait-said-12-7", "v".repeat(15_000));
  const room = await readWaits(c.folder, c.print);
  assert.match(c.said(), /^first\n\nsecond\n\nw+\n\n1 more of the ended waits/);
  assert.deepEqual(waits(), ["wait-said-12-7"]);
  await readCloses(c.folder, c.print, NOW, room);
  assert.ok(c.said().length < 28_000);
  assert.equal(c.unread().length, 1);
  await assert.rejects(readWaits(c.folder, async () => Promise.reject(new Error("EPIPE"))));
  assert.deepEqual(waits(), ["wait-said-12-7"]);
});

test("one read while the hook saves another keeps a name of its own", async () => {
  const c = closes({ "nav.md": "First." });
  fs.mkdirSync(path.join(c.folder, ".nav.lock"));
  await readCloses(c.folder, c.print, NOW);
  fs.rmdirSync(path.join(c.folder, ".nav.lock"));
  c.save("nav.md", "Second.");
  await readCloses(c.folder, c.print, NOW + 1);
  assert.deepEqual(c.seenNames().map(c.seen).sort(), ["First.", "Second."]);
});
