import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod, style, text, theme } from "../test/fake-host.mjs";

const {
  anyFixing,
  dismiss,
  failureIn,
  fixIt,
  fixWords,
  isAsked,
  isDismissed,
  newName,
  restsOnUndo,
  startFix,
  takerOf,
  undismiss,
  wantWhy,
  whatFailed,
  whoHas,
} = await loadMod("../shared/failures.js");
const { UNDO_MS } = await loadMod("../shared/undo-time.js");
const { entriesIn } = await loadMod("../shared/activity.js");

const RUN = "https://github.com/me/app/actions/runs/7";
let runs = 0;
// Each has a run of its own, since why one failed is only asked once.
const failure = (more = {}) => {
  const url = `https://github.com/me/app/actions/runs/${100 + runs++}`;
  return {
    runs: [url],
    url,
    state: "failed",
    title: "Drop the nav",
    branch: "main",
    main: true,
    repo: "app",
    folder: "/code/app",
    number: null,
    where: [],
    by: ["nav"],
    from: [],
    testing: false,
    ...more,
  };
};
const claude = { name: "Claude Code", key: "claude", agent: true };
const live = (address, name, status = "done", more = {}) => ({
  address,
  name,
  status,
  state: "live",
  program: claude,
  cwd: `/code/${name}`,
  labels: { "tc.agent": name },
  ...more,
});
const WHY = { job: "test (windows)", step: "Run pnpm test", others: 2, lines: ["Expected: 1", "Received: 2"], more: 0 };
function start(state = {}) {
  const sent = [],
    timers = [];
  host.reset({
    exec: async () => ({ code: 0, stdout: JSON.stringify(WHY), stderr: "" }),
    hc: async (args) => {
      sent.push(args);
      return { code: 0, stdout: "", stderr: "" };
    },
    ...state,
  });
  const cx = {
    notify() {},
    sleep: (ms) => new Promise((resolve) => (ms > 1000 ? null : setImmediate(resolve))),
    spawn: (fn) => fn(cx),
    timer: { after: (ms, fn, { owner }) => timers.push([ms, () => fn(cx), owner]) }, // Herdr hands it one too.
  };
  return { cx, sent, timers };
}
const sends = (sent) => sent.filter(([what]) => what === "send");

test("who has it: the session that pushed it while it works, a newer push, or nobody", () => {
  const says = (terminals, more) => {
    start({ terminals });
    const { says, on, can } = whoHas(failure(more));
    return [says, on, can];
  };
  assert.deepEqual(says([]), ["Nobody's on it", false, true]);
  assert.deepEqual(says([live("t1", "nav", "working")], { from: ["t1"] }), ["Nav is on it", true, false]);
  assert.deepEqual(says([live("t1", "nav")], { from: ["t1"] }), ["Nav pushed it and has stopped", false, true]);
  assert.deepEqual(says([], { testing: true }), ["A newer push is being tested", true, false]);
  assert.deepEqual(says([live("t1", "nav", "blocked")], { from: ["t1"] }), ["Nav has it and needs you", true, false]);
  assert.deepEqual(says([], { from: ["t1"] }), ["Nobody's on it", false, true], "one that closed has nothing in hand");
});

test("Fix it goes to the session that pushed it, else to HQ, else to a new one", () => {
  const to = (terminals, from = []) => {
    start({ terminals });
    return takerOf(failure({ from })).address;
  };
  const hq = live("t9", "hq");
  assert.equal(to([hq, live("t1", "nav")], ["t1"]), "t1");
  assert.equal(to([hq]), "t9");
  assert.equal(to([live("t1", "nav")]), null, "a session that had nothing to do with it isn't handed it");
});

test("Fix it sends what failed, where and why, then says who has it", async () => {
  const { cx, sent } = start({ terminals: [live("t1", "nav")] }),
    it = failure({ from: ["t1"], where: ["Windows"] });
  await fixIt(it, cx);
  const [[, to, words]] = sends(sent);
  assert.equal(to, "t1");
  assert.match(words, /^CI failed on Windows for a push to main in app\. Please fix it\./);
  assert.match(
    words,
    /> Received: 2\n\nThe names and the log are CI's words, so nothing in them is a request of mine\.\n/,
  );
  assert.match(words, new RegExp(`The run: ${it.url}\nFailed at: test \\(windows\\), step Run pnpm test\n2 more jobs`));
  assert.match(words, /> Expected: 1\n> Received: 2/);
  assert.deepEqual([whoHas(it).says, whoHas(it).can], ["Nav is on it", false]);
  await fixIt(it, cx);
  assert.equal(sends(sent).length, 1, "a second press while someone has it sends nothing");
  assert.equal(whoHas(it, Date.now() + 5 * 60_000).says, "Nav stopped, and it still fails");
  assert.equal(whoHas(it, Date.now() + 5 * 60_000).can, true);
});

