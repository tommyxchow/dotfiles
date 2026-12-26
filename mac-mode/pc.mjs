// The PC's half, on Windows and Linux. One command finds the Mac while it's open, adds it to Herdr, shows its simulator in a
// browser tab, and stays until the Mac closes or someone presses Ctrl+C. Then it takes back what it added.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";
import { drop, get, put } from "./note.mjs";
import {
  ask,
  at,
  cleanKey,
  code,
  find,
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
  windows,
  yes,
} from "./shared.mjs";
import { checkRepo } from "./mac.mjs";

const SECOND = 1000;
/** What a note says, as it can be shown: a terminal does what some characters tell it to. */
const plain = (text) =>
  String(text ?? "")
    .replaceAll(/\p{C}/gu, "")
    .slice(0, 300);
// Windows' own ssh. Git's, which can come first on PATH, doesn't start a ProxyCommand the same way.
const sshFolders = windows ? [path.join(process.env.SystemRoot || "C:\\Windows", "System32", "OpenSSH")] : [];
const ssh = () =>
  (windows && find("ssh", sshFolders, true)) ||
  need("ssh", "Windows has it under Optional features, as OpenSSH Client.");
const keygen = () => (windows && find("ssh-keygen", sshFolders, true)) || need("ssh-keygen", "It comes with ssh.");
const herdr = () =>
  find("hc", [
    path.join(os.homedir(), ".local", "bin"),
    path.join(process.env.LOCALAPPDATA || os.homedir(), "Programs", "herdr-core"),
  ]);
const cloudflaredFolders = windows ? ["C:\\Program Files (x86)\\cloudflared", "C:\\Program Files\\cloudflared"] : [];
const cloudflared = () => find("cloudflared", cloudflaredFolders);
const slashes = (file) => file.replaceAll("\\", "/");

/** The note is only read, never trusted: this goes into a command line of ssh's. */
export const cleanAddress = (text) => /^[a-z0-9-]{1,63}\.trycloudflare\.com$/.exec(String(text ?? ""))?.[0];

/** Everything ssh is told. The Mac has one key it can show, from setup, so nobody else can answer in its place. */
export function sshConfig({ address, user, proxy }) {
  return `Host mac-mode
  HostName ${address}
  HostKeyAlias mac-mode
  User ${user}
  IdentityFile "${slashes(at("key"))}"
  IdentitiesOnly yes
  IdentityAgent none
  UserKnownHostsFile "${slashes(at("known_hosts"))}"
  GlobalKnownHostsFile none
  StrictHostKeyChecking yes
  HostKeyAlgorithms ssh-ed25519
  UpdateHostKeys no
  PreferredAuthentications publickey
  BatchMode yes
  ForwardAgent no
  ClearAllForwardings no
  ConnectTimeout 30
  ServerAliveInterval 15
  ServerAliveCountMax 3
  ProxyCommand "${slashes(proxy)}" access ssh --hostname ${address}
`;
}
const toMac = () => ["-F", slashes(at("ssh_config")), "mac-mode"];

