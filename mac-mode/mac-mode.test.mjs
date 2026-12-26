import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import test, { after } from "node:test";
import { eventually, Pair, script } from "./fixture.mjs";
import { expiry, limits, whyClose } from "./mac.mjs";
import { cleanAddress, sshConfig, standing } from "./pc.mjs";
import { address, onGithub } from "./note.mjs";
import { cleanKey, code } from "./shared.mjs";

// The Mac's half never runs on Windows, and there's no sshd there to run it with. The try on GitHub's machines has a real Windows PC.
const skip =
  process.platform === "win32"
    ? "the Mac's half never runs on Windows"
    : !fs.existsSync("/usr/sbin/sshd") && "this computer has no sshd";
const pairs = [];
const pair = () => pairs[pairs.push(new Pair().paired()) - 1];
after(() => pairs.forEach((each) => each.end()));

const port = (it) => +fs.readFileSync(path.join(it.dir, "relay"), "utf8");
/** Whether anything answers as sshd at the tunnel's end. */
const answers = (it) =>
  new Promise((done) => {
    const socket = net.connect(port(it), "127.0.0.1");
    socket.on("data", (data) => (done(/^SSH-/.test(data)), socket.destroy()));
    socket.on("error", () => done(false)).on("close", () => done(false));
  });
const open = async (it, hold = it.hold()) => {
  await hold.until(({ state }) => state === "open");
  return hold;
};
/** Writes the PC's ssh files, which it does itself once it connects. */
function reach(it) {
  const { mac } = it.json("pc", "config.json");
  it.write("pc", "known_hosts", `mac-mode ${mac.hostKey}\n`);
  const text = sshConfig({
    address: "four-made-up-words.trycloudflare.com",
    user: mac.user,
    proxy: path.join(it.bin, "cloudflared"),
  });
  it.write(
    "pc",
    "ssh_config",
    text.replaceAll(/"[^"\n]*\/(key|known_hosts)"/g, (_, name) => `"${it.file("pc", name)}"`),
  );
}
const nothingLeft = async (it) => {
  await eventually(() => it.left().length === 0);
  assert.deepEqual(it.left(), []);
  assert.equal(await answers(it), false);
  assert.equal(fs.existsSync(it.file("mac", "authorized_keys")), false);
};

test("it closes after a day by either clock, after a sleep, and once unplugged or offline for long", () => {
  const now = Date.UTC(2026, 11, 26, 18);
  const at = { wall: now, ran: 0, lastWall: now - 5000, until: now + limits.open, woke: () => true };
  assert.equal(whyClose(at), undefined);
  assert.match(whyClose({ ...at, wall: at.until, lastWall: at.until - 5000 }), /24 hours/);
  // Someone set the clock back.
  assert.match(whyClose({ ...at, ran: limits.open }), /24 hours/);
  assert.match(whyClose({ ...at, lastWall: now - 21_000 }), /fell asleep/);
  // A build that takes all of the Mac's time isn't a sleep.
  assert.equal(whyClose({ ...at, lastWall: now - 21_000, woke: () => false }), undefined);
  assert.match(whyClose({ ...at, lastWall: now - 121_000, woke: () => false }), /fell asleep/);
  assert.equal(whyClose({ ...at, batterySince: now - limits.battery + 1 }), undefined);
  assert.match(whyClose({ ...at, batterySince: now - limits.battery }), /unplugged/);
  assert.equal(whyClose({ ...at, tunnelDownSince: now - limits.tunnelDown + 1 }), undefined);
  assert.match(whyClose({ ...at, tunnelDownSince: now - limits.tunnelDown }), /internet/);
  assert.equal(expiry(now), "202612261800Z");
});

