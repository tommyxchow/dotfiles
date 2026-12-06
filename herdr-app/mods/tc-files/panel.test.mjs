import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod, style, kids, find, findAll, text, theme } from "../../test/fake-host.mjs";

const cx = { timer: { every() {}, after() {} }, spawn() {}, notify() {}, stop_propagation() {}, focus_handle: () => ({}) };

async function render(props, state = {}) {
  host.reset({ props, ...state });
  const { default: Panel } = await loadMod("tc-files/main.js");
  const panel = new Panel();
  panel.init(props, cx);
  return panel.render(undefined, cx);
}

test("inside the layout's sheet the panel is bare, under Herdr's 32px header", async () => {
  const root = await render({ bare: true });

  assert.equal(style(root, "bg"), undefined, "a bare panel draws no fill of its own");
  assert.equal(style(root, "border_1"), undefined, "a bare panel draws no border");
  assert.equal(style(kids(root)[0], "h"), 32);
});

test("opened as a tab of its own, the panel keeps a filled background", async () => {
  const root = await render({});

  assert.equal(style(root, "bg"), theme().background);
});

test("the Go to file box is there before git has answered, so the tree doesn't jump down when it does", async () => {
  const root = await render({ bare: true }, { spaces: [{ id: "s1", name: "api", active: true, folder: "C:/repos/api" }] });

  assert.ok(find(root, "quick-open"), "the box shows while the first folder loads");
});

test("a new copy of the panel shows the session chips it saw last time on its first frame", async () => {
  const root = await render({ bare: true }, {
    terminals: [{ address: "t1", state: "live", agent: "claude", cwd: "C:/repos/api/src", name: "api", status: "working" }],
    localStorage: { roots: JSON.stringify([[JSON.stringify([null, "C:/repos/api/src"]), "C:/repos/api"]]) },
  });

  assert.ok(find(root, "session-t1"), "the api session's chip is drawn before git answers");
});

// Live agents, one per checkout under C:/repos, with each checkout already found.
function agentsIn(...sessions) {
  return {
    terminals: sessions.map(({ address, title, started, status = "idle" }) => ({ address, state: "live", report: {}, program: { key: "claude", name: "Claude Code" }, cwd: `C:/repos/${address}`, title, created_ms: started, status })),
    localStorage: { roots: JSON.stringify(sessions.map(({ address }) => [JSON.stringify([null, `C:/repos/${address}`]), `C:/repos/${address}`])) },
  };
}
const chipIds = (strip) => kids(strip).map((chip) => chip.elementId).filter(Boolean);

test("the session chips stay on one row that scrolls sideways, however many sessions run", async () => {
  const nine = ["t1", "t2", "t3", "t4", "t5", "t6", "t7", "t8", "t9"].map((address, i) => ({ address, title: `✳ Worker number ${i + 1} on a long task`, started: i }));
  const root = await render({ bare: true }, agentsIn(...nine));
  const strip = find(root, "session-strip");

  assert.equal(style(strip, "overflow_x_scroll"), true);
  assert.equal(style(strip, "flex_wrap"), undefined, "the row never wraps onto a second line");
  assert.equal(chipIds(strip).length, 10, "Follow focus and all nine chips sit in the one row");
  assert.ok(findAll(root, (node) => node.kind === "scrollbar" && node.arg === "session-strip").length, "a scrollbar lets a pointer reach chips past the edge");
});

test("a long session title is cut at 120px, and hovering its chip shows the whole name", async () => {
  const root = await render({ bare: true }, agentsIn({ address: "t2", title: "✳ Fix the sign-in redirect loop on Safari and Firefox", started: 1 }));
  const chip = find(root, "session-t2");

  assert.equal(style(chip, "max_w"), 120);
  assert.equal(chip.tip, "Fix the sign-in redirect loop on Safari and Firefox");
});

