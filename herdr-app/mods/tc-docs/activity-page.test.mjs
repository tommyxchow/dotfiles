import "../../test/midday.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { hush } from "../../shared/quiet.js";
import { numbers } from "../../parts/tc-parts/made-up-numbers.js";
import { keepRows } from "../../test/kept-rows.mjs";
import {
  host,
  loadMod,
  find,
  findAll,
  kids,
  nested,
  seen,
  text,
  style,
  theme,
  saidNow,
} from "../../test/fake-host.mjs";
import { textPx } from "../../shared/lines.js";
import { dress, seenOver } from "../../shared/look.js";
import { looseIn } from "../../test/loose-ends.mjs";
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

// It opens on the newest day these are on, since the page shows one day, or on today with `today`.
async function open(entries = SOME, { width = 1400, height = 1000, today = false, ...state } = {}) {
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
  hush(0); // The test before may have ended while a page was still coming in.
  const { default: Docs } = await loadMod("tc-docs/main.js");
  const page = async () => {
    const went = [],
      after = [],
      soon = [],
      ticks = [],
      cx = {
        bind_keys() {},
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
    const newest = Math.min(...entries.map(({ days = 1 }) => days));
    if (!today && newest > 0) docs.activity.dayAt = noon(newest).setHours(0, 0, 0, 0);
    draw(); // From its first draw on it listens for news of the sessions (shared/lists.js), for as long as it's open too.
    ended();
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
const report = (page) => findAll(page.at("entry-c-box"), (n) => n.arg?.text && !n.arg.id.endsWith("-words")).map(text);
// What the page lists, from the top: days and titles.
const lines = (page) =>
  findAll(page.at("activity-list"), (n) => /^line-/.test(n.elementId ?? ""))
    .slice(1, -1)
    .map((line) => text(line).trim());

for (const [name, page, method, id] of [
  ["Docs list", "docs", "list", "docs-list"],
  ["Activity", "activity", "logPage", "activity-list"],
  ["Analytics", "analytics", "numbersPage", "analytics"],
  ["open report", "activity", "logPage", "entry-c-body"],
]) {
  test(`${name} stays behind a picture through zoom and drag and draws afresh on close`, async () => {
    const { docs, cx, draw, click, home } = await open();
    docs.showPage(page, cx);
    if (name === "open report") {
      writeFileSync(join(home, ".local/state/activity/reports/2026-12-19-c.md"), "More words.\n\n".repeat(18));
      await click("entry-c");
      await click("entry-c-report");
      assert.ok(docs.activity.place().report);
    }
    assert.ok(find(draw(), id), id);
    docs.openImage({ path: "docs-images/a.png", size: { width: 2400, height: 1600 } });
    const picture = draw();
    assert.ok(find(picture, id));
    const stage = find(picture, "zoomed").handlers;
    const original = docs[method];
    let draws = 0;
    docs[method] = function (...args) {
      draws++;
      return original.apply(this, args);
    };
    const at = { local_position: { x: 700, y: 500 } };
    stage.on_scroll_wheel({ ...at, delta: { x: 0, y: 300 } }, cx);
    const zoom = docs.zoomed.shown();
    assert.ok(zoom.scale > docs.zoomed.fit().scale);
    draw();
    stage["on_mouse_down left"](at, cx);
    for (let step = 1; step <= 4; step++) {
      stage.on_window_mouse_move({ pressed_button: "left", local_position: { x: 700 - step * 10, y: 500 } }, cx);
      draw();
    }
    assert.equal(docs.zoomed.shown().x, zoom.x - 40);
    assert.equal(draws, 0);
    docs.closeImage();
    assert.ok(find(draw(), id));
    assert.equal(draws, 1);
  });
}

test("Activity hears the pointer again only after the picture closes", async () => {
  const { docs, cx, at } = await open();
  docs.showPage("activity", cx);
  const list = at("activity-list");
  docs.openImage({ path: "docs-images/a.png", size: { width: 800, height: 400 } });
  for (const row of [list, at("activity-list")]) row.handlers.on_hover(true, cx);
  assert.equal(docs.activity.pointed, false);
  docs.closeImage();
  at("activity-list").handlers.on_hover(true, cx);
  assert.equal(docs.activity.pointed, true);
});

test("dragging a picture over an open report does not select its title", async () => {
  const { docs, cx, at, click } = await open();
  docs.showPage("activity", cx);
  await click("entry-c");
  at("entry-c").handlers["on_mouse_down left"]({ position: { x: 10, y: 5 } }, cx);
  docs.openImage({ path: "docs-images/a.png", size: { width: 800, height: 400 } });
  const move = () => at("entry-c").handlers.on_mouse_move({ position: { x: 90, y: 6 }, pressed_button: "left" }, cx);
  move();
  assert.equal(docs.activity.pressed.swept, false);
  docs.closeImage();
  move();
  assert.equal(docs.activity.pressed.swept, true);
});

test("a picture closes the Analytics chat card and keeps the charts quiet until it closes", async () => {
  const { docs, cx, at, draw } = await open();
  docs.showPage("analytics", cx);
  const { analytics } = docs;
  analytics.spans.set("week", numbers(Date.now()));
  Object.assign(analytics.cards, { on: "who-hq-", warm: true, up: true });
  assert.match(text(draw()), /5 chats, by when each began/);
  docs.openImage({ path: "docs-images/a.png", size: { width: 800, height: 400 } });
  at("usage-days-day-4").handlers.on_hover(true, cx);
  assert.equal(analytics.cards.on, null);
  assert.equal(analytics.pointed.at, null);
  docs.closeImage();
  at("usage-days-day-4").handlers.on_hover(true, cx);
  assert.equal(analytics.pointed.at, 4);
});

test("Activity has one day whole, with the day before a press away under it", async () => {
  const page = await open(SOME, { today: true });
  page.docs.showPage("activity", page.cx);
  const says = () => text(kids(page.at("activity-list"))[1]);
  assert.deepEqual(lines(page), ["Nothing yet today."], "no other day's work stands in for it");
  assert.equal(says(), "ActivityDayWeekMonthTodayRecapAllShippedDecidedWent wrong");
  page.ended();
  assert.equal(text(page.at("activity-earlier")), "YesterdayWork c", "and what yesterday was about");
  await page.click("activity-earlier");
  assert.deepEqual(lines(page), ["Work c12:02pmin app", "Work b12:01pm"], "all of it, and nothing of the day before");
  assert.equal(says(), "ActivityDayWeekMonthYesterdayTodayRecapAll2Shipped1Decided1Went wrong");
  await page.click("activity-kind-decided");
  assert.deepEqual(lines(page), ["Work b12:01pm"]);
  await page.click("activity-kind-decided");
  assert.equal(lines(page).length, 2, "a second click takes the filter off");
  page.docs.showPage("docs", page.cx);
  assert.equal(page.at("activity-list"), null);
  page.docs.runCommand("press=back", page.cx);
  assert.ok(page.at("activity-list"), "Back goes to it as to any page");
});

test("the numbers over the page are what its day has of each kind, each thing once, as the lists under them have it", async () => {
  const twice = { title: "The menu holds still", repo: "app" },
    asked = noon(1).toISOString();
  const page = await open([
    { id: "s1", minutes: 1, by: "nav", ...twice },
    { id: "s2", minutes: 2, by: "bar", ...twice },
    { id: "s3", minutes: 3 },
    { id: "ask-1", kind: undefined, title: "Set the limit", ask: "live", asked, minutes: 9, more: "It stops at $5." },
    { id: "old", kind: "wrong", title: "CI failed", days: 2 },
  ]);
  page.docs.showPage("activity", page.cx);
  const says = () => text(kids(page.at("activity-list"))[1]);
  assert.match(says(), /All4Shipped2DecidedWent wrong$/, "one the day has none of has no number");
  assert.equal(lines(page).length, 4, "and All has two sessions' work on one change as two rows");
  await page.click("activity-kind-shipped");
  assert.equal(lines(page).length, 2, "as many rows as it says");
  await page.click("activity-kind-shipped");
  await page.click("activity-kind-wrong");
  assert.deepEqual(lines(page), ["Nothing went wrong yesterday."]);
  // The way on is to the last day that has any, and what's picked stays picked there.
  assert.match(text(page.at("activity-earlier")), /1 went wrong$/);
  await page.click("activity-earlier");
  assert.deepEqual(lines(page), ["CI failed12:00pm"]);
  assert.match(says(), /All1ShippedDecidedWent wrong1$/);
  await page.click("activity-after");
  assert.deepEqual(lines(page), ["Nothing went wrong yesterday."]);
  await page.click("activity-kind-all");
  assert.equal(page.docs.activity.kind, null);
});

test("a rocket distinguishes a live request from a change listed in Shipped", async () => {
  const asked = noon(1).toISOString(),
    page = await open([
      { id: "menu", title: "The menu opens", by: "nav", minutes: 5 },
      ...["nav", "tabs", "tools"].map((by, i) => ({
        ...{ id: `ask-${i + 1}`, kind: undefined, title: `Show ${by}`, by },
        asked,
        ask: "live",
        minutes: 8,
      })),
    ]);
  page.docs.showPage("activity", page.cx);
  assert.equal(text(page.at("activity-kind-shipped")), "Shipped1");
  const marks = findAll(page.at("activity-list"), (n) => /^entry-.*-kind$/.test(n.elementId));
  const tips = marks.map(({ elementId }) => {
    page.at(elementId.replace(/-kind$/, "-lit")).handlers.on_hover(true, page.cx);
    const mark = page.at(elementId);
    return [mark.tip.split("\n")[0], kids(mark).some((n) => n.arg?.endsWith("rocket.svg"))];
  });
  assert.deepEqual(
    tips,
    [
      ["Live", false],
      ["Live", false],
      ["Shipped", true],
    ],
    "as many rockets as Shipped counts",
  );
  await page.click("activity-kind-shipped");
  assert.equal(lines(page).length, 1);
  assert.ok(page.at("entry-menu"));
});

test("a long Activity story shows its pressed heading before it fills in, unless the fold reverses", async () => {
  const page = await open(Array.from({ length: 18 }, (_, i) => ({ id: `m${i}`, by: "nav", minutes: i })));
  page.docs.showPage("activity", page.cx);
  const { activity } = page.docs;
  page.draw();
  page.ended();
  const first = findAll(page.at("activity-list"), (n) => /^entry-.*-kind$/.test(n.elementId))[0];
  const id = first.elementId.replace(/-kind$/, "");
  const details = () => page.at(`${id}-event-0`);
  await page.click(id);
  assert.ok(activity.opened);
  assert.equal(style(page.at(`${id}-box`), "bg"), dress(theme()).hover);
  assert.equal(Boolean(details()), false);
  for (const step of page.after.splice(0)) {
    step(page.cx);
    await settle();
    if (activity.motion.folds.get(`${id}-details`)?.up) break;
  }
  assert.ok(details());
  await page.click(id);
  await page.click(id);
  assert.ok(details(), "a reversal has room for the story already");
});

test("a draw goes through what each row says once", async () => {
  const page = await open(
    Array.from({ length: 3 }, (_, i) => ({ id: `m${i}`, kind: "decided", by: `s${i}`, minutes: i })),
  );
  page.docs.showPage("activity", page.cx);
  for (let i = 0; i < 4; i++) page.draw();
  const { activity } = page.docs,
    { selection } = activity,
    asked = new Map();
  activity.selection = function (row) {
    asked.set(row, (asked.get(row) ?? 0) + 1);
    return selection.call(this, row);
  };
  page.draw();
  assert.ok(asked.size >= 3, `${asked.size} rows`);
  // Once for what it says, once for its block and once as it's drawn.
  assert.ok(Math.max(...asked.values()) <= 3, `each was asked ${[...asked.values()].join()} times`);
});

test("a number over the page is how many rows its press shows, so All counts a session's three changes as the one story they are", async () => {
  const page = await open([
    { id: "a1", minutes: 1, by: "nav", title: "The bar holds still" },
    { id: "a2", minutes: 2, by: "nav", title: "Its words are bolder" },
    { id: "a3", minutes: 3, by: "nav", title: "It opens at once" },
    { id: "b1", minutes: 30, by: "totals", title: "Every total is round" },
    { id: "w1", minutes: 40, by: "totals", kind: "wrong", title: "CI failed" },
  ]);
  page.docs.showPage("activity", page.cx);
  const count = (kind) => Number(/\d*$/.exec(text(page.at(`activity-kind-${kind}`)))[0]),
    all = count("all");
  assert.equal(all, 2);
  assert.equal(lines(page).length, all);
  await page.click("activity-kind-shipped");
  assert.equal(count("shipped"), 4);
  assert.equal(lines(page).length, 4, "one kind is a line for each");
  assert.equal(count("all"), all, "and the other numbers stay as they were");
});

test("what a search finds is counted as its rows are too, a request once with all that shipped for it", async () => {
  const asked = { id: "ask-3", asked: noon(1).toISOString(), by: "nav", kind: undefined, title: undefined };
  const page = await open([
    { ...asked, ask: "working", title: "Make the menu calm" },
    ...[2, 3, 4].map((n) => ({ id: `a${n}`, minutes: n, by: "nav", title: `The menu, part ${n}` })),
    { ...asked, ask: "live", minutes: 7 },
    { id: "w1", minutes: 40, by: "totals", kind: "wrong", title: "CI failed on the menu" },
  ]);
  page.docs.showPage("activity", page.cx);
  page.docs.activity.box.set_value("menu");
  page.docs.activity.box.listeners.change({}, page.cx);
  await settle();
  const rows = lines(page).filter((line) => /[ap]m/.test(line));
  assert.equal(text(page.at("activity-kind-all")), `All${rows.length}`);
});

test("with a project picked, a day that only a decision of its session is in lists that one", async () => {
  const page = await open(
    [
      { id: "a", by: "nav", repo: "billing" },
      { id: "b", kind: "decided", minutes: 1, by: "nav" },
    ],
    inProjects("shop", { nav: "shop" }),
  );
  page.docs.showPage("activity", page.cx);
  assert.deepEqual([text(page.at("activity-kind-all")), lines(page)], ["All1", ["Work b12:01pmNav"]]);
});

test("a short report is already under its heading, selectable and without a repeated first line", async () => {
  const page = await open();
  page.docs.showPage("activity", page.cx);
  await page.click("entry-c");
  const box = () => seen(page.at("entry-c-box"));
  assert.equal(box(), "Work c12:02pmin appAll of it, with **bold** words.CheckedYes.");
  assert.equal(page.at("entry-c-report"), null);
  assert.deepEqual(report(page), ["All of it, with **bold** words.", "Yes."]);
  const words = findAll(page.at("entry-c-box"), (n) => n.kind === "text_view")[0];
  words.handlers.on_selection_change({ text: "All of it", range: { start: 0, end: 9 } }, page.cx);
  let copied;
  page.at("docs").handlers["on_action tc-copy-exact"]({}, { write_to_clipboard: (said) => (copied = said) });
  words.handlers.on_selection_change(null, page.cx);
  assert.equal(copied, "All of it", "Ctrl+C has it too");
  assert.equal(style(page.at("entry-c-box"), "bg"), dress(theme()).hover);
  await page.click("entry-b");
  assert.ok(page.at("entry-c-body"), "another press leaves this one in place");
  await page.click("entry-b");
  assert.equal(page.at("entry-b-box") && text(page.at("entry-b-box")), "Work b12:01pm");
  await page.click("entry-c");
  assert.equal(box(), "Work c12:02pmin app");
});

test("a draft in an Activity report switches by itself and leaves the report open", async () => {
  const page = await open(SOME, { width: 700 });
  writeFileSync(
    join(page.home, ".local/state/activity/reports/2026-12-19-c.md"),
    "```md\n## Shipment\n\n**Ready**\n```",
  );
  page.docs.showPage("activity", page.cx);
  await page.click("entry-c");
  const button = findAll(page.at("entry-c-box"), (n) => /^draft-.*-code$/.test(n.elementId))[0];
  assert.deepEqual(report(page), ["**Ready**"]);
  page.docs.activity.pinned = null; // As after scrolling in the report.
  await page.click(button.elementId);
  assert.match(report(page).join(), /## Shipment/);
  assert.equal(page.docs.activity.pinned, "entry-c");
});

test("the corners of code and a table in an open report are the color it stands on, and not the page's", async () => {
  const page = await open(SOME, { width: 700 });
  writeFileSync(
    join(page.home, ".local/state/activity/reports/2026-12-19-c.md"),
    "It works.\n\n```\nnpm test\n```\n\n| a | b |\n|-|-|\n| 1 | 2 |",
  );
  page.docs.showPage("activity", page.cx);
  await page.click("entry-c");
  const { window } = globalThis,
    { paint_path } = window,
    t = dress(theme()),
    fills = [];
  try {
    window.paint_path = (path, fill) => {
      fills.push(fill);
      return paint_path.call(window, path, fill);
    };
    page.draw();
  } finally {
    window.paint_path = paint_path;
  }
  const many = (color) => fills.filter((fill) => fill === color).length;
  assert.deepEqual([many(seenOver(t.background, t.hover)), many(t.background)], [8, 0]);
});

test("a long report unfolds below the same summary, then folds without leaving the row", async () => {
  const page = await open(SOME, { width: 700 });
  writeFileSync(
    join(page.home, ".local/state/activity/reports/2026-12-19-c.md"),
    ["The menu stays open.", ...Array.from({ length: 18 }, (_, i) => `Detail ${i}.`), "Unverified: Touch input."].join(
      "\n\n",
    ),
  );
  page.docs.showPage("activity", page.cx);
  await page.click("entry-c");
  const box = () => seen(page.at("entry-c-box"));
  const preview = box();
  assert.match(preview, /Unverified: Touch input.*The menu stays open.*Show all/);
  assert.doesNotMatch(preview, /Detail 17/);
  await page.click("entry-c-report");
  assert.match(box(), /Unverified: Touch input.*The menu stays open.*Detail 17.*Show less/);
  assert.equal(page.docs.here(), "activity");
  await page.click("entry-c-report");
  assert.equal(box(), preview);
  await page.click("entry-c");
  assert.doesNotMatch(box(), /Show all|Detail 0/);
});

test("a new shipment and the Shipped filter keep the chosen report open and pinned", async () => {
  const page = await open([
    { ...SOME[2], by: "nav" },
    { id: "z", minutes: 1, by: "bar" },
  ]);
  const { activity } = page.docs;
  page.docs.showPage("activity", page.cx);
  await page.click("entry-c");
  write(page.home, [{ id: "d", minutes: 3, by: "nav", repo: "app", title: "Another change" }]);
  await activity.log.load(page.cx);
  await settle();
  page.draw();
  await page.read();
  const story = activity.listed().parts.find(({ row }) => row?.entries?.some(({ id }) => id === "c"));
  assert.notEqual(story.key, "entry-c");
  assert.match(seen(page.at(`${story.key}-box`)), /All of it/);
  assert.equal(activity.pinned, story.key);
  await page.click("activity-kind-shipped");
  assert.ok(page.at("entry-c-body"));
  assert.equal(activity.pinned, "entry-c");
  await page.click("activity-kind-shipped");
  assert.ok(page.at(`${story.key}-body`));
  await page.click(story.key);
  assert.equal(page.at(`${story.key}-body`), null);
});

test("passing over reports or scrolling skips the read, and preloading a closed one never redraws the page", async () => {
  const page = await open(),
    { activity } = page.docs;
  page.docs.showPage("activity", page.cx);
  const hover = page.at("entry-c").handlers.on_hover;
  await settle();
  let reads = 0,
    notes = 0;
  const late = Promise.withResolvers(),
    timers = [];
  page.cx.timer.after = (_, fn) => timers.push(fn);
  const fire = () => timers.splice(0).forEach((fn) => fn(page.cx));
  activity.gists.read = () => {
    reads++;
    return late.promise;
  };
  hover(true, page.cx);
  hover(false, page.cx);
  fire();
  await turn();
  assert.equal(reads, 0);
  hover(true, page.cx);
  page.at("activity-list").handlers.on_scroll_wheel({}, page.cx);
  fire();
  await turn();
  assert.equal(reads, 0);
  activity.pieces.movedAt = 0;
  hover(false, page.cx);
  hover(true, page.cx);
  await turn();
  assert.equal(reads, 0);
  page.cx.notify = () => notes++;
  fire();
  await turn();
  assert.equal(reads, 1);
  fire(); // A late read shouldn't ask for a redraw either.
  late.resolve("Ready on press.");
  await page.read();
  assert.equal(notes, 0);
  await page.click("entry-c");
  assert.match(seen(page.at("entry-c-box")), /Ready on press/);
  assert.equal(reads, 1);
});

test("a hover reads once, and a report that finishes after another row opens stays closed", async () => {
  const page = await open(),
    { activity } = page.docs;
  page.docs.showPage("activity", page.cx);
  const late = Promise.withResolvers();
  let reads = 0;
  activity.gists.read = () => {
    reads++;
    return late.promise;
  };
  page.at("entry-c").handlers.on_hover(true, page.cx);
  page.after.splice(0).forEach((fn) => fn(page.cx));
  await turn();
  assert.equal(reads, 1);
  activity.open("c");
  assert.ok(page.at("entry-c-box"));
  page.at("entry-c").handlers.on_click({}, page.cx);
  activity.open("b");
  late.resolve("Here are the details.");
  await page.read();
  assert.doesNotMatch(seen(page.at("activity-list")), /Here are the details/);
  await page.click("entry-c");
  assert.equal(reads, 1);
  assert.match(seen(page.at("entry-c-box")), /Here are the details/);
});

test("a later close can reuse a report name while the old read is still running", async () => {
  const page = await open(),
    { activity } = page.docs;
  page.docs.showPage("activity", page.cx);
  const old = Promise.withResolvers(),
    current = Promise.withResolvers();
  const entry = activity.log.entries.find(({ id }) => id === "c");
  activity.gists.read = ({ change }) => (change === "new" ? current.promise : old.promise);
  page.at("entry-c").handlers.on_hover(true, page.cx);
  page.after.splice(0).forEach((fn) => fn(page.cx));
  await turn();
  entry.change = "new";
  activity.open("c");
  await turn();
  current.resolve("The latest close.");
  await page.read();
  old.resolve("From last time.");
  await turn();
  assert.deepEqual(report(page), ["The latest close."]);
});

test("a held replacement keeps the expanded report and the place being read", async () => {
  const page = await open(),
    { activity } = page.docs,
    scroll = page.docs.scrolls.get("activity");
  const long = "Details here.\n\n".repeat(20);
  activity.gists.read = async () => long + "Earlier result.";
  page.docs.showPage("activity", page.cx);
  await page.click("entry-c");
  await page.click("entry-c-report");
  activity.heights.set("entry-c", 1000);
  scroll.content = 2000;
  scroll.y = 250;
  page.at("activity-list").handlers.on_scroll_wheel({}, page.cx);
  const box = () => seen(page.at("entry-c-box"));
  assert.match(box(), /Earlier result.*Show less/);
  const calls = scroll.scrolledTo.length;
  const late = Promise.withResolvers();
  activity.gists.read = () => late.promise;
  activity.log.entries.find(({ id }) => id === "c").at += 1000;
  assert.match(box(), /Earlier result.*Show less/);
  late.resolve(long + "New result.");
  await page.read();
  assert.match(box(), /New result.*Show less/);
  assert.equal(scroll.scrolledTo.length, calls);
  assert.equal(activity.anchor, null);
});

test("Show all anchors at the scrollbar's new position after a drag", async () => {
  const page = await open(
    [1, 2, 3, 4, 5].map((i) => ({ id: `r${i}`, minutes: i, by: `s${i}`, report: "2026-12-19-c.md" })),
  );
  const { activity } = page.docs,
    scroll = page.docs.scrolls.get("activity");
  activity.gists.read = async () => "More words here.\n\n".repeat(30);
  page.docs.showPage("activity", page.cx);
  for (const p of activity.listed().parts) activity.heights.set(p.key, 300);
  scroll.content = 3000;
  page.draw();
  await page.click("entry-r2");
  scroll.y = 100;
  page.at("activity-list").handlers.on_scroll_wheel({}, page.cx);
  await page.click("entry-r5");
  page.draw();
  assert.equal(activity.anchor.top, 100);
  scroll.y = 900;
  page.draw();
  await page.click("entry-r2-report");
  page.draw();
  activity.heights.set("entry-r5", 330);
  page.draw();
  assert.equal(activity.anchor.top, 930);
});

test("interrupting Show less with the wheel leaves the rest of the report in sight", async () => {
  const page = await open(),
    { activity } = page.docs;
  writeFileSync(join(page.home, ".local/state/activity/reports/2026-12-19-c.md"), "More words.\n\n".repeat(18));
  page.docs.showPage("activity", page.cx);
  await page.click("entry-c");
  await page.click("entry-c-report");
  const scroll = page.docs.scrolls.get("activity");
  activity.heights.set("entry-c", 1000);
  scroll.content = 2000;
  scroll.y = 250;
  page.at("entry-c-report").handlers.on_click({}, page.cx);
  page.at("activity-list").handlers.on_scroll_wheel({}, page.cx);
  await settle();
  assert.match(seen(page.at("entry-c-box")), /Show less/);
  assert.equal(activity.place().report, true);
});

test("switching rows keeps the pressed heading under the pointer and closing at the bottom leaves room", async () => {
  const page = await open(),
    { activity } = page.docs,
    scroll = page.docs.scrolls.get("activity");
  page.docs.showPage("activity", page.cx);
  activity.heights.set("head", 500).set("entry-c", 40).set("entry-b", 40).set("foot", 900);
  scroll.y = 500;
  await page.click("entry-c");
  activity.heights.set("entry-c", 155);
  await page.click("entry-b");
  assert.ok(page.at("entry-c-body"));
  assert.equal(activity.anchor?.top, 500);
  assert.equal(activity.stood.tops[activity.stood.keys.indexOf("entry-b")], 655);
  activity.heights.set("entry-b", 200).set("foot", 210);
  await page.click("entry-b");
  activity.heights.set("entry-b", 40);
  page.draw();
  assert.equal(activity.anchor?.top, 500);
  page.at("activity-list").handlers.on_scroll_wheel({}, page.cx);
  page.draw();
  assert.equal(activity.anchor, null);
});

test("reports fold on leaving Activity and a new page ignores the old saved row", async () => {
  const page = await open(SOME, { localStorage: { "activity.opened": "c" } });
  page.docs.showPage("activity", page.cx);
  assert.equal(page.at("entry-c-body"), null);
  await page.click("entry-c");
  await page.click("entry-b");
  page.docs.showPage("home", page.cx);
  page.docs.showPage("activity", page.cx);
  assert.equal(page.at("entry-c-body"), null);
  assert.equal(page.docs.activity.opened, null);
});

test("at the top where the page can't scroll back, the preceding report stays until its heading is pressed", async () => {
  const page = await open(),
    { activity } = page.docs;
  page.docs.showPage("activity", page.cx);
  activity.heights.set("entry-c", 40).set("entry-b", 40);
  await page.click("entry-c");
  activity.heights.set("entry-c", 180);
  await page.click("entry-b");
  assert.ok(page.at("entry-c-body"));
  assert.equal(activity.opened, "b");
  await page.click("entry-c");
  assert.equal(page.at("entry-c-body"), null);
  assert.equal(activity.opened, "b");
});

test("an empty report leaves the summary alone and a short one says what's unverified once", async () => {
  const page = await open();
  page.docs.showPage("activity", page.cx);
  const path = join(page.home, ".local/state/activity/reports/2026-12-19-c.md");
  writeFileSync(path, "");
  await page.click("entry-c");
  assert.match(seen(page.at("entry-c-box")), /Work c/);
  assert.doesNotMatch(seen(page.at("entry-c-box")), /Couldn't read|Try again/);
  writeFileSync(path, "It opens.\n\nUnverified: Touch input.");
  const other = await page.again();
  other.docs.showPage("activity", other.cx);
  await other.click("entry-c");
  assert.equal(seen(other.at("entry-c-box")).match(/Touch input/g)?.length, 1);
});

test("following an entry from elsewhere and moving panes keep the other reports and their lengths", async () => {
  const page = await open([SOME[2], { ...SOME[2], id: "d", minutes: 4, by: "other" }]);
  writeFileSync(join(page.home, ".local/state/activity/reports/2026-12-19-c.md"), "More details.\n\n".repeat(20));
  page.docs.showPage("activity", page.cx);
  await page.click("entry-c");
  await page.click("entry-c-report");
  page.docs.takes({ activity: { id: "shipped/d" } }, page.cx);
  await settle();
  await page.read();
  const check = (p) => {
    assert.match(seen(p.at("entry-c-box")), /Show less/);
    assert.match(seen(p.at("entry-d-box")), /Show all/);
  };
  check(page);
  page.docs.takes({ activity: { id: "c" } }, page.cx);
  await settle();
  check(page);
  const moved = JSON.parse(JSON.stringify(page.docs.activity.place()));
  assert.doesNotMatch(JSON.stringify(moved), /More details/);
  const other = await page.again();
  other.docs.takes({ activity: moved }, other.cx);
  await settle();
  other.draw();
  await other.read();
  check(other);
});

test("a short report doesn't echo its bullets or the heading in the summary", async () => {
  const page = await open();
  writeFileSync(
    join(page.home, ".local/state/activity/reports/2026-12-19-c.md"),
    "Work c.\n\n- **Pinning** keeps the document still.\n- **Dragging** moves it.",
  );
  page.docs.showPage("activity", page.cx);
  await page.click("entry-c");
  const box = seen(page.at("entry-c-box"));
  for (const words of ["Work c", "keeps the document still", "moves it"]) assert.equal(box.split(words).length, 2, box);
});

test("a long read keeps Reply by the summary as well as at the end", async () => {
  const page = await open(SOME, {
    terminals: [
      {
        address: "t2",
        name: "hq",
        state: "live",
        labels: { "tc.agent": "hq" },
        program: { agent: "claude" },
        report: {},
      },
    ],
  });
  writeFileSync(join(page.home, ".local/state/activity/reports/2026-12-19-c.md"), "More details here.\n\n".repeat(20));
  page.docs.showPage("activity", page.cx);
  await page.click("entry-c");
  assert.ok(page.at("entry-c-reply"));
  await page.click("entry-c-report");
  assert.match(seen(page.at("entry-c-box")), /Reply.*More details.*Show lessReply/);
});

test("an unreadable file keeps the summary and can be tried again without leaving Activity", async () => {
  const page = await open();
  page.docs.showPage("activity", page.cx);
  page.docs.activity.gists.read = async () => null;
  await page.click("entry-c");
  assert.match(seen(page.at("entry-c-box")), /Work c.*Couldn't read the report.*Try again/);
  page.docs.activity.gists.read = async () => "Here it is.";
  await page.click("entry-c-report");
  assert.match(seen(page.at("entry-c-box")), /Here it is/);
  assert.equal(page.at("entry-c-report"), null);
});

test("a drag over an open entry's title leaves it open, and the next press closes it", async () => {
  const page = await open();
  page.docs.showPage("activity", page.cx);
  await page.click("entry-c");
  const hears = () => page.at("entry-c").handlers;
  const press = async (x) => {
    hears()["on_mouse_down left"]({ position: { x: 10, y: 5 } }, page.cx);
    hears().on_mouse_move({ position: { x, y: 6 }, pressed_button: "left" }, page.cx);
    hears().on_click({}, page.cx);
    page.ended();
    await settle();
  };
  const isOpen = () => Boolean(report(page).length);
  await press(90);
  assert.ok(isOpen());
  await press(12);
  assert.ok(!isOpen());
});

test("an open entry CI failed says why, who has it, and gives it to a session from there, until a push passes", async () => {
  const run = "https://github.com/me/app/actions/runs/1",
    failed = {
      id: "f",
      push: "failed",
      kind: undefined,
      title: "Drop the nav",
      branch: "main",
      repo: "app",
      by: "nav",
      links: [run],
    },
    exec = async (_node, args) => ({
      code: 0,
      stderr: "",
      stdout: args[0].endsWith("/failure.mjs")
        ? JSON.stringify({ job: "lint", step: "Run pnpm lint", others: 0, lines: ["no-undef"], more: 0 })
        : "",
    });
  const page = await open([failed], { exec }),
    id = "entry-failed-app-main-f";
  page.docs.showPage("activity", page.cx);
  await page.click(id);
  for (let i = 0; i < 2; i++) {
    seen(page.at(`${id}-box`)); // A row draws only once something looks at it.
    page.ended();
    await settle();
  }
  const box = () => seen(page.at(`${id}-box`));
  assert.match(
    box(),
    /What was pushed: Drop the navlint failedpnpm lintno-undefCI runNobody's on it\. Fix it starts a session in app\.Fix itDismiss$/,
  );
  await page.click(`${id}-dismiss`);
  assert.match(box(), /DismissedUndo$/);
  await page.click(`${id}-undo`);
  assert.match(box(), /Nobody's on it\. Fix it starts a session in app\.Fix itDismiss$/);

  const over = await open([failed, { ...failed, id: "g", push: "passed", minutes: 5 }], { exec });
  over.docs.showPage("activity", over.cx);
  await over.click(id);
  assert.equal(over.at(`${id}-fix`), null, "nothing to fix once one passed");
});

test("a push CI failed is said and acted on inside its session's story, under what that shipped before", async () => {
  const run = "https://github.com/me/app/actions/runs/1",
    link = { repo: "app", by: "nav", branch: "main", links: [run] },
    page = await open([
      { id: "s", title: "A new nav", by: "nav", repo: "app" },
      { ...link, id: "f", push: "failed", kind: undefined, title: "Drop the nav", minutes: 5 },
    ]);
  page.docs.showPage("activity", page.cx);
  const story = page.docs.activity.told().stories.find(({ entries }) => entries.length === 2),
    id = `entry-${story.id}`,
    own = `${id}-failed-app-main-f`;
  await page.click(id);
  const box = () => seen(page.at(`${id}-box`));
  assert.match(
    box(),
    /Went wrong.*What was pushed: Drop the nav.*Nobody's on it\. Fix it starts a session in app\.Fix itDismiss/,
  );
  assert.equal(
    findAll(page.at(`${id}-box`), (n) => n.elementId === `${own}-run`).length,
    1,
    "with its run linked once",
  );
  await page.click(`${own}-dismiss`);
  assert.match(box(), /DismissedUndo/);
});

test("a link in a report opens only a web address or a doc, and does what a doc's link does with any other file", async () => {
  const page = await open(),
    { activity } = page.docs;
  page.docs.showPage("activity", page.cx);
  await page.click("entry-c");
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
    ["~/rows.csv", "", null],
    ["~/gone.csv", "", "Couldn't find gone.csv"],
  ]);
  assert.deepEqual(host.ran, [
    [`tc-docs.read=${doc}`, undefined],
    [`tc-docs.read=${doc}`, undefined],
    [`tc-docs.read=${doc}#two`, undefined],
    ["layout.select", { stack: "panel-body", child: "files" }],
    ["layout.show", { id: "panel" }],
  ]);
});

test("the sidebar's ask opens the page at an entry, whatever was filtered, and its report", async () => {
  const page = await open(),
    ask = (activity) => {
      saidNow["tc.docs.open"] = { activity, pane: page.docs.me, at: Date.now() + (ask.n = (ask.n ?? 0) + 1) };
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
  await page.read();
  assert.deepEqual(report(page), ["All of it, with **bold** words.", "Yes."]);
  assert.deepEqual(
    [page.docs.activity.kind, page.docs.activity.opened],
    ["shipped", "c"],
    "one pressed among what shipped stays there",
  );
  assert.ok(
    lines(page).some((line) => line.startsWith("Work c")),
    "in its own day's list",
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

test("an older entry asked for in its kind's list opens on its own day, from any list", async () => {
  for (const from of [null, "shipped"]) {
    const page = await open(
      [
        { id: "new", days: 0 },
        { id: "old", days: 4 },
      ],
      { today: true },
    );
    page.docs.activity.pick(from);
    saidNow["tc.docs.open"] = { activity: { id: "shipped/old" }, pane: page.docs.me, at: Date.now() };
    await page.tick();
    await settle();
    const { kind, opened } = page.docs.activity;
    assert.deepEqual(
      [kind, opened, page.docs.activity.dayAt],
      ["shipped", "old", new Date(Date.now() - 4 * 86_400_000).setHours(0, 0, 0, 0)],
      `from ${from}`,
    );
    assert.ok(page.at("entry-old") && !page.at("entry-new"));
  }
});

test("an ask for an entry from weeks ago opens its day, though the page reads one week", async () => {
  const page = await open([
      ...SOME,
      { id: "old", days: 40, title: "Invoices add the tax" },
      { id: "older", days: 47, title: "Invoices have a number" },
      ...[...Array(9)].map((_, i) => ({ id: `f${i}`, days: 10 + i })),
    ]),
    ask = async (id) => {
      saidNow["tc.docs.open"] = {
        activity: { id },
        pane: page.docs.me,
        at: Date.now() + (ask.n = (ask.n ?? 0) + 1),
      };
      await page.tick();
      await settle();
    };
  await ask("old");
  assert.equal(page.docs.activity.opened, "old");
  assert.ok(page.at("entry-old"), "its day is on the page");
  assert.ok(!page.at("entry-c"), "at the top, with the days after it a press away");
  await ask("shipped/older");
  assert.deepEqual([page.docs.activity.kind, page.docs.activity.opened], ["shipped", "older"]);
  assert.ok(page.at("entry-older"), "among its kind, too");
  const again = await open([
    ...SOME,
    ...[...Array(9)].map((_, i) => ({ id: `f${i}`, days: 10 + i })),
    { id: "old", days: 40 },
  ]);
  again.docs.activity.box.set_value("work");
  again.docs.activity.box.listeners.change({}, again.cx);
  again.docs.activity.ask("old", false, again.cx);
  await settle();
  assert.equal(again.docs.activity.opened, "old", "also while a search is reading that far");
  await ask("c");
  assert.ok(page.at("entry-c"), "one from this week is on the latest page");
  assert.equal(page.docs.activity.before, null);
  await ask("gone");
  assert.deepEqual(
    [page.docs.activity.opened, page.docs.activity.wanted],
    ["c", null],
    "one that's nowhere changes nothing",
  );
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
  assert.deepEqual(await type("NAV"), ["Work a12:00pmNav"]);
  assert.deepEqual(await type("decided yesterday"), ["Work b"]);
  assert.equal((await type("work")).length, 12, "what it finds isn't held to a week");
  const real = Date.now;
  Date.now = () => real() + 86400_000;
  try {
    assert.deepEqual(await type("yesterday"), [], "a page left open past midnight");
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
  saidNow["tc.docs.open"] = { activity: { id: "c" }, pane: page.docs.me, at: Date.now() + 1 };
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
  const page = await open([...Array(300)].map((_, i) => ({ id: `n${i}`, minutes: i / 60 }))),
    { activity } = page.docs;
  page.docs.showPage("activity", page.cx);
  activity.pick("shipped"); // One kind is every row, where a busy day has its first few.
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
  assert.equal(activity.stood.tops.at(-1), 32 * (300 + 2));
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
    return lines(page);
  };
  assert.deepEqual(await rows(sharing(["shop"])), ["Work c12:02pmOld", "Work b12:01pmExport", "Work a12:00pmNav"]);
  assert.deepEqual(await rows(sharing(["shop", "billing"])), [
    "Work c12:02pmOld",
    "Work b12:01pmExport in billing",
    "Work a12:00pmNav in shop",
  ]);
  assert.deepEqual(await rows(sharing(["shop", "billing"], "shop")), ["Work a12:00pmNav"]);
});

test("Activity has each session's name in plain words, as it has everywhere else", async () => {
  const page = await open([{ id: "a", by: "nav-flicker", repo: "shop" }], inProjects(null));
  page.docs.showPage("activity", page.cx);
  assert.match(lines(page).join(), /Nav flicker/);
  assert.doesNotMatch(lines(page).join(), /nav-flicker/);
});

test("Activity leaves out the project most of its rows share, and resting on the name says it", async () => {
  const some = ["a", "b", "c", "d"].map((id, i) => ({ id, minutes: i, by: `s${id}`, repo: "shop" })),
    page = await open([...some, { id: "e", minutes: 5, by: "export", repo: "billing" }], inProjects(null));
  page.docs.showPage("activity", page.cx);
  const said = lines(page).join();
  assert.match(said, /Export in billing/);
  assert.doesNotMatch(said, /in shop/);
  for (const id of ["a", "e"]) page.at(`entry-${id}-lit`).handlers.on_hover(true, page.cx);
  assert.match(page.at("entry-a-by").tip, /Sa.*in shop/s);
  assert.equal(page.at("entry-e-by").tip, undefined, "its row says it all");
});

test("a lane has the lines of all its projects, and Everyday those of none", async () => {
  const some = [
      { id: "a", by: "nav", repo: "shop" },
      { id: "b", minutes: 1, by: "export", repo: "billing" },
      { id: "c", minutes: 2, by: "old" },
      { id: "d", minutes: 3, by: "herdr", repo: "dotfiles" },
    ],
    told = { active: ["shop", "billing", "dotfiles"], of: {}, names: {}, spaces: {}, bare: ["Everyday"] },
    page = await open(some, { shared: { "tc.projects": told, "tc.projects.only": "Projects" } });
  page.docs.showPage("activity", page.cx);
  const show = (name) => {
    host.state.shared["tc.projects.only"] = name;
    return lines(page);
  };
  assert.deepEqual(show("Projects"), ["Work b12:01pmExport in billing", "Work a12:00pmNav in shop"]);
  assert.deepEqual(show("Everyday"), ["Work c12:02pmOld"]);
  assert.deepEqual(show("Setup"), ["Work d12:03pmHerdr"]);
  assert.deepEqual(show("dotfiles"), ["Work d12:03pmHerdr"], "a lane's only project is the lane");
  assert.equal(show(null).length, 4);
});

test("a draw looks a doc's project up without going through the log's links, also once an entry was added", async () => {
  const sharing = { shared: { "tc.projects": { active: ["shop", "billing"], of: {}, names: {}, spaces: {} } } },
    entry = { id: "a", by: "export", repo: "billing", links: ["~/docs/export/plan.md#start"] },
    page = await open([entry], sharing),
    { log } = page.docs.activity,
    doc = (name) => ({ path: `${page.home}/docs/${name}/plan.md`, key: name, title: name, at: 1 });
  let reads = 0;
  for (const one of log.entries) {
    const { links } = one;
    Object.defineProperty(one, "links", { get: () => (reads++, links) });
  }
  assert.equal(page.docs.projectOf(doc("export")), "billing");
  assert.equal(reads, 0);
  // Before the page has gone through a newer log it still finds what's in that.
  log.entries = [...log.entries, { ...log.entries[0], id: "b", repo: "shop", links: ["~/docs/nav/plan.md"] }];
  assert.equal(page.docs.projectOf(doc("nav")), "shop");
});

test("the log's stories and which project its docs are in share one short slice before the window has its turn", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const { docs } = await open([{ id: "a", by: "export", repo: "billing", links: ["~/docs/export/plan.md"] }]),
    { activity } = docs,
    [first] = activity.log.entries;
  // How long it goes on without a rest, and how often it rests, when every so many looks at an entry take a millisecond.
  const slices = async (looks) => {
    let n = 0,
      since = Date.now();
    const all = [],
      rest = () => {
        all.push(Date.now() - since);
        since = Date.now();
      },
      get = (one, key) => {
        if (++n % looks === 0) t.mock.timers.tick(1);
        return one[key];
      },
      entries = Array.from({ length: 600 }, (_, i) => new Proxy({ ...first, id: `e${i}` }, { get }));
    activity.log.ready = true;
    const { logged } = await activity.tell({ ...activity.log, entries }, { sleep: async () => rest() });
    rest();
    assert.equal(logged.of.size, 1);
    return all;
  };
  assert.deepEqual(await slices(Infinity), [0], "it doesn't rest when nothing takes long");
  // Its stories sort all there is in one go, which so many looks make the longest. What's after that is where the two meet.
  const all = await slices(260),
    after = all.slice(all.indexOf(Math.max(...all)) + 1);
  assert.ok(after.length && Math.max(...after) <= 8, all.join());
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
    return lines(page);
  };
  assert.deepEqual(await rows(null), ["Work b12:01pmExport in billing", "Work a12:00pmNav in shop"]);
  assert.deepEqual(await rows("shop"), ["Work a12:00pmNav"]);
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

test("the search folded with nothing typed leaves the day you're on, and folding it any way gives the page the keyboard", async () => {
  const page = await open([...SOME, ...[...Array(9)].map((_, i) => ({ id: `f${i}`, days: 10 + i }))]),
    { docs, cx } = page,
    { activity } = docs;
  let handed = 0;
  docs.handle.focus = () => handed++;
  docs.showPage("activity", cx);
  await page.click("activity-earlier");
  const { dayAt } = activity,
    key = (keystroke) => docs.key({ key: keystroke.split("-").at(-1), keystroke }, cx);
  assert.ok(dayAt);
  handed = 0;
  key("ctrl-f");
  key("escape");
  assert.deepEqual([activity.dayAt, handed, Boolean(page.at("activity-find-open"))], [dayAt, 1, true]);
  await page.click("activity-find-open");
  activity.box.set_value("zebra");
  activity.box.listeners.change({}, cx);
  await settle();
  handed = 0;
  await page.click("activity-find-clear");
  assert.deepEqual([activity.query, handed, Boolean(page.at("activity-find-open"))], ["", 1, true]);
  assert.equal(activity.dayAt, dayAt, "and a search leaves you on it too");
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

// A day with twelve pieces of work: five in the Inbox by one session each, one asked for and with a pick, and the rest in Docs.
const CROWDED = [
  ...[...Array(5)].map((_, i) => ({ id: `i${i}`, minutes: i, by: `in-${i}`, title: `The Inbox does ${i}` })),
  ...[...Array(7)].map((_, i) => ({ id: `d${i}`, minutes: 10 + i, by: `doc-${i}`, title: `A doc shows ${i}` })),
  ...[
    {
      id: "ask-3",
      ask: "working",
      asked: noon(1).toISOString(),
      title: "Answer without leaving the Inbox",
      by: "in-0",
    },
    { id: "ask-3", ask: "live", asked: noon(1).toISOString(), more: "Each question has its own Send", minutes: 30 },
  ].map((line) => ({ title: undefined, ...line, kind: undefined })),
  {
    ...{ id: "q", kind: "decided", by: "in-0", minutes: 20, title: "31a: Below. Where does Send go?" },
    more: "31. Where does Send go? Picked a, below. Over b, beside.",
    answers: [{ id: "31", key: "s", title: "Where does Send go?", pick: "a", says: "below", why: "It never moves." }],
  },
  { ...{ id: "summary-1", kind: undefined, title: undefined, minutes: 40 }, summary: { now: "The Inbox was redone" } },
];

test("moving a busy day keeps an earlier open report in sight even under Show more", async () => {
  const page = await open(CROWDED.map((e) => (e.id === "d0" ? { ...e, report: "2026-12-19-c.md" } : e)));
  for (const id of ["d0", "i4"]) {
    page.docs.takes({ activity: { id } }, page.cx);
    await settle();
    await page.read();
  }
  assert.ok(page.at("entry-d0-body"));
  const other = await page.again();
  other.docs.takes({ activity: page.docs.activity.place() }, other.cx);
  await settle();
  other.draw();
  await other.read();
  assert.ok(other.at("entry-d0-body"));
});

test("a busy day has its stories by the part of the app, with the day in a few words on top, and the rest a press away", async () => {
  const page = await open(CROWDED);
  page.docs.showPage("activity", page.cx);
  const [summary, ...rows] = lines(page);
  assert.equal(summary, "The Inbox was redone");
  assert.deepEqual(rows, [
    "Inbox5",
    "Each question has its own Send12:20pmIn 0Where does Send go?Below",
    // Only the first says whose it is.
    "The Inbox does 412:04pm",
    "The Inbox does 312:03pm",
    "Show 2 more",
    "Docs7",
    "A doc shows 612:16pmDoc 6",
    "A doc shows 512:15pm",
    "A doc shows 412:14pm",
    "Show 4 more",
  ]);
  const [more] = findAll(page.at("activity-list"), (n) => /^activity-more-.*Inbox$/.test(n.elementId ?? ""));
  more.handlers.on_click({}, page.cx);
  await settle();
  const shown = () => lines(page).filter((line) => /The Inbox does|its own Send/.test(line)).length;
  assert.equal(shown(), 5);
  const [fewer] = findAll(page.at("activity-list"), (n) => /^activity-more-.*Inbox$/.test(n.elementId ?? ""));
  assert.equal(text(fewer), "Show fewer");
  fewer.handlers.on_click({}, page.cx);
  await settle();
  assert.equal(shown(), 3);
  await page.click("activity-kind-decided");
  assert.deepEqual(lines(page), ["Where does Send go?12:20pmIn 0Belowover besideIt never moves."]);
});

// The rows of a day with two stories, so it has headings only when it's crowded.
const PICKED = (question, says, more = {}) => [
  { id: "s", by: "nav", title: "The strip on top", minutes: 5 },
  {
    ...{ id: "p", kind: "decided", by: "nav", minutes: 3, title: `4a: ${says}. ${question}`, ...more },
    answers: [{ id: "4", key: "k", title: question, pick: "a", says }],
  },
];

test("a long question is cut before its pick, and a pick with no room beside it has its own line, never cut", async () => {
  const long =
      "Does finished work push by itself after a third review, once everything the review found is fixed and tested?",
    says =
      "Yes, once each finding has a test that failed before its fix and one revert takes the whole of it off again";
  for (const width of [1400, 420]) {
    const page = await open(PICKED(long, says), { width });
    page.docs.showPage("activity", page.cx);
    const row = page.at("entry-s-box") ?? page.at("activity-list"),
      words = seen(row);
    assert.ok(words.indexOf("Does finished") < words.indexOf("Yes, once"), "the question first");
    assert.ok(seen(row).replace(/\s/g, "").includes(says.replace(/\s/g, "")), `the whole pick at ${width}`);
  }
});

test("a question asked again in a story has one line, as it was answered last", async () => {
  const pick = (id, minutes, number, says) => ({
    ...{ id, minutes, kind: "decided", by: "nav", title: `${number}a: ${says}. Which strip?` },
    answers: [{ id: number, key: `k${number}`, title: "Which strip?", pick: "a", says }],
  });
  const page = await open([
    { id: "s", by: "nav", title: "The strip on top", minutes: 5 },
    pick("p1", 1, "4", "Two rows"),
    pick("p2", 9, "8", "One row"),
  ]);
  page.docs.showPage("activity", page.cx);
  assert.deepEqual(lines(page), ["The strip on top12:09pmNavWhich strip?One row"]);
});

test("a reason stays unless it's the pick's own words cut short", async () => {
  const row = async (says, why) => {
    const page = await open([
      {
        ...{ id: "p", kind: "decided", by: "nav", title: `4a: ${says}. Fold them?` },
        answers: [{ id: "4", key: "k", title: "Fold them?", pick: "a", says, why }],
      },
    ]);
    page.docs.showPage("activity", page.cx);
    return lines(page).at(-1);
  };
  assert.match(await row("No", "Nobody folds them, and it costs a click"), /Nobody folds them/);
  assert.match(await row("Keep it", "Keep it, since the old one breaks"), /since the old one breaks/);
  const cutShort = await row(
    "Skip a result that says it isn't a denial, and test both",
    "Skip a result that says it isn't…",
  );
  assert.ok(!cutShort.includes("isn't…"), cutShort);
});

test("on a tight page a long name leaves the time its room", async () => {
  const page = await open([{ id: "a", by: "activity-row-order-with-a-very-long-name-indeed" }], { width: 340 });
  page.docs.showPage("activity", page.cx);
  const most = style(page.at("entry-a-by"), "max_w");
  assert.ok(most > 60 && most <= 340 - 2 * 24 - 26 - 60, String(most));
  assert.equal(style(page.at("entry-a-by"), "text_ellipsis_middle"), undefined);
  page.at("entry-a-lit").handlers.on_hover(true, page.cx);
  assert.ok(page.at("entry-a-by").tipLayer);
});

test("a row whose name changes is measured again", async () => {
  const page = await open([{ id: "a", by: "", repo: "shop" }]);
  page.docs.showPage("activity", page.cx);
  const { activity } = page.docs,
    drawn = () => (page.draw(), activity.drawnAs.get("entry-a"));
  const before = drawn();
  assert.ok(before);
  write(page.home, [{ id: "a", by: "nav", repo: "shop" }]);
  await activity.log.load(page.cx);
  activity.list = null;
  assert.match(lines(page).join("\n"), /Nav/);
  assert.notEqual(drawn(), before);
});

test("how much more there is to a story goes before its line wraps", async () => {
  const asks = (more) =>
    [1, 2].map((n) => ({
      ...{ id: `ask-${n}`, kind: undefined, title: `Ask ${n}`, ask: "live", minutes: 30, by: "nav", more },
      asked: noon(1).toISOString(),
    }));
  const rows = async (more) => {
    const page = await open(asks(more));
    page.docs.showPage("activity", page.cx);
    return lines(page).join("\n");
  };
  assert.match(await rows("Pages open at once. The bars fade out."), /The bars fade out, and 1 more request done/);
  const long =
    "Pages are quick. Every page opens at once with bars where its words will be, and they fade out as the words come in on each of them";
  assert.ok(!(await rows(long)).includes("1 more request"));
});

test("a day's small things are one line at its end, which opens to a row each", async () => {
  const ask = (n, title, ended, minutes, more = "", links = []) => ({
      ...{ id: `ask-${n}`, kind: undefined, title, ask: ended, by: `s${n}`, minutes, more, links },
      asked: noon(1).toISOString(),
    }),
    page = await open([
      ask(1, "Make the USB drive work", "done", 1, "It's FAT32 now."),
      ask(2, "Mute one agent", "live", 2),
      ask(3, "Can oat milk be frozen?", "answered", 3, "Yes, for six months."),
      ask(4, "Compare phone plans", "done", 4, "", ["https://example.com/plans"]),
    ]);
  page.docs.showPage("activity", page.cx);
  const says = () => lines(page).map((line) => line.replace(/\d+:.*$/, ""));
  assert.deepEqual(says(), [
    "Compare phone plans",
    "Mute one agent",
    "2 small thingsCan oat milk be frozen?\u2003Make the USB drive work",
  ]);
  const [{ elementId: id }] = findAll(page.draw(), (n) => /^activity-small-[-\d]+$/.test(n.elementId ?? ""));
  await page.click(id);
  assert.deepEqual(says().slice(2), ["2 small things", "Can oat milk be frozen?", "Make the USB drive work"]);
  await page.click(id);
  assert.equal(says().length, 3);
  const { activity } = page.docs;
  activity.toStory(
    activity.told().stories.find(({ asks }) => asks[0].id === "ask-1"),
    page.cx,
  );
  assert.equal(says().length, 5, "one opened from elsewhere is in sight");
  // What one session answered is one row, so it's one of the small things too.
  const twice = await open([
    { ...ask(1, "Can oat milk be frozen?", "answered", 1, "Yes."), by: "nav" },
    { ...ask(2, "Can soy milk?", "answered", 2, "Yes."), by: "nav" },
    ask(3, "Which key opens the search?", "answered", 3, "Ctrl+K."),
  ]);
  twice.docs.showPage("activity", twice.cx);
  assert.match(lines(twice).join("\n"), /^2 small things/);
});

test("a request that ended with nothing shipped is copied for a chat as one that's done", async () => {
  const asked = noon(1).toISOString(),
    { docs, cx, draw, at, click, went } = await open([
      { id: "ask-1", kind: undefined, title: "Read the font docs", ask: "working", minutes: 1, asked, by: "nav" },
      {
        ...{ id: "ask-1", kind: undefined, title: undefined, ask: "done", asked, minutes: 5 },
        more: "The new one has no italics",
      },
    ]);
  docs.showPage("activity", cx);
  const [{ elementId: row }] = findAll(draw(), (n) => /^entry-[^/]*\/nav$/.test(n.elementId ?? ""));
  await click(row);
  // The button goes after the title's last word, once Herdr has said where that is.
  for (let i = 0; i < 3; i++)
    for (const part of findAll(draw(), (n) => n.elementId?.startsWith(`${row}-copy|`) && n.handlers.on_size_change))
      part.handlers.on_size_change({ width: 100, height: 20 }, cx);
  at(`${row}-copy`).handlers.on_click({}, { ...cx, spawn() {} }); // It says "Copied" for a while after, which no test waits for.
  const [[how, words]] = went;
  assert.equal(how, "copy");
  assert.match(words, /^Read the font docs\nThe new one has no italics/);
  assert.match(words, /nav, done \d+\/\d+ at 12:05pm/);
});

test("a decision written down with no question wraps, since it's a pick, and is never cut", async () => {
  const title =
      "Pictures are shown by reading them, and sent as a file only while you're on your phone or ask for one by name",
    page = await open([
      { id: "s", by: "nav", title: "The strip on top", minutes: 5 },
      { id: "p", by: "nav", kind: "decided", title, minutes: 3 },
    ]);
  page.docs.showPage("activity", page.cx);
  const [held] = findAll(page.at("activity-list"), (n) => kids(n)[0] === title);
  assert.ok(held);
  assert.ok(!style(held, "truncate"));
});

test("a press on something its kind's list leaves out opens it among all of them", async () => {
  const page = await open([
    {
      ...{ id: "back", by: "nav", kind: "decided", title: "Which strip?", minutes: 2 },
      answers: [{ id: "9", key: "k9", title: "Which strip?", back: true, note: "bigger" }],
    },
    { id: "one", by: "nav", title: "The strip on top", minutes: 5, links: ["https://github.com/a/b/commit/abcdef1"] },
    { id: "won", by: "nav", kind: "wrong", title: "The build failed", minutes: 6 },
  ]);
  page.docs.showPage("activity", page.cx);
  const { activity } = page.docs;
  activity.ask("decided/back", false, page.cx);
  assert.equal(activity.kind, null, "a question sent back isn't among those you decided");
  assert.match(lines(page).join(), /Which strip\?/);
  activity.ask("wrong/won", false, page.cx);
  assert.equal(activity.kind, "wrong");
});

test("a row with nobody's name and nothing more to say is one line", async () => {
  const page = await open([{ id: "b" }]);
  page.docs.showPage("activity", page.cx);
  assert.deepEqual(lines(page), ["Work b12:00pm"]);
});

test("under a part's heading a question leaves that part out, and on a quiet day it says it", async () => {
  const pick = {
    ...{ id: "z", kind: "decided", minutes: 50, title: "9a: Bars. Inbox: which card?" },
    answers: [{ id: "9", key: "z", title: "Inbox: which card?", pick: "a", says: "Bars" }],
  };
  const busy = await open([...CROWDED, pick]);
  busy.docs.showPage("activity", busy.cx);
  assert.match(lines(busy).join("\n"), /^Which card\?12:50pm/m);
  const quiet = await open([pick]);
  quiet.docs.showPage("activity", quiet.cx);
  assert.match(lines(quiet).join("\n"), /^Inbox: which card\?12:50pm/m);
});

test("a place's count and what it folds away are drawn again as they change", async () => {
  const asks = [...Array(3)].map((_, i) => ({
    ...{ id: `ask-${i + 1}`, kind: undefined, title: `Ask ${i} of the Inbox`, ask: "live", minutes: 30 },
    ...{ asked: noon(1).toISOString(), by: `in-${i}` },
  }));
  const page = await open([...CROWDED.filter(({ id }) => /^[id]\d$/.test(id)), ...asks]);
  const after = [];
  page.cx.timer.after = (_ms, then) => void after.push(then);
  const settled = () => {
    page.draw();
    for (const then of after.splice(0)) then(page.cx);
  };
  const stale = keepRows(page.cx, page.docs.activity.views, settled);
  page.docs.showPage("activity", page.cx);
  assert.deepEqual(stale(), []);
  assert.ok(page.docs.activity.views.views.size, "its rows are kept");
  assert.match(lines(page).join("\n"), /Inbox5[^]*2 more/);
  write(page.home, [{ id: "new", minutes: 9, by: "in-9", title: "The Inbox does a new thing" }]);
  await page.docs.activity.log.load(page.cx);
  assert.deepEqual(stale(), []);
  assert.match(lines(page).join("\n"), /Inbox6[^]*3 more/);
});

test("with one project shown, a session's work there is on the page, though it was in another one since", async () => {
  const page = await open(
    [
      { id: "a", by: "nav", repo: "shop", minutes: 1, title: "Shop work" },
      { id: "b", by: "nav", repo: "billing", minutes: 9, title: "Billing work" },
    ],
    {
      shared: {
        "tc.projects": { active: ["shop", "billing"], of: {}, names: {}, spaces: {} },
        "tc.projects.only": "shop",
      },
    },
  );
  page.docs.showPage("activity", page.cx);
  assert.deepEqual(lines(page), ["Shop work12:01pmNav"]);
});

test("a question with no number that's answered again is listed as it stands now", async () => {
  const answer = (id, days, letter, says) => ({
    ...{ id, days, kind: "decided", by: "nav", title: `${says}. Which card?` },
    answers: [{ key: "k", title: "Which card?", pick: letter, says }],
  });
  const page = await open([answer("1", 3, "a", "One ring"), answer("2", 1, "b", "Bars")]);
  page.docs.showPage("activity", page.cx);
  assert.deepEqual(lines(page), ["Which card?12:00pmNavBars"]);
});

test("two questions with no number, answered together, are each their own in Decided", async () => {
  const page = await open([
    { id: "s", by: "nav", days: 2 },
    {
      ...{ id: "E", kind: "decided", by: "nav", title: "X; Y", more: "First? Picked a, x.\nSecond? Picked a, y." },
      answers: ["First", "Second"].map((title, i) => ({ key: `k${i}`, title: `${title}?`, pick: "a", says: "xy"[i] })),
    },
  ]);
  page.docs.showPage("activity", page.cx);
  await page.click("activity-kind-decided");
  assert.deepEqual(lines(page), ["First?12:00pmNavX", "Second?12:00pmNavY"]);
  const { keys } = page.docs.activity.listed();
  assert.equal(new Set(keys).size, keys.length);
});

test("the sidebar opens a story at an entry in it, also one its place had folded away", async () => {
  const page = await open(CROWDED),
    ask = async (id) => {
      saidNow["tc.docs.open"] = {
        activity: { id },
        pane: page.docs.me,
        at: Date.now() + (ask.n = (ask.n ?? 0) + 1),
      };
      await page.tick();
      await page.read();
    };
  await ask("d0");
  assert.match(lines(page).join("\n"), /A doc shows 0/);
  page.docs.activity.told().stories.forEach((story, i) => Object.assign(story, { place: `zone ${i}` }));
  page.docs.activity.wide.clear();
  await ask("d0");
  assert.match(lines(page).join("\n"), /Everything else12[^]*A doc shows 0/, "places with one story share a heading");
  page.docs.activity.heights.set("head", 200).set("foot", 3000);
  page.after.length = 0;
  page.docs.activity.anchor = null;
  await ask("q");
  page.draw();
  page.after.splice(0).forEach((fn) => fn(page.cx));
  assert.equal(page.docs.activity.anchor?.top, 200, "and scrolls to it, though the story goes by another name");
  const told = lines(page).find((line) => line.startsWith("Each question has"));
  for (const words of [
    "Answer without leaving the Inbox",
    "You decided",
    "It never moves.",
    "Went live",
    "The Inbox does 0",
  ])
    assert.ok(told.includes(words), `${words} in ${told}`);
});

test("a place with one more than it shows at first shows that one, since a button would take its room", async () => {
  const page = await open(CROWDED.filter(({ id }) => id !== "i4"));
  page.docs.showPage("activity", page.cx);
  const rows = lines(page);
  assert.deepEqual(rows.slice(rows.indexOf("Inbox4") + 4, rows.indexOf("Inbox4") + 6), [
    "The Inbox does 112:01pm",
    "Docs7",
  ]);
});

test("a session's name finds each thing it did, also where a request has that word", async () => {
  const asked = { asked: noon(1).toISOString(), by: "nav", kind: undefined, title: undefined };
  const page = await open([
    { ...asked, id: "ask-3", ask: "working", title: "The nav flickers" },
    { id: "s", by: "nav", title: "It waits for the session", minutes: 5 },
    { id: "w", by: "nav", kind: "wrong", title: "The menu went blank", minutes: 6 },
    { id: "d", by: "nav", kind: "decided", title: "Fix how it flickers before the menu", minutes: 4 },
    { ...asked, id: "ask-3", ask: "live", minutes: 7 },
  ]);
  page.docs.showPage("activity", page.cx);
  const type = async (words) => {
    page.docs.activity.box.set_value(words);
    page.docs.activity.box.listeners.change({}, page.cx);
    await settle();
    return lines(page).slice(1);
  };
  const found = (await type("nav")).join("\n");
  assert.match(found, /The menu went blank[^]*It waits for the session/);
  // The request's story stands for what's in it, till you pick a kind.
  const story = await type("flickers");
  assert.match(story.join("\n"), /^It waits for the session/);
  assert.equal(story.length, 1);
  assert.equal(page.docs.activity.listed().all.length, 1, "which is counted once");
  page.docs.activity.pick("decided");
  assert.match((await type("flickers")).join("\n"), /^Fix how it flickers/);
});

test("a day's few words are a headline with the rest under it, and are gone once bigger things went live after them", async () => {
  const words = "Your answers go out by themselves. Files open twice as fast.",
    said = (minutes) => ({
      ...{ id: "summary-1", kind: undefined, title: undefined, minutes },
      summary: { now: words, next: "The Mac" },
    }),
    // One session with three requests, all live.
    big = (by, minutes, first) =>
      [first, first + 1, first + 2]
        .flatMap((n) => [
          { id: `ask-${n}`, ask: "working", asked: noon(1).toISOString(), title: `Ask ${n}`, by },
          { id: `ask-${n}`, ask: "live", asked: noon(1).toISOString(), more: `Done ${n}`, minutes },
        ])
        .map((line) => ({ title: undefined, ...line, kind: undefined })),
    small = Array.from({ length: 5 }, (_, i) => ({ id: `s${i}`, title: `Thing ${i}`, by: `w${i}`, minutes: 2 })),
    top = async (...lines) => {
      const page = await open([...small, ...lines.flat()].map((line) => ({ days: 0, ...line })));
      page.docs.showPage("activity", page.cx);
      return findAll(page.at("activity-list"), (n) => /^headline-/.test(n.elementId ?? ""))[0];
    };
  const headline = await top(said(20), big("one", 30, 1)),
    [title, rest] = ["Your answers go out by themselves", "Files open twice as fast."].map((says) =>
      findAll(headline, (n) => text(n) === says).at(0),
    );
  assert.ok(style(title, "text_size") > style(rest, "text_size"));
  assert.match(text(headline), /fast\.NextThe Mac$/);
  assert.equal(await top(said(20), big("one", 30, 1), big("two", 31, 4)), undefined);
});

// A line with a day's recap. It's written that night, or `minutes` from noon.
const RECAP = {
  theme: "Invoices got their totals right",
  happened: "Rounding was off by a cent. The first fix broke the list, and the second one held.",
  highlights: [
    { says: "Every total adds up", link: "a" },
    { says: "The list sorts by date", link: "ask-4" },
    { says: "How rounding works now", link: "/home/me/docs/round/plan.md" },
    { says: "Out in 2.1", link: "https://example.test/2.1" },
    { says: "Something long gone", link: "gone" },
  ],
};
const recapped = (days, summary = RECAP, minutes = 700) => ({
  ...{ id: `summary-${days}`, kind: undefined, title: undefined, day: dayName(days), days, minutes },
  summary,
});
const SORTED = ["working", "live"].map((ask, minutes) => ({
  ...{ id: "ask-4", kind: undefined, title: "Sort the list", asked: noon(1).toISOString(), by: "side", days: 1 },
  ...{ ask, minutes: minutes * 9, more: ask === "live" ? "It sorts by date" : undefined },
}));

test("a past day opens with its recap, whose highlights lead to its stories, a doc and the web", async () => {
  const page = await open([
      { id: "a", by: "nav", title: "Totals add up", minutes: 5 },
      { id: "b", by: "docs", title: "The menu closes", minutes: 20 },
      ...SORTED,
      recapped(1),
      { id: "old", days: 2, by: "nav" },
    ]),
    { activity } = page.docs;
  page.docs.showPage("activity", page.cx);
  const [top, ...rows] = lines(page);
  assert.match(top, /^Invoices got their totals rightWritten 11:40pmRounding was off by a cent\./);
  for (const { says } of RECAP.highlights) assert.ok(top.includes(says), says);
  assert.equal(rows.length, 3, "over the list that was there");
  const press = (n) => page.click(`recap-${dayName(1)}-${n}`);
  await press(1);
  assert.ok(activity.told().stories.some((one) => activity.isOpen(one) && one.by === "side"));
  assert.match(text(page.at("activity-list")), /Invoices got their totals right/, "on the same day");
  await press(3);
  assert.deepEqual(page.went.at(-1), ["open", "https://example.test/2.1"]);
  assert.equal(page.at(`recap-${dayName(1)}-4`).handlers.on_click, undefined, "nowhere to go is only words");
  await page.click("activity-kind-shipped");
  assert.doesNotMatch(text(page.at("activity-list")), /Invoices got/, "one kind is a plain list");
});

test("a highlight isn't said again by the row right under the recap", async () => {
  const page = await open([{ id: "a", by: "nav", title: "Totals add up", minutes: 5 }, ...SORTED, recapped(1)]);
  page.docs.showPage("activity", page.cx);
  const [top, first] = lines(page);
  assert.match(first, /^Sort the list/);
  assert.doesNotMatch(top, /The list sorts by date/);
  assert.match(top, /Every total adds up/);
});

test("a highlight about what broke has that mark, though its story ended well", async () => {
  const page = await open([
    { id: "broke", kind: "wrong", by: "nav", title: "Totals were off", minutes: 5 },
    { id: "fix", by: "nav", title: "Totals add up", minutes: 9 },
    { id: "b", by: "docs", title: "The menu closes", minutes: 20 },
    recapped(1, { ...RECAP, highlights: ["broke", "fix"].map((link) => ({ says: link, link })) }),
  ]);
  page.docs.showPage("activity", page.cx);
  const { activity } = page.docs,
    { recap } = activity.saysOf(dayName(1));
  assert.deepEqual(
    activity.recapOf(recap, []).highlights.map(({ kind }) => kind),
    ["wrong", "shipped"],
  );
});

test("a day with a recap and nothing in its list doesn't say that nothing happened", async () => {
  const page = await open([{ id: "a", days: 2 }, recapped(1, { theme: "A day of rest" })]);
  page.docs.activity.goDay(noon(1).getTime(), page.cx);
  page.docs.showPage("activity", page.cx);
  assert.deepEqual(lines(page), ["A day of restWritten 11:40pm"]);
});

test("the week and the month say a day by its recap, a press on the week's words unfolds who worked when, and one on its name goes to that day", async () => {
  const page = await open([
    { id: "a", by: "nav", title: "Totals add up", minutes: 5 },
    { id: "b", by: "docs", title: "The menu closes", minutes: 20 },
    { ...recapped(1), days: 0, minutes: 0 }, // Written the day after.
    { id: "c", days: 2, by: "nav", title: "The bar is calm" },
  ]);
  page.docs.showPage("activity", page.cx);
  await page.click("activity-view-week");
  page.draw();
  const { calendar } = page.docs.activity,
    said = calendar.said.get(dayName(1));
  assert.deepEqual(
    [said.lead, said.things, said.counts],
    [[RECAP.theme], RECAP.highlights.slice(0, 2).map(({ says }) => says), "2 shipped"],
  );
  assert.equal(calendar.month.days().get(dayName(1)).says, RECAP.theme);
  assert.deepEqual(calendar.said.get(dayName(2)).lead, ["The bar is calm"], "one with none is as it was");
  const opens = calendar.said.get(dayName(1)).opens;
  await page.click(`activity-to-${dayName(1)}`);
  assert.equal(calendar.view, opens ? "week" : "day");
  calendar.view = "week";
  page.draw();
  await page.click(`activity-on-${dayName(1)}`);
  assert.equal(text(page.at("activity-date-button")), "Yesterday");
  assert.match(lines(page)[0], /^Invoices got their totals right/);
});

test("a short row still titled with your question says what came of it", async () => {
  const live = (n, title, more, by, minutes) =>
      [
        { ask: "working", title },
        { ask: "live", more, minutes },
      ].map((line) => ({
        ...{ id: `ask-${n}`, kind: undefined, title: undefined, asked: noon(1).toISOString(), by },
        ...line,
      })),
    page = await open([
      ...CROWDED,
      ...live(8, "Is the Inbox's lint setup the best?", "It wasn't: it catches 35 of 40 now.", "lint", 19),
    ]);
  page.docs.showPage("activity", page.cx);
  assert.ok(
    lines(page).includes("Is the Inbox's lint setup the best?12:19pmIt wasn't: it catches 35 of 40 now"),
    lines(page).join("\n"),
  );
});

test("a quiet day has no summary and no places, and search finds what was asked and why it was picked", async () => {
  const page = await open(CROWDED.filter(({ id }) => !/^(?:i[1-4]|d[1-6])$/.test(id)));
  page.docs.showPage("activity", page.cx);
  assert.equal(lines(page).length, 2, "a row for each of its two stories");
  const type = async (words) => {
    page.docs.activity.box.set_value(words);
    page.docs.activity.box.listeners.change({}, page.cx);
    await settle();
    return lines(page).slice(1);
  };
  assert.match((await type("never moves")).join(), /^Where does Send go\?/);
  assert.match((await type("31a")).join(), /^Where does Send go\?/);
  const story = /^Each question has its own Send12:20pmIn 0/;
  for (const words of ["without leaving", "LEAVING inbox answer", "own send", "leaving in-0 yesterday"]) {
    const found = await type(words);
    assert.equal(found.length, 1, words);
    assert.match(found[0], story, "a request's words find its story, which nothing in it says");
  }
  const [first, ...others] = await type("inbox");
  assert.match(first, story, "also where one thing in it says the same");
  assert.deepEqual(others, [], "which isn't listed beside it");
  assert.match((await type("answer shows")).join("\n"), /^Each question has.*\nA doc shows 0/, "in the order of time");
  assert.equal((await type("in-0")).length, 2, "whose name it is finds each thing they did, as before");
});

test("search keeps a story without a request when only its entries together match", async () => {
  const page = await open([
    { id: "a", by: "nav", title: "Zebra menu" },
    { id: "b", by: "nav", kind: "decided", minutes: 1, title: "Gondola color?" },
  ]);
  page.docs.showPage("activity", page.cx);
  const type = async (words) => {
    page.docs.activity.search(words, page.cx);
    await settle();
    return lines(page).slice(1); // Past the day.
  };
  const change = await type("zebra");
  assert.equal(change.length, 1);
  assert.match(change[0], /^Zebra menu/);
  assert.doesNotMatch(change[0], /Gondola/);
  assert.match((await type("gondola")).join(), /^Gondola color\?/);
  for (const query of ["zebra gondola", "menu color"]) {
    const rows = await type(query);
    assert.equal(rows.length, 1, query);
    assert.match(rows[0], /^Zebra menu.*Gondola color\?/);
  }
});

test("search finds any form of a word and a slip, marks it, and says the line that has it", async () => {
  const page = await open([
    {
      id: "a",
      by: "tax",
      title: "Invoices add the tax",
      more: "A total was off by a cent.\nThe rounding held.",
      days: 3,
    },
    { id: "b", by: "nav", title: "The menu closes by itself", days: 2 },
    { id: "c", by: "nav", title: "An invoice can be sent twice", days: 1 },
  ]);
  page.docs.showPage("activity", page.cx);
  const { activity } = page.docs,
    list = () => page.at("activity-list");
  const type = async (words) => {
    activity.box.set_value(words);
    activity.box.listeners.change({}, page.cx);
    await settle();
    return activity.listed().all.map(({ id }) => id);
  };
  const marked = () => findAll(list(), (n) => style(n, "rounded") === 4 && style(n, "bg") && text(n)).map(text);
  assert.deepEqual(await type("invoicing"), ["c", "a"]);
  assert.deepEqual(marked(), ["invoice", "Invoices"]);
  assert.deepEqual(await type("invocie"), ["c", "a"], "a slip");
  assert.deepEqual(await type("rounded"), ["a"]);
  assert.match(text(list()), /The rounding held\./);
  assert.deepEqual(marked(), ["rounding"]);
  assert.doesNotMatch(text(list()), /Nothing has all/);
  assert.deepEqual(await type("rounding menus zeppelin"), ["b", "a"]);
  assert.match(text(list()), /Nothing has all of these words\. These have the most of them\./);
});

test("search finds what you asked that was only answered, by its words and by the answer", async () => {
  const its = { kind: undefined, ask: "answered", asked: noon(1).toISOString() },
    page = await open([
      { ...its, id: "ask-1", by: "tea", title: "Can oat milk be frozen?", more: "Yes, for six months." },
      { ...its, id: "ask-2", by: "keys", minutes: 2, title: "Which key opens the search?", more: "Ctrl+K." },
    ]);
  page.docs.showPage("activity", page.cx);
  for (const words of ["milks", "month"]) {
    page.docs.activity.box.set_value(words);
    page.docs.activity.box.listeners.change({}, page.cx);
    await settle();
    assert.match(lines(page).slice(1).join("\n"), /^Can oat milk be frozen\?[^\n]*$/, words);
  }
});

// Activity on a computer that takes `r` ms for each row, where a draw past 50ms is stopped, as Herdr does it.
async function slowly(r, use) {
  const many = Array.from({ length: 150 }, (_, i) => ({ id: `e${i}`, days: 1 + (i % 3), minutes: i % 60, by: "nav" })),
    { docs, cx } = await open(many, { height: 800 }),
    { activity } = docs,
    clock = Date.now,
    { row } = activity,
    waits = [];
  let now = clock(),
    until = Infinity,
    asked = true;
  activity.pieces.ahead = 0.25;
  docs.showPage("activity", cx);
  activity.pick("shipped");
  const scroll = docs.scrolls.get("activity");
  Object.assign(scroll, { viewport: 900, content: 1e5 });
  cx.timer.after = (_ms, fn) => waits.push(fn);
  cx.notify = (one) => void (asked ||= !one);
  // A draw of the page, or null where it was stopped, then what comes after one.
  const draw = () => {
    asked = false;
    until = now + 50;
    let list = null;
    try {
      list = find(docs.render(cx), "activity-list");
    } catch (e) {
      if (e.message !== "stopped") throw e;
    }
    until = Infinity;
    for (const line of findAll(list ?? {}, (n) => /^line-/.test(n.elementId ?? "")))
      line.handlers.on_size_change?.({ height: 32 }, cx);
    now += 16;
    for (const fn of waits.splice(0)) fn(cx);
    return list;
  };
  const speed = (ms) => {
    activity.row = function (...of) {
      now += ms;
      if (now > until) throw new Error("stopped");
      return row.apply(this, of);
    };
  };
  speed(r);
  Date.now = () => now;
  host.slow = true;
  try {
    return use({ activity, scroll, draw, speed, asked: () => asked });
  } finally {
    Date.now = clock;
    host.slow = false;
  }
}

test("on a slow computer no draw of Activity is stopped, and it comes to rest", async () => {
  for (const r of [0.8, 1.2, 2.5])
    await slowly(r, ({ draw, asked }) => {
      let draws = 0;
      while (asked() && draws++ < 400) assert.ok(draw(), `draw ${draws} at ${r}ms a row`);
      assert.ok(!asked(), `at rest at ${r}ms a row`);
    });
});

test("rows that wait for their draw keep their room on Activity, so a jump far down it lands where it was sent", async () =>
  slowly(0, ({ activity, scroll, draw, speed }) => {
    for (let i = 0; i < 20; i++) draw();
    speed(1.2);
    scroll.y = 4050;
    const tall = (n) => {
      const id = n.elementId ?? "";
      if (id.startsWith("line-")) return 32;
      if (id === "unseen") return 0;
      return style(n, "h") ?? kids(n).reduce((sum, one) => sum + tall(one), 0);
    };
    assert.equal(tall(draw()), activity.stood.tops.at(-1));
  }));

test("on its page the line goes over what you've seen, stays while you read, and goes with a filter on", async () => {
  const at = noon(1, 1).getTime() + 30_000,
    now = Date.now();
  globalThis.tcSince ??= { state: null, spot: "", moved: 0 };
  globalThis.tcSince.state = { seen: now, visit: now, line: at };
  const page = await open(SOME, { window: { platform: "macos", visible: true, active: true } });
  page.docs.showPage("activity", page.cx);
  const words = () => lines(page).slice(0, 3);
  assert.deepEqual(words(), ["Work c12:02pmin app", "New since yesterday at 12:01pm", "Work b12:01pm"]);
  // Someone who's there again makes it old news, but not under the eyes of who's reading.
  globalThis.tcSince.state = { ...globalThis.tcSince.state, line: null };
  assert.deepEqual(words(), ["Work c12:02pmin app", "New since yesterday at 12:01pm", "Work b12:01pm"]);
  await page.click("activity-kind-shipped");
  assert.doesNotMatch(lines(page).join(), /New since/);
  await page.click("activity-kind-shipped");
  page.docs.showPage("docs", page.cx);
  page.draw();
  page.docs.showPage("activity", page.cx);
  assert.doesNotMatch(lines(page).join(), /New since/, "the next visit has none");
  globalThis.tcSince.state = null;
});

test("on a page you come back to, the line waits until the pointer is off the list or scrolls it", async () => {
  const at = noon(1, 1).getTime() + 30_000,
    now = Date.now(),
    comesBack = (visit, line) => (globalThis.tcSince.state = { seen: now, visit, line });
  globalThis.tcSince ??= { state: null, spot: "", moved: 0 };
  comesBack(now - 3, null);
  const page = await open(SOME, { window: { platform: "macos", visible: true, active: true } });
  page.docs.showPage("activity", page.cx);
  const has = () => lines(page).join().includes("New since"),
    list = () => page.at("activity-list").handlers;
  try {
    assert.equal(has(), false);
    list().on_hover(true, page.cx);
    comesBack(now - 2, at);
    assert.equal(has(), false, "no row moves under the pointer");
    list().on_hover(false, page.cx);
    assert.equal(has(), true);
    list().on_hover(true, page.cx);
    comesBack(now - 1, null);
    assert.equal(has(), true);
    list().on_scroll_wheel({}, page.cx);
    assert.equal(has(), false, "a scroll moves them anyway");
  } finally {
    globalThis.tcSince.state = null;
  }
});

// ---- the day shown, and the one control over it

const shown = (page) => text(page.at("activity-date-button")),
  isDim = (page, id) => style(page.at(id), "text_color") === theme().dim + "80",
  // Any day but today and yesterday goes by its weekday and its date.
  longName = (days) => noon(days).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });

const MANY = Array.from({ length: 30 }, (_, i) => ({ id: `d${i}`, days: i }));

test("an arrow steps to the day before or after, and Today is one press away from any other day", async () => {
  const page = await open([{ id: "a", days: 4 }, { id: "b" }, { id: "c", days: 0 }], { today: true });
  page.docs.showPage("activity", page.cx);
  assert.equal(shown(page), "Today");
  assert.deepEqual([isDim(page, "activity-before"), isDim(page, "activity-after")], [false, true]);
  assert.equal(page.at("activity-today"), null, "it isn't there while you're on today");
  await page.click("activity-before");
  assert.deepEqual([shown(page), lines(page)], ["Yesterday", ["Work b12:00pm"]]);
  await page.click("activity-before");
  assert.deepEqual(
    [shown(page), lines(page)],
    [longName(2), [`Nothing on ${longName(2)}.`]],
    "a day with nothing says so",
  );
  assert.equal(
    text(page.at("activity-earlier")).startsWith(longName(4)),
    true,
    "and the way on skips to one that has any",
  );
  await page.click("activity-before");
  await page.click("activity-before");
  assert.deepEqual([shown(page), lines(page)], [longName(4), ["Work a12:00pm"]]);
  assert.ok(isDim(page, "activity-before"), "nothing was written down before it");
  assert.equal(page.at("activity-earlier"), null);
  await page.click("activity-after");
  assert.equal(shown(page), longName(3));
  await page.click("activity-today");
  assert.deepEqual([shown(page), lines(page)], ["Today", ["Work c12:00pm"]]);
  assert.equal(page.at("activity-today"), null);
});

test("the control is as wide whatever its date, and at one spot in every view", async () => {
  for (const width of [1400, 420]) {
    const page = await open([worked("a", 40, 0, 30), { id: "d", days: 3 }, { id: "b" }, { id: "c", days: 0 }], {
      width,
      today: true,
    });
    page.docs.showPage("activity", page.cx);
    const wide = () => style(page.at("activity-date-button"), "w"),
      first = wide();
    assert.ok(first > 0);
    for (let i = 0; i < 3; i++) {
      await page.click("activity-before");
      assert.equal(wide(), first);
      assert.ok(textPx(shown(page), 13) < first, `${shown(page)} fits at ${width}`);
    }
    for (const view of ["week", "month"]) {
      await page.click(`activity-view-${view}`);
      assert.equal(wide(), first, view);
      assert.ok(isDim(page, "activity-after"));
      await page.click("activity-before");
      assert.ok(page.at("activity-today"), `one press back in the ${view} too`);
      await page.click("activity-today");
      assert.equal(page.at("activity-today"), null);
    }
  }
});

test("the date opens a small month, where a day with nothing is dim and can't be pressed, and any other is gone to", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 11, 16, 15).getTime() });
  const page = await open([{ id: "a", days: 9 }, { id: "b" }, { id: "old", days: 30 }, { id: "c", days: 0 }], {
    today: true,
  });
  page.docs.showPage("activity", page.cx);
  const { dates } = page.docs.activity.calendar,
    day = (date) => page.at(`activity-pick-${date}`),
    look = async () => {
      dates.setOpen(true, page.cx);
      await settle();
    };
  await look();
  assert.ok(day("2026-12-07").handlers.on_click && day("2026-12-15").handlers.on_click);
  assert.ok(!day("2026-12-08").handlers.on_click, "nothing on it");
  assert.ok(!day("2026-12-17").handlers.on_click, "still to come");
  assert.equal(day("2026-11-30"), null, "a day of another month is only there in its own");
  assert.equal(style(day("2026-12-16"), "bg"), theme().foreground, "today is marked");
  assert.ok(isDim(page, "activity-pick-after"));
  await page.click("activity-pick-2026-12-07");
  assert.deepEqual([dates.open, shown(page), lines(page)], [false, "Monday, December 7", ["Work a12:00pm"]]);
  // It opens at the month of the day you're on, and steps through the others while the page stays.
  await look();
  await page.click("activity-pick-before");
  assert.equal(shown(page), "Monday, December 7");
  await page.click("activity-pick-2026-11-16");
  await settle();
  assert.deepEqual([shown(page), lines(page)], ["Monday, November 16", ["Work old12:00pm"]]);
  // Left open as the page goes, it isn't open as you're back, or the next press on the date would only close it.
  await look();
  page.docs.showPage("docs", page.cx);
  assert.equal(dates.open, false);
  page.docs.showPage("activity", page.cx);
  // From the week or the month a day is shown by itself.
  await page.click("activity-view-week");
  await look();
  await page.click("activity-pick-2026-12-15");
  assert.deepEqual([shown(page), lines(page)], ["Yesterday", ["Work b12:00pm"]]);
});

test("the small month is green only once every day of it has been counted", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 11, 16, 15).getTime() });
  const page = await open(MANY, { today: true }),
    { calendar } = page.docs.activity,
    green = (day) => style(page.at(`activity-pick-2026-12-${day}`), "bg") !== undefined;
  page.docs.showPage("activity", page.cx);
  calendar.dates.setOpen(true, page.cx);
  await settle();
  // The month was left while it was still going through the days before the last week.
  calendar.month.came = { from: [null], days: new Map([["2026-12-14", { shipped: 3 }]]) };
  assert.ok(!green("14"), "or a day nobody got to would look like a quiet one");
  localStorage.setItem("commits", JSON.stringify({ days: { "2026-12-02": { app: 4 } } }));
  assert.deepEqual([green("02"), green("14")], [true, false], "as Home counted them");
  localStorage.removeItem("commits");
  calendar.dates.setOpen(false, page.cx);
  await page.click("activity-view-month");
  for (let i = 0; i < 3; i++) {
    page.draw();
    page.ended();
    await settle();
  }
  await page.click("activity-view-day");
  calendar.dates.setOpen(true, page.cx);
  await settle();
  assert.deepEqual([green("02"), green("14")], [true, true]);
  const was = style(page.at("activity-pick-2026-12-14"), "bg");
  page.docs.activity.goDay(new Date(2026, 11, 14).getTime(), page.cx);
  assert.equal(style(page.at("activity-pick-2026-12-14"), "bg"), was, "the day you're on keeps its green");
  assert.equal(style(page.at("activity-pick-2026-12-14"), "border_color"), theme().foreground, "inside an edge");
});

test("a kind stays picked from day to day, and its number is the day's", async () => {
  const wrong = { kind: "wrong", title: "CI failed" },
    page = await open(
      [
        { id: "old", days: 5 },
        { id: "a", ...wrong },
        { id: "b", days: 0 },
        { id: "c", days: 0, ...wrong, title: "The build broke" },
      ],
      {
        today: true,
      },
    );
  page.docs.showPage("activity", page.cx);
  await page.click("activity-kind-wrong");
  const chip = () => text(page.at("activity-kind-wrong"));
  assert.deepEqual([chip(), lines(page)], ["Went wrong1", ["The build broke12:00pm"]]);
  await page.click("activity-before");
  assert.deepEqual([chip(), lines(page)], ["Went wrong1", ["CI failed12:00pm"]]);
  await page.click("activity-before");
  assert.deepEqual([chip(), lines(page)], ["Went wrong", [`Nothing went wrong on ${longName(2)}.`]]);
  assert.equal(page.docs.activity.kind, "wrong");
});

test("opening the oldest day reads it and the next before drawing, then reconciles the ten days", async () => {
  const page = await open(MANY.slice(0, 10), { today: true }),
    { activity } = page.docs,
    { log, tell } = activity,
    { linesOf } = log,
    read = [],
    told = [];
  page.docs.showPage("activity", page.cx);
  log.linesOf = async function (...args) {
    const lines = await linesOf.apply(this, args);
    read.push(...lines.map((line) => line.id));
    return lines;
  };
  activity.tell = function (said, ...args) {
    told.push(said.entries.length);
    return tell.call(this, said, ...args);
  };
  activity.goDay(noon(9).getTime(), page.cx);
  await settle();
  assert.deepEqual(lines(page), ["Work d912:00pm"]);
  assert.deepEqual(read.toSorted(), ["d8", "d9"]);
  assert.deepEqual(told, [2]);
  page.ended();
  await settle();
  assert.equal(log.entries.length, 10);
  assert.deepEqual(lines(page), ["Work d912:00pm"]);
});

test("a request shipped after midnight is in its shipment by the first draw", async () => {
  const page = await open(
    [
      ...MANY.slice(0, 8),
      { id: "shipped", days: 8, by: "nav", minutes: -10 },
      { id: "ask-1", kind: undefined, days: 9, by: "nav", asked: noon(9).toISOString(), ask: "live" },
    ],
    { today: true },
  );
  const { activity } = page.docs;
  page.docs.showPage("activity", page.cx);
  activity.goDay(noon(9).getTime(), page.cx);
  await settle();
  page.draw();
  assert.equal(activity.listed().many, 0);
  page.ended();
  await settle();
  assert.equal(activity.listed().many, 0);
  const story = activity.told().stories.find((row) => row.entries.some(({ id }) => id === "shipped"));
  assert.deepEqual(
    story.asks.map(({ number }) => number),
    [1],
  );
});

test("the first draw groups work by the main project of the whole log", async () => {
  const page = await open(
    MANY.map((row) => ({ ...row, repo: row.days === 12 || row.days === 11 ? "shop" : "blog" })),
    { today: true },
  );
  const { activity } = page.docs;
  page.docs.showPage("activity", page.cx);
  activity.goDay(noon(12).getTime(), page.cx);
  await settle();
  const place = () => activity.told().stories.find((story) => story.day === dayName(12)).place;
  page.draw();
  assert.equal(place(), "shop");
  page.ended();
  await settle();
  assert.equal(place(), "shop");
});

for (const keep of ["pointer", "open row"]) {
  test(`a late correction waits for the ${keep} to leave the day`, async () => {
    const page = await open([...MANY, { id: "d12", days: 9, title: "Corrected later" }], { today: true });
    const { activity } = page.docs;
    page.docs.showPage("activity", page.cx);
    activity.goDay(noon(12).getTime(), page.cx);
    await settle();
    assert.equal(activity.listed().many, 1);
    page.draw();
    if (keep === "pointer") page.at("activity-list").handlers.on_hover(true, page.cx);
    else activity.open("d12");
    page.ended();
    await settle();
    page.draw();
    assert.equal(activity.listed().many, 1);
    page.at("activity-list").handlers.on_scroll_wheel({}, page.cx);
    assert.equal(activity.listed().many, 1, "scrolling doesn't release the rows");
    if (keep === "pointer") page.at("activity-list").handlers.on_hover(false, page.cx);
    else activity.open(null);
    page.draw();
    assert.equal(activity.listed().many, 0);
  });
}

test("a link to another day opens while an older row holds the first view", async () => {
  const page = await open(MANY, { today: true }),
    { activity } = page.docs;
  page.docs.showPage("activity", page.cx);
  activity.goDay(noon(12).getTime(), page.cx);
  await settle();
  page.draw();
  activity.open("d12");
  page.ended();
  await settle();
  assert.ok(page.at("entry-d12-box"));
  activity.ask("d3", false, page.cx);
  await settle();
  assert.equal(shown(page), longName(3));
  assert.ok(page.at("entry-d3-box"));
});

// Keep a file in flight until the next press.
function pauseFile(days) {
  const read = host.state.readTextFile,
    started = Promise.withResolvers(),
    resume = Promise.withResolvers();
  host.state.readTextFile = async (path) => {
    if (path.endsWith(`${dayName(days)}.jsonl`)) {
      host.state.readTextFile = read;
      started.resolve();
      await resume.promise;
    }
    return read(path);
  };
  return { started: started.promise, resume: resume.resolve };
}

test("a late watcher read keeps the wider range until Home gives the extra days back", async () => {
  const page = await open(MANY, { today: true }),
    { activity } = page.docs,
    { log } = activity;
  page.docs.showPage("activity", page.cx);
  activity.goDay(noon(12).getTime(), page.cx);
  await settle();
  const wider = pauseFile(14);
  page.draw();
  page.ended();
  await wider.started;
  write(page.home, [{ id: "update", days: 0 }]);
  const watcher = pauseFile(4),
    loading = log.load(page.cx);
  await watcher.started;
  wider.resume();
  await settle();
  assert.ok(activity.isIn(noon(19).getTime()));
  watcher.resume();
  await loading;
  assert.ok(activity.isIn(noon(19).getTime()), "the watcher must not shrink the range");
  assert.deepEqual(lines(page), ["Work d1212:00pm"]);
  log.days = 7;
  await log.load(page.cx);
  assert.ok(!activity.isIn(noon(19).getTime()), "an intentional reduction still works");
});

test("the small month still knows last week during a wider read", async () => {
  const page = await open(MANY, { today: true }),
    { activity } = page.docs;
  page.docs.showPage("activity", page.cx);
  activity.goDay(noon(12).getTime(), page.cx);
  await settle();
  const file = pauseFile(5);
  page.draw();
  page.ended();
  await file.started;
  activity.calendar.dates.setOpen(true, page.cx);
  assert.ok(activity.calendar.dates.known.has(dayName(3)));
  file.resume();
  await settle();
});

test("a search during a wider read finds words outside the day and the last week", async () => {
  const page = await open([...MANY, { id: "far", days: 95 }, { id: "middle", days: 32, title: "Tangerines" }], {
      today: true,
    }),
    { activity } = page.docs;
  page.docs.showPage("activity", page.cx);
  activity.goDay(noon(95).getTime(), page.cx);
  await settle();
  const file = pauseFile(5);
  page.draw();
  page.ended();
  await file.started;
  const pending = new Set(started);
  activity.search("Tangerines", page.cx);
  await Promise.all([...started].filter((job) => !pending.has(job)));
  assert.ok(
    activity.hits?.some((row) => row.title === "Tangerines"),
    "the first result includes the older day",
  );
  file.resume();
  await settle();
  assert.ok(activity.hits.some((row) => row.title === "Tangerines"));
});

test("the wider read gives Earlier a day and covers another week of arrow presses", async () => {
  const page = await open(MANY, { today: true }),
    { activity } = page.docs;
  page.docs.showPage("activity", page.cx);
  activity.goDay(noon(12).getTime(), page.cx);
  await settle();
  page.draw();
  page.ended();
  await settle();
  assert.equal(activity.listed().way?.at, noon(13).setHours(0, 0, 0, 0));
  assert.ok(activity.isIn(noon(19).getTime()));
  const entries = activity.log.entries;
  await page.click("activity-before");
  assert.equal(activity.log.entries, entries);
  assert.deepEqual(lines(page), ["Work d1312:00pm"]);
});

test("two quick arrow presses stop the first day's work when its file comes back", async () => {
  const page = await open(MANY, { today: true }),
    { activity } = page.docs,
    { tell } = activity,
    told = [];
  page.docs.showPage("activity", page.cx);
  activity.dayAt = noon(6).setHours(0, 0, 0, 0);
  activity.tell = function (said, cx) {
    told.push(said.since);
    return tell.call(this, said, cx);
  };
  const file = pauseFile(7);
  page.at("activity-before").handlers.on_click({}, page.cx);
  await file.started;
  page.at("activity-before").handlers.on_click({}, page.cx);
  file.resume();
  await settle();
  assert.deepEqual(told, [noon(8).setHours(0, 0, 0, 0)]);
  assert.deepEqual(lines(page), ["Work d812:00pm"]);
});

for (const change of ["day", "filter", "page"]) {
  test(`a change of ${change} stops the wider read before it builds the range`, async () => {
    const page = await open(MANY, { today: true }),
      { activity } = page.docs,
      entries = activity.log.entries;
    page.docs.showPage("activity", page.cx);
    activity.goDay(noon(12).getTime(), page.cx);
    await settle();
    const file = pauseFile(5);
    page.draw();
    page.ended();
    await file.started;
    if (change === "day") activity.goDay(noon(1).getTime(), page.cx);
    if (change === "filter") activity.pick("shipped");
    if (change === "page") page.docs.showPage("home", page.cx);
    file.resume();
    await settle();
    assert.equal(activity.log.entries.length, entries.length);
    assert.equal(activity.log.days, 7);
  });
}

test("leaving while stories are being made doesn't widen the next read", async () => {
  const page = await open(MANY, { today: true }),
    { activity } = page.docs,
    { log } = activity,
    { makes } = log,
    building = Promise.withResolvers(),
    resume = Promise.withResolvers();
  page.docs.showPage("activity", page.cx);
  activity.goDay(noon(12).getTime(), page.cx);
  await settle();
  log.makes = async (...args) => {
    building.resolve();
    await resume.promise;
    return makes(...args);
  };
  page.draw();
  page.ended();
  await building.promise;
  page.docs.showPage("home", page.cx);
  resume.resolve();
  await settle();
  assert.equal(log.days, 7);
  assert.equal(log.shownDays, 7);
});

for (const broken of [11, 10, 17]) {
  test(`an unreadable file ${broken} days back leaves the selected day's rows alone`, async () => {
    const page = await open(MANY, { today: true }),
      { activity } = page.docs,
      read = host.state.readTextFile;
    page.docs.showPage("activity", page.cx);
    page.cx.sleep = async () => {};
    host.state.readTextFile = async (path) => (path.endsWith(`${dayName(broken)}.jsonl`) ? null : read(path));
    activity.goDay(noon(12).getTime(), page.cx);
    await settle();
    assert.deepEqual(lines(page), ["Work d1212:00pm"]);
    page.ended();
    await settle();
    assert.deepEqual(lines(page), ["Work d1212:00pm"]);
    assert.ok(activity.isIn(noon(19).getTime()));
    activity.goDay(noon(broken).getTime(), page.cx);
    assert.match(lines(page).join(), /^Couldn't read that day\./);
  });
}

for (const failure of ["unavailable log", "selected file"]) {
  test(`a failed wider read (${failure}) says so and Try again brings in the week`, async () => {
    const page = await open(MANY, { today: true }),
      { activity } = page.docs,
      { load } = activity.log;
    page.docs.showPage("activity", page.cx);
    activity.goDay(noon(12).getTime(), page.cx);
    await settle();
    assert.deepEqual(lines(page), ["Work d1212:00pm"]);
    const read = host.state.readTextFile;
    page.cx.sleep = async () => {};
    if (failure === "unavailable log")
      activity.log.load = async () => {
        throw new Error("no disk");
      };
    else host.state.readTextFile = async (path) => (path.endsWith(`${dayName(12)}.jsonl`) ? null : read(path));
    page.ended();
    await settle();
    assert.match(lines(page).join(), /^Couldn't read that day\./);
    activity.log.load = load;
    host.state.readTextFile = read;
    await page.click("activity-again");
    page.draw();
    page.ended();
    await settle();
    assert.ok(activity.isIn(noon(19).getTime()));
    assert.deepEqual(lines(page), ["Work d1212:00pm"]);
  });
}

test("leaving a day before its first draw ends doesn't turn it into a failed read on return", async () => {
  const page = await open(MANY, { today: true }),
    { activity } = page.docs;
  page.docs.showPage("activity", page.cx);
  activity.goDay(noon(18).getTime(), page.cx);
  await settle();
  assert.deepEqual(lines(page), ["Work d1812:00pm"]);
  activity.calendar.show("week");
  page.draw();
  page.ended();
  activity.calendar.show("day");
  page.draw();
  await settle();
  assert.deepEqual(lines(page), ["Work d1812:00pm"]);
});

test("a day that isn't read yet has bars under a page that stands still, then its rows", async () => {
  const page = await open(MANY, { today: true }),
    { activity } = page.docs,
    { day } = activity.log;
  page.docs.showPage("activity", page.cx);
  let go;
  activity.log.day = async function (at, cx) {
    await new Promise((resolve) => (go = resolve));
    return day.call(this, at, cx);
  };
  const head = () => text(kids(page.at("activity-list"))[1]).replace(/\d/g, "");
  activity.goDay(noon(20).getTime(), page.cx);
  page.draw();
  assert.ok(activity.coming());
  assert.equal(shown(page), longName(20), "the control is on it at once");
  assert.deepEqual(lines(page), [], "it doesn't say there's nothing");
  assert.equal(page.at("activity-earlier"), null);
  const over = head();
  go();
  for (let i = 0; i < 20 && activity.coming(); i++) await turn();
  await settle();
  assert.deepEqual(lines(page), ["Work d2012:00pm"]);
  assert.equal(head(), over);
});

test("the days before the oldest one read are read as you get to it, so the next step has them", async () => {
  const page = await open(MANY, { today: true }),
    { activity } = page.docs;
  page.docs.showPage("activity", page.cx);
  for (let i = 1; i <= 16; i++) {
    await page.click("activity-before");
    page.draw();
    assert.ok(!activity.coming(), `${i} days back`);
    await settle();
    assert.deepEqual(lines(page), [`Work d${i}12:00pm`]);
  }
});

test("a day that can't be read says so, and is tried again at a press", async () => {
  const page = await open(MANY, { today: true }),
    { activity } = page.docs,
    { day } = activity.log;
  page.docs.showPage("activity", page.cx);
  activity.log.day = async () => {
    throw new Error("no disk");
  };
  activity.goDay(noon(20).getTime(), page.cx);
  await settle();
  assert.match(lines(page).join(), /^Couldn't read that day\./);
  page.draw();
  await settle();
  assert.match(lines(page).join(), /^Couldn't read that day\./, "a draw doesn't go on trying");
  activity.log.day = day;
  const again = page.at("activity-again");
  again.handlers.on_click({}, page.cx);
  page.ended();
  await settle();
  assert.deepEqual(lines(page), ["Work d2012:00pm"]);
});

test("past midnight Today is the new day, and any other day stays the one it was", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 11, 16, 23, 50).getTime() });
  const page = await open([{ id: "a" }, { id: "b", days: 0 }], { today: true }),
    { activity } = page.docs;
  page.docs.showPage("activity", page.cx);
  assert.deepEqual(lines(page), ["Work b12:00pm"]);
  t.mock.timers.setTime(new Date(2026, 11, 17, 0, 1).getTime());
  assert.deepEqual([shown(page), lines(page)], ["Today", ["Nothing yet today."]]);
  assert.equal(page.at("activity-today"), null);
  await page.click("activity-before");
  assert.deepEqual([shown(page), lines(page)], ["Yesterday", ["Work b12:00pm"]]);
  t.mock.timers.setTime(new Date(2026, 11, 18, 0, 1).getTime());
  assert.deepEqual([shown(page), lines(page)], ["Wednesday, December 16", ["Work b12:00pm"]]);
  assert.ok(activity.dayAt);
});

test("the page looks each minute whether midnight has passed, only while it's up", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 11, 16, 23, 50).getTime() });
  const page = await open([{ id: "b", days: 0 }], { today: true });
  page.docs.showPage("activity", page.cx);
  const waits = [];
  page.cx.timer.after = (ms, then) => void waits.push([ms, then]);
  page.draw();
  let drawn = 0;
  page.cx.notify = () => drawn++;
  const minute = () => {
    const due = waits.splice(0).filter(([ms]) => ms > 1000);
    assert.equal(due.length, 1);
    due[0][1](page.cx);
  };
  minute();
  assert.equal(drawn, 0, "the same day");
  t.mock.timers.setTime(new Date(2026, 11, 17, 0, 0, 1).getTime());
  minute();
  assert.equal(drawn, 1);
  page.draw();
  page.docs.showPage("docs", page.cx);
  const due = waits.splice(0).filter(([ms]) => ms > 1000);
  for (const [, then] of due) then(page.cx);
  assert.ok(!waits.some(([ms]) => ms > 1000), "off the page it stops");
});

