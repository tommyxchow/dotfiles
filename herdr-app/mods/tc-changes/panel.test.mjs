import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod as load, style, kids, find, findAll, text, theme } from "../../test/fake-host.mjs";
import { InputState } from "../../test/fake-modules/gpui-base.mjs";
import { paste } from "../../test/paste.mjs";
import { RAW } from "../../test/fake-modules/gpui-kit.mjs";
import { ROW } from "../../shared/look.js";
import { patience } from "../../test/patience.mjs";

const { rowPitch, lineView } = await load("tc-changes/diff.js");

// These are about List and the header over both views; reader-view.test.mjs has Reader.
const loadMod = async (path) => {
  const mod = await load(path);
  if (mod.default) mod.default.prototype.view = () => "list";
  return mod;
};
// The rows a header menu lists, drawn open.
// Opened the way a press opens it, through the popover, then shut again.
const openMenu = (panel, menu) => {
  find(panel.render(cx), menu.id).handlers.on_open_change(true, cx);
  const root = panel.render(cx);
  menu.open = false;
  return root;
};
const cx = {
  timer: { every() {}, after() {} },
  spawn() {},
  notify() {},
  stop_propagation() {},
  focus_handle: () => ({}),
};

async function render(props, state = {}) {
  host.reset({ props, ...state });
  const { default: Panel } = await loadMod("tc-changes/main.js");
  const panel = new Panel();
  panel.init(props, cx);
  return state.menu ? openMenu(panel, state.menu === "session" ? panel.picker.menu : panel.viewMenu) : panel.render(cx);
}

async function panelWithDiff(lines) {
  host.reset({ props: { bare: true } });
  const { default: Panel } = await loadMod("tc-changes/main.js");
  const panel = new Panel();
  panel.init({ bare: true }, cx);
  panel.setLines(lines);
  return panel;
}

async function panelShowing(path, width) {
  host.reset({ props: { bare: true } });
  const { default: Panel } = await loadMod("tc-changes/main.js");
  const panel = new Panel();
  panel.init({ bare: true }, cx);
  panel.files = Array.from({ length: 27 }, (_, i) => ({
    path: i === 2 ? path : `src/file-${i}.js`,
    status: "M",
    add: 1,
    del: 0,
  }));
  panel.open = path;
  panel.width = width;
  return panel;
}

const pathAt = (i) => `src/reports/this-is-a-long-name-for-the-report-number-${i}.js`;
const moveOver = (y) => ({
  local_position: { x: 25, y },
  position: { x: 25, y },
  bounds: { x: 0, y: 0, width: 280, height: 900 },
});
for (const gesture of ["click", "drag"])
  test(`a ${gesture} on a clipped file does not open its preview`, async () => {
    const panel = await panelShowing(pathAt(2), 280),
      waits = [];
    panel.open = "src/file-0.js";
    const context = {
      ...cx,
      timer: {
        ...cx.timer,
        after(ms, fn) {
          waits.push(fn);
        },
      },
    };
    const room = () => find(panel.render(context), "changes-room"),
      tree = room(),
      event = moveOver(6 + ROW * 2 + 5);
    if (gesture === "drag") tree.handlers.on_mouse_move({ ...event, pressed_button: "left" }, context);
    else {
      tree.handlers.on_mouse_move(event, context);
      tree.handlers["on_mouse_down left"]?.(event, context);
      findAll(tree, (n) => n.handlers?.on_item_click)[0].handlers.on_item_click(pathAt(2), context);
      assert.equal(panel.open, pathAt(2));
    }
    for (let i = 0; i < 4; i++) {
      for (const fn of waits.splice(0)) fn(context);
      room();
    }
    assert.ok(!find(find(room(), "file-preview")?.tipLayer, `preview-${pathAt(2)}-tip-over`));
  });
for (const check of ["single move", "refresh", "list hold", "reorder"])
  test(`file preview: ${check}`, async () => {
    const panel = await panelShowing(pathAt(2), 280),
      waits = [];
    const context = {
      ...cx,
      timer: {
        ...cx.timer,
        after(ms, fn) {
          waits.push(fn);
        },
      },
    };
    const room = () => find(panel.render(context), "changes-room");
    const move = () => room().handlers.on_mouse_move(moveOver(6 + ROW * 2 + 5), context);
    move();
    room();
    if (check !== "single move") move();
    for (let k = 0; k < 3; k++) {
      for (const run of waits.splice(0)) run(context);
      room();
    }
    const preview = () => find(find(room(), "file-preview")?.tipLayer, `preview-${pathAt(2)}-tip-over`);
    const card = preview();
    assert.ok(card, "stopping on a file opens its path");
    card.handlers.on_hover(true, context);
    room().handlers.on_hover(false, context);
    card.handlers["on_mouse_down left"]({}, context);
    if (check === "list hold") {
      find(room(), "changes-rows").handlers.on_hover(false, context);
      assert.ok(panel.still.waits(true));
    }
    panel.files = panel.files.map((f) => ({ ...f }));
    assert.ok(preview(), "reading the same files again keeps the selection");
    if (check === "reorder") {
      const now = Date.now();
      panel.still.waits(true, now);
      assert.equal(panel.still.waits(true, now + 5100), false);
      panel.files.unshift({ path: "src/a-new.js", status: "A", add: 1, del: 0 });
      assert.ok(preview(), "an insertion above keeps the selected path");
      assert.equal(style(find(room(), "file-preview"), "top"), 6 + 3 * ROW);
      panel.files.splice(0, 2);
      assert.ok(preview(), "removing earlier rows keeps the selected path");
      panel.files = panel.files.filter((f) => f.path !== pathAt(2));
      assert.ok(!preview());
    }
  });
test("dragging back across a previously drawn path cannot reopen its preview", async () => {
  const panel = await panelShowing(pathAt(2), 280),
    waits = [];
  const context = {
    ...cx,
    timer: {
      ...cx.timer,
      after(ms, fn) {
        waits.push(fn);
      },
    },
  };
  const room = () => find(panel.render(context), "changes-room"),
    event = moveOver(6 + ROW * 2 + 5);
  room().handlers.on_mouse_move(event, context);
  const drawn = room(),
    layer = find(drawn, "file-preview").tipLayer;
  drawn.handlers["on_mouse_down left"](event, context);
  drawn.handlers.on_hover(false, context);
  layer.handlers.on_mouse_move({ ...event, pressed_button: "left" }, context);
  for (let k = 0; k < 3; k++) for (const fn of waits.splice(0)) fn(context);
  assert.ok(!find(find(room(), "file-preview")?.tipLayer, `preview-${pathAt(2)}-tip-over`));
});
test("crossing twenty clipped file names asks for no draws", async () => {
  const panel = await panelShowing(pathAt(2), 280);
  panel.files = Array.from({ length: 20 }, (_, i) => ({ path: pathAt(i), status: "M", add: 1, del: 0 }));
  let draws = 0;
  const context = {
    ...cx,
    notify() {
      draws++;
    },
  };
  panel.render(context);
  draws = 0;
  for (let y = 7; y < 7 + ROW * 20; y += 4)
    find(panel.render(context), "changes-room").handlers.on_mouse_move?.(moveOver(y), context);
  assert.equal(draws, 0);
});

test("the header's menu opens the file in Files and finds in its diff, as the buttons it stands in for do", async () => {
  const panel = await panelShowing("src/a.js", 280);

  const root = openMenu(panel, panel.fileMenu);
  assert.equal(text(find(root, "menu-open-files")), "Open in Files");
  assert.equal(text(find(root, "menu-find")), "Find in changesCtrl+F");
  const windows = host.state.window;
  host.state.window = { ...windows, platform: "macos" };
  assert.equal(
    text(find(openMenu(panel, panel.fileMenu), "menu-find")),
    "Find in changes⌘F",
    "a Mac's own key on a Mac",
  );
  host.state.window = windows;
  find(root, "menu-find").handlers.on_click(null, cx);

  assert.ok(find(panel.render(cx), "find-text"), "the find bar opens");
});

test("a refresh whose git answer hasn't changed leaves the open diff as it is, and a new answer redraws it", async () => {
  let diff = "diff --git a/src/a.js b/src/a.js\n@@ -2,1 +2,1 @@\n-const a = 1;\n+const a = 2;\n";
  const reads = [];
  host.reset({
    props: { bare: true },
    exec: async (_command, args) =>
      args.includes("diff") ? { code: 0, stdout: diff, stderr: "" } : { code: 1, stdout: "", stderr: "" },
    readTextFile: async (path) => {
      reads.push(path);
      return `// a\n${diff.split("\n+")[1]}`;
    },
  });
  const { default: Panel } = await loadMod("tc-changes/main.js");
  const panel = new Panel();
  panel.init({ bare: true }, cx);
  Object.assign(panel, {
    root: "C:/repos/api",
    on: null,
    hasHead: true,
    base: { sha: "abc123" },
    open: "src/a.js",
    context: { key: panel.key() },
  });
  panel.files = [{ path: "src/a.js", status: "M", add: 1, del: 1, fresh: false }];

  await panel.load("src/a.js", panel.context);
  const drawn = panel.rows;
  await panel.load("src/a.js", panel.context);

  assert.equal(reads.length, 1, "the second, unchanged answer reads no file");
  assert.equal(panel.rows, drawn, "and redraws nothing");

  diff = diff.replace("const a = 2;", "const a = 3;");
  await panel.load("src/a.js", panel.context);

  assert.equal(reads.length, 2);
  assert.equal(panel.rows.find((row) => row.kind === "+").text, "const a = 3;");
});

// A panel already showing C:/repos/api, as a finished refresh leaves it.
async function panelOnRepo(files, state = {}) {
  host.reset({ props: { bare: true }, ...state });
  const { default: Panel } = await loadMod("tc-changes/main.js");
  const panel = new Panel();
  panel.init({ bare: true }, cx);
  Object.assign(panel, {
    root: "C:/repos/api",
    on: null,
    hasHead: true,
    base: { sha: "abc123" },
    loading: false,
    files,
    context: { key: panel.key() },
  });
  return panel;
}

test("a diff longer than the list takes heights for still shows every line, in color, and scrolls to the right one", async () => {
  const panel = await panelOnRepo([{ path: "src/a.js", status: "M", add: 10500, del: 0 }]);
  panel.open = "src/a.js";
  const code = Array.from({ length: 10500 }, (_, i) => `+const a${i} = 1;`);
  panel.setLines(["@@ -0,0 +1,10500 @@", ...code], "slash");
  panel.sel = { a: 7000, b: 7000 }; // Its comment box makes one row taller than the rest.
  const drawn = panel.render(cx),
    list = find(drawn, (n) => n.kind === "v_virtual_list" && n.args?.[0]?.id === "changes-diff") ?? drawn;
  for (const i of [0, 6999, 7000, 10499]) assert.ok(text(list).includes(`a${i} = 1`), `line ${i + 1}`);
  assert.equal(panel.rows.at(-1).tokens[0].kind, "keyword");
  // Herdr scrolls to a whole item, so the row that's wanted is the last of one below, the first of one above, or the middle.
  const listOf = () => findAll(panel.render(cx), (n) => n.kind === "v_virtual_list" && n.arg?.id === "changes-diff")[0];
  const wanted = (index, strategy) => {
    panel.scrollToRow(index, strategy);
    const its = text(kids(listOf())[panel.diffScroll.scrolledTo.at(-1)]).match(/a\d+(?= = 1)/g);
    return [its[0], its[its.length >> 1], its.at(-1)];
  };
  panel.sel = null;
  assert.equal(wanted(7001)[2], "a7000");
  assert.equal(wanted(7001, "center")[1], "a7000");
  panel.diffScroll.y = panel.spans().top(8000);
  assert.equal(wanted(7003)[0], "a7002");
  const all = text(listOf()).match(/a\d+(?= = 1)/g);
  assert.deepEqual(
    [all.length, new Set(all).size, all[0], all.at(-1)],
    [10500, 10500, "a0", "a10499"],
    "each line once",
  );
});

test("the line you read in a very long diff stays put as well as in a short one while lines come and go above it", async () => {
  // How far that line has moved after each of a dozen edits.
  const moves = async (count) => {
    let lines = Array.from({ length: count }, (_, i) => `line ${i}`);
    const head = ["diff --git a/src/a.js b/src/a.js", "--- a/src/a.js", "+++ b/src/a.js"],
      diff = () => [...head, `@@ -0,0 +1,${lines.length} @@`, ...lines.map((l) => `+${l}`), ""].join("\n"),
      panel = await panelOnRepo([{ path: "src/a.js", status: "M", add: count, del: 0 }], {
        exec: async () => ({ code: 0, stdout: diff(), stderr: "" }),
      }),
      { diffScroll } = panel,
      live = { ...cx, sleep: async () => {} };
    panel.open = "src/a.js";
    panel.revealed.add("src/a.js");
    // As Herdr does it, once the draw that follows has the sizes: to the item's nearer edge.
    let asked = null;
    diffScroll.scroll_to_item = (i) => (asked = i);
    const draw = () => {
      panel.render(live);
      if (asked === null) return;
      const { sizes } = panel.inline.spans,
        size = (i) => sizes[i] ?? sizes,
        top = Array.from({ length: asked }, (_, i) => size(i)).reduce((sum, one) => sum + one, 0);
      if (top < diffScroll.y) diffScroll.y = top;
      else diffScroll.y = Math.max(diffScroll.y, top + size(asked) - diffScroll.viewport);
      asked = null;
    };
    await panel.load("src/a.js", panel.context, live);
    draw();
    diffScroll.y = panel.inline.spans.top(1000);
    const from = () => panel.inline.spans.top(panel.rows.findIndex((row) => row.text === "line 1003")) - diffScroll.y,
      was = from(),
      moved = [];
    for (let i = 0; i < 12; i++) {
      lines = i % 3 === 2 ? lines.slice(2) : [`new ${i}`, ...lines];
      await panel.load("src/a.js", panel.context, live);
      draw();
      moved.push(from() - was);
    }
    return { moved, row: panel.inline.spans.row };
  };
  const [short, long] = [await moves(1500), await moves(9900)];
  assert.deepEqual(long.moved, short.moved);
  assert.ok(Math.max(...long.moved.map(Math.abs)) <= long.row / 2, `${long.moved}`);
});

test("a long diff at another width keeps its breaks for that draw, and is wrapped again once the width has settled", async () => {
  const panel = await panelOnRepo([{ path: "src/a.js", status: "M", add: 900, del: 0 }]),
    after = [];
  const live = {
    ...cx,
    timer: { every() {}, after: (_ms, fn) => after.push(fn) },
    spawn: (fn) => void fn(live),
    sleep: (ms) => new Promise((done) => ms === 1 && setImmediate(done)), // The panel's own watching waits longer, and here for good.
  };
  const settle = async () => {
    for (const fn of after.splice(0)) fn(live);
    // It rests every few milliseconds, so how often goes by how busy the computer is.
    for (const waits = patience(); panel.wrapsTo && waits();) await new Promise((done) => setImmediate(done));
  };
  const long = "word ".repeat(40).trim();
  panel.open = "src/a.js";
  panel.width = 700;
  panel.setLines(["@@ -0,0 +1,900 @@", ...Array.from({ length: 900 }, () => `+${long}`)], "slash");
  const drawn = () => panel.wraps.lines.get(5);
  panel.render(live);
  const at700 = drawn(),
    { spans } = panel.inline;
  assert.ok(at700 > 1);
  panel.width = 460;
  panel.render(live);
  panel.width = 420;
  panel.render(live);
  assert.equal(drawn(), at700, "not in the draw");
  assert.equal(panel.inline.spans, spans, "nor are its lines placed again");
  await settle();
  panel.render(live);
  assert.ok(drawn() > at700, `${drawn()} lines at 420px and ${at700} at 700px`);
  assert.equal(panel.wraps.columns, panel.wrapColumns(panel.inline.size));
  assert.equal(panel.inline.spans.line(5), drawn() * panel.inline.spans.row);
  panel.render(live);
  await settle();
  assert.equal(panel.wrapsTo ?? null, null, "and that's the end of it");
});

test("of two loads that overlap, the later one is what shows, even where it is much the shorter", async () => {
  const files = [{ path: "src/a.js", status: "M", add: 800, del: 0 }],
    diff = (word, length = word === "new" ? 1 : 800) =>
      [
        "diff --git a/src/a.js b/src/a.js",
        "--- a/src/a.js",
        "+++ b/src/a.js",
        `@@ -0,0 +1,${length} @@`,
        ...Array.from({ length }, (_, i) => `+${word}${i}`),
      ].join("\n") + "\n";
  let word = "old";
  const panel = await panelOnRepo(files, { exec: async () => ({ code: 0, stdout: diff(word), stderr: "" }) }),
    held = [],
    slow = { ...cx, sleep: () => new Promise((go) => held.push(go)) },
    was = Date.now;
  let now = was();
  Date.now = () => (now += 9); // Every row takes longer than a slice.
  try {
    panel.open = "src/a.js";
    const first = panel.load("src/a.js", panel.context, slow);
    while (!held.length) await new Promise((done) => setImmediate(done));
    word = "new";
    await panel.load("src/a.js", panel.context, { ...cx, sleep: async () => {} });
    assert.equal(panel.rows[1].text, "new0");
    slow.sleep = async () => {};
    for (const go of held.splice(0)) go();
    await first;
  } finally {
    Date.now = was;
  }
  assert.equal(panel.rows[1].text, "new0");
});

// Whether a View row's switch draws on: the knob at the right, on the accent color.
const isOn = (row) =>
  findAll(row, (n) => style(n, "bg") === theme().picked && style(n, "justify_end") === true).length === 1;

test("how wide the changes are is a switch in the View menu, and has no button of its own", async () => {
  const panel = await panelOnRepo([{ path: "src/a.js", status: "M", add: 2, del: 1 }]);
  panel.width = 1600;
  assert.equal(find(panel.render(cx), "changes-width"), null);
  panel.viewMenu.open = true;
  const row = () => find(panel.render(cx), "full-width");
  assert.equal(text(row()).trim(), "Full width");
  const was = isOn(row());
  row().handlers.on_click({}, cx);
  assert.deepEqual([was, isOn(row())], [true, false]);
});

test("the View menu's switches show what's on, and flipping one keeps the menu open", async () => {
  const panel = await panelOnRepo([{ path: "src/a.js", status: "M", add: 2, del: 1 }]);
  panel.viewMenu.open = true;
  const row = (id) => find(panel.render(cx), id);

  assert.deepEqual(
    ["split-view", "wrap-lines", "whole-file", "show-whitespace"].map((id) => isOn(row(id))),
    [false, true, false, false],
    "as they start out",
  );
  row("show-whitespace").handlers.on_click({}, cx);
  row("whole-file").handlers.on_click({}, cx);
  row("split-view").handlers.on_click({}, cx);

  assert.equal(panel.viewMenu.open, true);
  assert.deepEqual(
    ["split-view", "wrap-lines", "whole-file", "show-whitespace"].map((id) => isOn(row(id))),
    [true, true, true, true],
  );
  assert.equal(panel.options.hideWhitespace, false);
});

