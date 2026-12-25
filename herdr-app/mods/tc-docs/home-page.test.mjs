// Home and Agents, drawn whole through Docs.
import "../../test/midday.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import {
  host,
  changeShown,
  find,
  findAll,
  icons,
  kids,
  loadMod,
  style,
  text,
  theme,
  windowOf,
  saidNow,
} from "../../test/fake-host.mjs";
import { homePage, later } from "../../test/home-pages.mjs";
import { decidedLog } from "../../test/decided-log.mjs";
import { keepRows } from "../../test/kept-rows.mjs";
import { tempFolder } from "../../test/temp-folder.mjs";
import { RAW } from "../../test/fake-modules/gpui-kit.mjs";
const { dress } = await loadMod("../shared/look.js"),
  { done, next: ahead, skipped } = dress(theme()).look.steps;

const { mondayOf } = await import("../../shared/usage.js");
const { NEEDS, WORK } = await loadMod("../shared/home-data.js");
const { stepsOf } = await loadMod("../shared/steps.js");
const { wide } = await loadMod("../shared/lines.js");
const { Wait } = await loadMod("../shared/skeleton.js");
const { stateColor } = await loadMod("../shared/work-states.js");
const { dayOf } = await loadMod("../shared/activity.js");
const { decisionsOf } = await loadMod("../shared/stories.js");
const claude = { icon: "claude.svg", tint: false };
const agent = (name, state, more = {}) => ({
  address: name,
  name,
  app: claude,
  state,
  since: null,
  says: null,
  task: null,
  steps: stepsOf({ now: "build", done: ["plan"] }),
  wrong: state === "wrong",
  ...more,
});
const work = (agents = [], loose = []) => ({ agents, loose });
const CLEAR = { open: 0, older: 0, quiet: { kind: "clear", says: "Nothing needs you" }, items: [] };
const asks = (items, more = {}) => ({ open: items.length, older: 0, quiet: null, items, ...more });
const doc = (n) => ({
  id: `doc ${n}`,
  kind: "doc",
  title: `Pick ${n}`,
  doc: `Doc ${n}`,
  at: Date.now(),
  path: `/docs/${n}.md`,
});
// `execs` is what each script answers, and `entries` the activity log.
async function mod({ entries = [], asked: list = [], execs = {}, ...state } = {}) {
  const asked = [],
    page = await homePage({
      exec: async (_node, args) => {
        const name = args[0].split("/").at(-1);
        if (args[0].endsWith(".mjs") || execs[name]) asked.push([name, ...args.slice(1)]);
        return { code: execs[name] ? 0 : 1, stdout: JSON.stringify(execs[name] ?? null), stderr: "no" };
      },
      ...state,
    });
  Object.defineProperty(page.it.log, "entries", { get: () => entries, set() {} });
  Object.defineProperty(page.it.log, "asks", { get: () => list, set() {} });
  Object.defineProperty(page.it.log, "decisions", { get: () => decisionsOf(entries), set() {} });
  return { ...page, asked };
}
const shared = (needs, its, more = {}) => ({
  shared: { [NEEDS]: { at: Date.now(), ...needs }, [WORK]: { at: Date.now(), ...its }, ...more },
});
const said = () => host.ran.map(([command, args]) => [command, args].filter(Boolean));

// Each of Home's parts that come late says its own size, inside the column that says how tall it is.
const isLatePart = (n) => n.elementId?.startsWith("late-");

test("the headline counts what waits by its kind, and says so when nothing can be known", async () => {
  const page = await mod(shared(asks([doc(1), doc(2)]), work()));
  assert.match(text(page.at("section-needs")), /^2docs need you/);
  const { headlineOf } = await loadMod("tc-docs/home-needs.js");
  assert.deepEqual(headlineOf(asks([doc(1), { kind: "agent" }])).says, "things need you");
  assert.deepEqual([headlineOf(CLEAR).clear, headlineOf(CLEAR).says], [true, "Nothing needs you"]);
  assert.equal(headlineOf({ ...CLEAR, quiet: { kind: "unknown", says: "Couldn't read HQ's questions" } }).clear, false);
  assert.equal(headlineOf({ ...CLEAR, quiet: null, older: 1 }).says, "1 older doc is waiting");
  assert.equal(headlineOf(null).says, "");
  const asking = headlineOf({ ...CLEAR, requests: [{}], quiet: null });
  assert.deepEqual([asking.lead, asking.says, asking.needs], ["1", "request needs you", true]);
  assert.deepEqual(
    [headlineOf(asks([doc(1)], { requests: [{}] })).lead, headlineOf(asks([doc(1)], { requests: [{}] })).says],
    ["2", "things need you"],
  );
});

test("Home's lamp is red while something needs you and the day's otherwise, and off until that's known", async () => {
  const light = async (needs) => {
    const page = await mod(needs ? shared(needs, work()) : {});
    page.draw();
    return page.it.light && [page.it.light.on, page.it.light.needs];
  };
  assert.deepEqual(await light(asks([doc(1)])), [true, true]);
  assert.deepEqual(await light(CLEAR), [true, false]);
  assert.equal(await light(null), null);
});

test("whether you can go takes the counts' place only while Home agrees and it's true", async () => {
  const { LEAVE } = await loadMod("../shared/leave.js"),
    program = { name: "Claude Code", key: "claude", agent: true },
    its = work([agent("nav", "working")]);
  const terminals = [
    { address: "hq", state: "live", status: "done", turn: 3, program, labels: { "tc.agent": "hq" } },
    { address: "nav", name: "nav", state: "live", status: "working", turn: 0, program, parent: "hq", labels: {} },
  ];
  const leave = {
    fact: { at: Date.now() / 1000, hq: "hq", after: null, busy: { nav: 0 }, sleeps: true },
    clear: true,
    stops: [],
  };
  const line = async (needs, more = {}, its2 = its) => {
    const page = await mod({
      ...shared(needs, its2, { [LEAVE]: { ...leave, ...more } }),
      terminals,
      window: { platform: "windows" },
    });
    return text(page.at("section-needs"));
  };
  assert.match(await line(CLEAR), /You can go\.nav finishes alone, then this PC sleeps\./);
  assert.match(await line(CLEAR, { fact: null }), /1 agent working/);
  assert.doesNotMatch(await line(asks([doc(1)])), /You can go/, "Home knows of something the Inbox hasn't told of yet");
  assert.match(
    await line(asks([doc(1)]), { clear: false, stops: [{ name: "nav", number: "7" }] }),
    /Stay a minute\.nav is stuck until you answer 7\./,
  );
  host.state.layout = { id: "root", children: [{ id: "sidebar", size: { px: 268 } }] };
  assert.match(
    await line(
      CLEAR,
      {},
      {
        ...its,
        reviews: [{ id: "review-1", name: "Tax", number: 8, asked: Date.now(), state: "open" }],
        listed: ["review-1"],
      },
    ),
    /1 to review/,
    "one only the sidebar lists still counts",
  );
});

test("a sidebar that stopped is said to be hidden, soon after, and its last facts are gone", async () => {
  const old = { at: Date.now() - 10 * 60_000 };
  for (const facts of [
    shared({ ...asks([doc(1)]), ...old }, { ...work([agent("docs", "working")]), ...old }),
    { shared: {} },
  ]) {
    const page = await mod({
      ...facts,
      layout: { id: "root", children: [{ id: "sidebar", hidden: true, size: { px: 430 } }] },
    });
    let drew = 0;
    page.cx.notify = () => drew++;
    page.tick();
    page.draw();
    await page.settle();
    drew = 0;
    later(2000, () => {
      page.it.minute = Math.floor(Date.now() / 60_000);
      page.tick();
    });
    assert.equal(drew, 0);
    later(4000, () => {
      page.it.ticked = Date.now();
      page.it.minute = Math.floor(Date.now() / 60_000);
      page.tick();
    });
    assert.equal(drew, 1, "without waiting for the next minute");
    later(4000, () => {
      assert.equal(
        text(page.at("section-needs")),
        "Can't tell what needs youThis comes from the sidebar, which is hidden. Show the sidebar to see it.",
      );
      assert.equal(page.at("section-agents"), null);
      page.show("agents");
      assert.equal(
        text(page.at("page-agents")),
        "AgentsThis comes from the sidebar, which is hidden. Show the sidebar to see it.",
      );
      assert.equal(page.at("agents-view"), null, "nothing to switch");
      page.show("home");
    });
  }
});

test("a card goes where its answer is given: the doc at its question, the session that asks in its own terminal, or the Inbox, and never to HQ", async () => {
  const { HOME_ANSWERS } = await loadMod("../shared/home-data.js"),
    { told, tell } = await loadMod("../shared/tell.js");
  tell(HOME_ANSWERS, []);
  const items = [
    doc(1),
    {
      id: "q",
      kind: "question",
      number: "165",
      title: "Which red",
      path: "/docs/r.md",
      question: "165",
    },
    { id: "a", kind: "agent", title: "Run this?", from: "nav", address: "nav" },
    { id: "h", kind: "question", number: "9", title: "Now?", path: null },
    { id: "t", kind: "question", number: "10", title: "Sign in?", from: "tax", address: "tax", there: true },
  ];
  const { click, at } = await mod({
      ...shared(asks(items), work()),
      agents: [
        { address: "nav", pane: "p9" },
        { address: "tax", pane: "p10" },
      ],
    }),
    says = [];
  assert.equal(at("needs-q-go"), null, "only the first is open");
  click("needs-doc 1-go");
  click("needs-doc 1-card");
  ["q", "a", "h", "t"].forEach((id, i) =>
    later((i + 1) * 1000, () => {
      click(`needs-${id}-card`);
      click(`needs-${id}-go`); // The rest of a double press on the line.
      return later((i + 1) * 1000 + 500, () => {
        says.push(text(at(`needs-${id}-go`)));
        click(`needs-${id}-go`);
        if (id === "h") click("needs-h-card"); // The question itself does the same.
      });
    }),
  );
  assert.deepEqual(said(), [
    ["tc-docs.read=/docs/1.md"],
    ["tc-docs.read=/docs/1.md"],
    ["tc-docs.read=/docs/r.md#165"],
    ["pane.focus", { pane: "p9" }],
    ["pane.focus", { pane: "p10" }],
  ]);
  assert.deepEqual(says, ["Answer", "Go to nav", "Answer", "Go to tax"]);
  assert.deepEqual(
    told(HOME_ANSWERS).map(({ id, show }) => [id, show]),
    [
      ["h", true],
      ["h", true],
    ],
  );
  tell(HOME_ANSWERS, []);
});

test("a question's card names its session right under the question, and what's recommended comes after it", async () => {
  const item = {
      id: "question 7",
      kind: "question",
      number: "7",
      title: "Push the fixes?",
      from: "dotfiles-edits",
      pick: "Push them",
      letter: "a",
    },
    page = await mod(shared(asks([item]), work()));
  assert.match(
    text(page.at("needs-question 7-card")),
    /^7\. Push the fixes\?dotfiles-edits ?Recommended 7A: Push them/,
  );
});

const answered = (id, more = {}) => ({
  id: `question ${id}`,
  kind: "question",
  number: id,
  title: `Which ${id}?`,
  from: "nav",
  letter: "a",
  pick: "The first",
  answer: {
    options: [
      { letter: "a", name: "The first", why: "It's shorter", recommended: true },
      { letter: "b", name: "The second", why: "", recommended: false },
    ],
    picked: null,
    note: "",
    busy: false,
    to: "HQ",
    app: null,
    failed: null,
    ...more,
  },
});

