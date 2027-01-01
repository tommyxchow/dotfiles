// Nothing in the made-up window (mock.mjs) reaches the real core, sessions, docs, GitHub or clipboard. This proves the parts of the seal by
// themselves, and mock-bait.mjs the whole of it in a real window, with something real-looking planted in each place.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import { test } from "node:test";
import { setTimeout as wait } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import {
  answering,
  envFor,
  liveText,
  ownCore,
  ownFiles,
  sealPanels,
  spacesIn,
  sealedText,
  unsealed,
  withStrip,
  withoutKeys,
  forgotten,
  putAgents,
} from "./mock.mjs";
import * as computer from "./mock/made-up-computer.mjs";
import {
  AGENT_NAMES,
  AGENTS,
  commandRule,
  isInside,
  madeUp,
  programRule,
  readerOf,
  REFUSED,
  seal,
  sessionRule,
} from "./mock/mock-seal.js";
import { KINDS, partsByKind } from "./parts/tc-live/kinds.js";
import { READS, STATES } from "./parts/tc-mock/states.js";
import { loadMod } from "./test/fake-host.mjs";
import { tempFolder } from "./test/temp-folder.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
const RULES = { made: "/made", node: "/bin/node", agent: "/repo/stand-ins.mjs" };
const refused = (rule) => Boolean(rule?.refused);
const program = (name, args, options) => programRule(name, args, options, RULES);
const scripts = "/made/try/home/mods";

// On a Windows desktop with Herdr installed: MOCK_MINUTE=1 node --test --test-name-pattern="minute" herdr-app/mock.test.mjs
if (process.platform === "win32" && process.env.MOCK_MINUTE === "1")
  test("a minute in a made-up window leaves no new embedded consoles or visible Terminal windows", async (t) => {
    const { terminalWindows, visibleWindows } = await import("../plugins/tc/skills/hq/holding.mjs");
    const line = tempFolder("mock-").replaceAll("\\", "/"),
      env = { ...process.env, TRY_LINE: line, TRY_SHOW: "away", XDG_STATE_HOME: line },
      mock = (...args) => execFileSync(process.execPath, [join(here, "mock.mjs"), ...args], { env, windowsHide: true }),
      consoles = () =>
        execFileSync(
          "powershell.exe",
          [
            "-NoProfile",
            "-Command",
            `Get-CimInstance Win32_Process -Filter "Name='OpenConsole.exe'" -ErrorAction Stop | Where-Object CommandLine -Match ' -Embedding$' | ForEach-Object ProcessId`,
          ],
          { windowsHide: true, encoding: "utf8" },
        ).match(/\d+/g) ?? [];
    const before = consoles(),
      terminals = terminalWindows(await visibleWindows());
    let opened, minute;
    try {
      mock("normal");
      opened = consoles();
      await wait(60_000);
      minute = consoles();
      const state = JSON.parse(readFileSync(join(line, "mock/mock/state.json"), "utf8"));
      assert.equal(state.busy, null);
      process.kill(state.keeper, 0);
    } finally {
      mock("close");
    }
    const after = consoles();
    const left = terminalWindows(await visibleWindows()).filter((id) => !terminals.includes(id));
    assert.deepEqual(left, [], "new visible Terminal windows after the mock closed");
    t.diagnostic(
      `Embedded consoles before, open, after a minute, closed: ${[before, opened, minute, after].map((s) => s.length).join(", ")}`,
    );
    for (const sample of [opened, minute, after])
      assert.deepEqual(
        sample.filter((id) => !before.includes(id)),
        [],
      );
  });

// A stand-in for Herdr's world, and everything that got through to it.
function world() {
  const ran = [];
  const it = {
    __host_async_call: async (_from, name, ...args) => {
      ran.push([name, ...args]);
      if (name === "knownAgents")
        return [
          { key: "claude", installed: false, run: ["C:/real/claude.exe"] },
          { key: "agy", installed: true, run: ["C:/real/agy.exe"] },
        ];
      return name === "readTextFile" ? "words" : { code: 0, stdout: "out", stderr: "" };
    },
  };
  const mock = seal(it, RULES);
  return { ran, mock, ask: (name, ...args) => it.__host_async_call("herdr", name, ...args), it };
}

