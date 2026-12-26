// The Mac's half. `hold` is the mode itself: one program that keeps the Mac awake, is the only way in, and closes everything when
// it ends. The button (button.swift) starts it and holds its stdin, so it also ends when the button does.
//
// What makes a crash safe is that the way in is this program's own socket on 127.0.0.1. Each connection gets an sshd of its own
// (`sshd -i`), and every byte of it goes through here. Killed at any moment, there's nothing left to connect to, and whoever was in
// is out. The parts it starts watch a pipe from it and end when that closes, and what's left even so is swept away the next time.
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { performance } from "node:perf_hooks";
import readline from "node:readline";
import { fileURLToPath } from "node:url";
import { drop, get, isPublic, put } from "./note.mjs";
import {
  ask,
  at,
  cleanKey,
  code,
  find,
  home,
  makeHome,
  need,
  readJson,
  remove,
  run,
  save,
  saveJson,
  time,
  Told,
  tryRun,
  yes,
} from "./shared.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const SECOND = 1000,
  MINUTE = 60 * SECOND;
export const limits = {
  open: 24 * 60 * MINUTE,
  battery: 8 * MINUTE,
  // The tunnel finds its own way back after a short loss, with the same address.
  tunnelDown: 8 * MINUTE,
  // Past this it may have slept, and macOS says whether it did. Past the second it did, whatever macOS says.
  late: 20 * SECOND,
  slept: 2 * MINUTE,
  tick: 5 * SECOND,
  look: 30 * SECOND,
};
// The tests can't wait a day, or eight minutes.
Object.assign(limits, JSON.parse(process.env.MAC_MODE_LIMITS || "{}"));
// Someone with the address and no key can still knock. Past this many at once, the one who's been at it longest makes room.
const MOST_KNOCKING = 40;

/**
 * Why it has to close now, or undefined. `wall` is the time of day and `ran` a clock that nobody can set back, so neither one
 * alone keeps it open past the day.
 */
export function whyClose({ wall, ran, lastWall, until, batterySince, tunnelDownSince, woke }) {
  if (wall - lastWall > limits.slept || (wall - lastWall > limits.late && woke(lastWall)))
    return `this Mac fell asleep at about ${time(lastWall, wall)}`;
  if (wall >= until || ran >= limits.open) return "its 24 hours were over";
  if (batterySince && wall - batterySince >= limits.battery)
    return `it was unplugged for ${limits.battery / MINUTE} minutes`;
  if (tunnelDownSince && wall - tunnelDownSince >= limits.tunnelDown)
    return "its connection to the internet stayed down";
  return undefined;
}

/** sshd's own words for a time after which it takes the key no more. */
export const expiry = (ms) => `${new Date(ms).toISOString().replace(/[-:T]/g, "").slice(0, 12)}Z`;

/** Everything sshd is told. It never listens by itself, and takes one key for one account. */
export function sshdConfig({ user, PATH }) {
  return `HostKey "${at("host_key")}"
AuthorizedKeysFile "${at("authorized_keys")}"
AllowUsers ${user}
AuthenticationMethods publickey
PasswordAuthentication no
KbdInteractiveAuthentication no
UsePAM no
MaxAuthTries 2
LoginGraceTime 20
AllowTcpForwarding local
AllowAgentForwarding no
AllowStreamLocalForwarding no
X11Forwarding no
PermitTunnel no
PermitUserRC no
ClientAliveInterval 30
ClientAliveCountMax 4
PidFile none
Subsystem sftp internal-sftp
SetEnv "PATH=${PATH.replaceAll('"', "")}"
`;
}

// Runs a part beside a watcher that reads its stdin, which is a pipe from here. When this program is gone the pipe closes and the
// watcher ends the part. A Mac has nothing of its own that ends a program with the one that started it.
const HOLDER = `exec 3<&0
"$@" </dev/null 3<&- &
part=$!
{ cat <&3 >/dev/null; kill $part; sleep 2; kill -9 $part; } 2>/dev/null &
exec 3<&-
wait $part`;
const parts = new Set();
/** Starts a part in a group of its own, and calls `gone` when it ends by itself. */
function start(file, args, gone, heard = () => {}) {
  const child = spawn("/bin/sh", ["-c", HOLDER, "mac-mode", file, ...args], {
    detached: true,
    stdio: ["pipe", "pipe", "pipe"],
  });
  parts.add(child);
  child.stdin.on("error", () => {});
  for (const out of [child.stdout, child.stderr]) readline.createInterface({ input: out }).on("line", heard);
  child.on("error", gone).on("exit", () => {
    // Its watcher may still be there, and the part, if only the shell between them was killed.
    endGroup(child.pid);
    if (parts.delete(child)) gone();
  });
  return child;
}
function endGroup(pid) {
  try {
    process.kill(-pid, "SIGKILL");
  } catch {}
}
function endParts() {
  for (const child of parts) endGroup(child.pid);
  parts.clear();
}

