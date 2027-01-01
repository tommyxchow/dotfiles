// What the kitchen sink's copy of our code gets as "herdr" (kitchen-sink.mjs writes that in): Herdr's own look, and made-up facts. A
// whole page of ours is drawn from a world, which is the same plain object its tests give the stand-in Herdr (test/fake-modules/
// herdr.mjs): { spaces, panes, terminals, agents, focused, shared, props, localStorage, ... }. Nothing a page does gets out of it.
//
// Its `files` are { path: text }, and `exec(program, args)` answers a program with { stdout } or with nothing, which is a wait.
//
// Each view belongs to the world it was made in (sink-kit.js), so two pages side by side can say two things.

import * as herdr from "herdr";
export * from "herdr";

export const READ_ROUNDS = 12;
// The clock starts at the same moment each run, or every picture with a time in it would count as changed. A Wednesday in September,
// since that's as long as a date gets, late in the evening, with the widest hour, and no holiday. After a while it goes slower, so a run on a
// busy computer is still in the same minute.
const START = new Date(2026, 8, 23, 23, 10).getTime(),
  Real = (globalThis.sinkClock ??= Date),
  from = Real.now(),
  FULL = 20_000,
  ROUND_MS = 2000;
let later = false;
const now = () => {
  if (later) return START + 1e9;
  const { isPage, rounds, steps } = world.now;
  // A page's goes on two seconds with each round of reading (main.js), since the sidebar tells the pages what it knows once a second, and a
  // millisecond with each thing it does, or what it says would depend on how busy the computer was.
  if (isPage) return START + rounds * ROUND_MS + Math.min(steps, 900);
  const gone = Real.now() - from;
  return Math.round(START + Math.min(gone, FULL) + Math.max(0, gone - FULL) / 8);
};
globalThis.Date = class extends Real {
  constructor(...given) {
    super(...(given.length ? given : [now()]));
  }
  static now = now;
};

const EMPTY = { spaces: [], panes: [], terminals: [], agents: [], machines: [], focused: null, props: {} };
const storeOf = (entries = {}) => {
  const store = new Map(Object.entries(entries));
  return {
    getItem: (key) => store.get(key),
    setItem: (key, value) => void store.set(key, String(value)),
    removeItem: (key) => void store.delete(key),
  };
};
// Opens a world, whose page can wait for things until what this gives back closes it.
export function openWorld(one) {
  Object.assign(one, { loads: true, sleeps: 0 });
  let end;
  one.closed = new Promise((done) => {
    end = done;
  });
  return () => {
    one.loads = false;
    end();
  };
}
export const worldOf = (given = {}) => ({
  ...EMPTY,
  ...given,
  isPage: true,
  rounds: 0,
  steps: 0,
  shared: { ...given.shared },
  store: storeOf(given.localStorage),
  sleeps: 0,
  work: 0, // How much it has asked for, which says when it has all it needs.
  due: 0, // And how much of it hasn't begun yet, or pauses for a moment, which on a busy computer takes a while.
  ticks: [],
  next: [], // What waits for longer than a moment, which is until its next round.
  draws: 0,
  cuts: new Set(), // Whose draw began and never ended: on a full computer Herdr cuts one off, and puts a bar over it that says so.
  views: [], // Those its page has in it.
  // What our panels tell each other past Herdr (shared/tell.js), or one page would show another's news.
  told: new Map(),
  facts: new Map(),
  hears: new Map(),
  notices: { list: [], n: 0, card: null, lit: new Set() },
  // Files' unsaved ones, each list of them (drafts.js), or a page would have another's.
  edits: {
    drafts: new Map(),
    disk: new Map(),
    open: new Map(),
    saves: new Map(),
    jobs: new Map(),
    writing: null,
    seen: new Map(),
    names: new Map(),
    apart: new Map(),
    broken: new Map(),
    leaves: new Map(),
    done: new Set(),
    lookedAt: 0,
    gap: 0,
    news: 0,
    isAsked: false,
  },
  // Its terminals are kept for it, as the row for Docs does in a real window (shared/lists.js). With nobody to, each asking compared all of them,
  // and one draw of a full Inbox took longer than Herdr gives it.
  lists: { lender: { list: given.terminals ?? [], at: Infinity, by: null }, ears: new Set() },
});
// The one of whatever is no page.
export const base = { ...worldOf(), isPage: false };
export const world = { now: base };