test("a wide header says which branch the change is against, and a path that fits has no tooltip", async () => {
  const panel = await panelOnRepo([{ path: "src/a.js", status: "M", add: 2, del: 1 }]);
  Object.assign(panel, { base: { sha: "abc123", ref: "main", ahead: 3 }, open: "src/a.js", width: 1200 });
  panel.setOption("compare", "branch", cx);
  const wide = panel.render(cx);

  assert.equal(text(find(wide, "branch-base")), "vs\u00a0main3 commits");
  assert.ok(!find(wide, "file-path").tip);

  panel.width = 480;
  assert.ok(!find(panel.render(cx), "branch-base"), "and narrow, it gives way to the buttons");
});

// The big change from the narrow-panel report: 28 files, one of them 5,000 new lines.
const bigChange = [
  { path: "huge.txt", status: "A", add: 5000, del: 0 },
  ...Array.from({ length: 27 }, (_, i) => ({ path: `src/file-${i}.js`, status: "M", add: 2, del: 4 })),
];

// As the panel is once it has read the shown session's plan.
const withPlan = (panel, plan = {}) =>
  Object.assign(panel, {
    plan: {
      key: panel.planWant().key,
      on: null,
      path: "C:\\Users\\me\\.claude\\plans\\fix-nav.md",
      guessed: false,
      error: null,
      progress: { done: 7, dropped: 0, total: 12 },
      ...plan,
    },
  });

test("the Plan button opens a plan Docs lists in Docs, and any other as a file in Files", async () => {
  const opened = async (plan) => {
    const panel = withPlan(await panelOnRepo(bigChange), plan);
    host.ran = [];
    panel.openPlan();
    return { files: host.state.shared["tc-files.open"], ran: host.ran.map((r) => JSON.stringify(r)).join(" ") };
  };
  const { folders } = await loadMod("../shared/doc-paths.js");

  const listed = await opened({ path: `${folders()[0]}/fix-nav.md`.replaceAll("/", "\\") });
  const inRepo = await opened({ path: "C:\\repos\\api\\docs\\plan.md" });
  const notADoc = await opened({ path: `${folders()[0]}/notes.txt` });
  const remote = await opened({ path: `${folders()[0]}/fix-nav.md`, on: "mini" });

  assert.match(listed.ran, /tc-docs/);
  assert.equal(listed.files, undefined);
  assert.deepEqual([inRepo.files.root, inRepo.files.path], ["C:/repos/api/docs", "plan.md"]);
  assert.doesNotMatch(inRepo.ran, /tc-docs/);
  assert.equal(notADoc.files.path, "notes.txt", "Docs lists only Markdown");
  assert.equal(remote.files.path, "fix-nav.md", "Docs reads only this computer");
});

test("one command Herdr refuses leaves the panel hearing the ones after it", async () => {
  host.reset({ props: { bare: true } });
  const { default: Panel } = await loadMod("tc-changes/main.js");
  const opened = [],
    live = {
      ...cx,
      sleep: () => new Promise(() => {}),
      spawn: (task) => {
        task(live);
      },
    },
    panel = new Panel(),
    turn = () => new Promise((resolve) => setImmediate(resolve));
  panel.openInFiles = () => opened.push("files");
  panel.view = () => "list";
  panel.toggleTab = () => {
    throw new Error("refused");
  };
  panel.init({ bare: true }, live);
  host.command("tc-changes.open-tab");
  await turn();
  host.command("tc-changes.open-files");
  await turn();
  assert.deepEqual(opened, ["files"]);
});

const manyFiles = Array.from({ length: 12 }, (_, i) => ({ path: `src/file-${i}.js`, status: "M", add: 1, del: 0 }));

test("the comment count shows only on the row of the session a send would reach", async () => {
  const roots = [[JSON.stringify([null, "C:/repos/api"]), "C:/repos/api"]];
  const agent = (address, name) => ({
    address,
    state: "live",
    agent: "claude",
    cwd: "C:/repos/api",
    name,
    status: "idle",
  });
  const panel = await panelOnRepo([{ path: "src/a.js", status: "M", add: 1, del: 0 }], {
    terminals: [agent("t1", "fix-nav"), agent("t2", "docs-pass")],
    localStorage: {
      roots: JSON.stringify(roots),
      "comments::C:/repos/api": JSON.stringify([
        { id: "c1", path: "src/a.js", lines: "1", quote: [], marks: [], text: "why?" },
      ]),
    },
  });
  panel.pinned = "t1";
  panel.context = { key: panel.key() };

  const root = openMenu(panel, panel.picker.menu);

  assert.equal(text(find(root, "session-t1")), "Fix navapi1");
  assert.equal(
    text(find(root, "session-t2")),
    "Docs passapi",
    "the other session in the folder wouldn't get the comments",
  );
  assert.deepEqual(
    [text(find(root, "comments-send")), find(root, "comments-send").tip],
    ["Send to Fix nav", undefined],
    "all there, so nothing to add",
  );
  host.state.terminals[0].name = "fix-the-nav-flicker-on-sign-in";
  const long = find(panel.render(cx), "comments-send");
  assert.deepEqual(
    [text(long), long.tip],
    ["Send", "Send to Fix the nav flicker on sign in"],
    "never cut off in the button",
  );
});

test("Back to changes from Files opens that session and file in the side panel's Changes", async () => {
  const files = [
    { path: "src/a.js", status: "M", add: 1, del: 0 },
    { path: "src/b.js", status: "M", add: 1, del: 0 },
  ];
  const panel = await panelOnRepo(files);
  panel.open = "src/a.js";
  host.state.shared["tc-changes.back"] = {
    pinned: null,
    location: null,
    path: "src/b.js",
    revealed: false,
    at: Date.now(),
  };

  panel.render(cx);

  assert.equal(panel.open, "src/b.js");
  assert.equal(host.state.shared["tc-changes.back"], null, "taken once");
});

test("a filter left over from a longer list doesn't empty a short one that has no box to clear it", async () => {
  const panel = await panelOnRepo(manyFiles.slice(0, 5));
  panel.filter = "zzzz";

  const root = panel.render(cx);

  assert.equal(find(root, "file-filter"), null, "no box past 8 files");
  assert.equal(panel.shownFiles().length, 5, "every file still listed");
});

test("with no agent to receive the send, each session in the folder shows the count, so you can pick one", async () => {
  const roots = [[JSON.stringify([null, "C:/repos/api"]), "C:/repos/api"]];
  const agent = (address, name) => ({
    address,
    state: "live",
    agent: "claude",
    cwd: "C:/repos/api",
    name,
    status: "idle",
  });
  const panel = await panelOnRepo([{ path: "src/a.js", status: "M", add: 1, del: 0 }], {
    terminals: [agent("t1", "fix-nav"), agent("t2", "docs-pass")],
    localStorage: {
      roots: JSON.stringify(roots),
      "comments::C:/repos/api": JSON.stringify([
        { id: "c1", path: "src/a.js", lines: "1", quote: [], marks: [], text: "why?" },
      ]),
    },
  });

  const root = openMenu(panel, panel.picker.menu);

  assert.equal(panel.target(), null, "following focus with no agent focused");
  assert.equal(text(find(root, "session-t1")), "Fix navapi1");
  assert.equal(text(find(root, "session-t2")), "Docs passapi1");
  const said = () =>
    /Pick a session above to send this to\.|No agent is running in this folder\. Your comment stays here\./.exec(
      text(panel.render(cx)),
    )?.[0];
  assert.equal(said(), "Pick a session above to send this to.", "a shell beside them has the focus");
  host.state.terminals = [];
  assert.equal(
    said(),
    "No agent is running in this folder. Your comment stays here.",
    "a session in another folder would show that folder, not send these",
  );
});

// The element that draws a state line's text, like "No uncommitted changes".
const stateLine = (root, words) => findAll(root, (node) => style(node, "min_h") === 28 && text(node) === words)[0];

test("a git error says what failed under a red sign, with why in gray, and tries again", async () => {
  const panel = await panelOnRepo([]),
    asked = [];
  panel.error = "Error: fatal: unable to read index file";
  panel.refresh = (_cx, force) => asked.push(force);

  const drawn = panel.render(cx),
    colorOf = (words) => findAll(drawn, (node) => text(node) === words).map((node) => style(node, "text_color"));
  const line = stateLine(drawn, "Couldn't load the changesfatal: unable to read index file");
  assert.equal(style(line, "text_color"), theme().foreground);
  assert.ok(colorOf("fatal: unable to read index file").includes(theme().muted));
  assert.equal(findAll(line, (node) => style(node, "text_color") === theme().error).length, 1, "only its sign is red");
  find(panel.render(cx), "state-way").handlers.on_click({}, cx);
  assert.deepEqual(asked, [true]);
});

test("a folder with no repository, like the one that holds all projects, says so by its name and where the changes are", async () => {
  const roots = [[JSON.stringify([null, "C:/repos/api"]), "C:/repos/api"]],
    at = (address, cwd) => ({ address, state: "live", agent: "claude", cwd, name: address, status: "idle" }),
    open = async (...terminals) => {
      const panel = await panelOnRepo([], { terminals, localStorage: { roots: JSON.stringify(roots) } });
      panel.pinned = "t1";
      panel.context = { key: panel.key() };
      panel.root = null;
      panel.error = "no repository";
      return panel.render(cx);
    },
    says = "repos isn't a Git repository, so it has no changes of its own. ";
  const drawn = await open(at("t1", "C:/repos"), at("t2", "C:/repos/api")),
    line = stateLine(drawn, `${says}To see a project's changes, pick one of its sessions in the menu above.`);
  assert.equal(style(line, "text_color"), theme().muted);
  assert.equal(find(drawn, "state-way"), null, "trying again finds the same");
  assert.ok(
    stateLine(await open(at("t1", "C:/repos")), `${says}Open a session in a project to see what changed there.`),
  );
});

test("ticking Viewed opens the next file you haven't viewed, skipping ones you have", async () => {
  const panel = await panelOnRepo([
    { path: "src/a.js", status: "M", add: 1, del: 0 },
    { path: "src/b.js", status: "M", add: 2, del: 0, viewed: true },
    { path: "src/c.js", status: "M", add: 3, del: 0 },
  ]);
  panel.pick("src/a.js", cx);

  panel.toggleViewed(cx);

  assert.equal(panel.files[0].viewed, true);
  assert.equal(panel.open, "src/c.js");
});

test("pending comments fold to one row with Send, and open on a click", async () => {
  const roots = [[JSON.stringify([null, "C:/repos/api"]), "C:/repos/api"]];
  const panel = await panelOnRepo([{ path: "src/a.js", status: "M", add: 1, del: 0 }], {
    terminals: [
      { address: "t1", state: "live", agent: "claude", cwd: "C:/repos/api", name: "fix-nav", status: "idle" },
    ],
    localStorage: {
      roots: JSON.stringify(roots),
      "comments::C:/repos/api": JSON.stringify([
        { id: "c1", path: "src/a.js", lines: "1", quote: [], marks: [], text: "why?" },
        { id: "c2", path: "src/a.js", lines: "4", quote: [], marks: [], text: "rename this" },
      ]),
    },
  });
  panel.pinned = "t1";
  panel.context = { key: panel.key() };

  const folded = panel.render(cx);
  assert.equal(text(find(folded, "comments-toggle")), "2 commentsSend to Fix nav");
  assert.equal(find(folded, "comment-c1"), null, "the comments themselves stay folded away");

  find(folded, "comments-toggle").handlers.on_click(null, cx);

  const open = panel.render(cx);
  assert.equal(
    text(find(open, "comment-c2")),
    "a.jsline 4rename this",
    "which lines it's about, then its words under them",
  );
  assert.equal(
    style(find(open, "comment-remove-c1"), "size"),
    ROW,
    "easy to hit beside a row whose own click jumps the diff",
  );

  // At the foot of the file column there's room for the button's word alone.
  panel.width = 830;
  const column = find(panel.render(cx), "list-column");
  assert.equal(text(find(column, "comments-toggle")), "2 commentsSend");
  assert.equal(find(column, "comments-send").tip, "Send to Fix nav");
});

// A cx whose spawn runs its task, so a test can wait for the async work a click starts.
function runningCx() {
  const tasks = [];
  const spawn = (task) => {
      tasks.push(task({ ...cx, spawn }));
    },
    live = { ...cx, spawn, settle: () => Promise.all(tasks) };
  return live;
}

test("ticking Viewed on an untracked file moves on once its blob hash comes back", async () => {
  const panel = await panelOnRepo(
    [
      { path: "notes/new.md", status: "U", add: 3, del: 0, fresh: true },
      { path: "src/b.js", status: "M", add: 2, del: 0 },
    ],
    {
      exec: async (_command, args) =>
        args.includes("hash-object")
          ? { code: 0, stdout: "9f2c1e\n", stderr: "" }
          : { code: 1, stdout: "", stderr: "" },
    },
  );
  panel.pick("notes/new.md", cx);
  const live = runningCx();

  panel.toggleViewed(live);
  live.spawn = () => {
    throw new Error("cx is no longer valid");
  }; // Herdr refuses the press's own by the time the hash is back.
  await live.settle();

  assert.equal(panel.files[0].viewed, true);
  assert.equal(panel.files[0].sig, "blob:9f2c1e");
  assert.equal(panel.open, "src/b.js");
});

// A Changes tab in the left half of a 4K screen: 1,640px wide, so a 1,360px diff beside the
// file column, side by side, with one line far longer than half of that. Long lines scroll
// sideways only with wrapping off, so these panels turn it off; wrapPanel below leaves it on.
const wideLine = `const message = "${"a much longer replacement line that runs well past the edge ".repeat(3)}";`;
async function splitPanel(
  lines = ["@@ -1,3 +1,3 @@", " const a = 1;", "-const b = 2;", `+${wideLine}`, " const c = 3;"],
  wrap = false,
) {
  const file = { path: "src/a.js", status: "M", add: 1, del: 1 };
  const panel = await panelOnRepo([file], { shared: { "tc.wrapLines": wrap } });
  panel.open = file.path;
  panel.setLines(lines);
  panel.width = 1640;
  panel.frameWidth = 1360;
  panel.render(cx);
  return panel;
}
const frame = (panel) => find(panel.render(cx), "changes-diff-frame");
const wheel = (panel, delta, modifiers = {}) => {
  let stopped = false;
  frame(panel).handlers.on_scroll_wheel(
    { delta, modifiers, touch_phase: "moved" },
    {
      ...cx,
      notify() {},
      stop_propagation() {
        stopped = true;
      },
    },
  );
  return stopped;
};
const changedCell = (panel) =>
  panel.cells.findIndex((cell) => cell.left != null && cell.right != null && panel.rows[cell.right].kind === "+");

test("dragging the bar reaches the end of a split diff and one column keeps a native drag target", async () => {
  const panel = await splitPanel();
  const thumb = find(panel.render(cx), "changes-diff-thumb");
  thumb.handlers.on_mouse_down({ position: { x: 50 } }, cx);
  panel.dragRow({ pressed_button: "left", position: { x: 2500 } }, cx);
  panel.releaseRow(cx);
  assert.equal(panel.diffX, panel.maxDiffX());
  panel.width = 600;
  assert.ok(find(panel.render(cx), "changes-diff-x-bar"));
  panel.toggleSplit();
  let drawn = panel.render(cx);
  find(drawn, "changes-diff-frame").handlers.on_size_change(
    { width: 600 },
    { ...cx, notify: () => (drawn = panel.render(cx)) },
  );
  assert.equal(
    style(find(drawn, "changes-diff-thumb"), "w"),
    panel.thumbBox().thumb,
    "even while both layouts overflow, the bar follows the narrower frame before the first drag",
  );
});

test("shift with a plain wheel scrolls the halves sideways, and a plain wheel still scrolls the diff down", async () => {
  const panel = await splitPanel();

  assert.equal(wheel(panel, { x: 0, y: -60 }), false, "the list below gets a plain wheel");
  assert.equal(panel.diffX, 0);

  assert.equal(wheel(panel, { x: 0, y: -60 }, { shift: true }), true);
  assert.equal(panel.diffX, 60);
});

test("in a half scrolled sideways, a press still picks its side by where it lands in the frame", async () => {
  const panel = await splitPanel();
  wheel(panel, { x: -300, y: 0 });
  const k = changedCell(panel);
  panel.pointAt = () => ({ index: k, below: null });

  panel.pressRow({ local_position: { x: 1000, y: 0 }, modifiers: {} }, cx);

  assert.equal(panel.sel.side, "after");
});

test("a gap row lights while pressed and shows its lines only when released over it", async () => {
  const lines = Array.from({ length: 30 }, (_, k) => (k + 1 === 20 ? "changed 20" : `line ${k + 1}`));
  host.reset({
    props: { bare: true },
    exec: async (_command, args) =>
      args.includes("diff")
        ? {
            code: 0,
            stdout: [
              "diff --git a/src/a.js b/src/a.js",
              "@@ -17,7 +17,7 @@ function load(path) {",
              " line 17",
              " line 18",
              " line 19",
              "-line 20",
              "+changed 20",
              " line 21",
              " line 22",
              " line 23",
              "",
            ].join("\n"),
            stderr: "",
          }
        : { code: 1, stdout: "", stderr: "" },
    readTextFile: async () => lines.join("\n") + "\n",
  });
  const { default: Panel } = await loadMod("tc-changes/main.js");
  const panel = new Panel();
  panel.init({ bare: true }, cx);
  Object.assign(panel, {
    root: "C:/repos/api",
    on: null,
    hasHead: true,
    base: { sha: "abc123" },
    open: "src/a.js",
    context: { key: panel.key() },
  });
  panel.files = [{ path: "src/a.js", status: "M", add: 1, del: 1, fresh: false }];
  await panel.load("src/a.js", panel.context);
  const row = rowPitch(14),
    header = (index) => panel.diffRow(panel.rows[index], index, theme(), 14, new Set());
  const at = (index) => ({ local_position: { x: 200, y: index * row + 4 }, modifiers: {} });

  assert.equal(text(header(0)), "Show 16 linesfunction load(path) {");
  const resting = style(kids(header(0))[0], "bg");
  panel.pressRow(at(0), cx);
  assert.notEqual(style(kids(header(0))[0], "bg"), resting, "the pressed band differs from the resting one");
  assert.equal(panel.rows.length, 10, "nothing opens on the press alone");

  panel.releaseRow(cx, at(3));
  assert.equal(panel.rows.length, 10, "a release over another row opens nothing");
  assert.equal(style(kids(header(0))[0], "bg"), resting);

  panel.pressRow(at(0), cx);
  panel.releaseRow(cx, { local_position: { x: 200, y: -40 }, modifiers: {} });
  assert.equal(panel.rows.length, 10, "a release above the diff, where the row lookup clamps to row 0, opens nothing");

  panel.pressRow(at(0), cx);
  panel.releaseRow(cx, at(0));
  assert.equal(panel.rows.length, 26);
  assert.equal(text(header(0)), "Hide 16 linesfunction load(path) {");
});