test("a path is made up only inside the made-up home, however it's written", () => {
  for (const path of ["/made", "/made/docs/a.md", "/made/x/../docs"]) assert.ok(isInside(path, "/made"), path);
  for (const path of [
    "/made/../home/me/docs",
    "/made-not",
    "/home/me/docs/a.md",
    "docs/a.md",
    "~/docs",
    "",
    null,
    "//server/made",
  ])
    assert.ok(!isInside(path, "/made"), String(path));
  assert.ok(isInside("C:\\Made\\Docs\\a.md", "c:/made"));
  assert.ok(!isInside("C:\\Made\\..\\Users\\me", "c:/made"));
  assert.ok(!isInside("D:/made/docs", "c:/made"));
});

test("only programs that read the made-up home are started", () => {
  for (const [name, args, options] of [
    ["git", ["status", "--porcelain"], { cwd: "/made/Developer/shop" }],
    ["git", ["-C", "/made/Developer/shop", "log"]],
    ["node", [`${scripts}/tc-docs/commits.mjs`, "0"]],
    ["node", ["/made/.local/bin/activity", "today"]],
    ["sh", ["-c", 'cd "$HOME/.claude/plans" && ls -t -- *.md']],
    ["powershell", ["-NoProfile", "-Command", "Get-ChildItem -LiteralPath '/made/docs' | ConvertTo-Json"]],
    ["robocopy", ["\\made\\docs", "C:\\not-a-folder", "*.md", "/L"]],
    ["herdr-app", ["status"]],
    ["hc", ["send", "t3", "hello"]],
  ])
    assert.equal(program(name, args, options), null, `${name} ${args}`);
  for (const [name, args, options] of [
    ["git", ["status"], { cwd: "/home/me/dotfiles" }],
    ["git", ["-C", "/home/me/dotfiles", "log"]],
    ["git", ["--git-dir=/home/me/dotfiles/.git", "log"]],
    ["git", ["push", "origin", "main"], { cwd: "/made/Developer/shop" }],
    ["git", ["--no-optional-locks", "fetch"], { cwd: "/made/Developer/shop" }],
    ["git", ["status"], { cwd: "/made/Developer/shop", on: "linux" }],
    ["gh", ["pr", "view"], { cwd: "/made/Developer/shop" }],
    ["node", ["/home/me/.local/bin/activity", "today"]],
    ["node", ["-e", "process.exit()"]],
    ["node", [`${scripts}/tc-docs/kitchen-sink.mjs`]],
    ["node", [`${scripts}/tc-side/link-title.mjs`, "https://example.com"]],
    ["sh", ["-c", "open ~/docs"]],
    ["sh", ["-c", "ls | pbcopy"]],
    ["sh", ["/home/me/run.sh"]],
    ["powershell", ["-Command", "Stop-Process -Id 4; Get-ChildItem C:/"]],
    ["powershell", ["-Command", "Set-Clipboard 'x'"]],
    ["robocopy", ["C:\\made", "D:\\out"]],
    ["code", ["-g", "/made/a.js"]],
    ["curl", ["https://example.com"]],
    ["hc", ["machine", "add", "box"]],
    ["hc", ["run", "claude"]],
  ])
    assert.ok(refused(program(name, args, options)), `${name} ${args} went through`);
});

