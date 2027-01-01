import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { appendFileSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  host,
  loadMod,
  find,
  findAll,
  kids,
  seen as visible,
  style,
  text as drawn,
  theme,
  focus_handle,
  nested,
} from "../../test/fake-host.mjs";
import { tempFolder } from "../../test/temp-folder.mjs";
import { until } from "../../test/patience.mjs";

// What is drawn, with the space that keeps a name and its words apart as a plain one.
export const text = (el) => drawn(el).replaceAll("\u00a0", " "),
  seen = (el) => visible(el).replaceAll("\u00a0", " ");
export const { NEXT, NO_FILL } = await loadMod("../shared/motion.js"),
  { textPx } = await loadMod("../shared/lines.js"),
  { ROW, TEXT } = await loadMod("../shared/look.js"),
  { SEARCH } = await loadMod("../shared/search.js"),
  { nameOfAsked } = await loadMod("../shared/one-box.js"),
  { nextAt, stillDown, writeDown } = await loadMod("../shared/written-down.js"),
  { heardOf } = await loadMod("../shared/home-data.js"),
  { lightNow } = await loadMod("../shared/window-light.js");
export const HOME = "/fake/home",
  BOARD = `${HOME}/.local/state/hq/board.md`,
  PICKS = `${HOME}/.claude/plans/picks.md`;
export const claude = { name: "Claude Code", key: "claude", agent: true };
export const hq = { address: "t1", state: "live", program: claude, labels: { "tc.agent": "hq" } };
export const board = `## Needs you
- 9. hq: save the rule (pick a: yes).
- 10. nav-menu: menu look (a, pick: three sections / b: one list). In ~/.claude/plans/picks.md.
`;
export const needs = [
  { path: PICKS, title: "Picks", ask: "Pick a look.", at: Date.now() },
  { path: `${HOME}/.claude/plans/audit.md`, title: "Audit", ask: "Choose.", at: Date.now() - 1000 },
];
// As if the pointer had been on a row long enough for its card to open.
export const rested = (...parts) => {
  for (const { cards } of parts.filter(Boolean)) cards.warm = Boolean(cards.on);
};
// The panel opened last. An answered question leaves the list, so `went` is what its row says on its way out, or "" for one
// that still waits, and `reopen` is a press on it there.
export let latest;
export const setLatest = (panel) => {
  latest = panel;
};
export function asked(id) {
  const { inbox } = latest;
  inbox.rows(theme(), 362);
  return inbox
    .answers()
    .groups.flatMap((group) => group.asks.map((ask) => ({ inbox, group, ask, answer: inbox.answering.answer(ask) })))
    .find(({ ask }) => [ask.id, `${ask.path}-${ask.key}`].includes(id));
}
export const went = (id) => {
  const { inbox, group, ask, answer } = asked(id) ?? {};
  return answer?.sent ? seen(inbox.question(theme(), group, ask, 308, answer)) : "";
};
export const reopen = (id, cx) => {
  const { inbox, group, ask, answer } = asked(id);
  find(inbox.question(theme(), group, ask, 308, answer), `question-row-${id}`).handlers.on_click({}, cx);
};
export async function open({ files = { [BOARD]: board, [PICKS]: "# Picks" }, ...state } = {}) {
  for (const one of Object.values(globalThis[Symbol.for("tc.typing")] ?? {})) one.box = one.left = null; // What the test before was typing.
  globalThis[Symbol.for("tc.side.picks")]?.splice(0); // And what it had just picked.
  host.reset({
    terminals: [hq],
    agents: [{ address: "t1", pane: "p1" }],
    shared: { "tc.docs.needs": needs },
    readTextFile: async (path) => files[path] ?? null,
    ...state,
    // These screens have a healthy, empty GitHub list. The fake host otherwise fails every helper call.
    localStorage: {
      reviews: JSON.stringify({
        asked: Date.now(),
        hosts: { "git.example.org": { at: Date.now(), reviews: [], total: 0, own: [] } },
      }),
      ...state.localStorage,
    },
  });
  const ticks = [],
    cx = {
      new: (View, props) => nested(View, props, cx),
      focus_handle,
      redraws: 0,
      after: [],
      timer: {
        every: (_ms, fn) => ticks.push(fn),
        after: (ms, fn) => cx.after.push(Object.assign((...of) => fn(...of), { ms })),
      },
      frames() {
        for (const fn of cx.after.filter(({ ms }) => ms === NEXT)) {
          cx.after.splice(cx.after.indexOf(fn), 1);
          fn(cx);
        }
      },
      notify(row) {
        if (!row) cx.redraws++;
      },
      stop_propagation() {},
      // Herdr throws on one below 0.
      sleep: async (ms) => {
        assert.ok(ms >= 0, `a wait of ${ms}`);
        await new Promise((done) => ms > 100 || setImmediate(done));
      },
      spawn: (fn) => fn(cx),
    };
  const sections = (latest = await panel(cx, true));
  await sections.load(cx);
  const rows = () => sections.rows(theme(), 362);
  const row = (id) => find({ children: rows() }, id),
    rest = (id) => {
      row(`row-${id}`).handlers.on_hover(true, cx);
      rested(sections.inbox, sections.under);
      return row(`${id}-inside`);
    };
  return {
    sections,
    cx,
    rows,
    tick: () => ticks.forEach((t) => t(cx)),
    ids: () => rows().map((r) => r.elementId),
    row,
    rest,
  };
}
// Inbox and the sections under the agents as one list, from the top of the sidebar down.
export const panelCode = async () => [await loadMod("tc-side/inbox.js"), await loadMod("tc-side/sections.js")];
// Node never lets go of a copy of the code, and one for every page this file opens came to more than a test file may take. So the first page of
// each test is on the same copy, and any after it on a copy of its own, as after a reload, which has only what was saved.
export const shared = await panelCode();
export let next = shared,
  always = null;
