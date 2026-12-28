import { test } from "node:test";
import assert from "node:assert/strict";
import { heldView, host, loadMod, style } from "../test/fake-host.mjs";

// Its tooltip on one line.
const heard = ({ says }) => [says.title, says.under].filter(Boolean).join(" · ");

const { div } = await import("gpui-kit"),
  { MARKS } = await loadMod("../shared/work-states.js"),
  { askedOf, cutName, paneState, tabFace, tabMark, markPx, folderName, folderPath, liveTerminals, whereIn } =
    await loadMod("../shared/tab.js"),
  { ICON } = await loadMod("../shared/look.js");
const claude = { name: "Claude Code", agent: true, icon: "claude.svg" },
  shell = { name: "pwsh", shell: true, icon: "shell.svg", tint: true },
  vim = { name: "vim", icon: "vim.svg" };
const pane = (over) => ({ tab: "t", terminal: over?.mod ? null : "k1", program: claude, ...over });
const face = (panes, { tab = {}, live = [], ...state } = {}) => {
  host.reset({ home: "C:\\Users\\sam", ...state });
  return tabFace({ id: "t", ...tab }, panes, new Map(live.map((k) => [k.address, k])));
};

test("a tab opened as Files goes by the session that's beside it now, and one you named stays", () => {
  const both = [pane({ mod: "tc-files", program: null }), pane()];
  assert.equal(face(both, { tab: { name: "Files", named: true } }).name, "New session");
  assert.equal(face(both, { tab: { name: "invoices", named: true } }).name, "invoices");
  assert.equal(face(both.slice(0, 1), { tab: { name: "Files", named: true } }).name, "Files");
});

test("an agent tab and pane go from New session to the title of the work", async () => {
  const { stripName } = await loadMod("../shared/tab.js"),
    program = { name: "OpenCode", key: "opencode", agent: true };
  for (const [title, name] of [
    ["OpenCode", "New session"],
    ["OC | ", "New session"],
    ["OC | Fix the footer", "Fix the footer"],
  ]) {
    const one = pane({ program, title });
    assert.deepEqual([face([one]).name, stripName(one)], [name, name]);
  }
  assert.equal(stripName(pane({ name: "custom", title: "✳ Claude Code" })), "custom");
  assert.equal(stripName(pane({ program: shell, title: "/code/shop" })), "pwsh");
  assert.equal(stripName(pane({ program: vim, title: "notes.txt" })), "notes.txt");
});

test("only a turn that finished has a check, not one you stopped yourself", () => {
  const state = (report) => {
    host.reset({
      agents: [{ address: "k1", status: "done" }],
      terminals: [{ address: "k1", state: "live", status: report.state, report }],
    });
    return tabFace({ id: "t" }, [pane({ status: "done" })], liveTerminals()).state;
  };
  assert.equal(state({ app: "claude-code", state: "done" }), "done");
  assert.equal(state({ app: "claude-code", state: "idle" }), null, "Claude Code says idle of one that was cut off");
  assert.equal(state({ app: "opencode", state: "idle" }), "done", "OpenCode says it of every one");
});

test("a tab says what is open in it", () => {
  const live = [{ address: "k1", name: "nav-flicker" }];
  assert.equal(face([pane()], { live }).name, "Nav flicker", "an agent by the name its row has");
  assert.equal(
    face([pane({ program: shell, cwd: "C:\\Users\\sam\\shop\\" })]).name,
    "shop",
    "a resting shell by its folder",
  );
  assert.equal(face([pane({ program: shell, cwd: "c:/users/sam" })]).name, "~");
  assert.equal(face([pane({ program: vim, cwd: "C:\\Users\\sam\\shop" })]).name, "vim", "anything else by its program");
  const page = [pane({ pane: "d", program: null, mod: "tc-docs" })],
    shows = (id) => ({ panes: page, shared: { "tc.docs.shows": { d: id } } });
  assert.deepEqual(
    ["home", "agents", "docs", "activity"].map((id) => face(page, shows(id)).name),
    ["Home", "Agents", "Docs", "Activity"],
    "one of our pages by which it is",
  );
  const beside = [...page, pane({ pane: "k", program: shell, cwd: "/x/shop" })];
  assert.equal(
    face(beside, { ...shows("home"), panes: beside }).name,
    "shop",
    "a terminal's name stays with a page put to its left",
  );
  const left = { tab: { named: true, name: "Home" } };
  assert.equal(
    face(page, { ...shows("agents"), ...left }).name,
    "Agents",
    "at once when the page it was named after closed",
  );
  const byPage = { "tc.docs.shows": { d: "home" }, "tc.docs.named": { t: ["Home"] } };
  assert.equal(face(beside, { panes: beside, shared: byPage, ...left }).name, "shop", "or got a terminal beside it");
  assert.equal(face(beside, { ...shows("home"), panes: beside, ...left }).name, "Home", "but not a name you gave it");
  assert.equal(face([]).name, "Terminal", "one with nothing in it yet");
});