test("a day's decisions say how many more were decided for you", async () => {
  const page = await open([{ id: "d", by: "nav", kind: "decided", title: "Which menu?", minutes: 5, days: 0 }], {
      today: true,
    }),
    { activity } = page.docs,
    now = Date.now();
  host.state.shared["tc.side.made"] = {
    all: Object.fromEntries(
      [1, 2].map((id) => [id, { id: String(id), title: "Which?", says: "A: this", board: `b${id}`, at: now }]),
    ),
    yours: 1,
    day: new Date(now).setHours(0, 0, 0, 0),
  };
  page.docs.showPage("activity", page.cx);
  const says = () => lines(page).join("\n");
  assert.doesNotMatch(says(), /decided for you/, "not among the day's stories");
  activity.pick("decided");
  assert.match(says(), /^2 more were decided for you\n?.*Which\?A: this.*Which\?A: this.*\nWhich menu\?/s);
  await page.click("made-1");
  const { told } = await loadMod("../shared/tell.js");
  assert.match(told("tc.side.show")?.question, /^b/, "one with no doc opens in the Inbox");
});

test("a list of one kind opened from elsewhere is on the last day that has any", async () => {
  const page = await open(
    [
      { id: "a", kind: "wrong", days: 3 },
      { id: "b", days: 0 },
    ],
    { today: true },
  );
  page.docs.showPage("activity", page.cx);
  page.docs.activity.showKind("wrong", page.cx);
  assert.deepEqual([shown(page), lines(page)], [longName(3), ["Work a12:00pm"]]);
  page.docs.activity.showKind("decided", page.cx);
  assert.deepEqual(
    [shown(page), lines(page)],
    ["Today", ["Nothing was decided today."]],
    "and on today where none has",
  );
});

