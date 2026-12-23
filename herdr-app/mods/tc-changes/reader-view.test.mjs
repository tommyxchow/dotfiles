// Reader in the panel, over a real checkout: git and the files are real, Herdr is the fake.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync, unlinkSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { host, loadMod, find, findAll, fontOf, kids, style, text, theme } from "../../test/fake-host.mjs";
const { textPx } = await loadMod("../shared/lines.js");

let root, home;
const git = (...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "core.autocrlf=false", "-c", "commit.gpgsign=false", ...args], { cwd: root, encoding: "utf8" });
const write = (path, body) => { mkdirSync(join(root, path, ".."), { recursive: true }); writeFileSync(join(root, path), body); };
const guide = ["# Guide", "It opens in the list.", "## Setup", "Run the installer once.", ...Array.from({ length: 6 }, (_, i) => `Paragraph ${i} ${"stays the same ".repeat(20)}.`)].join("\n\n") + "\n";
const code = Array.from({ length: 80 }, (_, i) => (i === 40 ? "export function save() {" : i > 40 && i < 50 ? `  step(${i});` : i === 50 ? "}" : `const a${i} = ${i};`)).join("\n") + "\n";

before(() => {
  const dir = realpathSync.native(mkdtempSync(join(tmpdir(), "reader-view-"))).replace(/\\/g, "/");
  root = `${dir}/api`; home = `${dir}/home`;
  mkdirSync(root);
  git("init", "-q", "-b", "main");
  write("guide.md", guide); write("save.js", code); write("old.js", "gone();\n");
  git("add", "."); git("commit", "-qm", "start"); git("update-ref", "refs/remotes/origin/main", "HEAD");
  git("switch", "-qc", "me/quick-save");
  write("guide.md", guide.replace("Run the installer once.", "Run the installer twice."));
  git("commit", "-qam", "docs: say to install twice\n\nOnce left a stale link.");
  write("save.js", code.replace("step(45);", "step(45, now);")); unlinkSync(join(root, "old.js"));
  git("commit", "-qam", "feat: save at once");
  write("notes.md", "# Notes\n\nNot committed.\n");
});
// Windows won't remove a folder a git still runs in.
const running = new Set();
after(async () => { while (running.size) await Promise.all(running); rmSync(join(root, ".."), { recursive: true, force: true, maxRetries: 5 }); });

const real = (_cmd, args, { cwd } = {}) => { const git = started(args, cwd); running.add(git); git.then(() => running.delete(git)); return git; };
const started = (args, cwd) => new Promise((resolve) => execFile("git", args, { cwd, encoding: "utf8", maxBuffer: 1e8 }, (error, stdout, stderr) => resolve({ code: error ? error.code ?? 1 : 0, stdout, stderr })));

// The panel over the checkout once it has loaded, with `gh` answering as told.
async function open({ width = 830, agent = {}, gh = async () => ({ code: 1, stdout: "", stderr: "" }), exec, ...state } = {}) {
  const asked = [];
  let busy = 0;
  const counted = async (work) => { busy++; try { return await work; } finally { busy--; } };
  host.reset({
    props: { bare: true }, home, focused: { terminal: "t1", cwd: root },
    terminals: [{ address: "t1", state: "live", agent: "claude-code", cwd: root, name: "quick-save", status: "idle", ...agent }],
    exec: (cmd, args, options) => { asked.push([cmd, ...args].join(" ")); return counted(exec ? exec(cmd, args, options) : cmd === "git" ? real(cmd, args, options) : cmd === "gh" ? gh() : { code: 1, stdout: "", stderr: "" }); },
    readTextFile: async (path) => { try { return readFileSync(path, "utf8"); } catch { return null; } },
    ...state,
  });
  const { default: Changes } = await loadMod("tc-changes/main.js"), panel = new Changes();
  const after = [], cx = { timer: { every() {}, after: (_ms, fn) => after.push(fn) }, notify() {}, stop_propagation() {}, focus_handle: () => ({ focus() {}, is_focused: () => false }), write_to_clipboard() {}, open_url: (url) => asked.push(`open ${url}`), sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms >= 1000 ? ms : Math.min(ms, 5)).unref()), spawn: (job) => { let done = false; Promise.resolve(job(cx)).finally(() => { done = true; }); return { is_done: () => done }; } };
  // Done once nothing has been out for a few turns: its loops for commands and the folder watch never end.
  const settle = async () => { for (let quiet = 0, i = 0; quiet < 4 && i < 1000; i++) { quiet = busy || panel.loading || !panel.root ? 0 : quiet + 1; await new Promise((resolve) => setTimeout(resolve, 5)); } };
  panel.init({ bare: true }, cx);
  panel.width = width; panel.reader.height = 1000;
  await settle();
  const draw = () => panel.render(cx), click = (id) => find(draw(), id).handlers.on_click({}, cx);
  // The text of the page's Markdown pieces, which the fake kit keeps as their source.
  const items = () => panel.reader.page.items, pieces = () => items().flatMap((item) => (item.blocks ? [item.blocks[item.index].text] : []));
  const measure = () => { draw(); for (const item of items()) panel.reader.page.heights.set(item.key, 100); };
  // Lets a fold that has started finish.
  const over = () => { after.splice(0).forEach((fn) => fn(cx)); draw(); };
  return { panel, cx, asked, settle, draw, click, items, pieces, measure, over };
}
const lines = (node) => findAll(node, (n) => /^line-.*(?<!-lit)$/.test(n.elementId ?? "")).map(text);

test("Changes opens in Reader, saying what the branch does and giving each file a line", async () => {
  const { draw } = await open(), page = draw();

  assert.match(text(page), /Quick save/);
  assert.match(text(find(page, "summary-source")), /^From 2 commit messages · 1 file also has uncommitted changes$/);
  assert.match(text(page), /Save at once\d+:\d\d[ap]mSay to install twice/);
  assert.deepEqual(lines(page), ["Mguide.mdSetup+1−1", "Anotes.mdNew+3", "Dold.jsDeleted−1", "Msave.jssave+1−1"]);
});

test("a file a link took the place of shows what went away and the link, in Reader and in List", async () => {
  // Without core.symlinks, a plain file under a link's mode in the index is one on every system.
  const link = (path) => { write(path, "guide.md"); git("update-index", "--cacheinfo", `120000,${git("hash-object", "-w", path).trim()},${path}`); };
  git("config", "core.symlinks", "false"); link("save.js");
  try {
    // A link reads as the file it leads to.
    const { panel, cx, settle, items } = await open({ readTextFile: async (path) => readFileSync(path.replace("save.js", "guide.md"), "utf8") });
    const own = items().filter((item) => item.path === "save.js" && item.rows).flatMap((item) => item.rows);
    assert.ok(own.some((row) => row.kind === "-" && row.text === "const a0 = 0;"));
    assert.deepEqual(own.filter((row) => row.kind === "+").map((row) => row.text), ["guide.md"]);

    panel.toList("save.js", null, cx); await settle();
    const rows = panel.rows.filter((row) => row.kind !== "@" && row.number !== undefined);
    assert.equal(rows.filter((row) => row.kind === "-").length, 80);
    assert.deepEqual(rows.filter((row) => row.kind !== "-").map((row) => row.kind + row.text), ["+guide.md"], "without git's header, or the other file's lines");
  } finally { git("reset", "-q", "--hard"); git("config", "--unset", "core.symlinks"); write("notes.md", "# Notes\n\nNot committed.\n"); }
});