test("a comment's bar and click follow its lines when the agent adds lines above them", async () => {
  // Line 19 reads like the commented line 21, so finding it by text alone would pick line 19.
  const base = Array.from({ length: 30 }, (_, k) => (k === 18 || k === 20 ? "}" : `line ${k + 1}`));
  const changed = base.with(19, "changed 20");
  const hunk = (at) => [
    `@@ -17,7 +${at},7 @@`,
    " line 17",
    " line 18",
    " }",
    "-line 20",
    "+changed 20",
    " }",
    " line 22",
    " line 23",
  ];
  let file = changed,
    diff = hunk(17);
  host.reset({
    props: { bare: true },
    exec: async (_command, args) =>
      args.includes("diff")
        ? { code: 0, stdout: ["diff --git a/src/a.js b/src/a.js", ...diff, ""].join("\n"), stderr: "" }
        : { code: 1, stdout: "", stderr: "" },
    readTextFile: async () => file.join("\n") + "\n",
  });
  const { default: Panel } = await loadMod("tc-changes/main.js");
  const panel = new Panel();
  panel.init({ bare: true }, cx);
  Object.assign(panel, {
    root: "C:/repos/api",
    on: null,
    hasHead: true,
    base: { sha: "abc123" },
    open: "src/a.js",
    context: { key: panel.key() },
  });
  panel.files = [{ path: "src/a.js", status: "M", add: 1, del: 1, fresh: false }];
  await panel.load("src/a.js", panel.context);
  const at = (text) => panel.rows.findIndex((row) => row.text === text);
  panel.sel = { path: "src/a.js", a: at("changed 20"), b: at("changed 20") + 1 };
  panel.draft = "why a brace here?";
  panel.addComment(cx);

  file = ["// header", "import x;", ...changed];
  diff = ["@@ -1,3 +1,5 @@", "+// header", "+import x;", " line 1", " line 2", " line 3", ...hunk(19)];
  await panel.load("src/a.js", panel.context);

  const marked = panel.commentedMarks(panel.pending());
  const mine = panel.rows
    .filter((row) => row.number !== undefined && marked.has(row.kind + row.number))
    .map((row) => `${row.number} ${row.text}`);
  assert.deepEqual(mine, ["22 changed 20", "23 }"], "the mark is on the lines commented, two lines further down");
  panel.diffScroll.scrolledTo = [];
  panel.openComment(panel.pending()[0], cx);
  assert.deepEqual(panel.diffScroll.scrolledTo, [at("changed 20")], "a click scrolls to the comment's first line");
});

test("a comment's line label follows its lines, and one whose line the agent rewrote keeps its label", async () => {
  const base = Array.from({ length: 30 }, (_, k) => `line ${k + 1}`);
  const hunk = (at, line, added) => [
    `@@ -${line - 3},7 +${at},7 @@`,
    ...[3, 2, 1].map((k) => ` line ${line - k}`),
    `-line ${line}`,
    `+${added}`,
    ...[1, 2, 3].map((k) => ` line ${line + k}`),
  ];
  const changed = base.with(9, "changed 10").with(19, "changed 20");
  let file = changed,
    diff = [...hunk(7, 10, "changed 10"), ...hunk(17, 20, "changed 20")];
  host.reset({
    props: { bare: true },
    exec: async (_command, args) =>
      args.includes("diff")
        ? { code: 0, stdout: ["diff --git a/src/a.js b/src/a.js", ...diff, ""].join("\n"), stderr: "" }
        : { code: 1, stdout: "", stderr: "" },
    readTextFile: async () => file.join("\n") + "\n",
  });
  const { default: Panel } = await loadMod("tc-changes/main.js");
  const panel = new Panel();
  panel.init({ bare: true }, cx);
  Object.assign(panel, {
    root: "C:/repos/api",
    on: null,
    hasHead: true,
    base: { sha: "abc123" },
    open: "src/a.js",
    context: { key: panel.key() },
  });
  panel.files = [{ path: "src/a.js", status: "M", add: 2, del: 2, fresh: false }];
  await panel.load("src/a.js", panel.context);
  const at = (text) => panel.rows.findIndex((row) => row.text === text);
  for (const [first, last, note] of [
    ["changed 20", "line 21", "why?"],
    ["changed 10", "changed 10", "rename"],
  ]) {
    panel.sel = { path: "src/a.js", a: at(first), b: at(last) };
    panel.draft = note;
    panel.addComment(cx);
  }

  file = ["// header", "import x;", ...changed.with(9, "rewritten 10")];
  diff = [
    "@@ -1,3 +1,5 @@",
    "+// header",
    "+import x;",
    " line 1",
    " line 2",
    " line 3",
    ...hunk(9, 10, "rewritten 10"),
    ...hunk(19, 20, "changed 20"),
  ];
  await panel.load("src/a.js", panel.context);

  assert.deepEqual(
    panel.pending().map((c) => `${c.lines} ${c.text}`),
    ["22-23 why?", "10 rename"],
  );
});

test("a renamed open file stays open under its new name, with its open gap, and its comments still mark and jump", async () => {
  const changed = Array.from({ length: 30 }, (_, k) => (k === 19 ? "changed 20" : `line ${k + 1}`));
  const hunk = [
    "@@ -17,7 +17,7 @@",
    " line 17",
    " line 18",
    " line 19",
    "-line 20",
    "+changed 20",
    " line 21",
    " line 22",
    " line 23",
  ];
  let header = ["diff --git a/src/a.js b/src/a.js", "--- a/src/a.js", "+++ b/src/a.js"];
  host.reset({
    props: { bare: true },
    exec: async (_command, args) =>
      args.includes("diff")
        ? { code: 0, stdout: [...header, ...hunk, ""].join("\n"), stderr: "" }
        : { code: 1, stdout: "", stderr: "" },
    readTextFile: async () => changed.join("\n") + "\n",
  });
  const { default: Panel } = await loadMod("tc-changes/main.js");
  const panel = new Panel();
  panel.init({ bare: true }, cx);
  Object.assign(panel, {
    root: "C:/repos/api",
    on: null,
    hasHead: true,
    base: { sha: "abc123" },
    open: "src/a.js",
    context: { key: panel.key() },
  });
  panel.files = [{ path: "src/a.js", status: "M", add: 1, del: 1, fresh: false }];
  await panel.load("src/a.js", panel.context);
  panel.toggleGap(panel.rows.find((row) => row.gap?.first === 1).gap);
  const at = (text) => panel.rows.findIndex((row) => row.text === text);
  panel.sel = { path: "src/a.js", a: at("changed 20"), b: at("changed 20") };
  panel.draft = "why?";
  panel.addComment(cx);

  header = [
    "diff --git a/src/a.js b/src/b.js",
    "similarity index 96%",
    "rename from src/a.js",
    "rename to src/b.js",
    "--- a/src/a.js",
    "+++ b/src/b.js",
  ];
  panel.files = [{ path: "src/b.js", oldPath: "src/a.js", status: "R", add: 1, del: 1, fresh: false }];
  panel.followOpenFile(panel.files);
  await panel.load(panel.open, panel.context);

  assert.equal(panel.open, "src/b.js");
  assert.deepEqual(
    panel.rows.filter((row) => row.kind === " " && row.number < 17).map((row) => row.number),
    Array.from({ length: 16 }, (_, k) => k + 1),
    "the lines you opened above the change still show",
  );
  assert.deepEqual(
    [...panel.commentedMarks(panel.pending())],
    ["+20"],
    "the comment made on src/a.js marks its line in src/b.js",
  );
  panel.diffScroll.scrolledTo = [];
  panel.openComment(panel.pending()[0], cx);
  assert.equal(panel.open, "src/b.js", "clicking the comment stays on the renamed file");
  assert.deepEqual(panel.diffScroll.scrolledTo, [at("changed 20")]);
  assert.equal(panel.pending()[0].path, "src/a.js", "Send still names the path you commented on");
});

test("with the side panel and a Changes tab on one file, a comment moves once when the agent adds lines above", async () => {
  // Line 13 reads like the commented line 10: a second move would land there.
  const base = Array.from({ length: 20 }, (_, k) => (k === 9 || k === 12 ? "}" : `line ${k + 1}`));
  const changed = base.with(11, "changed 12");
  const hunk = (at) => [
    `@@ -9,7 +${at},7 @@`,
    " line 9",
    " }",
    " line 11",
    "-line 12",
    "+changed 12",
    " }",
    " line 14",
    " line 15",
  ];
  let file = changed,
    diff = hunk(9);
  host.reset({
    props: { bare: true },
    exec: async (_command, args) =>
      args.includes("diff")
        ? { code: 0, stdout: ["diff --git a/src/a.js b/src/a.js", ...diff, ""].join("\n"), stderr: "" }
        : { code: 1, stdout: "", stderr: "" },
    readTextFile: async () => file.join("\n") + "\n",
  });
  const { default: Panel } = await loadMod("tc-changes/main.js");
  const open = async () => {
    const panel = new Panel();
    panel.init({ bare: true }, cx);
    Object.assign(panel, {
      root: "C:/repos/api",
      on: null,
      hasHead: true,
      base: { sha: "abc123" },
      open: "src/a.js",
      context: { key: panel.key() },
    });
    panel.files = [{ path: "src/a.js", status: "M", add: 1, del: 1, fresh: false }];
    await panel.load("src/a.js", panel.context);
    return panel;
  };
  const side = await open();
  const at = side.rows.findIndex((row) => row.text === "}");
  side.sel = { path: "src/a.js", a: at, b: at };
  side.draft = "why a brace here?";
  side.addComment(cx);
  const tab = await open();

  file = ["x", "y", "z", ...changed];
  diff = ["@@ -1,3 +1,6 @@", "+x", "+y", "+z", " line 1", " line 2", " line 3", ...hunk(12)];
  await side.load("src/a.js", side.context);
  await tab.load("src/a.js", tab.context);

  assert.deepEqual(
    side.pending().map((c) => `${c.lines} ${c.marks}`),
    ["13  13"],
    "line 10 is line 13 now, and the tab doesn't move it again to 16",
  );
});

test("a comment left in the side panel shows in the Changes tab, which has its own storage", async () => {
  host.reset({ props: { bare: true } });
  const { default: Panel } = await loadMod("tc-changes/main.js");
  const { storage } = await import("../../test/fake-modules/herdr.mjs");
  const onRepo = (props) => {
    const panel = new Panel();
    panel.init(props, cx);
    Object.assign(panel, {
      root: "C:/repos/api",
      on: null,
      hasHead: true,
      base: { sha: "abc123" },
      open: "src/a.js",
      context: { key: panel.key() },
    });
    panel.files = [{ path: "src/a.js", status: "M", add: 1, del: 0, fresh: false }];
    panel.setLines(["diff --git a/src/a.js b/src/a.js", "@@ -1,1 +1,2 @@", " one", "+two"]);
    return panel;
  };
  const sideStore = globalThis.localStorage;
  const side = onRepo({ bare: true });
  side.sel = { path: "src/a.js", a: 3, b: 3 };
  side.draft = "why two?";
  side.addComment(cx);

  globalThis.localStorage = storage();
  host.state.props = {};
  const tab = onRepo({});

  assert.deepEqual(
    tab.pending().map((c) => c.text),
    ["why two?"],
  );
  tab.removeComment(tab.pending()[0].id, "list", cx);
  globalThis.localStorage = sideStore;
  host.state.props = { bare: true };
  assert.deepEqual(side.pending(), [], "removed in the tab, it's gone from the side panel too");
});

test("comments left before they were shared show in both copies, wherever they were kept", async () => {
  const old = [{ id: "c1", path: "src/a.js", side: "new", lines: "1", quote: [], marks: [], text: "why?" }];
  host.reset({ props: { bare: true }, localStorage: { "comments::C:/repos/api": JSON.stringify(old) } });
  const { default: Panel } = await loadMod("tc-changes/main.js");
  const { storage } = await import("../../test/fake-modules/herdr.mjs");
  const side = new Panel();
  side.init({ bare: true }, cx);
  Object.assign(side, { root: "C:/repos/api", on: null, context: { key: side.key() } });
  const inSide = side.pending().map((c) => c.text);

  globalThis.localStorage = storage();
  const tab = new Panel();
  tab.init({}, cx);
  Object.assign(tab, { root: "C:/repos/api", on: null, context: { key: tab.key() } });

  assert.deepEqual(inSide, ["why?"]);
  assert.deepEqual(
    tab.pending().map((c) => c.text),
    ["why?"],
  );
});

test("an untracked file's lines count in the header's totals before it's opened, as the sidebar counts them", async () => {
  // The report's checkout: +65 tracked, and an untracked file of 121 lines the header left at +0.
  const notes = Array.from({ length: 121 }, (_, i) => `line ${i + 1}`).join("\n") + "\n";
  const reads = [];
  const panel = await panelOnRepo([], {
    readTextFile: async (path) => {
      reads.push(path);
      return { "C:/repos/api/notes.md": notes, "C:/repos/api/logo.png": "PNG\0\0", "C:/repos/api/dump.sql": null }[
        path
      ];
    },
  });
  const files = [
    { path: "a.js", status: "M", add: 65, del: 104, fresh: false },
    { path: "dump.sql", status: "A", add: 0, del: 0, fresh: true },
    { path: "logo.png", status: "A", add: 0, del: 0, fresh: true },
    { path: "notes.md", status: "A", add: 0, del: 0, fresh: true },
  ];

  await panel.countUntracked(files, panel.context, "C:/repos/api");
  panel.files = files;
  panel.open = "a.js";

  assert.equal(text(find(panel.render(cx), "changes-totals")), "+186−104");
  assert.deepEqual(
    files.map((f) => f.add),
    [65, 0, 0, 121],
    "a binary file and one too big to read count nothing",
  );
  assert.deepEqual(
    reads.sort(),
    ["C:/repos/api/dump.sql", "C:/repos/api/logo.png", "C:/repos/api/notes.md"],
    "the tracked file isn't read",
  );
});

test("an open plan is read again when its own file is saved, as Windows names it, and not for another in its folder", async () => {
  const tells = [];
  const panel = await panelOnRepo([], {
    watchFolder: () => Object.assign(new Promise((resolve) => tells.push(resolve)), { cancel() {} }),
  });
  let read = 0;
  panel.loadPlan = () => read++;
  panel.watchPlan("C:/docs/api", "C:/docs/api/plan.md", { ...cx, spawn: (task) => task(cx) });
  for (const [file, times] of [
    ["notes.md", 0],
    ["plan.md", 1],
  ]) {
    tells.pop()([`\\\\?\\C:\\docs\\api\\${file}`]);
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(read, times, file);
  }
});

test("a new file is counted again when the watch names it, as Windows does, or names only the checkout's root, its sign that everything may have changed", async () => {
  let lines = 3;
  const panel = await panelOnRepo([], { readTextFile: async () => "x\n".repeat(lines) });
  const listed = () => [{ path: "new.js", status: "A", add: 0, del: 0, fresh: true }];

  await panel.countUntracked(listed(), panel.context, "C:/repos/api");
  // The last one is no change to it, so what was counted before stands.
  for (const [told, count] of [
    ["\\\\?\\C:\\repos\\api\\new.js", 5],
    ["C:\\repos\\api", 7],
    ["\\\\?\\C:\\repos\\api\\other.js", 7],
  ]) {
    lines = count === lines ? 9 : count;
    panel.noteChanged(panel.context, "C:/repos/api", [told]);
    const after = listed();
    await panel.countUntracked(after, panel.context, "C:/repos/api");
    assert.equal(after[0].add, count, told);
  }
});

test("a Changes tab names its pane for the checkout it shows, follows it, and keeps a name you gave", async () => {
  const open = async (props, panes, storage = {}) => {
    host.reset({ props, panes, localStorage: storage });
    const { default: Changes } = await loadMod("tc-changes/main.js");
    const panel = new Changes();
    panel.init(props, cx);
    panel.root = "C:/repos/api";
    host.ran = [];
    return panel;
  };
  const pane = (name = null, id = "p-tab") => ({ pane: id, tab: "tb1", mod: "tc-changes", name, title: "tc-changes" });
  const renames = () => host.ran.filter(([command]) => command === "pane.rename");

  const tab = await open({}, [pane()]);
  tab.nameTabPane();
  assert.deepEqual(renames(), [["pane.rename", { pane: "p-tab", name: "api" }]]);
  host.state.panes[0].name = "api";
  tab.nameTabPane();
  assert.equal(renames().length, 1, "once per checkout, however often the timer runs");
  tab.root = "C:/repos/web";
  tab.nameTabPane();
  assert.deepEqual(
    renames().at(-1),
    ["pane.rename", { pane: "p-tab", name: "web" }],
    "following focus to another checkout renames it",
  );

  // After a restart, a new copy still knows "web" as the name it gave.
  const restarted = await open({}, [pane("web")], { "pane-names": JSON.stringify({ "p-tab": "web" }) });
  restarted.nameTabPane();
  assert.deepEqual(renames(), [["pane.rename", { pane: "p-tab", name: "api" }]]);

  const yours = await open({}, [pane("review")]);
  yours.nameTabPane();
  assert.deepEqual(renames(), [], "a name you gave stays");
  const two = await open({}, [pane(), pane(null, "p-other")]);
  two.nameTabPane();
  assert.deepEqual(renames(), [], "with two Changes tabs a copy can't tell which pane is its own");
  const side = await open({ bare: true }, [pane()]);
  side.nameTabPane();
  assert.deepEqual(renames(), [], "the side panel's copy has no pane of its own to name");
});

// A panel on src/a.js in the api checkout, with these diff lines drawn and nothing scrolled.
async function commentPanel(lines, width = 600) {
  const panel = await panelWithDiff(lines);
  Object.assign(panel, {
    root: "C:/repos/api",
    on: null,
    open: "src/a.js",
    width,
    files: [{ path: "src/a.js", status: "M", add: 2, del: 1 }],
  });
  return panel;
}

const HUNK = [
  "@@ -1,4 +1,5 @@",
  " const a = 1;",
  "-const b = 2;",
  "+const b = 3;",
  "+const c = b * 2;",
  " const d = 4;",
  " const e = 5;",
];

test("an added comment shows under its last line with its text, and the box closes", async () => {
  const panel = await commentPanel(HUNK);
  panel.sel = { path: "src/a.js", a: 3, b: 4 };
  panel.draft = "double it in the helper instead";
  panel.addComment(cx);

  const root = panel.render(cx);
  const item = panel.withInline(panel.diffRow(panel.rows[4], 4, theme(), 14, new Set()), 4, theme(), 14);

  assert.equal(find(root, "comment-box"), null);
  assert.ok(text(item).includes("double it in the helper instead"), "the card sits in the last line's row");
  assert.ok(text(item).includes("Lines 2–3"));
  assert.equal(text(item).includes("Pending"), false, "every card is unsent, so none says so");
  assert.equal(
    panel.spans().top(5),
    5 * rowPitch(14) + 10 + 40,
    "one line of text in a 40px strip, 5px over and 5px under",
  );
});

test("the remove button on an inline comment removes it on release over it, and a press elsewhere on the card selects nothing", async () => {
  const panel = await commentPanel(HUNK);
  panel.sel = { path: "src/a.js", a: 1, b: 1 };
  panel.draft = "why a constant?";
  panel.addComment(cx);
  panel.render(cx);
  const row = rowPitch(14),
    { left, width } = panel.inlineBox(null, 14);

  panel.pressRow({ local_position: { x: left + 40, y: 2 * row + 21 }, modifiers: {} }, cx);
  assert.equal(panel.sel, null, "a press on the card's text starts no selection");
  assert.equal(panel.pending().length, 1);

  const remove = { local_position: { x: left + width - 17, y: 2 * row + 21 }, modifiers: {} };
  panel.pressRow(remove, cx);
  assert.equal(panel.pending().length, 1, "a press alone removes nothing");
  panel.releaseRow(cx, { ...remove, local_position: { x: left + 40, y: 2 * row + 21 } });
  assert.equal(panel.pending().length, 1, "nor does a press let go off the button");

  panel.pressRow(remove, cx);
  panel.releaseRow(cx, remove);
  assert.equal(panel.pending().length, 0, "the button at the end of the card's line removes it on release");
});

