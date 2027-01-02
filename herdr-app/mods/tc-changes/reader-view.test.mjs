// Reader in the panel, over a real checkout: git and the files are real, Herdr is the fake.
import "../../test/midday.mjs"; // First: a commit made before midnight says its day, not its time.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import {
  existsSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
  mkdirSync,
  unlinkSync,
  realpathSync,
} from "node:fs";
import { join } from "node:path";
import { host, loadMod, find, findAll, kids, style, text, theme, saidNow } from "../../test/fake-host.mjs";
import { tempFolder } from "../../test/temp-folder.mjs";
import { distance } from "../../shared/look.js";
import { patience, until } from "../../test/patience.mjs";

let root, home;
const git = (...args) =>
  execFileSync(
    "git",
    [
      "-c",
      "user.name=t",
      "-c",
      "user.email=t@example.com",
      "-c",
      "core.autocrlf=false",
      "-c",
      "commit.gpgsign=false",
      ...args,
    ],
    { cwd: root, encoding: "utf8" },
  );
const write = (path, body) => {
  mkdirSync(join(root, path, ".."), { recursive: true });
  writeFileSync(join(root, path), body);
};
const guide =
  [
    "# Guide",
    "It opens in the list.",
    "## Setup",
    "Run the installer once.",
    ...Array.from({ length: 6 }, (_, i) => `Paragraph ${i} ${"stays the same ".repeat(20)}.`),
  ].join("\n\n") + "\n";
const code =
  Array.from({ length: 80 }, (_, i) =>
    i === 40 ? "export function save() {" : i > 40 && i < 50 ? `  step(${i});` : i === 50 ? "}" : `const a${i} = ${i};`,
  ).join("\n") + "\n";

before(() => {
  const dir = realpathSync.native(tempFolder("reader-view-")).replace(/\\/g, "/");
  root = `${dir}/api`;
  home = `${dir}/home`;
  mkdirSync(root);
  git("init", "-q", "-b", "main");
  write("guide.md", guide);
  write("save.js", code);
  write("old.js", "gone();\n");
  git("add", ".");
  git("commit", "-qm", "start");
  git("update-ref", "refs/remotes/origin/main", "HEAD");
  git("switch", "-qc", "me/quick-save");
  write("guide.md", guide.replace("Run the installer once.", "Run the installer twice."));
  git("commit", "-qam", "docs: say to install twice\n\nOnce left a stale link.");
  write("save.js", code.replace("step(45);", "step(45, now);"));
  unlinkSync(join(root, "old.js"));
  git("commit", "-qam", "feat: save at once");
  write("notes.md", "# Notes\n\nNot committed.\n");
});
// Windows won't remove a folder a git still runs in.
const running = new Set();
after(async () => {
  while (running.size) await Promise.all(running);
  rmSync(join(root, ".."), { recursive: true, force: true, maxRetries: 5 });
});

// Every panel opened here asks git the same few questions, and starting it hundreds of times is most of what these tests would wait
// for. So each is asked for real, and again only once a file git could go by has changed: any in the checkout, and in .git all but
// the objects, which its refs name by what's in them.
const answers = new Map();
const checkout = (dir) =>
  (existsSync(dir) ? readdirSync(dir, { withFileTypes: true }) : []).flatMap((each) => {
    const path = join(dir, each.name);
    if (each.isDirectory()) return each.name === "objects" ? [] : checkout(path);
    try {
      return [path, statSync(path).mtimeMs, readFileSync(path, "latin1")];
    } catch {
      return [path, performance.now()]; // Git's own lock, gone or shut by now, so nothing is kept for it.
    }
  });
const real = (_cmd, args, { cwd } = {}) => {
  // A session's words are read through git too, from outside the checkout.
  const asked = args.includes("tc-tail") ? null : JSON.stringify([args, cwd, checkout(cwd)]);
  if (answers.has(asked)) return Promise.resolve(answers.get(asked));
  const git = started(args, cwd);
  running.add(git);
  git.then((answer) => {
    running.delete(git);
    if (asked && JSON.stringify([args, cwd, checkout(cwd)]) === asked) answers.set(asked, answer);
  });
  return git;
};
const started = (args, cwd) =>
  new Promise((resolve) =>
    execFile("git", args, { cwd, encoding: "utf8", maxBuffer: 1e8 }, (error, stdout, stderr) =>
      resolve({ code: error ? (error.code ?? 1) : 0, stdout, stderr }),
    ),
  );

// The panel over the checkout once it has loaded, with `gh` answering as told.
async function open({
  width = 830,
  agent = {},
  gh = async () => ({ code: 1, stdout: "", stderr: "" }),
  exec,
  ...state
} = {}) {
  const asked = [],
    naps = [], // How long each of its pauses was to be, in ms.
    out = new Set(); // Its commands and pauses that aren't over.
  const counted = (its) => {
    const work = Promise.resolve(its);
    out.add(work);
    const over = () => out.delete(work);
    work.then(over, over);
    return work;
  };
  host.reset({
    props: { bare: true },
    home,
    focused: { terminal: "t1", cwd: root },
    terminals: [
      { address: "t1", state: "live", agent: "claude-code", cwd: root, name: "quick-save", status: "idle", ...agent },
    ],
    exec: (cmd, args, options) => {
      asked.push([cmd, ...args].join(" "));
      return counted(
        exec
          ? exec(cmd, args, options)
          : cmd === "git"
            ? real(cmd, args, options)
            : cmd === "gh"
              ? gh()
              : { code: 1, stdout: "", stderr: "" },
      );
    },
    readTextFile: async (path) => {
      try {
        return readFileSync(path, "utf8");
      } catch {
        return null;
      }
    },
    ...state,
  });
  const { default: Changes } = await loadMod("tc-changes/main.js"),
    panel = new Changes();
  const after = [],
    cx = {
      timer: { every() {}, after: (_ms, fn) => after.push(fn) },
      notify() {},
      stop_propagation() {},
      focus_handle: () => ({ focus() {}, is_focused: () => false }),
      write_to_clipboard() {},
      open_url: (url) => asked.push(`open ${url}`),
      sleep: (ms) => {
        naps.push(ms);
        const pause = new Promise((resolve) => setTimeout(resolve, ms >= 1000 ? ms : Math.min(ms, 5)).unref());
        return ms >= 1000 ? pause : counted(pause);
      },
      spawn: (job) => {
        let done = false;
        Promise.resolve(job(cx)).finally(() => {
          done = true;
        });
        return { is_done: () => done };
      },
    };
  // Done once nothing has been out for a few turns: its loops for commands and the folder watch never end. `each` is done all the while.
  const settle = async (each = () => {}) => {
    for (let quiet = 0, waits = patience(); quiet < 4;) {
      assert.ok(waits(), "the panel never finished loading");
      each();
      const isBusy = out.size || panel.loading || !panel.root;
      quiet = isBusy ? 0 : quiet + 1;
      await (isBusy ? Promise.race([...out, soon()]) : new Promise((resolve) => setImmediate(resolve)));
    }
  };
  panel.init({ bare: true }, cx);
  panel.width = width;
  panel.reader.height = 1000;
  await settle();
  const draw = () => panel.render(cx),
    click = (id) => find(draw(), id).handlers.on_click({}, cx);
  // The text of the page's Markdown pieces, which the fake kit keeps as their source.
  const items = () => panel.reader.page.items,
    pieces = () => items().flatMap((item) => (item.blocks ? [item.blocks[item.index].text] : []));
  const measure = () => {
    draw();
    for (const item of items()) panel.reader.page.heights.set(item.key, 100);
  };
  // Lets a fold that has started finish.
  const over = () => {
    after.splice(0).forEach((fn) => fn(cx));
    draw();
  };
  return { panel, cx, asked, naps, settle, draw, click, items, pieces, measure, over };
}
const soon = () => new Promise((resolve) => setTimeout(resolve, 5));
const lines = (node) => findAll(node, (n) => /^line-.*(?<!-lit)$/.test(n.elementId ?? "")).map(text);

