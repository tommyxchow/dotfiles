// The agents on Home, which are HQ's card, through the whole page.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { nightTurns } from "../../shared/sun.js";
import { find, findAll, host, kids, loadMod, style, text, theme, focus_handle } from "../../test/fake-host.mjs";
import { contrast, mix } from "../../shared/look.js";
import { PAGE, homePage, later } from "../../test/home-pages.mjs";

const { NEEDS, WORK } = await loadMod("../shared/home-data.js"),
  { stepsOf } = await loadMod("../shared/steps.js"),
  { textPx } = await loadMod("../shared/lines.js"),
  { CHARACTERS, overhead, reaches } = await import("../../shared/figure.js"),
  { HOLIDAYS } = await import("../../shared/holidays.js"),
  { HQ_ANIMAL } = await import("../../shared/agent-animals.js"),
  { plainly } = await import("../../shared/titles.js"),
  { putFirst } = await loadMod("../shared/who.js"),
  { LOOKS, WHICH_ANIMAL } = await loadMod("../shared/agent-animals.js"),
  { laidIn, lineOf, standsAt } = await loadMod("tc-docs/home-agents.js"),
  { MARKS, growsAt, land, pathIn, strokesOf } = await loadMod("tc-docs/home-land.js"),
  { GROWS, LAND_PICTURES, PONDS, pathAt } = await import("../../shared/sky.js"),
  { layoutOf } = await loadMod("tc-docs/home-style.js"),
  { homePictures } = await import("../../draw-sky.mjs"),
  { decodePng } = await import("../../settle.mjs"),
  { markFiles, sizeOf } = await import("../../steps-land.mjs");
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
const home = (agents, { hq = true, cloud = [], ...state } = {}) =>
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
      [WORK]: { at: Date.now() + 1000, agents, loose: [], cloud },
    },
    exec: async () => ({ code: 1, stdout: "", stderr: "no" }),
    hc: async () => ({ code: 0, stdout: "", stderr: "" }),
    ...state,
  });
const line = (page) =>
  findAll(page.draw(), (n) => /^(?:project-)?crew-.*-place$/.test(n.elementId ?? "")).map((n) =>
    n.elementId.replace(/^(?:project-)?crew-/, "").slice(0, -6),
  );

const at = (now, state = "working") => ({ state, steps: stepsOf({ now, done: [] }) });

test("Home shows its heading first, with the same edge as the rows that follow", async () => {
  const page = await home([agent("nav")]);
  const press = (id) => {
    page.docs.turning = true;
    page.docs.takes({ page: id }, page.cx);
    page.docs.turning = false;
    return page.draw();
  };
  page.draw();
  assert.ok(find(press("agents"), "work-nav"));
  const first = press("home");
  assert.match(text(first), /Nothing needs you/);
  assert.equal(find(first, "crew-nav-face"), null);
  const full = page.draw();
  assert.ok(find(full, "crew-nav-face"));
  for (const side of ["pl", "pt"])
    assert.equal(style(find(first, "page-rows"), side), style(find(full, "page-rows"), side));
  press("agents");
  page.it.scrolls.get("home").y = 160;
  assert.ok(find(press("home"), "crew-nav-face"), "a short first frame would lose the scroll position");
  press("agents");
  page.it.scrolls.get("home").y = 0;
  page.it.summaryScroll.y = 80;
  assert.ok(find(press("home"), "crew-nav-face"), "the other column has a scroll position too");
});

async function workingHome() {
  const page = await home([agent("nav", "working", { animal: "dog" })], { now: Date.now() + 30_000 });
  assert.ok(page.at("crew-nav-face"));
  const { rings } = page.it;
  for (const part of rings.at.parts) rings.tall.set(part, 200);
  return page;
}

test("on Home an animal goes on with its work while it's in sight, and is a still picture with what moves of it in place otherwise", async () => {
  const page = await workingHome(),
    { setStill } = await import("../../shared/motion.js"),
    { rings, scrolls } = page.it,
    scroll = scrolls.get("home"),
    drawn = () =>
      findAll(page.at("crew-nav-face"), (n) => /animal-dog/.test(n.arg ?? "")).map(
        ({ arg }) => arg.match(/dog-\w+/)[0],
      );
  rings.look();
  assert.ok(rings.has("lives-nav"));
  assert.ok(drawn().includes("dog-busy"));
  assert.ok(findAll(page.at("lives-nav"), (n) => n.kind === "svg").length > 3);
  rings.tall.set("needs", 1600);
  rings.look();
  assert.equal(rings.has("lives-nav"), false, "it's further down than the window");
  assert.deepEqual(drawn().slice(0, 1), ["dog-digs"]);
  scroll.y = 1600;
  rings.look();
  assert.ok(rings.has("lives-nav"));
  setStill(true);
  try {
    rings.look();
    assert.equal(rings.has("lives-nav"), false, "with less motion asked for");
  } finally {
    setStill(false);
  }
});

test("on Home one that needs you waves and one asleep breathes, and nobody who waits or is done moves", async () => {
  for (const [state, more, as] of /** @type {[string, object, string | null]} */ ([
    ["blocked", {}, "waving"],
    ["waiting", { sleeps: false }, null],
    ["done", {}, null],
    ["idle", { since: 1 }, "naps"],
  ])) {
    const page = await home([agent("nav", state, { animal: "wolf", ...more })]);
    page.draw();
    const [its = null] = page.it.rings.living.get("agents") ?? [];
    assert.equal(its?.as ?? null, as, state);
  }
});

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
  const alone = await home([]);
  assert.ok(alone.at("agent-hq-card"));
  assert.doesNotMatch(text(alone.at("page-rows")), /No agents/);
});

test("one whose question has a card at the top only waits on the line, so the question is there once", async () => {
  const page = await home([agent("asks", "blocked", { says: "Push it to main?" })]);
  host.state.shared[NEEDS] = {
    ...{ at: Date.now() + 1000, open: 1, older: 0, quiet: null },
    items: [{ id: "agent asks", kind: "agent", title: "Push it to main?", address: "asks" }],
  };
  assert.match(text(find(page.draw(), "agent-hq-card")), /asksNeeds you$/);
  const bright = (words) => style(findAll(page.draw(), (n) => text(n) === words).at(-1), "text_color");
  assert.equal(bright("asks"), theme().needs_count, "its name is red, as everywhere");
  assert.equal(bright("Needs you"), theme().foreground, "and the words are as bright as a name");
});

