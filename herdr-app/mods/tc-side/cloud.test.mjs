// The sessions that run in the cloud, as the sidebar lists them. What's known of them is bin/cloud-sessions.mjs's, with tests of its own.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sessionsNow } from "../../../bin/cloud-sessions.mjs";
import { dear, turning } from "../../test/turning.mjs";
import { host, loadMod, find, findAll, kids, text, focus_handle, nested, style, theme } from "../../test/fake-host.mjs";

const { stateColor } = await loadMod("../shared/work-states.js");
const { namesInCloud } = await loadMod("tc-side/cloud.js"),
  { standsNow, underSays } = await loadMod("../shared/cloud-row.js");
const MIN = 60_000;
const session = (name, minutes, more = {}) => ({
  id: `session_${name}`,
  name,
  title: name,
  goal: "The list keeps its place",
  branch: null,
  started: Date.now() - minutes * MIN - 1000,
  repo: { host: "github.com", owner: "me", repo: "shop" },
  url: `https://claude.ai/code/session_${name}`,
  state: "running",
  since: Date.now() - minutes * MIN,
  seen: Date.now() - 5 * MIN,
  push: null,
  pr: null,
  ...more,
});
const CLAUDE = { name: "Claude Code", icon: "icons/claude.svg", agent: true };
const push = { at: Date.now() - 12 * MIN - 1000, title: "fix(list): keep the place", url: "https://x/c" };

async function sidebar({
  part = "agents",
  kept = [],
  says = () => kept,
  width = 362,
  storage = {},
  agents = [],
  checked = Date.now,
} = {}) {
  const opened = [],
    asks = [],
    after = [];
  host.reset({
    props: { part },
    sidebarWidth: width,
    spaces: [{ id: "s1", name: "app", tabs: [{ id: "t1", name: "1" }] }],
    terminals: agents.map(({ address, status, title }) => ({
      address,
      state: "live",
      status,
      title,
      program: CLAUDE,
      labels: {},
    })),
    agents,
    localStorage: { cloud: JSON.stringify(kept), ...storage },
    exec: async (_node, args) => {
      if (!args[0].endsWith("/cloud.mjs")) return new Promise(() => {});
      asks.push(args);
      const said = says();
      return said?.code
        ? said
        : { code: 0, stdout: JSON.stringify({ at: 1, checked: checked(), sessions: said }), stderr: "" };
    },
  });
  const cx = {
    new: (View, props) => nested(View, props, cx),
    focus_handle,
    timer: { every() {}, after: (_ms, fn) => after.push(fn) },
    notify() {},
    stop_propagation() {},
    open_url: (url) => opened.push(url),
    sleep: () => new Promise(() => {}),
    spawn: (fn) => void fn(cx),
  };
  const { default: SheetSide } = await loadMod("tc-side/main.js"),
    side = new SheetSide();
  side.init(null, cx);
  const settle = async () => {
      for (let i = 0; i < 6; i++) await new Promise((resolve) => setImmediate(resolve));
    },
    row = (id) => find(side.render(cx), id);
  await settle();
  const its = { ...cx, redraws: 0, notify: () => its.redraws++, spawn: (fn) => void fn(its) };
  return {
    side,
    cx,
    its,
    row,
    opened,
    asks,
    whole: () => text(side.render(cx)),
    // Everything that waits on a timer, one turn of it.
    waits: () => {
      for (const fn of after.splice(0)) fn(cx);
    },
    card: (id) => {
      side.render(cx);
      for (const fn of after.splice(0)) fn(cx);
      row(`row-work-${id}`).handlers.on_hover(true, cx);
      for (const fn of after.splice(0)) fn(cx);
      return text(row(`work-${id}-inside`));
    },
    names: () =>
      findAll(side.render(cx), (n) => /^work-row-cloud-/.test(n.elementId ?? "")).map((n) =>
        n.elementId.slice("work-row-cloud-session_".length),
      ),
    tick: async (now) => {
      side.sections.cloud.tick(its, now);
      await settle();
    },
  };
}

test("without a local agent only the cloud row whose age changed wakes up", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: push.at + 12 * MIN + 1000 });
  const { side, cx, whole, waits } = await sidebar({
    kept: [session("lists", 42, { push }), session("types", 7)],
  });
  whole();
  waits();
  whole();
  const row = side.views.views.get("work-cloud-session_lists").entity,
    told = [];
  assert.match(text(row), /12m ago/);
  cx.notify = (entity) => told.push(entity);
  t.mock.timers.tick(30_000);
  side.sections.refreshTimes(cx, Date.now());
  assert.equal(told.length, 0);
  t.mock.timers.tick(30_000);
  side.sections.refreshTimes(cx, Date.now());
  assert.equal(told.length, 1);
  assert.equal(told[0], row);
  assert.match(text(row), /13m ago/);
});

test("a row says what it is and what it pushed last or is for, and a press opens it in the browser", async () => {
  const { row, opened, card, cx } = await sidebar({
    kept: [session("lists", 42, { push, branch: "me/list-order" }), session("types", 7)],
  });
  assert.equal(text(row("section-cloud")), "Cloud2");
  const heading = row("section-cloud");
  assert.deepEqual(findAll(heading, (n) => style(n, "font_semibold")).map(text), ["Cloud"]);
  assert.equal(style(heading, "font_normal"), true, "the count stays regular");
  assert.equal(text(row("work-cloud-session_lists")), "ListsPushed 12m ago: Keep the place");
  assert.equal(text(row("work-cloud-session_types")), "TypesThe list keeps its place", "nothing pushed yet");
  const said = card("cloud-session_lists");
  for (const words of [
    "The list keeps its place",
    "in shop",
    "Pushed 12 minutes ago: Keep the place",
    "Working when last seen at ",
    ", 42 minutes ago",
    "me/list-order",
    "This is all Claude shares from the cloud.",
  ])
    assert.ok(said.includes(words), `${words}: ${said}`);
  row("work-cloud-session_lists").handlers.on_click({}, cx);
  assert.deepEqual(opened, ["https://claude.ai/code/session_lists"]);
  assert.match(text(row("work-cloud-session_lists")), /Opening…/);
});