// Presses and lets go `dx` px from a card's left edge, or from its right with a negative one.
// `dy` is how far under the line the press lands.
const pressCard = (panel, index, dx, dy = 17) => {
  const { left, width } = panel.inlineBox(null, 14);
  const event = {
    local_position: { x: dx < 0 ? left + width + dx : left + dx, y: panel.spans().top(index) + rowPitch(14) + dy },
    modifiers: {},
  };
  panel.pressRow(event, cx);
  panel.releaseRow(cx, event);
};
// The middle of Undo as it's drawn: after the words, which start where a card's do.
const undoAt = (panel, index) => {
  const item = panel.withInline(panel.diffRow(panel.rows[index], index, theme(), 14, new Set()), index, theme(), 14);
  const undo = findAll(item, (n) => String(n.elementId).startsWith("card-undo-"))[0],
    words = findAll(item, (n) => text(n).startsWith("Removed") && style(n, "truncate")).at(-1);
  return 40 + style(words, "w") + 8 + style(undo, "w") / 2;
};
const withComments = async (...notes) => {
  const panel = await commentPanel(HUNK);
  for (const [line, note] of notes) {
    panel.sel = { path: "src/a.js", a: line, b: line };
    panel.draft = note;
    panel.addComment(cx);
  }
  panel.render(cx);
  return panel;
};
const texts = (panel) => panel.pending().map((c) => c.text);

test("a comment removed on its card leaves Undo there, which brings it back with its words, in its old place", async () => {
  const panel = await withComments([1, "first"], [1, "second"], [4, "third"]);
  const before = panel.pending();

  pressCard(panel, 1, -17);
  assert.deepEqual(texts(panel), ["second", "third"]);
  panel.render(cx);
  assert.equal(panel.inline.cards.get(1)[0].removed, true, "its line stays where the card was, over the next one");

  pressCard(panel, 1, -17);
  assert.deepEqual(
    texts(panel),
    ["second", "third"],
    "a second click where the x was does nothing, so a double click can't undo the first",
  );

  pressCard(panel, 1, 40);
  assert.deepEqual(texts(panel), ["second", "third"], "nor does one on its words");

  pressCard(panel, 1, undoAt(panel, 1));
  assert.deepEqual(panel.pending(), before);
  panel.render(cx);
  assert.equal(
    panel.inline.cards.get(1).some((entry) => entry.removed),
    false,
  );
});

test("several removed comments each keep their own Undo, in any order", async () => {
  const panel = await withComments([1, "first"], [3, "second"], [4, "third"]);
  const [first, second, third] = panel.pending();

  panel.removeComment(first.id, "card", cx);
  panel.removeComment(second.id, "card", cx);
  panel.undoRemove(first.id, cx);
  assert.deepEqual(texts(panel), ["first", "third"]);
  panel.undoRemove(second.id, cx);
  assert.deepEqual(texts(panel), ["first", "second", "third"]);

  // Removed back to front, then brought back front to back, with one added in between.
  panel.removeComment(third.id, "card", cx);
  panel.removeComment(second.id, "card", cx);
  panel.sel = { path: "src/a.js", a: 5, b: 5 };
  panel.draft = "fourth";
  panel.addComment(cx);
  panel.undoRemove(second.id, cx);
  panel.undoRemove(third.id, cx);
  assert.deepEqual(texts(panel), ["first", "second", "third", "fourth"]);
});

test("a comment removed in the list at the foot leaves Undo in its row, even when it was the last one", async (t) => {
  const after = [],
    { timer } = cx;
  cx.timer = { ...timer, after: (_ms, fn) => after.push(fn) };
  t.after(() => {
    cx.timer = timer;
  });
  const panel = await withComments([1, "first"], [4, "second"]);
  panel.commentsOpen = true;
  const [first, second] = panel.pending();

  click(panel.render(cx), `comment-remove-${first.id}`);
  let root = panel.render(cx);
  assert.equal(text(find(root, "comments-list")), "a.jsline 1Removed “first”Undoa.jsline 3second");
  assert.ok(find(root, "comments-list-bar"));
  assert.equal(panel.inline.cards.has(1), false, "and only there, not on the line too");

  click(root, `comment-remove-${second.id}`);
  root = panel.render(cx);
  assert.ok(
    text(find(root, "comments-toggle")).startsWith("No comments"),
    "the rows around it stay, so its Undo doesn't move",
  );
  assert.ok(text(root).includes("No agent is running in this folder."));
  assert.ok(!/stays? here/.test(text(root)), "with none left, nothing is said to stay");
  click(root, "comments-toggle");
  assert.ok(find(panel.render(cx), "comments-list"), "still there while it closes");
  after.splice(0).forEach((fn) => fn(cx));
  assert.equal(find(panel.render(cx), "comments-list"), null, "folded");
  click(panel.render(cx), "comments-toggle");
  click(panel.render(cx), `comment-undo-${second.id}`);
  assert.deepEqual(texts(panel), ["second"]);

  panel.undoRemove(first.id, cx);
  assert.deepEqual(texts(panel), ["first", "second"]);
});

test("when the agent rewrites a removed comment's line, its Undo moves to the list at the foot, opened", async () => {
  const panel = await withComments([3, "first"]),
    { id } = panel.pending()[0];
  panel.viewLines = null;
  panel.removeComment(id, "card", cx);

  const old = panel.diffLines;
  panel.setLines(HUNK.map((line) => (line === "+const b = 3;" ? "+const size = 30;" : line)));
  panel.followComments("src/a.js", { base: panel.diffBase, view: () => lineView(old, null) });

  click(panel.render(cx), `comment-undo-${id}`);
  assert.deepEqual(texts(panel), ["first"]);
});

test("focus moving to another checkout shows none of this one's removed comments, and they are there on the way back", async () => {
  const panel = await withComments([1, "first"]);
  panel.commentsOpen = true;
  const { id } = panel.pending()[0];
  panel.removeComment(id, "list", cx);

  panel.root = "C:/repos/web";
  assert.equal(find(panel.render(cx), `comment-undo-${id}`), null);
  panel.root = "C:/repos/api";
  assert.ok(find(panel.render(cx), `comment-undo-${id}`));
});

test("removing a comment while its edit is open keeps what was typed, so Undo brings that back", async () => {
  const panel = await withComments([1, "first"]);
  pressEdit(panel, 1);
  panel.draft = "first, and why";

  panel.removeComment(panel.pending()[0].id, "list", cx);
  assert.equal(panel.editing, null);
  panel.undoRemove(panel.removed[0].c.id, cx);

  assert.deepEqual(texts(panel), ["first, and why"]);
});

test("a removed comment's Undo follows its line when the agent adds lines above it", async () => {
  const panel = await withComments([1, "first"]);
  panel.viewLines = null;
  const id = panel.pending()[0].id;
  panel.removeComment(id, "card", cx);

  const old = panel.diffLines;
  panel.setLines(["@@ -1,4 +1,6 @@", "+// new", ...HUNK.slice(1)]);
  panel.followComments("src/a.js", { base: panel.diffBase, view: () => lineView(old, null) });
  panel.render(cx);
  assert.equal(panel.inline.cards.get(2)?.[0].removed, true, "still under its line, a row lower now");

  panel.undoRemove(id, cx);
  assert.equal(panel.pending()[0].lines, "2", "and its label names where the line is now");
});

test("a card's Undo goes away with another file, and every Undo with another session or a send", async () => {
  const removed = async () => {
    const panel = await withComments([1, "first"], [4, "second"]);
    panel.removeComment(panel.pending()[0].id, "card", cx);
    return panel;
  };

  const picks = await removed();
  picks.pick("src/a.js", cx);
  assert.equal(picks.removed.length, 1);
  picks.removeComment(picks.pending()[0].id, "list", cx);
  picks.pick("src/b.js", cx);
  assert.deepEqual(
    picks.removed.map((r) => r.c.text),
    ["second"],
    "the list covers every file, so one removed there can still come back",
  );

  const pins = await removed();
  pins.refresh = () => {};
  pins.pin("t2", cx);
  assert.equal(pins.removed.length, 0);

  for (const [code, left] of [
    [0, 0],
    [1, 1],
  ]) {
    const sends = await removed();
    let sent;
    host.state.hc = async () => ({ code, stdout: "", stderr: "offline" });
    sends.removed.push({ ...sends.removed[0], key: "elsewhere" });
    sends.target = () => ({ address: "t1", label: "api" });
    sends.context = { key: sends.key() };
    sends.send({
      ...cx,
      spawn: (run) => {
        sent = run({ ...cx, sleep: async () => {} });
      },
    });
    await sent;
    assert.equal(sends.removed.filter((r) => r.key === "elsewhere").length, 1, "another folder's Undo is left alone");
    assert.equal(sends.removed.length - 1, left, code ? "a send that failed keeps it" : "one that went out clears it");
  }
});

// A press on a card's Edit button: right before its remove button, on the card's first line.
const pressEdit = (panel, index) => {
  const { left, width } = panel.inlineBox(null, 14),
    y = panel.spans().top(index) + rowPitch(14) + 21;
  const event = { local_position: { x: left + width - 43, y }, modifiers: {} };
  panel.pressRow(event, cx);
  panel.releaseRow(cx, event);
};
const click = (root, id) => find(root, id)[RAW].handlers.on_click({}, cx);

test("Edit on an inline comment opens its text in the box in place of the card, and Save keeps the change", async () => {
  const panel = await commentPanel(HUNK);
  panel.sel = { path: "src/a.js", a: 1, b: 1 };
  panel.draft = "why a constant?";
  panel.addComment(cx);
  panel.render(cx);

  pressEdit(panel, 1);
  const root = panel.render(cx),
    box = find(root, "comment-box");
  assert.equal(panel.comment.value(), "why a constant?", "the field holds the comment's text");
  assert.equal(style(box, "top"), 2 * rowPitch(14) + 5, "the box sits where the card was");
  assert.equal(
    panel.inline.cards.get(1).some((entry) => entry.c),
    false,
    "and the card itself is gone while it's edited",
  );
  assert.ok(text(box).includes("Line 1") && text(box).includes("Save"), text(box));
  assert.equal(find(root, "selection-copy"), null, "there's no selection to copy");

  panel.draft = "why a constant?\nMove it next to the others.";
  click(root, "comment-add");

  assert.equal(panel.pending()[0].text, "why a constant?\nMove it next to the others.");
  assert.equal(panel.pending().length, 1, "the comment changed in place, not added again");
  assert.equal(find(panel.render(cx), "comment-box"), null, "and the box closes");
});

test("cancelling an edit leaves the comment as it was and brings back a comment being written", async () => {
  const panel = await commentPanel(HUNK);
  panel.sel = { path: "src/a.js", a: 1, b: 1 };
  panel.draft = "why a constant?";
  panel.addComment(cx);
  panel.sel = { path: "src/a.js", a: 4, b: 4 };
  panel.draft = "half a thought";
  panel.render(cx);

  pressEdit(panel, 1);
  panel.draft = "something else entirely";
  click(panel.render(cx), "comment-cancel");

  assert.equal(panel.pending()[0].text, "why a constant?");
  assert.deepEqual(
    [panel.sel.a, panel.draft, panel.comment.value()],
    [4, "half a thought", "half a thought"],
    "the other box is back with its text",
  );
  assert.ok(text(find(panel.render(cx), "comment-box")).includes("CancelAdd"));
});

test("Escape in an edit leaves the comment as it was", async () => {
  const panel = await commentPanel(HUNK);
  panel.sel = { path: "src/a.js", a: 1, b: 1 };
  panel.draft = "why a constant?";
  panel.addComment(cx);
  panel.render(cx);
  pressEdit(panel, 1);
  panel.draft = "changed my mind";
  panel.handle = { focus() {} };

  panel.render(cx)[RAW].handlers.on_key_down({ key: "escape", keystroke: "escape" }, cx);

  assert.equal(panel.editing, null);
  assert.equal(panel.pending()[0].text, "why a constant?");
  assert.equal(find(panel.render(cx), "comment-box"), null);
});

test("Escape on a new comment leaves its words with Undo, which puts it among the comments, and on an empty one nothing", async () => {
  const panel = await withComments([1, "first"]);
  panel.handle = { focus() {} };
  const escape = () =>
    find(panel.render(cx), "changes").handlers.on_key_down({ key: "escape", keystroke: "escape" }, cx);
  panel.sel = { path: "src/a.js", a: 3, b: 4 };
  panel.setDraft("half a thought");
  escape();
  assert.deepEqual([panel.sel, panel.draft, texts(panel)], [null, "", ["first"]]);
  panel.render(cx);
  const [entry] = panel.inline.cards.get(4);
  assert.deepEqual([entry.removed, entry.c.text], [true, "half a thought"], "where its box was");
  panel.undoRemove(entry.c.id, cx);
  assert.deepEqual([texts(panel), panel.pending()[1].lines], [["first", "half a thought"], "2-3"]);

  panel.sel = { path: "src/a.js", a: 3, b: 4 };
  escape();
  assert.deepEqual(panel.removed, []);
});

