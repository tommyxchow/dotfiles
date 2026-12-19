import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { host, loadMod, find, findAll, text } from "../../test/fake-host.mjs";

// Runs what the page starts in the background until it waits on something the test doesn't give.
const settle = () => new Promise((resolve) => setImmediate(resolve));
function context() {
  const cx = { notify() {}, stop_propagation() {}, open_url(url) { host.ran.push(["open_url", url]); }, ticks: [] };
  cx.sleep = () => Promise.resolve();
  cx.spawn = (fn) => { fn(cx); };
  cx.timer = { every: (_ms, fn) => cx.ticks.push(fn), after() {} };
  return cx;
}

const PLANS = "/fake/home/.claude/plans";
const NOW = Date.now();
const DOCS = {
  "asks.md": "# Pick a font\n\nVerdict: needs you: pick one of the two.\n\nSee [the report](report.md) or [a site](https://example.com).\n\n## One\n\na\n\n## Two\n\nb\n\n## Three\n\nc\n",
  "report.md": "# The report\n\nVerdict: good, nothing for you\n\nFirst line.\n\nSecond line.\n",
};

// The page over these files. `files` can change between loads, as a save would.
async function open(files = DOCS, { width = 1400, ...state } = {}) {
  const read = () => Object.entries(files).map(([name, body], i) => `${NOW - i * 1000} ${body.length} ${PLANS}/${name}`).join("\n");
  host.reset({
    window: { platform: "macos", visible: true },
    exec: async () => ({ code: 0, stdout: read(), stderr: "" }),
    readTextFile: async (path) => files[path.slice(path.lastIndexOf("/") + 1)] ?? null,
    ...state,
  });
  return page(width);
}
async function page(width = 1400) {
  const { default: Docs } = await loadMod("tc-docs/main.js");
  const cx = context(), docs = new Docs();
  docs.init(null, cx);
  await settle();
  docs.width = width;
  return { docs, cx, files: host.state, draw: () => docs.render(cx) };
}
const says = (node, words) => findAll(node, (n) => text(n) === words).length > 0;
const click = (node, cx) => node.handlers.on_click({}, cx);
const key = (name) => `~/.claude/plans/${name}`;

test("the list names what needs you, and marking it done clears it until the ask changes", async () => {
  const files = { ...DOCS };
  const { docs, draw, cx } = await open(files);

  assert.ok(says(draw(), "1 doc needs you"));
  click(find(draw(), `done-${key("asks.md")}`), cx);

  assert.ok(says(draw(), "Nothing needs you"));

  files["asks.md"] = files["asks.md"].replace("pick one of the two", "approve the new font instead");
  await docs.load(cx);

  assert.ok(says(draw(), "1 doc needs you"));
});

test("with no docs the list says what will show up there", async () => {
  const { draw } = await open({});

  assert.ok(says(draw(), "No docs yet"));
});

test("a listing that fails says so and can be tried again", async () => {
  const { draw } = await open(DOCS, { exec: async () => { throw new Error("no shell"); } });

  assert.ok(says(draw(), "Couldn't read your docs"));
  assert.ok(find(draw(), "retry"));
});

test("a doc opened for the first time marks no changes, and one saved while open shows them", async () => {
  const files = { ...DOCS };
  const { docs, draw, cx } = await open(files);
  click(find(draw(), `doc-${key("report.md")}`), cx);

  assert.equal(findAll(draw(), (n) => /changed since you read it/.test(text(n))).length, 0);

  files["report.md"] = files["report.md"].replace("Second line.", "A longer second line.");
  await docs.load(cx);

  assert.ok(says(draw(), "1 part changed since you read it"));
});

test("a change stays marked while it is being read, and is gone when the doc is opened again", async () => {
  const files = { ...DOCS };
  const { docs, draw, cx } = await open(files);
  click(find(draw(), `doc-${key("report.md")}`), cx);
  files["report.md"] = files["report.md"].replace("Second line.", "A longer second line.");
  await docs.load(cx);
  find(draw(), "docs").handlers.on_mouse_move({}, cx);

  assert.ok(says(draw(), "1 part changed since you read it"), "still marked once read");

  docs.close(key("report.md"), cx);
  click(find(draw(), `doc-${key("report.md")}`), cx);

  assert.ok(!says(draw(), "1 part changed since you read it"));
});