test("a comparison enlarged from Changes stays clipped to the reader under its header", async (t) => {
  write("pair.md", "![Before: list](before.png) ![After: menu](after.png)\n");
  t.after(() => unlinkSync(join(root, "pair.md")));
  const { panel, draw, cx } = await open(),
    { page } = panel.reader;
  for (const path of ["before.png", "after.png"])
    page.images.set(`pair.md|${path}`, { path, size: { width: 640, height: 360 } });
  const reader = find(draw(), `reader-${page.id}`),
    visible = { x: 70, y: 210, width: 830, height: 900 },
    stage = findAll(reader, (n) => /^pair-.*pair\.md\|0$/.test(n.elementId) && n.handlers.on_click)[0],
    press = {
      bounds: { x: 100, y: 90, width: 640, height: 360 },
      local_position: { x: 90, y: 230 },
      position: { x: 190, y: 320 },
    };
  assert.ok(stage, "the changed Markdown has a pair");
  reader.handlers.on_mouse_move({ bounds: visible }, cx);
  stage.handlers["on_mouse_down left"](press, cx);
  stage.handlers.on_click(press, cx);
  const { pair } = host.ran.findLast(([name]) => name === "openOverlay")[1].props;
  assert.deepEqual(pair.from, press.bounds);
  assert.deepEqual(pair.within, visible);
});

test("removed paragraphs and whole sections use the default serif after a saved family retires", async () => {
  const { panel, cx } = await open({ shared: { "tc.docs.font": { font: "libron", serif: "bitter" } } });
  for (const kind of ["old", "gone"]) {
    const item = { kind, key: kind, count: 1, text: "An earlier paragraph." };
    const row = panel.reader.draw(item, theme(), { column: 640 }, cx);
    const words = findAll(row, (el) => style(el, "font_family") === "Literata");
    assert.deepEqual(
      words.map((el) => style(el, "text_size")),
      [17],
      kind,
    );
  }
});

test("old wording starts under a list item's words and stays flush left for a paragraph", async () => {
  const { panel, cx } = await open({ layoutOptions: {} });
  for (const [font, expected] of [
    ["allo", 22],
    ["roboto", 22],
    ["merriweather", 22],
    ["literata", 23],
  ]) {
    host.state.layoutOptions.reading_font = font;
    const left = (inset) => {
      const item = { kind: "old", key: "old", like: "text", text: "Earlier wording.", inset };
      const row = panel.reader.draw(item, theme(), { column: 640 }, cx);
      return style(kids(row)[0], "pl");
    };
    assert.deepEqual([left(false), left(true)], [0, expected], font);
  }
});

test("Changes opens in Reader, saying what the branch does and giving each file a line", async () => {
  const { draw } = await open(),
    page = draw();

  assert.match(text(page), /Quick save/);
  assert.match(text(find(page, "summary-source")), /^From 2 commit messages, and 1 file also has uncommitted changes$/);
  assert.match(text(page), /Save at once\d+:\d\d[ap]mSay to install twice/);
  assert.deepEqual(lines(page), ["Mguide.mdSetup+1−1", "Anotes.mdNew+3", "Dold.jsDeleted−1", "Msave.jssave+1−1"]);
  // Each pair is the last thing in its row, with one gap in it and no column's width, and ends as far in as those in the files' bars.
  const pairs = findAll(find(page, "file-lines"), (n) => style(n, "mr") === distance.box),
    bar = findAll(page, (n) => style(n, "px") === distance.box && /^Mguide\.md/.test(text(n)))[0];
  assert.deepEqual(pairs.map(text), ["+5−3", "+1−1", "+3", "−1", "+1−1"]);
  for (const pair of pairs)
    assert.ok(findAll(pair, (n) => style(n, "w") || style(n, "min_w")).length === 0 && style(pair, "gap") === 5);
  assert.match(text(bar), /Viewed\+1−1$/);
  const rooms = findAll(page, (n) => style(n, "px") === distance.box && /Viewed/.test(text(n))).map((n) =>
    style(findAll(n, (el) => style(el, "min_w") > 0 && /^[+−]/.test(text(el)))[0], "min_w"),
  );
  assert.ok(rooms.length > 1 && new Set(rooms).size === 1, "so Viewed is at one spot in each");
});

// Another copy of the panel over the same folder, as after an update, which brings new code.
async function updated({ panel, cx }, { sameCode = false, bare = true } = {}) {
  const { default: Newer } = await loadMod("tc-changes/main.js"),
    next = new (sameCode ? panel.constructor : Newer)();
  host.state.props = { bare };
  next.init({ bare }, cx);
  next.width = panel.width;
  return next;
}
const carriesOn = (t) => {
  t.after(() => ["TC_CARRIES_ON", "tcCarriesOn"].forEach((name) => delete globalThis[name]));
  globalThis.TC_CARRIES_ON = true;
};

test("after an update the page is up at once, where it was, and then what git says now", async (t) => {
  carriesOn(t);
  const { panel, cx, measure } = await open();
  measure();
  panel.reader.page.opened.add("a fold");
  const { page } = panel.reader;
  page.scroll.offset = () => ({ x: 0, y: 250 });
  assert.equal(find(panel.render(cx), "scroll-anchor"), null);
  // Herdr lets go of a view's handles with the view.
  page.scroll.offset = page.scroll.viewport_size = () => assert.fail("released");
  write("late.md", "# Late\n");
  t.after(() => unlinkSync(join(root, "late.md")));

  const next = await updated({ panel, cx }),
    reader = () => text(find(next.render(cx), "reader")),
    first = find(next.render(cx), "reader");
  assert.match(text(first), /Quick save/, "its first draw has it");
  assert.equal(style(find(first, "stays-down"), "top"), 250, "as far down as it was");
  next.reader.page.scroll.y = 250; // Where Herdr has scrolled it by the next frame.
  assert.ok(next.reader.page.opened.has("a fold"));
  assert.notEqual(next.reader.page, page);
  const lent = next.reader.page.sections.get("save.js");
  while (next.loading) await new Promise((done) => setTimeout(done, 5));
  assert.match(reader(), /late\.md/);
  assert.notEqual(next.reader.page.sections.get("save.js"), lent, "this code read each file for itself");
  assert.equal(next.reader.held?.anchor.top, 250, "and it stays there");
});

test("another tab on the same folder, and one that compares something else, start on their own", async (t) => {
  carriesOn(t);
  const was = await open();
  const tab = await updated(was, { sameCode: true });
  tab.render(was.cx);
  assert.equal(tab.reader.page, null);
  while (tab.loading) await new Promise((done) => setTimeout(done, 5));

  was.panel.options = { ...was.panel.options, compare: "last" };
  tab.options = { ...tab.options, compare: "last" };
  const next = await updated(was);
  next.render(was.cx);
  assert.equal(next.reader.page, null);
  while (next.loading) await new Promise((done) => setTimeout(done, 5));
});

test("a page from the last copy that can't be drawn is given back, and the panel's own comes", async (t) => {
  carriesOn(t);
  const { panel, cx } = await open();
  const next = await updated({ panel, cx });
  next.refresh(cx);
  assert.ok(next.reader.page);
  next.reader.page.items = [{ kind: "file", key: "broken" }];
  next.render(cx);
  assert.equal(next.reader.page, null);
  while (next.loading) await new Promise((done) => setTimeout(done, 5));
  assert.match(text(next.render(cx)), /Quick save/);
});

const loaded = async (panel) => {
  while (panel.loading) await new Promise((done) => setTimeout(done, 5));
};

test("a first look that fails after an update says so instead of keeping the last copy's page up", async (t) => {
  carriesOn(t);
  const was = await open(),
    next = await updated(was);
  next.reader.load = async () => {
    throw new Error("index file corrupt");
  };
  next.refresh(was.cx);
  assert.ok(next.reader.page);
  await loaded(next);
  assert.equal(next.reader.page, null);
  assert.match(text(next.render(was.cx)), /index file corrupt/);
});

test("a page given back while the files are being read is built again from what was read", async (t) => {
  carriesOn(t);
  const was = await open(),
    next = await updated(was),
    { compose } = next.reader;
  let gone = false;
  next.refresh(was.cx);
  // The words are in and the files aren't when a draw fails on it.
  next.reader.readSections = async (...args) => {
    const sections = await Object.getPrototypeOf(next.reader).readSections.apply(next.reader, args);
    while (!gone) await new Promise((done) => setTimeout(done, 5));
    return sections;
  };
  next.reader.compose = () => {
    compose.call(next.reader);
    if (gone) return;
    gone = true;
    next.reader.page.items = [{ kind: "file", key: "broken" }];
    next.render(was.cx);
    assert.equal(next.reader.page, null);
  };
  await loaded(next);
  assert.ok(next.reader.page?.sections.get("save.js"));
  assert.match(text(find(next.render(was.cx), "reader")), /guide\.md/);
});

test("a tab doesn't take the side panel's page in an update", async (t) => {
  carriesOn(t);
  t.after(() => (host.state.props = { bare: true }));
  const was = await open(),
    tab = await updated(was, { bare: false });
  tab.lastFocus = was.panel.lastFocus;
  tab.refresh(was.cx);
  assert.equal(tab.reader.page, null);
  await loaded(tab);
});