test("one question is open with its answers, the rest are a line with what's recommended, and a press opens another", async () => {
  const page = await mod(shared(asks([answered("7"), answered("8")]), work())),
    card = (id) => text(page.at(`needs-question ${id}-card`));
  assert.match(card("7"), /^7\. Which 7\?nav ?AThe firstIt's shorterRecommendedBThe secondWrite your own answer$/);
  assert.equal(card("8"), "8. Which 8?RecommendedA: The first");
  page.click("needs-question 8-card");
  assert.ok(page.at("needs-question 8-answers"));
  assert.match(card("7"), /^7\. Which 7\?RecommendedA: The first/);
  need([answered("6"), answered("7"), answered("8")]);
  assert.match(card("6"), /RecommendedA: The first$/, "one that comes in over it leaves it open");
  assert.ok(page.at("needs-question 8-answers"));
});

test("a session's card keeps its icon on its line and on what folds away under it, as another opens", async () => {
  const card = (id, from) => ({
      id,
      kind: "agent",
      title: "Push it to main?",
      from,
      app: claude,
      runs: true,
      pane: `p${id}`,
    }),
    page = await mod(shared(asks([card("a", "nav-flicker"), card("b", "tax-rules")]), work())),
    icons = (id) => findAll(page.at(`needs-${id}-card`), (el) => el.elementId?.startsWith(`app-needs-${id}`)).length;
  assert.deepEqual([icons("a"), icons("b")], [1, 1]);
  page.click("needs-b-card");
  assert.deepEqual([icons("a"), icons("b")], [2, 1], "the one that closes draws its line and what folds at once");
});

test("a card's words, its dot and its edges are as wide as the card, so a short name isn't cut", async () => {
  const page = await mod(shared(asks([doc(1)]), work())),
    card = page.at("needs-doc 1-card"),
    [mark, words] = kids(card).slice(-2),
    dot = kids(mark)[0],
    line = kids(kids(words)[0])[0],
    column = findAll(page.draw(), (el) => style(el, "w") > 0 && find(el, "needs-doc 1-card")).at(-1);
  assert.equal(
    2 * (1 + style(card, "px")) + style(dot, "size") + 2 * style(dot, "mx") + style(card, "gap") + style(line, "w"),
    style(column, "w"),
  );
});

test("a line says what you picked or wrote, and what's recommended only until then", async () => {
  const line = async (more) =>
    text((await mod(shared(asks([answered("7"), answered("8", more)]), work()))).at("needs-question 8-card"));
  assert.equal(await line({}), "8. Which 8?RecommendedA: The first");
  assert.equal(await line({ picked: "b" }), "8. Which 8?Your pickB: The second");
  assert.equal(await line({ note: "Neither,\n  ask Sam" }), "8. Which 8?Your noteNeither, ask Sam");
  assert.equal(await line({ picked: "b", note: "But later" }), "8. Which 8?Your pickB: The second. But later");
});

// The box for your own words on Home, and typing in it as Herdr has it: the words change, then the mod hears of it.
const { HOME_ANSWERS: HANDED, LOOSE, NEEDS: NEEDS_KEY } = await loadMod("../shared/home-data.js"),
  { told: toldOf, tell: tellOf } = await loadMod("../shared/tell.js");
const writing = async (items, needing = {}) => {
  const page = await mod(shared(asks(items, needing), work()));
  tellOf(HANDED, []);
  globalThis[Symbol.for("tc.handed")].clear();
  const { typing } = page.it,
    box = typing.own.input,
    follow = () => {
      page.draw();
      typing.follow(page.cx);
      page.draw();
    };
  follow();
  return {
    ...page,
    typing,
    box,
    follow,
    type(words) {
      box.listeners.focus({}, page.cx);
      box.set_value(words);
      box.set_selected_range({ start: words.length, end: words.length });
      box.listeners.change({}, page.cx);
    },
    enter(shift = false, waited = true) {
      if (waited) page.it.asks.openedAt = 0;
      this.type(`${box.value()}\n`);
      box.listeners.submit({ shift }, page.cx);
    },
    // Half a second without a key.
    rest: () => later(600, () => typing.own.rest(typing.groups())),
    handed: () =>
      toldOf(HANDED).map(({ id, words, letter, note, send }) =>
        words === undefined ? [id, letter, note, send] : [id, words],
      ),
  };
};
test("words alone answer a question on Home, by Enter or by Send, and what goes is what's on screen", async () => {
  for (const by of ["enter", "send"]) {
    const page = await writing([answered("7"), answered("8")]);
    assert.ok(!page.at("needs-question 7-send"), "nothing to send yet");
    page.type("Neither, ask Sam");
    assert.equal(text(page.at("needs-question 7-send")), "Send to HQ");
    if (by === "enter") page.enter();
    else page.click("needs-question 7-send");
    assert.deepEqual(page.handed(), [
      ["question 7", "Neither, ask Sam"],
      ["question 7", null, "Neither, ask Sam", true],
    ]);
  }
  const empty = await writing([answered("7")]);
  empty.enter();
  assert.deepEqual(empty.handed(), [], "Enter with nothing answers nothing");
  empty.type("One");
  empty.enter(true);
  assert.deepEqual([empty.box.value(), empty.handed()], ["One\n", []], "Shift+Enter is a new line");
});

test("words on Home are a note on what's picked, before the pick or after it, and stay as that changes", async () => {
  const page = await writing([answered("7")]);
  page.type("But later");
  page.click("needs-question 7-answer-b");
  page.click("needs-question 7-answer-a");
  assert.match(text(page.at("needs-question 7-answer-a")), /Send to HQ/, "it goes with the pick, whose Send it is");
  assert.match(text(page.at("own-needs-question 7")), /Note$/, "and says it's no answer of its own");
  page.type("But much later");
  page.click("needs-question 7-send");
  assert.deepEqual(page.handed(), [
    ["question 7", "But later"],
    ["question 7", "b", "But later", false],
    ["question 7", "a", "But later", false],
    ["question 7", "But much later"],
    ["question 7", "a", "But much later", true],
  ]);
});

test("a question with nothing to pick takes words on Home too, and one its doc asks still opens that", async () => {
  const bare = (id, more) => {
      const one = answered(id, { options: [] });
      return { ...one, letter: null, pick: "", ...more };
    },
    page = await writing([bare("7"), bare("8", { path: "/docs/8.md" })]);
  assert.match(text(page.at("needs-question 7-card")), /Write your answer$/);
  page.type("Friday");
  page.enter();
  assert.deepEqual(page.handed().at(-1), ["question 7", null, "Friday", true]);
  page.it.asks.open = "question 8";
  assert.ok(page.at("own-needs-question 8") && page.at("needs-question 8-go"));
});

test("a draft is one on Home and in the Inbox, and what was handed over stays on screen until it's kept", async () => {
  const page = await writing([answered("7", { note: "From the Inbox", draft: "From the Inbox " })]);
  assert.equal(page.box.value(), "From the Inbox ", "as it was typed, or a space would go while you think");
  page.type("From the Inbox and Home ");
  page.rest();
  assert.deepEqual(page.handed(), [["question 7", "From the Inbox and Home "]]);
  page.follow();
  assert.equal(page.box.value(), "From the Inbox and Home ", "the sidebar hasn't looked yet");
  const [{ at }] = toldOf(HANDED);
  need([answered("7", { note: "Both", draft: "Both" })], { heard: at });
  page.follow();
  assert.equal(page.box.value(), "Both", "what's kept, which its doc can have added to");
});

test("typing on Home draws its section at the first key and as the box fills or empties, and never the page", async () => {
  const page = await writing([answered("7")]),
    drew = [];
  page.cx.notify = (view) => drew.push(view);
  for (const words of ["N", "No", "No,", "No, not", "x".repeat(4000)]) page.type(words);
  assert.ok(drew.length > 0 && drew.every(Boolean), "a view of its own");
  const focuses = 5; // Each says that the keyboard came.
  assert.ok(drew.length <= focuses + 2, `${drew.length} draws`);
});

test("nothing typed on Home is lost as its card closes, the page changes, or HQ rewords or takes the question", async () => {
  const ways = {
    "another card opens": (page) => page.click("needs-question 8-card"),
    "another page": (page) => page.it.away(page.docs.motion, page.cx),
    "its question went": () => need([answered("8")], { went: ["question 7"] }),
  };
  for (const [name, go] of Object.entries(ways)) {
    const page = await writing([answered("7"), answered("8")]);
    page.type("Not lost");
    go(page);
    page.follow();
    assert.deepEqual(page.handed(), [["question 7", "Not lost"]], name);
  }
  const page = await writing([answered("7", { ask: { id: "7" } })]);
  page.type("Goes on");
  need([{ ...answered("7"), id: "question 7 in other words", title: "Which one, then?" }]);
  page.follow();
  assert.deepEqual([page.box.value(), page.handed()], ["Goes on", []], "in the same box, still being typed");
  page.enter();
  assert.deepEqual(page.handed().at(-1), ["question 7 in other words", null, "Goes on", true]);
});

test("words typed while the answer before them is on its way stay in the box when HQ rewords the question", async () => {
  const one = (id, thread, more) => ({ ...answered("7", { ask: { id: "7" }, ...more }), id, thread }),
    page = await writing([one("question 7", "first")]);
  page.type("One more thing");
  page.rest();
  const [{ at }] = toldOf(HANDED);
  // The sidebar has looked since, and leaves them waiting.
  need([one("question 7 in other words", "first", { draft: "" })], { heard: at + 1000 });
  page.follow();
  assert.equal(page.box.value(), "One more thing");
  need([one("question 7 about backups", "second", { draft: "" })], { heard: at + 2000 });
  page.follow();
  assert.equal(page.box.value(), "", "but another question with its number has none of them");
});

test("a card that just went says the words it went with, though they were never told back", async () => {
  const page = await writing([answered("7"), answered("8")]);
  page.type("Neither, ask Sam");
  page.enter();
  const item = page.it.asks.items.find(({ id }) => id === "question 7");
  need([answered("8")], { went: ["question 7"] });
  page.follow();
  assert.equal(page.typing.answer(item, item.answer).note, "Neither, ask Sam");
});

test("words typed for one question never go to another that HQ gave its number", async () => {
  const one = (id, thread) => ({ ...answered("7", { ask: { id: "7" } }), id, thread }),
    page = await writing([one("question 7", "first")]);
  page.type("Yes, go on");
  need([one("question 7 again", "first")]);
  page.follow();
  assert.equal(page.box.value(), "Yes, go on", "the sidebar says it's the same one");
  need([{ ...one("question 7 about backups", "second"), title: "Delete the old backups?" }]);
  page.follow();
  assert.equal(page.box.value(), "");
  assert.deepEqual(page.handed(), [["question 7 again", "Yes, go on"]], "kept for the one they were typed for");
  page.box.set_value("Yes");
  page.box.listeners.change({}, page.cx);
  page.enter(false, false);
  assert.equal(page.handed().at(-1).length, 2, "Enter waits as a press does when another card just came");
  page.enter();
  assert.deepEqual(page.handed().at(-1), ["question 7 about backups", null, "Yes", true]);
});

test("what was handed over is what a card goes by until it's drawn with it, also right after an install", async () => {
  const page = await writing([answered("7", { note: "Red", draft: "Red" })]);
  page.type("Blue");
  page.rest();
  const [{ at }] = toldOf(HANDED);
  tellOf(HANDED, []);
  // The sidebar has it, and Home hasn't looked yet.
  tellOf(NEEDS_KEY, { ...toldOf(NEEDS_KEY), heard: at });
  page.type("Blue two");
  page.enter();
  assert.deepEqual(page.handed(), [
    ["question 7", "Blue two"],
    ["question 7", null, "Blue two", true],
  ]);

  // Docs starts over, with nothing taken yet.
  const again = new page.typing.constructor({
    pressed: page.it.asks.pressed,
    send: () => {},
    left: () => {},
    redraw: () => {},
    page: () => "home",
  });
  again.look([{ ...answered("7", { note: "Red", draft: "Red" }), key: "question 7" }], "question 7", page.cx, () => at);
  again.follow(page.cx);
  assert.equal(again.own.input.value(), "Blue two");
  const { InputState } = await import("../../test/fake-modules/gpui-base.mjs"),
    input = InputState.new({ value: "Blue two" });
  const waits = [],
    cx = { ...page.cx, timer: { after: (ms) => waits.push(ms) } };
  again.typeOn({ was: { name: "question 7", words: "Blue two", ask: null, read: null }, input }, false, cx);
  assert.equal(again.own.input.value(), "Blue two");
  assert.equal(waits.length, 1, "and what came during it is handed over with no other key");
});

test("words that wait for one question's send don't have another's show an older draft, or its Send would do nothing", async () => {
  const page = await writing([answered("7"), answered("8")]);
  page.type("Mine");
  page.typing.own.keep();
  const { at } = toldOf(HANDED).at(-1);
  // Changed in the Inbox since, with something for 8 still held back.
  need([answered("7", { note: "The Inbox's", draft: "The Inbox's" }), answered("8")], {
    heard: at + 5,
    held: { "question 8": at - 1 },
  });
  page.follow();
  assert.equal(page.box.value(), "The Inbox's");
  page.type("Mine again");
  page.typing.own.keep();
  const now = toldOf(HANDED).at(-1).at;
  need([answered("7", { note: "The Inbox's", draft: "The Inbox's" }), answered("8")], {
    heard: now + 5,
    held: { "question 7": now - 1 },
  });
  page.follow();
  assert.equal(page.box.value(), "Mine again", "and the ones that wait stay on screen");
});

test("what's typed on Home goes on after an install, or goes to the sidebar where its question is gone", async () => {
  const { InputState } = await import("../../test/fake-modules/gpui-base.mjs");
  for (const there of [true, false]) {
    const page = await writing([answered("7", { ask: { id: "7" } })]),
      typed = {
        was: { page: "home", box: "own", name: "question 7", ask: { id: "7" }, words: "Half a", read: null },
        input: InputState.new({ value: "Half a thought" }),
      };
    if (!there) need([]);
    page.follow();
    assert.equal(page.typing.typeOn(typed, false, page.cx), there);
    if (there) {
      assert.equal(page.box.value(), "Half a thought");
      page.enter();
      assert.deepEqual(page.handed().at(-1), ["question 7", null, "Half a thought", true]);
    } else {
      assert.equal(page.typing.typeOn(typed, true, page.cx), true);
      assert.deepEqual(page.handed(), [["question 7", "Half a thought"]]);
    }
  }
});

test("an answer on Home shows at once, goes to the sidebar with Send, and the next question opens", async () => {
  const { HOME_ANSWERS } = await loadMod("../shared/home-data.js"),
    { told, tell } = await loadMod("../shared/tell.js"),
    page = await mod(shared(asks([answered("7"), answered("8")]), work())),
    asked = () => (told(HOME_ANSWERS) ?? []).map(({ id, name, letter, send }) => [id, name, letter, send]),
    red = (id) => style(page.at(`needs-question ${id}-red`), "opacity");
  tell(HOME_ANSWERS, []);
  page.click("needs-question 7-answer-b");
  assert.deepEqual(asked(), [["question 7", "The second", "b", false]]);
  assert.equal(text(page.at("needs-question 7-send")), "Send to HQ");
  page.click("needs-question 7-send");
  assert.deepEqual(asked()[1], ["question 7", "The second", "b", true]);
  page.click("needs-question 7-answer-a");
  assert.equal(asked().length, 2, "nothing more while it's on its way");
  assert.equal(red(7), 1, "and red till it's there");
  pointer(page)(true);
  need([answered("8")], { went: ["question 7"] });
  assert.deepEqual([red(7), red(8)], [0, 1], "the red goes with the check, on that one only");
  assert.ok(page.at("needs-question 8-answers"), "also under a pointer, since you answered it here");
  page.click("needs-question 8-answer-a");
  assert.equal(asked().length, 2, "a press that quick was for what was there before");
  tell(HOME_ANSWERS, []);
});

test("a question's picture is whole over its choices, in room that's there before it was read, and opens big in the Inbox", async () => {
  const { HOME_ANSWERS } = await loadMod("../shared/home-data.js"),
    { told, tell } = await loadMod("../shared/tell.js"),
    picture = (file, more = {}) => ({ file, index: 3, at: 1, ...more }),
    each = [picture("/a.png", { letter: "a", index: 5 }), picture("/b.png", { letter: "b", index: 7 })],
    page = await mod({
      ...shared(
        asks([
          { ...answered("7"), picture: picture("/all.png"), pictures: [] },
          { ...answered("8"), picture: each[0], pictures: each },
          answered("9"),
        ]),
        work(),
      ),
      width: 1490,
      height: 1000,
      localStorage: { "home.question-pictures": JSON.stringify([["/all.png", { width: 2240, height: 930 }]]) },
    }),
    { pictures } = page.it.asks,
    images = () => findAll(page.at("section-needs"), (n) => n.kind === "image").map((n) => n.arg),
    room = () => {
      const [frame] = findAll(page.at("needs-question 7-picture-"), (n) => style(n, "w") && style(n, "h"));
      return [style(frame, "w"), style(frame, "h")];
    };
  tell(HOME_ANSWERS, []);
  const early = room(),
    [wide, high] = early;
  assert.deepEqual(images(), [], "not read yet");
  assert.ok(
    wide > 700 && Math.abs(high / wide - 930 / 2240) < 0.01,
    `${wide} by ${high} is as wide as the choices, and whole`,
  );
  const marks = () => findAll(page.at("section-needs"), (n) => n.kind === "svg" && /image\.svg$/.test(n.arg)).length;
  assert.equal(marks(), 1, "a closed one says it has a picture, and one without says nothing");
  pictures.known.set("/all.png", { at: 1, path: "home-images/all.png", size: { width: 2240, height: 930 } });
  assert.deepEqual([images(), room()], [["home-images/all.png"], early], "and nothing moves as it comes");
  page.click("needs-question 7-picture-");
  assert.deepEqual(
    told(HOME_ANSWERS).map(({ id, show, picture }) => [id, show, picture]),
    [["question 7", true, 3]],
  );
  pictures.known.set("/all.png", { at: 1, path: null, size: null, gone: true });
  assert.equal(page.at("needs-question 7-picture-"), null, "one that's gone leaves no hole");
  for (const { file } of each) pictures.known.set(file, { at: 1, path: file, size: { width: 800, height: 400 } });
  page.click("needs-question 8-card");
  assert.equal(page.at("needs-question 8-picture-"), null);
  for (const { letter, file } of each)
    assert.deepEqual(
      findAll(page.at(`needs-question 8-answer-${letter}`), (n) => n.kind === "image").map((n) => n.arg),
      [file],
      "each stands with its choice",
    );
  tell(HOME_ANSWERS, []);
  // Where its choices are the session's to show, its pictures are all over them.
  need([{ ...answered("8"), answer: null, picture: each[0], pictures: each }]);
  assert.deepEqual(
    images(),
    each.map(({ file }) => file),
  );
  // Closed, the icon's room comes off what's at the line's end, and there's none for a picture that's gone.
  const which = "Which date goes on it?",
    pick = "The day it was first sent, not the day it went out again after it came back";
  need([answered("7"), { ...answered("8"), title: which, pick, picture: each[0], pictures: [] }]);
  page.draw();
  page.it.asks.openedAt = 0; // A press right after a card opened doesn't count.
  page.click("needs-question 7-card");
  assert.ok(text(page.at("needs-question 8-card")).includes(which), text(page.at("needs-question 8-card")));
  assert.equal(marks(), 1);
  pictures.known.set("/a.png", { at: 1, path: null, size: null, gone: true });
  assert.equal(marks(), 0);
});

test("a question's picture has its real room before its smaller copy is made, one that's gone leaves at once, and only a real move holds a press", async () => {
  const { QuestionPictures } = await loadMod("tc-docs/question-pictures.js"),
    dir = tempFolder("question-").replaceAll("\\", "/"),
    png = Buffer.alloc(33);
  png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  png.writeUInt32BE(2400, 16);
  png.writeUInt32BE(2400, 20);
  writeFileSync(`${dir}/square.png`, png);
  let made = null;
  const shrinks = new Promise((done) => (made = done));
  let asked = null;
  const begun = new Promise((done) => (asked = done));
  host.reset({
    home: dir,
    appHome: `${dir}/app`,
    exec: async () => {
      asked();
      await shrinks;
      return { code: 0, stdout: "", stderr: "" };
    },
  });
  const its = new QuestionPictures(),
    works = [];
  let told = 0;
  const cx = {
      notify: () => told++,
      sleep: () => new Promise(() => {}),
      spawn: (work) => works.push(work(cx)),
    },
    ask = (name) => ({ key: name, picture: { file: `${dir}/${name}.png`, at: 1, index: 0 } }),
    room = (name) => {
      const el = its.draw(
          theme(),
          `needs-question ${name}-picture-`,
          ask(name).picture,
          { room: 838, high: 500 },
          () => {},
        ),
        [frame] = el ? findAll(el, (n) => style(n, "w") && style(n, "h")) : [];
      return frame ? [style(el, "w"), style(frame, "h")] : null;
    };
  its.want([ask("square")], "square", cx);
  assert.deepEqual(room("square"), [838, 349], "the usual shape, while nothing is known");
  await begun;
  assert.deepEqual(room("square"), [502, 502]);
  assert.equal(told, 1, "the page hears of it");
  assert.ok(Date.now() - its.movedAt < 400, "what was under the pointer isn't pressed");
  its.movedAt = 0;
  made();
  await Promise.all(works);
  assert.deepEqual([room("square"), its.movedAt, told], [[502, 502], 0, 2], "it comes, and nothing moves");

  its.want([ask("square"), ask("gone")], "square", cx);
  assert.ok(room("gone"), "its room, while it's read");
  await Promise.all(works);
  assert.deepEqual([room("gone"), its.isGone(ask("gone").picture), told], [null, true, 3]);
  // One still being written when it was read is there the next time, and a closed card's holds no press, since nothing moves for it.
  writeFileSync(`${dir}/gone.png`, "");
  its.readFor = null;
  its.want([ask("square"), ask("gone")], "square", cx);
  await Promise.all(works);
  writeFileSync(`${dir}/gone.png`, png);
  its.readFor = null;
  its.movedAt = 0;
  its.want([ask("square"), ask("gone")], "square", cx);
  await Promise.all(works);
  assert.deepEqual([room("gone"), its.movedAt], [[502, 502], 0]);
  its.known.set(`${dir}/gone.png`, { at: 1, path: null, size: null, gone: true, reads: true });
  assert.equal(room("gone"), null, "and it stays away while it's looked for again");
});
test("the open question stays in sight, also when more come in over it than show, and when its words change", async () => {
  const some = (...ids) => ids.map((id) => answered(id)),
    page = await mod(shared(asks(some("1", "2", "3", "4", "5")), work()));
  assert.equal(cardsOf(page), "12345");
  page.click("needs-question 5-card");
  pointer(page)(true);
  need(some("8", "9", "1", "2", "3", "4", "5"));
  assert.ok(page.at("needs-question 5-answers"));
  pointer(page)(false);
  assert.ok(page.at("needs-question 5-answers"), "in the last one's place");
  assert.equal(cardsOf(page).length, 4);
  const other = { ...answered("5"), id: "question 5 again", title: "Which one now?" };
  pointer(page)(true);
  need([...some("8", "9", "1", "2", "3", "4"), other]);
  assert.match(
    text(page.at("needs-question 5 again-card")),
    /^5\. Which one now\?nav ?AThe first/,
    "asked in other words",
  );
  assert.equal(page.at("needs-question 5-card"), null);
});

test("a question keeps its card when another with its number goes, or HQ names its doc, and a press just then doesn't count", async () => {
  const { HOME_ANSWERS } = await loadMod("../shared/home-data.js"),
    { told, tell } = await loadMod("../shared/tell.js"),
    hq = (more) => ({ ...answered("7"), onBoard: true, ...more }),
    twin = hq({ id: "question 7 twin", title: "The other one?" }),
    page = await mod(shared(asks([hq(), twin]), work())),
    drawn = (id) => new Set(findAll(page.draw(), (el) => el.elementId === `needs-${id}-card`)).size;
  tell(HOME_ANSWERS, []);
  page.click("needs-question 7 twin-card");
  pointer(page)(true);
  later(1000, () => {
    need([twin], { went: ["question 7"] });
    assert.equal(drawn("question 7 twin"), 1, "once, not the old one beside it");
  });
  const other = await mod(shared(asks([hq()]), work()));
  other.draw();
  pointer(other)(true);
  later(3000, () => {
    need([hq({ id: "question 7 in a doc", path: "/docs/1.md", title: "Delete the data?" })]);
    other.click("needs-question 7 in a doc-answer-b");
    assert.deepEqual(told(HOME_ANSWERS), [], "a press that quick was for the words before");
    assert.equal(other.at("needs-question 7-card"), null);
  });
  later(4000, () => other.click("needs-question 7 in a doc-answer-b"));
  assert.equal(told(HOME_ANSWERS).length, 1);
  // A doc's own question, once HQ has it on its board, and back.
  const inDoc = { ...answered("8"), path: "/docs/8.md" },
    onBoard = { ...inDoc, id: "question 8 of hq", onBoard: true, from: "HQ" },
    third = await mod(shared(asks([answered("6"), inDoc]), work()));
  third.click("needs-question 8-card");
  pointer(third)(true);
  for (const one of [onBoard, inDoc]) {
    need([answered("6"), one]);
    assert.ok(third.at(`needs-${one.id}-answers`), "still open");
    assert.equal(findAll(third.draw(), (el) => /^needs-question 8.*-card$/.test(el.elementId ?? "")).length, 1);
  }
  tell(HOME_ANSWERS, []);
});

test("an open question shows its whole words where it's answered, and a closed one a line of them", async () => {
  const long =
      "Should the order page keep the first date it was given when someone edits the order, or take the new one and say so?",
    page = await mod({ ...shared(asks([{ ...answered("7"), title: long }, answered("8")]), work()), width: 420 });
  const card = () => text(page.at("needs-question 7-card")).replace(/\s+/g, "");
  assert.ok(card().includes(`7.${long}`.replace(/\s+/g, "")), card());
});

test("the open question stays on a short page whose room is all taken by cards on their way out", async () => {
  const some = (...ids) => ids.map((id) => answered(id)),
    page = await mod({ ...shared(asks(some("1", "2", "3")), work()), height: 500 });
  page.click("needs-question 3-card");
  pointer(page)(true);
  need([{ id: "agent x", kind: "agent", title: "Go on?", from: "x", address: "x" }, ...some("3")], {
    went: ["question 1", "question 2"],
  });
  assert.ok(page.at("needs-question 3-answers"));
});

test("an answer that didn't go says so on its line, and a line has a tooltip only for what it cuts", async () => {
  const why = "Couldn't send to HQ: it closed. Your answer is still here.",
    page = await mod(shared(asks([answered("7"), answered("8", { failed: why }), answered("9")]), work())),
    tip = (id) => findAll(page.at(`needs-question ${id}-card`), (el) => el.tip).map((el) => el.tip);
  assert.equal(text(page.at("needs-question 8-card")), `8. Which 8?${why}`);
  assert.deepEqual(tip("9"), []);
  // It goes with its check at the press, and one that didn't go is red again.
  const red = () => style(page.at("needs-question 7-red"), "opacity");
  assert.equal(red(), 1);
  need([answered("8")], { went: ["question 7"] });
  assert.equal(red(), 0);
  need([answered("7", { failed: why }), answered("8")]);
  assert.equal(red(), 1);
  need([answered("7"), answered("8"), { ...answered("9"), title: `Which ${"of these many words ".repeat(12)}?` }]);
  assert.match(tip("9").join(), /^9\. Which of these many words .*\nRecommended A: The first$/s);
});

test("the session a failed send names is a link to it on the open card, while it runs", async () => {
  const program = { name: "Claude Code", key: "claude", agent: true },
    failed = "Couldn't send to nav: it's waiting on a prompt. Answer it there first.",
    items = [answered("7", { to: "nav", at: "nav", app: program, failed })],
    page = await mod({
      ...shared(asks(items), work()),
      agents: [{ address: "nav", pane: "p9" }],
      terminals: [{ address: "nav", name: "nav", state: "live", program, labels: {}, pane: "p9" }],
    });
  page.click("needs-question 7-failed-session");
  assert.deepEqual(said().at(-1), ["pane.focus", { pane: "p9" }]);
});

test("in a narrow pane the answers keep room for their words", async () => {
  const wideName = answered("7", { to: "invoice-export", picked: "a" }),
    page = await mod({ ...shared(asks([wideName, { ...doc(1) }]), work()), width: 340 }),
    row = () => page.at("needs-question 7-answer-a");
  assert.equal(text(page.at("needs-question 7-send")), "Send", "its name is in the tooltip");
  assert.match(text(row()), /The firstRecommended/, "under the answer");
  const tall = style(row(), "h");
  need([answered("7", { to: "invoice-export" }), doc(1)]);
  assert.equal(style(row(), "h"), tall, "a pick moves nothing");
});

test("an answer has its whole reason under it, in a narrow pane too, and only a longer one has a tooltip", async () => {
  const why =
      "It's three boxes on one settings page. HQ then checks that the build passes and moves the branch to main.",
    one = (more) => {
      const item = answered("7");
      Object.assign(item.answer.options[0], { why, gives: "You give up your own look at it.", ...more });
      return item;
    };
  for (const width of [1490, 420]) {
    const page = await mod({ ...shared(asks([one(), doc(1)]), work()), width }),
      row = () => page.at("needs-question 7-answer-a"),
      says = () => text(row()).replace(/\s/g, "");
    if (width > 1000) {
      assert.ok(says().includes(`${why}Yougiveupyourownlookatit.`.replace(/\s/g, "")));
      assert.equal(row().tip, undefined);
    }
    const tall = style(row(), "h");
    need([one({ why: `${why} ${why} ${why} ${why} ${why} ${why} ${why} ${why}` }), doc(1)]);
    assert.match(says(), /…Yougiveupyourown/);
    assert.ok(row().tip.includes(why));
    assert.equal(style(row(), "h"), tall);
  }
});

test("a button that names a session is as wide as the name takes, and no wider than its card", async () => {
  const name = "tommyxchow-home-cards-again",
    page = await mod({
      ...shared(asks([{ id: "a", kind: "agent", title: "Run this?", from: name, address: "nav" }]), work()),
      width: 300,
    }),
    go = () => page.at("needs-a-go"),
    narrow = style(go(), "w");
  assert.ok(narrow <= 218, `${narrow}px of its card's 218`);
  assert.equal(go().tip, `Go to ${name}`);
  page.docs.width = 1200;
  assert.ok(style(go(), "w") > narrow);
  assert.equal(go().tip, undefined, "whole, so there's nothing to add");
});

test("a stopped agent's card says what it has in hand, and nothing where that isn't known", async () => {
  const item = { id: "agent nav", kind: "agent", title: "Push it to main?", from: "nav", address: "nav" },
    card = async (holds, more) => {
      const page = await mod({ ...shared(asks([item]), work([agent("nav", "blocked", { holds })])), ...more });
      return [text(page.at("needs-agent nav-card")), Boolean(page.at("needs-agent nav-holds"))];
    };
  const [says, under] = await card(["+20 −11 in 1 commit to push"]);
  assert.match(says, /Push it to main\?nav\+20 −11 in 1 commit to push/);
  assert.equal(under, false);
  assert.match((await card([]))[0], /^Push it to main\?navGo to nav$/);
  assert.equal((await card(undefined))[1], false, "a sidebar from before this");
  const long = ["+12,345 −6,789 in 12 commits to push", "+345 −67 not committed"];
  assert.deepEqual(
    [(await card(long, { width: 420 }))[1], (await card(long, { width: 420, height: 500 }))[1]],
    [true, false],
    "on its own line where the name's has no room, but for a short page",
  );
});

test("what a stopped agent has in hand is as it is now under a resting pointer, and only its place waits", async () => {
  const item = { id: "agent nav", kind: "agent", title: "Push it to main?", from: "nav", address: "nav" },
    page = await mod(shared(asks([item]), work([agent("nav", "blocked", { holds: ["+20 −11 in 1 commit to push"] })])));
  const says = (holds) => {
    host.state.shared[WORK] = { at: Date.now(), ...work([agent("nav", "blocked", { holds })]) };
    return text(page.at("needs-agent nav-card"));
  };
  assert.match(text(page.at("needs-agent nav-card")), /nav\+20 −11 in 1 commit to push/);
  page.at("page-rows").handlers.on_mouse_move({}, page.cx);
  assert.match(says(["+900 −4 in 7 commits to push"]), /nav\+900 −4 in 7 commits to push/);
  assert.doesNotMatch(says([]), /commit/);
});

test("what a stopped agent has in hand gets its own line on a narrow page, whether or not a doc's card is there too", async () => {
  const item = { id: "agent nav", kind: "agent", title: "Push it to main?", from: "nav", address: "nav" },
    holds = ["+345 −67 in 2 commits to push", "+3 −1 not committed"];
  for (const more of [[], [doc(1)]]) {
    const page = await mod({
      ...shared(asks([item, ...more]), work([agent("nav", "blocked", { holds })])),
      width: 460,
    });
    assert.ok(page.at("needs-agent nav-holds"), `${more.length} docs`);
  }
});

test("work several agents share names them only where the names fit whole", async () => {
  const row = {
    id: "app",
    name: "shop",
    number: null,
    state: "idle",
    icon: "x.svg",
    url: null,
    address: "a",
    says: "not committed",
    counts: { added: "+20", removed: "−11" },
    by: ["customer-email-verification", "invoice-export", "nav-flicker", "docs"],
  };
  const says = async (width) => text((await mod({ ...shared(CLEAR, work([], [row])), width })).at("loose-app"));
  assert.match(await says(1490), /not committed, shared by customer-email-verification, invoice-export and 2 more$/);
  assert.match(await says(520), /not committed, 4 agents share it$/);
  const { namedPx } = await loadMod("../shared/session-line.js"),
    who = ["nav", "docs", "tax"].map((name) => ({ name, app: { icon: "x.svg" } })),
    words = "shared by nav, docs and 6 more";
  assert.equal(namedPx(words, who), namedPx(words, who.slice(0, 2)), "only the names it says need room");
  const narrow = await mod({ ...shared(CLEAR, work([], [row])), width: 520 });
  assert.equal(
    narrow.at("loose-stands-app").tip,
    "Shared by customer-email-verification, invoice-export, nav-flicker and docs",
  );
});

const FAILED = {
  id: "push-1",
  name: "Drop the nav",
  state: "wrong",
  icon: "mods/tc-side/circle-x.svg",
  url: "https://ci/1",
  address: null,
  says: "CI failed",
  by: [],
  failure: {
    runs: ["https://ci/1"],
    url: "https://ci/1",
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
  },
};
test("a push that failed says who has it, and Fix it gives it to HQ from here", async () => {
  const sent = [],
    hq = {
      address: "h1",
      state: "live",
      status: "done",
      name: "hq",
      labels: { "tc.agent": "hq" },
      program: { ...claude, agent: true },
    },
    page = await mod({
      ...shared(CLEAR, work([], [FAILED])),
      terminals: [hq],
      hc: async (args) => {
        sent.push(args);
        return { code: 0, stdout: "", stderr: "" };
      },
    });
  assert.equal(text(page.at("loose-push-1")), "Drop the navNobody's on it · CI failed on mainFix it");
  assert.ok(icons(page.at("loose-push-1")).includes("arrow-up-right.svg"), "a press opens GitHub, so it has the arrow");
  page.click("loose-push-1-fix");
  for (let i = 0; i < 20; i++) await new Promise((resolve) => setImmediate(resolve));
  const [send] = sent.filter(([what]) => what === "send");
  assert.equal(send[1], "h1");
  assert.match(send[2], /^CI failed for a push to main in app\. Please fix it\./);
  assert.equal(text(page.at("loose-push-1")).replace("\u200b", ""), "Drop the navHQ is on it · CI failed on main");
});
test("one the log has too is said once, and one you dismissed not at all", async () => {
  const run = "https://github.com/me/app/actions/runs/1",
    entry = {
      id: "failed-main",
      kind: "wrong",
      title: "CI failed",
      more: "Drop it",
      at: Date.now(),
      repo: "app",
      links: [run],
      newest: { title: "Drop it", links: [run] },
    },
    rows = async (loose, more) => {
      const page = await mod({ entries: [entry], ...shared(CLEAR, work([], loose), more) });
      return Boolean(find(page.draw(), "wrong-failed-main"));
    };
  assert.equal(await rows([]), true);
  assert.equal(await rows([{ ...FAILED, failure: { ...FAILED.failure, runs: [run] } }]), false);
  const off = { "tc.failures": { [run]: { at: Date.now(), dismissed: true } } };
  assert.equal(await rows([], off), false);
  entry.newest = { title: "Again", links: ["https://github.com/me/app/actions/runs/2"] };
  assert.equal(await rows([], off), true, "a newer run that failed is news");
});

const PR = {
  id: "pr",
  name: "Fix uploads",
  number: 3,
  state: "idle",
  icon: "mods/tc-side/git-pull-request.svg",
  url: "https://x/pull/3",
  address: null,
  says: "#3 in review",
  by: [],
};

// Docs as the page has them, read from their own words.
const { parseDoc } = await loadMod("tc-docs/docs.js");
const written = (n, text, at = Date.now()) => ({
  ...parseDoc(`~/docs/${n}.md`, text, 2026),
  key: `~/docs/${n}.md`,
  path: `/docs/${n}.md`,
  at,
});
const asking = (n, count, title = `Doc ${n}`) =>
  written(
    n,
    `# ${title}\n\nVerdict: needs you: ${count} choices\n\n${Array.from({ length: count }, (_, i) => `## ${i + 1}. Which one is ${n}.${i + 1}?\n\n- **a. Keep ${i + 1}.** It stays.\n- **b. Drop ${i + 1}.** Recommended: it goes.\n`).join("\n")}`,
  );

test("a doc that needs you lists what it asks and what it recommends, and each goes to its question", async () => {
  const page = await mod(shared(asks([doc(1)]), work())),
    one = asking(1, 3);
  page.docs.docs = [one];
  assert.equal(
    text(page.at("needs-doc 1-asks")),
    "Recommended1Which one is 1.1?B: Drop 12Which one is 1.2?B: Drop 23Which one is 1.3?B: Drop 3",
  );
  host.ran = [];
  page.click("needs-doc 1-ask-2");
  assert.deepEqual(said(), [["tc-docs.read=/docs/1.md#2"]]);
  const { say } = await loadMod("../shared/doc-answers.js"),
    { questionsIn } = await loadMod("tc-docs/questions.js");
  say(one, questionsIn(one)[0], { pick: "a", sent: Date.now() });
  say(one, questionsIn(one)[1], { pick: "a" });
  assert.equal(
    text(page.at("needs-doc 1-asks")),
    "Recommended2Which one is 1.2?B: Drop 23Which one is 1.3?B: Drop 3",
    "one that was sent is done with, and one only picked isn't",
  );
  page.docs.height = 500;
  assert.equal(page.at("needs-doc 1-asks"), null, "a short page has only the cards");
});

test("a doc that lost its verdict line, or is read half written, keeps its card until the list has caught up", async () => {
  const page = await mod(shared(asks([doc(1), doc(2)]), work()));
  for (const body of ["", "Words.\n", asking(1, 1).body.replace(/^Verdict:.*$/m, "")]) {
    page.docs.docs = [written(1, `# Doc 1\n\n${body}`), asking(2, 1)];
    assert.match(text(page.at("section-needs")), /Pick 1.*Pick 2/, JSON.stringify(body));
  }
});

// ---- the lists under the cards

const HOUR = 3_600_000;
const at = (ago, hour) => new Date(Date.now()).setHours(hour, 0, 0, 0) - ago * 24 * HOUR;
const ship = (id, when, change, more = {}) => ({
  id,
  at: when,
  kind: "shipped",
  title: `CI passed for ${id}`,
  more: "",
  by: "nav-menu",
  repo: "site",
  links: [],
  ...(change && { change }),
  ...more,
});

test("what shipped reads as the change and not as its CI run, once each, and opens in Activity", async () => {
  const noon = at(0, 0),
    page = await mod({
      ...shared(CLEAR, work()),
      entries: [
        ship("a", noon + 3, "feat(nav): add a menu"),
        ship("b", noon + 2, "feat(nav): add a menu"),
        ship("c", noon + 1, null, { title: "The banner is live" }),
      ],
    });
  assert.match(
    text(page.at("section-shipped")),
    /^Shipped2 todaySee allNavAdd a menu\d+:\d\d[ap]mSiteThe banner is live\d+:\d\d[ap]m$/,
  );
  assert.equal(page.at("shipped-b"), null, "two sessions that closed on one commit are one change");
  assert.match(text(page.at("section-today")), /2shipped/, "and Today counts what the list has");
  const took = { started: { at: noon, by: "typed" }, live: { at: noon + 90 * 60_000, by: "push" } },
    timed = await mod({ ...shared(CLEAR, work()), entries: [ship("a", noon + 3, "feat(nav): add a menu", { took })] });
  assert.doesNotMatch(text(timed.at("section-shipped")), /Live in/, "a row at rest is as it was");
  assert.equal(
    findAll(timed.at("shipped-a"), (n) => n.tip || style(n, "accessibility_label")).map(
      (n) => n.tip ?? style(n, "accessibility_label"),
    )[0],
    "Live in 1h 30m",
  );
  page.click("shipped-a");
  assert.deepEqual(saidNow["tc.docs.open"].activity, { id: "shipped/a", report: false });
  for (const way of ["shipped-more", "shipped-name"]) {
    saidNow["tc.docs.open"] = null;
    page.click(way);
    assert.deepEqual(saidNow["tc.docs.open"].activity, { id: "shipped", report: false });
  }
});

test("what you decided says the question and then the pick, and a note alone stands for one", async () => {
  const answers = [
    { id: "4", key: "k4", title: "Which font?", pick: "a", says: "keep the serif", doc: "~/docs/f.md" },
    { id: "5", key: "k5", title: "Which color?", pick: "", note: "something\nwarmer", doc: "~/docs/f.md" },
  ];
  const page = await mod({
    ...shared(CLEAR, work()),
    entries: [
      { id: "d", at: Date.now(), kind: "decided", title: "4a and 5", more: "", by: "hq", repo: "", links: [], answers },
    ],
  });
  assert.equal(
    text(page.at("section-decided")),
    "You decided2 todaySee all4AWhich font?Keep the serif5Which color?Something warmer",
  );
  page.click("decided-~/docs/f.md#4");
  assert.equal(saidNow["tc.docs.open"].activity.id, "decided/d");
});

test("how many you decided today is one number, beside its heading and in Today", async () => {
  const noon = new Date(2026, 11, 24, 12).getTime(),
    { entries, count } = decidedLog(noon);
  const page = await mod({ ...shared(CLEAR, work()), now: noon, entries });
  assert.match(text(page.at("section-decided")), new RegExp(`^You decided${count} today`));
  assert.match(text(page.at("section-today")), new RegExp(`(?<!\\d)${count}decided`));
  const old = await mod({ ...shared(CLEAR, work()), now: noon + 86_400_000, entries });
  assert.match(text(old.at("section-decided")), /^You decidedSee all/, "none yet says nothing");
});

test("Your requests says how many are open in all, once more than one group has them", async () => {
  const heading = async (...asked) => text((await mod({ ...shared(CLEAR, work()), asked })).at("asked-heading"));
  const some = [want(1, "working", HOUR), want(2, "next", HOUR), want(3, "next", HOUR), want(4, "live", HOUR)];
  assert.equal(await heading(...some), "Your requests3 open");
  assert.equal(await heading(...some.slice(1)), "Your requests", "the group's own count is right under it");
});

test("a question answered twice shows the last answer, and one sent back since isn't decided", async () => {
  const day = (id, ago, one) => ({
    id,
    at: Date.now() - ago,
    kind: "decided",
    title: "4",
    more: "",
    by: "hq",
    repo: "",
    links: [],
    answers: [{ id: "4", key: "k4", title: "Which font?", doc: "~/docs/f.md", ...one }],
  });
  const first = day("d1", 9000, { pick: "a", says: "keep the serif" }),
    later = async (one) => mod({ ...shared(CLEAR, work()), entries: [day("d2", 1000, one), first] });
  assert.match(
    text((await later({ pick: "b", says: "use the sans" })).at("section-decided")),
    /4BWhich font\?Use the sans$/,
  );
  assert.equal((await later({ pick: "", note: "show me more", back: true })).at("section-decided"), null);
});

test("a failed push is there until one passes, and Today says so once all have", async () => {
  const fail = (id, more) => ({
    id: `failed-${id}`,
    at: at(2, 9),
    kind: "wrong",
    title: `CI failed on ${id}`,
    more: "",
    by: "",
    repo: "site",
    links: [],
    ...more,
  });
  const open = await mod({ ...shared(CLEAR, work()), entries: [fail("one"), fail("two", { fixed: Date.now() })] });
  assert.match(text(open.at("section-wrong")), /^Went wrong1See allCI failed on one/);
  assert.equal(open.at("wrong-failed-two"), null);
  const now = Date.now(),
    counts = async (...entries) => text((await mod({ ...shared(CLEAR, work()), entries })).at("section-today"));
  assert.match(await counts(fail("a", { at: now, fixed: now }), fail("b", { at: now, fixed: now })), /2failed, fixed/);
  assert.match(
    await counts(fail("a", { at: now, fixed: now }), fail("b", { at: now })),
    /1went wrong/,
    "one that passed again is over",
  );
  const old = await mod({
    ...shared(CLEAR, work()),
    entries: [{ ...fail("x"), id: "limit-1", title: "The usage limit stopped work" }],
  });
  assert.equal(old.at("section-wrong"), null, "anything else is over with its day");
});

test("the docs to read are the unread ones and then the newest, without the ones a card has or a report says again", async () => {
  const day = 24 * HOUR,
    page = await mod(
      shared(asks([doc(1)]), work(), { "tc.docs": { since: Date.now() - day / 2, seen: {}, done: {}, opened: {} } }),
    );
  page.docs.docs = [
    asking(1, 2),
    written("plan", "# A plan\n\n## TL;DR\n\n- **It works.** The rest is detail.\n", Date.now() - day),
    written("new", "# Something new\n\nWords.\n", Date.now() - 1000),
    written("report-nav", "# Report: nav\n\nDone.\n", Date.now() - day),
  ];
  const rows = findAll(page.at("section-docs"), (n) => /^read-/.test(n.elementId ?? "")).map((n) => n.elementId);
  assert.deepEqual(
    [...new Set(rows)].filter((id) => !/-(lit|tip)$/.test(id)),
    ["read-~/docs/new.md", "read-~/docs/plan.md"],
  );
  assert.match(text(page.at("section-docs")), /^Docs1 unreadSee all/);
  const isNew = (id) => Boolean(page.at(`new-read-~/docs/${id}.md`));
  assert.deepEqual([isNew("new"), isNew("plan")], [true, false], "the unread one's dot is in its row");
  page.click("read-~/docs/plan.md");
  assert.equal(page.docs.active, "~/docs/plan.md");
  page.docs.show("home", page.cx);
  page.click("docs-more");
  assert.equal(page.docs.active, null, "and the heading goes to all of them");
});

test("what went wrong takes a second line too, and its mark and time stay on the first", async () => {
  const entry = {
      id: "w",
      kind: "wrong",
      at: Date.now(),
      title: "Move every saved card and billing address to the new checkout tables, one country at a time",
      more: "",
      by: "",
      repo: "site",
      links: [],
    },
    page = await mod({ ...shared(CLEAR, work()), entries: [entry] });
  const isColumn = (n) => n.handlers?.on_size_change && !isLatePart(n) && find(n, "section-wrong"),
    column = () => findAll(page.draw(), isColumn).at(-1),
    lines = () => findAll(page.at("wrong-w"), (n) => style(n, "line_height") === "20px" && !n.elementId).length;
  page.draw();
  const one = lines();
  column().handlers.on_size_change({ height: 200 }, page.cx);
  assert.equal(lines(), one + 1);
  const { spread } = await loadMod("tc-docs/home-parts.js"),
    says = "6 of 1,204 failed, all with no email on the customer.",
    broken = spread({ left: 1, used: 0 }, says, 14, 330).lines;
  assert.equal(broken.join(" "), says);
  assert.match(broken[1], /^\S+ \S+$/, "no word is alone on the second");
});

test("until it knows what needs you, Home's top has the room it had, with a bar for the headline and a box for each card", async () => {
  const { HomeSkeleton } = await loadMod("tc-docs/home-skeleton.js"),
    size = { width: 1490, height: 1000 },
    first = await mod({ ...shared(asks([answered("1"), answered("2"), answered("3")]), work()), ...size }),
    TALL = 300;
  first.at("late-needs-words").handlers.on_size_change({ height: TALL }, first.cx);
  first.it.skeleton.tick();
  const kept = localStorage.getItem("home.shapes");
  assert.doesNotMatch(kept, /question|which/i, "none of its words");

  const start = async (shapes) => {
    const page = await mod({ ...size, shared: {} });
    if (shapes) localStorage.setItem("home.shapes", shapes);
    page.it.skeleton = new HomeSkeleton();
    page.it.awake = Date.now();
    page.draw();
    page.it.skeleton.needsWait.bars = 1;
    return page;
  };
  const next = await start(kept),
    room = () => tallOf(next.at("late-needs")),
    boxes = () =>
      findAll(next.at("needs-loading"), (n) => style(n, "pl") === 33 && style(n, "h")).map((n) => style(n, "h"));
  assert.equal(room(), TALL);
  assert.deepEqual(boxes().slice(1), [44, 44]);
  assert.ok(
    findAll(next.at("needs-loading"), (n) => style(n, "pt") === 18).length,
    "the first card as far under the headline as the real one",
  );
  const top = Math.round(30 * 1.2) + 10;
  assert.equal(top + boxes().reduce((sum, high) => sum + high + 8, 0), TALL, "all of it as tall as what comes");
  need([answered("4")]);
  next.it.skeleton.look(true, true, next.cx, true);
  assert.equal(room(), TALL, "it holds its room until the words show");
  assert.ok(next.at("needs-question 4-card"));
  next.it.skeleton.needsWait.bars = null;
  assert.equal(style(next.at("late-needs"), "h"), undefined);

  // As Herdr starts, what needed you last time can be settled by now, so its room waits for the sidebar to say it again.
  const old = { at: Date.now() - 10 * 3_600_000 },
    again = await mod({
      ...shared({ ...asks([answered("5")]), ...old }, { ...work(), ...old }),
      ...size,
      justBegan: true,
    });
  for (const ms of [0, 5000]) {
    again.it.awake -= ms;
    assert.equal(again.at("needs-question 5-card"), null);
    assert.equal(again.it.knowsNeeds(), false);
    assert.doesNotMatch(text(again.at("section-needs") ?? again.at("late-needs")), /need|tell/);
  }
  again.it.skeleton.over = true;
  assert.match(text(again.at("section-needs")), /^Can't tell what needs you/);

  // What needs you and the agents are said one after the other, so the second isn't missing yet.
  const half = await mod({ shared: { [NEEDS]: { at: Date.now(), ...asks([]) } }, ...size });
  half.draw();
  half.show("agents");
  assert.doesNotMatch(text(half.at("page-agents")), /hidden/);

  // An open sidebar can be slow, and one that never comes is only said to be missing once the page gives up on it.
  const slow = await start(kept);
  assert.equal(slow.it.knowsNeeds(), false);
  slow.it.awake -= 5000;
  assert.equal(slow.it.knowsNeeds(), false, "it may still come");
  assert.ok(slow.at("needs-loading"));
  slow.it.skeleton.over = true;
  assert.match(text(slow.at("section-needs")), /^Can't tell what needs you/);
  slow.it.awake = Date.now();
  assert.match(text(slow.at("section-needs")), /^Can't tell what needs you/, "and it's no blank room on the way back");

  const never = await start(null);
  assert.equal(tallOf(never.at("late-needs")), 36, "with nothing kept it's the headline's line");
});

// How much of its column a part takes: while there are bars, the space over it is in its box.
const tallOf = (el) => style(el, "h") + (style(el, "mt") || 0);

test("each late part goes from the room it had to its own as the words show, with its bars, and never before", async () => {
  const { HomeSkeleton } = await loadMod("tc-docs/home-skeleton.js"),
    row = (wide, end) => ({ rows: [{ lines: [wide], end, up: 6 }] }),
    skeleton = new HomeSkeleton(),
    { div } = await import("gpui-kit"),
    t = dress(theme()),
    { wait } = skeleton,
    cx = { notify() {}, timer: { after() {} } },
    draw = (name, el, ready = true) => skeleton.part(t, name, el, { ready }),
    words = (name) => div().child(name);
  skeleton.lies({ main: 800, side: 300, short: false, tall: true, headline: 30 });
  skeleton.kept = { shipped: { px: 200, day: dayOf(Date.now()), ...row(200, 60) } };
  Object.assign(wait, { bars: 1, from: 0 });
  assert.equal(tallOf(draw("shipped", null, false)), 200);
  assert.equal(draw("wrong", null, false), null, "nothing says that one comes");

  // The log is there, and another part still waits for its turn.
  const sized = (name, height) =>
    find(draw(name, words(name)), `late-${name}-words`).handlers.on_size_change({ height });
  sized("shipped", 260);
  sized("wrong", 90);
  skeleton.lists("shipped", () => [{ lines: [90], end: 40, up: 6 }]);
  assert.deepEqual([tallOf(draw("shipped", words("a"))), style(draw("wrong", words("b")), "h")], [200, 0]);
  wait.look(true, cx);
  assert.deepEqual([tallOf(draw("shipped", words("a"))), style(draw("wrong", words("b")), "h")], [200, 0]);
  const wides = () =>
    findAll(draw("shipped", words("a")), (n) => style(n, "rounded") && style(n, "w")).map((n) => style(n, "w"));
  assert.deepEqual(wides(), [200, 60]);
  Object.assign(wait, { over: true, bars: 0 });
  assert.deepEqual([tallOf(draw("shipped", words("a"))), tallOf(draw("wrong", words("b")))], [260, 90]);
  assert.deepEqual(wides(), [90, 40], "its bars go to the lengths of what came");
});

test("a part that comes late keeps its room and heading from the first draw, with its rows' sizes and none of their words", async () => {
  const at = Date.now(),
    entry = (id, more) => ({
      id,
      at,
      kind: "shipped",
      title: "Invoice export",
      more: "",
      by: "",
      repo: "site",
      links: [],
      ...more,
    }),
    ask = { number: 1, at, title: "Move the invoices", more: "Tomorrow", stands: "working", by: "", links: [] },
    its = {
      ...shared(CLEAR, work()),
      entries: [entry("a"), entry("b", { kind: "wrong", title: "Invoice check failed" })],
      asked: [1, 2, 3, 4, 5].map((number) => ({ ...ask, number })),
    };
  const page = await mod(its),
    late = (name) => page.at(`late-${name}`),
    names = ["asked", "shipped", "wrong"];
  page.it.log.ready = true;
  page.draw();
  for (const name of names) late(`${name}-words`).handlers.on_size_change({ height: 100 }, page.cx);
  page.docs.home.skeleton.tick();
  const kept = localStorage.getItem("home.shapes");
  assert.deepEqual(
    names.map((name) => JSON.parse(kept)[0][1][name].rows.length),
    [3, 1, 1],
    "a group's heading is a row too, and what it holds back isn't",
  );
  assert.doesNotMatch(kept, /invoice|tomorrow|site/i);
  const opened = [
    () => page.click("asked-1"),
    () => {
      page.click("asked-1");
      page.it.list.show("working", 20);
    },
  ];
  for (const open of opened) {
    const { on_size_change: sized } = late("asked-words").handlers;
    open();
    sized({ height: 900 }); // From the draw before the press, since that one draws only the part itself.
    page.docs.home.skeleton.tick();
    assert.equal(localStorage.getItem("home.shapes"), kept);
  }
  page.click("asked-group-working");
  late("asked-words").handlers.on_size_change({ height: 130 });
  page.docs.home.skeleton.tick();
  const { px } = JSON.parse(localStorage.getItem("home.shapes"))[0][1].asked;
  assert.equal(px, 130, "folding away, it's on its way to how it starts");

  const start = async (shape, more = {}) => {
    const next = await mod({ ...shared(CLEAR, work()), ...more });
    localStorage.setItem("home.shapes", shape);
    const { HomeSkeleton } = await loadMod("tc-docs/home-skeleton.js");
    next.it.log.ready = false;
    next.docs.home.skeleton = new HomeSkeleton();
    return next;
  };
  const next = await start(kept),
    { skeleton } = next.docs.home,
    tall = (name) => tallOf(next.at(`late-${name}`));
  assert.deepEqual(names.map(tall), [100, 100, 100], "before anything is read");
  assert.match(text(next.at("late-shipped")), /^Shipped$/);
  skeleton.wait.bars = 1;
  assert.ok(next.at("shipped-loading"));
  skeleton.over = true; // Too long for what needs you, and the log can still come.
  assert.deepEqual(names.map(tall), [100, 100, 100], "bars that are up stay until there's something in their place");
  assert.ok(next.at("shipped-loading"));
  next.it.log.failed = true;
  assert.deepEqual(names.map(tall), [100, 100, 100], "in the same room");
  const couldnt = () =>
    assert.match(text(next.at("late-shipped")), /^Couldn't read these\. Trying again soon\.Shipped$/);
  couldnt();
  const { round } = next.it,
    had = round.has;
  round.has = () => false;
  couldnt(); // Nor does it blink off in a draw with no time for it.
  round.has = had;
  next.it.log.failed = false;
  next.it.skeleton.wait = Object.assign(new Wait(), { bars: 1, from: 0 });

  // The log comes in the middle of a busy moment, when a draw has no time left for these parts and shows them as they were.
  next.it.log.ready = true;
  round.has = () => false;
  assert.deepEqual(names.map(tall), [100, 100, 100], "nothing yet isn't nothing");
  assert.ok(next.at("shipped-loading"));
  assert.ok(!next.it.skeleton.wait.ends, "and the bars don't fade before every part has had its turn");

  next.docs.home.skeleton.tick();
  assert.equal(localStorage.getItem("home.shapes"), kept, "and what it had is still kept for the next start");
  round.has = had;
  assert.equal(tall("shipped"), 100, "with none to show it still doesn't jump");
  const { wait } = next.it.skeleton;
  assert.ok(wait.ends);
  Object.assign(wait, { over: true, bars: 0 });
  assert.deepEqual(names.map(tall), [-32, -32, -32], "it goes to nothing with the space over it");
  wait.bars = null;
  assert.ok(!next.at("late-shipped"));
  const narrow = await start(kept);
  narrow.docs.width = 500;
  assert.equal(
    style(narrow.at("late-shipped"), "h"),
    100,
    "in a pane of a new size it goes by the nearest one there was",
  );
  assert.equal(narrow.docs.home.skeleton.kept.side, undefined, "but not for how far down the side column went");
  const [[pane, last]] = JSON.parse(kept),
    others = [
      [pane.replace(/^\d+/, "9000"), { ...last, shipped: { ...last.shipped, px: 300 } }],
      [pane, last],
    ],
    between = await start(JSON.stringify(others));
  between.docs.width = 500;
  assert.equal(style(between.at("late-shipped"), "h"), 100, "the nearest, and not the latest");

  const yesterday = JSON.parse(kept),
    [[, was]] = yesterday;
  was.shipped.day = "2020-01-01";
  was.asked.rows = [null];
  const later = await start(JSON.stringify(yesterday));
  assert.ok(!later.at("late-shipped"), "what only that day had isn't waited for");
  later.docs.home.skeleton.wait.bars = 1;
  assert.ok(later.at("late-asked"), "what another version kept never stops the page");
});

test("the side column says nothing of its spare lines while the log is read, so its late words come with the lines they had", async () => {
  const entries = [1, 2, 3].map((n) => ({
      id: `w${n}`,
      at: Date.now(),
      kind: "wrong",
      title: `Invoice check ${n} failed on the main branch after the nightly import of every customer`,
      more: "",
      by: "",
      repo: "site",
      links: [],
    })),
    { HomeSkeleton } = await loadMod("tc-docs/home-skeleton.js"),
    CUT = 160; // The part with every line cut to one.
  let room, spare;
  const watch = (page) => {
    const { it } = page,
      its = it.spareIn;
    it.spareIn = (at, px) => ((room = px), (spare = its.call(it, at, px)));
    return page;
  };
  // Draws, and says back what Herdr would measure of it. How tall the part is.
  const lay = (page, rest) => {
    const tree = page.draw(),
      part = find(tree, "late-wrong"),
      px = style(part, "h") ?? CUT + 20 * spare.used,
      column = findAll(tree, (n) => n.handlers?.on_size_change && !isLatePart(n) && find(n, "late-wrong")).at(-1);
    find(tree, "late-wrong-words")?.handlers.on_size_change?.({ height: px }, page.cx);
    column.handlers.on_size_change({ height: rest + px }, page.cx);
    return px;
  };
  const first = watch(await mod({ ...shared(CLEAR, work()), entries }));
  first.it.log.ready = true;
  first.draw();
  const rest = room - CUT - 45; // Room for two more lines.
  for (let i = 0; i < 3; i++) lay(first, rest);
  assert.equal(lay(first, rest), CUT + 40);
  first.it.skeleton.tick();
  const kept = localStorage.getItem("home.shapes");

  for (const over of [false, true]) {
    let read = [];
    const next = watch(await mod(shared(CLEAR, work())));
    Object.defineProperty(next.it.log, "entries", { get: () => read, set() {}, configurable: true });
    localStorage.setItem("home.shapes", kept);
    next.it.skeleton = new HomeSkeleton();
    next.it.log.ready = false;
    const tall = [lay(next, rest), lay(next, rest)];
    if (over) next.it.rest.here.add("lists");
    next.it.log.ready = true;
    read = entries;
    tall.push(lay(next, rest), lay(next, rest));
    assert.deepEqual(tall, Array(4).fill(CUT + 40), over ? "with the pointer on the page" : "with it elsewhere");
  }
});

test("a part that never has its turn holds up the others' words for two seconds at most", async () => {
  const page = await mod(shared(CLEAR, work())),
    { skeleton } = page.it,
    timers = [],
    cx = { notify() {}, timer: { after: (ms, then) => timers.push([ms, then]) } };
  skeleton.wait.bars = 1;
  skeleton.wait.from = 0;
  const draw = () => {
    skeleton.look(true, true, cx);
    skeleton.due.add("decided");
    skeleton.drawn(cx);
  };
  draw();
  draw();
  assert.deepEqual([timers.map(([ms]) => ms), skeleton.wait.ends], [[2000], undefined]);
  timers.shift()[1](cx);
  draw();
  assert.ok(skeleton.wait.ends);
});

test("Home starts a read of the log again that Herdr dropped, and one of the docs that failed", async () => {
  const { docs, it, cx, draw } = await mod(shared(CLEAR, work())),
    began = [];
  it.log.ready = false;
  it.log.watch = () => began.push("log");
  it.log.began = Date.now();
  docs.load = () => began.push("docs");
  Object.assign(docs, { docs: null, error: "in use", askedAt: Date.now() });
  const look = () => {
    draw();
    docs.loadAgain(cx);
  };
  look();
  assert.deepEqual(began, [], "each can still come");
  later(8000, look);
  assert.deepEqual(began, ["log", "docs"]);
});

test("the docs' room is there from the first draw, so nothing under it moves as they come", async () => {
  const { HomeSkeleton } = await loadMod("tc-docs/home-skeleton.js"),
    its = [written("a", "# How a release goes out\n\n## TL;DR\n\n- **Each step waits for the one before it.**\n")],
    first = await mod(shared(CLEAR, work()));
  first.it.log.ready = true;
  first.docs.docs = its;
  first.at("late-docs-words").handlers.on_size_change({ height: 120 }, first.cx);
  first.it.skeleton.tick();
  const kept = localStorage.getItem("home.shapes");
  assert.doesNotMatch(kept, /release|step/i);

  const start = async () => {
      const next = await mod(shared(CLEAR, work()));
      localStorage.setItem("home.shapes", kept);
      next.it.skeleton = new HomeSkeleton();
      next.it.log.ready = true;
      Object.assign(next.docs, { docs: null, error: null });
      return next;
    },
    next = await start(),
    held = () => style(next.at("late-docs"), "h");
  assert.equal(held(), 120, "with the log there already");
  assert.equal(text(next.at("late-docs")), "Docs");
  next.it.skeleton.docsWait.bars = 1;
  assert.ok(next.at("docs-loading"), "with gray bars of its own");
  next.it.skeleton.docsWait.bars = null;
  next.docs.docs = its;
  assert.equal(held(), undefined);
  assert.match(text(next.at("late-docs")), /How a release goes out/);
  next.docs.docs = [];
  assert.equal(next.at("late-docs"), null, "with none to show it lets go of the room");
  const gave = await start();
  gave.it.skeleton.over = true;
  assert.equal(style(gave.at("late-docs"), "h"), 120, "and keeps it for as long as they're still to come");
  gave.docs.error = "in use";
  assert.equal(style(gave.at("late-docs"), "h"), 120);
  assert.match(text(gave.at("late-docs")), /Couldn't read these\. Trying again soon\./);
});

test("a doc's words take a second line only while the side column has the room, and what's still cut is on hover", async () => {
  const title = "How a release goes out, from the last commit to the notes every customer reads",
    page = await mod(shared(CLEAR, work()));
  page.docs.docs = [
    written(
      "a",
      `# ${title}\n\n## TL;DR\n\n- **${"Each step waits for the one before it and says so. ".repeat(6)}**\n`,
    ),
  ];
  const column = () =>
    findAll(page.draw(), (n) => n.handlers?.on_size_change && !isLatePart(n) && find(n, "section-docs")).at(-1);
  const lines = () => findAll(page.at("section-docs"), (n) => style(n, "line_height") === "20px").length;
  page.it.log.ready = false; // A first visit on a busy computer: sizes come in before the log is read.
  page.draw();
  assert.equal(lines(), 2, "until it's known how tall the rest is");
  column().handlers.on_size_change({ height: 300 }, page.cx);
  assert.equal(lines(), 4);
  column().handlers.on_size_change({ height: 340 }, page.cx);
  assert.equal(lines(), 4, "its own two lines take nothing from the room");
  column().handlers.on_size_change({ height: page.docs.height }, page.cx);
  assert.equal(lines(), 2, "full");
  assert.equal(page.it.skeleton.kept.side, undefined, "nothing is kept of a page that isn't whole yet");
  page.it.log.ready = true;
  column().handlers.on_size_change({ height: page.docs.height }, page.cx);
  assert.ok(page.it.skeleton.kept.side > 0, "kept once it is, though it's as tall as before");
});

test("each repo has its week's commits and how its last push ended, which opens on GitHub", async () => {
  const { reposIn } = await loadMod("tc-docs/home-repos.js"),
    now = Date.now(),
    day = (ago) => dayOf(now - ago * 24 * HOUR);
  const pushes = new Map([
    ["app", { repo: "app", at: now, passed: false, link: "https://github.com/x/app/actions/runs/1" }],
    ["quiet", { repo: "quiet", at: now - 9 * 24 * HOUR, passed: true, link: null }],
  ]);
  assert.deepEqual(
    reposIn({ [day(0)]: { site: 2 }, [day(6)]: { site: 1, app: 1 }, [day(8)]: { site: 50, old: 9 } }, pushes, now).map(
      ({ repo, commits }) => [repo, commits],
    ),
    [
      ["site", 3],
      ["app", 1],
    ],
  );
  const page = await withCommits({ [day(0)]: { site: 2 } });
  page.it.log.pushes = pushes;
  assert.match(text(page.at("section-repos")), /^Reposlast 7 daysCommitsLast pushsite2app0\d/);
  page.click("repo-app");
  assert.deepEqual(page.opened, ["https://github.com/x/app/actions/runs/1"]);
  assert.equal(page.at("repo-site").handlers.on_click, undefined, "one with no run known opens nothing");
});

test("a card of an agent its first draw has no time for is an empty box until the next, and none is one again", async () => {
  const { Motion } = await loadMod("../shared/motion.js"),
    { cards } = await loadMod("tc-docs/home-cards.js"),
    page = await mod({ page: "agents", ...shared(CLEAR, work(["a", "b", "c"].map((id) => agent(id, "working")))) }),
    { part } = page.it;
  let view = null;
  page.it.part = function (t, its, ...rest) {
    view = its;
    return part.call(this, t, its, ...rest);
  };
  page.draw();
  const motion = new Motion(),
    { cx } = page;
  let spent = 40,
    asked = false;
  motion.turnSoon = () => (asked = true);
  Object.defineProperty(motion, "spent", { get: () => spent });
  const t = motion.on(theme(), cx),
    drawn = () => {
      asked = false;
      const tree = cards(t, view);
      return [
        findAll(tree, (n) => /^agent-.-card$/.test(n.elementId ?? "")).length,
        findAll(tree, (n) => /^card-room-/.test(n.elementId ?? "")).length,
        asked,
      ];
    };
  assert.deepEqual(drawn(), [1, 2, true]);
  assert.deepEqual(drawn(), [2, 1, true]);
  assert.deepEqual(drawn(), [3, 0, false]);
  spent = 45;
  assert.deepEqual(drawn(), [3, 0, false], "a slow draw later leaves them all");
});

test("Agents has every agent, as cards or by their steps, and is on the one it was left on", async () => {
  const t = theme(),
    agents = [
      agent("docs", "blocked", { says: "Pick a red" }),
      agent("nav", "wrong", { says: "CI failed" }),
      agent("live", "shipped", { steps: stepsOf({ done: ["build", "shipped"] }) }),
      agent("scratch", "idle", { steps: null, task: "A look around" }),
    ];
  const facts = { page: "agents", ...shared(CLEAR, work(agents, [PR])) },
    page = await mod(facts);
  assert.match(text(page.at("agents-stand")), /^1 needs you, 1 went wrong, 1 shipped, 1 with nothing new$/);
  assert.ok(page.at("agent-scratch-card"));
  page.click("agents-view-steps");
  for (const [id, says] of [
    ["docs", "Pick a red"],
    ["nav", "CI failed"],
    ["scratch", "Nothing new"],
  ])
    assert.equal(text(page.at(`now-${id}`)), says);
  assert.deepEqual(
    ["docs", "nav"].map((id) => style(page.at(`now-${id}`), "text_color")),
    [t.foreground, stateColor(t, "wrong")],
    "its dot has the red, so its words don't",
  );
  assert.match(text(page.at("work-scratch")), /A look aroundNo stepsNothing new/);
  assert.equal(page.at("steps-scratch"), null, "and no bar, which would say none of them is done");
  assert.equal(page.at("work-pr"), null, "a pull request isn't one of the agents");
  assert.equal(text(page.at("section-loose")), "PRs1Fix uploads#3 in review");
  page.click("loose-pr");
  assert.deepEqual(page.opened, ["https://x/pull/3"]);

  const kept = localStorage.getItem("agents.view"),
    again = await mod(facts);
  localStorage.setItem("agents.view", kept);
  assert.ok(again.at("work-docs"));
});

test("a card shows a check only for what was dealt with, never for a question that was taken back", async () => {
  const ask = (id) => ({ id: `question ${id}`, kind: "question", title: `Which ${id}?`, number: id, onBoard: true }),
    page = await mod(shared(asks([ask("1"), ask("2"), ask("3")]), work()));
  page.at("section-needs");
  host.state.shared[NEEDS] = { at: Date.now(), ...asks([ask("3")], { went: ["question 1"] }) };
  const checked = (id) => {
    const mark = page.at(`needs-question ${id}-mark-check`);
    return mark ? style(mark, "w") > 0 : false;
  };
  assert.deepEqual(["1", "2", "3"].map(checked), [true, false, false]);
});

test("Home's cards don't close up while the pointer is on the page, however long it rests", async () => {
  const ask = (id) => ({ id: `question ${id}`, kind: "question", title: `Which ${id}?`, number: id, onBoard: true }),
    page = await mod(shared(asks([ask("1"), ask("2")]), work()));
  const card = (ms) =>
    later(ms, () => {
      host.state.shared[NEEDS] = { at: Date.now(), ...asks([ask("2")], { went: ["question 1"] }) };
      return page.at("needs-question 1-card");
    });
  page.at("section-needs");
  card(0);
  const over = pointer(page);
  later(1400, () => over(true));
  for (const ms of [1600, 2200, 60_000]) {
    card(ms);
    assert.ok(!page.it.needsMotion.folds.has("home-needs-question 1"), `still there after ${ms}`);
  }
  over(false);
  card(60_100);
  assert.ok(page.it.needsMotion.folds.has("home-needs-question 1"), "once the pointer has gone, it goes");
});

// The pointer comes onto Home, or goes.
const pointer = (page) => (on) => {
  const { handlers } = findAll(page.draw(), (el) => el.elementId === "page-home" && el.handlers.on_mouse_move)[0];
  if (on) handlers.on_mouse_move({}, page.cx);
  else handlers.on_hover(false, page.cx);
};

test("under a pointer, nothing on Home moves when a card is dealt with or taken back: no card comes in, none grows, and no line comes over them", async () => {
  const ask = (id) => ({ id: `question ${id}`, kind: "question", title: `Which ${id}?`, number: id, onBoard: true }),
    six = ["1", "2", "3", "4", "5", "6"].map(ask);
  const page = await mod(shared(asks(six), work())),
    over = pointer(page),
    cards = () =>
      findAll(page.draw(), (el) => /^needs-question \d-card$/.test(el.elementId ?? ""))
        .map((el) => el.elementId.match(/\d/)[0])
        .join("");
  const first = cards(),
    left = (items, more) => {
      host.state.shared[NEEDS] = { at: Date.now(), ...asks(items, more) };
    };
  assert.ok(first.length < 6, "more than it shows");
  over(true);
  left(six.slice(1), { went: ["question 1"] });
  assert.equal(cards(), first, "dealt with");
  const taken = () => left(six.slice(2), { went: ["question 1"] });
  later(9000, () => {
    taken();
    assert.equal(cards(), first, "and one taken back");
  });
  const clear = () => left([], { went: ["question 1"], quiet: { kind: "clear", says: "Nothing needs you" } });
  later(9000, () => {
    clear();
    assert.equal(cards(), first);
    assert.equal(page.at("cheer"), null, "the line under an all clear waits for the cards");
  });
});

test("a card on its way out under the pointer keeps the questions it had, and the ones under it keep theirs", async () => {
  const page = await mod(shared(asks([doc(1), doc(2)]), work()));
  page.docs.docs = [asking(1, 7), asking(2, 4)];
  const rows = () =>
    [1, 2]
      .map((n) => findAll(page.draw(), (el) => new RegExp(`^needs-doc ${n}-ask-\\d$`).test(el.elementId ?? "")).length)
      .join();
  const first = rows();
  assert.match(first, /^[1-9],0$/, "only the open one lists them");
  pointer(page)(true);
  later(9000, () => {
    page.docs.docs = [asking(1, 0), page.docs.docs[1]];
    host.state.shared[NEEDS].at = Date.now();
    assert.equal(rows(), first, "the doc is read before what needs you is counted again");
    host.state.shared[NEEDS] = { at: Date.now(), ...asks([doc(2)]) };
    assert.equal(rows(), first);
  });
});

const question = (id, more = {}) => ({
  id: `question ${id}`,
  kind: "question",
  title: `Which ${id}?`,
  number: id,
  onBoard: true,
  ...more,
});
// The cards that are there, without one that's folding away.
const cardsOf = (page) =>
  findAll(page.draw(), (el) => /^needs-question \d-card$/.test(el.elementId ?? ""))
    .map((el) => el.elementId.match(/\d/)[0])
    .filter((id) => (page.it.needsMotion ?? page.docs.motion).folds.get(`home-needs-question ${id}`)?.open !== false)
    .join("");
const need = (items, more) => {
  host.state.shared[NEEDS] = { at: Date.now(), ...asks(items, more) };
};

test("under a pointer, no card comes out from behind the button and the button stays, whichever are settled", async () => {
  const six = ["1", "2", "3", "4", "5", "6"].map((id) => question(id)),
    without = (...ids) => six.filter(({ number }) => !ids.includes(number));
  for (const [gone, label] of [
    [["6"], "Show 1 more"],
    [["1", "5"], "Show 1 more"],
    [["1", "2", "3", "4", "5", "6"], "Show more"],
  ]) {
    const page = await mod(shared(asks(six), work()));
    assert.equal(cardsOf(page), "1234");
    pointer(page)(true);
    need(without(...gone), { went: gone.map((id) => `question ${id}`) });
    assert.equal(cardsOf(page), "1234", `${gone} settled`);
    assert.equal(text(page.at("needs-more")), label);
    pointer(page)(false);
    if (gone[0] === "6") assert.equal(cardsOf(page), "12345", "and once it has gone the last comes in");
  }
});

test("under a pointer, the words over the cards change without the agents' line going under them or away", async () => {
  // How many lines are over the cards. One beside the headline takes none.
  const place = (page) => kids(kids(page.at("section-needs"))[0]).length;
  const working = work([agent("a", "working"), agent("b", "working")]),
    say = (needs, its) =>
      Object.assign(host.state.shared, { [NEEDS]: { at: Date.now(), ...needs }, [WORK]: { at: Date.now(), ...its } });
  // A longer headline, and an agents' line that's over: the ones that need you have a card each.
  for (const [needs, its] of [
    [asks([], { older: 3, went: ["question 1"] }), working],
    [asks([question("1")]), work([agent("a", "blocked"), agent("b", "blocked")])],
  ]) {
    let moved = 0;
    for (let width = 340; width <= 700; width += 10) {
      const page = await mod({ width, ...shared(asks([question("1")]), working) }),
        first = place(page),
        under = () =>
          kids(kids(page.at("section-needs"))[0]).filter((n) => n.elementId === "older-docs" || find(n, "older-docs"))
            .length;
      pointer(page)(true);
      say(needs, its);
      assert.equal(place(page), first, `${width}`);
      pointer(page)(false);
      page.docs.motion.forget("needs");
      if (place(page) - under() !== first) moved++;
    }
    assert.ok(moved > 0, "some width would have moved it");
  }
});

test("a doc's card doesn't take in the question whose own card is on its way out", async () => {
  const own = question("9", { path: "/docs/1.md", question: 1 }),
    page = await mod(shared(asks([own, doc(1)]), work()));
  page.docs.docs = [asking(1, 3)];
  page.click("needs-doc 1-card");
  const rows = () => findAll(page.draw(), (el) => /^needs-doc 1-ask-\d$/.test(el.elementId ?? "")).length,
    first = rows();
  assert.equal(first, 2);
  pointer(page)(true);
  need([doc(1)], { went: ["question 9"] });
  assert.equal(rows(), first);
});

test("an unread doc's words end before its dot, however short its own time is beside the widest of the unread", async () => {
  const day = 24 * HOUR,
    said =
      "The export writes every invoice once and keeps the dates in the order the shop first sent them, with the totals under it.",
    page = await mod(
      shared(CLEAR, work(), { "tc.docs": { since: Date.now() - 6 * day, seen: {}, done: {}, opened: {} } }),
    );
  page.docs.docs = [
    written("new", `# New\n\n${said}\n`, Date.now() - 4 * day),
    written("newer", `# Newer\n\n${said}\n`, Date.now() - day),
    written("old", `# Old\n\n${said}\n`, Date.now() - 400 * day),
  ];
  let side = 0;
  const { part } = page.it;
  page.it.part = function (t, view, ...more) {
    side = view.at.side;
    return part.call(this, t, view, ...more);
  };
  // Under two columns, where the words have their second line.
  for (let width = 420; width <= 660; width += 20) {
    page.docs.width = width;
    page.draw();
    const row = page.at("read-~/docs/new.md"),
      time = findAll(row, (n) => style(n, "justify_between") !== undefined && find(n, "new-read-~/docs/new.md")).at(-1),
      [, ...lines] = findAll(row, (n) => style(n, "truncate") !== undefined && style(n, "h") === 20).map(text);
    assert.equal(style(time, "w"), wide("Yesterday", 13) + 14, "as wide as the other's, and not the read one's");
    for (const line of lines) assert.ok(wide(line, 13) + 10 + style(time, "w") <= side, `${line} at ${width}`);
  }
});
test("under a pointer, Home's own list of docs keeps its rows when one is deleted or read elsewhere", async () => {
  const note = (n) => written(n, `# Note ${n}\n\nText.\n`, Date.now() - n * 1000),
    page = await mod(shared(CLEAR, work())),
    all = Array.from({ length: 9 }, (_, i) => note(i + 1));
  page.docs.docs = all;
  const listed = () =>
      findAll(page.at("section-docs"), (n) => /^read-/.test(n.elementId ?? ""))
        .map((n) => n.elementId)
        .join(),
    first = listed();
  pointer(page)(true);
  page.docs.docs = all.slice(1);
  assert.equal(listed(), first);
  page.docs.docs = [all[2], all[1], ...all.slice(3)];
  assert.equal(listed(), first, "nor in another order");
  pointer(page)(false);
  assert.notEqual(listed(), first);
});

test("a card asked again from behind the button comes out once the pointer has gone", async () => {
  const six = ["1", "2", "3", "4", "5", "6"].map((id) => question(id)),
    page = await mod(shared(asks(six), work()));
  cardsOf(page);
  pointer(page)(true);
  need([six[5], ...six.slice(0, 5)]);
  assert.equal(cardsOf(page), "1234");
  assert.ok(page.it.rest.waits, "and it's drawn again then");
  pointer(page)(false);
  assert.equal(cardsOf(page), "6123");
});

test("under a pointer, a push that failed keeps its place once it's over", async () => {
  const bad = (n) => ({
      id: `failed-${n}`,
      kind: "wrong",
      title: `Push ${n} failed`,
      at: Date.now() - n * 1000,
      repo: "x",
    }),
    entries = [bad(1), bad(2)],
    page = await mod({ entries, ...shared(CLEAR, work()) });
  const listed = () =>
    new Set(findAll(page.draw(), (el) => /^wrong-failed-\d$/.test(el.elementId ?? "")).map((el) => el.elementId)).size;
  assert.equal(listed(), 2);
  pointer(page)(true);
  entries.shift();
  assert.equal(listed(), 2);
  pointer(page)(false);
  assert.equal(listed(), 1);
});

test("a card waiting under a pointer that went without a word goes at the next look", async () => {
  const ask = (id) => ({ id: `question ${id}`, kind: "question", title: `Which ${id}?`, number: id, onBoard: true }),
    page = await mod(shared(asks([ask("1"), ask("2")]), work()));
  page.draw();
  pointer(page)(true);
  host.state.shared[NEEDS] = { at: Date.now(), ...asks([ask("2")], { went: ["question 1"] }) };
  later(100, () => page.draw());
  later(2000, () => {
    page.draw();
    assert.ok(!page.it.needsMotion.folds.has("home-needs-question 1"));
    const before = page.drew();
    page.soon();
    assert.equal(page.drew(), before, "nothing while it's there");
  });
  const was = host.state.window;
  host.state.window = { ...was, visible: true, active: false };
  later(2100, () => {
    const before = page.drew();
    page.soon();
    assert.ok(page.drew() > before, "another window has it");
    page.draw();
  });
  host.state.window = was;
  assert.ok(page.it.needsMotion.folds.has("home-needs-question 1"));
});

test("work a helper has, or agents that share a folder, says whose it could be, with what isn't pushed under a heading of its own", async () => {
  const here = {
    ...PR,
    id: "app",
    name: "app",
    number: null,
    url: null,
    address: "nav",
    says: "not committed",
    counts: { added: "+3", removed: "−1" },
    by: ["nav", "menu", "docs", "side"],
  };
  const page = await mod({
    page: "home",
    ...shared(CLEAR, work([agent("nav", "working")], [{ ...PR, by: ["fix"] }, here])),
  });
  assert.equal(text(page.at("section-prs")), "PRs1Fix uploads#3 in review, by fix");
  assert.equal(text(page.at("section-folder")), "Unpushed1app+3−1not committed, shared by nav, menu and 2 more");
  page.click("loose-app");
  assert.equal(windowOf(said().at(-1)), "nav");
});

test("work no agent has is a line under the agents, on Home and on Agents, and opens where it is", async () => {
  for (const name of ["home", "agents"])
    for (const agents of [[agent("nav", "working")], []]) {
      const page = await mod({ page: name, ...shared(CLEAR, work(agents, [PR])) });
      assert.equal(text(page.at("section-loose")), "PRs1Fix uploads#3 in review", name);
      page.click("loose-pr");
      assert.deepEqual(page.opened, ["https://x/pull/3"]);
      assert.match(text(page.at("loose-pr")), /Opening…/, "or a browser behind the window looks like a dead click");
    }
});

test("pull requests that wait for your review come over your own on Home, say what the sidebar's do, and aren't there with none", async () => {
  const review = (n, more = {}) => ({
    id: `review-${n}`,
    title: `feat: part ${n}`,
    name: `Part ${n}`,
    number: n,
    url: `https://x/pull/${n}`,
    repo: "shop",
    by: "Ada",
    added: 3,
    removed: 1,
    files: 2,
    mine: true,
    team: null,
    asked: Date.now() - 50 * 3_600_000,
    ci: { icon: "check.svg", hue: "finished", says: "CI passed" },
    ...more,
  });
  const on = (reviews, more = {}) =>
    mod({ page: "home", ...shared(CLEAR, { ...work([agent("nav", "working")], [PR]), reviews }), ...more });
  for (const none of [[], undefined]) {
    const page = await on(none);
    assert.equal(page.at("section-reviews"), null);
    assert.doesNotMatch(text(page.at("page-home")), /to review/);
  }
  const page = await on([review(1)]),
    whole = text(page.at("page-home"));
  assert.equal(text(page.at("section-reviews")), "Reviews1Part 12 days");
  assert.equal(page.at("reviews-heading").tip, "Pull requests waiting for your review");
  assert.ok(whole.indexOf("Reviews") < whole.indexOf("PRs"));
  assert.match(whole, /1 agent working, 1 to review/, "or Home says all is clear over them");
  page.click("review-1");
  assert.deepEqual(page.opened, ["https://x/pull/1"]);
  assert.match(text(page.at("review-1")), /Opening…/);
  page.show("agents");
  assert.equal(page.at("section-reviews"), null, "none of them is an agent's work");

  const many = await on(Array.from({ length: 12 }, (_, i) => review(i))),
    listed = () => findAll(many.draw(), (n) => /^review-\d+$/.test(n.elementId ?? "")).length;
  assert.deepEqual([listed(), text(many.at("reviews-more"))], [5, "Show 7 more"]);
  many.click("reviews-more");
  assert.deepEqual([listed(), text(many.at("reviews-more"))], [12, "Show fewer"]);
});

test("under a moving pointer no agent's card or row moves on either page when one closes, starts or goes idle, and each still says how it is now", async () => {
  for (const [page, view, row] of [
    ["home", "cards", /^agent-(\w+)-card$/],
    ["agents", "cards", /^agent-(\w+)-card$/],
    ["agents", "steps", /^work-(\w+)$/],
    ["agents", "table", /^work-(\w+)$/],
  ]) {
    const share = (agents) => {
        host.state.shared["tc.home.work"] = { at: Date.now(), ...work(agents) };
      },
      first = [agent("a", "working"), agent("b", "working"), agent("c", "working", { says: "Reading" })];
    const it = await mod({ page, ...shared(CLEAR, work(first)) });
    localStorage.setItem("agents.view", view);
    const listed = () =>
      [...new Set(findAll(it.draw(), (n) => row.test(n.elementId ?? "")).map((n) => n.elementId.match(row)[1]))].join(
        "",
      );
    assert.equal(listed(), "abc", `${page} ${view}`);
    it.it.awake = 0;
    it.at("page-rows").handlers.on_mouse_move({}, it.cx);
    share([
      agent("d", "blocked"),
      agent("b", "idle", { steps: null }),
      agent("c", "working", { says: "Writing it up" }),
    ]);
    assert.equal(listed(), "abc", `${page} ${view} under the pointer`);
    assert.match(text(it.at("page-rows")), /Writing it up/);
    const drew = it.drew();
    it.at("page-rows").handlers.on_hover(false, it.cx);
    assert.ok(it.drew() > drew);
    assert.equal(listed(), page === "home" ? "dc" : "dbc", `${page} ${view} once it has gone`);
  }
});

test("what the open sidebar lists isn't said again on Home or Agents, and is there once it's folded, hidden or closed", async () => {
  const pr = (n) => ({ ...PR, id: `pr${n}`, name: `Part ${n}`, number: n }),
    asked = {
      id: "review-1",
      name: "Tax on orders",
      number: 8,
      url: "https://x/pull/8",
      asked: Date.now(),
      state: "open",
    };
  const side = (more) => ({ id: "root", children: [{ id: "sidebar", size: { px: 268 }, ...more }] });
  const page = await mod({
    layout: side(),
    ...shared(CLEAR, { ...work([], [pr(1), pr(2)]), reviews: [asked], listed: ["review-1", "pr1"] }),
  });
  const has = () => [/Tax on orders/, /Part 1/, /Part 2/].map((says) => says.test(text(page.at("page-rows")))).join();
  assert.equal(has(), "false,false,true", "one only Home has stays");
  assert.match(text(page.at("section-needs")), /1 to review/, "still counted beside the headline");
  page.show("agents");
  assert.equal(has(), "false,false,true");
  page.show("home");
  for (const more of [{ size: { px: 48 } }, { hidden: true }]) {
    host.state.layout = side(more);
    assert.equal(has(), "true,true,true", JSON.stringify(more));
  }
  host.state.layout = side();
  page.it.awake = 0;
  page.at("page-rows").handlers.on_mouse_move({}, page.cx);
  host.state.shared[WORK] = { ...host.state.shared[WORK], listed: [] };
  assert.equal(has(), "false,false,true", "not under a moving pointer");
  page.at("page-rows").handlers.on_hover(false, page.cx);
  assert.equal(has(), "true,true,true", "its section was closed");
});

test("a pull request no agent has keeps its place under a moving pointer once it's merged", async () => {
  const pr = (n) => ({ ...PR, id: `pr${n}`, name: `Part ${n}`, number: n }),
    page = await mod(shared(CLEAR, work([], [pr(1), pr(2)])));
  const listed = () =>
    new Set(findAll(page.draw(), (el) => /^loose-pr\d$/.test(el.elementId ?? "")).map((el) => el.elementId)).size;
  assert.equal(listed(), 2);
  page.it.awake = 0;
  page.at("page-rows").handlers.on_mouse_move({}, page.cx);
  host.state.shared[WORK] = { at: Date.now(), ...work([], [pr(2)]) };
  assert.equal(listed(), 2);
  page.at("page-rows").handlers.on_hover(false, page.cx);
  assert.equal(listed(), 1);
});

test("the usage bars come from the sessions' labels, and with none from the week's dollars once there's a budget", async () => {
  const live = (labels) => ({ address: "k1", state: "live", cwd: "/code", labels }),
    soon = Math.floor(Date.now() / 1000) + 9000;
  const both = await mod({ ...shared(CLEAR, work()), terminals: [live({ limits: `5h:81:${soon} 7d:12:${soon}` })] });
  assert.match(text(both.at("limit-5h")), /5 hours81%resets in 2h 30m/);
  assert.ok(both.at("limit-7d"));
  // The week is seven parts of the limit: 12% fills most of the first and nothing after it.
  const parts = [1, 2, 3, 4, 5, 6, 7].map((n) => style(both.at(`limit-7d-bar-${n}`), "w"));
  assert.ok(parts[0] > 30 && parts.slice(1).every((w) => w === 0), JSON.stringify(parts));
  assert.equal(both.at("limit-7d-bar-8"), null);

  const none = await mod({ ...shared(CLEAR, work()), terminals: [live({ model: "Opus" })] });
  none.tick();
  await none.settle();
  assert.equal(none.at("section-usage"), null);
  assert.ok(!none.asked.some(([name]) => name === "token-spend"), "no budget, so nothing is read");

  const budget = await mod({
    ...shared(CLEAR, work(), { "tc.home.budget": 250 }),
    terminals: [live({ model: "Opus" })],
    execs: { "token-spend": { dollars: 200 } },
  });
  budget.tick();
  await budget.settle();
  assert.match(text(budget.at("section-usage")), /This week80%about \$200 of \$250/);
});

test("the older label counts only where a session still runs, and where none has the newer one", async () => {
  const k = (labels, agent = true) => ({ address: "k1", state: "live", cwd: "/code", program: { agent }, labels }),
    bars = async (...all) => (await mod({ ...shared(CLEAR, work()), terminals: all })).at("section-usage");
  assert.match(text(await bars(k({ usage: "7d 60%" }))), /7 days60%/);
  assert.equal(await bars(k({ usage: "5h 82%" }, false)), null, "a shell whose session quit");
  assert.equal(await bars(k({ usage: "5h 82%" }), k({ limits: "7d:12:1" })), null);
});

const DAY = 86_400_000;
// Home with these commits already kept, as it opens, on a `width` wide page.
async function withCommits(days, { now = Date.now(), ...more } = {}) {
  const page = await mod({ ...shared(CLEAR, work()), ...more });
  localStorage.setItem("commits", JSON.stringify({ monday: mondayOf(now), repos: 2, days }));
  page.it.data.reload();
  return page;
}

test("the grid has a square a day up to today, and the last seven days' total beside its name", async () => {
  const now = new Date(2026, 11, 23, 15).getTime();
  const page = await withCommits(
    { "2026-12-21": { dotfiles: 1200 }, "2026-12-23": { dotfiles: 3, site: 1 }, "2026-12-20": { site: 7 } },
    { now },
  );
  later(now - Date.now(), () => {
    const section = page.at("section-commits"),
      squares = findAll(section, (n) => /^day-\d{4}-\d\d-\d\d$/.test(n.elementId ?? ""));
    assert.match(text(section), /^Commits1,211 in 7 days/);
    assert.equal(squares.length, 16 * 7);
    assert.notEqual(style(find(section, "square-2026-12-21"), "bg"), style(find(section, "square-2026-12-20"), "bg"));
    assert.equal(style(find(section, "square-2026-12-24"), "bg"), undefined, "a day still to come isn't filled");
  });
});

test("a Home closed before its answer came doesn't keep the next one from asking", async () => {
  const page = await mod({ ...shared(CLEAR, work()), exec: () => new Promise(() => {}) }),
    { HomeData } = await loadMod("tc-docs/home-facts.js");
  page.tick();
  const asks = () => {
    let n = 0;
    new HomeData().tick({ notify() {}, spawn: () => n++ });
    return n;
  };
  assert.equal(asks(), 0, "the first may still be at it");
  later(61_000, () => assert.equal(asks(), 1));
});

// A theme of ours as Herdr gives it. Some of its colors are see-through already, which the stand-in theme's aren't.
function realTheme(name) {
  const { ansi, colors } = JSON.parse(readFileSync(new URL(`../../themes/${name}.json`, import.meta.url), "utf8"));
  return new Proxy(
    { ...Object.fromEntries(ansi.map((color, i) => [`ansi${i}`, color])), ...colors },
    { get: (all, key) => (key === "look" ? undefined : (all[key] ?? "#808080")) },
  );
}

test("every color on the page is one Herdr can read, on each day of the week, in the real themes", async () => {
  const wrong = new Set(),
    states = ["blocked", "wrong", "working", "waiting", "done", "shipped"],
    resets = Math.floor(Date.now() / 1000) + 9_000_000;
  const check = (node) =>
    findAll(node, (n) => {
      for (const [name, args] of n.calls ?? [])
        for (const arg of args)
          if (typeof arg === "string" && arg.startsWith("#") && !/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(arg))
            wrong.add(`${name} ${arg}`);
      return false;
    });
  for (const look of ["tidy-dark", "tidy-light"].map(realTheme)) {
    const page = await mod({
      ...shared(asks([1, 2, 3, 4, 5, 6].map(doc)), work(states.map((state) => agent(state, state)))),
      theme: look,
      height: 2000,
      terminals: [{ address: "k", state: "live", labels: { limits: `5h:81:${resets} 7d:12:${resets}` } }],
    });
    for (let day = 0; day < 7; day++)
      later(day * 86_400_000, () => {
        localStorage.setItem(
          "commits",
          JSON.stringify({
            monday: mondayOf(Date.now()),
            repos: 1,
            days: Object.fromEntries([1, 2, 3, 4, 5].map((n) => [dayOf(Date.now() - (n - 1) * DAY), { one: n }])),
          }),
        );
        page.it.data.reload();
        const drawn = page.draw();
        for (const id of [`day-${dayOf(Date.now())}`, "needs-doc 1-card", "limit-5h", "agent-done-card"])
          assert.ok(find(drawn, id), id);
        check(drawn);
      });
    page.docs.width = 420;
    check(page.draw());
    page.show("agents");
    check(page.draw());
    page.docs.width = 1490;
    page.it.pick("steps");
    check(page.draw());
    page.it.pick("cards");
  }
  assert.deepEqual([...wrong], []);
});

// What you asked for, as the log gives it. The last look was an hour ago.
const want = (number, stands, ago = 2 * HOUR, more = {}) => ({
  id: `ask-${number}`,
  number,
  stands,
  title: `Ask ${number}`,
  more: "",
  by: "",
  links: [],
  asked: Date.now() - 9 * HOUR,
  at: Date.now() - ago,
  went: Date.now() - ago,
  ...more,
});
const LOOKED = { "home.looked": JSON.stringify({ since: Date.now() - HOUR, at: Date.now() }) },
  titles = (page) =>
    findAll(page.at("section-asked"), (n) => /^asked-\d+$/.test(n.elementId ?? "")).map((n) =>
      Number(n.elementId.slice(6)),
    ),
  unread = { isNews: () => false, isNew: () => false };
// What a page put off, run at once, like the end of a fold.
const waited = (page) => {
  const due = [];
  page.cx.timer.after = (_ms, then) => due.push(then);
  return () => {
    for (let i = 0; i < 4; i++) for (const then of due.splice(0)) then(page.cx);
    page.draw();
  };
};

test("your requests stand under where they stand, what's new first in each, and aren't there with none kept", async () => {
  assert.equal((await mod(shared(CLEAR, work()))).at("section-asked"), null);
  const list = [
    want(1, "live"),
    want(2, "next"),
    want(3, "working", 2 * HOUR, { by: "nav" }),
    want(4, "needs-you", 2 * HOUR, { more: "Pick a or b" }),
    want(5, "live", 60_000, { more: "It folds when it's empty" }),
    want(6, "done", 9 * 24 * HOUR),
    want(7, "working", 1000, { asked: Date.now() - 1000 }),
    want(8, "working", 60_000, { by: "nav" }),
  ];
  const page = await mod({ ...shared(CLEAR, work()), asked: list, localStorage: LOOKED, height: 2100 });
  assert.deepEqual(titles(page), [4, 8, 3, 7, 2, 5, 1, 6], "one you only just asked isn't news");
  const { askedIn } = await loadMod("tc-docs/home-asked.js"),
    groups = (asks, firsts = {}) =>
      askedIn(asks, unread, firsts).map(({ name, many, shown }) => [name, many, shown.length]);
  assert.deepEqual(groups(list, { working: 1, today: 2 }), [
    ["Needs you", 1, 1],
    ["Being worked on", 3, 1],
    ["Not started", 1, 1],
    ["Finished today", 2, 2],
    ["Finished earlier", 1, 1],
  ]);
  assert.deepEqual(
    groups([want(1, "live"), want(2, "live"), want(3, "live"), want(4, "live", 72 * HOUR)], { today: 1 }),
    [["Finished today", 3, 1]],
    "what's from before today waits till all of today's is in sight",
  );
  const late = { ...want(8, "live", HOUR), went: Date.now() - 72 * HOUR };
  assert.deepEqual(groups([late, want(9, "live", 80 * HOUR)]), [["Finished earlier", 2, 0]], "noted again today");
  assert.deepEqual(groups([want(1, "next"), want(2, "next")]), [["Not started", 2, 0]]);
  assert.deepEqual(groups([want(1, "next")]), [["Not started", 1, 1]], "a heading never holds back just one");
  const soon = new Date(Date.now() + 5 * 24 * HOUR);
  assert.deepEqual(
    groups([
      want(1, "next", HOUR, { more: `After a week of counting, on ${soon.getMonth() + 1}/${soon.getDate()}` }),
      want(2, "next"),
      want(3, "answered", 0),
      want(4, "answered", 72 * HOUR),
      want(5, "live", 0),
    ]).map(([name]) => name),
    ["Not started", "Waits for a date", "Finished today", "Answered today", "Finished earlier"],
  );
});

test("a thousand requests are sorted into their groups without reading their words again in each draw", async () => {
  const { askedIn } = await loadMod("tc-docs/home-asked.js"),
    soon = new Date(Date.now() + 5 * 24 * HOUR),
    waits = { more: `Starts on ${soon.getMonth() + 1}/${soon.getDate()}, after the first week of it` },
    all = Array.from({ length: 1000 }, (_, i) =>
      want(i + 1, i % 2 ? "next" : "live", i * 60_000, i % 10 === 1 ? waits : { more: "What came of it, in a line" }),
    ),
    many = () => askedIn(all, unread, {}).map(({ id, many }) => [id, many]),
    { exec } = RegExp.prototype;
  let reads = 0;
  RegExp.prototype.exec = function (words) {
    reads++;
    return exec.call(this, words);
  };
  try {
    const first = many(),
      once = reads;
    assert.deepEqual(new Map(first).get("later"), 100);
    assert.deepEqual(new Map(first).get("next"), 400);
    assert.ok(once > 0 && once <= 1200, `${once} reads for 500 that could wait`);
    const from = performance.now();
    for (let i = 0; i < 20; i++) assert.deepEqual(many(), first);
    assert.equal(reads, once, "the day one waits for is kept with it");
    const each = (performance.now() - from) / 20;
    assert.ok(each < 20, `${each.toFixed(1)}ms a draw`);
    all[1] = { ...all[1], more: "Nothing to wait for any more" };
    assert.deepEqual([new Map(many()).get("later"), reads > once], [99, true], "till its words change");
    const said = want(1, "next", 0, { title: "Do it tomorrow" }),
      later = said.at + 48 * HOUR,
      isIn = (ask) => askedIn([ask], unread, {}, new Map(), later)[0].id;
    assert.deepEqual(
      [isIn(said), isIn({ ...said, at: later })],
      ["next", "later"],
      "or it's said again on another day",
    );
  } finally {
    RegExp.prototype.exec = exec;
  }
});

test("whether there's anything today is told without writing out the date of all the log has", async () => {
  const { hasToday } = await loadMod("tc-docs/home-side.js"),
    midnight = new Date().setHours(0, 0, 0, 0),
    entries = Array.from({ length: 2000 }, (_, i) => ({ at: midnight - 1 - i })),
    { getDate } = Date.prototype;
  let dates = 0;
  Date.prototype.getDate = function () {
    dates++;
    return getDate.call(this);
  };
  try {
    assert.equal(hasToday({ log: { entries } }), false);
    assert.ok(dates < 10, `${dates} dates for one answer`);
    assert.equal(hasToday({ log: { entries: [...entries, { at: midnight }] } }), true);
    assert.equal(
      hasToday({ log: { entries: [{ at: new Date(midnight).setHours(24, 0, 0, 0) }] } }),
      false,
      "nor tomorrow's",
    );
  } finally {
    Date.prototype.getDate = getDate;
  }
});

test("a closed request is one line, and one that needs you says what to do without a press", async () => {
  const page = await mod({
      ...shared(CLEAR, work()),
      asked: [
        want(1, "needs-you", 2 * HOUR, { more: "Pick a or b. Then it goes live" }),
        want(2, "working", 2 * HOUR, { by: "nav", more: "Half of it is in" }),
        want(3, "not-doing", 72 * HOUR, { more: "Slower" }),
        want(4, "answered", 72 * HOUR, { more: "Yes" }),
      ],
      height: 2100,
    }),
    row = (n) => text(page.at(`asked-${n}`));
  assert.match(row(1), /^Ask 1\d+:\d\d[ap]mPick a or b\.Then it goes live$/);
  assert.match(row(2), /^Ask 2nav\d+:\d\d[ap]m$/, "its heading says the rest");
  page.click("asked-group-earlier");
  assert.match(row(3), /^Ask 3Not doing/);
  assert.match(row(4), /^Ask 4Answered/);
});

test("a request far down an opened group works as one at its top does", async () => {
  const page = await mod({
      ...shared(CLEAR, work()),
      asked: Array.from({ length: 48 }, (_, i) => want(i + 1, "next", 2 * HOUR, { more: `Because of ${i + 1}` })),
      height: 900,
    }),
    finish = waited(page);
  page.click("asked-group-next");
  finish();
  page.draw();
  const { rows } = page.it.views.views.get("asked").motion;
  assert.ok(rows.views.size > 10, "each has a view of its own");
  assert.doesNotMatch(text(page.at("asked-15")), /Because/);
  page.click("asked-15");
  assert.match(text(page.at("asked-15")), /Because of 15/);
  assert.doesNotMatch(text(page.at("asked-14")), /Because/);
  page.click("asked-15");
  rows.views.get("asked-15").motion.folds.clear(); // It has folded away.
  assert.doesNotMatch(text(page.at("asked-15")), /Because/);

  page.click("asked-15");
  rows.views.get("asked-15").motion.sizes.set("asked-15", 80); // As Herdr measured it.
  page.click("asked-15-drop");
  assert.equal(page.it.views.views.get("asked").motion.sizes.get("asked-15"), 80, "it folds from as tall as it was");
  assert.match(text(page.at("asked-15")), /Not needed.*Undo/);
  assert.equal(rows.views.has("asked-15"), false, "the list has it until it's gone");
  page.click("asked-15-undo");
  assert.doesNotMatch(text(page.at("asked-15")), /Undo|Because/);

  page.show("agents");
  page.draw();
  page.show("home");
  page.click("asked-group-next");
  finish();
  page.draw();
  assert.equal(page.at("asked-15"), null);
  assert.equal(rows.views.size, 0);
});

test("a request with a view of its own is drawn again for what it says, and takes the room it has", async () => {
  const asked = Array.from({ length: 24 }, (_, i) => want(i + 1, "next", 2 * HOUR, { copy: "words" })),
    page = await mod({ ...shared(CLEAR, work()), asked, height: 900 }),
    finish = waited(page);
  page.click("asked-group-next");
  finish();
  page.draw();
  const { rows } = page.it.views.views.get("asked").motion,
    look = () => {
      page.draw();
      return rows.draws.get("asked-9").look;
    };
  const at = look();
  assert.equal(look(), at);
  asked[8] = { ...asked[8], title: "Another title" };
  const titled = look();
  assert.notEqual(titled, at);
  page.docs.width = 600;
  assert.notEqual(look(), titled);

  // One that waits for its view has the room its lines take.
  asked[8] = { ...asked[8], title: "a long title ".repeat(12).trim() };
  const { row } = rows,
    tall = new Map();
  rows.row = (t, id, draw, more) => {
    tall.set(id, more.tall);
    return row.call(rows, t, id, draw, more);
  };
  page.draw();
  assert.equal(tall.get("asked-9"), null, "one with a view needs none");
  rows.away(page.cx);
  page.draw();
  assert.ok(tall.get("asked-9") > tall.get("asked-10") && tall.get("asked-10") > 0);

  // Folding the group lets go of the row's view, and its timers with it.
  page.click("asked-9");
  const calls = [];
  page.it.onPage = ((was) => (press) => (calls.push(press), was(press)))(page.it.onPage);
  page.cx.write_to_clipboard = () => {};
  page.click("asked-9-copy");
  assert.equal(calls.length, 1);
});

test("a group's heading opens the rest of it, a few more with each press, and folds it again", async () => {
  const { askedIn } = await loadMod("tc-docs/home-asked.js"),
    page = await mod({
      ...shared(CLEAR, work()),
      asked: Array.from({ length: 48 }, (_, i) => want(i + 1, "next", i ? 2 * HOUR : 60_000)),
      localStorage: LOOKED,
      height: 900,
    }),
    many = () => titles(page).length,
    finish = waited(page);
  assert.equal(many(), 0);
  assert.equal(text(page.at("asked-group-next")), "Not started48");
  assert.ok(page.at("new-asked-group-next"), "one of those is new");
  page.click("asked-group-next");
  assert.equal(many(), 20);
  assert.equal(page.at("new-asked-group-next"), null);
  assert.equal(text(page.at("asked-group-next-more")), "Show 20 more");
  page.click("asked-group-next-more");
  assert.equal(text(page.at("asked-group-next-more")), "Show 8 more");
  page.click("asked-group-next-more");
  assert.deepEqual([many(), page.at("asked-group-next-more")], [48, null]);
  finish();
  page.click("asked-2");
  page.click("asked-group-next");
  assert.deepEqual([many(), page.at("asked-group-next-more")], [48, null], "they fade as they were");
  finish();
  assert.equal(many(), 0);
  assert.equal(page.it.list.open.size, 0, "and what was open in it is closed");
  page.click("asked-group-next");
  page.click("asked-group-next");
  page.click("asked-group-next");
  finish();
  assert.equal(many(), 20, "turned around on its way shut, it stays open");
  const [all] = askedIn(
    Array.from({ length: 21 }, (_, i) => want(i + 1, "next")),
    unread,
    {},
  );
  assert.equal(all.next, 21, "and never one left over");
});

test("a group's heading says there's something new in it only while you haven't read it, from before today too", async () => {
  const its = () => [1, 2, 3, 4, 5].map((n) => want(n, "live", 60_000)),
    page = await mod({ ...shared(CLEAR, work()), localStorage: LOOKED, asked: its(), height: 900 }),
    finish = waited(page),
    dot = () => Boolean(page.at("new-asked-group-today"));
  assert.ok(dot());
  page.click("asked-group-today");
  for (const n of [1, 2, 3, 4, 5]) for (let i = 0; i < 2; i++) page.click(`asked-${n}`);
  page.click("asked-group-today");
  finish();
  assert.ok(titles(page).length < 5 && !dot(), "all of them were read");

  const { askedIn } = await loadMod("tc-docs/home-asked.js"),
    old = want(9, "live", 72 * HOUR),
    news = { isNews: (ask) => ask === old, isNew: (ask) => ask === old };
  for (const earlier of [0, 2])
    assert.deepEqual(
      askedIn([...its(), old, want(8, "live", 80 * HOUR)], news, { today: 1, earlier }).map(({ id, news }) => [
        id,
        news,
      ]),
      [["today", true]],
    );
});

test("a group that got short closes, and a request that left the list isn't open any more", async () => {
  const list = [1, 2, 3, 4, 5, 6].map((n) => want(n, "next")),
    page = await mod({ ...shared(CLEAR, work()), asked: list, height: 900 });
  page.click("asked-group-next");
  list.push(want(11, "next"), want(12, "next"));
  page.draw();
  assert.equal(titles(page).length, 8, "opened to its end, it stays so as it grows");
  list.splice(6);
  page.draw();
  page.click("asked-3");
  assert.deepEqual([titles(page).length, page.it.list.open.size], [6, 1]);
  list.splice(1);
  page.it.held.drop();
  page.draw();
  assert.deepEqual([page.it.list.more.size, page.it.list.open.size], [0, 0]);
  list.push(...[7, 8, 9, 10].map((n) => want(n, "next")));
  page.draw();
  assert.deepEqual(titles(page), []);
});

test("what's from before today opens and folds with the rest of today's", async () => {
  const asks = [...[1, 2, 3, 4, 5].map((n) => want(n, "live", 0)), want(9, "live", 72 * HOUR)],
    page = await mod({ ...shared(CLEAR, work()), asked: asks, height: 900 }),
    finish = waited(page),
    inFold = () => Boolean(find(page.at("asked-group-today-fold"), "asked-9"));
  assert.equal(page.at("asked-9"), null);
  page.click("asked-group-today");
  finish();
  assert.ok(inFold());
  page.click("asked-group-today");
  assert.ok(inFold(), "still there as it fades");
  finish();
  assert.equal(page.at("asked-9"), null);
});

test("an unfolded request says a day again only when it's another one", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 11, 24, 15, 0) });
  const yesterday = Date.now() - 24 * HOUR,
    page = await mod({
      now: Date.now(),
      ...shared(CLEAR, work()),
      asked: [
        want(1, "live", HOUR, { asked: yesterday, went: yesterday + HOUR }),
        want(2, "live", HOUR, { asked: yesterday, went: Date.now() - HOUR }),
        want(3, "done", HOUR, { asked: yesterday, went: Date.now() - HOUR }),
      ],
      height: 2100,
    });
  for (const n of [1, 2, 3]) page.click(`asked-${n}`);
  assert.match(text(page.at("asked-1")), /Asked yesterday at 3:00pm, live since 4:00pm$/);
  // What the row has at its edge isn't said again.
  assert.match(text(page.at("asked-2")), /^Ask 22:00pmAsked yesterday at 3:00pm$/);
  assert.match(text(page.at("asked-3")), /^Ask 32:00pmAsked yesterday at 3:00pm$/);
});

test("every request has its fact at the right edge, the one that helps where it stands", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 11, 24, 15, 0) });
  const asks = [
    want(1, "needs-you", HOUR),
    want(2, "working", 2 * HOUR, { by: "nav-flicker" }),
    want(3, "next", HOUR, { asked: Date.now() - 5 * HOUR }),
    want(4, "next", HOUR, { asked: Date.now() - 24 * HOUR, went: Date.now() - 24 * HOUR }),
    want(5, "next", HOUR, { questions: ["41"] }),
    want(6, "live", 3 * HOUR),
  ];
  const at = async (width) => {
      const page = await mod({ now: Date.now(), ...shared(CLEAR, work()), asked: asks, width, height: 2100 });
      if (!page.at("asked-5")) page.click("asked-group-next");
      return page;
    },
    page = await at(1490),
    row = (n, on = page) => text(on.at(`asked-${n}`));
  assert.match(row(1), /2:00pm$/, "since when it waits for you");
  assert.match(row(2), /^Ask 2nav-flicker1:00pm$/, "who has it, and since when");
  assert.match(row(3), /^Ask 310:00am$/, "when you asked, not when it was put in line");
  assert.match(row(4), /^Ask 4Yesterday$/);
  assert.match(row(5), /^Ask 5After question 416:00am$/, "what it waits on first");
  assert.match(row(6), /^Ask 612:00pm$/);
  for (const n of [1, 2, 3, 4, 5, 6]) page.click(`asked-${n}`);
  assert.match(row(2), /1:00pmAsked today at 6:00am$/, "open, it keeps its fact and says only what isn't there");
  assert.match(row(3), /^Ask 310:00am(?!.*Asked)/);
  assert.match(row(4), /^Ask 4Yesterday.*Asked yesterday at 3:00pm/, "the exact time of an older one");
  const narrow = await at(420);
  assert.match(row(2, narrow), /^Ask 21:00pm$/, "with little room its name waits for a press");
  narrow.click("asked-2");
  assert.match(row(2, narrow), /with nav-flicker$/);
});

