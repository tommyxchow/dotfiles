// The doc called Today in Docs: its tab, its place, and what its page does. Run: node --test herdr-app/mods/tc-docs/today-page.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { host, loadMod, nested, find, findAll, style, text, theme } from "../../test/fake-host.mjs";
import { tempFolder } from "../../test/temp-folder.mjs";
import { openDocs } from "../../test/open-docs.mjs";
import { frontIn, withFront } from "../../shared/today-front.js";
import { SCENES } from "../../parts/same.mjs";
import { curly } from "../../shared/quotes.js";
import { filled, keepNight, pageDay, theDay } from "../../../bin/today.mjs";

const settle = () => new Promise((resolve) => setImmediate(resolve));
const HOME = "/fake/home",
  TODAY = "~/docs/today/plan.md";
const today = (verdict = "a question or a request waits for you.") =>
  `# Today, Friday, December 25\n\nVerdict: ${verdict}\n\n**TL;DR**\n\n- Every invoice exports now.\n- The menu is next.\n`;
const FILES = {
  "today/plan.md": today(),
  "nav/plan.md":
    "# Nav\n\nVerdict: needs you: 1.\n\n## 1. Which?\n\n- **a. This.** Recommended: it fits.\n- **b. That.** It lasts.\n",
  "tax/plan.md": "# Tax\n\nVerdict: good, nothing for you\n\nWords.\n",
};
const DAYS = Array.from({ length: 10 }, (_, i) => ({ day: `2026-12-${24 - i}`, title: `December ${24 - i}` }));

const { dress } = await loadMod("../shared/look.js");
const { dayParts } = await loadMod("tc-docs/today-day.js");

let opened = 0;
async function open({ files = FILES, terminals = [], days = DAYS } = {}) {
  const asked = [],
    at = Date.now() - 1000 * ++opened; // A file as old as it was before isn't read again.
  host.reset({
    appHome: tempFolder("docs-today-"),
    window: { platform: "windows", visible: true },
    terminals,
    exec: async (program, args) => {
      if (args[1] === "today") {
        asked.push(args.slice(2));
        const out = args[2] === "--days" ? JSON.stringify(days) : `${HOME}/.local/state/today/${args[3]}.md`;
        return { code: 0, stdout: out, stderr: "" };
      }
      return {
        code: 0,
        stdout: Object.entries(files)
          .map(([name, body]) => `${at} ${body.length} ${HOME}/docs/${name}`)
          .join("\n"),
        stderr: "",
      };
    },
    readTextFile: async (path) => files[path.slice(`${HOME}/docs/`.length)] ?? null,
    hc: async () => ({ code: 0, stdout: "", stderr: "" }),
  });
  const cx = {
    new: (View, props) => nested(View, props, cx),
    bind_keys() {},
    notify() {},
    theme: () => ({ typography: { mono: "Nordwand Mono", mono_md: { size: 13 } } }),
    stop_propagation() {},
    sleep: settle,
    write_to_clipboard() {},
    focus_handle: () => ({ focus() {}, is_focused: () => true }),
    timer: { every() {}, after() {} },
  };
  cx.spawn = (fn) => {
    fn(cx);
  };
  const docs = await openDocs(cx);
  assert.equal(docs.docs.length, Object.keys(files).length);
  Object.assign(docs, { width: 1400, height: 2000 });
  docs.onScreen = () => true;
  docs.todayPage.isHere = () => true;
  docs.newDay(cx);
  const draw = () => docs.render(cx);
  return {
    docs,
    cx,
    asked,
    draw,
    tabs: () => docs.bar().docs.map(({ name, kept }) => `${name}${kept ? " pinned" : ""}`),
    rows: () => {
      docs.show(null, cx);
      const keys = findAll(draw(), (el) => /^doc-~.*\.md$/.test(el.elementId ?? "")).map((el) => el.elementId);
      return [...new Set(keys)];
    },
    click: async (id) => {
      find(draw(), id).handlers.on_click({}, cx);
      for (let i = 0; i < 5; i++) await settle();
    },
  };
}

async function bar({ docs, cx }) {
  const { PageBar } = await loadMod("../shared/page-bar.js"),
    row = new PageBar(cx);
  row.width = docs.width;
  row.press = (command) => docs.runCommand(`press=${command}`, cx);
  return () => row.draw(row.motion.on(theme(), cx), { pane: "p2", tab: docs.at }, docs.bar(), cx);
}

test("Home gets what the page is headed with, and what happened while you were away until you've read it", async () => {
  const front = {
      stories: [],
      went: [],
      working: [],
      says: { title: "Every invoice exports now.", rest: "" },
      wrote: {},
    },
    page = (words, more = {}) => ({
      ...FILES,
      "today/plan.md": withFront(`${today()}${words}`, { ...front, ...more }),
    }),
    lineOf = async (files) => (await open({ files })).docs.dayLine();
  assert.deepEqual(await lineOf(page("")), { title: "Every invoice exports now", name: null });
  const p = await open({ files: page("\n## While you were away\n\n- Tax is ready.\n") });
  const doc = p.docs.docs.find(({ key }) => key === TODAY),
    body = doc.body;
  let reads = 0;
  Object.defineProperty(doc, "body", { get: () => (reads++, body) });
  p.docs.todayPage.last = null;
  assert.deepEqual(p.docs.dayLine(), { title: "Tax is ready", name: "While you were away" });
  assert.equal(reads, 1, "the headline uses the first line the edition already read");
  const long = `Tax is ready ${"and so is the rest ".repeat(8)}of it`;
  assert.deepEqual(await lineOf(page(`\n## While you were away\n\n- ${long}\n`)), {
    title: long,
    name: "While you were away",
  });
  p.docs.show(TODAY, p.cx);
  p.draw();
  const now = Date.now;
  Date.now = () => now() + 60 * 60_000;
  try {
    assert.deepEqual(p.docs.dayLine(), { title: "Every invoice exports now", name: null });
  } finally {
    Date.now = now;
  }
  const story = { id: "a", title: "An order says when it left", says: "", at: 1 };
  assert.deepEqual(await lineOf(page("", { says: null, stories: [story], went: [story] })), {
    title: story.title,
    name: "The biggest so far",
  });
  assert.equal(await lineOf(page("", { says: null })), null, "a count is Home's own already");
  assert.equal(await lineOf(FILES), null, "written by an older version");
  const last = p.docs.dayLine(),
    next = await openDocs(p.cx);
  next.docs = null;
  assert.deepEqual(next.dayLine(), last, "the last one until the docs are read, so nothing moves");
});

test("Today opens from its own button with or without an old pin, outside the list and draggable tabs", async () => {
  for (const pins of [[], [TODAY]]) {
    const p = await open(),
      draw = await bar(p),
      tax = "~/docs/tax/plan.md";
    localStorage.setItem("today.pinned", "1");
    localStorage.setItem("tabs.kept", JSON.stringify(pins));
    localStorage.setItem("tabs.closed", JSON.stringify([TODAY]));
    assert.ok(find(draw(), "today-tab"));
    assert.equal(p.rows()[0], "doc-~/docs/nav/plan.md");
    assert.ok(!p.rows().includes(`doc-${TODAY}`));
    assert.deepEqual(p.docs.closed(), []);
    p.docs.putInOrder();
    assert.ok(!p.docs.order.has(TODAY));
    p.docs.pin(tax, true);
    p.docs.show(tax, p.cx);
    const buttons = () =>
      findAll(draw(), (el) => ["today-tab", `tab-${tax}`].includes(el.elementId)).map((el) => el.elementId);
    assert.deepEqual(buttons(), ["today-tab", `tab-${tax}`]);
    find(draw(), "today-tab").handlers.on_click({}, p.cx);
    assert.equal(p.docs.active, TODAY);
    p.docs.runCommand(`pin=${TODAY}`, p.cx);
    p.docs.runCommand("close", p.cx);
    assert.equal(p.docs.active, TODAY);
    assert.deepEqual(p.tabs(), ["Tax pinned"]);
    assert.deepEqual(JSON.parse(localStorage.getItem("tabs.kept")), [tax]);
    assert.deepEqual(buttons(), ["today-tab", `tab-${tax}`]);
  }
});

