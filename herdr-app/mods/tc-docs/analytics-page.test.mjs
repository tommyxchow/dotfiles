import { test } from "node:test";
import assert from "node:assert/strict";
import { UNITS_PER_DOLLAR } from "../../../bin/token-spend.mjs";
import { empty, first, heavy, modelReply, numbers, things } from "../../parts/tc-parts/made-up-numbers.js";
import { find, findAll, host, kids, loadMod, nested, style, text, theme } from "../../test/fake-host.mjs";
import { textPx } from "../../shared/lines.js";
import { ICON, TEXT } from "../../shared/look.js";

const { plainly } = await import("../../shared/pretty.js");
const { AnalyticsPage } = await loadMod("tc-docs/analytics-page.js");
const NOW = new Date(2026, 11, 25, 16, 40).getTime();
const turn = () => new Promise((resolve) => setImmediate(resolve));
const HOME = "/home/me";

// A page over made-up files, with a program that answers as `run` says.
function open({
  make = numbers,
  run = () => ({ left: 0, all: 0 }),
  width = 1300,
  kept = {},
  visible = true,
  ahead = false,
} = {}) {
  const files = new Map(),
    reads = [],
    ran = [],
    soon = [],
    late = [];
  let notified = 0;
  const put = (make, now = NOW) => {
    for (const [name, many] of [
      ["week", 7],
      ["month", 30],
    ]) {
      files.set(`${HOME}/.local/state/analytics/${name}.json`, JSON.stringify(make(now, many)));
      files.set(`${HOME}/.local/state/analytics/${name}-things.json`, JSON.stringify(things(make(now, many))));
    }
  };
  if (make) put(make);
  host.reset({
    home: HOME,
    window: { platform: "windows", visible },
    localStorage: kept,
    readTextFile: async (path) => {
      reads.push(path);
      return files.get(path) ?? null;
    },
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
    spawn: (task) => void task(cx),
    timer: { every() {}, after: (ms, then) => (ms ? late : soon).push(then) },
  };
  const page = new AnalyticsPage(ahead ? cx : null),
    draw = () => page.render(theme(), { width, top: 40, tight: false }, cx);
  return {
    page,
    cx,
    put,
    files,
    reads,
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
  "What kind of work used the most?",
  "Are the last 7 days normal?",
  "Which days used the most?",
  "Is it getting faster to ship?",
  "What takes the longest?",
  "When do agents wait for you?",
];

test("it starts as far from the pane's edge as Home and Agents do, however narrow", async () => {
  const { layoutOf } = await loadMod("tc-docs/home-style.js");
  for (const width of [320, 380, 480, 559, 560, 640, 720, 900]) {
    const it = open({ width });
    const column = it.draw(),
      room = style(column, "w");
    assert.equal((width - room) / 2, layoutOf(width, 1000).left, `at ${width}`);
  }
});

test("it opens with what's kept, before the program has said anything", async () => {
  const it = open({ run: () => new Promise(() => {}) });
  await it.tick();
  const says = it.says();
  for (const question of QUESTIONS) assert.ok(says.includes(question), question);
  assert.ok(says.includes("All 7 days came to $2,839 at API prices"));
  it.press("analytics-view-models");
  assert.match(it.says(), /Model counts are still loading/);
  assert.doesNotMatch(it.says(), /before model tracking|Unattributed/);
  assert.deepEqual(it.ran, [["node", `${HOME}/.local/bin/token-spend`, "analytics", "4000", "--page"]]);
});

const measured = (at = NOW) => ({
  at,
  left: 0,
  models: {
    week: [
      {
        project: "shop",
        model: "claude-opus-5-6",
        units: 1800 * UNITS_PER_DOLLAR,
        tokens: 23450,
        calls: 123,
        unpriced: false,
      },
      {
        project: "site",
        model: "claude-opus-5-6",
        units: 1000 * UNITS_PER_DOLLAR,
        tokens: 550,
        calls: 6,
        unpriced: false,
      },
      { project: "", model: null, units: 39 * UNITS_PER_DOLLAR, tokens: null, calls: null, unpriced: false },
    ],
  },
});
test("Models combines projects or shows them apart, shares the period and asks for no extra data", async () => {
  const it = open({ run: () => measured() });
  await it.tick();
  const before = it.reads.length;
  it.press("analytics-view-models");
  assert.match(it.says(), /Opus 5\.6\$2,800\.0024,000129Unattributed\$39\.00/);
  assert.match(it.says(), /OpenCode/);
  it.press("analytics-split-project");
  assert.match(it.says(), /shop.*Opus 5\.6\$1,800\.0023,450123.*site.*Opus 5\.6\$1,000\.005506/);
  it.press("analytics-period-month");
  assert.doesNotMatch(it.says(), /Opus/);
  it.press("analytics-view-overview");
  assert.match(it.says(), /Are the last 30 days normal/);
  assert.equal(it.ran.length, 1);
  assert.equal(it.reads.length, before);
});

test("Models counts every job, but only shows a rate with seven known outcomes, per effort and project", async () => {
  const jobs = [
    { project: "shop", model: "gpt-6.3-astra", effort: "high", jobs: 9, known: 6, sentBack: 2 },
    { project: "site", model: "gpt-6.3-astra", effort: "high", jobs: 1, known: 1, sentBack: 0 },
    { project: "site", model: "gpt-6.3-astra", effort: "medium", jobs: 3, known: 0, sentBack: 0 },
  ];
  const it = open({ run: () => ({ ...measured(), jobs: { week: jobs } }) });
  await it.tick();
  it.press("analytics-view-models");
  assert.match(it.says(), /Astrahigh102 of 7.*29%/);
  assert.match(it.says(), /Astramedium3–/);
  it.press("analytics-split-project");
  assert.match(it.says(), /shop.*Astrahigh92 of 6/);
  assert.doesNotMatch(it.says(), /%/);
  it.press("analytics-period-month");
  assert.doesNotMatch(it.says(), /Astra/);
});

test("a model with a slash keeps its name alongside other models", async () => {
  const response = measured();
  response.models.week.push({
    project: "shop",
    model: "provider/example-1",
    units: null,
    tokens: 7,
    calls: 1,
    unpriced: true,
  });
  const it = open({ run: () => response });
  await it.tick();
  it.press("analytics-view-models");
  assert.match(it.says(), /Opus 5\.6.*provider\/example-1/);
});

test("Models works without Claude logs and explains days before the split", async () => {
  const row = {
    project: "shop",
    model: "gpt-6.3-astra",
    effort: "high",
    units: null,
    tokens: 12,
    calls: 1,
    unpriced: true,
  };
  const it = open({
    make: (now) => ({ ...empty(now), usage: null }),
    run: () => ({ at: NOW, models: { week: [row] } }),
  });
  await it.tick();
  it.press("analytics-view-models");
  assert.match(it.says(), /AstrahighUnknown121/);
  const old = open({
    run: () => ({ at: NOW, models: { week: [{ ...measured().models.week[2], units: 2839 * UNITS_PER_DOLLAR }] } }),
  });
  await old.tick();
  old.press("analytics-view-models");
  assert.match(old.says(), /before model tracking/);
  assert.match(old.says(), /Unattributed\$2,839\.00/);
});

test("a refresh with the same overview can fill in models, but stale and malformed totals cannot replace it", async () => {
  let response = measured(NOW - 1);
  const it = open({ run: () => response });
  await it.tick();
  it.press("analytics-view-models");
  const missing = () => {
    assert.doesNotMatch(it.says(), /Opus|NaN|undefined|Unattributed|before model tracking/);
    assert.match(it.says(), /Model counts are (still loading|unavailable)/);
  };
  missing();
  response = measured();
  await it.tick(it.page.ranAt + 60000);
  assert.match(it.says(), /Opus 5\.6/);
  for (const week of [
    null,
    {},
    [null],
    [{ ...measured().models.week[0], units: 3000 * UNITS_PER_DOLLAR }],
    [{ ...measured().models.week[0], calls: "invalid" }],
  ]) {
    response = { at: NOW, models: { week } };
    await it.tick(it.page.ranAt + 60000);
    missing();
  }
});

test("another window publishing new totals during a lock leaves the last complete split in view", async () => {
  let response = { ...measured(), jobs: { week: [{ model: "astra", project: "", jobs: 7, known: 7, sentBack: 2 }] } };
  const it = open({ run: () => response });
  await it.tick();
  it.press("analytics-view-models");
  const before = it.says();
  assert.match(before, /Opus.*2 of 7/);
  it.put(empty, NOW + 60_000);
  response = null;
  await it.tick(it.page.ranAt + 60_000);
  assert.equal(it.says(), before);
  response = { at: NOW + 60_000, models: { week: [] } };
  await it.tick(it.page.ranAt + 60_000);
  assert.match(it.says(), /No usage recorded/);
  assert.doesNotMatch(it.says(), /Opus|2 of 7/);
});

test("an unchanged refresh keeps its model counts through a lock or failure without redrawing", async () => {
  let response = measured();
  const it = open({ run: () => response });
  await it.tick();
  it.press("analytics-view-models");
  const drew = it.drawn();
  response = measured(NOW + 60_000);
  it.put(numbers, response.at);
  await it.tick(it.page.ranAt + 60_000);
  assert.equal(it.drawn(), drew);
  for (response of [null, new Error("timeout")]) {
    await it.tick(it.page.ranAt + 60_000);
    assert.match(it.says(), /Opus 5\.6\$2,800\.0024,000129/);
  }
  it.put(numbers, NOW + 120_000);
  await it.tick(it.page.ranAt + 60_000);
  assert.doesNotMatch(it.says(), /Opus/);
});

test("sub-cent amounts add up to the same rounded total in All and Project", async () => {
  const week = [0.001, 0.002, 0.012].map((dollars, i) => ({
    project: ["c", "b", "a"][i],
    model: "opus",
    units: dollars * UNITS_PER_DOLLAR,
    tokens: 10,
    calls: 1,
    unpriced: false,
  }));
  const it = open({
    run: () => ({ at: NOW, models: { week } }),
    make: (now) => {
      const span = empty(now);
      span.usage.parts = [{ id: "own", values: [0.02, 0, 0, 0, 0, 0, 0] }];
      return span;
    },
  });
  await it.tick();
  it.press("analytics-view-models");
  assert.match(it.says(), /Opus\$0\.02303/);
  it.press("analytics-split-project");
  assert.match(it.says(), /Opus<\$0\.01.*Known total\$0\.02303/);
});

test("the + of a price that isn't all of it hangs past its column, so the digits stay in line", async () => {
  const response = measured();
  response.models.week.push({
    project: "shop",
    model: "claude-opus-5-6",
    units: null,
    tokens: 9,
    calls: 1,
    unpriced: true,
  });
  const it = open({ run: () => response });
  await it.tick();
  it.press("analytics-view-models");
  const plus = findAll(it.draw(), (n) => text(n) === "+" && style(n, "left") > 0);
  assert.equal(plus.length, 2, "the model's and the total's");
  for (const one of plus) assert.equal(style(one, "left"), 110, "where the column ends");
});

test("a list of models keeps no empty column, and a narrow one never cuts off which model it is", async () => {
  const response = measured();
  response.models.week.push(
    { project: "shop", model: "future", units: null, tokens: 4, calls: 1, unpriced: true },
    { project: "shop", model: "gpt-6.3-astra", effort: "medium", units: null, tokens: 4, calls: 1, unpriced: true },
  );
  for (const width of [1100, 390]) {
    const it = open({ run: () => response, width });
    await it.tick();
    it.press("analytics-view-models");
    // The room for an icon with none in it.
    const empties = () => findAll(it.draw(), (n) => style(n, "w") === ICON && !kids(n).length).length;
    assert.equal(empties(), 1, "only the model with no icon, beside one that has one");
    assert.match(it.says(), width < 600 ? /(?<!Claude )Opus 5\.6/ : /Claude Opus 5\.6/);
    const its = findAll(it.draw(), (n) => text(n) === "GPT-6.3 Astramedium").at(-1);
    assert.equal(
      its.kind,
      width < 600 ? "v_flex" : "h_flex",
      "the effort goes under the name before it takes room from it",
    );
    it.press("analytics-split-project");
    assert.equal(empties(), 1, "and none for what's no model, alone in its project");
  }
});
test("unpriced calls remain visible, even with a known price for the same model, and missing counts stay unknown", async () => {
  const response = measured();
  response.models.week.push(
    { project: "shop", model: "claude-opus-5-6", units: null, tokens: 2000, calls: 1, unpriced: true },
    { project: "shop", model: "future", units: null, tokens: 4, calls: 1, unpriced: true },
  );
  const it = open({
    run: () => response,
    make: (now, many) => {
      const span = numbers(now, many);
      span.usage.unpriced = true;
      return span;
    },
  });
  await it.tick();
  it.press("analytics-view-models");
  assert.match(it.says(), /Opus 5\.6\$2,800\.00\+26,000130.*FutureUnknown41.*Unattributed\$39\.00––/);
  assert.match(it.says(), /A \+ marks a known subtotal/);
  assert.match(it.says(), /subscription/);
  assert.match(it.says(), /jobs/);
});

test("the Models total follows the same days as Overview, even with only partial measurements", async () => {
  const it = open({ run: () => modelReply(NOW) });
  await it.tick();
  it.press("analytics-view-models");
  assert.match(it.says(), /Known total\$2,839\.00/);
  it.press("analytics-period-month");
  const dollars = Math.round((numbers(NOW, 30).normal[0].value * 30) / 7);
  assert.ok(it.says().includes(`Known total$${dollars.toLocaleString("en-US")}.00`));
});

test("waiting, empty and unpriced-only periods never show zero as a price", async () => {
  for (const [make, expected] of [
    [first, /still loading/],
    [empty, /No usage recorded/],
    [
      (now, many) => {
        const span = empty(now, many);
        span.usage.unpriced = true;
        return span;
      },
      /no known list price/,
    ],
  ]) {
    const it = open({ make, run: () => ({ at: NOW, models: { week: [] } }) });
    await it.tick();
    it.press("analytics-view-models");
    assert.match(it.says(), expected);
    assert.doesNotMatch(it.says(), /\$0/);
  }
});

test("an update keeps the last charts until the new numbers arrive", async (t) => {
  t.after(() => ["TC_CARRIES_ON", "tcCarriesOn"].forEach((name) => delete globalThis[name]));
  globalThis.TC_CARRIES_ON = true;
  const before = open();
  await before.tick();
  const next = open({ make: empty });
  assert.equal(next.says(), before.says());
  await next.tick();
  assert.notEqual(next.says(), before.says());
});

test("the month is there as soon as it's picked, and it's what the page opens with from then on", async () => {
  const it = open();
  await it.tick();
  it.press("analytics-period-month");
  assert.ok(it.says().includes("Are the last 30 days normal?"));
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
  assert.equal(it.says(), "AnalyticsOverviewModels7 days30 days");
  it.after();
  assert.ok(it.says().includes("Working these out for the first time"));
  assert.match(it.says(), /Reading activity and usage/);
  it.put(numbers);
  done({ left: 0, all: 0 });
  await turn();
  await turn();
  assert.ok(it.says().includes("Are the last 7 days normal?"));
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
  assert.ok(it.says().includes("Are the last 7 days normal?"));
});

test("a program that stops with an error says which, not the version Node ends that with", async () => {
  const stderr = `node:fs:440\n    return binding.open(\n           ^\n\nError: ENOSPC: no space left on device, open '/home/me/x'\n    at main (file:///x.mjs:1:2) {\n  errno: -28\n}\n\nNode.js v24.24.0\n`;
  const it = open({ make: null, run: () => ({ code: 1, stderr }) });
  await it.tick();
  assert.ok(it.says().includes("Error: ENOSPC: no space left on device"), it.says());
  assert.ok(!it.says().includes("Node.js"));
});

test("with old numbers and a program that fails, the page keeps them and says from when they are", async () => {
  const it = open({ run: () => new Error("spawn node ENOENT") });
  await it.tick();
  const says = it.says();
  assert.ok(says.includes("Are the last 7 days normal?"));
  assert.match(says, /From .*since it can't be worked out now/);
});

test("what this computer has no source for is left out, and with none of them it says so", async () => {
  const it = open({ make: empty });
  await it.tick();
  const says = it.says();
  assert.ok(says.includes("Nothing was used in the last 7 days."));
  const has = QUESTIONS.filter((question) => says.includes(question));
  assert.deepEqual(has, ["Are the last 7 days normal?", "Which days used the most?"]);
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
  assert.ok(says.includes("Ready on January 19"));
});

test("in a narrow pane a row with nothing to go by yet says so in the place of its line", async () => {
  for (const [width, words] of [
    [500, "Ready on January 19"],
    [320, "Ready Jan 19"],
  ]) {
    const it = open({ width });
    await it.tick();
    assert.equal(text(find(it.draw(), "normal-full")), `Computer full42m${words}`, `at ${width}`);
    assert.match(text(find(it.draw(), "normal-usage")), /^Usage\$2,839$/);
  }
});

test("a month's days are mostly columns in a narrow pane too, and not the gaps between them", async () => {
  const it = open({ width: 424, kept: { "analytics.period": "month" } });
  await it.tick();
  const [one, two] = it.page.sizes(it.page.span, { room: 360, wide: 360, stacked: true }).slots;
  assert.ok(one.w >= 8 && two.x - one.x - one.w <= 2, JSON.stringify([one, two]));
});

test("the day under the pointer is lit in all three charts, and what it had is said in place of the answer", async () => {
  const it = open();
  await it.tick();
  const hover = (chart, day, over) => find(it.draw(), `${chart}-day-${day}`).handlers.on_hover(over, it.cx);
  hover("usage-days", 4, true);
  const says = it.says();
  assert.equal(says.split("Wednesday, December 23").length - 1, 3);
  assert.ok(!says.includes("All 7 days came to"));
  for (const chart of ["usage-days", "faster-days", "waits-days"])
    assert.ok(style(find(it.draw(), `${chart}-day-4`), "bg"), chart);
  hover("usage-days", 4, false);
  assert.ok(it.says().includes("Thursday, with $"));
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
  assert.ok(alone.says().includes("Sessions that used the most in the last 7 days"));
});

// With some in no project too, so there are two lanes.
const inLanes = (now, many) => {
  const all = numbers(now, many);
  const effort = {
    projects: [
      { name: "a-project-with-a-very-long-name", dollars: 900, before: 400, shipped: 1204 },
      { name: "billing", dollars: 300, before: 700, shipped: 0 },
      { name: "", dollars: 9, before: 1, shipped: 0 },
    ],
    hq: { dollars: 200, before: 200 },
  };
  return { ...all, usage: { ...all.usage, effort } };
};
test("by project it's one bar of the lanes with the days before under it, once there's more than one", async () => {
  const it = open({ make: inLanes });
  await it.tick();
  it.press("analytics-split-project");
  const says = it.says();
  assert.match(says, /\$1,409 at API prices, 85% of it on Projects, about as in the 7 days before\./);
  assert.match(says, /Projects85%.*HQ14%Last 7 days7 days before/);
  assert.match(says, /UsedShippedProjects\$1,2001,204a-project.*billing\$300Everyday\$9HQ\$200/);
  assert.equal(find(it.draw(), "usage-days"), null);
  it.press("analytics-split-who");
  assert.ok(find(it.draw(), "usage-days"));
});

test("nothing is wider than the page, however narrow, and the switch goes under a question it has no room beside", async () => {
  for (const width of [320, 390, 517, 720, 1300, 1959, 1960, 2100, 2600])
    for (const make of [numbers, heavy, first, inLanes]) {
      const it = open({ width, make, kept: make === inLanes ? { "analytics.split": "project" } : {} });
      await it.tick();
      const room = Math.min(width - 2 * (width < 560 ? 16 : 40), 2160);
      for (const el of findAll(it.draw(), (el) => style(el, "w") > room))
        assert.fail(`${width}: ${style(el, "w")} wide`);
    }
  const row = (width, it = open({ width })) =>
    it.tick().then(() => {
      const heads = findAll(
        it.draw(),
        (el) => style(el, "h") === 20 && text(el).startsWith("Which days used the most?"),
      );
      return text(heads[0]);
    });
  assert.equal(await row(320), "Which days used the most?");
  assert.equal(await row(900), "Which days used the most?WhoProject");
  // Its words end before the switch, or a line that's full would run on right under it.
  const it = open({ width: 900, make: heavy });
  await it.tick();
  const words = findAll(it.draw(), (el) => / at API prices\./.test(text(el))).at(-1);
  assert.ok(style(words, "w") < 740, `${style(words, "w")} wide`);
});

test("a crowded first draw gives every chart its own deadline, even after leaving and returning", async () => {
  const it = open({ make: heavy, ahead: true });
  await it.tick();
  for (const visit of [1, 2]) {
    if (visit === 2) {
      it.page.leave(it.cx);
      it.after();
      await it.tick();
    }
    const page = it.draw();
    assert.equal(it.page.views.views.size, 6);
    assert.match(plainly(text(page)), /Which days used the most/);
  }
});

test("an answer never runs on over the list beside its chart", async () => {
  for (const make of [heavy, inLanes])
    for (const width of [900, 1300, 2600]) {
      const it = open({ width, make });
      await it.tick();
      for (const question of [
        "Which days used the most?",
        "Is it getting faster to ship?",
        "When do agents wait for you?",
      ]) {
        const whole = findAll(it.draw(), (el) => style(el, "w") > 0 && text(el).startsWith(question)).at(-1),
          [, words] = kids(whole),
          list = findAll(whole, (el) => style(el, "w") && /^(Sessions that|The slowest|The longest)/.test(text(el))).at(
            -1,
          ),
          chart = style(whole, "w") - style(list, "w");
        assert.ok(style(words, "w") < chart, `${question} at ${width}: ${style(words, "w")} of ${chart}`);
      }
    }
});

// A press at a spot of a day's strip of dots, as Herdr says it, with the window at a zoom of 1.5.
const pressAt = (it, day, x, y, how = "on_mouse_down") => {
  const strip = find(it.draw(), `faster-days-day-${day}`),
    [w, h] = ["w", "h"].map((name) => style(strip, name) * 1.5);
  strip.handlers[how](
    { bounds: { x: 300, y: 700, width: w, height: h }, local_position: { x: x * 1.5, y: y * 1.5 } },
    it.cx,
  );
  return turned();
};
const turned = async () => {
  for (let i = 0; i < 8; i++) await turn();
};

test("a press on a dot shows where that one's time went, in place of the slowest, and nothing under it moves", async () => {
  const it = open();
  await it.tick();
  assert.ok(it.says().includes("The slowest in the last 7 days"));
  // The top of the middle of a day has its slowest dot.
  const { days } = it.page.span.ships,
    most = Math.max(...days[4]),
    strip = find(it.draw(), "faster-days-day-4"),
    tall = style(strip, "h");
  let y = 0;
  while (!it.page.picked && y < tall) await pressAt(it, 4, style(strip, "w") / 2, (y += 4));
  assert.equal(it.page.picked.it.minutes, most);
  const says = it.says();
  assert.ok(says.includes("Where its time went"));
  assert.ok(says.includes(it.page.picked.it.title));
  assert.ok(!says.includes("The slowest in the last 7 days"));
  it.press("thing-close");
  assert.ok(it.says().includes("The slowest in the last 7 days"));
});

test("a press on one of the slowest opens it, and it stays open through a minute's new numbers, but not another month", async () => {
  const it = open();
  await it.tick();
  it.press("slowest-0");
  await turned();
  assert.equal(it.page.picked.it.minutes, it.page.span.ships.slowest[0].minutes);
  it.put((now, many) => ({ ...numbers(now, many), usage: null }), NOW + 60_000);
  await it.tick(it.page.ranAt + 60_000);
  assert.ok(it.says().includes("Where its time went"));
  it.press("analytics-period-month");
  assert.ok(!it.says().includes("Where its time went"));
});

test("a press on the empty part of a day closes what's open, and one with no file, or an older one, opens nothing", async () => {
  const it = open();
  await it.tick();
  it.press("slowest-0");
  await turned();
  await pressAt(it, 2, 1, 1);
  assert.equal(it.page.picked, null);
  const path = `${HOME}/.local/state/analytics/week-things.json`;
  for (const text of [null, '{"v":1,"da', JSON.stringify({ v: 1, days: [] })]) {
    if (text === null) it.files.delete(path);
    else it.files.set(path, text);
    it.press("slowest-0");
    await turned();
    assert.equal(it.page.picked, null);
  }
});

test("a session is named in plain words here too, as everywhere it's seen", async () => {
  const it = open();
  await it.tick();
  const says = it.says();
  for (const name of ["HQ", "Invoice export", "Receipts"]) assert.ok(says.includes(name), name);
  assert.ok(!says.includes("invoice-export"));
});

test("a row of several chats says how many, and its card has each with its day, its time and its dollars", async () => {
  const it = open();
  await it.tick();
  assert.ok(it.says().includes("HQ5 chats$455"), it.says());
  assert.ok(it.says().includes("Search speed$221"), "one of a single chat says nothing of it");
  Object.assign(it.page.cards, { on: "who-hq-", warm: true, up: true });
  const says = it.says();
  assert.ok(says.includes("5 chats, by when each began"));
  assert.match(says, /beganToday8:43am\$\d+Thursday9:24am\$\d+Wednesday\S+?\$\d+Tuesday\S+?\$\d+Monday/);
  // It goes with what it's on: another period, another list, or a row that's no longer in it.
  for (const goes of [
    () => it.press("analytics-period-month"),
    () => it.press("analytics-split-project"),
    async () => {
      it.put((now, many) => ({ ...numbers(now, many), usage: null }), NOW + 60_000);
      await it.tick(it.page.ranAt + 60_000);
    },
    () => it.page.leave(it.cx),
  ]) {
    Object.assign(it.page.cards, { on: "who-hq-", warm: true, up: true });
    await goes();
    assert.equal(it.page.cards.on, null);
  }
});

test("one name in two projects says which each is in, and completed waits say when they began", async () => {
  const it = open({ make: heavy });
  await it.tick();
  const says = it.says();
  assert.ok(says.includes("Tax rulesshop"), says);
  assert.ok(says.includes("Tax rulesa-project-with"), says);
  const week = open();
  await week.tick();
  assert.match(week.says(), /invoice\?Thursday at 2:00pm/);
  assert.match(week.says(), /ReceiptsMonday at 2:00pm.*ReceiptsSunday at 2:00pm/);
  // One of them that isn't over says both.
  const still = open({
    make: (now, many) => {
      const all = numbers(now, many);
      all.waits.longest.at(-1).isOpen = true;
      return all;
    },
  });
  await still.tick();
  assert.match(still.says(), /ReceiptsMonday at 2:00pm.*ReceiptsStill waiting, since Sunday at 2:00pm/);
  assert.match(still.says(), /main\?Still waiting2h 41mCan/, "a name that's there once has no need to");
});

test("who used the most has room for a name and its chats at every width, or the list goes under its chart", async () => {
  for (const width of [390, 700, 800, 860, 900, 1000, 1300]) {
    const it = open({ width });
    await it.tick();
    const row = find(it.draw(), "usage-by-1"),
      [name, bar] = kids(row);
    assert.equal(text(name), "Invoice export3 chats");
    assert.ok(style(name, "w") >= textPx("Invoice export\u20033 chats", TEXT), `${width}: ${style(name, "w")}`);
    assert.ok(style(bar, "w") >= 24, `${width}: a bar of ${style(bar, "w")}`);
    it.press("analytics-split-project");
    const [project] = kids(find(it.draw(), "usage-by-1"));
    assert.equal(style(project, "w"), style(name, "w"), `bars start together at ${width}`);
  }
});

test("a shipment without a slow step leaves no room for an empty line", async () => {
  const it = open();
  await it.tick();
  it.page.span.ships.slowest[0].slow = null;
  const page = it.draw();
  assert.ok(style(find(page, "slowest-0"), "h") < style(find(page, "slowest-1"), "h"));
});

test("the longest waits have equal heights and top padding for times and open waits", async () => {
  const it = open();
  await it.tick();
  // What was said last of a row's top is what holds.
  const top = (el) => el.calls.findLast(([name]) => ["pt", "py"].includes(name))[1][0],
    rows = numbers(NOW).waits.longest.map((_, i) => find(it.draw(), `waited-${i}`));
  assert.deepEqual([...new Set(rows.map(top))], [4]);
  assert.equal(new Set(rows.map((row) => style(row, "h"))).size, 1);
});

test("the dot a press would open is lit first, and opens as lit", async () => {
  const it = open();
  await it.tick();
  const strip = find(it.draw(), "faster-days-day-3");
  strip.handlers.on_hover(true, it.cx);
  await pressAt(it, 3, style(strip, "w") / 2, style(strip, "h") / 2, "on_mouse_move");
  const { near } = it.page;
  assert.equal(near.day, 3);
  await pressAt(it, 3, style(strip, "w") / 2, style(strip, "h") / 2);
  assert.deepEqual([it.page.picked.day, it.page.picked.nth], [near.day, near.nth]);
});

test("a wait that isn't over is pressed to go to Home, and one that is has no press", async () => {
  const it = open();
  await it.tick();
  const { longest } = it.page.span.waits,
    at = longest.findIndex((one) => one.isOpen);
  assert.ok(find(it.draw(), `waited-${at}`).handlers.on_click);
  assert.equal(find(it.draw(), "waited-0").handlers.on_click, undefined);
});

test("one that's open stays the one it is when its place in the day is another, and closes when it's gone", async () => {
  const it = open(),
    // A day with another before all of its own, or without its first.
    changed = (how) => (now, many) => {
      const all = numbers(now, many),
        each = (list, first) => list.map((some, i) => (i ? some : how(some, first(all.days[0]))));
      return {
        ...all,
        ships: { ...all.ships, days: each(all.ships.days, () => 5), at: each(all.ships.at, (day) => day + 1) },
      };
    };
  await it.tick();
  await it.page.pick({ day: 0, nth: 0 }, it.cx);
  const { at } = it.page.picked.it;
  it.put(
    changed((some, more) => [more, ...some]),
    NOW + 60_000,
  );
  await it.tick(it.page.ranAt + 60_000);
  assert.deepEqual([it.page.picked?.nth, it.page.picked?.it.at], [1, at]);
  it.put(
    changed(([, ...some]) => some),
    NOW + 120_000,
  );
  await it.tick(it.page.ranAt + 60_000);
  assert.equal(it.page.picked, null);
});

test("of two presses the later one stands, though the first one's file comes last", async () => {
  const it = open(),
    { readTextFile } = host.state,
    held = [];
  await it.tick();
  host.state.readTextFile = (path) =>
    path.endsWith("-things.json")
      ? new Promise((resolve) => held.push(() => resolve(readTextFile(path))))
      : readTextFile(path);
  it.press("slowest-0");
  it.press("slowest-1");
  held[1]();
  await turned();
  held[0]();
  await turned();
  assert.equal(it.page.picked.it.title, it.page.span.ships.slowest[1].title);
});

test("a week whose steps all took under a minute says so, and the page stays up", async () => {
  const it = open({
    make: (now, many) => ({
      ...numbers(now, many),
      steps: { all: 1, parts: [{ id: "build-review", value: 0.4, usual: null }] },
    }),
  });
  await it.tick();
  assert.match(it.says(), /No step took as much as a minute\..*Under a minute each/);
});

test("in a narrow pane the switch goes under the page's name, which never breaks in two", async () => {
  const places = [];
  for (const width of [268, 420]) {
    const it = open({ width });
    await it.tick();
    const named = findAll(it.draw(), (n) => text(n) === "Analytics7 days30 days").at(-1);
    places.push(style(named, "items_start") === true);
  }
  assert.deepEqual(places, [true, false]);
});

test("what the agents used is one sentence over at most five kinds, and the line to change next only where there is one", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: NOW });
  const it = open();
  await it.tick();
  assert.match(
    it.says(),
    /What kind of work used the most\?Workers used the most in the last 7 days\. Since Monday your agents used 41% of the plan\./,
  );
  assert.match(it.says(), /Workersdown from 57%54%.*HQ16%.*Reviewsup from 12%15%.*Other helpers.*Your chats/);
  assert.doesNotMatch(it.says(), /To change next/);
  const heavyOne = open({ make: heavy });
  await heavyOne.tick();
  assert.match(heavyOne.says(), /To change next: have small fixes reviewed together/);
  assert.match(heavyOne.says(), /Your chatsdown from 40%under 1%/);
});

