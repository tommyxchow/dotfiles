// A Mac and a PC in one temp folder for the tests, each with a home of its own. sshd, ssh and git are the real ones. What only a Mac
// or the internet has is a small stand-in: the tunnel is a relay on 127.0.0.1 that says what cloudflared says.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import readline from "node:readline";
import { after } from "node:test";
import { fileURLToPath } from "node:url";
import { tempFolder } from "../herdr-app/test/temp-folder.mjs";
import { sshConfig } from "./pc.mjs";

export const script = fileURLToPath(new URL("mac-mode.mjs", import.meta.url));

const where = (name) => spawnSync("sh", ["-c", `command -v ${name}`], { encoding: "utf8" }).stdout?.trim();
const programs = {
  cloudflared: `#!${process.execPath}
const net = require("node:net"), fs = require("node:fs"), http = require("node:http"), relay = __dirname + "/../relay";
const both = (a, b) => { a.pipe(b).pipe(a); for (const [x, y] of [[a, b], [b, a]]) x.on("error", () => {}).on("close", () => y.destroy()); };
if (process.argv[2] === "access") {
  const c = net.connect(+fs.readFileSync(relay, "utf8"), "127.0.0.1", () => { process.stdin.pipe(c); c.pipe(process.stdout); });
  c.on("error", (error) => { console.error("websocket: bad handshake"); process.exit(1); }).on("close", () => process.exit(0));
} else {
  const to = +/:(\\d+)$/.exec(process.argv.at(-1))[1];
  const server = net.createServer((c) => both(c, net.connect(to, "127.0.0.1"))).listen(0, "127.0.0.1", () => {
    fs.writeFileSync(relay, String(server.address().port));
    const metrics = http.createServer((_, answer) => { answer.statusCode = fs.existsSync(relay + ".down") ? 503 : 200; answer.end(); }).listen(0, "127.0.0.1", () => {
      console.error("INF Requesting new quick Tunnel on trycloudflare.com...");
      console.error("INF |  https://four-made-up-words.trycloudflare.com  |");
      console.error("INF Starting metrics server on 127.0.0.1:" + metrics.address().port + "/metrics");
      if (!fs.existsSync(relay + ".slow")) console.error("INF Registered tunnel connection connIndex=0");
    });
  });
}
`,
  // The real one, but it won't take a key from under /tmp, which anyone can write in.
  sshd: '#!/bin/sh\nexec /usr/sbin/sshd -o StrictModes=no "$@"\n',
  // Herdr's, as far as a list of machines goes. It has to get through by the command it's given, as the real one checks too.
  hc: `#!${process.execPath}
const fs = require("node:fs"), { spawnSync } = require("node:child_process"), file = __dirname + "/../machines.json";
const list = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : [], [, , , verb, ...rest] = process.argv;
const after = (flag) => rest[rest.indexOf(flag) + 1], put = (some) => fs.writeFileSync(file, JSON.stringify(some));
if (verb === "ls") console.log(JSON.stringify({ machines: list }));
if (verb === "rm") put(list.filter(({ name }) => name !== rest[0]));
if (verb === "add") {
  const via = after("--via");
  if (spawnSync("sh", ["-c", via + " 'echo ok'"], { encoding: "utf8" }).stdout !== "ok\\n") process.exit(1);
  put([...list, { name: after("--name"), via }]);
}
`,
  // The real one, but slow to push while there's a file that says so, as over a bad network.
  git: `#!/bin/sh
case " $* " in *" push "*) [ -e "$(dirname "$0")/../git.slow" ] && sleep 3 ;; esac
exec "${where("git")}" "$@"
`,
  ps: `#!/bin/sh\n"${where("ps")}" "$@"\n[ ! -e "$(dirname "$0")/../ps.slow" ] || sleep 1\n`,
  caffeinate: "#!/bin/sh\nexec sleep 600\n",
  pmset: `#!/bin/sh\necho "Now drawing from '$(cat "$(dirname "$0")/../power" 2>/dev/null || echo AC) Power'"\n`,
  xcrun: `#!/bin/sh\necho "xcrun $*" >> "$(dirname "$0")/../calls"\necho '{"devices":{}}'\n`,
};