beforeEach(() => (next = shared));
// For a test that opens a page many times over and means no reload by it: all of them are on that copy.
export function oneCopy(t) {
  always = shared;
  t.after(() => (always = null));
}
export async function nextCode() {
  const code = always ?? next ?? (await panelCode());
  next = null;
  return code;
}
export async function panel(cx, persist) {
  const [{ Inbox }, { Sections }] = await nextCode(),
    inbox = new Inbox(cx, persist),
    sections = new Sections(cx, persist);
  return {
    inbox,
    under: sections,
    answering: inbox.answering,
    load: async (cx) => {
      await inbox.load(cx);
      await sections.log.load(cx);
    },
    rows: (t, width) => {
      const rows = inbox.rows(t, width);
      return [inbox.heading(t, width), ...inbox.top, ...rows, ...sections.rows(t, width)];
    },
  };
}
// Inbox's heading, which is there with nothing under it too.
export const EMPTY = ["section-answer"];
// A click, and the two frames after which what it picked is kept or its Send goes. `tap` is the click alone.
export const tap = (el, cx) => el.handlers.on_click({}, cx),
  click = (el, cx) => {
    tap(el, cx);
    cx?.frames?.();
  };
export const answerHQ = (more = {}) => {
  const sent = [];
  return open({
    hc: async (args) => {
      sent.push(args);
      return { code: 0, stdout: "", stderr: "" };
    },
    ...more,
  }).then((page) => ({ ...page, sent }));
};
export const settle = () => new Promise((resolve) => setImmediate(resolve));
// The box for your own words, and typing in it as Herdr has it: the words change, then the mod hears of it. Enter puts its
// line in before it says so.
export const ownBox = (inbox = latest.inbox) => inbox.own.input;
export function type(words, cx, inbox = latest.inbox) {
  const box = ownBox(inbox);
  box.listeners.focus({}, cx);
  box.set_value(words);
  box.set_selected_range({ start: words.length, end: words.length });
  box.listeners.change({}, cx);
}
export function enter(cx, { shift = false, inbox = latest.inbox } = {}) {
  inbox.rows(theme(), 362);
  type(`${ownBox(inbox).value()}\n`, cx, inbox);
  ownBox(inbox).listeners.submit({ shift }, cx);
  cx.frames?.();
}
export const unfold = (row, id, cx, inbox = latest.inbox) => {
  click(row(`question-row-${id}`), cx);
  inbox.write(cx);
};
export const boardSaid = () =>
  Object.values(host.state.shared["tc.side.answers"]?.said ?? {}).map(({ pick, note, sent }) => [
    pick,
    note,
    Boolean(sent),
  ]);
// What you wrote and haven't sent is never dropped or out of sight, whatever HQ does with its line.
export const plain = "## Needs you\n- 10. nav-menu: menu look (a, pick: three sections / b: one list).\n";
export const lines = (...asks) => `## Needs you\n${asks.map((ask) => `- ${ask}.\n`).join("")}`,
  MENU_LINE = "nav: menu look (a, pick: x one / b: y one)",
  FONT_LINE = "nav: which font (a, pick: Inter / b: Geist)",
  SIZE_LINE = "nav: what size (a, pick: big / b: small)",
  REWORDED = "nav: how should the menu open (a, pick: x one / b: full)";
