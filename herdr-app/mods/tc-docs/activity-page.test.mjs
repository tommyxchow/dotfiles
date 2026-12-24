import { test } from "node:test";
import assert from "node:assert/strict";
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { hush } from "../../shared/quiet.js";
import { host, loadMod, find, findAll, kids, nested, seen, text, style, theme } from "../../test/fake-host.mjs";
import { dress } from "../../shared/look.js";
import { tempFolder } from "../../test/temp-folder.mjs";

// Waits for what a click or a tick started, and for all that starts in turn. What the page starts as it
// opens is left out, since it watches for as long as the page is open.
const started = new Set(),
  turn = () => new Promise((resolve) => setImmediate(resolve));
async function settle() {
  do {
    await Promise.all([...started].map((work) => work.finally(() => started.delete(work))));
    await turn();
  } while (started.size);
}
const two = (n) => String(n).padStart(2, "0");
// Noon some days back, so an entry is on the day its test means at any hour.
const noon = (days, minutes = 0) => {
  const d = new Date();
  d.setHours(12, minutes, 0, 0);
  d.setDate(d.getDate() - days);
  return d;
};
function write(home, entries) {
  const dir = join(home, ".local/state/activity");
  mkdirSync(join(dir, "reports"), { recursive: true });
  for (const { days = 1, minutes = 0, ...entry } of entries) {
    const at = noon(days, minutes);
    appendFileSync(
      join(dir, `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}.jsonl`),
      `${JSON.stringify({ at: at.toISOString(), kind: "shipped", title: `Work ${entry.id}`, ...entry })}\n`,
    );
  }
  return dir;
}
const SOME = [
  { id: "a", days: 2, by: "nav" },
  { id: "b", kind: "decided", minutes: 1 },
  { id: "c", minutes: 2, more: "First.\nSecond.", report: "2026-12-19-c.md", repo: "app" },
];

async function open(entries = SOME, { width = 1400, height = 1000, ...state } = {}) {
  const home = tempFolder("docs-activity-"),
    dir = write(home, entries);
  writeFileSync(join(dir, "reports/2026-12-19-c.md"), "All of it, with **bold** words.\n\n## Checked\n\nYes.\n");
  host.reset({
    home,
    appHome: home,
    window: { platform: "macos", visible: true },
    exec: async () => ({ code: 0, stdout: "", stderr: "" }),
    readTextFile: async (path) => {
      try {
        return readFileSync(path, "utf8");
      } catch {
        return null;
      }
    },
    ...state,
  });
  hush(0); // The test before may have ended while a page's button was still sliding.
  const { default: Docs } = await loadMod("tc-docs/main.js");
  const page = async () => {
    const went = [],
      after = [],
      soon = [],
      ticks = [],
      cx = {
        new: (View, props) => nested(View, props, cx),
        notify() {},
        theme: () => ({ typography: { mono: "Nordwand Mono", mono_md: { size: 13 } } }),
        open_url: (url) => went.push(["open", url]),
        write_to_clipboard: (words) => went.push(["copy", words]),
        stop_propagation() {},
        sleep: (ms) => (ms > 100 ? new Promise(() => {}) : Promise.resolve()),
        focus_handle: () => ({ focus() {} }),
        timer: {
          every: (_ms, fn) => ticks.push(fn),
          after: (ms, fn) => {
            if (ms) after.push(fn);
            else soon.push(fn);
          },
        },
      };
    cx.spawn = (fn) => {
      fn(cx);
    };
    started.clear();
    const docs = new Docs(),
      draw = () => docs.render(cx),
      at = (id) => find(draw(), id);
    const ended = () => {
      for (const fn of soon.splice(0)) fn(cx);
    }; // A draw or a press is over.
    docs.init(null, cx);
    docs.me = "p";
    docs.activity.pieces.ahead = Infinity;
    while (!docs.activity.log.ready || !docs.docs) await turn();
    cx.spawn = (fn) => {
      started.add(Promise.resolve(fn(cx)));
    };
    Object.assign(docs, { width, height });
    const read = async () => {
      while (docs.activity.gists.asked.size) await turn();
    }; // An open entry waits for its report.
    return {
      docs,
      cx,
      draw,
      at,
      went,
      after,
      read,
      tick: async () => {
        for (const tick of ticks) tick(cx);
        await settle();
      },
      click: async (id) => {
        at(id).handlers.on_click({}, cx);
        ended();
        await settle();
        await read();
      },
      ended,
    };
  };
  return { ...(await page()), again: page, home };
}
// The report's words, which are drawn as Markdown.
const report = (page) =>
  findAll(page.at("entry-c-box"), (n) => n.arg?.text && !n.arg.id.endsWith("-words")).map((n) => n.arg.text);