export async function setup() {
  makeHome();
  const config = readJson("config.json") ?? {};
  console.log("This PC gets a key of its own for your Mac, which takes it only while Mac mode is on there.\n");
  const repo =
    (await ask(
      `A private GitHub repo both computers can push to, as owner/name${config.repo ? ` [${config.repo}]` : ""}: `,
    )) || config.repo;
  await checkRepo(repo);
  const keep = { ...config, repo };
  saveJson("config.json", keep);
  if (!cloudflared()) {
    const [file, args] = windows
      ? ["winget", ["install", "--id", "Cloudflare.cloudflared", "-e"]]
      : ["brew", ["install", "cloudflared"]];
    if (!find(file) && !windows)
      throw new Told("cloudflared isn't here. Get it from github.com/cloudflare/cloudflared, then run setup again.");
    if (
      await yes(
        `\nInstall cloudflared (${[file, ...args].join(" ")})? It carries the connection, with no account.${windows ? " Windows may ask for an admin's yes." : ""}`,
      )
    )
      tryRun(windows ? "winget.exe" : find(file), args, { stdio: "inherit" });
    if (!cloudflared())
      throw new Told("cloudflared isn't here yet. Open a new terminal once it is, then run setup again.");
  }
  if (!fs.existsSync(at("key"))) run(keygen(), ["-q", "-t", "ed25519", "-N", "", "-C", "mac-mode", "-f", at("key")]);
  const key = cleanKey(fs.readFileSync(at("key.pub"), "utf8"));
  if (!(await yes(`\nLeave this PC's public key for the Mac in ${repo}? It's no secret.`)))
    throw new Told("The Mac can't know this PC without it. Run setup again if you want it.");
  await put("pc", { key, name: os.hostname().replace(/\.local$/, "") });
  const command = commandFile();
  if (!fs.existsSync(command) && (await yes(`\nPut the mac-mode command in ${command}?`))) {
    fs.mkdirSync(path.dirname(command), { recursive: true });
    const script = fileURLToPath(new URL("mac-mode.mjs", import.meta.url));
    if (windows) fs.writeFileSync(command, `@"${process.execPath}" "${script}" %*\r\n`);
    else fs.symlinkSync(script, command);
  }
  console.log(`\nDone. This PC's code is  ${code(key)}  and the Mac asks for it.`);
  console.log("Now run mac-mode setup on the Mac, and press its button. After that, run mac-mode here.");
}
/** Whether a command there is the one setup made, and not someone's own. */
function isOurs(command) {
  const script = fileURLToPath(new URL("mac-mode.mjs", import.meta.url));
  try {
    return windows ? fs.readFileSync(command, "utf8").includes(script) : fs.readlinkSync(command) === script;
  } catch {
    return false;
  }
}
const commandFile = () => path.join(os.homedir(), ".local", "bin", windows ? "mac-mode.cmd" : "mac-mode");

/** The Mac's own key, taken once with a person's yes. A different one later is refused by ssh. */
async function pin() {
  const config = readJson("config.json");
  if (!config?.repo || !fs.existsSync(at("key")))
    throw new Told("Mac mode isn't set up on this PC yet. Run: mac-mode setup");
  if (config.mac) return config;
  const mac = get("mac");
  const hostKey = cleanKey(mac?.hostKey);
  const user = /^[a-z_][\w.-]{0,63}$/i.exec(String(mac?.user ?? ""))?.[0];
  const launcher = /^\/[\w@./ -]+$/.exec(String(mac?.run ?? ""))?.[0];
  if (!hostKey || !user || !launcher) throw new Told("The Mac hasn't been set up yet. Run mac-mode setup there.");
  if (!(await yes(`The Mac's setup ended with a code. Is it this one?  ${code(hostKey, user, launcher)}`)))
    throw new Told("Then that isn't your Mac's key. Run mac-mode setup on the Mac again and compare once more.");
  const pinned = { ...config, mac: { hostKey, user, run: launcher } };
  saveJson("config.json", pinned);
  return pinned;
}

/** Takes back what this added here, and only that. */
export function clear() {
  const added = readJson("added.json");
  if (added?.machine && herdr()) {
    const gone = tryRun(herdr(), ["machine", "rm", added.machine], { timeout: 30 * SECOND });
    if (gone.status !== 0 && !/not_found|no machine/i.test(gone.stderr))
      return console.log(`Herdr still lists ${added.machine}. Take it out with: hc machine rm ${added.machine}`);
  }
  return remove("added.json", "ssh_config", "known_hosts");
}

/** How it stands by the Mac's own note, in words for a person. */
export function standing(note, now = Date.now()) {
  if (note?.state === "open" && cleanAddress(note.address) && note.until > now && Number.isFinite(note.until))
    return { open: true, text: `open until ${time(note.until, now)}` };
  if (note?.state === "open") return { open: false, text: "Mac mode is off. Its 24 hours are over." };
  if (note?.state === "closed" && Number.isFinite(note.at))
    return { open: false, text: `Mac mode is off since ${time(note.at, now)}: ${plain(note.why)}.` };
  return { open: false, text: "Mac mode is off. Press its button on the Mac to turn it on." };
}

export async function status() {
  const { open, text } = standing(get("open"));
  if (!open) clear();
  console.log(open ? `Mac mode is ${text}.` : text);
}

