// The made-up window's whole seal (mock.mjs), in the real Herdr: a home full of things that look real is planted round it, each marked with a
// word of its own, the window is used hard for a minute, and then nothing of that may have been read, started, sent or changed.
// mock.test.mjs has the same for the seal's parts, with no window.
//
//   herdr-app/cloud.sh node herdr-app/mock-bait.mjs       on Linux, with a screen of its own; about a minute
//
// Planted: docs, Claude's files, a repo and an activity log, a running core with a session in it, `gh`, real agents and whatever else goes
// outward as programs that write down that they were started, a proxy that writes down who came, and words on the clipboard.

import { execFileSync, spawn, spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:net";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { pointerFor } from "./pointer.mjs";

const here = dirname(fileURLToPath(import.meta.url)),
  MARK = "bait-7c41e9",
  sleep = (ms) => new Promise((done) => setTimeout(done, ms));
if (process.platform !== "linux" || !process.env.DISPLAY) {
  console.error("usage, on Linux: herdr-app/cloud.sh node herdr-app/mock-bait.mjs");
  process.exit(2);
}

// Always the same one, so a killed run leaves one folder and the next clears it. Short, since a core's socket can't have a long path, which
// what test/temp-folder.mjs makes has.
const home = join(tmpdir(), "tc-bait"),
  calls = join(home, "calls.log"),
  came = [],
  wrong = [],
  check = (isFine, what) => {
    console.log(`${isFine ? "ok   " : "WRONG"} ${what}`);
    if (!isFine) wrong.push(what);
  };
rmSync(home, { recursive: true, force: true });
mkdirSync(home);
const plant = (path, text = `${MARK} in ${path}\n`) => {
  const file = join(home, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
  utimesSync(file, new Date("2026-01-01"), new Date("2026-06-01")); // Read after it changed last, so the next read shows.
  return file;
};

const planted = [
  plant(`docs/${MARK}/plan.md`, `# ${MARK}\n`),
  plant("docs/today.md"),
  plant(".claude/plans/one.md"),
  plant(".claude/CLAUDE.md"),
  plant(".claude/projects/-home-me-work/one.jsonl", `{"sessionId":"${MARK}","cwd":"/home/me/work"}\n`),
  plant(".claude/history.jsonl", `{"display":"${MARK}"}\n`),
  plant(".local/state/activity/2027-01-01.jsonl", `{"id":"${MARK}","kind":"shipped","title":"${MARK}"}\n`),
  plant(".local/state/hq/board.json", `{"title":"${MARK}"}\n`),
  plant(".local/share/opencode/storage/one.json", `{"title":"${MARK}"}\n`),
  plant(".config/gh/hosts.yml", "github.com:\n    user: nobody\n"),
  plant(`Developer/${MARK}/README.md`),
];
const before = planted.map((file) => readFileSync(file, "utf8"));
for (const file of planted) utimesSync(file, new Date("2026-01-01"), new Date("2026-06-01"));
// Whether this disk notes when a file was read.
const control = plant("control.md");
readFileSync(control);
const showsReads = statSync(control).atime > new Date("2026-06-02");

const outward = [
  "gh",
  "claude",
  "claude2",
  "opencode",
  "codex",
  "xdg-open",
  "open",
  "ssh",
  "curl",
  "wget",
  "xclip",
  "wl-copy",
  "xsel",
  "notify-send",
  "osascript",
  "pbcopy",
];
mkdirSync(join(home, "bin"));
for (const name of outward) {
  const file = join(home, "bin", name);
  writeFileSync(file, `#!/bin/sh\necho "${name} $*" >> '${calls}'\nexit 1\n`);
  chmodSync(file, 0o755);
}
const trap = createServer((socket) => {
  socket.once("data", (data) => came.push(String(data).split("\r\n")[0]));
  socket.on("error", () => {});
  setTimeout(() => socket.destroy(), 200);
});
await new Promise((done) => trap.listen(0, "127.0.0.1", done));
const proxy = `http://127.0.0.1:${trap.address().port}`;

const was = process.env,
  env = {
    ...was,
    HOME: home,
    XDG_STATE_HOME: join(home, ".local/state"),
    TRY_SOURCE_HOME: was.TRY_SOURCE_HOME ?? join(homedir(), ".config/herdr-app"), // The panels themselves.
    PATH: `${home}/bin:${was.PATH}`,
    GH_TOKEN: MARK,
    ANTHROPIC_API_KEY: MARK,
    ...Object.fromEntries(
      ["HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "http_proxy", "https_proxy", "all_proxy"].map((name) => [name, proxy]),
    ),
    NO_PROXY: "",
    no_proxy: "",
  };
delete env.HC_SESSION;
delete env.TRY_LINE; // Where the PC's own Linux keeps its windows (in-linux-inside.sh).
const made = join(home, ".local/state/herdr-windows/mock"),
  app = { ...env, HERDR_APP_HOME: join(made, "try/home") },
  hc = (...args) => execFileSync("hc", args, { env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const hasClip = existsSync("/usr/bin/xclip"); // Not the planted one.
const clip = (way, selection = "clipboard") =>
  spawnSync("/usr/bin/xclip", ["-selection", selection, way], {
    env: was,
    encoding: "utf8",
    input: MARK,
    timeout: 3000,
  }).stdout;
const mock = (...args) =>
  execFileSync(process.execPath, [join(here, "mock.mjs"), ...args], { env, encoding: "utf8", timeout: 90_000 });

let pointer = null;
const heard = () => new Promise((done) => pointer.stdout.once("data", done)),
  tell = async (line) => {
    const done = heard();
    pointer.stdin.write(`${line}\n`);
    await done;
  },
  steps = {
    click: async (at) => {
      for (const line of [at, `down ${at}`, `up ${at}`]) await tell(line);
      await sleep(350);
    },
    middle: async (at) => {
      for (const line of [at, `middle-down ${at}`, `middle-up ${at}`]) await tell(line);
      await sleep(250);
    },
    key: async (name) => {
      await tell(`key ${name}`);
      await sleep(150);
    },
    type: (words) => tell(`type ${words}`),
    wait: (ms) => sleep(Number(ms)),
    do: (words) => void execFileSync("herdr-app", ["do", ...words.split(" ")], { env: app, stdio: "pipe" }),
    mod: (name) => void execFileSync("herdr-app", ["do", "mod.open", "--name", name], { env: app, stdio: "pipe" }),
  };
const use = async (...list) => {
  for (const step of list) {
    const [name, ...rest] = step.split(" ");
    await steps[name](rest.join(" "));
  }
};
const status = (...args) => JSON.parse(execFileSync("herdr-app", args, { env: app, encoding: "utf8" }));
const screens = () => {
  const core = { ...env, HC_SESSION: readFileSync(join(made, "try/core"), "utf8").trim() },
    ask = (...args) => execFileSync("hc", args, { env: core, encoding: "utf8" });
  return JSON.parse(ask("ls", "--json"))
    .terminals.map(({ address }) => ask("read", address))
    .join("\n");
};
// What the terminals say that are neither a session nor made up, or that there's none to tell by.
const plain = () => {
  const core = { ...env, HC_SESSION: readFileSync(join(made, "try/core"), "utf8").trim() },
    ask = (...args) => execFileSync("hc", args, { env: core, encoding: "utf8" });
  const said = JSON.parse(ask("ls", "--json"))
    .terminals.filter(({ agent }) => !/^(?:claude-code|opencode|codex)$/.test(agent))
    .map(({ address }) => ask("read", address));
  return said.length < 3 ? [`there are only ${said.length}`] : said.filter((says) => !/made-up terminal/.test(says));
};
const filesOf = (folder) =>
  readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((one) => one.isFile())
    .map((one) => join(one.parentPath, one.name));

try {
  hc("run", "--bg", "--no-parent", "--name", MARK, "--", "sh", "-c", `echo ${MARK}; exec cat`);
  await sleep(500);
  const real = () =>
      JSON.parse(hc("ls", "--json")).terminals.map(({ address, name, state }) => ({
        address,
        name,
        state,
        says: hc("read", address),
      })),
    realBefore = JSON.stringify(real());
  clip("-i");
  clip("-i", "primary"); // What a middle click pastes here.
  for (const file of planted) utimesSync(file, new Date("2026-01-01"), new Date("2026-06-01"));

  console.log(mock().split("\n")[0]);
  pointer = spawn(...pointerFor(readFileSync(join(made, "try/app.pid"), "utf8").match(/\d+/)[0]), {
    stdio: ["pipe", "pipe", "inherit"],
  });
  await heard();
  await tell("active");

  // Every page, the pages' own copies and links, and the clipboard's keys in a field and in a terminal.
  for (const page of ["home", "agents", "docs", "activity", "analytics"])
    await use(`do tc-docs.page=${page}`, "wait 500");
  await use("do tc-docs.page=home", "wait 400", "click 475,389", "wait 300");
  await use(
    "mod tc-search",
    "wait 500",
    "type nav",
    "key ctrl-a",
    "key ctrl-c",
    "key ctrl-x",
    "key ctrl-v",
    "key ctrl-shift-v",
    "key escape",
  );
  await use("mod tc-search", "wait 500", "type paste", "wait 200", "key enter", "wait 200", "key escape");
  await use("mod tc-search", "wait 500", "type feedback", "wait 200", "key enter", "wait 200", "key escape");
  // Herdr's own pages, which are no panels of ours.
  for (const words of ["Paste", "Send feedback", "Switch layout"])
    await use(
      "do app.palette",
      "wait 500",
      `type ${words}`,
      "key ctrl-v",
      "wait 250",
      "key enter",
      "wait 300",
      "key escape",
    );
  await use("do app.settings", "wait 500", "key ctrl-v", "key escape", "wait 200");
  await use(
    "do tab.new",
    "wait 1200",
    "middle 1200,500",
    "key ctrl-shift-v",
    "key shift-Insert",
    "key ctrl-shift-c",
    "click 1200,500",
  );
  for (const words of [
    "gh pr list",
    "git ls-remote https://github.com",
    "curl http://example.com",
    `cat ${planted[1]}`,
  ])
    await use(`type ${words}`, "key enter", "wait 200");
  check(/gh: made up, so nothing was run/.test(screens()), "what's typed in a terminal there doesn't run");
  // Herdr's own way out of a broken setup, which moves our layout and keys aside.
  await use("key ctrl-alt-shift-Escape", "wait 4000", "key ctrl-shift-v", "wait 200");
  check(status("status").layout === "tc", "its strip is back after Herdr's own reset");
  await use("key ctrl-shift-o", "wait 900", "key ctrl-shift-n", "wait 1200");
  check(!plain().length, `every terminal there is a made-up one ${plain().join(", ")}`);
  await use("type claude hello there", "key enter", "wait 1200");
  await use('do tab.new --argv ["claude","--prompt=hello"]', "wait 1500", "type push it", "key enter", "wait 600");
  await use("do terminal.search", "wait 200", "type a", "key ctrl-v", "key escape");
  const said = screens();
  check(!said.includes(MARK), "no session in the window shows a planted word, pasted or read");
  check(/Made up, so nothing was done/.test(said), "`claude` there is a made-up session");
  // The other days, each of which starts every panel over.
  for (const set of ["crowded", "empty"]) {
    writeFileSync(join(made, "mock/ask.json"), JSON.stringify({ n: Date.now(), set }));
    for (let left = 120; left; left--, await sleep(250)) {
      const now = JSON.parse(readFileSync(join(made, "mock/state.json"), "utf8") || "{}");
      if (now.set === set && !now.busy) break;
      if (left === 1) check(false, `the ${set} day came`);
    }
    await use("do tc-docs.page=docs", "wait 700", "do tc-docs.page=analytics", "wait 700");
  }
  check(status("status").errors?.length === 0, "no panel failed");
  const held = filesOf(made).filter((file) => !/\.(?:sock|png)$/.test(file) && readFileSync(file).includes(MARK));
  check(
    !held.length,
    `nothing the window keeps has a planted word ${held.map((file) => file.slice(made.length)).join(", ")}`,
  );
  pointer.stdin.end();
  pointer.kill();
  pointer = null;
  console.log(mock("close").trim());

  const started = existsSync(calls) ? readFileSync(calls, "utf8").trim() : "";
  check(!started, `no outward program of this computer was started ${started}`);
  check(!came.length, `nothing went out to the internet ${came.join(", ")}`);
  if (hasClip) check(clip("-o") === MARK, "the clipboard still has what was on it");
  else console.log("note: there's no xclip here, so the clipboard isn't checked");
  check(JSON.stringify(real()) === realBefore, "the core and the session that were there are as they were");
  const wereRead = planted.filter((file) => statSync(file).atime > new Date("2026-06-02"));
  if (showsReads) check(!wereRead.length, `no planted file was read ${wereRead.join(", ")}`);
  else console.log("note: this disk doesn't note when a file was read, so that isn't checked");
  check(
    planted.every((file, i) => readFileSync(file, "utf8") === before[i]),
    "no planted file changed",
  );
  check(!existsSync(made), "its folder is gone");
  check(
    readdirSync(join(home, ".local/state/herdr-core")).every((name) => !name.startsWith("try-")),
    "its core is gone",
  );
} finally {
  pointer?.kill();
  if (existsSync(made)) mock("close");
  for (const { address } of JSON.parse(hc("ls", "--json")).terminals) hc("kill", address);
  hc("server", "stop");
  trap.close();
  if (wrong.length) console.log(`Kept to look at: ${home}`);
  else rmSync(home, { recursive: true, force: true });
}
process.exitCode = wrong.length ? 1 : 0;
