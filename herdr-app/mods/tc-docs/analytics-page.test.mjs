import { test } from "node:test";
import assert from "node:assert/strict";
import { empty, first, heavy, numbers } from "../../parts/tc-parts/made-up-numbers.js";
import { find, findAll, host, loadMod, nested, style, text, theme } from "../../test/fake-host.mjs";

const { plainly } = await import("../../shared/pretty.js");
const { AnalyticsPage } = await loadMod("tc-docs/analytics-page.js");
const NOW = new Date(2026, 11, 25, 16, 40).getTime();
const turn = () => new Promise((resolve) => setImmediate(resolve));
const HOME = "/home/me";

// A page over made-up files, with a program that answers as `run` says.
function open({ make = numbers, run = () => ({ left: 0, all: 0 }), width = 1300, kept = {}, visible = true } = {}) {
  const files = new Map(),
    ran = [],
    soon = [],
    late = [];
  let notified = 0;
  const put = (make, now = NOW) => {
    for (const [name, many] of [
      ["week", 7],
      ["month", 28],
    ])
      files.set(`${HOME}/.local/state/analytics/${name}.json`, JSON.stringify(make(now, many)));
  };
  if (make) put(make);
  host.reset({
    home: HOME,
    window: { platform: "windows", visible },
    localStorage: kept,
    readTextFile: async (path) => files.get(path) ?? null,
    exec: async (program, args) => {
      ran.push([program, ...args]);
      const said = await run(ran.length);
      if (said instanceof Error) throw said;
      return said?.code ? { stdout: "", ...said } : { code: 0, stdout: JSON.stringify(said), stderr: "" };
    },
  });
  const cx = {
    notify: () => notified++,
    stop_propagation() {},
    new: (View, props) => nested(View, props, cx),
    sleep: () => Promise.resolve(),
    theme: () => ({}),
    spawn: (task) => void task(cx),
    timer: { every() {}, after: (ms, then) => (ms ? late : soon).push(then) },
  };
  const page = new AnalyticsPage(),
    draw = () => page.render(theme(), { width, top: 40, tight: false }, cx);
  return {
    page,
    cx,
    put,
    files,
    ran,
    draw,
    says: () => plainly(text(draw())),
    drawn: () => notified,
    after: () => late.splice(0).forEach((then) => then(cx)),
    async tick(now = NOW, isUp = true) {
      page.tick(cx, isUp, now);
      for (let i = 0; i < 8; i++) await turn();
    },
    press: (id) => find(draw(), id).handlers.on_click({}, cx),
  };
}
const QUESTIONS = [
  "Is this week normal?",
  "Where did the usage go?",
  "Is it getting faster to ship?",
  "What takes the longest?",
  "When do agents wait for you?",
];

test("it opens with what's kept, before the program has said anything", async () => {
  const it = open({ run: () => new Promise(() => {}) });
  await it.tick();
  const says = it.says();
  for (const question of QUESTIONS) assert.ok(says.includes(question), question);
  assert.ok(says.includes("$2,839 at API prices"));
  assert.deepEqual(it.ran, [["node", `${HOME}/.local/bin/token-spend`, "analytics", "4000"]]);
});

test("the month is there as soon as it's picked, and it's what the page opens with from then on", async () => {
  const it = open();
  await it.tick();
  it.press("analytics-period-month");
  assert.ok(it.says().includes("Is this month normal?"));
  assert.equal(host.state.localStorage?.["analytics.period"] ?? localStorage.getItem("analytics.period"), "month");
  assert.equal(it.ran.length, 1);
});

test("the program runs once a minute in sight, and never with the page away or the window hidden", async () => {
  const it = open();
  await it.tick();
  const at = it.page.ranAt;
  await it.tick(at + 59_000);
  assert.equal(it.ran.length, 1);
  await it.tick(at + 60_000);
  assert.equal(it.ran.length, 2);
  await it.tick(it.page.ranAt + 600_000, false);
  assert.equal(it.ran.length, 2);
  const hidden = open({ visible: false });
  await hidden.tick();
  assert.equal(hidden.ran.length, 0);
});

test("with more to read it goes on a second later, also behind another page, until all of it is read", async () => {
  const it = open({ run: (nth) => ({ left: Math.max(0, 200 - 100 * nth), all: 200 }) });
  await it.tick();
  await it.tick(it.page.ranAt + 500, false);
  assert.equal(it.ran.length, 1);
  await it.tick(it.page.ranAt + 1000, false);
  assert.equal(it.ran.length, 2);
  await it.tick(it.page.ranAt + 5000, false);
  assert.equal(it.ran.length, 2);
});

test("while another window has the program at work, this one tries again in its own time", async () => {
  const it = open({ run: (nth) => (nth === 1 ? { left: 9, all: 10 } : null) });
  await it.tick();
  await it.tick(it.page.ranAt + 1000);
  assert.equal(it.page.failed, null);
  assert.equal(it.page.left, 9);
});

test("the same numbers a minute later draw nothing, and new ones do", async () => {
  const it = open();
  await it.tick();
  const drew = it.drawn();
  it.put(numbers, NOW + 60_000);
  await it.tick(it.page.ranAt + 60_000);
  assert.equal(it.drawn(), drew);
  it.put(heavy, NOW + 120_000);
  await it.tick(it.page.ranAt + 60_000);
  assert.ok(it.drawn() > drew);
});