test("a request's fact gives way where it has no room, and is said whole once it's unfolded", async () => {
  const name = "sidebar-keeps-every-folded-section-where-it-was",
    asks = [
      want(1, "next", HOUR, { title: "Let the sidebar remember", questions: ["41", "42"] }),
      want(2, "working", HOUR, { by: name }),
    ];
  for (const width of [300, 360]) {
    const page = await mod({ ...shared(CLEAR, work()), asked: asks, width, height: 2100 });
    if (!page.at("asked-1")) page.click("asked-group-next");
    assert.match(text(page.at("asked-1")), /^Let the sidebar ?remember\d/, "its title keeps its words whole");
    page.click("asked-1");
    assert.match(text(page.at("asked-1")), /after questions 41 and 42/i);
  }
  const page = await mod({ ...shared(CLEAR, work()), asked: asks, height: 2100 });
  page.click("asked-2");
  assert.match(text(page.at("asked-2")), new RegExp(`with ${name}`), "its name is cut at the edge");
});

test("reading a new request leaves the name beside its time where it was", async () => {
  const page = await mod({
      ...shared(CLEAR, work()),
      asked: [want(1, "working", 1000, { by: "nav" })],
      localStorage: LOOKED,
      height: 2100,
    }),
    dot = () => page.at("new-asked-1");
  assert.equal(style(dot(), "size"), 8);
  page.click("asked-1");
  assert.equal(dot(), null, "it's been read");
  assert.equal(style(page.at("asked-1-read"), "w"), 8, "and its dot's place is kept");
});