export const wrote = (page, id, words) => {
  unfold(page.row, id, page.cx);
  type(words, page.cx);
  unfold(page.row, id, page.cx);
};
export const says = ({ sections, cx }) => {
  redraw(sections.inbox, cx);
  const { groups, left } = sections.inbox.answers();
  return [
    groups.flatMap(({ asks }) => asks.map((ask) => `${ask.id} ${sections.answering.answer(ask).note ?? ""}`.trim())),
    left.map(({ why, note }) => `${why} ${note}`),
  ];
};
export const turn = async ({ sections, cx }, files, board) => {
  files[BOARD] = board;
  await sections.load(cx);
  redraw(sections.inbox, cx);
};
// ---- words that lost their question, wherever its answer is kept
export const GONE = "## Needs you\n- 9. hq: save the rule (pick a: yes).\n";
export const docWith = (questions) => [asking({ questions })],
  LOOK = {
    key: "k10",
    id: "10",
    title: "Menu look",
    options: [
      { letter: "a", label: "Three sections", why: "", recommended: true },
      { letter: "b", label: "One list", why: "", recommended: false },
    ],
  };
export const redraw = (inbox, cx) => {
  for (let i = 0; i < 3; i++) {
    inbox.part(theme(), false, 480, cx);
    for (const fn of cx.after.splice(0)) fn(cx);
  }
};
// A send that waits until `ends[i]` is called.
export const held = async (files) => {
  const ends = [],
    sent = [],
    page = await answerHQ({
      files,
      hc: (args) => {
        sent.push(args[2]);
        return new Promise((done) =>
          ends.push((code = 0) => done({ code, stdout: "", stderr: code ? "no such terminal" : "" })),
        );
      },
    });
  return { ...page, sent, ends };
};
// Whatever happens, in any order: words you wrote are on screen or were sent, once, and never called unsent when they went.
// Each run is a list of steps drawn from its seed, so one that fails fails the same way again.
export const RUNS = 40,
  STEPS = 30;
// HQ can give a question's number to another one while the doc still asks the first, and an answer to that has to stay there.
export const MENU = "- 10. nav-menu: menu look (a, pick: three sections / b: one list). In ~/.claude/plans/picks.md.",
  FONT = "- 10. nav-menu: which font? (a, pick: Inter / b: Geist). In ~/.claude/plans/picks.md.";