test("what came to read is in its day, and one who had picked only that sees the whole day", async () => {
  const page = await open(
    [
      { id: "a", kind: "read", days: 0 },
      { id: "b", days: 0 },
    ],
    { today: true },
  );
  page.docs.showPage("activity", page.cx);
  page.docs.activity.showKind("read", page.cx);
  assert.equal(page.docs.activity.kind, null);
  assert.equal(localStorage.getItem("activity.kind"), "");
  assert.equal(lines(page).length, 2);
});

test("a kind asked for before the page has read its log is on its last day once it has", async () => {
  const page = await open(
      [
        { id: "a", kind: "wrong", days: 2 },
        { id: "b", days: 0 },
      ],
      { today: true },
    ),
    { activity } = page.docs,
    { entries, made } = activity.log;
  page.docs.showPage("activity", page.cx);
  Object.assign(activity.log, { ready: false, entries: [], made: null });
  activity.showKind("wrong", page.cx);
  page.draw();
  Object.assign(activity.log, { ready: true, entries, made });
  activity.find(page.cx);
  assert.deepEqual([shown(page), lines(page)], [longName(2), ["Work a12:00pm"]]);
});

test("a day you go to while an entry of another is still looked for stays the one you're on", async () => {
  const page = await open(MANY, { today: true }),
    { activity } = page.docs;
  page.docs.showPage("activity", page.cx);
  activity.ask("d15", false, page.cx, noon(15).getTime());
  assert.ok(activity.coming());
  await page.click("activity-before");
  for (let i = 0; i < 20 && activity.coming(); i++) await turn();
  await settle();
  assert.equal(shown(page), longName(16));
});