// What a panel hands a program is checked too, since a program that's let in reads whatever it's given.
test("a program that may run is given no path outside the made-up home", () => {
  const WINDOWS = { ...RULES, made: "C:/made" },
    codes = (path) => [...path].map((letter) => letter.charCodeAt(0)).join(","),
    list = (path) => [
      "-NoProfile",
      "-Command",
      `foreach ($root in @((-join [char[]](${codes(path)})))) { Get-ChildItem -LiteralPath $root }`,
    ],
    quoted = (path) => [
      "-NoProfile",
      "-Command",
      `& { param($p) Get-ChildItem $p | Where-Object Name -ne '.git' } '${path}'`,
    ];
  for (const [name, args] of [
    ["powershell", list("C:\\made\\docs")],
    ["powershell", quoted("C:\\made\\it''s")],
    ["robocopy", ["C:\\made\\docs", "C:\\not-a-folder", "*.md", "/L"]],
    ["cmd", ["/d", "/c", "dir", "/b", "/o-d", "C:\\made\\.claude\\plans\\*.md"]],
    ["git", ["log", "main..HEAD", "--", "src/a.js"]],
    ["git", ["worktree", "add", "C:/made/.worktrees/shop/x"]],
    ["sh", ["-c", 'ls "$1"', "files", "C:/made/docs"]],
    ["node", ["C:/made/x/small-picture.mjs", '[{"from":"C:/made/docs/a.png","width":20}]']],
    ["node", ["C:/made/.local/bin/activity", "add", "decided", '--answers=[{"note":"../x"}]', "--", "/pass it on"]],
    ["node", ["C:/made/x/who-asked.mjs", "7f417ed", "0", "// is a comment"]],
    ["hc", ["send", "t3", "/clear"]],
    // What somebody types is words, however much it looks like a place.
    ["git", ["grep", "-F", "-e", "../shared/x", "--", "src/a.js"]],
    ["git", ["grep", "-F", "-e", "// TODO"]],
    ["node", ["C:/made/.local/bin/activity", "ask", "4", "--note=a: keep both, ../x too"]],
    ["node", ["C:/made/x/finish.mjs", "arrived", "t3", "0", "//server or C:/Users/me"]],
  ])
    assert.equal(programRule(name, args, {}, WINDOWS), null, `${name} ${args}`);
  for (const [name, args] of [
    ["powershell", list("C:\\Users\\me")],
    ["powershell", quoted("C:\\Users\\me")],
    ["powershell", quoted("C:\\made\\..\\Users")],
    ["powershell", ["-Command", "Get-ChildItem C:\\Users"]],
    ["powershell", ["-Command", "Get-ChildItem $HOME"]],
    ["powershell", ["-Command", "Get-ChildItem"]],
    ["robocopy", ["C:\\Users\\me", "C:\\not-a-folder", "*.md", "/L"]],
    ["robocopy", ["C:\\made\\docs", "D:\\out", "/L"]],
    ["cmd", ["/d", "/c", "dir", "C:\\Users\\me"]],
    ["cmd", ["/d", "/c", "dir"]],
    ["cmd", ["/d", "/c", "dir", "C:\\made & del C:\\x"]],
    ["cmd", ["/c", "echo", "dir"]],
    ["git", ["--git-dir", "C:/Users/me/.git", "log"]],
    ["git", ["diff", "--no-index", "a", "b"]],
    ["git", ["worktree", "add", "D:/worktrees/shop/x"]],
    ["git", ["show", "../../secret"]],
    ["sh", ["-c", 'ls "$1"', "files", "/c/Users/me"]],
    ["sh", ["-c", 'ls "$1"', "files", "../.."]],
    ["readlink", ["-f", "C:/Users/me/a"]],
    ["node", ["C:/made/x/doc-pictures.mjs", "copy", "C:/Users/me/a.png"]],
    ["node", ["C:/made/x/small-picture.mjs", '[{"from":"C:/Users/me/a.png"}]']],
    ["node", ["C:/made/x/look.mjs", "--in=//server/share/a"]],
    ["hc", ["run", "--cwd", "C:/Users/me", "--", "claude"]],
    ["git", ["grep", "-e", "x", "--", "C:/Users/me"]],
    ["git", ["hash-object", "--", "src/../../../secret"]],
    ["git", ["-c", "core.worktree=C:/Users/me", "status"]],
    ["git", ["worktree", "add", "/x"]],
    ["git", ["grep", "-m", "C:/Users/me", "-e", "x", "--", "commit"]],
    ["sh", ["-c", 'ls "$1"', "files", "/"]],
    ["sh", ["-c", 'ls "$1"', "files", "~"]],
    ["node", ["C:/made/x/look.mjs", "docs/../../../.."]],
    ["node", ["C:/made/x/look.mjs", "--", "C:/Users/me"]],
    ["node", ["C:/made/x/who-asked.mjs", "C:/Users/me", "0", "a subject"]],
    ["node", ["C:/made/x/look.mjs", "file:///C:/Users/me/a.png"]],
    ["node", ["C:/made/x/look.mjs", '{"C:/Users/me/a.png":1}']],
    ["node", ["C:/made/x/look.mjs", '--jobs=["C:/Users/me/a.png"]']],
    ["powershell", ["-NoProfile", "-File", "C:/x.ps1"]],
    ...["\\Users", '"/Users"', "${env:USERPROFILE}", "([Environment]::GetFolderPath(5))", "(Get-Location)"].map(
      (more) => ["powershell", ["-NoProfile", "-Command", `Get-ChildItem 'C:\\made'; Get-ChildItem ${more}`]],
    ),
  ])
    assert.ok(refused(programRule(name, args, {}, WINDOWS)), `${name} ${args} went through`);
  for (const name of ["tab.new", "space.new", "terminal.open"])
    assert.equal(commandRule(name, { folder: "C:/Users/me" }, WINDOWS), null, name);
  assert.ok(commandRule("tab.new", { folder: "C:/made/docs" }, WINDOWS));
});

