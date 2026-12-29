import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { host } from "../test/fake-host.mjs";
import { tempFolder } from "../test/temp-folder.mjs";
import { runIt } from "../mods/tc-side/on-pc.mjs";

const load = () => import(`./where.js?${Math.random()}`);
const ok = (stdout = "") => ({ code: 0, stdout, stderr: "" });
// Herdr with `wsl` as "This computer", or without one. `there` answers a program run where the sessions are, and `pc` one in Windows.
function start(wsl, there, pc = () => assert.fail("nothing here runs in Windows")) {
  const appHome = tempFolder("tc-where-").replaceAll("\\", "/"),
    ran = [];
  host.reset({
    appHome,
    settings: { wsl },
    exec: async (command, args, options) => {
      ran.push([command, args, options?.on]);
      return there(command, args, options);
    },
    // What on-pc.jscript does with the request it's given.
    run: async (_starter, args) => {
      const file = args.at(-1).replaceAll("\\", "/"), // This runs on Linux too.
        request = JSON.parse(readFileSync(file, "utf8"));
      ran.push(["pc", request.command, request.args]);
      writeFileSync(`${file}.out`, JSON.stringify(await pc(request)));
      return ok();
    },
  });
  return { appHome, ran };
}

test("a folder check that never finishes gives the next minute a fresh chance", async () => {
  host.reset({});
  const { checkFolder } = await load(),
    waits = [],
    cx = {
      timer: { every: (_ms, fn) => fn, after: (ms, fn) => waits.push({ ms, fn }) },
      spawn: (fn) => fn(cx),
    };
  let reads = 0;
  const tick = checkFolder(cx, () => {
    if (++reads === 1) return new Promise(() => {});
  });
  tick(cx);
  tick(cx);
  assert.equal(reads, 1, "no overlap while a week's log can still be loading");
  for (const { ms, fn } of waits) {
    assert.ok(ms >= 60_000);
    fn(cx);
  }
  await new Promise(setImmediate);
  await tick(cx);
  assert.equal(reads, 2);
});

test("with no Linux as this computer, everything runs as it did", async () => {
  const { appHome, ran } = start(undefined, () => ok("said"));
  const { helper, helperOnPc, onPc, seenOnPc, readdir, readFile } = await load();
  assert.equal((await helper("tc-side/reviews.mjs")).stdout, "said");
  await helperOnPc("tc-side/machine.mjs", ["now"]);
  await onPc("reg", ["query"]);
  assert.deepEqual(ran, [
    ["node", [`${appHome}/mods/tc-side/reviews.mjs`], undefined],
    ["node", [`${appHome}/mods/tc-side/machine.mjs`, "now"], undefined],
    ["reg", ["query"], undefined],
  ]);
  assert.equal(seenOnPc("/tmp/a.png"), "/tmp/a.png");
  writeFileSync(`${appHome}/a`, "words");
  assert.deepEqual([await readdir(appHome), `${await readFile(`${appHome}/a`)}`], [["a"], "words"]);
});

test("in a Linux a helper runs from where it was sent, and one that couldn't be sent is tried again", async () => {
  let sends = 0;
  const { appHome, ran } = start(
    "Tux",
    () => ok("done"),
    async () =>
      sends++ ? { code: 0, stdout: "/home/me/panels/v1\n", stderr: "" } : { code: 1, stdout: "", stderr: "no node" },
  );
  const { helper } = await load();
  await assert.rejects(helper("tc-side/finish.mjs", []), /on Tux: no node/);
  await helper("tc-side/finish.mjs", ["look"]);
  await helper("tc-files/check-file.mjs", ["/home/me/a.js"]);
  assert.deepEqual(ran.slice(1), [
    ["pc", "node", [`${appHome}/mods/tc-side/carry.mjs`, "--wsl", "Tux"]],
    ["node", ["/home/me/panels/v1/tc-side/finish.mjs", "look"], undefined],
    ["node", ["/home/me/panels/v1/tc-files/check-file.mjs", "/home/me/a.js"], undefined],
  ]);
});

test("a session on another machine is asked about there, from Windows too", async () => {
  const { appHome, ran } = start(undefined, (_command, args) =>
    ok(/carry/.test(args[0]) ? "/home/me/panels/v1\n" : "done"),
  );
  const { helper, machineOf, onIts } = await load();
  await helper("tc-side/badge.mjs", ["/home/me/repo"], { on: "linux" });
  assert.deepEqual(ran, [
    ["node", [`${appHome}/mods/tc-side/carry.mjs`, "linux"], undefined],
    ["node", ["/home/me/panels/v1/tc-side/badge.mjs", "/home/me/repo"], "linux"],
  ]);
  assert.deepEqual(
    [machineOf("linux/t3"), onIts("linux/t3"), machineOf("t3"), onIts("t3")],
    ["linux", "t3", undefined, "t3"],
  );
});