test("without a Today file there is no broken link", async () => {
  const p = await open({ files: { "tax/plan.md": FILES["tax/plan.md"] } });
  assert.equal(find((await bar(p))(), "today-tab"), null);
});

test("with nothing that needs you, the day's card is as far under the headline as a doc that does", async () => {
  const front = {
      stories: [],
      went: [],
      working: [],
      says: { title: "Every invoice exports now.", rest: "" },
      wrote: {},
    },
    away = `${today("good, nothing for you")}\n## While you were away\n\n- Tax is ready.\n`,
    p = await open({ files: { "tax/plan.md": FILES["tax/plan.md"], "today/plan.md": withFront(away, front) } });
  assert.match(text(p.draw()), /Nothing needs you.*While you were away/);
  assert.equal(style(find(p.draw(), "needs-room"), "h"), 12);
});

test("the dot follows the day's page and the away part, never a routine rewrite", async () => {
  const p = await open(),
    draw = await bar(p),
    dot = () => Boolean(find(draw(), "today-news")),
    { parseDoc } = await loadMod("tc-docs/docs.js"),
    rewrite = (body) => {
      const parsed = parseDoc("plan.md", withFront(body, FRONT));
      p.docs.docs = p.docs.docs.map((doc) => (doc.key === TODAY ? { ...doc, ...parsed } : doc));
    };
  assert.ok(dot(), "a new day");
  p.docs.show(TODAY, p.cx);
  p.draw();
  p.rows();
  assert.ok(!dot());
  rewrite(`${paper}\n## Went live\n\n- Another shipment.`);
  assert.ok(!dot());
  const news = `${paper}\n## While you were away\n\n- The refunds are ready.`;
  rewrite(news);
  assert.ok(dot());
  assert.equal(p.rows().filter((id) => id.includes(TODAY)).length, 1);
  assert.match(text(find(p.draw(), `doc-${TODAY}`)), /While you were away.*refunds/);
  const colorOf = (key) => style(find(p.draw(), `act-${key}`), "text_color");
  assert.equal(colorOf(TODAY), theme().foreground, "only what needs you has the solid button");
  assert.notEqual(colorOf("~/docs/nav/plan.md"), colorOf(TODAY));
  await p.click(`doc-${TODAY}`);
  assert.match(text(p.draw()), /While you were away.*refunds/);
  assert.ok(!p.rows().includes(`doc-${TODAY}`));
  rewrite(`${news}\n## Went live\n\n- More shipments.`);
  assert.ok(!dot());
  rewrite(news.replace("refunds", "receipts"));
  assert.ok(dot());
  rewrite(paper);
  assert.ok(!dot(), "clearing the part is not news");
  rewrite(paper.replace("Friday, December 25", "Saturday, December 26"));
  assert.ok(dot(), "the next day's page");
});

test("when Today asks, it has just its usual question card, even with an away part", async () => {
  const p = await open({
    files: { "today/plan.md": `${today("needs you: Which invoice?")}\n## While you were away\n\n- Tax is ready.` },
  });
  assert.deepEqual(p.rows(), [`doc-${TODAY}`]);
  assert.match(text(find(p.draw(), `doc-${TODAY}`)), /Which invoice/);
});

test("it's never unread, however often it's written, and with HQ running it's HQ's", async () => {
  const p = await open(),
    { statusOf, isUnopened } = await loadMod("tc-docs/docs.js"),
    { state } = await loadMod("tc-docs/store.js"),
    { sessionFinder } = await loadMod("../shared/doc-session.js"),
    doc = p.docs.doc(TODAY);
  assert.deepEqual([statusOf(doc, state()), isUnopened(doc, state())], ["read", false]);
  assert.equal(statusOf(doc, { ...state(), seen: { [TODAY]: null }, sent: { [TODAY]: true } }), "read");
  assert.equal(sessionFinder().of(doc, "today"), null, "with none it's nobody's");
  host.state.terminals = [
    { address: "k9", name: "hq", state: "live", program: { agent: true }, labels: { "tc.agent": "hq" } },
  ];
  assert.deepEqual(sessionFinder().of(doc, "today"), { name: "hq", address: "k9" });
});

test("the page has it written again when what it's made of changed, and not otherwise", async () => {
  const p = await open(),
    look = async () => {
      p.docs.todayPage.keep(p.cx);
      for (let i = 0; i < 5; i++) await settle();
    };
  for (let i = 0; i < 20; i++) await settle();
  await look();
  await look();
  assert.deepEqual(p.asked, [[], ["--days"]]);
  host.state.shared["tc.docs.needs"] = [{ path: "/x.md" }];
  await look();
  assert.equal(p.asked.length, 4);
});

test("the date steps through the days there are and opens a month of them, also from an earlier day", async () => {
  const p = await open({ days: DAYS.filter(({ day }) => day !== "2026-12-23") }),
    { request } = await loadMod("../shared/pages.js"),
    realNow = Date.now,
    file = (day) => `${HOME}/.local/state/today/${day}.md`,
    says = () => text(find(p.draw(), "today-date")),
    ways = () => [p.docs.todayDays.steps().before, p.docs.todayDays.steps().after],
    canGo = (id) => Boolean(find(p.draw(), id)?.handlers?.on_click);
  Date.now = () => new Date(2026, 11, 26, 1).getTime(); // The day goes on until five in the morning.
  try {
    p.docs.show(TODAY, p.cx);
    assert.match(says(), /Friday, December 25/);
    p.draw();
    assert.deepEqual(ways(), [false, false], "with none no arrow says there's one");
    p.docs.todayPage.keep(p.cx);
    for (let i = 0; i < 5; i++) await settle();
    assert.deepEqual(ways(), [true, false]);
    await p.click("today-before");
    assert.equal(request().path, file("2026-12-24"));
    const its = "~/.local/state/today/2026-12-24.md";
    p.docs.visitors.set(its, { ...p.docs.doc(TODAY), key: its, path: file("2026-12-24"), visits: true });
    p.docs.show(its, p.cx);
    assert.match(says(), /Thursday, December 24/);
    assert.match(text(p.draw()), /As Today was at the end of that day/);
    await p.click("today-before");
    assert.equal(request().path, file("2026-12-22"), "a day with no page is passed over");
    p.docs.todayDates.setOpen(true, p.cx);
    for (let i = 0; i < 5; i++) await settle();
    assert.ok(canGo("today-pick-2026-12-22"));
    assert.ok(!canGo("today-pick-2026-12-23"));
    await p.click("today-after");
    assert.equal(p.docs.active, TODAY);
    p.docs.todayPage.opening = "2026-12-24"; // Still on its way as you press Today.
    p.docs.todayDates.over.home(p.cx);
    assert.equal(p.docs.todayPage.opening, null);
    p.docs.show("~/docs/tax/plan.md", p.cx);
    assert.equal(find(p.draw(), "today-date"), null);
  } finally {
    Date.now = realNow;
  }
});

// ---- its front page

const shot = (name) => ({ src: `../shots/${name}.png`, size: [1280, 720] });
const FRONT = {
  says: { title: "Nobody has to ask where their parcel is", rest: "An order says when it left." },
  stories: [
    {
      id: "a",
      title: "An order says when it left",
      says: "Down to the hour.",
      link: "../nav/plan.md",
      picture: shot("order"),
    },
    { id: "b", title: "The menu stays put", says: "", link: null, picture: shot("menu") },
    { id: "c", title: "The footer says this year", says: "", link: null },
  ],
  went: [
    [500, "An order says when it left"],
    [505, "The menu stays put"],
    [600, "The footer says this year"],
  ],
  night: {
    shipped: 2,
    stories: [
      {
        id: "n",
        title: "Every invoice exports",
        says: "The six that failed too.",
        link: null,
        picture: { ...shot("invoices"), was: "../shots/invoices-before.png" },
      },
    ],
  },
  working: [{ title: "Totals are rounded once", by: "totals", link: null }],
  under_way: 4,
  waits: 2,
  before: { day: "2026-12-24", title: "The shop has a search", next: { says: "Read the review.", link: null } },
};
const paper = `${today()}\n## Worth trying now\n\n- [Open an old order](../nav/plan.md) and look.\n- Press Help.\n`;
const fronted = (front = FRONT, body = paper) => ({ ...FILES, "today/plan.md": withFront(body, front) });
// The page as it's drawn with some of what it's told live put another way.
function toldLive({ front }, more) {
  const draw = front.draw.bind(front);
  front.draw = (t, doc, held, on) => draw(t, doc, held, { ...on, ...more });
}
async function openFront(front, body) {
  const p = await open({ files: fronted(front, body) });
  assert.equal(p.docs.doc(TODAY)?.front?.waits, (front ?? FRONT).waits);
  p.docs.show(TODAY, p.cx);
  p.docs.todayFront.at = "day";
  const drawn = () => findAll(p.draw(), (el) => /^front-row-/.test(el.elementId ?? "")),
    rows = () => [...new Set(drawn().map((el) => el.elementId.slice("front-row-".length)))];
  return { ...p, rows, front: p.docs.todayFront, words: () => text(p.draw()) };
}

