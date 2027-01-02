import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../../test/fake-host.mjs";
import { context, sidebarAt } from "../../test/panel.fixture.mjs";

const { tendDocs } = await loadMod("tc-side/docs-start.js");
const problem = "mod tc-docs: Error blocking on a promise resulted in a dead lock";
const now = Date.now();

function start(errors = [problem]) {
  const files = new Map(),
    saves = [],
    checks = [];
  globalThis.tcPieces = { of: { "tc-docs": { names: ["reader", "page"] } }, made: new Map() };
  globalThis.tcCarriesOn = new Map([["docs", {}]]); // The store can load before the engine stops the entry.
  globalThis.tcDocsStarted = false;
  delete globalThis.tcDocsSidebarStarted;
  Object.assign(globalThis.tcErrors, { by: new Map(), saving: null });
  host.reset({
    exec: async (command, args) => {
      checks.push([command, args]);
      return { code: 0, stdout: JSON.stringify({ errors }) };
    },
    readTextFile: async (path) => files.get(path) ?? null,
    writeTextFile: async (path, text, was) => {
      assert.equal(was, files.get(path) ?? null);
      files.set(path, text);
      if (path.endsWith("/mods/tc-docs/start.json")) saves.push(JSON.parse(text).attempt);
    },
  });
  return { files, saves, checks };
}

function missingButtons() {
  const state = start();
  const cx = context();
  cx.spawn = () => {};
  host.state.layout = sidebarAt(48);
  host.state.window.active = false;
  globalThis.tcDocsStarted = true;
  globalThis.tcDocsSidebarStarted = false;
  Object.assign(state, { cx, saved: true, errors: [problem], statuses: 0 });
  host.state.exec = async (command) => {
    if (command === "node") return { code: 0, stdout: state.saved ? "saved" : "" };
    state.statuses++;
    if (state.failed) return { code: 1, stdout: "" };
    return { code: 0, stdout: JSON.stringify({ errors: state.errors, overlays: [] }) };
  };
  return state;
}

test("Home can draw after a restart while the folded sidebar says Docs did not load", async () => {
  const state = missingButtons();
  const { saves, cx } = state;
  globalThis.tcDocsStarted = false;
  delete globalThis.tcDocsSidebarStarted;
  const { default: Docs } = await loadMod("tc-docs/main.js");
  new Docs().init(null, cx);
  const sidebar = host.state.layout.children[0];
  sidebar.hidden = true;
  await tendDocs(now, cx);
  assert.deepEqual(saves, [], "a hidden sidebar need not have started");
  sidebar.hidden = false;
  state.saved = false;
  await tendDocs(now, cx);
  assert.deepEqual(saves, [], "a working page has to confirm its drafts first");
  state.saved = true;
  await tendDocs(now + 60_000, cx);
  assert.deepEqual(saves, [1], "a working Home does not stand in for the missing sidebar");
  host.state.props = { part: "sidebar" };
  new Docs().init(null, cx);
  await tendDocs(now + 120_000, cx);
  assert.deepEqual(saves, [1], "both copies have now started, even if status still has the old error");
});

test("a refusal waits a minute before asking again, without spending a retry", async () => {
  const state = missingButtons();
  state.saved = false;
  for (let ms = 0; ms < 40 * 60_000; ms += 2000) await tendDocs(now + ms, state.cx);
  await tendDocs(now + 40 * 60_000 - 1, state.cx);
  assert.equal(state.statuses, 40);
  state.saved = true;
  await tendDocs(now + 40 * 60_000, state.cx);
  assert.deepEqual(state.saves, [1]);
});

test("three status failures separated by valid answers still allow a sidebar retry", async () => {
  const state = missingButtons();
  state.saved = false;
  for (let i = 0; i < 6; i++) {
    state.failed = i % 2 === 0;
    state.saved = i === 5;
    await tendDocs(now + i * 60_000, state.cx);
  }
  assert.deepEqual(state.saves, [1]);
});

test("Home can start before status reports the missing buttons, but a clean window stops asking", async () => {
  const state = missingButtons();
  state.errors = [];
  await tendDocs(now, state.cx);
  await tendDocs(now + 4000, state.cx);
  state.errors.push(problem);
  await tendDocs(now + 12000, state.cx);
  assert.deepEqual(state.saves, [1]);
  const clean = missingButtons();
  clean.errors = [];
  for (let i = 0; i < 20; i++) await tendDocs(now + i * 4000, clean.cx);
  assert.equal(clean.statuses, 3);
  assert.deepEqual(clean.saves, []);
});