test("a new link shows where it leads, not the words of the file there", async () => {
  write("rules.md", "guide.md"); git("config", "core.symlinks", "false");
  git("update-index", "--add", "--cacheinfo", `120000,${git("hash-object", "-w", "rules.md").trim()},rules.md`);
  try {
    const { items } = await open({ readTextFile: async (path) => readFileSync(path.replace("rules.md", "guide.md"), "utf8") });
    const own = items().filter((item) => item.path === "rules.md" && item.kind !== "file");
    assert.deepEqual(own.flatMap((item) => item.rows ?? [{ text: "a page" }]).filter((row) => row.number !== undefined || row.text === "a page").map((row) => row.text), ["guide.md"]);
  } finally { git("reset", "-q", "--hard"); git("config", "--unset", "core.symlinks"); write("notes.md", "# Notes\n\nNot committed.\n"); }
});

test("List shows only the file asked for where a folder took its name", async () => {
  unlinkSync(join(root, "save.js")); write("save.js/deep.txt", "deep one\n"); git("add", "save.js");
  try {
    const { panel, cx, settle } = await open();
    panel.toList("save.js", null, cx); await settle();
    panel.reveal(cx); await settle();
    const rows = panel.rows.filter((row) => row.number !== undefined);
    assert.equal(rows.length, 80); assert.ok(rows.every((row) => row.kind === "-"), "without the folder's own files");
  } finally { git("reset", "-q", "--hard"); write("notes.md", "# Notes\n\nNot committed.\n"); }
});

test("a file's row and bar say its path only where it isn't all there, and a row its note only where that's cut", async () => {
  const { draw } = await open(), page = draw();
  assert.equal(find(page, "line-guide.md").tip, undefined, "its note is on the row");
  assert.equal(find(page, "band-guide.md").tip, undefined);
});

test("half a screen is drawn past the view, and on a tall window at most 400px", async () => {
  const { panel, measure } = await open(), { reader } = panel, { page } = reader;
  measure();
  // 100px items, one after another, so what's drawn can be counted.
  page.items = Array.from({ length: 80 }, (_, i) => ({ key: `item-${i}`, kind: "code" }));
  for (const item of page.items) page.heights.set(item.key, 100);
  const past = (tall) => { reader.height = tall; const near = reader.nearby(640, 3000), first = near.indexOf(true), last = near.lastIndexOf(true) + 1, tops = reader.tops(); return [3000 - tops[first], tops[last] - 3000 - tall]; };
  for (const [tall, most] of [[600, 300], [2000, 400]]) for (const by of past(tall)) assert.ok(by >= most && by <= most + 100, `${by} past ${tall}`);
});

test("the files' totals end the heading, in the columns of the numbers they add up", async () => {
  const { draw } = await open(), page = draw();
  const widths = (node) => findAll(node, (n) => /^[+−]\d+$/.test(text(n)) && style(n, "w")).map((n) => style(n, "w"));
  const heading = findAll(page, (n) => /^4 files[+]\d+−\d+$/.test(text(n))).at(-1);

  assert.ok(heading, "the count, then the totals");
  assert.equal(widths(heading).length, 2);
  assert.deepEqual(widths(heading), widths(find(page, "line-guide.md")));
});

test("a branch with nothing committed is titled for the branch, and only Uncommitted says uncommitted", async () => {
  git("update-ref", "refs/remotes/origin/main", "HEAD");
  try {
    const { panel, draw, settle, cx } = await open();
    assert.match(text(draw()), /Quick save/);
    assert.doesNotMatch(text(draw()), /Uncommitted changes/);
    panel.setOption("compare", "uncommitted", cx); await settle();
    assert.match(text(draw()), /Uncommitted changes/);
  } finally { git("update-ref", "refs/remotes/origin/main", "main"); }
});

test("a page takes the readable width until it's asked for the whole one, and the panel's other view doesn't follow", async () => {
  const { panel, draw, click } = await open({ width: 1200 });
  assert.equal(panel.reader.across().column, 640);
  assert.equal(find(draw(), "changes-width").tip, "Full width");

  click("changes-width");
  assert.equal(panel.reader.across().column, 1200 - 72);
  assert.deepEqual([panel.wide("reader"), panel.wide("list")], [true, true]);
  click("changes-width");
  assert.deepEqual([panel.wide("reader"), panel.wide("list")], [false, true]);
});

test("in a panel no wider than the page, there's no width to switch", async () => {
  const { draw } = await open({ width: 700 });
  assert.equal(find(draw(), "changes-width"), null);
});

test("the width switch is in the header or, with no room there, in the View menu, and never in both", async () => {
  const { panel, draw, cx } = await open({ width: 720 });
  find(draw(), "view-menu").handlers.on_open_change(true, cx);
  const places = new Set();
  for (let taken = 0; taken < 300; taken += 10) {
    panel.planPx = () => ({ plan: taken, planCount: 0 }); // The header's other parts, a little wider each time.
    const page = draw(), row = find(page, "full-width"), button = find(page, "changes-width");
    assert.equal(Boolean(row), !button, `${taken}px taken`);
    places.add(row ? "menu" : "header");
    if (row && !panel.wide("reader")) { row.handlers.on_click({}, cx); assert.equal(panel.wide("reader"), true); }
  }
  assert.deepEqual([...places].sort(), ["header", "menu"]);
});

test("a narrow page's viewed count leaves before it pushes the totals out", async () => {
  const { panel, draw } = await open();
  panel.files[0].viewed = true;
  assert.match(text(draw()), /4 files1 viewed\+/);
  for (const file of panel.reader.page.files) Object.assign(file, { add: 40000, del: 40000 });
  panel.width = 280;
  assert.match(text(draw()), /4 files\+160,000/);
});

test("a file's name shows whole while its line has room, and an empty note takes none", async () => {
  const { panel } = await open(), t = theme(), long = "customer-email-address-verification-banner-for-invoices.tsx";
  panel.reader.names.set("guide.md", long);
  const name = (column) => findAll(panel.reader.fileLines(t, column), (node) => text(node) === long && style(node, "max_w"))[0];
  assert.ok(textPx(long, 13) > 640 * 0.45, "longer than its usual share");
  assert.ok(style(name(640), "max_w") >= textPx(long, 13), `${style(name(640), "max_w")}px for ${textPx(long, 13)}px`);
  const line = findAll(panel.reader.fileLines(t, 244), (node) => node.elementId === "line-guide.md")[0];
  assert.equal(findAll(line, (node) => style(node, "flex_1"))[0] && style(findAll(line, (node) => style(node, "flex_1"))[0], "ml"), -10, "the empty note gives back the gap before it");
});