test("Today is a front page: its headline, the biggest story, and one thing to try with a button that opens it", async () => {
  const p = await openFront(),
    words = p.words();
  for (const said of [/Nobody has to ask/, /Something waits for you on Home/, /The menu stays put/, /3 more on Home/])
    assert.match(words, said);
  assert.doesNotMatch(words, /Verdict|TL;DR|Worth trying now/);
  await p.click("front-try");
  assert.equal(p.docs.active, "~/docs/nav/plan.md");
});

test("the same parts come in another order in the morning and at night", async () => {
  const p = await openFront();
  assert.deepEqual(p.rows(), ["head", "lead", "stories", "try+way"]);
  p.front.at = "morning";
  assert.deepEqual(p.rows(), ["head", "lead", "stories", "first+way", "try", "before"]);
  assert.match(p.words(), /While you slept, 2 things went live\./);
  assert.match(text(find(p.draw(), "front-headline")), /Every invoice exports/, "what the night brought leads");
  assert.equal(find(p.draw(), "front-story-lead"), null, "and its words are said once");
  p.front.at = "night";
  assert.deepEqual(p.rows(), ["head", "lead", "stories", "way", "try"]);
});

test("it stays as it is while someone reads, and changes once nobody looks", async () => {
  const p = await openFront();
  p.front.at = null;
  p.draw();
  const doc = p.docs.doc(TODAY),
    next = { ...doc, hash: "other", front: { ...FRONT, waits: 7 } },
    held = p.front.of(doc, false);
  assert.equal(p.front.of(next, false), held);
  p.front.touched = Date.now() - 200_000;
  assert.equal(p.front.of(next, false).front.waits, 7, "three minutes with no press or scroll");
  p.front.touch();
  assert.equal(
    p.front.of({ ...doc, title: "Today, Saturday, December 26" }, false).front.waits,
    2,
    "or it's a new day",
  );
});

test("news is there when you come back to it, however short you were away", async () => {
  const p = await openFront();
  p.front.at = null;
  p.docs.keepFront(p.cx);
  assert.match(p.words(), /3 more on Home/);
  p.docs.show("~/docs/tax/plan.md", p.cx);
  p.docs.keepFront(p.cx);
  p.docs.doc(TODAY).front = { ...FRONT, under_way: 9 };
  p.docs.doc(TODAY).hash = "other";
  p.docs.show(TODAY, p.cx);
  assert.match(p.words(), /8 more on Home/);
  p.docs.onScreen = () => false; // Its tab or the window went out of sight.
  p.docs.keepFront(p.cx);
  p.docs.onScreen = () => true;
  assert.ok(p.front.isOld(p.docs.doc(TODAY), false));
});

test("a background page can't clear the dot, and pressing Today reveals news held back while reading", async () => {
  const p = await openFront(),
    draw = await bar(p);
  p.front.at = null;
  p.docs.onScreen = () => false;
  p.draw();
  assert.ok(find(draw(), "today-news"));
  p.docs.onScreen = () => true;
  p.draw();
  assert.ok(!find(draw(), "today-news"));
  p.docs.docs = p.docs.docs.map((doc) =>
    doc.key === TODAY
      ? { ...doc, body: doc.body + "\n## While you were away\n\n- Shipping is ready.", hash: "new" }
      : doc,
  );
  assert.doesNotMatch(p.words(), /Shipping is ready/);
  assert.ok(find(draw(), "today-news"));
  find(draw(), "today-tab").handlers.on_click({}, p.cx);
  assert.match(p.words(), /Shipping is ready/);
  assert.ok(!find(draw(), "today-news"));
});

test("it says how many were decided today, each one made for you with its Change, and where the rest is", async () => {
  const p = await openFront();
  p.front.at = "day";
  assert.ok(!p.rows().includes("decided"), "nothing said, nothing there");
  const at = Date.now(),
    made = (id, more = {}) => ({
      id,
      title: `Which ${id}?`,
      says: "A: cream",
      board: `b${id}`,
      path: null,
      at,
      ...more,
    });
  host.state.shared["tc.side.made"] = {
    all: { 1: made("941"), 2: made("942", { at: at - 1, gone: at }), 3: made("943", { at: null }) },
    yours: 19,
    day: new Date().setHours(0, 0, 0, 0),
  };
  const part = () => find(p.draw(), "front-decided");
  assert.ok(p.rows().indexOf("decided") > p.rows().indexOf("stories"));
  assert.match(text(part()), /^2 decided for you today.*See the 19 you decided$/);
  assert.match(text(part()), /Which 941\?.*A: cream.*Change.*Which 942\?/);
  assert.equal(find(part(), "front-change-1"), null, "one that's in no list and no doc has nothing to open");
  await p.click("front-change-0");
  const { told } = await loadMod("../shared/tell.js");
  assert.equal(told("tc.side.show")?.question, "b941", "the Inbox opens it");
  await p.click("front-decisions");
  assert.equal(p.docs.activity.kind, "decided");
});

test("a comment that was sent leaves the front page as it is, and the way to the text says what's there", async () => {
  const { keepComments } = await loadMod("../shared/doc-comments.js"),
    p = await openFront(),
    isFront = () => Boolean(find(p.draw(), "front-row-head")),
    note = { id: "s", text: "Try it on a phone too", on: { kind: "text", text: "Press Help." } };
  keepComments(p.docs.doc(TODAY), { list: [{ ...note, sent: Date.now() - 3 * 86_400_000 }], drafts: [] });
  assert.ok(isFront());
  keepComments(p.docs.doc(TODAY), { list: [note], drafts: [] });
  assert.ok(!isFront(), "one that hasn't gone is on the text it's about");
  assert.equal(find(p.draw(), "front-text"), null, "and no button says you're on the other page");
  keepComments(p.docs.doc(TODAY), { list: [], drafts: [] });
});

test("a reply on Today lights its tab until the reply is in view, without adding to Unread", async () => {
  const { keepComments, newReplies } = await loadMod("../shared/doc-comments.js"),
    { addReply } = await loadMod("../shared/doc-threads.js"),
    { groupDocs } = await loadMod("tc-docs/docs.js"),
    { anchorOf } = await loadMod("tc-docs/comment-store.js"),
    p = await openFront(),
    draw = await bar(p),
    dot = () => Boolean(find(draw(), "today-news")),
    doc = () => p.docs.doc(TODAY),
    on = anchorOf(doc(), doc().blocks.length - 1);
  p.draw();
  p.docs.show(null, p.cx);
  assert.ok(!dot());
  keepComments(doc(), { list: [{ id: "s1", text: "Try it", on, sent: Date.now() - 1000 }], drafts: [] });
  addReply("s1", { by: { address: "t3", name: "nav", app: null }, text: "It works there too." });
  assert.ok(dot(), "an unseen reply lights Today");
  assert.deepEqual(groupDocs([doc()], p.docs.kept()).updated, []);
  assert.ok(!find(p.draw(), `doc-${TODAY}`), "no extra card");
  find(draw(), "today-tab").handlers.on_click({}, p.cx);
  assert.ok(find(p.draw(), "front-row-head"), "what you're reading stays");
  const way = find(p.draw(), "new-replies");
  assert.match(text(way), /1 new reply/);
  assert.ok(dot(), "the front page has not shown the reply");
  await p.click("new-replies");
  assert.ok(!find(p.draw(), "front-row-head"));
  assert.match(p.words(), /It works there too\./);
  for (let i = 0; i <= doc().blocks.length; i++) p.docs.heights.set(`${TODAY}|${i}`, 40);
  p.docs.scrolls.get(TODAY).viewport_size = () => ({ width: 1400, height: 2000 });
  const look = () => {
    p.docs.seeReplies(doc(), p.cx);
    p.docs.seeReplies(doc(), p.cx);
  };
  p.docs.onScreen = () => false;
  look();
  assert.ok(dot(), "drawing in a background tab doesn't count");
  p.docs.onScreen = () => true;
  look();
  assert.ok(!dot(), "the reply was in view");
  addReply("s1", { by: { address: "t3", name: "nav", app: null }, text: "The check passes too." });
  assert.ok(dot(), "another reply lights Today again");
  p.docs.show(p.docs.docs.find((d) => d.key !== TODAY).key, p.cx);
  p.docs.show(TODAY, p.cx);
  assert.ok(find(p.draw(), "front-row-head"), "and it's the front page again the next time");
  keepComments(doc(), { list: [], drafts: [] });
  assert.equal(newReplies()[TODAY], undefined);
});

