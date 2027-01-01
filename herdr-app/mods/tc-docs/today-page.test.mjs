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

const { dress } = await loadMod("../shared/look.js"),
  { columnOf } = await loadMod("tc-docs/today-front.js"),
  { TO_TOP } = await loadMod("../shared/float-bar.js");

let opened = 0;
async function open({ files = FILES, terminals = [], days = DAYS } = {}) {
  const asked = [],
    at = Date.now() - 60_000 * ++opened; // A minute apart: a file from the same second as the last one isn't read again, and opening a page takes a while.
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
const paper = `${today()}\n## Better now\n\n- [Open an old order](../nav/plan.md) and look.\n- Press Help.\n`;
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
  const p = await openFront({ ...FRONT, waits: 31 });
  p.front.at = null;
  p.docs.keepFront(p.cx);
  assert.match(p.words(), /Something waits for you on Home/);
  p.docs.show("~/docs/tax/plan.md", p.cx);
  p.docs.keepFront(p.cx);
  p.docs.doc(TODAY).front = { ...FRONT, waits: 0 };
  p.docs.doc(TODAY).hash = "other";
  p.docs.show(TODAY, p.cx);
  assert.doesNotMatch(p.words(), /Something waits/);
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

const seen = (p) => (p.docs.imageOf = p.docs.heldImage = () => ({ path: "x.png", size: { width: 1280, height: 720 } }));
test("what happened while you were away leads the page until you've read it, then it's a part of the day", async () => {
  const realNow = Date.now,
    by = new Date(2026, 11, 26, 12).getTime() - realNow();
  Date.now = () => realNow() + by;
  const p = await openFront(
    {
      ...FRONT,
      waits: 13,
      away: { from: Date.now() - 9 * 3_600_000, to: null },
    },
    `${paper}\n## While you were away\n\n- [The refunds go out](../nav/plan.md). Each says when.\n- The menu is new.\n- Nobody tried a Mac.\n\n## For you\n\n- End it with “right?”.\n- Nobody has to guess then.\n`,
  );
  seen(p);
  p.front.at = null;
  const head = () => text(find(p.draw(), "front-row-head"));
  assert.match(head(), /While you were away, since .*The refunds go out.*Each says when\./);
  assert.match(
    text(find(p.draw(), "front-row-lists")),
    /Also while you were away.*The menu is new.*Nobody tried a Mac\./,
  );
  assert.doesNotMatch(p.words(), /Nobody has to guess/, "the day's tip is only in the text");
  try {
    for (const [minutes, leads] of [
      [10, true],
      [40, false],
    ]) {
      p.docs.show("~/docs/tax/plan.md", p.cx);
      p.docs.keepFront(p.cx);
      Date.now = () => realNow() + by + minutes * 60_000;
      p.docs.show(TODAY, p.cx);
      assert.equal(/The refunds go out/.test(head()), leads, `${minutes} minutes on`);
      assert.match(p.words(), /The refunds go out/);
    }
  } finally {
    Date.now = realNow;
  }
});

test("HQ's newer words lead over news you came back to hours ago, and a line you've answered since is gone", async () => {
  const hour = 3_600_000,
    back = Date.now() - 4 * hour,
    lead = async (sums, over) => {
      const p = await openFront(
        {
          ...FRONT,
          says: { title: "The house is planned", rest: "" },
          away: { from: back - hour, to: back, ...(over && { over }) },
          wrote: { "While you were away": back - 60_000, "TL;DR": sums },
        },
        `${paper}\n## While you were away\n\n- [Three views](../nav/plan.md) wait for your pick.\n- The menu is new.\n`,
      );
      return { head: text(find(p.draw(), "front-row-head")), all: p.words() };
    };
  const early = await lead(back + 60_000),
    later = await lead(back + 2 * hour),
    answered = await lead(back + 60_000, [0]);
  assert.match(early.head, /Three views wait for your pick/, "what was written as you came back still leads");
  assert.match(later.head, /The house is planned/);
  assert.match(later.all, /Three views wait for your pick/, "not read yet, so it's lower down");
  assert.match(answered.head, /The menu is new/);
  assert.doesNotMatch(answered.all, /Three views/);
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

test("the hidden front page can't close a quoted start of a comment and hide the news after it", async () => {
  const p = await openFront(
    FRONT,
    `${paper}\n## While you were away\n\n- A line starts here.\n  <!-- today {example\n- This still shows.\n`,
  );
  assert.match(p.words(), /This still shows/);
});

test("what waits for you is the number in Home's headline, with your requests and the cloud, as in the Inbox", async () => {
  const p = await openFront(),
    needs = {
      at: Date.now(),
      open: 2,
      older: 0,
      items: [
        { kind: "doc", title: "One" },
        { kind: "agent", title: "Two" },
      ],
      requests: [{ number: 4, project: null }],
      cloud: [{ project: null }],
    };
  host.state.shared["tc.home.needs"] = needs;
  assert.equal(p.docs.waitsOnHome(), 4);
  assert.match(p.words(), /2 more on Home/, "past the two that are on the page");
  host.state.shared["tc.home.needs"] = { ...needs, stale: true };
  assert.equal(p.docs.waitsOnHome(), null, "a number that can be old isn't said");
  delete host.state.shared["tc.home.needs"];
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
  assert.equal(p.docs.bar().tools.plain, false, "the menu of its page offers the text");
  p.docs.runCommand("press=plain-text", p.cx);
  assert.ok(!isFront());
  assert.equal(p.docs.bar().tools.plain, true);
  assert.match(p.words(), /Better now/);
  await p.click("front-text");
  assert.ok(isFront());
});

test("a picture that comes in on it is drawn, also right after you read its text and before that was all measured", async () => {
  const p = await openFront(),
    { docs } = p;
  docs.runCommand("press=plain-text", p.cx);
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

// A made-up day, through the code that tells a real one.
const DEMO = fileURLToPath(new URL("../../photos-demo.mjs", import.meta.url));
async function openDay(scene) {
  const body = execFileSync(process.execPath, [DEMO, `today-${scene}`], { encoding: "utf8" }),
    p = await openFront(frontIn(body), body);
  return { ...p, body, day: frontIn(body).day };
}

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
    line = {
      id: "new-one",
      at: Date.now(),
      kind: "decided",
      asked: "How many colors?",
      title: "Pots come in four colors",
      says: "",
      main: false,
    };
  doc.front = {
    ...doc.front,
    day: { ...doc.front.day, groups: [{ ...first, lines: [...first.lines, line] }, ...rest] },
  };
  doc.hash = "newer";
  assert.doesNotMatch(p.words(), /four colors/);
  assert.equal(text(find(p.draw(), "front-new")), "Show 1 new");
  await p.click("front-new");
  assert.match(p.words(), /Pots come in four colors/);
  assert.equal(find(p.draw(), "front-new"), null);
});

test("a card shows as much of a sheet's photo as can be read, from its top left", async () => {
  const { readable } = await import("./today-front.js");
  assert.deepEqual(readable([84, 300, 2072, 1379], 496), [84, 300, 1240, 698]);
  assert.deepEqual(readable([84, 300, 992, 552], 496), [84, 300, 992, 552], "one that's small enough stays whole");
  assert.equal(readable(undefined, 496), undefined);
});

test("on Today only the headline and the line under it are in the serif picked for docs", async () => {
  const p = await openFront(FRONT),
    { setReadingFont } = await loadMod("../shared/reading-font.js"),
    { uiFont } = await loadMod("../shared/interface-font.js"),
    { monoFont } = await loadMod("../shared/code-font.js"),
    own = [uiFont(), monoFont()];
  setReadingFont({ font: "libron", serif: "literata" });
  const inSerif = findAll(p.draw(), (el) => el.calls && style(el, "font_family")).filter(
    (el) => !own.includes(style(el, "font_family")),
  );
  assert.equal(inSerif.length, 2, inSerif.map(text).join(" | "));
  assert.ok(find(p.draw(), "front-headline"));
  assert.ok(
    inSerif.every((el) => text(el).length > 20),
    inSerif.map(text).join(" | "),
  );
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
  host.state.shared["tc.home.work"] = { at: Date.now(), agents: [{ name: "totals", state: "working" }] };
  assert.match(q.words(), /Totals are rounded once/);
  assert.doesNotMatch(q.words(), /Example/);
  q.front.at = "past";
  assert.doesNotMatch(q.words(), /See all in Activity|Totals are rounded once/);
});

test("ten minutes of Today at rest ask for no draws and send no redraws to other panels", async () => {
  const p = await openFront({ stories: [], went: [], working: [], under_way: 0, waits: 0 }, "# Today\n"),
    { news, told } = await loadMod("../shared/tell.js"),
    real = Date.now,
    start = Math.floor(real() / 1_800_000) * 1_800_000; // The Now line moves on every half hour.
  Date.now = () => start;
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

test("Today opens with its headline, the hours, the things worth trying and what was decided, and a card opens its doc", async () => {
  const better = [
      { title: "Open an old order", says: "It says the day.", link: "../nav/plan.md", id: "a", picture: shot("order") },
      { title: "Press Help", says: "", id: "b", picture: shot("menu") },
      { title: "The footer says this year", says: "", id: "c" },
    ],
    line = { id: "d", at: 9, kind: "decided", asked: "Which side?", title: "The left" },
    p = await openFront({
      ...FRONT,
      better,
      day: { groups: [{ name: "Shop", lines: [line] }], counts: { decided: 4 } },
    });
  seen(p);
  assert.deepEqual(p.rows(), ["head", "needs", "hours", "cards", "decided"]);
  assert.match(
    p.words(),
    /Nobody has to ask.*The day.*Open an old order.*Small things.*The footer says this year.*You decided/,
  );
  assert.match(text(find(p.draw(), "front-decided")), /3 more in Activity.*Which side\?.*The left/);
  assert.doesNotMatch(p.words(), /Verdict|TL;DR|Better now/);
  await p.click("front-card-0");
  assert.equal(p.docs.active, "~/docs/nav/plan.md");
  const withoutLink = await openFront({ ...FRONT, better: [better[1]] });
  await withoutLink.click("front-card-0");
  assert.equal(withoutLink.docs.active, "activity");
});

test("a card's number is the one over the chart, and one that's in no hour has none", async () => {
  const better = [
      { title: "The menu stays put", id: "b", picture: shot("menu") },
      { title: "An order says when it left", id: "a", picture: shot("order") },
      { title: "Nobody logged this", picture: shot("tax") },
    ],
    hours = {
      lanes: [
        { name: "Orders", its: [[500, "An order says when it left", "a"]] },
        { name: "Menu", its: [[700, "The menu stays put", "b"]] },
      ],
      here: [[480, 540]],
      wrong: [{ at: 257, says: "The label printer lost its connection", id: "w" }],
    },
    p = await openFront({ ...FRONT, better, hours });
  seen(p);
  const card = (i) => text(find(p.draw(), `front-card-${i}`));
  assert.match(card(0), /^1An order says/);
  assert.match(card(1), /^2The menu stays put/);
  assert.match(card(2), /^Nobody logged this/);
  assert.match(p.words(), /4:17am: The label printer lost its connection/);
  // The chart says what a number stands for, lights its card, and a press goes there.
  const wide = 1000,
    spot = (x, y = 10) => ({ bounds: { width: wide, height: 200 }, local_position: { x, y } }),
    chart = () => find(p.draw(), "front-hours"),
    lit = (i) => style(find(p.draw(), `front-card-${i}-words`), "bg");
  let x = 0;
  for (; x < wide && !/12pm|11:40am/.test(text(find(p.draw(), "front-row-hours")).slice(0, 40)); x += 8)
    chart().handlers.on_mouse_move(spot(x), p.cx);
  assert.match(text(find(p.draw(), "front-row-hours")), /11:40am.*The menu stays put/);
  assert.ok(lit(1) && !lit(0), "only its own card");
  const gone = [];
  p.docs.glide.to = async (_scroll, place) => gone.push(place().tops[0]);
  chart().handlers.on_click(spot(x), p.cx);
  assert.equal(gone.length, 1);
  assert.ok(gone[0] > 0);
  assert.ok(lit(1), "it stays lit a moment for the eye to find it");
});

test("every problem under the hours has its words on a narrow page too, each whole on its own side", async () => {
  const at = [600, 620, 640, 700],
    says = [
      "The label printer stopped",
      "Checks failed on a push",
      "The export had no dates",
      "Two orders went out twice",
    ],
    hours = {
      lanes: [{ name: "Orders", its: [[500, "An order says when it left", "a"]] }],
      wrong: at.map((minute, i) => ({ at: minute, says: says[i], id: `w${i}` })),
    };
  // Past midnight the chart has five hours more, and so less room for each.
  for (const here of [[], [[1450, 1460]]])
    for (const width of [420, 430, 440, 450, 560, 1400]) {
      const p = await openFront({ ...FRONT, hours: { ...hours, here } });
      p.docs.width = width;
      seen(p);
      const words = p.words();
      for (const one of says) assert.ok(words.includes(one.slice(0, 9)), `${one} at ${width}`);
    }
});

test("the cards leave no place empty, one without a picture is a small thing, and with no picture at all they're words", async () => {
  const card = (i, more) => ({ title: `Thing number ${i}`, says: "", id: `t${i}`, ...more }),
    drawn = async (withs, without) => {
      const better = [
          ...Array.from({ length: withs }, (_, i) => card(i, { picture: shot(`p${i}`) })),
          ...Array.from({ length: without }, (_, i) => card(i + 10)),
        ],
        p = await openFront({ ...FRONT, stories: [], better });
      seen(p);
      return [
        findAll(p.draw(), (el) => /^front-card-\d$/.test(el.elementId ?? "")).length,
        find(p.draw(), "front-picture-0") && style(find(p.draw(), "front-picture-0"), "w"),
        /Small things/.test(p.words()),
      ];
    };
  assert.deepEqual(await drawn(1, 0), [1, 496, false]);
  assert.deepEqual(await drawn(1, 1), [1, 496, true]);
  assert.deepEqual(await drawn(2, 2), [2, 330, true]);
  assert.deepEqual(await drawn(3, 2), [3, 330, true], "with no place for it, what HQ wrote is under them");
  assert.deepEqual(await drawn(4, 2), [4, 496, true]);
  assert.deepEqual(await drawn(7, 0), [5, 330, true]);
  assert.deepEqual(await drawn(0, 2), [2, null, false]);
});

test("a picture that isn't a card's shape is shown whole, a light theme has its light copy, and one that's gone leaves the words", async () => {
  const better = [
      {
        title: "The phone page",
        id: "x",
        picture: { ...shot("phone"), size: [900, 1400], light: "../shots/phone-light.png" },
      },
    ],
    p = await openFront({ ...FRONT, better }),
    read = [];
  p.docs.imageOf = p.docs.heldImage = ({ src }) => (
    read.push(src),
    { path: "x.png", size: { width: 900, height: 1400 } }
  );
  p.docs.groups.smallOf = (path) => path;
  const box = find(p.draw(), "front-picture-0");
  assert.ok(
    findAll(box, (el) => el !== box && Number(style(el, "h")) === style(box, "h") - 32).length,
    "all of it, with room around it",
  );
  const { isDark } = await loadMod("../shared/look.js");
  assert.ok(!isDark(theme()));
  assert.deepEqual([...new Set(read)], ["../shots/phone-light.png"]);
  assert.equal(p.front.src({ background: "#101010", foreground: "#eeeeee" }, better[0].picture), "../shots/phone.png");
  p.docs.imageOf = p.docs.heldImage = () => ({ path: null, loading: false, reading: false });
  assert.equal(find(p.draw(), "front-picture-0"), null);
  assert.match(p.words(), /The phone page/);
});

test("a picture is read only as it comes near the view", async () => {
  const better = Array.from({ length: 5 }, (_, i) => ({ title: `Thing ${i}`, id: `t${i}`, picture: shot(`p${i}`) })),
    p = await openFront({ ...FRONT, better }),
    read = [];
  p.docs.imageOf = p.docs.heldImage = ({ src }) => (read.push(src), { path: null, loading: true, reading: true });
  p.docs.height = 60;
  p.draw();
  assert.deepEqual(read, []);
  p.docs.height = 3000;
  p.draw();
  assert.equal(new Set(read).size, 5);
});

test("a story with a card isn't the headline too, and a question or a request in your words never is", async () => {
  const asked = { id: "q", title: "Why was it slow, was it me?", says: "", link: null },
    yours = { id: "y", title: "Fix the menu", says: "", link: null, asked: true },
    head = async (front) => {
      const p = await openFront({ ...FRONT, says: null, ...front });
      seen(p);
      return text(find(p.draw(), "front-headline"));
    };
  assert.equal(await head({}), "3 things went live today");
  assert.equal(await head({ stories: [asked, yours], went: [[500, "It"]] }), "One thing went live today");
  assert.equal(await head({ says: { title: "Is it done?", rest: "" } }), "3 things went live today");
  assert.equal(await head({ says: { title: "The shop is open", rest: "" } }), "The shop is open");
});

test("what you decided has those made for you first, each with its Change, and says none twice", async () => {
  const at = Date.now(),
    made = (id, more = {}) => ({
      id,
      title: `Which ${id}?`,
      says: "A: cream",
      board: `b${id}`,
      path: null,
      at,
      ...more,
    }),
    line = (asked) => ({ id: asked, at: 1, kind: "decided", asked, title: "The left" }),
    p = await openFront({
      ...FRONT,
      day: { groups: [{ name: "", lines: [line("Which 941?"), line("Which side?")] }], counts: {} },
    });
  host.state.shared["tc.side.made"] = {
    all: { 1: made("941", { over: ["B: white", "C: blue"] }), 2: made("942", { at: at - 1, gone: at }) },
    yours: 19,
    day: new Date().setHours(0, 0, 0, 0),
  };
  const part = () => find(p.draw(), "front-made");
  assert.match(text(part()), /^Decided for you.*Which 941\?.*A: cream.*Or B: white, or C: blue.*Change.*Which 942\?/);
  assert.match(text(find(p.draw(), "front-decided")), /^You decided.*Which side\?/);
  assert.equal(p.words().split("Which 941?").length, 2, "said once");
  assert.equal(find(part(), "front-change-1"), null, "one that's in no list and no doc has nothing to open");
  await p.click("front-change-0");
  const { told } = await loadMod("../shared/tell.js");
  assert.equal(told("tc.side.show")?.question, "b941", "the Inbox opens it");
});

test("a decided row opens its doc where that says it, else its entry in Activity, and nothing where neither is there", async () => {
  const at = Date.now(),
    line = (id, asked) => ({ id, at, kind: "decided", asked, title: "The left" }),
    answer = (id, title, doc) => ({ id, key: `k${id}`, title, pick: "a", says: "The left", doc }),
    p = await openFront({
      ...FRONT,
      day: { groups: [{ name: "", lines: [line("told", "Which side?"), line("lost", "Which end?")] }], counts: {} },
    }),
    { docs } = p,
    was = docs.docs.find(({ path }) => path.endsWith("nav/plan.md")),
    said = "**45a, on December 31:** the left side.",
    doc = {
      path: was.path,
      key: was.key,
      body: `The menu.\n\n${said}`,
      blocks: ["The menu.", said].map((text) => ({ kind: "text", text })),
    };
  docs.docs = docs.docs.map((one) => (one === was ? doc : one));
  docs.activity.log.entries = [
    { id: "told", kind: "decided", at, links: [], answers: [answer("45", "Which side?", doc.path)] },
    { id: "lost", kind: "decided", at, links: [], answers: [answer("46", "Which end?", doc.path)] },
  ];
  const went = [],
    lost = docs.activity.log.entries[1];
  docs.turn = (_by, key) => went.push(key);
  docs.activity.ask = (id) => went.push(id);
  await p.click("front-decided-0");
  assert.deepEqual([went, docs.arriving?.line > 1], [[doc.key], true], "at its line");
  docs.arriving = null;
  await p.click("front-decided-1");
  assert.deepEqual(went, [doc.key, "decided/lost"]);
  docs.activity.docAt(lost).go(p.cx);
  assert.deepEqual(went.at(-1), doc.key, "from that entry in Activity itself the doc opens, at its top");
  docs.docs = docs.docs.filter((one) => one !== doc);
  assert.equal(docs.toDecided({ path: doc.path, id: "45" }), null);
});

test("what was decided while you were away is near the top when you're back, from the evening before too, and low down otherwise", async () => {
  const hour = 3_600_000,
    now = Date.now(),
    rowsWith = async (front) => {
      const p = await openFront(
        { ...FRONT, ...front },
        front.away ? `${paper}\n## While you were away\n\n- The menu is new.\n` : undefined,
      );
      host.state.shared["tc.side.made"] = {
        all: {
          1: {
            key: "1",
            id: "1",
            title: "Which view?",
            says: "A: the sea",
            board: "b1",
            path: null,
            at: now - 30 * hour,
          },
        },
        yours: 0,
        day: 0,
      };
      return p.rows();
    };
  const away = { from: now - 31 * hour, to: now - 60_000 },
    back = await rowsWith({ away, wrote: { "While you were away": now } });
  assert.ok(back.indexOf("made") > 0 && back.indexOf("made") < back.indexOf("cards"), back.join());
  assert.ok(!(await rowsWith({})).includes("made"), "a day ago, and you were here");
});

const EMPTY = { stories: [], went: [], working: [], under_way: 0, waits: 0 };
test("Today shows who is at work now and what waits for you, and leaves stale ones out", async () => {
  const { stepsOf } = await loadMod("../shared/steps.js");
  const p = await openFront(
      {
        ...EMPTY,
        working: [
          { number: 7, by: "shop", title: "Orders say when they left", link: "../nav/plan.md" },
          { number: 17, by: "paused", title: "A paused project" },
        ],
        plan: {
          goal: "Make checkout work.",
          items: [
            { number: 7, says: "Send the last parcel.", stands: "working" },
            { number: 8, says: "Pack the orders.", stands: "next" },
            { number: 9, says: "Choose a date.", stands: "needs-you", questions: ["72"], links: [] },
          ],
        },
      },
      "# Today\n",
    ),
    work = {
      at: Date.now(),
      agents: [
        {
          name: "shop",
          state: "working",
          task: "Duplicate words",
          steps: stepsOf({ now: "review", done: ["plan", "build"] }),
        },
        { name: "tax", state: "working", task: "Round the totals" },
        { name: "menu", state: "idle", task: "Nobody is on this" },
      ],
    },
    items = ["Ship on Friday?", "Which side?", "Which color?", "Which font?"].map((title, i) => ({
      kind: i ? "agent" : "question",
      id: `question ${i}`,
      title,
      from: "nav",
      ...(!i && { pick: "Yes", why: "The mail is ready." }),
    })),
    needs = { at: Date.now(), open: 4, older: 0, items };
  host.state.shared["tc.home.work"] = work;
  host.state.shared["tc.home.needs"] = needs;
  assert.deepEqual(p.rows(), ["head", "needs", "hours", "lists"]);
  const words = p.words();
  assert.match(words, /Nothing yet today/);
  assert.equal(text(find(p.draw(), "front-hours")).match(/now/g).length, 1, "two that share a time say it once");
  assert.match(words, /Ship on Friday\?.*Recommended: Yes\. The mail is ready.*Answer.*1 more on Home/);
  assert.match(words, /The day.*now.*Orders say when they left.*Review.*Round the totals.*Up next.*Pack the orders/);
  // Where each one is stands at its row, and what comes after it over the chart. Both are live, while the rows hold still.
  p.front.touch();
  p.front.pointed.to("plan:shop", p.cx, "front-hours");
  assert.match(p.words(), /Next: Send the last parcel\./);
  work.agents[0].steps = stepsOf({ now: "shipped", done: ["plan", "build", "review"] });
  assert.match(p.words(), /Orders say when they left.*To ship/);
  assert.doesNotMatch(words, /Duplicate|paused|Nobody is on|Choose a date|Which font/);
  await p.click("front-answer-0");
  const { told } = await loadMod("../shared/tell.js");
  assert.equal(told("tc.home.answers").at(-1).id, "question 0");
  p.front.pointed.to("plan:shop", p.cx, "front-hours");
  await p.click("front-hours");
  assert.equal(p.docs.active, "~/docs/nav/plan.md");
  p.docs.show(TODAY, p.cx);
  work.at = needs.at = 0;
  p.front.touched = 0; // Nobody reads it, so the rows needn't hold still.
  assert.doesNotMatch(p.words(), /Round the totals|Ship on Friday|Which side/);
});

test("an open Today refreshes only for visible changes to work or questions, and when its Now line moves on", async () => {
  const real = Date.now,
    start = Math.floor(real() / 1_800_000) * 1_800_000;
  Date.now = () => start;
  try {
    const p = await openFront(EMPTY, "# Today\n"),
      work = (host.state.shared["tc.home.work"] = { at: start, agents: [], loose: [] }),
      needs = (host.state.shared["tc.home.needs"] = {
        at: start,
        open: 1,
        older: 0,
        items: [{ id: "q", kind: "question", title: "Send?" }],
      });
    p.draw();
    let draws = 0;
    p.cx.notify = () => draws++;
    const change = (expected) => {
      draws = 0;
      p.docs.keepFront(p.cx);
      assert.equal(draws, Number(expected));
      if (draws) p.draw();
    };
    change(false);
    work.agents.push({ name: "nav", task: "Find orders", state: "working" });
    change(true);
    work.agents[0].time = 200;
    change(false);
    work.agents[0].task = "Find invoices";
    change(true);
    work.agents[0].state = "idle";
    change(true);
    needs.items[0].title = "Ship?";
    change(true);
    Date.now = () => start + 1_800_000;
    work.at = needs.at = Date.now();
    change(true);
    change(false);
  } finally {
    Date.now = real;
  }
});

test("Tomorrow comes at night, without the writer's labels", async () => {
  const body = `${today()}\n## What I'd do tomorrow\n\nGoal: Send every order.\n\n1. Request 7: Check totals.\n2. Request 8: Pack orders.`,
    p = await openFront(FRONT, body);
  assert.doesNotMatch(p.words(), /Tomorrow/);
  p.front.at = "night";
  assert.match(p.words(), /Tomorrow.*Check totals.*Pack orders/);
  assert.doesNotMatch(p.words(), /Request [78]:/);
});

test("nothing that went live is past the line of now, also in the half hour that has only begun", async () => {
  const real = Date.now,
    now = new Date(2026, 11, 22, 13, 4).getTime();
  Date.now = () => now;
  try {
    const went = (minute) => ({
        lanes: [{ name: "Orders", its: [[minute, "It went live", "a"]] }],
        here: [],
        wrong: [],
        ahead: [{ at: 13 * 60 + 6, says: "The parcels are picked up", id: "soon" }],
      }),
      lineOf = async (minute) => {
        const p = await openFront({
          ...FRONT,
          better: [],
          hours: { ...went(minute), began: new Date(now).setHours(0, 0, 0, 0) },
        });
        p.front.at = null;
        seen(p);
        const chart = find(p.draw(), "front-hours"),
          [line] = findAll(chart, (n) => style(n, "w") === 1 && style(n, "left") !== undefined);
        const [tick] = findAll(chart, (n) => style(n, "w") === 2 && style(n, "left") !== undefined);
        return { at: style(line, "left"), wide: style(chart, "w"), tick: style(tick, "left") };
      },
      quiet = await lineOf(600),
      fresh = await lineOf(13 * 60 + 2);
    assert.ok(fresh.at > quiet.at, `it's after that square: ${fresh.at}, and ${quiet.at} with none`);
    assert.ok(fresh.at - quiet.at < fresh.wide / 40, "by less than the half hour");
    assert.ok(fresh.tick > fresh.at, `what's to come stays after it, at ${fresh.tick}`);
  } finally {
    Date.now = real;
  }
});

test("two numbers of the same half hour stand to both sides of its square", async () => {
  const its = [
      [500, "An order says when it left", "a"],
      [505, "The menu stays put", "b"],
    ],
    leftsOf = async (ids) => {
      const better = its
          .filter(([, , id]) => ids.includes(id))
          .map(([, title, id]) => ({ title, id, picture: shot(id) })),
        p = await openFront({ ...FRONT, better, hours: { lanes: [{ name: "Orders", its }], here: [], wrong: [] } });
      seen(p);
      const chart = find(p.draw(), "front-hours");
      return better.map((_, i) =>
        style(
          findAll(
            chart,
            (n) => style(n, "left") !== undefined && style(n, "top") === 0 && text(n) === String(i + 1),
          )[0],
          "left",
        ),
      );
    },
    [alone] = await leftsOf(["a"]),
    [one, two] = await leftsOf(["a", "b"]);
  assert.ok(one < alone && two > alone && Math.abs(one + two - 2 * alone) <= 1, `${one} and ${two}, around ${alone}`);
});

test("the chart goes on past now with HQ's schedule: what runs, what's next, a set time, and what has none", async () => {
  const real = Date.now,
    now = new Date(2026, 11, 22, 13, 5).getTime(),
    midnight = new Date(now).setHours(0, 0, 0, 0),
    line = (id, more) => ({ id, says: `Do ${id}`, part: "today", ...more }),
    work = {
      lines: [
        line("shop", { started: now - 1_200_000 }),
        line("place", { waits: { on: "you" }, under: "Waits on you: pick one", why: "Two people asked" }),
        line("menu"),
        line("tax", { part: "tonight", waits: { on: "job", job: "menu" }, under: "After “Do menu”" }),
        line("rent", { part: "tonight" }),
      ],
      afterwards: [
        ...Array.from({ length: 5 }, (_, i) => ({ id: `some-${i}`, says: `Some day ${i}` })),
        { id: "lease", says: "The lease ends", at: new Date(2027, 0, 23, 11).getTime() },
        { id: "gone", says: "It had its day", at: now - 60_000 },
        { id: "chart", says: "It's on the chart", at: now + 60_000 },
        { id: "fonts", says: "Pick your fonts", yours: true, under: "Waits on you" },
      ],
      took: { all: Array(20).fill(60), kinds: {}, sizes: { any: 60 } },
    },
    ahead = [
      { at: 17 * 60, says: "The carrier's prices change", id: "carrier" },
      { at: 12 * 60, says: "It was earlier", id: "past" },
    ],
    hours = {
      began: midnight,
      lanes: [{ name: "Shop", its: [[600, "It went live", "a"]] }],
      here: [],
      wrong: [],
      ahead,
    };
  Date.now = () => now;
  try {
    const p = await openFront({ ...FRONT, hours, planned: work }),
      hq = { address: "t1", state: "live", labels: { "tc.agent": "hq" }, program: { agent: "claude" } };
    p.front.at = null;
    host.state.terminals = [hq];
    host.state.shared["tc.home.work"] = {
      at: now,
      agents: [{ name: "shop", state: "working", task: "Orders", born: now - 1_200_000 }],
    };
    const words = p.words();
    assert.match(
      words,
      /5pm: The carrier.s prices change.*waits.*Do place.*Waits on you: pick one.*now.*Do shop.*next.*Do menu.*tonight.*Do tax.*After “Do menu”.*Do rent.*later.*Pick your fonts.*Waits on you.*The lease ends.*Saturday, January 23, 11am.*Some day 0.*Each one to come usually takes under an hour\..*Show 4 more/,
    );
    assert.doesNotMatch(words, /It was earlier|Up next|HQ is off|It had its day|It.s on the chart|Some day 1/);
    const ends = findAll(
      find(p.draw(), "front-hours"),
      (n) => style(n, "h") === 1 && style(n, "bottom") === 0 && style(n, "right") === 0,
    ).map((n) => style(n, "left") === 0);
    assert.deepEqual(
      ends,
      [true, true, true, false, false, false],
      "a line goes under the name of a part only where the part ends",
    );
    assert.doesNotMatch(
      words,
      /around|this evening|usually under/,
      "no hour nobody knows, and what all of them take is said once",
    );
    // A row opens what it's about, and the line over the chart says more of the one the pointer is on.
    p.front.pointed.to("plan:tax", p.cx, "front-hours");
    assert.match(p.words(), /Do tax\s*After “Do menu”\./);
    await p.click("front-hours");
    assert.equal(p.docs.active, TODAY, "what hasn't begun has nothing to open");
    await p.click("front-later");
    assert.match(p.words(), /Some day 0.*Some day 1.*Some day 4.*Show fewer/);
    await p.click("front-later");
    assert.doesNotMatch(p.words(), /Some day 1/);
    // While you read, what's planned stays put, and it's brought up to date once you've stopped.
    host.state.shared["tc.home.work"] = { at: now, agents: [] };
    p.front.touch();
    assert.match(p.words(), /now.*Do shop/);
    Date.now = () => now + 181_000;
    host.state.shared["tc.home.work"].at = Date.now();
    assert.doesNotMatch(p.words(), /Do shop/);
    p.front.pointed.leave("plan:tax", p.cx, "front-hours");
    // Nobody starts anything without HQ, and the order is still HQ's.
    host.state.terminals = [];
    assert.match(p.words(), /HQ is off, so nothing new starts/);
    assert.match(p.words(), /next.*Do menu/);
  } finally {
    Date.now = real;
  }
});

test("a night with more than there are rows for shows the next ones and says how many more there are, and loses none", async () => {
  const { planOn } = await loadMod("tc-docs/today-front.js"),
    now = new Date(2026, 11, 22, 17, 5).getTime(),
    midnight = new Date(now).setHours(0, 0, 0, 0),
    lines = Array.from({ length: 25 }, (_, i) => ({ id: `j${i}`, says: `Do ${i}`, part: "today" })),
    took = { all: Array(20).fill(60), kinds: {}, sizes: { any: 60 } },
    some = (n) => Array.from({ length: n }, (_, i) => ({ id: `l${i}`, says: `Later ${i}` })),
    of = (planned, way = []) => planOn({ planned }, "day", way, { midnight, now });
  for (const its of [took, null]) {
    const { rows, all, more, later } = of({ lines, afterwards: some(4), took: its });
    assert.deepEqual(
      rows.map(({ id }) => id),
      lines.slice(0, 7).map(({ id }) => id),
    );
    assert.deepEqual([more, later], [22, 4], "18 of tonight, and 4 for later that nothing else tells of");
    assert.deepEqual(all.slice(0, 7), rows, "a press only adds under what you've read");
    assert.equal(new Set(all.map(({ id }) => id)).size, 29);
  }
  for (const [n, shown] of [
    [3, 3],
    [4, 4],
    [5, 3],
  ])
    assert.equal(of({ lines: [], afterwards: some(n) }).rows.length, shown, "a press for one row would take its place");
  // Work that won't begin before tomorrow comes after what waits on you and what has a date.
  const late = of({
    lines: lines.slice(0, 6),
    afterwards: [
      ...some(1),
      { id: "fonts", says: "Fonts", yours: true },
      { id: "lease", says: "Lease", at: now + 9e8 },
    ],
    took: { ...took, all: Array(20).fill(60 * 24) },
  });
  assert.deepEqual(
    late.all.map(({ id }) => id),
    ["j0", "j1", "j2", "j3", "fonts", "lease", "j4", "j5", "l0"],
  );
  // One that began since the page was written is at work, and not among what's next as well.
  const begun = planOn(
    { planned: { lines: lines.slice(0, 2), took } },
    "day",
    [{ id: "j0", title: "Do 0", born: now }],
    { midnight, now, at: now - 60_000 },
  );
  assert.deepEqual(
    begun.rows.map(({ id, turn }) => [id, turn]),
    [
      ["j0", "now"],
      ["j1", "next"],
    ],
  );
  assert.equal(begun.more, 0);
});

test("what's planned is worked out again only when it has to be, and never while you read", async () => {
  const { planOn, TodayFront } = await loadMod("tc-docs/today-front.js"),
    real = Date.now,
    midnight = new Date(2026, 11, 22).getTime(),
    at = (hour, minute) => new Date(2026, 11, 22, hour, minute).getTime(),
    front = {
      hours: { began: midnight },
      planned: {
        lines: [{ id: "next", says: "Do next", part: "today" }],
        took: { all: Array(20).fill(60), kinds: {}, sizes: { any: 60 } },
      },
    },
    doc = { key: TODAY, hash: "a", title: "Today", at: at(12, 0), front },
    page = new TodayFront(),
    way = [{ id: "nav", title: "Fix the nav" }];
  let now = at(13, 5);
  Date.now = () => now;
  try {
    const held = page.of(doc, false),
      plan = (some, on = midnight) => page.planOf(held, some, on, { hasHq: true, apart: [], there: [] }),
      first = plan(way);
    assert.ok(first.rows.length);
    // It pauses while you read, and goes on.
    page.touch();
    assert.equal(plan([]), first);
    assert.equal(plan(way), first);
    now = at(13, 10);
    assert.equal(page.isOld(doc, false), false, "or the page is drawn each second until the half hour is over");
    // A new half hour waits for you as well.
    now = at(13, 29);
    page.touch();
    now = at(13, 31);
    assert.equal(plan(way), first);
    assert.equal(page.isOld(doc, false), false);
    now = at(13, 33);
    assert.equal(page.isOld(doc, false), true);
    assert.notEqual(plan(way), first);
    assert.equal(page.isOld(doc, false), false);
    // The morning after, until the day has a page of its own, nothing of the old one is ahead. Who's at work is still told, with no time.
    page.touch();
    const after = plan(way, midnight + 86_400_000);
    assert.deepEqual(
      after.rows.map(({ id, turn, size }) => [id, turn, size]),
      [["nav", "now", undefined]],
    );
    assert.equal(planOn(front, "day", [], { midnight: midnight + 86_400_000, now: at(32, 0) }), null);
  } finally {
    Date.now = real;
  }
});

test("what comes next for a work keeps its room beside a long title over the chart", async () => {
  const { chartSays } = await loadMod("tc-docs/day-chart.js"),
    says = "A title that would take the whole line over the chart by itself and then some more",
    drawn = (way) =>
      chartSays(theme(), {
        hours: { lanes: [], here: [], wrong: [], ahead: [] },
        over: "plan:nav",
        room: 440,
        plan: { rows: [{ id: "nav", who: "nav", says, more: "Began at 3pm." }] },
        way: new Map(way),
      }),
    wideOf = (el) =>
      findAll(el, (one) => text(one) === says)
        .map((one) => style(one, "max_w"))
        .find(Boolean);
  const its = drawn([["nav", { id: "nav", next: "Send the last parcel" }]]);
  assert.match(text(its), /Next: Send the last parcel\. Began at 3pm\./);
  assert.equal(wideOf(its), 220);
  assert.equal(wideOf(drawn([])), 440, "alone it may have all of it");
});

test("how long it takes stands at each row where that differs, and the pointer finds rows of any height", async () => {
  const { planOn } = await loadMod("tc-docs/today-front.js"),
    { dayChart } = await loadMod("tc-docs/day-chart.js"),
    now = new Date(2026, 11, 22, 17, 5).getTime(),
    took = { all: Array(20).fill(60), kinds: {}, sizes: { a: 60, b: 180 } },
    line = (id, more) => ({ id, says: `Do ${id}`, part: "today", kind: "a", ...more }),
    lines = [line("one"), line("two", { kind: "c" }), line("three", { kind: "b", under: "After the first" })],
    plan = planOn({ planned: { lines, took } }, "day", [{ id: "nav", title: "Nav" }], {
      midnight: new Date(now).setHours(0, 0, 0, 0),
      now,
    }),
    over = [],
    drawn = (room) =>
      dayChart(theme(), {
        hours: { lanes: [], here: [], wrong: [], ahead: [] },
        cards: [],
        now: 1025,
        room,
        over: null,
        plan,
        point: (row) => over.push(row),
      });
  assert.equal(plan.size, undefined);
  assert.match(
    text(drawn(1000)),
    /now.*Nav.*next.*Do one.*usually under an hour.*Do two.*then.*Do three.*After the first.*usually under 3 hours$/,
  );
  // Where there's no room beside the words, only a row with something to say under them is taller.
  const narrow = drawn(400),
    tall = style(narrow, "h");
  assert.equal(tall, 28 + 48 + 28 + 48);
  for (const y of [14, 30, 75, 90, 110, 151, 153])
    narrow.handlers.on_mouse_move({ bounds: { width: 400 }, local_position: { x: 200, y } }, {});
  assert.deepEqual(over, ["plan:nav", "plan:one", "plan:one", "plan:two", "plan:three", "plan:three", null]);
});

test("with more at work than the chart has rows for, one says how many and leads Home", async () => {
  const { planOn } = await loadMod("tc-docs/today-front.js"),
    now = new Date(2026, 11, 22, 17, 5).getTime(),
    way = (n) => Array.from({ length: n }, (_, i) => ({ id: `w${i}`, title: `Work ${i}`, born: now - i * 60_000 })),
    took = { all: Array(20).fill(60), kinds: {}, sizes: { any: 60 } },
    of = (n, planned = { lines: [], took }) =>
      planOn({ planned }, "day", way(n), { midnight: new Date(now).setHours(0, 0, 0, 0), now }).rows;
  assert.equal(of(8).length, 8);
  const rows = of(12),
    rest = rows.at(-1);
  assert.deepEqual([rows.length, rest.says, rest.turn], [8, "And 5 more", "now"]);
  assert.match(rest.more, /^“Work \d”, “Work \d”, “Work \d” and 2 more$/);
  // With no schedule, as without HQ, they have a row each and no time.
  assert.deepEqual(
    of(2, null).map(({ says, turn, size }) => [says, turn, size]),
    [
      ["Work 0", "now", undefined],
      ["Work 1", "now", undefined],
    ],
  );
  assert.equal(of(12, null).at(-1).turn, "now");
});

test("a follow-up keeps its own name while the worker it's called after runs", async () => {
  const { liveOn } = await loadMod("tc-docs/today-front.js"),
    agents = [{ name: "nav", state: "working", task: "Fix the nav", born: 5 }],
    titleOf = (line, at) =>
      liveOn({ front: { planned: { lines: [{ id: "nav", says: "Round two", ...line }] } }, at }, { agents }, [], 0)
        .way[0].title;
  assert.equal(titleOf({}, 9), "Fix the nav");
  assert.equal(titleOf({ started: 5 }, 9), "Round two");
  assert.equal(titleOf({}, 2), "Round two", "it began since the page was written");
});

test("what's still wrong is under the headline, also on a day with nothing live yet", async () => {
  const wrong = { id: "w", kind: "wrong", main: true, title: "Two orders were charged twice" },
    p = await openFront(
      { ...EMPTY, day: { groups: [{ name: "", lines: [wrong] }], counts: { wrong: 1 } } },
      "# Today\n",
    );
  assert.match(p.words(), /Still wrong: Two orders were charged twice/);
  assert.doesNotMatch(p.words(), /Your day starts here/);
});

test("Today says how fresh it is only when something's off, and gives a way to try again", async () => {
  const p = await openDay("workday"),
    page = p.docs.todayPage;
  assert.doesNotMatch(p.words(), /Up to date|Couldn/);
  page.told(null);
  assert.match(p.words(), /Couldn’t bring this up to date\. It’s from \d+:\d\d[ap]m\./);
  await p.click("front-again");
  assert.deepEqual(p.asked.at(-1), ["--pulls"]);
  assert.doesNotMatch(p.words(), /Couldn/);
  p.docs.doc(TODAY).front.day.late = ["git.shop.example"];
  assert.match(p.words(), /Couldn’t read git\.shop\.example, so pull requests there may be behind\./);
});

test("the first line of what happened while you were away leads to its doc, and isn't told again", async () => {
  const p = await openFront(
    { ...FRONT, waits: 21 },
    `${paper}\n## While you were away\n\n- [The refunds go out](../nav/plan.md#refunds)\n- The menu is new.\n`,
  );
  assert.equal(p.words().split("The refunds go out").length, 2);
  await p.click("front-headline");
  assert.equal(p.docs.active, "~/docs/nav/plan.md");
});

// A recap of any days as `activity recap --page` writes it, open in Docs.
const line = (id, more) => ({ id, title: `Work ${id}`, ...more }),
  picked = (n) =>
    Array.from({ length: n }, (_, i) => line(`d${i}`, { kind: "decided", asked: `Which ${i}?`, title: `That ${i}` })),
  stands = (n) => Array.from({ length: n }, (_, i) => line(`o${i}`, { kind: "asked", note: "Being worked on" }));
const RANGED = {
  stories: [],
  went: [],
  says: { title: "Carts stay for a month", rest: "9 things went live." },
  better: [{ id: "a", title: "An order says when it left", says: "", picture: shot("order") }],
  day: { groups: [], counts: {} },
  range: {
    from: "2026-12-01",
    to: "2026-12-07",
    name: "December 1 to 7",
    copy: "December 1 to 7\n\nCarts stay for a month.",
    first: "shop",
    of: 2,
    many: 9,
    projects: [
      {
        name: "Shop",
        decided: picked(5),
        open: stands(2),
        counts: { decided: 5, open: 2 },
        places: { decided: "decided", open: "still-open" },
      },
      {
        name: "Web",
        decided: [],
        open: [line("pr", { kind: "pull", note: "In review", web: "https://example.com/pull/1" })],
        counts: { decided: 0, open: 1 },
        places: { open: "still-open-1" },
      },
    ],
  },
};
async function ranged(front = RANGED) {
  const p = await open(),
    { parseDoc } = await loadMod("tc-docs/docs.js"),
    its = "~/.local/state/today/2026-12-01--2026-12-07.md",
    body =
      "# December 1 to 7\n\nVerdict: 9 things went live.\n\n## Shop\n\n### Went live\n\n- An order says when it left\n";
  p.docs.visitors.set(its, {
    ...p.docs.doc(TODAY),
    ...parseDoc("2026-12-01--2026-12-07.md", withFront(body, front)),
    key: its,
    path: `${HOME}/.local/state/today/2026-12-01--2026-12-07.md`,
    visits: true,
  });
  p.docs.show(its, p.cx);
  return { ...p, its };
}
test("a recap of any days has what was decided and what's open of each project, in Today's look, and its name picks others", async () => {
  const p = await ranged(),
    words = text(p.draw());
  for (const one of [
    "Carts stay for a month",
    "An order says when it left",
    "8 more went live",
    "Shop",
    "Web",
    "Which 2?",
    "That 2",
  ])
    assert.ok(words.includes(one), one);
  assert.ok(!words.includes("Which 3?"), "three of each list with several projects");
  assert.match(words, /2 more/);
  assert.equal(words.split("You decided").length, 2, "a project with nothing decided has no such heading");
  assert.ok(find(p.draw(), "recap-dates-date-button"));
  assert.equal(find(p.draw(), "today-date"), null, "no step to another day");
  // A press on how many more there are is at the whole list, in its text.
  await p.click("range-all-decided-0");
  assert.equal(p.docs.arriving.section, "#decided");
  assert.equal(p.docs.frontOn(p.docs.doc(p.its)), false);
});
test("a long title is whole on a recap's card and among its small things", async () => {
  const long =
      "A parcel that leaves late says so by itself on the order, in an email, on the card in the shop's window and on the last receipt the till printed",
    [card] = RANGED.better,
    small = ["b", "c", "d", "e"].map((id) => ({ id, title: `Plant ${id} has a page`, picture: shot(id) })),
    words = async (better) => text((await ranged({ ...RANGED, better })).draw());
  assert.ok((await words([{ ...card, title: long }, ...small.slice(0, 2)])).includes("the till printed"), "a card");
  assert.ok((await words([card, ...small, { id: "f", title: long }])).includes("the till printed"), "a small thing");
});
test("on a recap the way back to the top is there once you're down, beside the rows where there's room", async () => {
  const p = await ranged(),
    top = () => find(p.draw(), "to-top"),
    placed = () =>
      p.docs.floats(theme(), p.docs.doc(p.its), null, p.docs.across(p.docs.doc(p.its)), { left: 1200, column: 120 });
  assert.equal(top(), null, "nothing to go back to");
  p.docs.isDown = () => true;
  assert.ok(top());
  assert.match(JSON.stringify(placed()[0]), /1200/);
});
test("on a recap the way back to the top has a margin of its own, so it's never over the words", async () => {
  const p = await ranged(),
    { docs } = p,
    bar = () => find(p.draw(), `float-${p.its}`),
    words = () => {
      const row = findAll(p.draw(), (el) => el.elementId === "front-row-head").length > 0,
        { left, column } = docs.across(docs.doc(p.its)),
        place = columnOf(docs.width, TO_TOP);
      return row ? place.left + place.room : left + column;
    };
  docs.isDown = () => true;
  for (const isText of [false, true]) {
    if (isText) docs.todayFront.linkTo(docs.doc(p.its));
    for (const width of [300, 400, 560, 700, 923, 1064, 1100, 1200, 1500, 2400]) {
      docs.width = width;
      assert.equal(docs.frontOn(docs.doc(p.its)), !isText);
      const end = words(),
        at = bar(),
        middle = style(at, "left") + style(at, "w") / 2;
      // The bar is 38 wide, what lights up under the words reaches 8 past them, and the scroll bar has the last 8.
      assert.ok(middle - 19 >= end + 4 && middle + 19 <= width - 8, `${isText ? "its text" : "its page"} at ${width}`);
    }
    docs.width = 200;
    assert.equal(bar(), null, "a sliver has no room for it");
  }
});
test("Tab stops at all you can press on a recap, Enter does it, and the page comes along", async () => {
  const wrong = { many: 1, place: "still-open", lines: [line("pay", { kind: "wrong", title: "Paying fails" })] },
    p = await ranged({ ...RANGED, range: { ...RANGED.range, asked: 2, wrong } }),
    { docs } = p,
    front = docs.todayFront,
    stops = (page) =>
      findAll(page, (el) => /-stop$/.test(el.elementId ?? "")).map((el) => el.elementId.slice(0, -"-stop".length));
  const page = p.draw(),
    all = [...new Set(stops(page))];
  assert.deepEqual(all.slice(0, 7), [
    "range-copy",
    "range-asked",
    "front-card-0",
    "range-live",
    "range-wrong-0",
    "range-all-decided-0",
    "range-decided-0-0",
  ]);
  const pressed = findAll(page, (el) => el.handlers?.on_click && /^(range|front)-/.test(el.elementId ?? ""));
  for (const { elementId } of pressed) assert.ok(all.includes(elementId), `${elementId} has one`);
  const known = [...front.stopsIn.values()].flat();
  assert.deepEqual(known.toSorted(), all.toSorted(), "the page knows where each is");
  const gone = [];
  docs.glide.to = async (_scroll, place) => gone.push(place().tops[0]);
  p.cx.spawn = (does) => does(p.cx);
  const key = (id, on, name) => find(page, `${id}-stop`).handlers[on]({ key: name }, p.cx);
  docs.height = 400;
  p.draw();
  key("range-copy", "on_key_up", "tab");
  assert.deepEqual(gone, [], "it's in view");
  key("range-open-1-0", "on_key_up", "tab");
  const i = front.order.findIndex(({ id }) => id === "range-1-open"),
    at = front.tops()[i];
  assert.ok(gone[0] - docs.top() <= at && gone[0] - docs.top() + 400 >= at + 44, "all of it is in view then");
  key("range-all-decided-0", "on_key_down", "enter");
  assert.equal(docs.arriving.section, "#decided");
  // A day has none.
  const day = await openFront();
  assert.deepEqual(stops(day.draw()), []);
});
test("Tab to a card of the second row brings all of it into view, with small things in the last place", async () => {
  const small = ["b", "c", "d", "e", "f", "g", "h", "i"].map((id, n) => ({
      id,
      title: `Plant ${id} has a page`,
      ...(n < 4 && { picture: shot(id) }),
    })),
    { docs, p } = await ranged({ ...RANGED, better: [...RANGED.better, ...small] }).then((p) => ({ docs: p.docs, p })),
    front = docs.todayFront,
    gone = [];
  p.draw();
  docs.glide.to = async (_scroll, place) => gone.push(place().tops[0]);
  p.cx.spawn = (does) => does(p.cx);
  docs.height = 600;
  const page = p.draw(),
    at = front.order.findIndex(({ id }) => id === "cards"),
    tall = 700;
  assert.ok(find(page, "front-small-3-stop"), "five cards and four small things");
  front.tall.set("cards", tall);
  find(page, "front-card-4-stop").handlers.on_key_up({ key: "tab" }, p.cx);
  assert.ok(gone.length, "it went there");
  assert.ok(gone[0] - docs.top() + 600 >= front.tops()[at] + tall, "down to the end of its words");
});
test("a recap made anew while you're on it is drawn at once", async () => {
  const p = await ranged(),
    was = p.docs.doc(p.its);
  p.draw();
  p.docs.visitors.set(p.its, {
    ...was,
    hash: "anew",
    front: { ...was.front, says: { title: "Gift cards are here", rest: "" } },
  });
  p.docs.show(p.its, p.cx);
  assert.match(text(p.draw()), /Gift cards are here/);
});
test("a row keeps its room above and below, also where a press opens something", async () => {
  const p = await ranged(),
    page = p.draw();
  assert.equal(style(find(page, "range-open-0-0"), "py"), 9);
});
test("one project goes without its name, with six of each list", async () => {
  const [shop] = RANGED.range.projects,
    p = await ranged({ ...RANGED, range: { ...RANGED.range, of: 1, first: "went-live", projects: [shop] } }),
    words = text(p.draw());
  assert.ok(words.includes("Which 4?") && !words.includes("more on") && !find(p.draw(), "range-all-decided-0"));
  await p.click("range-live");
  assert.equal(p.docs.arriving.section.slice(1), "went-live");
});
// The parts of a recap from its top, by their names.
const partsIn = (p) => {
  const all = findAll(p.draw(), (el) => /^front-row-/.test(el.elementId ?? ""));
  return [...new Set(all.map((el) => el.elementId.slice("front-row-".length)))];
};
test("how many requests are open stands under the headline, and a press is at them", async () => {
  const asked = { ...RANGED, range: { ...RANGED.range, asked: 2 } },
    p = await ranged(asked),
    gone = [];
  assert.match(text(p.draw()), /9\s*things\s*went\s*live\.\s*2 requests are still open/);
  p.docs.glide.to = async (_scroll, place) => gone.push(place().tops[0]);
  p.cx.spawn = (does) => does(p.cx);
  await p.click("range-asked");
  const front = p.docs.todayFront,
    i = front.order.findIndex(({ id }) => id === "range-0-open");
  assert.ok(i > 0, "what's open of a project is a part of its own");
  assert.deepEqual(gone, [p.docs.top() + front.tops()[i] - 24], "with some of what's over it in view");
  // Where the first project has only a pull request open, it's at the next.
  const [shop, web] = RANGED.range.projects,
    next = await ranged({ ...asked, range: { ...asked.range, projects: [web, shop] } });
  next.docs.glide.to = async (_scroll, place) => gone.push(place().tops[0]);
  next.cx.spawn = (does) => does(next.cx);
  await next.click("range-asked");
  assert.equal(
    gone[1],
    next.docs.top() +
      next.docs.todayFront.tops()[next.docs.todayFront.order.findIndex(({ id }) => id === "range-1-open")] -
      24,
  );
  const one = await ranged({
    ...asked,
    says: { title: "Nothing went live", rest: "" },
    range: { ...asked.range, asked: 1 },
  });
  assert.match(text(one.draw()), /Nothing went live.*One request is still open/);
  assert.ok(!find((await ranged()).draw(), "range-asked"), "none open, no such words");
});
test("what's still wrong comes right after the cards, with its project where there are several", async () => {
  const wrong = {
      many: 8,
      place: "still-open",
      lines: [line("pay", { kind: "wrong", title: "Paying fails", says: "Nobody can pay.", project: "Shop" })],
    },
    p = await ranged({ ...RANGED, range: { ...RANGED.range, wrong } }),
    words = text(p.draw());
  assert.deepEqual(partsIn(p).slice(0, 5), ["head", "cards", "range-more", "range-wrong", "range-0-decided"]);
  assert.match(words, /Still wrong.*Paying fails.*Shop.*Nobody can pay/);
  assert.equal(words.split("Still wrong").length, 2, "said once");
  await p.click("range-all-wrong");
  assert.equal(p.docs.arriving.section.slice(1), "still-open");
  const none = await ranged();
  assert.ok(!partsIn(none).includes("range-wrong"));
});
test("Copy as text has the words of the command, and nothing to copy has no button", async () => {
  const p = await ranged(),
    copied = [];
  p.cx.write_to_clipboard = (words) => copied.push(words);
  let over;
  p.cx.sleep = () => new Promise((done) => (over = done)); // So it still says it did.
  await p.click("range-copy");
  assert.deepEqual(copied, [RANGED.range.copy]);
  assert.match(text(p.draw()), /Copied/);
  over();
  await settle();
  assert.match(text(p.draw()), /Copy as text/);
  const none = await ranged({
    ...RANGED,
    better: [],
    range: { ...RANGED.range, of: 0, many: 0, projects: [], first: "" },
  });
  assert.equal(find(none.draw(), "range-copy"), null);
  assert.ok(!text(none.draw()).includes("more went live"));
});

test("the invented days show a new computer, the first hour, each hour of a day and an earlier one at rest", async () => {
  for (const [scene, expects] of Object.entries({
    new: /Example/,
    one: /One thing went live.*The footer says this year/,
    full: /Every invoice exports/,
    past: /The footer says this year/,
    tuesday: /While you slept, one thing went live.*Up next/,
    return: /Nothing yet today.*You left off on.*Up next/,
    midday: /Nobody has to ask.*The day.*You decided/,
    evening: /Nobody has to ask.*The day.*Tomorrow/,
  })) {
    const p = await openDay(scene);
    p.front.at = SCENES[`today-${scene}`][1].split("today=")[1];
    assert.match(p.words(), expects, `${scene}: ${p.words().slice(0, 600)}`);
    if (scene === "past") assert.ok(pageDay(p.body, Date.now()) < theDay(Date.now()));
  }
});

test("a quiet day is a line and the day before, with no empty part, and a page with nothing kept is a doc", async () => {
  const p = await openFront({ ...EMPTY, before: FRONT.before }, today());
  assert.deepEqual(p.rows(), ["head"]);
  const { request } = await loadMod("../shared/pages.js");
  // Also with somebody at work already.
  host.state.shared["tc.home.work"] = {
    at: Date.now(),
    agents: [{ name: "nav", state: "working", task: "Fix the nav" }],
  };
  assert.deepEqual(p.rows(), ["head", "hours"]);
  assert.match(p.words(), /now.*Fix the nav/);
  assert.doesNotMatch(p.words(), /12am|6pm|Now/, "no hours with nothing on them");
  assert.match(p.words(), /You left off|left off/i);
  await p.click("front-before");
  assert.equal(request().path, `${HOME}/.local/state/today/${FRONT.before.day}.md`);
  assert.match(p.words(), /Nothing yet today/);
  p.docs.doc(TODAY).front = null;
  assert.equal(find(p.draw(), "front-row-head"), null);
  assert.match(p.words(), /The menu is next/);
});

test("yesterday's page, before today's is written, has its hours with no Now", async () => {
  const midnight = new Date().setHours(0, 0, 0, 0),
    hours = {
      began: midnight,
      lanes: [{ name: "Shop", its: [[600, "It went live", "a"]] }],
      here: [],
      wrong: [],
      ahead: [{ at: 21 * 60, says: "The checks run", id: "checks" }],
    },
    planned = {
      lines: [{ id: "tax", says: "Do tax", part: "today" }],
      took: { all: Array(20).fill(60), kinds: {}, sizes: { any: 60 } },
    },
    p = await openFront({ ...FRONT, waits: 41, hours, planned });
  p.front.at = null;
  const real = Date.now;
  try {
    Date.now = () => midnight + 12 * 3_600_000;
    assert.match(p.words(), /The day.*Now.*The checks run.*Do tax/);
    Date.now = () => midnight + 33 * 3_600_000;
    assert.doesNotMatch(p.words(), /Now|Do tax|The checks run/);
  } finally {
    Date.now = real;
  }
});
