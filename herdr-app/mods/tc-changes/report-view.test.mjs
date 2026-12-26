// The report on a pull request in the panel: git and the files are real, Herdr, GitHub and the session that writes one are fakes.
import "../../test/midday.mjs";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { before, test } from "node:test";
import { find, host, loadMod, text } from "../../test/fake-host.mjs";
import { tempFolder } from "../../test/temp-folder.mjs";

const URL_OF = "https://github.com/ada/shop/pull/7";
const REF = "refs/herdr/pull/ada/shop/7/head";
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
const put = (path, words) => {
  mkdirSync(join(root, dirname(path)), { recursive: true });
  writeFileSync(join(root, path), words);
};
const commit = async (words) => {
  await git("add", "-A");
  await git("commit", "-qm", words);
  return git("rev-parse", "HEAD");
};
before(async () => {
  const top = tempFolder("report-view-");
  root = join(top, "shop").replaceAll("\\", "/");
  home = join(top, "home").replaceAll("\\", "/");
  mkdirSync(root);
  await git("init", "-q", "-b", "main");
  await git("remote", "add", "origin", "https://github.com/ada/shop.git");
  for (const path of ["src/bill.js", "src/mail.js", "made/a.js"]) put(path, "one\n");
  const base = await commit("start");
  await git("switch", "-qc", "topic");
  put("src/bill.js", "one\ntwo\nthree\n");
  put("src/mail.js", "uno\n");
  put("made/a.js", "made\n");
  const head = await commit("feat: bills round once");
  put("src/mail.js", "eins\n");
  const later = await commit("say it in German");
  await git("switch", "-q", "main");
  await git("branch", "-qD", "topic");
  shas = { base, head, later };
});

const written = (over = {}) => ({
  pull: URL_OF,
  commit: shas.head,
  base: shas.base,
  what: "A bill's total is right to the cent.",
  risk: { level: "medium", why: "An old bill could show another total.", guess: "Old bills are worked out again." },
  flow: { before: ["Round each line", "Add up"], after: ["Add up", "Round once"] },
  parts: [
    { title: "Round the total", says: "It rounds once, at the end.", risk: "high", files: ["src/bill.js"] },
    { title: "Say so in the mail", says: "The mail has the new total.", risk: "low", files: ["src/mail.js"] },
  ],
  left: [{ why: "Made by a program", files: ["made/"] }],
  ...over,
});
const pathOf = () => `${home}/.local/state/tldr/reports/ada-shop-7.json`;