// What the page lists, from the top: days and titles.
const lines = (page) =>
  findAll(page.at("activity-list"), (n) => /^line-/.test(n.elementId ?? ""))
    .slice(1, -1)
    .map((line) => text(line).trim());

test("Activity has each day's entries under its date, the newest first", async () => {
  const page = await open(),
    day = (days) =>
      (days === 1 ? "Yesterday" : "") +
      noon(days)
        .toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })
        .replace(", ", days === 1 ? ", " : "");
  page.docs.showPage("activity", page.cx);
  assert.deepEqual(lines(page), [day(1), "Work cin app12:02pm", "Work b12:01pm", day(2), "Work anav12:00pm"]);
  assert.equal(
    text(kids(page.at("activity-list"))[1]),
    "ActivityAll3Shipped2Decided1",
    "a kind with nothing in it has no chip",
  );
  await page.click("activity-kind-decided");
  assert.deepEqual(lines(page), [day(1), "Work b12:01pm"]);
  await page.click("activity-kind-decided");
  assert.equal(lines(page).length, 5, "a second click takes the filter off");
  page.docs.showPage("docs", page.cx);
  assert.equal(page.at("activity-list"), null);
  page.docs.runCommand("press=back", page.cx);
  assert.ok(page.at("activity-list"), "Back goes to it as to any page");
});

test("an entry opens in place with its story and its whole report, and closes again", async () => {
  const page = await open();
  page.docs.showPage("activity", page.cx);
  await page.click("entry-c");
  const box = () => seen(page.at("entry-c-box"));
  assert.equal(box(), "Work cin app12:02pmAll of it, with bold wordsReport", "in the few words that say what it means");
  await page.click("entry-c-report");
  assert.equal(
    box(),
    "Work cin app12:02pmHide reportAll of it, with **bold** words.CheckedYes.",
    "which takes the story's place",
  );
  assert.deepEqual(report(page), ["All of it, with **bold** words.", "Yes."]);
  assert.equal(style(page.at("entry-c-box"), "bg"), dress(theme()).hover);
  await page.click("entry-b");
  assert.equal(box(), "Work cin app12:02pm", "one at a time");
  await page.click("entry-b");
  assert.equal(page.at("entry-b-box") && text(page.at("entry-b-box")), "Work b12:01pm");
});

test("a link in a report opens only a web address or a doc, and does what a doc's link does with any other file", async () => {
  const page = await open(),
    { activity } = page.docs;
  page.docs.showPage("activity", page.cx);
  await page.click("entry-c");
  await page.click("entry-c-report");
  const own = page.home.replaceAll("\\", "/"),
    doc = `${own}/docs/a/plan.md`,
    said = [],
    follow = async (link) => {
      page.docs.said.now = null;
      page.went.length = 0;
      findAll(page.at("entry-c-box"), (n) => n.handlers?.on_link_click)[0].handlers.on_link_click(link, page.cx);
      await settle();
      said.push([
        link.replace(own, "~"),
        page.went.map(([, what]) => what.replace(own, "~")).join(),
        page.docs.said.now?.words ?? null,
      ]);
    };
  writeFileSync(join(page.home, "rows.csv"), "a,b\n");
  for (const link of [
    "https://a.test/x",
    doc,
    "~/docs/a/plan.md",
    "~/docs/a/plan.md#two",
    "#checked",
    "javascript:alert(1)",
    "//host/share/x",
    "src/nav.js",
    `${own}/rows.csv`,
    `${own}/gone.csv`,
  ])
    await follow(link);
  assert.deepEqual(said, [
    ["https://a.test/x", "https://a.test/x", null],
    ["~/docs/a/plan.md", "", null],
    ["~/docs/a/plan.md", "", null],
    ["~/docs/a/plan.md#two", "", null],
    ["#checked", "", null],
    ["javascript:alert(1)", "javascript:alert(1)", "Copied the address"],
    ["//host/share/x", "//host/share/x", "Copied the path to x"],
    ["src/nav.js", "src/nav.js", "Copied the path to nav.js"], // Where that is, a report doesn't say.
    ["~/rows.csv", "~/rows.csv", "Copied the path to rows.csv"],
    ["~/gone.csv", "", "Couldn't find gone.csv"],
  ]);
  assert.deepEqual(host.ran, [
    [`tc-docs.read=${doc}`, undefined],
    [`tc-docs.read=${doc}`, undefined],
    [`tc-docs.read=${doc}#two`, undefined],
  ]);
});