const processes = () =>
  (tryRun("ps", ["-A", "-o", "pid=,ppid=,uid=,command="], { maxBuffer: 1 << 26 }).stdout || "")
    .split("\n")
    .map((line) => /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(.*)$/.exec(line))
    .filter(Boolean)
    .map(([, pid, ppid, uid, command]) => ({ pid: +pid, ppid: +ppid, uid: +uid, command }));
/** Ends these programs and what they started. An agent that runs in Herdr there isn't among them, since Herdr's core stands by itself. */
function endTree(roots) {
  if (!roots.length) return;
  const all = processes();
  const doomed = new Set(roots);
  for (let before = -1; before !== doomed.size;) {
    before = doomed.size;
    for (const { pid, ppid } of all) if (doomed.has(ppid)) doomed.add(pid);
  }
  for (const pid of doomed) {
    try {
      process.kill(pid, "SIGKILL");
    } catch {}
  }
}
/** What an earlier one left, known by the files only its parts are started with. */
function sweep() {
  const ours = [at("cloudflared.yml"), at("sshd_config"), at("sim", "node_modules")];
  for (const { pid, uid, command } of processes()) {
    if (uid !== process.getuid() || pid === process.pid || !ours.some((file) => command.includes(file))) continue;
    try {
      process.kill(pid, "SIGKILL");
    } catch {}
  }
  remove("authorized_keys", "sshd_config", "cloudflared.yml");
}
/** The simulator, only when looking at it from the PC is what started it. */
function shutSimulator() {
  const booted = readJson("booted.json")?.udid;
  if (booted) tryRun("xcrun", ["simctl", "shutdown", booted], { timeout: 30 * SECOND });
  remove("booted.json");
}

const LOG = "log.txt";
function log(text) {
  makeHome();
  const lines = fs.existsSync(at(LOG)) ? fs.readFileSync(at(LOG), "utf8").split("\n").slice(-1000) : [""];
  save(LOG, `${[...lines.slice(0, -1), `${new Date().toISOString()} ${text}`].join("\n")}\n`);
}

const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
/** The one that holds it open now, or undefined. A number alone could be another program's by now, after a crash. */
export function holder() {
  const lock = readJson("holding.json");
  if (!lock || !alive(lock.pid)) return undefined;
  const is = processes().find(({ pid }) => pid === lock.pid);
  return is?.command.includes("mac-mode.mjs") && is.command.endsWith(" hold") ? lock : undefined;
}
async function untilGone(pid, ms) {
  for (const end = Date.now() + ms; alive(pid) && Date.now() < end;) await wait(100);
  return !alive(pid);
}
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

export const FIRST = {
  title: "Open this Mac to your PC?",
  text:
    "While it's on, your PC can do everything your account on this Mac can: read and change files, run programs, and use what you're signed in to.\n\n" +
    "It turns itself off after 24 hours, or sooner if the Mac sleeps, restarts, or is unplugged for 8 minutes.",
  button: "Turn On",
};
const AGAIN = {
  title: "Turn it on again?",
  text: "Mac Mode was on when this Mac last shut down, signed out or crashed. It's off now.",
  button: "Turn On",
};