test("a link to another doc opens it here, and a website goes to the browser", async () => {
  const { docs, draw, cx } = await open();
  click(find(draw(), `doc-${key("asks.md")}`), cx);
  const links = findAll(draw(), (n) => n.kind === "text_view" && /the report/.test(n.arg.text))[0];

  links.handlers.on_link_click("https://example.com", cx);
  assert.deepEqual(host.ran.at(-1), ["open_url", "https://example.com"]);

  links.handlers.on_link_click("report.md", cx);
  assert.equal(docs.active, key("report.md"));
});

test("open docs and the one showing come back after a restart", async () => {
  const { draw, cx } = await open();
  click(find(draw(), `doc-${key("asks.md")}`), cx);
  click(find(draw(), "all-docs"), cx);
  click(find(draw(), `doc-${key("report.md")}`), cx);

  const again = await page();

  assert.deepEqual(again.docs.open, [key("asks.md"), key("report.md")]);
  assert.equal(again.docs.active, key("report.md"));
  assert.ok(find(again.draw(), `scroll-${key("report.md")}`));
});

test("closing the doc on screen shows its neighbor, then the list", async () => {
  const { docs, draw, cx } = await open();
  docs.show(key("asks.md"), cx); docs.show(key("report.md"), cx);

  click(find(draw(), `close-${key("report.md")}`), cx);
  assert.equal(docs.active, key("asks.md"));
  click(find(draw(), `close-${key("asks.md")}`), cx);
  assert.equal(docs.active, null);
});

test("the outline shows for a doc with three sections in a wide pane, and not in a narrow one", async () => {
  const wide = await open();
  wide.docs.show(key("asks.md"), wide.cx);
  assert.ok(find(wide.draw(), "outline"));

  wide.docs.width = 1000;
  assert.equal(find(wide.draw(), "outline"), null);
});

const ROW = { part: "row" };
const here = { spaces: [{ id: "s1", active: true, tabs: [{ id: "tab1" }, { id: "tab2" }] }] };

test("the sidebar row counts the docs that need you, and folded shows a dot with the count in its tooltip", async () => {
  const { docs, draw } = await open(DOCS, { props: ROW, width: 268 });
  assert.ok(says(draw(), "1 needs you"));

  docs.width = 44;
  assert.ok(!says(draw(), "1 needs you"));
  assert.equal(find(draw(), "docs-row").tip, "1 doc needs you");
});

const SESSION = { focused: { tab: "tab1", pane: "p1" }, panes: [{ pane: "p1", tab: "tab1" }] };

test("the sidebar row opens the page under the session, which keeps the keyboard, and closes it again", async () => {
  const { draw, cx } = await open(DOCS, { props: ROW, ...SESSION });
  click(find(draw(), "docs-row"), cx);
  assert.deepEqual(host.ran, [["pane.split", { direction: "down", mod: "tc-docs" }], ["pane.focus", { pane: "p1" }]]);

  host.state.panes = [...SESSION.panes, { pane: "p2", mod: "tc-docs", tab: "tab1" }];
  click(find(draw(), "docs-row"), cx);
  assert.deepEqual(host.ran.at(-1), ["pane.close", { pane: "p2" }]);
});

test("the Docs open setting puts the page beside the session, or in one tab of its own per space", async () => {
  const { draw, cx } = await open(DOCS, { props: ROW, ...SESSION, spaces: [{ active: true, tabs: [{ id: "tab1" }, { id: "tab2" }] }] });
  host.state.layoutOptions = { docs_open: "beside" };
  click(find(draw(), "docs-row"), cx);
  assert.deepEqual(host.ran[0], ["pane.split", { direction: "right", mod: "tc-docs" }]);

  host.state.layoutOptions = { docs_open: "tab" };
  click(find(draw(), "docs-row"), cx);
  assert.deepEqual(host.ran.at(-1), ["tab.new", { mod: "tc-docs", name: "Docs" }]);

  host.state.panes = [...SESSION.panes, { pane: "p8", mod: "tc-docs", tab: "elsewhere" }, { pane: "p9", mod: "tc-docs", tab: "tab2" }];
  click(find(draw(), "docs-row"), cx);
  assert.deepEqual(host.ran.at(-1), ["tab.select", { id: "tab2" }]);
});