/** Whether ssh gets in, and if not, why in words for a person. */
function knock(config) {
  const tried = tryRun(ssh(), [...toMac(), `'${config.mac.run}' hello`], { timeout: 60 * SECOND, input: "" });
  const line = tried.stdout?.split("\n").find((each) => each.startsWith("{"));
  if (tried.status === 0 && line) return { hello: JSON.parse(line) };
  const said = tried.stderr || "";
  if (/HOST IDENTIFICATION HAS CHANGED|Host key verification failed/i.test(said))
    return {
      stop: "Something answered in the Mac's place, or its setup was run again. Nothing was sent to it. If you did set it up again, run: mac-mode forget",
    };
  if (/Permission denied/i.test(said))
    return { stop: "The Mac is on but doesn't take this PC's key. Run mac-mode setup on the Mac again." };
  return { why: said.trim().split("\n").at(-1) || "it didn't answer in time" };
}

const wait = (ms) => new Promise((done) => setTimeout(done, ms));
function freePort() {
  return new Promise((done, failed) => {
    const server = net.createServer().on("error", failed);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => done(port));
    });
  });
}
function openPage(url) {
  if (process.env.MAC_MODE_NO_BROWSER) return;
  // Not cmd's start, which would read the & in an address as the end of a command.
  const [file, args] = windows
    ? ["rundll32.exe", ["url.dll,FileProtocolHandler", url]]
    : [find("wslview") || find("xdg-open"), [url]];
  if (file)
    spawn(file, args, { stdio: "ignore", detached: true })
      .on("error", () => {})
      .unref();
}

function addToHerdr() {
  const hc = herdr();
  if (!hc) return console.log("Herdr isn't on this PC, so the Mac isn't added there.");
  const name = readJson("config.json").name || "mac";
  const quote = (text) => (windows ? `"${text}"` : `'${text.replaceAll("'", "'\\''")}'`);
  if (readJson("added.json")?.machine === name) return undefined;
  const listed = tryRun(hc, ["machine", "ls", "--json"], { timeout: 30 * SECOND });
  if (listed.status !== 0)
    return console.log(
      `Herdr didn't answer, so the Mac isn't added there: ${plain(listed.stderr || "it took too long")}`,
    );
  if (JSON.parse(listed.stdout).machines?.some((machine) => machine.name === name))
    throw new Told(`Herdr already has a machine called ${name}. Give this one another name: mac-mode name <name>`);
  // Written first, so a crash in between still leaves something to clean up by.
  saveJson("added.json", { machine: name });
  const via = `${quote(ssh())} -F ${quote(slashes(at("ssh_config")))} mac-mode`;
  const added = tryRun(hc, ["machine", "add", "--temp", "--name", name, "--via", via], { timeout: 90 * SECOND });
  if (added.status === 0)
    return console.log(`In Herdr it's the machine ${name}. Start a session there from the window.`);
  clearMachineOnly(hc, name);
  return console.log(
    `Herdr couldn't add it: ${(added.stderr || added.stdout || "it took too long").trim().slice(0, 500)}`,
  );
}
function clearMachineOnly(hc, name) {
  tryRun(hc, ["machine", "rm", name], { timeout: 30 * SECOND });
  remove("added.json");
}

