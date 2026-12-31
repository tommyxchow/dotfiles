// The agent cards, through the whole Agents page.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { host, find, findAll, kids, loadMod, style, text } from "../../test/fake-host.mjs";
import { PAGE, homePage, later } from "../../test/home-pages.mjs";
import { ringsIn } from "../../test/rings.mjs";

const { NEEDS, WORK } = await loadMod("../shared/home-data.js");
const { stepsOf } = await loadMod("../shared/steps.js");
const { clock } = await loadMod("../shared/format.js");
const agent = (name, state = "working", more = {}) => ({
  address: name,
  name,
  app: { icon: "icons/claude.svg", tint: false },
  state,
  since: 1,
  says: null,
  task: null,
  steps: stepsOf({ now: "build", done: ["plan"] }),
  wrong: state === "wrong",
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
const RUN = "https://github.com/o/r/actions/runs/7",
  run = {
    url: RUN,
    name: "CI on main",
    jobs: [
      { name: "windows", state: "running", from: 1000, to: null },
      { name: "macos", state: "failed", from: 1000, to: 361_000, step: "Shell tests" },
    ],
  };

// What looks.js knows of an agent outlives a page, so each test that looks at one names its own.
// A page with these agents. `found` is what look.mjs answers, and `words` what each terminal says.
async function home(agents, { found = {}, words = {}, open = true, shared, ...state } = {}) {
  const asked = [],
    page = await homePage({
      page: "agents",
      panes: [PAGE],
      agents: agents.map(({ address }) => ({ address, pane: `pane-${address}` })),
      terminals: agents.map(({ address }) => ({ address, state: "live", labels: {}, turn: 1 })),
      shared: {
        [NEEDS]: {
          at: Date.now() + 1000,
          open: 0,
          older: 0,
          quiet: { kind: "clear", says: "Nothing needs you" },
          items: [],
        },
        [WORK]: { at: Date.now() + 1000, agents, loose: [] },
        ...shared,
      },
      exec: async (_node, args) => {
        if (!args[0].endsWith("/look.mjs")) return { code: 1, stdout: "", stderr: "no" };
        const all = JSON.parse(args[1]);
        asked.push(all);
        return { code: 0, stdout: JSON.stringify(typeof found === "function" ? found(all) : found), stderr: "" };
      },
      hc: async ([, address]) => ({ code: 0, stdout: words[address] ?? "", stderr: "" }),
      ...state,
    });
  // A look that was answered is over once its picture is read or can't be, which takes the disk as long as it takes. The next
  // look, in any test after this one too, waits for it.
  const { looks, cards } = page.it,
    look = looks.look;
  let under = null;
  looks.look = (...args) => (under = look.apply(looks, args));
  // What an agent has in front of it is on the card that opens on its own, and only one that's open is looked at. Here all of them count as open.
  if (open) cards.live = () => true;
  const opened = (name) => {
    cards.on = `home-${name}`;
    cards.warm = true;
    cards.had.clear();
    return find(page.draw(), `home-${name}-inside`);
  };
  const at = (id) => (id.startsWith("look-") ? find(opened(id.slice(5)), id) : page.at(id));
  return {
    ...page,
    asked,
    opened,
    at,
    tick: async () => {
      const before = asked.length;
      page.draw();
      page.tick();
      await page.settle();
      if (asked.length > before) await under;
    },
  };
}
// The agent's icon on its steps, whose id has the card's width in it.
const walker = (page, id) => findAll(page.draw(), (n) => new RegExp(`^walker-\\d+-${id}$`).test(n.elementId ?? ""))[0];
const cards = (page) => findAll(page.draw(), (n) => /^face-/.test(n.elementId ?? "")).map((n) => n.elementId.slice(5));

test("a card says what its agent is for, what it's doing, what it finished and where it is", async () => {
  const since = Date.now() - 65 * 60_000;
  const page = await home([
    agent("nav", "working", {
      task: "A calmer menu",
      says: "Moving the menu",
      finished: { title: "The menu has a test", at: new Date().setHours(0, 33) },
      since,
    }),
  ]);
  await page.tick();
  assert.equal(
    text(page.at("face-nav")),
    `nav${clock(since)}A calmer menuMoving the menuThe menu has a test12:33amBuild`,
  );
});

test("the name of one that waits on you is red on its card, over what it's for or as the title, and no other is", async () => {
  const theme = new Proxy(
    {},
    { get: (_all, key) => (key === "look" ? undefined : key === "needs_count" ? "#ff0011" : "#808080") },
  );
  const agents = () => [
    agent("menu", "blocked", { task: "Stop the flicker" }),
    agent("asks", "blocked"),
    agent("open", "working", { needs: true }),
    agent("calm", "working", { task: "Tidy up" }),
  ];
  const reds = async (more) => {
    const all = agents(),
      page = await home(all, { theme, height: 2000, ...more }),
      isRed = (n) => n.calls?.some(([how, [color]]) => how === "text_color" && color === "#ff0011");
    return all.map(({ name }) =>
      findAll(page.at(`face-${name}`), isRed)
        .map(text)
        .join(),
    );
  };
  assert.deepEqual(await reds(), ["menu", "asks", "open", ""]);
  // With the character first, that one's name stays as it is, also as the title.
  const turned = { "tc.names.first": true, "tc.side.animals": { menu: "wolf", asks: "wolf" } },
    names = await reds({ shared: turned });
  assert.deepEqual(names, ["menu", "asks", "open", ""]);
  // The same names on the Agents page, however you have it drawn.
  for (const shown of ["steps", "table"]) {
    const page = await home(agents(), { theme, height: 2000, page: "agents" });
    page.click(`agents-view-${shown}`);
    const said = agents().map(({ name, address }) => [
      name,
      style(page.at(`name-${address}`), "text_color") === "#ff0011",
    ]);
    assert.deepEqual(
      said,
      [
        ["menu", true],
        ["asks", true],
        ["open", true],
        ["calm", false],
      ],
      shown,
    );
  }
});

test("the card that opens has the whole sentences of what the agent said last, and nothing asks GitHub for one with no run", async () => {
  const page = await home([agent("talks")], {
    words: {
      talks: `● The menu keeps its place now. ${"It took a while to find out why it moved, ".repeat(9)}so it's slow.`,
    },
  });
  page.it.cards.opens("home-talks");
  page.opened("talks");
  await page.settle();
  assert.match(text(page.opened("talks")), /Last saidThe menu keeps its place now\.(?! It)/);
  await page.tick();
  assert.deepEqual([page.asked.length, page.at("look-talks")], [0, null]);
});

test("the latest report on a finished worker agrees with the face on Agents", async (t) => {
  const { tell } = await loadMod("../shared/tell.js"),
    worker = agent("reads", "idle", { group: "done", steps: null }),
    page = await home([worker]);
  t.after(() => globalThis.tcTold.by.delete(WORK));
  tell(WORK, { at: Date.now() + 1000, agents: [worker], loose: [] }, { quiet: true });
  assert.match(text(page.at("group-done")), /Finished/);
  assert.doesNotMatch(text(page.at("face-reads")), /Working|Waiting|Nothing new/);
  assert.match(text(page.opened("reads")), /Finished/);
});

test("a card that's open says what's true now, of which the page is told without being drawn", async () => {
  const { tell } = await loadMod("../shared/tell.js"),
    was = agent("reads", "working", { did: ["The old one"] }),
    page = await home([was], { page: "home" }),
    says = (did) => tell(WORK, { at: Date.now() + 1000, agents: [{ ...was, did }], loose: [] }, { quiet: true }),
    part = () => page.it.views.views.get("agents").entity,
    asked = [],
    tick = () => {
      asked.length = 0;
      page.it.followCard({ notify: (view) => asked.push(view === part() ? "the agents" : "all") });
      return asked.join();
    };
  try {
    page.draw();
    says([]);
    assert.equal(tick(), "", "with none open it can wait");
    Object.assign(page.it.cards, { on: "crew-reads", warm: true });
    page.draw();
    says([{ id: "x", title: "The new one", at: Date.now(), kind: "shipped" }]);
    assert.equal(tick(), "the agents");
    assert.match(text(find(part(), "crew-reads-inside")), /The new one/, "drawn by itself, without the page");
    assert.equal(tick(), "");
  } finally {
    globalThis.tcTold.by.delete(WORK);
  }
});

test("what an agent at work says next is under its name on Home without the page being drawn", async () => {
  const { tell } = await loadMod("../shared/tell.js"),
    [menu, asks] = [agent("menu", "working", { says: "Reading" }), agent("asks", "blocked", { says: "Which one?" })],
    page = await home([menu, asks], { page: "home" }),
    told = (...agents) => tell(WORK, { at: Date.now() + 1000, agents, loose: [] }, { quiet: true }),
    part = () => page.it.views.views.get("agents").entity,
    asked = [],
    tick = () => {
      asked.length = 0;
      page.it.followCard({ notify: (view) => asked.push(view === part() ? "the agents" : "all") });
      return asked.join();
    };
  try {
    told(menu, asks);
    page.draw();
    assert.match(text(part()), /Reading/);
    told({ ...menu, says: "Building it" }, asks);
    assert.equal(tick(), "the agents");
    const now = text(part());
    assert.match(now, /Building it/);
    assert.doesNotMatch(now, /Reading/);
    assert.match(now, /Which one\?/);
    assert.equal(tick(), "", "and only once");
    told({ ...menu, says: "Building it", context: { percent: 40 } }, asks);
    assert.equal(tick(), "", "nor for what only an opened card has");
    told({ ...menu, says: "While Agents is open" }, asks);
    page.it.followCard({ notify: () => assert.fail("its line isn't on screen") }, "agents");
    page.it.had.set("agents", { any: false });
    told({ ...menu, says: "In a project that isn't shown" }, asks);
    assert.equal(tick(), "", "nor with nobody there");
  } finally {
    globalThis.tcTold.by.delete(WORK);
  }
});

test("an agent that says something new stays one and the same in every list of them", async () => {
  const { sayingNow } = await loadMod("../shared/home-data.js"),
    [menu, asks] = [agent("menu", "working", { says: "Reading" }), agent("asks", "blocked", { says: "Which one?" })],
    saying = sayingNow({
      agents: [
        { ...menu, says: "Building" },
        { ...asks, says: "Another" },
      ],
    }),
    [all, line] = [[menu, asks].map(saying), [asks, menu].map(saying)];
  assert.equal(all[0].says, "Building");
  assert.equal(all[0], line[1], "or its pictures would be looked up twice");
  assert.equal(all[1], asks, "one that waits for you comes with the page");
});

test("a card opened after a turn has that turn's last words, which the page wasn't drawn for", async () => {
  const { tell } = await loadMod("../shared/tell.js"),
    was = agent("ended", "done", { said: "Of the turn before." }),
    page = await home([was]),
    { cards } = page.it;
  try {
    page.draw();
    tell(WORK, { at: Date.now() + 1000, agents: [{ ...was, said: "Of this turn." }], loose: [] }, { quiet: true });
    cards.on = "home-ended";
    cards.warm = true;
    assert.match(text(find(page.it.views.views.get("cards").entity, "home-ended-inside")), /Of this turn\./);
  } finally {
    globalThis.tcTold.by.delete(WORK);
  }
});

test("Shipped is said once on the face, keeping real titles and a new step after shipping", async () => {
  const steps = stepsOf({ done: ["build", "shipped"] }),
    page = await home([
      agent("again-on-it", "working", { steps }),
      agent("blue", "shipped", { steps, name: "Blue", since: null }),
      agent("label", "shipped", { steps, task: "Shipped" }),
      agent("resumed", "shipped", { steps: stepsOf({ now: "build", done: ["shipped"] }) }),
      agent("active", "working", { steps: stepsOf({ now: "build", done: ["shipped"] }) }),
    ]);
  assert.equal(text(walker(page, "again-on-it")) + text(page.at("ahead-again-on-it")), "");
  for (const grouped of [false, true]) {
    if (grouped) page.click("agents-by-project");
    for (const width of [1490, 390]) {
      page.docs.width = width;
      const face = page.at("face-blue");
      assert.equal(text(face).match(/Shipped/g)?.length, 1, text(face));
      assert.ok(find(face, "step-blue-shipped"));
      assert.equal(text(page.at("title-label")), "Shipped");
      assert.equal(text(page.at("step-resumed")), "Build");
      assert.equal(text(page.at("step-active")), "Build");
    }
  }
  assert.match(text(page.opened("blue")), /PlanBuildReviewUATShipped/);
});

test("one agent has one ring at most on Home and in each view of Agents, whatever it's at", async () => {
  const steps = stepsOf({ now: "review", done: ["plan", "build"] }),
    states = ["working", "waiting", "blocked", "wrong", "done", "idle"];
  for (const state of states)
    for (const known of [steps, null]) {
      const one = [agent("nav", state, { steps: known, wrong: state === "wrong" })],
        rings = { home: ringsIn((await home(one)).at("face-nav")) };
      for (const shown of ["cards", "steps", "table"]) {
        const page = await home(one, { height: 2000, page: "agents" });
        page.click(`agents-view-${shown}`);
        rings[shown] = ringsIn(findAll(page.draw(), (n) => /^(face|work)-nav$/.test(n.elementId ?? ""))[0]);
      }
      for (const [view, count] of Object.entries(rings)) {
        assert.ok(count <= 1, `${count} rings for ${state} in ${view}`);
        if (state === "working") assert.equal(count, 1, `${state} in ${view}, ${known ? "with" : "no"} steps`);
      }
    }
});

test("a page closed in the middle of a look doesn't hold up the next one", async () => {
  const never = await home([agent("left", "waiting", { run: RUN })], { exec: () => new Promise(() => {}) });
  await never.tick();
  const page = await home([agent("next", "waiting", { run: RUN })]);
  await page.tick();
  assert.deepEqual(
    page.asked.map((all) => all.map(({ id }) => id)),
    [["next"]],
  );
});

test("an agent waiting on CI shows its jobs, the failed one first, and one back at work shows none once they've ended", async () => {
  const waits = await home([agent("waits", "waiting", { run: RUN })], { found: { waits: run } });
  await waits.tick();
  assert.match(text(waits.at("look-waits")), /^macosfailed in 6mShell testswindows.+ so farCI on main$/);
  const over = { ...run, jobs: run.jobs.map((job) => ({ ...job, state: "passed", to: 9000 })) },
    works = await home([agent("works", "working", { run: RUN })], { found: { works: over } });
  await works.tick();
  assert.equal(works.at("look-works"), null);
});

test("a CI run is asked for every thirty seconds, and never again once every job has ended", async () => {
  let jobs = run.jobs;
  const page = await home([agent("runs", "waiting", { run: RUN })], {
      found: () => ({ runs: { ...run, jobs } }),
    }),
    asks = () => page.asked.filter(([it]) => it.run).length;
  await page.tick();
  await later(21_000, page.tick);
  assert.equal(asks(), 1);
  jobs = jobs.map((job) => ({ ...job, state: "passed", to: 9000 }));
  await later(43_000, page.tick);
  assert.equal(asks(), 2);
  await later(90_000, page.tick);
  assert.equal(asks(), 2);
});

test("more pushed to a pull request, or a run started again, is asked for though the last answer had ended", async () => {
  const PULL = "https://github.com/o/r/pull/12",
    its = agent("again", "wrong", { run: PULL }),
    failed = { ...run, url: PULL, jobs: [{ name: "test", state: "failed", from: 1000, to: 61_000 }] };
  let answer = failed;
  const page = await home([its], { found: () => ({ again: answer }) }),
    asks = () => page.asked.filter(([it]) => it.run).length;
  const turn = (more) => {
    host.state.shared = { ...host.state.shared, [WORK]: { at: Date.now(), loose: [], agents: [{ ...its, ...more }] } };
  };
  await page.tick();
  await later(40_000, page.tick);
  assert.equal(asks(), 1);
  answer = { ...failed, jobs: [{ name: "test", state: "running", from: 90_000, to: null }] };
  turn({ state: "waiting", since: 2, going: true });
  await later(100_000, page.tick);
  assert.equal(asks(), 2);
  assert.match(text(page.at("look-again")), /so far/);
});

test("one whose look keeps failing is asked for ever more rarely", async () => {
  const page = await home([agent("stuck", "waiting", { run: RUN })]),
    at = [];
  for (let s = 0; s <= 900; s += 10) {
    const before = page.asked.length;
    await later(s * 1000, page.tick);
    if (page.asked.length > before) at.push(s);
  }
  assert.deepEqual(at, [0, 30, 90, 210, 450, 750]);
});

test("a card opens its agent", async () => {
  const page = await home([agent("nav")]);
  page.click("agent-nav-card");
  assert.deepEqual(host.ran.at(-1).slice(0, 2), ["pane.focus", { pane: "pane-nav" }]);
});

test("every color on the cards is one Herdr can read, in the real themes", async () => {
  const wrong = new Set(),
    found = {
      b: {
        ...run,
        jobs: ["passed", "failed", "running", "waiting", "stopped", "skipped"].map((state) => ({
          name: state,
          state,
          from: 0,
          to: 1,
        })),
      },
    };
  for (const name of ["tidy-dark", "tidy-light"]) {
    const { ansi, colors } = JSON.parse(readFileSync(new URL(`../../themes/${name}.json`, import.meta.url), "utf8")),
      theme = new Proxy(
        { ...Object.fromEntries(ansi.map((color, i) => [`ansi${i}`, color])), ...colors },
        { get: (all, key) => (key === "look" ? undefined : (all[key] ?? "#808080")) },
      );
    const page = await home(
      [agent("a"), agent("b", "waiting", { run: RUN }), agent("c", "shipped"), agent("d", "working", { steps: null })],
      { found, theme, height: 2000 },
    );
    await page.tick();
    findAll(page.draw(), (n) => {
      for (const [method, args] of n.calls ?? [])
        for (const arg of args)
          if (typeof arg === "string" && arg.startsWith("#") && !/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(arg))
            wrong.add(`${method} ${arg}`);
      return false;
    });
  }
  assert.deepEqual([...wrong], []);
});

test("an agent's pictures are looked for beside its plan and in the folder with its name", async () => {
  const { foldersOf } = await loadMod("tc-docs/home-looks.js");
  assert.deepEqual(foldersOf({ name: "nav", plan: "C:\\Users\\me\\docs\\menu\\plan.md" }, "C:\\Users\\me"), [
    "C:/Users/me/docs/menu",
    "C:/Users/me/docs/nav",
  ]);
  assert.deepEqual(foldersOf({ name: "nav", plan: "/home/me/code/plan.md" }, "/home/me"), ["/home/me/docs/nav"]);
  assert.deepEqual(foldersOf({ name: "fix the menu/now", plan: null }, "/home/me"), []);
});

// Last, since the looks it leaves hanging would hold up the ones after it.
test("while one look is under way no other starts, and one that never came back holds up nothing for good", async () => {
  const page = await home([agent("slow", "waiting", { run: RUN })], {
    exec: (_node, args) => {
      if (args[0].endsWith("/look.mjs")) asks++;
      return new Promise(() => {});
    },
  });
  let asks = 0;
  await page.tick();
  await later(21_000, page.tick);
  assert.equal(asks, 1);
  await later(31_000, page.tick);
  assert.equal(asks, 2);
});

test("a card is as tall as what it says and as the one beside it, and the agent does what its animal does at work, but not asleep", async () => {
  const page = await home(
      [
        agent("short", "working", { says: "Moving the menu", animal: "wolf" }),
        agent("beside", "working", {
          task: "A calmer menu that keeps its place while you sign in, on every page and at every size",
          says: "Go on",
        }),
        agent("naps", "idle", { animal: "cat", steps: stepsOf({ now: "review", done: ["build"] }) }),
        agent("other"),
        agent("bare", "blocked", { steps: null, says: "Which one?", animal: "bear" }),
      ],
      { width: 1000 }, // Two of them to a row.
    ),
    tall = (name) => find(page.draw(), `face-${name}`).calls.find(([call]) => call === "h")[1][0],
    does = (name) =>
      /animal-(\S+)\.svg/.exec(findAll(walker(page, name), (n) => /animal-/.test(n.arg ?? ""))[0].arg)[1];
  assert.equal(tall("short"), tall("beside"));
  assert.ok(tall("bare") < tall("short"), "no empty band");
  assert.deepEqual(["short", "bare", "naps"].map(does), ["wolf-howls", "bear-calls", "cat-naps"]);
});

test("a hat stays clear of the last line of what its card says", async (t) => {
  const { LINE } = await loadMod("../shared/agent-card.js"),
    { AGENT_Y, walkerOf } = await loadMod("tc-docs/home-style.js"),
    { reaches } = await loadMod("../shared/figure.js");
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2026, 11, 26, 12).getTime() });
  for (const animal of ["dolphin", "wolf", "bear", "cat"]) {
    const it = agent("bare", "blocked", { steps: null, says: "Which one?", animal }),
      page = await home([it], { width: 1000 }),
      tall = find(page.draw(), "face-bare").calls.find(([call]) => call === "h")[1][0],
      { size, under } = walkerOf(it),
      words = AGENT_Y + LINE + 6 + LINE, // Its title and one line.
      hat = tall - AGENT_Y + under - size - reaches(it, size);
    assert.ok(hat - (words - 3) >= 6, `${animal}: ${hat - (words - 3)}px`);
  }
});

test("a row's cards end where the page does and never past it, or the last one goes to a line of its own", async () => {
  const { AGENT_GAP, alone, layoutOf } = await loadMod("tc-docs/home-style.js"),
    page = await home(["a", "b", "c", "d"].map((name) => agent(name)));
  // Zoomed, a page is part of a px wider.
  for (const width of [900, 900 / 1.1, 1000 / 0.9, 1200 / 1.25, 1301]) {
    page.docs.width = width;
    const { main } = alone(layoutOf(width, page.docs.height)),
      row = findAll(page.draw(), (n) => style(n, "flex_wrap") && find(n, "face-a")).at(-1),
      wides = kids(row).map(
        (card) => findAll(card, (n) => typeof style(n, "w") === "number").map((n) => style(n, "w"))[0],
      );
    let across = 1;
    while (across < 4 && (across + 1) * Math.min(...wides) + across * AGENT_GAP <= main) across++;
    const all = wides.slice(0, across).reduce((sum, wide) => sum + wide, (across - 1) * AGENT_GAP);
    assert.ok(all <= main && all > main - 1, `${width}: ${all} of ${main}`);
  }
});
