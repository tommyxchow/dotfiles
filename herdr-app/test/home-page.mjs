// Home and Agents, drawn whole through Docs. home-page.test.mjs and the two numbered ones beside it (../mods/tc-docs) each run a third
// of the cases here, since in one file they took two minutes on GitHub and were what a run waited for (2026-12-31).
import "./midday.mjs";
import { bars } from "./bars.mjs";
import { lookOfWords } from "./words-look.mjs";
import { afterEach, test as every } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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
} from "./fake-host.mjs";
import { homePage, later } from "./home-pages.mjs";
import { ringsIn } from "./rings.mjs";
import { dear, turning } from "./turning.mjs";
import { keepRows } from "./kept-rows.mjs";
import { looseIn } from "./loose-ends.mjs";
import { tempFolder } from "./temp-folder.mjs";
import { RAW } from "./fake-modules/gpui-kit.mjs";
const { dress } = await loadMod("../shared/look.js"),
  { done, next: ahead, skipped } = dress(theme()).look.steps;

const { mondayOf } = await import("../shared/usage.js");
const { NEEDS, WORK } = await loadMod("../shared/home-data.js");
const { stepsOf } = await loadMod("../shared/steps.js");
const { textPx, wide } = await loadMod("../shared/lines.js");
const { stateColor } = await loadMod("../shared/work-states.js");
const { asksOf, dayOf } = await loadMod("../shared/activity.js");
const { keepDraft, notesOut, pressed, saves } = await loadMod("../shared/request-notes.js");
const { putAway, start } = await loadMod("../shared/request-do.js");
const { decisionsOf } = await loadMod("../shared/stories.js");
// Every third case, from the one the running file is numbered for.
const part = Number(/home-page-(\d)\.test\.mjs$/.exec(process.argv[1])?.[1] ?? 1);
let cases = 0;
const test = (...its) => (cases++ % 3 === part - 1 ? every(...its) : undefined);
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
const HOUR = 3_600_000;
// What you asked for, as the log gives it.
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
  globalThis.tcPressesSaved?.clear();
  globalThis.tcUndoRests?.clear();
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

test("Home waits for the local session list before repeating that HQ closed", async () => {
  const says = "HQ closed with 3 questions open",
    hq = { address: "t9", state: "live", labels: { "tc.agent": "hq" }, program: { agent: true } },
    look = async (layout, terminals, words = says, isClosed = true) => {
      const page = await mod({
        ...shared({ ...CLEAR, quiet: { kind: "unknown", says: words, isClosed } }, work()),
        machines: [{ name: null, layout }],
        terminals,
      });
      return text(page.draw()).includes(words);
    };
  assert.equal(await look("ready", [hq]), false);
  assert.equal(await look("loading", []), false);
  assert.equal(await look("ready", []), true);
  assert.equal(await look("ready", [], "Any other words for it"), true);
  assert.equal(await look("ready", [hq], "Any other words for it"), false, "by what it is, not by its words");
  assert.equal(await look("ready", [hq], "Couldn't read HQ's questions", false), true);
});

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

const tookIn = (minutes, at) => ({
  id: `went-${minutes}`,
  at,
  kind: "shipped",
  title: `Took ${minutes}`,
  more: "",
  by: "",
  links: [],
  took: { asked: { at: at - minutes * 60_000, by: "ask" }, live: { at, by: "push" } },
});
function workTimers(page) {
  const due = [];
  page.cx.timer.after = (ms, fn) => due.push([ms, fn]);
  return (only) => {
    for (const [ms, fn] of due.splice(0)) if (only === undefined || ms === only) fn(page.cx);
  };
}
// As it is before its first draw, since a page here has been drawn before a test has it.
const landAnew = (page) => (page.it.firstLand = new page.it.firstLand.constructor());
const fadeOf = (page, id) => style(page.at(id), "opacity");
test("the hills are there from the first draw, and no name comes before them", async () => {
  const page = await mod({ shared: {}, justBegan: true, width: 1500 });
  const advance = workTimers(page);
  landAnew(page);
  assert.match(text(page.at("section-land")), /^AgentsPlanBuildReviewUATShipped$/);
  assert.equal(fadeOf(page, "bare-land"), undefined, "the land itself waits for nothing");
  assert.equal(fadeOf(page, "land-steps"), 0, "its pictures are still being read");
  assert.equal(page.at("agent-line"), null);
  assert.doesNotMatch(text(page.draw()), /No agents running/);
  advance();
  assert.equal(fadeOf(page, "land-steps"), 1);
  const { [WORK]: known } = shared(CLEAR, work([agent("Nav", "working")])).shared;
  host.state.shared[WORK] = known;
  assert.deepEqual([fadeOf(page, "land-steps"), fadeOf(page, "land-crew")], [1, 0], "so are theirs");
  advance();
  assert.equal(fadeOf(page, "land-crew"), 1);
  advance();
  assert.equal(page.at("land-first"), null);
  assert.match(text(page.at("agent-line")), /Nav/);
  assert.equal(fadeOf(page, "land-crew"), undefined);
});
test("hills with everyone known from the start have them all come at once, and keep their own height", async () => {
  const page = await mod({ ...shared(CLEAR, work([agent("Nav", "working")])), width: 1500 });
  const advance = workTimers(page);
  landAnew(page);
  assert.equal(page.at("bare-land"), null);
  assert.deepEqual([fadeOf(page, "land-steps"), fadeOf(page, "land-crew")], [0, 0]);
  assert.equal(style(page.at("land-first"), "h"), undefined);
  advance();
  assert.deepEqual([fadeOf(page, "land-steps"), fadeOf(page, "land-crew")], [1, 1]);
});

test("after a restart the hills are laid out as they were, so nothing moves as everyone comes", async () => {
  const crew = Array.from({ length: 14 }, (_, i) =>
    agent(`Session number ${i}`, "working", { steps: stepsOf({ now: ["plan", "build", "review"][i % 3], done: [] }) }),
  );
  const laid = (page, id) => [
    style(page.at(id), "h"),
    ...["plan", "build", "review", "uat", "shipped"].map((step) => {
      const el = page.at(`crew-step-${step}`);
      return [style(el, "left"), style(el, "top")];
    }),
  ];
  const page = await mod({ ...shared(CLEAR, work(crew)), width: 1500, height: 2100 });
  page.draw();
  page.it.skeleton.tick();
  const was = laid(page, "agents-land"),
    kept = localStorage.getItem("home.shapes");
  assert.doesNotMatch(kept, /Session number/, "how the land lies, and not who was there");
  const next = await mod({
    shared: {},
    justBegan: true,
    width: 1500,
    height: 2100,
    localStorage: { "home.shapes": kept },
  });
  assert.deepEqual(laid(next, "bare-land"), was);
  assert.doesNotMatch(text(next.at("land-bare")), /Session number/);
});

test("Today has its hours from the first draw, and nothing it would have to make up", async () => {
  const page = await mod({ shared: {}, justBegan: true, width: 1500 });
  page.it.log.ready = false;
  const el = page.at("today-clock");
  assert.match(text(el), /Now/);
  assert.match(text(el), /6am|12pm|6pm/);
  assert.doesNotMatch(text(el), /live|decided|usual/);
});

test("Agents reserves the first session rows before the sidebar knows who is working", async () => {
  const hq = { address: "t9", state: "live", labels: { "tc.agent": "hq" }, program: { ...claude, agent: true } };
  const page = await mod({
    ...shared(CLEAR, null),
    justBegan: true,
    terminals: [hq],
    agents: [{ address: "t9", pane: "hq-pane" }],
  });
  const advance = workTimers(page);
  delete host.state.shared[WORK];
  page.it.workWait.wait = null;
  page.show("agents");
  const first = page.at("work-loading");
  assert.ok(style(first, "h") > 0);
  assert.doesNotMatch(text(page.draw()), /No agents are running/);
  advance(400);
  advance();
  assert.ok(page.at("work-loading-bars"));
  assert.ok(find(page.at("work-loading"), "agents-hq"), "the bars stand for HQ's row too");
  host.state.shared[WORK] = { ...work(), at: Date.now() };
  assert.ok(page.at("work-loading-bars"));
  advance();
  advance();
  assert.equal(page.at("work-loading"), null);
});

test("an empty Home keeps the hills, requests and Today, with one way to start and no empty news", async () => {
  for (const width of [390, 1490]) {
    const page = await mod({ ...shared(CLEAR, work()), width });
    assert.ok(page.at("agent-line"));
    assert.match(text(page.at("section-agents")), /No agents running/);
    assert.doesNotMatch(text(page.at("section-needs")), /No agents/);
    assert.ok(page.at("agents-start"));
    assert.ok(page.at("section-today"));
    for (const id of ["wrong", "reviews"]) assert.equal(page.at(`section-${id}`), null);
    for (const as of ["board", "timeline", "list"]) {
      page.click(`asked-as-${as}`);
      assert.match(text(page.at("section-asked")), /Nothing you asked for yet/);
    }
  }
});

test("what went live today is on Home with nothing asked for, as a list and as a board", async () => {
  const noon = new Date(2026, 11, 24, 12).getTime(),
    page = await mod({ ...shared(CLEAR, work()), now: noon, entries: [tookIn(10, noon - 1)], width: 1500 });
  assert.match(text(page.at("section-asked")), /Finished1/);
  page.click("asked-as-board");
  assert.match(text(page.at("section-asked")), /Finished1/);
});

test("the first request waits for the pointer, and Today stays when the first shipment arrives without a doc", async () => {
  const page = await mod({ ...shared(CLEAR, work()), width: 620 });
  page.it.awake = 0;
  pointer(page)(true);
  page.it.log.asks.push({
    id: "ask-1",
    number: 1,
    title: "Set the date",
    stands: "next",
    asked: Date.now(),
    at: Date.now(),
    went: Date.now(),
    by: "",
    links: [],
    more: "",
  });
  assert.match(text(page.at("section-asked")), /Nothing you asked for yet/);
  pointer(page)(false);
  assert.match(text(page.at("section-asked")), /Not started1/);
  const sent = await mod({ ...shared(CLEAR, work()), width: 620, entries: [tookIn(10, Date.now() - 1)] });
  assert.match(text(sent.at("section-today")), /1live/);
});

const TODAY_PATH = await loadMod("../shared/doc-paths.js").then(({ folders }) => `${folders()[0]}/today/plan.md`);
const withToday = (needs, its) => {
  const state = shared(needs, its);
  state.shared["tc.docs.list"] = [{ path: TODAY_PATH, title: "Today, December 24", at: Date.now() }];
  return state;
};
test("Today stands over the side column as the day by its hours with a few numbers under it, and each opens its page", async () => {
  const { decidedLog } = await import("./decided-log.mjs"),
    noon = new Date(2026, 11, 24, 12).getTime(),
    { entries, count } = decidedLog(noon),
    read = { id: "r", at: noon - 9, kind: "read", title: "A doc", more: "", by: "", links: ["/docs/a.md"] },
    { request } = await import("../shared/pages.js"),
    log = [tookIn(10, noon - 1), tookIn(42, noon - 2), tookIn(90, noon - 3), read, ...entries],
    needs = asks([doc(1), doc(2)]),
    at = (more) => mod({ ...withToday(needs, work()), now: noon, entries: log, width: 1500, ...more }),
    page = await at(),
    opened = (id) => {
      page.click(id);
      return JSON.stringify(request());
    };
  assert.equal(text(page.at("section-today")), `TodayOpen12am6am6pmNow3live42mto ship${count}decided1new doc`);
  assert.notEqual(style(page.at("today-more"), "opacity"), 0);
  page.click("today-more");
  assert.equal(request().path, TODAY_PATH);
  assert.match(text(page.at("home-side-0")), /^Today/, "over the rest of that column");
  assert.equal(page.at("section-day"), null, "there once");
  assert.match(opened("today-decided"), /decided/);
  assert.match(opened("today-read"), /read/);
  assert.match(opened("today-live"), /shipped/);
  assert.match(opened("today-took"), /analytics/);
  page.click("today-name");
  assert.equal(request().path, TODAY_PATH);

  const quiet = await at({ entries: [] });
  quiet.docs.dayLine = () => null;
  assert.equal(
    text(quiet.at("section-today")),
    "TodayOpenWhat to try, what waits and what went live",
    "no row of zeros",
  );
  localStorage.setItem("today.pinned", "1");
  localStorage.setItem("tabs.kept", "[]");
  quiet.click("today-name");
  assert.equal(request().path, TODAY_PATH, "even after unpinning it in an older version");
  const noDoc = { ...shared(needs, work()) };
  assert.equal(text((await at(noDoc)).at("section-today")).startsWith("Today12am"), true, "with no doc to open");
  assert.match(text((await at({ ...noDoc, entries: [] })).at("section-today")), /Nothing yet today/);
});

test("the summary scrolls beside requests and rejoins them when the two columns no longer fit", async () => {
  for (const width of [1000, 1300, 1920, 700]) {
    const page = await mod({
      ...shared(CLEAR, work(), projects(["shop", "billing"])),
      width,
      height: 460,
      asked: [want(1, "working")],
    });
    for (const id of ["list", "timeline"]) {
      page.click(`asked-as-${id}`);
      const main = findAll(page.draw(), (el) => el.elementId === "page-home" && el.handlers.on_scroll_wheel)[0],
        side = page.at("home-summary");
      assert.ok(find(main, "section-asked"));
      if (width < 900) {
        assert.equal(side, null);
        assert.ok(find(main, "section-repos"));
      } else {
        assert.equal(find(main, "home-side-0"), null);
        assert.ok(find(side, "section-today") && find(side, "section-repos"));
        assert.ok(style(side, "overflow_y_scroll"));
        assert.ok(page.at("home-summary-bar"));
        assert.equal(style(main, "w"), style(side, "left"), "the wheel over the summary cannot also reach requests");
        assert.notEqual(style(side, "track_scroll"), style(main, "track_scroll"));
      }
    }
  }
});

test("a drag on either scroll bar of Home moves its list, though what's drawn of them is in a view of its own", async () => {
  for (const [width, all] of [
    [1300, ["home-summary", "page-home"]],
    [700, ["page-home"]],
  ]) {
    const page = await mod({ ...shared(CLEAR, work()), asked: [want(1, "working")], width });
    page.draw();
    const { drives, stuck } = bars(page.draw());
    for (const id of all) assert.ok(drives.includes(id), id);
    assert.deepEqual(stuck, []);
  }
});

test("Home keeps its scroll bars when the rows change and moves them when the columns change", async () => {
  const asked = [want(1, "working")],
    page = await mod({ ...shared(CLEAR, work()), asked, width: 1300 });
  page.draw();
  const bar = page.it.views.views.get("bar-home").entity;
  let updates = 0;
  page.cx.notify = (view) => {
    if (view === bar) updates++;
  };
  asked.push(want(2, "working"));
  page.draw();
  assert.equal(updates, 0);
  page.docs.width = 700;
  page.draw();
  assert.ok(updates > 0);
  assert.equal(page.at("home-summary-bar"), null);
});

test("Home says what Today is headed with, beside the chart or in a line of its own, and a press opens it", async () => {
  const noon = new Date(2026, 11, 24, 12).getTime(),
    title = "Every invoice exports, also one with no email",
    { request } = await import("../shared/pages.js"),
    at = async (width, head, more = {}) => {
      const page = await mod({
        ...withToday(asks([doc(1)]), work()),
        now: noon,
        entries: [tookIn(42, noon - 2)],
        width,
        ...more,
      });
      page.docs.dayLine = () => head;
      return page;
    },
    opens = (page, id) => {
      page.click(id);
      return request().path;
    };
  const wide = await at(1500, { title, name: null });
  assert.equal(text(wide.at("today-headline")), title);
  assert.equal(wide.at("section-day"), null, "there once");
  assert.equal(opens(wide, "today-headline"), TODAY_PATH);

  const narrow = await at(700, { title, name: null }),
    order = () => text(narrow.at("home-main"));
  assert.equal(text(narrow.at("section-day")), `TodayOpen${title}`);
  assert.equal(narrow.at("section-today"), null);
  assert.ok(order().indexOf("needs you") < order().indexOf(title), "what needs you comes first");
  assert.equal(opens(narrow, "today-headline"), TODAY_PATH);

  const away = { title: "Tax is ready", name: "While you were away" };
  assert.match(text((await at(1500, away)).at("section-today")), /^TodayWhile you were awayOpenTax is ready/);
  assert.equal(text((await at(700, away)).at("section-day")), "TodayWhile you were awayOpenTax is ready");

  // On a day headed by a count the chart has that already, and a narrow page says it beside the heading.
  assert.equal((await at(1500, null)).at("today-headline"), null);
  assert.equal(text((await at(700, null)).at("section-day")), "Today1 liveOpen");
  assert.equal(text((await at(700, null, { entries: [] })).at("section-day")), "TodayOpen");
  assert.equal((await at(700, null, shared(asks([doc(1)]), work()))).at("section-day"), null, "with no doc to open");
  // The first line of a night can be longer than a headline.
  const long = "Tax is ready and so is everything else that was asked for ".repeat(6);
  assert.match(text((await at(1500, { title: long, name: away.name })).at("today-headline")), /…$/);

  // A wide page has no box for the narrow line, not even in a draw that runs out of time.
  const late = await at(1500, { title, name: null }),
    waiting = [],
    { asItWas } = late.it;
  late.it.round.has = () => false;
  late.it.asItWas = (...all) => {
    waiting.push(all[2].name);
    return asItWas.apply(late.it, all);
  };
  late.draw();
  assert.ok(waiting.includes("agents") && !waiting.includes("dayLine"), waiting.join());
  // Under the pointer it stays, since what's under it would move.
  Object.defineProperty(wide.it.rest, "resting", { value: true });
  wide.docs.dayLine = () => ({ title: "Another one", name: null });
  assert.equal(text(wide.at("today-headline")), title);
});

test("List, Board and Timeline share the same column without moving the rest of Home", async () => {
  for (const width of [1920, 1490, 1040, 700, 480]) {
    const page = await mod({
        ...withToday(asks([doc(1)]), work()),
        asked: [want(1, "needs-you"), want(2, "working"), want(3, "next"), want(4, "live", HOUR)],
        entries: [tookIn(42, Date.now() - 2)],
        width,
        height: 1080,
      }),
      around = () => {
        page.draw();
        return [
          "page-rows",
          "home-main",
          "section-needs",
          "section-agents",
          "today-headline",
          "section-today",
          "home-side-0",
          "home-summary",
        ].map((id) => {
          const el = page.at(id);
          return (
            el && [
              ["home-main", "page-rows"].includes(id) ? null : text(el),
              ...["w", "pt", "pl", "left"].map((name) => style(el, name)),
            ]
          );
        });
      },
      was = around(),
      layout = page.it.views.as;
    for (const id of ["board", "timeline", "list", "board"]) {
      page.click(`asked-as-${id}`);
      assert.deepEqual(around(), was, `${id} at ${width}`);
      assert.equal(page.it.views.as, layout, "the rest of the page can keep its drawing");
      if (id !== "board") continue;
      const {
        strip,
        lies: { room, each },
      } = page.it.board;
      assert.equal(room, style(page.at("home-main"), "w"));
      assert.ok(each >= 244);
      assert.ok(page.at("board-right"), "the next lane is reachable even when the switch wraps");
      assert.equal(strip.whole, width >= 1490 ? 3 : width >= 700 ? 2 : 1);
      assert.ok(room - strip.whole * strip.pitch >= (width >= 1490 ? 124 : 36));
    }
  }
});

test("switching to a shorter request view at the bottom keeps the heading under the pointer", async () => {
  const page = await apart({ ...shared(CLEAR, work()), asked: [want(1, "next")] }),
    scroll = page.it.scrolls.get("home"),
    { rings } = page.it,
    list = page.it.viewId("asked");
  Object.assign(scroll, { viewport: 900, content: 1200, y: 300 });
  page.draw();
  for (const part of rings.at.parts) rings.tall.set(part, 280);
  for (const view of ["board", "timeline", "list", "board", "timeline"]) {
    page.click(`asked-as-${view}`);
    const first = page.docs.render(page.cx);
    assert.ok(find(first, "asked-heading"), `the first draw of ${view} has its requests`);
    assert.equal(style(page.at("requests-room"), "min_h"), 280, "what follows stays below a shorter view");
    const section = view === "board" ? "board" : "asked";
    assert.ok(page.it.views.keeps.has(page.it.viewId(section)), "a long list has its own view before the first draw");
    assert.equal(Boolean(page.at("asked-group-next")), view === "list", "never measure the last List as Timeline");
    if (view === "timeline")
      assert.notEqual(page.it.viewId("asked"), list, "List and Timeline cannot share a cached drawing");
    rings.tall.set("asked", 220);
    await page.settle();
  }
  scroll.y = 180;
  assert.equal(page.at("requests-room"), null);
});

test("a shorter view gives back only what scrolled away and stops holding space when filled", async () => {
  const page = await apart({ ...shared(CLEAR, work()), asked: [want(1, "next")] }),
    scroll = page.it.scrolls.get("home"),
    { rings } = page.it;
  Object.assign(scroll, { viewport: 900, content: 2600, y: 700 });
  page.draw();
  for (const part of rings.at.parts) rings.tall.set(part, 280);
  rings.tall.set("asked", 2000);
  scroll.y = page.it.requestsTop() - 20;
  page.draw();
  page.click("asked-as-timeline");
  const room = () => page.at("requests-room");
  assert.equal(style(room(), "min_h"), 880);
  rings.tall.set("asked", 200);
  scroll.y--;
  assert.equal(style(room(), "min_h"), 879);
  scroll.y -= 50;
  assert.equal(style(room(), "min_h"), 829);
  rings.tall.set("asked", 829);
  assert.equal(room(), null);
});

test("an hour of the day opens a card of what it had, and a press goes to that part of Activity", async () => {
  const noon = new Date(2026, 11, 24, 12).getTime(),
    { request } = await import("../shared/pages.js"),
    decided = { id: "d", at: noon - 3 * HOUR, kind: "decided", title: "Which red?", more: "", by: "", links: [] },
    page = await mod({
      ...shared(CLEAR, work()),
      now: noon,
      entries: [tookIn(10, noon - 3 * HOUR), decided],
      width: 1500,
    }),
    chart = () => page.at("today-hours"),
    { hoursIn } = await loadMod("tc-docs/home-day.js"),
    its = hoursIn(style(chart(), "w"));
  const at = (hour, y) => ({
    bounds: { width: its.wide * 1.5 },
    local_position: { x: (its.x[hour] + 2) * 1.5, y: y * 1.5 },
  });
  const pressed = (hour, y) => {
    chart().handlers.on_mouse_move(at(hour, y), page.cx);
    page.draw();
    chart().handlers.on_mouse_down(at(hour, y), page.cx);
    return JSON.stringify(request());
  };
  assert.match(pressed(9, 10), /shipped/, "over the line is what went live");
  assert.match(pressed(9, 80), /decided/, "and under it what you decided");
  assert.equal(page.it.day, "hour-9");
  const was = request();
  pressed(5, 10);
  assert.equal(request(), was, "an hour with nothing opens nothing");
  assert.equal(style(chart(), "cursor_pointer"), undefined);
  chart().handlers.on_hover(false, page.cx);
  assert.equal(page.it.day, null, "and nothing is lit once the pointer has gone");
  pressed(9, 10);
  page.it.leave({ forget() {} }, page.cx);
  assert.equal(page.it.day, null, "nor as you come back from the page it opened");
  host.state.shared["tc.docs.list"] = [{ path: TODAY_PATH, title: "Today, December 24", at: noon }];
  pressed(5, 10);
  assert.equal(request().path, TODAY_PATH, "with a page for the day an empty hour opens that");
  assert.ok(style(chart(), "cursor_pointer"));
  assert.match(pressed(9, 10), /shipped/, "and a full one still its own part of Activity");
});

test("Today pairs both hourly counts, including zero, with the colors of the chart and totals", async () => {
  host.reset({}); // With no doc of the day before it.
  const { today } = await loadMod("tc-docs/home-today.js"),
    { hue } = await loadMod("../shared/charts.js"),
    noon = new Date(2026, 11, 24, 12).getTime(),
    t = dress(theme()),
    log = { ready: true, entries: [tookIn(10, noon - HOUR)], decisions: [{ at: noon, title: "Which?" }] };
  let hour = 11,
    card;
  const screen = today(
    {
      at: { two: true, side: 360 },
      log,
      rest: { keep: (_, value) => value },
      day: () => `hour-${hour}`,
      cards: {
        card: (_id, _t, el, content) => {
          card = content;
          return el;
        },
      },
    },
    noon,
  )(t);
  const dots = (el) => findAll(el, (e) => style(e, "size") === 6).map((e) => style(e, "bg"));
  const colors = [hue(t, "shipped"), hue(t, "you")];
  assert.match(text(card().top), /1 live.*0 decided/);
  assert.deepEqual(dots(card().top), colors);
  assert.deepEqual(
    ["live", "decided"].flatMap((id) => dots(find(screen, `today-${id}`))),
    colors,
  );
  hour = 10;
  assert.match(text(card().top), /0 live.*0 decided/);
  hour = 12;
  assert.match(text(card().top), /0 live.*1 decided/);
});

test("Today is as tall with nothing yet as on a full day, so nothing under it moves", async () => {
  const noon = new Date(2026, 11, 24, 12).getTime(),
    before = [1, 2, 3].map((ago) => tookIn(10, noon - ago * 24 * HOUR)),
    tall = async (entries) => {
      const page = await mod({ ...shared(CLEAR, work()), now: noon, entries, width: 1500 }),
        [, chart, numbers] = kids(page.at("section-today"));
      return {
        section: text(page.at("section-today")),
        says: text(numbers),
        tall: [chart, numbers].map((el) => style(el, "h")),
      };
    },
    none = await tall(before),
    full = await tall([...Array.from({ length: 40 }, (_, i) => tookIn(10 + i, noon - i * 60_000)), ...before]);
  assert.equal(none.says, "Nothing yet today.");
  assert.match(full.says, /^40liveusual 1/);
  assert.match(full.section, /from 3 days/i);
  const week = await tall([0, 1, 2, 3, 4, 5, 6].map((ago) => tookIn(10, noon - ago * 24 * HOUR)));
  assert.match(week.says, /usual 1/);
  assert.doesNotMatch(week.section, /Usual from/);
  assert.deepEqual(none.tall, full.tall);
});

test("the first shipment waits for the pointer to leave before expanding Today", async () => {
  const page = await homePage({ ...shared(CLEAR, work()) });
  assert.match(text(page.at("section-today")), /Nothing yet today/);
  pointer(page)(true);
  page.it.log.entries = [tookIn(10, Date.now())];
  assert.equal(page.at("today-hours"), null);
  pointer(page)(false);
  assert.match(text(page.at("section-today")), /1live/);
});

test("with one project picked, no number is another one than the page it opens shows", async () => {
  const noon = new Date(2026, 11, 24, 12).getTime(),
    { numbersIn } = await loadMod("tc-docs/home-today.js"),
    { ONLY, PROJECTS } = await loadMod("../shared/projects.js"),
    log = { entries: [tookIn(42, noon - 1)], decisions: [] },
    ids = () => numbersIn(log, noon).map(({ id }) => id);
  assert.deepEqual(ids(), ["live", "took"]);
  Object.assign(host.state.shared, {
    [PROJECTS]: { active: ["shop", "site"], of: {}, names: {}, spaces: {} },
    [ONLY]: "shop",
  });
  assert.deepEqual(ids(), ["live"]);
  host.state.shared[PROJECTS] = { active: [], of: {}, names: {}, spaces: {} };
  assert.deepEqual(ids(), ["live", "took"]);
});