test("in the morning the first story keeps its Before, though the day's own list hasn't it", async () => {
  const p = await openFront();
  p.docs.imageOf = () => ({ path: "x.png", size: { width: 1280, height: 720 } });
  p.docs.heldImage = p.docs.imageOf;
  p.front.at = "morning";
  assert.ok(findAll(p.draw(), (el) => /^pair-line-/.test(el.elementId ?? "")).length);
  p.docs.scrolls.get(TODAY).y = p.docs.top() + p.front.tops()[1] + 42;
  assert.ok(find(p.draw(), "page-cut"));
});

test("an enlarged picture on Today counts from the largest story, wherever that is in the file", async () => {
  const body = `${today()}\n\n![The menu](../shots/menu.png)\n\n![The order](../shots/order.png)\n`,
    p = await openFront(FRONT, body);
  p.draw();
  const doc = p.docs.doc(TODAY),
    at = (name) => {
      const index = doc.blocks.findIndex((block) => block.src?.includes(name)),
        { all, at } = p.docs.among({ doc, blocks: doc.blocks, index });
      return `${at + 1} of ${all.length}`;
    };
  assert.deepEqual([at("order"), at("menu")], ["1 of 2", "2 of 2"]);
  p.docs.todayFront.isText = () => true;
  assert.deepEqual([at("order"), at("menu")], ["2 of 2", "1 of 2"], "as text it's the file's own order");
  p.docs.todayFront.isText = () => false;
  assert.deepEqual([at("order"), at("menu")], ["1 of 2", "2 of 2"], "and back on the front page it's that one's");
  p.docs.todayFront.order = [...p.docs.todayFront.order].reverse();
  assert.deepEqual([at("order"), at("menu")], ["2 of 2", "1 of 2"], "another story leads now");
});

test("the leading picture on Today gets a cut only while passing the top", async () => {
  const p = await openFront();
  p.docs.imageOf = () => ({ path: "x.png", size: { width: 1280, height: 720 } });
  const picture = find(p.draw(), "front-picture-lead");
  const scroll = p.docs.scrolls.get(TODAY);
  const top = p.docs.top() + p.front.tops()[1];
  scroll.y = top;
  assert.equal(find(p.draw(), "page-cut"), null);
  scroll.y += 12;
  assert.equal(style(find(p.draw(), "page-cut"), "w"), style(picture, "w"));
  scroll.y = top + style(picture, "h");
  assert.equal(find(p.draw(), "page-cut"), null);
});

const seen = (p) => (p.docs.imageOf = p.docs.heldImage = () => ({ path: "x.png", size: { width: 1280, height: 720 } }));
test("how many went live is said once, and a question is never the headline", async () => {
  const asked = {
      id: "q",
      title: "Why was it slow, was it me?",
      says: "It wasn’t you.",
      link: null,
      picture: shot("chart"),
    },
    long = { id: "l", title: `${"The shop exports every invoice again ".repeat(3)}today`, says: "", link: null },
    count = (p) => p.words().match(/went live/g)?.length ?? 0;
  for (const [says, stories, title, stands] of [
    [null, [asked, ...FRONT.stories], /^An order says when it left$/, /It wasn’t you/],
    [{ title: "Is it done?", rest: "" }, [asked, long, FRONT.stories[1]], /^The menu stays put$/, /Why was it slow/],
    [
      null,
      [{ ...FRONT.stories[1], title: "Fix the menu", asked: true }, FRONT.stories[2]],
      /^The footer says this year$/,
      /Fix the menu/,
    ],
    [null, [asked, long], /^9 things went live today$/, /See all of today in Activity/],
  ]) {
    const p = await openFront({ ...FRONT, waits: 11, says, stories, went: Array(9).fill([500, "It"]) });
    seen(p);
    const headline = text(find(p.draw(), "front-row-head"));
    assert.ok(headline.includes(title.source.slice(1, -1)), headline);
    assert.doesNotMatch(headline, /\?/);
    assert.match(p.words(), stands);
    assert.equal(count(p), 1, p.words());
  }
});

test("stories with a picture never share a row with an empty box, and a strip of a picture is none", async () => {
  const strip = {
      id: "s",
      title: "One row is taller",
      says: "",
      link: null,
      picture: { ...shot("row"), size: [796, 68] },
    },
    p = await openFront({ ...FRONT, waits: 12, stories: [...FRONT.stories, strip] });
  seen(p);
  const wide = (id) => style(find(p.draw(), id), "w");
  assert.equal(wide("front-picture-lead"), 1040);
  assert.ok(find(p.draw(), "front-picture-0"));
  for (const id of ["front-picture-1", "front-picture-2"]) assert.equal(find(p.draw(), id), null, id);
  assert.match(text(find(p.draw(), "front-story-2")), /One row is taller/);
  p.docs.height = 750;
  assert.equal(wide("front-picture-lead"), 1040, "in a short window it's cut from its top, and as wide");
});

test("what happened while you were away leads the page until you've read it, then it's a part of the day", async () => {
  const realNow = Date.now,
    by = new Date(2026, 11, 26, 12).getTime() - realNow();
  Date.now = () => realNow() + by;
  const p = await openFront(
    {
      ...FRONT,
      waits: 13,
      away: { from: Date.now() - 9 * 3_600_000, to: null, pictures: { 1: shot("menu") } },
    },
    `${paper}\n## While you were away\n\n- [The refunds go out](../nav/plan.md). Each says when.\n- The menu is new.\n- Nobody tried a Mac.\n\n## For you\n\n- End it with “right?”.\n- Nobody has to guess then.\n`,
  );
  seen(p);
  p.front.at = null;
  const head = () => text(find(p.draw(), "front-row-head"));
  assert.match(head(), /While you were away, since .*The refunds go out.*Each says when\./);
  const rows = p.rows();
  assert.deepEqual(rows.slice(0, 3), ["head", "back-more", "stories"]);
  assert.equal(rows.at(-1), "tip");
  assert.match(text(find(p.draw(), "front-row-back-more")), /The menu is new.*Nobody tried a Mac\./);
  assert.doesNotMatch(p.words(), /An order says when it left/, "a story it links to isn't told again");
  try {
    for (const [minutes, leads] of [
      [10, true],
      [40, false],
    ]) {
      p.docs.show("~/docs/tax/plan.md", p.cx);
      p.docs.keepFront(p.cx);
      Date.now = () => realNow() + by + minutes * 60_000;
      p.docs.show(TODAY, p.cx);
      assert.equal(p.rows().includes("back-more"), leads, `${minutes} minutes on`);
      assert.match(p.words(), /The refunds go out/);
    }
  } finally {
    Date.now = realNow;
  }
});