test("a program for the PC gives back its words and code, says why it couldn't start, and leaves no file", async () => {
  const { appHome } = start("Tux", () => assert.fail("it isn't for Linux"), runIt);
  const { onPc } = await load();
  const said = await onPc("node", [
    "-e",
    "console.log(process.argv[1], process.env.HERDR_APP_HOME); console.error('héllo'); process.exit(3)",
    'two "words"',
  ]);
  assert.deepEqual(said, { code: 3, stdout: `two "words" ${appHome}\n`, stderr: "héllo\n" });
  await assert.rejects(onPc("no-such-program", []), /ENOENT/);
  await assert.rejects(
    onPc("node", ["-e", "setTimeout(() => {}, 60_000)"], { timeout: 300 }),
    /took longer than 0.3 s/,
  );
  for (let tries = 0; readdirSync(`${appHome}/on-pc`).length && tries < 200; tries++)
    await new Promise((done) => setTimeout(done, 25));
  assert.deepEqual(readdirSync(`${appHome}/on-pc`), []);
});

test("a Linux's own folders and files are read by a program in it, and one that isn't there says so", async () => {
  const { ran } = start("Tux", (command, args) =>
    args.at(-1) === "/home/me/gone"
      ? { code: 1, stdout: "", stderr: `${command}: /home/me/gone: No such file or directory\n` }
      : ok(command === "base64" ? Buffer.from([0, 200, 10]).toString("base64") : "a b\0c\nd\0"),
  );
  const { readdir, readFile, seenOnPc } = await load();
  assert.deepEqual(await readdir("/home/me/docs"), ["a b", "c\nd"]);
  assert.deepEqual([...(await readFile("/home/me/a.png"))], [0, 200, 10]);
  await assert.rejects(readFile("/home/me/gone"), { code: "ENOENT" });
  assert.equal(ran.length, 3);
  assert.equal(seenOnPc("/home/me/a b.png"), "//wsl.localhost/Tux/home/me/a b.png");
  assert.equal(seenOnPc("C:/a.png"), "C:/a.png");
  assert.equal(seenOnPc("//host/share"), "//host/share");
});

test("a panel that sent the scripts before the newest one was installed sends them again", async () => {
  let sends = 0;
  start(
    "Tux",
    (_command, [script]) =>
      script === "/panels/v2/tc-side/new.mjs"
        ? ok("done")
        : { code: 1, stdout: "", stderr: `Error: Cannot find module '${script}'\n` },
    async () => ok(`/panels/v${Math.min(++sends, 2)}\n`),
  );
  const { helper } = await load();
  assert.equal((await helper("tc-side/new.mjs")).stdout, "done");
  assert.equal((await helper("tc-side/none.mjs")).code, 1, "one that's nowhere fails, and isn't tried on and on");
  assert.equal(sends, 3);
});

test("scripts sent a while ago are sent again, so a changed one is there and none is deleted for not being used", async (t) => {
  let sends = 0;
  t.mock.timers.enable({ apis: ["Date"], now: 1e12 });
  start(
    "Tux",
    () => ok("done"),
    async () => (sends++, ok("/home/me/panels/v1\n")),
  );
  const { helper } = await load();
  await helper("tc-side/finish.mjs");
  await helper("tc-side/finish.mjs");
  assert.equal(sends, 1);
  t.mock.timers.setTime(1e12 + 11 * 60_000);
  await helper("tc-side/finish.mjs");
  assert.equal(sends, 2);
});

// The scripts are sent first, by way of files, which takes as long as the PC is busy.
const until = async (holds) => {
  for (const end = Date.now() + 7000; !holds(); await new Promise((done) => setTimeout(done, 5)))
    assert.ok(Date.now() < end, `it never came to ${holds}`);
};
const soon = () => new Promise((done) => setTimeout(done, 50));

