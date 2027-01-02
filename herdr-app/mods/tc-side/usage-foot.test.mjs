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
  turn: 1,
  status_ms: Date.now() - 3 * 3_600_000,
  ...more,
});
const rowsOf = (card) => findAll(card, (el) => /^usage-t\d$/.test(el.elementId ?? "")).map(text);
const settle = async () => {
  for (let i = 0; i < 20; i++) await new Promise((resolve) => setImmediate(resolve));
};
const label = (el) => style(el, "accessibility_label");
const labels = (all) =>
  ["limit", "computer"]
    .map((id) => label(find(all, `ring-${id}`)))
    .filter(Boolean)
    .join(", ");
const hours = (n) => Math.round((Date.now() + n * 3_600_000) / 1000);

const GB = 2 ** 30;
const VITALS = {
  cpu: 34,
  own: {
    cpu: 9,
    of: [
      { name: "git", cpu: 5 },
      { name: "bash", cpu: 2 },
    ],
  },
  programs: [
    { name: "Windows antivirus", file: "MsMpEng", cpu: 12 },
    { name: "Google Chrome", file: "chrome", cpu: 4 },
    { name: "Spotify", file: "Spotify", cpu: 3 },
  ],
  most: [{ name: "Google Chrome", bytes: 3.2 * GB }],
  ram: { used: 20 * GB, total: 32 * GB },
  disk: { free: 521 * GB, total: 1862 * GB },
  network: { down: 1_240_000, up: 40_000 },
  gpu: { used: 9, memory: { used: 6.4 * GB, total: 32 * GB }, heat: 39.4, watts: 56.2 },
};
// The foot at `width`, on a computer that reads as `machine`. `ran` is what was started to find that out.
async function foot({
  width = 430,
  machine = { busy: 23, memory: 71 },
  kept = null,
  held = {},
  visible = true,
  swap = { used: 2.9 * 2 ** 30, total: 22 * 2 ** 30 },
  stands = {},
  shells = "",
  sessions = [session("t1", { labels: { limits: `5h:41:${hours(2)} 7d:62:${hours(80)}` } })],
  vitals = null,
  parts = {},
  left = [],
  consoles,
  ended = [],
  ends = (which) => which,
  // What was found the last time, which the card is as tall as.
  localStorage = { leftovers: String(left.length + (consoles ? 1 : 0)), "leftovers-ended": JSON.stringify(ended) },
  ...state
} = {}) {
  const every = [],
    looks = [],
    named = [],
    ran = [],
    tasks = [];
  host.reset({
    props: { part: "foot" },
    localStorage,
    // Exercise the wide labels too, in a layout that lets the column reach 620.
    layout: { children: [{ id: "sidebar", size: { px: width }, max: 620 }] },
    terminals: sessions,
    window: { visible },
    panes: sessions.map((k, i) => ({ pane: `p${i}`, tab: `t${i}`, terminal: k.address })),
    spaces: [{ id: "s", name: "app", active: true, tabs: [] }],
    readTextFile: async (path) => (path.endsWith("herdr-machine.json") ? kept && JSON.stringify(kept) : null),
    hc: async ([, address]) => ({ code: 0, stdout: JSON.stringify({ pid: Number(address.slice(1)) }), stderr: "" }),
    exec: async (command, [path, what, ...args]) => {
      if (command === "powershell.exe") return { code: 0, stderr: "", stdout: shells };
      const says = (it) =>
        it ? { code: 0, stderr: "", stdout: JSON.stringify(it) } : { code: 1, stdout: "", stderr: "no" };
      if (path.endsWith("/vitals.mjs")) {
        looks.push(what);
        return says(
          vitals && { at: Date.now(), ...VITALS, ...(typeof vitals === "function" ? vitals(looks.length) : vitals) },
        );
      }
      if (path.endsWith("/parts.mjs")) {
        named.push(what);
        return says(parts);
      }
      if (path.endsWith("/token-spend")) return says({ at: Date.now(), total: 0, by: {}, others: [] }); // spent.test.mjs has it.
      if (path.endsWith("/leftovers.mjs")) {
        ran.push([what, ...args]);
        return says(what === "end" ? ends(JSON.parse(args[1])) : { left, ended, consoles });
      }
      ran.push([what, ...args]);
      // What finish.mjs says of each session it's asked about, null being done.
      if (what === "look")
        return {
          code: 0,
          stderr: "",
          stdout: JSON.stringify(
            Object.fromEntries(JSON.parse(args[0]).map(({ address }) => [address, { why: null, ...stands[address] }])),
          ),
        };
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
  const card = async (ring = "computer") => {
    at(`ring-${ring}`).handlers.on_click({}, cx);
    draw();
    await settle();
    return at(`ring-${ring}-inside`);
  };
  // Closed, and opened once more.
  const again = async () => {
    side.usage.cards.hide(cx);
    draw();
    return card();
  };
  return { side, draw, at, card, again, ran, looks, named, tasks, later, cx };
}
// Each meter's id and color: "high" once it's amber, "none" where nothing is known.
async function metersOf(more) {
  const { at } = await foot(more),
    { dress } = await loadMod("../shared/look.js"),
    t = dress(theme());
  return findAll(at("usage"), (el) => /^meter-/.test(el.elementId ?? "")).map((el) => {
    const color = style(kids(el).at(-1), "text_color");
    return `${el.elementId.slice(6)}${color === t.nearly_full ? " high" : color === t.dim ? " none" : ""}`;
  });
}

test("a meter each for the limit, CPU and RAM, amber from where it runs high, and the same ones at any width", async () => {
  for (const width of [430, 300, 160]) assert.deepEqual(await metersOf({ width }), ["limit", "cpu", "memory"]);
  assert.deepEqual(await metersOf({ machine: { busy: 79, memory: 84 } }), ["limit", "cpu", "memory"]);
  assert.deepEqual(await metersOf({ machine: { busy: 80, memory: 85 } }), ["limit", "cpu high", "memory high"]);
  assert.deepEqual(await metersOf({ machine: null }), ["limit", "cpu none", "memory none"]);
});

// How tall the window is, for what goes by it.
const inWindow = async (height, check) => {
  const was = globalThis.window.viewport_size;
  globalThis.window.viewport_size = () => ({ width: 1000, height });
  try {
    return await check();
  } finally {
    globalThis.window.viewport_size = was;
  }
};
// What each folded dial says and in which ink: "high" once it warns, "none" where nothing is known.
async function dialsOf(more) {
  const { at } = await foot({ width: 48, ...more }),
    { dress } = await loadMod("../shared/look.js"),
    t = dress(theme());
  return findAll(at("usage"), (el) => /^meter-/.test(el.elementId ?? "")).map((el) => {
    const color = style(kids(el).at(-1), "text_color");
    return [
      el.elementId.slice(6),
      text(el),
      ...(color === t.nearly_full_words ? ["high"] : color === t.dim ? ["none"] : []),
    ].join(" ");
  });
}

test("folded each has its number inside, warns from where the open one does, and says a dash where nothing can be read", async () => {
  assert.deepEqual(await dialsOf(), ["limit 62", "cpu 23", "memory 71"]);
  assert.deepEqual(await dialsOf({ machine: { busy: 79, memory: 84 } }), ["limit 62", "cpu 79", "memory 84"]);
  assert.deepEqual(await dialsOf({ machine: { busy: 80, memory: 100 } }), [
    "limit 62",
    "cpu 80 high",
    "memory 100 high",
  ]);
  assert.deepEqual(await dialsOf({ machine: { busy: 0, memory: 5 } }), ["limit 62", "cpu 0", "memory 5"]);
  assert.deepEqual(await dialsOf({ machine: null }), ["limit 62", "cpu – none", "memory – none"]);
  // A plan with no limits and no budget has no dial, as in the open sidebar.
  assert.deepEqual(await dialsOf({ sessions: [session("t1")] }), ["cpu 23", "memory 71"]);
});

test("folded in a short window there's one ring with its icon, for what's furthest over where something runs high", () =>
  inWindow(620, async () => {
    const one = (machine) => metersOf({ width: 48, machine });
    assert.deepEqual(await one({ busy: 23, memory: 71 }), ["limit"]);
    assert.deepEqual(await one({ busy: 83, memory: 97 }), ["memory high"]);
  }));

test("the folded dials are one thing to point at, and its card has both parts", async () => {
  for (const height of [1080, 620])
    await inWindow(height, async () => {
      const { at, card } = await foot({ width: 48 });
      assert.equal(kids(at("usage")).length, 1);
      const says = text(await card());
      for (const part of ["Claude limits", "This computer", "CPU", "RAM"]) assert.ok(says.includes(part), part);
    });
  // With no limits known there's the computer alone.
  const { card } = await foot({ width: 48, sessions: [session("t1", {})] }),
    says = text(await card());
  assert.ok(says.includes("This computer") && !/limits|budget/.test(says));
});

test("folded a new reading is simply there, in one draw", async () => {
  let machine = { at: Date.now(), busy: 10, memory: 20 };
  const { side, at, later } = await foot({
      width: 48,
      readTextFile: async (path) => (path.endsWith("herdr-machine.json") ? JSON.stringify(machine) : null),
    }),
    says = () => text(at("usage"));
  assert.equal(says(), "621020");
  machine = { at: Date.now() + 11_000, busy: 90, memory: 95 };
  await later(11_000);
  assert.equal(says(), "629095");
  assert.equal(side.usage.easing.going.size, 0, "no ring is on its way");
});

test("the rings alone are taken to be as wide as they're drawn, so a computer's name isn't cut for them", async () => {
  const { RING } = await loadMod("tc-side/meters.js"),
    { side, at } = await foot({ width: 240 }),
    px = (el, name) => style(el, name) ?? 0,
    drawn = [at("ring-limit"), at("ring-computer")].reduce(
      (sum, control) => {
        const rings = findAll(control, (el) => /^meter-/.test(el.elementId ?? ""));
        return (
          sum + px(control, "pl") + px(control, "pr") + px(control, "gap") * (rings.length - 1) + rings.length * RING
        );
      },
      px(at("usage"), "gap"),
    );
  assert.equal(side.usage.fit({ names: 0, numbers: 0 }).wide, drawn);
});

test("where each ring and its words stand is told to the ground as they're drawn, so its marks never lie behind one", async () => {
  const { RING } = await loadMod("tc-side/meters.js"),
    { side, at } = await foot({ width: 480 }),
    px = (el, name) => style(el, name) ?? 0,
    beside = findAll(at("usage"), (el) => /^meter-/.test(el.elementId ?? ""));
  for (const [room, each] of [
    [{ names: 999, numbers: 999 }, 2],
    [{ names: 0, numbers: 999 }, 2],
    [{ names: 0, numbers: 0 }, 1],
  ]) {
    const { wide, stands } = side.usage.fit(room),
      last = stands.at(-1);
    assert.equal(stands.length, each * beside.length);
    assert.equal(stands[0].x, px(at("ring-limit"), "pl"));
    assert.equal(stands[0].wide, RING);
    for (const [i, one] of stands.entries())
      if (i) assert.ok(one.x > stands[i - 1].x + stands[i - 1].wide, "one after the other");
    assert.equal(wide - (last.x + last.wide), each === 2 ? px(at("ring-computer"), "pr") : stands[0].x);
  }
});

// Another computer beside this one, so its button has a name to tell them apart by.
const TWO = {
  machines: [
    { name: null, layout: "ready" },
    { name: "studio", layout: "ready" },
  ],
};
const arrows = (el) => findAll(el, (one) => /chevron-down/.test(one.arg ?? "")).length;

test("with two computers the name is cut before the meters are, then goes, and its tooltip has it", async () => {
  const button = async (width) => {
    const el = (await foot({ width, ...TWO })).at("sheet-machines");
    return [text(el), arrows(el)];
  };
  assert.deepEqual(await button(430), ["This computer", 1]);
  assert.deepEqual(await button(266), ["This computer", 0]);
  assert.deepEqual(await button(250), ["", 0]);
  assert.deepEqual(await button(160), ["", 0]);
});

test("with one computer its button is only an icon that still opens the list, and the meters have their names", async () => {
  const says = async (width, more) => {
    const { at } = await foot({ width, ...more });
    return [text(at("usage")), text(at("sheet-machines")), arrows(at("sheet-machines"))];
  };
  assert.deepEqual(await says(455), ["Claude62%CPU23%RAM71%", "", 0]);
  assert.deepEqual(await says(421), ["Claude62%CPU23%RAM71%", "", 0]);
  assert.deepEqual(await says(340), ["62%23%71%", "", 0]);
  assert.deepEqual(await says(240), ["", "", 0]);
  assert.deepEqual(await says(455, { machines: [{ name: null, layout: "ready" }] }), ["Claude62%CPU23%RAM71%", "", 0]);
  // On another computer its name shows, whatever the list has got to.
  const spaces = [{ id: "s", name: "app", active: true, tabs: [], machine: "studio" }];
  assert.deepEqual(await says(455, { spaces }), ["62%23%71%", "studio", 1]);

  const { at, cx } = await foot({ width: 455 });
  at("sheet-machines").handlers.on_click({}, cx);
  assert.deepEqual(host.ran.findLast(([name]) => name === "openOverlay")[1].props, { menu: "machines" });
});

test("with two the row says as much as it has room for: names and numbers, then numbers, then the rings alone", async () => {
  const says = async (width, more) => {
    const { at } = await foot({ width, ...TWO, ...more });
    return [text(at("usage")), text(at("sheet-machines"))];
  };
  const computer = "This computer";
  assert.deepEqual(await says(560), ["Claude62%CPU23%RAM71%", computer]);
  assert.deepEqual(await says(455), ["62%23%71%", computer]);
  assert.deepEqual(await says(380), ["", computer]);
  // Wider never says less, and none of it is ever at the cost of the computer's name.
  let last = 0;
  for (let width = 320; width <= 620; width += 4) {
    const { at } = await foot({ width, ...TWO }),
      long = text(at("usage")).length;
    assert.ok(long >= last, `at ${width}`);
    if (long) assert.equal(findAll(at("sheet-machines"), (el) => /chevron-down/.test(el.arg ?? "")).length, 1);
    last = long;
  }
  // Another computer's long name is cut before the numbers go.
  const spaces = [{ id: "s", name: "app", active: true, tabs: [], machine: "customer-email-staging-build-server" }];
  assert.equal((await says(455, { spaces }))[0], "62%23%71%");
  assert.equal((await says(48))[0], "622371");
  // And never for the meters' names, which show at a width the sidebar has where there are two meters.
  const two = { sessions: [session("t1")] };
  assert.deepEqual(await says(455, two), ["CPU23%RAM71%", computer]);
  for (let width = 380; width <= 480; width += 4) {
    const [meters] = await says(width, { ...two, spaces: [{ ...spaces[0], machine: "customer-email-staging" }] });
    if (width < 464) assert.equal(meters, "23%71%", `at ${width}`);
  }
});

test("a number that gets longer or shorter moves nothing, and the one that runs high has the color", async () => {
  const { dress } = await loadMod("../shared/look.js"),
    t = dress(theme());
  const of = async (machine) => {
    const { at } = await foot({ width: 560, machine });
    return ["cpu", "memory"].map((id) => {
      const number = kids(kids(at(`ring-${id}`))[1]).at(-1);
      return [text(number), style(number, "w"), style(number, "text_color")];
    });
  };
  const wide = (await of({ busy: 6, memory: 71 }))[0][1];
  assert.ok(wide > 0);
  assert.deepEqual(await of({ busy: 6, memory: 71 }), [
    ["6%", wide, t.muted],
    ["71%", wide, t.muted],
  ]);
  assert.deepEqual(await of({ busy: 100, memory: 85 }), [
    ["100%", wide, t.nearly_full_words],
    ["85%", wide, t.nearly_full_words],
  ]);
  assert.deepEqual(await of(null), [
    ["–", wide, t.dim],
    ["–", wide, t.dim],
  ]);
});

test("the foot's first and last icons are on the lists' lines, and folded it has as much under it as beside it", async () => {
  const { blocksTall } = await import("../../shared/folded.js"),
    { draw, at } = await foot(),
    row = draw();
  const { FOOT_IN, FOOT_SIDE, FOOT_TOP, FRAME } = await loadMod("../shared/folded.js"),
    { LINE } = await loadMod("../shared/ink.js"),
    { ICON, ROW } = await loadMod("../shared/look.js");
  assert.equal(blocksTall(false)["sidebar-footer"], FOOT_TOP + ROW + FOOT_IN + FRAME);
  assert.deepEqual(
    [style(at("usage"), "h"), style(find(row, "sidebar-foot"), "px"), style(at("sheet-settings"), "size")],
    [ROW, FOOT_SIDE, ROW],
  );
  assert.equal(FOOT_SIDE + (ROW - ICON) / 2, LINE);
  const folded = (await foot({ width: 48 })).draw(),
    cells = findAll(folded, (el) =>
      /^(ring-(limit|cpu|memory)|sheet-machines|sheet-settings)$/.test(el.elementId ?? ""),
    ).map((el) => style(el, "h"));
  assert.deepEqual(cells, [32, 32, 32, 32, 32]);
  assert.equal(
    blocksTall(true)["sidebar-footer"] - (cells.reduce((sum, h) => sum + h, 0) + 4),
    (48 - 40) / 2,
    "as far from the window's edge as from its sides",
  );
});

test("Claude's ring opens only the plan's limits, and the computer's rings only the computer, whose memory moved to disk and biggest sessions are there", async () => {
  const sessions = [
    session("t1", { labels: { limits: `5h:41:${hours(2)} 7d:62:${hours(80)}` } }),
    session("t2", { status: "working" }),
    session("t3"),
    session("t4"),
    session("t5"),
    session("t6"),
    session("studio/t9"),
  ];
  const { card, ran, looks } = await foot({ sessions, held: { 1: 5e8, 2: 3e9, 3: 2e7, 4: 4e8, 5: 1.5e10, 6: 6e8 } }),
    plan = text(await card("limit"));
  assert.match(
    plan,
    /^Claude limits.*5 hours41%used, resets in 2h.*of the 5 hours gone.*7 days62%used, resets in 3d.*of the week gone, on pace to run out (Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d{1,2}:\d{2}[ap]m$/,
  );
  assert.doesNotMatch(plan, /This computer|CPU|RAM|Swap/);
  assert.deepEqual(looks, [], "and nothing is read for it");
  const it = await card();
  assert.match(text(it), /^This computer.*CPU.*23%.*RAM71%.*Swap2\.9 of 22 GB/);
  assert.doesNotMatch(text(it), /Claude limits|5 hours/);
  assert.deepEqual(rowsOf(it), [
    "t5Finished 3h ago14 GB",
    "t2Working2.8 GB",
    "t6Finished 3h ago572 MB",
    "t1Finished 3h ago477 MB",
    "t4Finished 3h ago381 MB",
  ]);
  assert.deepEqual(
    ran.find(([what]) => what === "closer"),
    ["closer", "1", "2", "3", "4", "5", "6"],
    "and not one on another computer",
  );
});

test("the card has the week in seven, a mark at now and where it ends", async (test) => {
  const noon = new Date().setHours(12, 0, 0, 0),
    at = (h) => Math.round((noon + h * 3_600_000) / 1000);
  test.mock.method(Date, "now", () => noon);
  const live = (labels, more) => [session("t1", { labels, ...more })],
    bars = async (sessions) => (await foot({ sessions })).card("limit"),
    it = await bars(live({ limits: `5h:41:${at(2.5)} 7d:36:${at(84)}` })),
    fills = (id) => [1, 2, 3, 4, 5, 6, 7].map((n) => style(find(it, `limit-${id}-bar-${n}`), "w"));
  assert.match(
    text(find(it, "limit-7d")),
    /^7 days36%used, resets in 3d.*50% of the week gone, on pace to end at 72%$/,
  );
  // 36% fills two sevenths and half of the third.
  const [one, two, three, ...rest] = fills("7d");
  assert.ok(one > 30 && two > 30 && three > 0.4 * one && three < 0.7 * one, JSON.stringify([one, two, three]));
  assert.ok(rest.every((w) => w === 0));
  assert.ok(find(it, "limit-7d-even") && find(it, "limit-5h-even"), "and each has its mark");
  assert.equal(find(it, "limit-5h-bar-2"), null, "only the week is in days");
  // The line under the bar has the numbers already.
  assert.equal(find(it, "limit-7d-pace").tip, "The line on the bar is the time gone");

  assert.match(text(await bars(live({ usage: "7d 60%" }))), /7 days60%/, "the older label, with no reset");
  const { at: gone } = await foot({ sessions: live({ usage: "5h 82%" }, { program: {} }) });
  assert.equal(gone("ring-limit"), null, "a shell whose session quit");
});

test("a limit on its way to run out says when, and one that's used up closes the ring", async (test) => {
  const noon = new Date().setHours(12, 0, 0, 0); // Near midnight the line names the day too.
  test.mock.method(Date, "now", () => noon);
  const { card } = await foot({ sessions: [session("t1", { labels: { limits: `5h:70:${hours(3)}` } })] });
  assert.match(text(await card("limit")), /5 hours70%used, resets in 3h.*run out/);
  const { partOf } = await loadMod("tc-side/meters.js");
  assert.deepEqual([0, 1, 50, 99, 100, 130].map(partOf), [0, 0.04, 0.5, 0.96, 1, 1]);
});

test("with no limits it's a budget's ring, and with neither CPU and RAM alone", async () => {
  const bare = [session("t1")],
    monday = (await import("../../shared/usage.js")).mondayOf(Date.now());
  const own = {
    "tc.home.budget": { aim: 80, limit: null, every: "week" },
    "tc.home.spent": { every: "week", from: monday, dollars: 20 },
  };
  assert.match(
    text(await (await foot({ sessions: bare, shared: own })).card("limit")),
    /Claude budget.*This week25%about \$20 of \$80/,
  );
  const { at } = await foot({
    sessions: bare,
    shared: { ...own, "tc.home.spent": { ...own["tc.home.spent"], from: monday - 7 * 86_400_000 } },
  });
  assert.equal(at("ring-limit"), null, "last week's says nothing of this one");
  const old = { ...own, "tc.home.spent": { ...own["tc.home.spent"], at: Date.now() - 86_400_000 } };
  assert.match(text(await (await foot({ sessions: bare, shared: old })).card("limit")), /This week25%.*Last counted/);
  assert.deepEqual(await metersOf({ sessions: bare }), ["cpu", "memory"]);
});

test("a window reads what another one has read, reads nothing while it can't be seen, and asks at once when it can again", async () => {
  const shares = await foot({ kept: { at: Date.now() - 2000, busy: 55, memory: 60 } });
  assert.deepEqual(shares.ran, []);
  assert.equal(labels(shares.at("usage")), "Claude 62%, CPU 55%, RAM 60%");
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

test("the first CPU and RAM readings replace bars in the same slots", async () => {
  let answer;
  const { at } = await foot({
    width: 480,
    readTextFile: (path) =>
      path.endsWith("herdr-machine.json")
        ? new Promise((done) => {
            answer = done;
          })
        : Promise.resolve(null),
  });
  const slots = () =>
    ["cpu", "memory"].map((id) => {
      const ring = at(`ring-${id}`);
      const value = kids(kids(ring).at(-1)).at(-1);
      const size = style(value, "w");
      assert.ok(size > 0);
      return [style(ring, "h"), style(ring, "w"), size];
    });
  const before = slots();
  assert.match(text(at("usage")), /^Claude62%CPURAM$/);
  for (const id of ["cpu", "memory"]) assert.ok(at(`usage-${id}-bar`), id);
  answer(JSON.stringify({ at: Date.now(), busy: 0, memory: 100 }));
  await settle();
  assert.deepEqual(slots(), before);
  assert.match(text(at("usage")), /CPU0%RAM100%/);
  for (const id of ["cpu", "memory"]) assert.equal(at(`usage-${id}-bar`), null);
});

test("without Node, or with nothing measured, the ring still stands, and the card says so", async () => {
  const { at, card } = await foot({ machine: null });
  assert.equal(labels(at("usage")), "Claude 62%, CPU not known, RAM not known");
  assert.match(
    text(await card()),
    /^This computerCouldn't measure all of itCPU––\u00a0+.*Down–Peak in 1m.*RAM–In use––Swap–.*Couldn't measure the sessions.*Leftover programsNone$/,
  );
});

test("the card says it's measuring until it has, and measures again when the last time was over a minute ago", async () => {
  const held = { 1: 5e8 },
    { at, card, side, cx, draw } = await foot({ held });
  at("ring-computer").handlers.on_click({}, cx);
  assert.match(text(at("ring-computer-inside")), /Swap\u00a0.*Sessions using the most RAMLeftover programs$/);
  await settle();
  assert.match(text(at("ring-computer-inside")), /Swap2\.9 of 22 GB.*477 MBLeftover programsNone$/);
  const again = async () => {
    side.usage.cards.hide(cx);
    draw();
    held[1] = 3e9;
    at("ring-computer").handlers.on_click({}, cx);
    return text(at("ring-computer-inside"));
  };
  assert.match(await again(), /477 MBLeftover/, "a moment later it opens with what it had");
  await settle();
  side.usage.heavy.held.at -= 61_000;
  assert.match(await again(), /2\.8 GBLeftover/, "and later with that dimmed, until it has measured again");
  assert.equal(style(find(at("ring-computer-inside"), "usage-t1-held"), "text_color"), theme().dim);
  await settle();
  assert.match(text(at("ring-computer-inside")), /2\.8 GBLeftover/);
  assert.notEqual(style(find(at("ring-computer-inside"), "usage-t1-held"), "text_color"), theme().dim);
});

test("the first try that fails draws the row anew, since its dashes come only then", async () => {
  const { side, cx } = await foot({ machine: null });
  let drawn = 0;
  side.render(cx);
  side.usage.tried = false;
  side.render(cx);
  await side.usage.look({ ...cx, notify: () => drawn++ });
  assert.equal(drawn, 1);
});

test("a reading that fails keeps the last one for a minute, so nothing in an open card moves", async () => {
  const { at, later } = await foot(),
    broken = async () => ({ code: 1, stdout: "", stderr: "no" });
  await later(11_000, () => {
    host.state.exec = broken;
  });
  assert.match(labels(at("usage")), /CPU 23%/);
  await later(90_000);
  assert.match(labels(at("usage")), /CPU not known/);
});

test("the line about swap is there whatever comes of it, and with no sessions here the card says that", async () => {
  const { at, cx } = await foot({ held: { 1: 5e8 }, swap: null }),
    lines = () => text(at("ring-computer-inside")).match(/Swap/g).length;
  at("ring-computer").handlers.on_click({}, cx);
  const before = lines();
  await settle();
  assert.match(text(at("ring-computer-inside")), /SwapNone in use/);
  assert.equal(lines(), before);
  const { card, ran } = await foot({ sessions: [] });
  assert.match(text(await card()), /Swap2\.9 of 22 GB.*No sessions on this computerLeftover/);
  assert.deepEqual(
    ran.find(([what]) => what === "closer"),
    ["closer"],
  );
});

test("each session says whether closing it loses anything, and what can't be told never looks done", async () => {
  const sessions = [
      session("t1", { status: "working" }),
      session("t2", { status: "blocked" }),
      session("t3"),
      session("t4", { parent: "t3", status: "working" }),
      session("t5"),
    ],
    held = { 1: 9e9, 2: 8e9, 3: 7e9, 5: 6e9 },
    words = async (more) => rowsOf(await (await foot({ sessions, held, ...more })).card());
  assert.deepEqual(await words(), [
    "t1Working8.4 GB",
    "t2Needs you7.5 GB",
    "t3Others under it6.5 GB",
    "t5Finished 3h ago5.6 GB",
  ]);
  for (const [says, shown] of [
    [{ why: "unpushed" }, "Not pushed"],
    [{ why: "hq", note: "unread" }, "Report not read"],
    [{ why: "open", note: "#12" }, "#12 in review"],
    [{ why: "unsure" }, "Can't tell"],
    [{ why: "a new one" }, "Can't tell"],
  ])
    assert.equal((await words({ stands: { t5: says } })).at(-1), `t5${shown}5.6 GB`);
  const server = { name: "node", key: "node" };
  assert.match(
    (await words({ sessions: [session("t1", { program: server, status: undefined })] }))[0],
    /Still running/,
  );
  // A shell nobody named still has a row.
  const shell = { name: "PowerShell", key: "pwsh", shell: true };
  assert.match(
    (await words({ sessions: [session("t1", { name: null, program: shell, status: undefined })] }))[0],
    /PowerShell.*Can't tell/,
  );
  // A session that took a turn since it was looked at isn't what was looked at.
  const { card, at } = await foot({ sessions: [session("t1", { turn: 1 })], held });
  await card();
  host.state.terminals[0].turn = 2;
  assert.match(text(at("usage-t1")), /Not checked/, "and nothing is looking at it now");
});

test("a row that says Finished from a while ago isn't trusted, and opening the card during a look has it look again", async (test) => {
  let now = Date.now();
  test.mock.method(Date, "now", () => now);
  const { side, draw, card, at, cx, ran } = await foot({
      sessions: [session("t1"), session("t2")],
      held: { 1: 5e8, 2: 4e8 },
    }),
    looks = () => ran.filter(([what]) => what === "look").length,
    hide = () => {
      side.usage.cards.hide(cx);
      draw();
    };
  await card();
  assert.match(text(at("usage-t1")), /Finished/);
  hide();
  now += 3 * 3_600_000;
  const { exec } = host.state,
    waits = [];
  host.state.exec = async (node, args, ...more) => {
    if (args[1] === "look") await new Promise((resolve) => waits.push(resolve));
    return exec(node, args, ...more);
  };
  await card();
  assert.match(text(at("usage-t1")), /^t1\u00a0/, "nothing yet, where that will be");
  assert.equal(at("heavy-close-all"), null);
  hide();
  host.state.terminals[0].turn = 2;
  await card();
  waits[0]();
  await settle();
  assert.match(text(at("usage-t1")), /^t1\u00a0/, "the second look has it");
  waits[1]();
  await settle();
  assert.match(text(at("usage-t1")), /Finished/);
  assert.equal(looks(), 3);
});

test("a session Herdr never answers for doesn't hold up the rest", async () => {
  const { card, at, cx } = await foot({
      sessions: [session("t1"), session("t2")],
      held: { 1: 5e8, 2: 4e8 },
      hc: ([, address]) =>
        address === "t1" ? new Promise(() => {}) : Promise.resolve({ code: 0, stdout: '{"pid":2}', stderr: "" }),
    }),
    late = [];
  cx.timer.after = (_ms, fn) => late.push(fn);
  assert.match(text(await card()), /most RAMLeftover/);
  for (const fn of late) fn(cx);
  await settle();
  assert.deepEqual(rowsOf(at("ring-computer-inside")), ["t2Finished 3h ago381 MB"]);
});

test("an idle shell is done with too, and isn't counted among what Close finished would close", async () => {
  const shell = { ...session("t1"), program: { name: "pwsh", shell: true }, status: undefined },
    { card, at, ran } = await foot({
      sessions: [shell, session("t2"), session("t3")],
      held: { 1: 5e8, 2: 4e8, 3: 3e8 },
      hc: async ([what, address]) => ({
        code: 0,
        stderr: "",
        stdout: JSON.stringify(
          what === "read"
            ? { text: "PS C:\\shop>", complete: true }
            : {
                state: "live",
                pid: Number(address.slice(1)),
                foreground: { pid: 1, name: "pwsh.exe", argv: ["pwsh.exe"] },
              },
        ),
      }),
      shells: "runs 1 1\non 1 1\n1 0 -",
    });
  await card();
  assert.match(text(at("usage-t1")), /Nothing running/);
  assert.equal(text(at("heavy-close-all")), "Close 2 finished…");
  assert.deepEqual(
    ran.filter(([what]) => what === "look").map(([, asked]) => JSON.parse(asked).map(({ address }) => address)),
    [["t2", "t3"]],
  );
});

test("two or more that are done close together, through the sidebar's own Close finished", async () => {
  const sessions = ["t1", "t2", "t3"].map((address) => session(address, { turn: 4 })),
    { card, at, cx } = await foot({ sessions, stands: { t2: { why: "unpushed" } } });
  await card();
  const all = at("heavy-close-all");
  assert.equal(text(all), "Close 2 finished…");
  all.handlers.on_click({ position: { x: 9, y: 9 } }, cx);
  const [, { props: given }] = host.ran.at(-1);
  assert.deepEqual(
    given.finished.map(({ address, turn, why }) => [address, turn, why]),
    [
      ["t1", 4, null],
      ["t3", 4, null],
    ],
  );
  const one = await foot({ sessions, stands: { t2: { why: "unpushed" }, t3: { why: "edits" } } });
  await one.card();
  assert.equal(one.at("heavy-close-all"), null);
});

test("the × asks right under itself, takes the card out of the way for it, and a closed one keeps its row", async (test) => {
  const hq = { name: "Claude Code", key: "claude", agent: true },
    sessions = [
      session("t1", { status: "working" }),
      session("t2"),
      session("t3"),
      session("t4", { state: "live", program: hq, labels: { "tc.agent": "hq" } }),
    ],
    tabs = [
      { id: "x", name: "1" },
      { id: "y", name: "2" },
    ];
  const { card, at, cx } = await foot({
    sessions,
    spaces: [{ id: "s", name: "app", active: true, tabs }],
    panes: [
      { pane: "p1", tab: "x", terminal: "t2" },
      { pane: "p2", tab: "x" },
    ],
    held: { 1: 5e8, 2: 4e8, 3: 3e8, 4: 2e8 },
  });
  const press = async (id) => {
    host.ran = [];
    await card();
    const { handlers } = at(`usage-${id}-close`);
    handlers["on_mouse_down left"]({ bounds: { x: 300, y: 600, width: 20, height: 20 } }, cx);
    handlers.on_click({}, cx);
    const [[what, spec], ...more] = host.ran;
    assert.deepEqual([what, spec.mod, spec.props.under, more], ["openOverlay", "tc-ask", true, []]);
    assert.equal(at("ring-computer-inside"), null, "the card is gone");
    return [spec.props.close, spec.props.id];
  };
  await card();
  assert.ok(at("usage-t4"));
  assert.equal(at("usage-t4-close"), null, "HQ stays");
  for (const id of ["t1", "t2", "t3"])
    assert.deepEqual(await press(id), id === "t2" ? ["pane", "p1"] : ["session", id]);
  await card();
  // Its row stays while the card is up, so the next press hits what it was aimed at.
  host.state.terminals = host.state.terminals.filter((k) => k.address !== "t2");
  assert.deepEqual(
    rowsOf(at("ring-computer-inside")).map((row) => row.slice(0, 8)),
    ["t1Workin", "t2Closed", "t3Finish", "t4With H"],
  );
  assert.equal(at("usage-t2-close"), null);
});

test("the card says what the whole computer is doing, two bars a row, and leaves out what it can't say", async () => {
  const all = await foot({ vitals: {} }),
    words = text(await all.card());
  assert.match(
    words,
    /This computerCPU34%Your sessionsgit, bash9%Windows antivirusMsMpEng12%Google Chrome4%Spotify3%Everything else6%Down1\.2MB\/sPeak in 1m1\.2MB\/sUp40KB\/sPeak in 1m40KB\/sRAM63%In use20 of 32 GBGoogle Chrome3\.2 GBSwap2\.9 of 22 GBGPU9%Memory6\.4 of 32 GBHeat39°C56 WDisk521 GB free72%/,
  );
  const wide = (it, id) => style(find(it.at("ring-computer-inside"), `usage-bar-${id}`), "w");
  assert.equal(wide(all, "memory"), wide(all, "gpu"));

  const mac = await foot({
      vitals: { gpu: { used: 9, memory: { used: 2 * GB, total: null }, heat: null, watts: null } },
    }),
    said = text(await mac.card());
  assert.match(said, /This computerCPU.*GPU9%Memory2\.0 GBHeat–Disk/, "its line stays up once");
  assert.doesNotMatch(text(await mac.again()), /Heat|null/);

  const none = await foot({ vitals: { gpu: null, network: null } });
  assert.match(text(await none.card()), /This computerCPU.*Down–.*GPU–/);
  assert.doesNotMatch(text(await none.again()), /GPU|Down/);
  assert.equal(wide(none, "disk"), wide(none, "memory"), "and the disk is beside the memory then");

  const long = await foot({ vitals: { programs: [{ name: "Microsoft Defender Antivirus Service", cpu: 62 }] } });
  assert.match(text(await long.card()), /Microsoft Defender Antivirus Service62%/);
});

// Tommy, 12/28: "I don't like how the bottom left tooltips that CPU and RAM open their own things ... It should be one unit".
test("CPU and RAM are one thing to point at and to press, with one card, and going from one to the other over the gap changes nothing", async () => {
  for (const width of [480, 300]) {
    const { side, draw, at, looks, ran, cx } = await foot({ width, vitals: {} }),
      { cards } = side.usage,
      pair = at("ring-computer");
    for (const id of ["ring-cpu", "ring-memory"]) {
      const one = find(pair, id);
      assert.ok(one, `${id} is in it at ${width}`);
      assert.deepEqual(
        Object.keys(one.handlers ?? {}).filter((name) => /hover|click|mouse/.test(name)),
        [],
        `${id} is nothing of its own to point at`,
      );
      assert.equal(at(`row-${id}`), null);
    }
    assert.equal(label(pair), "CPU 23%, RAM 71%");
    at("row-ring-computer").handlers.on_hover(true, cx);
    pair.handlers.on_click({}, cx);
    draw();
    await settle();
    const opened = cards.openingOf("ring-computer"),
      before = [looks.length, ran.length];
    // All of it is one control, so what Herdr tells as the pointer goes over the gap is nothing at all, or the same one again.
    at("row-ring-computer").handlers.on_hover(true, cx);
    draw();
    await settle();
    assert.equal(cards.openingOf("ring-computer"), opened, "one opening");
    assert.deepEqual([looks.length, ran.length], before, "and nothing is asked again");
    assert.match(
      text(at("ring-computer-inside")),
      /^This computer.*CPU.*RAM.*Sessions using the most RAM.*Leftover programs/,
    );
    at("row-ring-limit").handlers.on_hover(true, cx);
    draw();
    assert.ok(at("ring-limit-inside") && !side.usage.isUp(), "Claude's is its own, and needs no readings");
  }
});

test("the readings go on only while the card is up, and the first is followed at once, since it can't say how fast", async () => {
  const { side, looks, tasks, card, cx } = await foot({
    vitals: (n) => (n === 1 ? { programs: null, cpu: null, network: null } : {}),
  });
  assert.equal(looks.length, 0, "none before it's opened");
  await card();
  assert.equal(looks.length, 2);
  side.usage.cards.hide(cx);
  for (const fn of tasks.splice(0)) fn(cx);
  await settle();
  assert.equal(looks.length, 2, "and none once it's gone");
});

test("the rings go by the card's fresher reading and draw anew only when they'd say something else", async (test) => {
  const { side, card, draw, cx } = await foot({ vitals: { cpu: 90 } });
  let drawn = 0;
  const count = { ...cx, notify: () => drawn++ },
    rings = () => side.usage.meters([]).map(({ used }) => used);
  await card();
  assert.deepEqual(rings(), [90, 63]);
  draw();
  side.usage.machine = { busy: 24, memory: 71 };
  side.usage.tell(count);
  assert.equal(drawn, 0, "the other reading changed, and none of it shows");
  const now = Date.now() + 16_000;
  test.mock.method(Date, "now", () => now);
  side.usage.tell(count);
  assert.equal(drawn, 1, "the card's is too old by now");
  assert.deepEqual(rings(), [24, 71]);
  draw();
  side.usage.tell(count);
  assert.equal(drawn, 1);
});

test("a ring glides to a new reading, but not while the card is up, which every frame would draw anew", async () => {
  const { side, card, draw } = await foot({ vitals: { cpu: 90 } });
  let glides = 0;
  side.usage.easing.at = (_id, to) => (glides++, to);
  draw();
  assert.ok(glides > 0);
  await card();
  glides = 0;
  side.usage.vitals = { ...side.usage.vitals, cpu: 20 };
  draw();
  assert.equal(glides, 0);
});

test("before the first reading everything has its room, a graphics card too", async () => {
  const { at, cx } = await foot({ vitals: {} });
  at("ring-computer").handlers.on_click({}, cx);
  assert.match(
    text(at("ring-computer-inside")),
    /CPU23%\u00a0+Down\u00a0Peak in 1m\u00a0Up\u00a0Peak in 1m\u00a0RAM71%In use\u00a0\u00a0Swap\u00a0GPU\u00a0\u00a0Memory\u00a0\u00a0Disk\u00a0\u00a0/,
  );
});

test("opened again soon, the card has its last numbers at once, dimmed, and an hour later it has bars", async (test) => {
  const { dress } = await loadMod("../shared/look.js"),
    dim = dress(theme()).dim,
    last = (ago) => ({ "vitals-2": JSON.stringify({ at: Date.now() - ago, ...VITALS }) });
  const opened = async (ago) => {
    const it = await foot({ vitals: {}, localStorage: last(ago) });
    it.at("ring-computer").handlers.on_click({}, it.cx);
    return it;
  };
  const soon = await opened(120_000),
    number = () => find(soon.at("ring-computer-inside"), "usage-bar-gpu-number");
  assert.match(text(soon.at("ring-computer-inside")), /CPU.*MsMpEng12%.*Down1\.2MB.*GPU9%\u00a0Memory6\.4 of 32 GB/);
  assert.equal(style(number(), "text_color"), dim);
  for (const fn of soon.tasks.splice(0)) fn(soon.cx);
  assert.match(text(soon.at("ring-computer-inside")), /This computer2m ago/);
  await settle();
  assert.notEqual(style(number(), "text_color"), dim);
  assert.doesNotMatch(text(soon.at("ring-computer-inside")), /ago(CPU)/);

  const later = await opened(3_600_000);
  assert.match(
    text(later.at("ring-computer-inside")),
    /GPU\u00a0\u00a0Memory\u00a0\u00a0Disk521 GB free72%/,
    "but a disk's room holds for a day",
  );
  for (const fn of later.tasks.splice(0)) fn(later.cx);
  assert.equal(
    findAll(later.at("ring-computer-inside"), (el) => /^usage-wait-.*-bars$/.test(el.elementId ?? "")).length > 0,
    true,
  );
});

test("more leftover programs than the last time move nothing: the last row says how many, and shows them", async () => {
  const left = [7, 8, 9].map((pid) => ({
      pid,
      at: Date.now() - 3 * 3_600_000,
      what: `p${pid}`,
      folder: "x",
      bytes: 1e6,
    })),
    { at, card, cx } = await foot({ left, localStorage: { leftovers: "2" } });
  const rows = () => findAll(at("ring-computer-inside"), (el) => /^leftover-\d+-\d+$/.test(el.elementId ?? "")).length;
  await card();
  assert.deepEqual([rows(), text(at("leftovers-more"))], [1, "Show 2 more"]);
  at("leftovers-more").handlers.on_click({}, cx);
  assert.deepEqual([rows(), at("leftovers-more")], [3, null]);
});

test("a leftover program says what it is, for how long and how much, and ends on a second press", async () => {
  const left = [
      { pid: 7, at: Date.now() - 3 * 3_600_000, what: "next dev", folder: "my-app", bytes: 1.2 * GB },
      { pid: 8, at: Date.now() - 20 * 60_000, what: "jq", folder: "herdr-app", bytes: 400_000 },
    ],
    { at, card, side, ran, cx, draw } = await foot({ left, ends: (which) => which.filter(({ pid }) => pid === 7) });
  const rows = () =>
      findAll(at("ring-computer-inside"), (el) => /^leftover-\d+-\d+$/.test(el.elementId ?? "")).map(text),
    press = (id) => at(id).handlers.on_click({}, cx);
  await card();
  assert.deepEqual(rows(), ["next devmy-app3h1.2 GB", "jqherdr-app20m0.4 MB"]);
  assert.match(text(at("leftover-all")), /End all 2/);
  assert.deepEqual(JSON.parse(ran.find(([what]) => what === "sweep")[1]), [["t1", "/code"]]);

  const one = `leftover-7-${left[0].at}-end`,
    real = Date.now;
  press(one);
  assert.equal(rows()[0], "next devmy-appPress again to end1.2 GB");
  press(one);
  assert.ok(!ran.some(([what]) => what === "end"), "a double click is one press");
  Date.now = () => real() + 1000;
  try {
    press(one);
  } finally {
    Date.now = real;
  }
  assert.match(rows()[0], /Ending…/);
  await settle();
  draw();
  assert.deepEqual(JSON.parse(ran.find(([what]) => what === "end")[2]), [{ pid: 7, at: left[0].at }]);
  assert.equal(rows()[0], "next devmy-appEnded1.2 GB", "its row stays, so nothing moves under the pointer");
  assert.equal(at(one), null);
  side.usage.cards.hide(cx);
  draw();
  at("ring-computer").handlers.on_click({}, cx);
  assert.deepEqual(rows(), ["jqherdr-app20m0.4 MB"], "gone the next time it opens");
});

test("the computer card warns about Windows consoles even with nothing to end, and End all skips them", async () => {
  const empty = await foot({ consoles: 51 });
  await empty.card();
  assert.match(text(empty.at("ring-computer-inside")), /Leftover programs51 hidden terminals open$/);
  assert.equal(empty.at("leftover-all"), null);

  const left = [7, 8].map((pid) => ({ pid, at: Date.now(), what: "vite", folder: "shop", bytes: 1000 }));
  const { at, card, cx, side, ran } = await foot({ left, consoles: 1234, localStorage: {} });
  await card();
  assert.match(text(at("ring-computer-inside")), /1,234 hidden terminals open/);
  assert.equal(at("leftover-all"), null);
  at("leftovers-more").handlers.on_click({}, cx);
  assert.match(text(at("ring-computer-inside")), /1,234 hidden terminals open/);
  at("leftover-all").handlers.on_click({}, cx);
  side.usage.leftovers.twice.armed.at -= 1000;
  at("leftover-all").handlers.on_click({}, cx);
  assert.deepEqual(
    JSON.parse(ran.find(([what]) => what === "end")[2]).map(({ pid }) => pid),
    [7, 8],
  );
});

test("one that wouldn't end, or that turned out to be somebody's, says it still runs", async () => {
  const left = [{ pid: 7, at: Date.now() - 3 * 3_600_000, what: "bash", folder: "x", bytes: 1e6 }],
    { at, card, side, cx } = await foot({ left, ends: () => [] });
  await card();
  side.usage.leftovers.end(left, cx);
  await settle();
  assert.match(text(at("ring-computer-inside")), /bashxStill running/);
});

test("one that's still there says why: when it ends, that somebody uses it, or that it may be at work", async () => {
  const now = Date.now(),
    of = (pid, ends, maybe) => ({ pid, at: now - 3 * 3_600_000, what: "vite", folder: "shop", bytes: GB, ends, maybe }),
    { at, card, ran, cx, side } = await foot({
      left: [of(7, now + 11.5 * 60_000), of(8, null), of(9, now - 5), of(10, undefined, true)],
      ends: (which) => which,
    });
  await card();
  assert.deepEqual(
    findAll(at("ring-computer-inside"), (el) => /^leftover-\d+-\d+$/.test(el.elementId ?? "")).map(text),
    ["viteshopends in 12m1.0 GB", "viteshopin use1.0 GB", "viteshopends in 1m1.0 GB", "viteshopmay be working1.0 GB"],
  );
  // Ending all takes neither the one in use nor the one that may be.
  assert.match(text(at("leftover-all")), /End all 2/);
  at("leftover-all").handlers.on_click({}, cx);
  side.usage.leftovers.twice.armed.at -= 1000;
  at("leftover-all").handlers.on_click({}, cx);
  assert.deepEqual(
    JSON.parse(ran.find(([what]) => what === "end")[2]).map(({ pid }) => pid),
    [7, 9],
  );
});

test("the card says quietly what ended by itself today, and not what did yesterday", async () => {
  const now = Date.now(),
    one = (what, at = now) => ({ at, what, folder: "x" });
  const said = async (ended) => {
    const { at, card } = await foot({ ended });
    await card();
    return at("leftovers-ended") && text(at("leftovers-ended"));
  };
  assert.equal(await said([]), null);
  assert.equal(await said([one("next dev", now - 24 * 3_600_000)]), null);
  assert.equal(await said([one("next dev")]), "1 ended by itself todaynext dev in x");
  assert.equal(
    await said([one("hc label"), one("vite"), one("hc label")]),
    "3 ended by themselves todayhc label in x ×2, vite in x",
  );
  assert.match(
    await said(Array.from({ length: 12 }, (_, i) => one(`script-${i}.mjs`))),
    /^12 ended by themselves todayscript-0\.mjs in x, .* and \d+ more$/,
  );
});

test("it looks a moment after a session ended, and never while the card is up", async () => {
  const sweeps = (ran) => ran.filter(([what]) => what === "sweep").length,
    two = [session("t1"), session("t2")];
  const { ran, later, card, side, cx } = await foot({ sessions: two });
  await later(1000);
  assert.equal(sweeps(ran), 0, "none ended");
  host.state.terminals = [];
  await later(2000); // Herdr is connecting again.
  host.state.terminals = [two[0], { ...two[1], program: { key: "shell" } }];
  await later(3000);
  await later(12_000);
  assert.equal(sweeps(ran), 0);
  await later(13_001);
  assert.equal(sweeps(ran), 1);
  await later(60_000);
  assert.equal(sweeps(ran), 1, "once for each");

  await card();
  const before = sweeps(ran);
  host.state.terminals = [];
  host.state.terminals = [{ ...two[0], program: { key: "shell" } }];
  await later(70_000);
  await later(90_000);
  assert.equal(sweeps(ran), before);
  side.usage.cards.hide(cx);
  await later(91_000);
  assert.equal(sweeps(ran), before + 1);
});

const inCard = (at, pattern) =>
  findAll(at("ring-computer-inside"), (el) => pattern.test(el.elementId ?? "")).map((el) => el.elementId);

test("sessions measured anew keep their places in an open card, so no press lands on another one", async () => {
  const held = { 1: 5e9, 2: 1e9 },
    { side, card, at, cx, draw } = await foot({ sessions: [session("t1"), session("t2")], held }),
    rows = () => inCard(at, /^usage-t\d$/);
  await card();
  assert.deepEqual(rows(), ["usage-t1", "usage-t2"]);
  side.usage.cards.hide(cx);
  draw();
  side.usage.heavy.held.at -= 120_000;
  held[2] = 9e9;
  at("ring-computer").handlers.on_click({}, cx);
  assert.deepEqual(rows(), ["usage-t1", "usage-t2"]);
  await settle();
  assert.deepEqual(rows(), ["usage-t1", "usage-t2"]);
  assert.match(text(at("usage-t2-held")), /8\.4 GB/);
  side.usage.cards.hide(cx);
  draw();
  await card();
  assert.deepEqual(rows(), ["usage-t2", "usage-t1"], "the next opening has them in order");
});

test("a part that can't be read once keeps its line and its last number, and the card says so", async () => {
  let gpu = VITALS.gpu;
  const { side, card, at, again, tasks, cx } = await foot({ vitals: () => ({ gpu }) });
  const next = async () => {
    for (const fn of tasks.splice(0)) fn(cx);
    await settle();
  };
  await card();
  gpu = null;
  await next();
  assert.match(text(at("ring-computer-inside")), /This computerCouldn't measure all of it.*GPU9%.*39°C/);
  await next();
  assert.match(text(at("ring-computer-inside")), /GPU–Memory–Heat–/);
  assert.match(text(at("ring-computer-inside")), /Couldn't measure all of it/, "for as long as it can't be read");
  assert.equal(side.usage.last.gpu, null, "twice in a row, and it's gone from the next opening");
  assert.doesNotMatch(text(await again()), /GPU/);
});

test("readings that stop coming are said once the last one is old, with its numbers dimmed", async () => {
  let vitals = {};
  const { side, card, at, tasks, cx } = await foot({ vitals: () => vitals });
  await card();
  host.state.exec = async () => ({ code: 1, stdout: "", stderr: "no" });
  side.usage.vitals.at -= 60_000;
  let drawn = 0;
  cx.notify = () => drawn++;
  for (const fn of tasks.splice(0)) fn(cx);
  await settle();
  assert.ok(drawn, "and the card draws for it by itself");
  assert.match(text(at("ring-computer-inside")), /This computerCouldn't measure all of it.*521 GB free/);
});

test("reading after reading, a speed keeps its unit and a program its place, and the next opening starts anew", async () => {
  let more = {
    programs: [
      ["node", 12],
      ["chrome", 4],
      ["Code", 3],
    ],
    network: { down: 1_240_000, up: 40_000 },
  };
  const { card, again, at, tasks, cx } = await foot({
      vitals: () => ({ ...more, programs: more.programs.map(([name, cpu]) => ({ name, cpu })) }),
    }),
    next = async (its) => {
      more = its;
      for (const fn of tasks.splice(0)) fn(cx);
      await settle();
      return text(at("ring-computer-inside"));
    };
  await card();
  const programs = [
      ["chrome", 9],
      ["Code", 5],
      ["node", 2],
    ],
    network = { down: 700_000, up: 40_000 };
  const said = await next({ programs, network });
  assert.match(said, /sessions.*%node2%chrome9%Code5%/);
  assert.match(said, /Down0\.7MB\/sPeak in 1m1\.2MB\/s/);
  assert.match(text(await again()), /chrome9%Code5%node2%Everything else9%Down700KB\/s/);
});

test("the last minute's CPU is there as the card opens, from what the rings read, and nothing is read for it", async () => {
  const { side, looks, card, at, cx } = await foot({ machine: { busy: 23, memory: 71 }, vitals: { cpu: 90 } }),
    drawn = (id) => kids(at(`usage-graph-${id}`)).length;
  assert.equal(looks.length, 0);
  assert.deepEqual(
    side.usage.past.map(({ cpu }) => cpu),
    [23],
  );
  at("ring-computer").handlers.on_click({}, cx);
  assert.deepEqual([drawn("cpu") > 0, drawn("down")], [true, 0]);
  side.usage.cards.hide(cx);
  await card();
  assert.ok(drawn("down"));
});

test("a part has one color in its ring, icon and bar or graph, no two the same, and amber is only what runs high", async () => {
  const { dress } = await loadMod("../shared/look.js"),
    // The terminal's own, since the tests' theme has only names, which don't mix.
    ours = Object.assign(Object.create(theme()), {
      ansi2: "#879a39",
      ansi3: "#d0a215",
      ansi4: "#4385be",
      ansi5: "#ce5d97",
      ansi6: "#3aa99f",
    }),
    t = dress(ours);
  const colors = async (cpu) => {
    const { at, card } = await foot({ theme: ours, machine: { busy: cpu, memory: 40 }, vitals: { cpu } }),
      painted = [],
      { paint_path } = globalThis.window;
    await card();
    globalThis.window.paint_path = (path, fill) => {
      painted.push(fill);
      return paint_path.call(globalThis.window, path, fill);
    };
    try {
      at("usage-graph-cpu");
    } finally {
      globalThis.window.paint_path = paint_path;
    }
    const ring = (id) => style(kids(at(`meter-${id}`)).at(-1), "text_color"),
      fill = (id) => style(at(`usage-fill-${id}`), "bg");
    return { ring, fill, painted };
  };
  const calm = await colors(34);
  assert.equal(calm.ring("memory"), calm.fill("memory"));
  assert.ok(calm.painted.filter((fill) => fill === calm.ring("cpu")).length > 1, "its ring, and its newest column");
  const all = [calm.ring("cpu"), ...["memory", "gpu", "disk"].map(calm.fill)];
  assert.equal(new Set(all).size, 4);
  for (const color of [t.nearly_full, t.error, t.link, t.muted]) assert.ok(!all.includes(color));
  const high = await colors(90);
  assert.equal(high.ring("cpu"), t.nearly_full);
  assert.ok(high.painted.filter((fill) => fill === t.nearly_full).length > 1);
});

test("the disk warns by the room that's left and not by its share, and says what the agents' files take", async () => {
  const { dress } = await loadMod("../shared/look.js"),
    t = dress(theme());
  const disk = async (free, more) => {
    const it = await foot({ vitals: { disk: { free: free * GB, total: 1862 * GB, ...more } } });
    const words = text(await it.card()),
      beside = findAll(
        it.at("ring-computer-inside"),
        (el) => style(el, "text_color") && /^\d+ GB free$/.test(text(el)),
      ).at(-1);
    return { words, fill: style(it.at("usage-fill-disk"), "bg"), free: style(beside, "text_color") };
  };
  const roomy = await disk(128, { ours: 470 * GB, week: 12 * GB });
  assert.match(roomy.words, /Disk128 GB free93%Agents' files470 GBPast week\+12 GB/);
  assert.ok(![t.nearly_full, t.error].includes(roomy.fill));
  const looks = async (free) => {
    const { fill, free: words } = await disk(free);
    return [fill, words];
  };
  assert.equal(roomy.free, t.dim);
  assert.deepEqual(await looks(29), [t.nearly_full, t.nearly_full_words]);
  assert.deepEqual(await looks(14), [t.error, t.error_words]);
  assert.match((await disk(521, { ours: 200 * GB, week: -31 * GB })).words, /Agents' files200 GBPast week−31 GB/);
  // Before there's a week to compare with, and on a computer nothing was counted on.
  assert.match((await disk(521, { ours: 200 * GB, week: null })).words, /Agents' files200 GB(?!Past week)/);
  assert.doesNotMatch((await disk(521)).words, /Agents|null|undefined/);
});

test("a last reading without its RAM or its list of programs leaves neither out nor says undefined", async () => {
  const last = JSON.stringify({ at: Date.now() - 120_000, ...VITALS, ram: null, most: null }),
    { at, cx, card } = await foot({ vitals: {}, localStorage: { "vitals-2": last } });
  at("ring-computer").handlers.on_click({}, cx);
  assert.doesNotMatch(text(at("ring-computer-inside")), /undefined/);
  await card();
  assert.match(text(at("ring-computer-inside")), /In use20 of 32 GB/);
});

test("the most in the last minute is said in the speed's own unit, and the rings' reading moves no network graph", async () => {
  const { side, card } = await foot({ vitals: {} });
  await card();
  const now = Date.now(),
    usage = side.usage,
    reading = (ago, down) => ({ from: now - ago - 2000, at: now - ago, cpu: 5, down, up: 0 });
  usage.units.down = "MB/s";
  usage.past = [reading(6000, 700_000), reading(4000, 700_000)];
  const { graphs } = usage.shown(now);
  assert.deepEqual(graphs.peaks.down, { n: "0.7", unit: "MB/s" });
  usage.past.push({ from: now - 10_000, at: now, cpu: 40, rough: true });
  assert.deepEqual(usage.shown(now).graphs.down, graphs.down);
});

test("a graphics card that doesn't tell its memory has no line for it, and a cut program's name has a tooltip", async () => {
  const { side, card } = await foot({
    vitals: {
      gpu: { ...VITALS.gpu, memory: null },
      programs: [{ name: "Microsoft Defender Antivirus Service for the whole computer", file: "x", cpu: 9 }],
    },
  });
  assert.match(text(await card()), /GPU9%Heat39°C/);
  assert.ok(side.motion.tips.needs.get("usage-program-0") > 300);
});

test("with only the list of programs failing, the card says so once the last one is old", async () => {
  let more = {};
  const { side, card, at, tasks, cx } = await foot({ vitals: () => more });
  await card();
  more = { programs: null, network: null, own: null, most: null };
  side.usage.vitals.at -= 60_000;
  for (const fn of tasks.splice(0)) fn(cx);
  await settle();
  assert.match(text(at("ring-computer-inside")), /This computerCouldn't measure all of it.*MsMpEng12%/);
});

test("an open card lists a session that started since under the ones it had, and keeps those dimmed when it can't measure", async () => {
  const sessions = [session("t1"), session("t2")],
    held = { 1: 1e9 },
    { side, card, at, cx, draw } = await foot({ sessions, held }),
    rows = () => inCard(at, /^usage-t\d$/);
  const reopen = async () => {
    side.usage.cards.hide(cx);
    draw();
    side.usage.heavy.held.at -= 120_000;
    return card();
  };
  await card();
  assert.deepEqual(rows(), ["usage-t1"]);
  held[2] = 9e9;
  await reopen();
  assert.deepEqual(rows(), ["usage-t1", "usage-t2"]);
  const { exec } = host.state;
  host.state.exec = (command, args, ...more) =>
    args[1] === "closer" ? Promise.resolve({ code: 1, stdout: "", stderr: "no" }) : exec(command, args, ...more);
  await reopen();
  assert.deepEqual(rows(), ["usage-t2", "usage-t1"]);
  assert.equal(style(at("usage-t2-held"), "text_color"), theme().dim);
});

test("a computer's first opening has room for one leftover program, and none it doesn't show is ended with the rest", async () => {
  const left = [7, 8].map((pid) => ({ pid, at: Date.now(), what: `p${pid}`, folder: "x", bytes: 1e6 })),
    { at, card, cx } = await foot({ left, ended: [{ at: Date.now(), what: "vite", folder: "x" }], localStorage: {} });
  await card();
  assert.deepEqual(inCard(at, /^leftover-\d+-\d+$|^leftovers-(?:ended|more)$|^leftover-all$/), ["leftovers-more"]);
  assert.equal(text(at("leftovers-more")), "Show 2");
  at("leftovers-more").handlers.on_click({}, cx);
  assert.match(text(at("leftover-all")), /End all 2/);
});

test("each part's name is beside it, read once a day as the card opens, and one that's missing says nothing", async () => {
  const parts = { cpu: "Ryzen 7 7800X3D", gpu: "RTX 5090", ram: "32 GB", disk: "990 PRO 2TB" },
    { named, card, again, at } = await foot({ vitals: {}, parts });
  assert.equal(named.length, 0, "nothing before it's opened");
  await card();
  const says = text(at("ring-computer-inside"));
  assert.match(says, /CPURyzen 7 7800X3D34%/);
  assert.match(says, /RAM32 GB63%In use20 GBGoogle/, "how much there is isn't said twice");
  assert.match(says, /GPU9%RTX 5090Memory6\.4 of 32 GB.*Disk990 PRO 2TB,521 GB free72%/);
  await again();
  assert.equal(named.length, 1);

  const kept = JSON.stringify({ ...parts, at: Date.now() - 25 * 3_600_000 }),
    later = await foot({ vitals: {}, parts: { cpu: "Core Ultra 9 285K" }, localStorage: { parts: kept } });
  assert.match(
    text(await later.card()),
    /CPUCore Ultra 9 285K34%.*GPU9%RTX 5090/,
    "a new one, and what it didn't find stays",
  );

  const none = await foot({ vitals: {}, parts: null });
  assert.match(text(await none.card()), /CPU34%.*RAM63%In use20 of 32 GB.*GPU9%\u00a0Memory.*Disk521 GB free/);
  await none.again();
  assert.equal(none.named.length, 2, "a try that failed is made again");
});

test("a long part's name has a line of its own, whole", async () => {
  const { card } = await foot({ vitals: {}, parts: { gpu: "RTX 4070 Ti SUPER" } });
  assert.match(text(await card()), /GPU9%RTX 4070 Ti SUPERMemory6\.4/);
});

test("with nothing at work but the sessions, the card says that", async () => {
  const { card } = await foot({ vitals: { programs: [] } });
  assert.match(text(await card()), /Your sessionsgit, bash9%Nothing else over 1%\u00a0*Everything else25%/);
});

test("the sessions' line names as many of their programs as fit", async () => {
  const of = ["customer-email-verification-runner", "node", "git"].map((name) => ({ name, cpu: 3 })),
    { card } = await foot({ vitals: { own: { cpu: 9, of: [of[1], of[0], of[2]] } } });
  assert.match(text(await card()), /Your sessionsnode9%/);
});

test("the busiest line is brighter wherever it stands, and none is while nothing uses much", async () => {
  const { dress } = await loadMod("../shared/look.js"),
    bright = dress(theme()).foreground;
  const lit = async (vitals) => {
    const { card, at } = await foot({ vitals });
    await card();
    return ["own", 0, 1, 2, "rest"].filter((id) => style(at(`usage-program-${id}`), "text_color") === bright);
  };
  assert.deepEqual(await lit({}), [0]);
  assert.deepEqual(await lit({ own: { cpu: 30, of: [] }, cpu: 90 }), ["own"]);
  assert.deepEqual(await lit({ programs: [{ name: "Spotify", file: "Spotify", cpu: 4 }] }), []);
});

test("Analytics records both windows from HQ's account together", async () => {
  const written = [];
  await foot({
    sessions: [
      session("t1", { labels: { limits: `5h:100:${hours(4)} 7d:60:${hours(40)}` } }),
      session("t2", {
        labels: { "tc.agent": "hq", "tc.account": "claude2", limits: `5h:23:${hours(1)} 7d:3:${hours(80)}` },
      }),
    ],
    writeTextFile: async (path, text) => {
      if (path.includes("/analytics/limits/")) written.push(JSON.parse(text));
    },
  });
  assert.deepEqual(
    written.map(({ used, account }) => [used, account]),
    [
      [23, "claude2"],
      [3, "claude2"],
    ],
  );
});

test("each limit is noted for Analytics as it changes, and by one window only", async () => {
  const written = [],
    resets = [hours(2), hours(80)],
    // What a window left behind is there for the next one.
    at = (first) =>
      foot({
        localStorage: { "limits-noted": globalThis.localStorage?.getItem("limits-noted") ?? "null" },
        sessions: [session("t1", { labels: { limits: `5h:${first}:${resets[0]} 7d:62:${resets[1]}` } })],
        writeTextFile: async (path, text) => {
          if (path.includes("/analytics/limits/")) written.push(JSON.parse(text));
        },
      });
  globalThis.localStorage?.removeItem("limits-noted");
  const { later } = await at(41);
  await later(11_000);
  assert.deepEqual(
    written.map(({ window, used }) => [window, used]),
    [
      ["5h", 41],
      ["7d", 62],
    ],
  );
  await at(41);
  assert.equal(written.length, 2, "another window");
  await at(43);
  assert.deepEqual(
    written.slice(2).map(({ window, used }) => [window, used]),
    [["5h", 43]],
  );
});

test("every word at the sidebar's foot reads right on the ground of any season and hour, and each ring shows, in light and in dark", async () => {
  const { readFileSync } = await import("node:fs"),
    { dress, contrast, isDark, mix, onGround, plainOf } = await import("../../shared/look.js"), // The one the panel has.
    { sceneOf } = await loadMod("tc-side/hills-scene.js"),
    { METERS, Usage, colorOf } = await loadMod("tc-side/usage-foot.js");
  // A color's hue, and how much of it there is.
  const hueOf = (color) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255),
      [most, least] = [Math.max(r, g, b), Math.min(r, g, b)],
      by = most - least || 1,
      hue = most === r ? (g - b) / by : most === g ? 2 + (b - r) / by : 4 + (r - g) / by;
    return { hue: (hue * 60 + 360) % 360, much: (most - least) / (1 - Math.abs(most + least - 1) || 1) };
  };
  for (const name of ["tidy-dark", "tidy-light"]) {
    const { background, ansi, colors } = JSON.parse(
        readFileSync(new URL(`../../themes/${name}.json`, import.meta.url), "utf8"),
      ),
      t = dress({ background, ...Object.fromEntries(ansi.map((color, i) => [`ansi${i}`, color])), ...colors });
    for (const month of [0, 3, 6, 9])
      for (let hour = 0; hour < 24; hour += 1.5) {
        const { foot } = sceneOf({
            wide: 116,
            now: new Date(2027, month, 12, 0, hour * 60).getTime(),
            dark: isDark(t),
            shipped: 0,
          }),
          on = onGround(t, foot),
          at = `${name}, month ${month}, ${hour}:00`;
        for (const word of ["dim", "muted", "foreground", "nearly_full_words"])
          assert.ok(contrast(on[word], foot) >= 4.5, `${at}, ${word}: ${contrast(on[word], foot)}`);
        const bar = Usage.prototype.number.call({ tried: false }, on, { id: "cpu", used: null }, 14);
        assert.ok(contrast(style(kids(bar)[0], "bg"), foot) >= 3, `${at}, CPU placeholder`);
        for (const { id, color } of METERS)
          if (color) {
            const ring = colorOf(on, { color });
            assert.ok(contrast(ring, foot) >= 3, `${at}, the ring of ${id}: ${contrast(ring, foot)}`);
            const [was, is] = [hueOf(colorOf(t, { color })), hueOf(ring)],
              turned = Math.abs(((is.hue - was.hue + 540) % 360) - 180);
            assert.ok(turned < 24 && is.much > 0.3, `${at}, the ring of ${id} has its color: ${ring}`);
            // At night in a dark sidebar it hardly has to change, and a neon one would be the first thing you see there.
            if (hour < 4 && isDark(t))
              assert.ok(is.much < was.much + 0.25, `${at}, the ring of ${id} is calm: ${ring}`);
          }
        assert.ok(contrast(on.nearly_full, foot) >= 3, `${at}, a ring that's nearly full`);
        // What the pointer lights up, and presses.
        for (const role of ["hover", "pressed"]) {
          const lit = mix(foot, on[role].slice(0, 7), Number.parseInt(on[role].slice(7), 16) / 255);
          assert.ok(contrast(on.foreground, lit) >= 4.5, `${at}, words on ${role}: ${contrast(on.foreground, lit)}`);
          assert.ok(contrast(lit, foot) >= 1.1, `${at}, ${role} shows: ${contrast(lit, foot)}`);
          if (role === "hover")
            for (const { color } of METERS)
              if (color) assert.ok(contrast(colorOf(on, { color }), lit) >= 2.95, `${at}, a ring the pointer is on`);
        }
        assert.equal(plainOf(on), t, "what opens over it has the theme's own colors");
      }
  }
});

test("the meadow under the numbers is a picture that's kept: it's drawn again for its color, its season and its width, and for no number", async (t) => {
  const { tell } = await import("../../shared/tell.js"),
    told = [],
    machine = { busy: 23, memory: 71 },
    { side, draw, cx, tasks, later } = await foot({ width: 455, machine }),
    shapes = () => findAll(draw(), (n) => n.calls?.length).length,
    before = shapes();
  t.after(() => tell("tc.hills.ground", null));
  tell("tc.hills.ground", "#86a352");
  // Only a handle, as Herdr gives one, so what's counted is the foot's own.
  cx.new = (View, props) => {
    const view = new View();
    view.init(props, cx);
    return { view };
  };
  cx.notify = (entity) => told.push(entity);
  const settles = () => {
    told.length = 0;
    draw();
    while (tasks.length) tasks.shift()(cx);
    return told.filter((entity) => entity && entity === side.views.views.get("hills-meadow")?.entity).length;
  };
  settles();
  const own = side.views.views.get("hills-meadow");
  assert.ok(own, "it's a view of its own");
  own.entity.view.render(cx); // As Herdr does, since one that never drew isn't told.
  // The ground's own box and its color, which were there before, and the box the picture is in.
  assert.ok(shapes() - before <= 3, `${before}, and ${shapes()} on the ground`);
  settles();
  const again = () => {
    const times = settles();
    own.entity.view.render(cx);
    return times;
  };
  const words = () =>
    JSON.stringify(
      findAll(draw(), (el) => typeof el === "string" || /\d%/.test(String(kids(el)))).map((el) => String(kids(el))),
    );
  const was = words();
  Object.assign(machine, { busy: 64, memory: 38 });
  await later(60_000);
  assert.notEqual(words(), was, "the numbers changed");
  assert.equal(again(), 0, "another number");
  tell("tc.hills.ground", "#54763a");
  assert.equal(again(), 1, "another color of the ground");
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2027, 9, 20, 12) });
  assert.equal(again() >= 1, true, "another season");
  t.mock.timers.reset();
  again();
  host.state.layout.children[0].size.px = 500;
  assert.equal(again(), 1, "another width");
  assert.equal(again(), 0, "and nothing more");
});
