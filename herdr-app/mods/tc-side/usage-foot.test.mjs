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
const rowsOf = (card) => findAll(card, (el) => /^usage-t\d$/.test(el.elementId ?? "")).map(text);
const settle = async () => {
  for (let i = 0; i < 20; i++) await new Promise((resolve) => setImmediate(resolve));
};
const label = (el) => style(el, "accessibility_label");
const hours = (n) => Math.round((Date.now() + n * 3_600_000) / 1000);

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
    exec: async (command, [, what, ...args]) => {
      if (command === "powershell.exe") return { code: 0, stderr: "", stdout: shells };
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
  const card = async () => {
    at("usage").handlers.on_click({}, cx);
    draw();
    await settle();
    return at("usage-inside");
  };
  return { side, draw, at, card, ran, later, cx };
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

test("folded there's one, for what's furthest over where something runs high", async () => {
  const folded = (machine) => metersOf({ width: 48, machine });
  assert.deepEqual(await folded({ busy: 23, memory: 71 }), ["limit"]);
  assert.deepEqual(await folded({ busy: 83, memory: 97 }), ["memory high"]);
});

test("the computer's name is cut before the meters are, then goes, and its tooltip has it", async () => {
  const button = async (width) => {
    const el = (await foot({ width })).at("sheet-machines");
    return [text(el), findAll(el, (one) => /chevron-down/.test(one.arg ?? "")).length];
  };
  assert.deepEqual(await button(430), ["This computer", 1]);
  assert.deepEqual(await button(240), ["This computer", 0]);
  assert.deepEqual(await button(160), ["", 0]);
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
  assert.deepEqual(rowsOf(it), [
    "t5Finished 3h ago14 GB",
    "t2Working2.8 GB",
    "t6Finished 3h ago0.6 GB",
    "t1Finished 3h ago0.5 GB",
    "t4Finished 3h ago0.4 GB",
  ]);
  assert.deepEqual(
    ran.find(([what]) => what === "closer"),
    ["closer", "1", "2", "3", "4", "5", "6"],
    "and not one on another computer",
  );
});

test("a limit on its way to run out says when, and one that's used up closes the ring", async (test) => {
  const noon = new Date().setHours(12, 0, 0, 0); // Near midnight the line names the day too.
  test.mock.method(Date, "now", () => noon);
  const { card } = await foot({ sessions: [session("t1", { labels: { limits: `5h:70:${hours(3)}` } })] });
  assert.match(text(await card()), /5 hours70%usedResets in 3hOn pace to run out \d+:\d\d[ap]m/);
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
  assert.deepEqual(await metersOf({ sessions: bare }), ["cpu", "memory"]);
});

test("a window reads what another one has read, reads nothing while it can't be seen, and asks at once when it can again", async () => {
  const shares = await foot({ kept: { at: Date.now() - 2000, busy: 55, memory: 60 } });
  assert.deepEqual(shares.ran, []);
  assert.equal(label(shares.at("usage")), "Claude 62%, CPU 55%, RAM 60%");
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
  assert.equal(label(at("usage")), "Claude 62%, CPU not known, RAM not known");
  assert.match(text(await card()), /5 hours41%.*Couldn't read CPU and RAM.*Couldn't measure the sessions$/);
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
  side.usage.heavy.held.at -= 61_000;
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
  assert.match(label(at("usage")), /CPU 23%/);
  await later(90_000);
  assert.match(label(at("usage")), /CPU not known/);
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
  assert.match(text(at("usage-t1")), /Checking…/);
  assert.equal(at("heavy-close-all"), null);
  hide();
  host.state.terminals[0].turn = 2;
  await card();
  waits[0]();
  await settle();
  assert.match(text(at("usage-t1")), /Checking…/, "the second look has it");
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
  assert.match(text(await card()), /Measuring each session/);
  for (const fn of late) fn(cx);
  await settle();
  assert.deepEqual(rowsOf(at("usage-inside")), ["t2Finished 3h ago0.4 GB"]);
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
  assert.match(text(at("usage-t1")), /Idle/);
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

test("the × ends a session at rest only on a second press, and asks where that ends work", async (test) => {
  const sessions = [session("t1", { status: "working" }), session("t2"), session("t3")],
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
    held: { 1: 5e8, 2: 4e8, 3: 3e8 },
  });
  let now = Date.now();
  test.mock.method(Date, "now", () => now);
  const press = (id, after = 500) => {
    now += after;
    host.ran = [];
    at(`usage-${id}-close`).handlers.on_click({}, cx);
    return host.ran.map(([what, args]) => (what === "openOverlay" ? args.props : [what, args]));
  };
  await card();
  assert.deepEqual(press("t2"), []);
  assert.match(text(at("usage-t2")), /Press again to close/);
  assert.deepEqual(press("t2", 100), [], "a double click is one slip");
  assert.deepEqual(press("t3"), [], "another's × starts over");
  assert.deepEqual(press("t2"), []);
  assert.deepEqual(press("t2"), [["pane.close", { pane: "p1" }]]);
  press("t3");
  assert.deepEqual(press("t3"), [["terminal.kill", { terminal: "t3" }]], "one with no tab too");
  // Its row stays while the card is up, so the next press hits what it was aimed at.
  host.state.terminals = host.state.terminals.filter((k) => k.address !== "t2");
  assert.deepEqual(
    rowsOf(at("usage-inside")).map((row) => row.slice(0, 8)),
    ["t1Workin", "t2Closed", "t3Finish"],
  );
  assert.equal(at("usage-t2-close"), null);
  assert.deepEqual(press("t1"), [{ close: "session", id: "t1" }]);
});

test("a first press says again what closing would lose, and never ends a shell that's alone in its space", async (test) => {
  let now = Date.now();
  test.mock.method(Date, "now", () => now);
  const { card, at, cx } = await foot({
    sessions: [
      session("t1"),
      session("t2", { program: { name: "PowerShell", key: "pwsh", shell: true }, status: undefined }),
    ],
    stands: { t1: { why: "unpushed" }, t2: { why: "unsure" } },
    spaces: [
      {
        id: "s",
        name: "app",
        active: true,
        tabs: [
          { id: "x", name: "1" },
          { id: "w", name: "2" },
        ],
      },
      { id: "r", name: "one", tabs: [{ id: "y", name: "1" }] },
    ],
    panes: [
      { pane: "p1", tab: "x", terminal: "t1" },
      { pane: "p2", tab: "y", terminal: "t2", program: { name: "PowerShell", key: "pwsh", shell: true } },
    ],
    held: { 1: 5e8, 2: 4e8 },
  });
  const press = (id) => {
    now += 500;
    host.ran = [];
    at(`usage-${id}-close`).handlers.on_click({}, cx);
    return host.ran;
  };
  await card();
  assert.deepEqual(press("t1"), []);
  assert.match(text(at("usage-t1")), /Not pushed\. Close anyway\?$/);
  assert.deepEqual(press("t2"), []);
  assert.match(text(at("usage-t2")), /Can't tell\. Close anyway\?$/);
  assert.match(JSON.stringify(press("t2")), /look=tab y/);
});