test("nothing is seen, or read, in front of an empty chair", async () => {
  const realNow = Date.now,
    at = (hour) => () => new Date(2026, 11, 26, hour, 30).getTime();
  Date.now = at(4);
  const p = await openFront(FRONT, `${paper}\n## While you were away\n\n- The refunds go out.\n`),
    draw = await bar(p),
    dot = () => Boolean(find(draw(), "today-news"));
  delete p.docs.todayPage.isHere;
  p.front.at = null;
  try {
    p.docs.keepFront(p.cx);
    p.draw();
    assert.ok(dot(), "written at night on a window left open");
    Date.now = at(9);
    p.docs.keepFront(p.cx);
    p.draw();
    assert.match(text(find(p.draw(), "front-row-head")), /The refunds go out/, "so in the morning it still leads");
    assert.ok(dot());
    const tomorrow = new Date(2026, 11, 27, 8).getTime(),
      saved = at(4)(),
      next = (body) =>
        keepNight(filled("", { waits: [], working: [], live: [] }, tomorrow), body, {
          now: tomorrow,
          saved,
          opened: host.state.shared["tc.docs.away"],
        });
    p.docs.dayLine();
    const news = p.docs.doc().body;
    assert.match(next(news), /The refunds go out/, "neither Home nor a window left open reads the news");
    p.docs.todayPage.someone();
    p.docs.keepFront(p.cx);
    assert.ok(!dot(), "and it's seen once you're there");
    assert.doesNotMatch(next(news), /The refunds go out/, "it won't return tomorrow");
    assert.match(next(news.replace("refunds", "receipts")), /The receipts go out/, "only the words you saw count");
    // You leave, and a minute later there's more.
    const { parseDoc } = await loadMod("tc-docs/docs.js");
    Date.now = at(10);
    p.docs.todayPage.someone();
    const left = Date.now();
    Date.now = () => left + 60_000;
    p.docs.docs = p.docs.docs.map((doc) =>
      doc.key === TODAY
        ? {
            ...doc,
            ...parseDoc("plan.md", withFront(`${paper}\n## While you were away\n\n- The receipts too.\n`, FRONT)),
          }
        : doc,
    );
    p.front.leave();
    p.draw();
    p.docs.keepFront(p.cx);
    assert.ok(dot(), "you were just there, but not since it was written");
  } finally {
    Date.now = realNow;
  }
});

test("the first line of what happened while you were away leads to its doc, and isn't told again", async () => {
  const story = { ...FRONT.stories[0], link: "../nav/plan.md" },
    p = await openFront(
      { ...FRONT, stories: [story, ...FRONT.stories.slice(1)], waits: 21 },
      `${paper}\n## While you were away\n\n- [The refunds go out](../nav/plan.md#refunds)\n`,
    );
  assert.doesNotMatch(p.words(), new RegExp(story.title), "a link to a part of a doc is one to that doc");
  await p.click("front-headline");
  assert.equal(p.docs.active, "~/docs/nav/plan.md");
});

test("the hidden front page can't close a quoted start of a comment and hide the news after it", async () => {
  const p = await openFront(
    FRONT,
    `${paper}\n## While you were away\n\n- A line starts here.\n  <!-- today {example\n- This still shows.\n`,
  );
  assert.match(p.words(), /This still shows/);
});

test("the picture of what happened while you were away gets its cut at the top too", async () => {
  const p = await openFront(
    { ...FRONT, waits: 25, away: { from: 1, to: 2, pictures: { 0: shot("menu") } } },
    `${paper}\n## While you were away\n\n- The refunds go out.\n`,
  );
  seen(p);
  p.draw();
  const at = p.rows().indexOf("back"),
    scroll = p.docs.scrolls.get(TODAY);
  scroll.y = p.docs.top() + p.front.tops()[at] + 12;
  assert.ok(find(p.draw(), "page-cut"));
});

test("in the morning the page still says how many went live when what happened while you were away leads", async () => {
  const night = { from: 0, to: 0, shipped: 4, stories: FRONT.stories.slice(1) },
    p = await openFront(
      { ...FRONT, night, waits: 22, went: Array(9).fill([500, "It"]) },
      `${paper}\n## While you were away\n\n- The refunds go out.\n`,
    );
  p.front.at = "morning";
  assert.match(p.words(), /All 9 that went live today/);
});

test("a tip in one line keeps its own sign, and a strip is no picture of the day before", async () => {
  const strip = { ...shot("row"), size: [796, 68] },
    p = await openFront(
      { ...FRONT, waits: 23, before: { day: "2026-12-24", title: "A calm day", picture: strip } },
      `${paper}\n## For you\n\n- Want fewer misreads? End it with “right?”.\n`,
    );
  seen(p);
  p.front.at = "morning";
  assert.match(p.words(), /Want fewer misreads\?(?!\.)/);
  assert.equal(find(p.draw(), "front-picture-before"), null);
  assert.match(p.words(), /A calm day/);
});

test("a lone picture has its own words beside it, and those with none are a row under it", async () => {
  const p = await openFront({ ...FRONT, waits: 24 });
  seen(p);
  const wide = (id) => style(find(p.draw(), id), "w");
  assert.equal(wide("front-picture-0"), 508, "half the page");
  const [first, second] = [0, 1].map((i) => find(p.draw(), `front-story-${i}`));
  assert.ok(first && second);
});

test("a picture is read only as it comes near the view, and a story whose picture is gone is set in type", async () => {
  const p = await openFront(),
    read = [];
  p.docs.imageOf = ({ src }) => (read.push(src), { path: null, loading: true, reading: true });
  p.docs.height = 300;
  p.draw();
  assert.deepEqual([...new Set(read)], ["../shots/order.png"]);
  p.docs.height = 3000;
  p.draw();
  assert.ok(read.includes("../shots/menu.png"));
  p.docs.imageOf = () => ({ path: null, loading: false, reading: false });
  assert.equal(find(p.draw(), "front-picture-lead"), null);
  assert.match(p.words(), /An order says when it left/);
  p.docs.imageOf = () => ({ path: null, reading: true });
  assert.ok(!find(p.draw(), "front-picture-lead"), "rechecking a missing picture keeps the story in type");
  assert.ok(!find(p.draw(), "front-picture-0"), "the smaller stories stay put too");
});

test("what waits for you is the number in Home's headline, with your requests and the cloud, as in the Inbox", async () => {
  const p = await openFront(),
    needs = {
      at: Date.now(),
      open: 2,
      older: 0,
      items: [{ kind: "doc" }, { kind: "agent" }],
      requests: [{ number: 4, project: null }],
      cloud: [{ project: null }],
    };
  host.state.shared["tc.home.needs"] = needs;
  assert.equal(p.docs.waitsOnHome(), 4);
  assert.match(p.words(), /4 wait for you on Home/);
  host.state.shared["tc.home.needs"] = { ...needs, stale: true };
  assert.equal(p.docs.waitsOnHome(), null, "a number that can be old isn't said");
  delete host.state.shared["tc.home.needs"];
});

test("a story whose title is the headline says it once, also when its picture is gone", async () => {
  const p = await openFront({ ...FRONT, says: null, waits: 7 }),
    title = FRONT.stories[0].title;
  p.docs.imageOf = () => ({ path: null, loading: false, reading: false });
  assert.equal(p.words().split(title).length - 1, 1);
});

test("finding in it, and a comment on a part, bring its text, and you can read it so for good", async () => {
  const p = await openFront(),
    isFront = () => Boolean(find(p.draw(), "front-row-head"));
  assert.ok(isFront());
  p.docs.search.open = true;
  assert.ok(!isFront());
  p.docs.search.open = false;
  p.docs.comments.box = { key: TODAY, id: "c", text: "", on: { kind: "text", text: "Press Help." } };
  assert.ok(!p.docs.frontOn(p.docs.doc(TODAY)));
  p.docs.comments.box = null;
  await p.click("front-text");
  assert.ok(!isFront());
  assert.match(p.words(), /Worth trying now/);
  await p.click("front-text");
  assert.ok(isFront());
});

test("a picture that comes in on it is drawn, also right after you read its text and before that was all measured", async () => {
  const p = await openFront(),
    { docs } = p;
  await p.click("front-text");
  p.draw();
  // As the text leaves it in the window: parts out of sight were still being measured, in a view of their own.
  docs.pieces.apart = () => {};
  Object.assign(docs.pieces.span, { rest: true, full: true });
  assert.ok(docs.pieces.later([999]), "in the text it can wait");
  await p.click("front-text");
  p.draw();
  assert.ok(!docs.pieces.later([999]), "here nothing else would draw it");
});