export async function hold() {
  if (process.env.SSH_CONNECTION) throw new Told("Only someone at this Mac can turn it on.");
  const config = readJson("config.json");
  if (!config?.pcKey) throw new Told("Mac mode isn't set up on this Mac yet. Run: mac-mode setup");
  makeHome();

  const say = (line) => process.stdout.write(`${JSON.stringify(line)}\n`);
  process.stdout.on("error", () => {});
  const sshds = new Set();
  const doors = [];
  const opening = new AbortController();
  let closing, timer, opened, batterySince;
  let connected = 0;
  /** What the button shows. */
  const status = () => {
    const batteryUntil = batterySince && batterySince + limits.battery;
    if (opened && !closing) say({ ...opened, connected: connected > 0, pc: config.pcName, batteryUntil });
  };

  const replaced = new AbortController();
  /** Closes everything at once. What it waits for after that is only its last note to the PC. */
  async function close(why, how = {}) {
    if (closing) return undefined;
    closing = true;
    clearInterval(timer);
    // The way in and the tunnel first, which takes no time. Whoever was in is out with that, since their bytes come through here.
    for (const door of doors) door.close();
    endParts();
    // A note that says it's open could still be on its way.
    opening.abort();
    const when = Date.now();
    // None of what's left may keep it from ending, like a disk that's full.
    const rest = [
      () => saveJson("holding.json", { pid: process.pid, closing: true }),
      // The button only waits for this, and a Mac that's busy takes seconds to list its programs for the rest.
      () => say({ state: "closed", why, byHand: !!how.byHand }),
      () => endTree([...sshds].map(({ pid }) => pid)),
      sweep,
      () => saveJson("last.json", { at: when, why, ask: !!how.ask }),
      () => log(`closed: ${why}`),
      shutSimulator,
    ];
    for (const step of rest) {
      try {
        step();
      } catch {}
    }
    // The PC says why from this. After a sleep the network takes a moment to come back, and nothing is open meanwhile.
    for (const end = Date.now() + (how.quick ? 5 : 60) * SECOND; ;) {
      try {
        await put("open", { state: "closed", at: when, why }, { seconds: 15, stop: replaced.signal });
        break;
      } catch {
        if (Date.now() > end) break;
        await wait(3 * SECOND);
      }
    }
    try {
      remove("holding.json");
    } finally {
      process.exit(0);
    }
  }

  // From here on it ends by itself however it's told to.
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"])
    process.on(signal, () =>
      close(signal === "SIGHUP" ? "its window was closed" : "it was turned off in a terminal", { byHand: true }),
    );
  // A new press, whose note comes after this one's last.
  process.on("SIGUSR2", () => {
    if (!closing) return;
    replaced.abort();
    process.exit(0);
  });
  process.on("uncaughtException", (error) => close(`something in it broke: ${error.message}`));
  process.on("unhandledRejection", (error) => close(`something in it broke: ${error?.message ?? error}`));
  const answers = [];
  let answered = () => {};
  readline
    .createInterface({ input: process.stdin })
    .on("line", (line) => {
      if (line === "off") close("it was turned off on the Mac", { byHand: true });
      else if (line === "leaving") close("the Mac was shut down, restarted or signed out", { ask: true, quick: true });
      else answers.push(line);
      answered();
    })
    .on("close", () => close("the button ended", { ask: true }));

  const other = holder();
  if (other && !other.closing) throw new Told("It's already on.");
  if (other) {
    // Only its last note to the PC is left, and this one replaces that.
    try {
      process.kill(other.pid, "SIGUSR2");
      if (!(await untilGone(other.pid, 5 * SECOND))) process.kill(other.pid, "SIGKILL");
    } catch {} // It had just ended by itself.
  }
  if (closing) return;
  const last = readJson("holding.json");
  const crashed = !!last && !last.closing && !other;
  saveJson("holding.json", { pid: process.pid });
  sweep();
  shutSimulator();
  if (crashed) {
    log("closed: it had ended without saying so, found now");
    saveJson("last.json", { at: Date.now(), why: "it crashed", ask: true });
  }

  const question = !config.seen ? FIRST : readJson("last.json")?.ask ? AGAIN : undefined;
  if (question) {
    say({ state: "ask", ...question });
    while (!answers.length && !closing) await new Promise((done) => (answered = done));
    if (closing) return;
    if (answers.shift() !== "yes") {
      remove("holding.json");
      return process.exit(0);
    }
    saveJson("config.json", { ...config, seen: true });
    remove("last.json");
  }

  say({ state: "opening" });
  const wall = Date.now();
  const began = performance.now();
  const until = wall + limits.open;
  try {
    const user = os.userInfo().username;
    const sshd = need("sshd", "It comes with macOS.", ["/usr/sbin"]);
    const cloudflared = need("cloudflared", "Run mac-mode setup again.");
    const partEnded = (name) => () => close(`${name} stopped`);
    save("authorized_keys", `expiry-time="${expiry(until)}" ${config.pcKey}\n`);
    save("sshd_config", sshdConfig({ user, PATH: process.env.PATH }));
    // An empty one, since a quick tunnel won't start beside someone's own settings.
    save("cloudflared.yml", "");

    // Ends with this program too, by its own -w.
    start(
      need("caffeinate", "It comes with macOS."),
      ["-s", "-w", String(process.pid)],
      partEnded("what keeps it awake"),
    );

    let lastWall = wall,
      metrics,
      looked = -Infinity,
      tunnelDownSince;
    // From the start, since the lid can be shut while it's still opening.
    const tick = async () => {
      const now = Date.now();
      const ran = performance.now() - began;
      const why = whyClose({ wall: now, ran, lastWall, until, batterySince, tunnelDownSince, woke });
      lastWall = now;
      if (why) return close(why);
      if (ran - looked < limits.look) return undefined;
      looked = ran;
      const was = batterySince;
      batterySince = onBattery() ? (was ?? now) : undefined;
      if (was !== batterySince) status();
      tunnelDownSince = (await ready(metrics)) ? undefined : (tunnelDownSince ?? now);
      return undefined;
    };
    timer = setInterval(tick, limits.tick);

    const listen = (options, heard) =>
      new Promise((done, failed) => {
        const door = net.createServer(options, heard).once("error", failed);
        doors.push(door);
        door.listen(0, "127.0.0.1", () => done(door.address().port));
      });
    const inner = await listen({ pauseOnConnect: true }, (socket) => {
      socket.on("error", () => {});
      const from = socket.remotePort;
      if (closing) return socket.destroy();
      // The socket itself, since a Mac's sshd stops on a pipe: it can't put the login on record without an address (macOS 26.7).
      const child = spawn(sshd, ["-i", "-e", "-f", at("sshd_config")], { stdio: [socket, socket, "pipe"] });
      // It's sshd's now. Held on to here, it would stay open after sshd is done.
      socket.destroy();
      let isIn = false;
      sshds.add(child);
      readline.createInterface({ input: child.stderr }).on("line", (line) => {
        // Like a key file anyone could write in, which it won't trust.
        if (/^Authentication refused/.test(line)) log(`sshd: ${line.trim().slice(0, 200)}`);
        if (isIn || !/^Accepted publickey for /.test(line)) return;
        isIn = true;
        knocking.delete(outsides.get(from));
        if (++connected === 1) log(`${config.pcName} came in`);
        status();
      });
      const gone = () => {
        if (!sshds.delete(child)) return;
        if (closing) return;
        if (!isIn) return knocked();
        if (--connected === 0) log(`${config.pcName} left`);
        status();
      };
      child.on("error", gone).on("exit", gone);
    });
    let knocks = 0;
    // One line for many, so someone at the door can't push the rest out of the log.
    const knocked = () => {
      if (++knocks === 1)
        setTimeout(() => {
          log(`turned away without the key: ${knocks}`);
          knocks = 0;
        }, 60 * MINUTE).unref();
    };
    // What the tunnel comes to. It carries each connection on to an sshd, so none outlives this program.
    const outsides = new Map(),
      knocking = new Set();
    const door = await listen({}, (outside) => {
      if (closing) return outside.destroy();
      if (knocking.size >= MOST_KNOCKING) knocking.values().next().value.destroy();
      knocking.add(outside);
      const inside = net.connect({ port: inner, host: "127.0.0.1", localAddress: "127.0.0.1" });
      let from;
      inside.on("connect", () => outsides.set((from = inside.localPort), outside));
      const done = () => {
        knocking.delete(outside);
        outsides.delete(from);
        outside.destroy();
        inside.destroy();
      };
      for (const each of [outside, inside]) each.on("error", done).on("close", done).setNoDelay();
      outside.pipe(inside).pipe(outside);
    });
    if (closing) return;

    const address = await new Promise((done, failed) => {
      let found;
      const late = setTimeout(() => failed(new Told("the tunnel didn't start within a minute")), MINUTE);
      const lastSaid = [];
      start(
        cloudflared,
        ["tunnel", "--config", at("cloudflared.yml"), "--no-autoupdate", "--url", `ssh://127.0.0.1:${door}`],
        () => {
          clearTimeout(late);
          if (opened) close("the tunnel stopped");
          else failed(new Told(`the tunnel stopped (${lastSaid.at(-1) ?? "it said nothing"})`));
        },
        (line) => {
          lastSaid.splice(0, lastSaid.length > 4 ? 1 : 0);
          lastSaid.push(line.slice(0, 300));
          found ??= /https:\/\/((?!api\.)[a-z0-9-]+\.trycloudflare\.com)/.exec(line)?.[1];
          metrics ??= /metrics server on (127\.0\.0\.1:\d+)/.exec(line)?.[1];
          if (found && /Registered tunnel connection/.test(line)) {
            clearTimeout(late);
            done(found);
          }
        },
      );
    });
    await known(address);
    if (closing) return;
    await put("open", { state: "open", address, opened: wall, until }, { stop: opening.signal });
    if (closing) return;
    opened = { state: "open", until };
    log(`opened by the button on this Mac for ${config.pcName}, until ${new Date(until).toISOString()}`);

    status();
  } catch (error) {
    await close(`it couldn't open: ${error.message}`);
  }
}