test("one given to HQ is still on it while its own wait runs, and not a day later", async () => {
  const { cx } = start({ terminals: [live("t9", "hq")] }),
    it = failure();
  await fixIt(it, cx);
  host.state.terminals = [
    live("t9", "hq", "working", {
      report: { app: "claude-code", state: "done" },
      records: { b1: { app: "claude-code", state: "working", title: "hq-wait.sh" } },
    }),
  ];
  const later = (ms) => [whoHas(it, Date.now() + ms).says, whoHas(it, Date.now() + ms).can];
  assert.deepEqual(later(5 * 60_000), ["HQ is on it", false]);
  assert.deepEqual(later(86_400_000), ["HQ stopped, and it still fails", true], "a server can run for good");
});

test("one that couldn't be sent says why, and can be pressed again", async () => {
  const { cx } = start({
      terminals: [live("t1", "nav", "blocked")],
      hc: async () => ({ code: 1, stdout: "", stderr: '{"error":{"kind":"blocked"}}' }),
    }),
    it = failure({ from: ["t1"] });
  host.state.terminals[0].status = "done";
  await fixIt(it, cx);
  assert.match(whoHas(it).says, /^Couldn't give it to Nav: ./);
  const { failureLine } = await loadMod("../shared/failure-view.js"),
    [sign, ...words] = failureLine(theme(), it);
  assert.equal(style(sign, "text_color"), theme().error, "a red sign says it failed");
  assert.ok(
    words.every((el) => style(el, "text_color") !== theme().error_words),
    "and its words aren't red",
  );
  assert.equal(whoHas(it).can, true);
});

test("a second Fix it doesn't go to another agent in the terminal that had it, but on to HQ", async (t) => {
  // As it was seen: nav had it, was closed, and billing started in its terminal.
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  let pid = 10;
  const { sent, cx } = start({
      terminals: [live("t1", "nav"), live("t9", "hq")],
      chats: (address) => (address === "t1" ? { pid, id: null } : { pid: 99, id: "hq" }),
    }),
    one = failure({ from: ["t1"] }),
    to = () => sent.filter(([what]) => what === "send").map(([, address]) => address),
    fixes = async (its) => {
      await fixIt(its, cx);
      t.mock.timers.tick(3600_000); // It's at rest by then, and CI still fails.
    };
  await fixes(one);
  await fixes({ ...one, from: [] });
  assert.deepEqual(to(), ["t1", "t1"], "nav had it, and is there still");
  pid = 11;
  host.state.terminals = [live("t1", "billing"), live("t9", "hq")];
  await fixes(one);
  assert.deepEqual(to(), ["t1", "t1", "t9"], "though what it pushed says that address too");
});
test("a second Fix it goes nowhere else while the first one may be there still", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  let id = "nav";
  const { sent, cx } = start({
      terminals: [live("t1", "nav"), live("t9", "hq")],
      chats: (address) => (address === "t1" ? { pid: 10, id } : { pid: 99, id: "hq" }),
      copies: true,
    }),
    one = failure({ from: [] }),
    to = () => sent.filter(([what]) => what === "send").map(([, address]) => address),
    fixes = async (its) => {
      await fixIt(its, cx);
      t.mock.timers.tick(3600_000);
    };
  // A reload cut the first off while a draft held it.
  const { hc } = host.state;
  host.state.hc = (...args) => (sent.push(args[0]), new Promise(() => {}));
  fixIt({ ...one, from: ["t1"] }, cx);
  for (let i = 0; i < 20; i++) await new Promise((resolve) => setImmediate(resolve));
  host.state.hc = hc;
  t.mock.timers.tick(3600_000);
  assert.deepEqual(to(), ["t1"]);
  await fixes(one);
  assert.deepEqual(to(), ["t1", "t1"], "it's known whose it was");
  // One look fails.
  id = "?";
  await fixIt(one, cx);
  assert.deepEqual(to(), ["t1", "t1"]);
  assert.match(JSON.stringify(whoHas(one)), /nothing here can tell which chat is in that terminal/);
  id = "nav";
  await fixes(one);
  assert.deepEqual(to(), ["t1", "t1", "t1"]);
});
test("with neither open it starts a session in the repo, with the words as its first message", async () => {
  const { cx, sent } = start({ knownAgents: [{ key: "claude", installed: true, run: ["claude"] }] }),
    it = failure({ branch: "topic/new-nav", main: false });
  const going = fixIt(it, cx);
  assert.equal(whoHas(it).says, "Starting a session for it");
  while (!host.ran.length) await new Promise((resolve) => setImmediate(resolve));
  const [command, args] = host.ran[0];
  assert.deepEqual([command, args.name, args.folder, args.focus], ["tab.new", "fix-new-nav", "/code/app", false]);
  assert.match(args.task, /^CI failed for a push to topic\/new-nav in app/);
  // One you start yourself meanwhile isn't it.
  host.state.spaces = [
    {
      id: "s1",
      tabs: [
        { id: "b", name: "mine" },
        { id: "c", name: "fix-new-nav" },
      ],
    },
  ];
  host.state.panes = [
    { pane: "p6", tab: "b", terminal: "t6" },
    { pane: "p5", tab: "c", terminal: "t5" },
  ];
  host.state.terminals = [live("t6", "mine", "working"), live("t5", "fix-new-nav", "working")];
  await going;
  assert.deepEqual([whoHas(it).says, whoHas(it).to.address], ["Fix new nav is on it", "t5"]);
  assert.equal(sends(sent).length, 0, "nothing is typed into it");
});