test("a link to a part of it opens its text there, which gives way to the front page once you leave", async () => {
  const p = await openFront({ ...FRONT, waits: 8 }, `${paper}\n## Later\n\nWords.\n`),
    { docs, cx } = p,
    doc = docs.doc(TODAY),
    at = doc.blocks.findIndex(({ text }) => text === "Later"),
    tops = [],
    isFront = () => Boolean(find(p.draw(), "front-row-head"));
  docs.scrolls.get(TODAY).viewport_size = () => ({ height: 800 });
  for (const goes of [
    () => docs.openLink("plan.md#later", doc)(cx),
    () => docs.openLink("#later", doc)(cx),
    () => (docs.arriving = { line: 15, until: Date.now() + 10_000 }), // As `docs open <file>:15` has it.
  ]) {
    assert.ok(isFront());
    goes();
    assert.ok(!isFront(), "from the first draw");
    docs.arrive(cx);
    doc.blocks.forEach((_, i) => docs.heights.set(`${TODAY}|${i + 1}`, 40));
    docs.heights.set(`${TODAY}|0`, 40);
    docs.arrive(cx);
    assert.deepEqual([docs.arriving, docs.jumpedTo], [null, at], String(goes));
    docs.keepFront(cx);
    assert.ok(!isFront(), "it stays while you're on it");
    docs.show("~/docs/tax/plan.md", cx);
    docs.glide.to = (scroll, _place, _cx, { atOnce }) => tops.push([scroll === docs.scrolls.get(TODAY), atOnce]);
    docs.show(TODAY, cx);
    delete docs.glide.to;
  }
  assert.deepEqual(
    tops,
    [
      [true, true],
      [true, true],
      [true, true],
    ],
    "and that starts at its top",
  );
  docs.openLink("#later", doc)(cx);
  p.draw();
  await p.click("front-text");
  assert.ok(isFront(), "its own button brings it back too");
});

test("the invented days show the plan change, the first hour filling up and an earlier day at rest", async () => {
  const demo = fileURLToPath(new URL("../../photos-demo.mjs", import.meta.url));
  for (const [scene, expects] of Object.entries({
    new: /Example/,
    "first-hour": /1 request under way/,
    one: /The footer says this year.*It takes the year from the clock/,
    working: /2 requests under way/,
    full: /Every invoice exports/,
    past: /The footer says this year/,
    tuesday: /Make every order easy to follow.*Live.*In progress.*Up next.*While you slept, one thing went live/,
    monday: /Show when each parcel left/,
    return: /Check the invoice date/,
    midday: /Live.*In progress.*Up next/,
    evening: /That’s Tuesday, from the first change at/,
  })) {
    const name = `today-${scene}`,
      body = execFileSync(process.execPath, [demo, name], { encoding: "utf8" }),
      p = await openFront(frontIn(body), body);
    p.front.at = SCENES[name][1].split("today=")[1];
    const words = p.words();
    if (scene === "past") assert.ok(pageDay(body, Date.now()) < theDay(Date.now()));
    if (scene === "tuesday") assert.ok(find(p.draw(), "front-picture-plan-0"));
    assert.match(words, expects, `${scene}: ${words.slice(0, 600)}`);
    assert.equal(/So far today|Up to date at/.test(words), scene !== "past", scene);
  }
});

// A made-up day, through the code that tells a real one.
const DEMO = fileURLToPath(new URL("../../photos-demo.mjs", import.meta.url));
async function openDay(scene) {
  const body = execFileSync(process.execPath, [DEMO, `today-${scene}`], { encoding: "utf8" }),
    p = await openFront(frontIn(body), body);
  return { ...p, body, day: frontIn(body).day };
}

test("a few big things are told by themselves, and one line opens everything else in place, each thing once", async () => {
  for (const scene of ["workday", "sixty", "slow", "midday"]) {
    localStorage.removeItem("today.day-open");
    const p = await openDay(scene),
      all = p.day.groups.flatMap(({ lines }) => lines),
      bare = (words) => curly(words).replace(/\s/g, ""),
      // A headline is set in lines of its own, with nothing between them, and a long title gives its first thought.
      isIn = (words, { title }) => words.includes(bare(title).slice(0, 24)),
      fold = () => find(p.draw(), "day-more"),
      told = () => all.filter((one) => isIn(bare(p.words()), one));
    const atRest = told();
    assert.equal(Boolean(fold()), scene !== "slow", `${scene}: a quiet day hides nothing`);
    if (scene === "slow") {
      assert.equal(atRest.length, all.length);
      continue;
    }
    assert.ok(atRest.length <= 9, `${scene}: ${atRest.length} at rest`);
    const [, more] = /^(\d+) more things today/.exec(text(fold()));
    assert.ok(Number(more) >= all.length - 9 && Number(more) < all.length, `${scene}: ${more} of ${all.length}`);
    await p.click("day-more");
    assert.ok(told().length >= atRest.length, `${scene}: what's in sight is there as it opens`);
    p.docs.motion.folds.clear(); // It's open.
    assert.equal(
      told().length,
      all.length,
      `${scene}: ${all.filter((one) => !told().includes(one)).map(({ title }) => title)}`,
    );
    const small = findAll(p.draw(), (el) => /^front-small-/.test(el.elementId ?? ""))
      .map(text)
      .filter(Boolean);
    assert.equal(new Set(small).size, new Set(all.map(({ title }) => title)).size - (all.length - Number(more)), scene);
    await p.click("day-more");
    assert.ok(!localStorage.getItem("today.day-open"), "and it folds again");
  }
});

// What a day's parts are, from lines alone.
const lineOf = (id, title, more = {}) => ({ id, title, kind: "live", main: true, ...more }),
  partsOf = (lines, told = {}) =>
    dayParts({ groups: [{ name: "", lines }], counts: {} }, { head: { title: "x" }, ...told }),
  allIn = ({ own, wrong, big, rest }) => [
    ...(own ? [own] : []),
    ...wrong,
    ...big,
    ...rest.flatMap(({ lines }) => lines),
  ];
test("only the line that's told elsewhere leaves the day, never another with its words or its doc", () => {
  const same = ["a", "b", "c"].map((id) => lineOf(id, "Bump the menu package"));
  assert.deepEqual(
    allIn(partsOf(same, { said: [{ line: "b", title: same[0].title }] })).map(({ id }) => id),
    ["a", "c"],
  );
  assert.equal(allIn(partsOf(same, { lead: { line: "c", title: same[0].title } })).length, 2);
  const link = "../nav/plan.md",
    linked = [lineOf("a", "The refunds go out", { link }), lineOf("b", "The menu is wider now", { link })];
  assert.deepEqual(
    allIn(partsOf(linked, { said: [{ title: "The refunds go out", link }] })).map(({ id }) => id),
    ["b"],
  );
  assert.equal(
    allIn(partsOf(linked, { said: [{ title: "Something else", link }] })).length,
    2,
    "and none where it isn't sure which",
  );
});

test("what the headline is about is told once, and shows only a clean picture", () => {
  const picture = { src: "../menu/page.png", size: [1280, 720] },
    title = "The cart opens faster on every phone",
    about = lineOf("a", title, { picture }),
    head = { title: "The cart opens faster on a phone now", isOwn: true };
  const morning = partsOf([about], { head, first: [{ line: "a", title, picture }] });
  assert.equal(morning.own.id, "a");
  assert.equal(allIn(morning).length, 1);
  const sheet = partsOf([{ ...about, picture: { ...picture, isSheet: true } }], { head });
  assert.equal(sheet.own, null);
  assert.equal(allIn(sheet).length, 1);
});

test("what's still wrong shows on a day with nothing live yet, with a plan, with agents at work and with neither", async () => {
  const day = {
      groups: [{ name: "", lines: [lineOf("w", "Two orders were charged twice", { kind: "wrong" })] }],
      counts: { wrong: 1 },
    },
    bare = { v: 1, date: "2026-12-22", asks: 0, under_way: 0, stories: [], went: [], day };
  const plan = { goal: "Make every order easy to follow", items: [{ says: "The order page", stands: "next" }] };
  for (const [front, on] of [
    [{ ...bare, plan }, {}],
    [bare, {}],
    [{ ...bare, under_way: 1 }, { working: [{ title: "Round the totals" }] }],
  ]) {
    const p = await openFront({ waits: 0, ...front }, "# Today, Tuesday, December 22\n");
    toldLive(p, on);
    assert.match(p.words(), /Still wrong: Two orders were charged twice/);
    assert.doesNotMatch(p.words(), /Your day starts here/);
  }
});

