// The agents on Home, which are HQ's card, through the whole page.
import { test } from "node:test";
import assert from "node:assert/strict";
import { find, findAll, host, loadMod, style, text, theme, focus_handle } from "../../test/fake-host.mjs";
import { PAGE, homePage, later } from "../../test/home-pages.mjs";

const { NEEDS, WORK } = await loadMod("../shared/home-data.js"),
  { stepsOf } = await loadMod("../shared/steps.js"),
  { textPx } = await loadMod("../shared/lines.js"),
  { CHARACTERS, overhead, reaches } = await import("../../shared/figure.js"),
  { HOLIDAYS } = await import("../../shared/holidays.js"),
  { plainly } = await import("../../shared/titles.js"),
  { putFirst } = await loadMod("../shared/who.js"),
  { WORN } = await loadMod("../shared/worn.js"),
  { laidIn, lineOf, standsAt } = await loadMod("tc-docs/home-hq.js");
const agent = (name, state = "working", more = {}) => ({
  address: name,
  name,
  app: { icon: "icons/claude.svg", tint: false },
  state,
  since: Date.now(),
  says: null,
  task: null,
  steps: stepsOf({ now: "build", done: ["plan"] }),
  wrong: false,
  folder: `/code/${name}`,
  born: 1,
  plan: null,
  run: null,
  model: "Opus",
  work: [],
  context: null,
  did: [],
  ...more,
});
const HQ = {
  address: "boss",
  name: "hq",
  state: "live",
  labels: { "tc.agent": "hq" },
  program: { agent: true, icon: "icons/claude.svg" },
};
const home = (agents, { hq = true, ...state } = {}) =>
  homePage({
    panes: [PAGE],
    agents: [...agents, HQ].map(({ address }) => ({ address, pane: `pane-${address}` })),
    terminals: [...(hq ? [HQ] : []), ...agents.map(({ address }) => ({ address, state: "live", labels: {}, turn: 1 }))],
    shared: {
      [NEEDS]: {
        at: Date.now() + 1000,
        open: 0,
        older: 0,
        quiet: { kind: "clear", says: "Nothing needs you" },
        items: [],
      },
      [WORK]: { at: Date.now() + 1000, agents, loose: [] },
    },
    exec: async () => ({ code: 1, stdout: "", stderr: "no" }),
    hc: async () => ({ code: 0, stdout: "", stderr: "" }),
    ...state,
  });
const line = (page) =>
  findAll(page.draw(), (n) => /^crew-.*-place$/.test(n.elementId ?? "")).map((n) => n.elementId.slice(5, -6));

const at = (now, state = "working") => ({ state, steps: stepsOf({ now, done: [] }) });
const LIVE = { steps: stepsOf({ now: null, done: ["plan", "build", "review", "uat"] }) };

test("everyone stands once at the step their work is at, with what they're doing under their name, with an HQ or without", async () => {
  const agents = [
      agent("asks", "blocked", { says: "Push it to main?" }),
      agent("one", "working", { says: "Moving the menu" }),
      agent("reads", "working", at("review")),
      agent("live", "shipped", { ...LIVE, finished: { title: "The menu keeps its place", at: Date.now() } }),
      agent("rests", "idle", { steps: null }),
    ],
    page = await home(agents);
  assert.deepEqual(line(page), ["asks", "one", "reads", "live", "rests"]);
  assert.equal(find(page.draw(), "face-one"), null, "none has a card there too");
  assert.equal(
    text(find(page.draw(), "agent-hq-card")).replace(/\s/g, ""),
    "HQPlanBuildReviewUATShippedOtherasksPushittomain?oneMovingthemenureadsliveThemenukeepsitsplacerests",
  );
  const none = await home(agents.slice(0, 2), { hq: false });
  assert.equal(find(none.draw(), "agent-hq-card"), null);
  assert.deepEqual(line(none), ["asks", "one"]);
  const plain = await home([agent("one", "working", { app: null })]);
  assert.ok(find(plain.draw(), "crew-one"), "a program with no icon still has its name there");
  assert.equal(find((await home([])).draw(), "agent-hq-card"), null, "an HQ alone has nobody to stand in line");
});

