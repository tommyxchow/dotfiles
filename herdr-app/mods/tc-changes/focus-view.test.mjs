// Focus in the panel, over a made-up pull request of 61 files that isn't checked out: git and the files are real, Herdr and GitHub are fakes.
import "../../test/midday.mjs";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { before, test } from "node:test";
import { find, findAll, host, loadMod, text } from "../../test/fake-host.mjs";
import { PULL } from "../../test/pull-of-sixty.mjs";
import { tempFolder } from "../../test/temp-folder.mjs";

const URL_OF = "https://github.com/ada/shop-chat/pull/214";
let root, home, shas;
const run = (cwd, args) =>
  new Promise((done) =>
    execFile(
      "git",
      [
        "-c",
        "user.name=t",
        "-c",
        "user.email=t@example.com",
        "-c",
        "commit.gpgsign=false",
        "-c",
        "core.autocrlf=false",
        ...args,
      ],
      { cwd, encoding: "utf8", maxBuffer: 1e8 },
      (error, stdout, stderr) => done({ code: error ? (error.code ?? 1) : 0, stdout, stderr }),
    ),
  );
const git = async (...args) => {
  const said = await run(root, args);
  assert.equal(said.code, 0, `${args.join(" ")}: ${said.stderr}`);
  return said.stdout.trim();
};
const put = (files) => {
  for (const [path, words] of Object.entries(files)) {
    if (words === null) continue;
    mkdirSync(join(root, dirname(path)), { recursive: true });
    writeFileSync(join(root, path), words);
  }
};
before(async () => {
  const top = tempFolder("focus-view-");
  root = join(top, "shop-chat").replaceAll("\\", "/");
  home = join(top, "home").replaceAll("\\", "/");
  mkdirSync(root);
  await git("init", "-q", "-b", "main");
  await git("remote", "add", "origin", "https://github.com/ada/shop-chat.git");
  put({ ...PULL.before, "src/use.ts": 'import { mergeChats } from "./chat/merge";\nmergeChats(a, b);\n' });
  await git("add", "-A");
  await git("commit", "-qm", "start");
  const base = await git("rev-parse", "HEAD");
  await git("switch", "-qc", "topic");
  await git("rm", "-rq", "src/icons");
  put(PULL.after);
  await git("add", "-A");
  await git("commit", "-qm", "feat(chat): keep merged chats merged\n\nThe newest copy of a message wins.");
  shas = { base, head: await git("rev-parse", "HEAD") };
  // What a fetch would have left: its commits, on no branch of this checkout.
  await git("update-ref", "refs/herdr/pull/ada/shop-chat/214/head", shas.head);
  await git("update-ref", "refs/pull/214/head", shas.head); // As GitHub has it.
  // The one above has the same lines, one further down.
  put({ "src/chat/merge.ts": `// Merges chats.\n${PULL.after["src/chat/merge.ts"]}` });
  await git("commit", "-qam", "say what it does");
  shas.above = await git("rev-parse", "HEAD");
  await git("update-ref", "refs/herdr/pull/ada/shop-chat/215/head", shas.above);
  await git("update-ref", "refs/pull/215/head", shas.above);
  await git("update-ref", "refs/remotes/origin/main", shas.base);
  await git("switch", "-q", "main");
  await git("branch", "-qD", "topic");
});

const facts = (over = {}) => ({
  number: 214,
  title: PULL.title,
  body: PULL.description,
  created_at: "2020-01-01T00:00:00Z",
  base: { sha: shas.base, ref: "main", repo: { full_name: "ada/shop-chat", default_branch: "main" } },
  head: { sha: shas.head, ref: "topic", repo: { full_name: "ada/shop-chat" } },
  ...over,
});
const edited = (at) => ({ data: { repository: { pullRequest: { createdAt: at, lastEditedAt: at } } } });