test("a long answer shows its first sentences and the rest on a press", async () => {
  const long = Array.from({ length: 12 }, (_, i) => `Sentence ${i + 1} says what changed on the page and why.`).join(
      " ",
    ),
    page = await mod({
      ...shared(CLEAR, work()),
      asked: [
        want(1, "live", HOUR, { more: long }),
        want(2, "live", HOUR, { more: "word ".repeat(400).trim() }),
        want(3, "needs-you", HOUR, { more: long }),
      ],
      height: 2100,
    }),
    finish = waited(page),
    closed = () =>
      assert.match(
        text(page.at("asked-3")),
        /Sentence 2 says what changed on the page and why\.$/,
        "two lines while it's closed",
      );
  closed();
  page.click("asked-3");
  assert.equal(text(page.at("asked-3")).match(/Sentence 3 /g).length, 1, "open, each line is there once");
  page.click("asked-3-all");
  finish();
  page.click("asked-3");
  assert.match(text(page.at("asked-3-fold")), /^Sentence 3 .*Sentence 12 /, "the rest of it fades with the row");
  finish();
  closed();
  page.click("asked-1");
  assert.match(text(page.at("asked-1")), /Sentence 4 says what changed on the page and why\.Show all/);
  page.click("asked-1-all");
  assert.match(text(page.at("asked-1")), /Sentence 12 says what changed on the page and why\.Asked/);
  page.click("asked-1");
  assert.match(text(page.at("asked-1")), /Sentence 12 /, "it fades as it was");
  finish();
  page.click("asked-1");
  assert.match(text(page.at("asked-1")), /Show all/, "folded, it starts over");
  page.click("asked-2");
  assert.match(text(page.at("asked-2")), /word…Show all/, "one sentence with no end is cut too");
});