test("with the character's name first, what each does is still what's under it, and not its task", async () => {
  const page = await home([agent("one", "working", { task: "A calmer menu", says: "Moving it" })]);
  host.state.shared[WHICH_ANIMAL] = { one: "scarf" };
  putFirst(true);
  assert.match(text(find(page.draw(), "crew-one")), /^WolfMoving it$/);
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

// Herdr rounds each part to a whole pixel, so at 125% "HQ" stood one lower than the names beside it.
test("HQ's name is down from the same parts as everyone's, so it's on their line at any zoom", async () => {
  const page = await home([agent("one")]),
    // What each box from the card down to the words adds over them.
    down = (el, words) => {
      const inside = kids(el).findIndex((one) => text(one).includes(words)),
        own = ["top", "pt", "mt"].map((name) => Number(style(el, name) ?? 0));
      if (inside < 0) return own;
      return [
        ...own,
        ...kids(el)
          .slice(0, inside)
          .flatMap((one) => (style(one, "h") && !style(one, "absolute") ? [Number(style(one, "h"))] : [])),
        ...down(kids(el)[inside], words),
      ];
    },
    parts = (id, words) => down(find(page.draw(), id), words).filter(Boolean);
  assert.deepEqual(parts("hq-stands", "HQ"), parts("hq-line", "one"));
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
  page.click("agents-by-project");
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
    px = (name) => Math.max(...name.split(" ").map((word) => Math.ceil(textPx(word, 12))));
  for (const n of [1, 2, 5, 10, 14, 20, 40])
    for (const room of [240, 300, 420, 560, 700, 850]) {
      const all = crowd(n),
        { tall, places, rows, titles } = laidIn(standsAt(all), room, row),
        says = `${n} in ${room}px`;
      assert.equal(places.length, n, says);
      for (const { agent, x, y, w } of places) {
        assert.ok(w - 14 >= Math.min(px(plainly(agent.name)), room - 14), `${agent.name} of ${says} is whole`);
        assert.ok(x >= 0 && x + w <= room && y + row.tall <= tall, `${agent.name} of ${says} is inside`);
        assert.ok(rows.includes(y), `${agent.name} of ${says} stands on a piece of the land`);
        for (const other of places)
          if (other.agent !== agent && other.y === y) assert.ok(other.x >= x + w || other.x + other.w <= x, says);
      }
      assert.equal(
        titles.reduce((sum, { all }) => sum + all.length, 0),
        n,
      );
    }
});

test("the sign of the first one at a step is clear of what the step is known by, whichever animal it is and however close they stand", async () => {
  const { ANIMALS } = await import("../../shared/animals.js"),
    { signAt } = await import("../../shared/figure.js"),
    { WALKER } = await loadMod("tc-docs/home-style.js"),
    near = [];
  for (const now of ["plan", "build", "review", "uat", "shipped"])
    for (const animal of [...Object.keys(ANIMALS), null])
      for (const n of [1, 2, 5, 9, 12])
        for (const room of [420, 560, 666, 700, 838]) {
          const all = Array.from({ length: n }, (_, i) =>
              agent(`${NAMES[i % NAMES.length]} ${i}`, "blocked", {
                ...at(i ? ["plan", "build", "review", "uat"][i % 4] : now),
                animal,
              }),
            ),
            { places, titles } = laidIn(standsAt(all), room, lineOf(), 60);
          for (const { id, x, all } of titles) {
            if (!all.length || !MARKS[id] || MARKS[id].isWater) continue;
            const first = places.find(({ agent }) => agent === all[0]),
              sign = first.x + (first.w - WALKER.size) / 2 + signAt(animal && { animal }, true);
            if (sign < x + MARKS[id].wide + 2)
              near.push(`${animal} at ${id}, ${n} in ${room}px: ${sign - x - MARKS[id].wide}px`);
          }
        }
  assert.deepEqual(near.slice(0, 8), [], `${near.length} in all`);
});

test("eleven on half of my screen have every name on one line, since what's spare goes to the longest first", () => {
  const all = [
    ["Gift cards", "plan"],
    ...["Nav flicker", "Refund email", "Search street", "Type check"].map((name) => [name, "build"]),
    ...["Late parcels", "Search order", "Country taxes"].map((name) => [name, "review"]),
    ["Banner words", "uat"],
    ["Stock counts", "shipped"],
  ].map(([name, now], i) => ({ ...agent(name, "working", at(now)), ...(![1, 3, 5].includes(i) && { row: {} }) })); // Those have the cloud after it.
  const { places, rows } = laidIn(standsAt(all), 666, lineOf(), 60);
  assert.equal(rows.length, 2);
  for (const { agent, w } of places)
    assert.ok(w - 2 * 7 - (agent.row ? 16 : 0) >= Math.ceil(textPx(agent.name, 12) * 1.04), `${agent.name} has ${w}`);
});

test("two of them have room for a sentence beside steps with nobody, and Shipped isn't against Other", async () => {
  const two = [agent("Tax rules", "working", at("plan")), agent("Nav flicker", "blocked", at("build"))];
  for (const { agent, w } of laidIn(standsAt(two), 666, lineOf(), 60).places)
    assert.ok(w - 14 >= textPx("Push it to main?", 12) * 1.04, `${agent.name} has ${w}`);
  const page = await home([...two, agent("Totals", "blocked", { steps: null })], { width: 1119 }),
    [shipped, other] = ["shipped", "none"].map((id) => find(page.draw(), `crew-step-${id}`));
  if (style(shipped, "top") === style(other, "top"))
    assert.ok(style(other, "left") - style(shipped, "left") - textPx("Shipped", 12) >= 12);
});

test("the name of a step with nobody is over what it's known by, the boat too, and as easy to read as the others", async () => {
  const page = await home([agent("nav")], { width: 1119 }),
    [shipped, build] = ["shipped", "build"].map((id) => find(page.draw(), `crew-step-${id}`)),
    water = findAll(page.draw(), (n) => n.kind === "image" && /pond-swims/.test(n.arg))[0];
  assert.equal(style(shipped, "text_color"), style(build, "text_color"));
  assert.ok(Math.abs(style(shipped, "left") + 16 - style(water, "left")) <= 24, `${style(shipped, "left")}`);
});

test("every step's name on the sky has a backing, or it's lost at dusk, and none on the grass has", async () => {
  const page = await home(crowd(12), { width: 900 }),
    steps = findAll(page.draw(), (n) => /^crew-step-/.test(n.elementId ?? "")),
    first = Math.min(...steps.map((n) => style(n, "top")));
  assert.ok(
    steps.some((n) => style(n, "top") > first),
    "there's a second row",
  );
  for (const n of steps) assert.equal(Boolean(style(n, "bg")), style(n, "top") === first, n.elementId);
});

const pictures = (root) => findAll(root, (n) => n.kind === "image" && /\/land-/.test(n.arg)),
  nameOf = (n) => n.arg.replace(/.*land-|\.png/g, "");
const DARK = { ...theme(), background: "#100f0f", foreground: "#e6e4d9" },
  LIGHT = { ...theme(), background: DARK.foreground, foreground: DARK.background },
  hourAt = (hour) => +new Date(2026, 11, 26, 0, Math.round(hour * 60));

test("all the rows stand in one meadow with one horizon, and it goes on without a gap however many there are", async () => {
  for (const [agents, how, laps] of [
    [[], { hq: true, width: 300 }, 1],
    [crowd(12), { hq: false, width: 1119 }, 1],
    [crowd(40), { width: 420 }, 2],
  ]) {
    const page = await home(agents, how);
    for (const grouped of [false, true]) {
      if (grouped && !agents.length) continue;
      if (grouped) page.click("agents-by-project");
      const grounds = findAll(page.draw(), (n) => /^crew-land-\d+$/.test(n.elementId ?? ""));
      assert.equal(new Set(pictures(page.at("crew-view")).map(nameOf)).size, 1);
      assert.ok(laps === 1 ? grounds.length === 1 : grounds.length >= laps, `${grounds.length} of them`);
      assert.ok(grounds.flatMap(pictures).every((n) => /^meadow-/.test(nameOf(n))));
      for (const [i, ground] of grounds.slice(0, -1).entries())
        assert.equal(style(ground, "top") + style(ground, "h"), style(grounds[i + 1], "top"));
    }
  }
});

test("the land is gone at its very foot all the way across, thins out toward it stroke by stroke, and no tree stands there", () => {
  const shades = strokesOf(),
    wide = 1400,
    high = Math.max(...shades.flat().map(({ y, h }) => y + h)),
    gone = (y) =>
      shades.reduce(
        (sum, all, i) =>
          sum +
          all
            .filter((one) => one.y === y)
            .reduce((n, { x, w }) => n + Math.max(0, Math.min(wide, x + w) - Math.max(0, x)), 0) *
            ((i + 1) / shades.length),
        0,
      ) / wide;
  assert.ok(gone(high - 2) > 0.98, String(gone(high - 2)));
  assert.ok(gone(0) < 0.02, String(gone(0)));
  for (let y = 8; y < high; y += 8) assert.ok(gone(y) >= gone(y - 8) - 0.03, "more of it is gone the further down");
  const row = shades.filter((all) => all.some(({ y }) => y === high / 2));
  assert.ok(row.length >= 3, "no row is one line across");
  const where = { first: 100, room: 1400, tall: 700 };
  for (const { top, h } of growsAt({ ...where, taken: [] })) assert.ok(top + h <= where.tall - high / 2);
});

test("nothing grows on who stands there or on a word, and somebody who comes moves none of what stays", () => {
  const many = (seed) => {
    const part = (n) => (Math.sin(seed * 91.7 + n * 12.9) * 43758.5) % 1,
      some = (n) => Math.abs(part(n));
    return Array.from({ length: 14 }, (_, i) => ({ x: some(i) * 800, y: 100 + some(i + 20) * 700, w: 90, h: 130 }));
  };
  let all = 0;
  for (let seed = 1; seed <= 30; seed++) {
    const taken = many(seed),
      where = { first: 150, room: 836, tall: 900 },
      before = growsAt({ ...where, taken: taken.slice(1) }),
      after = growsAt({ ...where, taken });
    all += after.length;
    for (const one of after) {
      for (const box of taken)
        assert.ok(
          one.x >= box.x + box.w || box.x >= one.x + one.w || one.top >= box.y + box.h || box.y >= one.top + one.h,
          JSON.stringify([seed, one, box]),
        );
      assert.ok(one.x >= 0 && one.x + one.w <= where.room && one.top + one.h <= where.tall);
    }
    const [came] = taken,
      isNear = ({ x, top, w, h }) =>
        x < came.x + came.w + 20 && came.x < x + w + 20 && top < came.y + came.h + 20 && came.y < top + h + 20;
    for (const one of before)
      assert.ok(
        isNear(one) || after.some((other) => JSON.stringify(other) === JSON.stringify(one)),
        `${seed} moved one`,
      );
  }
  assert.ok(all > 60, `it isn't bare: ${all}`);
});

test("how high a day's hats go is worked out once, and not for every agent in every draw", () => {
  let asked = 0;
  const day = (top) => ({
    get wears() {
      asked++;
      return HOLIDAYS[0].wears.map((one) => ({ ...one, top }));
    },
  });
  const one = day(0),
    first = overhead(36, one),
    once = asked;
  for (let i = 0; i < 20; i++) assert.equal(overhead(36, one), first);
  assert.equal(asked, once);
  assert.notEqual(overhead(18, one), first, "another size is another answer");
  overhead(36, day(0));
  assert.ok(asked > 2 * once, "and so is another day");
});

test("the path goes into the grass before a word or anyone who stands there, and only long stretches of it show", () => {
  const room = 836,
    where = { first: 150, room, tall: 900 },
    middle = (y) => room - 2 * pathAt((y - 150) / 2 + LAND_PICTURES.meadow.up / 2),
    whole = pathIn({ ...where, taken: [] });
  assert.deepEqual(whole, [{ top: 150, high: 756, part: 1 }], "with nobody there it's all one, to past the foot");
  const word = { x: middle(500) - 40, y: 480, w: 80, h: 40 },
    around = pathIn({ ...where, taken: [word] });
  assert.ok(around.length > 2 && around.every(({ top, high }) => top + high <= word.y || top >= word.y + word.h));
  const parts = around.map(({ part }) => part);
  assert.ok(Math.min(...parts) < 0.5 && parts.filter((part) => part === 1).length === 2, parts.join(" "));
  assert.deepEqual(
    pathIn({ ...where, taken: [{ ...word, x: middle(500) + 90 }] }),
    whole,
    "a word beside it leaves it be",
  );
  const crowded = [200, 290, 380, 470, 560, 650, 740, 830].map((y) => ({ x: 0, y, w: room, h: 20 }));
  assert.deepEqual(pathIn({ ...where, taken: crowded }), [], "no smears between the lines");
});

test("nothing grows behind HQ or its name, in a narrow pane or a wide one", async () => {
  for (const width of [340, 420, 700, 1119, 1490, 1800])
    for (const n of [0, 1, 5, 12]) {
      const page = await home(crowd(n), { width }),
        drawn = page.draw(),
        hq = find(drawn, "hq-stands"),
        left = style(hq, "left"),
        foot = style(hq, "top") + 16 + lineOf().tall - 4 * 16; // Its step's line, and the first of the five a row has for words.
      for (const one of findAll(drawn, (node) => node.kind === "image" && /\/grows-/.test(node.arg)))
        assert.ok(
          style(one, "left") >= left + style(hq, "w") || style(one, "top") >= foot,
          `${one.arg} at ${style(one, "left")}, ${style(one, "top")} with ${n} in ${width}px`,
        );
    }
});

test("the land is as wide as its column with its pictures under all of it, down to its foot", async () => {
  const { SECTIONS } = await import("./home-page.js"),
    { side } = SECTIONS,
    all = [1800, 1490, 1100, 340].map((width) => [width, side]);
  try {
    for (const [width, beside] of [...all, [1800, []]]) {
      SECTIONS.side = beside;
      const page = await home([agent("one")], { width }),
        ground = page.at("agents-land"),
        room = style(ground, "w"),
        pieces = findAll(ground, (n) => /^crew-(view|land-\d+)$/.test(n.elementId ?? ""));
      for (const piece of pieces) {
        assert.deepEqual([style(piece, "left"), style(piece, "w")], [0, room], `${piece.elementId} at ${width}`);
        if (piece.elementId === "crew-view") continue; // The next test has the hills, which go into the sky there.
        const [rest, left] = findAll(piece, (n) => n !== piece && n.kind !== "image" && style(n, "w") > 0),
          ends = 2 * LAND_PICTURES.meadow.ends,
          low = style(left, "top");
        assert.deepEqual([style(left, "left"), low + style(left, "h")], [0, style(piece, "h")]);
        assert.deepEqual([style(rest, "left"), style(rest, "w")], [ends, room - ends]);
        for (const image of pictures(rest)) {
          assert.equal(ends + style(image, "left") + style(image, "w"), room, nameOf(image));
          assert.ok(style(image, "left") <= 0);
          for (const n of pictures(left))
            assert.equal(low + style(n, "top"), style(image, "top"), "they go on together");
        }
        assert.ok(pictures(left).every((n) => /left/.test(nameOf(n))));
      }
      const last = pieces.at(-1);
      assert.equal(
        style(last, "top") + style(last, "h"),
        style(ground, "h"),
        `the ground goes down to its foot at ${width}`,
      );
    }
  } finally {
    SECTIONS.side = side;
  }
});

test("the land's hills go over into the page's sky at both ends, and nowhere twice", async () => {
  for (const width of [1800, 1490, 1100, 340]) {
    const page = await home([agent("one")], { width }),
      view = page.at("crew-view"),
      wide = style(view, "w"),
      strips = findAll(view, (n) => n !== view && n.kind !== "image" && style(n, "w") > 0),
      parts = strips.map((n) => style(n, "opacity"));
    for (const [i, n] of strips.entries()) {
      assert.equal(style(n, "left"), i ? style(strips[i - 1], "left") + style(strips[i - 1], "w") : 0);
      assert.equal(
        style(n, "left") + style(pictures(n)[0], "left"),
        wide - LAND_PICTURES.wide,
        "the same picture goes on",
      );
    }
    assert.equal(style(strips.at(-1), "left") + style(strips.at(-1), "w"), wide);
    assert.ok(parts[0] < 0.1 && parts.at(-1) < 0.1, `${parts}`);
    const all = parts.indexOf(Math.max(...parts));
    assert.equal(parts[all], 1);
    assert.deepEqual(
      parts.slice(0, all),
      parts.slice(0, all).toSorted((a, b) => a - b),
    );
    assert.deepEqual(
      parts.slice(all),
      parts.slice(all).toSorted((a, b) => b - a),
    );
  }
});

test("the sky is one piece behind the land: the land's own hills have none, and nothing melts at their top", async () => {
  for (const height of [1200, 500]) {
    const page = await home([agent("one")], { height }),
      hills = pictures(page.at("crew-view"));
    assert.ok(hills.length > 0 && hills.every((n) => /^hills-/.test(nameOf(n))), `at ${height}: ${hills.map(nameOf)}`);
    assert.equal(Boolean(page.at("crew-view-top")), false);
  }
});

test("Home finds its parts also in the packed panel, where some of their functions have another name", async () => {
  const { SECTIONS, nameOf } = await loadMod("tc-docs/home-page.js"),
    parts = Object.values(SECTIONS).flat(),
    were = parts.map((part) => part.name);
  for (const part of parts) Object.defineProperty(part, "name", { value: `${part.name}2`, configurable: true });
  try {
    const page = await home([agent("one")]);
    page.draw();
    assert.ok(page.it.rings.at.parts.includes("agents"), "so the sky is over the land, and what moves on it moves");
    assert.ok(parts.every((part) => nameOf(part)));
  } finally {
    parts.forEach((part, i) => Object.defineProperty(part, "name", { value: were[i], configurable: true }));
  }
});

test("the land's sky ends a little over the hills and at both sides with no edge, has stars at night alone, and is gone once they've scrolled by", async () => {
  const { homeSky } = await loadMod("tc-docs/home-sky.js"),
    drawn = (foot, t, hour) => homeSky(t, { left: 77, wide: 864, past: 27, foot: () => foot, now: hourAt(hour) }),
    skies = (tree) => findAll(tree, (n) => n.kind === "image" && /sky-/.test(n.arg)),
    boxOf = (n) => ["left", "top", "w", "h"].map((name) => style(n, name)),
    all = (tree) => findAll(tree, () => true).length;
  const night = drawn(700, DARK, 2),
    day = drawn(700, DARK, 12),
    sky = find(night, "home-sky-piece"),
    [left, top, w, h] = boxOf(sky);
  assert.deepEqual([left, w], [50, 918], "as far past the land at its left as at its right");
  assert.equal(top + h, 726, "it ends beside the meadow, or the ground would stand in it");
  assert.ok(h < 320, "and leaves the words over the land on the page itself");
  for (const n of [...skies(night), ...skies(day)]) {
    assert.ok(style(n, "top") < 0 && style(n, "top") + style(n, "h") > h, "over both edges, so neither shows");
    assert.ok(style(n, "left") <= 0 && style(n, "left") + style(n, "w") >= w, "and all the way across");
  }
  const melts = findAll(sky, (n) => /^home-sky-melts-/.test(n.elementId ?? "")).map(boxOf);
  assert.ok(
    melts.some(([x, y, its]) => x === 0 && y === 0 && its === w),
    "out of the page at its top",
  );
  assert.ok(
    melts.some(([x, , , its]) => x === 0 && its === h),
    "at its left",
  );
  assert.ok(
    melts.some(([x, , its, tall]) => x + its === w && x > 0 && tall === h),
    "at its right",
  );
  assert.ok(
    melts.some(([, y, its, tall]) => y + tall === h && its === w),
    "and at its foot",
  );
  assert.equal(all(night) - all(day), 3, "stars of three brightnesses");
  assert.ok(style(skies(day)[0], "opacity") < style(skies(night)[0], "opacity"), "calmer by day");
  assert.match(skies(drawn(700, LIGHT, 2))[0].arg, /sky-day\.png/, "always daylight in a light window");
  for (const gone of [-100, null]) assert.deepEqual(skies(drawn(gone, DARK, 2)), []);
});

test("gray and red words read on the ground at every hour, wherever a stroke of grass is under them", () => {
  const themes = { dark: "tidy-dark", light: "tidy-light" },
    seen = new Map();
  for (const { name, its } of homePictures().filter(({ name }) => /meadow/.test(name))) {
    const { colors, background } = JSON.parse(
        readFileSync(
          new URL(`../../themes/${themes[/light/.test(name) ? "light" : "dark"]}.json`, import.meta.url),
          "utf8",
        ),
      ),
      from = 2 * (LAND_PICTURES.meadow.up + 9); // Where the first name starts, 18px under their feet.
    for (const words of ["muted", "error_words"]) {
      let least = Infinity;
      for (let at = 4 * its.width * from; at < its.data.length; at += 4 * 2) {
        // At a side, where the grass thins out, the page is under it.
        const part = its.data[at + 3] / 255,
          under = mix(background, `#${its.data.subarray(at, at + 3).toString("hex")}`, part);
        if (!seen.has(colors[words] + under)) seen.set(colors[words] + under, contrast(colors[words], under));
        least = Math.min(least, seen.get(colors[words] + under));
      }
      assert.ok(least >= 4.5, `${words} on ${name}: ${least.toFixed(2)}`);
    }
  }
});

test("Home has the sidebar's hour on a dark window, one going over into the next, and always daylight on a light one", () => {
  const { ends, starts } = nightTurns(hourAt(12)),
    shown = (hour, t = DARK) => {
      const root = land(t, [{ foot: 120 }], [], { room: 600, tall: 200, now: hourAt(hour) });
      return root.flatMap(pictures).filter((n) => /view/.test(n.arg));
    },
    files = (...args) => shown(...args).map(nameOf);
  assert.deepEqual(files(2), ["view-night"]);
  assert.deepEqual(files(10), ["view-day"]);
  assert.deepEqual(files(2, LIGHT), ["view-light"]);
  assert.deepEqual(files(ends), ["view-night", "view-dawn"]);
  assert.deepEqual(files(starts), ["view-dusk", "view-night"]);
  for (const turn of [ends, starts]) {
    const [back, front] = shown(turn).map((n) => style(n, "opacity"));
    assert.equal(back, 1);
    assert.ok(front > 0.45 && front < 0.55);
  }
});

test("a name too long for a very narrow pane is inside it, beside HQ and not on it", () => {
  for (const name of ["Antidisestablishment rules", "customer-email-verification-run 21"])
    for (const now of ["plan", "review", "shipped"])
      for (const room of [168, 200, 240, 290])
        for (const { x, y, w } of laidIn(standsAt([agent(name, "working", at(now))]), room, lineOf(), 60).places)
          assert.ok(x >= (y === 16 ? 60 : 0) && x + w <= room, `${name} at ${now} in ${room}: ${x} and ${w}`);
});

test("a full step stands in rows and takes the most room, and where the five don't fit beside each other they wrap", () => {
  const laid = (all, room) => laidIn(standsAt(all), room, lineOf()),
    rows = ({ places }) => new Set(places.map(({ y }) => y)).size;
  const six = Array.from({ length: 6 }, (_, i) => agent(`open-changes-${i}`));
  assert.equal(rows(laid(six.slice(0, 2), 560)), 1);
  const full = laid(six, 560);
  assert.equal(rows(full), 2);
  const wide = Object.fromEntries(full.titles.map(({ id, w }) => [id, w]));
  assert.ok(wide.build > 2 * wide.plan);
  assert.equal(full.titles.at(-1).x + full.titles.at(-1).w, 560, "the last place ends where the card's words do");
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
  const lines = linesOf(280),
    talls = lines.slice(0, -1).map(([y, line], i) => [line.some((step) => step.all.length), lines[i + 1][0] - y]);
  const [full, bare] = [true, false].map((has) => talls.find(([some]) => some === has)[1]);
  assert.equal(full - bare, 5 * 16, "the lines for a name and what it does");
});

test("a row where nobody has more than a name is as low as two lines of names, and HQ alone as low as its own", () => {
  const all = ["plan", "build", "shipped"].map((now) => agent(`at ${now}`, "working", at(now))),
    tall = (agents, head, says) => laidIn(standsAt(agents), 660, lineOf(), head, says).tall;
  const full = tall(all, 60, () => true);
  assert.equal(full - tall(all, 60, () => false), 3 * 16);
  assert.equal(
    tall(all, 60, ({ name }) => name === "at plan"),
    full,
    "one that says something has room for it, and so do those beside it",
  );
  assert.equal(full - tall([], 60), 4 * 16);
});

test("what one starts to say while your pointer is on the page makes its row taller only once it's gone", async () => {
  const works = (...agents) => (host.state.shared[WORK] = { at: Date.now() + 60_000, agents, loose: [] }),
    page = await home([agent("nav")]),
    tall = () => style(page.at("agents-land"), "h"),
    { handlers } = page.at("page-rows"),
    before = tall();
  later(5000, () => handlers.on_mouse_move({}, page.cx));
  works(agent("nav", "working", { says: "Moving the menu under the headline, where it was before the last change" }));
  assert.equal(tall(), before);
  assert.ok(kids(page.at("crew-nav-face")).at(-1).children.length <= 2, "and no more words than fit there");
  handlers.on_hover(false, page.cx);
  assert.equal(tall() - before, 3 * 16);
});

test("one that starts to speak doesn't grow its row under the pointer before the page is drawn again either", async () => {
  const works = (...agents) => (host.state.shared[WORK] = { at: Date.now() + 60_000, agents, loose: [] }),
    page = await home([agent("nav")]);
  page.draw();
  const { entity } = page.it.views.views.get("agents"),
    tall = () => style(find(entity, "agents-land"), "h"),
    before = tall();
  later(5000, () => page.it.holdRows(page.cx, "home"));
  works(agent("nav", "working", { says: "Moving the menu under the headline" }));
  assert.equal(later(5500, tall), before);
});

test("HQ has the left end of the first piece of land, at any width, and nobody stands there", async () => {
  for (const width of [1490, 1119, 420]) {
    const page = await home(crowd(4), { width });
    assert.equal(line(page).length, 4, `at ${width}`);
    const hq = find(page.draw(), "hq-stands"),
      places = findAll(page.draw(), (n) => /^crew-.*-place$/.test(n.elementId ?? "")),
      first = Math.min(...places.map((n) => style(n, "top")));
    for (const place of places.filter((n) => style(n, "top") === first))
      assert.ok(style(place, "left") >= style(hq, "w"), `at ${width}`);
  }
});

test("they stand the way that's least tall, so eleven on half of my screen take two rows and not four", () => {
  const now = ["build", "build", "review", "build", "build", "review", "review", "plan", "uat", "shipped", "plan"],
    all = now.map((step, i) => agent(`Search street ${i}`, "working", at(step))),
    { rows, titles } = laidIn(standsAt(all), 838, lineOf(), 60);
  assert.equal(rows.length, 2);
  assert.deepEqual(
    titles.map(({ id }) => id),
    ["plan", "build", "review", "uat", "to-ship", "shipped"],
    "in their order all the same",
  );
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
    assert.ok(top - overhead(30, on) >= 6 && overhead(30, on) >= 5, "and the tallest of them at work");
    assert.equal(tall - top - 25 - 14 - 4 - 5 * 16, 4, "a last line's own box has 2 more under its descenders");
  }
  const page = (await home([agent("one"), agent("asks", "blocked")])).draw(),
    { top, tall } = lineOf();
  for (const id of ["crew-one-face", "crew-asks-face"]) assert.equal(style(find(page, id), "pt"), top);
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
    { crewOf } = await loadMod("tc-docs/home-crew.js"),
    names = (some) => some.map(({ name }) => name).join(),
    asks = [{ address: "second" }, { address: "first" }],
    crew = crewOf({ agents }, null, asks);
  assert.equal(names(crew.line), "second,first,a,b,c,d,e");
  // Under the pointer each keeps its place, however it stands now.
  const now = [agent("first"), agent("second", "blocked"), agent("a", "blocked"), ...agents.slice(3)],
    held = crewOf({ agents: now }, { agents }, asks);
  assert.equal(names(held.line), names(crew.line));
});

test("a draw with twelve agents frames only the picture of the card being shown", async (t) => {
  const page = await home(crowd(12)),
    framed = t.mock.method(page.it.pictures, "framed");
  const ids = line(page);
  assert.equal(ids.length, 12);
  assert.equal(framed.mock.callCount(), 0);
  const id = `crew-${ids[0]}`;
  page.at(`row-${id}`).handlers.on_hover(true, page.cx);
  page.it.cards.warm = true;
  assert.ok(page.at(`${id}-inside`));
  const calls = framed.mock.calls.map(({ arguments: args }) => args[1].address);
  assert.deepEqual([...new Set(calls)], [ids[0]]);
});

test("resting on any on the steps has its picture", async () => {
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

test("the steps are as wide as each other where the names allow it, and one alone is in the middle of its place", () => {
  const { titles, places } = laidIn(standsAt([agent("nav")]), 730, lineOf()),
    widths = titles.map(({ w }) => w);
  assert.ok(Math.max(...widths) - Math.min(...widths) <= 1, widths.join(" "));
  const [{ x, w }] = places,
    place = titles.find(({ id }) => id === "build"),
    { wide } = MARKS.build;
  assert.ok(Math.abs(x + w / 2 - (place.x + wide + (place.w - wide) / 2)) <= 1, "of what the house leaves");
});

test("HQ's dragon is there, with room over it for the hat of any day, beside the line and over it", async (t) => {
  t.mock.timers.enable({ apis: ["Date"] });
  const year = Array.from({ length: 366 }, (_, i) => new Date(2027, 0, 1 + i, 12)),
    days = [new Date(2027, 5, 9, 12), ...HOLIDAYS.map(({ on }) => year.find(on))];
  for (const now of days)
    for (const width of [1490, 420]) {
      t.mock.timers.setTime(now.getTime());
      const page = await home([agent("one"), agent("two"), agent("three")], {
          width,
          terminals: [HQ],
        }),
        card = find(page.draw(), "agent-hq-card"),
        own = findAll(card, (n) => /animal-dragon-(stands|right|ghost)\.svg$/.test(n.arg ?? "")),
        // All that's padded over it, down from the card's edge.
        over = findAll(card, (n) => findAll(n, (one) => one === own[0]).length)
          .map((n) => style(n, "pt") ?? 0)
          .reduce((sum, pt) => sum + pt, 0),
        needs = reaches({ animal: HQ_ANIMAL }, 36) + 12 - 16; // It's 12 over the grass, and has the 16 of the others' titles over it.
      assert.equal(own.length, 1, now.toDateString());
      assert.ok(over >= needs + 4, `at ${width} on ${now.toDateString()}: ${over} for ${needs}`);
    }
});

test("the land's pictures and marks are what draw-sky.mjs draws, as large as Home puts them there", () => {
  for (const { name, its } of markFiles()) {
    assert.equal(
      readFileSync(new URL(name, import.meta.url), "utf8"),
      its,
      `node herdr-app/draw-sky.mjs makes ${name}`,
    );
    assert.ok(its.length < 5000, `${name} is small`);
  }
  for (const [id, { wide, high }] of Object.entries(MARKS)) assert.deepEqual([wide, high], sizeOf(id), id);
  const { wide, view, meadow } = LAND_PICTURES,
    all = homePictures(),
    here = readdirSync(import.meta.dirname).filter((name) => /^(land|pond|grows)-.*\.png$/.test(name));
  assert.deepEqual(here.sort(), all.map(({ name }) => name).sort());
  for (const { name, its } of all) {
    const { width, height, data } = decodePng(readFileSync(new URL(name, import.meta.url)));
    const pond = PONDS[name.match(/^pond-(\w+)/)?.[1]],
      grown = GROWS[name.match(/^grows-(\w+)/)?.[1]],
      size = pond
        ? [2 * pond.wide, 2 * (pond.up + pond.down)]
        : (grown?.map((n) => 2 * n) ?? [
            /left/.test(name) ? 2 * meadow.left : wide,
            2 * (/view|hills/.test(name) ? view.up : meadow.up + meadow.deep + meadow.again),
          ]);
    assert.deepEqual([width, height], size, name);
    assert.ok(data.equals(its.data), `${name}: run node herdr-app/draw-sky.mjs`);
    if (pond || grown) continue;
    const most = (y) => Math.max(...Array.from({ length: width }, (_, x) => data[4 * (y * width + x) + 3]));
    assert.ok(most(0) <= 2, `${name} has an edge at its top`);
    if (!/meadow/.test(name)) continue;
    // Solid from the names on, or the page would show through.
    // At a side it starts from nothing, and the left end is solid where the rest starts under it.
    const ends = 2 * meadow.ends,
      isLeft = /left/.test(name),
      [from, to] = isLeft ? [ends - 2, ends + 2] : /path/.test(name) ? [0, 0] : [ends, width - ends];
    for (let y = 2 * meadow.up; y < height; y++) {
      const part = (x) => data[4 * (y * width + x) + 3];
      for (let x = from; x < to; x++) if (part(x) !== 255) assert.fail(`${name} is see-through at ${x}, ${y}`);
      for (const x of isLeft ? [0, width - 1] : [width - 1])
        assert.ok(part(x) <= 8, `${name} has an edge at ${x}, ${y}: ${part(x)}`);
    }
  }
});

const OVER = 6; // The room over them in a row, so a wing never lies over the title there.
test("HQ and an eagle at work are in the air, each with one shadow on the ground, and an eagle at rest is on it", async () => {
  const shades = async (state, animal) => {
    const page = await home([agent("one", state, { animal })], { terminals: [HQ] });
    return findAll(page.at("agents-land"), (n) => style(n, "h") === 4 && style(n, "rounded") === 2).length - 1; // HQ's.
  };
  assert.deepEqual(
    [await shades("working", "eagle"), await shades("idle", "eagle"), await shades("working", "bear")],
    [1, 1, 1],
  );
  const page = await home([agent("one", "working", { animal: "eagle" })], { terminals: [HQ] }),
    hq = find(page.draw(), "hq-itself");
  assert.ok(style(hq, "top") < -8);
});

test("whoever swims is in a pond of its own, one of the shore stands beside one, and nobody else has water", async () => {
  const swims = ["dolphin", "whale", "narwhal", "octopus", "turtle"],
    shore = ["penguin", "seal"];
  for (const animal of LOOKS) {
    const page = await home([agent("one", "working", { animal })]),
      water = findAll(page.at("agents-land"), (n) => n.kind === "image" && /\/pond-/.test(n.arg)).slice(1), // The first is the boat's.
      kinds = new Set(water.map((one) => one.arg.match(/pond-(\w+)/)[1]));
    assert.deepEqual(
      [...kinds],
      swims.includes(animal) ? ["swims", "over"] : shore.includes(animal) ? ["shore"] : [],
      animal,
    );
  }
});

test("a pond and a shadow go along with whoever they're for, and nothing further down shows past the land as it grows", async () => {
  const page = await home([
      agent("one", "working", { animal: "dolphin" }),
      agent("two", "working", { animal: "wolf" }),
    ]),
    land = page.at("agents-land"),
    walks = (el) => el.calls.filter(([name]) => name === "transition").map(([, [what, how]]) => [what, how]),
    its = walks(page.at("crew-one-place"));
  assert.deepEqual(
    its.map(([what]) => what),
    ["left", "top"],
  );
  const along = findAll(land, (n) => /^(pond-.*-one|shade-two$)/.test(n.elementId ?? ""));
  assert.equal(along.length, 3, "under it, over it, and the other's shadow");
  for (const el of along) assert.deepEqual(walks(el), its, el.elementId);
  assert.ok(land.calls.some(([name]) => name === "overflow_hidden"));
});

test("rings go out on a pond only from one at work in it, in step with what it does", async () => {
  const { LOOPS } = await import("../../shared/loop-bits.js");
  for (const [state, animal, has] of /** @type {[string, string, boolean][]} */ ([
    ["working", "dolphin", true],
    ["idle", "dolphin", false],
    ["blocked", "dolphin", false],
    ["working", "penguin", false],
  ])) {
    const page = await home([agent("one", state, { animal })], { now: Date.now() + 30_000 }),
      { rings } = page.it;
    page.at("crew-one-face");
    for (const part of rings.at.parts) rings.tall.set(part, 200);
    rings.look();
    const moves = rings.has("lives-one") ? findAll(page.at("lives-one"), (n) => n.kind === "svg").length : 0,
      as = { working: "busy", blocked: "waving" }[state],
      own = as ? LOOPS[as][animal].bits.length : 0;
    assert.equal(moves, own + (has ? LOOPS.rings[animal].bits.length : 0), `${state} ${animal}`);
  }
});

test("every step has its mark on the land also with nobody there, by day on a light window and at night on a dark one", async () => {
  const page = await home([agent("one")]),
    marks = () =>
      findAll(page.draw(), (n) => n.kind === "image" && /\/steps-/.test(n.arg ?? "")).map((n) =>
        n.arg.replace(/.*steps-|\.svg/g, ""),
      );
  const light = marks().map((name) => name.split("-"));
  assert.deepEqual(light.map(([id]) => id).toSorted(), ["build", "plan", "review", "shipped", "uat"]);
  assert.equal(new Set(light.map(([, by]) => by)).size, 1);
});

// One in the cloud, as the sidebar tells it.
const inCloud = (name, step, more = {}) => ({
  id: `cloud-${name}`,
  cloud: true,
  name,
  goal: null,
  started: Date.now() - 40 * 60_000,
  repo: { host: "example.com", owner: "example", repo: "shop" },
  branch: null,
  url: `https://example.com/${name}`,
  state: "running",
  since: Date.now() - 12 * 60_000,
  seen: Date.now(),
  push: null,
  pr: null,
  stands: "working",
  note: step && {
    at: Date.now() - 60_000,
    step,
    since: Date.now() - 9 * 60_000,
    done: [],
    waits: false,
    says: "Trying the banner",
  },
  ...more,
});

test("switching the hills replaces the layout without walking names across each other, even on a quick reversal", async () => {
  const page = await home([agent("menu"), agent("tax", "working", at("review"))]),
    layout = (land, place) => {
      const body = page.at(land);
      assert.ok(body && find(body, place));
      assert.ok(find(body, "crew-menu"));
      assert.ok(find(body, "crew-tax"));
    };
  layout("agents-land", "crew-menu-place");
  page.click("agents-by-project");
  layout("agents-project-land", "project-crew-menu-place");
  later(60, () => {
    page.click("agents-by-together");
    layout("agents-land", "crew-menu-place");
  });
});

test("a cloud repo arriving under the pointer waits for release just like a local project", async () => {
  const page = await home([agent("notes")], { cloud: [inCloud("banner", "uat", { repo: null })] });
  page.click("agents-by-project");
  const group = () => text(page.at("hill-project-0"));
  assert.equal(group(), "Everyday2");
  page.it.awake = 0;
  const { handlers } = page.at("page-rows");
  handlers.on_mouse_move({}, page.cx);
  host.state.shared[WORK] = { ...host.state.shared[WORK], at: Date.now() + 2000, cloud: [inCloud("banner", "uat")] };
  assert.equal(group(), "Everyday2");
  handlers.on_hover(false, page.cx);
  assert.equal(group(), "shop1");
});

test("By project never calls resumed work shipped", async () => {
  const page = await home([agent("menu", "working", { ...LIVE, says: "Building again" })]);
  page.click("agents-by-project");
  assert.match(text(page.at("crew-menu")), /Building again/);
  assert.doesNotMatch(text(page.at("crew-menu")), /Shipped/);
});

test("By project keeps the same hills crew, counts worktrees together and follows the picker back to All", async (t) => {
  const { projectsIn } = await loadMod("tc-side/projects.js"),
    { setStill } = await loadMod("../shared/motion.js"),
    all = [
      agent("menu", "working", { folder: "/code/shop" }),
      agent("tax", "working", at("review")),
      agent("cart", "working", { folder: "/trees/cart" }),
      agent("scratch", "idle", { steps: null }),
    ],
    page = await home(all, { cloud: [inCloud("banner", "uat"), inCloud("later", null)], width: 420 });
  host.state.shared["tc.projects"] = projectsIn({
    agents: all,
    folders: {
      "/code/shop": { main: "/code/shop" },
      "/trees/cart": { main: "/code/shop" },
      "/code/tax": { main: "/code/billing" },
    },
    entries: [],
    spaces: [],
    panes: [],
  });
  host.state.shared[NEEDS].alone = [{ name: "check", project: "shop" }];
  const before = line(page).sort();
  assert.ok(page.at("crew-step-build"));
  setStill(true);
  t.after(() => setStill(false));
  page.click("agents-by-project");
  const groups = () => findAll(page.at("section-agents"), (n) => n.elementId?.startsWith("hill-project-")).map(text);
  assert.deepEqual(groups(), ["billing1", "shop3", "Everyday1"]);
  assert.deepEqual(line(page).sort(), before);
  assert.equal(findAll(page.draw(), (n) => n.elementId === "hq-stands").length, 1);
  const ids = findAll(page.at("hq-line"), (n) => Boolean(n.elementId)).map((n) => n.elementId);
  assert.equal(new Set(ids).size, ids.length);
  assert.match(text(page.at("crew-cloud-banner")), /UAT/);
  assert.match(text(page.at("crew-tax")), /Review/);
  assert.match(text(page.at("agents-heading")), /1 in the background.*1 more in the cloud/);
  host.state.shared["tc.projects.only"] = "billing";
  assert.deepEqual(line(page), ["tax"]);
  assert.deepEqual(groups(), ["billing1"]);
  host.state.shared["tc.projects.only"] = null;
  assert.deepEqual(groups(), ["billing1", "shop3", "Everyday1"]);
  host.state.shared[WORK] = {
    ...host.state.shared[WORK],
    at: Date.now() + 3000,
    agents: all.map((a) => (a.name === "menu" ? { ...a, ...at("uat"), says: "Checking it" } : a)),
  };
  assert.match(text(page.at("crew-menu")), /UAT.*Checking it/);
  page.click("agents-by-together");
  assert.ok(page.at("crew-step-uat"));
  assert.deepEqual(line(page).sort(), before);
});

test("one in the cloud stands on the step it said, as its own animal with the cloud after its name, and opens in the browser", async () => {
  const page = await home([agent("one")], { cloud: [inCloud("banner", "uat")] });
  host.state.shared[WHICH_ANIMAL] = { "cloud-banner": "zebra" };
  assert.deepEqual(line(page), ["one", "cloud-banner"]);
  const its = find(page.draw(), "crew-cloud-banner");
  assert.match(text(its), /^BannerTrying the banner$/);
  assert.ok(findAll(its, (n) => /animal-zebra-/.test(n.arg ?? "")).length, "its own animal");
  const clouds = (n) => findAll(n, (one) => one.kind === "svg" && /cloud\.svg$/.test(one.arg ?? "")).length;
  assert.deepEqual([clouds(its), clouds(find(page.draw(), "crew-one"))], [1, 0]);
  const { titles } = laidIn(
    standsAt((await loadMod("tc-docs/home-cloud.js")).inCloud([inCloud("banner", "uat")])),
    730,
    lineOf(),
  );
  assert.deepEqual(
    titles.filter(({ all }) => all.length).map(({ id }) => id),
    ["uat"],
  );
  const opened = [];
  let stopped = false;
  page.cx.open_url = (url) => opened.push(url);
  its.handlers.on_click({}, { ...page.cx, stop_propagation: () => (stopped = true) });
  assert.deepEqual([opened, stopped], [["https://example.com/banner"], true]);
  assert.match(text(find(page.draw(), "crew-cloud-banner")), /Opening…$/, "and says so");
});

test("one in the cloud that never said its step is only counted, and one of them that needs you is there in red", async () => {
  const page = await home([agent("one")], {
      cloud: [
        inCloud("quiet", null),
        inCloud("asks", null, { state: "needs", stands: "blocked" }),
        inCloud("rests", null, { state: "idle", stands: "idle" }),
      ],
    }),
    words = () => text(find(page.draw(), "agents-heading"));
  assert.deepEqual(line(page), ["one", "cloud-asks"], "with the others that have no step");
  assert.match(words(), /^Agents2 more in the cloud, no step yet/);
  const name = findAll(find(page.draw(), "crew-cloud-asks"), (n) => text(n) === "Asks").at(-1);
  assert.equal(style(name, "text_color"), theme().needs_count);
  page.cx.open_url = () => {};
  find(page.draw(), "crew-cloud-asks").handlers.on_click({}, { ...page.cx, stop_propagation() {} });
  const after = findAll(find(page.draw(), "crew-cloud-asks"), (n) => text(n) === "Asks").at(-1);
  assert.equal(style(after, "text_color"), theme().needs_count, "opening it is no answer");
  const narrow = await home([agent("one")], { cloud: [inCloud("quiet", null)], width: 320 });
  assert.match(
    text(narrow.at("agents-heading")),
    /1 in the cloud/,
    "the switch is under them there, so they have its room",
  );
  const slim = await home([agent("one")], { cloud: [inCloud("quiet", null)], width: 240 });
  assert.match(
    text(slim.at("agents-heading")),
    /^Agents$/,
    "with no room for them the words go, not cut to a few letters",
  );
  const alone = await home([], { cloud: [inCloud("quiet", null)] });
  assert.match(text(alone.at("agents-heading")), /1 in the cloud, no step yet/);
  const only = await home([], { cloud: [inCloud("banner", "build")] });
  assert.deepEqual(line(only), ["cloud-banner"], "and one that's on a step is there with nobody here");
});

test("resting on one in the cloud opens the sidebar's card on it, and its right click has no menu of a session here", async () => {
  const page = await home([], { cloud: [inCloud("banner", "build")] });
  page.docs.rowMenu.handle = focus_handle();
  Object.assign(page.it.cards, { on: "crew-cloud-banner", warm: true });
  const card = text(find(page.draw(), "crew-cloud-banner-inside"));
  assert.match(card, /in shop/);
  assert.match(card, /Build since/, "at its step since then");
  find(page.draw(), "crew-cloud-banner").handlers["on_mouse_down right"]({ position: { x: 5, y: 5 } }, page.cx);
  assert.equal(find(page.draw(), "agent-session"), null);
});

test("one in the cloud you open while the pointer's there is calm at once, and isn't counted besides", async () => {
  const { crewOf } = await loadMod("tc-docs/home-crew.js"),
    { restSays } = await loadMod("tc-docs/home-cloud.js"),
    row = (stands) => ({ id: "c1", name: "Refund email", stands, note: null, repo: null }),
    { line } = crewOf({ agents: [], cloud: [row(null)] }, { agents: [], cloud: [row("blocked")] });
  assert.deepEqual(
    line.map(({ state }) => state),
    ["idle"],
  );
  assert.equal(restSays([row(null)], line), null);
  assert.equal(restSays([row(null)], []), "1 in the cloud, no step yet");
});

test("a pond is on whole pixels wherever who it's for stands, or it's blurred with a faint line at its side", async () => {
  const { ponds } = await loadMod("tc-docs/home-land.js");
  for (const animal of ["dolphin", "seal"])
    for (const by of [0, 0.25, 0.5]) {
      const { under, over } = ponds(LIGHT, [{ animal, x: 300 + by, feet: 120 + by }]);
      for (const n of [...under, ...over])
        assert.ok(Number.isInteger(style(n, "left")) && Number.isInteger(style(n, "top")), `${animal} at ${by}`);
    }
});

test("the meadow's left end is no higher than the shore beside it, in a narrow pane too", () => {
  const all = new Map(homePictures().map(({ name, its }) => [name, its])),
    topIn = (name, x) => {
      const { width, height, data } = all.get(`land-${name}.png`);
      for (let y = 0; y < height; y++) if (data[4 * (y * width + x) + 3] > 128) return y;
      return Infinity;
    };
  for (let room = 250; room <= 1100; room += 10) {
    const [ground] = land(LIGHT, [{ foot: 120 }], [], { room, tall: 400, open: true }).flatMap((n) =>
        findAll(n, (one) => one.elementId === "crew-land-0"),
      ),
      [main, left] = ["meadow-light", "meadow-left-light"].map((name) => {
        const box = findAll(
          ground,
          (n) => n !== ground && style(n, "overflow_hidden") && pictures(n).length === 1,
        ).find((n) => nameOf(pictures(n)[0]) === name);
        return { box, image: pictures(box)[0], name };
      });
    for (const x of [64, 74]) {
      const [beside, its] = [main, left].map(({ box, image, name }) => {
        const top = style(image, "top") + topIn(name, x - style(box, "left") - style(image, "left"));
        return style(box, "top") + Math.max(0, top);
      });
      assert.ok(its >= beside - 4, `${beside - its}px over it at ${x} of ${room}`);
    }
  }
});
