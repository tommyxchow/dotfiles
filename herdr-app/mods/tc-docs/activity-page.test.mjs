import { test } from "node:test";
import assert from "node:assert/strict";
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { host, loadMod, find, findAll, kids, layOut, nested, seen, text, style, theme } from "../../test/fake-host.mjs";
import { dress } from "../../shared/look.js";
import { tempFolder } from "../../test/temp-folder.mjs";

// Waits for what a click or a tick started, and for all that starts in turn. What the page starts as it
// opens is left out, since it watches for as long as the page is open.
const started = new Set(), turn = () => new Promise((resolve) => setImmediate(resolve));
async function settle() {
  do { await Promise.all([...started].map((work) => work.finally(() => started.delete(work)))); await turn(); } while (started.size);
}
const two = (n) => String(n).padStart(2, "0");
// Noon some days back, so an entry is on the day its test means at any hour.
const noon = (days, minutes = 0) => { const d = new Date(); d.setHours(12, minutes, 0, 0); d.setDate(d.getDate() - days); return d; };
function write(home, entries) {
  const dir = join(home, ".local/state/activity");
  mkdirSync(join(dir, "reports"), { recursive: true });
  for (const { days = 1, minutes = 0, ...entry } of entries) {
    const at = noon(days, minutes);
    appendFileSync(join(dir, `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}.jsonl`), `${JSON.stringify({ at: at.toISOString(), kind: "shipped", title: `Work ${entry.id}`, ...entry })}\n`);
  }
  return dir;
}
const SOME = [{ id: "a", days: 2, by: "nav" }, { id: "b", kind: "decided", minutes: 1 }, { id: "c", minutes: 2, more: "First.\nSecond.", report: "2026-12-19-c.md", repo: "app" }];

async function open(entries = SOME, { width = 1400, height = 1000, ...state } = {}) {
  const home = tempFolder("docs-activity-"), dir = write(home, entries);
  writeFileSync(join(dir, "reports/2026-12-19-c.md"), "All of it, with **bold** words.\n\n## Checked\n\nYes.\n");
  host.reset({ home, appHome: home, window: { platform: "macos", visible: true }, exec: async () => ({ code: 0, stdout: "", stderr: "" }), readTextFile: async (path) => { try { return readFileSync(path, "utf8"); } catch { return null; } }, ...state });
  const { default: Docs } = await loadMod("tc-docs/main.js");
  const page = async () => {
    const went = [], after = [], soon = [], ticks = [], cx = { new: (View, props) => nested(View, props, cx), notify() {}, theme: () => ({ typography: { mono: "Nordwand Mono", mono_md: { size: 13 } } }), open_url: (url) => went.push(["open", url]), write_to_clipboard: (words) => went.push(["copy", words]), stop_propagation() {}, sleep: (ms) => (ms > 100 ? new Promise(() => {}) : Promise.resolve()), focus_handle: () => ({ focus() {} }), timer: { every: (_ms, fn) => ticks.push(fn), after: (ms, fn) => { if (ms) after.push(fn); else soon.push(fn); } } };
    cx.spawn = (fn) => { fn(cx); };
    started.clear();
    const docs = new Docs(), draw = () => docs.render(cx), at = (id) => find(draw(), id);
    const ended = () => { for (const fn of soon.splice(0)) fn(cx); }; // A draw or a press is over.
    docs.init(null, cx); docs.born = Infinity; docs.activity.pieces.ahead = Infinity; // As if made for whatever a test asks it.
    while (!docs.activity.log.ready || !docs.docs) await turn();
    cx.spawn = (fn) => { started.add(Promise.resolve(fn(cx))); };
    Object.assign(docs, { width, height });
    const read = async () => { while (docs.activity.gists.asked.size) await turn(); }; // An open entry waits for its report.
    return { docs, cx, draw, at, went, after, read, tick: async () => { for (const tick of ticks) tick(cx); await settle(); }, click: async (id) => { at(id).handlers.on_click({}, cx); ended(); await settle(); await read(); }, ended };
  };
  return { ...await page(), again: page, home };
}
// The report's words, which are drawn as Markdown.
const report = (page) => findAll(page.at("entry-c-box"), (n) => n.arg?.text && !n.arg.id.endsWith("-words")).map((n) => n.arg.text);
// What the page lists, from the top: days and titles.
const lines = (page) => findAll(page.at("activity-list"), (n) => /^line-/.test(n.elementId ?? "")).slice(1, -1).map((line) => text(line).trim());