/** Whether macOS woke up since then, which a build that takes all of the Mac's time isn't. */
function woke(since) {
  const said = /sec = (\d+)/.exec(tryRun("/usr/sbin/sysctl", ["-n", "kern.waketime"]).stdout ?? "");
  return !said || said[1] * SECOND > since - MINUTE;
}
const onBattery = () => /from 'Battery Power'/.test(tryRun("pmset", ["-g", "ps"]).stdout || "");
/**
 * Waits until the internet knows a new address, which took over half a minute on 2026-12-26. A PC that asks before that is told
 * there's no such name, and its own resolver can go on saying so for half an hour. So Cloudflare's is asked first, over the web.
 */
async function known(address) {
  if (process.env.MAC_MODE_LIMITS) return;
  for (const end = Date.now() + 90 * SECOND; Date.now() < end; await wait(2 * SECOND)) {
    try {
      const answer = await fetch(`https://cloudflare-dns.com/dns-query?type=A&name=${address}`, {
        headers: { accept: "application/dns-json" },
        signal: AbortSignal.timeout(5 * SECOND),
      });
      if ((await answer.json()).Answer?.length) return;
    } catch {}
  }
}
/** Whether the tunnel has a line to Cloudflare, which it tells on this Mac alone. */
async function ready(metrics) {
  if (!metrics) return true;
  try {
    return (await fetch(`http://${metrics}/ready`, { signal: AbortSignal.timeout(3 * SECOND) })).ok;
  } catch {
    return false;
  }
}