export class Pair {
  constructor() {
    this.dir = tempFolder("mm-");
    this.bin = path.join(this.dir, "bin");
    fs.mkdirSync(this.bin);
    for (const [name, text] of Object.entries(programs))
      fs.writeFileSync(path.join(this.bin, name), text, { mode: 0o755 });
    this.repo = path.join(this.dir, "repo.git");
    spawnSync("git", ["init", "-q", "--bare", this.repo]);
    this.holds = [];
  }
  env(who, more = {}) {
    const PATH = [this.bin, ...(process.env.PATH ?? "").split(path.delimiter), "/usr/sbin"].join(path.delimiter);
    const env = {
      ...process.env,
      PATH,
      MAC_MODE_HOME: path.join(this.dir, who),
      HOME: this.dir,
      MAC_MODE_NO_BROWSER: "1",
      MAC_MODE_ONE_COMPUTER: "1",
      ...more,
    };
    env.MAC_MODE_AS = who === "mac" ? "darwin" : "linux";
    // Neither Herdr nor its core of whoever runs the tests is in reach of the PC here.
    env.HC_SESSION = `mac-mode-test-${process.pid}`;
    delete env.SSH_CONNECTION;
    return env;
  }
  file = (who, ...names) => path.join(this.dir, who, ...names);
  json = (who, name) => JSON.parse(fs.readFileSync(this.file(who, name), "utf8"));
  write(who, name, text) {
    fs.mkdirSync(this.file(who), { recursive: true, mode: 0o700 });
    fs.writeFileSync(this.file(who, name), typeof text === "string" ? text : JSON.stringify(text), { mode: 0o600 });
  }
  /** Runs a command to its end, with these answers to its questions. */
  run(who, args, answers = [], more) {
    return spawnSync(process.execPath, [script, ...args], {
      env: this.env(who, more),
      input: answers.map((line) => `${line}\n`).join(""),
      encoding: "utf8",
      timeout: 60_000,
    });
  }
  /** As both would be after setup, whose steps with a compiler and an installer in them aren't for a test. */
  paired() {
    for (const [who, name] of [
      ["mac", "host_key"],
      ["pc", "key"],
    ]) {
      fs.mkdirSync(this.file(who), { recursive: true, mode: 0o700 });
      spawnSync("ssh-keygen", ["-q", "-t", "ed25519", "-N", "", "-f", this.file(who, name)]);
    }
    const key = (file) => fs.readFileSync(file, "utf8").split(" ").slice(0, 2).join(" ");
    this.write("mac", "config.json", {
      repo: this.repo,
      pcKey: key(this.file("pc", "key.pub")),
      pcName: "Desk",
      seen: true,
    });
    this.write(
      "mac",
      "run",
      `#!/bin/sh\nPATH='${this.env("mac").PATH}' MAC_MODE_HOME='${this.file("mac")}' MAC_MODE_AS=darwin exec '${process.execPath}' '${script}' "$@"\n`,
    );
    fs.chmodSync(this.file("mac", "run"), 0o700);
    const user = spawnSync("id", ["-un"], { encoding: "utf8" }).stdout.trim();
    this.write("pc", "config.json", {
      repo: this.repo,
      mac: { hostKey: key(this.file("mac", "host_key.pub")), user, run: this.file("mac", "run") },
    });
    return this;
  }
  /** The simulator's viewer, as far as saying where it is and showing one page to who has its token. */
  viewer() {
    const folder = this.file("mac", "sim", "node_modules", "@expo", "serve-sim", "dist");
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(
      path.join(folder, "serve-sim.js"),
      `if (!/--host 127.0.0.1 .*--require-token/.test(process.argv.join(" "))) throw new Error("anyone could look");
const port = +process.argv[process.argv.indexOf("--port") + 1];
require("node:http").createServer((ask, answer) => answer.end(ask.url === "/?token=FAKE-token" ? "an iPhone" : "no"))
  .listen(port, "127.0.0.1", () => console.log(JSON.stringify({ port, token: "FAKE-token" })));`,
    );
  }
  /** Presses the button: starts what it starts, and holds its stdin as it does. */
  hold(limits) {
    const child = spawn(process.execPath, [script, "hold"], {
      env: this.env("mac", { MAC_MODE_LIMITS: JSON.stringify({ tick: 100, look: 100, ...limits }) }),
      stdio: ["pipe", "pipe", "pipe"],
    });
    child.stdin.on("error", () => {});
    child.said = [];
    child.errors = "";
    child.stderr.on("data", (text) => (child.errors += text));
    let look = () => {};
    readline.createInterface({ input: child.stdout }).on("line", (line) => {
      child.said.push(JSON.parse(line));
      look();
    });
    child.ended = new Promise((done) => child.on("exit", (exit) => (done(exit), look())));
    /** The first thing it says that fits, however long that takes, short of the test's own limit. */
    child.until = (fits) =>
      new Promise((done, failed) => {
        look = () => {
          const found = child.said.find(fits);
          if (found) done(found);
          else if (child.exitCode !== null || child.signalCode)
            failed(new Error(`it ended: ${child.errors} ${JSON.stringify(child.said)}`));
        };
        look();
      });
    this.holds.push(child);
    return child;
  }
  /** Runs mac-mode on the PC and keeps what it says. */
  connect() {
    const child = spawn(process.execPath, [script], { env: this.env("pc"), stdio: ["pipe", "pipe", "pipe"] });
    child.said = "";
    for (const out of [child.stdout, child.stderr]) out.on("data", (text) => (child.said += text));
    child.ended = new Promise((done) => child.on("exit", done));
    this.holds.push(child);
    return child;
  }
  ssh(...command) {
    return spawnSync("ssh", ["-F", this.file("pc", "ssh_config"), "mac-mode", ...command], {
      env: this.env("pc"),
      encoding: "utf8",
      timeout: 30_000,
      input: "",
    });
  }
  /** What still runs with this pair's folder in its command, but the tests themselves. */
  left() {
    return spawnSync("ps", ["-A", "-o", "pid=,command="], { encoding: "utf8" })
      .stdout.split("\n")
      .filter((line) => line.includes(this.dir) && !line.includes(" ps "));
  }
  end() {
    for (const child of this.holds) child.kill("SIGKILL");
  }
}
export async function eventually(what, ms = 20_000) {
  for (const end = Date.now() + ms; ;) {
    const got = await what();
    if (got || Date.now() > end) return got;
    await new Promise((done) => setTimeout(done, 50));
  }
}