test("a copy nobody has seen yet hands on the place it was given", async (t) => {
  carriesOn(t);
  const was = await open();
  was.measure();
  was.panel.reader.page.at = 250;
  const next = await updated(was);
  next.refresh(was.cx);
  next.reader.moved(); // What its timer asks, on screen or not.
  assert.equal(next.reader.page.at, 250);
  await loaded(next);
});

test("a pull request that was still being asked for is asked for again after an update", async (t) => {
  carriesOn(t);
  const was = await open(),
    pull = { title: "Quick save" };
  was.panel.reader.pulls = new Map([
    ["asking", { at: Date.now(), pull: null }],
    ["again", { at: Date.now(), pull }],
    ["knows", { at: Date.now(), pull, answered: true }],
  ]);
  const next = await updated(was);
  next.refresh(was.cx);
  const { pulls } = next.reader;
  assert.deepEqual(
    ["asking", "again", "knows"].map((key) => [pulls.get(key).at > 0, pulls.get(key).pull]),
    [
      [false, null],
      [false, pull],
      [true, pull],
    ],
  );
  await loaded(next);
});

test("a commit is lit by Herdr alone, so its row is dark once the menu a right click opened has closed", async () => {
  const { draw, cx } = await open(),
    row = () =>
      findAll(draw(), (el) => el.handlers?.["on_mouse_down right"] && /Say to install twice/i.test(text(el)))[0],
    light = () => findAll(row(), (el) => /-lit$/.test(el.elementId ?? ""))[0],
    fill = () => style(light(), "bg");
  const atRest = fill();
  light().handlers.on_hover(true, cx);
  assert.deepEqual(fill(), atRest);
  row().handlers["on_mouse_down right"]({ position: { x: 90, y: 400 } }, cx);
  assert.deepEqual(fill(), atRest);
  assert.equal(host.ran.at(-1)[0], "openOverlay");
});

test("a doc's change shows as its page, old words above new, and code under the function it's in", async () => {
  const { items, draw } = await open();
  const of = (path) =>
    items()
      .filter((item) => item.path === path)
      .map((item) => item.kind);

  assert.deepEqual(of("guide.md"), ["file", "fold", "piece", "old", "piece", "fold"]);
  assert.deepEqual(of("old.js"), ["file"], "a deleted file is one line");
  assert.deepEqual(of("save.js"), ["file", "code"]);
  assert.match(text(draw()), /Run the installer once\./);
  assert.match(text(draw()), /Line 44save/);
});

test("a line that changed says so with a + or a −, not by its color alone", async () => {
  const { items, draw } = await open(),
    all = items().filter(({ kind }) => kind === "code");
  assert.ok(all.some(({ rows }) => rows.some(({ kind }) => kind === "+")));
  for (const { key, rows } of all)
    for (const [at, { kind }] of rows.entries())
      assert.equal(text(kids(find(draw(), `code-${key}|${at}`))[0]), { "+": "+", "-": "−" }[kind] ?? "");
});

