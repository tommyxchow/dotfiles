import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod, find, findAll, focus_handle, kids, style, text, theme } from "../../test/fake-host.mjs";

const claude = { name: "Claude Code", key: "claude", agent: true, icon: "claude.svg", tint: "#d97757" };
const session = (address, more = {}) => ({
  address,
  name: address,
  state: "live",
  status: "idle",
  program: claude,
  cwd: "/code",
  labels: {},
  status_ms: Date.now() - 3 * 3_600_000,
  ...more,
});
const settle = async () => {
  for (let i = 0; i < 6; i++) await new Promise((resolve) => setImmediate(resolve));
};
const hours = (n) => Math.round((Date.now() + n * 3_600_000) / 1000);

// The foot at `width`, on a computer that reads as `machine`. `ran` is what was started to find that out.
async function foot({
  width = 430,
  machine = { busy: 23, memory: 71 },
  kept = null,
  held = {},
  visible = true,
  swap = { used: 2.9 * 2 ** 30, total: 22 * 2 ** 30 },
  sessions = [session("t1", { labels: { limits: `5h:41:${hours(2)} 7d:62:${hours(80)}` } })],
  ...state
} = {}) {
  const every = [],
    ran = [],
    tasks = [];
  host.reset({
    props: { part: "foot" },
    sidebarWidth: width,
    terminals: sessions,
    window: { visible },
    panes: sessions.map((k, i) => ({ pane: `p${i}`, tab: `t${i}`, terminal: k.address })),
    spaces: [{ id: "s", name: "app", active: true, tabs: [] }],
    readTextFile: async (path) => (path.endsWith("herdr-machine.json") ? kept && JSON.stringify(kept) : null),
    hc: async ([, address]) => ({ code: 0, stdout: JSON.stringify({ pid: Number(address.slice(1)) }), stderr: "" }),
    exec: async (_node, [, what, ...args]) => {
      ran.push([what, ...args]);
      return machine
        ? {
            code: 0,
            stderr: "",
            stdout: JSON.stringify(what === "closer" ? { swap, by: held } : { at: Date.now(), ...machine }),
          }
        : { code: 1, stdout: "", stderr: "no node" };
    },
    ...state,
  });
  const cx = {
    focus_handle,
    timer: {
      every: (_ms, fn) => every.push(fn),
      after(_ms, fn) {
        tasks.push(fn);
      },
    },
    notify() {},
    stop_propagation() {},
    spawn: (fn) => {
      fn(cx);
    },
  };
  const { default: SheetSide } = await loadMod("tc-side/main.js"),
    side = new SheetSide();
  side.init(null, cx);
  await settle();
  const draw = () => side.render(cx),
    at = (id) => find(draw(), id);
  const real = Date.now,
    later = async (ms, more = () => {}) => {
      const now = real() + ms;
      Date.now = () => now;
      try {
        more();
        for (const fn of every) fn(cx);
        await settle();
      } finally {
        Date.now = real;
      }
    };
  // Pressed, it's measured and then drawn with that.
  const card = async () => {
    at("usage").handlers.on_click({}, cx);
    draw();
    await settle();
    return at("usage-inside");
  };
  return { side, draw, at, card, ran, later, cx };
}
const says = (el) =>
  ["limit", "cpu", "memory"]
    .flatMap((id) => find(el, `usage-${id}`) ?? [])
    .map((one) => kids(one).map(text).join(" "))
    .join(" ");

test("the numbers are there where they fit, else only those that run high, and a dot says there's more", async () => {
  const shown = async (more) => {
    const { at } = await foot(more);
    return [says(at("usage")), Boolean(at("usage-dot"))];
  };
  const busy = { busy: 98, memory: 88 };
  assert.deepEqual(await shown(), ["62% CPU 23% RAM 71%", false]);
  assert.deepEqual(await shown({ width: 268 }), ["", false]);
  assert.deepEqual(await shown({ machine: busy }), ["62% CPU 98% RAM 88%", false]);
  assert.deepEqual(await shown({ width: 370, machine: { ...busy, memory: 71 } }), ["CPU 98%", false]);
  assert.deepEqual(await shown({ width: 340, machine: busy }), ["CPU 98%", true], "the one furthest over");
  assert.deepEqual(await shown({ width: 268, machine: busy }), ["", true]);
  assert.deepEqual(await shown({ width: 200, machine: busy }), ["", true]);
  assert.deepEqual(await shown({ width: 48, machine: busy }), ["", true]);
  const { dress } = await loadMod("../shared/look.js"),
    t = dress(theme()),
    color = async (machine) => {
      const { at } = await foot({ machine });
      return ["cpu", "memory"].map((id) => style(at(`usage-${id}`), "text_color") === t.nearly_full_words);
    };
  assert.deepEqual(
    [await color({ busy: 79, memory: 84 }), await color({ busy: 80, memory: 85 })],
    [
      [false, false],
      [true, true],
    ],
  );
});