test("one whose question has a card at the top only waits on the line, so the question is there once", async () => {
  const page = await home([agent("asks", "blocked", { says: "Push it to main?" })]);
  host.state.shared[NEEDS] = {
    ...{ at: Date.now() + 1000, open: 1, older: 0, quiet: null },
    items: [{ id: "agent asks", kind: "agent", title: "Push it to main?", address: "asks" }],
  };
  assert.match(text(find(page.draw(), "agent-hq-card")), /asksWaits for you$/);
  const bright = (words) => style(findAll(page.draw(), (n) => text(n) === words).at(-1), "text_color");
  assert.equal(bright("asks"), theme().needs_count, "its name is red, as everywhere");
  assert.equal(bright("Waits for you"), theme().foreground, "and the words are as bright as a name");
});

test("with the character's name first, what each does is still what's under it, and not its task", async () => {
  const page = await home([agent("one", "working", { task: "A calmer menu", says: "Moving it" })]);
  host.state.shared[WORN] = { one: "scarf" };
  putFirst(true);
  assert.match(text(find(page.draw(), "crew-one")), /^HeronMoving it$/);
  putFirst(false);
});

test("a sentence of eight words is there whole, also on a line as full as half of my screen has", async () => {
  const says = "Writing the test for streets with two words",
    names = ["one", "two", "three", "four", "five", "six", "seven"],
    page = await home(
      names.map((name) => agent(name, "working", { says })),
      { width: 1090 },
    );
  assert.match(text(find(page.draw(), "crew-one")).replace(/\s/g, ""), /Writingthetestforstreetswithtwowords$/);
});

test("a press on HQ's card goes to HQ, and one on a session in its line goes there and not to HQ", async () => {
  const page = await home([agent("one")]),
    goes = (id) => {
      let stopped = false;
      find(page.draw(), id).handlers.on_click({}, { ...page.cx, stop_propagation: () => (stopped = true) });
      return [host.ran.findLast(([name]) => /focus|select/.test(name))?.[1]?.pane, stopped];
    };
  assert.deepEqual(goes("agent-hq-card"), ["pane-boss", false]);
  assert.deepEqual(goes("crew-one"), ["pane-one", true]);
});

test("a right click on one in HQ's line offers its session and its doc, with the card over it gone", async () => {
  const doc = { path: "/fake/home/docs/one/plan.md", title: "One", at: 1, says: "Drawing it." },
    page = await home([agent("one", "working", { doc }), agent("none")]);
  page.docs.rowMenu.handle = focus_handle();
  // As Herdr has it, the page hears a press after what was pressed, unless that keeps it, and with it where the page is in the window.
  Object.assign(page.docs, { pane: null, height: 900 });
  const labels = (name) => {
    const e = { position: { x: 500, y: 300 }, bounds: { x: 0, y: 0, width: 1400, height: 900 } },
      root = page.draw(),
      right = "on_mouse_down right";
    let stopped = false;
    const cx = { ...page.cx, stop_propagation: () => (stopped = true) };
    find(root, `crew-${name}`).handlers[right](e, cx);
    page.draw();
    if (!stopped)
      findAll(page.draw(), (n) => n.handlers?.[right] && n.handlers.on_size_change)[0].handlers[right](e, cx);
    return ["agent-session", "agent-doc"]
      .map((id) => find(page.draw(), id))
      .filter(Boolean)
      .map((item) => text(item).trim());
  };
  assert.deepEqual(labels("one"), ["Go to session", "Open its doc"]);
  assert.equal(page.docs.cards.on, null);
  assert.deepEqual(labels("none"), ["Go to session"]);
});

// `n` of them, spread over the five steps as a busy evening has them.
const NAMES = [
  "look-bugs",
  "open-changes",
  "own-words",
  "smooth-window",
  "customer-email-verification-run",
  "Fix the year in the footer",
  "a",
  "docs",
];
const crowd = (n, name = (i) => `${NAMES[i % NAMES.length]}${i < NAMES.length ? "" : `-${i}`}`) =>
  Array.from({ length: n }, (_, i) =>
    agent(name(i), "working", at(["build", "plan", "build", "review", "build", "uat", "shipped"][i % 7])),
  );

test("nobody is left out and no name is cut or on another, with one or forty of them, on a wide pane or a narrow one", () => {
  const row = lineOf(),
    px = (name) => Math.ceil(textPx(name, 12));
  for (const n of [1, 2, 5, 10, 14, 20, 40])
    for (const room of [240, 300, 420, 560, 700, 850]) {
      const all = crowd(n),
        { tall, places, floors, titles } = laidIn(standsAt(all), room, row),
        says = `${n} in ${room}px`;
      assert.equal(places.length, n, says);
      for (const { agent, x, y, w } of places) {
        assert.ok(w - 14 >= Math.min(px(plainly(agent.name)), room - 14), `${agent.name} of ${says} is whole`);
        assert.ok(x >= 0 && x + w <= room && y + row.tall <= tall, `${agent.name} of ${says} is inside`);
        assert.ok(
          floors.some((floor) => floor.y === y + row.top + 25 && x >= floor.x && x + w <= floor.x + floor.w),
          `${agent.name} of ${says} stands on a line, with the 5 its drawing has under the feet past it`,
        );
        for (const other of places)
          if (other.agent !== agent && other.y === y) assert.ok(other.x >= x + w || other.x + other.w <= x, says);
      }
      assert.equal(
        titles.reduce((sum, { all }) => sum + all.length, 0),
        n,
      );
    }
});