// What a draw read is kept for as long as it goes on (shared/one-read.js), and past that when Herdr cuts it off: for a moment, by a clock that
// stands still here. So nothing of one world is still there in the next. main.js says how, since that file reads from this one.
export const between = { forget: null };
function forget() {
  later = true;
  try {
    between.forget?.();
  } finally {
    later = false;
  }
}
export function enter(one) {
  const was = world.now;
  if (was !== one) forget();
  world.now = one;
  const { tcTold, tcKept, tcNotices, sinkLists, sinkFileEdits } = globalThis;
  if (tcNotices) (Object.assign(was.notices, tcNotices), Object.assign(tcNotices, one.notices));
  if (sinkLists) (Object.assign(was.lists, sinkLists), Object.assign(sinkLists, one.lists));
  if (sinkFileEdits) (Object.assign(was.edits, sinkFileEdits), Object.assign(sinkFileEdits, one.edits));
  if (tcTold) tcTold.by = one.told;
  if (tcKept) Object.assign(tcKept, { facts: one.facts, hears: one.hears });
  globalThis.sinkHost?.(one); // A test's own stand-in.
}
export function within(one, does) {
  const was = world.now;
  enter(one);
  try {
    return does();
  } finally {
    enter(was);
  }
}
// Whether a part of the page, or a page in it, was cut off as it was last drawn.
export const isCut = ({ isCut, pages = [] }) => isCut || pages.some(({ made }) => made?.cuts.size);
// Has a view draw again, but not one its page has dropped since.
export function wake(cx, view) {
  try {
    cx.notify(view);
  } catch {
    /* It's gone. */
  }
}
// Draws those again until none is, for as long as `tries` goes. Only what's on the sheet draws, so a sidebar that was there just while its page
// opened isn't waited for.
export async function drawnWhole(cx, parts, tries = 80) {
  for (; tries > 0 && parts.some(isCut); tries--) {
    const cut = parts.filter(isCut),
      pages = cut.flatMap(({ pages = [] }) => pages).filter(({ made }) => made?.cuts.size),
      was = pages.map(({ made }) => (made.cuts.clear(), made.draws));
    for (const one of [...cut, ...pages].flatMap(({ view, made }) => [view, ...(made?.views ?? [])]))
      if (one) wake(cx, one);
    for (let waits = 0; waits < 5; waits++) {
      await cx.sleep(20);
      if (pages.every(({ made }, i) => made.draws > was[i]) && !cut.some(({ isCut }) => isCut)) break;
    }
    for (const [i, { made, view }] of pages.entries()) if (made.draws === was[i]) made.cuts.add(view); // Still to come.
  }
  return parts.filter(isCut); // What never got there.
}
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  get: () => world.now.store,
  set() {},
});

// Which of our views is behind what Herdr gave for it, since that's another object, which goes among a page's elements.
export const viewOf = new WeakMap();
const making = [];
export const made = (view) => {
  const its = making.at(-1);
  if (its) its.view ??= view; // The first one, since a view makes its own ones after itself.
};
// One made in another's `init` starts only after that, so it's known by what it was given.
const givenTo = new WeakMap(),
  partsOf = (given) => Object.values(given ?? {}).filter((one) => one && typeof one === "object");
export const starts = (view, given) => {
  const its = partsOf(given).find((one) => givenTo.has(one));
  if (its) viewOf.set(givenTo.get(its), view);
};