test("Add and Save with nothing written say so beside them and go to the box, and what's typed takes that away", async () => {
  const panel = await commentPanel(HUNK),
    box = () => text(find(panel.render(cx), "comment-box")),
    goes = () => {
      let went = 0;
      panel.comment.focus = () => went++;
      click(panel.render(cx), "comment-add");
      return went;
    };
  panel.sel = { path: "src/a.js", a: 1, b: 1 };
  panel.draft = " ";
  assert.doesNotMatch(box(), /first/);
  assert.equal(goes(), 1);
  assert.match(box(), /Write a comment first/);
  assert.equal(panel.pending().length, 0);

  panel.sel = { path: "src/a.js", a: 2, b: 2 };
  assert.doesNotMatch(box(), /first/, "other lines start afresh");

  panel.draft = "why a constant?";
  assert.match(box(), /line 2/);
  panel.addComment(cx);
  panel.render(cx);
  pressEdit(panel, panel.pending()[0].marks.length ? 2 : 1);
  panel.draft = "";
  assert.equal(goes(), 1);
  assert.match(box(), /It's empty/);
  assert.equal(panel.pending()[0].text, "why a constant?");
});

test("what an empty comment or an emptied edit says has its whole room, and the box is as tall before the press", async () => {
  const panel = await commentPanel(HUNK);
  panel.sel = { path: "src/a.js", a: 1, b: 1 };
  const { textPx } = await load("../shared/lines.js"),
    { TEXT } = await load("../shared/look.js"),
    rows = panel.selectedRows(),
    // The least width with the buttons beside what the box says.
    least = (edited) => Array.from({ length: 800 }, (_, i) => i).find((width) => !panel.boxNarrow(width, rows, edited)),
    long = { lines: "1000-20000" },
    buttons = least(long) - Math.ceil(textPx("Lines 1000–20000", TEXT));
  for (const [says, edited] of [
    ["Write a comment first", null],
    ["It's empty", { lines: "2" }],
  ])
    assert.ok(least(edited) >= buttons + textPx(says, TEXT), `${says} is cut off at ${least(edited)}`);
});

test("Send with no session to go to isn't dim, and a press on it lights the line that says what's missing", async () => {
  const panel = await commentPanel(HUNK);
  panel.sel = { path: "src/a.js", a: 1, b: 1 };
  panel.draft = "why a constant?";
  panel.addComment(cx);
  panel.target = () => null;
  const line = () =>
    findAll(
      panel.render(cx),
      (n) => style(n, "text_color") && /^(Pick a session above|No agent is running)/.test(text(n)),
    ).at(-1);
  assert.equal(style(line(), "text_color"), theme().dim);
  click(panel.render(cx), "comments-send");
  assert.equal(style(line(), "text_color"), theme().foreground);
  assert.equal(panel.pending().length, 1, "and nothing is sent");
});

test("an edit emptied of text can't be saved, and selecting lines leaves the comment unchanged", async () => {
  const panel = await commentPanel(HUNK);
  panel.sel = { path: "src/a.js", a: 1, b: 1 };
  panel.draft = "why a constant?";
  panel.addComment(cx);
  panel.render(cx);
  pressEdit(panel, 1);

  panel.draft = "   ";
  click(panel.render(cx), "comment-add");
  assert.equal(panel.pending()[0].text, "why a constant?", "Save does nothing with only spaces");
  assert.equal(panel.editing, panel.pending()[0].id, "and the edit stays open");

  panel.pressRow({ local_position: { x: 200, y: panel.spans().top(4) + 2 }, modifiers: {} }, cx);
  assert.equal(panel.editing, null, "a press on a line ends the edit");
  assert.equal(panel.pending()[0].text, "why a constant?");
  assert.equal(panel.sel.a, 4, "and starts a selection there");
});

test("a press on a line below an edited comment keeps every line in place as the drag starts, and keeps the edit", async () => {
  const panel = await commentPanel([...HUNK, ...Array.from({ length: 12 }, (_, k) => ` line ${k}`)]);
  panel.sel = { path: "src/a.js", a: 1, b: 1 };
  panel.draft = "why a constant?";
  panel.addComment(cx);
  panel.render(cx);
  pressEdit(panel, 1);
  panel.draft = "why a constant here?";
  // The edit's box as drawn, grown past the empty box's height.
  find(panel.render(cx), "comment-box")[RAW].handlers.on_size_change({ width: 400, height: 164 }, cx);
  panel.render(cx);
  const y = panel.spans().top(8) + 2;

  panel.pressRow({ local_position: { x: 200, y }, modifiers: {} }, cx);
  panel.render(cx);
  assert.equal(panel.spans().top(8) + 2, y, "the edit's place stays, empty, until the release");
  panel.dragRow({ local_position: { x: 200, y: y + 1 }, position: { x: 0, y: 0 }, pressed_button: "left" }, cx);
  assert.deepEqual([panel.sel.a, panel.sel.b], [8, 8]);
  assert.equal(panel.pending()[0].text, "why a constant here?", "only Cancel and Escape throw an edit away");

  panel.releaseRow(cx, { local_position: { x: 200, y: y + 1 } });
  panel.render(cx);
  assert.ok(
    panel.inline.cards.get(1).some((entry) => entry.c),
    "the card is back once the press is over",
  );
});

test("the comment box stays on its lines, with its words, through a switch to side by side and back", async () => {
  const panel = await commentPanel(HUNK),
    marks = () => panel.selectedRows().map((row) => row.kind + row.text);
  panel.sel = { path: "src/a.js", a: 2, b: 3 };
  panel.setDraft("why three?");
  panel.render(cx);

  panel.splitOverride = true;
  let root = panel.render(cx);
  assert.equal(text(find(root, "comment-box")).includes("Line 2"), true);
  assert.deepEqual(
    [panel.sel.side, marks()],
    ["after", ["+const b = 3;"]],
    "a side at a time, the new one where the last line is new",
  );
  assert.equal(panel.inline.box, panel.cellAt[3], "under the same line");
  assert.equal(panel.comment.value(), "why three?");

  panel.splitOverride = null;
  root = panel.render(cx);
  assert.ok(find(root, "comment-box"));
  assert.deepEqual(
    [panel.sel.side, marks(), panel.inline.box],
    [undefined, ["-const b = 2;", "+const b = 3;"], 3],
    "back on every line it was opened on",
  );
  assert.equal(panel.draft, "why three?");
});

test("the comment box keeps its lines when the diff is read again between two switches", async () => {
  const panel = await commentPanel(HUNK);
  panel.sel = { path: "src/a.js", a: 2, b: 3 };
  panel.splitOverride = true;
  panel.render(cx);
  panel.diffLines = panel.diffLines.map((row) => ({ ...row }));
  panel.buildRows(false);
  panel.splitOverride = null;
  panel.render(cx);
  assert.deepEqual([panel.sel?.a, panel.sel?.b], [2, 3]);
});

test("a comment on old lines keeps their old numbers after a switch to one column", async () => {
  const panel = await commentPanel(HUNK);
  panel.splitOverride = true;
  panel.render(cx);
  const last = panel.rows.findLastIndex((row) => row.kind === " ");
  panel.sel = { path: "src/a.js", a: panel.cellAt[1], b: panel.cellAt[last], side: "before" };
  panel.render(cx);
  const label = "1-4 (old numbering)";
  panel.splitOverride = null;
  assert.ok(text(find(panel.render(cx), "comment-box")).includes("Old lines 1–4"));
  panel.draft = "Why?";
  panel.addComment(cx);
  const [comment] = panel.pending();
  assert.deepEqual([comment.lines, comment.side], [label, "before"]);
});

test("a box opened on one side holds only that side's lines in one column too", async () => {
  const panel = await commentPanel(HUNK),
    lines = () => panel.selectedRows().map((row) => row.kind + row.text);
  panel.splitOverride = true;
  panel.render(cx);
  panel.sel = { path: "src/a.js", a: panel.cellAt[1], b: panel.cellAt[3], side: "after" };
  panel.render(cx);
  const picked = lines();
  panel.splitOverride = null;
  panel.render(cx);
  assert.deepEqual(lines(), picked);
  assert.deepEqual(
    [1, 2, 3].map((i) => panel.inSelection(i, undefined)),
    [true, false, true],
    "the line taken out between them isn't tinted",
  );
});

test("a comment set aside for an edit comes back on its lines after a switch to side by side", async () => {
  const panel = await commentPanel(HUNK);
  panel.sel = { path: "src/a.js", a: 1, b: 1 };
  panel.draft = "first";
  panel.addComment(cx);
  panel.sel = { path: "src/a.js", a: 4, b: 4 };
  panel.draft = "half a thought";
  panel.render(cx);
  pressEdit(panel, 1);

  panel.splitOverride = true;
  panel.render(cx);
  panel.cancelBox(cx);

  assert.deepEqual(
    panel.selectedRows().map((row) => row.text),
    ["const c = b * 2;"],
  );
  assert.equal(panel.draft, "half a thought");
});

test("Send while an edit is open sends the edited text, and an emptied edit holds Send back", async () => {
  const panel = await commentPanel(HUNK);
  panel.sel = { path: "src/a.js", a: 1, b: 1 };
  panel.draft = "why a constant?";
  panel.addComment(cx);
  panel.render(cx);
  pressEdit(panel, 1);
  panel.target = () => ({ address: "t1", label: "api" });
  panel.context = { key: panel.key() };

  panel.draft = "";
  panel.send(cx);
  assert.equal(panel.sending, false, "nothing goes out with an empty edit");

  panel.draft = "why a constant here?";
  panel.send(cx);
  assert.equal(panel.pending()[0].text, "why a constant here?", "the edit is saved before the send");
  assert.equal(panel.sending, true);
});

test("Send with an emptied edit in a file or a view that isn't open goes there, where it says what's missing", async () => {
  for (const away of [(panel) => (panel.open = "src/b.js"), (panel) => panel.setView("reader")]) {
    const panel = await commentPanel(HUNK);
    panel.sel = { path: "src/a.js", a: 1, b: 1 };
    panel.draft = "why a constant?";
    panel.addComment(cx);
    panel.render(cx);
    pressEdit(panel, 1);
    panel.target = () => ({ address: "t1", label: "api" });
    panel.context = { key: panel.key() };
    panel.draft = "";
    away(panel);
    click(panel.render(cx), "comments-send");
    assert.equal(panel.sending, false);
    assert.deepEqual([panel.open, panel.view(), panel.lacksWords()], ["src/a.js", "list", true]);
  }
});

// Two agents in two checkouts, with the panel following focus between them. `goTo` waits for the panel to load the one focused.
async function followingPanel(shared = {}) {
  const at = (args, cwd) =>
    args.includes("--show-toplevel")
      ? `${cwd.replace(/\/src$/, "")}\n`
      : args.includes("--abbrev-ref")
        ? "abc123\nmain\n"
        : args.includes("--numstat")
          ? `${args.includes("--raw") ? ":100644 100644 1a2b3c4 0000000 M\0src/a.js\0" : ""}2\t1\tsrc/a.js\0`
          : args.includes("--no-color")
            ? `diff --git a/src/a.js b/src/a.js\n${HUNK.join("\n")}\n`
            : "";
  const terminals = ["api", "web"].map((name) => ({
    address: name,
    agent: "claude-code",
    cwd: `C:/repos/${name}`,
    name,
    labels: {},
  }));
  const panel = await panelOnRepo([], {
    shared,
    terminals,
    exec: async (_cmd, args, { cwd } = {}) => ({ code: 0, stdout: at(args, cwd), stderr: "" }),
  });
  const live = {
    ...cx,
    sleep: async () => {},
    spawn: (task) => {
      const run = { is_done: () => Boolean(run.over) };
      Promise.resolve(task(live)).finally(() => {
        run.over = true;
      });
      return run;
    },
  };
  const settle = async () => {
    for (let i = 0; i < 60; i++) await new Promise((resolve) => setImmediate(resolve));
  };
  const goTo = async (name, folder = "") => {
    host.state.focused = { terminal: name, cwd: `C:/repos/${name}${folder}` };
    panel.location = () => ({ cwd: `C:/repos/${name}${folder}`, on: null, target: name });
    panel.refresh(live);
    await settle();
  };
  await goTo("api");
  assert.equal(panel.root, "C:/repos/api", panel.error);
  return { panel, goTo, settle, live };
}

// That panel with two files changed, whose folder is watched. `git` has what each says now, and every diff it was asked for.
async function watchedPanel() {
  const { panel, live, settle } = await followingPanel(),
    git = { words: "one", diffs: [], during: () => {} },
    { exec } = host.state;
  host.state.exec = async (cmd, args, options) => {
    const said = (stdout) => ({ code: 0, stdout, stderr: "" });
    if (args.includes("--porcelain=v1")) {
      git.during();
      return said(" M src/a.js\0 M src/b.js\0");
    }
    if (args.includes("--raw")) {
      git.diffs.push("all");
      const raw = (path) => `:100644 100644 1a2b3c4 0000000 M\0${path}\0`;
      return said(`${raw("src/a.js")}${raw("src/b.js")}1\t0\tsrc/a.js\0${"1\t0\tsrc/b.js\0"}`);
    }
    if (args.includes("--no-color")) {
      const path = args.at(-1);
      git.diffs.push(path);
      if (git.fails) return git.fails();
      return said(`diff --git a/${path} b/${path}\n@@ -0,0 +1,1 @@\n+${path} ${git.words}\n`);
    }
    return exec(cmd, args, options);
  };
  host.state.readTextFile = async (path) => `${/src.*/.exec(path)[0]} ${git.words}\n`;
  const look = async ({ changed = false } = {}) => {
    // So it's later than the look before it.
    while (Date.now() <= (panel.context.lastStatus ?? 0)) await new Promise((resolve) => setImmediate(resolve));
    Object.assign(panel.context, {
      dirtyAt: changed ? Date.now() : 0,
      watch: panel.context.watch ?? { root: panel.root },
    });
    git.diffs = [];
    panel.refresh(live);
    await settle();
  };
  const pick = async (path) => {
    git.diffs = [];
    panel.pick(path, live);
    await settle();
  };
  const shown = () => panel.rows.at(-1).text;
  await look({ changed: true });
  return { panel, git, look, pick, shown };
}

test("a look by the timer alone leaves the files as they are, and a save that lands as it starts still shows", async () => {
  const { panel, git, look, shown } = await watchedPanel();
  assert.equal(shown(), "src/a.js one");
  await look();
  assert.deepEqual(git.diffs, [], "nothing changed, so there's nothing to read");

  // Git's list says the same, since the file had changed before.
  git.words = "two";
  git.during = () => {
    panel.context.dirtyAt = 1;
  };
  await look();
  assert.equal(shown(), "src/a.js two");

  assert.ok(panel.context.dirtyAt, "and the branch was asked for before it landed, so there's another look");

  git.words = "three";
  git.during = () => {};
  panel.context.seen.at -= 61_000;
  await look();
  assert.equal(shown(), "src/a.js three", "and in case the watch missed one, it's read in full once a minute");
});

test("a diff that couldn't be read once is read again at the timer's next look", async () => {
  const { panel, git, look, pick, shown } = await watchedPanel();
  const failures = [
    async () => ({ code: 128, stdout: "", stderr: "fatal" }),
    () => Promise.reject(new Error("timed out")),
  ];
  for (const [i, fails] of failures.entries()) {
    const path = ["src/b.js", "src/a.js"][i];
    if (i) await look({ changed: true }); // So the diff kept from before is gone.
    git.fails = fails;
    await pick(path);
    assert.match(text(panel.render(cx)), /Couldn't show these changes/);
    git.fails = null;
    await look();
    assert.equal(shown(), `${path} one`);
  }
});

test("going back to a file doesn't ask git again, until something changes or when nothing watches the folder", async () => {
  const { panel, git, look, pick, shown } = await watchedPanel();
  await pick("src/b.js");
  await pick("src/a.js");
  assert.deepEqual([shown(), git.diffs], ["src/a.js one", []]);

  git.words = "two";
  panel.context.dirtyAt = 1;
  await pick("src/b.js");
  assert.equal(shown(), "src/b.js two", "changed, though the list hasn't been read again yet");
  await look({ changed: true });
  await pick("src/a.js");
  assert.equal(shown(), "src/a.js two");

  git.words = "three";
  panel.context.watch = null;
  await pick("src/b.js");
  assert.equal(shown(), "src/b.js three");
});

test("a comment being written is there again after a look at another checkout, and never shows in that one", async () => {
  const { panel, goTo } = await followingPanel();
  panel.sel = { path: "src/a.js", a: 1, b: 1 };
  typed(panel, "half a thought");

  await goTo("web");
  assert.deepEqual([panel.root, panel.draft], ["C:/repos/web", ""]);
  typed(panel, "another for web");
  await goTo("api");
  assert.deepEqual([panel.draft, panel.comment.value()], ["half a thought", "half a thought"]);
  await goTo("web");
  assert.equal(panel.draft, "another for web");
});

test("a comment being written stays through a cd inside the same checkout, and picking a session there", async () => {
  const { panel, goTo, live, settle } = await followingPanel();
  typed(panel, "half a thought");
  await goTo("api", "/src");
  assert.equal(panel.draft, "half a thought");

  panel.pin("api", live);
  await settle();
  assert.equal(panel.draft, "half a thought");
});

test("a comment added after its draft came back leaves nothing to come back again", async () => {
  const { panel, goTo } = await followingPanel();
  typed(panel, "half a thought");
  await goTo("web");
  await goTo("api");
  panel.sel = { path: "src/a.js", a: 1, b: 1 };
  panel.addComment(cx);
  await goTo("web");
  await goTo("api");
  assert.deepEqual([texts(panel), panel.draft], [["half a thought"], ""]);
});

// Clicked away from, which keeps what's typed, and then started again: after an install, or its tab closed and opened.
const reopened = async (panel) => {
  panel.comment.listeners.blur({}, cx);
  return followingPanel(host.state.shared);
};
const typed = (panel, words) => {
  panel.comment.set_value(words);
  panel.comment.listeners.change({}, cx);
};

test("a half-written comment you clicked away from is back in its box, on its lines, when Changes starts again", async () => {
  const { panel } = await followingPanel();
  panel.sel = { path: "src/a.js", a: 3, b: 4 };
  typed(panel, "half a thought");
  const { panel: next } = await reopened(panel);
  assert.deepEqual([next.draft, next.comment.value()], ["half a thought", "half a thought"]);
  assert.deepEqual(
    next.selectedRows().map((row) => row.text),
    ["const b = 3;", "const c = b * 2;"],
  );
  assert.ok(find(next.render(cx), "comment-box"));

  next.addComment(cx);
  const { panel: last } = await reopened(next);
  assert.deepEqual(
    [texts(last), last.draft, last.sel],
    [["half a thought"], "", null],
    "added, it's a comment and no draft",
  );
});

test("a half-written comment on lines that are gone waits in the next box, and never lands on another line", async () => {
  const { panel } = await followingPanel();
  panel.sel = { path: "src/a.js", a: 3, b: 3 };
  typed(panel, "half a thought");
  panel.keepDraft();
  const [key] = Object.keys(host.state.shared).filter((name) => name.endsWith("#drafts")),
    [draft] = host.state.shared[key];
  host.state.shared[key] = [{ ...draft, on: { ...draft.on, quote: ["+ const gone = true;"] } }];
  const { panel: next } = await reopened(panel);
  assert.deepEqual([next.draft, next.sel], ["half a thought", null]);
});

test("half-written comments set aside in other checkouts outlast a restart too, and one thrown away doesn't", async () => {
  const { panel, goTo } = await followingPanel();
  panel.sel = { path: "src/a.js", a: 1, b: 1 };
  typed(panel, "for api");
  await goTo("web");
  panel.sel = { path: "src/a.js", a: 1, b: 1 };
  typed(panel, "for web");
  const { panel: next, goTo: go } = await reopened(panel);
  assert.equal(next.draft, "for api");
  await go("web");
  assert.equal(next.draft, "for web");
  next.cancelBox(cx);
  await go("api");
  await go("web");
  assert.equal(next.draft, "");
});

test("an edit you clicked away from goes on when Changes starts again, and Cancel still brings the old words back", async () => {
  const { panel } = await followingPanel();
  panel.sel = { path: "src/a.js", a: 1, b: 1 };
  panel.setDraft("first");
  panel.addComment(cx);
  panel.sel = { path: "src/a.js", a: 3, b: 3 };
  typed(panel, "a new one");
  panel.editComment(panel.pending()[0].id, cx);
  typed(panel, "first, and why");
  const { panel: next } = await reopened(panel);
  assert.deepEqual([next.draft, texts(next)], ["first, and why", ["first"]]);
  next.cancelBox(cx);
  assert.deepEqual([next.editing, next.draft, texts(next)], [null, "a new one", ["first"]]);
  assert.deepEqual(
    next.selectedRows().map((row) => row.text),
    ["const b = 3;"],
  );
});

test("a draft open in the side panel and in a tab goes from both once it's added in one, and two of them both stay", async () => {
  const { panel } = await followingPanel();
  panel.sel = { path: "src/a.js", a: 1, b: 1 };
  typed(panel, "half a thought");
  const { panel: tab } = await reopened(panel);
  typed(tab, "half a thought, more");
  tab.keepDraft();
  panel.followDraft();
  assert.equal(panel.draft, "half a thought, more");
  tab.addComment(cx);
  panel.followDraft();
  assert.deepEqual([panel.draft, panel.sel, texts(panel)], ["", null, ["half a thought, more"]]);

  typed(panel, "one here");
  panel.keepDraft();
  typed(tab, "one there");
  tab.keepDraft();
  panel.followDraft();
  tab.followDraft();
  assert.deepEqual(
    [panel.draft, tab.draft, tab.drafts().map((d) => d.words)],
    ["one here", "one there", ["one here", "one there"]],
  );
});

test("adding or cancelling a draft in one tab leaves what you went on to type in another", async () => {
  for (const press of ["addComment", "cancelBox"]) {
    const { panel } = await followingPanel();
    panel.sel = { path: "src/a.js", a: 1, b: 1 };
    typed(panel, "half a thought");
    const { panel: tab } = await reopened(panel);
    typed(tab, "half a thought, and more");
    tab.keepDraft();
    panel[press](cx); // Before its next look at what the other kept.
    tab.followDraft();
    assert.equal(tab.comment.value(), "half a thought, and more", press);
    assert.deepEqual(
      tab.drafts().map(({ words }) => words),
      ["half a thought, and more"],
      press,
    );
    assert.deepEqual([panel.draft, texts(panel)], ["", press === "addComment" ? ["half a thought"] : []], press);
  }
});

test("an edit's words wait with the new comment's when its comment went meanwhile", async () => {
  const { panel } = await followingPanel();
  panel.sel = { path: "src/a.js", a: 1, b: 1 };
  panel.setDraft("first");
  panel.addComment(cx);
  typed(panel, "a new one");
  panel.editComment(panel.pending()[0].id, cx);
  typed(panel, "first, and why");
  panel.keepDraft();
  panel.setPending([]);
  const { panel: next } = await followingPanel(host.state.shared);
  let draws = 0;
  assert.equal(next.draft, "a new one\n\nfirst, and why");
  for (let i = 0; i < 3; i++) if (next.followDraft()) draws += 1;
  assert.equal(draws, 0, "it's settled");
});

test("a draft on a file other than the one that opens, added or thrown away here, leaves the diff be", async () => {
  const { panel } = await followingPanel();
  panel.sel = { path: "src/a.js", a: 1, b: 1 };
  typed(panel, "half a thought");
  panel.keepDraft();
  const [key] = Object.keys(host.state.shared).filter((name) => name.endsWith("#drafts")),
    [draft] = host.state.shared[key];
  host.state.shared[key] = [{ ...draft, on: { ...draft.on, path: "src/other.js" } }];
  const made = await reopened(panel),
    { panel: next } = made;
  assert.deepEqual([next.draft, next.sel], ["half a thought", null]);
  next.sel = { path: "src/a.js", a: 1, b: 1 };
  next.cancelBox(cx);
  await agentSaves(made, MORE);
  assert.equal(next.rows.length, MORE.length, "the new diff is on screen");
});

// An edit both the side panel and a tab have open, with words typed in the first and not saved.
async function editedInTwo() {
  const one = await followingPanel(),
    { panel } = one;
  panel.sel = { path: "src/a.js", a: 1, b: 1 };
  panel.setDraft("first");
  panel.addComment(cx);
  panel.editComment(panel.pending()[0].id, cx);
  typed(panel, "first, and why");
  panel.keepDraft();
  const { panel: tab } = await reopened(panel);
  tab.render(cx);
  assert.deepEqual([tab.draft, tab.editing], ["first, and why", panel.editing]);
  return { ...one, tab };
}

test("Send with an edit open settles its draft, so nothing puts the field's words back again and again", async () => {
  const { panel, tab, live, settle } = await editedInTwo();
  let took = 0;
  for (const each of [panel, tab]) {
    const take = each.takeDraft;
    each.takeDraft = function (...args) {
      took += 1;
      return take.apply(this, args);
    };
  }
  host.state.hc = async () => ({ code: 1, stdout: "", stderr: "no" });
  panel.target = () => ({ address: "api", label: "api" });
  panel.send(live);
  await settle();
  for (let i = 0; i < 5; i++) {
    panel.followDraft();
    tab.followDraft();
  }
  assert.deepEqual(
    [took, tab.editing, tab.draft, panel.drafts(), texts(panel)],
    [1, null, "", [], ["first, and why"]],
    "the tab's box closes, once",
  );
});

test("a copy behind on what's typed never writes over it as it leaves, or brings back what was added", async () => {
  const { panel, goTo } = await followingPanel();
  panel.sel = { path: "src/a.js", a: 1, b: 1 };
  typed(panel, "half");
  const { panel: tab } = await reopened(panel);
  typed(tab, "half a thought, last words");
  tab.keepDraft();
  panel.keepTyped();
  assert.deepEqual(
    tab.drafts().map((d) => d.words),
    ["half a thought, last words"],
  );
  await goTo("web");
  await goTo("api");
  tab.addComment(cx);
  panel.keepTyped();
  assert.deepEqual([texts(tab), tab.drafts()], [["half a thought, last words"], []]);
});

test("lines just picked keep their box when a draft from elsewhere is waiting", async () => {
  const made = await followingPanel(),
    { panel } = made;
  panel.sel = { path: "src/a.js", a: 3, b: 3 };
  panel.setDraftOf("other", { id: "other", words: "from a closed tab", on: null, edit: null });
  await agentSaves(made, MORE);
  assert.deepEqual([panel.selectedRows().map((row) => row.text), panel.draft], [["const b = 3;"], ""]);
  panel.sel = null;
  panel.restoreTyped();
  assert.equal(panel.draft, "from a closed tab");
});

test("a draft is kept on the lines its box was moved to", async () => {
  const { panel } = await followingPanel();
  panel.sel = { path: "src/a.js", a: 1, b: 1 };
  typed(panel, "half a thought");
  panel.keepDraft();
  panel.sel = { path: "src/a.js", a: 3, b: 3 };
  panel.followDraft();
  const writes = panel.drafts();
  panel.followDraft();
  assert.equal(panel.drafts(), writes, "written once");
  const { panel: next } = await reopened(panel);
  assert.deepEqual(
    next.selectedRows().map((row) => row.text),
    ["const b = 3;"],
  );
});

test("words typed in an edit wait for the next box when another copy sent or removed its comment, and an unchanged one's don't", async () => {
  const { panel, tab } = await editedInTwo();
  const other = tab.pending();
  tab.setPending([]);
  panel.render(cx);
  assert.deepEqual([panel.editing, panel.draft], [null, "first, and why"]);

  panel.sel = { path: "src/a.js", a: 1, b: 1 };
  panel.cancelBox(cx);
  panel.setPending(other);
  panel.editComment(other[0].id, cx);
  panel.setPending([]);
  panel.render(cx);
  assert.deepEqual([panel.editing, panel.draft], [null, ""]);
});

test("going from one edit to another settles the first, so removing its comment leaves the second be", async () => {
  const { panel } = await followingPanel();
  for (const words of ["one", "two"]) {
    panel.sel = { path: "src/a.js", a: 1, b: 1 };
    panel.setDraft(words);
    panel.addComment(cx);
  }
  const [one, two] = panel.pending();
  panel.editComment(one.id, cx);
  typed(panel, "one, reworded");
  panel.keepDraft();
  panel.editComment(two.id, cx);
  panel.followDraft();
  panel.removeComment(one.id, "list", cx);
  panel.followDraft();
  panel.render(cx);
  assert.deepEqual([panel.editing, panel.draft, panel.drafts()], [two.id, "two", []]);
});

test("only the copy a draft is typed in writes it: a save, or the other copy leaving, changes nothing it says", async () => {
  const one = await followingPanel(),
    { panel } = one;
  panel.sel = { path: "src/a.js", a: 1, b: 1 };
  typed(panel, "half a thought");
  panel.keepDraft();
  const made = await reopened(panel),
    { panel: tab } = made;
  typed(tab, "half a thought, more");
  tab.sel = { path: "src/a.js", a: 4, b: 4 };
  tab.keepDraft();
  panel.followDraft();
  assert.deepEqual(
    panel.selectedRows().map((row) => row.text),
    ["const c = b * 2;"],
    "the box follows to the lines too",
  );
  await agentSaves(one, MORE);
  panel.followDraft();
  assert.deepEqual(tab.drafts()[0].on.quote, ["+ const c = b * 2;"]);
  assert.deepEqual(tab.drafts()[0].on.marks, ["+3"], "as the tab last wrote it");

  const two = await editedInTwo();
  typed(two.panel, "first, hal");
  two.panel.keepDraft();
  two.tab.followDraft();
  two.tab.keepTyped();
  two.panel.followDraft();
  assert.deepEqual(
    [texts(two.panel), two.panel.draft, Boolean(two.panel.editing)],
    [["first"], "first, hal", true],
    "still being typed, so Cancel can bring the old words back",
  );
});

test("an edit saved in one copy closes in the other, with a new comment set aside or not", async () => {
  const { panel } = await followingPanel();
  panel.sel = { path: "src/a.js", a: 1, b: 1 };
  panel.setDraft("first");
  panel.addComment(cx);
  panel.sel = { path: "src/a.js", a: 3, b: 3 };
  typed(panel, "aside");
  panel.editComment(panel.pending()[0].id, cx);
  typed(panel, "first, and why");
  panel.keepDraft();
  const { panel: tab } = await reopened(panel);
  assert.equal(tab.draft, "first, and why");
  panel.saveEdit(cx);
  tab.followDraft();
  tab.render(cx);
  assert.deepEqual([tab.editing, tab.draft, texts(tab)], [null, "aside", ["first, and why"]]);
});

test("an edit open with nothing changed goes by what another copy makes of its comment", async () => {
  const { panel, goTo } = await followingPanel();
  panel.sel = { path: "src/a.js", a: 1, b: 1 };
  panel.setDraft("first");
  panel.addComment(cx);
  const [c] = panel.pending();
  panel.editComment(c.id, cx);
  panel.setPending([{ ...c, text: "second" }]);
  await goTo("web");
  await goTo("api");
  assert.deepEqual(texts(panel), ["second"]);
  panel.editComment(c.id, cx);
  panel.setPending([{ ...c, text: "third" }]);
  panel.render(cx);
  assert.equal(panel.draft, "third");
  panel.setPending([]);
  panel.render(cx);
  assert.deepEqual([panel.editing, panel.draft], [null, ""]);
});

test("a copy that moved on to another edit keeps it when the first one's comment goes", async () => {
  const { panel, tab } = await editedInTwo(),
    [first] = tab.pending(),
    other = { ...first, id: "other", text: "two" };
  tab.setPending([...tab.pending(), other]);
  tab.editComment("other", cx);
  typed(tab, "two, reworded");
  tab.keepDraft();
  tab.setPending([other]);
  panel.render(cx);
  panel.keepDraft();
  tab.followDraft();
  assert.deepEqual([tab.editing, tab.draft], ["other", "two, reworded"]);
});

test("a draft that came back stays on its line through a save and another start, with nobody typing", async () => {
  const { panel } = await followingPanel();
  panel.sel = { path: "src/a.js", a: 3, b: 3 };
  typed(panel, "half a thought");
  const made = await reopened(panel),
    other = await followingPanel(host.state.shared),
    writes = [];
  for (const { panel: each } of [made, other]) {
    const { setDraftOf } = each;
    each.setDraftOf = function (...args) {
      writes.push(args[1]);
      return setDraftOf.apply(this, args);
    };
  }
  await agentSaves(made, MORE);
  await agentSaves(other, MORE);
  for (let i = 0; i < 4; i++) {
    made.panel.followDraft();
    other.panel.followDraft();
  }
  assert.deepEqual([writes.length, made.panel.drafts()[0].on.marks], [1, ["+4"]], "written once between the two");
  assert.deepEqual(
    [made, other].map(({ panel: each }) => each.selectedRows().map((row) => row.text)),
    [["const b = 3;"], ["const b = 3;"]],
  );
});

test("a draft whose line isn't in the diff yet opens its box once it is", async () => {
  const made = await followingPanel(),
    { panel } = made;
  panel.setDraftOf("other", {
    id: "other",
    words: "why four?",
    on: { path: "src/a.js", marks: ["+7"], quote: ["+ const c = b * 4;"], side: null, up: false },
    edit: null,
  });
  panel.restoreTyped();
  assert.equal(panel.sel, null);
  await agentSaves(made, MORE.with(6, "+const c = b * 4;"));
  assert.deepEqual(
    panel.selectedRows().map((row) => row.text),
    ["const c = b * 4;"],
  );
});

test("an edit that was sent before the panel drew again doesn't come back as a draft", async () => {
  const { panel, live, settle } = await followingPanel();
  panel.sel = { path: "src/a.js", a: 1, b: 1 };
  panel.setDraft("first");
  panel.addComment(cx);
  panel.editComment(panel.pending()[0].id, cx);
  typed(panel, "first, and why");
  host.state.hc = async () => ({ code: 0, stdout: "", stderr: "" });
  panel.target = () => ({ address: "api", label: "api" });
  panel.send(live);
  await settle();
  panel.render(cx);
  assert.deepEqual([texts(panel), panel.editing, panel.draft], [[], null, ""]);
});

test("a comment removed with its edit open is gone from the other copy too", async () => {
  const { panel, tab } = await editedInTwo();
  panel.removeComment(panel.editing, "card", cx);
  tab.render(cx);
  assert.deepEqual([tab.editing, tab.draft, tab.drafts()], [null, "", []]);
});

test("Escape in a box whose lines went keeps the words for the next one", async () => {
  const { panel } = await followingPanel();
  typed(panel, "half a thought");
  panel.cancelBox(cx);
  assert.equal(panel.draft, "half a thought");
});

test("an open edit is saved when focus moves to another checkout, with the comment it set aside", async () => {
  const { panel, goTo } = await followingPanel();
  panel.sel = { path: "src/a.js", a: 1, b: 1 };
  typed(panel, "first");
  panel.addComment(cx);
  typed(panel, "half a thought");
  panel.editComment(panel.pending()[0].id, cx);
  typed(panel, "first, and why");

  await goTo("web");
  await goTo("api");
  assert.deepEqual([texts(panel), panel.draft, panel.editing], [["first, and why"], "half a thought", null]);
});

test("a comment changed while Send is out stays, since only its old words went", async () => {
  const { panel, live, settle } = await followingPanel();
  for (const words of ["one", "two", "three"]) {
    panel.sel = { path: "src/a.js", a: 1, b: 1 };
    panel.setDraft(words);
    panel.addComment(cx);
  }
  const [one, two] = panel.pending();
  let answer;
  host.state.hc = () =>
    new Promise((resolve) => {
      answer = resolve;
    });
  panel.target = () => ({ address: "api", label: "api" });
  panel.send(live);
  panel.editComment(one.id, cx);
  panel.setDraft("one, reworded");
  panel.saveEdit(cx);
  panel.editComment(two.id, cx);
  panel.setDraft("two, still typing");

  await settle();
  answer({ code: 0, stdout: "", stderr: "" });
  await settle();
  assert.deepEqual(texts(panel), ["one, reworded", "two"]);
  panel.render(cx);
  assert.deepEqual([panel.editing, panel.draft], [two.id, "two, still typing"], "the open edit is still open");
});

test("what came of a send is said only in the checkout it was sent from, and one that failed says so wherever you are", async () => {
  const { panel, goTo, live, settle } = await followingPanel(),
    said = [];
  let answer;
  const send = () => {
    panel.sel = { path: "src/a.js", a: 1, b: 1 };
    panel.setDraft("one");
    panel.addComment(cx);
    panel.target = () => ({ address: "api", label: "api" });
    panel.send(live);
  };
  host.state.hc = () =>
    new Promise((resolve) => {
      answer = resolve;
    });
  host.state.notify = (note) => said.push(note);

  send();
  await settle();
  answer({ code: 0, stdout: "", stderr: "" });
  await settle();
  assert.equal(panel.sent, "Sent 1 comment to API");
  await goTo("web");
  assert.equal(panel.sent, null, "gone with the session it was for");

  await goTo("api");
  send();
  await goTo("web");
  answer({ code: 0, stdout: "", stderr: "" });
  await settle();
  assert.deepEqual([panel.sent, said], [null, []]);

  await goTo("api");
  send();
  await goTo("web");
  answer({ code: 1, stdout: "", stderr: "offline" });
  await settle();
  assert.deepEqual([panel.sendError, said.map((note) => note.title)], [null, ["Couldn't send to API"]]);
});

test("a panel closed while its comments go out doesn't let the next one send them again, until that send can't be out any more", async (t) => {
  const { panel, live } = await followingPanel(),
    sent = [],
    to = () => ({ address: "api", label: "api" });
  panel.sel = { path: "src/a.js", a: 1, b: 1 };
  panel.setDraft("one");
  panel.addComment(cx);
  panel.target = to;
  host.state.hc = (args) => {
    sent.push(args[2]);
    return new Promise(() => {});
  };
  panel.send(live);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(sent.length, 1);

  const { panel: next, live: own } = await reopened(panel);
  next.target = to;
  host.state.hc = async (args) => {
    sent.push(args[2]);
    return { code: 0, stdout: "", stderr: "" };
  };
  assert.equal(find(next.render(cx), "comments-send"), null, "it looks sent here too");
  next.loading = false;
  next.send(own);
  assert.equal(sent.length, 1);

  t.mock.timers.enable({ apis: ["Date"], now: Date.now() + 30_000 });
  panel.renewSends();
  t.mock.timers.tick(45_000);
  assert.equal(next.sending, true, "one still waited on says so again");
  t.mock.timers.tick(20_000);
  next.send(own);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(sent.length, 2);
  t.mock.timers.reset();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(next.sending, false, "and this one is over");
});

test("comments look sent at once, the next ones go right behind them, and ones that don't arrive are back with why", async (t) => {
  const { panel, live, settle } = await followingPanel(),
    sent = [],
    answers = [],
    foot = (id) => find(panel.render(cx), id);
  const write = (words) => {
      panel.sel = { path: "src/a.js", a: 1, b: 1 };
      panel.setDraft(words);
      panel.addComment(cx);
    },
    shows = () => panel.shownComments().map((c) => c.text);
  host.state.hc = (args) => {
    sent.push(args[2]);
    return new Promise((resolve) => answers.push(resolve));
  };
  panel.target = () => ({ address: "api", label: "api" });
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });

  write("one");
  panel.send(live);
  await settle();
  assert.deepEqual(
    [shows(), texts(panel), panel.sent, foot("comments-send")],
    [[], ["one"], "Sent 1 comment to API", null],
    "it's kept until it has arrived",
  );
  t.mock.timers.tick(3900);
  assert.equal(foot("comments-late"), null);
  t.mock.timers.tick(100);
  assert.equal(text(foot("comments-late")), "Still on its way to API", "being slow says nothing of a draft");
  host.state.shared["tc.send.drafts"] = { api: Date.now() };
  assert.equal(text(foot("comments-late")), "1 comment waits for what you typed in APISend both now");

  write("two");
  assert.equal(foot("comments-send").handlers.on_click !== undefined, true);
  panel.send(live);
  await settle();
  assert.deepEqual(
    [shows(), sent.length, panel.sent],
    [[], 1, "Sent 1 comment to API"],
    "without the one already on its way",
  );
  answers[0]({ code: 0, stdout: "", stderr: "" });
  await settle();
  assert.deepEqual([sent.length, texts(panel), shows(), foot("comments-late")], [2, ["two"], [], null]);
  answers[1]({ code: 9, stdout: "", stderr: '{"error":{"kind":"blocked"}}' });
  await settle();
  assert.deepEqual([shows(), panel.sent], [["two"], null]);
  assert.match(panel.sendError, /^Couldn't send to API: it's waiting on a prompt.*Your comments are still here\.$/);

  // One that waits its turn is for the chat that was there at its press.
  panel.send(live);
  await settle();
  write("three");
  panel.send(live);
  await settle();
  host.state.chats = () => ({ pid: 11, id: "billing" });
  answers[2]({ code: 0, stdout: "", stderr: "" });
  await settle();
  assert.deepEqual([sent.length, shows()], [3, ["three"]]);
  assert.match(
    panel.sendError,
    /^Couldn't send to API: the chat it was for isn't in that terminal any more\. Your comments are still here\.$/,
  );
});