test("where a session works is its project and branch, and says nothing its tab says already", () => {
  const at = { terminal: "k1", cwd: "C:\\Users\\sam\\trees\\sam-nav", branch: "sam/nav" };
  host.reset({
    home: "C:\\Users\\sam",
    shared: { "tc.projects": { active: [], of: { k1: "billing" }, names: {}, spaces: {} } },
  });
  assert.deepEqual(whereIn(at, "nav"), ["billing", "sam/nav"], "a worktree's folder would only say its branch again");
  assert.deepEqual(
    whereIn({ ...at, terminal: "k2" }, "nav"),
    ["sam-nav", "sam/nav"],
    "with no project known, its folder",
  );
  assert.deepEqual(whereIn({ ...at, terminal: "k2" }, "Sam-Nav"), ["sam/nav"]);
  assert.deepEqual(whereIn({ ...at, terminal: "k2", branch: null }, "sam-nav"), []);
  assert.equal(folderPath("c:/users/SAM/code"), "~/code");
  assert.equal(folderPath("C:\\Users\\samuel"), "C:\\Users\\samuel");
});

test("a name someone gave wins, and one Herdr made from the program doesn't", () => {
  const live = [{ address: "k1", name: "nav-flicker" }];
  assert.equal(face([pane()], { live, tab: { named: true, name: "Sign-in" } }).name, "Sign-in");
  assert.equal(face([pane()], { live, tab: { named: true, name: "Claude Code" } }).name, "Nav flicker");
});

test("a tab knows who its session is, also under a name you gave it", () => {
  const live = [{ address: "k1", name: "nav-flicker" }],
    shared = { "tc.side.worn": { k1: "wolf" } };
  assert.equal(face([pane()], { live, shared }).quiet, "Wolf");
  assert.equal(face([pane()], { live }).quiet ?? null, null);
  assert.match(heard(face([pane()], { live, shared })), /Wolf/);
  const yours = face([pane()], { live, shared, tab: { named: true, name: "api-v2" } });
  assert.deepEqual([yours.name, yours.quiet], ["api-v2", "Wolf"], "what you called it stays as you wrote it");
});

test("two agents in one tab: it's named after the first and marked for the one that needs you", () => {
  const two = face(
    [
      pane({ program: shell, terminal: "k0", cwd: "/x/shop" }),
      pane({ status: "working" }),
      pane({ terminal: "k2", status: "blocked" }),
    ],
    {
      live: [
        { address: "k1", name: "hq" },
        { address: "k2", name: "invoices" },
      ],
    },
  );
  assert.equal(two.name, "HQ");
  assert.equal(two.state, "blocked");
  assert.equal(two.icon, "claude.svg");
  assert.equal(heard(two), "HQ, shop, Invoices · Needs you");
});

test("a session name keeps its start and its tooltip tells two similar names apart", () => {
  const live = [{ address: "k1", name: "faster-home-keyboard-presses" }],
    middle = (its) => Boolean(style(cutName(div(), its), "text_ellipsis_middle"));
  for (const end of ["presses", "repeats"]) {
    const tab = face([pane()], { live: [{ address: "k1", name: `faster-home-keyboard-${end}` }] });
    assert.equal(middle(tab), false);
    assert.ok(heard(tab).includes(`Faster Home keyboard ${end}`));
  }
  assert.equal(middle(face([pane()], { live, tab: { named: true, name: "The spring release" } })), false);
});

test("a finished turn you've looked at is at rest in its tab, as in the sidebar, and hides no one else's mark", () => {
  // A terminal's own word stays "done"; Herdr's agents have been looked at.
  host.reset({
    terminals: [
      { address: "k1", name: "nav", status: "done" },
      { address: "k2", name: "menu", status: "working" },
    ],
    agents: [
      { address: "k1", status: "idle" },
      { address: "k2", status: "working" },
    ],
  });
  assert.equal(tabFace({ id: "t" }, [pane({ status: "idle" })], liveTerminals()).state, null);
  assert.equal(
    tabFace({ id: "t" }, [pane({ status: "idle" }), pane({ terminal: "k2", status: "working" })], liveTerminals())
      .state,
    "working",
  );
});