// The Mac's half never runs on Windows, and there's no sshd there to run it with. The try on GitHub's machines has a real Windows PC.
export const skip =
  process.platform === "win32"
    ? "the Mac's half never runs on Windows"
    : !fs.existsSync("/usr/sbin/sshd") && "this computer has no sshd";
export const pairs = [];
export const pair = () => pairs[pairs.push(new Pair().paired()) - 1];
after(() => pairs.forEach((each) => each.end()));

export const port = (it) => +fs.readFileSync(path.join(it.dir, "relay"), "utf8");
/** Whether anything answers as sshd at the tunnel's end. */
export const answers = (it) =>
  new Promise((done) => {
    const socket = net.connect(port(it), "127.0.0.1");
    socket.on("data", (data) => (done(/^SSH-/.test(data)), socket.destroy()));
    socket.on("error", () => done(false)).on("close", () => done(false));
  });
export const open = async (it, hold = it.hold()) => {
  await hold.until(({ state }) => state === "open");
  return hold;
};
/** Writes the PC's ssh files, which it does itself once it connects. */
export function reach(it) {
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
export const nothingLeft = async (it) => {
  await eventually(() => it.left().length === 0);
  assert.deepEqual(it.left(), []);
  assert.equal(await answers(it), false);
  assert.equal(fs.existsSync(it.file("mac", "authorized_keys")), false);
};