test("chips keep the order their sessions started in, not their names or addresses", async () => {
  const root = await render({ bare: true }, agentsIn(
    { address: "t5", title: "✳ Alpha", started: 1796515058000 },
    { address: "t2", title: "✳ Zeta", started: 1796515050000 },
    { address: "t9", title: "✳ Mid", started: 1796515054000, status: "working" },
  ));

  assert.deepEqual(chipIds(find(root, "session-strip")), ["session-follow", "session-t2", "session-t9", "session-t5"]);
});

test("picking a session scrolls its chip into view", async () => {
  host.reset({ props: { bare: true }, ...agentsIn(
    { address: "t1", title: "✳ First", started: 1 },
    { address: "t2", title: "✳ Second", started: 2 },
    { address: "t3", title: "✳ Third", started: 3 },
  ) });
  const { default: Panel } = await loadMod("tc-files/main.js");
  const panel = new Panel();
  panel.init({ bare: true }, cx);

  const strip = () => find(panel.render(cx), "session-strip");

  panel.pin("t2", cx);
  const scroll = style(strip(), "track_scroll");
  const revealed = kids(strip())[scroll.scrolledTo.at(-1)];
  assert.ok(find(revealed, "session-t2"));
  // A fade's width of room each side, so neither end's fade covers it, that takes no space.
  assert.deepEqual([style(revealed, "px"), style(revealed, "mx")], [16, -16]);

  // The first and last chips bring the row's end margin with them.
  panel.pin("t3", cx);
  strip();
  assert.equal(scroll.scrolledTo.at(-1), kids(strip()).length - 1, "the last session reveals the row's end");
  panel.pin(null, cx);
  strip();
  assert.equal(scroll.scrolledTo.at(-1), 0, "Follow focus reveals the row's start");
});

test("a picked chip is revealed again when the row narrows or a chip before it grows", async () => {
  host.reset({ props: { bare: true }, ...agentsIn(
    { address: "t1", title: "✳ First", started: 1 },
    { address: "t2", title: "✳ Second", started: 2 },
    { address: "t3", title: "✳ Third", started: 3 },
  ) });
  const { default: Panel } = await loadMod("tc-files/main.js");
  const panel = new Panel();
  panel.init({ bare: true }, cx);
  panel.pin("t2", cx);
  const strip = find(panel.render(cx), "session-strip");
  const scroll = style(strip, "track_scroll");

  strip.handlers.on_size_change({ width: 200, height: 36 }, cx);
  assert.ok(find(kids(strip)[scroll.scrolledTo.at(-1)], "session-t2"), "the row narrowed");

  find(strip, "session-t1").handlers.on_size_change({ width: 120, height: 24 }, cx);
  assert.ok(find(kids(strip)[scroll.scrolledTo.at(-1)], "session-t2"), "t1 grew with a new title");
});

test("a session row scrolled partway fades both ends into the panel's background", async () => {
  const sessions = ["t1", "t2", "t3", "t4", "t5"].map((address, i) => ({ address, title: `✳ Worker number ${i + 1} on a long task`, started: i }));
  host.reset({ props: { bare: true }, ...agentsIn(...sessions) });
  const { default: Panel } = await loadMod("tc-files/main.js");
  const panel = new Panel();
  panel.init({ bare: true }, cx);
  Object.assign(panel.strip.scroll, { x: 90, width: 368, contentWidth: 700 });

  assert.equal(panel.strip.fadesMoved(), true, "the timer sees fades the last frame didn't draw");
  // Each fade is the box holding the gradient: where it sits, and how it shades.
  const fades = findAll(panel.render(cx), (node) => kids(node)[0]?.kind === "paint_path")
    .map((box) => ({ side: style(box, "left") === 0 ? "left" : style(box, "right") === 0 ? "right" : "?", width: style(box, "w"), top: style(box, "top"), bottom: style(box, "bottom"), angle: kids(box)[0].arg.angle, color: kids(box)[0].arg.stops[0].color }));

  assert.deepEqual(fades, [
    { side: "left", width: 16, top: 0, bottom: 0, angle: 90, color: theme().background },
    { side: "right", width: 16, top: 0, bottom: 0, angle: 270, color: theme().background },
  ]);
  assert.equal(panel.strip.fadesMoved(), false, "and stops redrawing once they're drawn");
  Object.assign(panel.strip.scroll, { x: 332 });
  assert.equal(panel.strip.fadesMoved(), true, "scrolled to the end, the right fade has to go");
});