const DAY = 864e5,
  askDoc = (path, over) => ({
    path: `/d/${path}.md`,
    title: `The ${path} doc`,
    ask: "Question 41",
    at: Date.now(),
    ...over,
  });
// The Docs tab with `said` of the doc in it, and `needs` waiting.
const docsTab = (said, needs = [], { tab = {}, name = "Docs", ...more } = {}) => {
  const page = [pane({ pane: "d", program: null, mod: "tc-docs", name: "Docs" })];
  return face(page, {
    panes: page,
    tab: { named: true, name, ...tab },
    shared: {
      "tc.docs.shows": { d: "docs" },
      "tc.docs.needs": needs,
      ...(said && { "tc.docs.shown": { d: { path: null, title: null, away: false, left: {}, ...said } } }),
      ...more,
    },
  });
};
const says = ({ name, state, asks }) => [name, state, asks];
const reading = { path: "/d/notes.md", title: "Release notes" };

test("a doc that begins to ask while the tab is behind another names it and marks it", () => {
  const font = askDoc("font"),
    away = { ...reading, away: true };
  assert.deepEqual(says(docsTab(away, [font])), ["The font doc", "blocked", 1]);
  assert.match(heard(docsTab(away, [font])), /The font doc · Needs you: Question 41$/);
  assert.deepEqual(
    says(docsTab(away, [font, askDoc("tax", { at: Date.now() - 9 })])),
    ["The font doc", "blocked", 2],
    "the newest of several, and how many",
  );
  assert.match(
    heard(docsTab(away, [font, askDoc("tax", { at: Date.now() - 9 })])),
    /The font doc · Needs you: Question 41, and 1 more doc needs you$/,
  );
  assert.deepEqual(says(docsTab({ away: true }, [font])), ["The font doc", "blocked", 1], "over the list too");
  assert.deepEqual(
    says(docsTab(away, [])),
    ["Release notes", null, 0],
    "answered meanwhile, it's the doc you were reading again",
  );
  assert.deepEqual(
    says(docsTab(away, [askDoc("old", { at: Date.now() - 9 * DAY })])),
    ["Release notes", null, 0],
    "one from days ago only stands in the list, as in the Inbox",
  );
});

test("behind another, one you left open while it asks keeps the tab, and one you went on from gives it up until it asks again", () => {
  const font = askDoc("font"),
    tax = askDoc("tax", { at: Date.now() - 9 });
  assert.equal(
    docsTab({ path: tax.path, title: tax.title, away: true }, [font, tax]).name,
    "The tax doc",
    "you come back to where you were",
  );
  const left = { [font.path]: font.at };
  assert.deepEqual(
    says(docsTab({ ...reading, away: true, left }, [font])),
    ["Release notes", null, 1],
    "it's still counted",
  );
  assert.equal(docsTab({ ...reading, away: true, left }, [{ ...font, at: font.at + 5 }]).name, "The font doc");
  assert.equal(docsTab({ away: true, left }, [font]).name, "The font doc", "the list has no place to lose");
});

test("a name you gave the Docs tab stays, with its mark", () => {
  const font = askDoc("font"),
    mine = docsTab({ ...reading, away: true }, [font], { name: "Reading" });
  assert.deepEqual(says(mine), ["Reading", "blocked", 1]);
  assert.match(heard(mine), /^Reading, The font doc · Needs you/, "its tooltip has which doc");
  assert.equal(
    docsTab(reading, [], { name: "Docs", "tc.docs.named": { t: ["Home"] } }).name,
    "Docs",
    "even Docs, where the page had named it something else",
  );
});

test("an agent that only waits on a command shows what its work came to, like a failed run", () => {
  const k = {
    address: "k1",
    told: "working",
    status: "working",
    report: { app: "claude-code", state: "done" },
    records: { b1: { state: "working", app: "claude-code", title: "Watch CI" } },
  };
  const as = (mark) => {
    host.reset({ shared: mark ? { [MARKS]: { k1: mark } } : {} });
    return paneState(pane(), k);
  };
  assert.deepEqual([as(null), as("wrong"), as("shipped")], ["waiting", "wrong", "shipped"]);
});