test("the line under an all clear ends with no word alone", async () => {
  const page = await mod(shared(CLEAR, work()));
  page.docs.cheer = () => "None of today's numbers are invited, and tomorrow starts in less than an hour.";
  assert.deepEqual(looseIn(page.at("cheer")), []);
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
    const says = text(page.at("section-needs"));
    assert.ok(page.it.views.views.get("needs").motion.used.has(LEAVE), "so it's drawn again as that changes");
    return says;
  };
  assert.match(await line(CLEAR), /You can go\.Nav finishes alone, then this PC sleeps\./);
  const page = await mod({ ...shared(CLEAR, its, { [LEAVE]: leave }), terminals });
  page.draw();
  const headline = page.it.views.views.get("needs").entity;
  let updates = 0;
  page.cx.notify = (row) => {
    if (row === headline) updates++;
  };
  host.state.shared[LEAVE] = { ...leave, clear: false };
  page.tick();
  assert.ok(updates, "if the first redraw is missed, Home catches up without a press or a change to its counts");
  assert.doesNotMatch(text(headline), /You can go/);
  updates = 0;
  page.tick();
  assert.equal(updates, 0, "once caught up, the headline rests");
  assert.doesNotMatch(await line(CLEAR, { fact: null }), /working/, "each stands right under it");
  assert.doesNotMatch(await line(asks([doc(1)])), /You can go/, "Home knows of something the Inbox hasn't told of yet");
  assert.match(
    await line(asks([doc(1)]), { clear: false, stops: [{ name: "nav", number: "7" }] }),
    /Stay a minute\.Nav is stuck until you answer 7\./,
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
    "a review also on the sidebar still counts",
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
        text(page.at("agents-stand")),
        "This comes from the sidebar, which is hidden. Show the sidebar to see it.",
      );
      assert.ok(page.at("agents-start"));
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
  assert.match(card("7"), /^7\. Which 7\?nav ?AThe firstRecommendedIt's shorterBThe secondWrite your own answer$/);
  assert.equal(card("8"), "8. Which 8?RecommendedA: The first");
  page.click("needs-question 8-card");
  assert.ok(page.at("needs-question 8-answers"));
  assert.match(card("7"), /^7\. Which 7\?RecommendedA: The first/);
  need([answered("6"), answered("7"), answered("8")]);
  assert.match(card("6"), /RecommendedA: The first$/, "one that comes in over it leaves it open");
  assert.ok(page.at("needs-question 8-answers"));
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
const { HOME_ANSWERS: HANDED, NEEDS: NEEDS_KEY } = await loadMod("../shared/home-data.js"),
  { told: toldOf, tell: tellOf } = await loadMod("../shared/tell.js"),
  { stillDown, takeOff } = await loadMod("../shared/written-down.js");
// All that was handed to the sidebar and that it hasn't taken: the words written down for it, and the presses it was told. And as it takes them.
const handedOver = () => [...stillDown(), ...(toldOf(HANDED) ?? [])].sort((a, b) => a.at - b.at),
  takesAll = () => {
    tellOf(HANDED, []);
    takeOff(() => true);
  };
const writing = async (items, needing = {}, more = {}) => {
  const page = await mod({ ...shared(asks(items, needing), work()), ...more });
  takesAll();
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
    get box() {
      return typing.own.input;
    },
    follow,
    type(words) {
      const box = typing.own.input;
      box.listeners.focus({}, page.cx);
      box.set_value(words);
      box.set_selected_range({ start: words.length, end: words.length });
      box.listeners.change({}, page.cx);
    },
    enter(shift = false, waited = true) {
      if (waited) page.it.asks.openedAt = 0;
      const box = typing.own.input;
      this.type(`${box.value()}\n`);
      box.listeners.submit({ shift }, page.cx);
    },
    // Half a second without a key.
    rest: () => later(600, () => typing.own.rest(typing.groups())),
    handed: () =>
      handedOver().map(({ id, words, letter, note, send }) =>
        words === undefined ? [id, letter, note, send] : [id, words],
      ),
  };
};
test("Home's old Send can't confirm a replaced or cancelled pick, even before the next draw", async () => {
  for (const redraw of [false, true])
    for (const next of ["b", "a"]) {
      const page = await writing([answered("7")]);
      page.click("needs-question 7-answer-a");
      const old = page.at("needs-question 7-send").handlers.on_click;
      page.click(`needs-question 7-answer-${next}`);
      if (redraw) page.draw();
      page.type("Keep this draft");
      old({}, page.cx);
      assert.deepEqual(page.handed(), [
        ["question 7", "a", "", false],
        ["question 7", next === "a" ? null : next, "", false],
      ]);
      assert.equal(page.box.value(), "Keep this draft");
      const send = page.at("needs-question 7-send").handlers.on_click;
      send({}, page.cx);
      send({}, page.cx);
      assert.deepEqual(page.handed().slice(2), [
        ["question 7", "Keep this draft"],
        ["question 7", next === "a" ? null : next, "Keep this draft", true],
      ]);
    }
});

test("forgetting an in-flight answer doesn't revive an old Send when delivery fails", async () => {
  const { homePicks } = await loadMod("../shared/home-data.js"),
    item = answered("7", { picked: "a" });
  homePicks.delete(item.id);
  const page = await writing([item]),
    other = await writing([item]),
    old = page.at("needs-question 7-send").handlers.on_click;
  other.click("needs-question 7-answer-b");
  takesAll();
  // The sidebar drops this entry while another window's answer is on its way.
  homePicks.delete(item.id);
  old({}, page.cx);
  assert.deepEqual(page.handed(), []);
  page.draw();
  page.click("needs-question 7-send");
  assert.deepEqual(page.handed(), [["question 7", "a", "", true]]);
});

for (const stale of [false, true])
  test(`an expired pick retires Send ${stale ? "even after a pick on an older question" : "in another Home"}`, async () => {
    const item = answered("7", { picked: "a" }),
      older = stale && (await writing([answered("7", { to: "Earlier" })])),
      earlierPick = older && older.at("needs-question 7-answer-a").handlers.on_click,
      page = await writing([item]),
      other = await writing([item]),
      old = page.at("needs-question 7-send").handlers.on_click;
    other.click("needs-question 7-answer-b");
    assert.deepEqual(other.handed(), [["question 7", "b", "", false]]);
    takesAll(); // The sidebar was too late for B, so the next draw will show A again.
    if (older) {
      earlierPick({}, older.cx);
      assert.deepEqual(older.handed(), [["question 7", "a", "", false]]);
      takesAll();
    }
    old({}, page.cx);
    assert.deepEqual(page.handed(), []);
    page.draw();
    page.click("needs-question 7-send");
    assert.deepEqual(page.handed(), [["question 7", "a", "", true]]);
  });

test("words alone answer a question on Home, by Enter or by Send, and what goes is what's on screen", async () => {
  for (const by of ["enter", "send"]) {
    const page = await writing([answered("7"), answered("8")]);
    assert.ok(!page.at("needs-question 7-send"), "nothing to send yet");
    page.type("Neither, ask Sam");
    assert.ok(find(page.at("own-needs-question 7"), "needs-question 7-send"), "in the field");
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

test("words kept for a question go with no button on its card that doesn't show them", async () => {
  const went = new Set();
  for (const picked of [null, "b"])
    for (const isOpen of [true, false]) {
      const fresh = async () => {
        const its = answered(isOpen ? "7" : "8", { note: "Only mine", draft: "Only mine", picked }),
          page = await writing(
            [its, answered(isOpen ? "8" : "7")].sort((a, b) => a.number - b.number),
            {},
            { code: "a question's buttons" },
          );
        page.it.asks.openedAt = 0;
        return page;
      };
      const first = await fresh(),
        ids = findAll(first.at("section-needs"), (n) => n.handlers?.on_click && n.elementId).map((n) => n.elementId);
      for (const id of new Set(ids)) {
        const page = await fresh(),
          shows = `${text(page.at("section-needs"))} ${page.box.value()}`.includes("Only mine");
        page.cx.stop_propagation ??= () => {};
        page.click(id);
        for (const { id: of, note = "", send } of toldOf(HANDED).filter(({ letter }) => letter !== undefined)) {
          assert.ok(shows || !note.includes("Only mine"), `${id}: ${of}`);
          if (send) went.add(`${of} ${note ? "with" : "without"}`);
        }
      }
    }
  assert.deepEqual([...went], ["question 7 with"]);
});

test("words on Home are a note on what's picked, before the pick or after it, and stay as that changes", async () => {
  const page = await writing([answered("7")]);
  page.type("But later");
  page.click("needs-question 7-answer-b");
  page.click("needs-question 7-answer-a");
  assert.match(
    text(page.at("needs-question 7-answer-a")),
    /The firstRecommendedIt's shorter/,
    "picking it keeps the recommendation",
  );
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
  assert.ok(page.at("own-needs-question 8"));
  assert.equal(page.at("needs-question 8-go"), null, "no button on a line of its own");
  host.ran = [];
  page.click("needs-question 8-card");
  assert.deepEqual(said(), [["tc-docs.read=/docs/8.md"]]);
});

test("a draft is one on Home and in the Inbox, and what was handed over stays on screen until it's kept", async () => {
  const page = await writing([answered("7", { note: "From the Inbox", draft: "From the Inbox " })]);
  assert.equal(page.box.value(), "From the Inbox ", "as it was typed, or a space would go while you think");
  page.type("From the Inbox and Home ");
  page.rest();
  assert.deepEqual(page.handed(), [["question 7", "From the Inbox and Home "]]);
  page.follow();
  assert.equal(page.box.value(), "From the Inbox and Home ", "the sidebar hasn't looked yet");
  const [{ at }] = handedOver();
  takesAll();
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
  const [{ at }] = handedOver();
  // The sidebar has looked since, and leaves them waiting.
  need([one("question 7 in other words", "first", { draft: "" })], { heard: at + 1000 });
  page.follow();
  assert.equal(page.box.value(), "One more thing");
  need([one("question 7 about backups", "second", { draft: "" })], { heard: at + 2000 });
  page.follow();
  assert.equal(page.box.value(), "", "but another question with its number has none of them");
});

test("Send on a card on Home goes with the words the card shows, not with ones another page kept since it was drawn", async () => {
  const mine = answered("7", { note: "Keep it", draft: "Keep it", ask: { id: "7" } });
  for (const by of ["enter", "send"]) {
    const page = await writing([mine]),
      send = page.at("needs-question 7-send").handlers.on_click,
      // Its own page, beside Home.
      other = new page.typing.constructor({
        pressed: new page.it.asks.pressed.constructor(),
        send: () => {},
        left: () => {},
        redraw: () => {},
        page: () => "alone",
      });
    page.it.asks.openedAt = 0;
    other.note({ name: "question 7", id: "question 7", ask: { id: "7" } }, "Drop it", "Keep it", null);
    if (by === "send") send({}, page.cx);
    else page.typing.own.enter(page.cx);
    assert.deepEqual(page.handed(), [
      ["question 7", "Drop it"],
      ["question 7", null, "Keep it", true],
    ]);
  }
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
  const [{ at }] = handedOver();
  takesAll();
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
    pressed: new page.it.asks.pressed.constructor(),
    send: () => {},
    left: () => {},
    redraw: () => {},
    page: () => "home",
  });
  again.look([{ ...answered("7", { note: "Red", draft: "Red" }), key: "question 7" }], "question 7", page.cx, () => at);
  again.follow(page.cx);
  assert.equal(again.own.input.value(), "Blue two");
  const { InputState } = await import("./fake-modules/gpui-base.mjs"),
    input = InputState.new({ value: "Blue two" });
  const waits = [],
    cx = { ...page.cx, timer: { after: (ms) => waits.push(ms) } };
  again.typeOn({ was: { name: "question 7", words: "Blue two", ask: null, read: null }, input, left: {} }, false, cx);
  assert.equal(again.own.input.value(), "Blue two");
  assert.equal(waits.length, 1, "and what came during it is handed over with no other key");
});

test("words that wait for one question's send don't have another's show an older draft, or its Send would do nothing", async () => {
  const page = await writing([answered("7"), answered("8")]);
  page.type("Mine");
  page.typing.own.keep();
  const { at } = handedOver().at(-1);
  takesAll();
  // Changed in the Inbox since, with something for 8 still held back.
  need([answered("7", { note: "The Inbox's", draft: "The Inbox's" }), answered("8")], {
    heard: at + 5,
    held: { "question 8": at - 1 },
  });
  page.follow();
  assert.equal(page.box.value(), "The Inbox's");
  page.type("Mine again");
  page.typing.own.keep();
  const now = handedOver().at(-1).at;
  need([answered("7", { note: "The Inbox's", draft: "The Inbox's" }), answered("8")], {
    heard: now + 5,
    held: { "question 7": now - 1 },
  });
  page.follow();
  assert.equal(page.box.value(), "Mine again", "and the ones that wait stay on screen");
});

test("what's typed on Home goes on after an install, or goes to the sidebar where its question is gone", async () => {
  const { InputState } = await import("./fake-modules/gpui-base.mjs");
  for (const there of [true, false]) {
    const page = await writing([answered("7", { ask: { id: "7" } })]),
      typed = {
        was: { page: "home", box: "own", name: "question 7", ask: { id: "7" }, words: "Half a", read: null },
        input: InputState.new({ value: "Half a thought" }),
        left: {},
      };
    Object.assign(typed.left, { was: typed.was, input: typed.input, had: { words: "Half a thought" } });
    typed.left.its = page.typing.own.keeps.saver(typed.left); // Which keeps its last letters.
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
    { told, tell, news } = await loadMod("../shared/tell.js"),
    seven = answered("7"),
    page = await mod(shared(asks([{ ...seven, answer: { ...seven.answer, at: "t1" } }, answered("8")]), work())),
    asked = () => (told(HOME_ANSWERS) ?? []).map(({ id, name, letter, send }) => [id, name, letter, send]),
    red = (id) => style(page.at(`needs-question ${id}-red`), "opacity");
  tell(HOME_ANSWERS, []);
  const was = news();
  page.click("needs-question 7-answer-b");
  assert.equal(news(), was, "its own press is no news to it, or it draws once more for nothing");
  assert.deepEqual(asked(), [["question 7", "The second", "b", false]]);
  assert.equal(text(page.at("needs-question 7-send")), "Send to HQ");
  page.click("needs-question 7-send");
  assert.deepEqual(asked()[1], ["question 7", "The second", "b", true]);
  assert.equal(await told(HOME_ANSWERS)[1].chat, "90001 a", "with who's there now, since the sidebar can take a while");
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

// The clock stands still in `mod`, until this.
const passes = (ms) => {
  const at = Date.now() + ms;
  Date.now = () => at;
};
test("Send on Home goes at the first press once it was there to see, though it came up right under the pointer", async () => {
  const { HOME_ANSWERS } = await loadMod("../shared/home-data.js"),
    { told, tell } = await loadMod("../shared/tell.js"),
    page = await mod(shared(asks([answered("7"), answered("8")]), work())),
    sends = () => (told(HOME_ANSWERS) ?? []).filter(({ send }) => send).length,
    press = (id, click_count) => page.at(id).handlers.on_click({ click_count }, page.cx);
  tell(HOME_ANSWERS, []);
  page.draw();
  passes(1000);
  press("needs-question 7-answer-b", 1);
  page.at("needs-question 7-send");
  press("needs-question 7-send", 2);
  assert.deepEqual([sends(), text(page.at("needs-question 7-send"))], [0, "Press again"], "a double click");
  passes(300);
  press("needs-question 7-send", 3);
  assert.equal(sends(), 1);
  press("needs-question 7-send", 4);
  assert.equal(sends(), 1);
  tell(HOME_ANSWERS, []);
  const other = await mod(shared(asks([answered("7")]), work()));
  other.draw();
  passes(1000);
  other.at("needs-question 7-answer-b").handlers.on_click({ click_count: 1 }, other.cx);
  other.at("needs-question 7-send");
  passes(350);
  other.at("needs-question 7-send").handlers.on_click({ click_count: 2 }, other.cx);
  assert.equal(sends(), 1);
  tell(HOME_ANSWERS, []);
});

test("an answer on Home that the sidebar looks at late still waits, and one it turns down says so till the next press", async () => {
  const { HOME_ANSWERS } = await loadMod("../shared/home-data.js"),
    { tell } = await loadMod("../shared/tell.js"),
    page = await mod(shared(asks([answered("7")]), work())),
    says = () => text(page.at("needs-question 7-answers") ?? page.at("needs-question 7 again-answers"));
  tell(HOME_ANSWERS, []);
  page.draw();
  passes(1000);
  page.click("needs-question 7-answer-b");
  page.click("needs-question 7-send");
  passes(4000);
  assert.doesNotMatch(says(), /nothing was sent/, "not looked at yet");
  tell(HOME_ANSWERS, []);
  says();
  passes(4000);
  assert.doesNotMatch(says(), /nothing was sent/, "a busy sidebar can be slow to say it took it");
  passes(1100);
  assert.match(says(), /This changed just now, so nothing was sent\. Look again, then press Send\./);
  passes(1000);
  page.click("needs-question 7-answer-b");
  assert.doesNotMatch(says(), /nothing was sent/);
  // Its words changed under the press, so it has another id by now.
  page.click("needs-question 7-send");
  tell(HOME_ANSWERS, []);
  need([{ ...answered("7"), id: "question 7 again", title: "Which one now?" }]);
  says();
  passes(4000);
  assert.doesNotMatch(says(), /nothing was sent/, "a busy sidebar can be slow to say it took it");
  passes(1100);
  assert.match(says(), /This changed just now, so nothing was sent/);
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
  need([{ ...answered("7"), picture: picture("/all.mp4"), pictures: [] }, answered("8")]);
  page.click("needs-question 8-card");
  const plays = findAll(page.at("section-needs"), (n) => n.kind === "svg" && /play\.svg$/.test(n.arg)).length;
  assert.deepEqual([marks(), plays], [0, 1], "a closed one with a video says it's that");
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
    exec: async (_, args) => {
      if (args[0].endsWith("small-picture.mjs")) asked(); // A test before this one can still have its video looked at.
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

test("a question's second sentence only opens in full when it is cut", async () => {
  const item = { ...answered("7"), title: "Which date? The first one." },
    page = await mod(shared(asks([item]), work())),
    more = page.at("needs-question 7-more");
  assert.equal(text(more), "The first one.");
  assert.equal(more.tip, undefined);
  assert.ok(more.tipLayer, "still available when narrow");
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
  assert.equal(
    page.at("needs-question 9-card").tip,
    undefined,
    "the question's words own the label, not the whole card",
  );
});

test("the session a failed send names is a link to it on the open card, while it runs", async () => {
  const program = { name: "Claude Code", key: "claude", agent: true },
    failed = "Couldn't send to Nav: it's waiting on a prompt. Answer it there first.",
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
  const button = page.at("needs-question 7-send"),
    slot = findAll(row(), (el) => kids(el).some((child) => child.elementId === button.elementId))[0];
  assert.ok(style(slot, "w") >= style(button, "min_w"), "Send has room beside the words");
  assert.match(text(row()), /The firstRecommendedIt's shorter/, "under the name when there's no room beside it");
  const tall = style(row(), "h");
  assert.ok(tall > 0);
  need([answered("7", { to: "invoice-export" }), doc(1)]);
  assert.equal(style(row(), "h"), tall, "a pick moves nothing");
});

test("an answer has its whole reason under it, in a narrow pane too, and only a longer one has a tooltip", async () => {
  const why =
      "It's three boxes on one settings page. HQ then checks that the build passes and moves the branch to main. The old settings stay in place until then.",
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
  assert.equal(text(page.at("loose-push-1")), "Drop the navNobody's on it\u2003CI failed on mainFix it");
  assert.ok(icons(page.at("loose-push-1")).includes("arrow-up-right.svg"), "a press opens GitHub, so it has the arrow");
  page.click("loose-push-1-fix");
  for (let i = 0; i < 20; i++) await new Promise((resolve) => setImmediate(resolve));
  const [send] = sent.filter(([what]) => what === "send");
  assert.equal(send[1], "h1");
  assert.match(send[2], /^CI failed for a push to main in app\. Please fix it\./);
  assert.equal(
    text(page.at("loose-push-1")).replace("\u200b", ""),
    "Drop the navGiven to\u00a0HQ, still failing\u2003CI failed on main",
  );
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
  const given = { "tc.failures": { [run]: { at: Date.now(), state: "gone", to: { name: "HQ", address: "closed" } } } };
  const page = await mod({ entries: [entry], ...shared(CLEAR, work([], []), given) });
  const handed = page.at("wrong-failed-main");
  assert.equal(style(findAll(handed, (node) => node.kind === "svg")[0], "text_color"), theme().muted);
  assert.match(text(page.at("section-wrong")), /Given to HQ, which has closed/);
  assert.doesNotMatch(text(page.at("section-wrong")), /Fix it/);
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

const at = (ago, hour) => new Date(Date.now()).setHours(hour, 0, 0, 0) - ago * 24 * HOUR;
// Something that went wrong today and is no push.
const broke = (id, more = {}) => ({
  id,
  at: Date.now(),
  kind: "wrong",
  title: `It broke ${id}`,
  more: "",
  by: "nav-menu",
  repo: "site",
  links: [],
  ...more,
});

test("Your requests says how many are open in all, once more than one group has them", async () => {
  const heading = async (...asked) => text((await mod({ ...shared(CLEAR, work()), asked })).at("asked-heading"));
  const some = [want(1, "working", HOUR), want(2, "next", HOUR), want(3, "next", HOUR), want(4, "live", HOUR)];
  assert.equal(await heading(...some), "Your requests3 open");
  assert.equal(await heading(...some.slice(1)), "Your requests", "the group's own count is right under it");
});

test("opening a request with a draft also protects the words around it from loading pictures", async () => {
  const more =
      'Here it is: <img src="https://example.test/a.png"> ok ![b][c]\n\n[c]: https://example.test/c.png\n\n```md\n## Invoice\n```',
    asked = [want(2, "working", HOUR, { more })],
    page = await mod({ ...shared(CLEAR, work()), asked, height: 1080 });
  page.click("asked-2");
  const pieces = findAll(page.draw(), (n) => n.kind === "text_view")
    .map((n) => n.arg.text)
    .join("\n");
  assert.match(pieces, /\[Image\]\(https:\/\/example\.test\/a\.png\)/);
  assert.match(pieces, /\[b\]\(https:\/\/example\.test\/c\.png\)/);
  assert.doesNotMatch(pieces, /<img|!\[/i);
});

test("a request's reply can show a Markdown draft and switch back to its code", async () => {
  const asked = [want(2, "working", HOUR, { more: "```md\n## Invoice\n\n**Paid**\n```" })],
    page = await mod({ ...shared(CLEAR, work()), asked, height: 1080 });
  page.click("asked-2");
  assert.ok(page.at("draft-asked-2-more-0-code"));
  page.click("draft-asked-2-more-0-code");
  assert.match(text(page.draw()), /## Invoice/);
});

test("an opened request's title has the room its row's end held, and its card is as far from the row over it as from the one under it", async () => {
  const title =
      "Can the menu stop jumping when I sign in? It's the first thing people see, and it happens on every page of the shop",
    asked = [want(1, "working", 2 * HOUR), want(2, "working", HOUR, { title, by: "nav-menu" })],
    page = await mod({ ...shared(CLEAR, work()), asked, height: 1080 }),
    longest = () =>
      Math.max(
        ...findAll(page.at("asked-2"), (el) => el.children?.length === 1 && title.includes(text(el))).map(
          (el) => text(el).length,
        ),
      ),
    shut = longest();
  page.click("asked-2");
  assert.ok(longest() > shut, `${longest()} letters in its longest line, and ${shut} while it's shut`);
  const gaps = findAll(page.draw(), (el) => el.elementId?.startsWith("asked-2-air-gap-"));
  assert.equal(gaps.length, 2);
  assert.equal(style(gaps[0], "h"), style(gaps[1], "h"));
});

test("what's being worked on goes by the time its row shows, the newest first, and not by its number", async () => {
  const asked = [want(1, "working", HOUR), want(2, "working", 3 * HOUR), want(3, "working", 2 * HOUR)],
    page = await mod({ ...shared(CLEAR, work()), asked });
  assert.deepEqual(titles(page), [1, 3, 2]);
});

test("a session in the cloud that needs you is in the headline's number, and a line under the cards says where it is", async () => {
  const cloud = (name, stands) => ({
      id: `cloud-${name}`,
      cloud: true,
      name,
      url: `https://example.com/${name}`,
      stands,
    }),
    look = (items, ...rows) => mod(shared(asks(items), { ...work(), cloud: rows })),
    page = await look([doc(1), doc(2)], cloud("refund", "blocked"), cloud("banner", "working"));
  assert.match(text(page.at("section-needs")), /^3things need you/);
  assert.equal(text(page.at("needs-cloud")), "1 more needs you in the cloud");
  const opened = [];
  page.cx.open_url = (url) => opened.push(url);
  page.click("needs-cloud");
  assert.deepEqual(opened, ["https://example.com/refund"]);
  const alone = await look([], cloud("refund", "blocked"));
  assert.match(text(alone.at("section-needs")), /^1agent needs you/);
  assert.equal(alone.at("needs-cloud"), null, "its place among the agents says it");
  alone.cx.open_url = (url) => opened.push(url);
  alone.click("crew-cloud-refund");
  assert.deepEqual(opened, ["https://example.com/refund", "https://example.com/refund"]);
});

test("Agents has the tab menu even before the sidebar answers, and shows HQ alone as a real session", async () => {
  const hq = { address: "t9", state: "live", labels: { "tc.agent": "hq" }, program: { ...claude, agent: true } };
  const waiting = await mod({ page: "agents", justBegan: true });
  assert.doesNotMatch(text(waiting.at("page-rows")), /No agents/);
  assert.ok(waiting.at("agents-start"));
  for (const terminals of [[], [hq]]) {
    const page = await mod({
      page: "agents",
      terminals,
      agents: terminals.map(({ address }) => ({ address, pane: "hq-pane" })),
      ...shared(CLEAR, work()),
    });
    if (terminals.length) {
      assert.doesNotMatch(text(page.at("page-rows")), /No agents/);
      assert.match(text(page.at("agents-hq")), /HQ/);
      page.click("agents-hq");
      assert.ok(said().some(([, args]) => args?.pane === "hq-pane"));
    } else assert.match(text(page.at("agents-stand")), /No agents are running/);
    assert.equal(page.at("agents-view-steps"), null);
    assert.equal(page.at("agents-by-project"), null);
    page.click("agents-start");
    const menu = said().findLast(([id]) => id === "openOverlay")[1];
    assert.deepEqual([menu.mod, menu.props.tab], ["tc-menu", "new"]);
    assert.equal(
      said().some(([id]) => id === "tab.new"),
      false,
    );
  }
});

test("three jobs without a terminal count on Home and have names on Agents, even alongside cloud work", async () => {
  const alone = ["fix-totals", "export-orders", "receipt-copy"].map((name) => ({ name, project: "shop" })),
    cloud = [
      {
        id: "cloud-nav",
        name: "nav",
        cloud: true,
        stands: "working",
        url: "https://example.org/nav",
        repo: { repo: "billing" },
      },
    ],
    page = await mod(shared({ ...CLEAR, alone }, { ...work(), cloud }));
  host.state.shared["tc.projects"] = { active: ["shop", "billing"], of: {}, names: {}, spaces: {} };
  assert.match(text(page.at("agents-heading")), /3 in the background/);
  assert.doesNotMatch(text(page.at("page-rows")), /No agents/);
  page.show("agents");
  assert.match(text(page.at("agents-stand")), /3 working in the background/);
  assert.match(text(page.at("section-background")), /In the background ?3.*Fix totals.*Export orders.*Receipt copy/);
  assert.match(text(page.at("section-cloud")), /Cloud ?1/);
  assert.match(text(page.at("agents-cloud-nav")), /nav.*in billing/i);
  assert.ok(
    findAll(page.at("agents-cloud-nav"), (n) => n.tipLayer?.elementId === "agents-cloud-nav-project-tip").length,
  );
  let pressed;
  page.it.clicks.press = (row) => (pressed = row.id);
  page.click("agents-cloud-nav");
  assert.equal(pressed, "cloud-nav");
});

test("Finished today keeps each ended session once, newest first, and folds under running agents", async () => {
  const now = new Date(2026, 11, 24, 12).getTime(),
    close = (by, hour, repo = "shop") => ({
      by,
      id: `${by}-${hour}`,
      session: `ses_${by}`,
      closed: true,
      repo,
      at: new Date(now).setHours(hour),
      title: "Checked the invoice",
    }),
    sent = close("invoice-export", 9),
    entries = [{ ...sent, kind: "shipped", change: "fix(shop): correct the total", more: "", links: [] }],
    closes = [
      close("yesterday", -1),
      close("hq", 10),
      sent,
      close("invoice-export", 8),
      close("tax", 11, "billing"),
      close("check-orders", 10),
    ],
    at = async (agents = []) => {
      const page = await mod({
        page: "agents",
        now,
        entries,
        ...shared(CLEAR, work(agents), projects(["shop", "billing"], "shop", { names: { "check-orders": "shop" } })),
      });
      page.it.log.closes = closes;
      return page;
    };
  const page = await at();
  assert.match(
    text(page.at("section-finished")),
    /^Finished today2Check orders.*Checked the invoice.*10:00amInvoice export.*Correct the total.*9:00am$/,
  );
  page.click("finished-invoice-export-9");
  const { request } = await import("../shared/pages.js");
  assert.match(JSON.stringify(request()), /shipped\/invoice-export-9/);
  page.it.awake = 0;
  page.at("page-rows").handlers.on_mouse_move({}, page.cx);
  host.state.shared["tc.projects.only"] = "billing";
  assert.match(text(page.at("section-finished")), /^Finished today1Tax/);
  const busy = await at([agent("check-orders", "working"), agent("nav", "working")]);
  assert.equal(text(busy.at("section-finished")), "Finished today1");
  busy.click("agents-finished");
  assert.match(text(busy.at("section-finished")), /Invoice export/);
});

test("Finished today checks live terminals before the sidebar answers", async () => {
  const terminals = [
      { address: "t1", state: "live", name: "Export" },
      { address: "t2", state: "live", labels: { "tc.agent": "tax" } },
      { address: "t3", state: "exited", name: "receipt" },
    ],
    page = await mod({ page: "agents", terminals });
  page.it.log.closes = ["export", "tax", "receipt"].map((by) => ({ id: by, by, at: Date.now() }));
  assert.match(text(page.at("section-finished")), /^Finished today1Receipt/);
  const { handlers } = page.at("page-rows");
  handlers.on_mouse_move({}, page.cx);
  host.state.terminals = [];
  assert.match(text(page.at("section-finished")), /^Finished today1Receipt/);
  handlers.on_hover(false, page.cx);
  assert.match(text(page.at("section-finished")), /^Finished today3/);
});

test("Finished today checks the whole team even when their current project is hidden", async () => {
  const page = await mod({
    page: "agents",
    ...shared(
      { ...CLEAR, alone: [{ name: "returns", project: "billing" }] },
      { ...work([agent("export", "working")]), cloud: [{ name: "audit", repo: { repo: "billing" } }] },
      projects(["shop", "billing"], "shop"),
    ),
  });
  page.it.log.closes = ["export", "returns", "audit", "receipt"].map((by) => ({
    id: by,
    by,
    repo: "shop",
    at: Date.now(),
  }));
  assert.match(text(page.at("section-finished")), /^Finished today1Receipt/);
});

test("while the sidebar is hidden Activity still waits for the pointer to leave Agents", async () => {
  const page = await mod({ page: "agents", layout: { id: "root", children: [] } });
  page.draw();
  page.it.awake = 0;
  assert.match(text(page.at("agents-stand")), /sidebar/);
  page.at("page-rows").handlers.on_mouse_move({}, page.cx);
  page.it.log.closes = [{ id: "one", by: "receipt", at: Date.now(), title: "Checked the receipt" }];
  assert.equal(Boolean(page.at("section-finished")), false);
  page.at("page-rows").handlers.on_hover(false, page.cx);
  assert.match(text(page.at("section-finished")), /Receipt/);
});

test("a new background job and a finished session wait until the pointer leaves Agents", async () => {
  const page = await mod({ page: "agents", ...shared(CLEAR, work()) });
  page.it.awake = 0;
  page.at("page-rows").handlers.on_mouse_move({}, page.cx);
  host.state.shared[NEEDS] = { ...CLEAR, at: Date.now(), alone: [{ name: "nav", project: "shop" }] };
  page.it.log.closes = [{ id: "one", by: "receipt", at: Date.now(), title: "Checked the receipt" }];
  for (const id of ["background", "finished"]) assert.equal(page.at(`section-${id}`), null);
  page.at("page-rows").handlers.on_hover(false, page.cx);
  assert.match(text(page.at("section-background")), /Nav/);
  assert.equal(text(page.at("section-finished")), "Finished today1");
});

test("the line over the Agents page counts each under the heading it stands under", async () => {
  const { agentsLine } = await loadMod("tc-docs/home-needs.js"),
    all = [
      agent("new", "idle", { group: "idle" }),
      agent("seen", "idle", { group: "done" }),
      agent("old", "shipped", { group: "idle" }),
    ];
  assert.equal(agentsLine(work(all), true), "1 finished, 2 with nothing new");
});

test("those that work with no terminal are counted too, and none is said to run only when there are none of them either", async () => {
  const { agentsLine } = await loadMod("tc-docs/home-needs.js"),
    alone = [{ name: "tidy-cart", project: "shop" }],
    says = (all, page = false) => agentsLine({ ...work(all), alone }, page);
  assert.equal(says([]), "1 agent working in the background");
  assert.equal(says([], true), "1 working in the background");
  assert.equal(says([agent("a", "working")]), "1 agent working, 1 in the background");
});

test("what's in the cloud is known before your requests are, so it stands first and they don't push it along", async () => {
  const cloud = {
      id: "cloud-refund",
      cloud: true,
      name: "refund",
      url: "https://example.com/refund",
      stands: "blocked",
    },
    page = await mod({
      ...shared(asks([question("1")], { requests: [{ project: null }] }), { ...work(), cloud: [cloud] }),
      asked: [want(2, "needs-you", HOUR)],
    });
  assert.match(text(page.at("needs-under")), /in the cloud.*in your requests/);
});
test("under fewer cards than the headline counts, a line says how many are in your requests and goes to the first of them", async () => {
  const asked = [want(1, "needs-you", HOUR), want(2, "needs-you", HOUR), want(3, "working", HOUR)],
    look = (items, more) => mod({ ...shared(asks(items, { carded: [1], ...more }), work()), asked }),
    page = await look([question("1")], { requests: [{ project: null }] });
  assert.match(text(page.draw()), /2things need you/);
  assert.equal(cardsOf(page), "1");
  assert.equal(text(page.at("needs-requests")), "1 more in your requests");
  assert.ok(
    page.at("needs-under")?.calls.some(([name]) => name === "flex_wrap"),
    "in a narrow pane the next one goes under it, not off the page",
  );
  assert.equal(page.it.skeleton.sizes.get("needs")().rows[0].more, true, "and its loading bars have it");
  page.click("needs-requests");
  assert.deepEqual(said().at(-1), ["tc-docs.request=2"]);
  const all = await look([question("1")], { carded: [1, 2] });
  assert.equal(all.at("needs-requests"), null, "with a card for each there's none to find");
  const none = await look([], { requests: [{ project: null }, { project: null }], carded: [] });
  assert.equal(none.at("needs-requests"), null, "and with no card they come right under the headline");
});

test("Your requests leaves out what a card asks already, and lists the ones no card is about", async () => {
  const asked = [want(1, "needs-you", HOUR), want(2, "needs-you", HOUR), want(3, "working", HOUR)],
    look = async (needs, more) => titles(await mod({ ...shared({ ...CLEAR, ...needs }, work(), more), asked }));
  assert.deepEqual(await look({}), [2, 1, 3]);
  assert.deepEqual(await look({ carded: [1] }), [2, 3]);
  assert.deepEqual(
    await look({ carded: [1, 3] }),
    [2, 3],
    "one that's being worked on needs nothing of you, so it stays",
  );
  assert.deepEqual(await look({ carded: undefined }), [2, 1, 3], "from a sidebar that doesn't say yet");
  const only = await mod({ ...shared({ ...CLEAR, carded: [1] }, work()), asked: asked.slice(0, 1) });
  assert.deepEqual(titles(only), []);
  assert.match(text(only.at("section-asked")), /No other requests/);
});

test("the marks of Went wrong, To review and Unpushed start on their heading's edge, and the words beside them on one edge", async () => {
  const { ASK_WORDS, REACH } = await loadMod("tc-docs/home-style.js"),
    fail = {
      id: "failed-main",
      at: Date.now(),
      kind: "wrong",
      title: "CI failed on main",
      more: "",
      by: "",
      repo: "shop",
      links: [],
    },
    page = await mod({ ...shared(CLEAR, { ...work(), reviews: [review(1)] }), entries: [fail] }),
    // What a row's words start at, from the section's left edge: its own margin and padding, and its mark and the gap after it.
    startOf = (section, id) => {
      const row = page.at(id),
        out = findAll(page.at(section), (el) => style(el, "ml") < -REACH && find(el, id)).length;
      assert.equal(out, 0, `${id} hangs out of its column`);
      return style(row, "mx") + REACH + 14 + style(row, "gap");
    };
  assert.equal(startOf("section-wrong", "wrong-failed-main"), ASK_WORDS);
  assert.equal(startOf("section-reviews", "review-1"), ASK_WORDS);
  const two = [PR, { ...PR, id: "pr-2" }];
  page.at = (await mod(shared(CLEAR, work([], two)))).at;
  assert.equal(startOf("section-loose", "loose-pr"), ASK_WORDS);
  page.at = (await mod({ page: "agents", ...shared(CLEAR, work([], two)) })).at;
  assert.equal(startOf("section-loose", "loose-pr"), ASK_WORDS, "and on the Agents page");
});

test("the check of an all clear comes after the headline's words, so these start on the column's edge", async () => {
  const page = await mod(shared(CLEAR, work())),
    // Everything drawn there in order, from the outside in.
    all = findAll(page.at("section-needs"), () => true),
    words = all.findIndex((n) => n.kind !== "svg" && text(n) === "Nothing needs you" && !find(n, "all-clear")),
    check = all.findIndex((n) => n.kind === "svg");
  assert.ok(words > 0 && check > words, `words ${words}, check ${check}`);
  assert.equal(all.filter((n) => style(n, "left") < 0).length, 0);
});

test("a failed push is there until one passes, and anything else that went wrong for its day", async () => {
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
  const old = await mod({
    ...shared(CLEAR, work()),
    entries: [{ ...fail("x"), id: "limit-1", title: "The usage limit stopped work" }],
  });
  assert.equal(old.at("section-wrong"), null, "anything else is over with its day");

  // Right under what needs you, with its words whole.
  const long = "CI failed on an invoice that is sent again when the first one never reached the customer it was for",
    page = await mod({
      width: 1490,
      ...shared(asks([doc(1)]), work([agent("nav", "working")])),
      asked: [want(1, "working", HOUR)],
      entries: [fail("one", { title: long })],
    }),
    said = text(page.draw());
  assert.match(text(page.at("section-wrong")).replace(/\s+/g, " "), new RegExp(long));
  const places = ["Pick 1", "Went wrong", "Agents", "Your requests"].map((words) => said.indexOf(words));
  assert.ok(places[0] < places[1] && places[1] < Math.min(places[2], places[3]), `${places}`);
  assert.deepEqual(
    page.it.rings.at.parts,
    ["needs", "wrong", "agents", "asked"],
    "and it counts for where the rings under it are",
  );
});

test("how many agents work is beside the headline only where a copy of this repo hides the agents", async () => {
  const { SECTIONS } = await import("../mods/tc-docs/home-page.js"),
    { main } = SECTIONS,
    said = async () => text((await mod(shared(CLEAR, work([agent("nav", "working")])))).at("section-needs"));
  assert.doesNotMatch(await said(), /working/);
  SECTIONS.main = main.filter(({ name }) => name !== "agents");
  try {
    assert.match(await said(), /1 agent working/);
  } finally {
    SECTIONS.main = main;
  }
});

test("until it knows what needs you, Home says none of it, and only once it gives up that it can't tell", async () => {
  const size = { width: 1490, height: 1000 };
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
  const slow = await mod({ ...size, shared: {} });
  slow.draw();
  slow.it.skeleton.needsWait.bars = 1;
  assert.equal(slow.it.knowsNeeds(), false);
  slow.it.awake -= 5000;
  assert.equal(slow.it.knowsNeeds(), false, "it may still come");
  assert.ok(slow.at("needs-loading"));
  slow.it.skeleton.over = true;
  assert.match(text(slow.at("section-needs")), /^Can't tell what needs you/);
  slow.it.awake = Date.now();
  assert.match(text(slow.at("section-needs")), /^Can't tell what needs you/, "and it's no blank room on the way back");
});

test("a press in one section of Home draws that one at once, and the others with no news once the page is quiet", async () => {
  const crew = [agent("one", "working"), agent("two", "working")],
    page = await mod({
      asked: [{ number: 4, title: "Four", stands: "working", at: Date.now(), asked: Date.now(), links: [], id: "4" }],
      shared: { [NEEDS]: { at: Date.now(), ...CLEAR }, [WORK]: { at: Date.now(), ...work(crew) } },
    }),
    { it, docs, cx } = page;
  Object.defineProperty(docs.motion, "spent", { get: () => 0 }); // On a slow computer a draw goes on in the next.
  page.draw();
  page.draw();
  const { timer } = cx;
  let now = 0,
    waits = [];
  // Draws the page and says which sections were told to draw `ms` later, each of which does.
  const drawn = (ms) => {
    const until = now + ms;
    for (let due; (due = waits.filter(({ at }) => at <= until).sort((a, b) => a.at - b.at)[0]);) {
      waits = waits.filter((one) => one !== due);
      now = due.at;
      due.fn(cx);
    }
    now = until;
    const all = ["needs", "agents", "asked"].filter((id) => {
      const { shown, told, entity } = it.views.views.get(id);
      if (!notified.has(entity) || shown === told) return false;
      void entity[RAW].children;
      return true;
    });
    notified.clear();
    return all.join();
  };
  const notified = new Set(),
    { notify } = cx;
  Object.assign(cx, {
    notify: (one) => (one ? notified.add(one) : notify()),
    timer: { ...timer, after: (ms, fn) => waits.push({ at: now + ms, fn }) },
  });
  const press = (id) => {
    docs.render(cx);
    drawn(0); // Its own draw is over.
    it.within({ motion: it.views.views.get(id).motion }, {}).onPage(() => {});
    docs.render(cx);
  };
  try {
    press("asked");
    assert.equal(drawn(0), "asked", "what you pressed");
    assert.equal(drawn(180), "", "nobody waits for the others");
    docs.render(cx);
    assert.equal(drawn(180), "", "and another draw of the page has them wait on");
    assert.equal(drawn(420), "needs,agents,asked", "then each comes, a few at a time");
    press("asked");
    globalThis.tcTold.by.set(WORK, { at: Date.now() + 5, ...work([agent("one", "working")]) });
    docs.render(cx);
    assert.match(drawn(180), /agents/, "one that stopped is told at once");
  } finally {
    globalThis.tcTold.by.delete(WORK);
    Object.assign(cx, { notify, timer });
  }
});

test("the agents stand over your requests, whose list grows", async () => {
  const page = await mod({
    ...shared(CLEAR, work([agent("nav", "working")])),
    asked: [want(1, "working", HOUR), want(2, "next", HOUR)],
  });
  assert.match(text(page.draw()), /Agents.*Your requests/s);
});

test("what's kept of a late part for the next start has none of its words, and never stops the page", async () => {
  const at = Date.now(),
    entry = { id: "a", at, kind: "wrong", title: "Invoice export", more: "", by: "", repo: "site", links: [] },
    ask = { number: 1, at, title: "Move the invoices", more: "Tomorrow", stands: "working", by: "", links: [] },
    page = await mod({ ...shared(CLEAR, work()), now: at, entries: [entry], asked: [ask] });
  page.it.log.ready = true;
  page.it.log.made = await page.docs.activity.tell(page.it.log, { sleep: async () => {} });
  page.draw();
  // What comes out of the log.
  for (const name of ["asked", "wrong", "activity"])
    page.at(`late-${name}-words`).handlers.on_size_change({ height: 100 }, page.cx);
  page.docs.home.skeleton.tick();
  const kept = localStorage.getItem("home.shapes"),
    shapes = JSON.parse(kept);
  assert.ok(shapes[0][1].asked.rows.length && shapes[0][1].wrong.rows.length, "both are in it");
  assert.equal(shapes[0][1].activity.rows.length, 1);
  assert.doesNotMatch(kept, /invoice|tomorrow|site/i);

  shapes[0][1].asked.rows = [null];
  shapes[0][1].activity.rows[0].inset = -22;
  const { HomeSkeleton } = await loadMod("tc-docs/home-skeleton.js"),
    next = await mod(shared(CLEAR, work()));
  localStorage.setItem("home.shapes", JSON.stringify(shapes));
  next.it.log.ready = false;
  next.docs.home.skeleton = new HomeSkeleton();
  next.docs.home.skeleton.wait.bars = 1;
  assert.ok(next.at("late-asked"), "what another version kept");
  assert.equal(findAll(next.at("late-activity"), (row) => style(row, "pl") < 0).length, 0, "nor out in the margin");
  assert.equal(text(next.at("late-activity")), "Activity");
  assert.ok(findAll(next.at("late-activity"), (row) => style(row, "min_h") === 100).length);
  next.it.log.failed = true;
  assert.match(text(next.at("late-asked")), /Couldn't read these\. Trying again soon\./);
});

for (const [name, title] of [
  ["today", "Today"],
  ["asked", "Your requests"],
  ["board", "Your requests"],
])
  test(`Home with no saved sizes reserves ${name} before the log answers, then retires its bars`, async () => {
    const page = await mod({ ...shared(CLEAR, work()), width: 1500, height: 1000 });
    if (name === "board") page.click("asked-as-board");
    page.it.log.ready = false;
    const { wait } = page.it.skeleton,
      pending = [];
    const after = (ms, fn) => pending.push({ ms, fn });
    wait.start({ timer: { after } }, () => !page.it.log.ready);
    const advance = () => {
      const { ms, fn } = pending.shift();
      fn({ timer: { after }, notify() {} });
      return ms;
    };
    const first = page.at(`late-${name}`);
    assert.ok(first, `no room for ${name}`);
    assert.match(text(first), new RegExp(title));
    const height = style(first, "h");
    assert.ok(height > 0);
    assert.equal(page.at(`${name}-loading-pulse`), null);
    assert.equal(advance(), 400);
    advance();
    assert.ok(page.at(`${name}-loading-pulse`));
    assert.equal(style(page.at(`late-${name}`), "h") - page.it.skeleton.gap, height);
    page.it.log.ready = true;
    const timer = page.cx.timer;
    page.cx.timer = { ...timer, after };
    assert.equal(style(page.at(`late-${name}`), "h"), height + page.it.skeleton.gap);
    page.cx.timer = timer;
    assert.ok(wait.ends);
    for (let i = 0; i < 20 && wait.bars !== null && pending.length; i++) advance();
    assert.equal(page.at(`${name}-loading-pulse`), null);
    assert.match(text(page.draw()), new RegExp(title));
  });

test("a page with no side column holds no room for Today while the log is read, and one with it does", async () => {
  const kept = { today: { px: 120, rows: [{ lines: [90], end: 20, up: 4 }] } },
    late = async (width) => {
      const page = await mod({ ...shared(CLEAR, work()), width, height: 1000 }),
        { HomeSkeleton } = await loadMod("tc-docs/home-skeleton.js");
      localStorage.setItem("home.shapes", JSON.stringify([["900,300,,", kept]]));
      page.it.log.ready = false;
      page.docs.home.skeleton = new HomeSkeleton();
      page.docs.home.skeleton.wait.bars = 1;
      return page.at("late-today");
    };
  assert.ok(await late(1500));
  assert.equal(await late(700), null);
});

test("a part that never has its turn holds up the others' words for two seconds at most", async () => {
  const page = await mod(shared(CLEAR, work())),
    { skeleton } = page.it,
    timers = [],
    cx = { notify() {}, timer: { after: (ms, then) => timers.push([ms, then]) } };
  skeleton.wait.bars = 1;
  skeleton.wait.from = 0;
  const draw = () => {
    skeleton.look(true, cx);
    skeleton.due.add("asked");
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
      ({ repo, week }) => [repo, week],
    ),
    [
      ["site", [1, 0, 0, 0, 0, 0, 2]],
      ["app", [1, 0, 0, 0, 0, 0, 0]],
    ],
  );
  const page = await withCommits({ [day(0)]: { site: 2 } });
  page.it.log.pushes = pushes;
  assert.match(text(page.at("section-repos")), /^Reposlast 7 dayssiteapp\d/);
  page.click("project-app");
  assert.deepEqual(page.opened, ["https://github.com/x/app/actions/runs/1"]);
  assert.equal(page.at("project-site").handlers.on_click, undefined, "one with no run known opens nothing");
});

test("in a narrow pane a closed card has only its question, and the rest is on hover", async () => {
  const items = [question("1"), question("2", { title: "Which day goes on it?", doc: "Invoices" })],
    ends = async (width) => {
      const page = await mod({ ...shared(asks(items), work()), width });
      return text(findAll(page.draw(), (n) => /question 2.*-best$/.test(n.elementId ?? ""))[0]);
    };
  assert.equal(await ends(900), "Invoices");
  assert.equal(await ends(300), "");
});

test("a wrapping Home headline reads from its number, even with only the folded sidebar beside it", async () => {
  const page = await mod({ ...shared(asks([doc(1), doc(2)], { open: 25, requests: [{}] }), work()), width: 218 });
  assert.match(text(page.at("section-needs")), /^26 things need you/);
});

test("what stands beside a headline is on the line its letters stand on", async () => {
  const { onHeadline } = await loadMod("tc-docs/home-parts.js"),
    { div } = await import("gpui-kit"),
    up = (headline, size, tall) => style(onHeadline(div(), headline, size, tall), "bottom");
  // 30px letters stand 10.8 under the middle of 36, so 7.2 from its end, and 14px ones 5.46 from the end of 21.
  assert.ok(Math.abs(up(30, 14, 21) - (7.2 - 5.46)) < 1e-9);
  assert.equal(up(14, 14, 16.8), 0, "as big as it, it stays where it is");
});

test("how the agents stand goes under the page's name and its switch where the three don't fit on one line", async () => {
  const agents = [agent("docs", "blocked", {}), agent("nav", "wrong", {}), agent("live", "shipped", {})],
    beside = async (width) => {
      const page = await mod({ page: "agents", ...shared(CLEAR, work(agents, [PR])), width });
      return findAll(page.draw(), (n) => /^Agents(?=.)/.test(text(n)) && /Table$/.test(text(n))).at(-1);
    };
  assert.match(text(await beside(1200)), /^Agents1 needs you.*CardsStepsTable$/);
  assert.equal(
    text(await beside(640)),
    "AgentsStart an agentBy projectCardsStepsTable",
    "so the words have the page's full width",
  );
  assert.match(text(await beside(420)), /^Agents1 needs you.*Start an agentBy projectCardsStepsTable$/);
  assert.match(text(await beside(270)), /^Agents1 needs you.*CardsStepsTable$/, "one under the other");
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
  assert.equal(text(page.at("section-loose")), "Your PRs1Fix uploads#3 in review");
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

// A pull request that waits for your review.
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

test("under a pointer, the words over the cards change without the line beside them going under them or away", async () => {
  // How many lines are over the cards. One beside the headline takes none.
  const place = (page) => kids(kids(page.at("section-needs"))[0]).length;
  const agents = work([agent("a", "working")]),
    waits = { ...agents, reviews: [review(1), review(2)] },
    say = (needs, its) =>
      Object.assign(host.state.shared, { [NEEDS]: { at: Date.now(), ...needs }, [WORK]: { at: Date.now(), ...its } });
  // A longer headline, and a line that's over, since both were reviewed.
  for (const [needs, its] of [
    [asks([], { older: 3, went: ["question 1"] }), waits],
    [asks([question("1")]), agents],
  ]) {
    let moved = 0;
    for (let width = 340; width <= 700; width += 10) {
      const page = await mod({ code: "widths", width, ...shared(asks([question("1")]), waits) }),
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
  assert.equal(text(page.at("section-prs")), "Your PRs1Fix uploads#3 in review, by Fix");
  assert.equal(text(page.at("section-folder")), "Unpushed1app+3−1not committed, shared by Nav, Menu and 2 more");
  page.click("loose-app");
  assert.equal(windowOf(said().at(-1)), "nav");
});

test("Home lines up review waits and PR ages in the same units, even beside Fix it", async () => {
  const hours = (n) => Date.now() - n * 3600_000,
    reviews = [review(1, { asked: hours(3) }), review(2, { asked: hours(27), mine: false })],
    rows = [
      { ...PR, at: hours(27) },
      { ...FAILED, number: 4, at: hours(3) },
    ],
    page = await mod(shared(CLEAR, { ...work([], rows), reviews }));
  assert.equal(text(page.at("review-1")), `Part 1${text(page.at("loose-age-push-1"))}`);
  assert.equal(text(page.at("review-2")), `Part 2your team, ${text(page.at("loose-age-pr"))}`);
  assert.equal(text(page.at("loose-age-pr")), "1d");
  assert.match(text(page.at("loose-push-1")), /Fix it3h$/);
  for (const id of ["review-1", "review-2", "loose-pr", "loose-push-1"])
    assert.equal(icons(page.at(id)).at(-1), "arrow-up-right.svg");
});

test("Home shows the updated age even on a failed pull, with both times on hover", async () => {
  const dates = { at: Date.now() - 4 * 86400_000, opened: Date.now() - 10 * 86400_000 };
  for (const row of [PR, { ...FAILED, number: 3 }]) {
    const page = await mod(shared(CLEAR, work([], [{ ...row, ...dates }])));
    assert.match(text(page.at(`loose-${row.id}`)), /4d/);
    assert.equal(page.at(`loose-age-${row.id}`).tip, "Updated 4 days ago, opened 10 days ago");
  }
});

test("work no agent has is a line under the agents, on Home and on Agents, and opens where it is", async () => {
  for (const name of ["home", "agents"])
    for (const agents of [[agent("nav", "working")], []]) {
      const page = await mod({ page: name, ...shared(CLEAR, work(agents, [PR])) });
      assert.equal(text(page.at("section-loose")), "Your PRs1Fix uploads#3 in review", name);
      page.click("loose-pr");
      assert.deepEqual(page.opened, ["https://x/pull/3"]);
      assert.match(text(page.at("loose-pr")), /Opening…/, "or a browser behind the window looks like a dead click");
    }
});

test("dismissing a sign-out on Home takes effect even while the pointer holds the rows", async () => {
  const githubNotice = "Signed out of a GitHub server";
  const page = await mod(shared(CLEAR, { ...work(), githubNotice, signOut: Date.now() - 1000 }));
  page.it.awake = 0;
  page.at("page-rows").handlers.on_mouse_move({}, page.cx);
  assert.equal(page.it.heldRows.asks.githubNotice, githubNotice);
  page.click("github-notice-dismiss");
  assert.equal(text(page.at("section-reviews")), "");
});

test("Home shows the GitHub notice even without rows and with the sidebar open", async () => {
  const githubNotice = "Sign in with gh for reviews and PRs";
  const page = await mod({
    layout: { id: "root", children: [{ id: "sidebar", size: { px: 268 } }] },
    ...shared(CLEAR, { ...work(), githubNotice, listed: ["github-notice"] }),
  });
  assert.equal(text(page.at("section-reviews")), `To review${githubNotice}`);
  host.state.layout.children[0].size.px = 48;
  assert.equal(text(page.at("section-reviews")), `To review${githubNotice}`);
});

test("on Home a review and your own PR open Changes, with GitHub one press away", async () => {
  const url = "https://github.com/ada/shop/pull/",
    failed = { ...FAILED, number: 4, at: Date.now(), url: url + 4 },
    page = await mod(
      shared(CLEAR, { ...work([], [{ ...PR, url: url + 3 }, failed]), reviews: [review(1, { url: url + 1 })] }),
    ),
    { tellKept } = await loadMod("../shared/tell.js");
  tellKept("tc.checkouts", { "github.com/ada/shop": { folder: "/code/shop", on: null } });
  host.state.layout = { id: "root", children: [{ id: "panel", hidden: true }] };
  for (const [id, row, n] of [
    ["review-1", "review-1", 1],
    ["pr", "loose-pr", 3],
    [failed.id, `loose-${failed.id}`, 4],
  ]) {
    const was = changeShown();
    page.click(`github-${id}`);
    assert.equal(page.opened.at(-1), url + n);
    assert.deepEqual(changeShown(), was);
    page.click(row);
    assert.equal(changeShown().pull, url + n);
  }
  assert.equal(page.opened.length, 3);
});

test("pull requests that wait for your review come over your own on Home, say what the sidebar's do, and aren't there with none", async () => {
  const on = (reviews, more = {}) =>
    mod({ page: "home", ...shared(CLEAR, { ...work([agent("nav", "working")], [PR]), reviews }), ...more });
  for (const none of [[], undefined]) {
    const page = await on(none);
    assert.equal(page.at("section-reviews"), null);
    assert.doesNotMatch(text(page.at("page-home")), /to review/);
  }
  const page = await on([review(1)]),
    whole = text(page.at("page-home"));
  assert.equal(text(page.at("section-reviews")), "To review1Part 12d");
  assert.equal(page.at("reviews-heading").tip, undefined);
  assert.equal(page.at("reviews-label").tip, "Pull requests waiting for your review");
  assert.ok(whole.indexOf("To review") < whole.indexOf("Your PRs"));
  assert.match(whole, /Nothing needs you1 to review/, "or Home says all is clear over them");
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
    ["home", "cards", /^crew-(\w+)-place$/],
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
    // The table goes by its column, and the others by how each stands.
    const then = view === "table" && page !== "home" ? "dbc" : "dcb";
    assert.equal(listed(), then, `${page} ${view} once it has gone`);
  }
});

test("a card leaves out how its agent stands where the heading over it says that, and says it where it doesn't", async () => {
  const it = await mod({
      page: "agents",
      ...shared(CLEAR, work([agent("works", "working"), agent("ended", "done", { group: "working" })])),
    }),
    says = (id) => text(it.at(`face-${id}`));
  localStorage.setItem("agents.view", "cards");
  assert.doesNotMatch(says("works"), /Working/);
  assert.match(says("ended"), /Finished/, "it keeps its place under Working for a while");
});

test("the Agents page has every agent under a heading by how it stands, in the sidebar's order, also with only one group", async () => {
  // Shipped is what its work came to, and one whose helper needs you says so by its group alone.
  const all = [
      agent("done", "done", { group: "done" }),
      agent("live", "shipped", { group: "idle" }),
      agent("waits", "waiting", { group: "working" }),
      agent("helped", "working", { group: "blocked" }),
      agent("broke", "wrong", { group: "wrong" }),
      agent("works", "working"), // From a sidebar that says no group yet.
    ],
    heads = (it) => findAll(it.draw(), (n) => /^group-/.test(n.elementId ?? "")).map(text);
  for (const view of ["cards", "steps"]) {
    const it = await mod({ page: "agents", ...shared(CLEAR, work(all)) });
    localStorage.setItem("agents.view", view);
    assert.deepEqual(heads(it), ["Needs you1", "Went wrong1", "Working11waiting", "Finished1", "Nothing new1"], view);
    host.state.shared["tc.home.work"] = { at: Date.now(), ...work([agent("works", "working")]) };
    assert.deepEqual(heads(it), ["Working1"], view);
    // The ones that just finished stand there a while longer, and one that hasn't begun isn't one of them.
    const held = [
      agent("works", "working", { group: "working" }),
      agent("waits", "waiting", { group: "working" }),
      agent("over", "done", { group: "working" }),
      agent("seen", "idle", { group: "working" }),
      agent("live", "shipped", { group: "working" }),
      agent("new", "idle", { group: "working", isNew: true }),
    ];
    host.state.shared["tc.home.work"] = { at: Date.now(), ...work(held) };
    assert.deepEqual(heads(it), ["Working11waiting"], view);
    assert.equal(text(it.at("waits-working")), "1waiting", `${view}: at the row's end`);
    // One that has waited long has a heading of its own, also with nobody at work.
    host.state.shared["tc.home.work"] = { at: Date.now(), ...work([agent("waits", "waiting", { group: "waiting" })]) };
    assert.deepEqual(heads(it), ["Waiting1"], view);
    host.state.shared["tc.home.work"] = { at: Date.now(), ...work([agent("waits", "waiting", { group: "working" })]) };
    assert.deepEqual(heads(it), ["Working1waiting"], view);
  }
});

// "the spinners on the homepage are frozen" (Tommy, 12/25 and 12/30). In a view of its own a ring that turns has the whole page laid out at each step,
// so the Agents page draws them over its parts, as Home does.
test("each agent at work has one ring that turns in Cards, Steps and Table, over the parts and never in one", async () => {
  const { setStill } = await import("../shared/motion.js"),
    all = [
      agent("steps", "working"),
      agent("none", "working", { steps: null, since: Date.now() }),
      agent("over", "done"),
    ];
  for (const [view, width, rings] of [
    ["cards", 1490, 3],
    ["steps", 1920, 3],
    ["steps", 800, 3],
    ["table", 1920, 2], // The finished one has a check there.
  ]) {
    const page = await mod({ page: "agents", ...shared(CLEAR, work(all)), width, height: 1800 }),
      { turns } = page.it,
      said = () => `${view} at ${width}`;
    localStorage.setItem("agents.view", view);
    page.draw();
    const sizes = (el) => findAll(el, (n) => n.handlers?.on_size_change && /^tail-/.test(n.elementId ?? ""));
    for (const part of turns?.at.parts ?? []) turns.tall.set(part, 300);
    const tails = sizes(page.draw());
    assert.equal(tails.length, view === "cards" ? 1 : 0, said());
    for (const el of tails) {
      assert.match(el.elementId, /^tail-\d+-/, "Herdr says no size for an id it knew before a reload");
      el.handlers.on_size_change({ width: 60 }, page.cx);
    }
    turns?.look(page.cx);
    const drawn = page.draw(),
      spun = turning(drawn).turns;
    assert.deepEqual(spun.map(({ at, within }) => [at.startsWith("turns-") || at, within]).length, 2, said());
    assert.deepEqual(dear(drawn), [], said());
    // The rows of a wide Steps table reach past the page's column, and their rings with them.
    if (view === "steps" && width === 1920) assert.equal(turning(find(drawn, "steps-wide")).turns.length, 2);
    assert.equal(ringsIn(drawn), rings, `${said()}: one an agent, so no still one under those that turn`);
    setStill(true);
    try {
      turns?.look(page.cx);
      const still = page.draw();
      assert.deepEqual(turning(still).turns, [], `${said()}: with less motion`);
      assert.equal(ringsIn(still), rings, said());
    } finally {
      setStill(false);
    }
  }
});

// The heading is a view of its own, and a row's own `cx` draws only the row.
test("a press on the Agents page's heading draws the whole page", async () => {
  const page = await mod({ page: "agents", ...shared(CLEAR, work([agent("works", "working")])) });
  let ran = 0;
  page.it.onPage = (press) => {
    ran++;
    press(page.cx);
  };
  for (const id of ["agents-view-steps", "agents-by-project"]) {
    const before = ran;
    page.click(id);
    assert.ok(ran > before, id);
  }
});

test("a card on the Agents page is as wide as ever when an agent changes group", async () => {
  const widths = async (...groups) => {
    const it = await mod({
      page: "agents",
      ...shared(CLEAR, work(groups.map((group, i) => agent(`a${i}`, group, { group })))),
    });
    localStorage.setItem("agents.view", "cards");
    return groups.map((_, i) => style(it.at(`agent-a${i}-card`), "w"));
  };
  const together = await widths("working", "working");
  assert.ok(together[0] > 0);
  assert.deepEqual(await widths("working", "done"), together);
});

test("in the Steps view an agent that needs you, or went wrong, has a red name, as in the sidebar", async () => {
  const it = await mod({
    page: "agents",
    ...shared(
      CLEAR,
      work([agent("asks", "blocked"), agent("open", "working", { needs: true }), agent("works", "working")]),
    ),
  });
  localStorage.setItem("agents.view", "steps");
  const page = it.draw(),
    color = (id) => style(find(page, `name-${id}`), "text_color");

  assert.equal(color("asks"), color("open"));
  assert.notEqual(color("asks"), color("works"));
});

test("Home keeps reviews and both pages keep PRs with the sidebar open, folded or hidden", async () => {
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
  assert.match(text(page.at("section-needs")), /1 to review/, "still counted beside the headline");
  for (const id of ["home", "agents"]) {
    page.show(id);
    for (const more of [{}, { size: { px: 48 } }, { hidden: true }]) {
      host.state.layout = side(more);
      // To review belongs to Home. Agents has your own PRs under the sessions.
      assert.equal(has(), `${id === "home"},true,true`, `${id} ${JSON.stringify(more)}`);
    }
  }
});

test("a pointer that stops on Home draws the page again only for rows that changed meanwhile", async () => {
  const page = await mod(shared(CLEAR, work([agent("a", "working"), agent("b", "working")])));
  page.draw();
  const stops = () => {
    page.it.awake = 0;
    page.at("page-rows").handlers.on_mouse_move({}, page.cx);
    page.it.minute = Math.floor(Date.now() / 60_000);
    const before = page.drew();
    page.it.heldRows.at -= 6000;
    page.it.tick(page.cx, "home", page.it.motion ?? {}, true);
    assert.equal(page.it.heldRows.asks, null);
    return page.drew() - before;
  };
  assert.equal(stops(), 0);
  page.it.awake = 0;
  page.at("page-rows").handlers.on_mouse_move({}, page.cx);
  host.state.shared[WORK] = { at: Date.now(), ...work([agent("b", "working")]) };
  assert.ok(stops() > 0);
});

test("the agents' table is in its new order once the pointer stops or leaves, whatever it's sorted by", async () => {
  const has = (a, b) => [
      agent("a", "working", { context: { percent: a } }),
      agent("b", "working", { context: { percent: b } }),
    ],
    page = await mod({ page: "agents", ...shared(CLEAR, work(has(10, 50))) });
  localStorage.setItem("agents.view", "table");
  localStorage.setItem("agents.sort", "context down");
  const listed = () =>
    [...new Set(findAll(page.draw(), (n) => /^work-\w$/.test(n.elementId ?? "")).map((n) => n.elementId.at(-1)))].join(
      "",
    );
  for (const lets of [
    () => {
      page.it.heldRows.at -= 6000;
      page.it.tick(page.cx, "agents", page.it.motion ?? {}, true);
    },
    () => page.at("page-rows").handlers.on_hover(false, page.cx),
  ]) {
    host.state.shared[WORK] = { at: Date.now(), ...work(has(10, 50)) };
    assert.equal(listed(), "ba");
    page.it.awake = 0;
    page.at("page-rows").handlers.on_mouse_move({}, page.cx);
    host.state.shared[WORK] = { at: Date.now(), ...work(has(90, 50)) };
    assert.equal(listed(), "ba", "not under the pointer");
    page.it.minute = Math.floor(Date.now() / 60_000);
    page.it.staleDrawn = page.it.isStale();
    const before = page.drew();
    lets();
    assert.ok(page.drew() > before, "or nothing shows it until the next news");
    assert.equal(listed(), "ab");
  }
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

test("the plan's use isn't on Home, which still counts what a budget is at, for the ring at the sidebar's foot", async () => {
  const live = (labels) => ({ address: "k1", state: "live", cwd: "/code", program: { agent: true }, labels }),
    soon = Math.floor(Date.now() / 1000) + 9000,
    look = async (labels, more = {}) => {
      const page = await mod({
        ...shared(CLEAR, work(), more),
        terminals: [live(labels)],
        execs: { "token-spend": { dollars: 200 } },
      });
      page.tick();
      await page.settle();
      assert.equal(page.at("section-usage"), null);
      return { counted: page.asked.some(([name]) => name === "token-spend"), spent: saidNow["tc.home.spent"] };
    };
  assert.equal(
    (await look({ limits: `5h:81:${soon}` }, { "tc.home.budget": 250 })).counted,
    false,
    "its limits say more",
  );
  assert.equal((await look({ model: "Opus" })).counted, false, "no budget, so nothing is read");
  const { spent } = await look({ model: "Opus" }, { "tc.home.budget": 250 });
  assert.deepEqual([spent.every, spent.dollars], ["week", 200]);
  assert.ok(Date.now() - spent.at < 10_000, "with when, for a card that says it's from another day");
});

const DAY = 86_400_000;
test("Home opens Activity at one of today's five newest stories, or earlier work for a quiet project", async () => {
  const { request } = await import("../shared/pages.js"),
    now = new Date(2026, 11, 23, 15).getTime(),
    entries = Array.from({ length: 8 }, (_, i) => ({
      ...tookIn(i, now - (i === 7 ? DAY : i * 60_000)),
      by: `desk-${i || 1}`,
      repo: i === 7 ? "billing" : "shop",
    })),
    page = await mod({ now, entries, ...shared(CLEAR, work(), projects(["billing", "shop"])) });
  page.it.log.made = await page.docs.activity.tell(page.it.log, { sleep: async () => {} });
  const shown = () =>
    findAll(page.at("section-activity"), (n) => /^activity-went-\d+$/.test(n.elementId ?? "")).map((n) => n.elementId);
  assert.deepEqual(
    shown(),
    [0, 2, 3, 4, 5].map((i) => `activity-went-${i}`),
  );
  for (const id of ["agents-more", "activity-more"]) {
    assert.ok(page.at(id), id);
    assert.notEqual(style(page.at(id), "opacity"), 0, id);
  }
  page.click("activity-went-2");
  assert.equal(request().activity.id, "went-2");
  page.click("activity-more");
  assert.equal(page.docs.active, "activity");
  page.show("home");
  host.state.shared["tc.projects.only"] = "billing";
  assert.deepEqual(shown(), ["activity-went-7"]);
});

test("an empty Agents section still opens Agents", async () => {
  const page = await mod(shared(CLEAR, work()));
  page.click("agents-more");
  assert.equal(page.docs.active, "agents");
});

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
    assert.equal(text(page.at("commits-more")), "Analytics");
    let onPage = 0;
    page.it.onPage = (press) => {
      onPage++;
      press(page.cx);
    };
    page.click("commits-more");
    assert.equal(onPage, 1, "the link in the grid's own view tells the page to draw");
    assert.equal(page.docs.active, "analytics");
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
  const { ansi, colors } = JSON.parse(readFileSync(new URL(`../themes/${name}.json`, import.meta.url), "utf8"));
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
        for (const id of [`day-${dayOf(Date.now())}`, "needs-doc 1-card", "crew-done-face"])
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

// The last look was an hour ago.
const LOOKED = { "home.looked": JSON.stringify({ since: Date.now() - HOUR, at: Date.now() }) },
  titles = (page) =>
    findAll(page.at("section-asked"), (n) => /^asked-\d+$/.test(n.elementId ?? "")).map((n) =>
      Number(n.elementId.slice(6)),
    ),
  unread = { isNews: () => false, isNew: () => false },
  // Groups opened by hand, for what a row in one of them does.
  opened = (...ids) => ({
    "home.groups": JSON.stringify(ids.map((id) => [id, { open: true, more: 20, at: Date.now() }])),
  });
test("a request that needs you is counted with the cards over it, and by itself with none there", async () => {
  const asking = [want(1, "needs-you", HOUR, { more: "Do it" })],
    says = async (needs) =>
      text((await mod({ ...shared(needs, work()), asked: asking, height: 2100 })).at("section-asked"));
  assert.match(await says(asks([doc(1), doc(2)], { open: 3 })), /Also needs you/);
  assert.match(await says({ ...CLEAR, open: 1, quiet: null }), /TimelineNeeds you/);
});

// What a page put off, run at once, like the end of a fold.
const waited = (page) => {
  const due = [];
  page.cx.timer.after = (_ms, then) => due.push(then);
  return () => {
    for (let i = 0; i < 4; i++) for (const then of due.splice(0)) then(page.cx);
    page.draw();
  };
};
// Until something shows, for what reads a real file first: a slow computer takes longer for that than any number of turns.
const looked = async (page, isOver) => {
  for (const began = performance.now(); !isOver() && performance.now() - began < 5000;) {
    await new Promise((done) => setTimeout(done, 2));
    await page.settle();
  }
};
// The time of an Undo goes by, and what was pressed is saved.
const clock = Date.now;
afterEach(() => {
  Date.now = clock;
  // The next fake window isn't a reload of a text box left focused in this one.
  const typing = globalThis[Symbol.for("tc.typing")]?.["tc-docs"];
  if (typing) Object.assign(typing, { box: null, left: null });
});
const undoOver = async (page, finish, ms = 9000) => {
  const was = Date.now;
  Date.now = () => was() + ms;
  finish();
  await page.settle();
  page.draw();
};

async function withIdeas(count, state = {}) {
  const home = tempFolder("ideas-"),
    dir = `${home}/.local/state/activity`,
    now = Date.now();
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    `${dir}/${dayOf(now)}.jsonl`,
    Array.from({ length: count }, (_, i) =>
      JSON.stringify({
        id: `idea-${i}`,
        idea: "open",
        title: `Offer ${i}`,
        more: "One trip",
        at: new Date(now - 1000 + i).toISOString(),
      }),
    ).join("\n") + "\n",
  );
  return homePage({
    home,
    height: 2100,
    now,
    readTextFile: async (path) => {
      try {
        return readFileSync(path, "utf8");
      } catch {
        return null;
      }
    },
    ...shared(CLEAR, work()),
    ...state,
  });
}
test("no ideas leaves no section; ten show only the newest three until a week goes by", async () => {
  assert.equal((await withIdeas(0)).at("section-ideas"), null);
  const page = await withIdeas(10);
  assert.deepEqual(text(page.at("section-ideas")).match(/Offer \d/g), ["Offer 9", "Offer 8", "Offer 7"]);
  later(7 * 24 * HOUR, () => assert.equal(page.at("section-ideas"), null));
});
test("an idea leads its row in the page's own ink, with why it's worth it quieter after it", async () => {
  const page = await withIdeas(1),
    [title, why] = ["idea-0-title", "idea-0-why"].map((id) => page.at(id));
  assert.deepEqual([text(title), text(why)], ["Offer 0", "One trip"]);
  assert.notEqual(style(title, "text_color"), style(why, "text_color"));
  assert.match(text(page.at("ideas-heading")), /^Ideas$/, "headed as every other section is");
  const offer = page.at("idea-0");
  assert.ok(
    offer.calls.some(([name]) => name === "flex_wrap"),
    "a reason with no room beside the idea goes under it",
  );
  const [start, skip] = ["start", "skip"].map((as) => style(page.at(`idea-0-${as}`), "text_color"));
  assert.equal(skip, style(why, "text_color"), "Skip is as quiet as the reason");
  assert.notEqual(start, skip, "and Start is what's offered");
});
test("an idea never counts in Home's headline", async () => {
  const page = await withIdeas(1);
  assert.ok(page.at("idea-0-start"));
  assert.match(text(page.at("section-needs")), /Nothing needs you/);
});
test("an idea never enters Needs you or the request lanes", async () => {
  const page = await withIdeas(1);
  assert.ok(page.at("idea-0-skip"));
  assert.equal(page.it.log.asks.length, 0);
  assert.doesNotMatch(text(page.at("section-asked")), /Needs you|Offer 0/);
});
test("Skip has Undo and Start waits for it before sending anything", async () => {
  const calls = [],
    page = await withIdeas(4, {
      exec: async (_node, [, cmd, action, id]) => {
        if (cmd === "idea") calls.push([action, id]);
        return { code: 0, stdout: "", stderr: "" };
      },
    }),
    finish = waited(page);
  page.click("idea-3-skip");
  page.at("idea-3-undo").handlers.on_click({ click_count: 2 }, page.cx);
  assert.ok(page.at("idea-3-undo"), "a double click on Skip leaves Undo available");
  assert.equal(style(page.at("idea-3-pressed"), "h"), 28, "what it says stands level with the idea and Undo");
  page.click("idea-3-undo");
  page.at("idea-3-start").handlers.on_click({ click_count: 2 }, page.cx);
  assert.deepEqual(pressed(), [], "a double click on Undo doesn't start the idea");
  page.click("idea-3-start");
  page.at("idea-3-undo").handlers.on_click({ click_count: 2 }, page.cx);
  page.it.list.settled.sendAll(page.cx, () => () => {});
  assert.ok(pressed()[0].until > Date.now(), "Send all in the Inbox cannot shorten Home's Undo");
  assert.deepEqual(calls, []);
  await undoOver(page, finish);
  assert.deepEqual(calls, [["start", "idea-3"]]);
  assert.ok(page.at("idea-0-skip"));
});

test("a failed Skip brings the same offer back with both controls", async () => {
  const page = await withIdeas(1, { exec: async () => ({ code: 1, stdout: "", stderr: "disk full" }) });
  const finish = waited(page);
  page.click("idea-0-skip");
  assert.ok(page.at("idea-0-undo"));
  await undoOver(page, finish);
  await looked(page, () => !pressed().length);
  assert.equal(text(page.at("section-ideas")), "IdeasOffer 0One tripStartSkip");
});

test("an opened request names Ideas and shows the original reason once", async () => {
  const at = Date.now() - HOUR;
  const page = await mod({
    ...shared(CLEAR, work()),
    asked: asksOf([
      {
        id: "ask-1",
        ask: "next",
        at,
        asked: at,
        title: "Sort",
        said: "Sort · One trip from tomorrow",
        more: "One trip from tomorrow",
        offer: "idea-1",
      },
    ]),
    localStorage: opened("next"),
  });
  page.click("asked-1");
  const words = text(page.at("asked-1"));
  assert.match(words, /Started from Ideas/);
  assert.equal(words.match(/One trip/g)?.length, 1);
  assert.ok(page.at("asked-1-next"), "the original reason doesn't schedule the request");
});

test("your requests stand under where they stand, what's new first in each, and aren't there with none kept", async () => {
  assert.match(text((await mod(shared(CLEAR, work()))).at("section-asked")), /Nothing you asked for yet/);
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
  assert.deepEqual(titles(page), [4, 5, 8, 7, 3], "one you only just asked isn't news, and what you've seen is closed");
  const { askedIn } = await loadMod("tc-docs/home-asked.js"),
    groups = (asks, firsts = {}) =>
      askedIn(asks, { looked: unread, atWork: new Set(["nav", "hq"]) }, firsts).map(({ name, many, shown }) => [
        name,
        many,
        shown.length,
      ]);
  assert.deepEqual(groups(list, { "needs-you": 2, new: 3, working: 1 }), [
    ["Needs you", 1, 1],
    ["Working", 3, 1],
    ["Not started", 1, 0],
    ["Finished", 3, 0],
  ]);
  assert.deepEqual(
    groups([want(1, "working", 1000), want(2, "working", 1000)], { working: 1 }),
    [["Working", 2, 2]],
    "an open group never holds back just one",
  );
  // Once the sidebar has said who is at work, only those sessions count toward Working.
  assert.deepEqual(
    askedIn(list, { looked: unread, atWork: new Set(["nav", "hq"]) }, {})
      .map(({ name, many, side }) => [name, many, side])
      .slice(1, 3),
    [
      ["Working", 3, 0],
      ["Not started", 1, 0],
    ],
  );
  assert.deepEqual(
    askedIn(
      [...list, want(9, "working", 3 * HOUR, { by: "tax" })],
      { looked: unread, atWork: new Set(["tax"]) },
      { working: 1 },
    )
      .filter(({ id }) => id === "working")
      .map(({ many, side, shown }) => [many, side, shown.map(({ number }) => number)]),
    [[1, 0, [9]]],
    "with only the ones that move in sight",
  );
  const late = { ...want(8, "live", HOUR), went: Date.now() - 72 * HOUR };
  assert.deepEqual(groups([late, want(9, "live", 80 * HOUR)]), [["Finished", 2, 0]], "noted again today");
  assert.deepEqual(groups([want(1, "next"), want(2, "next")]), [["Not started", 2, 0]]);
  assert.deepEqual(groups([want(1, "next")]), [["Not started", 1, 0]], "closed with just one too");
  const soon = new Date(Date.now() + 5 * 24 * HOUR);
  assert.deepEqual(
    groups([
      want(1, "next", HOUR, { more: `After a week of counting, on ${soon.getMonth() + 1}/${soon.getDate()}` }),
      want(2, "next"),
      want(3, "answered", 0),
      want(4, "answered", 72 * HOUR),
      want(5, "live", 0),
    ]),
    [
      ["Not started", 2, 0],
      ["Finished", 3, 0],
    ],
  );
});

test("a thousand requests are sorted into their groups without reading their words again in each draw", async () => {
  const { askedIn } = await loadMod("tc-docs/home-asked.js"),
    soon = new Date(Date.now() + 5 * 24 * HOUR),
    waits = { more: `Starts on ${soon.getMonth() + 1}/${soon.getDate()}, after the first week of it` },
    all = Array.from({ length: 1000 }, (_, i) =>
      want(i + 1, i % 2 ? "next" : "live", i * 60_000, i % 10 === 1 ? waits : { more: "What came of it, in a line" }),
    ),
    many = () => askedIn(all, { looked: unread }, {}).map(({ id, many, side }) => [id, [many, side]]),
    { exec } = RegExp.prototype;
  let reads = 0;
  RegExp.prototype.exec = function (words) {
    reads++;
    return exec.call(this, words);
  };
  try {
    const first = many(),
      once = reads;
    assert.deepEqual(new Map(first).get("next"), [500, 100]);
    assert.ok(once > 0 && once <= 1200, `${once} reads for 500 that could wait`);
    const from = performance.now();
    for (let i = 0; i < 20; i++) assert.deepEqual(many(), first);
    assert.equal(reads, once, "the day one waits for is kept with it");
    const each = (performance.now() - from) / 20;
    assert.ok(each < 20, `${each.toFixed(1)}ms a draw`);
    all[1] = { ...all[1], more: "Nothing to wait for any more" };
    assert.deepEqual([new Map(many()).get("next"), reads > once], [[500, 99], true], "till its words change");
    const said = want(1, "next", 0, { title: "Do it tomorrow" }),
      later = said.at + 48 * HOUR,
      isLater = (ask) => askedIn([ask], { looked: unread }, {}, new Map(), later)[0].side > 0;
    assert.deepEqual(
      [isLater(said), isLater({ ...said, at: later })],
      [false, true],
      "or it's said again on another day",
    );
  } finally {
    RegExp.prototype.exec = exec;
  }
});

test("a closed request is one line, and one that needs you says what to do without a press", async () => {
  const page = await mod({
      ...shared({ ...CLEAR, atWork: ["nav"] }, work()),
      asked: [
        want(1, "needs-you", 2 * HOUR, { more: "Pick a or b. Then it goes live" }),
        want(2, "working", 2 * HOUR, { by: "nav", more: "Half of it is in" }),
        want(3, "not-doing", 3 * HOUR, { more: "Slower" }),
        want(4, "answered", 3 * HOUR, { more: "Yes" }),
      ],
      height: 2100,
    }),
    row = (n) => text(page.at(`asked-${n}`));
  assert.match(row(1), /^Ask 1\d+:\d\d[ap]mPick a or b\.Then it goes live$/);
  assert.match(row(2), /^Ask 2Nav\d+:\d\d[ap]m$/, "its heading says the rest");
  page.click("asked-group-finished");
  assert.match(row(3), /^Ask 3Not doing/);
  assert.match(row(4), /^Ask 4Yes\d/, "a small one says its answer");
});

test("a day's small things are one quiet line at its end in Finished, which opens to each with what came of it", async () => {
  const page = await mod({
      ...shared(CLEAR, work()),
      localStorage: LOOKED,
      asked: [
        want(1, "done", 26 * HOUR, {
          title: "Make the USB drive work",
          more: "It's FAT32 now. The car reads it.",
          by: "usb",
        }),
        want(2, "live", 27 * HOUR),
        want(3, "answered", 28 * HOUR, { title: "Can oat milk be frozen?", more: "Yes, for six months." }),
        want(4, "done", 29 * HOUR, { title: "Free up some disk space" }),
        want(5, "done", 30 * HOUR, { links: ["https://example.com/doc"] }),
        want(6, "done", 100 * HOUR, { title: "Rename the photos" }),
      ].map((ask) => ({ ...ask, at: Date.now() - 2 * HOUR })), // Updated today, grouped by the day each finished.
      height: 2100,
    }),
    line = () =>
      findAll(page.at("section-asked"), (n) => /^asked-small-[-\d]+$/.test(n.elementId ?? "")).map((n) => n.elementId);
  assert.match(text(page.at("asked-group-finished")), /Finished6/, "each of them counts");
  page.click("asked-group-finished");
  assert.deepEqual(titles(page), [2, 5, 6], "one alone on its day has its own row");
  assert.match(text(page.at("asked-6")), /^Rename the photosDone/);
  const [id, ...others] = line();
  assert.deepEqual(others, []);
  assert.equal(
    text(page.at(id)),
    "3 small thingsMake the USB drive work\u2003Can oat milk be frozen?\u2003Free up some disk space",
  );
  page.click(id);
  assert.deepEqual(titles(page), [2, 5, 1, 3, 4, 6]);
  assert.match(text(page.at("asked-1")), /^Make the USB drive workIt's FAT32 now\d/);
  assert.match(text(page.at("asked-3")), /^Can oat milk be frozen\?Yes, for six months\d/);
  page.click("asked-1");
  assert.match(text(page.at("asked-1")), /The car reads it/, "a press opens it like any other");
  page.click(id);
  page.it.views.views.get("asked").motion.folds.clear(); // It has folded away.
  assert.deepEqual(titles(page), [2, 5, 6]);
  page.click(id);
  assert.doesNotMatch(text(page.at("asked-1")), /The car reads it/, "and it's shut with the line");
});

test("a small thing opened from the search stands by itself, and is back in its line once it's shut", async () => {
  const small = (number, hours) =>
      want(number, "answered", hours * HOUR, { at: Date.now() - 2 * HOUR, title: `Small ${number}`, more: "Yes." }),
    page = await mod({
      ...shared(CLEAR, work()),
      localStorage: LOOKED,
      asked: [small(1, 26), small(2, 27), small(3, 28)],
      height: 2100,
    }),
    quick = { ...page.cx, sleep: async () => {} };
  quick.spawn = (fn) => void fn(quick);
  page.it.rings.places = () => (page.it.rings.aimAt = 900);
  page.it.openAsk(2, quick, { goes: async () => {} });
  assert.deepEqual(titles(page), [2]);
  await page.settle();
  assert.deepEqual(titles(page), [2]);
  assert.ok(page.it.list.open.has(2));
  page.click("asked-group-finished-more");
  assert.deepEqual(titles(page), [2], "the others stay in their line");
  assert.match(text(page.at("section-asked")), /2 small things/);
  page.click("asked-2");
  page.it.views.views.get("asked").motion.folds.clear();
  assert.deepEqual(titles(page), []);
  assert.match(text(page.at("section-asked")), /3 small things/);
});

test("a small thing that's news has a row of its own until you've seen it", async () => {
  const page = await mod({
    ...shared(CLEAR, work()),
    localStorage: LOOKED,
    asked: [1, 2, 3].map((n) => want(n, "answered", 60_000 * n, { more: "Yes." })),
    height: 2100,
  });
  assert.deepEqual(titles(page), [1, 2, 3]);
  assert.match(text(page.at("asked-1")), /Answered/);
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
  assert.doesNotMatch(text(page.at("asked-34")), /Because/);
  page.click("asked-34");
  assert.match(text(page.at("asked-34")), /Because of 34/);
  assert.doesNotMatch(text(page.at("asked-33")), /Because/);
  page.click("asked-34");
  rows.views.get("asked-34").motion.folds.clear(); // It has folded away.
  assert.doesNotMatch(text(page.at("asked-34")), /Because/);

  page.click("asked-34");
  page.click("asked-34-drop");
  assert.match(text(page.at("asked-34")), /Because of 34.*Not needed, saving in a moment.*Undo/, "it's open as it was");
  assert.equal(rows.views.has("asked-34"), false, "the list has it until it's gone");
  page.click("asked-34-undo");
  assert.match(text(page.at("asked-34")), /Because of 34/);
  assert.doesNotMatch(text(page.at("asked-34")), /Undo/);

  page.show("agents");
  page.draw();
  page.show("home");
  page.click("asked-group-next");
  finish();
  page.draw();
  assert.equal(page.at("asked-34"), null);
  assert.equal(rows.views.size, 0);
});

test("a change in the sections above the viewport leaves the same line at the top", async () => {
  const page = await mod({ ...shared(CLEAR, work()), asked: [want(1, "next")] }),
    scroll = page.it.scrolls.get("home");
  Object.assign(scroll, { y: 800, viewport: 400, content: 1400 });
  const above = () => page.at("above-requests");
  above().handlers.on_size_change({ height: 450 }, page.cx);
  const before = above();
  before.handlers.on_size_change({ height: 530 }, page.cx);
  assert.equal(scroll.offset().y, 880);
  assert.equal(style(page.at("stays-down"), "top"), 880);
  scroll.y = 880;
  above().handlers.on_size_change({ height: 450 }, page.cx);
  assert.equal(scroll.offset().y, 800);
  scroll.y = 0;
  above().handlers.on_size_change({ height: 530 }, page.cx);
  assert.equal(scroll.offset().y, 0);
});

test("a second change above the reader adds to the scroll still on its way", async () => {
  const page = await mod({ ...shared(CLEAR, work()), asked: [want(1, "next")] }),
    scroll = page.it.scrolls.get("home"),
    resize = (height) => page.at("above-requests").handlers.on_size_change({ height }, page.cx);
  Object.assign(scroll, { y: 800, viewport: 400, content: 1400 });
  resize(450);
  resize(480);
  assert.equal(scroll.offset().y, 830);
  resize(510);
  assert.equal(scroll.offset().y, 860);
  assert.equal(style(page.at("stays-down"), "top"), 860);
  resize(450);
  assert.equal(scroll.offset().y, 800);
  assert.equal(page.at("stays-down"), null, "opposite changes cancel before Herdr scrolls");
  scroll.y = 900;
  assert.equal(scroll.offset().y, 900);
});

for (const height of [510, 450]) {
  test(`two sizes before the next draw count only the change from 450 to ${height}`, async () => {
    const page = await mod({ ...shared(CLEAR, work()), asked: [want(1, "next")] }),
      scroll = page.it.scrolls.get("home"),
      size = () => page.at("above-requests").handlers.on_size_change;
    Object.assign(scroll, { y: 800, viewport: 400, content: 1400 });
    size()({ height: 450 }, page.cx);
    const hear = size();
    hear({ height: 480 }, page.cx);
    hear({ height }, page.cx);
    assert.equal(scroll.offset().y, 800 + height - 450);
  });
}

test("a draw before the page hears from a row already has the scroll for the height it uses", async () => {
  const page = await mod({ ...shared(CLEAR, work()), asked: [want(1, "next")] }),
    scroll = page.it.scrolls.get("home"),
    tasks = [];
  Object.assign(scroll, { y: 800, viewport: 400, content: 1400 });
  page.it.onPage = (task) => tasks.push(task);
  const resize = (height) => page.at("above-requests").handlers.on_size_change({ height }, page.cx);
  resize(450);
  resize(480);
  assert.equal(style(page.at("stays-down"), "top"), 830);
  resize(510);
  for (const task of tasks) task(page.cx);
  assert.equal(scroll.offset().y, 860);
});

test("an idle hour across midnight keeps the requests in sight through news above them and a session coming and going", async () => {
  const start = new Date(2026, 11, 27, 23, 30).getTime(),
    asked = Array.from({ length: 20 }, (_, n) =>
      want(n + 1, "next", 1000, { asked: start - 60000, at: start - 1000, went: start - 1000 }),
    ),
    page = await mod({ ...shared(CLEAR, work()), asked, now: start, window: { visible: true, active: true } }),
    scroll = page.it.scrolls.get("home"),
    rings = page.it.rings;
  Object.assign(scroll, { y: 800, viewport: 400, content: 1400 });
  let now = start;
  Date.now = () => now;
  page.it.list.hand.open("next", { all: true });
  const layout = () => {
    const el = page.draw();
    assert.ok(find(el, "asked-12"), `request missing at ${now - start}`);
    const { heights, laid } = rings.parts.get("asked");
    for (const ask of asked) heights.set(`asked-${ask.number}`, 28);
    for (const { id } of laid)
      heights.set(id, id === "asked-group-next" ? 44 + asked.filter((a) => a.stands === "next").length * 28 : 72);
    for (const part of rings.at.parts)
      rings.tall.set(part, part === "asked" ? 28 + laid.reduce((n, { id }) => n + heights.get(id), 0) : 160);
    return el;
  };
  for (let second = 0; second <= 3600; second++) {
    now = start + second * 1000;
    const agents = second >= 30 && second < 120 ? [agent("nav", "working")] : [];
    host.state.shared = shared(CLEAR, work(agents)).shared;
    if (second === 60) Object.assign(asked.at(-1), { stands: "done", at: now, went: now });
    page.it.tick(page.cx, "home", page.docs.motion, true);
    if (second % 30) continue;
    const el = layout();
    if (second === 0) find(el, "above-requests").handlers.on_size_change({ height: 160 }, page.cx);
    if (second === 60) {
      const above = find(el, "above-reading");
      assert.ok(above, "new group above the viewport is measured before it can move the visible rows");
      find(el, "above-requests").handlers.on_size_change({ height: 130 }, page.cx);
      above.handlers.on_size_change({ height: 72 }, page.cx);
      assert.equal(scroll.offset().y, 814, "a question shrank 30px and a 72px group replaced a 28px row");
      scroll.y = 814;
    }
    assert.equal(scroll.offset().y, second < 60 ? 800 : 814);
    if (second >= 60) assert.ok(find(el, "asked-group-new"), "ten minutes on Home isn't ten minutes away");
  }
  now += 601000;
  page.it.tick(page.cx, "home", page.docs.motion, true);
  assert.equal(find(layout(), "asked-group-new"), null);
  const above = find(layout(), "above-reading");
  assert.ok(above);
  above.handlers.on_size_change({ height: 0 }, page.cx);
  assert.equal(scroll.offset().y, 742, "a group removed above the reader gives back its height");
});

test("Home and Activity flag a failed first read without losing the list from before the update", async (t) => {
  t.after(() => ["TC_CARRIES_ON", "tcCarriesOn", "TC_LOG_CODE"].forEach((key) => delete globalThis[key]));
  Object.assign(globalThis, { TC_CARRIES_ON: true, TC_LOG_CODE: "before" });
  const { it, cx } = await mod({ ...shared(CLEAR, work()), asked: [want(7, "working")] });
  // Node shares the imported reader between both copies of Docs. Start with an empty cache as a changed reader does.
  it.log.held.worked.clear();
  it.log.picture = { ...it.log.picture, said: { ...it.log.picture.said, asks: it.log.asks } };
  globalThis.TC_LOG_CODE = "after";
  const { default: Docs } = await loadMod("tc-docs/main.js"),
    next = new Docs();
  next.init(null, { ...cx, spawn() {} });
  Object.assign(next, { width: 1490, height: 1800 });
  const { log } = next.activity,
    draw = () => next.render(cx);
  assert.ok(find(draw(), "asked-7"));
  assert.equal(find(draw(), "activity-stale"), null);
  log.fails(true, cx);
  assert.ok(find(draw(), "asked-7"));
  assert.ok(find(draw(), "activity-stale"), "Home warns that the list is old");
  next.showPage("activity", cx);
  assert.ok(find(draw(), "activity-stale"), "Activity warns too");
  await log.load({ ...cx, sleep: async () => {}, spawn() {} });
  assert.equal(log.asks.length, 0);
  log.fails(false, cx);
  assert.equal(find(draw(), "activity-stale"), null);
  next.showPage("home", cx);
  assert.ok(!find(draw(), "asked-7"), "the fresh read replaced the old list");
});

test("the Working heading and request have turning rings after each refresh and reader reload", async (t) => {
  t.after(() => ["TC_CARRIES_ON", "tcCarriesOn", "TC_LOG_CODE"].forEach((key) => delete globalThis[key]));
  Object.assign(globalThis, { TC_CARRIES_ON: true, TC_LOG_CODE: "before" });
  const asked = [want(3, "working", HOUR, { by: "nav" })],
    page = await mod({
      ...shared({ ...CLEAR, atWork: ["nav"] }, work([agent("nav", "working")])),
      asked,
      height: 1800,
    }),
    { cx } = page;
  const check = (docs) => {
    const { home } = docs,
      { rings } = home;
    home.onPage = (press) => press(cx);
    for (const ms of [0, 1000, 30000, 60000, 180000, 1800000])
      later(ms, () => {
        host.state.shared[WORK].at = host.state.shared[NEEDS].at = Date.now();
        home.tick(cx, "home", docs.motion, true);
        assert.ok(find(docs.render(cx), "asked-3"), `missing after ${ms}ms`);
        for (const part of rings.at.parts) rings.tall.set(part, 160);
        const { laid, heights } = rings.parts.get("asked");
        for (const { id } of laid) heights.set(id, 72);
        heights.set("asked-3", 28);
        rings.look(cx);
        const el = docs.render(cx);
        for (const id of ["asked-group-working", "asked-3"]) assert.ok(find(el, `turns-${id}`), `${id} at ${ms}ms`);
      });
  };
  check(page.docs);
  // The fake log supplies its requests through a getter. Give the reload the same completed read.
  page.it.log.picture.said.asks = asked;
  for (const code of ["before", "after"]) {
    globalThis.TC_LOG_CODE = code;
    const { default: Docs } = await loadMod("tc-docs/main.js"),
      next = new Docs();
    next.init(null, cx);
    Object.assign(next, { width: 1490, height: 1800 });
    check(next);
  }
});

test("each request at work turns its ring beside its own row in the Timeline and List, never over the day that stays on top", async () => {
  const now = Date.now(),
    days = 48 * HOUR,
    at = (number, stands, asked) => want(number, stands, HOUR, { by: "nav", asked }),
    asked = [at(1, "working", now), at(2, "working", now - 1000), at(3, "working", now - days)],
    page = await mod({
      ...shared({ ...CLEAR, atWork: ["nav"] }, work([agent("nav", "working")])),
      asked,
      height: 1800,
    }),
    { rings, list } = page.it,
    PAD = 4,
    LINE = 20,
    ROW = 2 * PAD + LINE,
    HEAD = ROW,
    APART = 16;
  page.draw();
  list.turn(1, true); // The open one has air over it, and is over the others.
  page.click("asked-as-timeline");
  page.draw();
  for (const part of rings.at.parts) rings.tall.set(part, 160);
  const { laid, heights } = rings.parts.get("asked"),
    rowsOf = (day) => (day === 0 ? [1, 2] : [3]),
    high = { 1: ROW + 100, 2: ROW, 3: ROW },
    dayIds = laid.map(({ id }) => id).filter((id) => id.startsWith("asked-day-"));
  assert.equal(dayIds.length, 2);
  for (const [n, rows] of [rowsOf(0), rowsOf(1)].entries())
    heights.set(dayIds[n], APART + HEAD + rows.reduce((sum, number) => sum + high[number], 0));
  for (const number of [1, 2, 3]) heights.set(`asked-${number}`, high[number]);
  rings.tall.set("asked", 1000);
  const ups = () => {
    rings.look();
    return Object.fromEntries(rings.on.filter(({ key }) => /^asked-\d/.test(key)).map(({ key, up }) => [key, up]));
  };
  // From the part's end up to the middle of each row's first line. The page ends a row's padding early.
  const below = (...rows) => rows.reduce((sum, number) => sum + high[number], 0) - PAD - PAD - LINE / 2,
    older = heights.get(dayIds[1]);
  assert.deepEqual(ups(), {
    "asked-1": older + below(1, 2) - 4,
    "asked-2": older + below(2),
    "asked-3": below(3),
  });

  // In a short window, scrolled till the second row is under the day's name that stays at the top, its ring holds still there.
  const scroll = page.it.scrolls.get("home"),
    on = () => ups() && rings.on.map(({ key }) => key);
  rings.at.top = 20;
  const second = rings.endOf("asked") - ups()["asked-2"]; // Its middle, from the window's top.
  scroll.y += second - (HEAD + 8);
  assert.ok(on().includes("asked-2"), "clear of the name it turns");
  scroll.y += 12;
  assert.ok(!on().includes("asked-2") && on().includes("asked-3"), "under it, it doesn't");
  // The page's scroll bar says nothing as it's dragged, so the name, which Herdr asks for on each frame, has the rings looked at.
  scroll.y -= 12;
  assert.ok(on().includes("asked-2"));
  const names = () => findAll(page.draw(), (el) => el.arg?.id === "asked-day-in-sight")[0].arg,
    due = [],
    frame = names();
  rings.at.top = 20; // A draw puts it back.
  page.cx.timer.after = (_ms, then) => due.push(then);
  rings.waits = Infinity;
  scroll.y += 12;
  frame.renderRange({ start: 0, end: 1 });
  due.splice(0).forEach((then) => then(page.cx));
  assert.ok(!rings.on.some(({ key }) => key === "asked-2"), "and it holds still under the name with nothing else said");

  scroll.y = 0;
  page.click("asked-as-list");
  page.draw();
  for (const part of rings.at.parts) rings.tall.set(part, 160);
  const list_ = rings.parts.get("asked");
  for (const { id } of list_.laid) list_.heights.set(id, 200);
  for (const number of [1, 2, 3]) list_.heights.set(`asked-${number}`, ROW);
  assert.deepEqual(Object.keys(ups()).sort(), ["asked-1", "asked-2", "asked-3"]);
});

test("a request that's being worked on is drawn again once its session has something on", async () => {
  const program = { name: "Claude Code", icon: "icons/claude.svg", agent: true },
    asked = Array.from({ length: 24 }, (_, i) => want(i + 1, "working", 2 * HOUR, { by: "nav" })),
    page = await mod({
      ...shared({ ...CLEAR, atWork: ["nav"] }, work()),
      asked,
      height: 900,
      terminals: [{ address: "nav", name: "nav", state: "live", program, labels: {} }],
    }),
    finish = waited(page);
  page.click("asked-group-working-more");
  finish();
  page.draw();
  const { rows } = page.it.views.views.get("asked").motion,
    look = () => {
      page.draw();
      return rows.draws.get("asked-9").look;
    },
    at = look();
  assert.ok(at);
  host.state.shared = { ...host.state.shared, "tc.side.animals": { nav: "wolf" } };
  assert.notEqual(look(), at);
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

test("folding Working at the end keeps the same heading under the next press", async () => {
  const page = await mod({
      ...shared({ ...CLEAR, atWork: ["nav"] }, work()),
      asked: [want(1, "needs-you"), ...[2, 3].map((n) => want(n, "working", HOUR, { by: "nav" })), want(4, "next")],
      height: 1080,
    }),
    finish = waited(page),
    scroll = page.it.scrolls.get("home"),
    bottom = () => style(page.at("page-content"), "min_h") ?? 0;
  Object.assign(scroll, { viewport: 960, content: 1300, y: 340 });
  assert.deepEqual(titles(page), [1, 3, 2]);
  page.click("asked-group-working");
  finish();
  assert.deepEqual(titles(page), [1]);
  // Herdr clamps y to the last screen of the shortened page. The two rows took 56px.
  assert.equal(Math.max(scroll.content - 56, bottom()) - scroll.viewport, scroll.y);
  page.click("asked-group-working");
  finish();
  assert.deepEqual(titles(page), [1, 3, 2]);
  assert.equal(page.it.list.open.size, 0);
  page.at("page-rows").handlers.on_size_change({ height: scroll.content }, page.cx);
  assert.equal(bottom(), 0);
  scroll.y = 180;
  page.at("asked-group-working-folded").handlers.on_size_change({ height: 56 }, page.cx);
  page.click("asked-group-working");
  finish();
  assert.equal(bottom(), 0, "there is already enough room below this group");
});

test("two groups folding together can use up the room below the screen", async () => {
  const page = await mod({
      ...shared({ ...CLEAR, atWork: ["nav"] }, work()),
      asked: [1, 2].map((n) => want(n, "working", HOUR, { by: "nav" })).concat(want(3, "next"), want(4, "next")),
      localStorage: opened("next"),
    }),
    finish = waited(page),
    scroll = page.it.scrolls.get("home");
  Object.assign(scroll, { viewport: 900, content: 1280, y: 300 });
  for (const id of ["next", "working"])
    page.at(`asked-group-${id}-folded`).handlers.on_size_change({ height: 56 }, page.cx);
  page.click("asked-group-next");
  assert.equal(style(page.at("page-content"), "min_h"), undefined);
  page.click("asked-group-working");
  finish();
  assert.deepEqual(titles(page), []);
  assert.equal(style(page.at("page-content"), "min_h"), 1200);
});

test("the room a fold needs goes as you scroll away and doesn't follow another layout", async () => {
  const asked = [want(1, "next"), want(2, "next"), want(3, "next")],
    page = await mod({ ...shared(CLEAR, work()), asked, localStorage: opened("next") }),
    finish = waited(page),
    scroll = page.it.scrolls.get("home"),
    bottom = () => style(page.at("page-content"), "min_h"),
    close = () => {
      Object.assign(scroll, { viewport: 900, content: 1200, y: 278 });
      page.click("asked-group-next");
      finish();
      assert.equal(bottom(), 1178, "only as far as the last visible pixel");
    };
  close();
  page.at("page-rows").handlers.on_size_change({ height: 1116 }, page.cx);
  const area = findAll(page.draw(), (n) => n.elementId === "page-home" && n.handlers.on_scroll_wheel)[0],
    before = page.drew();
  area.handlers.on_scroll_wheel({}, page.cx);
  scroll.y -= 20;
  finish();
  assert.ok(page.drew() > before, "scrolling asks for a new page height");
  assert.equal(bottom(), 1158, "even a small scroll takes back that much");
  scroll.y = 200;
  page.tick();
  assert.equal(bottom(), undefined, "the scroll bar can go back to the real end");
  page.click("asked-group-next");
  finish();
  close();
  page.docs.height -= 200;
  assert.equal(bottom(), undefined, "a shorter window has its own end");
  page.click("asked-group-next");
  finish();
  close();
  page.click("asked-as-timeline");
  assert.equal(bottom(), undefined);
});

test("a fold can't leave an old scroll limit when the list is replaced", async () => {
  const asked = [want(1, "next"), want(2, "next")],
    page = await mod({ ...shared(CLEAR, work()), asked, localStorage: opened("next") }),
    finish = waited(page),
    scroll = page.it.scrolls.get("home");
  Object.assign(scroll, { viewport: 900, content: 1200, y: 300 });
  page.click("asked-group-next");
  finish();
  assert.equal(style(page.at("page-content"), "min_h"), 1200);
  asked.splice(0, asked.length, want(3, "next"), want(4, "next"));
  assert.deepEqual(titles(page), []);
  assert.equal(style(page.at("page-content"), "min_h"), undefined);
});

test("reversing a fold keeps the same requests, but another project has its own scroll limit", async () => {
  const page = await mod({
      ...shared(CLEAR, work(), projects(["shop", "billing"], null, { names: { nav: "shop", export: "billing" } })),
      asked: [want(1, "next", HOUR, { by: "nav" }), want(2, "next", HOUR, { by: "export" })],
      localStorage: opened("next"),
    }),
    finish = waited(page),
    scroll = page.it.scrolls.get("home");
  Object.assign(scroll, { viewport: 900, content: 1200, y: 300 });
  const press = () => page.click("asked-group-next");
  press();
  press();
  finish();
  assert.deepEqual(titles(page), [2, 1]);
  press();
  finish();
  assert.equal(text(page.at("asked-group-next")), "Not started2");
  assert.equal(style(page.at("page-content"), "min_h"), 1200);
  host.state.shared["tc.projects.only"] = "shop";
  assert.equal(style(page.at("page-content"), "min_h"), undefined);
  assert.equal(text(page.at("asked-group-next")), "Not started1");
  press();
  finish();
  assert.deepEqual(titles(page), [1]);
});

test("with less motion, a second press restores the group and its natural scroll limit", async () => {
  const { setStill } = await import("../shared/motion.js");
  setStill(true);
  try {
    const page = await mod({
        ...shared(CLEAR, work()),
        asked: [want(1, "next"), want(2, "next")],
        localStorage: opened("next"),
      }),
      scroll = page.it.scrolls.get("home"),
      bottom = () => style(page.at("page-content"), "min_h");
    Object.assign(scroll, { viewport: 900, content: 1200, y: 300 });
    page.click("asked-group-next");
    assert.deepEqual(titles(page), []);
    assert.equal(bottom(), 1200);
    page.at("page-rows").handlers.on_size_change({ height: 1144 }, page.cx);
    page.click("asked-group-next");
    assert.deepEqual(titles(page), [2, 1]);
    page.at("page-rows").handlers.on_size_change({ height: 1200 }, page.cx);
    assert.equal(bottom(), undefined);
  } finally {
    setStill(false);
  }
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
  assert.equal(page.at("new-asked-group-next"), null, "new words for one nobody started aren't news");
  page.click("asked-group-next");
  assert.equal(many(), 20);
  assert.equal(page.at("new-asked-group-next"), null);
  assert.equal(text(page.at("asked-group-next-more")), "Show 20 of 28 more");
  page.click("asked-group-next-more");
  assert.equal(text(page.at("asked-group-next-more")), "Show 8 more");
  page.click("asked-group-next-more");
  assert.deepEqual([many(), page.at("asked-group-next-more")], [48, null]);
  finish();
  page.click("asked-2");
  page.click("asked-group-next");
  assert.deepEqual(
    [many(), page.at("asked-group-next-more")],
    [Math.ceil(900 / 28), null],
    "as many as can be in sight fade",
  );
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
    { looked: unread },
    {},
  );
  assert.equal(all.next, 21, "and never one left over");
});

test("what finished while you were away is in a group of its own, and what you've read of it stays there until you've been away again", async () => {
  const its = [1, 2, 3, 4, 5].map((n) => want(n, n > 3 ? "answered" : "live", n * 60_000)),
    old = want(9, "live", 72 * HOUR, { at: Date.now() - 60_000 }), // Noted again just now.
    page = await mod({
      ...shared(CLEAR, work()),
      localStorage: LOOKED,
      asked: [...its, old, want(8, "live", 3 * HOUR)],
      height: 1080,
    });
  assert.equal(text(page.at("asked-group-new")), "New since you looked6Mark all as seen");
  assert.equal(text(page.at("asked-group-finished")), "Finished1", "each is in one group only");
  assert.deepEqual(titles(page), [1, 9, 2, 3, 4, 5]);
  assert.match(text(page.at("asked-1")), /Live/, "its heading doesn't say which it is");
  assert.match(text(page.at("asked-4")), /Answered/);
  assert.equal(page.at("asked-8"), null, "you saw that one");
  const finish = waited(page),
    dots = () => findAll(page.at("asked-group-new"), (el) => /^new-/.test(el.elementId ?? "")).length;
  assert.equal(dots(), 1);
  page.click("asked-group-new");
  finish();
  assert.deepEqual([titles(page), dots()], [[], 1], "closed by hand, the dot that is its mark says it once");
  page.click("asked-group-new");
  finish();
  page.click("asked-1");
  assert.equal(page.at("new-asked-1"), null);
  assert.ok(titles(page).includes(1), "it doesn't go from under your hand");
  page.it.looked.it = { since: Date.now(), at: Date.now() };
  assert.equal(page.at("asked-group-new"), null);
  assert.equal(text(page.at("asked-group-finished")), "Finished7");
  assert.deepEqual(titles(page), [], "once you've been away it's all closed");
});

test("the timeline has everything you asked under its day, with its hour last, and stays the view you left", async () => {
  const needs = { ...asks([doc(1)], { open: 1 }), carded: [1] },
    asked = [
      want(1, "needs-you", HOUR, { asked: Date.now() - 1 * HOUR, more: "Do it" }), // A card at the top asks it.
      want(2, "live", 2 * HOUR, {
        asked: Date.now() - 2 * HOUR,
        said: "Stop the menu jumping",
        more: "It stays put now.",
      }),
      want(3, "not-doing", HOUR, { asked: Date.now() - 24 * HOUR }),
      want(4, "working", HOUR, { asked: Date.now() - 25 * HOUR }),
    ],
    page = await mod({ ...shared(needs, work()), localStorage: LOOKED, asked, height: 1080 });
  assert.equal(page.at("asked-1"), null, "the list leaves that one to its card");
  page.click("asked-as-timeline");
  assert.equal(localStorage.getItem("home.asked"), "timeline");
  assert.equal(page.at("asked-group-working"), null);
  const all = text(page.at("section-asked")),
    at = asked.map(({ title }) => all.indexOf(title));
  assert.deepEqual(
    at,
    at.toSorted((a, b) => a - b),
    "newest first",
  );
  assert.ok(!at.includes(-1), all);
  assert.match(all, /Today2.*Yesterday2/);
  assert.match(text(page.at("asked-2")), /^Ask 2\d+:\d\d[ap]m$/, "its hour, with nothing said twice");
  assert.ok(style(page.at("asked-2-when"), "justify_end"));
  page.click("asked-2");
  assert.match(
    plain(page.at("asked-2")),
    /You asked.*Stop the menu jumping.*It stays put now\./,
    "the list's own card",
  );
  page.click("asked-before");
  assert.deepEqual(titles(page), [3, 4]);
  assert.match(text(page.at("asked-date-button")), /Yesterday/);
  page.click("asked-after");
  assert.deepEqual(titles(page), [1, 2, 3, 4]);
  page.it.openAsk(2, page.cx);
  assert.deepEqual(titles(page), [1, 2, 3, 4], "one opened from elsewhere is in sight, open");
});

test("one opened from the search opens its group only as far as it, and the page goes to it", async () => {
  const page = await mod({
      ...shared(CLEAR, work()),
      localStorage: LOOKED,
      asked: Array.from({ length: 60 }, (_, i) => want(i + 1, "live", 2 * HOUR + i * 60_000)),
      height: 1080,
    }),
    { rings, list } = page.it,
    went = [],
    quick = { ...page.cx, sleep: async () => {} };
  quick.spawn = (fn) => void fn(quick);
  // How tall a row is only Herdr can say.
  rings.places = () => (rings.aimAt = 900);
  page.it.openAsk(30, quick, { goes: async (_scroll, top) => went.push(top) });
  assert.deepEqual(titles(page).length, 30, "the ones after it stay folded away");
  assert.match(text(page.at("asked-group-finished-more")), /^Show 20 of 30 more/);
  assert.ok(list.open.has(30));
  await page.settle();
  assert.deepEqual([went, list.aim.number], [[540], 30], "once, a third down the 1080px page, still following it");
  page.it.releaseRequest();
  assert.equal(list.aim, null);
});

test("a request opened on Home closes the picture covering it", async () => {
  const page = await mod({ ...shared(CLEAR, work()), asked: [want(7, "next")] });
  page.docs.openImage({ path: "docs-images/a.png", size: { width: 800, height: 600 } });
  assert.ok(page.docs.zoomed);
  page.docs.runCommand("request=7", page.cx);
  assert.equal(page.docs.zoomed, null);
  assert.ok(page.at("asked-7"));
});

test("a settled jump gives the page back to normal scroll anchoring", async () => {
  const page = await mod({ ...shared(CLEAR, work()), asked: [want(1, "next")] });
  const due = [];
  page.cx.timer.after = (ms, then) => {
    if (ms >= 1000) due.push(then);
  };
  page.it.rings.places = () => (page.it.rings.aimAt = 900);
  page.it.openAsk(1, quickOf(page));
  page.draw();
  await page.settle();
  assert.ok(page.it.list.aim);
  for (const then of due) then(page.cx);
  assert.equal(page.it.list.aim, null);
  assert.equal(page.it.rings.follow, null);
});

test("a scroll bar drag wins over a late change above a Search result", async () => {
  const page = await mod({ ...shared(CLEAR, work()), asked: [want(1, "next")] }),
    { rings } = page.it,
    scroll = page.it.scrolls.get("home");
  Object.assign(scroll, { y: 0, viewport: 700, content: 6000 });
  let at = 900;
  rings.places = () => {
    rings.aimAt = at;
    return [];
  };
  page.it.openAsk(1, quickOf(page), {
    goes: async (s, top) => {
      s.y = top;
    },
  });
  page.draw();
  await page.settle();
  assert.ok(scroll.y > 0);
  scroll.y = 3000;
  rings.look(page.cx);
  at += 80;
  rings.look(page.cx);
  await page.settle();
  assert.equal(scroll.y, 3000);
  assert.equal(page.it.list.aim, null);
});

test("a request sent before the tab comes forward survives ticks behind another tab", async () => {
  const page = await mod({ ...shared(CLEAR, work()), asked: [want(7, "next")] });
  host.state.focused = { tab: "t2", pane: "p9" };
  const scroll = page.it.scrolls.get("home");
  Object.assign(scroll, { viewport: 700, content: 6000 });
  page.it.rings.places = () => {
    page.it.rings.aimAt = 1800;
    return [];
  };
  page.docs.runCommand("request=7", page.cx);
  assert.equal(page.it.list.aim?.number, 7);
  page.draw();
  page.it.rings.look(page.cx);
  assert.equal(page.docs.glide.goal, null);
  page.soon();
  page.it.away(page.docs.motion, page.cx);
  assert.equal(page.it.list.aim?.number, 7);
  host.state.focused = { tab: "t1", pane: "p1" };
  page.draw();
  page.it.rings.look(page.cx);
  await page.settle();
  assert.ok(page.docs.glide.goal > 0);
  page.it.away(page.docs.motion, page.cx);
  assert.equal(page.it.list.aim, null);
});

test("when a question gets a card, a request opened by hand is not repeated below", async () => {
  const page = await mod({
    ...shared(asks([doc(1)], { carded: [1] }), work()),
    localStorage: LOOKED,
    asked: [want(1, "needs-you"), want(2, "next")],
  });
  page.it.list.turn(1, true);
  assert.equal(Boolean(page.at("asked-1")), false);
});

test("a tall Search result fits under the bar even if it needs more than two thirds", async () => {
  const page = await mod({ ...shared(CLEAR, work()), height: 375, asked: [want(1, "next")] });
  page.draw();
  const { rings } = page.it;
  rings.aimAt = 900;
  for (const height of [280, 600]) {
    rings.aimHeight = height;
    const y = 900 - page.it.placeOf({ number: 1 }).top;
    assert.ok(y > 32 + 8, "the title clears the header and its fade");
    if (height === 280) assert.ok(y + height <= 375);
    else assert.ok(y < 90);
  }
});

test("Search opens the request itself even when its question has a card above the list or board", async () => {
  for (const view of ["list", "board"]) {
    const page = await mod({
      ...shared(asks([doc(1)], { carded: [1] }), work()),
      localStorage: { ...LOOKED, "home.asked": view },
      asked: [want(1, "needs-you"), want(2, "next")],
    });
    page.it.openAsk(1, page.cx);
    assert.ok(page.at("asked-1"), view);
    assert.equal(localStorage.getItem("home.asked"), view);
  }
});

test("Search distinguishes the destination from other open rows until the reader takes over", async () => {
  const page = await mod({ ...shared(CLEAR, work()), asked: [want(1, "next"), want(2, "next")] });
  page.it.list.turn(1, true);
  page.it.openAsk(2, page.cx);
  const fill = (n) => style(page.at(`asked-${n}`), "bg");
  assert.notEqual(fill(1), fill(2));
  page.docs.key({ key: "down" }, page.cx);
  assert.equal(fill(1), fill(2));
});

test("Search still lands when the first measurement comes after the page stopped drawing", async () => {
  const page = await mod({ ...shared(CLEAR, work()), asked: [want(1, "next")] }),
    { rings } = page.it,
    went = [];
  let at = null;
  rings.places = () => {
    rings.aimAt = at;
    return [];
  };
  page.it.openAsk(1, quickOf(page), { goes: async (_scroll, top) => went.push(top) });
  page.draw();
  await page.settle();
  assert.deepEqual(went, []);
  at = 1900;
  rings.look(page.cx);
  await page.settle();
  assert.equal(went.length, 1);
});

test("a Search landing follows late sections until a wheel or press, even during the first measurements", async () => {
  for (const event of ["on_scroll_wheel", "on_mouse_down"]) {
    const page = await mod({ ...shared(CLEAR, work()), asked: [want(1, "next"), want(2, "next")] }),
      { rings } = page.it,
      went = [],
      quick = quickOf(page),
      go = (number) => page.it.openAsk(number, quick, { goes: async (_scroll, top) => went.push(top) });
    const interrupt = () => {
      const area = findAll(page.draw(), (n) => n.elementId === "page-home" && n.handlers.on_scroll_wheel)[0];
      area.handlers[event]({}, page.cx);
    };
    let at = 900;
    rings.places = () => {
      rings.aimAt = at;
      return [];
    };
    go(1);
    page.draw();
    await page.settle();
    const first = went[0];
    at += 500;
    rings.look(page.cx);
    await page.settle();
    assert.deepEqual(went, [first, first + 500], "an earlier section grew after the first jump");
    interrupt();
    at += 300;
    rings.look(page.cx);
    go(2);
    interrupt();
    await page.settle();
    assert.equal(went.length, 2, event);
  }
});

test("Back and Forward restore the place and group on a Home already open when Search picked a request", async () => {
  const page = await mod({
      ...shared(CLEAR, work()),
      localStorage: LOOKED,
      asked: Array.from({ length: 111 }, (_, i) => want(i + 1, "next")),
    }),
    { docs, it, cx } = page,
    scroll = it.scrolls.get("home");
  Object.assign(scroll, { y: 240, content: 6000, viewport: 700 });
  page.click("asked-group-next");
  it.list.hand.closed("next");
  docs.past.push("~/docs/before.md");
  docs.takes({ page: "home", request: { number: 75 } }, cx);
  assert.ok(titles(page).includes(75));
  scroll.y = 2700;
  host.state.shared["tc.docs.moved"] = { "~/docs/before.md": "~/docs/after.md" };
  docs.followMoved();
  assert.ok(docs.past.includes("~/docs/after.md"));
  docs.go("back", cx);
  assert.equal(docs.glide.goal, 240);
  assert.ok(!titles(page).includes(75));
  scroll.y = 240;
  docs.go("forward", cx);
  assert.equal(docs.glide.goal, 2700);
  assert.ok(titles(page).includes(75));
});

test("one hundreds of rows down opens on its day in the timeline, for that look alone", async () => {
  const page = await mod({
    ...shared(CLEAR, work()),
    localStorage: LOOKED,
    asked: Array.from({ length: 500 }, (_, i) =>
      want(i + 1, "live", (30 + i) * HOUR, { asked: Date.now() - (31 + i) * HOUR }),
    ),
    height: 1080,
  });
  page.it.openAsk(400, page.cx);
  assert.ok(page.at("asked-date-button"), "on the timeline");
  assert.ok(titles(page).includes(400) && titles(page).length < 60);
  assert.ok(!localStorage.getItem("home.asked"), "the view you left it in stays");
  page.it.openAsk(3, page.cx);
  assert.equal(page.at("asked-date-button"), null, "and one near the top opens in that");
  page.it.openAsk(400, page.cx);
  const now = Date.now();
  page.it.look(now + 1000);
  page.it.look(now + 5000);
  assert.equal(page.at("asked-date-button"), null, "as it is again once you've been elsewhere");
});

test("one from before the days that are read has them read, and one the log no longer has says so", async () => {
  const page = await mod({ ...shared(CLEAR, work()), localStorage: LOOKED, asked: [want(1, "live")], height: 1080 }),
    { log, list } = page.it,
    all = log.asks,
    quick = { ...page.cx, sleep: async () => {} };
  quick.spawn = (fn) => void fn(quick);
  Object.assign(log, { ready: true, more: true });
  log.load = async () => {
    if (log.days >= 41) all.push(want(2, "live", 40 * 24 * HOUR));
  };
  page.it.openAsk(2, quick, { asked: Date.now() - 40 * 24 * HOUR });
  await page.settle();
  assert.deepEqual([log.days, list.open.has(2)], [41, true], "all of them in one go");
  log.more = false;
  let said;
  host.state.notify = (note) => (said = note.title);
  page.it.openAsk(3, quick, { asked: Date.now() });
  await page.settle();
  assert.equal(said, "Couldn't open that request");
});

test("one you don't need leaves the timeline as it leaves the log's list, and one you marked as done stays", async () => {
  const page = await mod({
      ...shared(CLEAR, work()),
      localStorage: { ...LOOKED, "home.asked": "timeline" },
      asked: [want(1, "next", HOUR), want(2, "live", 2 * HOUR), want(3, "next", HOUR)],
      height: 1080,
    }),
    { settled } = page.it.list,
    [first, , third] = page.it.log.asks;
  settled.settle(first, "dropped", page.cx, () => () => {});
  settled.settle(third, "done", page.cx, () => () => {});
  assert.match(text(page.at("asked-1")), /Not needed/);
  for (const number of [1, 3]) Object.assign(settled.it.get(number), { leaves: true, left: true });
  assert.deepEqual(titles(page), [2, 3]);
});

const quickOf = (page) => {
    const quick = { ...page.cx, sleep: async () => {} };
    quick.spawn = (fn) => void fn(quick);
    return quick;
  },
  AWAY = { "home.looked": JSON.stringify({ since: Date.now() - 9 * HOUR, at: Date.now() - 20 * 60_000 }) };

test("Finished rolls over at local midnight in both views, keeping open rows, news and the full log", async (t) => {
  const night = new Date(2026, 11, 26, 23, 59, 59).getTime();
  t.mock.timers.enable({ apis: ["Date"], now: night });
  const asked = [
    want(1, "live", HOUR),
    want(2, "done", HOUR, { more: "The answer" }),
    want(3, "answered", 1000),
    want(4, "next", 30 * DAY),
    want(5, "needs-you", 30 * DAY),
  ];
  const original = structuredClone(asked);
  for (const view of ["list", "board"]) {
    Date.now = () => night;
    const page = await mod({
      ...shared(CLEAR, work()),
      now: night,
      asked,
      height: 2100,
      localStorage: {
        ...opened("finished", "next"),
        "home.asked": view,
        "home.looked": JSON.stringify({ since: night - 2000, at: night }),
      },
    });
    assert.deepEqual(titles(page).sort(), [1, 2, 3, 4, 5]);
    page.click("asked-2");
    const section = page.at("section-asked").handlers;
    section.on_mouse_move({}, page.cx);
    Date.now = () => night + 1000;
    assert.deepEqual(titles(page).sort(), [1, 2, 3, 4, 5], "held under the pointer");
    section.on_hover(false, page.cx);
    assert.deepEqual(titles(page).sort(), [2, 3, 4, 5], view);
    page.click("asked-2");
    page.draw();
    assert.deepEqual(page.it.requests.map(({ number }) => number).sort(), [3, 4, 5]);
    if (view === "list") {
      page.click("asked-mark-seen");
      assert.ok(page.at("asked-seen-undo"));
      page.click("asked-seen-undo");
      assert.ok(page.at("new-asked-3"));
    }
    page.click("asked-3");
    assert.ok(page.at("asked-3"));
    page.click("asked-3");
    page.draw();
    assert.deepEqual(
      page.it.requests.map(({ number }) => number).sort(),
      [4, 5],
      "yesterday's update was read and closed",
    );
    page.it.openAsk(1, quickOf(page));
    await page.settle();
    assert.ok(page.at("asked-1"));
    assert.deepEqual(page.it.log.asks, original);
    page.click("asked-as-timeline");
    assert.ok(page.at("asked-2"));
  }
});

test("933 requests leave all 70 open ones on Home, with only the four active ones under Working", async () => {
  const atWork = ["one", "two", "three", "four"],
    asked = Array.from({ length: 933 }, (_, i) =>
      want(i + 1, i < 49 ? "next" : i < 70 ? "working" : "live", 21 * DAY, {
        asked: Date.now() - 30 * DAY,
        by: atWork[i - 49] ?? "",
      }),
    ),
    page = await mod({ ...shared({ ...CLEAR, atWork }, work()), asked, height: 2100 });
  assert.equal(text(page.at("asked-heading")), "Your requests70 open");
  assert.equal(text(page.at("asked-group-working")), "Working4");
  assert.equal(text(page.at("asked-group-next")), "Not started66");
  assert.equal(page.at("asked-group-finished"), null);
  page.click("asked-group-next");
  assert.equal(titles(page).length, 24);
  page.click("asked-as-board");
  assert.equal(text(page.at("asked-heading")), "Your requests70 open");
  assert.equal(text(page.at("board-name-requests-working")), "Working4");
  assert.equal(text(page.at("board-name-requests-next")), "Not started66");
  // A long column only draws its visible cards.
  const cards = [...page.it.board.columns.values()].flatMap(({ now }) => now.cards.map(({ id }) => Number(id)));
  assert.deepEqual(
    cards.sort((a, b) => a - b),
    asked.slice(0, 70).map(({ number }) => number),
  );
  assert.equal(page.it.log.asks.length, 933);
});

test("a history-only Home still opens Timeline from both views", async () => {
  for (const view of ["list", "board"]) {
    const page = await mod({
      ...shared(CLEAR, work()),
      localStorage: { "home.asked": view },
      asked: [want(1, "live", DAY)],
    });
    assert.deepEqual(titles(page), []);
    assert.match(text(page.at("section-asked")), /Earlier requests are in Timeline/);
    page.click("asked-as-timeline");
    assert.deepEqual(titles(page), [1]);
  }
});

test("one opened from the search after a while away stays open as the new look starts", async () => {
  const one = want(1, "live", 2 * HOUR, { said: "own words", more: "What came back" }),
    page = await mod({ ...shared(CLEAR, work()), page: "docs", localStorage: AWAY, asked: [one], height: 1080 });
  page.docs.takes({ page: "home", request: { number: 1, asked: one.asked } }, page.cx);
  assert.match(text(page.at("section-asked")), /What came back/);
  page.it.list.aim = null;
  page.tick();
  assert.match(text(page.at("section-asked")), /What came back/);

  const many = Array.from({ length: 50 }, (_, i) =>
      want(i + 1, "live", 2 * HOUR, { asked: Date.now() - (i + 1) * 6 * HOUR }),
    ),
    days = await mod({
      ...shared(CLEAR, work()),
      localStorage: { ...AWAY, "home.asked": "timeline" },
      asked: many,
      height: 1080,
    });
  days.it.openAsk(48, days.cx);
  days.it.looked.tick();
  assert.ok(titles(days).includes(48) && days.it.list.open.has(48), "on its day in the timeline too");
});

test("one opened from the search is there though the list was held under the pointer without it", async () => {
  const page = await mod({
    ...shared(CLEAR, work(), projects(["shop", "billing"], "shop", { names: { a: "shop", b: "billing" } })),
    localStorage: LOOKED,
    asked: [want(1, "live", 60_000, { by: "a" }), want(2, "live", 60_000, { by: "b" })],
    height: 1080,
  });
  page.at("section-asked").handlers.on_mouse_move({}, page.cx);
  assert.deepEqual(titles(page), [1]);
  page.it.openAsk(2, page.cx);
  assert.ok(titles(page).includes(2) && page.it.list.open.has(2));
});

test("one opened from the search shows in the list while the other list of work is up, for that look alone", async () => {
  const page = await mod({
    ...shared(CLEAR, work()),
    localStorage: { ...LOOKED, "home.asked": "other" },
    asked: [want(1, "working")],
    height: 1080,
  });
  page.it.other.source = () => ({ id: "other", of: "other", name: "Tickets", columns: [], cards: [], line: null });
  page.it.openAsk(1, page.cx);
  assert.deepEqual(titles(page), [1]);
  assert.equal(localStorage.getItem("home.asked"), "other");
});

test("one opened from the search on a narrow board has its column brought in sight", async () => {
  const page = await mod({
      ...shared(CLEAR, work()),
      localStorage: { ...LOOKED, "home.asked": "board" },
      asked: [want(1, "needs-you"), want(2, "working"), want(3, "next"), want(4, "live", 5 * HOUR)],
      height: 1080,
      width: 700,
    }),
    { strip } = page.it.board;
  page.draw();
  assert.ok(strip.at + strip.whole < 4);
  page.it.openAsk(4, quickOf(page));
  await page.settle();
  assert.equal(strip.at + strip.whole, 4);
});

// A log of which only what's after `since` is read, with what each week more has.
const partly = async (asked, more, height = 1080) => {
  const page = await mod({
      ...shared(CLEAR, work()),
      localStorage: { ...LOOKED, "home.asked": "timeline" },
      asked,
      height,
    }),
    { log } = page.it;
  let reads = 0;
  Object.assign(log, { ready: true, more: true, days: 7, since: Date.now() - 7 * DAY });
  log.load = async () => {
    reads++;
    log.since = Date.now() - log.days * DAY;
    asked.push(...more.splice(0).filter((ask) => ask.asked >= log.since || !more.push(ask)));
    if (log.days >= 90) log.more = false;
  };
  const cx = quickOf(page);
  page.cx.spawn = cx.spawn;
  return Object.assign(page, { log, reads: () => reads, quick: cx });
};
const from = (number, days, stands = "live") =>
  want(number, stands, days * DAY, { asked: Date.now() - days * DAY - HOUR });

test("the timeline says nothing of days it hasn't read, and reads them as you go back or on", async () => {
  const start = () => [from(1, 0), from(2, 40, "next")],
    page = await partly(start(), [from(3, 10), from(4, 30)]);
  assert.deepEqual(titles(page), [1], "an open one from long ago waits, or the weeks between would look empty");
  page.it.dates.over.pick(Date.now() - 10.5 * DAY, page.quick);
  await page.settle();
  assert.deepEqual(titles(page), [3]);
  assert.ok(page.reads() >= 1);
  const on = await partly(start(), [from(3, 10), from(4, 30)]);
  assert.equal(text(on.at("asked-timeline-more")), "Show earlier");
  for (const has of [
    [1, 3],
    [1, 3, 4],
    [1, 2, 3, 4],
  ]) {
    on.click("asked-timeline-more");
    await on.settle();
    assert.deepEqual(titles(on).toSorted(), has);
  }
  on.log.more = false;
  assert.equal(on.at("asked-timeline-more"), null);
});

// With each read of the log ending when the test says.
const slowly = async (asked, more) => {
  const page = await partly(asked, more),
    { load } = page.log,
    waits = [];
  page.log.load = async () => {
    const days = page.log.days;
    await new Promise((done) => waits.push(done));
    const now = page.log.days;
    page.log.days = days; // What it began with is what it reads.
    await load();
    page.log.days = now;
  };
  const ends = async () => {
    waits.shift()?.();
    await page.settle();
  };
  return Object.assign(page, { waits, ends, over: page.it.dates.over });
};
const daysBack = (page) => Math.round((new Date().setHours(0, 0, 0, 0) - page.over.shownAt()) / DAY);

test("quick presses on the timeline's arrow each go a day further while days are read, and what ends late moves nothing", async () => {
  const page = await slowly([from(1, 0), from(2, 6)], [from(3, 9), from(4, 30)]);
  page.over.pick(new Date().setHours(0, 0, 0, 0) - 7 * DAY, page.quick);
  page.over.turn(-1, page.quick);
  page.over.turn(-1, page.quick);
  while (page.waits.length) await page.ends();
  assert.equal(daysBack(page), 9);
  assert.equal(page.log.days < 30, true, "and none of them had another week read");
  page.over.pick(new Date().setHours(0, 0, 0, 0) - 25 * DAY, page.quick);
  page.over.home();
  while (page.waits.length) await page.ends();
  assert.equal(daysBack(page), 0, "Today is where you went last");
});

test("a day that isn't read yet isn't taken for an empty one while the small month has it read", async () => {
  const page = await slowly([from(1, 0)], [from(3, 20)]),
    { over } = page;
  over.days.files(page.quick);
  assert.ok(over.days.known().since > 0, "it's sure only of what has come");
  assert.equal(over.steps().before, true);
  over.pick(new Date().setHours(0, 0, 0, 0) - 20 * DAY, page.quick);
  assert.equal(daysBack(page), 0, "it goes there once it's read");
  while (page.waits.length) await page.ends();
  assert.deepEqual([over.days.known().since, titles(page)], [-Infinity, [3]]);
});

test("the small month has the days of what's shown now, also when another project has as many", async () => {
  const { AskedDays } = await loadMod("tc-docs/asked-dates.js"),
    page = await mod({ ...shared(CLEAR, work()), asked: [] }),
    one = [want(1, "live", 0, { asked: Date.now() - 2 * DAY })],
    two = [want(2, "live", 0, { asked: Date.now() - 4 * DAY })];
  let shown = one;
  const over = new AskedDays(page.it, () => shown),
    days = () => over.days.known().days,
    was = [days(), over.days.from()];
  shown = two;
  assert.notDeepEqual(days(), was[0]);
  assert.ok(over.days.from().some((is, i) => is !== was[1][i]));
});

test("the arrows on the timeline go a day at a time, over one with nothing in it, and stop at the first day you asked anything", async () => {
  const at = (days) => new Date(new Date().setHours(12, 0, 0, 0) - days * DAY).getTime(),
    page = await mod({
      ...shared(CLEAR, work()),
      localStorage: { ...LOOKED, "home.asked": "timeline" },
      asked: [want(1, "live", 0, { asked: at(0) }), want(2, "live", 0, { asked: at(3) })],
      height: 1080,
      width: 1500,
    }),
    isOn = (id) => page.at(id).calls.some(([name]) => name === "cursor_pointer"),
    day = () => [text(page.at("asked-date-button")), titles(page)];
  assert.deepEqual([isOn("asked-before"), isOn("asked-after"), page.at("asked-today")], [true, false, null]);
  page.click("asked-before");
  assert.deepEqual(day(), ["Yesterday", [2]]);
  assert.match(text(page.at("section-asked")), /Yesterday0/, "one with nothing says so");
  assert.ok(page.at("asked-today"));
  page.click("asked-before");
  page.click("asked-before");
  assert.deepEqual([isOn("asked-before"), titles(page)], [false, [2]]);
  assert.match(page.it.dates.over.steps().none, /^You asked nothing before \w+, \w+ \d+$/);
  page.click("asked-before");
  assert.deepEqual(titles(page), [2], "and a press on it does nothing");
  page.click("asked-after");
  page.click("asked-today");
  assert.deepEqual(day(), ["Today", [1, 2]]);
});

test("the calendar heading toggles months and a year arrow reaches only months with requests", async () => {
  const page = await mod({
    ...shared(CLEAR, work()),
    now: new Date(2026, 11, 26, 14).getTime(),
    localStorage: { "home.asked": "timeline" },
    asked: [2025, 2026].map((year, i) => want(i + 1, "live", 0, { asked: new Date(year, 9, 12, 9).getTime() })),
  });
  const { dates } = page.it;
  dates.setOpen(true, page.cx);
  await page.settle();
  page.click("asked-pick-heading");
  assert.equal(text(page.at("asked-pick-heading")), "2026");
  assert.ok(!page.at("asked-month-2026-11").handlers.on_click);
  assert.ok(page.at("asked-month-2026-10").handlers.on_click);
  page.click("asked-pick-before");
  assert.equal(text(page.at("asked-pick-heading")), "2025");
  page.click("asked-pick-heading");
  assert.equal(text(page.at("asked-pick-heading")), "December 2026");
  page.click("asked-pick-heading");
  page.click("asked-pick-before");
  page.click("asked-month-2025-10");
  assert.equal(text(page.at("asked-pick-heading")), "October 2025");
  page.click("asked-pick-2025-10-12");
  assert.deepEqual([titles(page), dates.open], [[1], false]);
});

test("the small month over the timeline has the days you asked anything, each with how many", async () => {
  const page = await mod({
      ...shared(CLEAR, work()),
      now: new Date(2026, 11, 26, 14).getTime(),
      localStorage: { ...LOOKED, "home.asked": "timeline" },
      asked: [21, 21, 24].map((d, i) => want(i + 1, "live", 0, { asked: new Date(2026, 11, d, 9).getTime() })),
      height: 1080,
      width: 1500,
    }),
    { dates } = page.it;
  dates.setOpen(true, page.cx);
  await page.settle();
  const goes = (d) => Boolean(page.at(`asked-pick-2026-12-${d}`)?.handlers.on_click);
  assert.deepEqual([20, 21, 22, 24, 26, 27].map(goes), [false, true, false, true, true, false]);
  assert.equal(dates.over.days.says("2026-12-21"), "2 requests");
  page.click("asked-pick-2026-12-21");
  assert.deepEqual([titles(page), dates.open], [[1, 2], false]);
});

test("the switch is at the right edge of what's under it in every view, and nothing before it moves it", async () => {
  for (const width of [1500, 1000, 700, 420, 330]) {
    const page = await mod({
        ...shared(CLEAR, work()),
        localStorage: LOOKED,
        asked: Array.from({ length: 12 }, (_, i) => want(i + 1, ["next", "working", "needs-you", "live"][i % 4])),
        height: 1080,
        width,
      }),
      // Whether it's last in the row of the heading's words, or in one of its own.
      where = () => {
        const has = (el) => ["list", "timeline"].every((id) => find(el, `asked-as-${id}`)),
          row = findAll(page.at("section-asked"), (el) => kids(el).some(has) && !has(kids(el)[0])).at(-1);
        // What's left of the row is all before it.
        if (row && kids(row)[0].elementId === "asked-heading")
          return (
            has(kids(row).at(-1)) &&
            kids(row)
              .at(-2)
              .calls.some(([name]) => name === "flex_1") &&
            "beside"
          );
        const its = row && kids(row)[1]; // What the timeline goes by is under that.
        return its && has(its) && its.calls.some(([name]) => name === "justify_end") && "under";
      },
      was = where();
    assert.ok(was, `at ${width}`);
    for (const id of ["board", "timeline"]) {
      page.click(`asked-as-${id}`);
      assert.equal(where(), was, `${id} at ${width}`);
    }
  }
});

test("one from long ago opens on the timeline with its days read, which are given back after a while away", async () => {
  const page = await partly([from(1, 0), from(2, 40, "next")], [from(3, 10)]);
  page.it.openAsk(2, page.quick);
  await page.settle();
  assert.ok(titles(page).includes(2) && page.it.list.open.has(2));
  assert.ok(page.log.days > 40);
  const goAway = () => {
    const { it } = page.it.looked;
    localStorage.setItem("home.looked", JSON.stringify({ ...it, at: it.at - 20 * 60_000 }));
  };
  goAway();
  page.it.lookOn();
  assert.equal(page.log.days, 7);
  page.it.reads(20);
  page.log.days = 90; // The activity page asked for these.
  goAway();
  page.it.lookOn();
  assert.equal(page.log.days, 90);
});

test("a day you picked on the timeline stays as marking the rest as seen is over", async () => {
  const page = await mod({
    ...shared(CLEAR, work()),
    localStorage: LOOKED,
    asked: [
      want(1, "live", 60_000, { asked: Date.now() - HOUR }),
      want(2, "live", 30 * HOUR, { asked: Date.now() - 2 * DAY }),
    ],
    height: 1080,
  });
  page.click("asked-mark-seen");
  page.click("asked-as-timeline");
  page.click("asked-before");
  page.click("asked-before");
  page.it.looked.isSeen();
  assert.deepEqual(titles(page), [2]);
});

// "Mark all as seen" takes them all from the group in one press, and Undo puts them back.
const marking = async (asked, height = 1080) => {
  const page = await mod({ ...shared(CLEAR, work()), localStorage: LOOKED, asked, height }),
    finish = waited(page),
    { looked } = page.it,
    due = [];
  page.cx.sleep = () => new Promise((done) => due.push(done)); // The section's own, which has no timers.
  // As that much time goes by, with the timers that are due.
  const pass = async (ms) => {
    looked.marked.at -= ms;
    if (looked.marked.rest) looked.marked.rest.left -= ms;
    for (let i = 0; i < 3; i++) {
      for (const done of due.splice(0)) done();
      finish();
      await page.settle();
    }
  };
  return Object.assign(page, { looked, finish, pass, says: () => text(page.at("asked-group-new")) });
};
test("what's new is all seen with one press, which can be taken back", async () => {
  const its = [1, 2, 3].map((n) => want(n, "live", n * 60_000)),
    page = await marking([...its, want(8, "live", 3 * HOUR)]);
  assert.equal(page.says(), "New since you looked3Mark all as seen");
  assert.match(page.at("asked-mark-seen").tip, /^They move to Finished/);
  page.click("asked-mark-seen");
  page.finish();
  assert.equal(page.says(), "New since you looked3UndoMarked as seen");
  assert.deepEqual(titles(page), []);
  assert.equal(text(page.at("asked-group-finished")), "Finished1", "nothing has moved while it can be taken back");
  page.click("asked-seen-undo");
  page.finish();
  assert.equal(page.says(), "New since you looked3Mark all as seen");
  assert.deepEqual(titles(page), [1, 2, 3]);
  assert.ok(page.at("new-asked-1"), "with their dots");
  page.click("asked-mark-seen");
  page.draw();
  await page.pass(5000);
  assert.ok(page.at("asked-seen-undo"), "an Undo stays its time");
  page.looked.rests(true);
  await page.pass(4000);
  assert.ok(page.at("asked-seen-undo"), "and longer with the pointer on it");
  page.looked.rests(false);
  await page.pass(4000);
  assert.equal(page.at("asked-group-new"), null);
  assert.equal(text(page.at("asked-group-finished")), "Finished4");
});

test("only what was on show is marked as seen, also after a restart", async () => {
  const asked = [want(1, "live", 60_000)],
    page = await marking(asked),
    { looked } = page,
    late = want(2, "live", 90_000); // The log had it before the press, and the page a moment after.
  page.at("section-asked").handlers.on_mouse_move({}, page.cx); // It's held as you press.
  Object.defineProperty(page.it.log, "asks", { get: () => [...asked, late] });
  page.click("asked-mark-seen");
  assert.equal(looked.isNew(late), true);
  const again = new looked.constructor(); // From what was kept, with the Undo gone.
  assert.deepEqual([again.marked, again.isNews(late), again.isNews(asked[0])], [null, true, false]);
  looked.tick(Date.now() + 11_000);
  assert.deepEqual([looked.isNews(late), looked.isNews(asked[0])], [true, false]);
  assert.equal(looked.isNews({ ...asked[0], at: Date.now() }), true, "its next change is news");
});

test("what you marked as seen stays so when a new look starts, with a second Home open, and as the clock goes back", async () => {
  const now = Date.now(),
    its = [want(1, "live", 5 * 60_000), want(2, "live", 6 * 60_000)],
    saved = (ago) =>
      localStorage.setItem("home.looked", JSON.stringify({ since: now - 9 * HOUR, at: now - ago * 60_000 })),
    page = await marking(its),
    Look = page.looked.constructor,
    news = (look) => its.map((ask) => look.isNews(ask)),
    marks = () => {
      const look = new Look();
      look.markAll(its, now);
      return look;
    };
  saved(20); // The press is the first thing you do back at the window.
  let look = marks();
  look.tick(now + 500);
  assert.equal(look.unmark(), true);
  assert.deepEqual(news(look), [true, true], "Undo works after it too");
  look = marks();
  look.tick(now + 500);
  look.isSeen();
  assert.deepEqual(
    [news(look), news(new Look())],
    [
      [false, false],
      [false, false],
    ],
  );

  saved(0);
  const other = new Look();
  look = marks();
  other.tick(now + 11_000);
  assert.deepEqual(news(new Look()), [false, false], "the other Home saves what it's told, not what it had");

  saved(5.5); // It was last saved before the first of them finished.
  look = marks();
  look.isSeen();
  look.tick(now + 11 * 60_000);
  assert.deepEqual(news(look), [false, false]);
  assert.equal(look.it.seen.length, 1, "only what is still later than the look before is kept");

  saved(0);
  look = marks();
  look.isSeen();
  look.tick(now - 2000);
  assert.deepEqual(news(look), [false, false]);
});

test("another project's news stays new when you mark the one you look at as seen", async () => {
  const [mine, other] = ["a", "b"].map((by, i) => want(i + 1, "live", 60_000, { by })),
    page = await mod({
      ...shared(CLEAR, work(), projects(["shop", "billing"], "shop", { names: { a: "shop", b: "billing" } })),
      localStorage: LOOKED,
      asked: [mine, other],
      height: 1080,
    });
  page.click("asked-mark-seen");
  assert.deepEqual(
    [mine, other].map((ask) => page.it.looked.isNew(ask)),
    [false, true],
  );
});

test("a group of 26 new ones shows its newest few, and opening one adds no more", async () => {
  const page = await marking(
    Array.from({ length: 26 }, (_, i) => want(i + 1, "live", (i + 1) * 60_000)),
    2160,
  );
  assert.equal(titles(page).length, 8);
  assert.equal(text(page.at("asked-group-new-more")), "Show 18 more");
  page.click("asked-2");
  page.finish();
  assert.equal(titles(page).length, 8);
  assert.match(page.at("asked-group-new-name").tip, /move to Finished once you've been away/);
});

test("one that was answered or done as it was noted is new all the same", async () => {
  const now = (n, stands) => want(n, stands, 60_000, { asked: Date.now() - 60_000 }),
    page = await mod({
      ...shared(CLEAR, work()),
      localStorage: LOOKED,
      asked: [now(1, "answered"), now(2, "live"), now(3, "working")],
      height: 1080,
    });
  assert.equal(text(page.at("asked-group-new")), "New since you looked2Mark all as seen");
  assert.equal(page.at("asked-group-finished"), null);
  assert.equal(page.at("new-asked-3"), null, "you just asked that");
});

test("what was kept of the groups in another form, or later than now, is left out", async () => {
  const kept = [
    ["next", null],
    ["needs-you", { open: false }],
    ["working", 20],
    ["later", { open: true, at: 9e15 }],
  ];
  for (const groups of [JSON.stringify(kept), "[[]]", "{}", "7", "no"]) {
    const page = await mod({
      ...shared(CLEAR, work()),
      localStorage: { "home.groups": groups },
      asked: [want(1, "needs-you", HOUR, { more: "Do it" }), want(2, "working"), want(3, "next")],
      height: 1080,
    });
    assert.deepEqual(titles(page), [1, 2]);
  }
});

test("the new ones, closed by hand, stay so through a reload till another comes", async () => {
  const its = [want(1, "live", 60_000), want(2, "answered", 120_000)],
    page = async (asked, had) =>
      await mod({
        ...shared(CLEAR, work()),
        localStorage: { ...LOOKED, "home.groups": JSON.stringify([["new", { open: false, had }]]) },
        asked,
        height: 1080,
      }),
    had = its.map((ask) => `${ask.number} ${ask.at}`);
  assert.deepEqual(titles(await page(its, had)), []);
  assert.deepEqual(titles(await page([want(3, "live", 1000), ...its], had)), [3, 1, 2]);
});

test("a group kept open by hand from before some of them became one is open in that one", async () => {
  const at = Date.now(),
    asked = [want(1, "next"), want(2, "live"), want(3, "live", 72 * HOUR, { at }), want(4, "working")],
    kept = [
      ["today", { open: true, all: true, at }],
      ["earlier", { open: false, had: ["3 1"] }],
      ["waits", { open: false, had: ["4 1"] }],
    ],
    page = await mod({
      ...shared(CLEAR, work()),
      localStorage: { "home.groups": JSON.stringify(kept) },
      asked,
      height: 1080,
    });
  assert.deepEqual(titles(page), [4, 2, 3], "and one that was closed says nothing of the rest of it");
  const answered = await mod({
    ...shared(CLEAR, work()),
    localStorage: { "home.groups": JSON.stringify([["answers", { open: true, all: true, at }]]) },
    asked: [want(1, "answered")],
    height: 1080,
  });
  assert.deepEqual(titles(answered), [1]);
});

test("what's finished has its days in it, without the new ones, and one waiting for a date says from when", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 11, 24, 15, 0) });
  const at = (days, hour) => new Date(2026, 11, 24 - days, hour).getTime(),
    over = (n, when, more = {}) => want(n, "live", 0, { at: when, went: when, asked: when - HOUR, ...more }),
    page = await mod({
      now: Date.now(),
      ...shared(CLEAR, work()),
      localStorage: {
        "home.looked": JSON.stringify({ since: at(0, 14) - 1, at: Date.now() }),
        ...opened("finished", "next"),
      },
      asked: [
        over(1, at(0, 14)),
        over(2, at(0, 9)),
        over(3, at(1, 9), { at: at(0, 10) }),
        over(4, at(1, 8), { at: at(0, 10) }),
        over(5, at(3, 9), { at: at(0, 10) }),
        over(6, at(9, 9), { at: at(0, 10) }),
        want(7, "next", HOUR, { more: "From 1/4 on" }),
        want(8, "next", HOUR),
        want(9, "next", HOUR, { more: "From 12/25 on" }),
      ],
      height: 2100,
    }),
    says = text(page.at("section-asked"));
  assert.match(
    says,
    /New since you looked1Mark all as seenAsk 1Live2:00pm.*Finished5TodayAsk 29:00amYesterdayAsk 39:00amAsk 48:00amMondayAsk 59:00amEarlierAsk 6Dec 15$/,
  );
  assert.match(says, /Not started32 start laterAsk 86:00amAsk 9From tomorrowAsk 7From Jan 4/);
});

test("the list has no Working heading or ring once the last active session rests", async () => {
  const asked = [want(1, "working", 2 * HOUR, { by: "pay" }), want(2, "working", 3 * HOUR, { by: "nav" })],
    marks = async (atWork) => {
      const page = await mod({
          ...shared({ ...CLEAR, atWork }, work()),
          asked,
          localStorage: opened("working", "next"),
          height: 1080,
        }),
        head = page.at("asked-group-working"),
        markOf = (id) => findAll(page.at(id), (el) => /\/(ring|circle)/.test(el.arg ?? "")).map(({ arg }) => arg);
      return [
        head && text(head),
        text(page.at("asked-group-next")),
        ...titles(page),
        ...(head ? markOf("asked-group-working") : []),
        ...markOf("asked-1"),
        ...markOf("asked-2"),
      ];
    },
    [moves, waits] = ["mods/tc-side/ring.svg", "mods/tc-side/circle-dots.svg"];
  assert.deepEqual(
    await marks(["nav"]),
    ["Working1", "Not started1", 2, 1, moves, waits, moves],
    "the one that moves is first",
  );
  assert.deepEqual(await marks(["hq"]), [null, "Not started2", 1, 2, waits, waits]);
  // One whose session waits for you doesn't move, as its card on the board says.
  const stuck = await mod({
    ...shared({ ...CLEAR, atWork: ["nav"] }, work([agent("nav", "blocked")])),
    asked: [want(1, "working", HOUR, { by: "nav" })],
    height: 1080,
  });
  assert.deepEqual(
    findAll(stuck.at("asked-1"), (el) => /\/(ring|circle)/.test(el.arg ?? "")),
    [],
  );
});

test("a press that folds hundreds away draws no more of them than the window has room for", async () => {
  const page = await mod({
      ...shared(CLEAR, work()),
      asked: Array.from({ length: 400 }, (_, i) => want(i + 1, "next", 2 * HOUR)),
      localStorage: { "home.groups": JSON.stringify([["next", { open: true, all: true, at: Date.now() }]]) },
      height: 900,
    }),
    finish = waited(page);
  assert.equal(titles(page).length, 400);
  page.click("asked-group-next");
  const going = titles(page).length;
  assert.ok(going * 28 >= 900 && going < 60, `${going} on its way shut`);
  finish();
  assert.equal(titles(page).length, 0);
});

test("with nothing new and on the very first look only what needs you and what's being worked on is open", async () => {
  const asked = [
    want(1, "needs-you", HOUR, { more: "Do it" }),
    want(2, "working", 2 * HOUR, { by: "nav" }),
    want(3, "next"),
    want(4, "live"),
    want(5, "answered"),
    want(6, "live", 72 * HOUR),
  ];
  for (const localStorage of [{}, { "home.looked": JSON.stringify({ since: Date.now(), at: Date.now() }) }]) {
    const page = await mod({ ...shared({ ...CLEAR, atWork: ["nav"] }, work()), asked, localStorage, height: 1080 });
    assert.deepEqual(titles(page), [1, 2]);
    assert.match(text(page.at("section-asked")), /Needs you.*Working.*Not started1Finished2$/);
  }
});

test("what you open or close by hand stays so through a reload, until something new lands in it", async () => {
  const asked = [want(1, "needs-you", HOUR, { more: "Do it" }), want(2, "working"), want(3, "next"), want(4, "next")],
    open = async () => {
      const page = await mod({ ...shared(CLEAR, work()), asked, localStorage: kept, height: 1080 });
      return { page, finish: waited(page) };
    },
    keep = () => (kept = { "home.groups": localStorage.getItem("home.groups") });
  let kept = {},
    { page, finish } = await open();
  page.click("asked-group-needs-you");
  finish();
  page.click("asked-group-next");
  finish();
  assert.deepEqual(titles(page), [2, 4, 3]);
  keep();
  ({ page, finish } = await open());
  assert.deepEqual(titles(page), [2, 4, 3], "after a reload");
  assert.ok(page.at("asked-group-needs-you"), "its name and count are always there");
  asked.push(want(5, "needs-you", -1000, { more: "Another" }));
  page.it.held.drop();
  assert.deepEqual(titles(page), [5, 1, 2, 4, 3], "a new one opens what you closed");
  asked.pop();
  page.it.held.drop();
  assert.deepEqual(titles(page), [1, 2, 4, 3], "and then it's as it starts");
  page.click("asked-group-needs-you");
  finish();
  asked.push(want(7, "needs-you", 9 * HOUR, { more: "Put away till now" }));
  page.it.held.drop();
  assert.deepEqual(titles(page), [1, 7, 2, 4, 3], "also for an old one you hadn't seen as you closed it");
  asked.pop();
  page.it.held.drop();
  asked.push(want(6, "next", 0, { asked: Date.now() + 1000, went: Date.now() + 1000 }));
  page.it.held.drop();
  assert.deepEqual(titles(page), [1, 2, 6, 4, 3], "one you opened doesn't close while you're there");
  page.it.looked.it = { since: Date.now() + 2000, at: Date.now() + 2000 };
  assert.deepEqual(titles(page), [1, 2]);
});

test("a pointer that leaves your questions on Home, or lies still on them, draws the page again only when one changed meanwhile", async () => {
  const asked = [want(1, "needs-you", HOUR), want(2, "working")],
    page = await mod({ ...shared(CLEAR, work()), asked }),
    box = () => (page.draw(), page.at("section-asked")),
    held = () => {
      box().handlers.on_mouse_move({}, page.cx);
      page.it.held.asks = [...page.it.held.asks]; // The log makes a new list for each change, where this test adds to the one.
    };
  for (const [how, lets] of [
    ["leaves", (questions) => questions.handlers.on_hover(false, page.cx)],
    [
      "lies still",
      () => {
        page.it.minute = Math.floor(Date.now() / 60_000);
        page.it.staleDrawn = page.it.isStale();
        page.it.held.at -= 6000;
        page.it.tick(page.cx, "home", page.it.motion ?? {}, true);
      },
    ],
  ]) {
    const draws = () => {
      const questions = box(),
        before = page.drew();
      lets(questions);
      assert.equal(page.it.held.asks, null);
      return page.drew() - before;
    };
    held();
    assert.equal(draws(), 0, how);
    held();
    asked.push(want(9 + asked.length, "working"));
    assert.ok(draws() > 0, `${how}, with one more that waited`);
  }
});

test("a group you opened to its end stays so, and a request that left the list isn't open any more", async () => {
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
  assert.deepEqual([titles(page), page.it.list.open.size], [[1], 0], "the group is still open, as you left it");
});

// What it says, with the space after a name as any other.
const plain = (el) => text(el).replaceAll("\u00a0", " ");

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
      localStorage: opened("finished"),
    });
  for (const n of [1, 2, 3]) page.click(`asked-${n}`);
  assert.match(plain(page.at("asked-1")), /^Ask 14:00pmYou asked yesterday at 3:00pmLive since yesterday at 4:00pm/);
  assert.match(plain(page.at("asked-2")), /^Ask 22:00pmYou asked yesterday at 3:00pmLive since 2:00pm/);
  assert.match(plain(page.at("asked-3")), /^Ask 32:00pmYou asked yesterday at 3:00pmDone at 2:00pm/);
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
      const page = await mod({
        now: Date.now(),
        ...shared({ ...CLEAR, atWork: ["nav-flicker"] }, work()),
        asked: asks,
        width,
        height: 2100,
        localStorage: opened("next", "finished"),
      });
      return page;
    },
    page = await at(1490),
    row = (n, on = page) => plain(on.at(`asked-${n}`));
  assert.match(row(1), /2:00pm$/, "since when it waits for you");
  assert.match(row(2), /^Ask 2Nav flicker1:00pm$/, "who has it, and since when");
  assert.match(row(3), /^Ask 310:00am$/, "when you asked, not when it was put in line");
  assert.match(row(4), /^Ask 4Yesterday$/);
  assert.match(row(5), /^Ask 5After question 416:00am$/, "a move cannot bypass a question");
  assert.match(row(6), /^Ask 612:00pm$/);
  for (const n of [1, 2, 3, 4, 5, 6]) page.click(`asked-${n}`);
  assert.match(
    row(2),
    /^Ask 21:00pmYou asked at 6:00amNav flicker has been on it since 1:00pmNothing has come back yet\.$/,
    "open, who has it is said over what came of it, and only there",
  );
  assert.match(row(3), /^Ask 310:00amYou asked at 10:00amNot startedNobody is on it yet\./);
  assert.match(row(4), /^Ask 4Yesterday.*You asked yesterday at 3:00pm/, "the exact time of an older one");
  const narrow = await at(420);
  assert.match(row(2, narrow), /^Ask 21:00pm$/, "with little room its name waits for a press");
  narrow.click("asked-2");
  assert.match(row(2, narrow), /Nav flicker\s*has been on it since 1:00pm/);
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
    assert.match(plain(page.at("asked-1")), /^Let the ?sidebar ?remember\d/, "its title keeps its words whole");
    page.click("asked-1");
    assert.match(plain(page.at("asked-1")), /after ?questions ?41 ?and ?42/i);
  }
  const page = await mod({ ...shared({ ...CLEAR, atWork: [name] }, work()), asked: asks, height: 2100 });
  page.click("asked-2");
  assert.match(
    plain(page.at("asked-2")),
    /Sidebar keeps every folded section where it was has been on it since/,
    "its name is cut at the edge",
  );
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
      localStorage: opened("finished"),
    }),
    finish = waited(page),
    closed = () =>
      assert.match(
        plain(page.at("asked-3")),
        /Sentence 2 says what changed on the page and why\.$/,
        "two lines while it's closed",
      );
  closed();
  page.click("asked-3");
  assert.equal(plain(page.at("asked-3")).match(/Sentence 3 /g).length, 1, "open, each line is there once");
  page.click("asked-3-all");
  finish();
  page.click("asked-3");
  assert.match(plain(page.at("asked-3-fold")), /^Sentence 3 .*Sentence 12 /, "the rest of it fades with the row");
  finish();
  closed();
  page.click("asked-1");
  assert.match(plain(page.at("asked-1")), /Sentence 4 says what changed on the page and why\.Show all/);
  page.click("asked-1-all");
  assert.match(plain(page.at("asked-1")), /Sentence 12 says what changed on the page and why\.$/);
  page.click("asked-1");
  assert.match(plain(page.at("asked-1")), /Sentence 12 /, "it fades as it was");
  finish();
  page.click("asked-1");
  assert.match(plain(page.at("asked-1")), /Show all/, "folded, it starts over");
  page.click("asked-2");
  assert.match(plain(page.at("asked-2")), /word…Show all/, "one sentence with no end is cut too");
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
      ...shared({ ...CLEAR, atWork: ["nav", "hq", "a-session-whose-name-is-long"] }, work()),
      terminals: [nav, { ...nav, address: "t9", name: "hq", labels: { "tc.agent": "hq" } }],
      localStorage: {
        "home.looked": JSON.stringify({ since: Date.now() - 3 * HOUR, at: Date.now() }),
        ...opened("next"),
      },
      asked: [
        want(1, "working", 2 * HOUR, { by: "nav", more: long, asked, went: Date.now() - 2 * HOUR }),
        want(2, "next", 2 * HOUR, { asked, went: asked }),
        want(3, "live", HOUR, {
          asked,
          went: Date.now() - HOUR,
          links: ["/docs/a.md", "/docs/a.png", "/docs/b.md#c", "https://github.com/a/b/commit/1234567890"],
        }),
        want(4, "working", HOUR - 1, { by: "hq", asked, went: asked, links: ["/clips/all-of-it.pdf"] }),
        want(5, "working", HOUR, {
          by: "a-session-whose-name-is-long",
          links: ["/docs/long.md#one", "/docs/long.md#two"],
        }),
      ],
    }),
    row = (n) => plain(page.at(`asked-${n}`));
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
  assert.match(
    row(1),
    /^Ask 11:00pmYou asked at 6:00amNav has been on it since 1:00pmIt opens.*The end\.Go to session$/,
  );
  assert.equal(row(2), "Ask 26:00amYou asked at 6:00amNot startedNobody is on it yet.Not needed");
  assert.equal(
    row(3),
    "Ask 32:00pmYou asked at 6:00amLive since 2:00pmNothing was written down about it.Menu coloursdocs/bWhat changed",
    "each doc by its title, and the picture in sight",
  );
  assert.equal(
    row(4),
    "Ask 46:00amYou asked at 6:00amHQ is on it, last news at 2:00pmNothing has come back yet.all-of-it.pdf",
    "and none to HQ, which has no more to say",
  );
  assert.equal(page.at("asked-4-link-0").tip, "/clips/all-of-it.pdf\nOpens in its usual app");
  page.docs.width = 300;
  assert.match(row(1), /Show allGo to session/);
  assert.match(
    row(5),
    /^Ask 52:00pmYou asked at 6:00amA session whose name is long hasbeen on it since 2:00pmNothing has come back yet\.How the sidebar keeps its folded sections 1How the sidebar keeps its folded sections 2$/,
    "two lines where one has no room",
  );
  page.docs.width = 1490;
  page.click("asked-1-session");
  assert.equal(windowOf(said().at(-1)), "t7");
  assert.match(row(1), /Go to session$/, "and its button leaves it open");
  page.click("asked-1");
  assert.ok(!page.it.list.open.has(1), "a second press folds it");
});

test("an unfolded request has your own words and when you said them, before what came of it", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 11, 24, 15, 0) });
  const asked = Date.now() - 24 * HOUR,
    went = Date.now() - HOUR,
    said = "can the menu stop jumping?\n\nit moves right as i press it",
    page = await mod({
      now: Date.now(),
      ...shared(CLEAR, work()),
      asked: [
        want(1, "live", HOUR, { asked, went, said, more: "It stays where it is." }),
        want(2, "live", HOUR, { asked, went: asked + HOUR, said: "just this" }),
        want(3, "needs-you", HOUR, { asked, went, said, more: "Pick a date.", links: ["https://a.test/b"] }),
        want(4, "live", HOUR, { asked, went, said: `${"a word or two more ".repeat(120)}end`, more: "Done." }),
        want(5, "live", HOUR, { asked, went, more: "It stays where it is." }),
        want(6, "live", HOUR, {
          asked,
          went,
          said: Array.from({ length: 10 }, (_, i) => `- thing ${i + 1}`).join("\n"),
        }),
      ],
      height: 2400,
      localStorage: opened("finished"),
    }),
    row = (n) => plain(page.at(`asked-${n}`));
  const shut = row(1);
  assert.doesNotMatch(shut, /You asked|jumping/, "at rest it's the one line");
  for (const n of [1, 2, 3, 4, 5, 6]) page.click(`asked-${n}`);
  assert.equal(
    row(1),
    "Ask 12:00pmYou asked yesterday at 3:00pmcan the menu stop jumping?it moves right as i press itLive since 2:00pmIt stays where it is.",
    "each half says who and when over it",
  );
  assert.match(
    row(2),
    /You asked yesterday at 3:00pmjust thisLive since yesterday at 4:00pmNothing was written down about it\.$/,
  );
  assert.match(
    row(3),
    /Pick a date\..*Open a\.test.*I've done it.*You asked yesterday at 3:00pmcan the menu/,
    "no button moves",
  );
  assert.match(row(4), /…Show allLive since 2:00pmDone\.$/, "each half goes on by itself");
  assert.doesNotMatch(row(4), /end/);
  page.click("asked-4-said-all");
  assert.match(row(4), /endLive since 2:00pmDone\.$/);
  assert.match(
    row(5),
    /You asked yesterday at 3:00pmLive since 2:00pmIt stays where it is\.$/,
    "and one without them still says when",
  );
  assert.match(row(6), /- thing 7- thing 8…Show all/, "a line that's cut is never joined to the next");
});

test("reading a request keeps the time cell the same width in List and Timeline", async () => {
  for (const mode of ["list", "timeline"]) {
    const page = await mod({
      ...shared(CLEAR, work()),
      asked: [want(1, "live", 1000)],
      localStorage: { ...LOOKED, "home.asked": mode },
    });
    const when = () => page.at("asked-1-when");
    assert.ok(find(when(), "new-asked-1"), mode);
    assert.equal(style(when(), "gap"), 6);
    const width = style(when(), "w");
    page.click("asked-1");
    assert.equal(page.at("new-asked-1"), null);
    assert.equal(style(when(), "w"), width, mode);
    assert.equal(kids(when()).length, 1);
  }
});

test("the dot of a new request has the same gap to its time, however wide that is, even as a day goes by", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 11, 26, 12, 30) });
  const now = Date.now(),
    on = (day, hour, minute = 0) => new Date(2026, 11, day, hour, minute).getTime(),
    came = (number, at, more = {}) =>
      want(number, "answered", 0, { asked: on(20, 9), at, went: at, more: "Yes.", ...more }),
    asks = [
      came(1, on(26, 0, 13)),
      came(2, on(25, 17), { stands: "live" }),
      came(3, on(24, 9)),
      came(4, on(18, 9), { stands: "done", asked: on(17, 9) }),
      want(5, "working", 0, { by: "nav-flicker", asked: on(20, 9), at: on(26, 9), went: on(26, 9) }),
      want(6, "next", 0, { asked: on(20, 9), at: on(20, 9), went: on(20, 9), more: "Starts Jan 4." }),
    ],
    // Only the dot and its gap are added to the width of the words.
    after = async (width, asks) => {
      const page = await mod({
        now,
        ...shared(CLEAR, work()),
        asked: asks,
        width,
        height: 2100,
        localStorage: {
          "home.looked": JSON.stringify({ since: on(10, 9), at: now }),
          ...opened("next", "finished"),
        },
      });
      const all = () =>
        asks
          .filter(({ stands }) => stands !== "next")
          .map(({ number: n }) => {
            assert.ok(page.at(`new-asked-${n}`), `${n} is new`);
            const when = page.at(`asked-${n}-when`),
              wide = style(when, "w");
            const extra = wide - textPx(text(when), 13);
            assert.equal(extra, style(page.at(`new-asked-${n}`), "size") + 6);
            return extra;
          });
      const says = asks.slice(0, 4).map(({ number }) => text(page.at(`asked-${number}-when`))),
        before = all();
      assert.deepEqual(says, ["12:13am", "Yesterday", "Thu", "Dec 18"].slice(0, asks.length));
      // The page has its own clock here (home-pages.mjs), and draws a row again only when what it says changes.
      Date.now = () => on(27, 0, 1);
      page.draw();
      assert.equal(text(page.at("asked-1-when")), "Yesterday");
      assert.deepEqual(all(), before, "and none moves at midnight");
      return new Set(before);
    };
  for (const width of [1490, 420]) assert.equal((await after(width, asks)).size, 1, `at ${width}`);
  await after(1490, asks.slice(0, 1));
});