test("a page that moves is on the same day where it goes", async () => {
  const page = await open(
    [
      { id: "a", days: 3 },
      { id: "b", days: 0 },
    ],
    { today: true },
  );
  page.docs.showPage("activity", page.cx);
  assert.equal(page.docs.activity.place().view, undefined, "today is where it starts");
  await page.click("activity-earlier");
  const { view, from } = page.docs.activity.place(),
    other = await page.again();
  other.docs.showPage("activity", other.cx);
  other.docs.activity.calendar.goOn(view, from, other.cx);
  await settle();
  assert.deepEqual([shown(other), lines(other)], [longName(3), ["Work a12:00pm"]]);
});

test("a page that moves takes its day along with what's open on it, and nothing that isn't on screen", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 11, 20, 15).getTime() });
  const moved = async (page) => {
    const other = await page.again();
    other.docs.activity.opened = null;
    other.docs.takes({ activity: page.docs.activity.place() }, other.cx);
    for (let i = 0; i < 4; i++) {
      other.draw();
      other.ended();
      await settle();
    }
    return other;
  };
  // A story of more than one entry goes by an id of its own.
  const two = await open(
    [
      { id: "a", days: 2, by: "nav", kind: "shipped", title: "The nav holds still" },
      { id: "b", days: 2, by: "nav", kind: "wrong", title: "It flickered again" },
      { id: "c", days: 0 },
    ],
    { today: true },
  );
  two.docs.showPage("activity", two.cx);
  await two.click("activity-before");
  await two.click("activity-before");
  const story = two.docs.activity.told().stories.find(({ entries }) => entries.length === 2);
  assert.ok(story, "the two are one story");
  two.docs.activity.open(story.id);
  let other = await moved(two);
  assert.deepEqual([shown(other), other.docs.activity.opened], [longName(2), story.id]);
  // One entry from before what a new page reads.
  const far = await open(MANY, { today: true });
  far.docs.showPage("activity", far.cx);
  far.docs.activity.goDay(noon(15).getTime(), far.cx);
  await settle();
  far.docs.activity.open("d15");
  far.draw();
  other = await moved(far);
  assert.deepEqual([shown(other), other.docs.activity.opened], [longName(15), "d15"]);
  // Opened on today, and then it's another day.
  const late = await open([{ id: "a" }, { id: "b", days: 0 }], { today: true });
  late.docs.showPage("activity", late.cx);
  late.docs.activity.open("b");
  late.draw();
  t.mock.timers.setTime(new Date(2026, 11, 21, 0, 5).getTime());
  assert.equal(shown(late), "Today");
  other = await moved(late);
  assert.equal(shown(other), "Today");
});