export const menuIn = (title = "Menu look") => {
  host.state.shared["tc.docs.questions"] = [
    asking({
      questions: [
        {
          key: "k10",
          id: "10",
          title,
          options: [
            { letter: "a", label: "Three sections", why: "", recommended: true },
            { letter: "b", label: "One list", why: "", recommended: false },
          ],
        },
      ],
    }),
  ];
};
export const inDocs = async (pick) => {
  const { say } = await import("../../shared/doc-answers.js"),
    [doc] = host.state.shared["tc.docs.questions"];
  say(doc, doc.questions[0], { pick, note: "", sent: null, asked: { id: "10" } });
};
export const PICKED = [
  [
    "picked",
    ({ open, row, cx }) => {
      open();
      click(row("choice-10-b"), cx);
    },
  ],
  [
    "picked with Use recommended",
    ({ row, cx }) => {
      row("question-10");
      click(row("recommend-all"), cx);
    },
  ],
  ["picked in Docs", () => inDocs("b")],
];
// The card over a question's row, up for as long as the pointer or what's unfinished in it says, with a clock.
export async function overRow(more) {
  const page = await answerHQ(more),
    { cx, row, sections } = page,
    waits = [];
  let now = 0;
  cx.timer.after = (ms, fn) => waits.push({ at: now + ms, fn });
  cx.frames = () => pass(NEXT);
  const pass = (ms) => {
    const until = now + ms;
    for (;;) {
      const due = waits.filter((w) => w.at <= until).sort((a, b) => a.at - b.at)[0];
      if (!due) break;
      waits.splice(waits.indexOf(due), 1);
      now = due.at;
      due.fn(cx);
    }
    now = until;
  };
  const card = (id) => {
      sections.inbox.part(theme(), false, 362, cx);
      return row(`question-${id}-inside`);
    },
    on = (id) => (over) => row(id).handlers.on_hover(over, cx);
  const inPart = (id) => find(sections.inbox.part(theme(), false, 362, cx), id);
  const to = (id) => {
      on(`row-question-${id}`)(true);
      pass(700);
    },
    off = (id) => {
      on(`row-question-${id}`)(false);
    };
  const press = (id) => {
      click(row(id), cx);
      pass(0);
    },
    open = (id) => press(`question-row-${id}`);
  return {
    ...page,
    pass,
    card,
    to,
    press,
    open,
    onto: (id) => {
      on(`question-${id}-inside`)(true);
      off(id);
    },
    leave: (id) => on(`question-${id}-inside`)(false),
    elsewhere: (id) => row(`question-${id}-inside`).handlers.on_mouse_down_out({}, cx),
    inPart,
  };
}
// The Inbox as it moves, on a clock of its own: `later` passes some of it, and `says` is each row in the list, with "+" where it shows its check.
export async function moving(t, more = {}, width = 362) {
  // At noon, since what is set aside comes back at 5am, which could pass in the middle of a test.
  t.mock.timers.enable({ apis: ["Date"], now: new Date().setHours(12, 0, 0, 0) });
  const page = await sidebar(
      width,
      { hc: async () => ({ code: 0, stdout: "", stderr: "" }), shared: { "tc.docs.needs": needs }, ...more },
      "inbox",
    ),
    { cx, draw } = page,
    row = (id) => find(draw(), id);
  const later = (ms) => {
    t.mock.timers.tick(ms);
    cx.after.splice(0).forEach((fn) => fn(cx));
  };
  const says = () => kids(row("inbox-list")).map(seen).filter(Boolean),
    checked = (id) => style(row(`went-${id}-check`), "w") > 0;
  return { ...page, row, later, says, checked, press: (...ids) => ids.forEach((id) => click(row(id), cx)) };
}
// What's on a doc, as Docs keeps it: what's said, by the comment's id, with `open` for the boxes still being written in.
export const saysOn = (doc, said, open = {}) => {
  const on = (all) => Object.entries(all).map(([id, words]) => commentOn(id, words));
  host.state.shared["tc.docs.commented"] = [doc];
  host.state.shared["tc.docs.comments"] = { [doc.key]: { list: on(said), drafts: on(open), gone: [] } };
};
export const unsentIn = (doc) =>
  host.state.shared["tc.docs.comments"][doc.key].list.filter(({ sent }) => !sent).map(({ text }) => text);
// The Inbox with the pointer on it, and a way to change what HQ's board asks.
export async function pointed(t, width = 362, more = {}) {
  const files = { [BOARD]: board, [PICKS]: "# Picks" },
    page = await moving(t, { files, readTextFile: async (path) => files[path] ?? null, ...more }, width),
    { row, cx, side, later } = page;
  host.state.window = { visible: true, active: true };
  const over = (on) => {
      side.split.still.rests("lists", on && width > 48, cx);
      row("sheet-inbox-part").handlers.on_hover(on, cx);
    },
    move = () => row("sheet-inbox-part").handlers.on_mouse_move({}, cx);
  over(true);
  move();
  return {
    ...page,
    over,
    wait: (ms) => {
      for (; ms > 0; ms -= 500) {
        move();
        later(500);
        row("inbox-list");
      }
    },
    write: async (...lines) => {
      files[BOARD] = `## Needs you\n${lines.join("\n")}\n`;
      await side.inbox.load(cx);
    },
  };
}
export const [NINE, TEN] = board.split("\n").slice(1);
// What the Docs part in the sidebar says one doc asks.
export const asking = (more = {}) => ({
  key: "~/.claude/plans/picks.md",
  path: PICKS,
  title: "Picks",
  at: Date.now(),
  needs: true,
  whole: true,
  to: { address: "t5", name: "fix-sign-in" },
  questions: [
    {
      key: "k1",
      id: "1",
      title: "Where does sign-in go?",
      options: [
        { letter: "a", label: "The page you came from", why: "It's what people expect.", recommended: true },
        { letter: "b", label: "Home", why: "", recommended: false },
      ],
    },
  ],
  ...more,
});
export const DOC_ID = `send-${PICKS}-k1`;
export const OWN_ANSWERS = "tc.side.answers",
  OUT_GONE = () => (host.state.shared[OWN_ANSWERS] = { ...host.state.shared[OWN_ANSWERS], out: {} });