test("a file cut in half or from before an update leaves what's there", async () => {
  const it = open();
  await it.tick();
  const was = it.page.span;
  for (const text of ['{"v":1,"at":1,"da', JSON.stringify({ ...numbers(NOW), v: 0 })]) {
    it.files.set(`${HOME}/.local/state/analytics/week.json`, text);
    await it.tick(it.page.ranAt + 60_000);
    assert.equal(it.page.span, was);
  }
});

test("with nothing kept yet it waits a moment, then says what it does, and fills in", async () => {
  let done;
  const it = open({ make: null, run: () => new Promise((then) => (done = then)) });
  await it.tick();
  assert.equal(it.says(), "AnalyticsWeekMonth");
  it.after();
  assert.ok(it.says().includes("Working these out for the first time"));
  it.put(numbers);
  done({ left: 0, all: 0 });
  await turn();
  await turn();
  assert.ok(it.says().includes("Is this week normal?"));
});

test("a program that fails says why once with nothing to show, and Try again runs it at once", async () => {
  const it = open({
    make: null,
    run: (nth) => (nth === 1 ? { code: 1, stderr: "at x\nNo room on the disk\n" } : { left: 0, all: 0 }),
  });
  await it.tick();
  assert.ok(it.says().includes("The numbers couldn't be worked outNo room on the diskTry again"));
  await it.tick(it.page.ranAt + 1000);
  assert.equal(it.ran.length, 1, "not each second");
  it.put(numbers);
  it.press("analytics-again");
  for (let i = 0; i < 8; i++) await turn();
  assert.equal(it.ran.length, 2);
  assert.ok(it.says().includes("Is this week normal?"));
});

test("with old numbers and a program that fails, the page keeps them and says from when they are", async () => {
  const it = open({ run: () => new Error("spawn node ENOENT") });
  await it.tick();
  const says = it.says();
  assert.ok(says.includes("Is this week normal?"));
  assert.match(says, /From .*since it can't be worked out now/);
});

test("what this computer has no source for is left out, and with none of them it says so", async () => {
  const it = open({ make: empty });
  await it.tick();
  const says = it.says();
  assert.ok(says.includes("Nothing was used this week."));
  for (const question of QUESTIONS.slice(2)) assert.ok(!says.includes(question), question);
  const none = open({ make: (now) => ({ ...empty(now), usage: null, normal: [] }) });
  await none.tick();
  assert.ok(none.says().includes("Nothing to show yet"));
});

test("in the first days a part keeps its place and says when there will be something", async () => {
  const it = open({ make: first });
  await it.tick();
  const says = it.says();
  for (const question of QUESTIONS) assert.ok(says.includes(question), question);
  assert.ok(says.includes("Reading what was used, 38% so far"));
  assert.ok(says.includes("Claude Code's files are still being read"));
  assert.ok(says.includes("Known from January 19"));
});

test("the day under the pointer is lit in all three charts, and what it had is said in place of the answer", async () => {
  const it = open();
  await it.tick();
  const hover = (chart, day, over) => find(it.draw(), `${chart}-day-${day}`).handlers.on_hover(over, it.cx);
  hover("usage-days", 4, true);
  const says = it.says();
  assert.equal(says.split("Wednesday, December 23").length - 1, 3);
  assert.ok(!says.includes("The biggest day was"));
  for (const chart of ["usage-days", "faster-days", "waits-days"])
    assert.ok(style(find(it.draw(), `${chart}-day-4`), "bg"), chart);
  hover("usage-days", 4, false);
  assert.ok(it.says().includes("The biggest day was Thursday"));
});

test("by project it says where the usage went and what shipped there, and with one project there's no such pick", async () => {
  const it = open();
  await it.tick();
  it.press("analytics-split-project");
  const says = it.says();
  assert.ok(says.includes("Shipped there"));
  assert.ok(says.includes("The most shipped in billing"));
  const one = (now, many) => {
    const all = numbers(now, many);
    return { ...all, usage: { ...all.usage, projects: all.usage.projects.slice(0, 1) } };
  };
  const alone = open({ make: one, kept: { "analytics.split": "project" } });
  await alone.tick();
  assert.equal(find(alone.draw(), "analytics-split-who"), null);
  assert.ok(alone.says().includes("Sessions that used the most this week"));
});

test("nothing is wider than the page, however narrow, and the switch goes under a question it has no room beside", async () => {
  for (const width of [320, 390, 517, 720, 1300, 2600])
    for (const make of [numbers, heavy, first]) {
      const it = open({ width, make });
      await it.tick();
      const room = Math.min(width, 2160);
      for (const el of findAll(it.draw(), (el) => style(el, "w") > room))
        assert.fail(`${width}: ${style(el, "w")} wide`);
    }
  const row = (width, it = open({ width })) =>
    it.tick().then(() => {
      const heads = findAll(it.draw(), (el) => style(el, "h") === 20 && text(el).startsWith("Where did the usage go?"));
      return text(heads[0]);
    });
  assert.equal(await row(320), "Where did the usage go?");
  assert.equal(await row(900), "Where did the usage go?WhoProject");
});

test("a session is named in plain words here too, as everywhere it's seen", async () => {
  const it = open();
  await it.tick();
  const says = it.says();
  for (const name of ["HQ", "Invoice export", "Receipts"]) assert.ok(says.includes(name), name);
  assert.ok(!says.includes("invoice-export"));
});

test("a wait that isn't over is pressed to go to Home, and one that is has no press", async () => {
  const it = open();
  await it.tick();
  const { longest } = it.page.span.waits,
    at = longest.findIndex((one) => one.isOpen);
  assert.ok(find(it.draw(), `waited-${at}`).handlers.on_click);
  assert.equal(find(it.draw(), "waited-0").handlers.on_click, undefined);
});