test("what happened while you were away shows no picture of the page itself", async () => {
  const away = (src) => ({ id: "a", from: 1, to: 2, pictures: [{ src, size: [1280, 720] }] }),
    drawn = async (src) => {
      const p = await openFront(
        {
          v: 1,
          date: "2026-12-22",
          waits: 0,
          asks: 0,
          under_way: 0,
          stories: [],
          went: [],
          day: { groups: [], counts: {} },
          away: away(src),
        },
        "# Today, Tuesday, December 22\n\n## While you were away\n\n- The menu is wider now.\n",
      );
      return p.rows().includes("back");
    };
  assert.ok(await drawn("../menu/page.png"));
  assert.ok(!(await drawn("../today-colors/page.png")));
});

test("the line over the rest counts what was decided for you, and only the work it lists", async () => {
  const p = await openDay("workday"),
    says = () => text(find(p.draw(), "day-more")),
    all = Number(/^\d+/.exec(says())[0]),
    one = p.day.groups.flatMap(({ lines }) => lines).find(({ kind }) => kind === "decided");
  toldLive(p, { decided: { made: [{ title: one.asked ?? one.title, says: one.title }], yours: 0 } });
  assert.equal(Number(/^\d+/.exec(says())[0]), all);
  toldLive(p, { working: [] });
  assert.doesNotMatch(says(), /under way/);
});

test("a day's number stands large only where it's one to be proud of, and what's still wrong is never behind the fold", async () => {
  const full = await openDay("sixty"),
    work = await openDay("workday"),
    slow = await openDay("slow");
  assert.match(
    text(find(full.draw(), "day-numbers")),
    new RegExp(`^${full.day.groups.flatMap(({ lines }) => lines).length + full.day.more}things today`),
  );
  await full.click("front-beyond");
  assert.equal(full.docs.active, "activity", "what the page has no line for is a press away");
  assert.equal(find(slow.draw(), "day-numbers"), null);
  assert.match(text(find(work.draw(), "front-row-head")), /Still wrong: Two orders were charged twice/);
});

test("Today says when it was last brought up to date, what it couldn't read, and gives a way to try again", async () => {
  const p = await openDay("workday"),
    page = p.docs.todayPage;
  assert.match(p.words(), /Up to date at \d+:\d\d[ap]m/);
  page.told(null);
  assert.match(p.words(), /Couldn’t bring this up to date\. It’s from \d+:\d\d[ap]m\./);
  await p.click("front-again");
  assert.deepEqual(p.asked.at(-1), ["--pulls"]);
  assert.match(p.words(), /Up to date at/);
  p.docs.doc(TODAY).front.day.late = ["git.shop.example"];
  assert.match(p.words(), /Couldn’t read git\.shop\.example, so pull requests there may be behind\./);
});

test("GitHub is asked again every five minutes while Today is on screen, a minute after a failure, and never otherwise", async () => {
  const p = await openDay("workday"),
    page = p.docs.todayPage,
    pulls = () => p.asked.filter(([word]) => word === "--pulls").length,
    keep = async (isUp, ago, isLate = false) => {
      page.asked = Date.now() - ago * 60_000;
      page.keep(p.cx, isUp, isLate);
      for (let i = 0; i < 5; i++) await settle();
    };
  const was = pulls();
  await keep(false, 60);
  await keep(true, 4);
  assert.equal(pulls(), was);
  await keep(true, 5);
  assert.equal(pulls(), was + 1);
  page.told(null);
  await keep(true, 1);
  assert.equal(pulls(), was + 2);
  await keep(true, 1);
  assert.equal(pulls(), was + 2);
  await keep(true, 1, true);
  assert.equal(pulls(), was + 3, "and so it is while one server gives no answer");
});

test("what comes in while you read Today waits behind a count, and a press shows it", async () => {
  const p = await openDay("midday");
  p.front.at = null;
  p.docs.keepFront(p.cx);
  p.draw();
  p.front.touch();
  const doc = p.docs.doc(TODAY),
    [first, ...rest] = doc.front.day.groups,
    line = { id: "new-one", at: Date.now(), kind: "live", title: "Pots come in four colors", says: "", main: false };
  doc.front = {
    ...doc.front,
    day: { ...doc.front.day, groups: [{ ...first, lines: [...first.lines, line] }, ...rest] },
  };
  doc.hash = "newer";
  assert.doesNotMatch(p.words(), /four colors/);
  assert.equal(text(find(p.draw(), "front-new")), "Show 1 new");
  await p.click("front-new");
  await p.click("day-more");
  assert.match(p.words(), /Pots come in four colors/);
  assert.equal(find(p.draw(), "front-new"), null);
});

test("the plan leads in the morning, and once the day has news it's under what happened", async () => {
  const p = await openDay("midday"),
    isOver = () => p.words().indexOf("Make every order") < p.words().indexOf("Nobody has to ask"),
    seen = [];
  for (const phase of ["day", "morning"]) {
    p.front.at = phase;
    seen.push(isOver());
  }
  assert.deepEqual(seen, [false, true]);
});

test("a story is told once, also where the log and the request it answers say it in other words", async () => {
  const line = {
      id: "ask-1",
      at: 5,
      kind: "live",
      main: true,
      title: "The cart opens twice as fast",
      of: ["2026-12-22/b@shop"],
    },
    other = { id: "ask-2", at: 4, kind: "live", title: "Pots come in four colors", of: ["2026-12-22/c@shop"] },
    { frontOf } = await import("../../../bin/today-front.mjs");
  const story = {
      id: "2026-12-22/b@shop",
      at: Date.now(),
      kind: "shipped",
      title: "Skip a redraw",
      says: "",
      asks: [],
      entries: [],
      decisions: [],
    },
    front = frontOf({
      stories: [story],
      day: { groups: [{ name: "Cart", lines: [line, other] }], counts: { live: 2 } },
      shipped: [{ at: story.at, title: story.title }],
      working: [],
      waits: 0,
      began: 0,
      docs: tempFolder("docs-none-"),
    });
  const p = await openFront(front),
    words = p.words().replace(/\s/g, "");
  assert.doesNotMatch(words, /Skiparedraw/);
  assert.equal(words.split("Thecartopenstwiceasfast").length, 2);
});

test("Today's headlines are in the serif picked for docs", async () => {
  const p = await openDay("workday"),
    { titled } = await loadMod("../shared/page.js"),
    { typeSize } = await loadMod("../shared/look.js"),
    nameOf = (size) => titled(size)({ font_family: (name) => name }),
    drawn = new Set(findAll(p.draw(), (el) => el.calls).map((el) => style(el, "font_family")));
  assert.ok(drawn.has(nameOf(typeSize.title)), "the large ones");
  assert.ok(drawn.has(nameOf(typeSize.heading)), "and the small ones");
});

test("a new computer and its first hour each give a way on, never a loading promise", async () => {
  const blank = { stories: [], went: [], working: [], under_way: 0, waits: 0 };
  const p = await openFront(blank, "# Today\n");
  assert.match(p.words(), /Example/);
  assert.ok(find(p.draw(), "agents-start"));
  await p.click("agents-start");
  assert.equal(host.ran.findLast(([name]) => name === "openOverlay")[1].props.tab, "new");
  await p.click("front-activity");
  assert.equal(p.docs.active, "activity");
  const q = await openFront({ ...blank, working: FRONT.working, under_way: 1 }, "# Today\n");
  assert.match(q.words(), /Totals are rounded once/);
  assert.match(q.words(), /Updated/);
  assert.doesNotMatch(q.words(), /Example/);
  q.front.at = "past";
  assert.doesNotMatch(q.words(), /So far today|Totals are rounded once/);
});