test("a request unfolds where it is, with all that came of it, when, and a button for each place it can take you", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 11, 24, 15, 0) });
  const nav = {
      address: "t7",
      name: "nav",
      state: "live",
      labels: {},
      program: { agent: true },
      status: { app: "claude-code" },
    },
    long = `${"It opens when it's pressed and folds when it's empty. ".repeat(3)}The end.`,
    asked = Date.now() - 9 * HOUR,
    page = await mod({
      now: Date.now(),
      ...shared(CLEAR, work()),
      terminals: [nav, { ...nav, address: "t9", name: "hq", labels: { "tc.agent": "hq" } }],
      localStorage: { "home.looked": JSON.stringify({ since: Date.now() - 3 * HOUR, at: Date.now() }) },
      asked: [
        want(1, "working", 2 * HOUR, { by: "nav", more: long, asked, went: Date.now() - 2 * HOUR }),
        want(2, "next", 2 * HOUR, { asked, went: asked }),
        want(3, "live", HOUR, {
          asked,
          went: Date.now() - HOUR,
          links: ["/docs/a.md", "/docs/a.png", "/docs/b.md#c", "https://github.com/a/b/commit/1234567890"],
        }),
        want(4, "working", HOUR, { by: "hq", asked, went: asked, links: ["/clips/a-film-of-it.mp4"] }),
        want(5, "working", HOUR, {
          by: "a-session-whose-name-is-long",
          links: ["/docs/long.md#one", "/docs/long.md#two"],
        }),
      ],
    }),
    row = (n) => text(page.at(`asked-${n}`));
  page.docs.docs = [
    { ...written("a", "# Menu colours\n\nWords.\n", 0), path: "/docs/a.md" },
    written("long", "# How the sidebar keeps its folded sections\n\nWords.\n", 0),
  ];
  assert.ok(page.at("new-asked-3"));
  assert.equal(page.at("asked-1-session"), null);
  const before = host.ran.length;
  for (const n of [1, 2, 3, 4, 5]) page.click(`asked-${n}`);
  assert.equal(host.ran.length, before, "a press takes you nowhere");
  assert.equal(page.at("new-asked-3"), null, "it's been read");
  assert.match(row(1), /^Ask 1nav1:00pmIt opens.*The end\.Asked today at 6:00amGo to session$/);
  assert.equal(row(2), "Ask 26:00amNot needed");
  assert.equal(
    row(3),
    "Ask 32:00pmAsked today at 6:00amMenu coloursdocs/bWhat changed",
    "each doc by its title, and the picture in sight",
  );
  assert.equal(row(4), "Ask 4HQ6:00ama-film-of-it.mp4", "and none to HQ, which has no more to say");
  assert.equal(page.at("asked-4-link-0").tip, "/clips/a-film-of-it.mp4\nOpens in its usual app");
  page.docs.width = 300;
  assert.match(row(1), /Show allAsked/);
  assert.match(
    row(5),
    /^Ask 52:00pmAsked today at 6:00amWith a-session-whose-name-is-longHow the sidebar keeps its folded sections 1How the sidebar keeps its folded sections 2$/,
    "two lines where one has no room",
  );
  page.docs.width = 1490;
  page.click("asked-1-session");
  assert.equal(windowOf(said().at(-1)), "t7");
  assert.match(row(1), /Go to session$/, "and its button leaves it open");
  page.click("asked-1");
  assert.ok(!page.it.list.open.has(1), "a second press folds it");
});