test("an added Markdown draft in Changes shows the page and can show its code", async (t) => {
  write("draft.md", "# Shipping\n\n```markdown\n## Shop\n\n**Ready**\n```");
  t.after(() => unlinkSync(join(root, "draft.md")));
  const { draw, cx } = await open();
  const button = findAll(draw(), (n) => /^draft-.*-code$/.test(n.elementId))[0];
  assert.ok(button);
  assert.doesNotMatch(text(draw()), /## Shop/);
  button.handlers.on_click({}, cx);
  assert.match(text(draw()), /## Shop/);
});

test("the old words above a change become readable in place and stay selectable", async () => {
  const { panel, items, draw, cx, over } = await open(),
    item = items().find((item) => item.kind === "old"),
    id = `${panel.reader.page.id}|${item.key}`,
    passage = () => find(draw(), `${id}-passage`),
    clear = () => find(passage(), `${id}-clear`);
  passage().handlers.on_hover(true, cx);
  assert.equal(style(clear(), "opacity"), 0);
  over();
  assert.equal(style(clear(), "opacity"), 1);
  const [words] = findAll(clear(), (el) => el.kind === "text_view");
  assert.ok(words?.handlers.on_selection_change);
  passage().handlers.on_hover(false, cx);
  over();
  assert.equal(style(clear(), "opacity"), 0);
});

test("what a link in a page says is what pressing it does", async () => {
  const { panel, cx, draw } = await open();
  draw();
  const says = (url) => panel.reader.linkSays(theme(), "guide.md")(url),
    went = (url) => {
      panel.reader.want = null;
      panel.reader.openLink(url, "guide.md", cx);
      return panel.reader.want;
    };
  assert.equal(says("#top").under, "On this page");
  assert.equal(
    panel.reader.headed("guide.md").blocks,
    panel.reader.headed("guide.md").blocks,
    "one list for all its links",
  );
  assert.equal(went("#top")?.path, "guide.md");
  assert.equal(says("#nowhere"), "There's no section by that name");
  assert.equal(went("#nowhere"), null);
  assert.equal(says("save.js").under, "Opens in Files");
  panel.on = "mac";
  assert.equal(says("../elsewhere.md").under, "On another computer");
  panel.on = null;
});

test("a link to a file outside the checkout opens it, and says when it can't", async () => {
  const said = [],
    { panel, cx, asked } = await open({ notify: ({ title }) => said.push(title) }),
    above = root.slice(0, root.lastIndexOf("/"));
  writeFileSync(`${above}/a note.md`, "# Outside\n");
  const press = async (url) => {
    const jobs = [];
    panel.reader.openLink(url, "guide.md", { ...cx, spawn: (job) => jobs.push(job(cx)) });
    await Promise.all(jobs);
  };

  await press("../a%20note.md");
  assert.equal(saidNow["tc.docs.open"]?.path, `${above}/a note.md`);
  await press(`file:///${above.replace(/^\//, "")}/gone.md`);
  assert.equal(said.at(-1), "Couldn't find gone.md");
  await press("//host/share/a.md");
  assert.equal(said.at(-1), "Herdr only opens files on this computer", "looking for it would sign in to that host");
  writeFileSync(`${above}/side.js`, "one\ntwo\n");
  for (const link of ["../side.js#L2", "../side.js:2", "save.js#L2"]) {
    await press(link);
    const { path, line } = host.state.shared["tc-files.open"];
    assert.deepEqual([path, line], [link.replace(/^\.\.\/|[#:].*/g, ""), 2], link);
  }
  writeFileSync(`${root}/next.md`, "# Next\n\n## Steps\n");
  await press("next.md#steps");
  assert.equal(host.state.shared["tc-files.open"].section, "#steps", "at the heading its tooltip names");
  unlinkSync(`${root}/next.md`);
  mkdirSync(`${root}/some-folder`);
  for (const link of ["some-folder/", "some-folder"]) {
    const before = asked.length;
    await press(link);
    assert.match(asked.slice(before).join(), /Invoke-Item.*some-folder|open -R .*some-folder/, link);
  }
  rmSync(`${root}/some-folder`, { recursive: true });
  const shown = [],
    inFiles = panel.showInFiles;
  panel.showInFiles = (_, path, line) => shown.push([path, line]);
  await press("beside.js:3");
  panel.showInFiles = inFiles;
  assert.match(shown.join(), /beside\.js,3$/);
  await press("~/gone/x.js");
  assert.equal(said.at(-1), "Couldn't find x.js", "in the home folder, not one called ~ here");
  writeFileSync(`${root}/shot.png`, "x");
  await press("shot.png");
  unlinkSync(`${root}/shot.png`);
  assert.equal(saidNow["tc.docs.open"]?.picture, `${root}/shot.png`, "Files can't show one");
  panel.on = "mac";
  await press("../a%20note.md");
  assert.equal(said.at(-1), "That file is on another computer");
});

test("a pushed branch's pull request speaks for it, and a branch that was never pushed isn't asked about", async () => {
  const gh = async () => ({
    code: 0,
    stdout: JSON.stringify({
      number: 12,
      title: "Quick save",
      body: "Saves without a dialog.",
      url: "https://example.com/pull/12",
    }),
    stderr: "",
  });
  const loose = await open({ gh });
  assert.ok(!loose.asked.some((line) => line.startsWith("gh ")));

  git("config", "branch.me/quick-save.remote", "origin");
  git("config", "branch.me/quick-save.merge", "refs/heads/me/quick-save");
  git("config", "remote.origin.url", "https://example.com/x.git");
  git("config", "remote.origin.fetch", "+refs/heads/*:refs/remotes/origin/*");
  git("update-ref", "refs/remotes/origin/me/quick-save", "HEAD");
  try {
    git("config", "branch.me/quick-save.merge", "refs/heads/main");
    assert.ok(
      !(await open({ gh })).asked.some((line) => line.startsWith("gh ")),
      "it tracks the branch it was cut from",
    );
    git("config", "branch.me/quick-save.merge", "refs/heads/me/quick-save");
    const { draw, click, asked, pieces } = await open({ gh });
    assert.match(text(draw()), /Quick saveFrom pull request #12/);
    assert.equal(pieces()[0], "Saves without a dialog.");
    click("summary-source");
    assert.equal(asked.at(-1), "open https://example.com/pull/12");
  } finally {
    git("config", "--remove-section", "branch.me/quick-save");
    git("update-ref", "-d", "refs/remotes/origin/me/quick-save");
  }
});

for (const [account, pid] of [
  [".claude", 4241],
  [".claude2", 4242],
]) {
  test(`${account}: uncommitted work is told by what its session last said, and by its files alone when that's older`, async () => {
    const said = (at) => {
      mkdirSync(`${home}/${account}/sessions`, { recursive: true });
      writeFileSync(`${home}/${account}/sessions/${pid}.json`, JSON.stringify({ sessionId: `abc-${pid}`, cwd: root }));
      const folder = `${home}/${account}/projects/${root.replace(/[^A-Za-z0-9]/g, "-")}`;
      mkdirSync(folder, { recursive: true });
      writeFileSync(
        `${folder}/abc-${pid}.jsonl`,
        JSON.stringify({
          type: "assistant",
          timestamp: new Date(at).toISOString(),
          message: {
            stop_reason: "end_turn",
            content: [{ type: "text", text: "The notes are in. Nothing else changed." }],
          },
        }) + "\n",
      );
    };
    const shown = async () =>
      await open({
        localStorage: { options: JSON.stringify({ compare: "uncommitted" }) },
        hc: async () => ({ code: 0, stdout: JSON.stringify({ foreground: { pid } }), stderr: "" }),
      });

    said(Date.now());
    const told = await shown();
    assert.match(text(told.draw()), /Uncommitted changesFrom what Quick save last said, \d+:\d\d[ap]m/);
    assert.equal(told.pieces()[0], "The notes are in. Nothing else changed.");
    said(Date.now() - 86400000);
    assert.match(text((await shown()).draw()), /Uncommitted changesNo commit or pull request describes this yet1 file/);
  });
}

test("focus moving to another session in the folder tells what that one said, though the first one's answer comes late", async () => {
  const folder = `${home}/.claude/projects/${root.replace(/[^A-Za-z0-9]/g, "-")}`;
  mkdirSync(`${home}/.claude/sessions`, { recursive: true });
  mkdirSync(folder, { recursive: true });
  for (const [pid, id, words] of [
    [1, "one", "The first is in."],
    [2, "two", "The second is in."],
  ]) {
    writeFileSync(`${home}/.claude/sessions/${pid}.json`, JSON.stringify({ sessionId: id, cwd: root }));
    writeFileSync(
      `${folder}/${id}.jsonl`,
      JSON.stringify({
        type: "assistant",
        timestamp: new Date().toISOString(),
        message: { stop_reason: "end_turn", content: [{ type: "text", text: words }] },
      }) + "\n",
    );
  }
  let slow = null,
    isAsked = false;
  const { panel, cx, draw, settle, pieces } = await open({
    localStorage: { options: JSON.stringify({ compare: "uncommitted" }) },
    terminals: ["t1", "t2"].map((address) => ({
      address,
      state: "live",
      agent: "claude-code",
      cwd: root,
      name: address,
      status: "idle",
    })),
    hc: async ([, address]) => {
      if (address === "t1" && slow) {
        isAsked = true;
        await slow;
      }
      return { code: 0, stdout: JSON.stringify({ foreground: { pid: Number(address.slice(1)) } }), stderr: "" };
    },
  });
  const focus = async (terminal) => {
    host.state.focused = { terminal, cwd: root };
    draw();
    await settle();
    draw();
  };
  assert.equal(pieces()[0], "The first is in.");
  await focus("t2");
  assert.equal(pieces()[0], "The second is in.");
  assert.match(text(find(draw(), "summary-source")), /^From what t2 last said/);

  let letGo;
  slow = new Promise((resolve) => {
    letGo = resolve;
  });
  await focus("t1");
  isAsked = false;
  panel.refresh(cx, true);
  await until(() => isAsked);
  host.state.focused = { terminal: "t2", cwd: root };
  draw();
  letGo();
  await settle();
  draw();
  await settle();
  assert.equal(pieces()[0], "The second is in.", "the first one's late answer is dropped");
});

test("with every change taken back, Reader says so though a filter is left over from List, and List does too", async () => {
  const names = Array.from({ length: 10 }, (_, i) => `n${i}.txt`),
    notes = readFileSync(join(root, "notes.md"), "utf8");
  for (const name of names) write(name, "x\n");
  try {
    const { panel, cx, settle, draw } = await open({
      localStorage: { options: JSON.stringify({ compare: "uncommitted" }) },
    });
    panel.filter = "n1";
    for (const name of [...names, "notes.md"]) unlinkSync(join(root, name));
    panel.refresh(cx, true);
    await settle();
    assert.match(text(draw()), /No uncommitted changes/);
    assert.doesNotMatch(text(draw()), /Loading changes/);
    panel.setView("list");
    assert.match(text(draw()), /No uncommitted changes/);
  } finally {
    write("notes.md", notes);
    for (const name of names) rmSync(join(root, name), { force: true });
  }
});

test("a page that couldn't be made says what went wrong rather than loading forever", async () => {
  const { panel, cx, settle, draw } = await open();
  panel.reader.clear();
  panel.reader.load = async () => {
    throw new Error("out of memory");
  };
  panel.loadReader(panel.context, cx);
  await settle();
  assert.match(text(draw()), /out of memory/);
});

test("List opens the file being read at that line, and Reader comes back to it", async () => {
  const { panel, cx, click, settle, measure, items, draw } = await open();
  measure();
  panel.reader.goTo("save.js", 46);
  draw();
  click("view-list");
  await settle();

  assert.equal(panel.open, "save.js");
  assert.equal(panel.rows.at(panel.diffScroll.scrolledTo.at(-1)).number, 44, "where the part starts");
  assert.deepEqual(host.state.shared["tc-changes.lists"], ["t1"], "this session keeps List");

  click("view-reader");
  await settle();
  draw();
  assert.deepEqual(host.state.shared["tc-changes.lists"], []);
  assert.equal(items()[panel.reader.reading()].path, "save.js");

  click("view-list");
  await settle();
  panel.pick("notes.md", cx);
  await settle();
  click("view-reader");
  await settle();
  draw();
  assert.equal(items()[panel.reader.reading()].path, "notes.md", "a file picked in List is the one Reader opens at");
});

test("the floating bar counts the changes, and ticking one off goes to the next file", async () => {
  const { panel, draw, click, measure, settle, items, cx } = await open();
  measure();
  assert.equal(find(draw(), "reader-bar"), null, "the summary needs no bar");

  panel.reader.stepChange(1);
  assert.match(text(find(draw(), "reader-bar")), /^1 of 4 changesViewed, next file$/);
  const bar = () => find(draw(), "reader-bar-in");
  bar().handlers.on_size_change({ width: 330, height: 40 }, cx);
  bar().handlers.on_hover(true, cx);
  click("viewed-next");
  await settle();
  draw();

  assert.equal(panel.files.find((file) => file.path === "guide.md").viewed, true);
  assert.equal(items()[panel.reader.reading()].path, "notes.md");
  for (let i = 0; i < 3; i++) {
    click("viewed-next");
    await settle();
    draw();
  }
  assert.ok(panel.files.every((file) => file.viewed));
  assert.match(text(find(draw(), "reader-bar")), /All viewed$/);
  panel.files.find((file) => file.path !== panel.reader.place().path).viewed = false;
  assert.match(text(find(draw(), "viewed-next")), /^Next file$/);
  assert.equal(style(bar(), "min_w"), 330, "its arrows stay where they were");
  bar().handlers.on_hover(false, cx);
  for (const width of [576, 1344]) {
    panel.width = width;
    assert.equal(style(find(draw(), "viewed-next"), "w"), undefined, "no room saved for Viewed, next file");
    assert.equal(style(bar(), "min_w"), undefined);
  }
});

// A panel whose first hash of a new file waits until it's let go.
async function openHashing(state) {
  let letGo;
  const held = new Promise((resolve) => {
    letGo = resolve;
  });
  const exec = async (cmd, args, options) => {
    if (cmd !== "git") return { code: 1, stdout: "", stderr: "" };
    if (args.includes("hash-object")) await held;
    return real(cmd, args, options);
  };
  return { ...(await open({ exec, ...state })), letGo };
}
const markedIn = (compare) =>
  Object.keys(
    JSON.parse(
      host.state.localStorage?.[`viewed::${root}:${compare}`] ??
        localStorage.getItem(`viewed::${root}:${compare}`) ??
        "{}",
    ),
  );

test("a file ticked off just before a switch of what's compared is viewed in the comparison it was ticked in", async () => {
  const { panel, cx, draw, click, measure, settle, letGo } = await openHashing(),
    { reader } = panel;
  measure();
  reader.goTo("notes.md");
  draw();
  click("viewed-next");
  panel.setOption("compare", "uncommitted", cx);
  letGo();
  await settle();
  assert.deepEqual([markedIn("branch"), markedIn("uncommitted")], [["notes.md"], []]);
  assert.equal(panel.files.find((file) => file.path === "notes.md").viewed, false);
});

test("a change made while reading leaves the words on screen where they are", async () => {
  const { panel, cx, draw, measure, settle, items } = await open(),
    { reader } = panel;
  measure();
  const { scroll } = reader.page,
    at = items().findIndex((item) => item.path === "guide.md" && item.kind === "old");
  scroll.y = at * 100 - 100;
  write("aaa.md", "# First\n\nNow on top.\n");
  try {
    panel.refresh(cx, true);
    await settle();
    measure();
    reader.held.moved = true;
    const page = draw(),
      now = items().findIndex((item) => item.path === "guide.md" && item.kind === "old");
    assert.ok(now > at, "there is more above it");
    assert.equal(style(find(page, "scroll-anchor"), "top"), now * 100 - 100);
  } finally {
    unlinkSync(join(root, "aaa.md"));
  }
});

test("a commit that changes only the words around what's left uncommitted shows them on the page", async () => {
  const start = git("rev-parse", "HEAD").trim(),
    was = readFileSync(join(root, "guide.md"), "utf8"),
    edited = (text) => text.replace("Paragraph 5 stays", "Paragraph 5 now stays");
  write("guide.md", edited(was));
  try {
    const { panel, cx, settle, pieces } = await open({
      localStorage: { options: JSON.stringify({ compare: "uncommitted" }) },
    });
    panel.reader.page.opened.add(panel.reader.page.items.find((item) => item.kind === "fold").foldKey);
    panel.reader.compose();
    assert.ok(pieces().includes("Setup"));
    const renamed = was.replace("## Setup", "## Installing");
    write("guide.md", renamed);
    git("commit", "-qam", "docs: rename a heading");
    write("guide.md", edited(renamed));
    panel.refresh(cx, true);
    await settle();
    panel.reader.page.opened.add(panel.reader.page.items.find((item) => item.kind === "fold").foldKey);
    panel.reader.compose();
    assert.ok(pieces().includes("Installing"), pieces().slice(0, 4).join(" | "));
  } finally {
    git("reset", "-q", "--hard", start);
  }
});

test("a comment opens in List, where its card is", async () => {
  const { panel, cx, settle } = await open();
  panel.openComment(
    { id: "c1", path: "save.js", lines: "46", marks: ["+46"], quote: ["+  step(45, now);"], text: "Why?" },
    cx,
  );
  await settle();

  assert.equal(panel.view(), "list");
  assert.equal(panel.open, "save.js");
});

test("a comment half typed in List is still there after a look at Reader", async () => {
  const { panel, cx, settle } = await open();
  panel.showView("list", cx);
  await settle();
  panel.setDraft("Half typed");
  panel.showView("reader", cx);
  await settle();
  assert.equal(panel.draft, "Half typed");
});

test("a new file that's emptied stops counting the lines it had, with nothing else changed", async () => {
  const { panel, cx, settle, draw } = await open();
  panel.setOption("compare", "uncommitted", cx);
  await settle();
  assert.deepEqual(lines(draw()), ["Anotes.mdNew+3"]);
  const was = readFileSync(join(root, "notes.md"), "utf8");
  write("notes.md", "");
  try {
    panel.context.dirtyAt = Date.now() + 1;
    panel.refresh(cx);
    await settle();
    assert.equal(panel.files[0].add, 0);
    assert.doesNotMatch(lines(draw())[0], /3/);
  } finally {
    write("notes.md", was);
  }
});

test("a git answer that never came is said to be unread, and keeps what was there", async () => {
  let broken = true;
  const exec = (cmd, args, options) =>
    cmd !== "git"
      ? Promise.resolve({ code: 1, stdout: "", stderr: "" })
      : broken && args.includes("--src-prefix=a/")
        ? Promise.resolve({ code: 128, stdout: "", stderr: "" })
        : real(cmd, args, options);
  const { panel, cx, settle, draw } = await open({ exec }),
    refresh = async () => {
      panel.refresh(cx);
      await settle();
      return lines(draw()).find((line) => line.includes("save.js"));
    };

  assert.match(await refresh(), /Couldn't be read/);
  broken = false;
  assert.match(await refresh(), /save/);
  broken = true;
  assert.doesNotMatch(await refresh(), /Couldn't/);
});

test("a file added while reading neither breaks a draw nor moves which file gets ticked", async () => {
  const { panel, cx, settle, draw, measure } = await open();
  measure();
  panel.reader.goTo("save.js");
  draw();
  write("a-first.md", "# First\n");
  try {
    panel.refresh(cx);
    await settle(draw);
    draw();
    assert.ok(panel.files.some((file) => file.path === "a-first.md"));
    assert.equal(panel.reader.place().path, "save.js");
  } finally {
    unlinkSync(join(root, "a-first.md"));
  }
});

test("past the files a page holds, the bar goes on to the rest in List", async () => {
  const { panel, cx, settle, draw, click } = await open(),
    { page } = panel.reader;
  page.shown = page.shown.slice(0, 1);
  for (const file of page.shown) file.viewed = true;
  panel.reader.goTo(page.shown[0].path);
  assert.match(text(find(draw(), "viewed-next")), /The rest in List/);
  click("viewed-next");
  await settle();
  assert.equal(panel.view(), "list");
  assert.equal(panel.files.find((file) => file.path === panel.open).viewed, false);
});

// A view over the page with every item 100 high, as if scrolled there.
const scrollTo = (panel, y) => {
  panel.reader.page.scroll.offset = () => ({ x: 0, y });
};

test("a page that moves under the file jumped to still ticks that file", async () => {
  const { panel, cx, settle, draw, measure } = await open(),
    { reader } = panel;
  measure();
  const last = reader.page.shown.at(-1).path;
  reader.goTo(last);
  draw();
  reader.held = null;
  scrollTo(panel, 120);
  reader.reading();
  assert.equal(reader.place().path, last);
  write("a-first.md", "# First\n");
  try {
    panel.refresh(cx);
    await settle();
    reader.held = null;
    scrollTo(panel, 420);
    assert.equal(reader.place().path, last);
    reader.scrolled(cx);
    scrollTo(panel, 0);
    reader.reading();
    assert.equal(reader.landed, null);
  } finally {
    unlinkSync(join(root, "a-first.md"));
  }
});

test("one diff too big to print leaves the files beside it readable", async () => {
  const exec = (cmd, args, options) =>
    cmd !== "git"
      ? Promise.resolve({ code: 1, stdout: "", stderr: "" })
      : args.includes("--src-prefix=a/") && args.includes("save.js")
        ? Promise.resolve({ code: 1, stdout: "", stderr: "" })
        : real(cmd, args, options);
  const { panel, cx, settle, draw } = await open({ exec });
  panel.refresh(cx);
  await settle();
  const shown = lines(draw());
  assert.match(
    shown.find((line) => line.includes("save.js")),
    /Couldn't be read/,
  );
  assert.match(
    shown.find((line) => line.includes("guide.md")),
    /Setup/,
  );
});

test("with nothing changed, Reader doesn't ask to be drawn again", async () => {
  const { panel } = await open();
  panel.reader.page.files = [];
  assert.equal(panel.reader.moved(), false);
});

test("when git itself fails, Reader soon stops asking", async () => {
  let asked = 0;
  const exec = (cmd, args, options) => {
    if (args.includes("--src-prefix=a/")) {
      asked++;
      return Promise.resolve({ code: 1, stdout: "", stderr: "" });
    }
    return cmd === "git" ? real(cmd, args, options) : Promise.resolve({ code: 1, stdout: "", stderr: "" });
  };
  const { panel } = await open({ exec });
  const files = Array.from({ length: 90 }, (_, i) => ({ path: `f${i}.js`, status: "M", add: 1, del: 1 }));
  asked = 0;
  const sections = await panel.reader.readSections(files, new Map(), panel.options, () => true, {
    sleep: async () => {},
  });
  assert.equal(sections.size, 90);
  assert.ok(asked <= 45, `${asked} calls`);
});

test("with whitespace hidden, a file with only that changed isn't listed, by an older git either", async () => {
  write("guide.md", readFileSync(join(root, "guide.md"), "utf8").replace("# Guide", "#  Guide"));
  // Before 2.52, git's names ignored -w while its counts didn't.
  const exec = (cmd, args, options) =>
    cmd !== "git"
      ? Promise.resolve({ code: 1, stdout: "", stderr: "" })
      : args.includes("--raw")
        ? Promise.all([
            real(
              cmd,
              args.filter((arg) => arg !== "--numstat" && arg !== "-w"),
              options,
            ),
            real(
              cmd,
              args.filter((arg) => arg !== "--raw"),
              options,
            ),
          ]).then(([names, counts]) => ({ ...counts, stdout: names.stdout + counts.stdout }))
        : real(cmd, args, options);
  try {
    const { panel, cx, settle } = await open({ exec }),
      listed = () => panel.files.map((file) => file.path);
    panel.setOption("compare", "uncommitted", cx);
    panel.setOption("hideWhitespace", false, cx);
    await settle();
    assert.ok(listed().includes("guide.md"));
    panel.setOption("hideWhitespace", true, cx);
    await settle();
    assert.deepEqual(listed(), ["notes.md"]);
  } finally {
    git("checkout", "-q", "--", "guide.md");
  }
});

test("ticking a new file off in Reader goes on once its hash is back", async () => {
  const { panel, cx, draw, measure, settle, letGo } = await openHashing(),
    { reader } = panel;
  measure();
  reader.goTo("notes.md");
  draw();
  // Herdr refuses the press's own `cx` by the time the hash is back.
  let over = false,
    told = 0;
  const failed = [],
    valid = () => {
      if (over) throw new Error("cx is no longer valid");
    };
  find(draw(), "viewed-next").handlers.on_click(
    {},
    {
      ...cx,
      notify: valid,
      spawn(task) {
        valid();
        return task({
          ...cx,
          notify() {
            told++;
          },
        }).catch((e) => failed.push(e.message));
      },
    },
  );
  over = true;
  letGo();
  await settle();
  assert.deepEqual(failed, []);
  assert.ok(told > 0);
});

test("no file moves under the pointer when a session commits: the list is read again once it leaves or has rested", async (t) => {
  t.after(() => t.mock.timers.reset());
  const { panel, cx, settle, draw } = await open();
  for (const [view, list] of [
    ["reader", "file-lines"],
    ["list", "changes-rows"],
  ]) {
    panel.showView(view, cx);
    await settle();
    const on = () => find(draw(), list).handlers;
    let asked = 0;
    panel.refresh = () => asked++;
    const due = () => {
      Object.assign(panel.context, { dirtyAt: 1, watchAt: 0 });
      asked = 0;
      panel.refreshIfDue(cx);
      return asked;
    };
    assert.equal(due(), 1, view);
    on().on_mouse_move({}, cx);
    assert.equal(due(), 0, "on its way to a row");
    on().on_hover(false, cx);
    assert.equal(due(), 1);
    on().on_mouse_move({}, cx);
    t.mock.timers.enable({ apis: ["Date"], now: Date.now() + 5001 });
    assert.equal(due(), 1, "left lying there");
    const move = on().on_mouse_move; // Once, since a draw looks too.
    let waited = 0;
    for (; waited < 20; waited++) {
      move({}, cx);
      if (due()) break;
      t.mock.timers.tick(1000);
    }
    assert.equal(waited, 5, "it goes on moving, and the files change all the same");
    on().on_hover(false, cx);
    t.mock.timers.reset();
    delete panel.refresh;
  }
});

test("a file found by a look that was already under way comes once the pointer has left the list", async (t) => {
  const began = [];
  let slow = null;
  const exec = async (cmd, args, options) => {
    if (cmd !== "git") return { code: 1, stdout: "", stderr: "" };
    if (args.includes("--raw") && slow) {
      began.push(args);
      await slow;
    }
    return real(cmd, args, options);
  };
  const { panel, cx, draw, settle, naps } = await open({ exec }),
    listed = () => panel.files.map((file) => file.path);
  // Once a look has read all it wanted, and only looks again and again (LOOK_MS) whether the pointer has left.
  const holds = async () => {
    naps.length = 0;
    await until(() => naps.includes(100));
  };
  // It holds still for five seconds at most, which a busy computer can take over the reading alone.
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const list = () => find(draw(), "file-lines").handlers;
  let goOn;
  slow = new Promise((done) => {
    goOn = done;
  });
  write("aaa.md", "# First\n");
  t.after(() => rmSync(join(root, "aaa.md"), { force: true }));
  panel.context.dirtyAt = Date.now();
  panel.refresh(cx);
  await until(() => began.length);
  list().on_mouse_move({}, cx);
  goOn();
  await holds();
  assert.ok(!listed().includes("aaa.md"), "it would move the row under the pointer");
  // Ticked while it waits, and new to Git, which is what its hash is for.
  const fresh = panel.files.find((file) => file.fresh);
  assert.ok(fresh);
  if (!fresh.viewed) panel.toggleViewed(cx, fresh);
  list().on_hover(false, cx);
  await settle();
  assert.ok(listed().includes("aaa.md"));
  assert.ok(panel.files.find((file) => file.path === fresh.path).viewed, "its tick stays");
  // One that changed since the page you ticked it on was read isn't ticked with it.
  const changed = panel.files.find((file) => !file.fresh && !file.viewed && file.sig);
  assert.ok(changed);
  panel.toggleViewed(cx, { ...changed, sig: "M:0:0" });
  assert.ok(!changed.viewed && changed.sig !== "M:0:0", "you haven't seen what's new in it");
  // Another option doesn't wait for the pointer.
  slow = null;
  began.length = 0;
  write("aab.md", "# Second\n");
  t.after(() => rmSync(join(root, "aab.md"), { force: true }));
  slow = Promise.resolve();
  panel.context.dirtyAt = Date.now();
  panel.refresh(cx);
  await until(() => began.length);
  list().on_mouse_move({}, cx);
  await holds();
  const { hideWhitespace } = panel.options;
  panel.setOption("hideWhitespace", !hideWhitespace, cx);
  await settle(() => list().on_mouse_move({}, cx));
  assert.ok(listed().includes("aab.md"));
  panel.setOption("hideWhitespace", hideWhitespace, cx);
  await settle();
});

// What a press on a row under Unpushed asks for (shared/open-changes.js).
const pressed = (compare, more = {}) => ({
  "tc-changes.shown": { s1: { id: "row", folder: root, target: null, compare, at: Date.now(), ...more } },
});
const SPACES = [{ id: "s1", active: true, tabs: [] }];

test("Unpushed is the commits GitHub hasn't got, as they were committed, without what's in none", async () => {
  const was = readFileSync(join(root, "save.js"), "utf8");
  write("save.js", was.replace("step(42);", "step(42, later);"));
  try {
    const page = await open({ spaces: SPACES, focused: { terminal: null, cwd: home }, shared: pressed("unpushed") });
    assert.deepEqual(
      page.panel.files.map(({ path }) => path),
      ["guide.md", "old.js", "save.js"],
      "the folder that was asked for, and no file that isn't in a commit",
    );
    assert.deepEqual(page.panel.base.ahead, 2);
    const words = text(page.draw());
    assert.match(words, /2 unpushed commits/);
    assert.match(words, /Not on GitHub yet, and 2 files also have uncommitted changes/);
    assert.match(words, /step\(45, now\);/);
    assert.doesNotMatch(words, /step\(42, later\);/, "the lines around a change are the commit's too");
    page.panel.setOption("wholeFile", true, page.cx);
    await page.settle();
    assert.equal(
      JSON.parse(localStorage.getItem("options")).compare,
      "branch",
      "your own choice stays, whatever else is set",
    );
  } finally {
    write("save.js", was);
  }
});

test("a comment on what's in a commit is sent with the numbers its lines have in the file now", async () => {
  const was = readFileSync(join(root, "save.js"), "utf8");
  // What the message says each comment is on, with the file as `now`.
  const sent = async (now) => {
    write("save.js", now);
    const page = await open({ spaces: SPACES, shared: pressed("unpushed", { path: "save.js", line: 46 }) }),
      { panel, cx } = page,
      messages = [];
    panel.setView("list");
    panel.pick("save.js", cx);
    await page.settle();
    const row = panel.rows.findIndex((r) => r.kind === "+" && r.text.includes("step(45, now);"));
    panel.sel = { path: "save.js", a: row, b: row + 1 };
    panel.draft = "why now?";
    panel.addComment(cx);
    assert.equal(panel.pending()[0].lines, "46-47", "as the page counts them");
    host.state.hc = async (...args) => (messages.push(JSON.stringify(args)), { code: 0, stdout: "", stderr: "" });
    panel.target = () => ({ address: "t1", label: "quick-save" });
    panel.send(cx);
    await until(() => messages.length && !panel.pending().length);
    return /1\. (save\.js:.*?)\\+n/.exec(messages.join())?.[1];
  };
  try {
    const more = was.replace("const a3 = 3;", "const a3 = 3;\nconst b3 = 3;\nconst c3 = 3;");
    assert.equal(await sent(more), "save.js:48-49", "two lines came in above");
    assert.equal(await sent(was.replace("const a7 = 7;\n", "")), "save.js:45-46", "one went");
    assert.equal(await sent(`${was}last();\n`), "save.js:46-47", "what's below moves nothing");
    const { panel, cx } = await open({ spaces: SPACES, shared: pressed("unpushed", { path: "save.js", line: 46 }) });
    write("save.js", more);
    const shown = [];
    panel.showInFiles = (_root, path, line) => shown.push([path, line]);
    panel.showFileAt("save.js", 46, cx);
    await until(() => shown.length);
    assert.deepEqual(shown, [["save.js", 48]], "and Files opens at the same line");
    const sha = git("rev-parse", "--short", "HEAD").trim();
    assert.equal(
      await sent(more.replace("step(45, now);", "step(45, soon);")),
      `save.js:46-47 in commit ${sha}`,
      "a line that isn't there any more has no number now",
    );
  } finally {
    write("save.js", was);
  }
});

test("a press shows its change, another press the next one, and the end of it what was there before", async () => {
  const page = await open({ spaces: SPACES, shared: pressed("uncommitted") });
  const paths = () => page.panel.files.map(({ path }) => path);
  assert.deepEqual(paths(), ["notes.md"]);

  host.state.shared = pressed("unpushed", { at: Date.now() + 1, path: "save.js", line: 45 });
  const { reader } = page.panel,
    jumps = [],
    jump = reader.jump.bind(reader);
  reader.jump = (at) => (jumps.push(reader.page.items[at]?.path), jump(at));
  // It's drawn while its files are still on their way, over the page before.
  await page.settle(page.draw);
  page.draw();
  assert.deepEqual(paths(), ["guide.md", "old.js", "save.js"]);
  assert.deepEqual(jumps, ["save.js"], "at the file that was pressed, once that's there");

  host.state.shared = {};
  page.draw();
  await page.settle();
  assert.deepEqual(paths(), ["guide.md", "notes.md", "old.js", "save.js"], "Branch, as it was");
  assert.equal(find(page.draw(), "close-change"), null);
});

test("after a merge of what's on GitHub already, Unpushed leaves that out", async () => {
  const before = root;
  root = realpathSync.native(tempFolder("unpushed-merge-")).replace(/\\/g, "/");
  try {
    git("init", "-q", "-b", "main");
    write("a.js", "a();\n");
    git("add", ".");
    git("commit", "-qm", "start");
    git("switch", "-qc", "mine");
    write("mine.js", "mine();\n");
    git("add", ".");
    git("commit", "-qm", "pushed");
    git("update-ref", "refs/remotes/origin/mine", "HEAD");
    git("switch", "-q", "main");
    write("theirs.js", "theirs();\n");
    git("add", ".");
    git("commit", "-qm", "theirs");
    git("update-ref", "refs/remotes/origin/main", "HEAD");
    git("switch", "-q", "mine");
    git("merge", "-q", "--no-edit", "main");
    write("new.js", "fresh();\n");
    git("add", ".");
    git("commit", "-qm", "feat: only here");
    const page = await open({ spaces: SPACES, shared: pressed("unpushed") });
    assert.deepEqual(
      page.panel.files.map(({ path }) => path),
      ["new.js"],
    );
    git("update-ref", "refs/remotes/origin/mine", "HEAD");
    page.panel.refresh(page.cx, true);
    await page.settle();
    assert.match(text(page.draw()), /Every commit here is on GitHub/);

    // Two more branches that are there already, each merged in.
    for (const name of ["x", "y"]) {
      git("switch", "-qc", name, "main");
      write(`${name}.js`, `${name}();\n`);
      git("add", ".");
      git("commit", "-qm", name);
      git("update-ref", `refs/remotes/origin/${name}`, "HEAD");
    }
    git("switch", "-q", "mine");
    for (const name of ["x", "y"]) git("merge", "-q", "--no-edit", name);
    page.panel.refresh(page.cx, true);
    await page.settle();
    assert.match(text(page.draw()), /2 commits to push, with no changes of their own/);
    write("last.js", "last();\n");
    git("add", ".");
    git("commit", "-qm", "feat: the last one");
    page.panel.refresh(page.cx, true);
    await page.settle();
    assert.deepEqual(
      page.panel.files.map(({ path }) => path),
      ["last.js"],
    );
  } finally {
    const made = root;
    root = before;
    while (running.size) await Promise.all(running);
    rmSync(made, { recursive: true, force: true, maxRetries: 5 });
  }
});

test("a panel the press itself made opens at the file and line, in Reader and in List", async () => {
  const reader = await open({ spaces: SPACES, shared: pressed("unpushed", { path: "save.js", line: 45 }) }),
    jumps = [],
    { items, jump } = { items: () => reader.panel.reader.page.items, jump: reader.panel.reader.jump };
  reader.panel.reader.jump = function (at) {
    jumps.push(items()[at]?.path);
    return jump.call(this, at);
  };
  reader.draw();
  assert.deepEqual(jumps, ["save.js"]);
  const bar = (path) => {
    const page = reader.draw();
    return style(findAll(page, (el) => style(el, "bg") && style(el, "h") && find(el, `band-${path}`)).at(-1), "bg");
  };
  assert.ok(bar("save.js"));
  assert.notEqual(bar("save.js"), bar("guide.md"), "and its bar is lit");

  const list = await open({
    spaces: SPACES,
    shared: { ...pressed("unpushed", { path: "save.js", line: 45 }), "tc-changes.lists": { [root]: true } },
  });
  if (list.panel.view() !== "list") list.panel.setView("list");
  const rows = [];
  list.panel.scrollToRow = (at) => rows.push(list.panel.rows[at]?.number);
  host.state.shared = {
    ...host.state.shared,
    ...pressed("unpushed", { at: Date.now() + 5, path: "save.js", line: 46 }),
  };
  list.draw();
  await list.settle();
  assert.equal(list.panel.open, "save.js");
  assert.deepEqual(rows.at(-1), 46);
});

test("opened in a tab, it's the same folder and comparison, over a session pinned here, and saved only once picked", async () => {
  const page = await open({ spaces: SPACES, shared: pressed("unpushed") });
  page.panel.pinned = "t1";
  page.panel.toggleTab();
  const handed = Object.entries(host.state.shared).find(([, value]) => value?.compare && value.location)[1];
  assert.deepEqual([handed.pinned, handed.compare, handed.location.cwd], [null, "unpushed", root]);
  assert.equal(host.state.shared["tc-changes.shown"], null, "and the side is as it was, not the same code twice");
  const shared = { ...host.state.shared },
    tab = await open({ props: null, spaces: SPACES, shared });
  assert.equal(tab.panel.options.compare, "unpushed");
  // A terminal somewhere else has the focus, as when the tab is new or once you've used another.
  host.state.panes = [{ pane: "p9", tab: "t9", terminal: "k9", cwd: home }];
  host.state.focused = { pane: "p9", tab: "t9", terminal: "k9", cwd: home };
  tab.panel.asked = null;
  assert.equal(tab.panel.location().cwd, root);
  tab.panel.setOption("wholeFile", true, tab.cx);
  assert.equal(JSON.parse(localStorage.getItem("options")).compare, "branch");
  tab.panel.setOption("compare", "last", tab.cx);
  assert.equal(JSON.parse(localStorage.getItem("options")).compare, "last");
  await tab.settle();
  tab.panel.pin(null, tab.cx);
  tab.panel.asked = null;
  assert.equal(tab.panel.location().cwd, home, "until you pick to follow it again");

  const borrowed = await open({
    props: null,
    spaces: SPACES,
    shared: { "tc-changes.tabFrom": { cwd: root, on: null, target: null, compare: "unpushed", at: Date.now() } },
  });
  assert.equal(borrowed.panel.options.compare, "unpushed");
  borrowed.panel.pin("t1", borrowed.cx);
  assert.notEqual(borrowed.panel.options.compare, "unpushed", "and it compares as you do again");
  await borrowed.settle();
});

test("one commit by its name is what that one changed, with its own words, and a press on another goes to that", async () => {
  const [last, before] = git("log", "--format=%H", "-2").trim().split("\n"),
    changed = (sha) => git("diff", "--name-only", `${sha}~1`, sha).trim().split("\n"),
    says = (sha) => git("log", "-1", "--format=%s", sha).trim(),
    page = await open({ spaces: SPACES, shared: pressed("commit", { commit: before }) }),
    paths = () => page.panel.files.map(({ path }) => path);
  assert.deepEqual(paths(), changed(before));
  assert.ok(text(page.draw()).includes(page.panel.reader.page.summary.title));
  assert.equal(page.panel.reader.page.summary.from, "commit");
  assert.doesNotMatch(text(page.draw()), /uncommitted changes/, "what's in no commit isn't in this one");
  host.state.shared = pressed("commit", { commit: last, at: Date.now() + 1 });
  await page.settle(page.draw);
  assert.deepEqual(paths(), changed(last));
  assert.ok(says(last).endsWith(page.panel.reader.page.summary.title.slice(1)));

  const none = await open({ spaces: SPACES, shared: pressed("commit", { commit: "--output=x" }) });
  assert.equal(none.panel.options.compare, "branch", "and nothing but a commit's name");
});

test("in a narrow panel every file's bar has its counts and its box at one spot, and none the word Viewed", async () => {
  const { draw } = await open({ width: 380 }),
    bars = findAll(
      draw(),
      (n) => style(n, "px") === distance.box && findAll(n, (el) => /^list-/.test(el.elementId ?? "")).length,
    );
  assert.ok(bars.length > 1);
  for (const bar of bars) {
    assert.doesNotMatch(text(bar), /Viewed/);
    assert.match(text(bar), /[+−]\d+$/);
  }
});

test("each commit has Viewed ticks of its own, and ones from when all shared a list go to the commit they fit", async () => {
  const before = root,
    ticked = ({ panel }) => panel.files.filter((file) => file.viewed).map(({ path }) => path);
  root = realpathSync.native(tempFolder("commit-ticks-")).replace(/\\/g, "/");
  const commit = (name, files) => {
    for (const [path, body] of Object.entries(files)) write(path, body);
    git("add", ".");
    git("commit", "-qm", name);
    return git("rev-parse", "HEAD").trim();
  };
  try {
    git("init", "-q", "-b", "main");
    commit("start", { "a.js": "a(0);\n", "b.js": "b(0);\n" });
    const first = commit("one", { "a.js": "a(1);\n", "b.js": "b(1);\n" }),
      second = commit("two", { "a.js": "a(2);\n" }), // As many lines of it as in the first.
      key = (compare) => `viewed::${root}:${compare}`,
      old = JSON.stringify({ "a.js": "M:1:1", "b.js": "M:1:1" });
    const show = async (page, compare, commit) => {
      host.state.shared = pressed(compare, { commit, at: Date.now() + Math.random() });
      await page.settle(page.draw);
      return ticked(page);
    };
    const page = await open({ spaces: SPACES, shared: pressed("commit", { commit: first }) });
    for (const file of page.panel.files) page.panel.toggleViewed(page.cx, file, () => {});
    assert.deepEqual(ticked(page), ["a.js", "b.js"]);
    assert.deepEqual(await show(page, "commit", second), [], "nobody has opened it there");
    assert.deepEqual(await show(page, "commit", first), ["a.js", "b.js"], "and the first one's are still there");

    // The last commit is another one after the next.
    await show(page, "last");
    page.panel.toggleViewed(page.cx, page.panel.files[0], () => {});
    assert.deepEqual(ticked(page), ["a.js"]);
    // Right after an update of the panel, before git has answered.
    const { panel } = await open({ spaces: SPACES, shared: pressed("last") });
    Object.assign(panel, { goesOn: [page.panel], head: "" });
    panel.goOn();
    assert.equal(panel.viewedKey(), page.panel.viewedKey());
    commit("three", { "a.js": "a(3);\n" });
    page.panel.refresh(page.cx, true);
    await page.settle(page.draw);
    assert.deepEqual(ticked(page), []);

    localStorage.store.clear();
    localStorage.setItem(key("commit"), old);
    assert.deepEqual(await show(page, "commit", second), [], "the second has no b.js, so they aren't its");
    assert.deepEqual(await show(page, "commit", first), ["a.js", "b.js"]);
    assert.ok(!localStorage.getItem(key("commit")), "and they went to one commit alone");
  } finally {
    root = before;
  }
});

test("Unpushed says why there's nothing in it: no remote, a branch gone after its merge, or no commit yet", async () => {
  const before = root,
    base = realpathSync.native(tempFolder("unpushed-none-")).replace(/\\/g, "/");
  const says = async () => text((await open({ spaces: SPACES, shared: pressed("unpushed") })).draw());
  try {
    root = `${base}/none`;
    mkdirSync(root);
    git("init", "-q", "-b", "main");
    write("a.js", "a();\n");
    const none = await says();
    assert.match(none, /No commits here yet/);
    assert.doesNotMatch(none, /a\.js/);
    git("add", ".");
    git("commit", "-qm", "start");
    assert.match(await says(), /This repo isn't on GitHub/);
    git("remote", "add", "origin", "https://example.com/a.git");
    git("update-ref", "refs/remotes/origin/main", "HEAD");
    git("switch", "-qc", "done");
    write("a.js", "b();\n");
    git("commit", "-qam", "merged as one");
    git("config", "branch.done.remote", "origin");
    git("config", "branch.done.merge", "refs/heads/done");
    assert.match(await says(), /This branch is gone from GitHub, as it is once it's merged/);
  } finally {
    root = before;
    while (running.size) await Promise.all(running);
    rmSync(base, { recursive: true, force: true, maxRetries: 5 });
  }
});

test("a press while the last one still loads gets its own file, and a tab's session picker leaves the side alone", async () => {
  const page = await open({ spaces: SPACES, shared: pressed("unpushed") });
  host.state.shared = pressed("unpushed", { at: Date.now() + 1, path: "guide.md" });
  page.draw();
  host.state.shared = pressed("unpushed", { at: Date.now() + 2, path: "save.js" });
  page.draw();
  await page.settle();
  assert.equal(page.panel.wantOpen, null);
  assert.equal(page.panel.open, "save.js");

  const shared = pressed("unpushed"),
    tab = await open({ props: null, spaces: SPACES, shared });
  tab.panel.pin("t1", tab.cx);
  await tab.settle();
  assert.equal(host.state.shared["tc-changes.shown"].s1.folder, root);
});

test("closing what a press opened in another folder puts back what the list was narrowed to", async () => {
  const page = await open({ spaces: SPACES });
  page.panel.filter = "save";
  page.panel.filterInput.set_value("save");
  host.state.shared = { "tc-changes.shown": { s1: { id: "row", folder: home, compare: "unpushed", at: 1 } } };
  page.draw();
  assert.equal(page.panel.filter, "");
  host.state.shared = {};
  page.draw();
  await page.settle();
  assert.deepEqual([page.panel.filter, page.panel.filterInput.value()], ["save", "save"]);
});

test("Changes shows a changed line below the draft fold in Code, including a removal alone", async (t) => {
  const oldRoot = root;
  root = `${home}/compare`;
  t.after(() => {
    root = oldRoot;
  });
  mkdirSync(root, { recursive: true });
  git("init", "-q", "-b", "main");
  const source = "# Doc\n\nIntro.\n\n```md\nOne.\n\nTwo.\n\nThree.\n\nPay in 30 days.\n\nThanks.\n```\n";
  for (const file of ["a.md", "b.md"]) write(file, source);
  git("add", "a.md", "b.md");
  git("commit", "-qm", "docs: add terms");
  git("update-ref", "refs/remotes/origin/main", "HEAD");
  git("switch", "-qc", "me/terms");
  write("a.md", source.replace("30", "60"));
  write("b.md", source.replace("Pay in 30 days.\n\n", ""));
  git("commit", "-qam", "docs: change terms");
  const { draw } = await open();
  const shown = findAll(draw(), (n) => n.kind === "text_view" && n.arg.text.includes("Thanks."));
  assert.equal(shown.length, 2);
  const changed = shown.find((n) => n.arg.text.includes("60"));
  assert.ok(
    changed.calls.some(
      ([method, [from, to]]) => method === "highlight_range" && changed.arg.text.slice(from, to).includes("60"),
    ),
  );
});