test("in a tab of its own the sidebar row goes back to the list, since closing the page would close the tab", async () => {
  const { docs, cx } = await open(DOCS, here);
  docs.show(key("report.md"), cx);
  host.state.panes = [{ pane: "p2", mod: "tc-docs", tab: "tab2" }];
  host.state.focused = { tab: "tab2", pane: "p2" };
  const { toggleDocs } = await loadMod("tc-docs/open.js");

  toggleDocs();
  for (const tick of cx.ticks) tick(cx);
  assert.equal(docs.active, null);
  assert.deepEqual(host.ran, []);
});

test("text keeps a readable width unless the doc asks to be wide, and the button's choice wins and is kept", async () => {
  const { docs } = await open({ "plain.md": "# Plain\n\nText.\n", "wide.md": "---\nwide: true\n---\n# Wide\n\nText.\n" }, here);
  docs.width = 1600;
  const plain = docs.doc(key("plain.md")), wide = docs.doc(key("wide.md"));
  assert.ok(docs.across(plain).prose < 900);
  assert.ok(docs.across(wide).prose > 1400);

  docs.setWide(plain, true); docs.setWide(wide, false);
  assert.ok(docs.across(plain).prose > 1400);
  assert.ok(docs.across(wide).prose < 900);
});

test("the list and a doc start at the same edge, so going between them moves nothing", async () => {
  const { docs } = await open(DOCS, here);
  for (const width of [640, 900, 1660]) {
    docs.width = width;
    assert.equal(docs.across(docs.doc(key("report.md"))).left, docs.across().left, `${width} wide`);
  }
});

test("a doc's path clicked in a terminal opens in the page, and any other Markdown file is left alone", async () => {
  const { docs, cx } = await open(DOCS, here);
  const { handleLink } = await loadMod("tc-docs/link.js");

  assert.equal(handleLink({ link: { path: "/fake/home/code/README.md" } }), "pass");
  assert.equal(handleLink({ link: { path: `${PLANS}/notes/deep.md` } }), "pass");
  assert.equal(handleLink({ link: {} }), "pass");
  assert.equal(handleLink({ link: { path: `${PLANS}/report.md` } }), "handled");

  host.state.panes = [{ mod: "tc-docs", tab: "tab1" }];
  host.state.focused = { tab: "tab1" };
  for (const tick of cx.ticks) tick(cx);
  assert.equal(docs.active, key("report.md"));
});

test("a listing the system didn't run says so instead of showing no docs", async () => {
  const { docs, draw, cx } = await open();
  host.state.exec = async () => ({ code: 1, stdout: "", stderr: "running scripts is disabled\nmore" });
  await docs.load(cx);

  assert.ok(says(draw(), "Couldn't read your docs"));
  assert.ok(says(draw(), "running scripts is disabled"));
});

test("of two listings at once the newer one stays, even when it lands first", async () => {
  const { docs, cx } = await open();
  const one = `${NOW} 1 ${PLANS}/asks.md`, both = `${one}\n${NOW} 1 ${PLANS}/report.md`;
  let older;
  host.state.exec = () => new Promise((resolve) => { older = () => resolve({ code: 0, stdout: one, stderr: "" }); });
  const first = docs.load(cx);
  host.state.exec = async () => ({ code: 0, stdout: both, stderr: "" });
  await docs.load(cx);
  older();
  await first;

  assert.equal(docs.docs.length, 2);
});

test("pages in two spaces add to one set of open docs", async () => {
  const { docs: here1, cx } = await open(DOCS, here);
  const { docs: there } = await page();
  here1.show(key("asks.md"), cx);
  there.show(key("report.md"), cx);
  assert.deepEqual(there.open, [key("asks.md"), key("report.md")]);

  here1.close(key("asks.md"), cx);
  assert.deepEqual(JSON.parse(localStorage.getItem("open")), [key("report.md")]);
  assert.equal(here1.active, key("report.md"));
});