test("a deleted file's bar stands as far from the file above as any other", async () => {
  const { panel } = await open(), t = theme(), band = (alone, close) => style(panel.reader.fileBand({ path: "old.js", file: { path: "old.js", status: "D", add: 0, del: 1 }, alone, close, note: alone ? "Deleted" : "" }, t, 640), "pt");
  assert.equal(band(true, false), band(false, false));
  assert.ok(band(true, true) < band(true, false), "two in a row stay a list");
});

test("a narrow bar drops its counts before they'd cut the file's name, however long they are", async () => {
  const { panel } = await open(), t = theme(), band = (add) => panel.reader.fileBand({ path: "guide.md", file: { path: "guide.md", status: "M", add, del: add }, alone: false }, t, 250);
  assert.match(text(band(6)), /guide\.md\+6−6$/);
  assert.match(text(band(30000)), /guide\.md$/);
});

test("in Serif the page's running text is set in it, and its file rows and captions aren't", async () => {
  const { panel, draw } = await open({ layoutOptions: { docs_font: "libron" } }), page = draw();

  assert.equal(fontOf(page, panel.reader.page.summary.title), "Literata");
  assert.equal(fontOf(page, "save.js"), "Allo TT");
  assert.equal(fontOf(page, /^Line \d+$/), "Allo TT", "the caption over a piece of code too");
});

test("a doc's change shows as its page, old words above new, and code under the function it's in", async () => {
  const { items, draw } = await open();
  const of = (path) => items().filter((item) => item.path === path).map((item) => item.kind);

  assert.deepEqual(of("guide.md"), ["file", "fold", "piece", "old", "piece", "fold"]);
  assert.deepEqual(of("old.js"), ["file"], "a deleted file is one line");
  assert.deepEqual(of("save.js"), ["file", "code"]);
  assert.match(text(draw()), /Run the installer once\./);
  assert.match(text(draw()), /Line 44save/);
});

test("a commit's own words open under it", async () => {
  const { panel, draw, click, items, over } = await open(), { key } = items().find((item) => item.commit?.body), box = () => find(draw(), `reader-${key}-fold`), says = () => items().some((item) => item.blocks?.[item.index].text === "Once left a stale link.");
  assert.doesNotMatch(text(draw()), /Once left a stale link/);

  click(`row-${key}`);
  assert.match(text(box()), /^Once left a stale link\.$/, "only what the press added moves");
  assert.equal(style(box(), "h"), 0);
  over();
  assert.equal(box(), null, "then it's part of the page");
  assert.ok(says());

  const { opened } = panel.reader.page;
  panel.reader.page.heights.set(items().find((item) => item.key.startsWith(`${key}|body`)).key, 60);
  click(`row-${key}`);
  assert.equal(style(box(), "h"), 60, "still there while it closes, from its height");
  click(`row-${key}`);
  over();
  assert.ok(says() && opened.has(key), "turned around halfway, it's open");
  click(`row-${key}`); over();
  assert.ok(!says() && !opened.has(key));
});

test("hidden lines open under their button though the page says the same words further down", async () => {
  const again = `Paragraph 2 ${"stays the same ".repeat(20)}.`, was = readFileSync(join(root, "guide.md"), "utf8");
  write("guide.md", `${was}\n${again}\n`);
  try {
    const { draw, click, items, over, panel } = await open(), fold = items().filter((item) => item.path === "guide.md" && item.kind === "fold").at(-1), box = () => find(draw(), `reader-${fold.foldKey}-fold`);
    const page = () => kids(find(draw(), `reader-${panel.reader.page.id}`)).map((el) => el.elementId ?? ""), at = (ids) => ids.findIndex((id) => id.endsWith(`|${fold.key}`));
    click(`fold-${fold.key}`);
    const ids = page();
    assert.equal(ids[at(ids) + 1], `reader-${fold.foldKey}-fold`);
    assert.equal(text(box()).match(/Paragraph \d/g).join(), [0, 1, 2, 3, 4, 5].map((n) => `Paragraph ${n}`).join());
    over();
    assert.equal(box(), null);
  } finally { write("guide.md", was); git("status"); } // Or the next test's git takes the file for a changed one.
});

test("what's under hidden lines taller than the view is drawn while they close", async () => {
  const { panel, draw, click, items, over, measure } = await open();
  measure();
  const fold = items().filter((item) => item.path === "guide.md" && item.kind === "fold").at(-1), next = items()[items().indexOf(fold) + 1], under = () => find(draw(), `item-${panel.reader.page.id}|${next.key}`), had = new Set(items().map((item) => item.key));
  click(`fold-${fold.key}`); over();
  for (const item of items()) if (!had.has(item.key)) panel.reader.page.heights.set(item.key, 900);
  draw();
  assert.equal(under(), null, "out of sight");
  click(`fold-${fold.key}`);
  assert.ok(under());
  const inside = findAll(find(draw(), `reader-${fold.foldKey}-fold`), (n) => n.elementId?.startsWith("item-")).length;
  assert.ok(inside > 0 && inside < items().length - had.size, `not all that closes, which can be a whole file: ${inside}`);
});

test("two things closed one right after the other each fold only their own words", async () => {
  const { draw, click, items, over, measure } = await open(), at = () => items().map((item) => item.key), was = at();
  const { key } = items().find((item) => item.commit?.body), fold = items().filter((item) => item.path === "guide.md" && item.kind === "fold").at(-1);
  click(`row-${key}`); over(); click(`fold-${fold.key}`); over(); measure();
  click(`row-${key}`); click(`fold-${fold.key}`);
  assert.doesNotMatch(text(draw()), /Once left a stale link/, "the first is gone, not under the second");
  assert.match(text(find(draw(), `reader-${fold.foldKey}-fold`)), /^Paragraph 0/);
  over();
  assert.deepEqual(at(), was);
});