test("the card says a title once when the pull request has the commit's, and that one wasn't started from here", async () => {
  const pr = { number: 7, title: push.title, url: "https://x/p", draft: true },
    alone = session("web", 0, { id: null, ref: "a1", goal: null, started: null, repo: null });
  const { card, row } = await sidebar({ kept: [session("lists", 42, { push, pr }), alone] });
  assert.match(card("cloud-session_lists"), /Pushed 12 minutes ago#7 Keep the place/);
  assert.equal(text(row("work-cloud-a1")), "Web");
  assert.match(card("cloud-a1"), /Not started from here/);
});

test("another system's never has its heading's icon again, nor Claude's, also before it's an animal", async () => {
  const mine = session("lists", 42),
    theirs = session("box", 12, { other: true, started: null, repo: null, state: "needs" }),
    { card, row } = await sidebar({ kept: [mine, theirs] }),
    mark = (id) => findAll(row(id), (n) => n.kind === "svg")[0].arg;
  assert.equal(mark("work-cloud-session_lists"), "mods/tc-docs/claude-14.svg");
  assert.equal(mark("work-cloud-session_box"), "mods/tc-docs/bot.svg");
  assert.match(card("cloud-session_box"), /This is all the cloud's list says of it\./);
  assert.doesNotMatch(card("cloud-session_box"), /Claude|Not started from here/);
});

test("each is an animal of its own among the agents, which it keeps through a restart, and no agent is ever the same one", async () => {
  const { THINGS, WHICH_ANIMAL, coatOf } = await loadMod("../shared/agent-animals.js"),
    agents = Array.from({ length: 6 }, (_, i) => ({
      address: `t${i}`,
      status: "working",
      title: `job-${i}`,
      program: CLAUDE,
      tab: "t1",
      space: "s1",
    })),
    kept = [
      ...["lists", "types", "web", "rows", "tabs"].map((name) => session(name, 5)),
      session("box", 5, { other: true }),
    ],
    mark = (row, id) =>
      findAll(row(`work-cloud-session_${id}`), (n) => /animal-([a-z]+)-/.test(String(n.arg))).map(
        (n) => String(n.arg).match(/animal-([a-z]+)-/)[1],
      ),
    animals = () => host.state.shared[WHICH_ANIMAL];
  const first = await sidebar({ kept, agents });
  first.side.agents.nameAll(first.cx);
  const was = { ...animals() },
    here = kept.map(({ id }) => `cloud-${id}`);
  assert.equal(
    new Set(Object.values(was)).size,
    12,
    "six agents here and six there, one of another system's too, and no two alike",
  );
  assert.deepEqual(
    here.map((id) => mark(first.row, id.slice("cloud-session_".length))[0]),
    here.map((id) => coatOf(was[id], id)),
  );
  assert.ok(Object.values(was).every((thing) => THINGS.includes(thing)));
  const storage = { "cloud.animals": localStorage.getItem("cloud.animals") };
  // Herdr starts again with nothing written down, and an agent that began before them all.
  const next = await sidebar({ kept, storage, agents: [{ ...agents[0], address: "new", title: "lists" }] });
  next.side.agents.nameAll(next.cx);
  for (const id of here) assert.equal(animals()[id], was[id], id);
  assert.ok(!here.some((id) => animals()[id] === animals().new), "the new one is another");
  assert.ok(
    next.side.agents.pets().every(({ address }) => !address.startsWith("cloud-")),
    "only who works here walks the hills",
  );
});

test("each has its animal in its card as in its row, and does its move when you rest on it, another system's too", async () => {
  // One at work goes on with its own in the list, and needs nobody to rest on it.
  const kept = [session("lists", 5, { other: true, state: "idle", since: Date.now() - MIN })],
    { side, cx, row, card, waits } = await sidebar({ kept });
  side.agents.nameAll(cx);
  const { cards } = side.sections,
    drawn = (id) => findAll(row(id), (n) => /animal-/.test(String(n.arg))).map((n) => String(n.arg)),
    moves = (id) => drawn(id).filter((path) => !still.includes(path));
  const still = drawn("work-cloud-session_lists");
  assert.equal(still.length, 1);
  card("cloud-session_lists");
  assert.deepEqual(drawn("work-cloud-session_lists-inside"), still, "its card has the same one");
  for (let i = 0; i < 9 && !cards.plays.on.size; i++) waits();
  assert.ok(cards.plays.on.has("work-cloud-session_lists"), "and it plays");
  for (let i = 0; i < 9 && !moves("work-cloud-session_lists").length; i++) waits();
  assert.ok(moves("work-cloud-session_lists").length, "on its row as well");
});

test("only one that's idle sleeps: nobody knows how one stands that was last seen a while ago", async () => {
  const ago = { since: Date.now() - 120 * MIN, seen: Date.now() - 40 * MIN },
    kept = [session("lists", 120, ago), session("web", 120, { ...ago, state: "idle" })],
    { side, cx, row, card } = await sidebar({ kept }),
    sleeps = (name) => {
      card(`cloud-session_${name}`);
      return findAll(row(`work-cloud-session_${name}-inside`), (n) => /animal-\w+-naps/.test(String(n.arg))).length > 0;
    };
  side.agents.nameAll(cx);
  assert.ok(!sleeps("lists"));
  const idle = await sidebar({ kept });
  idle.side.agents.nameAll(idle.cx);
  idle.card("cloud-session_web");
  assert.ok(findAll(idle.row("work-cloud-session_web-inside"), (n) => /animal-\w+-naps/.test(String(n.arg))).length);
});

test("with a name of its own nothing on screen says Cloud, however wide the sidebar is", async () => {
  // Every word a person reads or hears, with the tooltips, whose words only the groups have until one shows.
  const words = (side, cx) =>
    findAll(side.render(cx), () => true).flatMap((n) => [
      ...kids(n).filter((kid) => typeof kid === "string"),
      style(n, "accessibility_label"),
    ]);
  for (const other of [true, false])
    for (const width of [362, 48]) {
      const long = `Boxes of "$(x)"`,
        kept = [
          session("lists", 42, { other, place: long, state: "needs" }),
          session("types", 7, { other, place: long }),
          session("web", 3, { other, place: long, started: null, repo: null }),
        ],
        { side, cx, card, storage } = await sidebar({ kept, width });
      void storage;
      const [group] = side.sections.groups();
      assert.deepEqual([group.name, group.says], [long, `Sessions that run in ${long}`]);
      const said = [group.name, group.says, ...words(side, cx)];
      if (width > 48) for (const { id } of side.sections.cloud.rows) said.push(card(id));
      localStorage.setItem("cloud.folded", "true");
      said.push(...words(side, cx));
      localStorage.removeItem("cloud.folded");
      assert.ok(said.filter((one) => one?.includes(long)).length > 1, "the name is there");
      assert.deepEqual(
        said.filter((one) => /cloud/i.test(one ?? "")),
        [],
      );
    }
});

test("the card says no title that's what the session is for already, and its branch as an agent's here does", async () => {
  const goal = "Keep the place",
    pr = { number: 7, title: "Keep the place", url: "https://x/p", draft: false },
    said = (await sidebar({ kept: [session("lists", 42, { goal, push, pr, branch: "me/lists" })] })).card(
      "cloud-session_lists",
    );
  assert.equal(said.match(/keep the place/gi).length, 1, said);
  assert.match(said, /Pushed 12 minutes ago#7/);
  assert.match(said, /me\/lists/);
});

test("one that needs you has its name in red, and the other names and the lines under them have one gray each", async () => {
  const { colors, ...rest } = JSON.parse(readFileSync(new URL("../../themes/tidy-dark.json", import.meta.url), "utf8")),
    tidy = { ...rest, ...colors },
    { row } = await sidebar({ kept: [session("lists", 5), session("types", 5, { state: "needs" })] }),
    { dress } = await loadMod("../shared/look.js"),
    t = dress(tidy),
    inks = (name, shown) =>
      [shown, "The list keeps its place"].map(
        (says) =>
          findAll(row(`work-cloud-session_${name}`), (n) => text(n) === says && style(n, "text_color")).map((n) =>
            style(n, "text_color"),
          )[0],
      );
  host.state.theme = tidy;
  assert.deepEqual(inks("types", "Types"), [t.needs_count, t.muted]);
  assert.deepEqual(inks("lists", "Lists"), [t.foreground, t.muted]);
});

test("a row is told to be as tall as it's drawn, so nothing under it moves once it's there", async () => {
  const { side, row } = await sidebar({
      kept: [session("lists", 42), session("types", 7, { goal: "" }), session("stops", 7, { goal: "", state: "idle" })],
    }),
    own = side.sections.own,
    told = new Map();
  side.sections.own = function (t, id, draw, more) {
    told.set(id, more.tall);
    return own.call(this, t, id, draw, more);
  };
  for (const name of ["lists", "types", "stops"]) {
    const el = row(`work-cloud-session_${name}`),
      lines = kids(el).flatMap((line) => style(line, "h") ?? []), // Without the highlight, which is over them all.
      gaps = style(el, "gap") * (lines.length - 1);
    const drawn = ["pt", "pb", "mb"].map((side) => style(el, side)).reduce((a, b) => a + b, gaps);
    assert.equal(
      told.get(`work-cloud-session_${name}`),
      lines.reduce((a, b) => a + b, drawn),
      name,
    );
  }
});

test("one with nothing more to say than its name has no second line", async () => {
  const kept = [session("lists", 42, { goal: "Lists" }), session("types", 7, { goal: "" })],
    { row } = await sidebar({ kept });
  assert.equal(text(row("work-cloud-session_lists")), "Lists");
  assert.equal(text(row("work-cloud-session_types")), "Types");
});

// What marks how it stands, at the right end of its row: "turns", "dot", "ring" for one at rest, or nothing.
const { cloudOver } = (await loadMod("tc-side/sections.js")).Sections.prototype;
const markOf = ({ side, row }, name) => {
  const its = side.sections.cloud.rows.find((one) => one.name === name),
    el = row(`work-${its.id}`);
  if ([cloudOver.call(side.sections, theme(), its, 362)].flat().some((el) => el && turning(el).turns.length))
    return "turns";
  if (findAll(el, (n) => style(n, "bg") === stateColor(theme(), "blocked")).length) return "dot";
  return findAll(el, (n) => n.arg === "mods/tc-side/circle.svg").length ? "ring" : "";
};

test("only one that was just seen at work turns, one that needs you has the dot, and an idle one a ring at rest", async () => {
  const its = await sidebar({
    kept: [
      session("asks", 90, { state: "needs" }),
      session("runs", 300),
      session("old", 300, { seen: Date.now() - 26 * MIN }),
      session("pushed", 60, { state: null, since: null, push }),
      session("stops", 1500, { state: "idle", since: Date.now() - 12 * MIN - 1000 }),
    ],
  });
  assert.deepEqual(
    ["asks", "runs", "old", "pushed", "stops"].map((name) => markOf(its, name)),
    ["dot", "turns", "", "", "ring"],
  );
  assert.match(its.card("cloud-session_old"), /Was working when last seen at/);
});

// "The arrow just kind of like jumps around ... I like it when things are on the edges" (12/26).
test("the arrow comes in the place of what's at its row's end, only under the pointer, and never of what needs you", async () => {
  const note = { step: "build", at: Date.now() - MIN, says: "Writing it" },
    its = await sidebar({
      kept: [
        session("steps", 5, { note, state: null, seen: null }),
        session("runs", 5),
        session("stops", 1500, { state: "idle" }),
        session("asks", 5, { state: "needs" }),
        session("both", 5, { note, state: "needs" }),
      ],
    }),
    ends = (name) => {
      const row = its.row(`work-cloud-session_${name}`),
        spot = find(row, `work-cloud-session_${name}-out-spot`);
      return { row, spot, seen: spot ? style(spot, "opacity") : 1 };
    };
  for (const name of ["steps", "runs", "stops"])
    assert.equal(ends(name).seen, 0, `${name} at rest has no arrow in sight`);
  for (const name of ["asks", "both"]) {
    const { row, spot } = ends(name);
    assert.ok(!spot, `${name} keeps its red mark`);
    assert.equal(findAll(row, (n) => /arrow-up-right/.test(String(n.arg))).length, 0);
  }
  // Crossing the rows draws none of them.
  const point = (name, over) => its.row(`work-cloud-session_${name}`).handlers.on_hover(over, its.its),
    asked = (does) => {
      const was = its.its.redraws;
      does();
      return its.its.redraws - was;
    };
  assert.equal(
    asked(() => (point("steps", true), point("steps", false), its.waits())),
    0,
  );
  assert.equal(ends("steps").seen, 0);
  point("steps", true);
  its.waits();
  assert.equal(ends("steps").seen, 1);
  assert.equal(ends("runs").seen, 0, "the others have what they had");
  // It's only a sign: the row takes the press and keeps its card up.
  assert.equal(find(ends("steps").row, "work-cloud-session_steps-out"), null);
  point("stops", true); // It can hear of the next row before it hears that it left this one.
  point("steps", false);
  its.waits();
  assert.deepEqual([ends("steps").seen, ends("stops").seen], [0, 1]);
});

test("the ring the list turns over a row goes as the arrow comes, and the keyboard's arrow is over it", async () => {
  const { side } = await sidebar({ kept: [session("runs", 5)] }),
    { sections } = side,
    row = sections.cloud.rows[0],
    over = () => cloudOver.call(sections, theme(), row, 362),
    turns = () => [over()].flat().filter((el) => el && turning(el).turns.length);
  assert.equal(turns().length, 1);
  assert.deepEqual(
    over().flatMap((el) => dear(el)),
    [],
  );
  const stop = find(over()[1], `work-${row.id}-out-stop`);
  assert.equal(style(stop, "tab_index"), 0);
  assert.equal(style(stop, "accessibility_label"), "runs, opens in the browser");
  const named = find(sections.cloudRow(theme(), row, 362, true), `work-${row.id}`);
  assert.equal(style(named, "accessibility_label"), "runs, opens in the browser");
  sections.outAt = row.id;
  assert.equal(turns().length, 0);
});

test("one at work in the cloud goes on with it in the list as one here does, and an idle one holds still", async () => {
  const { side, cx } = await sidebar({ kept: [session("runs", 5), session("rests", 90, { state: "idle" })] }),
    moves = (name) => {
      const row = side.sections.cloud.rows.find((one) => one.name === name);
      return findAll({ children: [cloudOver.call(side.sections, theme(), row, 362)].flat() }, (n) =>
        /at-work-/.test(n.arg),
      );
    };
  side.agents.nameAll(cx);
  assert.ok(moves("runs").length > 3);
  assert.equal(moves("rests").length, 0);
});

test("the keyboard gets to one that needs you too, and its red mark stays there under it", async () => {
  const { row } = await sidebar({ kept: [session("asks", 5, { state: "needs" })] }),
    stop = find(row("work-cloud-session_asks"), "work-cloud-session_asks-out-stop");
  assert.equal(style(stop, "tab_index"), 0);
  assert.equal(style(stop, "accessibility_label"), "asks, needs you, opens in the browser");
  assert.equal(style(stop, "bg"), undefined);
});

test("one that comes back after its whole group went has its steps, and not the arrow it left with", async () => {
  const its = await sidebar({ kept: [session("runs", 5)] }),
    { sections } = its.side,
    { rows } = sections.cloud;
  sections.outAt = rows[0].id;
  sections.cloud.found = [];
  its.whole();
  assert.equal(sections.outAt, null);
});

test("an idle one says for how long before anything else, and its card since when", async () => {
  const { row, card } = await sidebar({
    kept: [
      session("stops", 1500, { state: "idle", since: Date.now() - 12 * MIN - 1000 }),
      session("pushed", 1500, { state: "idle", since: Date.now() - 12 * MIN - 1000, push, goal: "" }),
    ],
  });
  assert.equal(text(row("work-cloud-session_stops")), "StopsIdle for 12mThe list keeps its place");
  assert.equal(text(row("work-cloud-session_pushed")), "PushedIdle for 12mPushed 12m ago: Keep the place");
  assert.match(card("cloud-session_stops"), /Idle since .*, last seen at .*Started /);
});

test("one whose list doesn't say since when has no time made up for it", async () => {
  const { row, card } = await sidebar({
    kept: ["idle", "needs"].map((state) => session(state, 90, { state, since: null, started: null, other: true })),
  });
  assert.equal(text(row("work-cloud-session_idle")), "IdleIdleThe list keeps its place");
  assert.match(card("cloud-session_idle"), /Idle, last seen at/);
  assert.match(card("cloud-session_needs"), /Needs you, last seen at/);
  const old = await sidebar({ kept: [session("needs", 90, { state: "needs", seen: Date.now() - 50 * 3_600_000 })] });
  assert.match(
    old.card("cloud-session_needs"),
    /last seen \w{3} \d+:\d\d[ap]m/,
    "one that waits for days says which day",
  );
});

// What a session said of itself (bin/cloud-sessions.mjs), `minutes` ago.
const note = (minutes, more = {}) => ({
  at: Date.now() - minutes * MIN,
  step: "review",
  since: Date.now() - 40 * MIN,
  done: ["build"],
  waits: false,
  says: "A second reader goes over it",
  ...more,
});
test("one that says how it stands has an agent's steps, and its mark on the one it's at", async () => {
  const unseen = { state: null, since: null, seen: Date.now() - 30 * MIN },
    says = {
      asks: [{ state: "needs", note: note(12) }, "blocked", /Needs you since .*, last seen at \d/],
      review: [{ ...unseen, push, note: note(2) }, "working", /Working, as it said at \d/],
      tests: [{ ...unseen, note: note(3, { waits: true }) }, "waiting", /Waiting, as it said at \d/],
      seen: [{ note: note(9, { waits: true }) }, "waiting", /Waiting when last seen at \d/],
      quiet: [{ ...unseen, note: note(26) }, null, /Last heard from at \d/],
      ready: [
        { ...unseen, note: note(28, { step: "shipped", done: ["build", "review"] }) },
        "done",
        /Done with its part, as it said at \d/,
      ],
      rests: [
        { state: "idle", since: Date.now() - 12 * MIN, note: note(14, { waits: true }) },
        "idle",
        /Idle since .*, last seen at \d/,
      ],
    };
  for (const [id, [more, stands, when]] of Object.entries(says)) {
    const { row, card, side } = await sidebar({ kept: [session(id, 90, more)] }),
      its = row(`work-row-cloud-session_${id}`);
    assert.equal(standsNow(side.sections.cloud.rows[0]), stands, id);
    assert.equal(findAll(its, (n) => (n.elementId ?? "").startsWith(`step-cloud-session_${id}-`)).length, 5, id);
    const said = card(`cloud-session_${id}`);
    assert.match(said, when);
    assert.doesNotMatch(said, /This is all/, id);
    if (id === "rests") assert.match(text(its), /Idle for 12mA second reader goes over it$/);
    if (id !== "review") continue;
    assert.match(text(its), /A second reader goes over it$/, "what it's doing now, over what it pushed before");
    for (const words of [/Review since \d+:\d\d[ap]m/, /NowA second reader goes over it/, /Pushed 12 minutes ago/])
      assert.match(said, words);
  }
});

test("a push says more than an old note, and a fresh note more than a push", async () => {
  const of = (more) => underSays({ ...session("lists", 90), id: "cloud-x", ...more }).says;
  assert.equal(of({ push, note: note(14) }), "A second reader goes over it");
  assert.match(of({ push, note: note(40) }), /^Pushed 12m ago/);
  assert.equal(of({ note: note(40) }), "A second reader goes over it");
  assert.equal(of({ note: note(4, { says: null }) }), "The list keeps its place");
});

test("a row with steps is drawn where an agent's has them, and the narrow list has its one mark", async () => {
  for (const [width, wide] of [
    [362, 72],
    [230, 12],
  ]) {
    const { row } = await sidebar({ kept: [session("review", 50, { note: note(2) })], width }),
      its = row("work-row-cloud-session_review"),
      steps = findAll(its, (n) => n.elementId === "steps-cloud-session_review");
    assert.equal(steps.length, wide === 72 ? 1 : 0, `at ${width}`);
    if (steps.length) assert.equal(style(steps[0], "w"), wide);
  }
});

test("the Inbox counts one that says it works, until it says it's done", async () => {
  const quiet = { started: Date.now() - 300 * MIN, state: null, seen: null };
  await sidebar({
    kept: [
      session("review", 300, { ...quiet, note: note(8) }),
      session("ready", 300, { ...quiet, note: note(8, { step: "shipped" }) }),
      session("old", 300, { ...quiet, note: note(60) }),
    ],
  });
  assert.deepEqual(namesInCloud(), ["review"]);
});

test("the Inbox counts an idle one as nobody at work", async () => {
  await sidebar({ kept: [session("runs", 5), session("stops", 5, { state: "idle", push })] });
  assert.deepEqual(namesInCloud(), ["runs"]);
});

test("with none there's no group", async () => {
  assert.doesNotMatch((await sidebar()).whole(), /Cloud/);
});

test("one that waits on you has its dot however narrow it is, and over its folded heading", async () => {
  const kept = [session("a-name-that-is-long", 42, { state: "needs", goal: "" }), session("types", 7, { goal: "" })],
    narrow = await sidebar({ kept, width: 170 });
  assert.equal(text(narrow.row("work-cloud-session_a-name-that-is-long")), "A name that is long");
  assert.equal(text(narrow.row("work-cloud-session_types")), "Types");
  const long = "a-name-that-has-no-room-however-little-is-beside-it",
    cut = await sidebar({ kept: [session(long, 782, { goal: "" })], width: 230 });
  assert.equal(
    text(cut.row(`work-cloud-session_${long}`)),
    "A name that has no room however little is beside it",
    "and is cut no shorter than it has to be",
  );
  const isRed = (id) => findAll(narrow.row(id), (n) => style(n, "rounded_full")).length;
  assert.deepEqual([isRed("work-cloud-session_a-name-that-is-long"), isRed("work-cloud-session_types")], [1, 0]);
  const folded = (kept) => sidebar({ kept, storage: { "cloud.folded": "true" } });
  const [waits, runs] = [await folded(kept), await folded([session("types", 7, { goal: "" })])];
  const dots = ({ row }) => findAll(row("section-cloud"), (n) => style(n, "rounded_full")).length;
  assert.deepEqual([waits.names(), dots(waits), dots(runs)], [[], 1, 0]);
  // Its animals are of those its count has, like a folded group of agents': all of them, or only the ones that wait on you.
  const says = ({ row }) => [text(row("section-cloud")), kids(row("says-cloud")).length],
    more = await folded([...kept, session("other", 3)]);
  assert.deepEqual([waits, runs, more].map(says), [
    ["Cloud1", 1],
    ["Cloud1", 1],
    ["Cloud1", 1],
  ]);
  assert.deepEqual(says(await folded([session("types", 7), session("other", 9)])), ["Cloud2", 2]);
});

test("the folded sidebar counts them all, and the Inbox has those that wait on you", async () => {
  const count = async (kept) => {
    const { row, side, cx } = await sidebar({ kept, width: 48 }),
      ring = row("row-agents-counts");
    if (!ring) return null;
    ring.handlers.on_hover(true, cx);
    side.rail.cards.warm = true;
    const button = row("rail-cloud");
    return button && text(button);
  };
  assert.equal(await count([session("lists", 42), session("types", 7)]), "2");
  assert.equal(await count([session("lists", 42, { state: "needs" }), session("types", 7)]), "2");
  assert.ok(!(await count([])));
});

test("folded marks and counts read on the frame, including under the pointer", async () => {
  const { contrast, dress, seenOver } = await loadMod("../shared/look.js"),
    agents = ["working", "done", "shipped", "wrong"].map((status, i) => ({
      address: `t${i + 1}`,
      status,
      title: status,
      program: CLAUDE,
      tab: "t1",
      space: "s1",
    })),
    { row } = await sidebar({ width: 48, agents, kept: [session("refund-email", 38, { state: "needs" })] });
  for (const name of ["dark", "light"]) {
    const { colors, ...rest } = JSON.parse(
      readFileSync(new URL(`../../themes/tidy-${name}.json`, import.meta.url), "utf8"),
    );
    host.state.theme = { ...rest, ...colors };
    const t = dress(theme()),
      ring = row("agents-counts"),
      ink = (el) => findAll(el, (n) => style(n, "text_color")).map((n) => style(n, "text_color"))[0],
      working = ink(row("agents-ring")),
      count = style(row("count-working"), "text_color"),
      failed = style(row("agents-failed"), "bg"),
      down = style(find(ring, "agents-counts-lit") ?? row("agents-counts-lit"), "active")({ bg: (color) => color });
    if (name === "dark") assert.deepEqual([working, count, failed], [t.working, t.foreground, t.wrong]);
    assert.notEqual(down, t.hover);
    for (const ground of [t.canvas, seenOver(t.canvas, t.hover), seenOver(t.canvas, down)]) {
      for (const [what, color, least] of [
        ["Working", working, 3],
        ["How many", count, 4.5],
        ["Failed", failed, 3],
      ]) {
        const ratio = contrast(color, ground);
        assert.ok(ratio >= least, `${what} on ${ground}: ${ratio}`);
      }
    }
  }
});

test("the Inbox counts a cloud session that needs you and opens it even with Cloud folded", async () => {
  const asks = session("refund-email", 300, { state: "needs", seen: Date.now() - 180 * MIN }),
    kept = [
      asks,
      session("idle", 12, { state: "idle" }),
      session("tests", 12, { note: note(1, { waits: true }) }),
      session("unknown", 12, { state: null }),
      session("failed", 12, { state: "errored" }),
    ],
    { row, side, cx, opened } = await sidebar({ part: "lists", kept, storage: { "cloud.folded": "true" } }),
    { inbox } = side.inside[0];
  assert.equal(row(`work-cloud-${asks.id}`), null);
  assert.equal(text(row("section-answer")), "Inbox1");
  assert.match(text(row(`stopped-cloud-${asks.id}`)), /Needs you in the cloudSeen 3h ago/);
  // In a narrow sidebar when it was seen goes whole, and never as a dot with nothing after it.
  const [says, seen] = kids(row(`stopped-says-cloud-${asks.id}`));
  assert.equal(text(says), "Needs you in the cloud");
  assert.equal(text(seen), "Seen 3h ago");
  assert.ok(style(row(`stopped-says-cloud-${asks.id}`), "flex_wrap"), "it wraps out of a line that's one line tall");
  assert.equal(style(row(`stopped-says-cloud-${asks.id}`), "overflow_hidden"), true);
  row(`stopped-cloud-${asks.id}`).handlers.on_click({}, cx);
  assert.deepEqual(opened, [asks.url]);
  assert.equal(text(row("section-answer")), "Inbox1", "opening it doesn't answer it");
  assert.equal(inbox.forHome().open, 0, "Home already counts it among the cloud sessions");
  assert.equal(inbox.forLeave().clear, false);
  row("section-answer").handlers.on_click({}, cx);
  assert.deepEqual(JSON.parse(localStorage.getItem("answer.had")), [], "no cloud ids in the saved terminal list");
  row("section-answer").handlers.on_click({}, cx);
  assert.ok(row(`stopped-cloud-${asks.id}`));
});

test("the folded Inbox opens each cloud prompt and keeps a local one with the same name separate", async () => {
  const kept = [
      session("refund", 38, { state: "needs" }),
      session("tax", 8, { state: "needs", other: true, place: "Workshop" }),
    ],
    agents = [
      { address: "t1", status: "blocked", title: "refund", program: CLAUDE, tab: "t1", space: "s1" },
      { address: "t2", status: "working", title: "orders", program: CLAUDE, tab: "t1", space: "s1" },
    ],
    { row, cx, opened, side } = await sidebar({
      part: "lists",
      kept,
      agents,
      width: 48,
      storage: { "cloud.folded": "true" },
    });
  assert.equal(text(row("answer-count")), "3");
  assert.equal(text(row("count-working")), "1");
  row("answer-count").handlers.on_click({}, cx);
  assert.ok(row("stopped-t1"));
  assert.doesNotMatch(text(row("stopped-t1")), /seen/);
  row("stopped-cloud-session_refund").handlers.on_click({}, cx);
  row("answer-count").handlers.on_click({}, cx);
  assert.match(text(row("stopped-cloud-session_tax")), /Needs you in WorkshopSeen 5m ago/);
  row("stopped-cloud-session_tax-out-stop").handlers.on_key_down({ key: "enter" }, cx);
  assert.deepEqual(
    opened,
    kept.map(({ url }) => url),
  );
  assert.equal(text(row("answer-count")), "3");
  const home = side.inside[0].inbox.forHome();
  assert.equal(home.open, 1);
  assert.deepEqual(
    home.items.map(({ address }) => address),
    ["t1"],
  );
  assert.equal(home.items[0].from, "Refund");
  row("row-agents-counts").handlers.on_hover(true, cx);
  side.rail.cards.warm = true;
  row("rail-cloud").handlers.on_click({}, cx);
  find(row("agents-counts-beside"), "work-cloud-session_tax").handlers.on_click({}, cx);
  assert.equal(opened.at(-1), kept[1].url);
  assert.equal(opened.length, 3);
});

test("the folded Inbox counts a prompt known only by its list reference and opens the provider's list", async () => {
  const at = Date.now(),
    kept = sessionsNow({
      look: { at, whole: true, rows: [{ title: "Refund", ref: "a1", status: "requires_action", since: at }] },
    }),
    { row, cx, opened } = await sidebar({ part: "lists", kept, width: 48 });
  assert.equal(text(row("answer-count")), "1");
  row("answer-count").handlers.on_click({}, cx);
  row("stopped-cloud-a1").handlers.on_click({}, cx);
  assert.deepEqual(opened, [kept[0].url]);
  assert.equal(text(row("answer-count")), "1");
});

test("the Inbox can reveal a cloud prompt in another project", async () => {
  const asks = session("refund", 38, { state: "needs" }),
    { row, cx, opened } = await sidebar({ part: "lists", kept: [asks], storage: { "cloud.folded": "true" } });
  host.state.shared["tc.projects"] = { active: ["shop", "billing"], of: {}, names: {}, spaces: {} };
  host.state.shared["tc.projects.only"] = "billing";
  assert.match(text(row("inbox-elsewhere")), /shop/);
  row("inbox-elsewhere").handlers.on_click({}, cx);
  row("stopped-cloud-session_refund").handlers.on_click({}, cx);
  assert.deepEqual(opened, [asks.url]);
});

// The Inbox's heading in words, and whether it has the check that says nothing needs you.
const inboxSays = (el) => `${text(el)}${find(el, "inbox-clear") ? ", clear" : ""}`;

test("the Inbox draws for a new cloud prompt and its return to work, keeping the last look across an error", async (t) => {
  const now = Date.now(),
    asks = session("refund", 38, { state: "needs" });
  t.mock.timers.enable({ apis: ["Date"], now });
  let said = [];
  const { row, tick, waits, cx, side } = await sidebar({ part: "lists", says: () => said }),
    drawn = [];
  cx.notify = (view) => drawn.push(view);
  assert.equal(inboxSays(row("section-answer")), "Inbox, clear");
  waits();
  side.render(cx);
  waits();
  drawn.length = 0;
  said = [asks];
  await tick(now + 2 * MIN);
  side.render(cx);
  waits();
  assert.ok(drawn.includes(side.over[0]), "news in the cloud wakes the Inbox on its own");
  assert.equal(text(row("section-answer")), "Inbox1");
  said = { code: 1, stderr: "unavailable" };
  await tick(now + 4 * MIN);
  assert.equal(text(row("section-answer")), "Inbox1");
  said = [{ ...asks, state: "running" }];
  await tick(now + 6 * MIN);
  assert.equal(inboxSays(row("section-answer")), "Inbox, clear");
  t.mock.timers.tick(1000); // Let the row fold away.
  waits();
  assert.equal(text(row("stopped-cloud-session_refund")), "");
  assert.equal(side.inside[0].inbox.confetti.many, 0);
});

test("the light follows a cloud prompt even while the sidebar isn't drawn", async () => {
  const now = Date.now(),
    asks = session("refund", 38, { state: "needs" });
  let said = [asks];
  const { row, tick, cx, side } = await sidebar({ part: "lists", kept: said, says: () => said }),
    { inbox } = side.inside[0];
  assert.equal(text(row("section-answer")), "Inbox1");
  said = [{ ...asks, state: "running" }];
  await tick(now + 2 * MIN);
  inbox.lightsAlone(cx);
  assert.equal(inbox.red, false);
  said = [asks];
  await tick(now + 4 * MIN);
  inbox.lightsAlone(cx);
  assert.equal(inbox.red, true);
});

test("a new cloud prompt reopens a folded Inbox only after the pointer leaves", async () => {
  const now = Date.now(),
    asks = session("refund", 38, { state: "needs" });
  let said = [asks];
  const { row, tick, cx, side } = await sidebar({ part: "lists", kept: said, says: () => said }),
    { inbox } = side.inside[0];
  row("section-answer").handlers.on_click({}, cx);
  inbox.opensAgain(cx);
  assert.ok(inbox.folded());
  side.split.still.over.add("inbox");
  said = [session("tax", 8, { state: "needs" })];
  await tick(now + 2 * MIN);
  inbox.opensAgain(cx);
  assert.ok(inbox.folded());
  side.split.still.over.clear();
  inbox.opensAgain(cx);
  assert.ok(!inbox.folded());

  row("section-answer").handlers.on_click({}, cx);
  assert.ok(inbox.folded());
  const [tax] = said;
  said = [{ ...tax, state: "running" }];
  await tick(now + 4 * MIN);
  inbox.opensAgain(cx);
  said = [tax];
  await tick(now + 6 * MIN);
  inbox.opensAgain(cx);
  assert.ok(!inbox.folded(), "the same session can ask again after going back to work");
});

test("one that needs you stays marked once you've opened it, until a look says it goes on", async () => {
  const now = Date.now(),
    as = (state, seen) => [session("lists", 42, { state, seen })];
  let said = as("needs", now - 5 * MIN);
  const { row, cx, tick, whole, side } = await sidebar({ kept: said, says: () => said });
  row("work-cloud-session_lists").handlers.on_click({}, cx);
  const waits = () => {
    const its = row("work-cloud-session_lists");
    assert.doesNotMatch(text(its), /Needs you/, "its dot says so alone, as an agent's does");
    return findAll(its, (n) => style(n, "bg") === stateColor(theme(), "blocked")).length;
  };
  side.sections.clicks.last = null; // What the press said goes by itself after a moment.
  assert.equal(waits(), 1);
  said = as("running", now + MIN);
  await tick(now + 2 * MIN);
  assert.equal(waits(), 0);
});

test("it's asked once a minute while the window shows, only a change draws, and no answer leaves what was there", async () => {
  const now = Date.now();
  let said = [session("lists", 42)];
  const { its, asks, tick, names, side } = await sidebar({ kept: said, says: () => said });
  assert.equal(asks.length, 1);
  await tick(now + 30_000);
  assert.equal(asks.length, 1);
  its.redraws = 0;
  await tick(now + 61_000);
  assert.deepEqual([asks.length, its.redraws], [2, 0], "the same answer");
  said = [...said, session("types", 1)];
  await tick(now + 122_000);
  assert.deepEqual(names(), ["lists", "types"]);
  const log = console.log;
  console.log = () => {};
  try {
    said = { code: 1, stdout: "", stderr: "no script" };
    await tick(now + 183_000);
  } finally {
    console.log = log;
  }
  assert.deepEqual(names(), ["lists", "types"]);
  host.state.window = { visible: false };
  await tick(now + 900_000);
  assert.equal(asks.length, 4, "hidden");
});

test("the heading says when it was last checked, with no draw of its own for that", async () => {
  let at = Date.now();
  const kept = [session("lists", 42)],
    { side, tick, its } = await sidebar({ kept, checked: () => at }),
    tip = (now) => side.sections.cloud.group(now).tip;
  assert.equal(tip(at), "Checked just now");
  assert.equal(tip(at + 4 * MIN), "Checked 4 minutes ago", "it goes on counting while nothing answers");
  at += 3 * MIN;
  await tick(at);
  assert.equal(tip(at + 2 * MIN), "Checked 2 minutes ago");
  assert.equal(its.redraws, 0);
});

test("no row moves under the pointer", async () => {
  const now = Date.now();
  let said = [session("lists", 42)];
  const { side, tick, names } = await sidebar({ kept: said, says: () => said });
  side.sections.cloud.isHeld = () => true;
  said = [session("types", 50), ...said];
  await tick(now + 61_000);
  assert.deepEqual(names(), ["lists"]);
  side.sections.cloud.isHeld = () => false;
  await tick(now + 62_000);
  assert.deepEqual(names(), ["types", "lists"]);
});

test("only what Home shows of one draws it", async () => {
  const { onHome } = await loadMod("../shared/home-data.js"),
    { side } = await sidebar({ kept: [session("lists", 42, { state: "needs", seen: Date.now() - 5 * MIN })] }),
    [row] = side.sections.cloud.rows;
  const told = (more) => JSON.stringify(onHome({ agents: [], cloud: [{ ...row, stands: "working", ...more }] }));
  assert.equal(told({ seen: 1 }), told({ seen: 2 }), "each look has another time");
  assert.notEqual(told({}), told({ stands: null }), "but when nobody knows any more it's news");
});

test("one that works here with no terminal is told, and not once it has one or the look is old", async () => {
  host.reset({});
  const { aloneNow } = await loadMod("tc-side/cloud.js"),
    { tell } = await loadMod("../shared/tell.js"),
    list = [
      { name: "Tidy-cart", project: "shop", folder: "C:\\trees\\tidy", grew: Date.now() },
      { name: "in-a-tab", project: "shop", folder: "C:\\trees\\tab", grew: Date.now() },
      { name: "me-named", project: "shop", folder: "C:\\trees\\named", grew: Date.now() },
    ],
    there = [
      { name: "In-a-tab", folder: null },
      { name: "Fix the small flaws", folder: "c:/trees/named" },
    ],
    names = (terminals = there) => aloneNow(terminals).map(({ name }) => name);
  tell("tc.side.alone", { at: Date.now(), list });
  assert.deepEqual(names(), ["Tidy-cart"]);
  // Both terminals close. What they wrote last was from there, till one of them goes on without.
  assert.deepEqual(names([]), ["Tidy-cart"]);
  const on = list.map((one) => (one.name === "me-named" ? { ...one, grew: Date.now() + 60_000 } : one));
  tell("tc.side.alone", { at: Date.now(), list: on });
  assert.deepEqual(names([]), ["Tidy-cart", "me-named"]);
  // One that sat idle in its terminal for longer than a look goes back writes its last line as that closes.
  tell("tc.side.alone", { at: Date.now(), list: [] });
  names([{ name: "idle", folder: "C:\\trees\\idle" }]);
  tell("tc.side.alone", {
    at: Date.now(),
    list: [{ name: "idle-branch", project: "shop", folder: "C:\\trees\\idle", grew: Date.now() + 5000 }],
  });
  assert.deepEqual(names([]), []);
  tell("tc.side.alone", { at: Date.now() - 10 * 60_000, list });
  assert.deepEqual(names(), []);
});
