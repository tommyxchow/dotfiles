// Nothing in the made-up window (mock.mjs) reaches the real core, sessions, docs, GitHub or clipboard. This proves the parts of the seal by
// themselves, and mock-bait.mjs the whole of it in a real window, with something real-looking planted in each place.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  answering,
  envFor,
  liveText,
  ownFiles,
  sealPanels,
  sealedText,
  unsealed,
  withStrip,
  withoutKeys,
} from "./mock.mjs";
import { commandRule, isInside, madeUp, programRule, readerOf, REFUSED, seal, sessionRule } from "./mock/mock-seal.js";
import { KINDS, partsByKind } from "./parts/tc-live/kinds.js";
import { READS, STATES } from "./parts/tc-mock/states.js";
import { loadMod } from "./test/fake-host.mjs";
import { tempFolder } from "./test/temp-folder.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
const RULES = { made: "/made", node: "/bin/node", agent: "/repo/stand-ins.mjs" };
const refused = (rule) => Boolean(rule?.refused);
const program = (name, args, options) => programRule(name, args, options, RULES);
const scripts = "/made/try/home/mods";

// A stand-in for Herdr's world, and everything that got through to it.
function world() {
  const ran = [];
  const it = {
    __host_async_call: async (_from, name, ...args) => {
      ran.push([name, ...args]);
      if (name === "knownAgents") return [{ key: "claude", installed: false, run: ["C:/real/claude.exe"] }];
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
    ["powershell", ["-NoProfile", "-Command", "Get-ChildItem -LiteralPath 'C:/made' | ConvertTo-Json"]],
    ["robocopy", ["C:\\made\\docs", "C:\\not-a-folder", "*.md", "/L"]],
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

test("an agent is always a made-up one", () => {
  const own = ["/bin/node", "/repo/stand-ins.mjs", "new"];
  assert.deepEqual(madeUp(["claude", "--resume"], RULES), [...own, "claude", "--resume"]);
  assert.deepEqual(madeUp(["C:\\Users\\me\\.local\\bin\\claude.exe"], RULES), [...own, "claude"]);
  assert.deepEqual(madeUp(["pwsh", "-NoProfile", "-File", "C:/x/claude2.ps1", "fix it"], RULES), [
    ...own,
    "claude2",
    "fix it",
  ]);
  assert.deepEqual(madeUp(["opencode", "mini"], RULES), [...own, "opencode", "mini"]);
  const plain = ["git", "log", "claude"];
  assert.equal(madeUp(plain, RULES), plain);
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
    ["tab.new", { space: "a", argv: ["/bin/node", "/repo/stand-ins.mjs", "shell"] }],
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
  assert.deepEqual(await ask("knownAgents"), [{ key: "claude", installed: true, run: ["claude"] }]);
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
test("a window that answers late stays, and one that's gone ends its keeper", async () => {
  const say = [true, false, false, true, false, false, false],
    isThere = answering(async () => say.shift(), { every: 0, most: 3 });
  const heard = [];
  for (let i = 0; i < 7; i++) heard.push(await isThere());
  assert.deepEqual(heard, [true, true, true, true, true, true, false]);
});
test("a key that would open a real terminal or paste goes, and the others stay", () => {
  const keys = { global: { a: "tab.new", b: "tab.next", c: { command: "pane.split:right" } }, version: 2 };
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
