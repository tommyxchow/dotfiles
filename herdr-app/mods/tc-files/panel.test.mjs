import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import fsPromises from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { join } from "node:path";
import { host, changeShown, loadMod, style, kids, find, findAll, text, theme } from "../../test/fake-host.mjs";
import { tempFolder } from "../../test/temp-folder.mjs";
import { InputState } from "../../test/fake-modules/gpui-base.mjs";
import { dress } from "../../shared/look.js";

const cx = {
  timer: { every() {}, after() {} },
  theme: () => ({ typography: { mono: "Nordwand Mono", mono_md: { size: 13 } } }),
  spawn() {},
  notify() {},
  stop_propagation() {},
  focus_handle: () => ({}),
};

async function render(props, state = {}) {
  host.reset({ props, ...state });
  const { default: Panel } = await loadMod("tc-files/main.js");
  const panel = new Panel();
  panel.init(props, cx);
  return panel.render(undefined, cx);
}

test("a tab starts on the folder it was opened from, once, and the panel at the side doesn't take that", async () => {
  const given = () => ({ "tc-files.tabFrom": { cwd: "C:/repos/web", on: null, target: "k1", at: Date.now() } }),
    space = [{ id: "s1", name: "api", active: true, folder: "C:/repos/api", tabs: [{ id: "tb1" }] }];
  const on = {
    spaces: space,
    panes: [{ pane: "p1", tab: "tb1", mod: "tc-files" }],
    focused: { tab: "tb1", pane: "p1" },
  };
  const start = async (props, shared) => {
    host.reset({ props, ...on, shared });
    const { default: Panel } = await loadMod("tc-files/main.js"),
      panel = new Panel();
    panel.init(props, cx);
    return panel.location().cwd;
  };
  assert.equal(await start({}, given()), "C:/repos/web");
  assert.equal(host.state.shared["tc-files.tabFrom"], null);
  assert.equal(await start({ bare: true }, given()), "C:/repos/api");
  assert.equal(
    await start({}, { "tc-files.tabFrom": { cwd: "C:/repos/web", at: Date.now() - 60_000 } }),
    "C:/repos/api",
    "one left over from a tab that never opened",
  );
});

// Live agents, one per checkout under C:/repos, with each checkout already found.
function agentsIn(...sessions) {
  return {
    terminals: sessions.map(({ address, title, started, status = "idle" }) => ({
      address,
      state: "live",
      report: {},
      program: { key: "claude", name: "Claude Code", agent: true },
      cwd: `C:/repos/${address}`,
      title,
      created_ms: started,
      status,
    })),
    localStorage: {
      roots: JSON.stringify(
        sessions.map(({ address }) => [JSON.stringify([null, `C:/repos/${address}`]), `C:/repos/${address}`]),
      ),
    },
  };
}
async function panelWith(state) {
  host.reset({ props: { bare: true }, ...state });
  const { default: Panel } = await loadMod("tc-files/main.js");
  const panel = new Panel();
  panel.init({ bare: true }, cx);
  return panel;
}
// Opened the way a press opens it, through the popover, then shut again.
const openMenu = (panel, menu) => {
  find(panel.render(cx), menu.id).handlers.on_open_change(true, cx);
  const root = panel.render(cx);
  menu.open = false;
  return root;
};
const rowIds = (root, menu) =>
  kids(find(root, `${menu}-rows`)).map((row) => kids(row).find((n) => n.elementId).elementId);

test("picking a session shows it with a pin and closes the menu, and Follow the active pane lets go", async () => {
  const panel = await panelWith({
    ...agentsIn({ address: "t1", title: "✳ First", started: 1 }, { address: "t2", title: "✳ Second", started: 2 }),
    focused: { terminal: "t1", cwd: "C:/repos/t1" },
  });
  const checked = () => {
    const root = openMenu(panel, panel.picker.menu);
    return rowIds(root, "session-menu").filter(
      (id) => findAll(find(root, id), (n) => n.kind === "svg" && n.arg.endsWith("/check.svg")).length,
    );
  };
  const button = () => find(panel.render(cx), "session-menu-button"),
    pinned = () => findAll(button(), (n) => n.kind === "svg" && n.arg.endsWith("/pin-fill.svg")).length === 1;
  const pick = (id) => {
    panel.picker.menu.open = true;
    find(panel.render(cx), id).handlers.on_click({}, cx);
  };
  assert.equal(text(button()), "First", "following the focused pane");
  assert.equal(pinned(), false);
  assert.deepEqual(checked(), ["session-follow"]);

  pick("session-t2");

  assert.equal(panel.pinned, "t2");
  assert.equal(panel.picker.menu.open, false);
  assert.equal(text(button()), "Second");
  assert.equal(pinned(), true);
  assert.deepEqual(checked(), ["session-t2"]);
  assert.equal(button().tip, "Stays on this session\nSecond, in t2");

  pick("session-follow");
  assert.equal(panel.pinned, null);
  assert.equal(text(button()), "First");
});

test("the arrow keys walk a menu's rows, wrapping at both ends, and Enter picks one", async () => {
  const panel = await panelWith(
    agentsIn({ address: "t1", title: "✳ First", started: 1 }, { address: "t2", title: "✳ Second", started: 2 }),
  );
  const menu = panel.picker.menu;
  menu.setOpen(true, cx);
  const list = () => find(panel.render(cx), "session-menu-list");
  const press = (key) => list().handlers.on_key_down({ key }, cx);
  assert.equal(style(list(), "track_focus"), menu.handle, "the open list holds the keyboard");

  press("enter");
  assert.equal(menu.open, true, "with no row chosen, Enter does nothing");
  press("up");
  assert.equal(
    style(find(panel.render(cx), "session-t2"), "bg"),
    dress(theme()).selected,
    "up starts from the last row",
  );
  press("down");
  press("down");
  press("enter");

  assert.equal(panel.pinned, "t1");
  assert.equal(menu.open, false);
});

test("Enter follows the highlighted session when another ends, and picks nothing if that session ends", async () => {
  const panel = await panelWith(
    agentsIn(
      { address: "t1", title: "✳ First", started: 1 },
      { address: "t2", title: "✳ Same", started: 2 },
      { address: "t3", title: "✳ Same", started: 3 },
    ),
  );
  const open = () => find(panel.render(cx), "session-menu").handlers.on_open_change(true, cx);
  const press = (key) => find(panel.render(cx), "session-menu-list").handlers.on_key_down({ key }, cx);
  open();
  press("up");
  press("up");
  host.state.terminals.shift();
  press("enter");
  assert.equal(panel.pinned, "t2");

  open();
  press("down");
  press("down");
  host.state.terminals.shift();
  press("enter");
  assert.ok(find(panel.render(cx), "session-menu-list"), "the replacement needs a fresh choice");
  press("up");
  press("enter");
  assert.equal(panel.pinned, "t3");
});

test("narrowing Files keeps the keyboard on the same View switch when Files and Search move into the menu", async () => {
  const panel = await panelWith(agentsIn({ address: "t1", title: "✳ A long session name", started: 1 }));
  panel.width = 600;
  panel.viewMenu.setOpen(true, cx);
  find(panel.render(cx), "view-menu-list").handlers.on_key_down({ key: "up" }, cx);
  panel.width = 240;
  const list = find(panel.render(cx), "view-menu-list");
  assert.ok(find(list, "view-search"));
  assert.equal(style(find(list, "show-ignored"), "bg"), dress(theme()).selected);
});

test("Ignored files is on while they show, and turning it off hides them", async () => {
  const panel = await panelWith({});
  panel.viewMenu.open = true;
  const row = () => find(panel.render(cx), "show-ignored");
  assert.equal(isOn(row()), true);

  row().handlers.on_click({}, cx);

  assert.deepEqual([isOn(row()), panel.hideIgnored, localStorage.getItem("hideIgnored")], [false, true, "true"]);
});
// Whether a menu row's switch draws on: the knob at the right, on the accent color.
const isOn = (row) =>
  findAll(row, (n) => style(n, "bg") === theme().picked && style(n, "justify_end") === true).length === 1;

// A panel showing C:/repos/api's tree, as a finished refresh leaves it.
async function panelOnRepo(state = {}) {
  host.reset({ props: { bare: true }, ...state });
  const { default: Panel } = await loadMod("tc-files/main.js");
  const panel = new Panel();
  panel.init({ bare: true }, cx);
  Object.assign(panel, { root: "C:/repos/api", on: null, isRepo: true, loading: false, context: { key: panel.key() } });
  return panel;
}

test("a list or a folder that couldn't be read can be tried again", async () => {
  const panel = await panelOnRepo(),
    asked = [];
  panel.quick = "mod";
  panel.list = { context: panel.context, at: Date.now(), paths: [], failed: true };
  panel.loadList = () => {};
  find(panel.render(cx), "quick-again").handlers.on_click({}, cx);
  assert.equal(panel.list, null, "or the wait between two tries would hold it");
  panel.quick = "";
  panel.entries = new Map();
  panel.error = "Error: access is denied";
  panel.refresh = () => asked.push("folder");
  assert.ok(text(panel.render(cx)).includes("Couldn't read this folderaccess is denied"));
  find(panel.render(cx), "files-again").handlers.on_click({}, cx);
  assert.deepEqual(asked, ["folder"]);
});

test("a file opened from Changes' file header goes back to Changes, on the same session and file", async () => {
  const panel = await panelOnRepo({
    terminals: [
      { address: "t1", state: "live", agent: "claude", cwd: "C:/repos/api", name: "fix-nav", status: "idle" },
    ],
  });
  panel.pinned = "t1";
  panel.context = { key: panel.key() };
  host.state.shared["tc-files.open"] = {
    pinned: "t1",
    location: { cwd: "C:/repos/api", on: null },
    root: "C:/repos/api",
    path: "src/a.js",
    line: 4,
    from: "changes",
    revealed: false,
    at: Date.now(),
  };
  const back = find(panel.render(cx), "file-back");

  assert.equal(back.tip, "Back to changes");

  panel.goBack(cx);

  assert.equal(panel.file, null);
  assert.equal(host.state.shared["tc-changes.back"].path, "src/a.js");
  assert.equal(host.state.shared["tc-changes.back"].pinned, "t1");
  assert.deepEqual(host.ran.at(-1), ["layout.select", { stack: "panel-body", child: "changes" }]);
});

