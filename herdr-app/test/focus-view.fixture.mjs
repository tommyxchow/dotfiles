// Focus in the panel, over a made-up pull request of 61 files that isn't checked out: git and the files are real, Herdr and GitHub are fakes.
import "./midday.mjs";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { before } from "node:test";
import { find, host, loadMod } from "./fake-host.mjs";
import { PULL } from "./pull-of-sixty.mjs";
import { tempFolder } from "./temp-folder.mjs";
import { patience } from "./patience.mjs";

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
const delayed = { held: null }; // GitHub, slow about 215.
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
            ? delayed.held && args.some((arg) => arg.endsWith("/215"))
              ? delayed.held.then(() => gh(args))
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
    for (let quiet = 0, waits = patience(); quiet < 6;) {
      assert.ok(waits(), "it never finished loading");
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

export {
  URL_OF,
  home,
  shas,
  git,
  put,
  facts,
  open,
  read,
  bands,
  press,
  go,
  arms,
  ABOVE,
  listed,
  type,
  armsPull,
  pick,
  typeOn,
  newer,
  lineOn,
  saidOn,
  cardsOn,
  pushed,
  compared,
  root,
  run,
  delayed,
  escape,
};