test("Activity has each day's entries under its date, the newest first", async () => {
  const page = await open(), day = (days) => (days === 1 ? "Yesterday" : "") + noon(days).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" }).replace(", ", days === 1 ? ", " : "");
  page.docs.showPage("activity", page.cx);
  assert.deepEqual(lines(page), [day(1), "Work cin app12:02pm", "Work b12:01pm", day(2), "Work anav12:00pm"]);
  assert.equal(text(kids(page.at("activity-list"))[1]), "ActivityAll3Shipped2Decided1", "a kind with nothing in it has no chip");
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
  assert.equal(box(), "Work cin app12:02pmAll of it, with bold wordsOpen the report", "in the few words that say what it means");
  await page.click("entry-c-report");
  assert.equal(box(), "Work cin app12:02pmHide the reportAll of it, with **bold** words.CheckedYes.", "which takes the story's place");
  assert.deepEqual(report(page), ["All of it, with **bold** words.", "Yes."]);
  assert.equal(style(page.at("entry-c-box"), "bg"), dress(theme()).hover);
  await page.click("entry-b");
  assert.equal(box(), "Work cin app12:02pm", "one at a time");
  await page.click("entry-b");
  assert.equal(page.at("entry-b-box") && text(page.at("entry-b-box")), "Work b12:01pm");
});

test("an open entry that shipped says how long it took, and only once it's open", async () => {
  const work = { kind: undefined, days: 1, session: "s", branch: "main", repo: "app", sha: "abc" }, time = (minutes) => noon(1, minutes).toISOString();
  const page = await open([{ ...work, id: "d", title: "The menu is live", closed: true, ahead: 1, minutes: 60, began: time(0) }, { ...work, id: "push-abc", push: "passed", minutes: 125, since: time(120) }]);
  page.docs.showPage("activity", page.cx);
  assert.doesNotMatch(seen(page.at("entry-d-box")), /Live in/);
  await page.click("entry-d");
  assert.match(seen(page.at("entry-d-box")), /12:00pmLive in 2h, partly waiting2:00pm/);
});