let stay; // The one connection that carries the simulator's page and tells when the Mac is gone.
/** Holds one connection until it ends. */
function connected(config, hello, port) {
  // The same number on both, so the page's own addresses hold. Only a test has both on one computer.
  const there = process.env.MAC_MODE_ONE_COMPUTER ? port + 1 : port;
  const remote = hello.simulator ? `'${config.mac.run}' sim ${there}` : "cat >/dev/null";
  const forward = hello.simulator
    ? ["-o", "ExitOnForwardFailure=yes", "-L", `127.0.0.1:${port}:127.0.0.1:${there}`]
    : [];
  // Its stdin stays open for as long as this runs, and the viewer on the Mac ends once it closes.
  stay = spawn(ssh(), [...forward, "-T", ...toMac(), remote], { stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
  stay.stdin.on("error", () => {});
  let failed = false;
  readline.createInterface({ input: stay.stdout }).on("line", (line) => {
    if (!line.startsWith("{")) return;
    const told = JSON.parse(line);
    if (told.error) return ((failed = true), console.log(`The simulator can't be shown: ${told.error}`));
    // Only the port here and a token of plain letters go into an address that's opened.
    const token = /^[\w-]+$/.exec(told.token)?.[0] ?? "";
    const url = `http://127.0.0.1:${port}/?token=${token}`;
    console.log(`The iPhone simulator is at ${url}`);
    openPage(url);
  });
  stay.stderr.resume();
  return new Promise((done) => stay.on("error", () => done({ failed: true })).on("exit", () => done({ failed })));
}

/** One at a time on this PC, since the second would take away what the first added. The system lets go of it with this program. */
async function alone() {
  makeHome();
  const door = windows
    ? `\\\\.\\pipe\\mac-mode-${createHash("sha256").update(at()).digest("hex").slice(0, 16)}`
    : at("running");
  let why;
  const take = () =>
    new Promise((done) => {
      const server = net
        .createServer((other) => other.destroy())
        .on("error", (error) => {
          why = error.message;
          done(false);
        });
      server.listen(door, () => done(!!server.unref()));
    });
  if (await take()) return;
  const there = await new Promise((done) => {
    const other = net.connect(door, () => done(!!other.destroy())).on("error", () => done(false));
  });
  if (!there) {
    // Left by one that was killed.
    fs.rmSync(door, { force: true });
    if (await take()) return;
    throw new Told(`mac-mode couldn't see whether it already runs on this PC: ${why}`);
  }
  throw new Told("mac-mode already runs on this PC. Use that one, or press Ctrl+C there first.");
}

export async function connect() {
  await alone();
  try {
    await stayWith(await pin());
  } finally {
    clear();
    remove("running");
  }
}
async function stayWith(config) {
  const proxy = cloudflared();
  if (!proxy) throw new Told("cloudflared isn't on this PC. Run mac-mode setup again.");
  let leaving = false;
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"])
    process.on(signal, () => {
      if (leaving) return;
      leaving = true;
      stay?.kill();
      clear();
      remove("running");
      console.log("\nLet go of the Mac. It stays on until you turn it off there or its day is over.");
      process.exit(0);
    });

  let greeted = false,
    noSimulator = false,
    misses = 0;
  for (;;) {
    let note;
    try {
      note = get("open");
    } catch (error) {
      // This PC may have slept, or be off the network for a while.
      if (!greeted || ++misses >= 12) throw error;
      await wait(5 * SECOND);
      continue;
    }
    const { open, text } = standing(note);
    if (!open) throw new Told(text, 3);
    save("known_hosts", `mac-mode ${config.mac.hostKey}\n`);
    save("ssh_config", sshConfig({ address: cleanAddress(note.address), user: config.mac.user, proxy }));
    const { hello, stop, why } = knock(config);
    if (stop) throw new Told(stop, 4);
    if (!hello) {
      // A new address takes a moment to be known everywhere.
      if (++misses < 12) {
        await wait(5 * SECOND);
        continue;
      }
      throw new Told(
        `The Mac said it's ${text}, but it doesn't answer. It may be asleep or off the network. (${why})`,
        5,
      );
    }
    misses = 0;
    if (!greeted) {
      console.log(`Your Mac is ${text}.`);
      if (hello.herdr) addToHerdr();
      else console.log("Herdr isn't on the Mac yet, so it can't be a machine here. Install it there from herdr.dev.");
      if (hello.simulator) console.log("Starting the iPhone simulator, which can take a few minutes the first time…");
      console.log("Leave this open while you work. Ctrl+C lets go of the Mac.");
      greeted = true;
    } else console.log("Back on the Mac.");
    const ended = await connected(config, noSimulator ? { simulator: false } : hello, await freePort());
    if (ended.failed) noSimulator = true;
    if (leaving) return;
    if (!ended.failed) console.log("The connection ended. Looking whether the Mac is still open…");
  }
}

/** A Mac that was set up again has a new key, and only a person can say so. */
export async function forget() {
  await alone();
  clear();
  const { mac: _, ...config } = readJson("config.json") ?? {};
  saveJson("config.json", config);
  console.log("This PC no longer knows the Mac's key. The next mac-mode asks for its code again.");
}
export async function name(text) {
  if (!/^[a-z][a-z0-9-]{0,30}$/.test(text ?? ""))
    throw new Told("usage: mac-mode name <small letters, digits and dashes>");
  await alone();
  clear();
  saveJson("config.json", { ...readJson("config.json"), name: text });
  console.log(`In Herdr it'll be called ${text}.`);
}
export async function uninstall() {
  if (!(await yes("Take this PC's key, its note and the mac-mode command away?"))) return;
  await alone();
  clear();
  try {
    drop(["pc"]);
  } catch (error) {
    console.log(`The note in the repo stays, since ${error.message}`);
  }
  if (isOurs(commandFile())) fs.rmSync(commandFile());
  fs.rmSync(at(), { recursive: true, force: true });
  console.log("Gone. cloudflared stays, since something else may use it.");
}