test("a day whose own file can't be read says so, not that nothing was done", async () => {
  const page = await open(MANY, { today: true }),
    { activity } = page.docs;
  page.docs.showPage("activity", page.cx);
  const readable = host.state.readTextFile;
  page.cx.sleep = async () => {}; // It waits a second for a file that won't open.
  host.state.readTextFile = async (path) => (path.includes(dayName(10)) ? null : readable(path));
  activity.goDay(noon(10).getTime(), page.cx);
  for (let i = 0; i < 3; i++) {
    page.draw();
    await settle();
  }
  assert.match(lines(page).join(), /^Couldn't read that day\./);
  host.state.readTextFile = readable;
  page.at("activity-again").handlers.on_click({}, page.cx);
  page.ended();
  await settle();
  assert.deepEqual(lines(page), ["Work d1012:00pm"]);
});

test("the small month keeps its days when more of the log is read while it's open", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 11, 28, 15).getTime() });
  const page = await open(MANY, { today: true }),
    { activity } = page.docs;
  page.docs.showPage("activity", page.cx);
  activity.calendar.dates.setOpen(true, page.cx);
  await settle();
  const can = () => Boolean(page.at("activity-pick-2026-12-12").handlers.on_click);
  assert.ok(can());
  activity.goDay(noon(18).getTime(), page.cx);
  await settle();
  assert.ok(can(), "while the single day is shown");
  page.ended();
  await settle();
  assert.ok(activity.isIn(noon(16).getTime()));
  assert.ok(can(), "at once");
  page.ended();
  assert.ok(can(), "and once it has looked again");
});