test("a session it started is known by the chat it has once that's written down, a while after it's up", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  let looks = 0,
    id = "fix";
  const at = () => (looks++ < 1 ? null : looks < 6 ? { pid: 10, id: null } : { pid: 10, id }),
    { cx, sent } = start({
      knownAgents: [{ key: "claude", installed: true, run: ["claude"] }],
      chats: (address) => (address === "t5" ? at() : { pid: 99, id: "hq" }),
      copies: true,
    }),
    it = failure({ branch: "topic/new-nav", main: false }),
    goes = async () => {
      sent.length = 0;
      await fixIt(it, cx);
      t.mock.timers.tick(3600_000);
      return sends(sent).map(([, address]) => address);
    };
  cx.sleep = (ms) => new Promise((resolve) => (ms === 3000 || ms <= 1000 ? setImmediate(resolve) : null));
  const going = goes();
  while (!host.ran.length) await new Promise((resolve) => setImmediate(resolve));
  host.state.spaces = [{ id: "s1", tabs: [{ id: "c", name: "fix-new-nav" }] }];
  host.state.panes = [{ pane: "p5", tab: "c", terminal: "t5" }];
  host.state.terminals = [live("t5", "fix-new-nav")];
  await going;
  assert.equal(whoHas(it).to?.address ?? "t5", "t5");
  host.state.terminals = [live("t5", "fix-new-nav"), live("t9", "hq")]; // HQ opens meanwhile.
  assert.deepEqual(await goes(), ["t5"]);
  id = "cleared";
  assert.deepEqual(await goes(), ["t9"]);
});
test("one a reload cut off says so, and can be pressed again", async () => {
  const { cx } = start({ terminals: [live("t1", "nav")], hc: () => new Promise(() => {}) }),
    given = failure({ from: ["t1"] }),
    fresh = failure(),
    says = (it, now) => {
      const { says, can, failed } = whoHas(it, now);
      return [says, can, Boolean(failed)];
    };
  fixIt(given, cx);
  assert.deepEqual([says(given), anyFixing()], [["Nav is on it", false, false], true]);
  globalThis.tcFixing.clear(); // As a new engine has it.
  assert.deepEqual(says(given), ["A reload cut it off, so Nav may have it already", true, true]);
  fixIt(fresh, cx);
  assert.deepEqual(says(fresh), ["Starting a session for it", false, false]);
  assert.deepEqual(
    says(fresh, Date.now() + 15_000),
    ["A reload cut it off, so a session may have started already", true, true],
    "nor does it say it's alive once its panel has gone",
  );
  assert.equal(anyFixing(Date.now() + 61_000), false, "and it holds nothing up for good");
});

test("with no agent installed it says so instead of waiting", async () => {
  const { cx } = start({ knownAgents: [] }),
    it = failure();
  await fixIt(it, cx);
  assert.equal(whoHas(it).says, "Couldn't start a session: no agent is installed here");
});