/** For the PC: that it got in, and what's here. */
export function hello() {
  const herdr = find("hc", [path.join(os.homedir(), ".local", "bin")]);
  console.log(JSON.stringify({ herdr: !!herdr, simulator: fs.existsSync(serveSim()) && !!find("xcrun") }));
}

const serveSim = () => at("sim", "node_modules", "@expo", "serve-sim", "dist", "serve-sim.js");
/**
 * Shows the simulator on a port of this Mac's own 127.0.0.1, which the PC reaches through the connection that started this. It
 * ends with that connection.
 */
export async function sim(port) {
  if (!/^\d{4,5}$/.test(port ?? "")) throw new Told("usage: mac-mode sim <port>");
  if (!holder()) throw new Told("Mac mode is off.");
  if (!fs.existsSync(serveSim()))
    throw new Told("The simulator's viewer isn't on this Mac. Run mac-mode setup there again.");
  const before = booted();
  // It asks for the token on every page, since any page open from a localhost port could read it otherwise.
  const args = [serveSim(), "--host", "127.0.0.1", "--port", port, "--require-token", "--quiet"];
  let part;
  const leave = async () => {
    // Asked first, so it takes its own helpers and files with it.
    try {
      process.kill(-part.pid, "SIGTERM");
      await untilGone(part.pid, 3 * SECOND);
    } catch {}
    endParts();
    process.exit(0);
  };
  const errors = [];
  part = start(
    process.execPath,
    args,
    () => {
      console.log(JSON.stringify({ error: errors.join(" ") || "The simulator's viewer stopped." }));
      process.exit(1);
    },
    (line) => {
      if (!line.startsWith("{")) return errors.push(line.slice(0, 300)) > 5 && errors.shift();
      const told = JSON.parse(line);
      if (told.error) return errors.push(told.error);
      const mine = booted().find((udid) => !before.includes(udid));
      if (mine) saveJson("booted.json", { udid: mine });
      return console.log(line);
    },
  );
  process.stdin.on("end", leave).on("error", leave).resume();
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(signal, leave);
}
function booted() {
  try {
    const { devices } = JSON.parse(run("xcrun", ["simctl", "list", "devices", "booted", "-j"], { timeout: MINUTE }));
    return Object.values(devices).flatMap((some) => some.map(({ udid }) => udid));
  } catch {
    return [];
  }
}