test("Today uses fresh goals, branches and unanswered questions, and leaves stale ones out", async () => {
  const p = await openFront({ stories: [], went: [], working: [], under_way: 0, waits: 0 }, today()),
    work = {
      at: Date.now(),
      agents: [
        { name: "tax", state: "working", task: "Round the totals", animal: "fox" },
        {
          name: "menu",
          state: "idle",
          work: [
            { id: "branch", says: "fix-nav" },
            { change: { id: "to-push-/shop", folder: "/shop", compare: "unpushed" } },
          ],
        },
      ],
      loose: [{ id: "to-push-/checkout", name: "checkout", state: "waiting", code: "push", folder: "/checkout" }],
    },
    needs = {
      at: Date.now(),
      open: 2,
      older: 0,
      items: [
        { kind: "question", id: "question 72 shop", title: "Ship on Friday?", onBoard: true },
        { kind: "question", id: "doc 3", title: "Which side?", path: "~/docs/nav/plan.md", question: "3" },
      ],
    };
  host.state.shared["tc.home.work"] = work;
  host.state.shared["tc.home.needs"] = needs;
  for (const words of [
    "Round the totals",
    "Checkout is ready to push",
    "Fix nav is ready to push",
    "Ship on Friday?",
    "Which side?",
  ])
    assert.equal(p.words().split(words).length, 2, words);
  assert.doesNotMatch(p.words(), /Nothing yet today|Example/);
  const { openedOn } = await loadMod("../shared/panel-tab.js");
  for (const [id, folder] of [
    ["front-way-1", "/checkout"],
    ["front-way-2", "/shop"],
  ]) {
    await p.click(id);
    const opened = openedOn("tc-changes");
    assert.deepEqual([opened.cwd, opened.compare], [folder, "unpushed"]);
  }
  await p.click("front-question-0");
  const { told } = await loadMod("../shared/tell.js");
  await p.click("front-question-1");
  assert.deepEqual(
    told("tc.home.answers").map(({ id, show }) => [id, show]),
    [
      ["question 72 shop", true],
      ["doc 3", true],
    ],
  );
  work.agents[0].name = "checkout"; // It's at work on that branch, and has its line.
  assert.doesNotMatch(p.words(), /Checkout is ready to push/);
  work.at = needs.at = 0;
  assert.doesNotMatch(p.words(), /Round the totals|ready to push|Ship on Friday|Which side/);
});

test("an open Today refreshes only for visible changes to work, branches or questions", async () => {
  const p = await openFront({ stories: [], went: [], working: [], under_way: 0, waits: 0 }, "# Today\n"),
    work = (host.state.shared["tc.home.work"] = { at: Date.now(), agents: [], loose: [] }),
    needs = (host.state.shared["tc.home.needs"] = {
      at: Date.now(),
      open: 1,
      older: 0,
      items: [{ id: "q", kind: "question", title: "Send?" }],
    });
  p.draw();
  let draws = 0;
  p.cx.notify = () => draws++;
  function change(expected) {
    draws = 0;
    p.docs.keepFront(p.cx);
    assert.equal(draws, Number(expected));
    if (draws) p.draw();
  }
  change(false);
  work.agents.push({ name: "nav", task: "Find orders", state: "working" });
  change(true);
  work.at++;
  work.agents[0].time = 200;
  change(false);
  work.agents[0].task = "Find invoices";
  change(true);
  work.agents[0].state = "idle";
  change(true);
  work.loose.push({ id: "push", name: "shop", folder: "/shop", code: "push" });
  change(true);
  needs.items[0].title = "Ship?";
  change(true);
  work.at = needs.at = 0;
  change(true);
  change(false);
});

test("ten minutes of Today at rest ask for no draws and send no redraws to other panels", async () => {
  const p = await openFront({ stories: [], went: [], working: [], under_way: 0, waits: 0 }, "# Today\n"),
    { news, told } = await loadMod("../shared/tell.js"),
    real = Date.now,
    start = real();
  p.docs.me = "today-test";
  p.draw();
  let draws = 0;
  p.cx.notify = () => draws++;
  const before = news();
  try {
    for (let second = 1; second <= 600; second++) {
      Date.now = () => start + second * 1000;
      p.docs.sayAsking();
      p.docs.keepFront(p.cx);
    }
    assert.ok(told("tc.docs.asking")[p.docs.me] > start + 8 * 60_000);
    assert.deepEqual([draws, news() - before], [0, 0]);
  } finally {
    Date.now = real;
  }
});

test("a numbered request and its agent or Inbox question have one place on Today", async () => {
  const p = await openFront(
    {
      stories: [],
      went: [],
      under_way: 2,
      waits: 1,
      working: [
        { number: 7, by: "shop", title: "Duplicate totals" },
        { number: 17, by: "other", title: "Check totals after review." },
      ],
      plan: {
        goal: "Make checkout work.",
        items: [
          { number: 7, by: "shop", says: "Check totals after review.", stands: "working" },
          { number: 9, says: "Choose a date.", stands: "needs-you", questions: ["72"], links: [] },
        ],
      },
    },
    "# Today\n",
  );
  host.state.shared["tc.home.work"] = {
    at: Date.now(),
    agents: [{ name: "shop", state: "working", task: "Duplicate agent" }],
  };
  host.state.shared["tc.home.needs"] = {
    at: Date.now(),
    open: 1,
    older: 0,
    items: [{ id: "question 72", number: "72", kind: "question", title: "Ship on Friday?", onBoard: true }],
  };
  const words = p.words();
  assert.doesNotMatch(words, /Duplicate|Choose a date/);
  assert.equal(words.split("Check totals after review.").length, 3);
  assert.equal(words.split("Ship on Friday?").length, 2);
  await p.click("front-line-plan-1");
  const { told } = await loadMod("../shared/tell.js");
  assert.equal(told("tc.home.answers").at(-1).id, "question 72");
  host.state.shared["tc.home.work"].agents = [];
  assert.doesNotMatch(p.words(), /Duplicate totals/);
});

test("Tomorrow shows the goal and all three steps without the writer's labels", async () => {
  const p = await openFront(
    FRONT,
    `${today()}\n## What I'd do tomorrow\n\nGoal: Send every order.\n\n1. Request 7: Check totals.\n2. Request 8: Pack orders.\n3. Request 9: [Send them](../nav/plan.md).`,
  );
  p.front.at = "night";
  assert.match(p.words(), /Tomorrow.*Send every order.*Check totals.*Pack orders.*Send them/);
  assert.doesNotMatch(p.words(), /Goal:|Request [789]:/);
});

test("an unnumbered plan is still just planned at night", async () => {
  const p = await openFront({ ...FRONT, plan: { items: [{ says: "Try the shop.", stands: "planned" }] } });
  p.front.at = "night";
  assert.match(p.words(), /Planned.*Try the shop/);
  assert.doesNotMatch(p.words(), /Still open/);
});

test("a morning plan leads the news, a completed step shows its result, and only open work carries over", async () => {
  const plan = {
    goal: "Get invoices out.",
    items: [
      { says: "Rounding is live.", stands: "live", picture: shot("tax") },
      { says: "Send after review.", stands: "working", link: "../nav/plan.md" },
    ],
  };
  const p = await openFront({ ...FRONT, plan });
  p.front.at = "morning";
  assert.ok(
    p.words().indexOf(plan.goal) >= 0 && p.words().indexOf(plan.goal) < p.words().indexOf("Every invoice exports"),
  );
  assert.ok(find(p.draw(), "front-picture-plan-0"));
  p.front.at = "night";
  assert.match(p.words(), /Still open.*Send after review/);
  await p.click("front-line-plan-1");
  assert.equal(p.docs.active, "~/docs/nav/plan.md");
});

test("a quiet day is a line and the day before, with no empty part, and a page with nothing kept is a doc", async () => {
  const quiet = { stories: [], went: [], working: [], under_way: 0, waits: 0, before: FRONT.before },
    p = await openFront(quiet, today());
  assert.deepEqual(p.rows(), ["head", "before"]);
  const { request } = await loadMod("../shared/pages.js");
  await p.click("front-before");
  assert.equal(request().path, `${HOME}/.local/state/today/${FRONT.before.day}.md`);
  assert.match(p.words(), /Nothing yet today/);
  p.front.at = "morning";
  assert.deepEqual(p.rows(), ["head", "first", "before"]);
  p.front.held = null;
  p.docs.doc(TODAY).front = {
    ...quiet,
    before: { ...FRONT.before, next: { says: "Read the review.", link: "../nav/plan.md" } },
  };
  assert.ok(find(p.draw(), "front-first"), "with nothing to try, what's first has the button");
  p.docs.doc(TODAY).front = null;
  assert.equal(find(p.draw(), "front-row-head"), null);
  assert.match(p.words(), /The menu is next/);
});