test("with a project picked, a day of another's is dim, also one the log hasn't read", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 11, 28, 15).getTime() });
  const page = await open(MANY, {
    today: true,
    shared: { "tc.projects": { active: ["app", "blog"], of: {}, names: {}, spaces: {} }, "tc.projects.only": null },
  });
  localStorage.setItem(
    "activity.days",
    JSON.stringify({
      as: 4,
      days: { "2026-12-05": { all: {}, by: { blog: {} } }, "2026-12-06": { all: {}, by: { app: {} } } },
    }),
  );
  page.docs.showPage("activity", page.cx);
  const can = (day) => Boolean(page.at(`activity-pick-2026-12-${day}`).handlers.on_click);
  page.docs.activity.calendar.dates.setOpen(true, page.cx);
  await settle();
  assert.deepEqual([can("05"), can("06")], [true, true]);
  host.state.shared["tc.projects.only"] = "app";
  assert.deepEqual([can("05"), can("06")], [false, true]);
  host.state.shared["tc.projects.only"] = "Projects";
  assert.deepEqual([can("05"), can("06")], [true, true], "and a lane has its projects' days");
});

test("an Earlier that's still reading leaves a search alone", async () => {
  const page = await open([{ id: "old", days: 20, kind: "wrong" }, ...MANY.slice(0, 15)], { today: true }),
    { activity } = page.docs,
    { load } = activity.log;
  page.docs.showPage("activity", page.cx);
  activity.showKind("wrong", page.cx);
  let go;
  activity.log.load = async function (cx) {
    await new Promise((resolve) => (go = resolve));
    return load.call(this, cx);
  };
  activity.earlier(page.cx);
  const slow = go;
  activity.log.load = load;
  activity.search("work", page.cx);
  while (!activity.hits) await turn();
  slow();
  await settle();
  assert.equal(activity.dayAt, null);
});