// What the log's command was asked for, each answered with `code`.
const saving = (answer = () => 0) => {
  const calls = [];
  return {
    calls,
    exec: async (_command, [, ...args]) => {
      if (args[0] !== "ask") return { code: 1, stdout: "", stderr: "" }; // The page looks for its docs on a busy computer.
      calls.push(args.slice(1).join(" "));
      return { code: answer(args), stdout: "", stderr: "disk is full" };
    },
  };
};

test("a request that needs you always has something to press: its words to copy, its link, its session, or HQ", async () => {
  const hq = { address: "t9", name: "hq", state: "live", labels: { "tc.agent": "hq" }, program: { agent: true } },
    copied = [],
    page = await mod({
      ...shared(CLEAR, work()),
      terminals: [hq],
      asked: [
        want(1, "needs-you", HOUR, { by: "hq", more: "On your clipboard" }),
        want(2, "needs-you", HOUR, { by: "hq", more: "Paste it", copy: "Plain words.\nNo filler." }),
        want(3, "needs-you", HOUR, { by: "hq", more: "Read it", links: ["https://a.test/b"] }),
      ],
      height: 2100,
    }),
    finish = waited(page);
  page.cx.write_to_clipboard = (words) => copied.push(words);
  for (const n of [1, 2, 3]) page.click(`asked-${n}`);
  assert.match(text(page.at("asked-1")), /Go to HQNot needed$/);
  page.click("asked-1-session");
  assert.equal(windowOf(said().at(-1)), "t9");
  assert.match(text(page.at("asked-2")), /CopyNot needed$/);
  page.click("asked-2-copy");
  assert.deepEqual(copied, ["Plain words.\nNo filler."]);
  assert.match(text(page.at("asked-2")), /CopiedNot needed$/);
  finish();
  assert.match(text(page.at("asked-2")), /CopyNot needed$/);
  assert.equal(page.at("asked-3-session"), null);
  assert.ok(page.at("asked-3-link-0"));
});