test("a session at rest that waits on you is marked so, and says what for unless it has a prompt or an error of its own", () => {
  const is = (k) => {
    const shown = { address: "t1", program: { key: "claude", name: "Claude Code", agent: true }, ...k };
    host.reset({ shared: { "tc.yours": { t1: { says: "Try it on your phone" } } } });
    return [paneState({ terminal: "t1", status: shown.status }, shown), askedOf(shown)];
  };
  assert.deepEqual(is({ status: "idle" }), ["blocked", "Try it on your phone"]);
  assert.deepEqual(is({ status: "error" }), ["blocked", null]);
  assert.equal(is({ status: "working" })[0], "working");
  host.reset({});
  const limited = {
    address: "t1",
    status: "error",
    report: {
      app: "claude-code",
      state: "error",
      msg: "You've hit your 5-hour limit · resets 7pm (America/Los_Angeles)",
    },
  };
  assert.deepEqual([paneState({ terminal: "t1", status: "error" }, limited), askedOf(limited)], ["waiting", null]);
});

test("a tab doesn't read what its agent says until a card or a tooltip says it, or each word would draw the whole row", () => {
  let read = 0;
  const report = {
    app: "claude-code",
    state: "working",
    get msg() {
      read++;
      return "Reading";
    },
  };
  const it = face([pane({ status: "working" })], { live: [{ address: "k1", status: "working", report }] });
  assert.deepEqual([it.state, read], ["working", 0]);
  assert.equal(it.about.agent.says, "Reading");
  assert.match(heard(it), /Reading$/);
  assert.ok(read);
});

test("a row of tabs isn't drawn for a job that starts in a session, since it shows none", async () => {
  const { inDraw } = await import("./one-read.js"), // The copy tab.js has.
    used = new Set();
  host.reset({
    agents: [{ address: "k1", status: "done" }],
    terminals: [
      { address: "k1", name: "nav", status: "idle", records: { a: { state: "working" } }, report: { msg: "x" } },
    ],
  });
  Object.assign(globalThis.tcLists, { lender: null });
  const live = inDraw(() => liveTerminals(), used).get("k1");
  assert.deepEqual([live.name, live.told], ["nav", "done"]);
  assert.deepEqual([...used], ["terminals"]);
});

test("the doc a page is on is told and never written, which would draw every panel while the next one slides in", async () => {
  const { SHOWN, docShown, sayDoc } = await loadMod("../shared/doc-tab.js"),
    { hear, saveKept } = await loadMod("../shared/tell.js"),
    settle = () => new Promise((resolve) => setImmediate(resolve));
  host.reset({ panes: [{ pane: "p1", tab: "t1", mod: "tc-docs" }] });
  globalThis.tcKept.facts.clear();
  let heard = 0;
  hear(heldView(), { spawn: (run) => run({}) }, [SHOWN], () => heard++);
  const said = { path: "C:/a.md", title: "A" };
  sayDoc("p1", said);
  await settle();
  for (const away of [true, false, true]) {
    sayDoc("p1", { ...said, away });
    await settle();
    assert.equal(docShown("p1").away, away);
  }
  assert.equal(heard, 4);
  // One you're already on the way from is said without waking anyone, and heard of with the one you come to, also where that's the same.
  sayDoc("p1", { path: "C:/b.md", title: "B" }, { quiet: true });
  await settle();
  assert.deepEqual([docShown("p1").path, heard], ["C:/b.md", 4]);
  sayDoc("p1", { path: "C:/b.md", title: "B" });
  await settle();
  assert.equal(heard, 5);
  sayDoc("p1", { path: "C:/b.md", title: "B" });
  await settle();
  assert.equal(heard, 5, "nothing new");
  assert.equal(host.state.shared[SHOWN], undefined);
  saveKept(true);
  assert.equal(host.state.shared[SHOWN].p1.path, "C:/b.md", "for the next start");
  globalThis.tcKept.facts.clear();
});

test("a page is asked without a write, and a request saved later never comes over a newer one", async () => {
  const { HANDOFF, makeRequest, request } = await loadMod("../shared/pages.js"),
    { hear, saveKept, tellKept } = await loadMod("../shared/tell.js"),
    page = {};
  host.reset();
  hear(page, { spawn: (run) => run({}) }, [HANDOFF], () => {});
  makeRequest({ page: "home", at: 100 });
  assert.equal(host.state.shared[HANDOFF], undefined, "a write draws every panel in the window");
  assert.equal(request().page, "home");
  host.state.shared[HANDOFF] = { path: "/plan.md", at: 200 }; // Written by a panel older than this one.
  assert.equal(request().path, "/plan.md");
  tellKept("else", 1);
  saveKept(true); // Which is what each minute does.
  assert.equal(request().path, "/plan.md");
  makeRequest({ page: "agents", at: 300 });
  assert.equal(request().page, "agents");
  globalThis.tcKept.hears.delete(HANDOFF);
  globalThis.tcTold.by.delete(HANDOFF);
});