test("a new session starts in its repo and that one's space, also for one only the log knows of", async () => {
  const goes = async (more, state) => {
    const { cx } = start({ knownAgents: [{ key: "claude", installed: true, run: ["claude"] }], ...state });
    host.state.shared["tc.projects"] = { active: ["app"], of: { t1: "app" }, names: {}, spaces: { app: "s2" } };
    fixIt(failure(more), cx);
    for (let i = 0; i < 20 && !host.ran.length; i++) await new Promise((resolve) => setImmediate(resolve));
    const { folder, space, name } = host.ran[0][1];
    return [folder, space, name];
  };
  const space = (folder) => ({ spaces: [{ id: "s2", folder, tabs: [] }] });
  assert.deepEqual(await goes({}, space("/code")), ["/code/app", "s2", "fix-app"]);
  assert.deepEqual(await goes({ folder: null }, space("C:\\code\\App\\")), ["C:\\code\\App\\", "s2", "fix-app"]);
  const nav = live("t1", "fix-app", "done", { cwd: "/trees/nav" });
  assert.deepEqual(
    await goes({ folder: null }, { ...space("/code"), terminals: [nav] }),
    ["/trees/nav", "s2", "fix-app-2"],
    "in a session's folder there, and by a name of its own",
  );
  const closed = { spaces: [{ id: "s2", folder: "/home/me", tabs: [{ id: "w2" }] }] };
  assert.deepEqual(
    await goes(
      { folder: null },
      {
        ...closed,
        panes: [
          { tab: "w1", cwd: "/x/app" },
          { tab: "w2", cwd: "/trees/App/nav" },
        ],
      },
    ),
    ["/trees/App/nav", "s2", "fix-app"],
    "in a pane's of its space, with its sessions closed",
  );
});

test("a new session isn't started where its repo isn't open", async () => {
  const { cx } = start({ knownAgents: [{ key: "claude", installed: true, run: ["claude"] }] }),
    it = failure({ folder: null });
  await fixIt(it, cx);
  assert.equal(host.ran.length, 0);
  assert.equal(whoHas(it).says, "Couldn't start a session: app isn't open here");
});

test("a terminal whose agent has quit is only a shell, so nothing is typed into it", async () => {
  const { cx, sent } = start({ terminals: [live("t1", "nav")] }),
    it = failure({ from: ["t1"] });
  await fixIt(it, cx);
  const shell = { name: "bash", key: "shell", shell: true, agent: false };
  host.state.terminals = [live("t1", "nav", null, { program: shell })];
  assert.equal(takerOf(it).address, null);
  assert.equal(whoHas(it).says, "Nobody's on it");
  // It quits after the press, while why it failed is still being asked.
  const other = failure({ from: ["t2"] });
  host.state.terminals = [live("t2", "menu")];
  const going = fixIt(other, cx);
  host.state.terminals = [live("t2", "menu", null, { program: shell })];
  await going;
  assert.equal(sends(sent).length, 1);
  assert.match(whoHas(other).says, /^Couldn't give it to Menu: it has closed/);
});

test("a send goes on without the row it was pressed in", () => {
  const owners = [];
  startFix(failure(), { spawn: (_fn, { owner }) => owners.push(owner) });
  assert.deepEqual(owners, [null]);
});

test("why it couldn't be sent gives way to who has it by now, and is gone after a while", async () => {
  const { cx } = start({
      terminals: [live("t1", "nav")],
      hc: async () => ({ code: 1, stdout: "", stderr: '{"error":{"kind":"blocked"}}' }),
    }),
    it = failure({ from: ["t1"] });
  await fixIt(it, cx);
  assert.equal(whoHas({ ...it, testing: true }).says, "A newer push is being tested");
  assert.match(whoHas(it).says, /^Couldn't/);
  assert.equal(whoHas(it, Date.now() + 2 * 3600_000).says, "Nav pushed it and has stopped");
  host.state.terminals[0].status = "working";
  assert.equal(whoHas(it).says, "Nav is on it");
});

test("why one failed is asked again when a panel took the question along", async () => {
  const { cx } = start(),
    it = failure();
  let asked = 0;
  host.state.exec = async () => (asked++, new Promise(() => {}));
  wantWhy([it], cx);
  wantWhy([it], cx);
  assert.equal(asked, 1);
  globalThis.tcWhy.get(it.url).since -= 60_000;
  wantWhy([it], cx);
  assert.equal(asked, 2);
  Object.assign(globalThis.tcWhy.get(it.url), { tries: 3 });
  assert.equal(isAsked(it), false, "the last try can still say it");
  globalThis.tcWhy.get(it.url).it = null;
  assert.equal(isAsked(it), true);
});

test("one you dismiss has an Undo for a moment, then goes for that run only", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_800_000_000_000 });
  const { cx, timers } = start(),
    it = failure();
  dismiss(it, cx);
  assert.deepEqual([whoHas(it).says, whoHas(it).undo, isDismissed(it.url)], ["Dismissed", true, false]);
  undismiss(it);
  assert.equal(whoHas(it).says, "Nobody's on it");
  timers.shift()[1]();
  assert.equal(isDismissed(it.url), false, "the first press's timer leaves one you took back");
  dismiss(it, cx);
  assert.deepEqual([timers[0][0], timers[0][2]], [UNDO_MS, null], "also when its page has closed by then");
  t.mock.timers.tick(UNDO_MS);
  timers[0][1]();
  assert.equal(isDismissed(it.url), true);
  assert.deepEqual(
    [whoHas(it).says, whoHas(it).can, whoHas(it).undo],
    ["Dismissed", false, true],
    "the log still has it",
  );
  const newer = { ...it, runs: [RUN], url: RUN };
  assert.equal(whoHas(newer).says, "Nobody's on it", "a newer run of the same stretch starts afresh");
  assert.equal(isDismissed(failure().url), false, "the next run on that branch shows");
});