test("the row has the same space on every side, folded too", async () => {
  const { blocksTall } = await import("../../shared/folded.js"),
    { draw, at } = await foot(),
    row = draw(),
    line = 1;
  const tall = blocksTall(false)["sidebar-footer"] - line,
    over = (tall - style(at("usage"), "h")) / 2;
  assert.deepEqual([over, style(row, "px"), style(at("sheet-settings"), "size")], [8, 8, 28]);
  const cells = kids((await foot({ width: 48 })).draw());
  assert.deepEqual(
    cells.map((el) => style(el, "h") ?? style(find(el, "usage"), "h")),
    [32, 32, 32],
  );
  assert.equal(
    blocksTall(true)["sidebar-footer"] - (3 * 32 + 2),
    (48 - 40) / 2,
    "as far from the window's edge as from its sides",
  );
});

test("the card has each limit with its reset, the memory moved to disk, and the sessions that hold the most", async () => {
  const sessions = [
    session("t1", { labels: { limits: `5h:41:${hours(2)} 7d:62:${hours(80)}` } }),
    session("t2", { status: "working" }),
    session("t3"),
    session("t4"),
    session("t5"),
    session("t6"),
    session("studio/t9"),
  ];
  const { card, ran } = await foot({ sessions, held: { 1: 5e8, 2: 3e9, 3: 2e7, 4: 4e8, 5: 1.5e10, 6: 6e8 } }),
    it = await card(),
    words = text(it);
  assert.match(
    words,
    /Claude limits.*5 hours41%usedResets in 2h.*7 days62%usedResets in 3d.*This computer.*CPU23%.*RAM71%2\.9 of 22 GB of swap used/,
  );
  assert.deepEqual(findAll(it, (el) => /^usage-t\d$/.test(el.elementId ?? "")).map(text), [
    "t5idle 3h14 GB",
    "t2working2.8 GB",
    "t6idle 3h0.6 GB",
    "t1idle 3h0.5 GB",
    "t4idle 3h0.4 GB",
  ]);
  assert.deepEqual(ran.at(-1), ["closer", "1", "2", "3", "4", "5", "6"], "and not one on another computer");
});

test("a limit on its way to run out says when, and one that's used up closes the ring", async () => {
  const { card } = await foot({ sessions: [session("t1", { labels: { limits: `5h:70:${hours(3)}` } })] });
  assert.match(text(await card()), /5 hours70%usedResets in 3hOn pace to run out \d+:\d\d[ap]m/);
  const { partOf } = await loadMod("tc-side/usage-foot.js");
  assert.deepEqual([0, 1, 50, 99, 100, 130].map(partOf), [0, 0.04, 0.5, 0.97, 1, 1]);
});

test("with no limits it's a budget's ring, and with neither a gauge", async () => {
  const bare = [session("t1")],
    monday = (await import("../../shared/usage.js")).mondayOf(Date.now());
  const own = {
    "tc.home.budget": { aim: 80, limit: null, every: "week" },
    "tc.home.spent": { every: "week", from: monday, dollars: 20 },
  };
  assert.match(
    text(await (await foot({ sessions: bare, shared: own })).card()),
    /Claude budget.*This week25%usedAbout \$20 of \$80/,
  );
  assert.doesNotMatch(
    text(
      await (
        await foot({
          sessions: bare,
          shared: { ...own, "tc.home.spent": { ...own["tc.home.spent"], from: monday - 7 * 86_400_000 } },
        })
      ).card(),
    ),
    /budget/,
    "last week's says nothing of this one",
  );
  const { at } = await foot({ sessions: bare });
  assert.ok(findAll(at("usage"), (el) => el.arg === "mods/tc-side/gauge.svg").length);
});