test("Today is there at once in the week, also while an arrow's days are still being read", async () => {
  const page = await open(MANY, { today: true }),
    { activity } = page.docs,
    { calendar } = activity,
    { load } = activity.log;
  page.docs.showPage("activity", page.cx);
  await page.click("activity-view-week");
  calendar.end = noon(7).setHours(0, 0, 0, 0);
  let go;
  activity.log.load = async function (cx) {
    await new Promise((resolve) => (go = resolve));
    return load.call(this, cx);
  };
  calendar.turn(-1, page.cx);
  calendar.home(page.cx);
  assert.equal(calendar.end, null);
  go();
  await settle();
  assert.equal(calendar.end, null, "the week it was on its way to isn't wanted any more");
});

test("with all of the log read, a draw doesn't go through it to know whether a day comes before", async () => {
  const page = await open(MANY, { today: true }),
    { activity } = page.docs;
  page.docs.showPage("activity", page.cx);
  activity.search("work", page.cx);
  await settle();
  activity.search("", page.cx);
  assert.ok(!activity.log.more);
  page.draw();
  let looks = 0;
  const { newestBefore } = activity;
  activity.newestBefore = (...args) => {
    looks++;
    return newestBefore.apply(activity, args);
  };
  page.draw();
  assert.equal(looks, 0);
  assert.equal(activity.steps().before, true);
  activity.goDay(noon(29).getTime(), page.cx);
  assert.equal(activity.steps().before, false);
});

test("a day goes by its name while it's near and by its date after that, shorter where there's no room", async () => {
  const { dateWords } = await loadMod("tc-docs/activity-dates.js"),
    now = new Date(2026, 11, 25, 9).getTime(),
    at = (day) => new Date(2026, 11, day).getTime();
  assert.deepEqual(
    [25, 24, 22].map((day) => dateWords(at(day), now)),
    ["Today", "Yesterday", "Tuesday, December 22"],
  );
  assert.deepEqual(
    [24, 22].map((day) => dateWords(at(day), now, true)),
    ["Yesterday", "Tue, Dec 22"],
  );
  for (const [width, says] of [
    [1400, longName(3)],
    [390, dateWords(noon(3).getTime(), Date.now(), true)],
  ]) {
    const page = await open(
      [
        { id: "a", days: 3 },
        { id: "b", days: 0 },
      ],
      { width, today: true },
    );
    page.docs.showPage("activity", page.cx);
    assert.ok(text(page.at("activity-earlier")).startsWith(says), `${says} at ${width}`);
  }
});

// ---- the week and the month

const dayName = (days) => {
  const d = noon(days);
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
};
const worked = (id, days, from, to) => ({
  id,
  days,
  minutes: to,
  by: id,
  session: `s-${id}`,
  closed: true,
  sha: `${id}0000000`,
  began: noon(days, from).toISOString(),
});
// Moves the pointer over a day until it's on a session, and gives that one's element.
function point(page, day, by) {
  const over = page.at(`over-${day}`),
    bounds = { x: 0, y: 0, width: style(over, "w"), height: style(over, "h") };
  for (let y = 10; y < bounds.height; y += 10)
    for (let x = 0; x < bounds.width; x += 4) {
      page.at(`over-${day}`).handlers.on_mouse_move({ local_position: { x, y } }, page.cx);
      const [bar] = findAll(page.at(`over-${day}`), (n) => n.elementId?.startsWith(`bar-${day}-`));
      if (bar?.elementId.includes(by)) return bar;
    }
  return null;
}

test("Activity opens on its days, and the week has each session on the day it ran, down to its story", async () => {
  const page = await open([worked("glow", 1, -60, 0), worked("nav", 2, 0, 30), { id: "x", days: 1, by: "glow" }]);
  page.docs.showPage("activity", page.cx);
  assert.ok(page.at("activity-list"));
  await page.click("activity-view-week");
  assert.equal(page.at("activity-list"), null);
  page.draw();
  page.ended(); // A day of the week is only drawn in its own view, which comes right after.
  assert.equal(page.at(`over-${dayName(1)}`), null, "a week at rest has no sessions in it, only words");
  await page.click(`activity-day-${dayName(1)}`);
  page.draw();
  page.ended();
  assert.match(text(page.at("activity-calendar")), /glow/);
  const bar = point(page, dayName(1), "glow");
  assert.ok(bar, "the pointer finds the session's bar");
  bar.handlers.on_click({}, page.cx);
  page.ended();
  await settle();
  assert.ok(page.at("activity-list"), "a press is back on the days");
  assert.ok(page.docs.activity.opened, "with its story open");
  assert.equal(text(page.at("activity-date-button")), "Yesterday");
});

test("the week reserves a day name's own size while its larger summary loads", async () => {
  const page = await open(),
    { bar } = await loadMod("../shared/skeleton.js");
  page.docs.showPage("activity", page.cx);
  await page.click("activity-view-week");
  const [name] = findAll(page.at(`activity-on-${dayName(1)}`), (n) => style(n, "font_semibold")),
    [expected] = kids(bar(theme(), 64, style(name, "text_size"), 22));
  page.docs.activity.calendar.waits.over = (id, el, bars) => bars().id(id);
  const [day] = kids(page.at("activity-calendar-wait")),
    [label, summary] = kids(day),
    height = (column) => style(kids(kids(column)[0])[0], "h");
  assert.equal(height(label), style(expected, "h"));
  assert.ok(height(label) < height(summary));
});

test("a day's name in the week shows that day at the top", async () => {
  const page = await open([worked("glow", 1, -60, 0), worked("nav", 3, 0, 30), { id: "x", days: 3 }]);
  page.docs.showPage("activity", page.cx);
  await page.click("activity-view-week");
  await page.click(`activity-on-${dayName(3)}`);
  assert.match(text(page.at("activity-date-button")), new RegExp(` ${noon(3).getDate()}$`));
  assert.match(lines(page).join(), /nav/);
  await page.click("activity-today");
  assert.equal(text(page.at("activity-date-button")), "Today");
  assert.equal(page.at("activity-today"), null, "which it's at");
});

test("the month has how much shipped and the day's one big thing, for days before the week that's read too", async () => {
  const some = Array.from({ length: 12 }, (_, i) => ({
      id: `d${i}`,
      days: i + 1,
      title: `Thing ${i + 1}`,
      areas: ["nav"],
    })),
    page = await open(some);
  page.docs.showPage("activity", page.cx);
  await page.click("activity-view-month");
  page.draw(); // Which starts on the older days.
  await settle();
  const { calendar } = page.docs.activity,
    days = calendar.month.days();
  assert.equal(days.size, 12, "every day is there, whatever the page has read");
  assert.deepEqual(days.get(dayName(12)), { shipped: 1, wrong: 0, says: "Thing 12", things: [] });
  assert.ok(
    JSON.parse(host.storage?.["activity.days"] ?? globalThis.localStorage.getItem("activity.days")).days[dayName(12)],
  );
  // The month is this one or the one before, by the day the test runs on.
  if (noon(12).getMonth() !== new Date().getMonth()) await page.click("activity-before");
  assert.match(text(page.at(`activity-in-${dayName(12)}`)), /Thing 12/);
  // Round where the box ends, as every other box is, and square where a day meets the next.
  const drawn = findAll(page.draw(), (n) => /^activity-in-[\d-]+$/.test(n.elementId ?? "")),
    rounds = drawn.map((n) => ["tl", "tr", "bl", "br"].filter((at) => style(n, `rounded_${at}`)).join());
  assert.equal(drawn.length % 7, 0);
  assert.deepEqual(
    rounds.flatMap((at, i) => (at ? [[i, at]] : [])),
    [
      [0, "tl"],
      [6, "tr"],
      [drawn.length - 7, "bl"],
      [drawn.length - 1, "br"],
    ],
  );
  await page.click(`activity-in-${dayName(12)}`);
  assert.match(text(page.at("activity-list")), /Thing 12/, "a press reads back to that day");
});

test("resting on a day of the month opens its fuller story: its sentence, the next things and its counts", async () => {
  const page = await open([
    { id: "a", days: 1, by: "glow", title: "The menu holds still", areas: ["nav", "docs"] },
    { id: "b", days: 1, by: "nav", title: "An invoice keeps its first date, also one that was sent twice" },
    { id: "c", days: 1, by: "side", kind: "wrong", title: "CI failed" },
  ]);
  page.docs.showPage("activity", page.cx);
  await page.click("activity-view-month");
  if (noon(1).getMonth() !== new Date().getMonth()) await page.click("activity-before");
  const { calendar } = page.docs.activity,
    id = `activity-in-${dayName(1)}`;
  Object.assign(calendar.cards, { on: id, warm: true, up: true });
  calendar.page.views = new calendar.page.views.constructor(); // Each day is drawn anew.
  assert.match(
    text(page.at(`${id}-inside`)),
    /The menu holds still.*An invoice keeps its first date, also.*2 shipped, 1 went wrong/s,
  );
  assert.deepEqual(looseIn(page.at(`${id}-inside`)), []);
});

test("a search from the week shows what it finds as a list", async () => {
  const page = await open([worked("glow", 1, -60, 0)]);
  page.docs.showPage("activity", page.cx);
  await page.click("activity-view-week");
  page.docs.activity.search("glow", page.cx);
  assert.ok(page.at("activity-list"));
});

test("one day of the week is open at a time, and it's drawn again only when something in it changed", async () => {
  const page = await open([worked("glow", 1, -60, 0), worked("nav", 2, 0, 30)]);
  page.docs.showPage("activity", page.cx);
  await page.click("activity-view-week");
  const { calendar } = page.docs.activity;
  await page.click(`activity-day-${dayName(1)}`);
  page.draw();
  const was = calendar.laid.get(dayName(1)).stamp;
  page.draw();
  assert.equal(calendar.laid.get(dayName(1)).stamp, was);
  await page.click(`activity-day-${dayName(2)}`);
  page.draw();
  assert.equal(calendar.opened, dayName(2));
  await page.click(`activity-day-${dayName(2)}`);
  assert.equal(calendar.opened, null);
});

test("a day of the week has its hours at its right, or over it where there's no room, and the keys go from day to day", async () => {
  const page = await open([worked("glow", 1, -60, 0), worked("nav", 1, -30, 30)]);
  page.docs.showPage("activity", page.cx);
  await page.click("activity-view-week");
  page.draw();
  page.ended(); // The hours are only drawn in their own view.
  const { calendar } = page.docs.activity,
    press = (key) => page.docs.key({ key, keystroke: key }, { ...page.cx, stop_propagation() {} });
  page.docs.handle.is_focused = () => true;
  assert.ok(calendar.at.beside);
  assert.ok(page.at(`hours-${dayName(1)}`), "resting on an hour says who ran");
  press("down");
  assert.equal(calendar.keyed, dayName(0));
  press("down");
  press("space");
  page.draw();
  assert.deepEqual([calendar.keyed, calendar.opened], [dayName(1), dayName(1)]);
  press("space");
  assert.equal(calendar.opened, null);
  await page.click(`activity-day-${dayName(1)}`);
  assert.deepEqual([calendar.keyed, calendar.opened], [null, dayName(1)], "a press by hand takes the mark off");
  press("down");
  press("down");
  press("enter");
  assert.equal(text(page.at("activity-date-button")), "Yesterday", "Enter goes to the day");
});

test("the week's keys are only the week's, and only while the page has the keyboard", async () => {
  const page = await open([worked("glow", 1, -60, 0)]);
  page.docs.showPage("activity", page.cx);
  const { calendar } = page.docs.activity,
    press = (key, more) => page.docs.key({ key, keystroke: key, ...more }, { ...page.cx, stop_propagation() {} });
  let hasKeys = true;
  page.docs.handle.is_focused = () => hasKeys;
  press("down");
  assert.equal(calendar.keyed, null, "the day's list has no such keys");
  await page.click("activity-view-week");
  page.draw();
  press("down", { keystroke: "ctrl-down" });
  hasKeys = false;
  press("down");
  assert.equal(calendar.keyed, null, "nor does Ctrl and an arrow, or one typed elsewhere");
  hasKeys = true;
  press("down");
  press("down");
  press("space");
  for (let i = 0; i < 3; i++) press("space", { is_held: true });
  assert.equal(calendar.opened, dayName(1), "a held key opens it once");
  await page.click("activity-view-month");
  await page.click("activity-view-week");
  assert.deepEqual([calendar.keyed, calendar.opened], [null, null], "and it comes back with no day lit");
});

test("a week that nothing ran in takes no arrow keys", async () => {
  const page = await open([worked("glow", 20, -60, 0)]);
  page.docs.showPage("activity", page.cx);
  await page.click("activity-view-week");
  page.docs.handle.is_focused = () => true;
  const press = () => page.docs.key({ key: "down", keystroke: "down" }, { ...page.cx, stop_propagation() {} });
  press();
  page.draw();
  press();
  assert.equal(page.docs.activity.calendar.keyed, null);
});

test("an hour of the week says who ran, that nothing did, or that it's still to come", async () => {
  const page = await open([worked("glow", 1, -60, 0), worked("nav", 1, -30, 30)]);
  page.docs.showPage("activity", page.cx);
  await page.click("activity-view-week");
  page.draw();
  const { calendar } = page.docs.activity,
    day = calendar.made.days[1],
    said = (now) => {
      const strip = calendar.hourTips(calendar.theme, day, now);
      return findAll(strip, (n) => n.tip || style(n, "accessibility_label"))
        .map((n) => n.tip ?? style(n, "accessibility_label"))
        .join("\n");
    },
    after = said(day.start + 48 * 3600000),
    before = said(day.start - 1);
  assert.match(after, /2 sessions ran/);
  assert.match(after, /Nothing ran/);
  assert.doesNotMatch(after, /Still to come/);
  assert.match(before, /Still to come/);
  assert.doesNotMatch(before, /ran/);
});

// Each hour of each day went through all of that day's sessions, and Herdr cut the week's draw off (2026-12-25).
test("the hours of a week say how many ran without going through its sessions again, and never in the page's own draw", async () => {
  const page = await open([worked("glow", 1, -60, 0)]);
  page.docs.showPage("activity", page.cx);
  await page.click("activity-view-week");
  page.draw();
  const { calendar } = page.docs.activity,
    [, day] = calendar.made.days,
    bars = new Proxy([], { get: () => assert.fail("it read the day's sessions") });
  calendar.hourTips(calendar.theme, { ...day, bars }, Date.now());
  const { hourTips } = calendar;
  let draws = 0;
  calendar.hourTips = (...all) => {
    draws++;
    return hourTips.apply(calendar, all);
  };
  calendar.page.views.drop();
  page.docs.render(page.cx);
  assert.equal(draws, 0, "before they have views of their own");
  page.ended();
  assert.ok(page.at(`hours-${day.day}`), "and in those they're there");
});

test("a picture in a row that draws after its page did is read all the same", async () => {
  const page = await open();
  page.docs.showPage("activity", page.cx);
  const { activity } = page.docs,
    { draw } = activity;
  let docs = null,
    t = null,
    over = false;
  activity.draw = (...all) => {
    [t, , , docs] = all;
    return draw.apply(activity, all);
  };
  page.docs.render({
    ...page.cx,
    spawn: (task) => (over ? assert.fail("cx is no longer valid") : page.cx.spawn(task)),
  });
  over = true;
  activity.picture(t, { id: "a", at: 1 }, "/shot.png", 400, { height: 900 }, docs);
  await settle();
  assert.equal(page.docs.images.get("picture-a|/shot.png")?.reading, undefined, "it has its answer");
});

test("the week has bars where its days will be until it's worked out", async () => {
  const page = await open([worked("glow", 1, -60, 0)]);
  page.docs.showPage("activity", page.cx);
  await page.click("activity-view-week");
  page.draw();
  const { calendar } = page.docs.activity;
  assert.equal(calendar.waits.waiting, false);
  const { work } = calendar;
  calendar.work = () => {};
  calendar.said.clear();
  page.draw();
  assert.equal(calendar.waits.waiting, true);
  calendar.work = work;
  calendar.work();
  page.draw();
  assert.equal(calendar.waits.waiting, false);
});

test("a day of the week keeps room for its name on a page made narrow, however its words come out", async () => {
  const page = await open([worked("glow", 1, -60, 0)]);
  page.docs.showPage("activity", page.cx);
  await page.click("activity-view-week");
  page.draw();
  const { calendar, views } = page.docs.activity,
    day = calendar.made.days[1],
    looks = [],
    { row } = views;
  views.row = function (t, id, draw, how) {
    if (id === `week-${day.day}`) looks.push(how.look);
    return row.call(this, t, id, draw, how);
  };
  page.draw();
  const { over } = calendar.said.get(day.day);
  calendar.said.get(day.day).over = over + 22;
  page.draw();
  assert.notEqual(looks.at(-1), looks[0], "it's drawn again where only its place changed");
  const link = "https://github.com/northwind/a-very-long-repository-name/pull/12840#discussion_r1987654321",
    at = { room: 640, narrow: false, beside: true },
    [cut] = calendar.say({ ...day, things: [link] }, at).things;
  assert.ok(textPx(cut, 13) <= calendar.wordsOf(at), "a line with nowhere to break ends before the hours");
  // As wide for its words either way: a day's name stands beside them on one page and over them on the other.
  const beside = calendar.say(day, { room: 620, narrow: false, beside: true }).over,
    narrow = calendar.say(day, { room: 620 - 112, narrow: true, beside: false }).over;
  assert.ok(narrow > beside);
});

test("a day of the week says the same as the month does, with the next things under it and one quiet count", async () => {
  const page = await open([
    { id: "a", days: 1, by: "glow", title: "The menu holds still", areas: ["nav", "docs"] },
    { id: "b", days: 1, by: "nav", title: "An invoice keeps its first date" },
    { id: "c", days: 1, by: "nav", kind: "wrong", title: "CI failed" },
    { id: "d", days: 5, by: "nav" },
  ]);
  page.docs.showPage("activity", page.cx);
  await page.click("activity-view-week");
  page.draw();
  const { calendar } = page.docs.activity,
    said = calendar.said.get(dayName(1));
  assert.deepEqual(
    [said.lead, said.things, said.counts],
    [["The menu holds still"], ["An invoice keeps its first date"], "2 shipped, 1 went wrong"],
  );
  assert.equal(calendar.month.days().get(dayName(1)).says, "The menu holds still");
  assert.deepEqual(said.cut, [], "no tooltip where all of it shows");
  assert.deepEqual(
    [4, 6].map((days) => calendar.said.get(dayName(days)).lead),
    [["Nothing ran"], ["Nothing was logged yet"]],
    "a day with nothing says so, and one from before the log doesn't claim it",
  );
  assert.equal(page.at(`activity-day-${dayName(4)}`), null, "and has nothing to open");
});