test("a full step stands in rows and takes the most room, and where the five don't fit beside each other they wrap", () => {
  const laid = (all, room) => laidIn(standsAt(all), room, lineOf()),
    rows = ({ places }) => new Set(places.map(({ y }) => y)).size;
  const six = Array.from({ length: 6 }, (_, i) => agent(`open-changes-${i}`));
  assert.equal(rows(laid(six.slice(0, 2), 730)), 1);
  const full = laid(six, 730);
  assert.equal(rows(full), 2);
  const wide = Object.fromEntries(full.floors.map(({ id, w }) => [id, w]));
  assert.ok(wide["build-0"] > 2 * wide["plan-0"]);
  assert.equal(full.floors.at(-1).x + full.floors.at(-1).w, 730, "the last line ends at the card's edge");
  const mixed = [agent("nav", "working", at("plan")), agent("docs", "working", at("review")), ...six],
    narrow = laid(mixed, 280);
  assert.deepEqual(
    narrow.titles.map(({ id }) => id),
    ["plan", "build", "review", "uat", "shipped"],
    "a step with nobody is still on the way",
  );
  assert.ok(narrow.titles[0].y < narrow.titles[1].y && narrow.titles[1].y < narrow.titles[2].y);
  const idle = six.map((one) => ({ ...one, steps: null })),
    under = laid([mixed[0], mixed[1], ...idle], 480);
  assert.deepEqual(
    under.titles.map(({ id, y }) => [id, y > 0]),
    [
      ["plan", false],
      ["build", false],
      ["review", false],
      ["uat", false],
      ["shipped", false],
      ["none", true],
    ],
    "those with no steps don't break up the five",
  );
  const few = laid([mixed[0], mixed[1]], 240);
  assert.equal(few.titles[0].y, few.titles[1].y, "two that fit are beside each other");
});

test("a full day on half of my screen is one row, a little closer together", () => {
  const all = [
    ...[
      ["Tax rules", "plan"],
      ["Nav flicker", "build"],
      ["Search street", "build"],
      ["Refund speed", "build"],
      ["Late parcels", "review"],
      ["Invoice export", "review"],
      ["Help pages", "shipped"],
    ].map(([name, now]) => agent(name, "working", at(now))),
    { ...agent("Round the totals"), steps: null },
  ];
  const rows = (room) => new Set(laidIn(standsAt(all), room, lineOf()).places.map(({ y }) => y)).size;
  assert.deepEqual([rows(1142), rows(934)], [1, 1]);
  assert.equal(rows(796), 2, "beside another column they take two, and nobody a line of their own under those");
});

test("the path is one line where its steps fit closer together, and steps with nobody leave no hole under them", () => {
  const all = [
      ...["plan", "build", "review", "shipped"].map((now) => agent(`at-${now}`, "working", at(now))),
      ...[1, 2, 3, 4, 5, 6, 7].map((n) => ({ ...agent(`agent-${n}`), steps: null })),
    ],
    linesOf = (room) => [...Map.groupBy(laidIn(standsAt(all), room, lineOf()).titles, ({ y }) => y)];
  for (const room of [594, 616, 660]) assert.equal(linesOf(room)[0][1].length, 6, `at ${room}`);
  const lines = linesOf(330),
    talls = lines.slice(0, -1).map(([y, line], i) => [line.some((step) => step.all.length), lines[i + 1][0] - y]);
  const [full, bare] = [true, false].map((has) => talls.find(([some]) => some === has)[1]);
  assert.equal(full - bare, 5 * 16, "the name and the four lines under it");
});