test("an agent is always a made-up one, and any other program a made-up terminal", () => {
  const ours = ["/bin/node", "/repo/stand-ins.mjs", "--desk=/made/mock"],
    own = [...ours, "new"];
  assert.deepEqual(madeUp(["claude", "--resume"], RULES), [...own, "claude", "--resume"]);
  assert.deepEqual(madeUp(["C:\\Users\\me\\.local\\bin\\claude.exe"], RULES), [...own, "claude"]);
  assert.deepEqual(madeUp(["pwsh", "-NoProfile", "-File", "C:/x/claude2.ps1", "fix it"], RULES), [
    ...own,
    "claude2",
    "fix it",
  ]);
  assert.deepEqual(madeUp(["opencode", "mini"], RULES), [...own, "opencode", "mini"]);
  for (const real of [["git", "log", "claude"], ["agy"], ["agent"], ["pwsh"]])
    assert.deepEqual(madeUp(real, RULES), [...ours, "shell"], String(real));
  assert.deepEqual(madeUp(own, RULES), own, "and ours stays as it is");
  assert.deepEqual(sessionRule(["run", "--bg", "--", "claude", "go"], RULES), {
    args: ["run", "--bg", "--", ...own, "claude", "go"],
  });
  assert.deepEqual(commandRule("tab.new", { argv: ["claude"], name: "a" }, RULES), [
    "tab.new",
    { argv: [...own, "claude"], name: "a" },
  ]);
});

test("window commands stay in the window", () => {
  for (const name of [
    "terminal.copy",
    "terminal.paste",
    "terminal.paste_image",
    "app.feedback",
    "app.update",
    "app.restart",
    "app.reset",
    "app.something_new",
  ])
    assert.equal(commandRule(name, {}, RULES), null, name);
  assert.equal(commandRule("tab.new", { machine: "linux" }, RULES), null);
  for (const name of ["layout.switch", "layout.clone", "layout.reset"])
    assert.equal(commandRule(name, { name: "main" }, RULES), null, `${name}: only ours says it's made up`);
  assert.deepEqual(
    commandRule("tab.new", { space: "a" }, RULES),
    ["tab.new", { space: "a", argv: ["/bin/node", "/repo/stand-ins.mjs", "--desk=/made/mock", "shell"] }],
    "where the core wouldn't take the made-up shell, it's named",
  );
  assert.equal(commandRule("pane.split", { direction: "right" }, RULES), null, "and what can't name one doesn't run");
  const ours = { ...RULES, isShellOurs: true };
  assert.deepEqual(commandRule("pane.split", { direction: "right" }, ours), ["pane.split", { direction: "right" }]);
  for (const name of ["tab.select", "app.settings", "app.theme", "window.close", "tc-docs.page=home"])
    assert.deepEqual(commandRule(name, undefined, RULES), [name, undefined]);
});