// What's said over the list, of answers whose question is gone or changed.
export const missed = (page) => {
  page.rows();
  return [0, 1, 2]
    .map((i) => page.row(`send-missed-${i}`))
    .filter(Boolean)
    .map(text);
};
export const docQ = (key, id, title, more = {}) => ({ ...asking().questions[0], key, id, title, ...more }),
  docsHas = (...docs) => {
    host.state.shared["tc.docs.questions"] = docs;
  };
export const pickIn = (inbox, id, more) => {
  const ask = inbox
    .answers()
    .groups.flatMap(({ asks }) => asks)
    .find((one) => one.id === id);
  inbox.answering.keep(ask, { ...inbox.answering.kept(ask), ...more });
};
// `room` is how much height the column of the three lists has.
export async function sidebar(width, { room = 900, ...state } = {}, part = "agents") {
  const { cx, tick } = await open({ props: { part }, sidebarWidth: width, ...state });
  host.state.sidebarWidth = width;
  const { default: SheetSide } = await loadMod("tc-side/main.js");
  const side = new SheetSide();
  side.init(null, cx);
  if (side.split) Object.assign(side.split, { total: room, alone: false }); // As in the column.
  if (side.inbox) side.inbox.onList = (press) => press(cx); // A press on a row runs at once.
  await (side.inbox ?? side.sections?.log)?.load(cx);
  // The Inbox's rows are views of their own, which the list tells what changed just after its own draw.
  const draw = () => {
    if (!side.inbox) return side.render(cx);
    side.render(cx);
    for (const fn of cx.after.filter(({ ms }) => ms === 0)) {
      cx.after.splice(cx.after.indexOf(fn), 1);
      fn(cx);
    }
    return side.render(cx);
  };
  return { side, cx, tick, draw };
}
// A home whose activity log has these entries, each some minutes old, and the state that reads it.
export function logged(entries, home = tempFolder("side-test-")) {
  const dir = join(home, ".local/state/activity"),
    two = (n) => String(n).padStart(2, "0");
  mkdirSync(dir, { recursive: true });
  for (const { minutes = 1, ...entry } of entries) {
    const at = new Date(NOW - minutes * 60_000);
    appendFileSync(
      join(dir, `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}.jsonl`),
      `${JSON.stringify({ at: at.toISOString(), kind: "shipped", title: `Work ${entry.id}`, ...entry })}\n`,
    );
  }
  return {
    home,
    readTextFile: async (path) => {
      try {
        return readFileSync(path, "utf8");
      } catch {
        return null;
      }
    },
  };
}
// Noon, so that a few hours either way are the same day.
export const NOW = new Date().setHours(12, 0, 0, 0);
export const atNoon = async (check) => {
  const real = Date.now;
  Date.now = () => NOW;
  try {
    return await check();
  } finally {
    Date.now = real;
  }
};
// One session's work on its way out, and one thing that shipped: a row each.
export const UNDER = {
  ...logged([{ id: "a", title: "Done", by: "audit" }]),
  terminals: [{ address: "t2", state: "live", name: "nav", program: claude, cwd: "/code/nav", created_ms: 1 }],
  agents: [],
  files: {},
  shared: {},
  localStorage: {
    pipeline: JSON.stringify({
      folders: {
        "/code/nav": {
          checkout: "/code/nav",
          repo: "/code/.git",
          branch: "nav",
          added: "+3",
          removed: null,
          ahead: 0,
          made: [],
        },
      },
      repos: {},
    }),
  },
};
export const only = (key) => ({ ...UNDER, ...(key === "pipeline" ? { home: undefined } : { localStorage: {} }) });
// Lays the Agents part out: every row of the list as tall as `tall` (28 unless it says), under
// `above` px of agents, in a list `room` px high scrolled to `y`.
export async function short(room, { above = 300, y = 0, tall = 28, ...state } = UNDER) {
  const page = await sidebar(362, state),
    { side, cx, draw } = page;
  const lay = (at = { y, room }) => {
    side.scroll.y = at.y;
    const root = draw();
    const size = (id, height) => find(root, `${id}-size`)?.handlers.on_size_change({ height }, cx);
    size("agents-rows", above);
    // The 6px under the list scrolls with its last row, so it counts in the list's height.
    size("sheet-agents-room", (at.room ?? room) + 6 * (state.settings?.zoom ?? 1));
    for (const { id } of side.sections.laid) size(id.replace(" ", "-"), tall);
    return draw();
  };
  const below = (root) => {
    const el = find(root, "sections-below");
    return el ? kids(el).map((k) => k.elementId) : [];
  };
  return { ...page, lay, below };
}
// What the strip over the list says: what can be pressed there, and what's drawn over that while the list moves.
export const strip = (root) => {
  const top = find(root, "sheet-agents-top"),
    [over] = findAll(top, (el) => el.arg?.id === "sheet-agents-top-now");
  return {
    top,
    pressed: kids(top)
      .filter((el) => el.elementId)
      .map(text),
    over: text(over),
    live: findAll(over, (el) => el.handlers && Object.keys(el.handlers).length > 0).length,
  };
};
// HQ's question 10, which its doc asks too.
export const both = (said) => {
  const doc = asking({
    questions: [
      { ...asking().questions[0], id: "10" },
      { ...asking().questions[0], id: "11", key: "k2" },
    ],
  });
  return { "tc.docs.needs": [needs[0]], "tc.docs.questions": [doc], "tc.docs.answers": { [doc.key]: { said } } };
};
// The board's question 10 as the doc asks it, with choices of its own.
export const worded = (a, b, title = "Menu look?") => {
  const [q] = asking().questions,
    doc = asking({
      questions: [{ ...q, id: "10", title, options: q.options.map((o, i) => ({ ...o, label: [a, b][i], why: "" })) }],
    });
  return { "tc.docs.needs": [needs[0]], "tc.docs.questions": [doc], "tc.docs.answers": {} };
};
export const atNoonNow = (draw) => {
  const real = Date.now;
  Date.now = () => NOW;
  try {
    return draw();
  } finally {
    Date.now = real;
  }
};
// Two answers sent together and an older one asked in no doc, with nothing waiting now.
export const answered = (id, pick, says, over, doc) => ({
  more: `${id}. Question ${id}. Picked ${pick}, ${says}. Over ${over}.`,
  answers: [{ id, key: `k${id}`, title: `Question ${id}`, pick, note: "", back: false, doc, to: "t1" }],
});
export const answers = (doc) => {
  const [ten, eleven] = [
    answered("10", "b", "one list", "a, three; c, none", doc),
    answered("11", "a", "blue", "b, red", doc),
  ];
  return [
    {
      id: "e2",
      kind: "decided",
      minutes: 5,
      by: "nav-menu",
      more: `${ten.more}\n${eleven.more}`,
      answers: [...ten.answers, ...eleven.answers],
    },
    { id: "e1", kind: "decided", minutes: 50, by: "gone", ...answered("7", "a", "keep it", "b, drop it", null) },
  ];
};
// Inbox over a log of those answers, with their doc still there unless it says `gone`, `none` where nothing was answered, and HQ's board as `board` has it.
export const inbox = ({ entries, none, gone, opened, board: said, ...state } = {}) =>
  atNoon(async () => {
    const home = tempFolder("side-test-").replaceAll("\\", "/"),
      doc = `${home}/docs/checkout/plan.md`;
    const { readTextFile } = logged(entries?.(doc) ?? answers(doc), home),
      files = {
        ...(gone ? {} : { [doc]: "# Checkout" }),
        ...(said ? { [`${home}/.local/state/hq/board.md`]: said } : {}),
      };
    const page = await sidebar(
      362,
      {
        terminals: [],
        agents: [],
        shared: {},
        home,
        ...state,
        files,
        readTextFile: async (path) => files[path.replaceAll("\\", "/")] ?? readTextFile(path),
      },
      "inbox",
    );
    await until(() => page.side.inbox.answered.length || none);
    if (opened) page.side.inbox.opensDecided(true);
    const row = (id) => atNoonNow(() => find(page.draw(), id)),
      rows = () =>
        atNoonNow(() =>
          findAll(page.draw(), (el) => /^decided-row-/.test(el.elementId ?? "")).map((el) => el.elementId.slice(12)),
        );
    const rest = (id) => {
      row(`row-${id}`).handlers.on_hover(true, page.cx);
      rested(page.side.inbox);
      return row(`${id}-inside`);
    };
    return { ...page, doc, files, row, rows, rest };
  });
// The same folded, with nothing waiting and the pointer on the Inbox's check.
export const checked = async (state) => {
  const page = await inbox(state),
    { side, cx, row } = page;
  host.state.sidebarWidth = 48;
  row("row-answer-peek").handlers.on_hover(true, cx);
  side.inbox.peeks.warm = side.inbox.peeks.up = true;
  return page;
};
export const commentOn = (id, text, more = {}) => ({
  id,
  on: { kind: "text", key: "k", text: "The rows are tight.", index: 3, section: "Looks" },
  text,
  ...more,
});
export const spin = async () => {
  for (let i = 0; i < 12; i++) await settle();
};