// A page here has no clock that ticks, so what it shows is what its scene gave it, and what a tick or two made of that (main.js). Its short waits still end, in its world.
export function quiet(cx, one = world.now) {
  if (!cx || cx.isQuiet) return cx;
  const its = { isQuiet: true };
  for (const name of ["open_url", "bind_keys", "propagate", "write_to_clipboard", "read_from_clipboard"])
    its[name] = () => {};
  for (const name of ["notify", "focus_handle", "theme", "stop_propagation"])
    if (typeof cx[name] === "function") its[name] = (...given) => cx[name](...given);
  its.new = (...given) => {
    const fresh = { view: null };
    making.push(fresh);
    try {
      const view = cx.new(...given);
      one.views.push(view);
      if (fresh.view) viewOf.set(view, fresh.view);
      else for (const one of partsOf(given[1])) givenTo.set(one, view);
      return view;
    } finally {
      making.splice(making.indexOf(fresh), 1);
    }
  };
  const wait = { cancel() {} };
  // Only while its scene is loaded, one page after another (main.js), since what comes after a wait has no world of its own.
  // Once a world is closed nothing in it goes on, or what woke up late would write in the next one's. Its tasks end then, whatever they still
  // wait for, since Herdr counts each one that hasn't and refuses the 1025th of all pages together.
  its.spawn = (does) => {
    if (!one.loads) return { cancel() {}, is_done: () => false };
    let isDone = false;
    one.due++;
    const task = cx.spawn(async (cx) => {
      one.due--;
      if (!one.loads) return;
      one.work++;
      one.steps++;
      const work = async () => {
        try {
          await within(one, () => does(quiet(cx, one)));
        } catch (error) {
          if (one.loads) one.failed?.(error);
        }
        isDone = true;
      };
      await Promise.race([work(), one.closed]);
    });
    // As its page knows it: one that ended with its world never got done.
    return { cancel: () => task?.cancel?.(), is_done: () => isDone };
  };
  its.sleep = async (ms) => {
    one.steps++;
    if (ms > 200 || !one.loads || one.sleeps++ >= 1000) return never(); // Some only wait for another, again and again.
    const isPause = ms < 20; // A longer one looks again whether something has come, for as long as it hasn't.
    if (isPause) one.due++;
    await cx.sleep(1);
    if (isPause) one.due--;
    if (!one.loads) await never();
  };
  its.timer = {
    every: (ms, does) => {
      // Keeping a folder check past the page's lifetime crashed Herdr as it collected the page.
      if (!one.loads || ms > (READ_ROUNDS - one.rounds) * ROUND_MS) return wait;
      // One turn of a short timer per round. A longer one, like a folder check, waits for its time.
      let due = one.rounds * ROUND_MS + ms;
      const tick = (cx) => {
        const at = one.rounds * ROUND_MS;
        if (at < due) return;
        due = Math.max(due + ms, at + 1);
        within(one, () => does(quiet(cx, one)));
      };
      one.ticks.push(tick);
      return { cancel: () => void (one.ticks = one.ticks.filter((other) => other !== tick)) };
    },
    after: (ms, does) => {
      if (ms > 1000) return wait;
      if (ms >= 60) {
        const later = (cx) => within(one, () => does(quiet(cx, one)));
        one.next.push(later);
        return { cancel: () => void (one.next = one.next.filter((other) => other !== later)) };
      }
      let isDue = ms < 10; // One that waits for a frame or two can go on for as long as its page is there.
      if (isDue) one.due++;
      const end = () => {
        if (isDue) one.due--;
        isDue = false;
      };
      const timer = cx.timer.after(ms, (cx) => {
        end();
        within(one, () => does(quiet(cx, one)));
      });
      return { cancel: () => (end(), timer?.cancel?.()) };
    },
  };
  return its;
}

const never = () => {
    const wait = new Promise(() => {});
    wait.cancel = () => {};
    return wait;
  },
  list = (name) => () => world.now[name].map((one) => ({ ...one }));
export const spaces = list("spaces"),
  panes = list("panes"),
  terminals = list("terminals"),
  agents = list("agents"),
  machines = list("machines");
export const focused = () => world.now.focused,
  props = () => world.now.props,
  keys = () => world.now.keys ?? herdr.keys(),
  commands = () => world.now.commands ?? herdr.commands(),
  layouts = () => world.now.layouts ?? ["tc"],
  layout = () => world.now.layout ?? { id: "root", children: [{ id: "sidebar", size: { px: 430 } }] },
  shared = (key) => world.now.shared[key],
  setShared = (key, value) => void (world.now.shared[key] = value),
  settings = () => ({ ...herdr.settings(), ...world.now.settings }),
  window = () => ({ ...herdr.window(), visible: true, active: true, fullscreen: false, ...world.now.window }),
  updates = () => ({ app: {} }),
  home = () => world.now.home ?? "/home";
shared.isItself = true; // Not a copy of it, so each world has its own (one-read.js).
const answer = (asked) =>
  asked === undefined ? never() : Promise.resolve({ code: 0, stdout: "", stderr: "", ...asked });
export const exec = (program, args, more) => (
    world.now.work++,
    world.now.steps++,
    answer(world.now.exec?.(program, args, more))
  ),
  hc = (args) => answer(world.now.exec?.("hc", args)),
  readTextFile = (path) => {
    const { files, unreadable } = world.now;
    world.now.work++;
    if (unreadable) return Promise.reject(new Error(unreadable));
    if (!files) return never();
    const text = files[path.replaceAll("\\", "/")] ?? null;
    return text instanceof Error ? Promise.reject(text) : Promise.resolve(text);
  },
  writeTextFile = never,
  watchFolder = never,
  nextCommand = never,
  knownAgents = never,
  pickFolder = never,
  pickFiles = never;
const nothing = () => {};
export const run = nothing,
  notify = nothing,
  closeOverlay = nothing,
  openOverlay = nothing,
  setAgentOrder = nothing,
  setWindowTitle = nothing,
  setBadge = nothing,
  playSound = nothing,
  telemetry = nothing;