test("opened, what came back is the bright part and your words the quiet one, further apart than anything inside either", async () => {
  const page = await mod({
      ...shared(CLEAR, work()),
      asked: [
        want(1, "answered", HOUR, { said: "do we charge tax?", more: "No, we don't." }),
        want(2, "answered", HOUR, { title: "Do we charge tax?", said: "do we charge tax", more: "No, we don't." }),
        want(3, "working", HOUR, { said: "do we charge tax?" }),
      ],
      height: 2100,
      localStorage: opened("finished"),
    }),
    colorOf = (n, words) =>
      style(
        findAll(
          page.at(`asked-${n}`),
          (one) => one.kind !== "text" && text(one) === words && style(one, "text_color"),
        ).at(-1),
        "text_color",
      );
  page.click(findAll(page.at("section-asked"), (n) => /^asked-small-[-\d]+$/.test(n.elementId ?? ""))[0].elementId); // Both answers are small things.
  for (const n of [1, 2, 3]) page.click(`asked-${n}`);
  assert.notEqual(colorOf(1, "No, we don't."), colorOf(3, "Nothing has come back yet."));
  assert.match(plain(page.at("asked-1")), /You asked at .*do we charge tax\?Answered at .*No, we don't\.$/);
  assert.match(
    plain(page.at("asked-2")),
    /You asked at \d+:\d\d[ap]mAnswered at/,
    "words the title has aren't said twice",
  );
});

// What the log's command was asked for, each answered with `code`.
const saving = (answer = () => 0) => {
  const calls = [];
  return {
    calls,
    exec: async (_command, [, ...args]) => {
      if (args[0] !== "ask") return { code: 1, stdout: "", stderr: "" }; // The page looks for its docs on a busy computer.
      calls.push(
        args
          .slice(1)
          .filter((one) => !/^--(?:press|seen)=/.test(one))
          .join(" "),
      );
      return { code: answer(args), stdout: "", stderr: "disk is full" };
    },
  };
};

test("Do next gives the time back when a request's menu takes the pointer", async () => {
  const page = await mod({
    ...shared(CLEAR, work()),
    asked: [want(1, "next")],
    height: 2100,
    localStorage: opened("next"),
  });
  const finish = waited(page);
  page.docs.rowMenu.ask = () => {};
  for (const mode of ["list", "board"]) {
    if (mode === "board") page.click("asked-as-board");
    finish();
    const visible = () => style(page.at("asked-1-next-spot"), "opacity");
    assert.equal(visible(), 0, mode);
    page.at("asked-1-lit").handlers.on_hover(true, page.cx);
    finish();
    assert.equal(visible(), 1, mode);
    let redraw = false;
    page.at("asked-1").handlers["on_mouse_down right"]({ position: { x: 1, y: 1 } }, { notify: () => (redraw = true) });
    assert.ok(redraw, "the view that drew the arrow needs to hear that the menu took the pointer");
    finish();
    assert.equal(visible(), 0, mode);
  }
});

test("Do next checks the worker's project here and in the cloud", async () => {
  const cloud = [
    { id: "a", name: "Sort", stands: "working", repo: { repo: "dotfiles" } },
    { id: "b", name: "pack", stands: "working", repo: { repo: "shop" } },
  ];
  const page = await homePage({
    ...shared(
      CLEAR,
      { ...work(), cloud },
      projects(["shop", "dotfiles"], null, { of: { t2: "shop", t3: "dotfiles" } }),
    ),
    terminals: [
      { address: "t2", name: "nav" },
      { address: "t3", name: "labels" },
    ].map((one) => ({ ...one, state: "live", program: { agent: true }, labels: {} })),
    height: 2100,
    localStorage: opened("next"),
  });
  page.it.log.wanted = ["nav", "labels", "sort", "pack"].map((by, i) =>
    want(i + 1, "next", HOUR, { by, project: "dotfiles" }),
  );
  page.it.log.hear();
  for (const mode of ["list", "board"]) {
    if (mode === "board") page.click("asked-as-board");
    assert.deepEqual(
      [1, 2, 3, 4].filter((n) => page.at(`asked-${n}-next`)),
      [1, 4],
      mode,
    );
  }
});

for (const mode of ["list", "board"])
  test(`a double click on Do next moves only the first target in the ${mode}`, async () => {
    const page = await mod({
      ...shared(CLEAR, work()),
      asked: [want(1, "next"), want(2, "next"), want(3, "next")],
      height: 2100,
      localStorage: opened("next"),
    });
    if (mode === "board") page.click("asked-as-board");
    waited(page)();
    const click = (n, click_count) => page.at(`asked-${n}-next`).handlers.on_click({ click_count }, page.cx);
    click(3, 1);
    page.at("asked-2").handlers.on_click({ click_count: 2 }, page.cx);
    assert.equal(page.it.list.open.has(2), false, "the second click leaves the request under it closed");
    click(2, 2);
    assert.equal(text(page.at("asked-3-next")), "Starts next");
    click(3, 2);
    assert.equal(text(page.at("asked-3-next")), "Starts next");
    click(3, 1);
    assert.deepEqual(pressed(), []);
  });

test("new, read and Starts next cards keep the dot's room outside the button", async () => {
  const page = await mod({
    ...shared(CLEAR, work()),
    asked: [want(1, "live", 1000), want(2, "live"), want(3, "next"), want(4, "next")],
    height: 2100,
    localStorage: { ...LOOKED, "home.asked": "board" },
  });
  const finish = waited(page);
  page.click("asked-4-next");
  finish();
  assert.equal(text(page.at("asked-4-next")), "Starts next");
  const width = style(page.at("asked-1"), "w"),
    space = style(page.at("new-asked-1"), "size") + 6;
  assert.equal(space, 14);
  for (const n of [2, 3, 4]) {
    const card = page.at(`asked-${n}`);
    assert.equal(style(card, "w"), width);
    assert.equal(find(card, `new-asked-${n}`), null);
    const [room] = findAll(card, (el) => style(el, "pl") === space);
    assert.ok(room, `card ${n} keeps the dot's room`);
    if (n !== 2)
      assert.ok(
        kids(room).some((el) => find(el, `asked-${n}-next`)),
        "padding is outside Do next",
      );
  }
});

test("Do next moves a row and card together, can be undone, and rolls back a failed save", async () => {
  const { calls, exec } = saving(() => 1),
    page = await mod({
      ...shared(CLEAR, work()),
      exec,
      asked: [want(1, "next"), want(2, "next"), want(3, "next"), want(4, "working")],
      height: 2100,
    }),
    finish = waited(page),
    order = () => text(page.at("section-asked")).match(/Ask [123]/g);
  page.click("asked-group-next");
  finish();
  assert.equal(page.at("asked-4-next"), null);
  assert.doesNotMatch(text(page.at("section-asked")), /Do next/);
  page.at("asked-1-next-stop").handlers.on_key_down({ key: "enter" }, page.cx);
  assert.deepEqual(order(), ["Ask 1", "Ask 3", "Ask 2"]);
  page.click("asked-as-board");
  finish();
  assert.equal(text(page.at("asked-1-next")), "Starts next");
  let menu;
  page.docs.rowMenu.ask = (all) => (menu = all);
  page.at("asked-2").handlers["on_mouse_down right"]({ position: { x: 1, y: 1 } }, page.cx);
  menu.find((item) => item.label === "Do next").action(page.cx);
  assert.deepEqual(order(), ["Ask 2", "Ask 1", "Ask 3"]);
  page.click("asked-2-next");
  assert.deepEqual(order(), ["Ask 1", "Ask 3", "Ask 2"]);
  assert.deepEqual(calls, []);
  await undoOver(page, finish);
  assert.deepEqual(calls, ["order 1 first"]);
  await looked(page, () => !pressed().length);
  assert.deepEqual(order(), ["Ask 3", "Ask 2", "Ask 1"]);
});

test("Not needed and reversing a move explain when the first save is still running", async () => {
  const notes = [],
    page = await mod({
      ...shared(CLEAR, work()),
      asked: [want(1, "next"), want(2, "next")],
      localStorage: opened("next"),
      height: 2100,
      notify: (note) => notes.push(note),
    });
  page.click("asked-2-next");
  const saving = saves(pressed()[0].id);
  page.click("asked-2");
  for (const action of ["drop", "next"]) {
    page.click(`asked-2-${action}`);
    assert.match(notes.shift()?.body ?? "", /Ask 2.*[Tt]ry again/);
    assert.deepEqual(pressed(), [saving]);
  }
  page.it.list.settled.isIn(saving);
  page.click("asked-2-drop");
  assert.equal(pressed()[0].as, "dropped");
});

test("a second move of the same waiting request puts it first again, and a saved move takes one press to reset", async () => {
  const { calls, exec } = saving(),
    page = await mod({
      ...shared(CLEAR, work()),
      exec,
      asked: [want(1, "next"), want(2, "next"), want(3, "next", HOUR, { position: -1 })],
      height: 2100,
      localStorage: opened("next"),
    }),
    finish = waited(page);
  assert.equal(text(page.at("asked-3-next")), "Starts next");
  page.click("asked-3-next");
  assert.ok(page.at("asked-3-next-stop"));
  await undoOver(page, finish);
  assert.deepEqual(calls, ["order 3 reset"]);
  page.click("asked-1-next");
  page.click("asked-2-next");
  page.click("asked-1-next");
  assert.equal(text(page.at("asked-1-next")), "Starts next");
  assert.ok(page.at("asked-2-next-stop"));
});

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
  assert.match(text(page.at("asked-1")), /Go to HQI've done itNot nowNot neededAdd a noteYou\sasked at .*$/);
  page.click("asked-1-session");
  assert.equal(windowOf(said().at(-1)), "t9");
  assert.match(
    text(page.at("asked-2")),
    /Plain words\.No filler\..*CopyI've done itNot nowNot neededAdd a noteYou\sasked at .*$/,
  );
  page.click("asked-2-start");
  assert.deepEqual(copied, ["Plain words.\nNo filler."]);
  assert.match(text(page.at("asked-2")), /CopiedI've done itNot nowNot neededAdd a noteYou\sasked at .*$/);
  finish();
  assert.match(text(page.at("asked-2")), /CopyI've done itNot nowNot neededAdd a noteYou\sasked at .*$/);
  assert.equal(page.at("asked-3-session"), null);
  assert.ok(page.at("asked-3-start"));
});

test("one press on Home copies the words and opens the page, with its steps in sight, and then I've done it hands it over to be checked", async (t) => {
  const { calls, exec } = saving(),
    copied = [],
    opened = [],
    its = want(1, "needs-you", HOUR, {
      by: "hq",
      more: "Add the five sites",
      copy: "a.test",
      links: ["https://claude.ai/settings"],
      steps: ["Open Environments", "Paste them", "Press Save"],
    }),
    list = [its],
    page = await mod({ ...shared(CLEAR, work()), asked: list, exec, height: 2100 }),
    finish = waited(page),
    row = () => text(page.at("asked-1")),
    now = Date.now();
  globalThis.tcKept?.facts.delete("tc.asks.started");
  page.cx.write_to_clipboard = (words) => copied.push(words);
  page.cx.open_url = (url) => opened.push(url);
  assert.match(row(), /Add the five sitesCopy and open/, "its button is there with the row shut");
  page.click("asked-1-start");
  assert.deepEqual([copied, opened], [["a.test"], ["https://claude.ai/settings"]]);
  assert.match(row(), /1\.Open Environments2\.Paste them3\.Press Savea\.test.*Copied/);
  t.mock.timers.enable({ apis: ["Date"], now: now + 5000 });
  assert.match(row(), /I've done itCopied.*Not nowNot neededAdd a noteYou\sasked at .*$/);
  page.click("asked-1-did");
  assert.match(
    row(),
    /3\.Press Savea\.test.*You did it, sending in a moment\s*Undo/,
    "with its Undo where the button was",
  );
  assert.equal(page.at("asked-1-start"), null);
  await page.settle();
  assert.deepEqual(calls, []);
  t.mock.timers.setTime(now + 15_000);
  finish();
  await page.settle();
  assert.deepEqual(calls, ["1 working --did --own"]);
  t.mock.timers.reset();
});

test("one you did your part of says who checks it, and one that isn't right says what is still missing", async () => {
  const checked = (checks) =>
      mod({
        ...shared({ ...CLEAR, atWork: ["hq"], ...(checks && { checks }) }, work()),
        asked: [want(1, "working", HOUR / 2, { by: "hq", did: Date.now() - HOUR / 2 })],
        height: 2100,
      }),
    says = async (check) => text((await checked(check && { 1: check })).at("asked-1"));
  assert.match(await says(null), /Waiting for a check/);
  assert.match(await says({ who: "HQ", has: true }), /HQ is checking it/);
  assert.match(await says({ who: "nav", has: false }), /On its way to nav/);
  const alone = await checked({ 1: { who: null, has: false } });
  assert.match(text(alone.at("asked-1")), /Checked once HQ is open/);
  alone.click("asked-1");
  assert.ok(alone.at("asked-1-done"));
  const back = await mod({
    ...shared(CLEAR, work()),
    asked: [want(1, "needs-you", HOUR, { more: "One site is not there", missed: true })],
    height: 2100,
  });
  assert.match(text(back.at("asked-1")), /Not yet: One site is not there/);
});

test("Not now on Home puts one under Not started, as waiting for a date, and it can be brought back", async () => {
  const { calls, exec } = saving(),
    page = await mod({
      ...shared(CLEAR, work()),
      asked: [want(1, "needs-you", HOUR, { more: "Do it", copy: "x" }), want(2, "next")],
      exec,
      height: 2100,
    }),
    finish = waited(page);
  page.click("asked-1");
  page.click("asked-1-later");
  assert.match(text(page.at("asked-1")), /Back tomorrow.*Undo/);
  assert.match(text(page.at("section-asked")), /2 open/, "it's still open");
  assert.doesNotMatch(text(page.at("section-asked")), /starts later/, "it's put away once its Undo is over");
  await undoOver(page, finish);
  await looked(page, () => !pressed().length); // It looks in the log first.
  assert.equal(text(page.at("asked-group-next")), "Not started21 starts later");
  assert.doesNotMatch(text(page.at("section-asked")), /Needs you/);
  page.click("asked-group-next");
  assert.match(text(page.at("asked-1")), /Put away/);
  page.click("asked-1");
  page.click("asked-1-back");
  assert.match(text(page.at("section-asked")), /Needs you/);
  assert.deepEqual(calls, []);
});

test("a new one you settle stays where it was, with its Undo under your hand", async () => {
  for (const height of [700, 1080]) {
    const old = Array.from({ length: 7 }, (_, i) => want(i + 1, "needs-you", 2 * HOUR, { more: "Do it" })),
      page = await mod({
        ...shared(CLEAR, work()),
        localStorage: LOOKED,
        asked: [...old, want(8, "needs-you", 60_000, { more: "Do it" })],
        height,
      }),
      was = titles(page);
    assert.equal(was[0], 8, "a new one leads");
    page.click("asked-8");
    page.click("asked-8-later");
    assert.deepEqual(titles(page), was);
    assert.ok(page.at("asked-8-undo"));
  }
});

test("Working, closed by hand, opens for a request that gets its turn", async () => {
  const { askedIn } = await loadMod("tc-docs/home-asked.js");
  const list = [want(1, "working", 2 * HOUR, { by: "nav" }), want(2, "working", 3 * HOUR, { by: "pay" })],
    looked = { isNews: () => false, isNew: () => false },
    stands = (all, atWork, hand) =>
      askedIn(all, { looked, atWork: atWork && new Set(atWork) }, { working: 2 }, hand).find(
        ({ id }) => id === "working",
      ),
    hand = new Map([["working", { open: false, had: stands(list, ["nav"]).had() }]]);
  assert.deepEqual(stands(list, ["nav"], hand).shown, []);
  for (const atWork of [["nav", "pay"], ["pay"]])
    assert.ok(stands(list, atWork, hand).shown.some(({ number }) => number === 2));
  assert.equal(
    stands([...list, want(3, "working", HOUR, { by: "tax" })], ["nav", "tax"], hand).isOver,
    true,
    "another",
  );
});

// Home with these requests, and typing in the box of the one that's open.
async function noted(asked, more = {}) {
  const { calls, exec } = saving(),
    page = await mod({ ...shared(CLEAR, work()), asked, exec, height: 2100, ...more }),
    finish = waited(page),
    own = page.it.notes.own;
  delete host.state.shared["tc.asks.words"]; // Shared state outlives a test, as it does a reload.
  globalThis.tcWrote.copies.clear();
  return {
    ...page,
    calls,
    finish: () => {
      page.draw();
      page.it.notes.follow(page.cx); // As the box does right after a draw.
      finish();
    },
    own,
    type: (words) => {
      own.input.listeners.focus({}, page.cx);
      own.input.set_value(words);
      own.input.set_selected_range({ start: words.length, end: words.length });
      own.input.listeners.change({}, page.cx);
    },
    enter: () => {
      own.input.listeners.submit({ shift: false }, page.cx);
      page.draw();
    },
  };
}

test("a note goes with a request's button on Home, and Enter in it says you did it", async () => {
  const page = await noted([want(1, "needs-you", HOUR, { more: "Do it", copy: "x" })]);
  assert.equal(page.at("own-asked-1"), null, "a closed row is as it was");
  page.click("asked-1");
  page.finish();
  page.type("All but `one`");
  page.enter();
  assert.match(text(page.at("asked-1")), /You did it, sending your note in a moment\s*Undo\s*All but `one`/);
  page.click("asked-1-undo");
  page.finish();
  assert.equal(page.own.input.value(), "All but `one`", "its box is there again as it was");
  page.click("asked-1");
  assert.match(text(page.at("asked-1-draft")), /^Unsent note: All but `one`$/, "its button is on the closed row too");
  page.click("asked-1");
  page.finish();
  page.click("asked-1-did");
  assert.deepEqual(page.calls, []);
  await undoOver(page, page.finish);
  assert.deepEqual(page.calls, ["1 working --did --own --note=All but `one`"]);
});

test("requests whose session stopped on a question never push out the one that waits for you, or shut the box you type in", async () => {
  const hq = (status) => [
      { name: "HQ", address: "t7", state: "live", labels: { "tc.agent": "hq" }, program: { agent: true }, status },
    ],
    page = await noted(
      [
        ...[1, 2, 3, 4, 5].map((n) => want(n, "working", HOUR / 2, { by: "hq" })),
        want(6, "needs-you", HOUR / 4, { more: "Paste it", copy: "x" }),
      ],
      { height: 1000, terminals: hq("working"), ...shared({ ...CLEAR, atWork: ["hq"] }, work()) },
    );
  page.click("asked-6");
  page.finish();
  page.type("half a sent");
  host.state.terminals = hq("blocked");
  page.finish();
  assert.match(text(page.at("asked-group-needs-you")), /^Needs you6/);
  assert.ok(page.at("own-asked-6"), "its box is still open");
  assert.equal(page.own.at?.id, 6);
  const rows = findAll(page.at("section-asked"), (el) => /^asked-\d+$/.test(el.elementId ?? ""));
  assert.equal(rows[0].elementId, "asked-6");

  // So is one that joins them behind more than the group shows.
  const own = await noted(
    [
      ...[1, 2, 3, 4, 5].map((n) => want(n, "needs-you", HOUR / 2, { more: "Paste it", copy: "x" })),
      want(6, "working", HOUR / 4, { by: "hq" }),
      want(7, "working", HOUR / 4, { by: "hq" }),
    ],
    { height: 1000, terminals: hq("working"), ...shared({ ...CLEAR, atWork: ["hq"] }, work()) },
  );
  own.click("asked-7");
  own.finish();
  assert.ok(own.it.list.open.has(7));
  host.state.terminals = hq("blocked");
  own.finish();
  assert.ok(own.at("asked-7"));
  assert.ok(own.it.list.open.has(7), "and it stays open");
  own.click("asked-7");
  own.draw();
  assert.ok(own.at("asked-7"), "shut, it folds where it stands before it goes");
  own.finish();
  own.it.openAsk(5, own.cx);
  own.finish();
  own.click("asked-5");
  own.finish();
  assert.ok(own.at("asked-5"), "a group opened as far as one you came for stays so");
});

// As in the Inbox (tc-side/home.test.mjs), with what a right-click offers too.
const KEPT = "Only mine";
test("words kept for a request go with no button on Home but those beside its open box", async () => {
  const yours = { more: "Do it", copy: "x" },
    ways = {
      "needs you": { ask: ["needs-you", HOUR, yours] },
      started: { ask: ["needs-you", HOUR, yours], isStarted: true },
      "not started": { ask: ["next"], group: "next" },
      "put away": { ask: ["needs-you", HOUR, yours], group: "next", isAway: true },
      "nobody there to check it": {
        ask: ["working", HOUR, { by: "hq", did: Date.now() - HOUR }],
        checks: { 1: { who: null, has: false } },
      },
    },
    went = [];
  for (const [way, { ask, group, isStarted, isAway, checks = {} }] of Object.entries(ways))
    for (const isOpen of [false, true]) {
      const fresh = async () => {
        const its = want(1, ...ask),
          page = await noted([its], {
            code: "a request's buttons",
            ...shared({ ...CLEAR, checks }, work()),
            ...(group && { localStorage: opened(group) }),
          });
        keepDraft(1, KEPT);
        if (isStarted) start(its, Date.now() - 5000);
        if (isAway) putAway(its);
        let rows = [];
        page.docs.rowMenu.ask = (all) => (rows = all);
        page.cx.write_to_clipboard = page.cx.open_url = () => {};
        if (isOpen) page.click("asked-1");
        page.finish();
        return {
          ...page,
          menu: () => (
            page.at("asked-1").handlers["on_mouse_down right"]?.({ position: { x: 1, y: 1 } }, page.cx),
            rows
          ),
        };
      };
      const first = await fresh(),
        ids = findAll(first.at("section-asked"), (n) => n.handlers?.on_click && n.elementId).map((n) => n.elementId),
        presses = [
          ...[...new Set(ids)].map((id) => [id, ({ click }) => click(id)]),
          ...first.menu().map(({ label }, i) => [`menu ${label}`, ({ menu, cx }) => menu()[i].action(cx)]),
        ];
      for (const [name, press] of presses) {
        const page = await fresh(),
          why = `${way}, ${isOpen ? "open" : "closed"}: ${name.replace("asked-1-", "")}`,
          box = page.at("own-asked-1"),
          isBeside = Boolean(box) && page.own.input.value() === KEPT && !name.startsWith("menu");
        press(page);
        const [one] = pressed(),
          left = host.state.shared["tc.asks.words"].drafts[1]?.words;
        assert.equal(one?.words ?? "", one && isBeside ? KEPT : "", why);
        assert.equal(left, one && isBeside ? undefined : KEPT, why);
        if (one) went.push(why);
      }
    }
  const all = (way, buttons, menu) => [
    ...(way === "started" ? ["started, closed: did"] : []),
    ...(way === "not started" ? ["not started, closed: next"] : []),
    ...menu.map((label) => `${way}, closed: menu ${label}`),
    ...buttons.map((id) => `${way}, open: ${id}`),
    ...menu.map((label) => `${way}, open: menu ${label}`),
  ];
  assert.deepEqual(went, [
    ...["needs you", "started"].flatMap((way) =>
      all(way, ["did", "later", "drop"], ["I've done it", "Not now", "Not needed"]),
    ),
    ...all("not started", ["next", "drop"], ["Do next", "Not needed", "Mark as done"]),
    ...all("put away", ["drop"], ["Not needed"]),
    ...all("nobody there to check it", ["done"], ["Mark as done"]),
  ]);
});

test("a press on Home as its row folds away takes nothing from the box that goes with it", async () => {
  const its = want(1, "needs-you", HOUR, { more: "Do it", copy: "x" }),
    page = await noted([its]);
  start(its, Date.now() - 5000);
  page.click("asked-1");
  page.finish();
  page.type("Only mine");
  page.click("asked-1");
  assert.ok(page.at("own-asked-1"), "it's still on its way out");
  page.click("asked-1-did");
  assert.equal(pressed()[0].words, "");
  assert.equal(host.state.shared["tc.asks.words"].drafts[1].words, "Only mine");
});

test("with two requests open the box is in the one you pressed last, and the other keeps its words", async () => {
  const page = await noted([
    want(1, "needs-you", HOUR, { more: "Do it", copy: "x" }),
    want(2, "needs-you", HOUR, { more: "This too", copy: "y" }),
  ]);
  page.click("asked-1");
  page.finish();
  page.type("For the first");
  page.click("asked-2");
  page.finish();
  assert.equal(page.own.at.id, 2);
  assert.equal(page.own.input.value(), "");
  assert.equal(text(page.at("own-says-asked-1")), "For the first");
  page.type("For the second");
  page.click("own-asked-1");
  page.finish();
  assert.equal(page.own.input.value(), "For the first");
  assert.equal(text(page.at("own-says-asked-2")), "For the second");
  page.click("asked-2-later");
  await undoOver(page, page.finish);
  await looked(page, () => notesOut().length); // It looks in the log first.
  assert.deepEqual(
    [page.calls, notesOut().map(({ as, words }) => [as, words])],
    [[], [["later", "For the second"]]],
    "it goes to whoever asked, and not in the log",
  );
});

test("what you wrote stays beside the request, line for line, and says while it hasn't gone and when it can't", async () => {
  const note = { as: "did", words: "One\n\nThree", at: Date.now() - HOUR },
    page = await noted([want(1, "live", HOUR, { more: "It works", note }), want(2, "live", HOUR, { note })]);
  page.it.list.hand.open("finished", { all: true });
  host.state.shared["tc.asks.words"] = {
    drafts: { 1: { words: "Too late", at: 1 } },
    pressed: [{ id: "a", number: 2, as: "later", words: "Not before Monday", at: 1, out: true }],
  };
  globalThis.tcWrote.copies.clear();
  page.click("asked-1");
  page.click("asked-2");
  assert.match(plain(page.at("asked-1-wrote-0")), /^You wrote (?:yesterday )?at \d+:\d\d[ap]mOne Three$/);
  assert.equal(plain(page.at("asked-1-wrote-1")), "You wrote this and didn't send itToo late");
  assert.equal(plain(page.at("asked-2-wrote-0")), "You wrote, and it hasn't gone yetNot before Monday");
  assert.match(
    plain(page.at("asked-2-wrote-1")),
    /^You wrote (?:yesterday )?at \d+:\d\d[ap]mOne Three$/,
    "beside what the log has",
  );
});

test("a request you don't need says so at once with an Undo, and is saved only once that's over", async () => {
  const { calls, exec } = saving(),
    list = [want(1, "needs-you", HOUR, { more: "Pick one" }), want(2, "next"), want(3, "live")],
    page = await mod({ ...shared(CLEAR, work()), asked: list, exec, height: 2100 }),
    finish = waited(page);
  page.click("asked-1");
  page.click("asked-1-drop");
  assert.match(text(page.at("asked-1")), /^Ask 1.*Pick one.*Not needed, saving in a moment\s*Undo/);
  assert.ok(!page.at("asked-1").handlers.on_click, "it only has its Undo");
  assert.match(text(page.at("section-asked")), /Needs youAsk 1/, "and isn't counted");
  page.click("asked-1-undo");
  await undoOver(page, finish);
  assert.deepEqual(calls, []);
  assert.match(
    text(page.at("asked-1")),
    /Pick one.*Not needed/,
    "it's open as it was, and stays past the first press's time",
  );

  page.click("asked-1-drop");
  await undoOver(page, finish);
  assert.deepEqual(calls, ["1 dropped --own"]);
  assert.equal(page.at("asked-1"), null);
  assert.doesNotMatch(text(page.at("section-asked")), /Needs you/, "the last of its group takes it along");
  list.shift();
  page.it.held.drop();
  assert.equal(page.at("asked-1"), null);
  assert.equal(page.it.list.settled.it.size, 0, "once the log has it there's nothing left to remember");
  assert.equal(page.it.list.open.size, 0);
});

test("a double click on Not needed or Undo is one press", async () => {
  const { calls, exec } = saving(),
    notes = [],
    page = await mod({
      ...shared(CLEAR, work()),
      asked: [want(1, "needs-you", HOUR, { more: "Pick one" })],
      exec,
      notify: (note) => notes.push(note),
      height: 2100,
    }),
    finish = waited(page),
    twice = (id) => {
      const { on_click } = page.at(id).handlers; // Both are on the button as it was drawn.
      on_click({}, page.cx);
      on_click({}, page.cx);
    };
  page.click("asked-1");
  twice("asked-1-drop");
  assert.match(text(page.at("asked-1")), /Not needed, saving in a moment.*Undo/);
  twice("asked-1-undo");
  assert.doesNotMatch(text(page.at("asked-1")), /Undo/);
  twice("asked-1-drop");
  await undoOver(page, finish);
  assert.deepEqual([calls, notes], [["1 dropped --own"], []]);
});

test("one you let go that a session brings back shows again, and an Undo leaves one as a session has changed it since", async () => {
  const { calls, exec } = saving(),
    list = [want(1, "needs-you", HOUR, { more: "Pick one" }), want(2, "next")],
    page = await mod({ ...shared(CLEAR, work()), asked: list, exec, height: 2100 }),
    finish = waited(page);
  page.click("asked-1");
  page.click("asked-1-drop");
  await undoOver(page, finish);
  assert.equal(page.at("asked-1"), null);
  await undoOver(page, finish, 60_000); // Home was out of sight, and the log is as it was again.
  assert.match(text(page.at("asked-1")), /^Ask 1\d+:\d\d[ap]m(?:Needs you\ssince \d+:\d\d[ap]m)?Pick one/);
  assert.equal(page.it.list.settled.it.size, 0);

  page.click("asked-1");
  page.click("asked-1-drop");
  list[0] = want(1, "live", 0, { more: "It was there already" });
  assert.match(
    text(page.at("asked-1")),
    /Not needed, saving in a moment.*Undo/,
    "its row stays as you pressed it till then",
  );
  page.click("asked-1-undo");
  await undoOver(page, finish);
  assert.equal(calls.length, 1, "nothing of the second");
  assert.doesNotMatch(text(page.at("section-asked")), /Needs you/);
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
      localStorage: opened("finished"),
    }),
    finish = waited(page),
    e = { position: { x: 10, y: 10 } };
  for (const n of [2, 3]) assert.ok(!page.at(`asked-${n}`).handlers["on_mouse_down right"]);
  let rows;
  page.docs.rowMenu.ask = (its) => (rows = its);
  page.at("asked-1").handlers["on_mouse_down right"](e, page.cx);
  assert.deepEqual(
    rows.map(({ label }) => label),
    ["I've done it", "Not now", "Not needed"],
  );
  rows[0].action(page.cx);
  assert.match(text(page.at("asked-1")), /You did it.*Undo/);
  await undoOver(page, finish);
  assert.deepEqual(calls, ["1 working --did --own"]);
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
  await undoOver(page, finish);
  await looked(page, () => notes.length); // It looks in the log first.
  finish();
  assert.match(text(page.at("asked-1")), /^Ask 1\d+:\d\d[ap]m(?:Needs you\ssince \d+:\d\d[ap]m)?Pick one/);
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
      localStorage: opened("finished"),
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

test("a request that came with a before and an after has them over each other, and no button for either", async () => {
  const dir = tempFolder("asked-both-").replaceAll("\\", "/"),
    png = (wide, high) => {
      const data = Buffer.alloc(33);
      data.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
      data.writeUInt32BE(wide, 16);
      data.writeUInt32BE(high, 20);
      return data;
    };
  for (const [name, wide, high] of [
    ["menu-before", 1280, 720],
    ["menu-after", 1280, 720],
    ["cart-before", 1280, 720],
    ["cart-after", 800, 800],
  ])
    writeFileSync(`${dir}/${name}.png`, png(wide, high));
  mkdirSync(`${dir}/app/asked-images`, { recursive: true }); // Made once for a whole run, which the test before this one may have had.
  const both = (name) => ["before", "after"].map((side) => `${dir}/${name}-${side}.png`),
    page = await mod({
      ...shared(CLEAR, work()),
      home: dir,
      appHome: `${dir}/app`,
      asked: [want(1, "live", HOUR, { links: both("menu") }), want(2, "live", HOUR, { links: both("cart") })],
      height: 2100,
      localStorage: opened("finished"),
    });
  page.it.onPage = (press) => press(page.cx);
  for (const n of [1, 2]) page.click(`asked-${n}`);
  for (const until = performance.now() + 9000; performance.now() < until; await page.settle()) {
    page.draw();
    // Their files are read in no set order.
    if (
      ["pair-asked-1-pair|0", "asked-2-picture"].every((id) => findAll(page.at(id), (n) => n.kind === "image").length)
    )
      break;
  }
  const line = page.at("pair-asked-1-pair|0");
  assert.equal(findAll(line, (n) => n.kind === "image").length, 2);
  assert.ok(![0, 1].some((n) => page.at(`asked-1-link-${n}`)), "both are in sight");
  assert.ok(!page.at("pair-asked-2-pair|0"), "two of another shape can't lie over each other");
  page.click("enlarge-pair-asked-1-pair|0-frame");
  assert.deepEqual(
    host.ran.findLast(([name]) => name === "openOverlay")[1].props.pair.pictures.map((one) => one.file),
    both("menu"),
  );
  assert.ok(
    page.at("asked-2-link-0") && !page.at("asked-2-link-1"),
    "so the after is in sight, and the before a press away",
  );
});

test("a request's row that's drawn by itself reads its picture through its own draw", async () => {
  const page = await mod({
      ...shared(CLEAR, work()),
      appHome: tempFolder("asked-own-"),
      asked: [want(1, "live", HOUR, { links: ["/nowhere/own-draw.png"] })],
      height: 2100,
      localStorage: opened("finished"),
    }),
    reads = [];
  page.it.onPage = (press) => press(page.cx);
  page.draw();
  const { rows } = page.it.views.views.get("asked").motion,
    own = rows.views.get("asked-1"),
    its = Object.assign(Object.create(page.cx), { spawn: (work) => void reads.push(work) });
  page.it.list.open.add(1);
  own.motion.fold("asked-1", true, page.cx);
  page.cx.spawn = () => assert.fail("cx is no longer valid"); // The list's draw is over.
  own.draw(dress(own.motion.on(theme(), its)), its);
  assert.ok(reads.length > 0);
});

test("each Home that waits for a request's picture hears when it's read", async () => {
  const { pictureOf } = await loadMod("tc-docs/asked-pictures.js"),
    told = [],
    reads = [],
    // As in Herdr, a draw's own handle is over by then, and only the one a spawn gives still works.
    home = (name) => ({
      notify: () => assert.fail("cx is no longer valid"),
      spawn: (work) => void reads.push(work({ sleep: async () => {}, notify: () => told.push(name) })),
    });
  host.reset({ appHome: tempFolder("asked-") });
  for (const name of ["one", "two"]) assert.equal(pictureOf("/nowhere/gone.png", home(name)), undefined);
  await Promise.all(reads);
  assert.deepEqual([told, pictureOf("/nowhere/gone.png", home("three"))], [["one", "two"], null]);
});

function projects(active, only = null, more = {}) {
  return {
    "tc.projects": {
      active,
      of: { export: "billing", nav: "shop", tax: "billing" },
      names: {},
      spaces: { billing: "s2" },
      ...more,
    },
    "tc.projects.only": only,
  };
}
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

test("shop, billing and All keep their own requests and counts in both views", async () => {
  const page = await mod({
    ...shared(
      { ...CLEAR, atWork: ["nav"] },
      work([agent("nav", "working"), agent("export", "waiting", { sleeps: true })]),
      projects(["shop", "billing"]),
    ),
    asked: [
      want(1, "working", HOUR, { project: "shop", by: "nav" }),
      want(2, "working", HOUR, { project: "billing", by: "export" }),
      want(3, "working", 30 * DAY, { project: "billing", by: "tax" }),
      want(4, "next", HOUR, { project: "shop" }),
      want(5, "live", HOUR, { project: "shop" }),
    ],
    localStorage: opened("next", "finished"),
    height: 2100,
  });
  for (const view of ["list", "board"]) {
    if (view === "board") page.click("asked-as-board");
    for (const [only, ids, counts] of [
      ["shop", [1, 4, 5], [1, 0, 1, 1]],
      ["billing", [2, 3], [0, 1, 1, 0]],
      [null, [1, 2, 3, 4, 5], [1, 1, 2, 1]],
    ]) {
      host.state.shared["tc.projects.only"] = only;
      const prefix = view === "list" ? "asked-group-" : "board-name-requests-";
      const seen = new Set(titles(page));
      if (view === "board") {
        // With all states present, some cards are only drawn after scrolling sideways.
        const { strip } = page.it.board;
        for (let at = 0; at <= strip.end; at++) {
          strip.go(at, page.cx);
          strip.moving = null;
          for (const id of titles(page)) seen.add(id);
        }
      }
      assert.deepEqual([...seen].sort(), ids, `${view} ${only}`);
      assert.equal(text(page.at("asked-heading")), `Your requests${counts[0] + counts[1] + counts[2]} open`);
      assert.deepEqual(
        ["working", "waiting", "next", "finished"].map((key) => {
          const head = page.at(prefix + key);
          return head ? Number(text(head).match(/\d+/)[0]) : 0;
        }),
        counts,
      );
    }
  }
});

for (const view of ["list", "board", "timeline"]) {
  const across = async (more = []) =>
    noted(
      [
        want(1, "needs-you", HOUR, { project: "shop", more: "Check cart", copy: "cart" }),
        want(2, "needs-you", HOUR, { by: "tax", more: "Check tax" }),
        want(3, "next", HOUR, { project: "billing" }),
        ...more,
      ],
      {
        ...shared(CLEAR, work(), projects(["shop", "billing", "empty", "old"], "shop", { names: { tax: "billing" } })),
        localStorage: { ...opened("next"), "home.asked": view },
      },
    );
  test(`${view}: switching projects releases held requests even if the old pointer moves again`, async () => {
    const { showOnly } = await loadMod("../shared/projects.js"),
      page = await across(),
      shop = page.at("section-asked");
    shop.handlers.on_hover(true, page.cx);
    assert.deepEqual(titles(page), [1]);
    showOnly("billing");
    assert.deepEqual(titles(page).sort(), [2, 3]);
    shop.handlers.on_mouse_move({}, page.cx);
    assert.deepEqual(titles(page).sort(), [2, 3]);
    if (view !== "timeline") assert.equal(text(page.at("asked-heading")), "Your requests2 open");
    page.at("section-asked").handlers.on_mouse_move({}, page.cx);
    showOnly(null);
    assert.deepEqual(titles(page).sort(), [1, 2, 3]);
    if (view !== "timeline") assert.equal(text(page.at("asked-heading")), "Your requests3 open");
  });
  test(`${view}: a cached draft is absent from the first draw of another project`, async () => {
    const { showOnly } = await loadMod("../shared/projects.js"),
      page = await across(),
      settle = keepRows(page.cx, page.it.views, page.draw);
    keepDraft(1, "Cart draft");
    settle();
    assert.match(text(page.at("section-asked")), /Cart draft/);
    showOnly("billing");
    Object.defineProperty(page.docs.motion, "spent", { get: () => 25, configurable: true });
    assert.equal(find(page.docs.render(page.cx), "asked-1"), null, "the section's draw was deferred");
    delete page.docs.motion.spent;
    assert.equal(find(page.docs.render(page.cx), "asked-1"), null);
    settle();
    assert.deepEqual(titles(page).sort(), [2, 3]);
  });
  test(`${view}: changing projects on a busy Home keeps the requests and their switch in every frame`, async () => {
    const { showOnly } = await loadMod("../shared/projects.js"),
      page = await across([want(4, "next", HOUR, { project: "shop", asked: Date.now() - 3 * DAY })]);
    Object.assign(page.docs, { width: 1440, height: 2100 });
    if (view === "timeline") for (let i = 0; i < 3; i++) page.click("asked-before");
    page.draw();
    Object.defineProperty(page.docs.motion, "spent", { get: () => 25 });
    for (const project of ["billing", "empty", null, "shop", null]) {
      showOnly(project);
      for (let i = 0; i < 3; i++) {
        const frame = page.draw(),
          requests = find(frame, "section-asked");
        assert.ok(requests && find(requests, "asked-as-list"), `${project ?? "All"}, frame ${i + 1}`);
        if (project === "empty") assert.match(text(requests), /Nothing you asked/);
        if (!project && view === "timeline") {
          assert.ok(find(requests, "asked-4"));
          assert.equal(find(requests, "asked-1"), null, "still on the earlier day");
        }
      }
    }
  });
  test(`${view}: Undo and its words belong to the original project and All`, async () => {
    const { showOnly } = await loadMod("../shared/projects.js"),
      page = await across();
    page.click("asked-1");
    page.finish();
    page.type("Cart note");
    page.click("asked-1-did");
    assert.equal(text(page.at("asked-1-typed-0")), "Cart note");
    showOnly("billing");
    assert.doesNotMatch(text(page.at("section-asked")), /Cart note|Undo/);
    assert.deepEqual(titles(page).sort(), [2, 3]);
    showOnly("empty");
    assert.match(text(page.at("section-asked")), /Nothing you asked for in empty yet$/);
    assert.equal(page.at("asked-1-undo"), null);
    assert.doesNotMatch(text(page.at("section-asked")), /Cart note|Undo/);
    showOnly(null);
    assert.deepEqual(titles(page).sort(), [1, 2, 3]);
    if (view !== "timeline") assert.equal(text(page.at("asked-heading")), "Your requests2 open");
    assert.equal(text(page.at("asked-1-typed-0")), "Cart note");
    const oldUndo = page.at("asked-1-undo");
    showOnly("shop");
    page.draw();
    oldUndo.handlers.on_click({}, page.cx);
    assert.equal(pressed().length, 1, "the old All view no longer takes presses");
    page.click("asked-1-undo");
    page.finish();
    if (!page.at("own-asked-1")) page.click("asked-1");
    page.finish();
    assert.equal(page.own.input.value(), "Cart note");
    await undoOver(page, page.finish);
    assert.deepEqual(page.calls, []);
  });
  test(`${view}: an empty project leaves no active editor for another project's draft`, async () => {
    const { showOnly } = await loadMod("../shared/projects.js"),
      page = await across();
    page.click("asked-1");
    page.finish();
    page.type("Only for shop");
    const input = page.own.input;
    showOnly("empty");
    input.listeners.submit({ shift: false }, page.cx);
    assert.deepEqual(pressed(), [], "Enter before the next draw");
    page.draw();
    input.listeners.submit({ shift: false }, page.cx);
    page.finish();
    assert.deepEqual(pressed(), []);
    assert.equal(page.own.at, null);
    input.set_value("Only for shop!");
    input.listeners.change({}, page.cx);
    showOnly("billing");
    page.click("asked-2");
    page.finish();
    assert.equal(page.own.input.value(), "");
    page.type("Only for billing");
    showOnly(null);
    page.finish();
    assert.equal(page.it.notes.wordsOf({ number: 1 }), "Only for shop!");
    assert.equal(page.it.notes.wordsOf({ number: 2 }), "Only for billing");
  });
  test(`${view}: only the words on screen at the press go with it, even when the page runs late`, async () => {
    const { showOnly } = await loadMod("../shared/projects.js");
    for (const enter of [false, true]) {
      const page = await across(),
        queued = [];
      page.click("asked-1");
      page.finish();
      page.type("Original");
      const did = page.at("asked-1-did");
      page.it.onPage = (press) => queued.push(press);
      if (enter) page.own.input.listeners.submit({ shift: false }, page.cx);
      else did.handlers.on_click({}, page.cx);
      showOnly("empty");
      page.finish();
      keepDraft(1, "Newer edit");
      showOnly("shop");
      page.finish();
      for (const press of queued.splice(0)) press(page.cx);
      assert.deepEqual(
        pressed().map(({ words }) => words),
        ["Original"],
      );
      assert.equal(page.it.notes.wordsOf({ number: 1 }), "Newer edit");
      page.click("asked-1-undo");
      showOnly("empty");
      page.finish();
      for (const press of queued.splice(0)) press(page.cx);
      assert.equal(page.it.notes.wordsOf({ number: 1 }), "Original\nNewer edit");
    }
  });
  test(`${view}: an old section cannot mix projects or act before the page redraws`, async () => {
    const { showOnly } = await loadMod("../shared/projects.js"),
      { press } = await loadMod("../shared/request-notes.js"),
      page = await across();
    page.click("asked-1");
    page.finish();
    page.type("Cart");
    const button = page.at("asked-1-did"),
      old = page.it.views.views.get(view === "board" ? "board" : "asked");
    press(page.it.log.asks[1], "did", "Tax");
    showOnly("billing");
    assert.equal(text(old.entity), "");
    button.handlers.on_click({}, page.cx);
    assert.deepEqual(
      pressed().map(({ number }) => number),
      [2],
    );
    assert.equal(text(page.at("asked-2-typed-0")), "Tax");
    assert.equal(page.it.notes.wordsOf({ number: 1 }), "Cart");
  });
  test(`${view}: a shared Undo can be the only request left in its project`, async () => {
    const { showOnly } = await loadMod("../shared/projects.js"),
      { press } = await loadMod("../shared/request-notes.js"),
      page = await across();
    showOnly("empty");
    page.draw();
    const [ask] = page.it.log.asks.splice(0, 1);
    press(ask, "did", "Only for Shop");
    assert.match(text(page.at("section-asked")), /Nothing you asked for in empty yet$/);
    assert.equal(page.at("asked-1-undo"), null);
    assert.doesNotMatch(text(page.at("section-asked")), /Only for Shop|Undo/);
    showOnly("shop");
    assert.equal(text(page.at("asked-1-typed-0")), "Only for Shop");
    showOnly(null);
    assert.deepEqual(titles(page).sort(), [1, 2, 3]);
    page.click("asked-1-undo");
    showOnly("shop");
    assert.match(text(page.at("section-asked")), /Nothing you asked for in shop yet$/);
    assert.equal(page.at("asked-1-undo"), null);
    assert.equal(page.it.notes.wordsOf(ask), "Only for Shop");
  });
  test(`${view}: leaving Shop's old Undo cannot end the hover on All's Undo`, async () => {
    const { showOnly } = await loadMod("../shared/projects.js"),
      page = await across();
    page.click("asked-1");
    page.finish();
    page.type("Still deciding");
    page.click("asked-1-did");
    const shop = page.at("asked-1-undo").handlers;
    shop.on_hover(true, page.cx);
    showOnly(null);
    const all = page.at("asked-1-undo").handlers;
    all.on_hover(true, page.cx);
    shop.on_hover(false, page.cx);
    await undoOver(page, page.finish);
    assert.deepEqual(page.calls, []);
    all.on_hover(false, page.cx);
    shop.on_hover(true, page.cx);
    await undoOver(page, page.finish, 3000);
    assert.deepEqual(page.calls, ["1 working --did --own --note=Still deciding"]);
  });
  test(`${view}: a previous Undo cannot cancel a replacement press on the same request`, async () => {
    const { press } = await loadMod("../shared/request-notes.js"),
      page = await across(),
      ask = page.it.log.asks[0];
    press(ask, "did", "First");
    const old = page.at("asked-1-undo").handlers,
      next = press(ask, "dropped", "Second");
    old.on_click({}, page.cx);
    assert.deepEqual(pressed(), [next]);
    assert.equal(page.it.notes.wordsOf(ask), "First");
    assert.equal(text(page.at("asked-1-typed-0")), "Second");
    page.click("asked-1-undo");
    assert.equal(page.it.notes.wordsOf(ask), "Second\nFirst");
  });
  test(`${view}: only the latest layout can release a hover on Undo`, async () => {
    const { showOnly } = await loadMod("../shared/projects.js"),
      page = await across();
    page.click("asked-1");
    page.finish();
    page.type("Hold this");
    page.click("asked-1-did");
    showOnly("billing");
    page.draw();
    showOnly(null);
    const previous = [];
    for (const layout of [view, ...["list", "board", "timeline"].filter((other) => other !== view), view]) {
      page.it.showAs(layout, page.cx);
      const undo = page.at("asked-1-undo").handlers;
      undo.on_hover(true, page.cx);
      for (const old of previous) old.on_hover(false, page.cx);
      await undoOver(page, page.finish, 9000);
      assert.deepEqual(page.calls, [], layout);
      previous.push(undo);
    }
    page.click("asked-1-undo");
    assert.equal(page.it.notes.wordsOf({ number: 1 }), "Hold this");
  });
  test(`${view}: a late Bring back cannot withdraw another project's queued note`, async () => {
    const { showOnly } = await loadMod("../shared/projects.js"),
      { press, isSaved } = await loadMod("../shared/request-notes.js"),
      page = await across(),
      ask = page.it.log.asks[0];
    putAway(ask);
    isSaved(press(ask, "later", "Tomorrow").id);
    page.click("asked-1");
    page.finish();
    const back = page.at("asked-1-back");
    showOnly("billing");
    back.handlers.on_click({}, page.cx);
    assert.equal(notesOut()[0]?.words, "Tomorrow");
    page.draw();
    showOnly("shop");
    if (!page.at("asked-1-back")) page.click("asked-1");
    const queued = [];
    page.it.onPage = (press) => queued.push(press);
    page.click("asked-1-back");
    showOnly("billing");
    for (const press of queued) press(page.cx);
    assert.deepEqual(notesOut(), []);
    assert.equal(page.it.notes.wordsOf(ask), "Tomorrow");
  });
  test(`${view}: two pending notes survive a log update, a search and a switch during hover`, async () => {
    const { showOnly } = await loadMod("../shared/projects.js"),
      page = await across([want(4, "live", DAY, { project: "old" })]);
    for (const [project, number] of [
      ["shop", 1],
      ["billing", 2],
    ]) {
      showOnly(project);
      page.click(`asked-${number}`);
      page.finish();
      page.type(`${project} words`);
      // Herdr ends the section's timers when it goes. The page itself stays.
      const row = { ...page.cx, timer: { after() {} } };
      page.at(`asked-${number}-did`).handlers.on_click({}, row);
      assert.equal(text(page.at(`asked-${number}-typed-0`)), `${project} words`);
    }
    const undo = page.at("asked-2-undo");
    undo.handlers.on_hover(true, page.cx);
    page.it.log.asks.splice(0, 1);
    showOnly("old");
    if (view === "timeline") assert.deepEqual(titles(page), [4]);
    else assert.match(text(page.at("section-asked")), /Earlier requests are in Timeline/);
    showOnly("shop");
    assert.equal(text(page.at("asked-1-typed-0")), "shop words");
    page.it.openAsk(2, page.cx);
    const visible = titles(page);
    // A search can scroll Not started off the left of the board.
    const ids =
      view === "board" ? page.it.board.lies.all.flatMap(({ cards }) => cards.map(({ id }) => Number(id))) : visible;
    assert.deepEqual(ids.sort(), view === "timeline" ? [1, 2, 3, 4] : [1, 2, 3]);
    assert.equal(text(page.at("asked-2-typed-0")), "billing words");
    page.click("asked-1-undo");
    showOnly("empty");
    await undoOver(page, page.finish);
    assert.deepEqual(page.calls, []);
    undo.handlers.on_hover(false, page.cx);
    await undoOver(page, page.finish, 3000);
    assert.deepEqual(page.calls, ["2 working --did --own --note=billing words"]);
    assert.equal(page.it.notes.wordsOf({ number: 1 }), "shop words");
  });
}

test("with two projects on the go a card and an agent each say theirs, and with one nothing does", async () => {
  const page = await mod(inTwo());
  assert.match(text(page.at("needs-question 1-card")), /export.*in billing/);
  page.show("agents");
  assert.match(text(page.at("face-export")), /^in billing/, "its name is the title here");
  const alone = await mod({
    ...shared(
      asks([{ ...question("1"), from: "export", project: "billing" }]),
      work([agent("export", "working")]),
      projects(["billing"]),
    ),
  });
  assert.doesNotMatch(text(alone.draw()), /in billing/);
  alone.show("agents");
  assert.doesNotMatch(text(alone.at("face-export")), /in billing/);
  alone.click("agents-view-steps");
  assert.doesNotMatch(text(alone.at("work-export")), /in billing/);
});

test("an empty project names where there are no requests in every view", async () => {
  const page = await mod({
    ...shared(CLEAR, work(), projects(["shop", "billing"], "billing")),
    asked: [{ ...want(1, "working", HOUR), project: "shop" }],
  });
  for (const view of ["list", "board", "timeline"]) {
    page.click(`asked-as-${view}`);
    assert.match(text(page.at("section-asked")), /in billing/, view);
  }
  host.state.shared["tc.projects.only"] = "shop";
  assert.match(text(page.at("section-asked")), /Ask 1/);
});

test("with one project shown, a request whose card is another's is listed and counted, and one just answered is neither", async () => {
  const card = { ...question("1"), number: "7", from: "nav", project: "billing" },
    look = async (items) => {
      const page = await mod({
        ...shared(
          asks(items, { carded: [1] }),
          work([]),
          projects(["shop", "billing"], "shop", { names: { nav: "shop" } }),
        ),
        asked: [want(1, "needs-you", HOUR, { by: "nav", questions: ["7"] })],
      });
      return [titles(page), /1request needs you/.test(text(page.draw()))];
    };
  assert.deepEqual(await look([card]), [[1], true]);
  assert.deepEqual(await look([{ ...card, project: "shop" }]), [[], false]);
  assert.deepEqual(await look([]), [[], false], "its answer is on its way");
});

test("another project or lane has only its own cards at once, though the pointer is on the page", async () => {
  const page = await mod({ entries: [], ...inTwo(null) }),
    over = pointer(page);
  assert.equal(cardsOf(page), "123");
  over(true);
  host.state.shared["tc.projects.only"] = "shop";
  assert.equal(cardsOf(page), "2");
  Object.assign(host.state.shared, projects(["shop", "billing"], "Everyday", { bare: ["Everyday"] }));
  assert.equal(cardsOf(page), "3");
});

test("with one project shown, Home has its cards, agents and rows, still counts everything that needs you, and a press brings the rest back", async () => {
  const page = await mod({
    entries: [broke("a", { repo: "shop" }), broke("b", { repo: "billing" })],
    ...inTwo("shop"),
  });
  assert.equal(cardsOf(page), "2");
  assert.match(
    text(page.draw()),
    /1question needs you/,
    "its number is of what's under it, and the line below has the rest",
  );
  assert.ok(page.at("crew-nav-face"));
  assert.equal(page.at("crew-export-face"), null);
  assert.ok(page.at("wrong-a"));
  assert.equal(page.at("wrong-b"), null);
  assert.equal(text(page.at("needs-elsewhere")), "2 more in billing and Everyday");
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
  assert.match(text(wants.draw()), /1request needs you/, "and so are your requests, where only those are listed");
  assert.equal(text(wants.at("needs-elsewhere")), "2 more in billing and Everyday");
});

// Two projects under the lane Projects, dotfiles alone in Setup, and something in none, as most days have.
const inLanes = (only, more = {}) =>
  projects(["shop", "billing", "dotfiles"], only, { bare: ["Everyday"], names: { nav: "shop" }, ...more });

test("Board and List show just the chosen project's requests and counts, and All brings both back", async () => {
  const page = await mod({
    ...shared(CLEAR, work(), projects(["shop", "billing"])),
    localStorage: opened("next"),
    asked: [
      want(1, "needs-you", HOUR, { project: "shop" }),
      want(2, "next", HOUR, { project: "billing" }),
      want(3, "needs-you", HOUR, { project: "billing" }),
      want(4, "next", HOUR, { project: "shop" }),
      want(5, "next", HOUR, { project: "shop" }),
    ],
  });
  for (const mode of ["board", "list"]) {
    page.click(`asked-as-${mode}`);
    for (const [only, items, next] of [
      ["shop", [1, 4, 5], 2],
      ["billing", [2, 3], 1],
      [null, [1, 2, 3, 4, 5], 3],
    ]) {
      host.state.shared["tc.projects.only"] = only;
      const section = page.at("section-asked");
      assert.deepEqual(
        [1, 2, 3, 4, 5].filter((i) => find(section, `asked-${i}`)),
        items,
        `${mode} in ${only}`,
      );
      assert.ok(text(section).includes(`${items.length} open`));
      assert.ok(text(section).includes(`Not started${next}`));
      assert.ok(text(section).includes(`Needs you${items.length - next}`));
    }
  }
});

test("a lane shows what's in its projects, Everyday what's in none, and the rest that needs you is a press away", async () => {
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
    ),
    needs = asks([
      { ...question("1"), from: "nav", project: "shop" },
      { ...question("2"), project: "billing" },
      { ...question("3"), project: null },
      { ...question("4"), project: "dotfiles" },
    ]);
  const page = await mod({
    localStorage: opened("next"),
    entries: [broke("a", { repo: "shop" }), broke("b", { repo: null, by: null })],
    asked: [want(1, "working", HOUR / 2, { by: "hq" }), want(2, "next", HOUR), want(3, "working", HOUR, { by: "nav" })],
    shared: { ...shared({ ...needs, atWork: ["hq", "nav"] }, on).shared, ...inLanes("Projects") },
  });
  const there = () =>
      ["asked-1", "asked-2", "asked-3", "crew-lost-face", "crew-free-face", "crew-nav-face", "wrong-a", "wrong-b"]
        .filter((id) => page.at(id))
        .concat(["w1", "w2", "w3"].filter((id) => text(page.draw()).includes(`Pull ${id}`))),
    show = (name) => {
      host.state.shared["tc.projects.only"] = name;
    };
  assert.deepEqual(there(), ["asked-3", "crew-nav-face", "wrong-a", "w1", "w2"]);
  assert.equal(cardsOf(page), "12");
  assert.match(text(page.at("needs-question 1-card")), /in shop/, "a lane of two says which of them");
  assert.equal(text(page.at("needs-elsewhere")), "2 more in Everyday and Setup");
  show("Everyday");
  assert.deepEqual(there(), ["asked-1", "asked-2", "crew-lost-face", "crew-free-face", "wrong-b", "w3"]);
  assert.doesNotMatch(text(page.at("needs-question 3-card")), /in Everyday/, "which goes without saying here");
  assert.equal(text(page.at("needs-elsewhere")), "3 more in Projects and Setup");
  show(null);
  assert.match(text(page.at("needs-question 3-card")), /in Everyday/);
  assert.match(text(page.at("asked-1")), /in Everyday/);
  const review = { ...pull("review-4", "billing"), number: 4, asked: Date.now(), state: "open" },
    asked = await mod({
      shared: { ...shared(CLEAR, { ...work(), reviews: [review] }).shared, ...inLanes("Setup") },
    });
  assert.equal(text(asked.at("needs-elsewhere")), "1 in Projects", "a teammate's pull request waits for you too");
  asked.click("needs-elsewhere");
  assert.equal(asked.at("needs-elsewhere"), null);
});

test("an agent that waits on you in another lane is said on the Agents page, a press away", async () => {
  const page = await mod({
    page: "agents",
    shared: {
      ...shared(CLEAR, work([agent("lost", "blocked"), agent("free", "working")])).shared,
      ...inLanes("Setup"),
    },
  });
  assert.match(text(page.draw()), /No agents are running in Setup/);
  assert.equal(
    text(page.at("agents-elsewhere")),
    "1 in Everyday needs you",
    "one that waits on you is never out of sight unsaid",
  );
  page.click("agents-elsewhere");
  assert.equal(host.state.shared["tc.projects.only"], null);
  assert.equal(page.at("agents-elsewhere"), null);
});

test("a blocked worker stays in the other lane notice until its row can appear", async () => {
  const page = await mod({ page: "agents", ...shared(CLEAR, work([agent("lost", "blocked")]), inLanes("Setup")) });
  const { handlers } = page.at("page-rows");
  handlers.on_mouse_move({}, page.cx);
  const known = host.state.shared["tc.projects"];
  host.state.shared["tc.projects"] = { ...known, of: { ...known.of, lost: "dotfiles" } };
  assert.equal(page.at("face-lost"), null);
  assert.equal(text(page.at("agents-elsewhere")), "1 in Everyday needs you");
  handlers.on_hover(false, page.cx);
  assert.ok(page.at("face-lost"));
  assert.equal(page.at("agents-elsewhere"), null);
});

test("without steps the ring belongs to the status, outside all five step columns", async () => {
  const agents = [
      agent("nav", "working", { steps: null }),
      agent("tax", "working", { steps: stepsOf({ now: "plan" }) }),
    ],
    page = await mod({ page: "agents", ...shared(CLEAR, work(agents), projects(["shop", "billing"])) });
  page.click("agents-view-steps");
  for (const grouped of [false, true]) {
    if (grouped) page.click("agents-by-project");
    for (const width of [1490, 900, 640, 390]) {
      page.docs.width = width;
      const row = page.at("work-nav"),
        plan = page.at("work-tax");
      assert.equal(ringsIn(row), 1);
      assert.equal(find(row, "steps-nav"), null);
      assert.ok(find(plan, "here-tax-plan"));
      if (width === 390) {
        assert.equal(text(find(row, "status-block-nav")), "Working");
        assert.equal(text(find(plan, "status-block-tax")), "Plan");
      } else {
        const span = kids(row).find((el) => text(el) === "No steps");
        assert.ok(span);
        assert.equal(ringsIn(span), 0, `no ring under Plan or any other heading at ${width}`);
        assert.ok(findAll(row, (el) => text(el) === "Working" && ringsIn(el) === 1).length);
      }
    }
  }
});

test("only Steps takes the wide pane, sharing it between the session, aligned steps and Now", async () => {
  const page = await mod({
      page: "agents",
      width: 2400,
      ...shared(CLEAR, work([agent("nav", "working", { says: "Checking changes" })])),
    }),
    left = () => style(page.at("page-rows"), "pl");
  const before = left();
  page.click("agents-view-steps");
  assert.equal(left(), before, "the header keeps the Cards margin");
  const { columnsOf } = await loadMod("tc-docs/home-style.js");
  for (const width of [1600, 2400, 3800]) {
    page.docs.width = width;
    const room = width - 152,
      { step, name, who } = columnsOf(room);
    assert.ok(step > 64 && name > 400 && who > 400);
    assert.equal(name + 5 * step + who, room);
    assert.equal(left() + style(page.at("steps-wide"), "ml"), 76, "only the table reaches into the margins");
    assert.equal(style(page.at("cell-nav-plan"), "w"), step);
    assert.equal(style(page.at("cell-nav-shipped"), "left"), 4 * step);
    assert.equal(text(page.at("now-nav")), "Checking changes");
  }
  page.docs.width = 1484;
  assert.equal(page.at("steps-wide"), null, "a few pixels of margin leave it in line with the page");
  page.docs.width = 2400;
  page.click("agents-view-table");
  assert.equal(left(), before);
  page.show("home");
  assert.ok(left() > 76);
});

test("wide Steps separates rows with a straight line independent of the rounded hover", async () => {
  const page = await mod({ page: "agents", width: 1920, ...shared(CLEAR, work([agent("nav", "working")])) });
  page.click("agents-view-steps");
  const row = page.at("work-nav");
  assert.ok(style(row, "rounded"));
  assert.ok(!style(row, "border_b"));
  assert.ok(kids(row).some((el) => style(el, "h") === 1 && style(el, "bottom") === 0 && !style(el, "rounded")));
});

test("a worktree's project arriving moves nobody under the pointer, then updates both pages", async () => {
  for (const view of ["home", "cards", "steps", "table", "sort"]) {
    const page = await mod({
      page: view === "home" ? "home" : "agents",
      ...shared(CLEAR, work([agent("notes", "working"), agent("nav", "working")]), projects(["billing", "shop"])),
    });
    if (view !== "home") page.click(`agents-view-${view === "sort" ? "table" : view}`);
    if (view === "sort") page.click("agents-sort-project");
    else page.click("agents-by-project");
    const order = () =>
      findAll(page.at("page-rows"), (n) => /^(?:crew|face|work)-(nav|notes)$/.test(n.elementId)).map((n) =>
        n.elementId.slice(5),
      );
    assert.deepEqual(order(), ["nav", "notes"], view);
    page.it.awake = 0;
    const { handlers } = page.at("page-rows");
    handlers.on_mouse_move({}, page.cx);
    const known = host.state.shared["tc.projects"];
    host.state.shared["tc.projects"] = { ...known, of: { ...known.of, notes: "billing" } };
    assert.deepEqual(order(), ["nav", "notes"], view);
    const before = page.drew();
    handlers.on_hover(false, page.cx);
    assert.ok(page.drew() > before, view);
    assert.deepEqual(order(), ["notes", "nav"], view);
  }
});

test("the table keeps Needs you first and adds the current step only where it fits", async () => {
  const { stepsFor } = await loadMod("tc-side/pipeline.js"),
    agents = [
      agent("cart", "blocked"),
      agent("tax", "blocked", { steps: stepsOf({ now: "review" }) }),
      agent("ask", "blocked", { steps: null }),
      agent("again", "blocked", { steps: stepsOf({ now: null }) }),
      agent("back", "blocked", { steps: stepsFor(null, { label: "shipped,build" }) }),
      agent("nav", "working"),
    ],
    page = await mod({ page: "agents", width: 1490, ...shared(CLEAR, work(agents)) });
  page.click("agents-view-table");
  for (const grouped of [false, true]) {
    if (grouped) page.click("agents-by-project");
    page.docs.width = 1490;
    const row = (id) => text(page.at(`work-${id}`));
    assert.match(row("cart"), /Needs youBuild$/);
    assert.match(row("back"), /Needs youBuild$/);
    assert.match(row("tax"), /Needs youReview$/);
    assert.match(row("nav"), /WorkingBuild$/);
    for (const id of ["ask", "again"]) assert.match(row(id), /Needs you$/);
    const order = () => findAll(page.at("section-table"), (n) => n.elementId?.startsWith("name-")).map(text);
    page.click("agents-sort-step");
    assert.deepEqual(order(), ["Tax", "Cart", "Back", "Ask", "Again", "Nav"]);
    page.click("agents-sort-step");
    assert.deepEqual(order(), ["Ask", "Again", "Cart", "Back", "Tax", "Nav"]);
    page.docs.width = 390;
    assert.match(row("cart"), /Needs you$/);
  }
});

test("at 390px an agent with no details keeps its name level with one that has an approval", async () => {
  const page = await mod({
    page: "agents",
    width: 390,
    ...shared(
      CLEAR,
      work([
        agent("receipts", "blocked", {
          name: "Send the receipts again",
          says: "Approve Bash: node scripts/send-receipts.mjs --since yesterday",
        }),
        agent("rename", "working", { name: "Rename the total", born: new Date().setHours(15, 40, 0, 0) }),
      ]),
    ),
  });
  page.click("agents-view-table");
  assert.match(text(page.at("work-rename")), /Opened 3:40pm/);
  assert.match(text(page.at("work-receipts")), /Approve Bash/);
  for (const id of ["receipts", "rename"]) assert.equal(style(page.at(`under-${id}`), "h"), 18);
});

test("new details in a compact table keep the same row height", async () => {
  const first = agent("nav", "working"),
    page = await mod({ page: "agents", width: 400, ...shared(CLEAR, work([first, agent("tax", "working")])) });
  page.click("agents-view-table");
  const height = () => style(page.at("work-nav"), "h"),
    before = height();
  assert.equal(text(page.at("under-nav")), "No details");
  page.at("page-rows").handlers.on_mouse_move({}, page.cx);
  host.state.shared[WORK] = {
    at: Date.now() + 1000,
    ...work([{ ...first, says: "Checking it" }, agent("tax", "working")]),
  };
  assert.match(text(page.at("work-nav")), /Checking it/);
  assert.equal(text(page.at("under-nav")), "Checking it");
  assert.equal(height(), before);
});

test("a table with character names first keeps the task once at either width", async () => {
  const page = await mod({
    page: "agents",
    ...shared(CLEAR, work([agent("report", "idle", { task: "Report", group: "done" })]), {
      "tc.names.first": true,
      "tc.side.animals": { report: "wolf" },
    }),
  });
  page.click("agents-view-table");
  for (const width of [1480, 400]) {
    page.docs.width = width;
    const row = text(page.at("work-report"));
    assert.match(row, /Wolf/);
    assert.equal(row.match(/Report/g)?.length, 1, row);
  }
});

test("compact Steps keeps the project ahead of a second name and says Working only once", async () => {
  const page = await mod({
    page: "agents",
    width: 400,
    ...shared(CLEAR, work([agent("export", "working", { steps: null, name: "send-the-receipts-again" })]), {
      ...projects(["shop", "billing"]),
      "tc.side.animals": { export: "whale" },
    }),
  });
  page.click("agents-view-steps");
  const row = text(page.at("work-export"));
  assert.match(row, /Send the receipts againin billing/);
  assert.equal(row.match(/Working/g)?.length, 1);
  assert.ok(findAll(page.at("work-export"), (n) => n.tipLayer?.elementId === "where-export-tip").length);
});

test("project totals on Agents include those pinned under Needs you, as on Home", async () => {
  const all = ["a", "b", "c"].map((name) => agent(name, "blocked")),
    of = { a: "billing", b: "billing", c: "billing", tax: "billing", nav: "shop" },
    page = await mod(
      shared(
        CLEAR,
        work([...all, agent("tax", "working"), agent("nav", "working")]),
        projects(["billing", "shop"], null, { of }),
      ),
    );
  page.click("agents-by-project");
  assert.equal(text(page.at("hill-project-0")), "billing4");
  page.click("agents-more");
  for (const view of ["cards", "steps", "table"]) {
    page.click(`agents-view-${view}`);
    assert.equal(text(page.at("group-project-0")), "billing4", view);
    assert.equal(text(page.at("group-project-1")), "shop1", view);
    assert.equal(
      findAll(page.at("page-rows"), (el) => el.elementId === `${view === "cards" ? "face" : "work"}-a`).length,
      1,
    );
  }
});

test("By project carries through See all and all three views, with attention pinned and the chosen sort inside projects", async () => {
  const all = [
      agent("tax", "waiting"),
      agent("nav", "working"),
      agent("export", "working"),
      agent("help", "blocked"),
      agent("scratch", "idle"),
    ],
    page = await mod(shared(CLEAR, work(all), projects(["billing", "shop"]))),
    order = (view) =>
      findAll(page.at("page-rows"), (n) => (view === "cards" ? /^face-\w+$/ : /^work-\w+$/).test(n.elementId)).map(
        (n) => n.elementId.slice(5),
      );
  page.click("agents-by-project");
  page.click("agents-more");
  assert.equal(page.docs.active, "agents");
  for (const view of ["cards", "steps", "table"]) {
    page.click(`agents-view-${view}`);
    assert.deepEqual(
      order(view),
      ["help", ...(view === "table" ? ["tax", "export"] : ["export", "tax"]), "nav", "scratch"],
      view,
    );
    assert.match(text(page.at("page-rows")), /billing2/);
    assert.match(text(page.at("agents-stand")), /1 needs you, 2 working, 1 waiting, 1 with nothing new/);
  }
  page.click("agents-sort-name");
  assert.deepEqual(order("table"), ["help", "export", "tax", "nav", "scratch"]);
  page.click("agents-sort-project");
  page.click("agents-sort-project");
  assert.deepEqual(order("table"), ["help", "nav", "tax", "export", "scratch"]);
  page.click("agents-by-project");
  assert.equal(localStorage.getItem("agents.sort"), "project down");
  assert.equal(host.state.shared["tc.projects.only"], null);
  page.show("home");
  assert.ok(page.at("crew-step-build"));
});

test("an idle worker under Finished agrees with the count, apart from real waits and prompts", async () => {
  const oc = { app: { icon: "icons/opencode.svg" }, steps: null, model: "Astra" };
  const page = await mod({
    page: "agents",
    ...shared(
      CLEAR,
      work([
        agent("report", "idle", { ...oc, group: "done", task: "Report" }),
        agent("checks", "waiting", { ...oc, group: "waiting", says: "Waiting for CI" }),
        agent("permission", "blocked", oc),
        agent("fresh", "idle", oc),
      ]),
    ),
  });
  assert.match(text(page.at("agents-stand")), /1 needs you, 1 waiting, 1 finished, 1 with nothing new/);
  for (const view of ["table", "steps", "cards"]) {
    page.click(`agents-view-${view}`);
    const row = (name) => text(page.at(`${view === "cards" ? "face" : "work"}-${name}`));
    // On a card the heading over it says it.
    assert.match(view === "cards" ? text(page.at("group-done")) : row("report"), /Finished/, view);
    assert.doesNotMatch(row("report"), /Report.*Report|Waiting|Needs you/);
    assert.match(row("checks"), /Waiting for CI/);
    assert.match(row("permission"), /Needs (you|an answer)/);
    assert.match(view === "cards" ? text(page.at("group-idle")) : row("fresh"), /Nothing new/);
  }
});

test("Project sorts both ways, keeping attention first and unknown projects last", async () => {
  const page = await mod({
    page: "agents",
    ...shared(
      CLEAR,
      work([
        agent("notes", "idle", { folder: "/code/shop" }),
        agent("nav", "working"),
        agent("export", "working"),
        agent("help", "blocked"),
      ]),
      projects(["shop", "billing"]),
    ),
  });
  page.click("agents-view-table");
  const order = () => findAll(page.at("section-table"), (n) => n.elementId?.startsWith("name-")).map(text);
  page.click("agents-sort-project");
  assert.deepEqual(order(), ["Help", "Export", "Nav", "Notes"]);
  page.click("agents-sort-project");
  assert.deepEqual(order(), ["Help", "Nav", "Export", "Notes"]);
  assert.match(text(page.at("work-notes")), /Everyday/);
});

test("Cards and Steps omit the usual project, while Table keeps it beside long session names", async () => {
  const names = ["a", "b", "c", "d", "export"],
    page = await mod({
      page: "agents",
      ...shared(
        CLEAR,
        work(names.map((name) => agent(name, "working", { name: `reconcile-accounts-before-export-${name}` }))),
        projects(["shop", "billing"], null, { of: { a: "shop", b: "shop", c: "shop", d: "shop", export: "billing" } }),
      ),
    });
  for (const view of ["cards", "steps", "table"]) {
    page.click(`agents-view-${view}`);
    const row = (name) => page.at(`${view === "cards" ? "face" : "work"}-${name}`);
    assert.match(text(row("export")), /billing/, view);
    for (const name of names.slice(0, -1)) assert.equal(text(row(name)).includes("shop"), view === "table", view);
    if (view === "steps") assert.ok(page.at("name-a").tipLayer);
  }
  page.docs.width = 380;
  assert.equal(page.at("agents-sort-project"), null);
  assert.match(text(page.at("work-a")), /shop/);
  assert.match(text(page.at("work-export")), /billing/);
});

test("with one project shown, Commits has only its own", async () => {
  const days = { [dayOf(Date.now())]: { shop: 2, billing: 5 } },
    page = async (only) => {
      const its = await withCommits(days, {
        shared: { ...shared(CLEAR, work()).shared, ...projects(["shop", "billing"], only) },
      });
      return text(its.at("section-commits"));
    };
  assert.match(await page(null), /7 in 7 days/);
  assert.match(await page("shop"), /2 in 7 days/);
  const lane = (own) => projects(["shop", "billing"], "Work", { own }),
    its = await withCommits(days, { shared: { ...shared(CLEAR, work()).shared, ...lane({ Work: ["shop"] }) } });
  assert.match(text(its.at("section-commits")), /2 in 7 days/);
  Object.assign(host.state.shared, lane({ Work: ["shop", "billing"] }));
  assert.match(text(its.at("section-commits")), /7 in 7 days/, "a project that goes to the lane counts at once");
});

// The projects with a line of their own in Where things stand, and the quiet ones in its last.
const standingOn = (page) => {
  const its = page.at("section-repos"),
    all = findAll(its, (el) => /^project-[^-]+$/.test(el.elementId ?? "")),
    isLoud = (el) => find(el, `name-${el.elementId}`);
  const names = (list) => list.map((el) => el.elementId.slice(8));
  return { shown: names(all.filter(isLoud)), quiet: names(all.filter((el) => !isLoud(el))) };
};
test("Where things stand has a line for each project with something to say, with how many need you and who's at work", async () => {
  const page = await mod({ ...inTwo("shop") });
  assert.deepEqual(
    standingOn(page),
    { shown: ["shop", "billing", "Everyday"], quiet: [] },
    "one hidden by the switch counts too",
  );
  assert.equal(text(page.at("project-billing")), "billing1");
  assert.ok(page.at("works-billing-export"), "who's at work there");
  assert.equal(page.at("works-billing-tax"), null, "and not one that's idle");
  page.click("works-billing-export");
  page.click("project-billing");
  assert.equal(host.state.shared["tc.projects.only"], "billing", "filters even when the project has a space");
  page.click("project-shop");
  assert.equal(host.state.shared["tc.projects.only"], "shop");
  page.click("project-shop");
  assert.equal(
    host.state.shared["tc.projects.only"],
    null,
    "one with no space is shown alone, and a second press brings all back",
  );
  page.click("project-shop");
  assert.equal(host.state.shared["tc.projects.only"], "shop");
});

test("Where things stand shows the active filter on loud and quiet rows and clears it on a second press", async () => {
  const { showOnly } = await loadMod("../shared/projects.js"),
    page = await mod({ shared: { ...inTwo().shared, ...inLanes(null, { spaces: {} }) } }),
    t = dress(theme()),
    picked = (name) => style(page.at(`project-${name}`), "bg") === t.selected;
  page.click("project-shop");
  assert.ok(picked("shop"));
  assert.equal(style(page.at("name-project-billing"), "text_color"), t.muted);
  page.click("project-shop");
  assert.ok(!picked("shop"));
  assert.equal(style(page.at("name-project-billing"), "text_color"), t.foreground);
  page.click("project-Setup");
  assert.ok(picked("Setup"));
  showOnly("Projects");
  assert.ok(picked("shop") && picked("billing") && !picked("Setup"));
});

test("a lane that's one project is that one, and the others have a line only for what's in none of their projects", async () => {
  const lanes = await mod({ shared: { ...inTwo().shared, ...inLanes(null, { spaces: { dotfiles: "s9" } }) } });
  assert.deepEqual(standingOn(lanes), { shown: ["shop", "billing", "Everyday"], quiet: ["Setup"] });
  assert.match(text(lanes.at("section-repos")), /QuietSetup$/);
  assert.equal(text(lanes.at("project-Everyday")), "Everyday1");
  lanes.click("project-Setup");
  assert.equal(host.state.shared["tc.projects.only"], "Setup");
  lanes.click("project-Setup");
  assert.equal(host.state.shared["tc.projects.only"], null);
  const wants = await mod({
    shared: {
      ...shared(asks([], { requests: [{ project: null }, { project: null }] }), work()).shared,
      ...inLanes(null),
    },
  });
  assert.equal(text(wants.at("project-Everyday")), "Everyday2", "a request with no card counts, as in the headline");
  assert.deepEqual(standingOn(wants), { shown: ["Everyday"], quiet: ["Setup", "shop", "billing"] });
});

test("what needs you in a project is a red dot and a number, as in the Inbox and the agents' groups", async () => {
  const lanes = await mod({ shared: { ...inTwo().shared, ...inLanes(null, { spaces: { dotfiles: "s9" } }) } }),
    needs = lanes.at("needs-Everyday"),
    t = dress(theme());
  assert.equal(text(needs), "1");
  assert.equal(findAll(needs, (el) => style(el, "bg") === t.needs && style(el, "size") === 8).length, 1);
  assert.equal(style(needs, "bg"), undefined, "no chip behind it");
});

test("the dots after the projects' names stand in one column", async () => {
  const { standingRows } = await loadMod("tc-docs/home-repos.js"),
    { drawnPx } = await import("../shared/lines.js"),
    one = (name) => ({ name, repo: null, week: null, needs: 2, working: [], push: null }),
    t = dress(theme());
  const drawn = standingRows({ shown: ["shop", "billing"].map(one), quiet: [] }, 360, () => 0)(t),
    least = ["shop", "billing"].map((name) => style(find(drawn, `name-project-${name}`), "min_w"));
  assert.equal(least[0], least[1]);
  assert.ok(least[0] >= drawnPx("billing", 13));
});

test("sharing the room of the longest name takes no agent and no width from another line", async () => {
  const { standingRows } = await loadMod("tc-docs/home-repos.js"),
    agent = (n) => ({ name: `a${n}`, address: `a${n}`, app: { key: "claude", agent: true } }),
    push = { passed: true, at: Date.now(), link: "https://github.com/x/y/actions/runs/1" },
    one = (name, needs, many) => ({
      name,
      repo: null,
      week: [1, 1, 1, 1, 1, 1, 1],
      needs,
      working: Array.from({ length: many }, (_, i) => agent(i)),
      push,
    }),
    t = dress(theme()),
    drawn = (shown, side) => standingRows({ shown, quiet: [] }, side, () => 0)(t),
    agentsIn = (el) => findAll(find(el, "project-shop"), (e) => /^works-shop-a/.test(e.elementId ?? "")).length;
  for (let side = 220; side <= 420; side += 5) {
    const shop = one("shop", 2, 3);
    assert.equal(
      agentsIn(drawn([shop, one("customer-portal", 1, 2)], side)),
      agentsIn(drawn([shop], side)),
      `in ${side}px`,
    );
  }
});

test("a line leaves the name its room, and says how many of who works there don't fit", async () => {
  const { fittingIn } = await loadMod("tc-docs/home-repos.js"),
    fits = (left, many, more = {}) =>
      fittingIn(left, { name: "shop", needs: 0, working: Array(many).fill({}), ...more });
  assert.deepEqual([fits(150, 4), fits(150, 5), fits(150, 20)], [4, 5, 4]);
  assert.equal(fits(150, 5, { needs: 2 }), 2, "a red count takes some of it");
  assert.equal(fits(100, 5, { name: "customer-email-verification-runs" }), 0);
  assert.equal(fits(20, 1), 0, "never less than none");
  // "+2" is wider than an animal, so it has its own room or it takes that from the name, which showed as "s…" (2026-12-27).
  const { drawnPx } = await import("../shared/lines.js");
  for (let left = 90; left <= 320; left++) {
    const shown = fits(left, 30, { needs: 5 }),
      rest = 8 + drawnPx(`+${30 - shown}`, 13);
    if (shown) assert.ok(drawnPx("shop", 13) * 1.06 + 30 + shown * 22 + rest <= left, `the name is whole in ${left}`);
  }
});

test("a commit or a push today is something to say, a failed push for a week, and until 5am yesterday's still are", async () => {
  const { standing } = await loadMod("tc-docs/home-repos.js"),
    at = (day, hour) => new Date(2026, 11, day, hour).getTime(),
    push = (repo, when, passed = true) => [repo, { repo, at: when, passed, link: null }];
  host.state.shared = { ...host.state.shared, ...inLanes(null) };
  const loud = (now, days = {}, pushes = []) =>
    standing(days, new Map(pushes), [], [], now).shown.map(({ name }) => name);
  assert.deepEqual(loud(at(26, 12)), [], "all quiet");
  assert.deepEqual(loud(at(26, 12), { "2026-12-25": { shop: 4 }, "2026-12-26": { billing: 1 } }), ["billing"]);
  assert.deepEqual(loud(at(26, 2), { "2026-12-25": { shop: 4 } }), ["shop"], "a night isn't over at midnight");
  assert.deepEqual(loud(at(26, 12), {}, [push("shop", at(25, 9)), push("billing", at(26, 9))]), ["billing"]);
  assert.deepEqual(loud(at(26, 12), {}, [push("shop", at(21, 9), false), push("billing", at(12, 9), false)]), ["shop"]);
});

test("a project nobody is at work in any more is there for its failed push, and for last night's commits", async () => {
  const { projectsIn } = await loadMod("tc-side/projects.js"),
    { standing } = await loadMod("tc-docs/home-repos.js"),
    now = new Date(2026, 11, 26, 1).getTime(),
    entries = ["shop", "notes"].map((repo) => ({ kind: "shipped", repo, by: "a", at: now - 60_000 })),
    told = projectsIn({ agents: [], folders: {}, entries, spaces: [], panes: [] }, now);
  host.state.shared = { ...host.state.shared, "tc.projects": told, "tc.projects.only": null };
  assert.deepEqual(told.active, ["notes", "shop"]);
  const names = (days, pushes = [], needs = []) => {
    const { shown, quiet } = standing(days, new Map(pushes.map((one) => [one.repo, one])), needs, [], now);
    return [shown, quiet].map((list) => list.map(({ name }) => name).sort());
  };
  const failed = { repo: "billing", at: now - 2 * 86_400_000, passed: false, link: null };
  assert.deepEqual(names({}, [failed]), [["billing"], ["notes", "shop"]]);
  assert.deepEqual(names({ "2026-12-25": { billing: 6 } }), [["billing"], ["notes", "shop"]]);
  assert.deepEqual(names({ "2026-12-25": { Shop: 6 } }), [["shop"], ["notes"]], "however the log writes its name");
  assert.deepEqual(
    names({ "2026-12-25": { billing: 6 } }, [{ ...failed, repo: "Billing" }], [{ project: "BILLING" }]),
    [["Billing"], ["notes", "shop"]],
    "one project has one line",
  );
  assert.deepEqual(names({}, [{ ...failed, passed: true }]), [[], ["notes", "shop"]], "and not for one that passed");
  assert.deepEqual(names({}, [], [{ project: "billing" }]), [["billing"], ["notes", "shop"]]);
  assert.deepEqual(names({}, [], [{ project: null }]), [["Everyday"], ["notes", "shop"]]);
});

test("under a pointer no line of Where things stand comes or goes, and each says what's so now", async () => {
  const its = (state) =>
      shared(
        asks([{ ...question("2"), from: "nav", project: "shop" }]),
        work([agent("export", state), agent("nav", "blocked")]),
        projects(["billing", "shop"]),
      ),
    page = await mod(its("working"));
  const was = standingOn(page);
  assert.deepEqual(was, { shown: ["billing", "shop"], quiet: [] });
  page.it.awake = 0;
  page.at("page-rows").handlers.on_mouse_move({}, page.cx);
  Object.assign(host.state.shared, its("idle").shared);
  assert.deepEqual(standingOn(page), was);
  assert.equal(page.at("works-billing-export"), null, "it isn't at work any more");
  const before = page.drew();
  page.at("page-rows").handlers.on_hover(false, page.cx);
  assert.deepEqual(standingOn(page), { shown: ["shop"], quiet: ["billing"] });
  assert.ok(page.drew() > before);
});

test("under a pointer, one you just answered has no red count left, and letting go draws what a push changed", async () => {
  const needing = (...its) => ({
      ...shared(asks(its.map((project, i) => ({ ...question(String(i)), project }))), work()).shared,
      ...projects(["shop", "notes"]),
    }),
    page = await mod({ shared: needing(null, "tax") });
  assert.deepEqual(standingOn(page).shown.sort(), ["Everyday", "tax"]);
  page.it.awake = 0;
  page.at("page-rows").handlers.on_mouse_move({}, page.cx);
  Object.assign(host.state.shared, needing());
  assert.deepEqual(standingOn(page).shown.sort(), ["Everyday", "tax"], "their places stay");
  assert.deepEqual([page.at("needs-tax"), page.at("needs-Everyday")], [null, null]);
  page.at("page-rows").handlers.on_hover(false, page.cx);
  page.draw();
  assert.deepEqual(standingOn(page).shown, []);

  page.at("page-rows").handlers.on_mouse_move({}, page.cx);
  page.it.log.pushes = new Map([["shop", { repo: "shop", at: Date.now(), passed: false, link: null }]]);
  page.draw();
  assert.equal(page.it.stands.isLate, true);
  const before = page.drew();
  page.at("page-rows").handlers.on_hover(false, page.cx);
  assert.ok(page.drew() > before);
  assert.deepEqual(standingOn(page).shown, ["shop"]);
});

test("a cloud request needing your answer is separate from one waiting on a job", async () => {
  for (const [stands, atWork, note, group, heading] of [
    ["blocked", ["fix totals"], "Waiting for your answer", "needs-you", "Needs you1"],
    ["waiting", ["fix totals"], "Waiting for a job to finish", "working", "Working1"],
    ["waiting", [], "Waiting for a job to finish", "waiting", "Waiting1"],
  ]) {
    const cloud = [{ id: "c1", name: "Fix totals", stands, repo: { repo: "billing" } }],
      page = await mod({
        ...shared({ ...CLEAR, atWork }, { ...work(), cloud }, projects(["shop", "billing"], "billing")),
        asked: [want(1, "working", HOUR, { by: "fix totals", project: "billing" })],
      });
    if (group !== "working") assert.equal(page.at("asked-group-working"), null);
    const dots = findAll(page.at("asked-1"), (el) => style(el, "bg") === dress(theme()).needs_words);
    assert.equal(dots.length, 0, "the red dot is on its heading, right over it");
    assert.equal(text(page.at(`asked-group-${group}`)), heading);
    assert.ok(text(page.at("asked-1")).includes(note));
    page.click("asked-as-board");
    assert.equal(text(page.at(`board-name-requests-${group}`)), heading);
    assert.ok(text(page.at("asked-1")).includes(note));
  }
});

test("a session in the cloud counts where it's at work, and opens as its row does", async () => {
  const cloud = (stands) => ({
      id: "c1",
      name: "Fix totals",
      stands,
      steps: null,
      repo: { repo: "billing" },
      url: "https://claude.ai/code/c1",
    }),
    at = async (stands) =>
      mod({
        ...shared(CLEAR, { ...work([]), cloud: [cloud(stands)] }, projects(["shop", "notes"])),
      });
  const waits = await at("blocked");
  assert.match(text(waits.at("section-needs")), /1 ?agent needs you/);
  assert.deepEqual(standingOn(waits), { shown: ["billing"], quiet: ["shop", "notes"] });
  assert.match(text(waits.at("project-billing")), /^billing1/);
  const works = await at("working");
  assert.deepEqual(standingOn(works).shown, ["billing"]);
  let pressed;
  works.it.clicks.press = (row) => (pressed = row.id);
  works.click("works-billing-c1");
  assert.equal(pressed, "c1");
});

test("a week's green in Where things stand is the one Commits has for as many, and a week with none has no squares", async () => {
  const now = Date.now(),
    days = {
      [dayOf(now)]: { shop: 100, billing: 3 },
      [dayOf(now - 86_400_000)]: { shop: 600 },
    },
    page = await withCommits(days, {
      shared: {
        ...shared(asks([{ ...question("1"), project: "notes" }]), work()).shared,
        ...projects(["shop", "billing", "notes"]),
      },
    }),
    fills = (id) => findAll(page.at(id), (el) => style(el, "size") === 10).map((el) => style(el, "bg"));
  const { shadesOf } = await loadMod("tc-docs/home-grid.js"),
    by = (most, ...counts) => counts.map(shadesOf([{ days: [{ count: most }, { count: 0 }] }]));
  assert.deepEqual(by(600, 600, 130, 110, 26, 23, 6, 4, 1, 0), [4, 4, 3, 3, 2, 2, 1, 1, 0]);
  assert.deepEqual(by(9, 9, 6, 5, 4, 3, 2, 1), [4, 4, 3, 3, 2, 2, 1]);
  assert.deepEqual(by(1, 1), [4], "the busiest is always the strongest");
  assert.equal(shadesOf([])(0), 0);
  const [shop, billing] = ["week-shop", "week-billing"].map(fills);
  assert.equal(shop.length, 7);
  assert.notEqual(shop[5], shop[6], "a day with 600 and one with 100 differ");
  assert.notEqual(billing[6], shop[6], "and a few aren't as green as the most of another project");
  assert.equal(fills("week-notes").length, 0);
  host.state.shared["tc.projects.only"] = "billing";
  const today = findAll(
    page.at("section-commits"),
    (el) => style(el, "bg") && style(el, "bg") === fills("week-billing")[6],
  );
  assert.ok(today.length, "with one project shown they still agree");
});

test("a request says the project its session is in", async () => {
  const its = {
      ...shared({ ...CLEAR, atWork: ["export"] }, work()).shared,
      ...projects(["shop", "billing"], null, { names: { export: "billing" } }),
    },
    page = await mod({
      shared: its,
      asked: [want(1, "working", 2 * HOUR, { by: "export" }), want(2, "live", 2 * HOUR, { by: "export" })],
    });
  assert.match(text(page.at("asked-1")), /^Ask 1Export in billing\d/);
  page.click("asked-group-finished");
  assert.match(text(page.at("asked-2")), /in billing/);
  page.click("asked-2");
  assert.equal(text(page.at("asked-2")).match(/in billing/g)?.length, 1);
});

test("a finished change says its project whole beside a long name, and gives the name what its title leaves", async () => {
  const noon = new Date(2026, 11, 24, 12).getTime(),
    by = "customer-email-verification-run-for-every-country-we-send-to",
    its = { ...shared(CLEAR, work()).shared, ...projects(["shop", "billing"]) },
    row = async (title) => {
      const page = await mod({
        shared: its,
        now: noon,
        entries: [{ ...tookIn(10, noon - 1), title, by, repo: "billing" }],
        width: 1100,
      });
      if (!page.at("landed-went-10")) page.click("asked-group-finished");
      const whom = findAll(page.at("landed-went-10"), (el) => style(el, "max_w") && kids(el).length === 2)[0],
        [name, place] = kids(whom);
      assert.match(text(name), /^Customer email/);
      assert.equal(text(place), "in billing");
      assert.ok(style(name, "truncate") && !style(place, "truncate"), "only the name is cut");
      return style(whom, "max_w");
    };
  assert.equal(await row("A title that takes all the room there is, ".repeat(5)), 220);
  assert.ok((await row("Short")) > 220);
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

test("the arrows draw again at the last column after narrowing the pane", async () => {
  const page = await apart({
    ...shared(CLEAR, work()),
    asked: [want(1, "next"), want(2, "working"), want(3, "needs-you"), want(4, "answered")],
    width: 1500,
    height: 1650,
  });
  page.click("asked-as-board");
  await page.settle();
  const { strip } = page.it.board;
  strip.step(1, page.cx);
  strip.moving = null;
  await page.settle();
  assert.ok(strip.atEnd);
  page.docs.width = 700;
  await page.settle();
  await page.settle();
  assert.ok(!strip.atEnd);
  const told = [],
    arrows = strip.views.get("board-arrows")?.entity;
  strip.step(1, { ...page.cx, notify: (e) => told.push(e) });
  assert.ok(strip.atEnd);
  assert.ok(
    told.filter((id) => id === arrows).length > (arrows || strip.views.has("board-strip") ? 0 : 1),
    "turn off the right arrow",
  );
});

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
      localStorage: opened("finished"),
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
      url: "https://github.com/me/shop/pull/8",
      repo: "shop",
    },
    ours = { ...PR, url: "https://github.com/me/shop/pull/3" },
    its = shared(asks([{ ...askOf("1"), project: "shop" }]), {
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
      entry("broke", "wrong", { title: `It broke ${long}` }),
      entry("pick", "decided", { answers }),
      entry("lost", "wrong", { repo: null, by: null }),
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
  // What SECTIONS in home-page.js has.
  "needs",
  "asked",
  "agents",
  "reviews",
  "loose",
  "wrong",
  "repos",
  "commits",
  "today",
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
  assert.deepEqual(ownHovers(page), ["home-summary", "page-home", "page-rows"]);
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
    need([{ ...askOf("7"), project: "shop" }], { went: ["question 1"] });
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
    need([{ ...askOf("8"), project: "shop" }]);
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

test("after a restart with an unsaved refresh, only the questions the sidebar still has appear", async () => {
  const { HomeShare } = await loadMod("tc-side/home.js"),
    { saveKept } = await loadMod("../shared/tell.js"),
    needs = (id) => new HomeShare(NEEDS, () => asks([askOf(id)]), { shown: () => true });
  for (const age of [70_000, 10 * 3_600_000]) {
    host.reset();
    const before = needs("1");
    before.tick(Date.now() - age);
    saveKept(true);
    const saved = host.state.shared[NEEDS];
    before.tick();
    assert.ok(toldOf(NEEDS).at > saved.at);
    // A new window has only what reached shared state, whether the old timestamp is still recent or hours old.
    const page = await mod({ ...shared(saved, work()), justBegan: true });
    assert.equal(cardsOf(page), "");
    assert.equal(
      later(5000, () => cardsOf(page)),
      "",
    );
    needs("2").tick();
    assert.equal(cardsOf(page), "2");
  }
});

test("while the sidebar checks yesterday's needs, bars replace the gap but no old question is shown", async () => {
  const its = () => ({ ...shared({ ...asks([askOf("1")]), at: Date.now() - 20_000 }, work()), justBegan: true }),
    page = await mod(its());
  page.draw();
  const waits = [];
  page.it.skeleton.start(
    { notify() {}, timer: { after: (ms, fn) => ms <= 400 && waits.push(fn) } },
    () => true,
    () => Boolean(host.state.shared[NEEDS]),
  );
  waits.forEach((fn) => fn(page.cx));
  assert.ok(page.at("needs-loading"));
  assert.equal(cardsOf(page), "");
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
  assert.deepEqual(says(), were);
  host.state.shared[WORK] = {
    ...host.state.shared[WORK],
    loose: [{ ...host.state.shared[WORK].loose[0], name: "Renamed" }],
  };
  assert.deepEqual(page.stale(), []);
  assert.match(text(page.at("section-loose")), /Renamed/);
});

test("what goes beside the rest as the page gets wider fades in there, and so does what goes back under it", async () => {
  const days = { [dayOf(Date.now())]: { one: 2 } },
    commits = JSON.stringify({ monday: mondayOf(Date.now()), repos: 1, days }),
    page = await mod({ ...shared(CLEAR, work()), height: 1000, width: 1490, localStorage: { commits } }),
    seen = () => style(page.at("home-side-0"), "opacity"),
    finish = waited(page),
    goes = (width) => {
      page.docs.width = width;
      page.draw();
      const first = seen();
      finish();
      later(300, () => page.draw()); // What went has faded by then.
      return [first, seen()];
    };
  assert.equal(seen(), 1, "there from the start on a page that opens");
  assert.deepEqual(goes(860), [0, 1], "not in the draw its sections don't know their width in yet");
  assert.deepEqual(goes(1490), [0, 1]);
  assert.deepEqual(goes(1400), [1, 1], "nothing fades while the layout is the same");
  page.docs.showPage("agents", page.cx);
  page.docs.width = 860;
  page.draw();
  page.docs.showPage("home", page.cx);
  assert.equal(seen(), 1, "nor when the page opens again at another width");
  const { setStill } = await import("../shared/motion.js");
  setStill(true);
  try {
    assert.deepEqual(goes(1490), [undefined, undefined], "nor with less motion");
  } finally {
    setStill(false);
  }
});

test("with nothing beside it the wide column has the whole page", async () => {
  const { SECTIONS } = await import("../mods/tc-docs/home-page.js"),
    its = { width: 1920, ...shared(CLEAR, work([agent("nav", "working")])) },
    room = async () => {
      let main = 0;
      const page = await mod(its),
        { part } = page.it;
      page.it.part = function (t, view, ...rest) {
        main = view.at.main;
        return part.call(this, t, view, ...rest);
      };
      page.draw();
      return main;
    },
    beside = await room(),
    { side } = SECTIONS;
  SECTIONS.side = [];
  try {
    assert.deepEqual([beside, await room()], [884, 884 + 52 + 360]);
  } finally {
    SECTIONS.side = side;
  }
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
  assert.deepEqual(page.opened, ["https://github.com/me/shop/pull/3", "https://github.com/me/shop/pull/8"]);
});

// Herdr stops a draw at about 50ms, and shows an error over the page until one makes it. Here each look at the clock and at a doc takes a
// while, so the page's draws are several times that long in all, as they are on a full processor.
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
            kind: "wrong",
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
      for (const words of ["Ada", ...(more ? ["The list is live", "Pick 1"] : [])])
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
  assert.equal(order(page), "Docs Nav App");
  page.click("agents-sort-context");
  assert.equal(order(page), "Docs App Nav");
  page.click("agents-sort-context");
  assert.equal(order(page), "Docs Nav App");
  page.click("agents-sort-name");
  assert.equal(order(page), "Docs App Nav");
  assert.equal(localStorage.getItem("agents.sort"), "name up");
  assert.match(text(page.at("work-docs")), /Pick a red.*Needs you/);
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
  const shows = page.at("needs-agent nav-shows-0");
  assert.equal(kids(shows)[0].elementId, "needs-agent nav-shows-0-lit", "its light is behind its words");
  shows.handlers.on_click({}, { ...page.cx, stop_propagation: () => (stopped = true), notify() {} });
  assert.deepEqual(host.ran.at(-1), ["layout.show", { id: "panel" }]);
  assert.deepEqual([changeShown().folder, changeShown().compare, stopped], ["/code/nav", "unpushed", true]);
});

test("Home gives a picked question and a folded group the same one-line hover as a request", async () => {
  const picks = [1, 2, 3].map((row) => ({
    row,
    title: `Question ${row}`,
    words: "Keep both",
    change: "Change your pick",
    says: "",
    state: row === 1 ? "done" : "sent",
  }));
  const page = await mod({ ...shared({ ...CLEAR, picks }, work()), asked: [want(1, "working")] });
  const question = page.at("pick-1"),
    group = page.at("picks-waiting"),
    request = page.at("asked-1");
  assert.equal(style(question, "h"), style(group, "h"));
  assert.equal(style(question, "h"), 2 * style(request, "py") + 20);
  for (const row of [question, group]) {
    assert.equal(style(row, "rounded"), style(request, "rounded"));
    assert.equal(style(row, "px"), style(request, "px"));
    assert.ok(find(row, `${row.elementId}-lit`));
  }
  assert.match(text(question), /Question 1.*Keep both/);
});

test("Home lines up picks, folded and open, with the Working heading and its requests", async () => {
  const { ASK_WORDS } = await loadMod("tc-docs/home-style.js");
  const picks = [1, 2, 3, 4].map((row) => ({
    row,
    title: `Question ${row}`,
    words: "Yes",
    state: row === 4 ? "done" : "working",
    turns: row !== 4,
    says: "",
  }));
  // Follow the first words through the drawn columns. The marks in front of a request title are absolute.
  function start(el, words, x = 0) {
    if (typeof el === "string") return el === words ? x : undefined;
    x += (style(el, "ml") ?? style(el, "mx") ?? 0) + (style(el, "pl") ?? style(el, "px") ?? 0);
    if (el.arg === words) return x;
    for (const child of kids(el)) {
      if (style(child, "absolute")) continue;
      const found = start(child, words, x);
      if (found !== undefined) return found;
      if (el.kind === "h_flex") x += (style(child, "w") ?? 0) + (style(el, "gap") ?? 0);
    }
  }
  for (const width of [1490, 360]) {
    const page = await mod({
      ...shared({ ...CLEAR, picks, atWork: ["nav"] }, work()),
      asked: [want(1, "working", HOUR, { by: "nav" })],
      width,
    });
    const check = (...labels) => {
      const rows = page.at("page-rows"),
        request = start(rows, "Ask 1");
      assert.equal(request, style(rows, "pl") + ASK_WORDS, "beside the marks under Your requests");
      for (const label of labels) assert.equal(start(rows, label), request, label);
      const rings = (part) => page.it.rings.parts.get(part).laid.flatMap(({ rings }) => rings),
        stand = rings("asked").find(({ key }) => key === "asked-group-working").left,
        picks = page.at("home-picks");
      assert.equal(start(picks, "mods/tc-docs/check.svg"), stand, "the pick's own mark");
      if (labels.includes("Question 1")) {
        assert.equal(rings("needs").find(({ key }) => key === "pick 1").left, stand, "its turning ring");
      }
    };
    check("Working", "3 picks being worked on", "Question 4");
    page.click("picks-on");
    check("3 picks being worked on", "Question 1", "Question 4");
    page.click("asked-as-timeline");
    const rows = page.at("page-rows");
    assert.equal(start(rows, "Ask 1"), style(rows, "pl") + ASK_WORDS, "beside the marks under the day");
  }
});

// "trying to expand and collapse this is pretty laggy" (Tommy, 12/25): the line's arrow turned, and its picks stayed for as long as the
// pointer was on the page.
test("closing a line of picks takes them away at once, and one that's done waits for the pointer to go", async () => {
  const pick = (row, turns = true) => ({
      row,
      title: `Question ${row}`,
      words: "Yes",
      state: turns ? "working" : "done",
      turns,
      says: "",
    }),
    picks = [pick("1"), pick("2"), pick("3")],
    page = await mod({ ...shared({ ...CLEAR, picks }, work()), window: { active: true } }),
    { rest, asks: own } = page.docs.home,
    rows = () => [1, 2, 3].filter((n) => page.at(`pick-${n}`)),
    settles = () => {
      page.at("section-needs");
      for (const { motion } of page.docs.home.views.views.values()) motion?.folds.clear(); // No timer ends one here.
      return rows();
    };
  rest.here.add("lists");
  assert.deepEqual(rows(), []);
  const line = page.at("picks-on");
  assert.deepEqual(findAll(line, (n) => style(n, "truncate")).map(text), ["3 picks being worked on"]);
  assert.equal(findAll(line, (n) => style(n, "font_semibold")).length, 0, "on Home the picks are an ordinary row");
  page.click("picks-on");
  assert.deepEqual(rows(), [1, 2, 3]);
  host.state.shared[NEEDS] = { ...host.state.shared[NEEDS], picks: picks.slice(1) };
  assert.deepEqual(settles(), [1, 2, 3], "one that went stays under the pointer");
  assert.ok(own.picksOpen.size);
  page.click("picks-on");
  assert.deepEqual(settles(), []);
});

test("as a minute turns Home's times move on in their turn, as for news, so its parts don't all draw in one frame", async () => {
  const page = await mod(shared(CLEAR, work()));
  for (let i = 0; i < 2; i++) {
    page.tick();
    await page.settle();
    page.draw();
  }
  page.docs.cheers = null; // Nothing needs you, and that draws each second for as long as it's looked at.
  const { motion } = page.docs;
  let drawn = 0;
  page.cx.notify = (one) => void (one || drawn++);
  motion.newsAt = null;
  page.it.minute = Math.floor(Date.now() / 60_000);
  page.tick();
  assert.deepEqual([drawn, motion.newsAt], [0, null], "the same minute");
  later(60_000, () => {
    page.tick();
    assert.deepEqual([drawn, motion.newsAt], [1, Date.now()]);
  });
});

test("another way to see the agents, or another project, comes in one frame, since the pointer is in no part then", async () => {
  const page = await mod({
      ...shared(CLEAR, work([agent("nav", "working")])),
      page: "agents",
    }),
    as = () => {
      page.draw();
      return page.it.views.as;
    },
    was = as();
  assert.equal(as(), was);
  page.click("agents-view-table");
  const table = as();
  assert.notEqual(table, was);
  Object.assign(host.state.shared, projects(["shop", "billing"], "shop", { names: { nav: "shop" } }));
  assert.notEqual(as(), table);
});

test("on Home the titles of every list of one-line rows look the same", async () => {
  const page = await mod(shared(CLEAR, { ...work([], [PR]), reviews: [review(1)] })),
    looks = [
      ["section-reviews", review(1).name],
      ["section-loose", PR.name],
    ].map(([id, words]) => [words, lookOfWords(page.at(id), words)]);
  for (const [words, look] of looks) {
    assert.ok(look, `${words} is drawn`);
    assert.deepEqual(look, { ...looks[0][1], weight: "font_normal" }, words);
  }
});