// A panel showing C:/repos/api's tree, as a finished refresh leaves it.
async function panelOnRepo(state = {}) {
  host.reset({ props: { bare: true }, ...state });
  const { default: Panel } = await loadMod("tc-files/main.js");
  const panel = new Panel();
  panel.init({ bare: true }, cx);
  Object.assign(panel, { root: "C:/repos/api", on: null, isRepo: true, loading: false, context: { key: panel.key() } });
  return panel;
}

test("Go to file with no match says so in red inside the box, where search says \"No results\"", async () => {
  const panel = await panelOnRepo();
  panel.list = { context: panel.context, paths: ["src/mod1.js", "README.md"] };
  panel.quick = "zzzz";

  const box = find(panel.render(cx), "quick-open");
  const [, note] = kids(box);

  assert.equal(text(note), "No files match");
  assert.equal(style(note, "text_color"), theme().ansi1);
});

test("Search view keeps the eye's slot, so the folder name doesn't shift when the view changes", async () => {
  const panel = await panelOnRepo();
  const header = (root) => kids(root)[0];

  const files = kids(header(panel.render(cx)));
  panel.view = "search";
  const search = kids(header(panel.render(cx)));

  assert.equal(files.length, search.length);
  assert.equal(style(search.at(-1), "size"), 24, "an empty 24px slot where the eye was");
});

test("a file opened from Changes' file header goes back to Changes, on the same session and file", async () => {
  const panel = await panelOnRepo({ terminals: [{ address: "t1", state: "live", agent: "claude", cwd: "C:/repos/api", name: "fix-nav", status: "idle" }] });
  panel.pinned = "t1";
  panel.context = { key: panel.key() };
  host.state.shared["tc-files.open"] = { pinned: "t1", location: { cwd: "C:/repos/api", on: null }, root: "C:/repos/api", path: "src/a.js", line: 4, from: "changes", revealed: false, at: Date.now() };
  const back = find(panel.render(cx), "file-back");

  assert.equal(back.tip, "Back to changes");

  panel.goBack(cx);

  assert.equal(panel.file, null);
  assert.equal(host.state.shared["tc-changes.back"].path, "src/a.js");
  assert.equal(host.state.shared["tc-changes.back"].pinned, "t1");
  assert.deepEqual(host.ran.at(-1), ["layout.select", { stack: "panel-body", child: "changes" }]);
});

test("at the panel's narrowest a long file name cuts inside its own cell, leaving the VS Code button whole", async () => {
  const panel = await panelOnRepo();
  panel.show({ path: "src/components/a-very-long-folder-name-for-truncation/an-extremely-long-component-file-name-that-keeps-going-and-going.tsx" }, cx);

  const path = find(panel.render(cx), "file-path");
  const [folder, name] = kids(path);

  assert.equal(style(path, "overflow_hidden"), true, "nothing in the path draws past its cell");
  assert.equal(style(name, "flex_none"), undefined, "the name can shrink once the folder is gone");
  assert.equal(style(name, "min_w"), 0);
  assert.equal(style(folder, "flex_shrink"), 1000, "the folder gives way before the name");
});

test("a file opened from the tree goes back to the tree, leaving Changes alone", async () => {
  const panel = await panelOnRepo();
  panel.show({ path: "src/a.js" }, cx);

  assert.equal(find(panel.render(cx), "file-back").tip, "Back to files");

  panel.goBack(cx);

  assert.equal(host.state.shared["tc-changes.back"], undefined);
  assert.deepEqual(host.ran, []);
});