test("buttons in the top row need no reload until the sidebar folds", async () => {
  const state = missingButtons();
  host.state.layout = sidebarAt(420, 1);
  await tendDocs(now, state.cx);
  assert.equal(state.statuses, 0);
  host.state.layout = sidebarAt(48);
  await tendDocs(now + 2000, state.cx);
  assert.deepEqual(state.saves, [1]);
});

for (const [why, change] of Object.entries({
  "hidden buttons": (sidebar) => (sidebar.children[0].hidden = true),
  "no pages in the layout": (sidebar) => (sidebar.children = []),
  "a page from before separate reporting": () => delete globalThis.tcDocsSidebarStarted,
}))
  test(`no sidebar check for ${why}`, async () => {
    const state = missingButtons();
    change(host.state.layout.children[0]);
    await tendDocs(now, state.cx);
    assert.equal(state.statuses, 0);
    assert.deepEqual(state.saves, []);
  });

test("the sidebar starts while Home confirms its drafts", async () => {
  const state = missingButtons();
  state.cx.sleep = async () => (globalThis.tcDocsSidebarStarted = true);
  await tendDocs(now, state.cx);
  assert.equal(globalThis.tcDocsSidebarStarted, true);
  assert.deepEqual(state.saves, []);
});

test("a missing Docs panel gets three logged attempts with increasing gaps, even with two sidebar copies", async () => {
  const { files, saves, checks } = start();
  await Promise.all([tendDocs(now), tendDocs(now)]);
  assert.deepEqual(checks, [["herdr-app", ["status"]]]);
  assert.deepEqual(saves, [1]);
  await tendDocs(now + 3999);
  assert.deepEqual(saves, [1]);
  await tendDocs(now + 4000);
  await tendDocs(now + 11999);
  assert.deepEqual(saves, [1, 2]);
  await tendDocs(now + 12000);
  await tendDocs(now + 60000);
  assert.deepEqual(saves, [1, 2, 3]);
  const log = files.get("/fake/herdr-app/herdr-errors.jsonl").trim().split("\n").map(JSON.parse);
  assert.deepEqual(
    log.map(({ says }) => says).sort(),
    [1, 2, 3].map((n) => `${problem}, retry ${n} of 3`),
  );
});

test("a failed update with a working page, other errors and a recovery during the status check leave Docs alone", async () => {
  for (const errors of [[], [problem + " (unknown)"], [problem.replace("docs", "side")], ["mod tc-docs: missing"]]) {
    const { files } = start(errors);
    await tendDocs(now);
    assert.equal(files.size, 0);
  }
  const live = start();
  globalThis.tcCarriesOn.set("page", []);
  await tendDocs(now);
  assert.equal(live.checks.length, 0);
  assert.equal(live.files.size, 0);
  const late = start();
  const pending = tendDocs(now);
  globalThis.tcDocsStarted = true;
  await pending;
  assert.equal(late.files.size, 0);
});

test("a recovery between attempts stops the saves, and an unrelated file is never replaced", async () => {
  const errors = [problem],
    recovering = start(errors);
  await tendDocs(now);
  errors.length = 0;
  await tendDocs(now + 4000);
  assert.deepEqual(recovering.saves, [1]);
  const clash = start();
  clash.files.set("/fake/herdr-app/mods/tc-docs/start.json", "{}");
  await tendDocs(now);
  assert.deepEqual(clash.saves, []);
});

for (const failure of ["exit", "reject", "stranded"]) {
  test(`a status check that fails (${failure}) is logged and another can still recover Docs`, async () => {
    const { files, saves } = start();
    const ok = host.state.exec;
    let resume;
    host.state.exec = async () => {
      if (failure === "exit") return { code: 1, stdout: "" };
      if (failure === "reject") throw new Error("timeout");
      return new Promise((done) => (resume = done));
    };
    const first = tendDocs(now);
    if (failure === "stranded") await new Promise(setImmediate);
    else await first;
    host.state.exec = ok;
    await tendDocs(now + 2000);
    assert.deepEqual(saves, []);
    await tendDocs(now + 4000);
    assert.deepEqual(saves, [1]);
    assert.match(files.get("/fake/herdr-app/herdr-errors.jsonl"), /couldn't check/);
    if (resume) {
      resume(await ok("herdr-app", ["status"]));
      await first;
      assert.deepEqual(saves, [1], "a late answer cannot repeat a save");
    }
  });
}

test("three failed checks stop the requests and a clean status stops them immediately", async () => {
  const { saves } = start();
  let calls = 0;
  host.state.exec = async () => (++calls, { code: 1, stdout: "" });
  for (let i = 0; i < 30; i++) await tendDocs(now + i * 2000);
  assert.equal(calls, 3);
  assert.deepEqual(saves, []);
  const { checks } = start([]);
  await tendDocs(now);
  await tendDocs(now + 10000);
  assert.equal(checks.length, 1);
});