test("a request's first button starts where the words above it do, unless it has a fill", async () => {
  const pr = "https://github.com/a/b/pull/12",
    needs = (number, more) => want(number, "needs-you", HOUR, more),
    nav = {
      address: "t7",
      name: "nav",
      state: "live",
      labels: {},
      program: { agent: true },
      status: { app: "claude-code" },
    },
    page = await mod({
      ...shared(CLEAR, work()),
      terminals: [nav],
      height: 2100,
      asked: [
        needs(1, { by: "nav", links: [pr] }),
        needs(2, { links: [pr, "/docs/a.md"] }),
        needs(3, { links: ["/docs/a.md"] }),
        needs(4, { copy: "Words" }),
        want(5, "working", HOUR, { by: "nav", links: ["/docs/a.md"] }),
      ],
    }),
    isHung = (id) => page.at(id).calls.some(([name, by]) => name === "ml" && by[0] === -8);
  for (const n of [1, 2, 3, 4, 5]) page.click(`asked-${n}`);
  for (const id of ["asked-1-session", "asked-2-link-1", "asked-5-link-0"]) assert.ok(isHung(id), id);
  for (const id of ["asked-1-link-0", "asked-2-link-0", "asked-3-link-0", "asked-4-copy", "asked-5-session"])
    assert.ok(!isHung(id), id);
});

test("a request you don't need goes at once with an Undo, and is saved, in the order you pressed", async () => {
  const { calls, exec } = saving(),
    list = [want(1, "needs-you", HOUR, { more: "Pick one" }), want(2, "next"), want(3, "live")],
    page = await mod({ ...shared(CLEAR, work()), asked: list, exec, height: 2100 }),
    finish = waited(page);
  page.click("asked-1");
  page.click("asked-1-drop");
  assert.match(text(page.at("asked-1")), /^Ask 1.*Not needed.*Undo/);
  assert.ok(!page.at("asked-1").handlers.on_click, "it only has its Undo");
  assert.match(text(page.at("section-asked")), /Needs youAsk 1/, "and isn't counted");
  page.click("asked-1-undo");
  await page.settle();
  assert.deepEqual(calls, ["1 dropped --own", "1 back"]);
  finish();
  assert.match(text(page.at("asked-1")), /^Ask 1\d+:\d\d[ap]mPick one$/, "the first press's time is over and it stays");

  page.click("asked-1");
  page.click("asked-1-drop");
  await page.settle();
  finish();
  assert.equal(page.at("asked-1"), null);
  assert.doesNotMatch(text(page.at("section-asked")), /Needs you/, "the last of its group takes it along");
  list.shift();
  page.it.held.drop();
  assert.equal(page.at("asked-1"), null);
  assert.equal(page.it.list.settled.it.size, 0, "once the log has it there's nothing left to remember");
});

test("a double click on Not needed or Undo is one press, since the log refuses the second", async () => {
  let last = null;
  const { calls, exec } = saving(([, , as]) => {
      const code = as === last ? 1 : 0;
      last = as;
      return code;
    }),
    notes = [],
    page = await mod({
      ...shared(CLEAR, work()),
      asked: [want(1, "needs-you", HOUR, { more: "Pick one" })],
      exec,
      notify: (note) => notes.push(note),
      height: 2100,
    }),
    twice = async (id) => {
      const { on_click } = page.at(id).handlers; // Both are on the button as it was drawn.
      on_click({}, page.cx);
      on_click({}, page.cx);
      await page.settle();
    };
  page.click("asked-1");
  await twice("asked-1-drop");
  assert.match(text(page.at("asked-1")), /^Ask 1.*Not needed.*Undo/);
  await twice("asked-1-undo");
  assert.match(text(page.at("asked-1")), /^Ask 1\d+:\d\d[ap]mPick one/);
  assert.deepEqual([calls, notes], [["1 dropped --own", "1 back"], []]);
  await twice("asked-1-drop");
  assert.equal(calls.length, 3, "and it can be let go again");
});

test("one you let go that a session brings back shows again, and an Undo holds while the list is held as it was", async () => {
  const { exec } = saving(),
    first = want(1, "needs-you", HOUR, { more: "Pick one" }),
    list = [first, want(2, "next")],
    page = await mod({ ...shared(CLEAR, work()), asked: list, exec, height: 2100 }),
    later = (ms) => {
      const at = Date.now() + ms;
      Date.now = () => at;
    };
  page.click("asked-1");
  page.click("asked-1-drop");
  await page.settle();
  later(60_000); // Home was out of sight, and the log is as it was again.
  assert.match(text(page.at("asked-1")), /^Ask 1\d+:\d\d[ap]mPick one/);
  assert.equal(page.it.list.settled.it.size, 0);

  page.click("asked-1");
  page.click("asked-1-drop");
  await page.settle();
  list.shift();
  page.it.held.hold([...list], Date.now()); // The pointer came on after the log had it.
  page.click("asked-1-undo");
  await page.settle();
  for (const ms of [3000, 6000, 1000, 9000]) {
    later(ms);
    if (list.length === 1 && ms === 6000) list.unshift({ ...first });
    assert.ok(page.at("asked-1"), "with the list held as it was without it");
  }
});

test("an Undo of what was never saved says nothing", async () => {
  const { calls, exec } = saving(() => 1),
    notes = [],
    page = await mod({
      ...shared(CLEAR, work()),
      asked: [want(1, "needs-you", HOUR, { more: "Pick one" })],
      exec,
      notify: (note) => notes.push(note),
      height: 2100,
    });
  page.click("asked-1");
  page.click("asked-1-drop");
  page.click("asked-1-undo");
  await page.settle();
  assert.deepEqual([calls, notes], [["1 dropped --own"], []]);
  assert.match(text(page.at("asked-1")), /^Ask 1\d+:\d\d[ap]mPick one/);
});

test("what you marked as done yourself isn't news to you", async () => {
  const done = (more) => ({
      ...shared(CLEAR, work()),
      localStorage: LOOKED,
      height: 2100,
      asked: [want(1, "done", 1000, more)],
    }),
    dot = async (more) => {
      const page = await mod(done(more));
      return page.it.looked.isNews(page.it.log.asks[0]);
    };
  assert.equal(await dot({}), true);
  assert.equal(await dot({ before: { stands: "needs-you" } }), false);
});

test("a right-click offers the same on what nobody is on yet, and Mark as done", async () => {
  const { calls, exec } = saving(),
    page = await mod({
      ...shared(CLEAR, work()),
      asked: [want(1, "needs-you", HOUR, { more: "Pick one" }), want(2, "working"), want(3, "live")],
      exec,
      height: 2100,
    }),
    e = { position: { x: 10, y: 10 } };
  for (const n of [2, 3]) assert.ok(!page.at(`asked-${n}`).handlers["on_mouse_down right"]);
  let rows;
  page.docs.rowMenu.ask = (its) => (rows = its);
  page.at("asked-1").handlers["on_mouse_down right"](e, page.cx);
  assert.deepEqual(
    rows.map(({ label }) => label),
    ["Not needed", "Mark as done"],
  );
  rows[1].action(page.cx);
  await page.settle();
  assert.deepEqual(calls, ["1 done --own"]);
  assert.match(text(page.at("asked-1")), /Marked as done.*Undo/);
});

test("one that couldn't be saved comes back and says so", async () => {
  const { exec } = saving(() => 1),
    notes = [],
    page = await mod({
      ...shared(CLEAR, work()),
      asked: [want(1, "needs-you", HOUR, { more: "Pick one" })],
      exec,
      notify: (note) => notes.push(note),
      height: 2100,
    }),
    finish = waited(page);
  page.click("asked-1");
  page.click("asked-1-drop");
  await page.settle();
  finish();
  assert.match(text(page.at("asked-1")), /^Ask 1\d+:\d\d[ap]mPick one$/);
  assert.deepEqual(
    notes.map(({ title, body }) => [title, body]),
    [["Couldn't take that off your requests", "Ask 1 is still there. Try again."]],
  );
});

test("an unfolded request shows its picture as it is by then, which a press opens big, and a button for one it can't draw", async () => {
  const dir = tempFolder("asked-").replaceAll("\\", "/"),
    png = Buffer.alloc(33);
  png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  png.writeUInt32BE(2240, 16);
  png.writeUInt32BE(1120, 20);
  writeFileSync(`${dir}/there.png`, png);
  writeFileSync(`${dir}/chart.svg`, '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200"></svg>');
  const page = await mod({
      ...shared(CLEAR, work()),
      home: dir,
      appHome: `${dir}/app`,
      asked: [
        want(1, "live", HOUR, { more: "It's in", links: [`${dir}/there.png`] }),
        want(2, "live", HOUR, { links: [`${dir}/gone.png`] }),
        want(3, "live", HOUR, { links: [`${dir}/chart.svg`] }),
      ],
      height: 2100,
    }),
    finish = waited(page),
    // Which of the three show a picture, once each shows that or its button.
    pictures = async () => {
      const shows = (part) => [1, 2, 3].filter((n) => page.at(`asked-${n}-${part}`));
      for (const until = performance.now() + 9000; performance.now() < until; await page.settle()) {
        page.draw();
        if (shows("picture").length + shows("link-0").length === 3) break;
      }
      assert.equal(shows("picture").length + shows("link-0").length, 3, "one or the other");
      return shows("picture");
    },
    press = () => [1, 2, 3].forEach((n) => page.click(`asked-${n}`));
  page.it.onPage = (press) => press(page.cx);
  press();
  assert.ok(!page.at("asked-1-link-0") && !page.at("asked-2-link-0"), "while it's read, nothing says it's gone");
  assert.deepEqual(await pictures(), [1]);
  page.click("asked-1-picture");
  assert.ok(JSON.stringify(host.ran.at(-1)).includes(`"file":"${dir}/there.png"`));

  finish();
  press();
  assert.ok(page.at("asked-1-picture") && page.at("asked-2-link-0"), "it folds as it was");
  finish();
  rmSync(`${dir}/there.png`);
  writeFileSync(`${dir}/gone.png`, png);
  press();
  assert.deepEqual(await pictures(), [2]);
});

test("each Home that waits for a request's picture hears when it's read", async () => {
  const { pictureOf } = await loadMod("tc-docs/asked-pictures.js"),
    told = [],
    home = (name) => ({
      notify: () => told.push(name),
      spawn: (work) => (home.read = work({ sleep: async () => {} })),
    });
  host.reset({ appHome: tempFolder("asked-") });
  for (const name of ["one", "two"]) assert.equal(pictureOf("/nowhere/gone.png", home(name)), undefined);
  await home.read;
  assert.deepEqual([told, pictureOf("/nowhere/gone.png", home("three"))], [["one", "two"], null]);
});

const projects = (active, only = null, more = {}) => ({
  "tc.projects": {
    active,
    of: { export: "billing", nav: "shop", tax: "billing" },
    names: {},
    spaces: { billing: "s2" },
    ...more,
  },
  "tc.projects.only": only,
});
const inTwo = (only) =>
  shared(
    asks([
      { ...question("1"), from: "export", project: "billing" },
      { ...question("2"), from: "nav", project: "shop" },
      { ...question("3"), project: null },
    ]),
    work([agent("export", "working"), agent("tax", "idle"), agent("nav", "blocked")]),
    projects(["shop", "billing"], only),
  );

test("with two projects on the go a card, an agent and a row that shipped each say theirs, and with one nothing does", async () => {
  const entries = [ship("dark", Date.now(), "feat(theme): go dark", { repo: "billing" })],
    page = await mod({ entries, ...inTwo() });
  assert.match(text(page.at("needs-question 1-card")), /export.*in billing/);
  assert.match(text(page.at("face-export")), /^in billing/, "its name is the title here");
  assert.match(text(page.at("shipped-dark")), /in billing/);
  const alone = await mod({
    entries,
    ...shared(
      asks([{ ...question("1"), from: "export", project: "billing" }]),
      work([agent("export", "working")]),
      projects(["billing"]),
    ),
  });
  assert.doesNotMatch(text(alone.draw()), /in billing/);
});

test("with one project shown, Home has its cards, agents and rows, still counts everything that needs you, and a press brings the rest back", async () => {
  const page = await mod({
    entries: [ship("a", Date.now(), null, { repo: "shop" }), ship("b", Date.now(), null, { repo: "billing" })],
    ...inTwo("shop"),
  });
  assert.equal(cardsOf(page), "23", "one of no known project is never hidden");
  assert.match(
    text(page.draw()),
    /2questions need you/,
    "its number is of what's under it, and the line below has the rest",
  );
  assert.equal(page.at("face-export"), null);
  assert.equal(page.at("shipped-b"), null);
  assert.equal(text(page.at("needs-elsewhere")), "1 more in billing");
  page.click("needs-elsewhere");
  assert.equal(host.state.shared["tc.projects.only"], null);
  const quiet = await mod(
    shared(
      asks([{ ...question("1"), from: "export", project: "billing" }]),
      work([]),
      projects(["shop", "billing"], "shop"),
    ),
  );
  assert.match(text(quiet.draw()), /Nothing in shop needs you/);
  assert.equal(text(quiet.at("needs-elsewhere")), "1 in billing");
  const wants = await mod(
    shared(
      { ...CLEAR, quiet: null, requests: [{ project: "billing" }, { project: "shop" }, { project: null }] },
      work([]),
      projects(["shop", "billing"], "shop"),
    ),
  );
  assert.match(text(wants.draw()), /2requests need you/, "and so are your requests, where only those are listed");
  assert.equal(text(wants.at("needs-elsewhere")), "1 more in billing");
});

test("with one project shown, what has none waits behind one line, but an ask or an agent that needs you says so", async () => {
  const pull = (id, repo) => ({
    ...PR,
    id,
    name: `Pull ${id}`,
    url: repo && `https://github.com/me/${repo}/pull/1`,
    address: null,
    by: [],
  });
  const on = work(
    [agent("lost", "blocked"), agent("free", "working"), agent("nav", "working")],
    [pull("w1", "shop"), pull("w2", "billing"), pull("w3", null)],
  );
  const page = await mod({
    entries: [ship("a", Date.now(), null, { repo: "shop" }), ship("b", Date.now(), null, { repo: null, by: null })],
    asked: [want(1, "needs-you", HOUR, { by: "hq" }), want(2, "next", HOUR), want(3, "working", HOUR, { by: "nav" })],
    shared: {
      ...shared(CLEAR, on).shared,
      ...projects(["shop", "billing"], "shop", { names: { nav: "shop" } }),
    },
  });
  const there = () =>
    ["asked-1", "asked-2", "asked-3", "face-lost", "face-free", "face-nav", "shipped-a", "shipped-b"].filter((id) =>
      page.at(id),
    );
  assert.deepEqual(there(), ["asked-1", "asked-3", "face-lost", "face-nav", "shipped-a"]);
  assert.match(text(page.at("asked-1")), /no project/);
  assert.match(text(page.at("face-lost")), /no project/);
  assert.match(text(page.draw()), /Pull w1/);
  assert.doesNotMatch(text(page.draw()), /Pull w[23]/);
  assert.equal(text(page.at("page-unplaced")), "Show what has no project");
  page.click("page-unplaced");
  assert.deepEqual(there(), [
    "asked-1",
    "asked-2",
    "asked-3",
    "face-lost",
    "face-free",
    "face-nav",
    "shipped-a",
    "shipped-b",
  ]);
  assert.match(text(page.draw()), /Pull w3/);
  assert.doesNotMatch(text(page.draw()), /Pull w2/);
  assert.equal(text(page.at("page-unplaced")), "Hide what has no project");
  host.state.shared["tc.projects.only"] = null;
  assert.equal(page.at("page-unplaced"), null);
});

test("what has no project still shows after an update, as the sidebar counts it", async () => {
  const its = {
    entries: [ship("b", Date.now(), null, { repo: null, by: null })],
    shared: { ...shared(CLEAR, work([])).shared, ...projects(["shop", "billing"], "shop", { names: {} }) },
  };
  tellOf(LOOSE, null);
  (await mod(its)).click("page-unplaced");
  const next = await mod(its);
  assert.equal(text(next.at("page-unplaced")), "Hide what has no project");
  next.click("page-unplaced");
  assert.equal(text((await mod(its)).at("page-unplaced")), "Show what has no project");
});

test("what has no project goes again at the press, under the pointer too, and a doc that needs you isn't part of it", async () => {
  const its = {
      ...shared(CLEAR, work([agent("nav", "working")])).shared,
      ...projects(["shop", "billing"], "shop", { names: { nav: "shop" } }),
    },
    note = (n) => written(n, `# Note ${n}\n\nText.\n`, Date.now() - n * 1000),
    page = await mod({ shared: its });
  page.docs.docs = [note(1), note(2), note(3)];
  page.docs.origins = new Map([[note(1).path.replaceAll("\\", "/").toLowerCase(), "shop"]]);
  const many = () =>
    new Set(findAll(page.draw(), (n) => /^read-[^ ]*\.md$/.test(n.elementId ?? "")).map((n) => n.elementId)).size;
  assert.equal(many(), 1);
  pointer(page)(true);
  page.click("page-unplaced");
  assert.equal(many(), 3);
  page.click("page-unplaced");
  assert.equal(many(), 1);
  page.docs.docs = [asking(1, 2)];
  assert.equal(page.at("page-unplaced"), null);
});

test("Home goes by the agents it shows, so a few busy ones each say theirs beside many idle ones", async () => {
  const of = { nav: "shop", export: "billing" },
    idle = ["a", "b", "c", "d", "e"].map((name) => ((of[name] = "shop"), agent(name, "idle", { steps: null })));
  const page = await mod(
    shared(
      CLEAR,
      work([agent("nav", "working"), agent("export", "working"), ...idle]),
      projects(["shop", "billing"], null, { of }),
    ),
  );
  assert.match(text(page.at("face-nav")), /in shop/);
  assert.match(text(page.at("face-export")), /in billing/);
});

test("Home's agents leave out the project most of them share", async () => {
  const names = ["a", "b", "c", "d", "export"],
    page = await mod({
      page: "agents",
      ...shared(
        CLEAR,
        work(names.map((name) => agent(name, "working"))),
        projects(["shop", "billing"], null, { of: { a: "shop", b: "shop", c: "shop", d: "shop", export: "billing" } }),
      ),
    });
  assert.match(text(page.draw()), /in billing/);
  assert.doesNotMatch(text(page.draw()), /in shop/);
});

test("with one project shown, Commits has only its own, and a shipped row under its project's name doesn't say it twice", async () => {
  const days = { [dayOf(Date.now())]: { shop: 2, billing: 5 } },
    page = async (only) => {
      const its = await withCommits(days, {
        shared: { ...shared(CLEAR, work()).shared, ...projects(["shop", "billing"], only) },
      });
      return text(its.at("section-commits"));
    };
  assert.match(await page(null), /7 in 7 days/);
  assert.match(await page("shop"), /2 in 7 days/);
  const row = async (title) =>
    text((await mod({ entries: [ship("a", Date.now(), title, { repo: "billing" })], ...inTwo() })).at("shipped-a"));
  assert.match(await row("feat(billing): retry"), /^Billing/);
  assert.doesNotMatch(await row("feat(billing): retry"), /in billing/);
});

test("Repos is the projects while there are two, with what needs you and what's working in each, and a press goes to its space", async () => {
  const page = await mod({ ...inTwo("shop") });
  assert.match(text(page.at("section-repos")), /^ProjectsNeeds youWorkingLast push/);
  assert.equal(text(page.at("project-billing")), "billing11", "one hidden by the switch counts here too");
  assert.equal(text(page.at("project-shop")), "shop1");
  page.click("project-billing");
  assert.deepEqual(said().at(-1), ["space.select", { id: "s2" }]);
  assert.equal(page.at("project-shop").handlers.on_click, undefined, "one with no space and no push opens nothing");
});

test("a request says the project its session is in", async () => {
  const its = {
      ...shared(CLEAR, work()).shared,
      ...projects(["shop", "billing"], null, { names: { export: "billing" } }),
    },
    page = await mod({ shared: its, asked: [want(1, "working", 2 * HOUR, { by: "export" })] });
  assert.match(text(page.at("asked-1")), /^Ask 1export in billing\d/);
});

test("with a project shown that has no agents, Home says it's only there that none run", async () => {
  const on = work([agent("export", "working")]),
    its = { ...shared(CLEAR, on).shared, ...projects(["shop", "billing"], "shop") };
  assert.match(text((await mod({ shared: its })).draw()), /No agents running in shop/);
});

// The page with its sections each in a view of its own, as in Herdr, which makes them a moment after the first draw. `settle` lets
// that moment pass, and `later` one as long as `ms`.
async function apart(state) {
  const page = await mod(state),
    due = [];
  page.cx.timer.after = (ms, then) => due.push([Date.now() + ms, then]);
  const run = () => {
    const now = Date.now();
    for (const one of due.splice(0)) {
      if (one[0] <= now) one[1](page.cx);
      else due.push(one);
    }
  };
  const settle = async () => {
    for (let i = 0; i < 3; i++) {
      page.draw();
      run();
      await page.settle();
    }
  };
  await settle();
  return { ...page, settle, views: page.it.views.views };
}
const askOf = (id) => ({ id: `question ${id}`, kind: "question", title: `Which ${id}?`, number: id, onBoard: true });