test("the sidebar's ask opens the page at an entry, whatever was filtered, and its report", async () => {
  const page = await open(),
    ask = (activity) => {
      host.state.shared["tc.docs.open"] = { activity, pane: page.docs.me, at: Date.now() + (ask.n = (ask.n ?? 0) + 1) };
      return page.tick();
    };
  await ask({ id: null });
  assert.ok(page.at("activity-list"));
  page.docs.activity.heights.set("head", 200).set("foot", 3000);
  await page.click("activity-kind-decided");
  await ask({ id: "c", report: true });
  assert.equal(report(page).length, 2);
  page.after.splice(0).forEach((fn) => fn(page.cx));
  assert.equal(page.docs.activity.anchor.top, 200, "with its day's heading, since it's the first under it");
  await ask({ id: "c", report: true });
  assert.equal(report(page).length, 2, "asked again, it stays open");
  await ask({ id: "decided" });
  assert.deepEqual(
    [page.docs.activity.kind, page.docs.activity.opened],
    ["decided", null],
    "a list opens with none in it open",
  );
  await ask({ id: "c" });
  assert.equal(page.docs.activity.kind, null, "one of another kind is among all of them");
  await ask({ id: "shipped/c" });
  assert.deepEqual(
    [page.docs.activity.kind, page.docs.activity.opened],
    ["shipped", "c"],
    "one pressed among what shipped stays there",
  );
  await ask({ id: "all" });
  assert.deepEqual(
    [page.docs.activity.kind, page.docs.activity.opened],
    [null, null],
    "See all shows every kind, with nothing open from before",
  );
  await ask({ id: "nothing" });
  assert.ok(page.at("activity-list"), "one that's gone still opens the page");
});

test("search looks in every day kept, at the title, the story, the name, the kind and the day", async () => {
  const page = await open([
    ...SOME,
    { id: "old", days: 40, title: "Invoices add the tax", more: "It was folded in." },
    ...[...Array(9)].map((_, i) => ({ id: `f${i}`, days: 10 + i })),
  ]);
  page.docs.showPage("activity", page.cx);
  const type = async (words) => {
    page.docs.activity.box.set_value(words);
    page.docs.activity.box.listeners.change({}, page.cx);
    await settle();
    return lines(page)
      .filter((line) => /[ap]m/.test(line))
      .map((line) => line.replace(/12:\d\dpm$/, ""));
  };
  assert.deepEqual(await type("tax folded"), ["Invoices add the tax"]);
  assert.deepEqual(await type("NAV"), ["Work anav"]);
  assert.deepEqual(await type("decided yesterday"), ["Work b"]);
  assert.equal((await type("work")).length, 12, "what it finds isn't held to a week");
  const real = Date.now;
  Date.now = () => real() + 86400_000;
  try {
    assert.deepEqual(await type("decided yesterday"), [], "a page left open past midnight");
  } finally {
    Date.now = real;
  }
  for (const clear of [
    () => page.click("activity-find-clear"),
    () => page.docs.key({ key: "escape", keystroke: "escape" }, page.cx),
  ]) {
    await type("work");
    assert.equal(text(page.at("activity-find-note")), "12");
    await clear();
    assert.deepEqual(
      [page.docs.activity.query, page.docs.activity.hits, page.at("activity-find-note")],
      ["", null, null],
    );
  }
  assert.deepEqual(await type("nothing like it"), []);
  assert.match(text(page.at("activity-list")), /Nothing matches “nothing like it”/);
  page.click("activity-none");
  assert.equal(page.docs.activity.query, "");
  assert.deepEqual(await type("brand new"), []);
  write(page.home, [{ id: "n", title: "Brand new" }]);
  await page.docs.activity.log.load(page.cx);
  await page.tick();
  assert.ok(page.at("entry-n"), "one that comes in while a search is up is looked at too");
  host.state.shared["tc.docs.open"] = { activity: { id: "c" }, pane: page.docs.me, at: Date.now() + 1 };
  await page.tick();
  assert.equal(page.docs.activity.box.value(), "", "the sidebar's ask clears it");
  assert.ok(page.at("entry-c"));
});