test("nothing but an address of the tunnel's and a key goes from a note into ssh's files", () => {
  assert.equal(cleanAddress("four-made-up-words.trycloudflare.com"), "four-made-up-words.trycloudflare.com");
  for (const bad of [
    "a.trycloudflare.com;id",
    "a.example.com",
    "x\n.trycloudflare.com",
    "-oProxyCommand=id",
    "a.trycloudflare.com\n",
    undefined,
  ])
    assert.equal(cleanAddress(bad), undefined, String(bad));
  const key = `ssh-ed25519 ${"A".repeat(68)}`;
  assert.equal(cleanKey(`${key} me@here`), key);
  for (const bad of [`command="id" ${key}`, `${key}\nssh-ed25519 more`.replace("\n", ","), "ssh-rsa AAAA", undefined])
    assert.equal(cleanKey(bad), undefined, String(bad));
  assert.match(code(key), /^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  assert.equal(address("me/things"), "https://github.com/me/things.git");
  // However it's written, it's asked whether anyone can read it.
  for (const repo of [
    "me/things",
    "git@github.com:me/things.git",
    "ssh://git@github.com:22/me/things",
    "https://www.github.com/me/things/",
  ])
    assert.equal(onGithub(repo), "me/things", repo);
});

test("this computer's ssh takes what's written for it, with the Mac's key pinned", () => {
  const it = new Pair();
  pairs.push(it);
  const text = sshConfig({
    address: "a-b.trycloudflare.com",
    user: "me",
    proxy: "C:\\Program Files (x86)\\cloudflared\\cloudflared.exe",
  });
  it.write("pc", "ssh_config", text);
  const told = spawnSync("ssh", ["-F", it.file("pc", "ssh_config"), "-G", "mac-mode"], { encoding: "utf8" });
  assert.equal(told.status, 0, told.stderr);
  for (const line of [
    "stricthostkeychecking true",
    "hostkeyalias mac-mode",
    "identitiesonly yes",
    "batchmode yes",
    "forwardagent no",
  ])
    assert.ok(
      told.stdout.toLowerCase().includes(`${line}\n`) || told.stdout.toLowerCase().includes(`${line}\r\n`),
      line,
    );
});

test("the PC says plainly how it stands", () => {
  const now = Date.now();
  const note = { state: "open", address: "a-b.trycloudflare.com", until: now + 1000 };
  assert.equal(standing(note, now).open, true);
  assert.match(standing({ ...note, until: now }, now).text, /off.*24 hours/);
  assert.equal(standing({ ...note, address: "evil.example.com" }, now).open, false);
  assert.match(
    standing({ state: "closed", at: now, why: "it was turned off on the Mac" }, now).text,
    /off since .*turned off on the Mac/,
  );
  assert.match(standing(undefined).text, /Mac mode is off/);
});

test("only the PC's key gets in, only while it's on, and off by hand leaves nothing", { skip }, async () => {
  const it = pair();
  const hold = await open(it);
  reach(it);
  assert.equal(it.ssh("echo in").stdout, "in\n");
  await hold.until(({ connected }) => connected);
  assert.match(fs.readFileSync(it.file("mac", "authorized_keys"), "utf8"), /^expiry-time="\d{12}Z" ssh-ed25519 \S+\n$/);

  // Another key, and no key at all, which is asked for no password either.
  const mine = fs.readFileSync(it.file("pc", "key"));
  spawnSync("ssh-keygen", ["-q", "-t", "ed25519", "-N", "", "-f", it.file("pc", "other")]);
  fs.copyFileSync(it.file("pc", "other"), it.file("pc", "key"));
  fs.rmSync(it.file("pc", "key.pub"));
  const other = it.ssh("echo in");
  assert.match(other.stderr, /Permission denied \(publickey\)/);
  assert.equal(other.stdout, "");
  fs.writeFileSync(it.file("pc", "key"), mine);

  // Somebody else at the Mac's address.
  const known = fs.readFileSync(it.file("pc", "known_hosts"), "utf8");
  it.write("pc", "known_hosts", `mac-mode ${fs.readFileSync(it.file("pc", "other.pub"), "utf8")}`);
  assert.match(it.ssh("echo in").stderr, /HOST IDENTIFICATION HAS CHANGED/);
  it.write("pc", "known_hosts", known);

  // A program that runs over the connection ends with it.
  const job = spawn("ssh", ["-F", it.file("pc", "ssh_config"), "mac-mode", `sh -c 'sleep 987; echo ${it.dir}'`], {
    env: it.env("pc"),
    stdio: "ignore",
  });
  await eventually(() => it.left().some((line) => /^\s*\d+ sh -c sleep 987/.test(line)));
  hold.stdin.write("off\n");
  assert.equal(await hold.ended, 0);
  await new Promise((done) => (job.exitCode === null ? job.on("exit", done) : done()));
  await nothingLeft(it);
  assert.match(it.run("pc", ["status"]).stdout, /off since .*turned off on the Mac/);
  // The repo got one ref beside its branches, with no history of when this was on.
  const git = (...args) => spawnSync("git", ["--git-dir", it.repo, ...args], { encoding: "utf8" }).stdout;
  assert.equal(git("for-each-ref", "--format=%(refname)"), "refs/mac-mode/open\n");
  assert.equal(git("rev-list", "--count", "refs/mac-mode/open"), "1\n");
  const log = fs.readFileSync(it.file("mac", "log.txt"), "utf8");
  assert.match(
    log,
    /opened by the button on this Mac for Desk[\s\S]*Desk came in[\s\S]*closed: it was turned off on the Mac/,
  );
});

test("killed at once, it leaves no way in, and the next press asks first", { skip }, async () => {
  const it = pair();
  const hold = await open(it);
  assert.equal(await answers(it), true);
  hold.kill("SIGKILL");
  await hold.ended;
  await eventually(() => it.left().length === 0);
  assert.deepEqual(it.left(), []);
  assert.equal(await answers(it), false);

  const next = it.hold();
  assert.match((await next.until(({ state }) => state === "ask")).text, /last shut down, signed out or crashed/);
  assert.equal(fs.existsSync(it.file("mac", "authorized_keys")), false);
  next.stdin.write("no\n");
  assert.equal(await next.ended, 0);
  assert.equal(
    next.said.some(({ state }) => state === "open"),
    false,
  );
});

for (const [part, pattern, why] of [
  ["the tunnel", /cloudflared tunnel/, /the tunnel stopped/],
  ["what keeps it awake", /^\s*\d+ sleep 600|caffeinate/, /keeps it awake stopped/],
])
  test(`with ${part} killed, everything closes`, { skip }, async () => {
    const it = pair();
    const hold = await open(it);
    const pid =
      part === "the tunnel"
        ? it.left().find((line) => pattern.test(line) && !line.includes("/bin/sh"))
        : caffeinated(hold.pid);
    process.kill(typeof pid === "number" ? pid : Number.parseInt(pid), "SIGKILL");
    assert.match((await hold.until(({ state }) => state === "closed")).why, why);
    await hold.ended;
    await nothingLeft(it);
  });
/** The stand-in for caffeinate, which has only its number in its command. */
function caffeinated(hold) {
  const all = spawnSync("ps", ["-A", "-o", "pid=,ppid=,command="], { encoding: "utf8" })
    .stdout.split("\n")
    .map((line) => line.trim().split(/\s+/));
  const mine = all.filter(([, ppid]) => +ppid === hold).map(([pid]) => pid);
  return +all.find(([, ppid, ...command]) => mine.includes(ppid) && command.join(" ") === "sleep 600")[0];
}

test("without its button it closes, and so it does when the Mac shuts down", { skip }, async () => {
  const it = pair();
  const hold = await open(it);
  hold.stdin.end();
  assert.match((await hold.until(({ state }) => state === "closed")).why, /button ended/);
  await hold.ended;
  await nothingLeft(it);

  const next = it.hold();
  await next.until(({ state }) => state === "ask");
  next.stdin.write("yes\n");
  await open(it, next);
  next.stdin.write("leaving\n");
  assert.match((await next.until(({ state }) => state === "closed")).why, /shut down/);
  await next.ended;
  await nothingLeft(it);
  assert.equal(it.json("mac", "last.json").ask, true);
});

test(
  "after a sleep it closes and says so to the PC, and when unplugged or offline for long too",
  { skip },
  async () => {
    const it = pair();
    const sleeper = await open(it, it.hold({ slept: 3000 }));
    // Stopped, its clock stands still as it does while a Mac sleeps.
    sleeper.kill("SIGSTOP");
    await new Promise((done) => setTimeout(done, 3500));
    sleeper.kill("SIGCONT");
    assert.match((await sleeper.until(({ state }) => state === "closed")).why, /fell asleep/);
    await sleeper.ended;
    await nothingLeft(it);
    assert.match(it.run("pc", ["status"]).stdout, /off since .*fell asleep/);

    // The lid was shut before it had finished opening.
    fs.writeFileSync(path.join(it.dir, "relay.slow"), "");
    const early = it.hold({ slept: 1500 });
    await early.until(({ state }) => state === "opening");
    await eventually(() => it.left().some((line) => /cloudflared tunnel/.test(line)));
    early.kill("SIGSTOP");
    await new Promise((done) => setTimeout(done, 2000));
    early.kill("SIGCONT");
    assert.match((await early.until(({ state }) => state === "closed")).why, /fell asleep/);
    await early.ended;
    await nothingLeft(it);
    fs.rmSync(path.join(it.dir, "relay.slow"));

    fs.writeFileSync(path.join(it.dir, "power"), "Battery");
    const unplugged = await open(it, it.hold({ battery: 1500 }));
    await unplugged.until(({ batteryUntil }) => batteryUntil);
    assert.match((await unplugged.until(({ state }) => state === "closed")).why, /unplugged/);
    await unplugged.ended;
    fs.rmSync(path.join(it.dir, "power"));

    fs.writeFileSync(path.join(it.dir, "relay.down"), "");
    const offline = await open(it, it.hold({ tunnelDown: 1000 }));
    assert.match((await offline.until(({ state }) => state === "closed")).why, /internet/);
    await offline.ended;
    await nothingLeft(it);
  },
);

test(
  "the PC adds the Mac to Herdr and shows its simulator, and takes both back once the Mac is off",
  { skip },
  async () => {
    const it = pair();
    it.viewer();
    const off = it.run("pc", []);
    assert.equal(off.status, 3);
    assert.match(off.stderr, /Mac mode is off/);

    const hold = await open(it);
    const pc = spawn(process.execPath, [script], { env: it.env("pc"), stdio: ["pipe", "pipe", "pipe"] });
    let said = "";
    for (const out of [pc.stdout, pc.stderr]) out.on("data", (text) => (said += text));
    const ended = new Promise((done) => pc.on("exit", done));
    const page = await eventually(() => /simulator is at (\S+)/.exec(said)?.[1]);
    assert.equal(await (await fetch(page)).text(), "an iPhone", said);
    assert.notEqual(await (await fetch(new URL("/", page))).text(), "an iPhone");
    const machines = () => JSON.parse(fs.readFileSync(path.join(it.dir, "machines.json"), "utf8"));
    assert.deepEqual(
      machines().map(({ name }) => name),
      ["mac"],
    );

    hold.stdin.write("off\n");
    assert.equal(await ended, 3, said);
    assert.match(said, /Mac mode is off since .*turned off on the Mac/);
    assert.deepEqual(machines(), []);
    assert.deepEqual(fs.readdirSync(it.file("pc")).sort(), ["config.json", "key", "key.pub", "note.git"]);
    await hold.ended;
    await nothingLeft(it);
    await assert.rejects(fetch(page));
  },
);

test("only one at a time, only from the Mac itself, and the first time it says what it opens", { skip }, async () => {
  const it = pair();
  it.write("mac", "config.json", { ...it.json("mac", "config.json"), seen: false });
  const hold = it.hold();
  assert.match(
    (await hold.until(({ state }) => state === "ask")).text,
    /everything your account on this Mac can.*\n\n.*24 hours/,
  );
  hold.stdin.write("yes\n");
  await open(it, hold);
  assert.match(it.run("mac", ["hold"]).stderr, /already on/);
  assert.equal(await answers(it), true);
  const inside = spawnSync(process.execPath, [script, "hold"], {
    env: { ...it.env("mac"), SSH_CONNECTION: "x" },
    encoding: "utf8",
  });
  assert.match(inside.stderr, /Only someone at this Mac/);
  // Beside this program, which has to see the button's child end.
  const off = spawn(process.execPath, [script, "off"], { env: it.env("mac") });
  assert.equal(await new Promise((done) => off.on("exit", done)), 0);
  await hold.ended;
  await nothingLeft(it);
});

test("setup changes nothing on the Mac when the codes differ, and the PC's puts its key up", { skip }, () => {
  const it = new Pair();
  pairs.push(it);
  const early = it.run("mac", ["setup"], [it.repo]);
  assert.match(early.stderr, /PC hasn't left its key/);
  const pc = it.run("pc", ["setup"], [it.repo, "y", "n"]);
  assert.equal(pc.status, 0, pc.stderr);
  const shown = /This PC's code is {2}(\S+)/.exec(pc.stdout)[1];
  const mac = it.run("mac", ["setup"], ["", "n"]);
  assert.ok(mac.stdout.includes(shown));
  assert.match(mac.stderr, /isn't your PC's/);
  assert.deepEqual(it.json("mac", "config.json"), { repo: it.repo });
  assert.match(it.run("mac", ["hold"]).stderr, /isn't set up/);
});