async function open({ report = null, to = shas.head, width = 700, on = null, terminals = [] } = {}) {
  await git("update-ref", REF, to);
  await git("update-ref", "refs/pull/7/head", to);
  const out = new Set(),
    files = { [pathOf()]: report && (typeof report === "string" ? report : JSON.stringify(report)) },
    counted = (its) => {
      const work = Promise.resolve(its),
        over = () => out.delete(work);
      out.add(work);
      work.then(over, over);
      return work;
    };
  const facts = {
    ...{ number: 7, title: "Bills round once", body: "Rounds once.", created_at: "2020-01-01T00:00:00Z" },
    base: { sha: shas.base, ref: "main", repo: { full_name: "ada/shop", default_branch: "main" } },
    head: { sha: to, ref: "topic", repo: { full_name: "ada/shop" } },
  };
  host.reset({
    props: { bare: true },
    home,
    spaces: [{ id: "s1", active: true, tabs: [] }],
    focused: { terminal: "t1", cwd: root },
    terminals: [
      { address: "t1", state: "live", agent: "claude-code", cwd: root, name: "a", status: "idle" },
      ...terminals,
    ],
    shared: {
      "tc-changes.shown": {
        s1: { id: "x", folder: root, on, target: null, compare: "pull", pull: URL_OF, path: null, at: 1, back: null },
      },
    },
    exec: (cmd, args, { cwd } = {}) =>
      counted(
        cmd === "git"
          ? run(cwd, args.includes("fetch") ? args.map((arg) => (arg === "origin" ? root : arg)) : args)
          : cmd === "gh" && args.some((arg) => arg.endsWith("/7"))
            ? { code: 0, stdout: JSON.stringify(facts), stderr: "" }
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
    panel = new Changes();
  const cx = {
    timer: { every() {}, after() {} },
    notify() {},
    stop_propagation() {},
    focus_handle: () => ({ focus() {}, is_focused: () => false }),
    open_url() {},
    sleep: (ms) => {
      const pause = new Promise((done) => setTimeout(done, ms >= 1000 ? ms : Math.min(ms, 5)).unref());
      return ms >= 1000 ? pause : counted(pause);
    },
    spawn: (job) => {
      let isOver = false;
      Promise.resolve(job(cx)).finally(() => {
        isOver = true;
      });
      return { is_done: () => isOver };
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
  panel.init({ bare: true }, cx);
  panel.width = width;
  panel.reader.height = 30_000;
  await settle();
  const draw = () => panel.render(cx),
    page = () => text(draw()),
    click = async (id) => {
      const node = find(draw(), id);
      assert.ok(node, `${id} is there`);
      node.handlers.on_click({}, cx);
      await settle();
    };
  return { panel, cx, draw, page, click, settle, files };
}

test("a report is one press from the files, on one screen, and one press back", async () => {
  const it = await open({ report: written() });
  assert.match(it.page(), /Medium risk.*a map of its 2 parts/);
  assert.match(it.page(), /files? to read|3 files/, "the list stays");
  await it.click("report-open");
  const page = it.page();
  for (const words of [
    /right to the cent/,
    /Medium risk/,
    /An old bill could show/,
    /A guess: Old bills/,
    /Round once/,
  ])
    assert.match(page, words);
  assert.match(page, /Round the total.*Read closely/);
  assert.match(page, /Left out: 1 file.*Made by a program/);
  assert.doesNotMatch(page, /files? to read/, "the files wait behind it");
  await it.click("report-back");
  assert.match(it.page(), /Medium risk.*a map of its 2 parts/);
});

test("a part opens to its files, one part at a time, and so does what's left out", async () => {
  const it = await open({ report: written() });
  await it.click("report-open");
  assert.equal(find(it.draw(), "report-file-src/bill.js"), null);
  await it.click("report-block-0");
  assert.ok(find(it.draw(), "report-file-src/bill.js"));
  const narrow = await open({ report: written(), width: 440 });
  await narrow.click("report-open");
  await narrow.click("report-block-0");
  assert.match(narrow.page(), /Round the total.*src\/bill\.js.*Say so in the mail/, "right under its own block");
  await it.click("report-block-1");
  assert.equal(find(it.draw(), "report-file-src/bill.js"), null);
  await it.click("report-left");
  assert.ok(find(it.draw(), "report-file-made/a.js"));
  await it.click("report-file-src/mail.js");
  assert.equal(it.panel.reader.inReport, false, "a file is read on the pull request's own page");
  assert.equal(it.panel.reader.want?.path ?? it.panel.reader.landed?.path, "src/mail.js");
});

test("one that doesn't match git says why and leaves the files", async () => {
  const it = await open({ report: written({ left: [] }) });
  assert.match(it.page(), /doesn.t match the change.*doesn.t cover made\/a\.js/);
  assert.equal(find(it.draw(), "report-open"), null);
  assert.match(it.page(), /bill\.js/);
});

test("half a file, or one about another pull request, never shows as a report", async () => {
  for (const report of ['{"pull":', written({ pull: "https://github.com/ada/shop/pull/8" })]) {
    const it = await open({ report });
    assert.equal(find(it.draw(), "report-open"), null);
    assert.match(it.page(), /doesn.t match the change/);
  }
});

test("later commits are counted, and the parts they changed are named", async () => {
  const it = await open({ report: written(), to: shas.later });
  await it.click("report-open");
  assert.match(it.page(), /1 commit came after this report\. “Say so in the mail” changed\..*right to the cent/);
  assert.match(text(find(it.draw(), "report-block-1")), /Skim it, changed/);
  assert.doesNotMatch(text(find(it.draw(), "report-block-0")), /changed/);
});

const asked = () => host.state.shared["tc.changes.reports"]?.[Object.keys(host.state.shared["tc.changes.reports"])[0]];

test("none is written before a press, and it shows once its file is there", async () => {
  const it = await open();
  assert.match(it.page(), /uses tokens/);
  assert.equal(host.state.shared["tc.changes.reports"], undefined, "nothing was started");
  host.state.shared["tc.changes.reports"] = {};
  it.panel.reader.report.note(URL_OF, { at: Date.now(), to: "t1", had: null });
  assert.match(it.page(), /Writing the report/);
  assert.equal(find(it.draw(), "report-write"), null, "a second one can't be started");
  it.panel.reader.report.look(it.cx);
  await it.settle();
  assert.match(it.page(), /Writing the report/, "not there yet");
  it.files[pathOf()] = JSON.stringify(written());
  it.panel.reader.report.lookedAt = 0;
  it.panel.reader.report.look(it.cx);
  await it.settle();
  assert.match(it.page(), /Medium risk.*a map of its 2 parts/);
  assert.equal(asked(), undefined);
});

test("one whose session closed says so and can be tried again", async () => {
  const it = await open();
  it.panel.reader.report.note(URL_OF, { at: Date.now(), to: "gone", had: null });
  assert.match(it.page(), /No report came/);
  await it.click("report-write");
  assert.notEqual(asked()?.to, "gone", "another one is started");
  assert.ok(asked());
});

test("a finished report stays one press away while a new one is written, or when that failed", async () => {
  const session = { address: "t9", state: "live", agent: "claude-code", cwd: "/other", name: "b", status: "working" };
  const it = await open({ report: written(), to: shas.later, terminals: [session] }),
    had = it.files[pathOf()];
  for (const [more, says] of [
    [{ to: "t9" }, /new one is being written/],
    [{ to: null, why: "it didn't come up" }, /Couldn.t write a new one/],
    [{ to: "gone" }, /Couldn.t write a new one/],
  ]) {
    it.panel.reader.report.note(URL_OF, { at: Date.now(), had, ...more });
    assert.match(it.page(), says);
    assert.ok(find(it.draw(), "report-open"), JSON.stringify(more));
  }
});

test("one that comes after its start was given up on still shows", async () => {
  const it = await open();
  it.panel.reader.report.note(URL_OF, { at: Date.now(), to: null, had: null, why: "it didn't come up" });
  it.files[pathOf()] = JSON.stringify(written());
  it.panel.reader.report.look(it.cx);
  await it.settle();
  assert.ok(find(it.draw(), "report-open"));
  assert.equal(asked(), undefined);
});

test("a start that was cut off, or a session that stopped without one, can be tried again", async () => {
  const session = { address: "t9", state: "live", agent: "claude-code", cwd: "/other", name: "b", status: "idle" };
  const it = await open({ terminals: [session] }),
    note = (to, ago) => it.panel.reader.report.note(URL_OF, { at: Date.now() - ago, to, had: null });
  for (const [to, status] of [
    [null, "idle"],
    ["t9", "idle"],
    ["t9", "done"], // It ended while nobody looked.
  ]) {
    session.status = status;
    note(to, 5000);
    assert.equal(find(it.draw(), "report-write"), null, `${to} has only begun`);
    note(to, 5 * 60_000);
    assert.ok(find(it.draw(), "report-write"), `${to} is over`);
  }
});

test("a file picked elsewhere leaves the report for its place, and one the page can't hold opens in List", async () => {
  const it = await open({ report: written() }),
    { reader } = it.panel;
  await it.click("report-open");
  reader.goTo("src/mail.js");
  it.draw();
  assert.equal(reader.inReport, false);
  assert.equal(reader.landed?.path, "src/mail.js");
  reader.openReport(true, it.cx);
  reader.places = () => false;
  reader.openFromReport("src/mail.js", it.cx);
  assert.equal(it.panel.view(), "list");
  assert.equal(it.panel.open, "src/mail.js");
});

test("the report is still up after an update of the panel", async () => {
  const it = await open({ report: written() });
  await it.click("report-open");
  const { reader } = it.panel,
    next = new reader.constructor(it.panel);
  next.goOnFrom(reader, it.panel.files);
  assert.equal(next.inReport, true);
  assert.ok(next.page.items.some(({ kind }) => kind === "rmap"));
});

test("a commit to left-out files alone isn't called no change", async () => {
  const it = await open({ report: written() }),
    { page } = it.panel.reader;
  page.report = { ...page.report, since: { commits: 1, parts: [], fresh: [], left: true } };
  assert.match(it.panel.reader.report.sinceSays(), /Only files it leaves out changed/);
});

test("a report that's behind still says so when a new one couldn't be written", async () => {
  const it = await open({ report: written(), to: shas.later });
  await it.click("report-open");
  it.panel.reader.report.note(URL_OF, { at: Date.now(), to: null, had: null, why: "it didn't come up" });
  assert.match(it.page(), /Couldn.t write a new one.*came after this report/s);
});