test("a window reads what another one has read, reads nothing while it can't be seen, and asks at once when it can again", async () => {
  const shares = await foot({ kept: { at: Date.now() - 2000, busy: 55, memory: 60 } });
  assert.deepEqual(shares.ran, []);
  assert.match(says(shares.at("usage")), /55%/);
  const { ran, later } = await foot();
  assert.equal(ran.length, 1);
  await later(5000);
  assert.equal(ran.length, 1, "not due yet");
  await later(11_000);
  assert.equal(ran.length, 2);
  await later(60_000, () => {
    host.state.window = { visible: false };
  });
  assert.equal(ran.length, 2);
  await later(61_000, () => {
    host.state.window = { visible: true };
  });
  assert.equal(ran.length, 3);
});

test("without Node, or with nothing measured, the ring still stands, and the card says so", async () => {
  const { at, card } = await foot({ machine: null });
  assert.equal(says(at("usage")), "62%");
  assert.match(text(await card()), /5 hours41%.*Couldn't measure the sessions$/);
});

test("the card says it's measuring until it has, and measures again when the last time was over a minute ago", async () => {
  const held = { 1: 5e8 },
    { at, card, side, cx, draw } = await foot({ held });
  at("usage").handlers.on_click({}, cx);
  assert.match(text(at("usage-inside")), /Measuring swap….*Measuring each session…$/);
  await settle();
  assert.match(text(at("usage-inside")), /swap used.*0\.5 GB$/);
  const again = async () => {
    side.usage.cards.hide(cx);
    draw();
    held[1] = 3e9;
    at("usage").handlers.on_click({}, cx);
    return text(at("usage-inside"));
  };
  assert.match(await again(), /0\.5 GB$/, "a moment later it opens with what it had");
  await settle();
  side.usage.held.at -= 61_000;
  assert.match(await again(), /Measuring each session…$/);
  await settle();
  assert.match(text(at("usage-inside")), /2\.8 GB$/);
});

test("a reading that fails keeps the last one for a minute, so nothing in an open card moves", async () => {
  const { at, later } = await foot(),
    broken = async () => ({ code: 1, stdout: "", stderr: "no" });
  await later(11_000, () => {
    host.state.exec = broken;
  });
  assert.match(says(at("usage")), /CPU 23%/);
  await later(90_000);
  assert.equal(says(at("usage")), "62%");
});

test("the line about swap is there whatever comes of it, and with no sessions here the card says that", async () => {
  const { at, cx } = await foot({ held: { 1: 5e8 }, swap: null }),
    lines = () => findAll(at("usage-bar-memory"), () => true).length;
  at("usage").handlers.on_click({}, cx);
  const before = lines();
  await settle();
  assert.match(text(at("usage-inside")), /No swap in use/);
  assert.equal(lines(), before);
  const { card, ran } = await foot({ sessions: [] });
  assert.match(text(await card()), /2\.9 of 22 GB of swap used.*No sessions on this computer$/);
  assert.deepEqual(ran.at(-1), ["closer"]);
});

test("the × closes a session with no tab too, and asks where that ends work", async () => {
  const sessions = [
    session("t1", { status: "working" }),
    session("t2"),
    session("t3"),
    session("t4", { parent: "t3" }),
  ];
  const { card, at, cx } = await foot({
    sessions,
    panes: [
      { pane: "p1", tab: "x", terminal: "t2" },
      { pane: "p2", tab: "x", terminal: "t3" },
    ],
    held: { 1: 5e8, 2: 4e8, 3: 3e8, 4: 2e8 },
  });
  const press = async (id) => {
    await card();
    host.ran = [];
    at(`usage-${id}-close`).handlers.on_click({}, cx);
    return host.ran.map(([what, args]) => (what === "openOverlay" ? args.props : [what, args]));
  };
  assert.deepEqual(await press("t1"), [{ close: "session", id: "t1" }]);
  assert.deepEqual(await press("t2"), [["pane.close", { pane: "p1" }]]);
  assert.deepEqual(await press("t3"), [["pane.close", { pane: "p2" }]]);
  assert.deepEqual(await press("t4"), [["terminal.kill", { terminal: "t4" }]]);
});