test("an open entry has the whole sentence where the log cut its title, and a decision, which has no report, keeps its own", async () => {
  const start = "A sentence that goes on for so long that the log had to stop in the middle", page = await open([{ id: "l", title: `${start}…`, report: "2026-12-19-l.md" }, { id: "m", kind: "decided", title: "95b: Yes, as it was drawn in Herdr's…" }]);
  writeFileSync(join(page.home, ".local/state/activity/reports/2026-12-19-l.md"), `${start} of what it says. More.`);
  page.docs.showPage("activity", page.cx);
  assert.match(seen(page.at("entry-l-box")), /in the middle…/);
  await page.click("entry-l"); assert.match(seen(page.at("entry-l-box")), /stop in the middle of what it says/);
  await page.click("entry-m"); assert.match(seen(page.at("entry-m-box")), /in Herdr's…/);
});

test("an open entry's copy button is beside its title and leaves the row open, and one with nothing more to say has no room under it", async () => {
  const page = await open();
  page.docs.showPage("activity", page.cx);
  assert.equal(page.at("entry-b-copy"), null, "only an open one has it");
  await page.click("entry-b");
  layOut(page.at("entry-b"), page.cx);
  assert.ok(find(page.at("entry-b"), "entry-b-copy"), "on the title's own row");
  assert.equal(kids(page.at("entry-b-box")).at(-1).elementId, "entry-b", "with nothing under it");
  page.at("entry-b-copy").handlers.on_click({}, page.cx); // Its "Copied" goes away on a clock this page never runs.
  assert.match(page.went.at(-1)[1], /^About "Work b" /);
  assert.ok(page.at("entry-b-copy"), "still open");
});

test("a link in a report opens only a web address or a doc, and does what a doc's link does with any other file", async () => {
  const page = await open(), { activity } = page.docs;
  page.docs.showPage("activity", page.cx); await page.click("entry-c"); await page.click("entry-c-report");
  const own = page.home.replaceAll("\\", "/"), doc = `${own}/docs/a/plan.md`, said = [], follow = async (link) => {
    page.docs.said.now = null; page.went.length = 0;
    findAll(page.at("entry-c-box"), (n) => n.handlers?.on_link_click)[0].handlers.on_link_click(link, page.cx);
    await settle();
    said.push([link.replace(own, "~"), page.went.map(([, what]) => what.replace(own, "~")).join(), page.docs.said.now?.words ?? null]);
  };
  writeFileSync(join(page.home, "rows.csv"), "a,b\n");
  for (const link of ["https://a.test/x", doc, "~/docs/a/plan.md", "~/docs/a/plan.md#two", "#checked", "javascript:alert(1)", "//host/share/x", "src/nav.js", `${own}/rows.csv`, `${own}/gone.csv`]) await follow(link);
  assert.deepEqual(said, [
    ["https://a.test/x", "https://a.test/x", null], ["~/docs/a/plan.md", "", null], ["~/docs/a/plan.md", "", null], ["~/docs/a/plan.md#two", "", null], ["#checked", "", null],
    ["javascript:alert(1)", "javascript:alert(1)", "Copied the address"], ["//host/share/x", "//host/share/x", "Copied the path to x"],
    ["src/nav.js", "src/nav.js", "Copied the path to nav.js"], // Where that is, a report doesn't say.
    ["~/rows.csv", "~/rows.csv", "Copied the path to rows.csv"], ["~/gone.csv", "", "Couldn't find gone.csv"],
  ]);
  assert.deepEqual(host.ran, [[`tc-docs.read=${doc}`, undefined], [`tc-docs.read=${doc}`, undefined], [`tc-docs.read=${doc}#two`, undefined]]);
});

test("a report that is open follows its entry to a newer one", async () => {
  const page = await open();
  page.docs.showPage("activity", page.cx); await page.click("entry-c"); await page.click("entry-c-report");
  writeFileSync(join(page.home, ".local/state/activity/reports/2026-12-19-d.md"), "What it says now.\n");
  write(page.home, [{ id: "c", minutes: 5, report: "2026-12-19-d.md" }]);
  await page.docs.activity.log.load(page.cx);
  await page.tick();
  assert.deepEqual(report(page), ["What it says now."]);
});

test("each entry's icon is on one line down the day, which starts and ends with it and runs on past an open one", async () => {
  const page = await open([...SOME, { id: "d", minutes: 3 }]);
  page.docs.showPage("activity", page.cx);
  // A row's piece starts under its own icon and reaches past the row to the next one, all of it as far across as the icon's middle.
  const joints = (id) => kids(page.at(`entry-${id}-box`)).filter((one) => style(one, "w") === 1);
  assert.deepEqual(["d", "c", "b", "a"].map((id) => joints(id).length), [1, 1, 0, 0]);
  assert.equal(new Set(["d", "c"].flatMap(joints).map((one) => style(one, "left"))).size, 1);
  assert.ok(style(joints("d")[0], "top") > 0 && style(joints("d")[0], "bottom") < 0);
  await page.click("entry-c");
  assert.equal(style(joints("c")[0], "bottom"), style(joints("d")[0], "bottom"), "down to the next one, however long its story");
});

test("the close command takes you from Activity to the list, and it opens again after", async () => {
  const page = await open();
  page.docs.showPage("activity", page.cx);
  page.docs.runCommand("close", page.cx);
  assert.equal(page.at("activity-list"), null);
  page.docs.showPage("activity", page.cx);
  assert.ok(page.docs.scrolls.get("activity"));
  assert.ok(page.at("activity-list"));
});

test("days with nothing to show are passed over on the way to older ones", async () => {
  const waits = [...Array(9)].map((_, i) => ({ id: `w${i}`, days: i + 1, closed: true, kind: undefined, ahead: 1 }));
  const page = await open([{ id: "old", days: 12 }, ...waits]);
  page.docs.show("activity", page.cx);
  await page.click("activity-earlier");
  assert.ok(page.at("entry-old"));
});

test("a long stretch of days with nothing to show takes one press, and one at the log's end leaves the page as it is", async () => {
  const waits = (from, count) => [...Array(count)].map((_, i) => ({ id: `w${from + i}`, days: from + i, closed: true, kind: undefined, ahead: 1 }));
  const far = await open([{ id: "old", days: 40 }, ...waits(1, 30)]);
  far.docs.show("activity", far.cx);
  await far.click("activity-earlier");
  assert.ok(far.at("entry-old"));

  const week = [...Array(7)].map((_, i) => ({ id: `d${i}`, days: i + 1 })), end = await open([...week, ...waits(8, 1)]);
  end.docs.showPage("activity", end.cx);
  await end.click("activity-earlier");
  assert.ok(end.at("entry-d0"));
  assert.equal(end.at("activity-earlier"), null, "there is nothing older");
  assert.equal(end.at("activity-latest"), null);
});

test("a report that has gone says so, and an entry with none has no link to it", async () => {
  const page = await open([{ id: "a", report: "2026-12-19-gone.md" }, { id: "b" }]);
  page.docs.showPage("activity", page.cx); await page.click("entry-a"); await page.click("entry-a-report");
  assert.match(text(page.at("entry-a-box")), /The report isn't there any more\.$/);
  await page.click("entry-b");
  assert.equal(page.at("entry-b-report"), null);
});

test("the sidebar's ask opens the page at an entry, whatever was filtered, and its report", async () => {
  const page = await open(), ask = (activity) => { host.state.shared["tc.docs.open"] = { activity, at: Date.now() + (ask.n = (ask.n ?? 0) + 1) }; return page.tick(); };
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
  await ask({ id: "nothing" });
  assert.ok(page.at("activity-list"), "one that's gone still opens the page");
});

test("the sidebar row takes the commands, and opens the page where docs open", async () => {
  const home = tempFolder("docs-activity-");
  host.reset({ home, focused: { tab: "t1" } });
  const { openActivity } = await loadMod("../shared/docs-open.js");
  openActivity("c", true);
  assert.deepEqual(host.state.shared["tc.docs.open"].activity, { id: "c", report: true });
  assert.equal(host.ran[0][0], "tab.new");
});

test("a reload comes back to Activity with the same entry open, and moving the page takes it along", async () => {
  const page = await open();
  page.docs.showPage("activity", page.cx); await page.click("entry-c"); await page.click("entry-c-report");
  const again = await page.again();
  again.at("entry-c-box"); await again.read();
  assert.match(seen(again.at("entry-c-box")), /All of it, with bold wordsOpen the report/);
  host.state.focused = { tab: "t1" }; host.state.panes = [{ pane: "p1", mod: "tc-docs", tab: "t1" }, { pane: "p2", terminal: "x", tab: "t1" }];
  page.docs.move("tab");
  assert.deepEqual(host.state.shared["tc.docs.open"].activity, { id: "c", report: true });
});

test("a week shows at a time, and the page goes back to the latest", async () => {
  const page = await open([...Array(10)].map((_, i) => ({ id: `d${9 - i}`, days: 9 - i })));
  page.docs.showPage("activity", page.cx);
  const shown = () => lines(page).filter((line) => line.includes("Work")).map((line) => line.match(/d\d/)[0]);
  assert.deepEqual(shown(), ["d0", "d1", "d2", "d3", "d4", "d5", "d6"]);
  await page.click("activity-earlier");
  assert.deepEqual(shown(), ["d7", "d8", "d9"]);
  assert.equal(page.at("activity-earlier"), null, "nothing is left to show");
  assert.equal(page.docs.scrolls.get("activity").scrolledTo?.at(-1) ?? 0, 0);
  await page.click("activity-latest");
  assert.equal(shown()[0], "d0");
  assert.equal(page.at("activity-latest"), null);
  await page.click("activity-earlier");
  host.state.shared["tc.docs.open"] = { activity: { id: "d1" }, at: Date.now() + 1 };
  await page.tick();
  assert.equal(shown()[0], "d0", "the sidebar's ask comes back to the week it's in");
});

test("a week too busy to draw in time shows fewer of its days, and the rest are a press away", async () => {
  const page = await open([0, 1, 2].flatMap((days) => [...Array(180)].map((_, i) => ({ id: `${days}-${i}`, days: days + 1 })))), count = () => lines(page).filter((line) => line.includes("Work")).length;
  page.docs.showPage("activity", page.cx);
  assert.equal(count(), 360);
  await page.click("activity-earlier");
  assert.equal(count(), 180);
});

test("what shipped has its last step under what it was, and search finds it by either", async () => {
  const page = await open([{ id: "c", minutes: 2, title: "Wait for the session", more: "It no longer flickers.", last: "Two nits are fixed" }, { id: "d", minutes: 3 }]);
  page.docs.showPage("activity", page.cx);
  await page.click("entry-c");
  assert.equal(seen(page.at("entry-c-box")), "Wait for the session12:02pmIt no longer flickers.Last step: Two nits are fixed");
  await page.click("entry-d");
  assert.equal(seen(page.at("entry-d-box")), "Work d12:03pm", "and nothing where there's none");
  page.docs.activity.box.set_value("nits"); page.docs.activity.box.listeners.change({}, page.cx); await settle();
  assert.equal(lines(page).filter((line) => /[ap]m/.test(line)).length, 1);
});

test("search looks in every day kept, at the title, the story, the name, the kind and the day", async () => {
  const page = await open([...SOME, { id: "old", days: 40, title: "Invoices add the tax", more: "It was folded in." }, ...[...Array(9)].map((_, i) => ({ id: `f${i}`, days: 10 + i }))]);
  page.docs.showPage("activity", page.cx);
  const type = async (words) => { page.docs.activity.box.set_value(words); page.docs.activity.box.listeners.change({}, page.cx); await settle(); return lines(page).filter((line) => /[ap]m/.test(line)).map((line) => line.replace(/12:\d\dpm$/, "")); };
  assert.deepEqual(await type("tax folded"), ["Invoices add the tax"]);
  assert.deepEqual(await type("NAV"), ["Work anav"]);
  assert.deepEqual(await type("decided yesterday"), ["Work b"]);
  assert.equal((await type("work")).length, 12, "what it finds isn't held to a week");
  const real = Date.now; Date.now = () => real() + 86400_000;
  try { assert.deepEqual(await type("decided yesterday"), [], "a page left open past midnight"); } finally { Date.now = real; }
  for (const clear of [() => page.click("activity-find-clear"), () => page.docs.key({ key: "escape", keystroke: "escape" }, page.cx)]) {
    await type("work"); assert.equal(text(page.at("activity-find-note")), "12");
    await clear(); assert.deepEqual([page.docs.activity.query, page.docs.activity.hits, page.at("activity-find-note")], ["", null, null]);
  }
  assert.deepEqual(await type("nothing like it"), []);
  assert.match(text(page.at("activity-list")), /Nothing matches “nothing like it”/);
  page.click("activity-none"); assert.equal(page.docs.activity.query, "");
  assert.deepEqual(await type("brand new"), []);
  write(page.home, [{ id: "n", title: "Brand new" }]);
  await page.docs.activity.log.load(page.cx);
  await page.tick();
  assert.ok(page.at("entry-n"), "one that comes in while a search is up is looked at too");
  host.state.shared["tc.docs.open"] = { activity: { id: "c" }, at: Date.now() + 1 };
  await page.tick();
  assert.equal(page.docs.activity.box.value(), "", "the sidebar's ask clears it");
  assert.ok(page.at("entry-c"));
});

test("typing on while the older days are still being read searches those too", async () => {
  const page = await open([...SOME, ...[...Array(9)].map((_, i) => ({ id: `f${i}`, days: 10 + i })), { id: "old", days: 40, title: "Invoices" }]), { box } = page.docs.activity;
  page.docs.showPage("activity", page.cx);
  for (const words of ["i", "in", "invoices"]) { box.set_value(words); box.listeners.change({}, page.cx); }
  await settle();
  await page.tick();
  assert.ok(page.at("entry-old"));
});

test("an entry read while it's still being written shows once it's whole", async () => {
  const page = await open([]), at = noon(1), file = join(page.home, ".local/state/activity", `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}.jsonl`);
  const line = `${JSON.stringify({ id: "a", at: at.toISOString(), kind: "shipped", title: "Whole" })}\n`, log = page.docs.activity.log, titles = async () => { await log.load(page.cx); return log.entries.map((entry) => entry.title); };
  writeFileSync(file, line.slice(0, 30));
  assert.deepEqual(await titles(), []);
  appendFileSync(file, line.slice(30));
  assert.deepEqual(await titles(), ["Whole"]);
});

test("with nothing logged the page says what will show, and nothing else", async () => {
  const page = await open([]);
  page.docs.show("activity", page.cx);
  assert.equal(text(page.at("activity-list")).trim(), "ActivityWhat your agents ship, what you decide and what goes wrong shows up here.");
});

test("in a narrow pane the time and the name go under the title", async () => {
  const page = await open(SOME, { width: 400 });
  page.docs.showPage("activity", page.cx);
  assert.equal(text(page.at("entry-c")), "Work c12:02pmin app");
});

test("asked for one kind, the page opens on that kind alone, and an entry of another kind asked for next takes the filter off", async () => {
  const page = await open();
  page.docs.activity.ask("decided", undefined, page.cx); page.docs.showPage("activity", page.cx); await page.tick();
  assert.equal(lines(page).length, 2);
  assert.match(lines(page)[1], /^Work b/);
  page.docs.activity.ask("c", undefined, page.cx); await page.tick();
  assert.ok(page.at("entry-c-box"));
});

test("a session's closing line gives its name an icon, though it adds no entry", async () => {
  const page = await open([{ id: "a", by: "nav" }]), known = () => page.docs.activity.log.apps.names.get("nav")?.name;
  assert.equal(known(), undefined);
  write(page.home, [{ id: "z", by: "nav", kind: undefined, closed: true, session: "ses_1", ahead: 1, sha: "f", branch: "x" }]);
  await page.docs.activity.log.load(page.cx);
  assert.deepEqual([page.docs.activity.log.entries.length, known()], [1, "OpenCode"]);
});

// Herdr cuts a draw off at about 50ms, and the first one once took every row of the log, each with a headline to work out.
test("the first draw of a long log takes a screenful and a few more, whose headlines are all worked out before it", async () => {
  const long = "CI passed for 1a2b3c4, so the menu opens at once", page = await open([...Array(300)].map((_, i) => ({ id: `n${i}`, minutes: i % 60, days: 1 + Math.floor(i / 60), title: `${long} ${i}`, report: "2026-12-19-c.md" }))), { activity } = page.docs;
  Object.assign(activity.pieces, { ahead: 0.25, movedAt: 0, enough: Infinity }); // A slow computer stops at the screenful.
  page.docs.showPage("activity", page.cx);
  const rows = () => findAll(page.draw(), (n) => /^entry-n\d+-box$/.test(n.elementId ?? ""));
  const drawn = rows();
  assert.ok(drawn.length > 20 && drawn.length < 100, `${drawn.length} rows`);
  assert.match(text(drawn[0]), /The menu opens at once \d+/);
  // A draw works none out itself, however it comes to one that isn't ready.
  const [first] = activity.log.entries; activity.log.entries = [{ ...first, title: `${long} today` }, ...activity.log.entries.slice(1)];
  assert.match(text(rows()[0]), /CI passed for 1a2b3c4/);
});

// Herdr lays the page out as its rows really are and scrolls a draw or two after it's asked to, while the rows over the one
// asked for are still being measured.
test("the page opened at an entry far down stops right at it, and stays with the person who scrolls meanwhile", async () => {
  const wraps = (i) => i % 10 === 0, high = (key) => (key === "head" ? 140 : key === "foot" ? 110 : key.startsWith("day-") ? 60 : wraps(Number(key.slice(7))) ? 54 : 32);
  const real = Date.now;
  for (const [late, wheels] of [[0, false], [2, false], [2, true]]) {
    const page = await open([...Array(300)].map((_, i) => ({ id: `n${i}`, kind: "decided", minutes: i % 60, days: 1 + Math.floor(i / 60) }))), { cx, docs } = page, { activity } = docs, timers = [], landing = [];
    let now = real(), dirty = true, tree = null; Date.now = () => now;
    try {
      Object.assign(activity.pieces, { ahead: 0.25, movedAt: 0 });
      cx.timer.after = (ms, then) => timers.push({ at: now + ms, then }); cx.notify = () => { dirty = true; };
      docs.showPage("activity", cx);
      const scroll = docs.scrolls.get("activity"); scroll.viewport = 1000; scroll.scroll_to_item = () => landing.push(late);
      activity.ask("n290", false, cx);
      for (let frame = 0; frame < 120; frame++) {
        now += 16;
        for (const timer of timers.filter(({ at }) => at <= now)) { timers.splice(timers.indexOf(timer), 1); timer.then(cx); }
        if (wheels && frame === 8) { find(tree, "activity-list").handlers.on_scroll_wheel({}, cx); landing.length = 0; scroll.y = 500; }
        if (dirty) { dirty = false; tree = page.draw(); }
        landing.forEach((left, i) => { landing[i] = left - 1; });
        while (landing.length && landing[0] < 0) { landing.shift(); if (activity.anchor) scroll.y = activity.anchor.top; }
        for (const line of findAll(tree, (n) => /^line-/.test(n.elementId ?? ""))) line.handlers.on_size_change({ height: high(line.elementId.replace(/^line-\d+-/, "")) }, cx);
      }
      const at = activity.stood.keys.indexOf("entry-n290"), off = Math.round(activity.stood.tops[at] - scroll.y);
      assert.equal(activity.heights.size, activity.stood.keys.length, "all measured");
      if (wheels) assert.ok(scroll.y < 1500, `${scroll.y}`); else assert.equal(off, 0, `a scroll that lands ${late} draws late`);
    } finally { Date.now = real; }
  }
});

test("what a search finds in the older days has its headline from the first draw", async () => {
  const page = await open([...Array(900)].map((_, i) => ({ id: `n${i}`, minutes: i % 60, days: 1 + Math.floor(i / 30), title: `CI passed for 1a2b3c4, so step ${i} is ${i < 600 ? "quick" : "slow"}`, report: "2026-12-19-c.md" }))), { activity } = page.docs, first = [];
  const { notify } = page.cx, real = Date.now; let now = real();
  page.cx.notify = () => { if (activity.hits?.length && !first.length) first.push(...findAll(page.draw(), (n) => /^entry-n\d+-box$/.test(n.elementId ?? "")).slice(0, 20).map(text)); };
  Object.assign(activity.pieces, { ahead: 0.25 }); page.docs.showPage("activity", page.cx);
  Date.now = () => (now += 0.2); // Slow enough that the rest of the log is still being worked out.
  try { activity.search("slow", page.cx); for (let i = 0; i < 400 && !first.length; i++) await turn(); } finally { Date.now = real; page.cx.notify = notify; }
  assert.equal(first.length, 20);
  assert.deepEqual(first.filter((row) => !/^Step \d+ is slow/.test(row)), []);
});

test("a long page draws only the rows near the view, and says where the rest are", async () => {
  const page = await open([...Array(300)].map((_, i) => ({ id: `n${i}`, minutes: i % 60, days: 1 + Math.floor(i / 60) }))), { activity } = page.docs;
  page.docs.showPage("activity", page.cx);
  activity.pieces.ahead = 0.5; activity.pieces.enough = 0; activity.pieces.movedAt = 0;
  const scroll = page.docs.scrolls.get("activity"), rows = (at) => findAll(at, (n) => /^entry-n\d+-box$/.test(n.elementId ?? "")).length;
  // Drawn a few at a time until each has been measured once.
  for (let i = 0; i < 80; i++) { for (const line of findAll(page.draw(), (n) => /^line-/.test(n.elementId ?? ""))) line.handlers.on_size_change({ height: 32 }, page.cx); }
  activity.pieces.movedAt = 0;
  assert.ok(rows(page.draw()) <= 400 / 32 + 2 + 7, "no more than the blocks that fill the view, with no time left to draw ahead");
  assert.equal(activity.stood.tops.at(-1), 32 * (300 + 5 + 2));
  scroll.y = 5000;
  assert.ok(rows(page.draw()) > 5 && !page.at("entry-n59-box"), "and those further down once it's there");
  // The search box keeps the keyboard only while it's drawn.
  assert.equal(page.at("activity-find"), null);
  activity.finding = true; assert.ok(page.at("activity-find")); activity.finding = false;
  // A block is drawn again only when something it shows has changed.
  const { views } = activity.views, told = [], first = () => findAll(page.at("activity-list"), (n) => /^entry-n\d+$/.test(n.elementId ?? ""))[0].elementId;
  page.ended(); page.draw(); page.ended();
  page.cx.notify = (view) => { if (view) told.push(view); };
  page.draw(); page.ended();
  assert.deepEqual([views.size > 1, told.length], [true, 0]);
  await page.click(first());
  page.draw(); page.ended();
  assert.equal(told.length, 1, "the one with the row that opened");
  // One above that comes out taller takes the page along with it.
  activity.heights.set("head", 132);
  page.draw();
  assert.equal(activity.anchor.top, 5100);
});