export function status() {
  const now = holder();
  const last = readJson("last.json");
  if (now && !now.closing) return console.log("Mac mode is on. `mac-mode log` says since when.");
  return console.log(last ? `Mac mode is off since ${time(last.at)}: ${last.why}.` : "Mac mode is off.");
}
export async function off() {
  const now = holder();
  if (!now) {
    sweep();
    shutSimulator();
    remove("holding.json");
    return console.log("Mac mode is off.");
  }
  process.kill(now.pid, "SIGTERM");
  if (!(await untilGone(now.pid, 20 * SECOND)) && !holder()?.closing) {
    process.kill(now.pid, "SIGKILL");
    sweep();
  }
  return console.log("Mac mode is off.");
}
export function showLog() {
  if (fs.existsSync(at(LOG))) process.stdout.write(fs.readFileSync(at(LOG), "utf8"));
}

const app = () => path.join(os.homedir(), "Applications", "Mac Mode.app");
const command = () => path.join(os.homedir(), ".local", "bin", "mac-mode");
const quoted = (text) => `'${text.replaceAll("'", "'\\''")}'`;

export async function setup() {
  makeHome();
  const config = readJson("config.json") ?? {};
  console.log(
    "This Mac gets a button that opens it to your PC for a day at most. Each step asks first, and nothing opens until you press it.\n",
  );

  const repo =
    (await ask(
      `A private GitHub repo both computers can push to, as owner/name${config.repo ? ` [${config.repo}]` : ""}: `,
    )) || config.repo;
  await checkRepo(repo);
  saveJson("config.json", { ...config, repo });
  const pc = get("pc");
  const pcKey = cleanKey(pc?.key);
  if (!pcKey)
    throw new Told("The PC hasn't left its key there yet. Run mac-mode setup on the PC first, then this again.");
  const pcName =
    String(pc.name ?? "")
      .replace(/[^\w .-]/g, "")
      .slice(0, 40) || "PC";
  if (!(await yes(`\n${pcName} left its key. Does it show this code there?  ${code(pcKey)}`)))
    throw new Told(
      "Then that key isn't your PC's. Nothing was changed. Run mac-mode setup on the PC again and compare once more.",
    );

  if (
    !find("cloudflared") &&
    (await yes(
      "\nInstall cloudflared with Homebrew? It carries the connection, with no account (brew install cloudflared).",
    ))
  )
    run(need("brew", "Get it from brew.sh, or put cloudflared on this Mac another way."), ["install", "cloudflared"], {
      stdio: "inherit",
    });
  need("cloudflared", "It can't open without it. Run setup again once it's here.");

  if (
    !fs.existsSync(serveSim()) &&
    (await yes(
      `\nInstall the viewer that shows the iPhone simulator on the PC? It's Expo's serve-sim, about 25 MB in ${at("sim")}.`,
    ))
  ) {
    fs.cpSync(path.join(here, "sim"), at("sim"), { recursive: true });
    run(need("bun", "Get it from bun.sh."), ["install", "--frozen-lockfile", "--production", "--ignore-scripts"], {
      cwd: at("sim"),
      stdio: "inherit",
    });
  }

  if (!(await yes(`\nBuild the button and put it in ${app()}?`)))
    throw new Told("Without the button nothing opens this Mac. Run setup again if you want it.");
  const script = path.join(here, "mac-mode.mjs");
  const launcher = `#!/bin/sh\nPATH=${quoted(process.env.PATH)} exec ${quoted(process.execPath)} ${quoted(script)} "$@"\n`;
  save("run", launcher);
  fs.chmodSync(at("run"), 0o700);
  buildApp();

  if (!(await yes(`\nTell the PC this Mac's name for you and its own key, through ${repo}?`)))
    throw new Told("The PC can't know this Mac without it. Run setup again if you want it.");
  if (!fs.existsSync(at("host_key")))
    run("ssh-keygen", ["-q", "-t", "ed25519", "-N", "", "-C", "mac-mode", "-f", at("host_key")]);
  const hostKey = cleanKey(fs.readFileSync(at("host_key.pub"), "utf8"));
  const user = os.userInfo().username;
  await put("mac", { hostKey, user, run: at("run") });
  // A key it didn't have yet means the first-time words again: who gets in has changed.
  saveJson("config.json", { repo, pcKey, pcName, seen: config.pcKey === pcKey && !!config.seen });

  if (
    !fs.existsSync(command()) &&
    (await yes(`\nPut the mac-mode command in ${command()}, for its log and to turn it off in a terminal?`))
  ) {
    fs.mkdirSync(path.dirname(command()), { recursive: true });
    fs.symlinkSync(at("run"), command());
  }
  console.log(`\nDone. This Mac's code is  ${code(hostKey, user, at("run"))}  and the PC asks for it the first time.`);
  console.log("Press Mac Mode in Applications to open it, then run mac-mode on the PC.");
}
export async function checkRepo(repo) {
  if (!repo) throw new Told("It needs a repo for the two to find each other.");
  // The try on GitHub's computers has only this public repo, and puts nothing there but notes it takes away again.
  if (process.env.MAC_MODE_ANY_REPO) return;
  const open = await isPublic(repo);
  if (open) throw new Told(`Anyone can read ${repo}. Take a private one, so nobody else learns when this is on.`);
  if (open === undefined) throw new Told("GitHub didn't say whether that repo is private. Try again in a while.");
}

