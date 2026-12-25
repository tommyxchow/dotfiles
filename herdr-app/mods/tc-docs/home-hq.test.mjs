// HQ's card over the agents on Home, through the whole page.
import { test } from "node:test";
import assert from "node:assert/strict";
import { find, findAll, host, loadMod, style, text, focus_handle } from "../../test/fake-host.mjs";
import { PAGE, homePage, later } from "../../test/home-pages.mjs";

const { NEEDS, WORK } = await loadMod("../shared/home-data.js"),
  { stepsOf } = await loadMod("../shared/steps.js"),
  { CHARACTERS, overhead, reaches } = await loadMod("tc-docs/characters.js"),
  { HOLIDAYS } = await loadMod("tc-docs/holidays.js"),
  { countOf, lineOf } = await loadMod("tc-docs/home-hq.js");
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

test("HQ's card counts how it all stands, has the sessions in line with the one that needs you in front, and isn't there with no HQ", async () => {
  const agents = [
      agent("asks", "blocked"),
      agent("one"),
      agent("two", "waiting"),
      agent("rests", "idle", { steps: null }),
    ],
    page = await home(agents);
  assert.match(text(find(page.draw(), "agent-hq-card")), /^HQ1needs youasks/);
  assert.deepEqual(line(page), ["asks", "one", "two", "rests"]);
  const none = await home(agents, { hq: false });
  assert.equal(find(none.draw(), "agent-hq-card"), null);
  assert.ok(find(none.draw(), "face-asks"), "the others are there all the same");
  const plain = await home([agent("one", "working", { app: null })]);
  assert.ok(find(plain.draw(), "crew-one"), "a program with no icon still has its name there");
  assert.equal(find((await home([])).draw(), "agent-hq-card"), null, "an HQ alone has nobody to stand in line");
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

test("with more sessions than fit, those with nothing new are the first left out, and the last place says how many and opens them all", async () => {
  const agents = [
      ...Array.from({ length: 9 }, (_, i) => agent(`busy-${i}`)),
      ...Array.from({ length: 9 }, (_, i) => agent(`rests-${i}`, "idle", { steps: null })),
    ],
    page = await home(agents),
    shown = line(page);
  assert.ok(shown.length > 2 && shown.every((name) => name.startsWith("busy")), shown.join());
  const more = find(page.draw(), "crew-more");
  assert.match(text(more), new RegExp(`^\\+${18 - shown.length}`));
  more.handlers.on_click({}, page.cx);
  assert.equal(page.docs.here(), "agents");
});

test("ten sessions all stand on the usual page, and where some don't fit the button is never for one alone", async () => {
  for (const [width, many, stand] of [
    [1490, 5, 5],
    [1490, 10, 10],
    [1490, 14, 9],
    [1280, 8, 8],
    [1280, 9, 7],
    [1230, 8, 8], // Seven and a "+1" would fit, so all eight stand a little closer.
  ]) {
    const page = await home(
      Array.from({ length: many }, (_, i) => agent(`busy-${i}`)),
      { width },
    );
    assert.deepEqual(
      [line(page).length, Boolean(find(page.draw(), "crew-more"))],
      [stand, stand < many],
      `${many} at ${width}`,
    );
  }
});

test("where the line beside HQ would hold fewer, it goes under it with all its room", async () => {
  for (const width of [540, 600, 900, 940]) {
    const page = await home(
      Array.from({ length: 7 }, (_, i) => agent(`busy-${i}`)),
      { width },
    );
    assert.equal(line(page).length, 7, `at ${width}`);
  }
});

test("where some don't fit, those with nothing new take the places that are left", async () => {
  const page = await home(
    Array.from({ length: 14 }, (_, i) =>
      i === 3 || i === 12 ? agent(`one-${i}`) : agent(`one-${i}`, "idle", { steps: null }),
    ),
    { width: 1490 },
  );
  assert.deepEqual(line(page), ["one-0", "one-1", "one-2", "one-3", "one-4", "one-5", "one-6", "one-7", "one-12"]);
});

test("one count is under HQ's name: what needs you, or else what works, and never what only waits", async () => {
  const waits = agent("w", "waiting"),
    needs = agent("a", "blocked");
  assert.deepEqual(countOf([needs, agent("b", "blocked"), agent("c"), waits]), ["blocked", 2, "need you"]);
  assert.deepEqual(countOf([needs, agent("c")]), ["blocked", 1, "needs you"]);
  assert.deepEqual(countOf([agent("c"), waits]), ["working", 1, "working"]);
  assert.equal(countOf([waits, agent("i", "idle")]), null);
  for (const width of [1490, 900]) {
    const on = async (agents) =>
      findAll((await home(agents, { width })).draw(), (n) => /^hq-count-/.test(n.elementId ?? ""));
    assert.equal((await on([needs, agent("c"), waits])).length, 1);
    assert.equal((await on([waits])).length, 0, "the name stands alone");
  }
});

test("on any day the highlight in HQ's line clears the tallest hat, a tool and a name by the same room, and the card's edge", async () => {
  for (const on of [null, ...HOLIDAYS]) {
    const { top, tall } = lineOf(on);
    for (const icon of Object.keys(CHARACTERS))
      assert.ok(top - reaches({ app: { icon } }, 30, on) >= 8, `${icon} on ${on?.name}`);
    assert.ok(top - overhead(30, on) >= 8 && overhead(30, on) >= 5, "and what it holds, which reaches 5 over it");
    assert.equal(tall - top - 30 - 16, 6, "a name's own line has 2 more under its descenders");
  }
  const page = (await home([agent("one"), agent("asks", "blocked")])).draw(),
    { top, tall } = lineOf();
  for (const id of ["crew-one-face", "crew-asks-face"])
    assert.deepEqual([style(find(page, id), "h"), style(find(page, id), "pt")], [tall, top]);
  assert.equal(style(find(page, "hq-line"), "h"), tall, "the same at rest, so nothing moves");
});

test("those that need you stand as the cards that ask you have them, and the agents' cards go to the others first", async () => {
  const agents = [
      agent("first", "blocked"),
      agent("second", "blocked"),
      ...["a", "b", "c", "d", "e"].map((name) => agent(name)),
    ],
    { crewOf } = await loadMod("tc-docs/home-cards.js"),
    names = (some) => some.map(({ name }) => name).join(),
    asks = [{ address: "second" }, { address: "first" }],
    crew = crewOf({ agents }, null, asks);
  assert.deepEqual([names(crew.line), names(crew.cards)], ["second,first,a,b,c,d,e", "a,b,c,d,e,first,second"]);
  // Under the pointer each keeps its place, however it stands now.
  const now = [agent("first"), agent("second", "blocked"), agent("a", "blocked"), ...agents.slice(3)],
    held = crewOf({ agents: now }, agents, asks);
  assert.deepEqual([names(held.line), names(held.cards)], [names(crew.line), names(crew.cards)]);

  const faces = (page) =>
    findAll(page.draw(), (n) => /^face-/.test(n.elementId ?? "")).map((n) => n.elementId.slice(5));
  assert.equal(faces(await home(agents))[0], "a");
  assert.equal(faces(await home(agents, { hq: false }))[0], "first", "with no HQ there's no line that has them");
});

test("resting on any in HQ's line has its picture, also one with no card of its own", async () => {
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