test("a link to a section jumps to its heading, and one to nothing goes nowhere", async () => {
  const { docs, cx } = await open(DOCS, here);
  docs.show(key("asks.md"), cx);
  const jumps = [];
  docs.jump = (doc, at) => jumps.push(doc.blocks[at].text);
  docs.openLink("#two", docs.doc())(cx);
  docs.openLink("#nowhere", docs.doc())(cx);

  assert.deepEqual(jumps, ["Two"]);
  assert.deepEqual(host.ran, []);
});

test("in a narrow pane the filter box goes away only while it's empty", async () => {
  const { docs, draw } = await open(DOCS, { ...here });
  docs.width = 500;
  assert.equal(find(draw(), "find"), null);
  docs.query = "report";
  assert.ok(find(draw(), "find"));
});

test("a redrawn image gets a new copy while the old one stays for a page still drawing it", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "tc-docs-")).replace(/\\/g, "/");
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  await open(DOCS, { appHome: `${dir}/app` });
  const { copyImage } = await loadMod("tc-docs/store.js");
  const at = (copy) => `${dir}/app/${copy.path}`;

  await assert.rejects(copyImage("shot.png", `${dir}/doc.md`));
  writeFileSync(`${dir}/shot.png`, "one");
  const [a, b] = await Promise.all([copyImage("shot.png", `${dir}/doc.md`), copyImage("./shot.png", `${dir}/doc.md`)]);
  assert.equal(a.path, b.path);

  writeFileSync(`${dir}/shot.png`, "two");
  const redrawn = await copyImage("shot.png", `${dir}/doc.md`);
  assert.notEqual(redrawn.path, a.path);
  assert.ok(existsSync(at(a)) && existsSync(at(redrawn)));
});

test("an image on another computer isn't fetched by opening a doc", async () => {
  await open();
  const { copyImage } = await loadMod("tc-docs/store.js");
  for (const src of ["//host/share/x.png", "\\\\host\\share\\x.png", "https://host/x.png"]) assert.equal(await copyImage(src, `${PLANS}/a.md`), null, src);
});

test("an image that wasn't there yet is looked for again on the next load, and when its doc is shown", async () => {
  const { docs, cx } = await open({ "a.md": "# A\n\n![shot](shot.png)\n" }, here);
  const doc = docs.doc(key("a.md")), id = `${doc.key}|shot.png`;
  docs.images.set(id, { hash: doc.hash });
  await docs.load(cx);
  assert.equal(docs.images.get(id).hash, null);

  docs.images.set(id, { hash: doc.hash, path: "docs-images/old.png" });
  docs.show(doc.key, cx);
  assert.deepEqual(docs.images.get(id), { hash: null, path: "docs-images/old.png" });
});

test("a doc closed in another space stays in the page that shows it, and a page opened later still draws", async () => {
  const { docs: a, cx } = await open(DOCS, here);
  const { docs: b } = await page();
  for (const name of ["asks.md", "report.md"]) { a.show(key(name), cx); b.show(key(name), cx); }
  a.close(key("report.md"), cx);
  b.close(key("asks.md"), cx);
  assert.deepEqual([b.active, b.open], [key("report.md"), [key("report.md")]]);

  localStorage.setItem("open", "[]");
  localStorage.setItem("active", key("report.md"));
  const { docs, draw } = await page();
  assert.equal(docs.active, null);
  draw();
});

test("another doc opened over an enlarged image shows that doc, and close on the list opens nothing", async () => {
  const { docs, cx } = await open(DOCS, here);
  docs.show(key("asks.md"), cx);
  docs.zoomed = { path: "docs-images/a.png" };
  docs.show(key("report.md"), cx);
  assert.equal(docs.zoomed, null);

  docs.show(null, cx);
  docs.runCommand("close", cx);
  assert.equal(docs.active, null);
});

test("a click on a layer over the page goes no further", async () => {
  const { docs, draw, cx } = await open(DOCS, here);
  docs.show(key("asks.md"), cx);
  docs.width = 600;
  let stopped = 0;
  const event = { ...cx, stop_propagation() { stopped++; } };
  docs.contents = true;
  click(find(draw(), "contents-back"), event);
  docs.zoomed = { path: "docs-images/a.png", size: { width: 10, height: 10 } };
  click(find(draw(), "zoomed"), event);

  assert.deepEqual([docs.contents, docs.zoomed, stopped], [false, null, 2]);
});