test("before it's counted its rows keep their room, and a file from before there was one leaves it out", async () => {
  const waits = open({ make: first });
  await waits.tick();
  assert.match(waits.says(), /still being counted.*Not counted yet/);
  const before = open({ make: (now, many) => ({ ...numbers(now, many), work: undefined }) });
  await before.tick();
  assert.doesNotMatch(before.says(), /What kind of work used the most/);
  assert.match(before.says(), /Which days used the most/);
});

test("an old count says when it's from until a new one is there, also when that has the same numbers", async () => {
  const old = Date.now() - 3 * 3_600_000,
    it = open({ make: null, run: () => new Promise(() => {}) });
  it.put(numbers, old);
  await it.tick(Date.now());
  assert.match(it.says(), /Share of the usage in the last 7 days, counted (yesterday )?at \d/);
  const next = open({ make: null });
  next.put(numbers, old);
  await next.tick(Date.now());
  assert.match(next.says(), /counted (yesterday )?at/);
  const drew = next.drawn();
  for (const [name, many] of [
    ["week", 7],
    ["month", 30],
  ])
    next.files.set(
      `${HOME}/.local/state/analytics/${name}.json`,
      JSON.stringify({ ...numbers(old, many), at: Date.now() }),
    );
  await next.tick(next.page.ranAt + 60_000);
  assert.ok(next.drawn() > drew);
  assert.doesNotMatch(next.says(), /counted/);
});