test("a file from a link is read from this computer, whatever folder is shown, and the pinned session stays", async () => {
  const reads = [],
    panel = await panelOnRepo({
      terminals: [
        { address: "mini:t1", state: "live", agent: "claude", cwd: "/srv/api", name: "fix-nav", status: "idle" },
      ],
      machines: [{ name: "mini" }],
      readTextFile: async (path, how) => {
        reads.push([path, how?.on ?? null]);
        return "one\ntwo\n";
      },
    });
  panel.pinned = "mini:t1";
  Object.assign(panel, { root: "/srv/api", on: "mini", context: { key: panel.key() } });
  const link = { root: "C:/repos/api/src", path: "a.js", line: 2, from: "link" };
  host.state.shared["tc-files.open"] = { ...link, at: Date.now() };
  const jobs = [];
  panel.takeHandoff({ ...cx, spawn: (run) => void jobs.push(run({ ...cx, sleep: async () => {} })) });
  await Promise.all(jobs);
  assert.deepEqual(reads[0], ["C:/repos/api/src/a.js", null]);
  assert.deepEqual([panel.pinned, panel.file.path, panel.file.line], ["mini:t1", "C:/repos/api/src/a.js", 2]);
  const { exec } = host.state;
  let ran = null;
  host.state.exec = async (_cmd, _args, how) => ((ran = how), { code: 0, stdout: "", stderr: "" });
  panel.openInEditor({ ...cx, spawn: (run) => void run(cx) });
  assert.equal(ran.cwd, "C:/repos/api/src", "the other machine's folder isn't here to start it in");
  host.state.exec = exec;

  Object.assign(panel, { root: "C:\\repos\\api" });
  host.state.shared["tc-files.open"] = { ...link, at: Date.now() };
  panel.takeHandoff(cx);
  assert.equal(panel.file.path, "src/a.js", "in the folder shown it's named from there");
});

test("a file from Changes opens at the heading its link names", async () => {
  const panel = await panelOnRepo({ readTextFile: async () => "# One\n\nWords.\n\n## Steps\n\nMore.\n" }),
    went = [];
  Object.assign(panel, { root: "C:/repos/api", context: { key: panel.key() } });
  panel.goToSection = async (link) => went.push(link);
  host.state.shared["tc-files.open"] = {
    root: "C:/repos/api",
    path: "next.md",
    section: "#steps",
    from: "changes",
    at: Date.now(),
  };
  const jobs = [];
  panel.takeHandoff({ ...cx, spawn: (run) => void jobs.push(run({ ...cx, sleep: async () => {} })) });
  await Promise.all(jobs);
  assert.deepEqual(went, ["#steps"]);
});

const at = (path, part) => [...part].map((_, i) => path.lastIndexOf(part) + i);

test("a file with more matches than the 20 a search lists reads 20+, and so does the total", async () => {
  // git grep --count says big.txt has 4,200 matches; its lines come back capped at 20.
  const lines = (path, n) => Array.from({ length: n }, (_, i) => `${path}\u0000${i + 1}\u0000an e here\n`).join("");
  const panel = await panelOnRepo({
    exec: async (_cmd, args) => ({
      code: 0,
      stderr: "",
      stdout: args.includes("--count")
        ? "big.txt\u00004200\nsmall.txt\u00003\n"
        : lines("big.txt", 20) + lines("small.txt", 3),
    }),
  });
  const tasks = [];
  const running = { ...cx, spawn: (fn) => tasks.push(fn(running)) };
  panel.context.cwd = "C:/repos/api";
  panel.view = "search";
  panel.query = "e";

  panel.search(running);
  await Promise.all(tasks);
  const [big, small] = panel.results.rows.filter((row) => row.group).map((row) => panel.searchRow(row, theme(), 12));

  assert.equal(text(kids(big).at(-1)), "20+");
  assert.equal(text(kids(small).at(-1)), "3");
  assert.ok(text(find(panel.render(cx), "search-text")).includes("23+ results in 2 files"));
});

// Opens src/app.min.js in the preview, running the read that show() starts.
async function previewPanel(state = {}) {
  const panel = await panelOnRepo({
    readTextFile: async () => `export const a=1;${"function f(n){return n*2}".repeat(40)}\n`,
    ...state,
  });
  panel.width = 440;
  let read;
  panel.show(
    { path: "src/app.min.js" },
    {
      ...cx,
      spawn: (task) => {
        read = task({ ...cx, sleep: async () => {} });
      },
    },
  );
  await read;
  return panel;
}

test("the preview wraps long lines by default, and the View menu turns it off for every panel", async () => {
  const panel = await previewPanel();
  panel.viewMenu.open = true;
  const row = () => find(panel.render(cx), "wrap-lines");

  assert.equal(panel.code.wraps, true, "a new preview starts wrapped");
  assert.equal(isOn(row()), true);

  row().handlers.on_click({}, cx);

  assert.equal(host.state.shared["tc.wrapLines"], false, "the setting Changes reads too");
  assert.equal(isOn(row()), false);
  assert.equal(panel.code.wraps, false, "the open preview stops wrapping on the draw a shared change brings");
});

test("Escape over a clipped path closes its preview before leaving Files", async () => {
  const panel = await previewPanel(),
    waits = [];
  panel.handle.focus = () => {};
  panel.width = 200;
  const context = {
    ...cx,
    timer: {
      ...cx.timer,
      after(ms, fn) {
        waits.push(fn);
      },
    },
  };
  const draw = () => panel.render(context),
    path = () => find(draw(), "file-path")?.tipLayer;
  path().handlers.on_mouse_move(
    { position: { x: 20, y: 12 }, bounds: { x: 0, y: 0, width: 100, height: 24 } },
    context,
  );
  for (let i = 0; i < 3; i++) {
    for (const fn of waits.splice(0)) fn(context);
    draw();
  }
  assert.ok(find(path(), "file-path-tip-over"));
  find(draw(), "files").handlers.on_key_down({ key: "escape", keystroke: "escape" }, context);
  assert.ok(path(), "the file stays open");
  assert.ok(!find(path(), "file-path-tip-over"));
});
test("the path over a file has a tooltip only where it's cut", async () => {
  const panel = await previewPanel();

  assert.ok(!find(panel.render(cx), "file-path").tip);

  panel.width = 200;
  assert.equal(find(panel.render(cx), "file-path").tip, "app.min.js\nsrc");
});

// ---- a Markdown file as a page

const README = [
  "# Api",
  "",
  "Start here, or see [the guide](docs/guide.md).",
  "",
  "## Install",
  "",
  "Run `pnpm i`.",
  "",
  "## Deploy",
  "",
  "Push to main.",
].join("\n");

