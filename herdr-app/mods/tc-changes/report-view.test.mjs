// The report on a pull request in the panel: git and the files are real, Herdr, GitHub and the session that writes one are fakes.
import "../../test/midday.mjs";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { before, test } from "node:test";
import { find, host, loadMod, text } from "../../test/fake-host.mjs";
import { tempFolder } from "../../test/temp-folder.mjs";
import { patience } from "../../test/patience.mjs";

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
    for (let quiet = 0, waits = patience(); quiet < 6;) {
      assert.ok(waits(), "it never finished loading");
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

// Its session as Herdr has it at a question from before its first turn: no status, and a program that isn't called an agent yet.
const writer = (over = {}) => ({
  ...{ address: "t9", state: "live", cwd: "/other", name: "report-7", turn: 0 },
  program: { key: "claude", name: "Claude Code", agent: false, shell: false },
  ...{ status: null, created_ms: Date.now() - 60_000, ...over },
});
const YOURS = "tc.yours";

test("a session that waits for an answer says so in place of being at work, and goes back by itself", async () => {
  const session = writer({ status: "working", turn: 1 }),
    it = await open({ terminals: [session] });
  it.panel.reader.report.note(URL_OF, { at: Date.now() - 60_000, to: "t9", had: null });
  assert.match(it.page(), /Writing the report/);
  session.status = "blocked";
  assert.match(it.page(), /The report needs you.*Its session waits for your answer/);
  assert.doesNotMatch(it.page(), /Writing the report/);
  assert.ok(find(it.draw(), "report-session"), "the way to it");
  assert.equal(find(it.draw(), "report-write"), null, "and nothing else to press");
  session.status = "working";
  assert.match(it.page(), /Writing the report/);
  assert.doesNotMatch(it.page(), /needs you/);
});

test("one that stands at a question from before its first turn, which Herdr has no status for, waits too", async () => {
  const session = writer({ created_ms: Date.now() - 5000 }),
    it = await open({ terminals: [session] });
  it.panel.reader.report.note(URL_OF, { at: Date.now() - 6000, to: "t9", had: null });
  assert.match(it.page(), /Writing the report/, "it's only starting");
  session.created_ms = Date.now() - 30_000;
  assert.match(it.page(), /The report needs you/);
  Object.assign(session, { status: "working", turn: 1 });
  assert.match(it.page(), /Writing the report/, "answered");
});

test("one that ended its turn on a question waits, but an open question from elsewhere is no reason to wait", async () => {
  const session = writer({ status: "idle", turn: 2 }),
    it = await open({ terminals: [session] }),
    asks = (more) => (host.state.shared[YOURS] = { t9: { says: "Which commit?", ...more } });
  it.panel.reader.report.note(URL_OF, { at: Date.now() - 5 * 60_000, to: "t9", had: null });
  asks({ alone: true, turn: 2 });
  assert.match(it.page(), /The report needs you/);
  asks({ alone: true, turn: 1 });
  assert.match(it.page(), /No report came.*stopped without one/, "that was of an earlier turn");
  asks({ path: "/docs/plan.md" });
  assert.match(it.page(), /No report came/);
  assert.ok(find(it.draw(), "report-write"));
});

test("one that quit says so, whether its terminal is done or goes on as a shell", async () => {
  const session = writer({ turn: 1 }),
    it = await open({ terminals: [session] });
  it.panel.reader.report.note(URL_OF, { at: Date.now() - 60_000, to: "t9", had: null });
  for (const over of [{ state: "finished" }, { state: "live", program: { key: "bash", shell: true } }]) {
    Object.assign(session, over);
    assert.match(it.page(), /No report came.*Its session closed before it was done/);
    assert.ok(find(it.draw(), "report-write"));
    assert.equal(find(it.draw(), "report-session"), null, "nothing there to open");
  }
});

test("one that waits is still known after an hour, and has time left once it's answered", async () => {
  const session = writer({ status: "blocked", turn: 1 }),
    it = await open({ terminals: [session] });
  it.panel.reader.report.note(URL_OF, { at: Date.now() - 3 * 3_600_000, to: "t9", had: null });
  assert.match(it.page(), /The report needs you/);
  it.panel.reader.report.look(it.cx);
  await it.settle();
  session.status = "working";
  assert.match(it.page(), /Writing the report/);
});

test("with a report to read meanwhile, a new one that waits says so there and has the way to its session", async () => {
  const it = await open({ report: written(), to: shas.later, terminals: [writer({ status: "blocked", turn: 1 })] });
  it.panel.reader.report.note(URL_OF, { at: Date.now(), to: "t9", had: it.files[pathOf()] });
  assert.match(it.page(), /The session writing a new one waits for your answer/);
  assert.ok(find(it.draw(), "report-session"));
  await it.click("report-open");
  assert.match(it.page(), /The session writing a new one waits for your answer.*came after this report/);
  assert.ok(find(it.draw(), "report-session"));
  assert.equal(find(it.draw(), "report-update"), null);
});

test("one stopped by an error or at its usage limit says which, and never that it asks something", async () => {
  const session = writer({ status: "error", turn: 1 }),
    it = await open({ terminals: [session] }),
    says = (msg) => (session.report = { app: "claude-code", state: "error", msg });
  it.panel.reader.report.note(URL_OF, { at: Date.now() - 60_000, to: "t9", had: null });
  says("API Error: 500");
  assert.match(it.page(), /The report needs you.*Its session stopped on an error/);
  assert.doesNotMatch(it.page(), /answer/);
  says("You've hit your 5-hour limit · resets 7pm (America/Los_Angeles)");
  assert.match(it.page(), /The report is on hold.*Its usage limit resets 7pm/);
  assert.doesNotMatch(it.page(), /Writing the report|needs you/);
  assert.ok(find(it.draw(), "report-session"));
  assert.equal(find(it.draw(), "report-write"), null);
});

test("one answered after hours with this page closed is still known, but a session of yours isn't tied to an old ask", async () => {
  const at = Date.now() - 3 * 3_600_000,
    session = writer({ status: "working", turn: 1, created_ms: at + 500, status_ms: Date.now() - 1000 }),
    it = await open({ terminals: [session] });
  it.panel.reader.report.note(URL_OF, { at, to: "t9", had: null });
  assert.match(it.page(), /Writing the report/);
  session.created_ms = at - 60_000; // It was there before, so what it's at now is other work.
  assert.doesNotMatch(it.page(), /Writing the report/);
});