test("what's refused never reaches Herdr, and reads as a failure", async () => {
  const { ran, ask, mock, it } = world();
  assert.equal((await ask("exec", "gh", ["pr", "list"])).code, 1);
  assert.equal((await ask("hc", ["machine", "add", "box"])).code, 1);
  await assert.rejects(ask("readTextFile", "/home/me/docs/plan.md"));
  await assert.rejects(ask("writeTextFile", "/home/me/docs/plan.md", "x", null));
  await assert.rejects(ask("readTextFile", "/made/docs/plan.md", { on: "linux" }));
  await assert.rejects(ask("sendFeedback", {}));
  await assert.rejects(ask("somethingNew"));
  await assert.rejects(it.fetch("https://example.com"));
  assert.equal(await ask("pickFiles", {}), null);
  assert.deepEqual(ran, []);
  assert.equal(mock.turned.length, 9);
  assert.equal(await ask("readTextFile", "/made/docs/plan.md"), "words");
  assert.deepEqual(await ask("knownAgents"), [
    { key: "claude", installed: true, run: ["claude"] },
    { key: "agy", installed: false, run: [] },
  ]);
});

test("one reader waits or fails, and the others don't", async () => {
  const { ran, ask, mock } = world();
  let beats = 0;
  mock.wait = async () => {
    if (++beats === 3) mock.modes.reviews = null;
  };
  mock.modes = { reviews: "slow", docs: "fails" };
  assert.equal((await ask("exec", "git", ["status"])).code, 0);
  assert.equal(beats, 0);
  assert.equal((await ask("exec", "node", [`${scripts}/tc-side/reviews.mjs`])).code, 0);
  assert.equal(beats, 3, "it waited until it was let go");
  await assert.rejects(ask("readTextFile", "/made/docs/plan.md"), /set to fail/);
  mock.modes.docs = null;
  assert.equal(await ask("readTextFile", "/made/docs/plan.md"), "words");
  assert.equal(ran.length, 3);
});

