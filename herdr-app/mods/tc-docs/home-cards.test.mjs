// The agent cards, through the whole Home page.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { host, find, findAll, loadMod, text } from "../../test/fake-host.mjs";
import { PAGE, homePage, later } from "../../test/home-pages.mjs";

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
const change = {
  kind: "change",
  key: "k",
  at: 5,
  name: "nav.js",
  path: "src/nav.js",
  lines: [
    ["-", "old"],
    ["+", "new"],
  ],
  added: 12,
  removed: 3,
};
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
async function home(agents, { found = {}, words = {}, open = true, ...state } = {}) {
  const asked = [],
    page = await homePage({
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

test("a card says what its agent is for, what it's doing, what it finished and where it is, and no code", async () => {
  const since = Date.now() - 65 * 60_000;
  const page = await home(
    [
      agent("nav", "working", {
        task: "A calmer menu",
        says: "Moving the menu",
        finished: { title: "The menu has a test", at: new Date().setHours(0, 33) },
        since,
      }),
    ],
    { found: { nav: { seen: change, run: null } } },
  );
  await page.tick();
  assert.equal(
    text(page.at("face-nav")),
    `navWorking${clock(since)}A calmer menuMoving the menuThe menu has a test12:33amBuild2 of 5`,
  );
  assert.equal(text(page.at("look-nav")), "−old+newnav.js+12−3", "that's on the card that opens on it");
});

test("nothing is claimed of what an agent has in front of it before it's known, or with nothing there", async () => {
  const page = await home([agent("new")]);
  assert.equal(page.at("look-new"), null);
  await page.tick();
  assert.equal(page.at("look-new"), null);
});

test("one at it again after its work shipped says that, and doesn't call itself shipped", async () => {
  const steps = stepsOf({ done: ["build", "shipped"] }),
    page = await home([agent("again-on-it", "working", { steps }), agent("rests-now", "shipped", { steps })]);
  assert.equal(text(walker(page, "again-on-it")) + text(page.at("ahead-again-on-it")), "");
  assert.equal(text(page.at("ahead-rests-now")), "Shipped");
});

test("a page closed in the middle of a look doesn't hold up the next one", async () => {
  const never = await home([agent("left")], { exec: () => new Promise(() => {}) });
  await never.tick();
  const page = await home([agent("next")]);
  await page.tick();
  assert.deepEqual(
    page.asked.map((all) => all.map(({ id }) => id)),
    [["next"]],
  );
});

test("one at rest is asked about up to when it stopped, since a later change there is someone else's", async () => {
  const page = await home(
    [agent("stopped", "idle", { since: 5000 }), agent("going"), agent("no-pane", "idle", { since: 5000 })],
    {
      agents: [
        { address: "stopped", since: 7000 },
        { address: "going", since: 6000 },
      ],
    },
  );
  page.show("agents");
  await page.tick();
  assert.deepEqual(
    page.asked[0].map(({ id, until }) => [id, until]),
    [
      ["stopped", 17_000],
      ["going", undefined],
      ["no-pane", 15_000],
    ],
    "by Herdr's own time where it has one",
  );
});

test("an agent waiting on CI shows its jobs, the failed one first, and one back at work shows its newer change", async () => {
  const later = { ...change, at: 5000 },
    answer = { found: { waits: { seen: later, run } } };
  const waits = await home([agent("waits", "waiting", { run: RUN })], answer);
  await waits.tick();
  assert.match(text(waits.at("look-waits")), /^macosfailed in 6mShell testswindows.+ so farCI on main$/);
  const works = await home([agent("works", "working", { run: RUN })], { found: { works: answer.found.waits } });
  await works.tick();
  assert.match(text(works.at("look-works")), /nav\.js/);
});

test("a CI run is asked for every thirty seconds, and never again once every job has ended", async () => {
  let jobs = run.jobs;
  const page = await home([agent("runs", "waiting", { run: RUN })], {
      found: () => ({ runs: { seen: null, run: { ...run, jobs } } }),
    }),
    asks = () => page.asked.filter(([it]) => it.run).length;
  await page.tick();
  await later(21_000, page.tick);
  assert.equal(asks(), 1);
  jobs = jobs.map((job) => ({ ...job, state: "passed", to: 9000 }));
  await later(43_000, page.tick);
  assert.equal(asks(), 2);
  await later(90_000, page.tick);
  assert.deepEqual([asks(), page.asked.length], [2, 4]);
});

test("more pushed to a pull request, or a run started again, is asked for though the last answer had ended", async () => {
  const PULL = "https://github.com/o/r/pull/12",
    its = agent("again", "wrong", { run: PULL }),
    failed = { ...run, url: PULL, jobs: [{ name: "test", state: "failed", from: 1000, to: 61_000 }] };
  let answer = failed;
  const page = await home([its], { found: () => ({ again: { seen: null, run: answer } }) }),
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

test("with GitHub, Git or the finder not answering, the card keeps what it had and is owed another look", async () => {
  let answer = { holds: { seen: change, run } };
  const page = await home([agent("holds", "waiting", { run: RUN }), agent("rests", "shipped")], {
      found: () => answer,
    }),
    who = () =>
      page.asked
        .at(-1)
        .filter(({ skip }) => !skip)
        .map(({ id }) => id);
  await page.tick();
  answer = { holds: {}, rests: { seen: change, run: null } };
  await later(31_000, page.tick);
  assert.deepEqual(who(), ["holds", "rests"], "one at rest too, since its first look failed");
  assert.match(text(page.at("look-holds")), /CI on main/);
  assert.match(text(page.at("look-rests")), /nav\.js/);
  await later(52_000, page.tick);
  assert.deepEqual(who(), ["holds"]);
  assert.equal(page.asked.at(-1)[0].run, null, "and GitHub no sooner than its thirty seconds");
});

test("one whose look keeps failing is asked for ever more rarely", async () => {
  const page = await home([agent("stuck", "shipped")], { found: { stuck: {} } }),
    at = [];
  for (let s = 0; s <= 900; s += 10) {
    const before = page.asked.length;
    await later(s * 1000, page.tick);
    if (page.asked.length > before) at.push(s);
  }
  assert.deepEqual(at, [0, 20, 60, 140, 300, 600, 900]);
});

test("an agent at rest is looked at again once another joins or leaves, or moves folder, since its checkout may be shared now", async () => {
  const its = agent("alone", "idle"),
    other = agent("joins", "idle", { folder: "/code/alone/deep" }),
    shares = (all) => all.filter(({ folder }) => folder.startsWith("/code/alone")).length > 1;
  const page = await home([its], {
    found: (all) => Object.fromEntries(all.map(({ id }) => [id, { seen: shares(all) ? null : change, run: null }])),
  });
  const turn = (...agents) => {
    host.state.shared = { ...host.state.shared, [WORK]: { at: Date.now(), loose: [], agents } };
  };
  page.show("agents");
  await page.tick();
  assert.match(text(page.at("look-alone")), /nav\.js/);
  turn(its, other);
  await later(3000, page.tick);
  assert.doesNotMatch(text(page.at("look-alone")), /nav\.js/, "nobody can say whose change it is");
  turn(other, its);
  await later(60_000, page.tick);
  assert.equal(page.asked.length, 2, "the same agents in another order are no news");
  turn(its, { ...other, folder: "/code/joins" });
  await later(63_000, page.tick);
  assert.match(text(page.at("look-alone")), /nav\.js/, "it moved away");
  turn(its, other);
  await later(66_000, page.tick);
  turn(its);
  await later(69_000, page.tick);
  assert.match(text(page.at("look-alone")), /nav\.js/, "it left");
});

test("what another agent changed in a shared checkout isn't put down to one at rest once the other has left", async () => {
  const mine = agent("mine", "idle"),
    late = agent("late", "idle"),
    guest = agent("guest", "working", { folder: "/code/mine" });
  const theirs = { ...change, key: "g", at: 9, name: "guest.js", path: "src/guest.js" };
  let answer = { mine: { seen: change }, late: { seen: null } };
  const page = await home([mine, late], { found: () => answer }),
    turn = (...agents) => {
      host.state.shared = { ...host.state.shared, [WORK]: { at: Date.now(), loose: [], agents } };
    };
  page.show("agents");
  await page.tick();
  turn(mine, late, guest);
  answer = { mine: { seen: null }, late: { seen: null }, guest: { seen: null } };
  await later(3000, page.tick);
  assert.doesNotMatch(text(page.at("look-mine")), /\.js/);
  turn(mine, late);
  answer = { mine: { seen: theirs }, late: { seen: theirs } };
  await later(6000, page.tick);
  assert.match(text(page.at("look-mine")), /nav\.js/, "its own is back");
  assert.doesNotMatch(text(page.at("look-late")), /\.js/, "and one that had none has none");
  turn({ ...mine, state: "working", since: 2 }, late);
  await later(9000, page.tick);
  assert.match(text(page.at("look-mine")), /guest\.js/, "back at work, the newest is its own again");
});

test("a card opens its agent", async () => {
  const page = await home([agent("nav")]);
  page.click("agent-nav-card");
  assert.deepEqual(host.ran.at(-1).slice(0, 2), ["pane.focus", { pane: "pane-nav" }]);
});

test("every color on the cards is one Herdr can read, in the real themes", async () => {
  const wrong = new Set(),
    found = {
      a: { seen: change, run: null },
      b: {
        seen: null,
        run: {
          ...run,
          jobs: ["passed", "failed", "running", "waiting", "stopped", "skipped"].map((state) => ({
            name: state,
            state,
            from: 0,
            to: 1,
          })),
        },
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
  const page = await home([agent("slow")], {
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