test("beside a side column HQ goes over the line where that saves a row, and Other stays on the steps' own line", async () => {
  const names = [
      "Tax rules",
      "Nav flicker",
      "Search street",
      "Refund speed",
      "Late parcels",
      "Invoice export",
      "Help pages",
    ],
    steps = ["plan", "build", "build", "build", "review", "review", "shipped"],
    all = [
      ...names.map((name, i) => agent(name, "working", at(steps[i]))),
      { ...agent("Round the totals"), steps: null },
    ];
  const { places, titles } = laidIn(standsAt(all), 665, lineOf());
  assert.deepEqual([new Set(places.map(({ y }) => y)).size, new Set(titles.map(({ y }) => y)).size], [3, 1]);
  const page = await home(all, { width: 1119 }),
    w = (id) => style(find(page.draw(), id), "w");
  assert.equal(w("hq-line"), w("agent-hq-card") - 32);
});

test("in a narrow pane HQ is over the line, which has all the room", async () => {
  for (const [width, beside] of [
    [1490, true],
    [420, false],
  ]) {
    const page = await home(crowd(4), { width });
    assert.equal(line(page).length, 4, `at ${width}`);
    const room = style(find(page.draw(), "agent-hq-card"), "w") - 32;
    assert.equal(style(find(page.draw(), "hq-line"), "w"), beside ? room - 72 : room, `at ${width}`);
  }
});

test("one walks to its next step when its work moves on, and not while your pointer is on the page", () => {
  const was = [agent("nav"), agent("docs")],
    now = [agent("nav", "working", at("review")), agent("docs")],
    stepIn = (steps, name) => steps.find(({ all }) => all.some((one) => one.name === name)).id;
  assert.equal(stepIn(standsAt(now), "nav"), "review");
  assert.equal(stepIn(standsAt(now, was), "nav"), "build");
  assert.equal(
    standsAt(now, was)
      .flatMap(({ all }) => all)
      .find(({ name }) => name === "nav"),
    now[0],
    "how it stands is said all the same",
  );
});

test("on any day the highlight in HQ's line clears the tallest hat, a tool and a name by the same room, and the card's edge", async () => {
  for (const on of [null, ...HOLIDAYS]) {
    const { top, tall } = lineOf(on);
    for (const icon of Object.keys(CHARACTERS))
      assert.ok(top - reaches({ app: { icon } }, 30, on) >= 6, `${icon} on ${on?.name}`);
    assert.ok(top - overhead(30, on) >= 6 && overhead(30, on) >= 5, "and what it holds, which reaches 5 over it");
    assert.equal(tall - top - 25 - 5 - 5 * 16, 4, "a last line's own box has 2 more under its descenders");
  }
  const page = (await home([agent("one"), agent("asks", "blocked")])).draw(),
    { top, tall } = lineOf();
  for (const id of ["crew-one-face", "crew-asks-face"])
    assert.deepEqual([style(find(page, id), "h"), style(find(page, id), "pt")], [tall, top]);
  assert.equal(
    style(find(page, "hq-line"), "h"),
    16 + tall,
    "under the steps' names, and the same at rest, so nothing moves",
  );
});

test("those that need you stand first, as the cards that ask you have them", async () => {
  const agents = [
      agent("first", "blocked"),
      agent("second", "blocked"),
      ...["a", "b", "c", "d", "e"].map((name) => agent(name)),
    ],
    { crewOf } = await loadMod("tc-docs/home-cards.js"),
    names = (some) => some.map(({ name }) => name).join(),
    asks = [{ address: "second" }, { address: "first" }],
    crew = crewOf({ agents }, null, asks);
  assert.equal(names(crew.line), "second,first,a,b,c,d,e");
  // Under the pointer each keeps its place, however it stands now.
  const now = [agent("first"), agent("second", "blocked"), agent("a", "blocked"), ...agents.slice(3)],
    held = crewOf({ agents: now }, agents, asks);
  assert.equal(names(held.line), names(crew.line));
});

test("resting on any in HQ's line has its picture", async () => {
  const agents = Array.from({ length: 7 }, (_, i) => agent(`busy-${i}`)),
    page = await home(agents),
    shown = line(page),
    wanted = page.it.pictures.wanted.map(({ name }) => name);
  assert.ok(shown.length > 0 && shown.every((name) => wanted.includes(name)), `${shown} of ${wanted}`);
});