test("Send both now goes to the session with the first comment that waits, not the one picked since", async (t) => {
  const { panel, live, settle } = await followingPanel(),
    pressed = [],
    foot = (id) => find(panel.render(cx), id);
  host.state.hc = () => new Promise(() => {});
  host.refuse = (command, args) => {
    if (command === "terminal.send_key") pressed.push(args.terminal);
    return false;
  };
  t.after(() => (host.refuse = null));
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  for (const name of ["api", "web"]) {
    panel.sel = { path: "src/a.js", a: 1, b: 1 };
    panel.setDraft(name);
    panel.addComment(cx);
    panel.target = () => ({ address: name, label: name });
    panel.send(live);
    await settle();
    t.mock.timers.tick(5000);
  }
  host.state.shared["tc.send.drafts"] = { api: Date.now() };
  host.state.boxes = () => "draft";
  assert.match(text(foot("comments-late")), /^1 comment waits for what you typed in API/);
  foot("comments-both").handlers.on_click({}, { ...live, stop_propagation() {} });
  await settle();
  assert.deepEqual([...new Set(pressed)], ["api"]);
});

test("comments whose sender closed mid-send come back saying they may have arrived", async (t) => {
  const { panel } = await followingPanel();
  panel.sel = { path: "src/a.js", a: 1, b: 1 };
  panel.setDraft("one");
  panel.addComment(cx);
  panel.setPending(
    panel
      .pending()
      .map((c) => ({ ...c, goes: { text: c.text, at: Date.now(), to: { label: "api", address: "api" } } })),
  );
  panel.noteSend(panel.commentsKey(), Date.now());
  assert.deepEqual(
    [panel.bringBack(), panel.bringBack(), panel.shownComments()],
    [false, false, []],
    "not while it's still going",
  );
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() + 61_000 });
  assert.deepEqual([panel.bringBack(), panel.bringBack()], [false, true], "and it has to be quiet twice");
  assert.equal(
    panel.sendError,
    "API may have this already: Changes closed while it was sending. Look there before you send again.",
  );
  assert.equal(panel.pending()[0].goes, undefined);
});

test("comments that don't arrive notify when the copy that sent them is behind another tab", async () => {
  const { panel } = await followingPanel(),
    said = [],
    waits = [];
  host.state.notify = (note) => said.push(note.title);
  const live = {
      ...cx,
      sleep: () => new Promise((resolve) => waits.push(resolve)),
      spawn: (task) => {
        task(live);
      },
    },
    turn = () => new Promise((resolve) => setImmediate(resolve));
  host.state.hc = async () => ({ code: 1, stdout: "", stderr: "down" });
  panel.target = () => ({ address: "api", label: "api" });
  for (const seen of [true, false]) {
    panel.sel = { path: "src/a.js", a: 1, b: 1 };
    panel.setDraft(`seen ${seen}`);
    panel.addComment(cx);
    panel.send(live);
    await turn();
    await turn();
    if (seen) panel.render(cx);
    for (const wake of waits.splice(0)) wake();
    await turn();
    assert.deepEqual(said, seen ? [] : ["Couldn't send to API"]);
  }
});