test("a folder in a Linux is watched there, each time on from where the same watch left off", async () => {
  const ends = [],
    { ran } = start(
      "Tux",
      (command) =>
        command === "pkill"
          ? ok()
          : new Promise((done) => ends.push((at, paths) => done(ok(JSON.stringify({ at, paths }))))),
      async () => (await new Promise((done) => setTimeout(done, 20)), ok("/panels\n")),
    ),
    asked = () => ran.filter(([command]) => command === "node").map(([, args]) => args.slice(1, 3));
  const { watchFolder } = await load(),
    mine = {};
  const first = watchFolder("/home/me/docs", mine);
  await until(() => ends.length === 1);
  const [folder, back] = asked()[0];
  assert.equal(folder, "/home/me/docs");
  assert.ok(Number(back) <= -20, `it looks back to when it was asked for, and it has ${back}`);
  ends[0](7, []); // Nothing for a while: it goes on by itself.
  await until(() => ends.length === 2);
  ends[1](9, ["/home/me/docs/a.md"]);
  assert.deepEqual(await first, ["/home/me/docs/a.md"]);
  watchFolder("/home/me/docs", {}).catch(() => {}); // Another watch of it knows nothing of this one's.
  await until(() => ends.length === 3);
  const last = watchFolder("/home/me/docs", mine);
  await until(() => ends.length === 4);
  assert.deepEqual([asked()[1][1], asked()[3][1]], ["7", "9"]);
  assert.ok(Number(asked()[2][1]) < 0);
  last.cancel();
  await assert.rejects(last, /stopped/);
  ends[3](11, []);
  await soon();
  assert.equal(ends.length, 4, "nobody waits any more, so it isn't started again");
});

test("a watch that's stopped ends its program in the Linux, and no other", async () => {
  const { ran } = start(
      "Tux",
      (command) => (command === "pkill" ? ok() : new Promise(() => {})),
      async () => ok("/panels\n"),
    ),
    names = () => ran.filter(([command]) => command === "node").map(([, args]) => args.at(-1));
  const { watchFolder } = await load(),
    one = watchFolder("/home/me/docs");
  await until(() => names().length === 1);
  watchFolder("/home/me/docs").catch(() => {});
  await until(() => names().length === 2);
  one.cancel();
  await assert.rejects(one, /stopped/);
  assert.notEqual(names()[0], names()[1]);
  assert.deepEqual(
    ran.filter(([command]) => command === "pkill"),
    [["pkill", ["-f", names()[0]], undefined]],
  );
});

// Herdr keeps this file's memory over a panel's reload, and drops what the panel waited for, which then never ends.
test("what a panel waited for when it was reloaded holds up nothing after", async () => {
  let sends = 0;
  start(
    "Tux",
    () => ok('{"at":1,"paths":["a"]}'),
    () => (sends++ > 1 ? ok("/panels\n") : new Promise(() => {})),
  );
  const { helper, watchFolder } = await load();
  helper("tc-side/one.mjs");
  watchFolder("/home/me/docs");
  await until(() => sends === 2);
  assert.equal((await helper("tc-side/one.mjs")).code, 0);
  assert.deepEqual(await watchFolder("/home/me/docs"), ["a"]);
});

test("a folder that can't be watched says so, and one of Windows' own is Herdr's to watch", async () => {
  start(
    "Tux",
    () => ({ code: 1, stdout: "", stderr: "ENOENT: no such folder" }),
    async () => ok("/panels\n"),
  );
  const { watchFolder } = await load();
  await assert.rejects(watchFolder("/home/me/gone"), /no such folder/);
  host.state.watchFolder = async (dir) => [dir];
  assert.deepEqual(await watchFolder("C:/a"), ["C:/a"]);
});

test("a private window's own marks go along, so a script there knows it from the person's", async (t) => {
  t.after(() => delete globalThis.__trySafe);
  globalThis.__trySafe = { keeps: () => null, env: { HC_SESSION: "try-1-2" } };
  start("Tux", () => assert.fail("it isn't for Linux"), runIt);
  const { onPc } = await load();
  assert.equal((await onPc("node", ["-p", "process.env.HC_SESSION"])).stdout, "try-1-2\n");
});

test("the picture a session in a Linux saved for its card is found", async () => {
  const card = { at: 5, small: [10, 5], big: [20, 10] };
  start("Tux", (command, args) => {
    assert.deepEqual([command, args.at(-1)], ["cat", "/home/me/w/card/card.json"]);
    return ok(JSON.stringify(card));
  });
  const { savedIn } = await import("./spot.js");
  assert.deepEqual(await savedIn("/home/me/w"), { ...card, folder: "/home/me/w" });
});

// Herdr gives plain bytes, and Node a Buffer, whose toString reads them.
test("a file's words come out the same wherever it is", async () => {
  const { appHome } = start(undefined, () => assert.fail("nothing runs for a file here"));
  writeFileSync(`${appHome}/card.json`, '{"at":5}');
  const { readFile } = await load();
  assert.equal(await readFile(`${appHome}/card.json`, "utf8"), '{"at":5}');
  start("Tux", () => ok('{"at":6}'));
  assert.equal(await readFile("/home/me/card.json", "utf8"), '{"at":6}');
});