test("a pushed branch's pull request speaks for it, and a branch that was never pushed isn't asked about", async () => {
  const gh = async () => ({ code: 0, stdout: JSON.stringify({ number: 12, title: "Quick save", body: "Saves without a dialog.", url: "https://example.com/pull/12" }), stderr: "" });
  const loose = await open({ gh });
  assert.ok(!loose.asked.some((line) => line.startsWith("gh ")));

  git("config", "branch.me/quick-save.remote", "origin"); git("config", "branch.me/quick-save.merge", "refs/heads/me/quick-save");
  git("config", "remote.origin.url", "https://example.com/x.git"); git("config", "remote.origin.fetch", "+refs/heads/*:refs/remotes/origin/*");
  git("update-ref", "refs/remotes/origin/me/quick-save", "HEAD");
  try {
    git("config", "branch.me/quick-save.merge", "refs/heads/main");
    assert.ok(!(await open({ gh })).asked.some((line) => line.startsWith("gh ")), "it tracks the branch it was cut from");
    git("config", "branch.me/quick-save.merge", "refs/heads/me/quick-save");
    const { draw, click, asked, pieces } = await open({ gh });
    assert.match(text(draw()), /Quick saveFrom pull request #12/);
    assert.equal(pieces()[0], "Saves without a dialog.");
    click("summary-source");
    assert.equal(asked.at(-1), "open https://example.com/pull/12");
  } finally { git("config", "--remove-section", "branch.me/quick-save"); git("update-ref", "-d", "refs/remotes/origin/me/quick-save"); }
});

test("uncommitted work is told by what its session last said, and by its files alone when that's older", async () => {
  const said = (at) => {
    mkdirSync(`${home}/.claude/sessions`, { recursive: true });
    writeFileSync(`${home}/.claude/sessions/4242.json`, JSON.stringify({ sessionId: "abc-1", cwd: root }));
    const folder = `${home}/.claude/projects/${root.replace(/[^A-Za-z0-9]/g, "-")}`;
    mkdirSync(folder, { recursive: true });
    writeFileSync(`${folder}/abc-1.jsonl`, JSON.stringify({ type: "assistant", timestamp: new Date(at).toISOString(), message: { stop_reason: "end_turn", content: [{ type: "text", text: "The notes are in. Nothing else changed." }] } }) + "\n");
  };
  const shown = async () => (await open({ localStorage: { options: JSON.stringify({ compare: "uncommitted" }) }, hc: async () => ({ code: 0, stdout: JSON.stringify({ foreground: { pid: 4242 } }), stderr: "" }) }));

  said(Date.now());
  const told = await shown();
  assert.match(text(told.draw()), /Uncommitted changesFrom what quick-save last said, \d+:\d\d[ap]m/);
  assert.equal(told.pieces()[0], "The notes are in. Nothing else changed.");
  said(Date.now() - 86400000);
  assert.match(text((await shown()).draw()), /Uncommitted changesNo commit or pull request describes this yet1 file/);
});

test("focus moving to another session in the folder tells what that one said, though the first one's answer comes late", async () => {
  const folder = `${home}/.claude/projects/${root.replace(/[^A-Za-z0-9]/g, "-")}`;
  mkdirSync(`${home}/.claude/sessions`, { recursive: true }); mkdirSync(folder, { recursive: true });
  for (const [pid, id, words] of [[1, "one", "The first is in."], [2, "two", "The second is in."]]) {
    writeFileSync(`${home}/.claude/sessions/${pid}.json`, JSON.stringify({ sessionId: id, cwd: root }));
    writeFileSync(`${folder}/${id}.jsonl`, JSON.stringify({ type: "assistant", timestamp: new Date().toISOString(), message: { stop_reason: "end_turn", content: [{ type: "text", text: words }] } }) + "\n");
  }
  let slow = null;
  const { panel, cx, draw, settle, pieces } = await open({
    localStorage: { options: JSON.stringify({ compare: "uncommitted" }) },
    terminals: ["t1", "t2"].map((address) => ({ address, state: "live", agent: "claude-code", cwd: root, name: address, status: "idle" })),
    hc: async ([, address]) => { if (address === "t1") await slow; return { code: 0, stdout: JSON.stringify({ foreground: { pid: Number(address.slice(1)) } }), stderr: "" }; },
  });
  const focus = async (terminal) => { host.state.focused = { terminal, cwd: root }; draw(); await settle(); draw(); };
  assert.equal(pieces()[0], "The first is in.");
  await focus("t2");
  assert.equal(pieces()[0], "The second is in.");
  assert.match(text(find(draw(), "summary-source")), /^From what t2 last said/);

  let letGo;
  slow = new Promise((resolve) => { letGo = resolve; });
  await focus("t1"); panel.refresh(cx, true);
  await new Promise((resolve) => setTimeout(resolve, 300));
  host.state.focused = { terminal: "t2", cwd: root }; draw();
  letGo(); await settle(); draw(); await settle();
  assert.equal(pieces()[0], "The second is in.", "the first one's late answer is dropped");
});

test("a session switched to as the first one's words are read, then left, isn't quoted for the first", async () => {
  const folder = `${home}/.claude/projects/${root.replace(/[^A-Za-z0-9]/g, "-")}`;
  mkdirSync(`${home}/.claude/sessions`, { recursive: true }); mkdirSync(folder, { recursive: true });
  for (const [pid, id, words] of [[1, "one", "The first is in."], [2, "two", "The second is in."]]) {
    writeFileSync(`${home}/.claude/sessions/${pid}.json`, JSON.stringify({ sessionId: id, cwd: root }));
    writeFileSync(`${folder}/${id}.jsonl`, JSON.stringify({ type: "assistant", timestamp: new Date().toISOString(), message: { stop_reason: "end_turn", content: [{ type: "text", text: words }] } }) + "\n");
  }
  let slow = null;
  const { panel, cx, draw, settle, pieces } = await open({
    localStorage: { options: JSON.stringify({ compare: "uncommitted" }) },
    terminals: ["t1", "t2"].map((address) => ({ address, state: "live", agent: "claude-code", cwd: root, name: address, status: "idle" })),
    exec: async (cmd, args, options) => { if (cmd !== "git") return { code: 1, stdout: "", stderr: "" }; if (args.includes("log")) await slow; return real(cmd, args, options); },
    hc: async ([, address]) => ({ code: 0, stdout: JSON.stringify({ foreground: { pid: Number(address.slice(1)) } }), stderr: "" }),
  });
  assert.equal(pieces()[0], "The first is in.");
  let letGo;
  slow = new Promise((resolve) => { letGo = resolve; });
  panel.refresh(cx, true);
  await new Promise((resolve) => setTimeout(resolve, 300));
  host.state.focused = { terminal: "t2", cwd: root };
  letGo(); slow = null; await settle();
  assert.equal(pieces()[0], "The second is in.");
  host.state.focused = { terminal: "t1", cwd: root }; draw(); await settle(); draw();
  assert.equal(pieces()[0], "The first is in.");
});

test("with every change taken back, Reader says so though a filter is left over from List, and List does too", async () => {
  const names = Array.from({ length: 10 }, (_, i) => `n${i}.txt`), notes = readFileSync(join(root, "notes.md"), "utf8");
  for (const name of names) write(name, "x\n");
  try {
    const { panel, cx, settle, draw } = await open({ localStorage: { options: JSON.stringify({ compare: "uncommitted" }) } });
    panel.filter = "n1";
    for (const name of [...names, "notes.md"]) unlinkSync(join(root, name));
    panel.refresh(cx, true); await settle();
    assert.match(text(draw()), /No uncommitted changes/);
    assert.doesNotMatch(text(draw()), /Loading changes/);
    panel.setView("list");
    assert.match(text(draw()), /No uncommitted changes/);
  } finally { write("notes.md", notes); for (const name of names) rmSync(join(root, name), { force: true }); }
});

test("a page that couldn't be made says what went wrong rather than loading forever", async () => {
  const { panel, cx, settle, draw } = await open();
  panel.reader.clear(); panel.reader.load = async () => { throw new Error("out of memory"); };
  panel.loadReader(panel.context, cx); await settle();
  assert.match(text(draw()), /out of memory/);
});

test("Reader is at its top again after List was put on the first file's first line", async () => {
  const { panel, cx, settle, draw, measure } = await open(), { reader } = panel;
  measure();
  reader.goTo("save.js"); draw();
  panel.showView("list", cx); await settle();
  panel.pick("guide.md", cx); await settle();
  panel.showView("reader", cx); await settle(); draw();
  assert.equal(reader.reading(), 0);
  assert.equal(reader.place(), null, "in the summary, not still at the file read before");
});

test("a look at List and back leaves Reader where it was in the first file, unless List went to that file's top", async () => {
  const { panel, cx, settle, draw, measure } = await open(), { reader } = panel;
  measure();
  reader.goTo("guide.md", 7); draw();
  const at = reader.reading();
  assert.ok(at > 0);
  for (const wait of [settle, () => {}]) {
    panel.showView("list", cx); await wait();
    panel.showView("reader", cx); await settle(); draw();
    assert.equal(reader.reading(), at);
  }
  panel.showView("list", cx); await settle();
  panel.visibleRows = () => [0, 1]; // Scrolled up from that line.
  panel.showView("reader", cx); await settle(); draw();
  assert.equal(reader.reading(), 0);
});

test("List opens the file being read at that line, and Reader comes back to it", async () => {
  const { panel, cx, click, settle, measure, items, draw } = await open();
  measure();
  panel.reader.goTo("save.js", 46); draw();
  click("view-list"); await settle();

  assert.equal(panel.open, "save.js");
  assert.equal(panel.rows.at(panel.diffScroll.scrolledTo.at(-1)).number, 44, "where the part starts");
  assert.deepEqual(host.state.shared["tc-changes.lists"], ["t1"], "this session keeps List");

  click("view-reader"); await settle(); draw();
  assert.deepEqual(host.state.shared["tc-changes.lists"], []);
  assert.equal(items()[panel.reader.reading()].path, "save.js");

  click("view-list"); await settle();
  panel.pick("notes.md", cx); await settle();
  click("view-reader"); await settle(); draw();
  assert.equal(items()[panel.reader.reading()].path, "notes.md", "a file picked in List is the one Reader opens at");
});

test("another session still opens in Reader, and one that ended is forgotten", async () => {
  const { panel, cx } = await open({ shared: { "tc-changes.lists": ["t9"] } });
  panel.toList("save.js", null, cx);

  assert.deepEqual(host.state.shared["tc-changes.lists"], ["t1"]);
  host.state.focused = { terminal: "t2", cwd: root };
  host.state.terminals.push({ address: "t2", state: "live", agent: "claude-code", cwd: root, name: "other", status: "idle" });
  assert.equal(panel.view(), "reader");
});

test("the floating bar counts the changes, and ticking one off goes to the next file", async () => {
  const { panel, draw, click, measure, settle, items } = await open();
  measure();
  assert.equal(find(draw(), "reader-bar"), null, "the summary needs no bar");

  panel.reader.stepChange(1);
  assert.match(text(find(draw(), "reader-bar")), /^1 of 4 changesViewed, next file$/);
  const wide = style(find(draw(), "viewed-next"), "w");
  click("viewed-next"); await settle(); draw();

  assert.equal(panel.files.find((file) => file.path === "guide.md").viewed, true);
  assert.equal(items()[panel.reader.reading()].path, "notes.md");
  for (let i = 0; i < 3; i++) { click("viewed-next"); await settle(); draw(); }
  assert.ok(panel.files.every((file) => file.viewed));
  assert.match(text(find(draw(), "reader-bar")), /All viewed$/);
  panel.files.find((file) => file.path !== panel.reader.place().path).viewed = false;
  assert.match(text(find(draw(), "viewed-next")), /^Next file$/);
  assert.ok(wide > 0);
  assert.equal(style(find(draw(), "viewed-next"), "w"), wide, "its arrows stay where they were");
});

// A panel whose first hash of a new file waits until it's let go.
async function openHashing(state) {
  let letGo;
  const held = new Promise((resolve) => { letGo = resolve; });
  const exec = async (cmd, args, options) => { if (cmd !== "git") return { code: 1, stdout: "", stderr: "" }; if (args.includes("hash-object")) await held; return real(cmd, args, options); };
  return { ...await open({ exec, ...state }), letGo };
}
const markedIn = (compare) => Object.keys(JSON.parse(host.state.localStorage?.[`viewed::${root}:${compare}`] ?? localStorage.getItem(`viewed::${root}:${compare}`) ?? "{}"));

test("ticking off a new file doesn't pull back a reader who has gone on since", async () => {
  const { panel, cx, draw, click, measure, settle, letGo } = await openHashing(), { reader } = panel;
  measure();
  reader.goTo("notes.md"); draw(); click("viewed-next");
  reader.goTo("guide.md"); draw();
  letGo(); await settle(); draw();
  assert.equal(panel.files.find((file) => file.path === "notes.md").viewed, true);
  assert.equal(reader.place().path, "guide.md");

  panel.toggleViewed(cx, panel.files.find((file) => file.path === "notes.md"));
  reader.goTo("notes.md"); draw(); click("viewed-next"); await settle(); draw();
  assert.equal(reader.place().path, "old.js", "one who stayed goes on to the next");
});

test("a file ticked off just before a switch of what's compared is viewed in the comparison it was ticked in", async () => {
  const { panel, cx, draw, click, measure, settle, letGo } = await openHashing(), { reader } = panel;
  measure();
  reader.goTo("notes.md"); draw(); click("viewed-next");
  panel.setOption("compare", "uncommitted", cx);
  letGo(); await settle();
  assert.deepEqual([markedIn("branch"), markedIn("uncommitted")], [["notes.md"], []]);
  assert.equal(panel.files.find((file) => file.path === "notes.md").viewed, false);
});

test("the count on a file's bar is that file's first change, the last file's included", async () => {
  const { panel, draw, measure, items } = await open(), { reader } = panel, counts = [];
  measure();
  for (const _file of panel.files) {
    reader.stepFile(1); draw();
    counts.push([items()[reader.reading()].path, reader.changeAt() + 1]);
  }

  assert.deepEqual(counts, [["guide.md", 1], ["notes.md", 2], ["old.js", 3], ["save.js", 4]]);
});

test("a step past the last change goes back to the first", async () => {
  const { panel, draw, measure } = await open();
  measure();
  panel.reader.stepChange(-1); draw();
  assert.equal(panel.reader.changeAt(), 3);
  panel.reader.stepChange(1); draw();
  assert.equal(panel.reader.changeAt(), 0);
});

test("a change made while reading leaves the words on screen where they are", async () => {
  const { panel, cx, draw, measure, settle, items } = await open(), { reader } = panel;
  measure();
  const { scroll } = reader.page, at = items().findIndex((item) => item.path === "guide.md" && item.kind === "old");
  scroll.y = at * 100 - 100;
  write("aaa.md", "# First\n\nNow on top.\n");
  try {
    panel.refresh(cx, true); await settle();
    measure(); reader.held.moved = true;
    const page = draw(), now = items().findIndex((item) => item.path === "guide.md" && item.kind === "old");
    assert.ok(now > at, "there is more above it");
    assert.equal(style(find(page, "scroll-anchor"), "top"), now * 100 - 100);
  } finally { unlinkSync(join(root, "aaa.md")); }
});

test("a refresh that finds the same changes draws the same page", async () => {
  const { panel, cx, settle } = await open(), before = panel.reader.page.sections.get("guide.md");
  panel.refresh(cx, true); await settle();

  assert.equal(panel.reader.page.sections.get("guide.md"), before);
});

test("a commit that changes only the words around what's left uncommitted shows them on the page", async () => {
  const start = git("rev-parse", "HEAD").trim(), was = readFileSync(join(root, "guide.md"), "utf8"), edited = (text) => text.replace("Paragraph 5 stays", "Paragraph 5 now stays");
  write("guide.md", edited(was));
  try {
    const { panel, cx, settle, pieces } = await open({ localStorage: { options: JSON.stringify({ compare: "uncommitted" }) } });
    panel.reader.page.opened.add(panel.reader.page.items.find((item) => item.kind === "fold").foldKey); panel.reader.compose();
    assert.ok(pieces().includes("Setup"));
    const renamed = was.replace("## Setup", "## Installing");
    write("guide.md", renamed); git("commit", "-qam", "docs: rename a heading"); write("guide.md", edited(renamed));
    panel.refresh(cx, true); await settle();
    panel.reader.page.opened.add(panel.reader.page.items.find((item) => item.kind === "fold").foldKey); panel.reader.compose();
    assert.ok(pieces().includes("Installing"), pieces().slice(0, 4).join(" | "));
  } finally { git("reset", "-q", "--hard", start); }
});

test("a file that couldn't be read is read again at the next refresh, an empty one too", async () => {
  let locked = true;
  write("empty.txt", "");
  try {
    const { panel, cx, settle, draw } = await open({ readTextFile: async (path) => { if (locked && /guide\.md$|empty\.txt$/.test(path)) return null; try { return readFileSync(path, "utf8"); } catch { return null; } } });
    const line = (name) => lines(draw()).find((each) => each.includes(name));
    assert.equal(panel.reader.page.sections.get("guide.md").page, undefined, "its changed lines stand in for the page");
    assert.match(line("empty.txt"), /Couldn't be read/);
    locked = false;
    panel.refresh(cx, true); await settle();
    assert.ok(panel.reader.page.sections.get("guide.md").page);
    assert.match(line("empty.txt"), /Empty/);
  } finally { unlinkSync(join(root, "empty.txt")); }
});

test("a comment opens in List, where its card is", async () => {
  const { panel, cx, settle } = await open();
  panel.openComment({ id: "c1", path: "save.js", lines: "46", marks: ["+46"], quote: ["+  step(45, now);"], text: "Why?" }, cx);
  await settle();

  assert.equal(panel.view(), "list");
  assert.equal(panel.open, "save.js");
});

test("only what's near the view is drawn once every item has been measured", async () => {
  const { panel, draw, measure } = await open();
  measure(); panel.reader.height = 100; panel.reader.page.heights.forEach((_h, key, map) => map.set(key, 1000));
  const drawn = findAll(draw(), (n) => String(n.elementId ?? "").startsWith("item-"));

  assert.ok(drawn.length > 0 && drawn.length <= 3, `${drawn.length} drawn`);

  const children = kids(find(draw(), `reader-${panel.reader.page.id}`)), empty = children.filter((n) => !n.elementId);
  assert.ok(children.length <= drawn.length + 4, `${children.length} children: the rest share an empty one on either side`);
  assert.equal(empty.reduce((sum, n) => sum + (style(n, "h") ?? 0), 0) - 96, (panel.reader.page.items.length - drawn.length) * 1000, "as tall as they were");
});

test("a step of a scroll draws only what's near it, and what's out of sight is measured once the page holds still", async (ctx) => {
  ctx.mock.method(performance, "now", () => 0); // A busy PC runs out the time for one draw, which then leaves pieces out.
  const { panel: { reader }, cx, draw, measure } = await open(), drawn = () => findAll(draw(), (n) => String(n.elementId ?? "").startsWith("item-")).length;
  measure(); reader.height = 100; reader.page.heights.forEach((_h, key, map) => map.set(key, 1000)); reader.page.measured.clear();
  reader.scrolled(cx);
  assert.ok(drawn() <= 3);
  reader.scrolledAt = 0;
  assert.equal(drawn(), reader.page.items.length);

  const tops = reader.tops();
  assert.equal(reader.tops(), tops, "added up once");
  reader.page.heights.set(reader.page.items[0].key, 900);
  assert.equal(reader.tops().at(-1), tops.at(-1) - 100);
});

test("folded taken-out text is taken for the one row it shows, so a fast scroll doesn't reach a gap", async () => {
  const { panel: { reader } } = await open(), gone = (more) => reader.heightOf({ key: "new", kind: "gone", count: 12, text: "words ".repeat(230), ...more });
  assert.equal(gone(), 48);
  assert.ok(gone({ open: true }) > 400, "opened, it's as tall as its words");
  assert.ok(gone({ count: 2, text: "Two lines." }) < 48, "a line or two shows as it is");
});

test("another serif picked in Settings measures the whole page again", async (ctx) => {
  ctx.mock.method(performance, "now", () => 0); // A busy PC runs out the time for one draw, which then leaves pieces out.
  const { panel, draw, measure } = await open({ layoutOptions: { docs_font: "libron" } });
  measure(); panel.reader.height = 100; panel.reader.page.heights.forEach((_h, key, map) => map.set(key, 1000));
  const drawn = () => findAll(draw(), (n) => String(n.elementId ?? "").startsWith("item-")).length, near = drawn();
  host.state.layoutOptions = { docs_font: "libron", docs_serif: "plex" };

  assert.ok(near < panel.reader.page.items.length);
  assert.equal(drawn(), panel.reader.page.items.length);
});

test("a comment on the first file opens List with its lines, though Reader never loaded them", async () => {
  const { panel, cx, settle } = await open(), first = panel.open;
  panel.openComment({ id: "c1", path: first, lines: "7", marks: ["+7"], quote: ["+x"], text: "Why?" }, cx);
  await settle();

  assert.equal(panel.open, first);
  assert.ok(panel.rows.length > 0);
});

test("focus moving between two sessions in one folder shows each one's view, loaded", async () => {
  const { panel, settle, draw } = await open({ terminals: ["t1", "t2"].map((address) => ({ address, state: "live", agent: "claude-code", cwd: root, name: address, status: "idle" })), shared: { "tc-changes.lists": ["t2"] } });
  const focus = async (terminal) => { host.state.focused = { terminal, cwd: root }; draw(); await settle(); return draw(); };
  await focus("t2");
  assert.equal(panel.view(), "list");
  assert.ok(panel.rows.length > 0);
  assert.match(text(await focus("t1")), /Quick save/);
});

test("a comment half typed in List is still there after a look at Reader", async () => {
  const { panel, cx, settle } = await open();
  panel.showView("list", cx); await settle();
  panel.setDraft("Half typed");
  panel.showView("reader", cx); await settle();
  assert.equal(panel.draft, "Half typed");
});

test("a git answer that never came is said to be unread, and keeps what was there", async () => {
  let broken = true;
  const exec = (cmd, args, options) => (cmd !== "git" ? Promise.resolve({ code: 1, stdout: "", stderr: "" }) : broken && args.includes("--src-prefix=a/") ? Promise.resolve({ code: 128, stdout: "", stderr: "" }) : real(cmd, args, options));
  const { panel, cx, settle, draw } = await open({ exec }), refresh = async () => { panel.refresh(cx); await settle(); return lines(draw()).find((line) => line.includes("save.js")); };

  assert.match(await refresh(), /Couldn't be read/);
  broken = false;
  assert.match(await refresh(), /save/);
  broken = true;
  assert.doesNotMatch(await refresh(), /Couldn't/);
});

test("a file added while reading neither breaks a draw nor moves which file gets ticked", async () => {
  const { panel, cx, settle, draw, measure } = await open();
  measure();
  panel.reader.goTo("save.js"); draw();
  write("a-first.md", "# First\n");
  try {
    panel.refresh(cx);
    for (let i = 0; i < 40; i++) { draw(); await new Promise((resolve) => setTimeout(resolve, 5)); }
    await settle(); draw();
    assert.ok(panel.files.some((file) => file.path === "a-first.md"));
    assert.equal(panel.reader.place().path, "save.js");
  } finally { unlinkSync(join(root, "a-first.md")); }
});

test("past the files a page holds, the bar goes on to the rest in List", async () => {
  const { panel, cx, settle, draw, click } = await open(), { page } = panel.reader;
  page.shown = page.shown.slice(0, 1);
  for (const file of page.shown) file.viewed = true;
  panel.reader.goTo(page.shown[0].path);
  assert.match(text(find(draw(), "viewed-next")), /The rest in List/);
  click("viewed-next"); await settle();
  assert.equal(panel.view(), "list");
  assert.equal(panel.files.find((file) => file.path === panel.open).viewed, false);
});

// A view over the page with every item 100 high, as if scrolled there.
const scrollTo = (panel, y) => { panel.reader.page.scroll.offset = () => ({ x: 0, y }); };

test("a page that moves under the file jumped to still ticks that file", async () => {
  const { panel, cx, settle, draw, measure } = await open(), { reader } = panel;
  measure();
  const last = reader.page.shown.at(-1).path;
  reader.goTo(last); draw();
  reader.held = null; scrollTo(panel, 120); reader.reading();
  assert.equal(reader.place().path, last);
  write("a-first.md", "# First\n");
  try {
    panel.refresh(cx); await settle();
    reader.held = null; scrollTo(panel, 420);
    assert.equal(reader.place().path, last);
    reader.scrolled(cx); scrollTo(panel, 0); reader.reading();
    assert.equal(reader.landed, null);
  } finally { unlinkSync(join(root, "a-first.md")); }
});

test("a line of a file is found by what's nearest above it, never by the row that leads to List", async () => {
  const { panel } = await open(), { reader } = panel;
  reader.page.items = [["file"], ["code", 49], ["code", 99], ["code", 149], ["more", 1]].map(([kind, line], i) => ({ kind, line, path: "a.js", key: String(i) }));
  assert.deepEqual([101, 49, 10, null].map((line) => reader.nearest("a.js", line)), [2, 1, 0, 0]);
});

test("one diff too big to print leaves the files beside it readable", async () => {
  const exec = (cmd, args, options) => (cmd !== "git" ? Promise.resolve({ code: 1, stdout: "", stderr: "" }) : args.includes("--src-prefix=a/") && args.includes("save.js") ? Promise.resolve({ code: 1, stdout: "", stderr: "" }) : real(cmd, args, options));
  const { panel, cx, settle, draw } = await open({ exec });
  panel.refresh(cx); await settle();
  const shown = lines(draw());
  assert.match(shown.find((line) => line.includes("save.js")), /Couldn't be read/);
  assert.match(shown.find((line) => line.includes("guide.md")), /Setup/);
});

test("a link to a heading of the same doc goes there, and stays in Changes", async () => {
  const { panel, cx } = await open(), { reader } = panel;
  let left = false;
  panel.showInFiles = () => { left = true; };
  reader.openLink("#setup", "guide.md", cx);
  assert.deepEqual(reader.want, { path: "guide.md", line: 5 });
  reader.openLink("#nowhere", "guide.md", cx);
  assert.equal(left, false);
});

test("a link to a heading in what's folded opens the fold it's in, and only that one", async () => {
  write("long.md", ["# Long", ...Array.from({ length: 30 }, (_, i) => `Words ${i}.`), "## Finish", "End."].join("\n\n") + "\n");
  try {
    const { panel, cx, draw, measure, items } = await open(), { reader } = panel;
    measure();
    const folds = () => items().filter((item) => item.kind === "fold").map((item) => [item.path, item.open]);
    const before = folds();
    reader.openLink("#finish", "long.md", cx); draw();
    const at = items()[reader.reading()];
    assert.equal(at.blocks?.[at.index].text, "Finish");
    assert.deepEqual(folds(), before.map(([path, open]) => [path, path === "long.md" || open]));
  } finally { unlinkSync(join(root, "long.md")); }
});

test("lines opened in List are still open after a look at Reader that refreshed", async () => {
  const { panel, cx, settle } = await open();
  panel.toList("save.js", null, cx); await settle();
  for (const row of [...panel.rows]) if (row.gap && !row.gap.open) panel.toggleGap(row.gap);
  const shown = panel.rows.length;
  panel.showView("reader", cx); await settle();
  panel.refresh(cx); await settle();
  panel.toList("save.js", null, cx); await settle();
  assert.ok(shown > 20);
  assert.equal(panel.rows.length, shown);
});

test("with nothing changed, Reader doesn't ask to be drawn again", async () => {
  const { panel } = await open();
  panel.reader.page.files = [];
  assert.equal(panel.reader.moved(), false);
});

test("an edit to the change jumped to keeps its file the one to tick", async () => {
  const { panel, cx, settle, draw, measure } = await open(), { reader } = panel, before = readFileSync(join(root, "save.js"), "utf8");
  measure();
  reader.jump(reader.page.items.findIndex((item) => item.kind === "code")); draw();
  reader.held = null; scrollTo(panel, 0); reader.reading();
  try {
    write("save.js", before.replace("step(45, now);", "step(45, later);"));
    panel.refresh(cx); await settle();
    assert.equal(reader.place().path, "save.js");
  } finally { write("save.js", before); }
});

test("a reread that fails says so until one works, and one under way goes to the line asked for last", async () => {
  let broken = false;
  const exec = (cmd, args, options) => (cmd !== "git" ? Promise.resolve({ code: 1, stdout: "", stderr: "" }) : broken && args.includes("diff") && args.at(-2) === "--" && args.at(-1) === "save.js" ? Promise.resolve({ code: 1, stdout: "", stderr: "busy" }) : real(cmd, args, options));
  const { panel, cx, settle } = await open({ exec }), went = [];
  const look = async () => { panel.showView("reader", cx); await settle(); panel.refresh(cx); await settle(); };
  panel.toList("save.js", null, cx); await settle();
  await look(); broken = true; panel.toList("save.js", null, cx); await settle();
  assert.match(panel.note, /busy/);
  broken = false; await look();
  panel.scrollToRow = (at) => went.push(panel.rows[at].number);
  panel.toList("save.js", 44, cx); panel.toList("save.js", 46, cx); await settle();
  assert.equal(panel.note, null);
  assert.equal(went.at(-1), 46);
});

test("a file moved from another place since says where it came from now", async () => {
  let from = "a.js";
  const exec = (cmd, args, options) => (args.includes("--src-prefix=a/") ? Promise.resolve({ code: 0, stdout: `diff --git a/${from} b/save.js\nsimilarity index 100%\nrename from ${from}\nrename to save.js\n`, stderr: "" }) : cmd === "git" ? real(cmd, args, options) : Promise.resolve({ code: 1, stdout: "", stderr: "" }));
  const { panel } = await open({ exec }), read = async (before) => panel.reader.readSections([{ path: "save.js", oldPath: from, status: "R", add: 0, del: 0 }], before, panel.options, () => true, { sleep: async () => {} });
  const first = await read(new Map());
  assert.equal(first.get("save.js").note, "Moved from a.js");
  from = "b.js";
  assert.equal((await read(first)).get("save.js").note, "Moved from b.js");
});

test("a folded list of files starts with the biggest changes and says so, and opened it goes by path", async () => {
  for (let i = 10; i < 36; i++) write(`many/file-${i}.txt`, "one\n");
  write("many/file-34.txt", "one\n".repeat(30)); write("many/file-35.txt", "one\n".repeat(60)); write("many/a/z.txt", "one\n"); write("many/yarn.lock", "one\n".repeat(900));
  try {
    const { draw, click } = await open(), lines = () => findAll(draw(), (n) => n.elementId?.startsWith?.("line-")).map((n) => n.elementId.slice(5)), says = () => text(draw()).includes("Biggest first");
    const some = lines();
    assert.ok(some.indexOf("many/file-35.txt") < some.indexOf("many/file-34.txt") && some.indexOf("many/file-34.txt") < some.indexOf("many/file-10.txt"), some.join(" "));
    assert.equal(some[0], "many/yarn.lock", "whatever it is, or it wouldn't be biggest first");
    assert.ok(says());
    click("all-files");
    assert.deepEqual(lines(), [...lines()].sort()); assert.ok(!says());
  } finally { rmSync(join(root, "many"), { recursive: true, force: true }); }
});

test("a new file whose lines are counted late still takes its place among the biggest", async () => {
  for (let i = 100; i < 230; i++) write(`many/file-${i}.txt`, i === 229 ? "one\n".repeat(90) : "one\n");
  let count; const counted = new Promise((resolve) => { count = resolve; });
  try {
    const { draw, settle } = await open({ readTextFile: async (path) => { if (path.endsWith("file-229.txt")) await counted; try { return readFileSync(path, "utf8"); } catch { return null; } } });
    const first = () => find(draw(), "line-many/file-229.txt");
    assert.ok(!first(), "its lines aren't known yet");
    count(); await settle();
    assert.ok(first());
  } finally { rmSync(join(root, "many"), { recursive: true, force: true }); }
});

test("when git itself fails, Reader soon stops asking", async () => {
  let asked = 0;
  const exec = (cmd, args, options) => { if (args.includes("--src-prefix=a/")) { asked++; return Promise.resolve({ code: 1, stdout: "", stderr: "" }); } return cmd === "git" ? real(cmd, args, options) : Promise.resolve({ code: 1, stdout: "", stderr: "" }); };
  const { panel } = await open({ exec });
  const files = Array.from({ length: 90 }, (_, i) => ({ path: `f${i}.js`, status: "M", add: 1, del: 1 }));
  asked = 0;
  const sections = await panel.reader.readSections(files, new Map(), panel.options, () => true, { sleep: async () => {} });
  assert.equal(sections.size, 90);
  assert.ok(asked <= 45, `${asked} calls`);
});

test("with whitespace hidden, a file with only that changed isn't listed, by an older git either", async () => {
  write("guide.md", readFileSync(join(root, "guide.md"), "utf8").replace("# Guide", "#  Guide"));
  // Before 2.52, git's names ignored -w while its counts didn't.
  const exec = (cmd, args, options) => (cmd !== "git" ? Promise.resolve({ code: 1, stdout: "", stderr: "" }) : real(cmd, args.includes("--name-status") ? args.filter((arg) => arg !== "-w") : args, options));
  try {
    const { panel, cx, settle } = await open({ exec }), listed = () => panel.files.map((file) => file.path);
    panel.setOption("compare", "uncommitted", cx); panel.setOption("hideWhitespace", false, cx); await settle();
    assert.ok(listed().includes("guide.md"));
    panel.setOption("hideWhitespace", true, cx); await settle();
    assert.deepEqual(listed(), ["notes.md"]);
  } finally { git("checkout", "-q", "--", "guide.md"); }
});

test("the whole list of files folds away again, and its button stays under the pointer", async () => {
  for (let i = 0; i < 26; i++) write(`many/file-${i}.txt`, "one\n");
  try {
    const { panel, draw, click, measure } = await open(), button = () => find(draw(), "all-files"), lines = () => findAll(draw(), (n) => n.elementId?.startsWith?.("line-")).length;
    const some = lines();
    assert.match(text(button()), /^Show \d+ more files$/);
    click("all-files"); measure();
    assert.equal(text(button()), "Show fewer files"); assert.ok(lines() > some);
    assert.equal(panel.reader.held, null, "opening moves nothing");
    panel.reader.page.scroll.offset = () => ({ x: 0, y: 40 });
    const at = panel.reader.page.items.findIndex((item) => item.kind === "files"), under = panel.reader.tops()[at] + 100 - 40;
    click("all-files");
    assert.equal(lines(), some); assert.deepEqual([panel.reader.held.key, panel.reader.held.share, panel.reader.held.down], ["files", 1, under]);
  } finally { rmSync(join(root, "many"), { recursive: true, force: true }); }
});