// A panel over C:/repos/api whose files are `files`, and `run` to wait for what a call started.
async function docPanel(files) {
  const panel = await panelOnRepo({ readTextFile: async (path) => files[path.replaceAll("\\", "/")] ?? null });
  panel.width = 440;
  sizes = new Map();
  const opened = [];
  const run = async (call) => {
    const tasks = [],
      started = (task) => {
        const done = task(page);
        tasks.push(done);
        return done;
      };
    const page = {
      ...cx,
      open_url: (url) => {
        if (!/^https?:\/\//.test(url)) throw new Error("expects an absolute HTTP(S) URL");
        opened.push(url);
      },
      sleep: async () => {},
      spawn: started,
    };
    call(page);
    for (let i = 0; i < tasks.length; i++) await tasks[i];
  };
  return { panel, run, opened, draw: () => panel.render(cx) };
}
// The Markdown a page draws, piece by piece, after its title.
// A page's text, without its headings.
const pieces = (root) => findAll(root, (n) => n.kind === "text_view" && !n.arg.id.endsWith("-words")).map(text);
const pieceAt = (root, i) => find(root, findAll(root, (n) => String(n.elementId).startsWith("piece-"))[i].elementId);
test("a real folder is listed by the program it's listed with here, on Windows with what's in its folders too", async () => {
  const windows = process.platform === "win32",
    dir = tempFolder("tc-files-it's-"),
    names = (entries) => entries.map((entry) => entry.name);
  for (const folder of ["empty", "one", "it's [x]", ".git"]) mkdirSync(join(dir, folder));
  for (const file of ["a.js", "one/only.js", "it's [x]/b.js", "it's [x]/c.js"]) writeFileSync(join(dir, file), "");
  const exec = (cmd, args) =>
    new Promise((resolve) =>
      execFile(cmd, args, (error, stdout, stderr) => resolve({ code: error ? 1 : 0, stdout, stderr })),
    );
  const panel = await panelOnRepo({
      exec,
      window: { platform: windows ? "windows" : "macos", visible: true, active: true },
    }),
    context = { ...panel.context, cwd: dir.replaceAll("\\", "/"), on: null };
  panel.context = context;
  await panel.loadFolder("", context);
  const [first, ...rest] = panel.entries.get("");
  assert.deepEqual(names([first, ...rest]), ["empty", "it's [x]", "one", "a.js"]);
  assert.deepEqual(
    [first, ...rest].map((entry) => entry.dir),
    [true, true, true, false],
  );
  assert.deepEqual(
    [first, ...rest].map((entry) => entry.inside && names(entry.inside)),
    windows ? [[], ["b.js", "c.js"], ["only.js"], undefined] : [undefined, undefined, undefined, undefined],
  );
});

// Herdr's own folder reading calls every link a file, so the listing has to look behind one.
test("a link to a folder is listed as a folder, by any name, and one to nowhere as a file", async () => {
  const windows = process.platform === "win32",
    dir = tempFolder("tc-files-links-"),
    link = (to, from) => symlinkSync(join(dir, to), join(dir, from), windows ? "junction" : "dir");
  for (const folder of ["real", "gone", "node_modules"]) mkdirSync(join(dir, folder));
  for (const file of ["real/in.js", "LICENSE", "a.js"]) writeFileSync(join(dir, file), "");
  link("real", "linked");
  link("real", "three.js");
  link("real", "node_modules/cart.js");
  let programs = 0;
  const exec = (cmd, args) => {
    programs++;
    return new Promise((resolve) =>
      execFile(cmd, args, (error, stdout, stderr) => resolve({ code: error ? 1 : 0, stdout, stderr })),
    );
  };
  const panel = await panelOnRepo({
      exec,
      window: { platform: windows ? "windows" : "macos", visible: true, active: true },
    }),
    context = { ...panel.context, cwd: dir.replaceAll("\\", "/"), on: null };
  panel.context = context;
  const listed = async (path) => {
    if (path) panel.folders.add(path);
    await panel.loadFolder(path, context);
    return Object.fromEntries(panel.entries.get(path).map((entry) => [entry.name, entry.dir]));
  };
  const files = { "a.js": false, LICENSE: false },
    folders = { gone: true, linked: true, node_modules: true, real: true, "three.js": true };

  assert.deepEqual(await listed(""), { ...folders, ...files });
  assert.deepEqual(await listed("node_modules"), { "cart.js": true });
  if (windows) assert.equal(programs, 0, "and it takes no program");

  link("gone", "nowhere");
  rmSync(join(dir, "gone"), { recursive: true });
  const { gone, ...left } = folders;
  assert.deepEqual(await listed(""), { ...left, ...files, nowhere: false });
});

// Herdr refuses the 1025th thing all our panels wait for, in whichever of them it is.
test("a refresh of many open folders asks about a hundred things at a time, and lists them all", async () => {
  const dir = tempFolder("tc-files-many-"),
    open = ["a", "b", "c", "d", "e", "f"];
  for (const one of open)
    for (let i = 0; i < 40; i++) {
      mkdirSync(join(dir, one, `in${i}`), { recursive: true });
      for (const file of ["LICENSE", "Makefile", "run"]) writeFileSync(join(dir, one, `in${i}`, file), "");
    }
  const panel = await panelOnRepo({
      exec: async () => ({ code: 1, stdout: "", stderr: "" }),
      window: { platform: "windows", visible: true, active: true },
      spaces: [{ id: "s1", folder: dir.replaceAll("\\", "/"), active: true, tabs: [] }],
    }),
    real = fsPromises.readdir;
  let asked = 0,
    most = 0;
  const counted = mock.method(fsPromises, "readdir", async (...args) => {
    most = Math.max(most, ++asked);
    return real(...args).finally(() => asked--);
  });
  syncBuiltinESMExports();
  try {
    panel.root = dir.replaceAll("\\", "/");
    panel.context = { key: panel.key(), cwd: panel.root, on: null, dirtyAt: Date.now(), watch: { root: panel.root } };
    panel.folders = new Set(open);
    const looking = [],
      page = { ...cx, sleep: async () => {}, spawn: (task) => looking.push(task(page)) };
    panel.refresh(page);
    await Promise.all(looking);
  } finally {
    counted.mock.restore();
    syncBuiltinESMExports();
  }
  for (const one of open) {
    const inside = panel.entries.get(one).map((entry) => entry.inside?.length);
    assert.deepEqual(inside, Array(40).fill(3), one);
  }
  assert.ok(most > 10 && most <= 100, `${most} at once`);
});

test("a folder whose files came with the listing it's in opens at the press, once, and then has its own", async () => {
  const { panel } = await docPanel({}),
    after = [],
    own = { ...cx, timer: { every() {}, after: (_ms, fn) => after.push(fn) }, spawn: (fn) => fn(own) },
    late = Promise.withResolvers();
  const file = (name) => ({ name, dir: false }),
    under = () => panel.treeRows().map((row) => row.path);
  panel.entries.set("", [{ name: "src", dir: true, inside: [file("b.js"), file("a.js")] }, file("z.js")]);
  panel.loadFolder = async (path) => {
    await late.promise;
    panel.entries.set(path, [file("a.js"), file("b.js"), file("c.js")]);
  };
  Object.assign(panel.treeScroll, { y: 0, viewport: 280 });
  const t = panel.motion.on(theme(), null),
    opening = () => find(panel.filesView(t), "folder-src-fold");

  panel.toggle("src", own);
  assert.ok(opening(), "along with its arrow");
  assert.deepEqual(under(), ["src", "src/a.js", "src/b.js", "z.js"]);
  after.splice(0).forEach((fn) => fn(own));
  late.resolve();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(opening(), null, "it's open, so it doesn't open again");
  assert.deepEqual(under(), ["src", "src/a.js", "src/b.js", "src/c.js", "z.js"]);
});

// Tells the page how tall each of its pieces drew, as Herdr does: only when an id's size isn't what it last was.
let sizes = new Map();
const measure = (root, height) =>
  findAll(root, (n) => String(n.elementId).startsWith("piece-")).forEach((n) => {
    if (sizes.get(n.elementId) !== height) n.handlers.on_size_change({ width: 400, height }, cx);
    sizes.set(n.elementId, height);
  });

// The same folders as above, for a panel `width` wide, and the paths it read on the way to a file.
async function treePanel(width) {
  const made = await docPanel({ "C:/repos/api/src/deep/a.js": "a();", "C:/repos/api/src/z.js": "z();" }),
    { panel } = made,
    read = [];
  const listing = {
    "": [{ name: "src", dir: true }],
    src: [
      { name: "deep", dir: true },
      { name: "z.js", dir: false },
    ],
    "src/deep": [{ name: "a.js", dir: false }],
  };
  panel.loadFolder = async (path) => {
    read.push(path);
    panel.entries.set(path, listing[path] ?? []);
  };
  panel.width = width;
  return { ...made, read };
}

test("no file moves under the pointer when one is added or deleted: the tree is read again once it leaves", async () => {
  const { panel, draw } = await treePanel(830);
  await panel.loadFolder("");
  let asked = 0;
  panel.refresh = () => asked++;
  panel.loading = false;
  const list = () => findAll(draw(), (n) => n.elementId?.endsWith("-rows") && n.handlers.on_mouse_move)[0].handlers,
    due = () => {
      Object.assign(panel.context, { dirtyAt: 1, watchAt: 0 });
      asked = 0;
      panel.refreshIfDue(cx);
      return asked;
    };
  assert.equal(due(), 1);
  list().on_mouse_move({}, cx);
  assert.equal(due(), 0);
  list().on_hover(false, cx);
  assert.equal(due(), 1);
});

test("a file found by a look that was already under way comes once the pointer has left the tree", async () => {
  const { panel, draw } = await treePanel(830),
    load = panel.loadFolder;
  await load("");
  host.state.exec = async () => ({ code: 1, stdout: "", stderr: "" });
  host.state.spaces = [{ id: "s1", folder: "C:/repos/api", active: true, tabs: [] }];
  panel.context.key = panel.key();
  let listed,
    placed = 0;
  panel.listFolder = () => new Promise((done) => (listed = done));
  panel.loadFolder = async () => placed++;
  const list = () => findAll(draw(), (n) => n.elementId?.endsWith("-rows") && n.handlers.on_mouse_move)[0].handlers,
    turn = () => new Promise(setImmediate);
  panel.loading = false;
  Object.assign(panel.context, { dirtyAt: Date.now(), touched: undefined, watch: { root: panel.root } });
  const looking = [];
  const page = { ...cx, sleep: turn, spawn: (task) => looking.push(task(page)) };
  panel.refresh(page);
  while (!listed) await turn();
  list().on_mouse_move({}, cx);
  listed([]);
  for (let i = 0; i < 10; i++) await turn();
  assert.equal(placed, 0, "it would move the row under the pointer");
  list().on_hover(false, cx);
  await Promise.all(looking);
  assert.equal(placed, 1);
});

test("a look at many open folders waits once under the pointer, and one opened again meanwhile keeps its newer files", async () => {
  const { panel, draw } = await treePanel(830);
  host.state.exec = async () => ({ code: 1, stdout: "", stderr: "" });
  host.state.spaces = [{ id: "s1", folder: "C:/repos/api", active: true, tabs: [] }];
  panel.context.key = panel.key();
  delete panel.loadFolder; // The panel's own.
  const folders = Array.from({ length: 20 }, (_, i) => `f${i}`),
    file = (name) => [{ name, dir: false }];
  panel.listFolder = async (path) => (path ? file("old.js") : folders.map((name) => ({ name, dir: true })));
  panel.fill("", await panel.listFolder(""));
  panel.folders = new Set(folders);
  for (const path of folders) panel.fill(path, file("before.js"));
  const list = () => findAll(draw(), (n) => n.elementId?.endsWith("-rows") && n.handlers.on_mouse_move)[0].handlers;
  let slept = 0;
  const many = Array.from({ length: 501 }, (_, i) => ({ name: `m${i}.js`, dir: false }));
  panel.fill("f7", many);
  const sleep = async () => {
    slept++;
    assert.ok(panel.limited, "the note that not all of it is shown stays until the tree is new");
    panel.folders.add("big"); // Opened while it waits.
    panel.fill("big", many);
    panel.fill("f3", file("new.js"));
    assert.equal(panel.entries.get("f19")[0].name, "before.js", "none of it is put in before all of it");
    if (slept === 3) list().on_hover(false, cx);
    await new Promise(setImmediate);
    if (slept < 3) list().on_mouse_move({}, cx);
  };
  panel.loading = false;
  Object.assign(panel.context, { dirtyAt: Date.now(), touched: undefined, watch: { root: panel.root } });
  const looking = [];
  const page = { ...cx, sleep, spawn: (task) => looking.push(task(page)) };
  list().on_mouse_move({}, cx);
  panel.refresh(page);
  await Promise.all(looking);
  assert.equal(slept, 3);
  assert.ok(panel.limited, "the one opened meanwhile is still cut off");
  panel.closeFolder("big");
  assert.ok(!panel.limited);
  assert.equal(panel.entries.get("f3")[0].name, "new.js");
  for (const path of ["f0", "f7", "f19"]) assert.equal(panel.entries.get(path)[0].name, "old.js", path);
});

test("a folder that's gone closes with those in it, and git's letters still update", async () => {
  const { panel, run, read } = await treePanel(830),
    load = panel.loadFolder,
    gone = new Set();
  panel.loadFolder = async (path) => {
    if (gone.has(path)) throw new Error("Listing it ended with code 1.");
    await load(path);
    if (gone.has("src/deep") && path === "src") panel.entries.set("src", [{ name: "z.js", dir: false }]);
  };
  host.state.exec = async (_cmd, args) => ({
    code: 0,
    stdout: args.includes("rev-parse") ? "C:/repos/api\n\n" : "",
    stderr: "",
  });
  host.state.spaces = [{ id: "s1", folder: "C:/repos/api", active: true, tabs: [] }];
  panel.context.key = panel.key();
  await run((cx) => panel.show({ path: "src/deep/a.js" }, cx));
  panel.folders.add("src/deep/er");
  // Git's answer, already in from another panel.
  const scans = globalThis[Symbol.for("herdr.repoStatus.v2")],
    later = Date.now() + 60000;
  scans.set(JSON.stringify([null, "C:/repos/api"]), {
    status: { code: 0, stdout: " M src/z.js\0" },
    started: later,
    pollAt: later,
    watchAt: later,
  });
  const refresh = () =>
    run((cx) => {
      panel.loading = false;
      Object.assign(panel.context, { dirtyAt: Date.now(), touched: undefined, watch: { root: panel.root } });
      panel.refresh(cx);
    });
  ["src/deep", "src/deep/er"].forEach((path) => gone.add(path));

  await refresh();

  assert.deepEqual([...panel.folders], ["src"]);
  assert.deepEqual(panel.marks, { "src/z.js": "M" });

  gone.clear();
  gone.add("src");
  read.length = 0;
  await refresh();
  assert.deepEqual([...panel.folders], ["src"], "one still listed stays open, since it may only have failed this once");

  gone.clear();
  read.length = 0;
  await run((cx) => {
    panel.loading = false;
    Object.assign(panel.context, { dirtyAt: 0, watch: { root: panel.root } });
    panel.refresh(cx);
  });
  assert.deepEqual(read, ["", "src"], "and the next poll lists it again, with nothing else changed");
  scans.clear();
});

test("a Markdown file opens as a page, and Code shows its source until you pick Page again", async () => {
  const { panel, run, draw } = await docPanel({ "C:/repos/api/README.md": README, "C:/repos/api/NOTES.md": "# Notes" });
  await run((cx) => panel.show({ path: "README.md" }, cx));

  assert.equal(text(pieceAt(draw(), 0)), "Api");
  assert.equal(text(pieceAt(draw(), 2)), "Install");
  assert.deepEqual(pieces(draw()), [
    "Start here, or see [the guide](docs/guide.md).",
    "Run `pnpm i`.",
    "Push to main.",
  ]);

  await run((cx) => find(draw(), "as-code").handlers.on_click({}, cx));
  assert.equal(panel.codeText, README);

  await run((cx) => panel.show({ path: "NOTES.md" }, cx));
  assert.ok(panel.page, "the pick is for that file alone");
  await run((cx) => panel.show({ path: "README.md" }, cx));
  assert.equal(panel.page, null, "README is still shown as code");

  await run((cx) => find(draw(), "as-page").handlers.on_click({}, cx));
  assert.ok(panel.page);
});

test("a draft in Files gives Herdr links for web pictures, including names defined beyond the fold", async () => {
  const source = [
    'Hi <img src="https://example.com/a.png"> there.',
    '<div><img src="https://example.com/b.png"></div>',
    "![Badge][b] and [Guide][g]",
    "- ![List](https://example.com/d.png)",
    "![Direct](<http://example.com/e.png>)",
    "[![Build](https://example.com/f.png)](https://example.com/build)",
    "![Short][] and ![Small]",
    "![Named][b]",
    '1.  Run it:\n\n    <img src="https://example.com/step.png">',
    "![the new\nshop](https://example.com/shop.png)",
    "![Shop [beta]](https://example.com/beta.png)",
    '<img alt="a > b" src="https://example.com/greater.png">',
    "| a | b |\n|---|---|\n| x | ![a](https://example.com/table.png 't') |",
    "![Badge][next]\n\n[next]:\n  https://example.com/next.png",
    '<table><tr><td><img src="//example.com/share.png"></td></tr></table>',
    "[b]: https://example.com/c.png\n[g]: https://example.com/guide\n[Short]: https://example.com/s.png\n[Small]: https://example.com/t.png",
  ].join("\n\n");
  const { panel, run, draw } = await docPanel({ "C:/repos/api/README.md": `# Api\n\n\`\`\`md\n${source}\n\`\`\`` });
  await run((cx) => panel.show({ path: "README.md" }, cx));
  const check = () => {
    const root = draw(),
      words = pieces(root).join("\n");
    assert.doesNotMatch(words, /<img|!\[/i);
    assert.match(words, /\[Guide\]\(https:\/\/example.com\/guide\)/);
    assert.equal(findAll(root, (n) => n.kind === "image" && /example\.com/.test(String(n.arg))).length, 0);
    return words;
  };
  check();
  const more = findAll(draw(), (n) => /^draft-more/.test(n.elementId))[0];
  await run((cx) => more.handlers.on_click({}, cx));
  const words = check();
  for (const address of [
    "a.png",
    "b.png",
    "c.png",
    "d.png",
    "e.png",
    "build",
    "s.png",
    "t.png",
    "shop.png",
    "beta.png",
    "greater.png",
    "table.png",
    "next.png",
    "share.png",
    "step.png",
  ])
    assert.ok(words.includes(`example.com/${address}`), words);
});

test("a draft in Files switches to code while the file stays a page", async () => {
  const { panel, run, draw } = await docPanel({
    "C:/repos/api/README.md": "# Api\n\n```md\n## Shop\n\n**Ready**\n```",
  });
  await run((cx) => panel.show({ path: "README.md" }, cx));
  assert.deepEqual(pieces(draw()), ["**Ready**"]);
  const button = findAll(draw(), (n) => /^draft-.*-code$/.test(n.elementId))[0];
  await run((cx) => button.handlers.on_click({}, cx));
  assert.ok(panel.page);
  assert.match(pieces(draw()).join(), /## Shop/);
});

test("a page's block of code copies without its fences", async () => {
  const { panel, run, draw } = await docPanel({
    "C:/repos/api/README.md": "# Api\n\nRun:\n\n```bash\npnpm dev\n```\n",
  });
  let copied = null;
  await run((cx) => panel.show({ path: "README.md" }, cx));
  const button = () => findAll(draw(), (n) => /^copy-.*\|\d+$/.test(String(n.elementId)))[0];
  await run((cx) =>
    button().handlers.on_click(
      {},
      {
        ...cx,
        write_to_clipboard: (words) => {
          copied = words;
        },
        spawn() {},
      },
    ),
  );
  assert.equal(copied, "pnpm dev");
  assert.equal(button().tip, "Copied");
});

test("a file that isn't Markdown has no Page or Code switch, and one too long for a page opens as code", async () => {
  const { panel, run, draw } = await docPanel({
    "C:/repos/api/a.js": "let a;",
    "C:/repos/api/LOG.md": `# Log\n\n${"word ".repeat(40001)}`,
  });
  await run((cx) => panel.show({ path: "a.js" }, cx));
  assert.equal(find(draw(), "as-page"), null);

  await run((cx) => panel.show({ path: "LOG.md" }, cx));
  const code = panel.code;
  await run((cx) => find(draw(), "as-page").handlers.on_click({}, cx));

  assert.equal(panel.page, null);
  assert.ok(code);
  assert.equal(panel.code, code, "the click doesn't load it again");
  assert.equal(find(draw(), "as-page").tip, "Too long to show as a page");
});

test("resting on a link in a page says where it goes", async () => {
  const { panel, run, draw } = await docPanel({
    "C:/repos/api/README.md": "# API\n\nSee [the guide](docs/guide.md) and [its end](#end).\n\n## End\n\nBye.",
  });
  await run((cx) => panel.show({ path: "README.md" }, cx));
  draw();
  const says = (link) => panel.linkSays(theme())(link);
  assert.equal(says("docs/guide.md").under, "Opens in Files");
  assert.deepEqual([says("#end").title, says("#end").under], ["End", "On this page"]);
  panel.onOf = () => "mac";
  assert.equal(says("shot.png").under, "Opens in Files", "one on another computer can't be shown large");
});

test("a page's link to a file opens it here with a way back to the same place, and only web and mail links leave", async () => {
  const { panel, run, opened, draw } = await docPanel({
    "C:/repos/api/README.md": README,
    "C:/repos/api/docs/guide.md": "# Guide\n\nHello.\n\n## Steps\n\nOne.",
    "C:/repos/api/setup.bat": "echo hi",
  });
  await run((cx) => panel.show({ path: "README.md" }, cx));
  const scroll = panel.file.scroll;
  scroll.y = 120;
  measure(draw(), 100);

  let waits = 0;
  await run((cx) => {
    cx.sleep = async () => {
      waits++;
      measure(draw(), 100);
    };
    panel.followLink("docs/guide.md#steps", cx);
  });
  assert.ok(waits < 100, "it heard every piece's height rather than giving up on one as tall as the last page's");
  assert.equal(panel.file.scroll.scrolledTo.at(-1), 2, "at the section it names, after the title and a paragraph");
  assert.equal(panel.page.title, "Guide");
  assert.equal(panel.file.path, "docs/guide.md");
  assert.equal(find(draw(), "file-back").tip, "Back to README.md");

  const says = async (link) => {
    await run((cx) => panel.followLink(link, cx));
    return panel.launchError;
  };
  assert.equal(await says("#gone"), "Couldn't find that section");
  assert.equal(await says("#steps"), null, "and no longer once another link works");
  assert.equal(panel.file.scroll.scrolledTo.at(-1), 2);
  assert.equal(await says("#guide"), null, "its own title is the top");
  assert.equal(panel.file.scroll.scrolledTo.at(-1), 0);
  await run((cx) => panel.goBack(cx));
  assert.equal(await says("docs/guide.md#gone"), "Couldn't find that section", "in another file as well");
  for (const link of ["docs/guide.md#L5", "docs/guide.md:5"]) {
    await run((cx) => panel.goBack(cx));
    assert.equal(await says(link), null, link);
    assert.deepEqual([panel.file.path, panel.file.line], ["docs/guide.md", 5], link);
  }
  await run((cx) => panel.goBack(cx));
  assert.equal(await says("docs/"), "Couldn't find docs", "a folder isn't read as a file");
  assert.equal(await says("//host/share/a.md"), "Herdr only opens files on this computer");
  assert.equal(panel.file.path, "README.md");
  await says("~/x.js");
  assert.doesNotMatch(panel.file.abs, /~|repos/, "in the home folder");

  await run((cx) => panel.goBack(cx));
  assert.equal(panel.page.title, "Api");
  assert.equal(panel.file.scroll, scroll, "where it was scrolled to");
  assert.equal(find(draw(), "file-back").tip, "Back to files");

  await run((cx) => panel.followLink("https://example.com", cx));
  await run((cx) => panel.followLink("//evil/share/a.md", cx));
  assert.equal(
    panel.page.title,
    "Api",
    "a path on another computer's share isn't read, since reading it signs in there",
  );
  await run((cx) => panel.followLink("setup.bat", cx));
  assert.deepEqual(opened, ["https://example.com"]);
  await run((cx) => panel.followLink("mailto:me@example.com", cx));
  assert.equal(panel.launchError, "Herdr only opens web links, not mailto:me@example.com");
  assert.equal(panel.codeText, "echo hi", "a script is shown, never run");
});

test("what a link's program said late stays off the file you went on to, and a link works with no folder shown", async () => {
  const { panel, run } = await docPanel({ "C:/repos/api/README.md": README, "C:/repos/api/a.js": "a" });
  await run((cx) => panel.show({ path: "README.md" }, cx));
  await run((cx) => {
    panel.followLink("gone.pdf", cx);
    panel.show({ path: "a.js" }, cx);
  });
  assert.equal(panel.file.path, "a.js");
  assert.equal(panel.launchError, null);

  await run((cx) => panel.show({ path: "README.md" }, cx));
  await run((cx) => panel.followLink("a.js:1", cx));
  assert.deepEqual([panel.file.path, panel.file.line], ["a.js", 1], "its name and a colon are no kind of address");

  await run((cx) => panel.show({ abs: "C:/repos/api/README.md", path: "README.md" }, cx));
  panel.root = null;
  await run((cx) => panel.followLink("a.js", cx));
  assert.equal(panel.file.path, "C:/repos/api/a.js");
});

test("a page follows its file as it changes, and keeps its place", async () => {
  const files = { "C:/repos/api/README.md": README };
  const { panel, run, draw } = await docPanel(files);
  await run((cx) => panel.show({ path: "README.md" }, cx));
  const scroll = panel.file.scroll,
    page = panel.page;
  await panel.followPage(cx);
  assert.equal(panel.page, page, "an unchanged file isn't laid out again");

  files["C:/repos/api/README.md"] = README.replace("Push to main.", "Open a PR.");
  await panel.followPage(cx);

  assert.equal(pieces(draw()).at(-1), "Open a PR.");
  assert.equal(panel.file.scroll, scroll);
});

test("a page whose file goes away, or turns into something else, says so, and is back once the file is", async () => {
  const path = "C:/repos/api/README.md",
    files = { [path]: README },
    { panel, run, draw } = await docPanel(files);
  await run((cx) => panel.show({ path: "README.md" }, cx));
  const { scroll } = panel.file,
    follow = () => run((cx) => cx.spawn((cx) => panel.followPage(cx)));
  for (const [body, says] of [
    [undefined, "This file is no longer available"],
    ["a\0b", "Binary file, no text to show"],
  ]) {
    files[path] = body;
    await follow();
    assert.ok(text(draw()).includes(says), says);
    assert.deepEqual(pieces(draw()), [], "without the old words");
    files[path] = README;
    await follow();
    assert.equal(pieces(draw()).at(-1), "Push to main.");
    assert.equal(panel.file.scroll, scroll, "where it was scrolled to");
  }

  files[path] = `# Log\n\n${"word ".repeat(40001)}`;
  await follow();
  assert.equal(panel.page, null);
  assert.equal(panel.codeText, files[path], "too long for a page now, so it's code");
});

test("code follows its file as it changes, at the line you're on, and says so once it's gone", async () => {
  const path = "C:/repos/api/a.js",
    lines = Array.from({ length: 200 }, (_, i) => `let a${i + 1};`),
    old = lines.join("\n"),
    files = { [path]: old };
  const { panel, run, draw } = await docPanel(files),
    follow = () => run((cx) => cx.spawn((cx) => panel.followPage(cx)));
  await run((cx) => panel.show({ path: "a.js" }, cx));
  draw();
  const word = { start: old.indexOf("a150"), end: old.indexOf("a150") + 4 };
  panel.code.set_selected_range(word);
  draw();
  panel.code.scroll.y = panel.code.layout.topOfLine(140) + 5;
  panel.code.goal = null;

  const { readTextFile } = host.state;
  host.state.readTextFile = async () => {
    throw new Error("timed out");
  };
  await follow();
  assert.equal(panel.code.value(), old, "a read that failed says nothing about the file");
  host.state.readTextFile = readTextFile;

  files[path] = ["// new", ...lines, "// end"].join("\n");
  await follow();
  assert.equal(panel.code.value(), files[path]);
  assert.equal(panel.code.words(), "a150");
  const { code } = panel;
  code.lay();
  assert.deepEqual([code.settleGoal(), panel.selectedLine()], [code.layout.topOfLine(141) + 5, 151]);

  files[path] = null;
  await follow();
  assert.equal(panel.fileError, "This file is no longer available");
  files[path] = old;
  await follow();
  assert.equal(panel.code.value(), old);
});

test("a card above a code line stays four pixels clear with or without a sideways bar", async () => {
  host.reset({});
  const { CodeCard } = await loadMod("tc-files/code-card.js"),
    card = new CodeCard(),
    view = {
      layout: {},
      width: 500,
      height: 400,
      codeLeft: 50,
      letter: 8,
      boxOf: () => ({ top: 360, foot: 380 }),
      underOf: () => 0,
    };
  card.open({ line: 17, draw: () => "Who wrote it" }, cx);
  card.sized(card.now, 100, cx);
  for (const extra of [0, 8]) {
    const [box] = card.draw(theme(), { ...view, furthest: () => (extra ? 120 : 0) });
    assert.equal(view.height + extra - style(box, "bottom"), 356);
  }
});

test("a press on a line says who wrote it and leads to its commit, and dragging, a second press or Esc never leaves the card up", async () => {
  const sha = "a".repeat(40),
    asked = [];
  let blamed = `${sha} 7 2 1\nauthor Sam Lee\nauthor-time 1766600000\nsummary fix(nav): it holds still\nfilename old/a.js\n\ttwo`;
  const { panel, run, draw } = await docPanel({ "C:/repos/api/a.js": "one\ntwo\nthree\n" }),
    { exec } = host.state;
  panel.handle = { focus() {} };
  host.state.exec = async (cmd, args, options) => {
    if (args.includes("blame"))
      return (
        asked.push(args), { code: blamed ? 0 : 128, stdout: blamed, stderr: "fatal: no such path 'a.js' in HEAD" }
      );
    if (args.includes("--format=%B")) return { code: 0, stdout: "fix(nav): it holds still\n\nIt jumped.", stderr: "" };
    if (cmd === "node")
      return { code: 0, stdout: JSON.stringify({ by: "nav", ask: "Stop the nav jumping", doc: null, why: null }) };
    return exec(cmd, args, options);
  };
  await run((cx) => panel.show({ path: "a.js" }, cx));
  draw();
  const at = (line, x = 60) => ({
    local_position: { x, y: 6 + (line - 0.5) * panel.code.layout.pitch },
    pressed_button: "left",
    click_count: 1,
  });
  const code = () => find(draw(), "code").handlers,
    press = async (from, to = from) => {
      await run((cx) => code().on_mouse_down(from, cx));
      if (to !== from) await run((cx) => code().on_window_mouse_move(to, cx));
      await run((cx) => code().on_window_mouse_up(to, cx));
    },
    card = () => findAll(draw(), (n) => String(n.elementId).startsWith("code-card-"))[0] ?? null;
  await press(at(2));
  assert.equal(
    asked[0].find((arg) => /^\d+,/.test(arg)),
    "2,2",
  );
  assert.ok(card().handlers.on_key_up, "what's copied from it has its own spaces (shared/pretty.js)");
  assert.ok(find(draw(), `${card().elementId}-bar`));
  const words = text(card());
  for (const said of [/It holds still/, /Nav, /, /Stop the nav jumping/]) assert.match(words, said);
  assert.doesNotMatch(words, /It jumped/, "what was asked says why already");

  await run((cx) => find(draw(), "who-commit").handlers.on_click({}, cx));
  const { commit, path, line } = host.state.shared["tc-changes.tabFrom"]; // With no side here, it's in a tab.
  assert.deepEqual([commit, path, line], [sha, "old/a.js", 7]);
  assert.equal(panel.who.card.isUp, false);

  await press(at(2));
  await press(at(2));
  assert.equal(panel.who.card.isUp, false, "the same line again");
  await press(at(1, 60), at(3, 90));
  assert.equal(panel.who.card.isUp, false, "picking words");
  await press(at(1));
  assert.equal(panel.who.card.isUp, true);
  await run((cx) => find(draw(), "files").handlers.on_key_down({ key: "escape", keystroke: "escape" }, cx));
  assert.equal(panel.who.card.isUp, false);

  blamed = "";
  await press(at(1));
  assert.match(text(card()), /Not in a commit yet/);
  assert.equal(find(draw(), "who-history"), null);
  await run((cx) => panel.show({ path: "a.js" }, cx));
  assert.equal(card(), null, "it goes with its file");
});

test("Ctrl over a name shows its definition, a click goes there beside its uses, and Back is where you were", async () => {
  const filler = Array.from({ length: 80 }, (_, i) => `let a${i};`).join("\n"),
    files = {
      "C:/repos/api/a.js": `import { most } from "./b.js";\n${filler}\nmost(1);\nconst x = gone(2);\n${filler}`,
      "C:/repos/api/b.js": "// Says it.\nexport function most(n) {\n  return n;\n}\n",
      "C:/repos/api/c.js": "const most = 3;\nuse(most);\n",
    };
  const { panel, run, draw } = await docPanel(files),
    { exec, window } = host.state;
  host.state.window = { ...window, platform: "windows" };
  host.state.exec = async (cmd, args, options) => {
    if (args.includes("ls-files")) return { code: 0, stdout: "a.js\0b.js\0c.js\0", stderr: "" };
    if (!args.includes("grep")) return exec(cmd, args, options);
    const lines = Object.entries(files).flatMap(([path, text]) => {
      const name = path.split("/").pop(),
        hits = text.split("\n").flatMap((line, i) => (/\bmost\b/.test(line) ? [`${name}\0${i + 1}\0${line}`] : []));
      return args.includes("--count") ? [`${name}\0${hits.length}`] : hits;
    });
    return { code: 0, stdout: lines.join("\n"), stderr: "" };
  };
  panel.width = 900;
  await run((cx) => panel.show({ path: "a.js" }, cx));
  draw();
  const { layout } = panel.code;
  panel.code.goTo(layout.topOfLine(70) + 5);
  draw();
  panel.code.scroll.y = layout.topOfLine(70) + 5;
  const over = (line, letter, more = {}) => ({
    local_position: {
      x: panel.code.codeLeft + (letter + 0.5) * panel.code.letter,
      y: layout.topOfLine(line) + 6 - panel.code.y,
    },
    modifiers: { control: true },
    ...more,
  });
  const code = () => find(draw(), "code").handlers,
    card = () => findAll(draw(), (n) => String(n.elementId).startsWith("code-card-"))[0] ?? null;
  await run((cx) => code().on_window_mouse_move(over(81, 1, { modifiers: {} }), cx));
  assert.equal(card(), null, "without Ctrl");
  await run((cx) => code().on_window_mouse_move(over(81, 1), cx));
  assert.match(text(card()), /Says it[\s\S]*function[\s\S]*b\.js, line 2[\s\S]*2 uses/, "c.js has its own");
  assert.equal(panel.code.link.word, "most");
  await run((cx) => code().on_window_mouse_move(over(81, 1, { modifiers: {} }), cx));
  assert.deepEqual([panel.code.link, panel.names.card.isUp], [null, true], "the card stays to be read");

  const { nth } = panel.names.card.now;
  await run((cx) => code().on_mouse_down(over(75, 0, { modifiers: {} }), cx));
  await run((cx) => code().on_window_mouse_up({}, cx));
  await run((cx) => code().on_window_mouse_move(over(81, 1), cx));
  assert.notEqual(panel.names.card.now.nth, nth, "Herdr tells no size of a second one as tall under the same id");
  const place = panel.code.top();
  await run((cx) => code().on_mouse_down(over(81, 1), cx));
  assert.deepEqual([panel.file.path, panel.code.words()], ["b.js", "most"]);
  assert.match(text(draw()), /most[\s\S]*2 uses/);
  assert.deepEqual(
    panel.side.now.rows.map((row) => row.key),
    ["b.js", "b.js:2", "a.js", "a.js:1", "a.js:82"],
  );
  await run((cx) => panel.side.now.go(panel.side.now.rows[3], cx));
  assert.deepEqual([panel.file.path, panel.file.line], ["a.js", 1]);
  await run((cx) => panel.goBack(cx));
  assert.equal(panel.file.path, "a.js");
  assert.equal(panel.file.prev, null, "one Back leaves all that the list led to");
  assert.deepEqual(panel.code.goal, { top: place });

  draw();
  await run((cx) => code().on_mouse_down(over(82, 11), cx));
  assert.match(text(card()), /Nothing in this project defines it/);
  assert.equal(panel.file.path, "a.js");
});

test("a search hit a page leaves out opens as code at its line, and one it shows opens the page", async () => {
  const text = [
    "---",
    "owner: ana",
    "# hidden: needle",
    "---",
    "# The Title",
    "",
    "Shown words.",
    "",
    "<!-- needle -->",
    "",
    "More words <!-- needle -->",
    "",
    "See [it][ref].",
    "",
    "[ref]: needle.md",
  ].join("\n");
  const { panel, run, draw } = await docPanel({ "C:/repos/api/a.md": text });
  panel.view = "search";
  const open = async (line, query) => {
    panel.results = {
      context: panel.context,
      query,
      groups: [],
      count: 1,
      numberChars: 1,
      rows: [{ path: "a.md", hit: { line, text: text.split("\n")[line - 1] } }],
    };
    panel.file = null;
    panel.page = null;
    const list = findAll(draw(), (n) => n.kind === "v_virtual_list")[0];
    await run((cx) => {
      cx.sleep = async () => {
        if (panel.page) measure(draw(), 100);
      };
      list.handlers.on_item_click(`h:a.md:${line}`, cx);
    });
    return panel.page ? "page" : "code";
  };
  const shown = [];
  for (const [line, query] of [
    [2, "Ana"],
    [3, "needle"],
    [5, "title"],
    [7, "shown"],
    [9, "needle"],
    [11, "needle"],
    [11, "more"],
    [15, "needle"],
  ])
    shown.push([line, await open(line, query)]);
  assert.deepEqual(shown, [
    [2, "page"],
    [3, "code"],
    [5, "page"],
    [7, "page"],
    [9, "code"],
    [11, "code"],
    [11, "page"],
    [15, "code"],
  ]);
  assert.equal(panel.file.line, 15);
});

test("a page is read again on each refresh, though its folder's watch saw nothing", async () => {
  const files = { "C:/repos/api/README.md": README, "C:/plans/p.md": "# Plan\n\nOne." };
  const { panel, run, draw } = await docPanel(files);
  host.state.spaces = [{ id: "s1", folder: "C:/repos/api", active: true, tabs: [] }];
  panel.context.key = panel.key();
  await run((cx) => panel.show({ abs: "C:/plans/p.md", path: "p.md" }, cx));
  Object.assign(panel.context, {
    dirtyAt: 0,
    watch: { root: panel.root },
    top: { code: 1, stdout: "" },
    listedAt: Date.now(),
  });
  files["C:/plans/p.md"] = "# Plan\n\nTwo.";

  await run((cx) => panel.refresh(cx));

  assert.deepEqual(pieces(draw()), ["Two."]);
});

test("what's typed in Go to file or Search goes on after a reload, in the same view and session", async () => {
  const api = agentsIn({ address: "t2", title: "Api", started: 1 }),
    live = (waits) => ({ ...cx, timer: { every() {}, after: (_ms, fn) => waits.push(fn) } });
  for (const [view, box] of [
    ["files", "quickInput"],
    ["search", "searchInput"],
  ]) {
    const was = await panelWith(api);
    was.pinned = "t2";
    was.setView(view);
    was[box].listeners.focus({}, cx);
    was[box].set_value("nav");
    was[box].set_selected_range({ start: 1, end: 1 });
    was[box].listeners.change({}, cx);

    const now = await panelWith(api),
      waits = [];
    for (let i = 0; i < 3; i++) {
      now.render(live(waits));
      for (const fn of waits.splice(0)) fn(cx);
    }
    assert.deepEqual(
      [now.view, now.pinned, now[box].value(), now[box].selected_range()],
      [view, "t2", "nav", { start: 1, end: 1 }],
    );
    assert.equal(view === "files" ? now.quick : now.query, "nav");
    assert.equal(InputState.focused, now[box]);
  }
});

test("an open file that changed leads to what changed in it, at the same line, and one that didn't has no such button", async () => {
  const panel = await panelWith({
    ...agentsIn({ address: "nav" }),
    focused: { terminal: "nav", cwd: "C:/repos/nav/src" },
    spaces: [{ id: "s1", active: true, tabs: [] }],
    layout: { id: "root", children: [{ id: "panel", children: [{ id: "panel-body", active: "files" }] }] },
  });
  Object.assign(panel, { marks: { "menu.js": "M" }, below: "src/", width: 700 });
  const open = (path, more = {}) => {
    panel.file = { path, abs: `C:/repos/nav/src/${path}`, ...more };
    panel.selectedLine = () => 12;
    return find(panel.render(cx), "file-changes");
  };
  assert.equal(open("nav.js"), null);
  assert.equal(open("menu.js", { back: {} }), null, "Back goes there already");
  open("menu.js").handlers.on_click({}, cx);
  const { folder, path, line, compare, target, back } = changeShown();
  assert.deepEqual(
    [folder, path, line, compare, target],
    ["C:/repos/nav/src", "src/menu.js", 12, "uncommitted", "nav"],
  );
  assert.deepEqual(back, { hidden: false, active: "files" }, "and closing it comes back to the file");
});

test("a file opened from a press's change keeps its own folder's tree, until the press ends, and your pinned session is as you left it", async () => {
  const panel = await panelOnRepo({
    terminals: [
      { address: "t1", state: "live", agent: "claude", cwd: "C:/repos/api", name: "fix-nav", status: "idle" },
    ],
    focused: { terminal: "t1", cwd: "C:/repos/api" },
    spaces: [{ id: "s1", active: true, tabs: [] }],
  });
  panel.pinned = "t1";
  host.state.shared["tc-changes.shown"] = {
    s1: { id: "row", folder: "C:/repos/other", on: null, target: null, at: 7 },
  };
  host.state.shared["tc-files.open"] = {
    pinned: null,
    press: 7,
    location: { cwd: "C:/repos/other", on: null, target: null },
    root: "C:/repos/other",
    path: "README.md",
    from: "changes",
    at: Date.now(),
  };
  panel.takeHandoff(cx);
  assert.deepEqual([panel.location().cwd, panel.picked()], ["C:/repos/other", null]);
  host.state.shared["tc-changes.shown"] = null;
  assert.equal(panel.picked(), "t1");
  assert.deepEqual([panel.location().cwd, panel.pinned], ["C:/repos/api", "t1"]);
});

test("Code, pressed while a Markdown file is still being read, is how it opens", async () => {
  const { panel, run } = await docPanel({ "C:/repos/api/README.md": "# One\n\nWords.\n" });
  panel.show({ abs: "C:/repos/api/README.md", path: "README.md" }, cx); // Its read never ends, since this cx runs nothing.
  assert.equal(panel.isPage(), true);
  await run((cx) => panel.showAs("code", cx));
  assert.equal(panel.isPage(), false);
  assert.equal(panel.page, null);
  await run((cx) => panel.showAs("page", cx));
  assert.ok(panel.page);
});

test("Files lays out a serif page again when the interface or terminal font changes", async () => {
  const { panel, run, draw } = await docPanel({ "C:/repos/api/README.md": README });
  host.state.shared["tc.docs.font"] = { font: "libron", serif: "literata" };
  host.state.fonts = ["Wide Sans", "Wide Mono"];
  await run((cx) => panel.show({ path: "README.md" }, cx));
  const layout = () => {
    draw();
    return panel.drawnAt.pieces;
  };
  const first = layout();
  assert.equal(layout(), first);
  host.state.settings.ui_font_family = "Wide Sans";
  const labels = layout();
  assert.notEqual(labels, first);
  host.state.settings.font_family = "Wide Mono";
  assert.notEqual(layout(), labels);
});

test("a picture's piece is drawn again when its size turns out to be another, and its height is never forgotten", async () => {
  // Herdr says a piece's height only when it changes, so one forgotten here may never be known again, and the page would draw for good.
  const dir = tempFolder("tc-files-picture-").replaceAll("\\", "/"),
    png = Buffer.alloc(41);
  png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  png.writeUInt32BE(1920, 16);
  png.writeUInt32BE(1080, 20);
  writeFileSync(join(dir, "a.png"), png);
  const { panel, run } = await docPanel({ [`${dir}/a.md`]: "# One\n\n![](a.png)\n\n![](none.svg)\n" });
  host.state.appHome = `${dir}/app`;
  await run((cx) => panel.show({ abs: `${dir}/a.md`, path: "a.md" }, cx));
  const { page } = panel,
    at = (src) => page.blocks.findIndex((b) => b.src === src),
    again = async (src) => {
      page.images.clear();
      page.heights.set(at(src) + 1, 246);
      panel.drawnAt = { pieces: new Set([at(src) + 1]), drawn: [] };
      await run((cx) => panel.picture(page.blocks[at(src)], cx));
      assert.equal(page.heights.get(at(src) + 1), 246);
      return !panel.drawnAt.pieces.has(at(src) + 1);
    };
  globalThis.tcPictureSizes.clear();
  assert.equal(await again("a.png"), true, "its size wasn't known");
  assert.ok(page.images.get("a.png").path);
  assert.equal(await again("a.png"), false, "it's as it was");
  assert.equal(await again("none.svg"), true, "one with no size shows it only once it's there");
});

test("a before and an after on one line lie over each other, and the second has no place of its own", async () => {
  const dir = tempFolder("tc-files-pair-").replaceAll("\\", "/"),
    png = Buffer.alloc(41);
  png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  png.writeUInt32BE(1280, 16);
  png.writeUInt32BE(720, 20);
  for (const side of ["b", "a"]) writeFileSync(join(dir, `${side}.png`), png);
  const { panel, run, draw } = await docPanel({
    [`${dir}/a.md`]: "# One\n\n![Before: it jumped](b.png) ![After: it's still](a.png)\n",
  });
  host.state.appHome = `${dir}/app`;
  await run((cx) => panel.show({ abs: `${dir}/a.md`, path: "a.md" }, cx));
  for (const block of panel.page.blocks.filter(({ src }) => src)) await run((cx) => panel.picture(block, cx));
  const page = draw(),
    pairs = findAll(page, ({ elementId }) => /^pair-(?!before|line|handle|name).*\|0$/.test(elementId)),
    pictures = (node) => findAll(node, (n) => n.kind === "image").length;
  assert.deepEqual(pairs.map(pictures), [2]);
  assert.equal(pictures(page), 2, "and neither is drawn again under it");
  const enlarge = findAll(page, (n) => n.elementId?.startsWith("enlarge-pair-"))[0];
  assert.ok(enlarge, "a Markdown comparison opens from Files");
  await run((cx) => enlarge.handlers.on_click({}, cx));
  assert.deepEqual(
    host.ran.findLast(([name]) => name === "openOverlay")[1].props.pair.pictures.map((one) => one.file),
    [`${dir}/b.png`, `${dir}/a.png`],
  );
  const visible = { x: 30, y: 160, width: 800, height: 600 },
    press = {
      bounds: { x: 60, y: 100, width: 640, height: 360 },
      local_position: { x: 70, y: 123 },
      position: { x: 130, y: 223 },
    };
  find(page, `page-${dir}/a.md`).handlers.on_mouse_move({ bounds: visible });
  await run((cx) => pairs[0].handlers["on_mouse_down left"](press, cx));
  await run((cx) => pairs[0].handlers.on_click(press, cx));
  const { pair } = host.ran.findLast(([name]) => name === "openOverlay")[1].props;
  assert.deepEqual(pair.from, press.bounds);
  assert.deepEqual(pair.within, visible, "the part scrolled under the Files header stays hidden as it opens");
});

test("what a check says stands under its line, goes while you type, and nothing runs on a key", async () => {
  const filler = Array.from({ length: 30 }, (_, i) => `let a${i};`).join("\n"),
    before = `${filler}\n  most = 1;\n${filler}\n`,
    files = { "C:/repos/api/a.js": before };
  const { panel, run, draw } = await docPanel(files),
    { exec } = host.state,
    { now } = Date;
  panel.handle.focus = () => {};
  let checks = 0,
    clock = now(),
    found = [
      {
        line: 30,
        at: 2,
        to: 6,
        says: "This changes most",
        own: "Own words.",
        rule: "x",
        by: "Linter",
        isWarning: false,
        words: "  most = 1;",
      },
    ];
  Date.now = () => clock;
  let account;
  host.state.exec = async (cmd, args, options) => {
    if (!String(args[0]).endsWith("check-file.mjs")) return exec(cmd, args, options);
    account = args[2];
    checks++;
    return { code: 0, stdout: JSON.stringify({ found, ran: ["Linter"], failed: [], why: null }), stderr: "" };
  };
  const later = async (ms) => {
    clock += ms;
    await run((cx) => panel.problems.tick(cx));
  };
  try {
    panel.width = 900;
    await run((cx) => panel.show({ path: "a.js" }, cx));
    draw();
    const place = panel.location();
    panel.location = () => ({ ...place, target: "t2" });
    host.state.terminals = [
      { address: "t2", state: "live", program: { key: "claude", agent: true }, labels: { "tc.account": "claude2" } },
    ];
    await later(0);
    assert.equal(checks, 0, "it stands still first");
    await later(1000);
    assert.equal(checks, 1);
    assert.equal(account, "claude2");
    draw();
    const { under } = panel.code,
      { layout } = panel.code;
    assert.deepEqual(
      under.map(({ line, height }) => [line, height]),
      [[30, layout.pitch]],
      "one row of the code's own",
    );
    assert.equal(layout.topOfLine(31) - layout.topOfLine(30), 2 * layout.pitch);
    assert.match(text(find(draw(), "file-problems")), /1 problem/);
    assert.match(panel.problems.verdict, /^1 problem at /);
    await later(5000);
    assert.equal(checks, 1, "not again so soon");

    // A press on the note has its own words.
    const y = layout.topOfLine(30) + layout.pitch + 4 - panel.code.y,
      at = { local_position: { x: panel.code.codeLeft + 40, y }, modifiers: {} };
    await run((cx) => find(draw(), "code").handlers.on_mouse_down(at, cx));
    assert.match(text(find(draw(), "problem-copy")), /Copy/);
    assert.ok(findAll(draw(), (n) => text(n).includes("Own words.")).length);
    await run((cx) => find(draw(), "code").handlers.on_mouse_down(at, cx));
    assert.equal(panel.problems.card.isUp, false, "and a second takes it down");

    // The file grows over it: the note goes along. Where its line has other words, it goes.
    files["C:/repos/api/a.js"] = `new;\n${before}`;
    await run((cx) => cx.spawn((cx) => panel.checkCode(cx)));
    draw();
    assert.deepEqual(
      panel.code.under.map(({ line }) => line),
      [31],
    );
    files["C:/repos/api/a.js"] = before.replace("most = 1", "most = 2");
    await run((cx) => cx.spawn((cx) => panel.checkCode(cx)));
    draw();
    assert.deepEqual([panel.code.under, panel.problems.count()], [[], null]);

    // While you type nothing is checked, however long it takes.
    found = [];
    const was = checks;
    await run((cx) => panel.edit.start(cx));
    await later(60_000);
    await later(60_000);
    assert.equal(checks, was);
    assert.equal(panel.problems.count(), null);
    await run((cx) => panel.edit.stop(cx));
    host.state.terminals[0].labels["tc.account"] = "claude";
    await later(0);
    await later(25_000);
    assert.equal(account, "claude");
  } finally {
    Date.now = now;
    host.state.exec = exec;
  }
});

test("Ctrl+F finds in the code you read, goes round, and leaves the one it was at picked", async () => {
  const lines = Array.from({ length: 120 }, (_, i) => (i % 40 === 5 ? "  Total(total);" : `let a${i};`));
  const { panel, run, draw } = await docPanel({ "C:/repos/api/a.js": lines.join("\n") }),
    { find: finder } = panel;
  panel.handle.focus = () => {};
  panel.width = 900;
  await run((cx) => panel.show({ path: "a.js" }, cx));
  draw();
  const key = (keystroke, more = {}) =>
    run((cx) =>
      find(draw(), "files").handlers.on_key_down(
        { keystroke, key: keystroke.split("-").pop(), modifiers: {}, ...more },
        cx,
      ),
    );
  assert.equal(find(draw(), "find-count"), null);
  await key("ctrl-f");
  await run((cx) => (finder.look("total", cx), cx.notify()));
  assert.match(text(find(draw(), "find-count")), /1 of 6/, "in any capitals");
  assert.deepEqual(finder.hits()[1], { line: 5, from: 8, to: 13 });
  assert.equal(panel.code.marks.at, 0);
  finder.step(-1, cx);
  assert.equal(finder.at, 5, "round to the last");
  assert.equal(panel.code.goal.line, 85, "brought into view");
  await run((cx) => (finder.look("zebra", cx), cx.notify()));
  const none = findAll(find(draw(), "find-count"), (n) => style(n, "text_color")).at(-1);
  assert.equal(text(none), "No results");
  assert.equal(style(none, "text_color"), "#muted", "it's no failure, so it's as quiet as any search with no match");
  assert.equal(panel.code.marks, null);
  await run((cx) => finder.look("TOTAL(", cx));
  await key("escape");
  assert.equal(find(draw(), "find-count"), null);
  assert.equal(panel.code.words(), "Total(");
  const range = panel.code.selected_range();
  assert.match(text(find(draw(), "file-path")), /a\.js:\d*6\b/, "the header says the line you're on");

  panel.file.line = 45;
  panel.code.set_selected_range({ start: 0, end: 0 });
  assert.doesNotMatch(text(find(draw(), "file-path")), /a\.js:/, "not the one it was opened at");
  panel.code.set_selected_range(range);
  // What's picked in a line is what it looks for, and while you type there's none.
  await key("ctrl-f");
  assert.equal(finder.words, "Total(");
  assert.deepEqual(finder.input.selected_range(), { start: 0, end: 6 }, "and the first key takes its place");
  await key("escape");
  panel.code.set_selected_range({ start: 0, end: 0 });
  await key("ctrl-f");
  assert.equal(finder.words, "", "with nothing picked it starts empty");
  await key("escape");
  // The bar takes the first rows' place, so what's under it isn't where a search starts.
  const starts = async (row) => {
    const y = row && panel.code.layout.topOf(row);
    panel.code.scroll.offset = () => ({ x: 0, y });
    panel.code.goal = null;
    await run((cx) => finder.start(cx, "total"));
    const { goal } = panel.code,
      { line } = finder.hits()[finder.at];
    await key("escape");
    panel.code.set_selected_range({ start: 0, end: 0 });
    return { line, goal, moved: goal.y - y };
  };
  assert.equal((await starts(5)).line, 45, "not line 5, which the bar covers");
  const onlyLast = await starts(100);
  assert.deepEqual([onlyLast.line, onlyLast.goal.line], [5, 5], "round to the first, brought into view");
  assert.ok((await starts(0)).moved < 0, "at the top the first row stays whole");
  await run((cx) => panel.edit.start(cx));
  draw();
  assert.equal(finder.view, null);
  await run((cx) => panel.edit.stop(cx));
});

test("Go to file with nothing typed lists the files opened last, but not the open one", async () => {
  const { panel, run, draw } = await docPanel({
    "C:/repos/api/a.js": "a;",
    "C:/repos/api/b.js": "b;",
    "C:/repos/api/c.js": "c;",
  });
  panel.width = 900;
  for (const path of ["a.js", "b.js", "a.js", "c.js"]) await run((cx) => panel.show({ path }, cx));
  await run((cx) => panel.openQuick(undefined, cx));
  assert.deepEqual(
    panel.matches().map(({ path }) => path),
    ["a.js", "b.js"],
  );
  assert.match(text(draw()), /Opened last/);
  panel.setQuick("c", cx);
  assert.equal(panel.recalls, null, "typing looks through all of them");
  panel.setQuick("", cx);
  await run((cx) => panel.show({ path: "b.js" }, cx));
  assert.equal(panel.recalls, null);
});

test("the lines a session is pointed at are the ones you picked, and with none open the menu says so", async () => {
  const { panel, run, draw } = await docPanel({ "C:/repos/api/a.js": "one\ntwo\nthree\nfour\n" }),
    { terminals } = host.state;
  await run((cx) => panel.show({ path: "a.js" }, cx));
  draw();
  const where = (start, end) => {
    panel.code.set_selected_range({ start, end });
    return panel.linesPicked();
  };
  assert.equal(where(0, 0), "a.js:1 ");
  assert.equal(where(5, 5), "a.js:2 ");
  assert.equal(where(4, 13), "a.js:2-3 ");
  assert.equal(where(4, 14), "a.js:2-3 ", "down to the start of the next leaves that one out");
  panel.code.set_selected_range({ start: 0, end: 0 });
  panel.selectedLine = () => 3;
  assert.equal(panel.linesPicked(), "a.js:3 ", "with none picked, the first in view");
  delete panel.selectedLine;
  host.state.terminals = [];
  panel.pinned = null;
  assert.match(panel.pointRow().tip ?? "", /No session/);
  host.state.terminals = terminals;
});

test("who wrote a line stays with it as the file changes, and goes once the line isn't the same", async () => {
  const sha = "a".repeat(40),
    files = { "C:/repos/api/a.js": "one\ntwo\nthree\n" },
    { panel, run, draw } = await docPanel(files),
    { exec } = host.state,
    blamed = `${sha} 2 2 1\nauthor Sam Lee\nauthor-time 1766600000\nsummary fix: two\nfilename a.js\n\ttwo`;
  host.state.exec = async (cmd, args, options) =>
    args.includes("blame")
      ? { code: 0, stdout: blamed, stderr: "" }
      : args.includes("--format=%B")
        ? { code: 0, stdout: "fix: two", stderr: "" }
        : cmd === "node"
          ? { code: 0, stdout: "{}" }
          : exec(cmd, args, options);
  await run((cx) => panel.show({ path: "a.js" }, cx));
  draw();
  await run((cx) => panel.who.open(1, cx));
  const changes = async (words) => {
    files["C:/repos/api/a.js"] = words;
    await run((cx) => cx.spawn((cx) => panel.checkCode(cx)));
    draw();
  };
  await changes("new\nnew 2\none\ntwo\nthree\n");
  assert.deepEqual([panel.who.card.isUp, panel.who.line, panel.who.card.now.line], [true, 3, 3]);
  await changes("new\nnew 2\none\nsecond\nthree\n");
  assert.equal(panel.who.card.isUp, false);
});

test("a commit of a file in another repo opens in that one's changes", async () => {
  const { panel, run } = await docPanel({ "C:/repos/web/src/x.js": "one\n", "C:/repos/api/a.js": "one\n" }),
    opened = () => host.state.shared["tc-changes.tabFrom"],
    commit = { sha: "b".repeat(40), line: 1 };
  panel.location = () => ({ cwd: "C:/repos/api", on: "studio", target: null });
  panel.on = "studio";
  await run((cx) => panel.show({ abs: "C:/repos/web/src/x.js", path: "C:/repos/web/src/x.js", here: true }, cx));
  panel.who.openCommit(panel.file, { ...commit, path: "src/x.js" });
  assert.deepEqual([opened().cwd, opened().on ?? null], ["C:/repos/web/src", null]);
  await run((cx) => panel.show({ path: "a.js" }, cx));
  panel.who.openCommit(panel.file, { ...commit, sha: "c".repeat(40), path: "a.js" });
  assert.deepEqual([opened().cwd, opened().on], ["C:/repos/api", "studio"]);
});

test("uses that couldn't be read are read again when asked, and a turn of the wheel with no card up draws nothing", async () => {
  const { panel, run, draw } = await docPanel({ "C:/repos/api/a.js": "one\ntwo\n" });
  await run((cx) => panel.show({ path: "a.js" }, cx));
  draw();
  const asked = Promise.reject(new Error("Couldn't read them"));
  asked.catch(() => {});
  panel.names.usesOf = async () => ({ rows: [], count: 0 });
  const list = panel.names.listUses({ name: { word: "one" }, asked }, { ...cx, spawn() {} }, false);
  await assert.rejects(list.load(cx));
  assert.deepEqual((await list.load(cx)).rows, []);

  let asks = 0;
  const wheel = find(draw(), "code").handlers.on_scroll_wheel;
  for (let i = 0; i < 10; i++) wheel({ delta: { x: 0, y: -40 } }, { ...cx, notify: () => asks++ });
  assert.equal(asks, 0);
});