test("an entry read while it's still being written shows once it's whole", async () => {
  const page = await open([]),
    at = noon(1),
    file = join(
      page.home,
      ".local/state/activity",
      `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}.jsonl`,
    );
  const line = `${JSON.stringify({ id: "a", at: at.toISOString(), kind: "shipped", title: "Whole" })}\n`,
    log = page.docs.activity.log,
    titles = async () => {
      await log.load(page.cx);
      return log.entries.map((entry) => entry.title);
    };
  writeFileSync(file, line.slice(0, 30));
  assert.deepEqual(await titles(), []);
  appendFileSync(file, line.slice(30));
  assert.deepEqual(await titles(), ["Whole"]);
});

test("a long page draws only the rows near the view, and says where the rest are", async () => {
  const page = await open(
      [...Array(300)].map((_, i) => ({ id: `n${i}`, minutes: i % 60, days: 1 + Math.floor(i / 60) })),
    ),
    { activity } = page.docs;
  page.docs.showPage("activity", page.cx);
  activity.pieces.ahead = 0.5;
  activity.pieces.enough = 0;
  activity.pieces.movedAt = 0;
  const scroll = page.docs.scrolls.get("activity"),
    rows = (at) => findAll(at, (n) => /^entry-n\d+-box$/.test(n.elementId ?? "")).length;
  // Drawn a few at a time until each has been measured once.
  for (let i = 0; i < 80; i++) {
    for (const line of findAll(page.draw(), (n) => /^line-/.test(n.elementId ?? "")))
      line.handlers.on_size_change({ height: 32 }, page.cx);
  }
  activity.pieces.movedAt = 0;
  assert.ok(
    rows(page.draw()) <= 400 / 32 + 2 + 7,
    "no more than the blocks that fill the view, with no time left to draw ahead",
  );
  assert.equal(activity.stood.tops.at(-1), 32 * (300 + 5 + 2));
  scroll.y = 5000;
  assert.ok(rows(page.draw()) > 5 && !page.at("entry-n59-box"), "and those further down once it's there");
  // From a key down here, the search is drawn again at once, and the page goes to it.
  page.docs.key({ key: "f", keystroke: "ctrl-f" }, page.cx);
  assert.ok(page.at("activity-find"));
  page.ended();
  assert.equal(activity.anchor.top, 0);
  activity.anchor = null;
  activity.finder.shut();
  // The search box keeps the keyboard only while it's drawn.
  assert.equal(page.at("activity-find-fold"), null);
  activity.finding = true;
  assert.ok(page.at("activity-find"));
  activity.finding = false;
  // A block is drawn again only when something it shows has changed.
  const { views } = activity.views,
    told = [],
    first = () => findAll(page.at("activity-list"), (n) => /^entry-n\d+$/.test(n.elementId ?? ""))[0].elementId;
  page.ended();
  page.draw();
  page.ended();
  page.cx.notify = (view) => {
    if (view) told.push(view);
  };
  page.draw();
  page.ended();
  assert.deepEqual([views.size > 1, told.length], [true, 0]);
  await page.click(first());
  page.draw();
  page.ended();
  assert.equal(told.length, 1, "the one with the row that opened");
  // One above that comes out taller takes the page along with it.
  activity.heights.set("head", 132);
  page.draw();
  assert.equal(activity.anchor.top, 5100);
});