test("a press in a section with a view of its own reaches the page", async () => {
  const many = ["1", "2", "3", "4", "5", "6", "7", "8"].map(askOf),
    page = await apart(shared(asks(many), work([agent("a", "working")])));
  assert.deepEqual(
    ["needs", "agents"].map((id) => page.views.has(id)),
    [true, true],
  );
  assert.ok(cardsOf(page).length < many.length);
  page.click("needs-more");
  await page.settle();
  assert.equal(cardsOf(page).length, many.length);
  page.click("agents-more");
  await page.settle();
  assert.equal(page.docs.active, "agents");
});

test("a link of a request opens or copies from its own view", async () => {
  const at = Date.now() - 1000,
    row = (number, link) => ({
      id: `ask ${number}`,
      number,
      title: "Ask",
      more: "",
      stands: "done",
      links: [link],
      at,
      went: at,
      asked: at,
    }),
    page = await apart({
      ...shared(CLEAR, work()),
      asked: [row(1, "https://example.com/pr/1"), row(2, "mailto:sam@example.com")],
    }),
    copied = [];
  page.cx.write_to_clipboard = (text) => copied.push(text);
  page.cx.read_from_clipboard = () => copied.at(-1);
  assert.ok(page.views.has("asked"));
  for (const n of [1, 2]) {
    page.click(`asked-${n}`);
    await page.settle();
    page.click(`asked-${n}-link-0`);
  }
  await page.settle();
  assert.deepEqual(page.opened, ["https://example.com/pr/1"]);
  assert.equal(copied.length, 1);
});

test("back on Home, what was dealt with meanwhile isn't there in the first draw either, from another page or another tab", async () => {
  const three = ["1", "2", "3"].map(askOf),
    page = await apart(shared(asks(three), work())),
    deal = (left, ...went) => {
      host.state.shared[NEEDS] = { at: Date.now(), ...asks(left, { went: went.map((id) => `question ${id}`) }) };
    };
  assert.equal(cardsOf(page), "123");
  page.show(null);
  await page.settle();
  deal(three.slice(1), "1");
  page.show("home");
  assert.equal(cardsOf(page), "23", "from another page");
  await page.settle();
  assert.equal(cardsOf(page), "23");
  const here = host.state.focused;
  host.state.focused = { tab: "t2", pane: "p9" };
  page.soon();
  deal(three.slice(2), "1", "2");
  page.soon();
  host.state.focused = here;
  assert.equal(cardsOf(page), "3", "from another tab");
  deal([], "1", "2", "3");
  assert.equal(cardsOf(page), "3", "and one that goes in front of you shows its check");
});

// Home with something in every section, whose views keep what they drew as Herdr's do. `pageDraws` counts the draws asked of the page.
async function everySection(more = {}) {
  const at = Date.now(),
    long = "of the many words it takes to fill a line ".repeat(4),
    answers = [{ key: "k", title: "Which card?", pick: "a", says: "One ring" }],
    review = {
      id: "review-1",
      name: "Tax",
      number: 8,
      asked: at,
      state: "open",
      url: "https://x/pull/8",
      repo: "shop",
    },
    ours = { ...PR, url: "https://github.com/me/shop/pull/3" },
    its = shared(asks([askOf("1")]), {
      ...work([agent("nav", "working"), agent("free", "working")], [ours]),
      reviews: [review],
    });
  const entry = (id, kind, more = {}) => ({
    id,
    kind,
    repo: "shop",
    at: at - 1000,
    title: id,
    by: "nav",
    links: [],
    ...more,
  });
  const page = await mod({
    ...more,
    shared: { ...its.shared, ...projects(["shop", "billing"], "shop", { names: { nav: "shop" } }) },
    entries: [
      entry("push", "shipped"),
      entry("broke", "wrong", { title: `It broke ${long}` }),
      entry("pick", "decided", { answers }),
      entry("lost", "shipped", { repo: null, by: null }),
    ],
    asked: [want(1, "working", HOUR, { by: "nav" })],
    execs: { "commits.mjs": { days: { [dayOf(at)]: { shop: 3 } } } },
    terminals: [
      { address: "k1", state: "live", cwd: "/code", labels: { limits: `7d:12:${Math.floor(at / 1000) + 9000}` } },
    ],
  });
  const docs = [1, 2, 3].map((n) => written(n, `# Shop ${n}\n\nA line ${long}.\n`, at - n * 1000));
  page.docs.docs = docs;
  page.docs.origins = new Map(docs.map(({ path }) => [path.replaceAll("\\", "/").toLowerCase(), "shop"]));
  page.tick();
  await page.settle();
  const due = [];
  let pageDraws = 0;
  page.cx.timer.after = (ms, then) => void (ms || due.push(then));
  page.cx.notify = (one) => void (one || pageDraws++);
  const moment = () => {
    for (const then of due.splice(0)) then(page.cx);
  };
  const stale = keepRows(page.cx, page.it.views, () => {
    page.draw();
    moment();
  });
  assert.deepEqual(stale(), []);
  return { ...page, stale, moment, pageDraws: () => pageDraws, views: page.it.views.views };
}
const PARTS = [
  "needs",
  "asked",
  "agents",
  "reviews",
  "loose",
  "shipped",
  "today",
  "wrong",
  "docs",
  "decided",
  "usage",
  "repos",
  "commits",
];

// The pointer on everything in a view that hears it, tooltips too, and how many that is.
const BOX = { x: 0, y: 0, width: 9, height: 9 };
function pointAt(page, id, off = false) {
  const cx = page.stale.cxOf(id),
    all = findAll(page.views.get(id).entity, () => true).flatMap((el) => [el, el.tipLayer]),
    hear = all.filter((el) => el?.handlers?.on_hover);
  for (const { handlers } of hear) {
    handlers.on_hover(true, cx);
    handlers.on_mouse_move?.({ position: { x: 1, y: 1 }, bounds: BOX }, cx);
    if (off) handlers.on_hover(false, cx);
  }
  return hear.length;
}
// What hears the pointer in the page's own drawing, by id: all but what's in a view.
function ownHovers(page) {
  const ids = new Set(),
    walk = (node) => {
      if (!node || typeof node !== "object" || "released" in node) return;
      for (const el of [node, node.tipLayer]) if (el?.handlers?.on_hover) ids.add(el.elementId);
      for (const child of node[RAW]?.children ?? []) walk(child);
    };
  walk(page.draw());
  return [...ids].sort();
}

test("the pointer over anything on Home draws the section it's in and never the page", async () => {
  const page = await everySection();
  assert.deepEqual(
    PARTS.filter((id) => !page.views.has(id)),
    [],
  );
  // What the page itself draws hears the pointer only to know that it's there.
  assert.deepEqual(ownHovers(page), ["page-home", "page-rows"]);
  const from = page.pageDraws();
  let hovers = 0;
  for (const id of page.views.keys()) hovers += pointAt(page, id, true);
  assert.ok(hovers > 40, `${hovers} things light up or say more`);
  assert.equal(page.pageDraws(), from);
});

test("the first draw back on Home has what's true by then in every section, and so do those after it", async () => {
  for (const away of ["another page", "another tab"]) {
    const page = await everySection(),
      here = host.state.focused,
      needs = () => text(page.views.get("needs").entity);
    assert.match(needs(), /Which 1/);
    if (away === "another page") page.docs.showPage("activity", page.cx);
    else host.state.focused = { tab: "t2", pane: "p9" };
    page.soon();
    need([askOf("7")], { went: ["question 1"] });
    host.state.shared[WORK] = { ...host.state.shared[WORK], loose: [] };
    page.soon();
    if (away === "another page") page.docs.showPage("home", page.cx);
    else host.state.focused = here;
    // As on a busy computer, where the parts after the first few wait for the next draw.
    page.docs.render(page.cx);
    assert.match(needs(), /Which 7/, away);
    assert.doesNotMatch(needs(), /Which 1/, away);
    page.moment();
    assert.deepEqual(page.stale(), [], away);
    assert.match(needs(), /Which 7/, away);
    need([askOf("8")]);
    assert.deepEqual(page.stale(), [], away);
    assert.match(needs(), /Which 8/, "and it goes on");
  }
});

test("what needs you is there also after a reload of the page alone, however long ago the sidebar said it", async () => {
  const page = await mod(shared({ ...asks([askOf("1")]), at: Date.now() - 50_000 }, work()));
  assert.equal(cardsOf(page), "1");
  assert.equal(page.it.knowsNeeds(), true);
});

test("back on Home on a busy computer, an agent you answered meanwhile isn't asking in any draw", async () => {
  const page = await everySection(),
    stands = (state, says) => {
      const was = host.state.shared[WORK];
      host.state.shared[WORK] = { ...was, agents: [agent("nav", state, { says }), agent("free", "working")] };
    },
    agents = () => text(page.views.get("agents").entity);
  stands("blocked", "Shall I push it?");
  assert.deepEqual(page.stale(), []);
  assert.match(agents(), /Shall I push it/);
  page.docs.showPage("activity", page.cx);
  stands("working", "Pushing now");
  page.docs.showPage("home", page.cx);
  Object.defineProperty(page.docs.motion, "spent", { get: () => 25, configurable: true });
  for (let i = 0; i < 5; i++) {
    page.docs.render(page.cx);
    assert.doesNotMatch(agents(), /Shall I push it/, `draw ${i + 1}`);
    page.moment();
  }
});

test("as Herdr starts, what needs you waits in its room with no bars, and a hidden sidebar's last word is drawn once it had its moment", async () => {
  const its = () => ({ ...shared({ ...asks([askOf("1")]), at: Date.now() - 20_000 }, work()), justBegan: true }),
    page = await mod(its());
  page.draw();
  const waits = [];
  page.it.skeleton.start(
    { notify() {}, timer: { after: (ms, fn) => ms <= 400 && waits.push(fn) } },
    () => true,
    () => true,
    () => Boolean(host.state.shared[NEEDS]),
  );
  waits.forEach((fn) => fn(page.cx));
  assert.equal(page.at("needs-loading"), null);
  const hidden = await mod({
    ...its(),
    layout: { id: "root", children: [{ id: "sidebar", hidden: true, size: { px: 430 } }] },
  });
  assert.equal(cardsOf(hidden), "");
  const asked = (ms) =>
    later(ms, () => {
      const from = hidden.drew();
      hidden.soon();
      return hidden.drew() - from;
    });
  assert.equal(asked(2000), 0);
  assert.ok(asked(3100) > 0, "it's asked to draw");
  assert.equal(
    later(3100, () => cardsOf(hidden)),
    "1",
  );
});

test("the pointer over the Agents page's cards, steps or table draws those and never the page", async () => {
  for (const shown of ["cards", "steps", "table"]) {
    const page = await everySection();
    page.it.pick(shown);
    page.show("agents");
    assert.deepEqual(page.stale(), []);
    const from = page.pageDraws();
    const hears = pointAt(page, shown, true);
    assert.ok(hears > 0, `${shown} hear the pointer`);
    assert.equal(page.pageDraws(), from);
    assert.deepEqual(
      ownHovers(page).filter((id) => /nav|free/.test(id)),
      [],
      "no agent is in the page's own drawing",
    );
  }
});

test("a section drawn again on its own says the same, and one whose facts changed is drawn with the page", async () => {
  const page = await everySection(),
    says = () => PARTS.map((id) => text(page.views.get(id).entity)),
    were = says();
  for (const id of PARTS) page.stale.cxOf(id).notify();
  assert.deepEqual(says(), were, "the lines there are to spare are shared out once");
  page.docs.docs = page.docs.docs.slice(1);
  host.state.shared[WORK] = {
    ...host.state.shared[WORK],
    loose: [{ ...host.state.shared[WORK].loose[0], name: "Renamed" }],
  };
  assert.deepEqual(page.stale(), []);
  assert.match(text(page.at("section-loose")), /Renamed/);
  assert.equal(findAll(page.at("section-docs"), (el) => /^read-[^ ]*\.md$/.test(el.elementId ?? "")).length, 2);
});

test("what a click on Home says goes from the row clicked before, in another section too", async () => {
  const page = await everySection(),
    press = async (id, part) => {
      find(page.views.get(part).entity, id).handlers.on_click({}, page.stale.cxOf(part));
      await page.settle();
      assert.deepEqual(page.stale(), []);
    };
  await press("loose-pr", "loose");
  assert.match(text(page.at("section-loose")), /Opening…/);
  await press("review-1", "reviews");
  assert.match(text(page.at("section-reviews")), /Opening…/);
  assert.doesNotMatch(text(page.at("section-loose")), /Opening…/);
  assert.deepEqual(page.opened, ["https://github.com/me/shop/pull/3", "https://x/pull/8"]);
});

test("a narrow page with one section for the side has it in a view too, as wide as the rest", async () => {
  const page = await apart({ ...shared(CLEAR, work()), width: 760 });
  page.docs.docs = [1, 2].map((n) => written(n, `# Note ${n}\n\nText.\n`));
  await page.settle();
  assert.ok(page.at("read-~/docs/1.md"));
  assert.ok(page.views.has("docs-wide"));
  assert.deepEqual(ownHovers(page), ["page-home", "page-rows"]);
});

test("the lines the side column has to spare settle as a section comes and goes, at any height", async () => {
  const page = await everySection(),
    { docs } = page.docs,
    count = (el, accept) => findAll(el, accept).length;
  // One frame after another as Herdr has them: the page, with its views as they last were, then what it measures, then the views.
  let tall = 0;
  const settles = () => {
    for (let frames = 1; frames < 40; frames++) {
      const asked = page.pageDraws(),
        column = findAll(page.draw(), (el) => el.handlers?.on_size_change && find(el, "section-usage")).at(-1),
        now =
          100 * count(column, (el) => /^section-/.test(el.elementId ?? "")) +
          20 * count(column, (el) => style(el, "line_height") === "20px");
      if (now !== tall) column.handlers.on_size_change({ height: now }, page.cx);
      tall = now;
      page.moment();
      if (page.pageDraws() === asked) return frames;
    }
    return Infinity;
  };
  let spread = 0;
  for (let height = 700; height <= 1700; height += 20) {
    page.docs.height = height;
    for (const some of [docs, [], docs]) {
      page.docs.docs = some;
      const frames = settles();
      assert.ok(frames <= 4, `${frames} frames at ${height} with ${some.length} docs`);
    }
    spread = Math.max(spread, page.it.linesShown());
  }
  assert.ok(spread > 2, "there were lines to share out");
});

test("nothing is lit or named on a page you come back to by a key", async () => {
  const page = await everySection();
  for (const [name, other] of [
    ["home", "agents"],
    ["agents", "home"],
  ])
    for (const away of [null, other]) {
      page.show(name);
      assert.deepEqual(page.stale(), []);
      const its = [...page.it.views.draws.keys()].map((id) => [id, page.views.get(id).motion]);
      for (const [id, { tips }] of its) {
        pointAt(page, id);
        if (tips?.over.size) tips.now([...tips.over.keys()][0], BOX, page.cx);
      }
      assert.ok(its.some(([, { over }]) => over.size) && (name === "agents" || its.some(([, { tips }]) => tips?.on)));
      page.show(away);
      page.show(name);
      assert.deepEqual(page.stale(), []);
      for (const [id, { over, tips }] of its)
        assert.deepEqual([over.size, tips?.over.size ?? 0, tips?.on ?? null], [0, 0, null], `${id} by ${away}`);
    }
});

test("a section that empties under the pointer comes back unlit, with no tooltip", async () => {
  const page = await everySection(),
    { docs } = page.docs,
    { motion } = page.views.get("docs");
  pointAt(page, "docs");
  motion.tips.now([...motion.tips.over.keys()][0], BOX, page.cx);
  assert.ok(motion.over.size && motion.tips.on);
  for (const some of [[], docs]) {
    page.docs.docs = some;
    assert.deepEqual(page.stale(), []);
    assert.equal(page.it.views.draws.has("docs"), some.length > 0);
    assert.deepEqual([motion.over.size, motion.tips.over.size, motion.tips.on ?? null], [0, 0, null]);
  }
  assert.equal(page.views.get("docs").motion, motion);
});

// Herdr stops a draw at about 50ms, and shows an error over the page until one makes it. Here each look at the clock and at a doc takes a
// while, so the page's draws are several times that long in all, as they are on a full processor.
// The narrower page has its docs in one of two halves, with nothing for the other.
for (const [width, more] of [
  [1490, true],
  [800, false],
])
  test(`on a computer many times too slow, Home still draws whole with 400 docs at ${width}, and no draw of it is stopped`, async () => {
    const page = await mod({
        width,
        ...shared(
          more ? asks([doc(1), doc(2)]) : CLEAR,
          work(["ada", "bob", "cy"].map((name) => agent(name, "working"))),
          {
            "tc.docs": { since: 0, seen: {}, done: {}, opened: {} },
          },
        ),
        entries: [
          more && {
            id: "s",
            at: Date.now(),
            kind: "shipped",
            title: "The list is live",
            more: "",
            by: "hq",
            repo: "",
            links: [],
          },
        ].filter(Boolean),
      }),
      { docs, cx } = page,
      waits = [],
      stopped = [],
      [clock, still] = [Date.now, Date.now()];
    let now = still,
      until = Infinity;
    const takes = (ms) => {
      now += ms;
      if (now > until) throw new Error("interrupted");
      return now;
    };
    docs.docs = Array.from({ length: 400 }, (_, n) => {
      const verdict = { kind: "good", label: "Good", text: "it works" };
      return Object.defineProperty(
        {
          key: `~/docs/d${n}/plan.md`,
          path: `/fake/home/docs/d${n}/plan.md`,
          title: `Doc ${n}`,
          task: `d${n}`,
          hash: `h${n}`,
          at: still - n * 60_000,
          blocks: [],
          body: "",
          words: 400,
          minutes: 2,
        },
        "verdict",
        { get: () => (takes(0.002), verdict) },
      );
    });
    Object.defineProperty(page.it.log, "ready", { get: () => true, set() {} });
    page.tick();
    await page.settle();
    cx.timer.after = (_ms, then) => waits.push(then);
    const timed = (name, draw) => {
      until = now + 50;
      try {
        return draw();
      } catch (error) {
        if (error.message !== "interrupted") throw error;
        stopped.push(name);
        return null;
      } finally {
        until = Infinity;
      }
    };
    // Only what's on the page is drawn, as Herdr does.
    const parts = (node) =>
      !node || typeof node !== "object" ? [] : "released" in node ? [node] : (node[RAW]?.children ?? []).flatMap(parts);
    Date.now = () => takes(0.3);
    host.slow = true;
    try {
      let whole = null,
        asked = true,
        drawn = 0;
      cx.notify = (one) => (asked ||= !one);
      while (asked && drawn++ < 60) {
        asked = false;
        const page = timed("the page", () => docs.render(cx));
        for (const { view } of parts(page)) timed("a part", () => view.render(cx));
        whole = page ?? whole;
        for (const then of waits.splice(0)) then(cx);
      }
      assert.deepEqual(stopped, []);
      assert.ok(!asked, "and it comes to rest");
      const says = text(whole);
      for (const words of ["Doc 0", ...(more ? ["The list is live", "Pick 1"] : [])])
        assert.ok(says.includes(words), words);
    } finally {
      Date.now = clock;
      host.slow = false;
    }
  });

test("the agents' table sorts by the heading that's pressed, keeps that, and has what needs you on top", async () => {
  const facts = {
      page: "agents",
      ...shared(
        CLEAR,
        work([
          agent("nav", "working", { context: { percent: 40, says: "Context 40% full" } }),
          agent("docs", "blocked", { says: "Pick a red" }),
          agent("app", "working", { context: { percent: 91, says: "Context 91% full", high: true } }),
        ]),
      ),
    },
    page = await mod(facts),
    order = (it) =>
      [...new Set(findAll(it.draw(), (n) => /^name-/.test(n.elementId ?? "")).map((n) => text(n)))].join(" ");
  page.click("agents-view-table");
  assert.equal(order(page), "docs nav app");
  page.click("agents-sort-context");
  assert.equal(order(page), "docs app nav");
  page.click("agents-sort-context");
  assert.equal(order(page), "docs nav app");
  page.click("agents-sort-name");
  assert.equal(order(page), "docs app nav");
  assert.equal(localStorage.getItem("agents.sort"), "name up");
  assert.match(text(page.at("work-docs")), /Pick a red.*Needs you/);
});

test("in the agents' table a name and its project stand on one line, where a name alone has it", async () => {
  const page = await mod({ page: "agents", ...inTwo() });
  page.click("agents-view-table");
  const [line] = findAll(page.draw(), (n) => kids(n).some((one) => one.elementId === "name-export")),
    [name, place] = kids(line);
  assert.equal(text(place), "in billing");
  assert.equal(style(line, "items_start"), true);
  assert.deepEqual(
    [name, place].map((el) => style(el, "line_height")),
    ["20px", "20px"],
  );
  // Where the letters stand from the top of the line, by the font's own ascent and descent.
  const stands = (el, size) => (style(el, "mt") ?? 0) + 10 + ((1984 - 494) / 2048 / 2) * size;
  assert.ok(Math.abs(stands(name, 14) - stands(place, 13)) < 0.05);
});

test("the count on a card that asks to push opens that code beside it, and doesn't answer or go to the session", async () => {
  const item = { id: "agent nav", kind: "agent", title: "Push it to main?", from: "nav", address: "nav" },
    change = { id: "to-push-/code/nav", folder: "/code/nav", target: "nav", compare: "unpushed" },
    page = await mod(
      shared(
        asks([item]),
        work([
          agent("nav", "blocked", {
            holds: ["+20 −11 in 1 commit to push"],
            work: [{ icon: "a.svg", hue: "dim", says: "1 commit to push", change }],
          }),
        ]),
      ),
    );
  host.state.layout = {
    id: "root",
    children: [{ id: "panel", hidden: true, children: [{ id: "panel-body", active: "files" }] }],
  };
  host.ran.length = 0;
  let stopped = false;
  page
    .at("needs-agent nav-shows-0")
    .handlers.on_click({}, { ...page.cx, stop_propagation: () => (stopped = true), notify() {} });
  assert.deepEqual(host.ran.at(-1), ["layout.show", { id: "panel" }]);
  assert.deepEqual([changeShown().folder, changeShown().compare, stopped], ["/code/nav", "unpushed", true]);
});