export function buildApp() {
  const swiftc = need("swiftc", "It comes with Xcode.");
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "mac-mode-"));
  const inside = path.join(work, "Mac Mode.app", "Contents");
  fs.mkdirSync(path.join(inside, "MacOS"), { recursive: true });
  fs.mkdirSync(path.join(inside, "Resources"));
  try {
    const program = path.join(inside, "MacOS", "Mac Mode");
    run(swiftc, ["-O", "-swift-version", "5", path.join(here, "button.swift"), "-o", program], { stdio: "inherit" });
    const xml = (text) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;");
    const keys = {
      CFBundleExecutable: "Mac Mode",
      CFBundleIconFile: "icon",
      CFBundleIdentifier: "local.mac-mode",
      CFBundleName: "Mac Mode",
      CFBundlePackageType: "APPL",
      CFBundleShortVersionString: "1",
      MacModeRun: at("run"),
    };
    const lines = Object.entries(keys).map(([key, value]) => `<key>${key}</key><string>${xml(value)}</string>`);
    fs.writeFileSync(
      path.join(inside, "Info.plist"),
      // LSUIElement: it lives in the menu bar, and macOS doesn't open it again by itself after a restart as it does with a window's.
      `<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0"><dict>\n${lines.join("\n")}\n<key>LSUIElement</key><true/>\n</dict></plist>\n`,
    );
    run(program, ["--icon", path.join(work, "icon.iconset")]);
    run("iconutil", ["-c", "icns", path.join(work, "icon.iconset"), "-o", path.join(inside, "Resources", "icon.icns")]);
    // It's signed for this Mac alone, which takes no account.
    run("codesign", ["--force", "--sign", "-", path.join(work, "Mac Mode.app")]);
    fs.mkdirSync(path.dirname(app()), { recursive: true });
    fs.rmSync(app(), { recursive: true, force: true });
    fs.cpSync(path.join(work, "Mac Mode.app"), app(), { recursive: true });
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}

export async function uninstall() {
  if (!(await yes("Turn Mac mode off and take its button, its keys and its notes away?"))) return;
  await off();
  try {
    drop(["open", "pc", "mac"]);
  } catch (error) {
    console.log(`The notes in the repo stay, since ${error.message}`);
  }
  fs.rmSync(app(), { recursive: true, force: true });
  if (fs.lstatSync(command(), { throwIfNoEntry: false })?.isSymbolicLink() && fs.readlinkSync(command()) === at("run"))
    fs.rmSync(command());
  fs.rmSync(home, { recursive: true, force: true });
  console.log("Gone. cloudflared stays, since something else may use it (brew uninstall cloudflared).");
}