const UP = () => ({
  id: "x",
  folder: root,
  on: null,
  target: null,
  compare: "pull",
  pull: URL_OF,
  path: null,
  at: 1,
  back: null,
});
let held = null; // GitHub, slow about 215.
async function open({
  pull = facts(),
  at = "2099-01-01T00:00:00Z",
  width = 700,
  files = {},
  stacked = [],
  from = null,
  isUp = !from,
} = {}) {
  const out = new Set(),
    counted = (its) => {
      const work = Promise.resolve(its);
      out.add(work);
      const over = () => out.delete(work);
      work.then(over, over);
      return work;
    };
  const gh = (args) => {
    const path = args.find((arg) => arg.startsWith("repos/"));
    const said =
      args[1] === "graphql"
        ? edited(at)
        : path.endsWith("/214")
          ? pull
          : path.endsWith("/215")
            ? facts({
                number: 215,
                title: "The one above",
                body: "Other words.",
                head: { sha: shas.above, ref: "above", repo: { full_name: "ada/shop-chat" } },
              })
            : /\/\d+$/.test(path)
              ? null
              : stacked;
    return said ? { code: 0, stdout: JSON.stringify(said), stderr: "" } : { code: 1, stdout: "", stderr: "no" };
  };
  host.reset({
    props: from ? null : { bare: true },
    home,
    spaces: [{ id: "s1", active: true, tabs: [] }],
    focused: { terminal: "t1", cwd: root },
    terminals: [{ address: "t1", state: "live", agent: "claude-code", cwd: root, name: "a", status: "idle" }],
    shared: {
      ...(from && { "tc-changes.tabFrom": { cwd: root, on: null, target: "t1", at: Date.now(), ...from } }),
      ...(isUp && { "tc-changes.shown": { s1: UP() } }),
    },
    exec: (cmd, args, { cwd } = {}) =>
      counted(
        cmd === "git"
          ? run(cwd, args.includes("fetch") ? args.map((arg) => (arg === "origin" ? root : arg)) : args)
          : cmd === "gh"
            ? held && args.some((arg) => arg.endsWith("/215"))
              ? held.then(() => gh(args))
              : gh(args)
            : { code: 1, stdout: "", stderr: "" },
      ),
    readTextFile: async (path) => {
      if (path in files) return files[path];
      try {
        return readFileSync(path, "utf8");
      } catch {
        return null;
      }
    },
  });
  const { default: Changes } = await loadMod("tc-changes/main.js"),
    panel = new Changes(),
    after = [];
  const cx = {
    timer: { every() {}, after: (_ms, fn) => after.push(fn) },
    notify() {},
    stop_propagation() {},
    focus_handle: () => ({ focus() {}, is_focused: () => false }),
    open_url() {},
    sleep: (ms) => {
      const pause = new Promise((done) => setTimeout(done, ms >= 1000 ? ms : Math.min(ms, 5)).unref());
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
  const settle = async () => {
    for (let quiet = 0, end = performance.now() + 8_000; quiet < 6;) {
      assert.ok(performance.now() < end, "it never finished loading");
      const isBusy = out.size || panel.loading || !(panel.root || panel.error);
      quiet = isBusy ? 0 : quiet + 1;
      await new Promise((done) => setTimeout(done, isBusy ? 5 : 0));
    }
  };
  panel.init(from ? null : { bare: true }, cx);
  panel.width = width;
  panel.reader.height = 30_000; // All of the page is in sight.
  await settle();
  const draw = () => panel.render(cx),
    click = async (id) => {
      const node = find(draw(), id);
      assert.ok(node, `${id} is there`);
      node.handlers.on_click({}, cx);
      await settle();
    };
  const items = (kind) => panel.reader.page.items.filter((item) => item.kind === kind);
  return { panel, cx, draw, click, settle, items, over: () => after.splice(0).forEach((fn) => fn(cx)) };
}
const read = ({ items }) => items("frow").map(({ file }) => file.path);
const bands = ({ items }) => items("file").map(({ path }) => path);

test("a pull request that isn't checked out opens on its list, in order, each with why, and the rest under one row", async () => {
  const it = await open(),
    page = text(it.draw());
  assert.match(page, /Merged chats stay merged/);
  assert.match(page, /From pull request #214/);
  assert.match(page, /8 files to read/);
  assert.doesNotMatch(page, /Read these first/, "the list is drawn as rows, not as words too");
  assert.deepEqual(read(it).slice(0, 9), [
    "src/chat/merge.ts",
    "src/chat/store.ts",
    "src/pages/chat-page.tsx",
    "src/net/socket.ts",
    "src/net/queue.ts",
    "src/auth/session.ts",
    "src/settings/defaults.ts",
    "db/migrations/0042_merged_chats.sql",
    "src/net/throttle.ts",
  ]);
  assert.match(page, /Migration, not in the list/);
  assert.match(page, /Not in the list18 files/);
  assert.match(page, /Waits longer after each miss, so a server that's back isn't flooded/);
  assert.match(page, /sturdy-socket/);
  assert.match(page, /18 not in the list\. 35 more, mostly snapshots and moves/);
  assert.deepEqual(bands(it), read(it).slice(0, 8));
  assert.equal(await git("symbolic-ref", "HEAD"), "refs/heads/main", "no branch was switched");
});

test("one press shows every file, and another goes back", async () => {
  const it = await open();
  await it.click("every-file");
  assert.match(text(find(it.draw(), "file-lines")), /^61 files/);
  await it.click("focus-focus");
  assert.match(text(it.draw()), /8 files to read/);
});

test("a part shows its files, and of one in two parts only the pieces about it", async () => {
  const it = await open();
  await it.click("focus-part-Reconnect");
  assert.deepEqual(read(it).sort(), ["src/net/queue.ts", "src/net/socket.ts", "src/pages/chat-page.tsx"]);
  assert.match(text(it.draw()), /The banner after a reconnect/);
  assert.match(text(it.draw()), /58 more outside this part/);
  const [beside] = it.items("fbeside");
  assert.equal(beside.path, "src/pages/chat-page.tsx");
  const pieces = it.items("code").filter(({ path }) => path === beside.path);
  assert.ok(pieces.every(({ rows }) => rows.some((row) => /reconnect/i.test(row.text))));
  it.panel.reader.toggle(beside.foldKey, it.cx);
  assert.ok(it.items("code").filter(({ path }) => path === beside.path).length > pieces.length);
});

test("a narrow panel says how many are left in one line", async () => {
  const it = await open({ width: 380 });
  assert.match(text(it.draw()), /18 not in the list, 35 more/);
});

test("where a name is used comes before where it's brought in", async () => {
  const { importsLast } = await import("./deeper.js"),
    at = (path, text) => ({ path, line: 1, text });
  const [a, b, c] = [
    at("a.ts", 'import { merge } from "./merge";'),
    at("b.ts", "merge(one, two)"),
    at("c.js", 'const merge = require("./merge");'),
  ];
  assert.deepEqual(importsLast([a, b, c]), [b, a, c]);
});

test("a why starts with a capital, unless it starts with a name from the code", async () => {
  const { sentence } = await import("./focus-view.js");
  assert.equal(sentence("old links still work"), "Old links still work");
  assert.equal(sentence("useSocket waits"), "useSocket waits");
  assert.equal(sentence("merge.ts goes first"), "merge.ts goes first");
  assert.equal(sentence(""), "");
});

test("a long description folds under its first words, so the files are on the first screen", async () => {
  const it = await open();
  assert.equal(it.items("piece").length, 1);
  assert.equal(it.items("rest").length, 1);
  await it.click("focus-all");
  assert.ok(it.items("piece").length > 3, "every file is with every word");
});

test("words of your own find the files and pieces about them, and none say so", async () => {
  const it = await open();
  it.panel.reader.look("just the reconnect logic", it.cx, 0);
  await it.settle();
  assert.match(text(it.draw()), /4 files match.*57 more don't/);
  // The author's own part by that name is all of it, though the lines of two of its files never say the word.
  assert.deepEqual(read(it), [
    "src/pages/chat-page.tsx",
    "src/net/socket.ts",
    "src/net/queue.ts",
    "src/net/throttle.ts",
  ]);
  assert.match(text(it.draw()), /The banner after a reconnect/);
  assert.equal(it.items("fbeside").length, 1);
  assert.ok(!read(it).includes("src/chat/merge.ts"));
  it.panel.reader.look("zebra", it.cx, 0);
  await it.settle();
  assert.match(text(it.draw()), /Nothing matches/);
  it.panel.clearLooking(it.cx);
  await it.settle();
  assert.match(text(it.draw()), /8 files to read/);
});

test("a file from the folded rest opens in place", async () => {
  const it = await open();
  it.panel.reader.toggle("rest", it.cx);
  const snap = it.panel.files.find(({ path }) => path === "src/net/throttle.ts") ?? it.panel.files[0];
  it.panel.reader.openRow(snap, it.cx);
  await it.settle();
  assert.ok(bands(it).includes(snap.path));
  assert.ok(it.panel.reader.page.sections.has(snap.path), "its changes were read");
});

test("a line opens who wrote it and where its names are used, in the pull request's own commit", async () => {
  const it = await open(),
    item = it
      .items("code")
      .find(({ path, rows }) => path === "src/chat/store.ts" && rows.some((row) => /mergeChats\(twin/.test(row.text))),
    at = item.rows.findIndex((row) => /mergeChats\(twin/.test(row.text));
  await it.click(`code-${item.key}|${at}`);
  const card = text(find(it.draw(), "deeper"));
  assert.match(card, /[Kk]eep merged chats merged/);
  assert.match(card, /The newest copy of a message wins/);
  assert.match(card, /merge\.ts:5/);
  await it.click("use-src/use.ts:2");
  assert.match(text(find(it.draw(), "deeper")), /import \{ mergeChats \} from/);
  const { offset } = it.panel.reader.page.scroll;
  await it.click("deeper-file");
  assert.equal(it.panel.view(), "list");
  assert.equal(it.panel.open, "src/chat/store.ts");
  assert.equal(JSON.parse(host.state.storage?.options ?? "{}").wholeFile ?? false, false, "only for this look");
  it.panel.toReader(it.cx);
  await it.settle();
  assert.equal(it.panel.options.wholeFile, false);
  assert.equal(it.panel.reader.page.scroll.offset, offset, "back on the same page");
});

test("with no list Herdr sorts the files and says so, and a review's split is used once there is one", async () => {
  const none = facts({ body: "Two chats become one." });
  assert.match(text((await open({ pull: none })).draw()), /Sorted by Herdr/);
  const split = `Reviewed at commit ${shas.head}\n\n## Read these first\n- \`src/net/throttle.ts\`: the limit went up tenfold\n`;
  const it = await open({ pull: none, files: { [`${home}/docs/ada-shop-chat-214/read-first.md`]: split } }),
    page = text(it.draw());
  assert.match(page, /Sorted by your session's review/);
  assert.equal(read(it)[0], "src/net/throttle.ts");
  assert.match(page, /The limit went up tenfold/);
});

test("a list older than the last push says so", async () => {
  const it = await open({ at: "2020-01-01T00:00:00Z" });
  assert.match(text(it.draw()), /1 commit came after this list/);
});

test("without GitHub's words it goes by the commits", async () => {
  const it = await open({ pull: null }),
    page = text(it.draw());
  assert.match(page, /Keep merged chats merged/);
  assert.match(page, /Sorted by Herdr/);
});

test("a stack has a step to the one above", async () => {
  const it = await open({ stacked: [{ number: 215, title: "Merge by hand" }] });
  assert.match(text(it.draw()), /Next in the stack, #215Merge by hand/);
  host.state.layout = {
    children: [{ id: "panel", hidden: false, children: [{ id: "panel-body", active: "changes" }] }],
  };
  await it.click("stack-above-215");
  assert.match(Object.values(host.state.shared["tc-changes.shown"])[0].pull, /\/pull\/215$/);
});

// Another press, while this one is up.
const press = (over) => {
  const was = host.state.shared["tc-changes.shown"]?.s1 ?? UP();
  host.state.shared["tc-changes.shown"] = { s1: { ...was, at: was.at + 1, path: null, ...over } };
};
const ABOVE = URL_OF.replace("214", "215");
const go = async (it, over) => {
  if (over) press(over);
  else delete host.state.shared["tc-changes.shown"];
  it.draw();
  await it.settle();
};
const escape = (it) => find(it.draw(), "changes").handlers.on_key_down({ key: "escape", keystroke: "escape" }, it.cx);
test("what couldn't be read says so, and never shows as the one before it", async () => {
  for (const view of ["reader", "list"]) {
    const it = await open();
    if (view === "list") it.panel.showView("list", it.cx);
    press({ pull: URL_OF.replace("214", "999") });
    assert.doesNotMatch(text(it.draw()), /merge\.ts|Merged chats/, `${view}, as it's asked`);
    await it.settle();
    assert.match(text(it.draw()), /Couldn't/);
    assert.doesNotMatch(text(it.draw()), /merge\.ts|Merged chats/);
    it.panel.showView(view === "list" ? "reader" : "list", it.cx);
    await it.settle();
    assert.doesNotMatch(text(it.draw()), /merge\.ts|Merged chats/, `${view}, then the other`);
  }
});

test("a pull request that's pressed opens in Reader, whatever the last one was left in", async () => {
  const it = await open();
  it.panel.showView("list", it.cx);
  await it.settle();
  assert.equal(it.panel.view(), "list");
  press({ at: 7 });
  it.draw();
  assert.equal(it.panel.view(), "reader");
});

test("a look at a whole file ends with what it was in", async () => {
  const it = await open();
  it.panel.wholeFile("src/chat/merge.ts", 3, it.cx);
  await it.settle();
  assert.equal(it.panel.options.wholeFile, true);
  press({ compare: "uncommitted", pull: null });
  it.draw();
  await it.settle();
  assert.equal(it.panel.options.wholeFile, false);
  assert.equal(it.panel.view(), "reader");
  assert.ok(!it.panel.lentWhole);
});

test("words looked for go with the pull request they were for", async () => {
  const it = await open();
  it.panel.focusInput.set_value("reconnect");
  it.panel.reader.look("reconnect", it.cx);
  await it.settle();
  press({ pull: URL_OF.replace("214", "999") });
  it.draw();
  assert.equal(it.panel.focusInput.value(), "");
});

// List at merge.ts, and words on the `nth` of its new lines, kept as they'd be half a second later. Gives the lines.
const listed = async ({ panel, cx, settle }) => {
  panel.showView("list", cx);
  await settle();
  if (panel.open !== "src/chat/merge.ts") panel.pick("src/chat/merge.ts", cx);
  await settle();
};
const type = async (it, words, nth = 0) => {
  await listed(it);
  const { panel } = it,
    at = [...panel.rows.keys()].filter((i) => panel.rows[i].kind === "+")[nth];
  panel.sel = { path: panel.open, a: at, b: at };
  panel.setDraft(words);
  panel.typedAt = Date.now();
  return panel.draftLines(panel.sel);
};
test("a comment half typed waits on its lines while others are looked at", async () => {
  for (const others of [
    [{ pull: ABOVE }],
    [
      { compare: "uncommitted", pull: null },
      { pull: ABOVE, compare: "pull" },
    ],
  ]) {
    const it = await open(),
      { panel } = it,
      on = await type(it, "why the newest?");
    for (const other of others) {
      await go(it, other);
      await listed(it);
      assert.deepEqual([panel.draft, panel.sel], ["", null], "not on another's lines, though they read the same");
    }
    await go(it, { pull: URL_OF, compare: "pull" });
    await listed(it);
    assert.equal(panel.draft, "why the newest?");
    assert.deepEqual(panel.draftLines(panel.sel), on);
  }
});

test("an edit is saved and the comment set aside for it waits", async () => {
  for (const words of ["first, and more", ""]) {
    const it = await open(),
      { panel, cx } = it;
    await type(it, "first");
    panel.addComment(cx);
    const on = await type(it, "a new one", 1);
    panel.keepDraft();
    panel.editComment(panel.pending()[0].id, cx);
    panel.setDraft(words);
    panel.typedAt = Date.now();
    await go(it, { pull: ABOVE });
    await go(it, { pull: URL_OF });
    await listed(it);
    assert.equal(panel.pending()[0].text, words || "first"); // As in another folder, an edit is saved, unless it's empty.
    assert.equal(panel.draft, "a new one");
    assert.deepEqual(panel.draftLines(panel.sel), on);
  }
});

test("a comment stays on its own lines while another change shows the same words further down", async () => {
  const it = await open(),
    { panel, cx } = it;
  await type(it, "why the newest?");
  panel.addComment(cx);
  const was = panel.pending();
  assert.equal(was[0].at, shas.head);
  for (const other of [{ pull: ABOVE }, { compare: "branch", pull: null }]) {
    await go(it, other);
    await listed(it);
    assert.deepEqual(panel.pending(), was);
  }
});

test("the same one pressed again puts words set aside before Escape is pressed", async () => {
  for (const over of [{}, { path: "src/net/socket.ts" }])
    for (const isWhole of [false, true]) {
      const it = await open(),
        { panel, cx } = it;
      if (isWhole) panel.wholeFile("src/chat/merge.ts", 3, cx);
      await it.settle();
      await type(it, "half a thought");
      panel.keepDraft();
      await go(it, over);
      assert.equal(panel.view(), "reader");
      escape(it);
      assert.equal(panel.drafts()[0]?.words, "half a thought");
      if (host.state.shared["tc-changes.shown"]) escape(it);
      assert.ok(!host.state.shared["tc-changes.shown"]);
    }
});

test("what was typed since in another copy isn't written over", async () => {
  const it = await open(),
    { panel } = it;
  await type(it, "why the newest?");
  panel.keepDraft();
  const key = Object.keys(host.state.shared).find((name) => name.endsWith("#drafts")),
    [kept] = host.state.shared[key];
  host.state.shared[key] = [{ ...kept, words: "why the newest? and more" }];
  await go(it, { pull: ABOVE });
  assert.equal(host.state.shared[key][0].words, "why the newest? and more");
  await go(it, { pull: URL_OF });
  assert.equal(panel.draft, "why the newest? and more");
});

test("Escape in Reader never drops words whose box isn't there", async () => {
  const it = await open(),
    { panel, cx } = it;
  panel.wholeFile("src/chat/merge.ts", 3, cx);
  await it.settle();
  await type(it, "half a thought");
  panel.keepDraft();
  panel.showView("reader", cx);
  await it.settle();
  escape(it);
  assert.equal(panel.draft, "half a thought");
  assert.equal(panel.drafts().length, 1);
});

test("one that was opened in a tab shows there, and goes when a session is picked", async () => {
  const it = await open({ from: { compare: "pull", pull: URL_OF } });
  assert.match(text(it.draw()), /Merged chats/);
  it.panel.pin(null, it.cx);
  assert.equal(it.panel.options.compare, "branch");
  assert.doesNotMatch(text(it.draw()), /Merged chats|merge\.ts/);
});

test("a slow one holds up nothing that's gone to instead", async () => {
  const it = await open({ isUp: false }),
    { panel, cx } = it;
  writeFileSync(join(root, "loose.txt"), "x\n");
  try {
    panel.setOption("compare", "uncommitted", cx);
    await it.settle();
    panel.showView("list", cx);
    await it.settle();
    let answer;
    held = new Promise((done) => {
      answer = done;
    });
    press({ pull: ABOVE });
    it.draw();
    await new Promise((done) => setTimeout(done, 60));
    delete host.state.shared["tc-changes.shown"];
    assert.doesNotMatch(text(it.draw()), /No uncommitted changes/);
    for (let i = 0; i < 100 && !panel.files.length; i++) await new Promise((done) => setTimeout(done, 20));
    assert.deepEqual([panel.files.map(({ path }) => path), panel.loading], [["loose.txt"], false]);
    answer();
    await it.settle();
    assert.equal(panel.files.length, 1);
  } finally {
    held = null;
    rmSync(join(root, "loose.txt"));
  }
});

test("a session keeps the view it was left in, whatever a whole file was looked at from", async () => {
  const mine = { compare: "pull", pull: URL_OF, target: "t1" };
  const it = await open({ isUp: false }),
    { panel, cx } = it;
  panel.wholeFile("src/chat/merge.ts", 3, cx);
  await it.settle();
  await go(it, mine);
  await go(it, null);
  assert.equal(panel.view(), "reader");
  panel.showView("list", cx);
  await it.settle();
  await go(it, mine);
  assert.equal(panel.view(), "reader");
  panel.wholeFile("src/chat/merge.ts", 3, cx);
  await it.settle();
  await go(it, null);
  assert.equal(panel.view(), "list");
});

test("Escape still closes it once the session a whole file was looked at from has ended", async () => {
  const it = await open({ isUp: false });
  await go(it, { compare: "branch", pull: null, target: "t1" });
  it.panel.wholeFile("src/chat/merge.ts", 3, it.cx);
  await it.settle();
  host.state.terminals = [];
  for (let i = 0; i < 2; i++) {
    escape(it);
    await it.settle();
  }
  assert.ok(!host.state.shared["tc-changes.shown"]);
});

test("the last of several quick presses is what shows", async () => {
  for (const ms of [0, 5, 20]) {
    const it = await open(),
      pause = () => new Promise((done) => setTimeout(done, ms));
    for (const next of [{ pull: ABOVE }, { compare: "uncommitted", pull: null }, { compare: "pull", pull: ABOVE }]) {
      press(next);
      it.draw();
      await pause();
    }
    await it.settle();
    assert.match(text(it.draw()), /The one above/);
    assert.doesNotMatch(text(it.draw()), /Merged chats/);
  }
});

test("a line can't hold up the panel, however its quotes are written", async () => {
  const { namesOn } = await import("./deeper.js"),
    from = performance.now();
  namesOn(`'${"\\".repeat(60)}`);
  namesOn(`'${"\\a".repeat(20_000)}`);
  namesOn("'".repeat(50_000) + "a".repeat(50_000));
  assert.ok(performance.now() - from < 200);
  assert.deepEqual(namesOn(`const kept = mergeChats("older \\"one\\"", newer) // byNewest`), [
    "mergeChats",
    "newer",
    "kept",
  ]);
});

test("every row has an id of its own", async () => {
  const it = await open();
  it.panel.reader.toggle("rest", it.cx);
  const ids = findAll(it.draw(), (node) => node.elementId).map((node) => node.elementId);
  assert.deepEqual(
    ids.filter((id, i) => ids.indexOf(id) !== i),
    [],
  );
});