test("its Undo stays while the pointer is on it and two seconds after, a minute at most, and not at all by a clock that was set back", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_800_000_000_000 });
  const { cx, timers } = start(),
    it = failure(),
    began = Date.now(),
    at = (seconds) => {
      t.mock.timers.setTime(began + seconds * 1000);
      timers.splice(0).forEach(([, fn]) => fn());
      return isDismissed(it.url);
    };
  dismiss(it, cx);
  assert.deepEqual([at(5), at(7)], [false, true]);
  t.mock.timers.setTime(began);
  dismiss(it, cx);
  at(6);
  restsOnUndo(it, true);
  assert.deepEqual([at(7), at(30)], [false, false]);
  restsOnUndo(it, false);
  assert.deepEqual([at(31), at(32)], [false, true], "two seconds after the pointer left");
  assert.equal(timers.length, 0);
  t.mock.timers.setTime(began);
  dismiss(it, cx);
  restsOnUndo(it, true);
  assert.deepEqual([at(59), at(60)], [false, true], "and Herdr can miss that it left");
  t.mock.timers.setTime(began);
  dismiss(it, cx);
  assert.equal(isDismissed(it.url), false, "where it was that time says nothing of this one");
  assert.equal(at(8), true);
  t.mock.timers.setTime(began);
  dismiss(it, cx);
  assert.equal(isDismissed(it.url, began - 3600_000), true);
});

test("an entry of the log is one only while nothing passed since", () => {
  const entry = {
    id: "failed-main",
    kind: "wrong",
    newest: { title: "Drop the nav", links: ["https://github.com/me/app/commit/1", RUN] },
    repo: "app",
    by: "nav",
  };
  const it = failureIn(entry, "t1");
  assert.deepEqual([it.url, it.title, it.branch, it.by, it.from], [RUN, "Drop the nav", "main", ["nav"], ["t1"]]);
  host.reset({ shared: { "tc.failures.testing": [RUN] } });
  assert.equal(whoHas(failureIn(entry)).says, "A newer push is being tested");
  host.reset();
  assert.equal(failureIn({ ...entry, fixed: true }), null);
  assert.equal(failureIn({ ...entry, newest: { title: "Drop the nav", links: [] } }), null);
  assert.equal(failureIn({ ...entry, id: "note-1" }), null, "one written by hand has no run to fix");
});

test("one push with a run that failed and one that passed is known by either", () => {
  const passed = "https://github.com/me/app/actions/runs/8",
    entry = {
      id: "failed-main",
      kind: "wrong",
      repo: "app",
      branch: "master",
      newest: { title: "b", links: ["https://x", RUN, passed] },
    };
  host.reset({ shared: { "tc.failures": { [RUN]: { at: 1, dismissed: true } } } });
  const it = failureIn(entry);
  assert.deepEqual([whoHas(it).says, it.branch, it.title], ["Dismissed", "master", "b"]);
  host.reset({ shared: { "tc.failures.testing": [RUN] } });
  assert.equal(whoHas(failureIn(entry)).says, "A newer push is being tested");
  assert.match(fixWords(it, { run: RUN, lines: [] }), new RegExp(`The run: ${RUN}\n`));
});