test("Activity says each row's project from two up, and shows only one's where that was picked", async () => {
  const some = [
    { id: "a", by: "nav", repo: "shop" },
    { id: "b", minutes: 1, by: "export", repo: "billing" },
    { id: "c", minutes: 2, by: "old" },
  ];
  const sharing = (active, only = null) => ({
    shared: { "tc.projects": { active, of: {}, names: {}, spaces: {} }, "tc.projects.only": only },
  });
  const rows = async (state) => {
    const page = await open(some, state);
    page.docs.showPage("activity", page.cx);
    return lines(page).slice(1);
  };
  assert.deepEqual(await rows(sharing(["shop"])), ["Work cold12:02pm", "Work bexport12:01pm", "Work anav12:00pm"]);
  assert.deepEqual(await rows(sharing(["shop", "billing"])), [
    "Work cold12:02pm",
    "Work bexport in billing12:01pm",
    "Work anav in shop12:00pm",
  ]);
  assert.deepEqual(await rows(sharing(["shop", "billing"], "shop")), ["Work anav12:00pm"]);
});

test("Activity leaves out the project most of its rows share, and resting on the name says it", async () => {
  const some = ["a", "b", "c", "d"].map((id, i) => ({ id, minutes: i, by: `s${id}`, repo: "shop" })),
    page = await open([...some, { id: "e", minutes: 5, by: "export", repo: "billing" }], inProjects(null));
  page.docs.showPage("activity", page.cx);
  const said = lines(page).slice(1).join();
  assert.match(said, /export in billing/);
  assert.doesNotMatch(said, /in shop/);
  for (const id of ["a", "e"]) page.at(`entry-${id}-lit`).handlers.on_hover(true, page.cx);
  assert.match(page.at("entry-a-by").tip, /sa.*in shop/s);
  assert.equal(page.at("entry-e-by").tip, undefined, "its row says it all");
});

test("with a project picked, what has none is behind one line, which opens and hides it, until another is picked", async () => {
  const page = await open(
    [
      { id: "a", by: "nav", repo: "shop" },
      { id: "b", minutes: 1, by: "export", repo: "billing" },
      { id: "c", minutes: 2, by: "old" },
    ],
    inProjects("shop"),
  );
  page.docs.showPage("activity", page.cx);
  assert.equal(text(page.at("activity-unplaced")), "1 with no project");
  await page.click("activity-unplaced");
  assert.deepEqual(lines(page).slice(1), ["Work cold12:02pm", "Work anav12:00pm"]);
  assert.equal(text(page.at("activity-unplaced")), "Hide the 1 with no project");
  host.state.shared["tc.projects.only"] = "billing";
  assert.equal(text(page.at("activity-unplaced")), "1 with no project");
  host.state.shared["tc.projects.only"] = null;
  assert.ok(!page.at("activity-unplaced"));
});

test("a doc is in the project the log had it under once its session has closed, also after the log has let that day go", async () => {
  const sharing = { shared: { "tc.projects": { active: ["shop", "billing"], of: {}, names: {}, spaces: {} } } };
  const page = await open([{ id: "a", by: "export", repo: "billing", links: ["~/docs/export/plan.md"] }], sharing);
  page.draw();
  const doc = { path: `${page.home}/docs/export/plan.md`, key: "k", title: "Export", at: 1 };
  assert.equal(page.docs.projectOf(doc), "billing");
  page.docs.activity.log.entries = [];
  assert.equal(page.docs.projectOf(doc), "billing");
  await page.tick(); // A page opened later still has it, whatever another one kept meanwhile.
  assert.deepEqual(
    JSON.parse(localStorage.getItem("docs.projects")).map(([, project]) => project),
    ["billing"],
  );
  assert.equal(page.docs.projectOf({ ...doc, path: `${page.home}/docs/old/plan.md` }), null);
  const other = await open([{ id: "b", by: "x", repo: "Shop", links: ["~/docs/x/plan.md"] }], sharing);
  other.draw();
  assert.equal(
    other.docs.projectOf({ ...doc, path: `${other.home}/docs/x/plan.md` }),
    "shop",
    "however the log spells it",
  );
});