test("the Changes tab says it's still sending rather than close over it", async () => {
  const { panel } = await followingPanel(),
    said = [],
    ran = [];
  host.state.notify = (note) => said.push(note.title);
  globalThis[Symbol.for("tc-changes.tabToggle")].at = 0;
  panel.reviewTab = () => ({ id: "tab" });
  panel.noteSend(panel.commentsKey("C:/repos/web"), Date.now()); // Another checkout's, in the tab, while this copy shows this one.
  panel.toggleTab();
  assert.deepEqual([said, host.ran.filter(([name]) => name === "tab.close")], [["Changes is still sending"], ran]);
});

test("a comment that went while you were editing it goes once you cancel, and stays once you reword it", async () => {
  for (const [end, left] of [
    ["cancelBox", []],
    ["saveEdit", ["one, hmm"]],
  ]) {
    const { panel, live, settle } = await followingPanel();
    let answer;
    panel.sel = { path: "src/a.js", a: 1, b: 1 };
    panel.setDraft("one");
    panel.addComment(cx);
    host.state.hc = () =>
      new Promise((resolve) => {
        answer = resolve;
      });
    panel.target = () => ({ address: "api", label: "api" });
    panel.send(live);
    panel.editComment(panel.pending()[0].id, cx);
    panel.setDraft("one, hmm");
    await settle();
    answer({ code: 0, stdout: "", stderr: "" });
    await settle();
    panel[end](cx);
    assert.deepEqual(texts(panel), left, end);
  }
});

test("a comment that went while you were editing it doesn't go twice when its old words are back, and no other edit ends it", async () => {
  const { panel, live, settle } = await followingPanel(),
    sent = [];
  let answer;
  for (const words of ["one", "two"]) {
    panel.sel = { path: "src/a.js", a: 1, b: 1 };
    panel.setDraft(words);
    panel.addComment(cx);
  }
  const [one, two] = panel.pending();
  host.state.hc = (args) => {
    sent.push(args[2]);
    return new Promise((resolve) => {
      answer = resolve;
    });
  };
  panel.target = () => ({ address: "api", label: "api" });
  panel.send(live);
  panel.editComment(one.id, cx);
  panel.setDraft("one, hmm");
  await settle();
  answer({ code: 0, stdout: "", stderr: "" });
  await settle();
  // Another panel on the same comments ends an edit of its own.
  panel.setPending([...panel.pending(), { ...two, id: "other" }]);
  panel.editing = "other";
  panel.setDraft("two");
  panel.endEdit();
  assert.deepEqual(texts(panel), ["one", "two"]);
  panel.setPending(panel.pending().filter((c) => c.id !== "other"));

  panel.editing = one.id;
  panel.setDraft("one");
  panel.send(live);
  assert.equal(sent.length, 1);
  assert.deepEqual(texts(panel), []);
});

test("a comment set aside for an edit lets go of its lines once a changed diff renumbers them", async () => {
  const panel = await commentPanel(HUNK);
  panel.sel = { path: "src/a.js", a: 1, b: 1 };
  panel.draft = "first";
  panel.addComment(cx);
  panel.sel = { path: "src/a.js", a: 4, b: 4 };
  panel.draft = "half a thought";
  panel.render(cx);
  pressEdit(panel, 1);

  panel.setLines(["@@ -1,2 +1,3 @@", "+// new", ...HUNK.slice(1)]);
  panel.cancelBox(cx);

  assert.equal(panel.sel, null, "the old row numbers point at other lines");
  assert.equal(panel.draft, "half a thought", "the words are kept");
});

// The open file as the agent leaves it: `change` turns the diff git gave into the one it gives now, and the panel reads it.
async function agentSaves({ panel, live, settle }, change) {
  const { exec } = host.state;
  host.state.exec = async (cmd, args, more) => {
    const said = await exec(cmd, args, more);
    return args.includes("--no-color")
      ? { ...said, stdout: `diff --git a/src/a.js b/src/a.js\n${change.join("\n")}\n` }
      : said;
  };
  panel.loading = false; // A draw since can have begun a read, which `cx` never ends.
  panel.refresh(live, true);
  await settle();
}
const MORE = ["@@ -1,4 +1,7 @@", " const a = 1;", "+// new", "+// and this", ...HUNK.slice(2)];

test("the comment box stays open on its lines, with its words, when the agent saves the file", async () => {
  const made = await followingPanel(),
    { panel } = made,
    picked = () => panel.selectedRows().map((row) => row.text);
  panel.sel = { path: "src/a.js", a: 3, b: 4 };
  panel.setDraft("half a thought");
  await agentSaves(made, MORE);
  assert.equal(panel.rows.length, MORE.length, "the new diff is on screen");
  assert.deepEqual([picked(), panel.draft], [["const b = 3;", "const c = b * 2;"], "half a thought"]);
  assert.ok(find(panel.render(cx), "comment-box"));
  assert.equal(panel.inline.box, 6, "under the same line, two rows down");

  await agentSaves(made, MORE.with(6, "+const c = b * 3;"));
  assert.deepEqual(
    [picked(), panel.draft],
    [["const b = 3;", "const c = b * 3;"], "half a thought"],
    "a line rewritten under it keeps its place",
  );
});

test("showing hidden lines over a comment being written keeps its box open on its line", async () => {
  const made = await followingPanel(),
    { panel } = made,
    lines = Array.from({ length: 40 }, (_, i) => `line(${i + 1});`);
  host.state.readTextFile = async () => `${lines.join("\n")}\n`;
  await agentSaves(made, ["@@ -30,2 +30,3 @@", " line(30);", "+line(31);", " line(32);"]);
  panel.sel = {
    path: "src/a.js",
    a: panel.rows.findIndex((row) => row.kind === "+"),
    b: panel.rows.findIndex((row) => row.kind === "+"),
  };
  panel.setDraft("why?");
  const { gap } = panel.rows.find((row) => row.gap);
  panel.toggleGap(gap);
  assert.ok(panel.rows.length > 30, "they show");
  assert.deepEqual(
    panel.selectedRows().map((row) => row.text),
    ["line(31);"],
  );

  panel.sel = { path: "src/a.js", a: 5, b: 5 };
  panel.toggleGap(panel.rows.find((row) => row.gap?.open).gap);
  assert.equal(panel.sel, null, "one on lines hidden again goes with them");
});

test("a comment being edited stays in its box when the agent rewrites the line it's on", async () => {
  const made = await followingPanel(),
    { panel } = made;
  panel.sel = { path: "src/a.js", a: 3, b: 3 };
  panel.setDraft("why three?");
  panel.addComment(cx);
  panel.render(cx);
  panel.editComment(panel.pending()[0].id, cx);
  panel.setDraft("why three, not four?");
  await agentSaves(made, HUNK.with(3, "+let total = sum(all);"));
  assert.ok(find(panel.render(cx), "comment-box"));
  assert.equal(panel.draft, "why three, not four?");
});

test("a file's diff is asked for by its exact name, brackets and all", async () => {
  const { panel, goTo } = await followingPanel(),
    asked = [],
    { exec } = host.state;
  host.state.exec = (cmd, args, more) => {
    if (args.includes("--no-color")) asked.push(args);
    return exec(cmd, args, more);
  };
  await goTo("web");
  assert.equal(panel.open, "src/a.js");
  assert.ok(
    asked.length &&
      asked.every(
        (args) =>
          args.indexOf("--literal-pathspecs") >= 0 && args.indexOf("--literal-pathspecs") < args.indexOf("diff"),
      ),
    JSON.stringify(asked),
  );
});

test("Edit on another card saves the open edit rather than losing it", async () => {
  const panel = await commentPanel(HUNK);
  for (const [line, note] of [
    [1, "first"],
    [4, "second"],
  ]) {
    panel.sel = { path: "src/a.js", a: line, b: line };
    panel.draft = note;
    panel.addComment(cx);
  }
  panel.render(cx);
  pressEdit(panel, 1);
  panel.draft = "first, reworded";
  panel.render(cx);

  pressEdit(panel, 4);

  assert.deepEqual(
    panel.pending().map((c) => c.text),
    ["first, reworded", "second"],
  );
  assert.equal(panel.comment.value(), "second");
});

test("a comment removed while it's being edited closes the box", async () => {
  const panel = await commentPanel(HUNK);
  panel.sel = { path: "src/a.js", a: 1, b: 1 };
  panel.draft = "why a constant?";
  panel.addComment(cx);
  panel.render(cx);
  pressEdit(panel, 1);

  panel.setPending([]);

  assert.equal(find(panel.render(cx), "comment-box"), null);
  assert.equal(panel.editing, null);
});

test("Enter in the box starts a new line, and only Ctrl or Cmd+Enter adds the comment", async () => {
  const panel = await commentPanel(HUNK);
  panel.sel = { path: "src/a.js", a: 1, b: 1 };
  panel.draft = "first line\n";
  panel.render(cx);

  panel.comment.listeners.submit({ secondary: false, shift: false }, cx);
  assert.equal(panel.pending().length, 0, "the field already put in the new line; nothing is added");

  panel.comment.listeners.submit({ secondary: true, shift: false }, cx);
  assert.deepEqual(
    panel.pending().map((c) => c.text),
    ["first line"],
  );
});

// The plan found for a session with no label, over these files by path. `shell` answers the listing and another machine's shell.
async function planOf(
  plans,
  { on = null, shell = () => ({ code: 0, stdout: "/fake/home/.claude/plans\nold.md\n", stderr: "" }) } = {},
) {
  const { default: Changes } = await loadMod("tc-changes/main.js");
  host.reset({
    readTextFile: async (path) => plans[path] ?? null,
    exec: async (file, args) =>
      file === "git" ? { code: 0, stdout: "tommyxchow/doc-folders\n", stderr: "" } : shell(args),
  });
  const tasks = [],
    live = {
      ...cx,
      spawn: (task) => {
        tasks.push(task(live));
      },
    },
    panel = new Changes();
  Object.assign(panel, {
    planWant: () => ({ key: "k", on, target: "t1", label: null, root: "/code/app" }),
    watchPlan(dir, file) {
      this.planWatch = { dir, file };
    },
  });
  const settle = async () => {
    while (tasks.length) await tasks.shift();
    return [panel.plan.path, panel.plan.guessed];
  };
  panel.loadPlan(live);
  return { panel, live, settle };
}
const OWN = "/fake/home/docs/doc-folders/plan.md",
  OLD = "/fake/home/.claude/plans/old.md",
  OLD_TEXT = "# Old place\n\nIn /code/app.";

test("the Plan button finds a session's plan in the docs folder named for its branch, else in the old plans folder", async () => {
  assert.deepEqual(await (await planOf({ [OWN]: "# New place", [OLD]: OLD_TEXT })).settle(), [OWN, true]);
  assert.deepEqual(await (await planOf({ [OLD]: OLD_TEXT })).settle(), [OLD, true]);
});

test("two folder events for the same save show the new Plan count once", async () => {
  const plans = { [OWN]: "# Plan\n\n- [ ] Build\n- [ ] Check" },
    { panel, live, settle } = await planOf(plans);
  await settle();
  const shown = [];
  live.notify = () => shown.push(panel.plan.progress);
  plans[OWN] = plans[OWN].replace("[ ]", "[x]");
  panel.loadPlan(live, true);
  panel.loadPlan(live, true);
  await settle();
  assert.deepEqual(shown, [{ done: 1, dropped: 0, total: 2 }]);
});

test("a watched plan catches a missed save after a minute, silently until its count changes", async () => {
  const plans = { [OWN]: "# Plan\n\n- [ ] Check" },
    { panel, live, settle } = await planOf(plans);
  await settle();
  let draws = 0;
  live.notify = () => draws++;
  const check = async () => {
    panel.plan.loadedAt -= 60001;
    panel.pollPlan(live);
    await settle();
  };
  const before = panel.plan.progress;
  await check();
  assert.equal(draws, 0);
  plans[OWN] = "# Plan\n\n- [x] Check";
  host.state.window.visible = false;
  await check();
  assert.equal(draws, 0);
  host.state.window.visible = true;
  await check();
  assert.notDeepEqual(panel.plan.progress, before);
  assert.equal(draws, 1);
});

test("a task's plan written while the old guess shows takes its place", async () => {
  const plans = { [OLD]: OLD_TEXT },
    { panel, live, settle } = await planOf(plans);
  await settle();
  panel.plan.loadedAt -= 11000;
  panel.pollPlan(live);
  assert.deepEqual(await settle(), [OLD, true], "nothing there yet");
  plans[OWN] = "# New place";
  panel.pollPlan(live);
  assert.equal((await settle())[0], OLD, "not looked for again so soon");
  panel.plan.lookedAt -= 11000;
  panel.pollPlan(live);
  assert.deepEqual(await settle(), [OWN, true]);
});

test("on another machine the task's plan is read from that machine's home", async () => {
  const shell = (args) =>
    args.at(-1) === "docs/doc-folders/plan.md" && args[1].includes('"$HOME/$1"')
      ? { code: 0, stdout: "/Users/me/docs/doc-folders/plan.md\n# There", stderr: "" }
      : { code: 1, stdout: "", stderr: "" };
  assert.deepEqual(
    await (await planOf({}, { on: "mac", shell })).settle(),
    ["/Users/me/docs/doc-folders/plan.md", true],
    "the whole path, so Files can open it",
  );
});

test("the command that opens the plan reaches the copy that has one", async () => {
  host.reset({ props: { bare: true } });
  const { default: Panel } = await loadMod("tc-changes/main.js");
  const live = {
      ...cx,
      sleep: () => new Promise(() => {}),
      spawn: (task) => {
        task(live);
      },
    },
    ps = [];
  for (const path of [null, "C:/repos/api/docs/plan.md"]) {
    const p = new Panel();
    p.init({ bare: true }, live);
    p.plan = { path };
    ps.push(p);
  }
  globalThis[Symbol.for("tc-changes.planCommand")].at = 0; // The test above took this second's turn.
  host.command("tc-changes.open-plan");
  host.command("tc-changes.open-plan");
  await new Promise((r) => setImmediate(r));
  assert.equal(host.state.shared["tc-files.open"]?.path.split("/").at(-1), "plan.md");
});

test("switching to another branch looks for that branch's plan", async () => {
  const { panel, settle } = await planOf({ [OWN]: "# Plan" });
  await settle();
  delete panel.planWant;
  Object.assign(panel, {
    root: "C:/repos/api",
    options: { compare: "branch" },
    location: () => ({ cwd: "C:/repos/api", on: null, target: null }),
    loading: false,
  });
  panel.context = { key: panel.key() };
  panel.branch = "me/one";
  const one = panel.planWant().key;
  panel.branch = "me/two";
  assert.notEqual(panel.planWant().key, one);
});

test("a refresh learns the branch, which is what the plan is looked for by", async () => {
  const git = (args) =>
    args.includes("--show-toplevel") ? "C:/repos/api\n" : args.includes("--abbrev-ref") ? "abc123\nme/two\n" : "";
  const panel = await panelOnRepo([], {
    spaces: [{ id: "s1", folder: "C:/repos/api", active: true, tabs: [] }],
    exec: async (_cmd, args) => ({ code: 0, stdout: git(args), stderr: "" }),
  });
  const live = {
    ...cx,
    sleep: async () => {},
    spawn: (task) => {
      const run = { is_done: () => Boolean(run.over) };
      task(live).finally(() => {
        run.over = true;
      });
      return run;
    },
  };
  panel.context = null;
  panel.refresh(live);
  for (let i = 0; i < 40 && panel.branch === undefined; i++) await new Promise((resolve) => setImmediate(resolve));
  assert.equal(panel.branch, "me/two", panel.error);
});

// ---- readable or full width

test("with the panel open twice, a command flips the setting they share once, and again when it's sent again", async (t) => {
  // Both hear it within a tenth of a second, which a busy computer can take longer than.
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  host.reset({ props: { bare: true } });
  const { default: Panel } = await loadMod("tc-changes/main.js");
  const live = {
      ...cx,
      sleep: () => new Promise(() => {}),
      spawn: (task) => {
        task(live);
      },
    },
    panels = [];
  for (let i = 0; i < 2; i++) {
    const p = new Panel();
    p.init({ bare: true }, live);
    p.width = 1600;
    panels.push(p);
  }
  const send = async (command) => {
    for (const name of ["widthCommand", "wrapCommand"]) {
      const last = globalThis[Symbol.for(`tc-changes.${name}`)];
      last.at = (last.at ?? 0) - 100;
    } // A tenth of a second goes by.
    host.command(`tc-changes.${command}`);
    host.command(`tc-changes.${command}`);
    await new Promise((r) => setImmediate(r));
  };
  await send("toggle-wide");
  assert.deepEqual(host.state.shared["tc.wide"], { "changes.list": false });
  await send("toggle-wide");
  assert.deepEqual(host.state.shared["tc.wide"], { "changes.list": true });
  const wrapped = panels[0].wrapping();
  await send("toggle-wrap");
  assert.equal(panels[0].wrapping(), !wrapped);
});

// Draws a panel that was just reloaded until what was being typed is back in its box.
function settled(panel) {
  const waits = [],
    live = { ...cx, timer: { every() {}, after: (_ms, fn) => waits.push(fn) } };
  for (let i = 0; i < 4; i++) {
    panel.render(live);
    for (const fn of waits.splice(0)) fn(live);
  }
  return panel;
}
// `change` types it as someone would: the box has the keyboard, and says so.
const typeIn = (input, words) => {
  input.listeners.focus({}, cx);
  input.set_value(words);
  input.set_selected_range({ start: 4, end: 4 });
  input.listeners.change({}, cx);
};

test("a comment being typed goes on after a reload, under the same lines wherever they are by then", async () => {
  const was = await commentPanel(HUNK);
  was.sel = { path: "src/a.js", a: 3, b: 4 };
  typeIn(was.comment, "double it here");

  const now = settled(await commentPanel(HUNK.toSpliced(1, 0, " // One more line above.")));
  assert.deepEqual(
    [now.comment.value(), now.draft, now.comment.selected_range()],
    ["double it here", "double it here", { start: 4, end: 4 }],
  );
  assert.equal(InputState.focused, now.comment);
  assert.equal(now.wantOpen.path, "src/a.js", "the file it's on is the one to open");
  assert.ok(now.sel && find(now.render(cx), "comment-box"));
});

test("a draft changed in the middle right before a reload is still one draft", async () => {
  const was = await commentPanel(HUNK);
  was.sel = { path: "src/a.js", a: 3, b: 4 };
  typeIn(was.comment, "hello world");
  was.settleDraft();
  was.setDraftOf("other", { id: "other", words: "another draft", on: null, edit: null });
  typeIn(was.comment, "hello brave world");
  const kept = was.drafts();

  const now = await commentPanel(HUNK);
  for (const draft of kept) now.setDraftOf(draft.id, draft);
  settled(now).settleDraft();
  assert.deepEqual(
    now
      .drafts()
      .map(({ words }) => words)
      .sort(),
    ["another draft", "hello brave world"],
  );
});