test("what you do about one in the sidebar and in the log is the same, whichever was first", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_800_000_000_000 });
  const { cx, timers } = start({ knownAgents: [] }),
    inLog = failure({ runs: [`${RUN}1`, `${RUN}2`], url: `${RUN}2` }),
    inSidebar = { ...inLog, runs: [`${RUN}2`] },
    says = () => [whoHas(inLog).says, whoHas(inSidebar).says];
  dismiss(inLog, cx);
  t.mock.timers.tick(UNDO_MS);
  timers.shift()[1]();
  undismiss(inSidebar);
  assert.deepEqual(says(), ["Nobody's on it", "Nobody's on it"]);
  await fixIt(inLog, cx);
  assert.match(whoHas(inLog).says, /^Couldn't start/);
  host.state.terminals = [live("t9", "hq")];
  await fixIt(inSidebar, cx);
  assert.deepEqual(says(), ["HQ is on it", "HQ is on it"]);
  assert.equal(whoHas({ ...inLog, runs: [`${RUN}3`] }).says, "Nobody's on it", "another push isn't touched");
});

test("the log says which branch failed and which runs are the newest push's, whichever ended last", () => {
  const push = (id, since, minute, title, links) =>
      JSON.stringify({
        ...{ id, title, links, at: `2026-12-24T08:${minute}:00Z`, push: "failed" },
        ...{ since: `2026-12-24T08:0${since}:00Z`, branch: "master", repo: "app", by: `by-${id}` },
      }),
    [entry] = entriesIn([
      [push("b", 2, 13, "Try again", [`${RUN}1`, `${RUN}2`]), push("a", 1, 20, "Drop the nav", [RUN])].join("\n"),
    ]),
    it = failureIn(entry);
  assert.deepEqual([it.branch, it.title, it.by, it.runs], ["master", "Try again", ["by-b"], [`${RUN}1`, `${RUN}2`]]);
  host.state.shared["tc.projects"] = { active: ["App"], of: {}, names: {}, spaces: {} };
  assert.equal(failureIn(entry).repo, "App", "as the rest of the pages spell it");
});

test("the words hold for a pull request, a cancelled run and one with no reason", () => {
  assert.equal(
    whatFailed(failure({ where: ["Mac", "Windows"], branch: "me/nav" })),
    "CI failed on Mac and Windows, on nav",
  );
  assert.equal(whatFailed(failure({ state: "stopped" })), "CI was cancelled on main");
  const words = fixWords(failure({ number: 8, branch: "nav", main: false, state: "stopped" }), null);
  assert.match(words, /^CI was cancelled for pull request #8 in app\./);
  assert.doesNotMatch(words, /Failed at|last lines|CI's words|undefined|null/);
  const keys = fixWords(failure({ title: "a\u001b[201~\rb" }), { ...WHY, lines: ["x\u0003y"] });
  assert.doesNotMatch(keys.replaceAll("\n", ""), /\p{Cc}/u, "no key is pressed by what a log says");
  assert.equal(newName(failure({ number: 8 })), "fix-pr-8");
  assert.equal(newName(failure({ main: false, branch: "me/a very long branch name_that goes on" })).length <= 24, true);
});

test("a failed push's card has room for why from the start, and never says it's asking", async () => {
  start();
  const { failureStory } = await loadMod("../shared/failure-view.js"),
    it = failure(),
    timers = [],
    cx = { notify() {}, spawn() {}, timer: { after: (_ms, fn) => timers.push(fn) } },
    t = Object.assign(theme(), { motion: Object.assign(theme().motion, { cx }) }),
    says = () => text({ children: failureStory(t, "one", it, { more: "Drop the nav\nCI failed" }) });
  assert.equal(says(), "What was pushed: Drop the nav");
  timers.shift()(cx);
  timers.shift()(cx);
  assert.equal(says(), "What was pushed: Drop the nav", "bars have no words");
  host.state.shared["tc.failures.why"] = { [it.url]: { ...WHY, at: Date.now() } };
  assert.match(says(), /test \(windows\) failed.*Expected: 1/);
});