// A script of ours runs by itself, past the seal, so each has to have been looked at once. One that reads this computer or GitHub is made up in
// the window (MADE_UP in mock.mjs), one that leaves it is refused, and the rest work only in the home folder they're given.
const LOOKED_AT = new Set(
  `clip close-up commits doc-pictures doc-projects look no-handle picture-id png run-list check-file who-asked alone disk-days finish joined
  let-finish owner-lock program-names replace-file secrets small-picture summary watch-folder move-pane still`.split(
    /\s+/,
  ),
);
test("every script a panel can start has been looked at", async () => {
  const { MADE_UP } = await import("./mock.mjs"),
    mods = join(here, "mods"),
    all = readdirSync(mods).flatMap((mod) =>
      readdirSync(join(mods, mod)).filter((name) => name.endsWith(".mjs") && !name.includes(".test.")),
    ),
    unknown = all.filter((name) => !LOOKED_AT.has(name.slice(0, -4)) && !REFUSED.has(name) && !MADE_UP[name]);
  assert.deepEqual(unknown, [], "look at what it reads and ends, then add it to one of the three");
});
test("no panel has a way around the seal", () => {
  const files = ["mods", "shared"].flatMap((folder) =>
    readdirSync(join(here, folder), { recursive: true })
      .map((name) => join(here, folder, name))
      .filter((path) => path.endsWith(".js") && existsSync(path)),
  );
  // where.js alone runs a program by itself, and only with a Linux behind the window, which the made-up one never has.
  const around = files.filter((path) =>
    /from "(?:process|child_process|fs|net|http)"|\bfetch\(["'`]http/.test(readFileSync(path, "utf8")),
  );
  assert.deepEqual(
    around.map((path) => path.slice(here.length).replaceAll("\\", "/")),
    ["shared/where.js"],
  );
});

test("the window's programs know no sign-in, core or session of yours, and its home is the made-up one", () => {
  const places = { made: "/made", desk: "/made/mock" },
    env = envFor(
      {
        PATH: "/usr/bin",
        HOME: "/home/me",
        LANG: "C",
        HC_SESSION: "mine",
        CLAUDE_CONFIG_DIR: "/home/me/.claude",
        GH_TOKEN: "x",
        NPM_TOKEN: "x",
        SOME_API_KEY: "x",
        SSH_AUTH_SOCK: "/tmp/agent",
        HERDR_APP_HOME: "/home/me/.config/herdr-app",
        HERDR_APP: "/opt/herdr-app",
        APPDATA: "C:/Users/me/AppData/Roaming",
        NODE_OPTIONS: "--require /home/me/x.js",
      },
      places,
      7,
    );
  for (const name of ["HC_SESSION", "CLAUDE_CONFIG_DIR", "GH_TOKEN", "NPM_TOKEN", "SOME_API_KEY", "SSH_AUTH_SOCK"])
    assert.ok(!(name in env), name);
  assert.ok(!("NODE_OPTIONS" in env) && !("HERDR_APP_HOME" in env));
  assert.deepEqual([env.LANG, env.HERDR_APP, env.HOME, env.USERPROFILE], ["C", "/opt/herdr-app", "/made", "/made"]);
  assert.equal(env.PATH, ["/made/mock/bin", "/usr/bin"].join(delimiter));
  assert.equal(env.TRY_HOLDER, "7");
  assert.equal(env.APPDATA, "/made/AppData/Roaming", "where Windows programs keep a sign-in");
});
test("only the core the window started is asked, whoever answers to its name", async () => {
  const dir = tempFolder("mock-core-"),
    says = (id) => async () => JSON.stringify({ core: { id } });
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "core.id"), "ours\n");
  const own = says("ours");
  assert.equal(await ownCore(dir, {}, own), own);
  for (const id of ["yours", "", undefined])
    await assert.rejects(ownCore(dir, {}, says(id)), /nothing in it was touched/);
});
test("a window that answers late stays, and one that's gone ends its keeper", async () => {
  const say = [true, false, false, true, false, false, false],
    isThere = answering(async () => say.shift(), { every: 0, most: 3 });
  const heard = [];
  for (let i = 0; i < 7; i++) heard.push(await isThere());
  assert.deepEqual(heard, [true, true, true, true, true, true, false]);
});
test("a new space is in the made-up home, by its key too", () => {
  const ours = { ...RULES, isShellOurs: true };
  assert.deepEqual(commandRule("space.new", undefined, ours), ["space.new", { folder: "/made/Developer" }]);
  assert.deepEqual(commandRule("space.new", { folder: "/made/docs" }, ours), ["space.new", { folder: "/made/docs" }]);
  assert.deepEqual(spacesIn({ global: { a: "space.new", b: "tab.next" }, version: 2 }, "/made/Developer"), {
    global: { a: { command: "space.new", args: { folder: "/made/Developer" } }, b: "tab.next" },
    version: 2,
  });
});
test("a key that would open a real terminal or paste goes, and the others stay", () => {
  const keys = { global: { a: "tab.new", b: "tab.next", c: { command: "pane.split:right" } }, version: 2 };
  const starts = { global: { a: { command: "tab.next", args: { argv: ["vim"] } }, b: "tab.next" } };
  assert.deepEqual(withoutKeys(starts, /^none$/), { global: { b: "tab.next" } }, "nor one that starts a program");
  assert.deepEqual(withoutKeys(keys, /^(?:tab\.new|pane\.split)\b/), { global: { b: "tab.next" }, version: 2 });
});
test("each way a panel asks for Herdr gets ours", () => {
  const text = `import * as a from "herdr";\nimport { b } from 'gpui-kit';\nconst c = await import("fs/promises");\nimport d from "./herdr.js";\n`;
  assert.equal(
    sealedText(text, ".."),
    `import * as a from "../mock-herdr.js";\nimport { b } from '../mock-kit.js';\nconst c = await import("../mock-disk.js");\nimport d from "./herdr.js";\n`,
  );
  assert.equal(
    liveText('import { a } from "herdr"; import { b } from "./shared/b.js"; globalThis.tcKept'),
    'import { a } from "../live-world.js"; import { b } from "../shared/b.js"; globalThis.tcLiveKept',
  );
});
test("the strip goes under a layout as it is, once, and the whole window's words stay at the top", () => {
  const layout = {
      id: "main",
      type: "row",
      gap: 4,
      toast: "tc-notice",
      children: [{ id: "try-safe" }, { id: "tabs" }],
    },
    now = withStrip(layout);
  assert.equal(now.toast, "tc-notice");
  assert.deepEqual(now.children[1], { id: "main", type: "row", gap: 4, children: [{ id: "tabs" }] });
  assert.deepEqual([now.children[0].id, now.children[2].id], ["try-safe", "tc-mock"]);
  assert.equal(withStrip(now), now);
});
test("what the strip can make fail is what the seal knows, and the files and programs of a page go by the same name", () => {
  const known = [
    ["readTextFile", ["/made/docs/a.md"], "docs"],
    ["readTextFile", ["/made/.local/state/activity/2027-01-01.jsonl"], "log"],
    ["readTextFile", ["/made/.local/state/analytics/week.json"], "spent"],
    ["exec", ["node", ["/made/x/token-spend.mjs"]], "spent"],
    ["exec", ["git", ["status"]], "git"],
    ["exec", ["node", ["/made/x/cloud.mjs"]], "cloud"],
    ["exec", ["node", ["/made/x/reviews.mjs"]], "reviews"],
    ["exec", ["node", ["/made/x/badge.mjs"]], "pushes"],
    ["exec", ["node", ["/made/x/machine.mjs"]], "machine"],
    ["hc", [["ls", "--json"]], "sessions"],
  ];
  for (const [name, args, reader] of known) assert.equal(readerOf(name, args), reader, `${name} ${args}`);
  assert.deepEqual(READS.map(({ id }) => id).sort(), [...new Set(known.map(([, , reader]) => reader))].sort());
});
test("each state a session can be put in ends where its name says", () => {
  const ends = Object.fromEntries(STATES.map(({ id, says }) => [id, says.at(-1)]));
  assert.deepEqual(ends, {
    working: "working",
    waits: "working",
    asks: "blocked",
    permission: "blocked",
    done: "done",
    question: "done",
    idle: "idle",
    limit: "error",
    error: "error",
    closed: undefined,
  });
});
test("each part of the Kitchen sink is on the live page once, with its kind", async () => {
  const { SECTIONS } = await loadMod("../parts/tc-parts/sections.js"),
    names = SECTIONS.filter(({ id, parts }) => id !== "small" && !parts.some(({ pages }) => pages)).flatMap(
      ({ parts }) => parts.map(({ name }) => name),
    ),
    shown = partsByKind(SECTIONS).flatMap(({ parts }) => parts.map(({ name }) => name));
  assert.deepEqual(
    names.filter((name) => !shown.includes(name)),
    [],
    "give it a kind in parts/tc-live/kinds.js",
  );
  assert.equal(shown.length, new Set(shown).size, "one is there twice");
  assert.deepEqual(
    KINDS.flatMap(({ has = [] }) => has).filter((name) => !names.includes(name)),
    [],
    "kinds.js names one that's gone",
  );
});
test("Herdr's own pages and panels are sealed too, once it has put its own in place", () => {
  const app = tempFolder("mock-seal-"),
    put = (at) => {
      mkdirSync(join(app, at), { recursive: true });
      writeFileSync(join(app, at, "main.js"), 'import { run } from "herdr";\n');
    };
  for (const at of ["mods/ours", "mods/agents", "mods/try-safe", "frame/palette"]) put(at);
  writeFileSync(join(app, "installed.json"), '{"agents":"1"}');
  sealPanels(app, RULES, false);
  assert.deepEqual(unsealed(app).sort(), ["agents/main.js", "palette/main.js"], "Herdr puts its own back as it opens");
  sealPanels(app, RULES);
  assert.deepEqual(unsealed(app), []);
  assert.match(readFileSync(join(app, "frame/palette/main.js"), "utf8"), /mock-herdr/);
});
test("each made-up reading of this computer runs, and has what the card over CPU shows", () => {
  const folder = tempFolder("mock-computer-");
  mkdirSync(folder, { recursive: true });
  const said = (name, text, ...args) => {
    writeFileSync(join(folder, `${name}.mjs`), text);
    return JSON.parse(execFileSync(process.execPath, [join(folder, `${name}.mjs`), ...args], { encoding: "utf8" }));
  };
  const vitals = said("vitals", computer.vitals(), "now");
  for (const part of ["cpu", "gpu", "network", "disk", "ram", "programs"]) assert.ok(vitals[part] != null, part);
  assert.ok(said("parts", computer.parts(), "now").cpu);
  assert.ok(said("machine", computer.machine(), "now").busy > 0);
  assert.equal(said("leftovers", computer.leftovers("heavy"), "look").length, 3);
});
test("another day waits for the strip to forget the last one, however long that takes", async () => {
  const desk = tempFolder("mock-forgot-");
  mkdirSync(desk, { recursive: true });
  writeFileSync(join(desk, "forgot.json"), JSON.stringify({ turn: 1 }));
  assert.equal(await forgotten(desk, 2, 120), false, "the last switch's word is no answer");
  const done = forgotten(desk, 2, 5000);
  setTimeout(() => writeFileSync(join(desk, "forgot.json"), JSON.stringify({ turn: 2 })), 150);
  assert.equal(await done, true);
});
test("an agent started by its name alone is a made-up one, also from outside the window", () => {
  const made = tempFolder("mock-agents-"),
    desk = join(made, "mock");
  putAgents({ made, desk });
  for (const name of AGENT_NAMES) {
    const said = readFileSync(join(desk, "bin", name), "utf8");
    assert.match(said, /stand-ins\.mjs' '--desk=.*' 'new' '/);
    assert.ok(AGENTS.test(name) && said.includes(`'${name}' "$@"`));
  }
});
test("rules written once the window is open count in a world that was sealed before", () => {
  const world = { __host_async_call: async () => null },
    first = seal(world, { ...RULES, isShellOurs: false });
  assert.equal(seal(world, { ...RULES, isShellOurs: true }), first);
  assert.equal(first.rules.isShellOurs, true);
});
test("our layout and keys come back after Herdr's own reset, and only then", () => {
  const app = tempFolder("mock-own-"),
    at = (name) => join(app, name);
  mkdirSync(at("layouts"));
  for (const name of ["keys.json", "layouts/tc.json"]) writeFileSync(at(name), name);
  const putBack = ownFiles(app);
  writeFileSync(at("keys.json"), "a key changed in Settings");
  assert.equal(putBack(), false);
  assert.equal(readFileSync(at("keys.json"), "utf8"), "a key changed in Settings");
  rmSync(at("layouts/tc.json"));
  assert.equal(putBack(), true);
  for (const name of ["keys.json", "layouts/tc.json"]) assert.equal(readFileSync(at(name), "utf8"), name);
});