test("an edit of a comment goes on after a reload, with the one set aside for it", async () => {
  const kept = {
    id: "c1",
    path: "src/a.js",
    side: "new",
    lines: "2–3",
    quote: ["const b = 3;"],
    marks: ["n2"],
    text: "Old words",
  };
  const was = await commentPanel(HUNK);
  was.setPending([kept]);
  was.sel = { path: "src/a.js", a: 5, b: 5 };
  was.setDraft("half a");
  was.editComment("c1", cx);
  typeIn(was.comment, "New words");

  const next = await commentPanel(HUNK);
  next.setPending([kept]);
  settled(next);
  assert.deepEqual([next.editing, next.draft, next.stash.draft], ["c1", "New words", "half a"]);
  next.cancelBox(cx);
  assert.equal(next.pending()[0].text, "Old words", "nobody saved it");
  assert.deepEqual(
    [next.draft, next.selectedRows().map((row) => row.text)],
    ["half a", was.rows.slice(5, 6).map((row) => row.text)],
  );
});

test("with the lines gone after a reload, the words wait in the next box", async () => {
  const was = await commentPanel(HUNK);
  was.sel = { path: "src/a.js", a: 3, b: 4 };
  typeIn(was.comment, "double it here");
  InputState.focused = null;

  const now = settled(await commentPanel(["@@ -90,1 +90,2 @@", " const y = 1;", "+const z = 2;"]));
  assert.deepEqual(
    [now.sel, now.draft, now.comment.value(), now.wasTyping],
    [null, "double it here", "double it here", null],
  );
  assert.notEqual(InputState.focused, now.comment, "a box that isn't drawn has no use for the keyboard");
});

test("a search of the changes and a filter go on after a reload", async () => {
  const was = await commentPanel(HUNK);
  was.openFind(undefined, cx);
  typeIn(was.findInput, "const");
  const now = settled(await commentPanel(HUNK));
  assert.deepEqual(
    [now.findOpen, now.query, now.matches.length, InputState.focused === now.findInput],
    [true, "const", was.matches.length, true],
  );

  typeIn(now.filterInput, "a.js");
  const last = settled(await commentPanel(HUNK));
  assert.deepEqual([last.filter, InputState.focused === last.filterInput], ["a.js", true]);
});

test("a search goes on after a reload at the match it was on, with a comment half written beside it", async () => {
  const was = await commentPanel(HUNK);
  was.sel = { path: "src/a.js", a: 3, b: 4 };
  was.setDraft("half a comment");
  was.openFind(undefined, cx);
  typeIn(was.findInput, "const");
  was.stepFind(1);
  was.stepFind(1);
  const at = was.findAt;
  assert.ok(at > 0);

  const now = settled(await commentPanel(HUNK));
  assert.deepEqual(
    [now.query, now.findAt, now.draft, now.comment.value()],
    ["const", at, "half a comment", "half a comment"],
  );
  assert.deepEqual(
    now.selectedRows().map((row) => row.text),
    was.selectedRows().map((row) => row.text),
  );
  assert.equal(InputState.focused, now.findInput);
});

test("an edit whose file has left the list by a reload goes on its comment, and what it set aside waits in the box", async () => {
  const kept = {
    id: "c1",
    path: "src/a.js",
    side: "new",
    lines: "2–3",
    quote: ["const b = 3;"],
    marks: ["n2"],
    text: "Old words",
  };
  const editing = async () => {
    const was = await commentPanel(HUNK);
    was.setPending([kept]);
    was.sel = { path: "src/a.js", a: 5, b: 5 };
    was.setDraft("half a");
    was.editComment("c1", cx);
    typeIn(was.comment, "New words");
  };
  await editing();
  const now = await commentPanel(HUNK);
  now.setPending([kept]);
  now.open = "src/b.js";
  settled(now);
  assert.deepEqual([now.editing, now.pending()[0].text, now.draft, now.sel], [null, "New words", "half a", null]);

  await editing(); // And with the comment gone too, neither is lost.
  const later = settled(await commentPanel(HUNK));
  assert.deepEqual(
    [later.editing, later.draft, later.comment.value()],
    [null, "half a\n\nNew words", "half a\n\nNew words"],
  );
});

test("the box that stands in after a reload goes when the changes never load, and a comment waits in its box", async () => {
  const was = await commentPanel(HUNK);
  was.sel = { path: "src/a.js", a: 3, b: 4 };
  typeIn(was.comment, "double it here");
  const now = await commentPanel(HUNK);
  now.loading = true;
  settled(now);
  assert.ok(now.wasTyping, "it's still waited for");
  now.wasTyping.left.at -= 60_000;
  settled(now);
  assert.deepEqual([now.wasTyping, now.draft], [null, "double it here"]);
});

test("with another checkout gone to while Changes loads, what was typed waits in the one it's for", async () => {
  const kept = {
    id: "c1",
    path: "src/a.js",
    side: "new",
    lines: "2–3",
    quote: ["const b = 3;"],
    marks: ["n2"],
    text: "Old words",
  };
  for (const editing of [false, true]) {
    const was = await commentPanel(HUNK);
    was.setPending([kept]);
    was.sel = { path: "src/a.js", a: 3, b: 4 };
    if (editing) {
      was.setDraft("half a");
      was.editComment("c1", cx);
    }
    typeIn(was.comment, "double it here");

    const now = await commentPanel(HUNK);
    now.setPending([kept]);
    now.root = "C:/repos/web";
    settled(now);
    assert.deepEqual([now.draft, now.sel, now.editing, now.pending(), now.wasTyping], ["", null, null, [], null]);
    now.root = "C:/repos/api";
    now.restoreTyped();
    assert.deepEqual(
      [now.pending()[0].text, now.draft],
      editing ? ["double it here", "half a"] : ["Old words", "double it here"],
    );
  }
});

test("a long dictation into a comment ends with its last words in sight, and one opened again goes on there", async () => {
  const { panel } = await followingPanel();
  panel.sel = { path: "src/a.js", a: 3, b: 4 };
  assert.ok(paste(panel.comment, "word ".repeat(700), cx) > 0);
  assert.ok(paste(panel.comment, "word ".repeat(700), cx, "focus") > 0);
});

test("the list and the file's own row have the room they had last time from the first draw after a start", async () => {
  const files = manyFiles.slice(0, 4),
    before = await panelOnRepo(files, { localStorage: { options: JSON.stringify({ reader: false }) } });
  Object.assign(before, { width: 480, open: files[0].path });
  before.options.reader = false;
  before.render(cx);
  const kept = localStorage.getItem("layout");
  assert.ok(kept, "it's written down");
  const roomOf = (panel) => {
    const drawn = panel.render(cx);
    return findAll(drawn, (n) => style(n, "border_b") && (style(n, "min_h") ?? style(n, "h")) > 100).map(
      (n) => style(n, "min_h") ?? style(n, "h"),
    )[0];
  };
  const had = roomOf(before);
  assert.ok(had > 100);
  host.reset({ props: { bare: true }, localStorage: { layout: kept } });
  const { default: Panel } = await loadMod("tc-changes/main.js"),
    panel = new Panel();
  panel.init({ bare: true }, cx);
  panel.options.reader = false;
  Object.assign(panel, { width: 480, loading: true });
  assert.equal(roomOf(panel), had);
});

test("a branch's plan is on its button at once when the panel opens again", async () => {
  const panel = await panelOnRepo(bigChange, {
      terminals: [{ address: "t1", labels: { "tc.plan": "C:/Users/me/plan.md" } }],
      focused: { tab: "t", pane: "p", terminal: "t1" },
    }),
    key = panel.planWant()?.key;
  assert.ok(key);
  globalThis.tcPlansFound.set(key, { path: "C:/Users/me/plan.md", guessed: false, progress: { done: 1, total: 2 } });
  panel.plan = null;
  panel.loadPlan(cx);
  assert.equal(panel.plan?.path, "C:/Users/me/plan.md");
  globalThis.tcPlansFound.clear();
});

test("a file still being read in the folder before doesn't hide the one shown now", async () => {
  const files = [{ path: "a.txt", status: "M", add: 1, del: 0 }],
    panel = await panelOnRepo(files),
    barsUp = () => {
      let waited = null;
      const { diff } = panel.waits,
        look = diff.look;
      diff.look = (waiting, cx) => {
        waited = waiting;
        return look.call(diff, waiting, cx);
      };
      panel.render(cx);
      diff.look = look;
      return waited;
    };
  panel.width = 480;
  panel.pick("a.txt", cx); // Its read never ends, since this cx runs nothing.
  assert.equal(barsUp(), true);
  panel.context = { key: "another folder" };
  panel.setLines(["@@ -1 +1 @@", "-one", "+two"]);
  assert.equal(barsUp(), false, "the new folder's is loaded");
  panel.setLines([]);
  panel.open = "b.txt";
  panel.files = [];
  panel.loading = true;
  assert.equal(barsUp(), true, "and one that isn't yet has its bars");
});

test("a folder with nothing changed keeps saying so while it's looked at again", async () => {
  for (const view of ["list", "reader"]) {
    const panel = await panelOnRepo([], {
      exec: async (_cmd, args) => ({
        code: 0,
        stdout: args.includes("--show-toplevel") ? "C:/repos/api\n" : args.includes("HEAD") ? "abc\nmain\n" : "",
        stderr: "",
      }),
    });
    panel.view = () => view;
    panel.context = null;
    panel.location = () => ({ cwd: "C:/repos/api", on: null });
    const tasks = [],
      live = {
        ...cx,
        sleep: async () => {},
        spawn: (task) => {
          tasks.push(task(live));
          return { is_done: () => false };
        },
      };
    panel.refresh(live);
    assert.equal(panel.isFirst(), true, view);
    await tasks[0];
    assert.equal(panel.loading, false);
    const said = text(panel.render(cx));
    assert.match(said, /No changes on this branch/);
    panel.loading = true; // As a look every ten seconds does.
    assert.equal(panel.isFirst(), false);
    assert.equal(text(panel.render(cx)), said);
    panel.options = { ...panel.options, compare: "unpushed" };
    assert.equal(panel.isFirst(), true, "another comparison isn't known yet");
  }
});

test("the list's bars give way to files or to a line that there are none, and its box goes to that height once", async () => {
  const { Wait } = await loadMod("../shared/skeleton.js"),
    files = [1, 2].map((n) => ({ path: `a${n}.txt`, status: "M", add: 1, del: 0 })),
    starts = async (its) => {
      const panel = await panelOnRepo([]);
      Object.assign(panel, { width: 480, loading: true });
      panel.reads = null;
      const wait = Object.assign(new Wait(), { bars: 1, from: 0 }),
        room = () => find(panel.render(cx), "changes-room");
      Object.assign(panel.waits.list, { wait, seen: true });
      room();
      const { had } = wait.rooms.get("changes-room");
      assert.ok(had > 0, "it knows what room the bars had");
      Object.assign(panel, { ...its, loading: false });
      room();
      assert.ok(wait.ends);
      return { panel, wait, room, had };
    };
  const some = await starts({ files, open: null });
  assert.equal(style(some.room(), "h"), some.had, "nothing moves before the words show");
  Object.assign(some.wait, { over: true, bars: 0 });
  assert.equal(style(some.room(), "h"), 2 * 28 + 12 + 1);

  for (const its of [{ files: [] }, { files: [], error: "git stopped" }]) {
    const none = await starts(its),
      said = () => find(none.room(), "changes-said");
    assert.equal(style(said(), "opacity"), 0, "its words come with the rest");
    said().handlers.on_size_change({ height: 172 });
    assert.equal(style(none.room(), "h"), none.had);
    Object.assign(none.wait, { over: true, bars: 0 });
    assert.equal(style(none.room(), "h"), 172, "tall enough for its button");
    assert.equal(style(said(), "opacity"), 1);
  }
});

test("a line of code that wraps has a bar for each row it takes, so the ones under it stand on their own lines", async () => {
  const panel = await panelOnRepo([{ path: "a.js", status: "M", add: 2, del: 0 }]);
  Object.assign(panel, { width: 420, open: "a.js" });
  panel.setLines(["@@ -0,0 +1,2 @@", `+const all = ${"one + ".repeat(20)}1;`, "+x"]);
  const { Wait } = await loadMod("../shared/skeleton.js"),
    wait = Object.assign(new Wait(), { bars: 0, from: 0, ends: true, over: true });
  Object.assign(panel.waits.diff, { wait, seen: true });
  const wides = findAll(find(panel.render(cx), "changes-diff-bars"), (n) => style(n, "max_w_full")).map((n) =>
    style(n, "w"),
  );
  const [first, second] = wides.filter((_, i) => i % 2); // Each one's number is a bar before it.
  assert.equal(second, first, "its second row is as full as its first");
});

test("a kept room that isn't one is as if none were kept", async () => {
  for (const layout of ["{}", "5", "not json"]) {
    host.reset({ props: { bare: true }, localStorage: { layout } });
    const { default: Panel } = await loadMod("tc-changes/main.js");
    const panel = new Panel();
    panel.init({ bare: true }, cx);
    assert.equal(panel.layout, null, layout);
  }
});

test("words that came while the panel was out of sight are there in the first draw after", async () => {
  const files = [{ path: "a.txt", status: "M", add: 1, del: 0 }],
    real = Date.now,
    due = [],
    live = { ...cx, timer: { every() {}, after: (_ms, fn) => due.push(fn) } };
  let now = real();
  Date.now = () => now;
  try {
    const panel = await panelOnRepo([]);
    Object.assign(panel, { width: 480, loading: true });
    panel.context.answers = undefined;
    panel.reads = null;
    panel.render(live);
    now += 400;
    for (let i = 0; i < 2; i++) for (const fn of due.splice(0)) fn(live); // Nothing draws it from here on.
    assert.equal(panel.waits.list.wait?.bars, 1);
    Object.assign(panel, { files, open: "a.txt", loading: false });
    panel.setLines(["@@ -1 +1 @@", "-one", "+two"]);
    now += 5000;
    const drawn = panel.render(live);
    for (const id of ["changes-rows", "changes-diff-x"]) assert.notEqual(style(find(drawn, id), "opacity"), 0, id);
  } finally {
    Date.now = real;
  }
});

test("a look that showed nothing leaves its place to the next one's bars", async () => {
  const git = { fails: false },
    panel = await panelOnRepo([], {
      exec: async (_cmd, args) =>
        git.fails && !args.includes("--show-toplevel")
          ? { code: 128, stdout: "", stderr: "fatal: no" }
          : {
              code: 0,
              stdout: args.includes("--show-toplevel") ? "C:/repos/api\n" : args.includes("HEAD") ? "abc\nmain\n" : "",
              stderr: "",
            },
    });
  panel.context = null;
  panel.location = () => ({ cwd: "C:/repos/api", on: null });
  const turn = () => new Promise((resolve) => setImmediate(resolve)),
    live = {
      ...cx,
      sleep: turn,
      spawn: (task) => {
        const run = { is_done: () => Boolean(run.over) };
        Promise.resolve(task(live)).finally(() => {
          run.over = true;
        });
        return run;
      },
    },
    firsts = [],
    { refresh } = panel;
  panel.refresh = (...args) => {
    refresh.apply(panel, args);
    firsts.push(panel.isFirst());
  };
  const done = async () => {
    for (let i = 0; i < 60; i++) await turn();
  };
  panel.refresh(live);
  panel.options = { ...panel.options, wholeFile: true }; // Pressed during the folder's first look.
  await done();
  assert.deepEqual(firsts, [true, true]);
  assert.equal(panel.isFirst(), false);
  firsts.length = 0;
  git.fails = true;
  panel.options = { ...panel.options, compare: "unpushed" };
  panel.refresh(live, true);
  await done();
  assert.ok(firsts.length > 1, "it tries once more by itself");
  assert.ok(firsts.every(Boolean), "and says nothing it doesn't know meanwhile");
  assert.match(text(panel.render(cx)), /Couldn't load the changes/);
});

// ---- the fill behind changed lines

const cornersOf = (row) => {
  const fill = findAll(row, (el) => style(el, "bg") && style(el, "left") === 4 && style(el, "right") === 4)[0];
  return fill
    ? [style(fill, "rounded_t") > 0, style(fill, "rounded_b") > 0].map((is) => (is ? "round" : "flat"))
    : null;
};
const DIFF = ["@@ -1,4 +1,4 @@", " a", "-old", "-older", "+new", " b", "+last"];

test("a run of changed lines is one shape, round only at its first and last line", async () => {
  const panel = await panelWithDiff(DIFF);
  const t = theme(),
    fills = () => panel.rows.map((row, i) => cornersOf(panel.diffRow(row, i, t, 11, new Map())));
  assert.deepEqual(fills(), [
    null,
    null,
    ["round", "flat"],
    ["flat", "flat"],
    ["flat", "round"],
    null,
    ["round", "round"],
  ]);
  panel.inline.cards.set(3, [{}]);
  assert.deepEqual(fills()[3], ["flat", "round"], "a comment under a line parts it from the next");
  assert.deepEqual(fills()[4], ["round", "round"]);
});

test("picked lines are one shape over the note that a file has no last newline", async () => {
  const panel = await panelWithDiff(["@@ -1 +1 @@", "-old", "\\ No newline at end of file", "+new"]);
  panel.inSelection = (k) => k > 0;
  assert.deepEqual(
    panel.rows.slice(1).map((row, i) => cornersOf(panel.diffRow(row, i + 1, theme(), 11, new Map()))),
    [
      ["round", "flat"],
      ["flat", "flat"],
      ["flat", "round"],
    ],
  );
});

test("side by side each half has shapes of its own, and a blank half goes on with the one over it", async () => {
  const panel = await panelWithDiff(DIFF);
  panel.toggleSplit();
  panel.render(cx);
  assert.ok(panel.split);
  const k = panel.cells.findIndex((cell) => cell.right === null && cell.left !== null);
  assert.ok(k > 0);
  assert.deepEqual(panel.runAt(k - 1, "after"), { above: false, below: true });
  assert.deepEqual(panel.runAt(k, "after"), { above: true, below: false });
  assert.deepEqual(panel.runAt(k, "before"), { above: true, below: false });
  const [left, , right] = kids(panel.splitRow(panel.cells[k], k, theme(), 11, new Map()));
  assert.equal(style(right, "pl"), style(left, "pl"), "the same room at its side, or the line between them would step");
  assert.deepEqual(cornersOf(right), ["flat", "round"]);
});

test("a changed line still has its sign, and a changed word a mark behind letters that stay on their line", async () => {
  const panel = await panelWithDiff(["@@ -1 +1 @@", "-const from = 17;", "+const from = 15;"]);
  const drawn = panel.rows.slice(1).map((row, i) => panel.diffRow(row, i + 1, theme(), 11, new Map()));
  assert.deepEqual(
    drawn.map((row) => ["+", "\u2212"].filter((sign) => findAll(row, (el) => text(el) === sign).length)),
    [["\u2212"], ["+"]],
  );
  for (const [row, word] of [
    [drawn[0], "17"],
    [drawn[1], "15"],
  ]) {
    const piece = findAll(row, (el) => text(el) === word && kids(el).length === 2)[0];
    assert.ok(piece, word);
    const mark = kids(piece)[0];
    assert.deepEqual([style(mark, "top"), style(mark, "bottom"), style(piece, "h")], [2, 2, undefined]);
    assert.ok(style(mark, "rounded_l") > 0 && style(mark, "rounded_r") > 0);
  }
});
