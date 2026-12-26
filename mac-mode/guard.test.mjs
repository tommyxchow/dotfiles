// What keeps Mac mode safe when something goes wrong: each of these once left something open, or could have without anyone noticing.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { answers, eventually, nothingLeft, open, Pair, pair, reach, skip } from "./fixture.mjs";
import { checkRepo } from "./mac.mjs";
import { standing } from "./pc.mjs";

const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const talks = (host, port) =>
  new Promise((done) => {
    const socket = net.connect(port, host, () => (done(true), socket.destroy())).on("error", () => done(false));
    socket.setTimeout(2000, () => (done(false), socket.destroy()));
  });
const elsewhere = Object.values(os.networkInterfaces())
  .flat()
  .find(({ family, internal }) => family === "IPv4" && !internal)?.address;

test("a repo anyone can read isn't taken", async (it) => {
  let status = 200;
  it.mock.method(globalThis, "fetch", async () => ({ status }));
  await assert.rejects(checkRepo("me/things"), /Anyone can read/);
  await assert.rejects(checkRepo("git@github.com:me/things.git"), /Anyone can read/);
  status = 403;
  await assert.rejects(checkRepo("me/things"), /didn't say/);
  status = 404;
  await checkRepo("me/things");
});

test("a note can't tell the PC's terminal what to do", () => {
  const why = "\u001b]52;c;ZXZpbA==\u0007it was turned off";
  assert.doesNotMatch(standing({ state: "closed", at: Date.now(), why }).text, /\p{C}/u);
  assert.match(standing({ state: "closed", why }).text, /^Mac mode is off\./);
});

test("its day ends by itself, and the key and the door are no wider than they should be", { skip }, async () => {
  const it = pair();
  const hold = await open(it, it.hold({ open: 4000 }));
  const { until } = hold.said.find(({ state }) => state === "open");
  const line = fs.readFileSync(it.file("mac", "authorized_keys"), "utf8");
  const [, y, mo, d, h, mi] = /expiry-time="(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)Z"/.exec(line);
  assert.equal(Date.UTC(y, mo - 1, d, h, mi), Math.floor(until / 60_000) * 60_000);
  assert.equal(fs.statSync(it.file("mac", "authorized_keys")).mode & 0o077, 0);
  assert.match(fs.readFileSync(it.file("mac", "sshd_config"), "utf8"), /^AllowUsers \S+$/m);
  const door = /ssh:\/\/127\.0\.0\.1:(\d+)/.exec(it.left().join("\n"))[1];
  assert.equal(await talks("127.0.0.1", door), true);
  if (elsewhere) assert.equal(await talks(elsewhere, door), false);
  assert.match((await hold.until(({ state }) => state === "closed")).why, /24 hours/);
  await hold.ended;
  await nothingLeft(it);
});

test("whoever is in is out when it's killed together with the tunnel's watcher", { skip }, async () => {
  const it = pair();
  const hold = await open(it);
  reach(it);
  const inside = spawn("ssh", ["-F", it.file("pc", "ssh_config"), "mac-mode", "echo in; cat"], { env: it.env("pc") });
  const out = new Promise((done) => inside.on("exit", () => done(true)));
  await new Promise((done) => inside.stdout.once("data", done));
  const ps = spawnSync("ps", ["-A", "-o", "pid=,ppid=,command="], { encoding: "utf8" }).stdout.split("\n");
  // Beside the part itself, the shell that waits for it has one child: the watcher.
  const shells = ps
    .filter((line) => line.includes("cloudflared tunnel") && line.includes("/bin/sh"))
    .map((line) => line.trim().split(/\s+/));
  const watcher = shells.find(
    ([, ppid]) => shells.some(([pid]) => pid === ppid) && it.left().some((line) => line.trim().startsWith(ppid)),
  );
  process.kill(+watcher[0], "SIGKILL");
  hold.kill("SIGKILL");
  assert.equal(await Promise.race([out, wait(5000)]), true);
  assert.equal(await answers(it), false);
  assert.equal(it.run("mac", ["off"]).status, 0);
  await nothingLeft(it);
});

test("a disk that's full doesn't keep it from closing", { skip }, async () => {
  const it = pair();
  const hold = await open(it);
  // Nothing can be written there, whoever asks.
  for (const file of ["holding.json", "last.json", "log.txt"]) fs.mkdirSync(it.file("mac", `${file}.new`));
  hold.stdin.write("off\n");
  await hold.until(({ state }) => state === "closed");
  assert.equal(await hold.ended, 0);
  await nothingLeft(it);
});

test("off is heard while its first note is still on its way, and the last note wins", { skip }, async () => {
  const it = pair();
  const slow = path.join(it.dir, "git.slow");
  fs.writeFileSync(slow, "");
  const hold = it.hold();
  assert.ok(await eventually(() => it.left().some((line) => / push /.test(line))));
  const asked = Date.now();
  hold.stdin.write("off\n");
  await hold.until(({ state }) => state === "closed");
  assert.ok(Date.now() - asked < 2000);
  // Pressed again while the first one's last note is on its way, and told to stop at once.
  const closing = () => it.left().some((line) => / push /.test(line) && !line.includes(first));
  const first =
    it
      .left()
      .find((line) => / push /.test(line))
      ?.trim() ?? "none";
  assert.ok(await eventually(closing));
  const short = it.hold();
  short.stdin.write("off\n");
  await short.until(({ state }) => state === "closed");
  await wait(300);
  assert.equal(fs.existsSync(it.file("mac", "authorized_keys")), false);
  assert.equal(
    it.left().some((line) => /cloudflared tunnel/.test(line)),
    false,
  );
  assert.ok(await eventually(() => it.left().some((line) => / push /.test(line))));
  // Once more, with a network that's quick again, so an old note that's still going would land on top of this one.
  fs.rmSync(slow);
  const next = await open(it);
  const { until } = next.said.find(({ state }) => state === "open");
  await wait(4000);
  const note = spawnSync("git", ["--git-dir", it.repo, "show", "refs/mac-mode/open:note.json"], { encoding: "utf8" });
  assert.equal(JSON.parse(note.stdout).until, until);
  next.stdin.write("off\n");
  await next.ended;
  await nothingLeft(it);
});

test("strangers at the door can't keep the PC out", { skip }, async () => {
  const it = pair();
  const hold = await open(it);
  reach(it);
  const first = spawn("ssh", ["-F", it.file("pc", "ssh_config"), "mac-mode", "echo in; cat"], { env: it.env("pc") });
  await new Promise((done) => first.stdout.once("data", done));
  await hold.until(({ connected }) => connected);
  const relay = +fs.readFileSync(path.join(it.dir, "relay"), "utf8");
  const strangers = Array.from({ length: 60 }, () => net.connect(relay, "127.0.0.1").on("error", () => {}));
  await wait(500);
  const ps = spawnSync("ps", ["-A", "-o", "ppid=,command="], { encoding: "utf8" }).stdout.split("\n");
  const doors = ps.filter((line) => Number.parseInt(line) === hold.pid && line.includes("sshd")).length;
  assert.ok(doors > 5 && doors <= 43, `${doors} at once`);
  assert.equal(it.ssh("echo in").stdout, "in\n");
  assert.equal(first.exitCode, null);
  strangers.forEach((each) => each.destroy());
  hold.stdin.write("off\n");
  await hold.ended;
  await nothingLeft(it);
  const log = fs.readFileSync(it.file("mac", "log.txt"), "utf8");
  assert.ok(log.split("turned away").length <= 2, log);
});

test("the PC waits out a network that's gone for a moment, and runs once", { skip }, async () => {
  const it = pair();
  const hold = await open(it);
  const pc = it.connect();
  assert.ok(await eventually(() => /Leave this open/.test(pc.said)), pc.said);
  const machines = () => fs.readFileSync(path.join(it.dir, "machines.json"), "utf8");
  const second = it.run("pc", []);
  assert.match(second.stderr, /already runs on this PC/);
  assert.match(machines(), /"mac"/);
  assert.ok(fs.existsSync(it.file("pc", "ssh_config")));

  fs.renameSync(it.repo, `${it.repo}.gone`);
  const inside = await eventually(() => it.left().find((line) => /ssh .*mac-mode cat/.test(line)));
  process.kill(Number.parseInt(inside), "SIGKILL");
  assert.ok(await eventually(() => /connection ended/.test(pc.said)));
  await wait(500);
  fs.renameSync(`${it.repo}.gone`, it.repo);
  assert.ok(await eventually(() => /Back on the Mac/.test(pc.said)), pc.said);
  assert.match(machines(), /"mac"/);

  // Killed, it leaves its files, and the next one isn't kept out by them.
  pc.kill("SIGKILL");
  await pc.ended;
  hold.stdin.write("off\n");
  await hold.ended;
  assert.equal(it.run("pc", []).status, 3);
  assert.doesNotMatch(machines(), /"mac"/);
});

test("pressed again right after off, it opens", { skip }, async () => {
  const it = pair();
  // As slow as a busy Mac is to list its programs.
  fs.writeFileSync(path.join(it.dir, "ps.slow"), "");
  for (let press = 0; press < 3; press++) {
    const hold = await open(it);
    hold.stdin.write("off\n");
    await hold.until(({ state }) => state === "closed");
  }
  await it.holds.at(-1).ended;
  await nothingLeft(it);
});

test("a PC that was never set up isn't told that something runs", { skip }, () => {
  const it = new Pair();
  const forget = it.run("pc", ["forget"]);
  assert.equal(forget.status, 0, forget.stderr);
});

test("the PC takes away the command it made and nobody else's", { skip }, () => {
  const it = pair();
  const command = path.join(it.dir, ".local", "bin", "mac-mode");
  fs.mkdirSync(path.dirname(command), { recursive: true });
  fs.writeFileSync(command, "someone's own");
  assert.equal(it.run("pc", ["uninstall"], ["y"]).status, 0);
  assert.equal(fs.readFileSync(command, "utf8"), "someone's own");
  assert.equal(fs.existsSync(it.file("pc")), false);
});