test("an ask that was done the day after tells that day and not the one before, in an older day of the month too", async () => {
  const asked = noon(10).toISOString(),
    ask = (more) => ({ id: "ask-1", asked, kind: undefined, title: "Name every HQ", by: "glow", ...more }),
    page = await open(
      Array.from({ length: 12 }, (_, i) => ({ id: `d${i}`, days: i + 1, by: "glow", title: `Thing ${i + 1}` })),
    );
  write(page.home, [
    ask({ days: 10, minutes: 5, ask: "working" }),
    ask({ days: 9, minutes: -5, ask: "live", more: "Every HQ and worker has its own name now." }),
  ]);
  page.docs.showPage("activity", page.cx);
  await page.click("activity-view-month");
  page.draw();
  await settle();
  const { days } = page.docs.activity.calendar.month.older;
  assert.equal(days[dayName(10)].all.says, "Thing 10");
  assert.equal(days[dayName(9)].all.says, "Every HQ and worker has its own name now");
});

test("a day that's open closes when the project picked has nothing in it, and a fold whose day is gone draws nothing", async () => {
  const page = await open([worked("glow", 1, -60, 0), worked("nav", 2, 0, 30)]);
  page.docs.showPage("activity", page.cx);
  await page.click("activity-view-week");
  const { calendar } = page.docs.activity,
    day = dayName(1);
  await page.click(`activity-day-${day}`);
  page.draw();
  assert.equal(calendar.opened, day);
  assert.deepEqual(calendar.ran({}, { day: "2026-12-01" }, { side: 0, wide: 400, now: Date.now() }), []);
  const { ours } = calendar.page;
  calendar.page.ours = (list) => ours.call(calendar.page, list).filter((one) => one.by !== "glow");
  calendar.month.came = calendar.made = null;
  calendar.work();
  assert.equal(calendar.opened, null);
});

test("a day changes its name at midnight, yesterday's too", async () => {
  const { nameOf } = await loadMod("tc-docs/activity-week.js"),
    start = (d) => new Date(2026, 11, d).getTime();
  assert.deepEqual(
    [nameOf(start(24), start(24)), nameOf(start(23), start(24)), nameOf(start(23), start(25))],
    ["Today", "Yesterday", "Wednesday"],
  );
});

test("a session with no name, title or goal yet is in the week by its program's name, and the month holds up too", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date().setHours(13, 0, 0, 0) }); // In the first hour of a day its bar has no room for a name.
  const page = await open([worked("glow", 1, -60, 0), { id: "n", days: 1, by: undefined, title: "Nobody's" }], {
    terminals: [
      {
        address: "new",
        state: "live",
        status: "working",
        program: { agent: true, name: "claude" },
        created_ms: Date.now() - 1000,
      },
    ],
  });
  page.docs.showPage("activity", page.cx);
  await page.click("activity-view-week");
  page.draw();
  const { calendar } = page.docs.activity,
    today = dayName(0);
  assert.deepEqual(
    calendar.week().days[0].bars.map(({ by }) => by),
    ["claude"],
  );
  await page.click(`activity-day-${today}`);
  page.draw();
  page.ended();
  assert.match(text(page.at("activity-calendar")), /Claude/);
  assert.ok(point(page, today, "claude"));
  await page.click("activity-view-month");
  page.draw();
  assert.ok(page.at("activity-calendar"));
});

test("a page that moves goes on with its week, and a command opens one", async () => {
  const page = await open([worked("glow", 1, -60, 0)]);
  page.docs.takes({ activity: { id: "week" } }, page.cx);
  assert.ok(page.at("activity-calendar"));
  const { activity } = page.docs,
    moved = activity.place();
  assert.equal(moved.view, "week");
  const other = await open([worked("glow", 1, -60, 0)]);
  other.docs.takes({ activity: moved }, other.cx);
  assert.ok(other.at("activity-calendar"));
});

test("a session's card says when it ran", async () => {
  const page = await open([worked("glow", 1, -60, 0)]);
  page.docs.showPage("activity", page.cx);
  await page.click("activity-view-week");
  await page.click(`activity-day-${dayName(1)}`);
  page.draw();
  point(page, dayName(1), "glow");
  const { calendar } = page.docs.activity,
    [id] = calendar.near.get(dayName(1)),
    bar = calendar.laid.get(dayName(1)).bars.find((one) => one.id === id);
  assert.deepEqual([bar.from, bar.to], [noon(1, -60).getTime(), noon(1, 0).getTime()]);
});

test("a page that moves keeps its week with a story open in its days, and the week it was on", async () => {
  const some = Array.from({ length: 12 }, (_, i) => worked(`job-${i}`, i + 1, -60, 0)),
    page = await open(some);
  page.docs.showPage("activity", page.cx);
  page.docs.activity.open("job-0");
  await page.click("activity-view-week");
  await page.click("activity-before");
  await settle();
  const moved = page.docs.activity.place(),
    other = await open(some);
  assert.equal(moved.id, "job-0");
  other.docs.takes({ activity: moved }, other.cx);
  await settle();
  await other.tick();
  const { calendar } = other.docs.activity;
  assert.deepEqual([calendar.view, calendar.end], ["week", moved.from]);
  assert.ok(moved.from < Date.now() - 6 * 24 * 3_600_000);
});

test("the arrows go a week back, read the older days for it, and stop where the log starts", async () => {
  const page = await open(Array.from({ length: 12 }, (_, i) => worked(`job-${i}`, i + 1, -60, 0)));
  page.docs.showPage("activity", page.cx);
  await page.click("activity-view-week");
  const { calendar } = page.docs.activity,
    names = () => calendar.week().days.flatMap(({ bars }) => bars.map(({ by }) => by));
  assert.ok(!names().includes("job-8"));
  await page.click("activity-before");
  await settle();
  assert.deepEqual(names(), ["job-6", "job-7", "job-8", "job-9", "job-10", "job-11"]);
  const { end } = calendar;
  if (page.at("activity-before").handlers.on_click) await page.click("activity-before");
  await settle();
  assert.equal(calendar.end, end, "there's nothing before it");
  await page.click("activity-after");
  await settle();
  assert.equal(calendar.end, null);
});

test("a week that Herdr stopped reading can be asked for again", async () => {
  const page = await open(Array.from({ length: 12 }, (_, i) => worked(`job-${i}`, i + 1, -60, 0)));
  page.docs.showPage("activity", page.cx);
  await page.click("activity-view-week");
  const { calendar } = page.docs.activity;
  calendar.turning = Date.now() - 60_000;
  await page.click("activity-before");
  await settle();
  assert.notEqual(calendar.end, null);
});

test("a day that falls out of what the page has read stays in the month", async () => {
  const page = await open(
    Array.from({ length: 12 }, (_, i) => ({ id: `d${i}`, days: i + 3, title: `Thing ${i + 3}` })),
  );
  page.docs.showPage("activity", page.cx);
  await page.click("activity-view-month");
  page.draw();
  await settle();
  write(page.home, [
    { id: "n2", days: 2, title: "Thing 2" },
    { id: "n1", days: 1, title: "Thing 1" },
  ]);
  await page.docs.activity.log.load(page.cx);
  page.draw();
  await settle();
  assert.equal(page.docs.activity.calendar.month.days().size, 14);
});

test("a session that closes with nothing to show for it is still in the week", async () => {
  const page = await open([worked("glow", 1, -60, 0)]),
    { log } = page.docs.activity,
    was = log.closes.length;
  write(page.home, [{ id: "n", kind: undefined, days: 1, minutes: 30, by: "nav", session: "s-nav", closed: true }]);
  await log.load(page.cx);
  assert.equal(log.closes.length, was + 1);
});

test("who's at work now in the week is who the terminals say, however old what Home last heard is", async () => {
  const terminal = (name, status) => ({
      address: name,
      name,
      state: "live",
      status,
      program: { agent: true, name: "claude" },
      labels: {},
      created_ms: Date.now() - 1000,
    }),
    page = await open([], {
      terminals: [terminal("nav", "working"), terminal("rest", "idle")],
      shared: {
        "tc.home.work": {
          at: Date.now() - 5 * 3_600_000,
          agents: [{ name: "gone", state: "working", born: Date.now() - 30 * 3_600_000 }],
        },
      },
    });
  assert.deepEqual(
    page.docs.activity.calendar
      .week()
      .days.flatMap(({ bars }) => bars)
      .map(({ by, live }) => [by, live]),
    [["nav", true]],
  );
});

test("a day in the month keeps what HQ said of it after midnight, and one that couldn't be read is tried again", async () => {
  const page = await open(
      Array.from({ length: 12 }, (_, i) => ({ id: `d${i}`, days: i + 1, title: `Thing ${i + 1}` })),
    ),
    { log, calendar } = page.docs.activity,
    { month } = calendar,
    { readTextFile } = host.state,
    old = dayName(10);
  writeFileSync(
    join(page.home, ".local/state/activity", `${dayName(9)}.jsonl`),
    `${JSON.stringify({ id: "s", day: old, at: noon(9, -700).toISOString(), summary: { now: "HQ's own words" } })}\n`,
    { flag: "a" },
  );
  host.state.readTextFile = async (path) => (path.includes(dayName(12)) ? null : readTextFile(path));
  page.docs.showPage("activity", page.cx);
  await page.click("activity-view-month");
  page.draw();
  await settle();
  assert.ok(log.since, "older days are left for the month");
  assert.equal(month.older.days[old].all.says, "HQ's own words");
  assert.equal(month.older.days[dayName(12)], undefined);
  host.state.readTextFile = readTextFile;
  page.draw();
  await settle();
  assert.equal(month.older.days[dayName(12)], undefined, "not on every draw");
  month.tryAt = 0; // A while later.
  page.draw();
  await settle();
  assert.equal(month.older.days[dayName(12)].all.says, "Thing 12");
});

test("an older day of the month that was kept is worked out again once it has a newer recap", async () => {
  const page = await open(
      Array.from({ length: 12 }, (_, i) => ({ id: `d${i}`, days: i + 1, title: `Thing ${i + 1}` })),
    ),
    { calendar } = page.docs.activity,
    { month } = calendar,
    old = dayName(10),
    dir = join(page.home, ".local/state/activity"),
    later = new Date(Date.now() + 1000).toISOString(),
    recap = `${JSON.stringify({ id: "r", day: old, at: later, summary: { theme: "Old, and told" } })}\n`,
    says = () => month.older.days[old].all.says;
  page.docs.showPage("activity", page.cx);
  await page.click("activity-view-month");
  page.draw();
  await settle();
  assert.equal(says(), "Thing 10");
  for (const day of [old, dayName(1)]) writeFileSync(join(dir, `${day}.jsonl`), recap, { flag: "a" });
  await page.docs.activity.log.load(page.cx);
  page.draw();
  await settle();
  assert.equal(says(), "Old, and told");
});

test("the switch is there on an empty week, so there's a way back to the days", async () => {
  const page = await open([]);
  page.docs.showPage("activity", page.cx);
  page.docs.activity.ask("week", false, page.cx);
  assert.ok(page.at("activity-view-day"));
});

test("on a page too narrow for the title and the switch side by side, the switch goes under it", async () => {
  const { textPx } = await loadMod("../shared/lines.js"),
    { titleFits } = await loadMod("tc-docs/activity-calendar.js");
  assert.ok(textPx("Activity", 24) > 60);
  assert.deepEqual([titleFits(200), titleFits(342)], [false, true]);
});

test("a press opens the story as it is now, though the log went on since the pointer came onto its bar", async () => {
  const page = await open([worked("glow", 1, -60, 0), { id: "x", days: 1, by: "glow" }]),
    activity = page.docs.activity;
  page.docs.showPage("activity", page.cx);
  await page.click("activity-view-week");
  await page.click(`activity-day-${dayName(1)}`);
  page.draw();
  page.ended();
  const bar = point(page, dayName(1), "glow");
  write(page.home, [{ id: "n", days: 2, by: "nav" }]);
  await activity.log.load(page.cx);
  const seen = [];
  activity.toStory = (story) => seen.push(story);
  bar.handlers.on_click({}, page.cx);
  page.ended();
  await settle();
  assert.equal(seen.length, 1);
  assert.ok(activity.told().stories.includes(seen[0]));
});

test("the month's key is there only where the row has room for it", async () => {
  const commits = JSON.stringify({ days: { [dayName(1)]: { app: 4 } } }),
    says = async (width) => {
      const page = await open([{ id: "a", days: 1 }], { width });
      localStorage.setItem("commits", commits);
      page.docs.showPage("activity", page.cx);
      await page.click("activity-view-month");
      const all = text(page.draw());
      localStorage.removeItem("commits");
      return /Fewer commits/.test(all);
    };
  assert.deepEqual([await says(1400), await says(390)], [true, false]);
});

test("each older day of the month is kept as soon as it's worked out, and a long look isn't begun twice", async () => {
  const page = await open(
      Array.from({ length: 12 }, (_, i) => ({ id: `d${i}`, days: i + 1, title: `Thing ${i + 1}` })),
    ),
    { month } = page.docs.activity.calendar,
    kept = [],
    { setItem } = localStorage;
  localStorage.setItem = (key, value) => {
    if (key === "activity.days") kept.push(Object.keys(JSON.parse(value).days).length);
    return setItem.call(localStorage, key, value);
  };
  try {
    page.docs.showPage("activity", page.cx);
    await page.click("activity-view-month");
    page.draw();
    await settle();
  } finally {
    localStorage.setItem = setItem;
  }
  assert.ok(kept.length > 1, "a window closed midway loses only the day it was on");
  assert.deepEqual(
    kept,
    kept.toSorted((a, b) => a - b),
  );
  assert.equal(kept.length, Object.keys(month.older.days).length);
});

// What a press on a recap's menu asked of `activity`, and its answer.
function recapsOf(page, answer = async () => ({ code: 1, stdout: "", stderr: "No log" })) {
  const asked = [],
    { exec } = host.state;
  host.state.exec = async (program, args, ...rest) => {
    if (args?.[1] !== "recap") return exec(program, args, ...rest);
    asked.push(args.slice(2));
    return answer();
  };
  return asked;
}
test("Recap has the week, the month and those before them, and any days you're looking at", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 11, 16, 15).getTime() });
  const page = await open([{ id: "old", days: 70 }, { id: "a", days: 9 }, { id: "b" }], { today: true });
  page.docs.showPage("activity", page.cx);
  const { calendar } = page.docs.activity,
    asked = recapsOf(page),
    rows = () => {
      calendar.recap.setOpen(true, page.cx);
      return calendar.recap.rows().map(({ label, note }) => `${label} ${note}`.trim());
    },
    named = [
      "This week Dec 10 to 16",
      "Last week Dec 3 to 9",
      "Last 30 days Nov 17 to Dec 16",
      "Last month Nov 2026",
      "Pick two dates",
    ];
  assert.deepEqual(rows(), named, "today is no recap of its own");
  await page.click("recap-dates-last-week");
  assert.deepEqual(asked, [["2026-12-03", "2026-12-09", "--page"]]);
  assert.equal(calendar.recap.open, false);
  // The month is young, so it has the end of November too.
  await page.click("activity-view-month");
  assert.equal(text(page.at("activity-date-button")), "November and December");
  assert.deepEqual(rows(), ["The weeks shown Nov 23 to Dec 16", ...named]);
  calendar.recap.setOpen(false, page.cx);
  // A month further back.
  await page.click("activity-before");
  await page.click("activity-before");
  assert.deepEqual(rows(), ["The month shown Oct 2026", ...named]);
  const onPage = calendar.recap.rows("December 3 to 9");
  assert.ok(!onPage.some(({ label }) => label === "The month shown"), "not away from Activity");
  assert.deepEqual(
    onPage.filter(({ checked }) => checked).map(({ label }) => label),
    ["Last week"],
    "the recap you're on",
  );
  await page.click("recap-dates-shown");
  assert.deepEqual(asked.at(-1), ["2026-10-01", "2026-10-31", "--page"]);
});
test("two dates are two presses on a small month, in either order, and it stays open between them", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 11, 16, 15).getTime() });
  const page = await open([{ id: "b" }], { today: true });
  page.docs.showPage("activity", page.cx);
  const { recap } = page.docs.activity.calendar,
    asked = recapsOf(page);
  recap.setOpen(true, page.cx);
  await page.click("recap-dates-two");
  assert.ok(recap.open && seen(recap.two(theme())).includes("Press the first day"));
  assert.ok(!page.at("recap-dates-pick-2026-12-17").handlers.on_click, "still to come");
  await page.click("recap-dates-pick-2026-12-14");
  assert.ok(recap.open && seen(recap.two(theme())).includes("Press the last day"));
  await page.click("recap-dates-pick-2026-12-02");
  assert.deepEqual([recap.open, asked], [false, [["2026-12-02", "2026-12-14", "--page"]]]);
  // Left halfway, the next one begins anew.
  recap.setOpen(true, page.cx);
  await page.click("recap-dates-two");
  await page.click("recap-dates-pick-2026-12-14");
  recap.setOpen(false, page.cx);
  recap.setOpen(true, page.cx);
  assert.ok(page.at("recap-dates-week") && recap.first === null);
});
test("a recap that couldn't be made says so, and only the last one asked for counts", async () => {
  const page = await open([{ id: "b" }], { today: true });
  page.docs.showPage("activity", page.cx);
  const { calendar } = page.docs.activity,
    answers = [];
  recapsOf(page, () => new Promise((done) => answers.push(done)));
  let failed = 0;
  calendar.recap.failed = () => failed++;
  const press = (id) =>
    calendar.recap
      .rows()
      .find((row) => row.id === id)
      .action(page.cx);
  press("recap-dates-week");
  press("recap-dates-month");
  await turn();
  answers[0]({ code: 1, stdout: "", stderr: "No log" });
  await turn();
  assert.deepEqual([failed, calendar.recap.making !== null], [0, true], "the one before it says nothing");
  answers[1]({ code: 1, stdout: "", stderr: "No log" });
  await settle();
  assert.deepEqual([failed, calendar.recap.making], [1, null]);
});

test("resting on a day in the small month says what its green stands for", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 11, 16, 15).getTime() });
  const page = await open(MANY, { today: true }),
    { calendar } = page.docs.activity;
  page.docs.showPage("activity", page.cx);
  assert.equal(calendar.month.greenOf("2026-12-02"), null, "nothing while the days before aren't counted");
  localStorage.setItem("commits", JSON.stringify({ days: { "2026-12-02": { app: 1204 }, "2026-12-03": { app: 1 } } }));
  assert.equal(calendar.month.greenOf("2026-12-02"), "1,204 commits");
  assert.equal(calendar.month.greenOf("2026-12-03"), "1 commit");
  assert.equal(calendar.month.greenOf("2026-12-04"), "0 commits");
  assert.equal(calendar.month.greenOf("2026-08-01"), null, "nobody counted the commits of a day that far back");
  localStorage.removeItem("commits");
});