test("a doc's project is worked out once, and again when a session, a project or the log changes", async () => {
  const projects = (of) => ({ active: ["shop", "billing"], of, names: {}, spaces: {} }),
    nav = { address: "t1", name: "nav", state: "live", report: { app: "claude-code" }, created_ms: 1 };
  const page = await open([], { terminals: [nav], shared: { "tc.projects": projects({ t1: "shop" }) } }),
    { docs } = page,
    doc = { path: `${page.home}/docs/nav/plan.md`, key: "~/docs/nav/plan.md", task: "nav", title: "Nav", at: 1 };
  let worked = 0;
  const { findProject } = docs;
  docs.findProject = (doc) => (worked++, findProject.call(docs, doc));
  const next = () => (page.draw(), docs.projectOf(doc), docs.projectOf(doc));
  assert.deepEqual([next(), next(), worked], ["shop", "shop", 1]);
  host.state.shared["tc.projects"] = projects({ t1: "billing" });
  assert.deepEqual([next(), next(), worked], ["billing", "billing", 2]);
  host.state.terminals = [{ ...nav, address: "t2" }];
  assert.deepEqual([next(), worked], ["billing", 3], "closed, so where it was last");
  docs.activity.log.entries = [];
  assert.deepEqual([next(), worked], ["billing", 4]);
});

const inProjects = (only, names = {}) => ({
  shared: { "tc.projects": { active: ["shop", "billing"], of: {}, names, spaces: {} }, "tc.projects.only": only },
});
test("a decision goes by its session's project, since the log has no repo for one", async () => {
  const some = [
      { id: "a", by: "nav", repo: "shop" },
      { id: "b", kind: "decided", minutes: 1, by: "export" },
    ],
    names = { export: "billing" };
  const rows = async (only) => {
    const page = await open(some, inProjects(only, names));
    page.docs.showPage("activity", page.cx);
    return lines(page).slice(1);
  };
  assert.deepEqual(await rows(null), ["Work bexport in billing12:01pm", "Work anav in shop12:00pm"]);
  assert.deepEqual(await rows("shop"), ["Work anav12:00pm"]);
});

test("an entry pressed in the sidebar opens though its project wasn't the one shown", async () => {
  const page = await open(
    [
      { id: "a", repo: "shop" },
      { id: "c", repo: "billing", minutes: 1, more: "First." },
    ],
    inProjects("shop"),
  );
  page.docs.showPage("activity", page.cx);
  assert.ok(!page.at("entry-c-box"));
  page.docs.activity.ask("c", false, page.cx);
  page.docs.activity.find(page.cx);
  page.ended();
  await page.read();
  assert.equal(host.state.shared["tc.projects.only"], null);
  assert.ok(page.at("entry-c-box"));
});

test("the search folded with nothing typed leaves the week you're on, and folding it any way gives the page the keyboard", async () => {
  const page = await open([...SOME, ...[...Array(9)].map((_, i) => ({ id: `f${i}`, days: 10 + i }))]),
    { docs, cx } = page,
    { activity } = docs;
  let handed = 0;
  docs.handle.focus = () => handed++;
  docs.showPage("activity", cx);
  await page.click("activity-earlier");
  const { before } = activity,
    key = (keystroke) => docs.key({ key: keystroke.split("-").at(-1), keystroke }, cx);
  assert.ok(before);
  handed = 0;
  key("ctrl-f");
  key("escape");
  assert.deepEqual([activity.before, handed, Boolean(page.at("activity-find-open"))], [before, 1, true]);
  await page.click("activity-find-open");
  activity.box.set_value("zebra");
  activity.box.listeners.change({}, cx);
  await settle();
  handed = 0;
  await page.click("activity-find-clear");
  assert.deepEqual([activity.query, handed, Boolean(page.at("activity-find-open"))], ["", 1, true]);
});

test("with one project shown Activity doesn't offer an earlier week that only another has", async () => {
  const page = await open(
    [
      { id: "a", repo: "shop" },
      { id: "old", repo: "billing", days: 12 },
    ],
    inProjects("shop"),
  );
  page.docs.showPage("activity", page.cx);
  for (let i = 0; i < 4 && page.at("activity-earlier"); i += 1) await page.click("activity-earlier");
  assert.ok(!page.at("activity-earlier"));
  assert.match(text(page.at("activity-list")), /Work a/, "and it never goes to an empty page");
});