test("under the pointer those that need you keep their places in the line when one of their asks is dealt with", async () => {
  const ask = (address) => ({ id: `agent ${address}`, kind: "agent", title: `Push ${address}?`, address }),
    needs = (...items) => ({ at: Date.now() + 60_000, open: items.length, older: 0, quiet: null, items }),
    agents = [agent("first", "blocked"), agent("second", "blocked"), agent("c")],
    page = await home(agents);
  host.state.shared[NEEDS] = needs(ask("second"), ask("first"));
  assert.deepEqual(line(page), ["second", "first", "c"]);
  const { handlers } = page.at("page-rows");
  later(5000, () => handlers.on_mouse_move({}, page.cx));
  host.state.shared[NEEDS] = needs(ask("first"));
  assert.deepEqual(line(page), ["second", "first", "c"]);
  handlers.on_hover(false, page.cx);
  assert.deepEqual(line(page), ["first", "second", "c"], "once the pointer has gone, they do");
});

test("a step or a name that's new under the pointer moves nobody till it's gone, and then the page draws it at once", async () => {
  const works = (...agents) => (host.state.shared[WORK] = { at: Date.now() + 60_000, agents, loose: [] }),
    fresh = agent("quick", "working", { steps: null }),
    page = await home([agent("nav", "working", at("plan")), fresh, agent("docs")]),
    laid = () =>
      findAll(page.draw(), (n) => /^crew-.*-place$/.test(n.elementId ?? "")).map((n) => [
        n.elementId,
        style(n, "left"),
        style(n, "top"),
      ]),
    { handlers } = page.at("page-rows"),
    first = laid();
  later(5000, () => handlers.on_mouse_move({}, page.cx));
  works(
    agent("nav", "working", { ...at("build"), name: "Fix the year in the footer of the invoice" }),
    { ...fresh, ...at("plan") },
    agent("docs"),
  );
  assert.deepEqual(laid(), first);
  const drawings = findAll(page.draw(), (n) => n.kind === "image").map((n) => n.arg);
  assert.deepEqual(
    drawings.filter((path) => /undefined/.test(path)),
    [],
    "one with no step yet holds nothing",
  );
  let drew = 0;
  const { notify } = page.cx;
  page.cx.notify = () => drew++;
  handlers.on_hover(false, page.cx);
  page.cx.notify = notify;
  assert.ok(drew > 0, "a step alone is worth a draw");
  assert.notDeepEqual(laid(), first);
});

test('what waits to be pushed stands under "To ship", and isn\'t counted as shipped', () => {
  const steps = standsAt([agent("ready", "working", at("shipped")), agent("live", "shipped", LIVE)]);
  assert.deepEqual(
    steps.slice(-2).map(({ name, all }) => [name, all.map((one) => one.name)]),
    [
      ["To ship", ["ready"]],
      ["Shipped", ["live"]],
    ],
  );
  assert.ok(
    !standsAt([agent("one")]).some(({ name }) => name === "To ship"),
    "with none to ship there's no such place",
  );
});

test("the steps are as wide as each other where the names allow it, and one alone is in the middle of its line", () => {
  const { floors, places } = laidIn(standsAt([agent("nav")]), 730, lineOf()),
    widths = floors.map(({ w }) => w);
  assert.ok(Math.max(...widths) - Math.min(...widths) <= 1, widths.join(" "));
  const [{ x, w }] = places,
    floor = floors.find(({ id }) => id === "build-0");
  assert.ok(Math.abs(x + w / 2 - (floor.x + floor.w / 2)) <= 1);
});

test("HQ has its cap on there, with room over it for the hat of any day, beside the line and over it", async (t) => {
  t.mock.timers.enable({ apis: ["Date"] });
  const year = Array.from({ length: 366 }, (_, i) => new Date(2027, 0, 1 + i, 12)),
    days = [new Date(2027, 5, 9, 12), ...HOLIDAYS.map(({ on }) => year.find(on))];
  for (const now of days)
    for (const icon of Object.keys(CHARACTERS))
      for (const width of [1490, 420]) {
        t.mock.timers.setTime(now.getTime());
        const page = await home([agent("one"), agent("two"), agent("three")], {
            width,
            terminals: [{ ...HQ, program: { agent: true, icon } }],
          }),
          card = find(page.draw(), "agent-hq-card"),
          own = findAll(card, (n) => /claude-wears-cap\.svg$/.test(n.arg ?? "")),
          // All that's padded over it, down from the card's edge.
          over = findAll(card, (n) => findAll(n, (one) => one === own[0]).length)
            .map((n) => style(n, "pt") ?? 0)
            .reduce((sum, pt) => sum + pt, 0),
          needs = reaches({ app: { icon }, wears: "cap" }, 36);
        assert.equal(own.length, 1, `${icon} on ${now.toDateString()}`);
        assert.ok(over >= needs + 4, `${icon} at ${width} on ${now.toDateString()}: ${over} for ${needs}`);
      }
});
