// Goes into each mod's copy in the window stress.mjs times (stress.mjs puts it there with stress-acts.js, what the steps do to a
// page). It hears of the steps by a file, does each as a press would, and writes what it took.

import { appHome, checking, readTextFile, run, setShared, writeTextFile } from "herdr";
import { setShared as leave } from "./shared/one-read.js";
import { ACTS, KEYS } from "./stress-acts.js";

// What's counted is a class around the panel's own, which an empty one that becomes the panel at a start would lose (pieces.mjs).
const pieces = (globalThis.tcPieces ??= { made: new Map(), of: {} });
for (const mod of ["tc-side", "tc-docs"]) (pieces.ran ??= new Set()).add(mod);

// One for the whole window: every mod's draws, the programs they start, and the gaps between the beats of a quick timer, which
// stop while the window does.
const all = (globalThis.stress ??= { n: 0, loadedAt: 0, pages: {}, todo: {} });
// The draws cut off that no step has told of yet: between two of them, or while our panels start again.
const untold = () => (all.draws ?? []).filter((one) => one.cut && !one.told);
// Every mod loads its own copy of this. The first of them to in a while is our panels starting, again when they're reloaded. It can
// also be one page opening late, so the other panels' pages stay: without its page a step is never done (2026-12-24).
const AGAIN = 3000;
if (Date.now() - all.loadedAt > AGAIN)
  Object.assign(all, {
    from: Date.now(),
    draws: untold(),
    execs: {},
    gaps: [],
    beat: Date.now(),
  });
all.loadedAt = Date.now();
// Windows wakes a timer every 16ms at best, so a shorter gap than two of those says nothing.
const BEAT = 8,
  STOOD = 34,
  QUIET = 220,
  MOST = 30_000, // Then the step counts as never done.
  CUT = 2000; // As long after a draw that was cut off: Herdr shows its error there, and most often draws no more.

// When the engine clears its memory, which stops everything, and one in the middle of a draw gets that cut off however short it is
// (tc-side/clearing.js). Herdr doesn't say when, so this keeps something only a clearing throws away, and looks for it at each `div` a draw
// makes and at each beat between draws. `ms` is from the look before to the one that missed it.
const rubbish = () => {
  const one = {};
  one.self = one;
  return new WeakRef(one);
};
export function mark() {
  const now = Date.now();
  if (all.mark && !all.mark.deref()) {
    (all.clears ??= []).push({ at: now, ms: now - all.markedAt, inside: all.under });
    all.mark = null;
  }
  all.mark ??= rubbish();
  all.markedAt = now;
}

// How much memory the engine has in use, in bytes and within 1 KB. Herdr doesn't say, but the most that still fits does.
const ALL = 256 << 20;
const fits = (bytes) => {
  try {
    new ArrayBuffer(bytes);
    return true;
  } catch {
    return false;
  }
};
function inUse() {
  let least = 0,
    most = ALL;
  while (most - least > 1024) {
    const half = (least + most) >> 1;
    if (fits(half)) least = half;
    else most = half;
  }
  return ALL - least;
}

// Has the engine clear, and says whether it did. A piece the clearing left lets go of itself. Each is made and let go in a function of its own:
// the engine keeps what's in a function's variables until that returns, and would count the last piece as in use.
const piece = () => {
  const one = { held: new ArrayBuffer(4 << 20) };
  one.self = one;
  return new WeakRef(one);
};
const letGo = (ref) => {
  const one = ref.deref();
  if (one) one.self = null;
};
function cleared() {
  const one = rubbish(),
    made = [];
  try {
    while (one.deref() && made.length < 64) made.push(piece());
  } catch {
    // No room to get there.
  }
  made.forEach(letGo);
  return !one.deref();
}
// What was left in memory that only a clearing frees, in bytes, by having the engine clear: what that takes is what there was. Null where it
// wouldn't. From one of these to the next the sidebar's own clearings wait, unless this one is the `last`.
function leftBehind(last) {
  const was = inUse(),
    did = cleared(),
    is = inUse(),
    ours = globalThis.tcClearing;
  if (ours) {
    if (!last) all.held ??= { over: ours.over };
    ours.over = last ? (all.held?.over ?? ours.over) : true;
    if (last) all.held = null;
  }
  all.mark = null;
  return did ? Math.max(0, was - is) : null;
}

// Counts the draws of a view, under the name it has by then.
export function counts(view, mod, name = () => ` ${view.part ?? "rows"}`, key = () => undefined) {
  if (checking()) return;
  const { render } = view;
  view.render = (cx) => {
    // Kept before it's done, since nothing of ours runs again in a draw Herdr cuts off.
    const one = { mod: `${mod}${name()}`, at: Date.now(), ms: 0, cut: true };
    mark(); // Before this one is `under`: one that was cut off never says it's over, and what cleared then is its.
    all.under = one.mod;
    all.draws.push(one);
    const el = render.call(view, cx);
    mark();
    Object.assign(one, { ms: Date.now() - one.at, cut: false, key: key() });
    if (all.until?.()) Object.assign(all, { until: null, reached: one });
    all.under = null;
    return el;
  };
}

// How many things our panels wait for: timers, reads, programs, folders watched. Herdr doesn't say, and refuses the one past LIMIT, so
// this adds to them until it does, and takes back what it added.
const LIMIT = 1024;
function waitedFor(cx) {
  const added = [];
  try {
    while (added.length < LIMIT) added.push(cx.timer.after(1, () => {}));
  } catch {
    /* Full. */
  }
  for (const one of added) one.cancel();
  return LIMIT - added.length;
}

export function probe(view, cx, mod) {
  if (checking()) return;
  // A panel asks for most as it starts, while what its old copy waits for still counts. Only once a step has asked, since it takes time.
  if (all.most !== undefined) all.most = Math.max(all.most, waitedFor(cx));
  const inSidebar = Boolean(view.inSidebar), // The part of Docs there.
    own = view.part ? `${mod} ${view.part}` : mod, // The sidebar's lists are a view each.
    page = !inSidebar && !view.sender && !view.onlyPicture;
  counts(
    view,
    mod,
    () => (inSidebar ? " sidebar" : view.part ? ` ${view.part}` : ""),
    () => (page ? KEYS[mod]?.(view) : undefined),
  );
  // What's done to a page needs a handle of the page's own, which its timer has.
  if (page) {
    all.pages[own] = view;
    cx.timer.every(BEAT, (cx) => {
      const todo = all.pages[own] === view && all.todo[own];
      if (todo) {
        all.todo[own] = null;
        todo(view, cx);
      }
    });
  }
  // The Docs part in the sidebar does the steps, since it's there in every space, where a page isn't.
  if (mod !== "tc-docs" || !inSidebar) return;
  let busy = false; // Each copy's own, since a reload strands what the old one was waiting for.
  cx.timer.every(BEAT, () => {
    const now = Date.now();
    if (now - all.beat >= STOOD) all.gaps.push({ at: all.beat, ms: now - all.beat });
    all.beat = now;
    mark();
    all.under = null;
    const at = JSON.stringify(globalThis.window?.mouse_position?.() ?? null);
    if (at !== all.pointer) all.moved = (all.moved ?? 0) + 1;
    all.pointer = at;
    if (all.notes && now >= all.notes.next) {
      all.notes.next = now + all.notes.every;
      leave("tc.stress.note", ++all.notes.left);
    }
  });
  cx.timer.every(100, (cx) => {
    if (busy) return;
    busy = true;
    cx.spawn(async (cx) => {
      try {
        const steps = JSON.parse(await readTextFile(`${appHome()}/stress.json`));
        if (steps.n === all.n) return;
        all.n = steps.n;
        const out = [];
        for (const step of steps.steps) out.push(await timed(step, cx));
        await writeTextFile(`${appHome()}/stress-out-${steps.n}.json`, JSON.stringify(out));
      } catch (e) {
        if (all.n) console.log(`STRESS ${e?.message ?? e} ${e?.stack ?? ""}`); // Before the first steps there's no file yet.
      } finally {
        busy = false;
      }
    });
  });
}

// How much of the one script engine all panels share is in use for good, in MB of its 256. Herdr doesn't say, so this makes rubbish
// until it's collected, twice: the engine collects once it has half as much again as was left the last time. Null when it never
// does, since the engine is too full for that by then.
const MB = 1 << 20;
async function memory(cx) {
  const rubbish = () => {
    const one = { held: new ArrayBuffer(MB) };
    one.self = one;
    return new WeakRef(one);
  };
  let first = rubbish(),
    made = 0,
    collected = 0;
  while (made < 200) {
    try {
      for (let i = 0; i < 2; i++, made++) rubbish();
    } catch {
      return null;
    }
    await cx.sleep(1);
    if (first.deref()) continue;
    if (++collected === 2) return made * 2;
    first = rubbish();
    made = 0;
  }
  return null;
}
// Which engine this is. A new one starts without it.
const engine = () => (globalThis.stressEngine ??= Math.random().toString(36).slice(2, 7));

const DO = {
  fill: ([mb]) => {
    const held = (globalThis.stressHeld ??= []);
    try {
      for (let i = 0; i < mb; i++) held.push(new ArrayBuffer(MB));
    } catch (e) {
      console.log(`STRESS full: ${e?.message ?? e}`);
    }
  },
  run: ([command, args]) => run(command, args),
  // Counts all we do with nothing new, jobs on a timer too, by the lag watch's own names (shared/stalls.js). It says and empties them each minute.
  stands: () => Object.assign(globalThis.tcStood, { tally: new Map(), talliedAt: Date.now() }),
  // Has a panel leave a note that none of them shows, over and over, until the next step.
  notes: ([every]) => {
    all.notes = { every, next: 0, left: 0 };
  },
  space: ([at]) => run("space.select", { index: at + 1 }),
  // A page that starts within ten seconds of a press elsewhere, as Agents' was here, would go where that one asked.
  forget: () => {
    setShared("tc.docs.open", null);
    globalThis.tcTold?.by.delete("tc.docs.open"); // Where it's only told (tell.js).
  },
};

async function timed(
  {
    name,
    what,
    args = [],
    key,
    wait = 0,
    mod = "tc-docs",
    on = mod,
    whole = false,
    atOnce = false,
    working,
    activity,
    sidebar,
  },
  cx,
) {
  if (what === "memory") {
    // The sidebar's own clearings would come in the middle of it. And its look at how full the engine is would take the rubbish made here for the
    // real thing and start a fresh one (shared/fresh-engine.js), so that one waits as if a look were under way.
    const ours = globalThis.tcClearing,
      was = ours?.over,
      tends = globalThis.tcEngine;
    if (ours) ours.over = true;
    if (tends) tends.busy = Date.now();
    const mb = await memory(cx);
    if (ours) Object.assign(ours, { over: was, mark: null });
    if (tends) tends.busy = 0;
    return { name, mb, engine: engine(), updates: globalThis.stressLooks?.size ?? 0 };
  }
  if (what === "waits") {
    const most = all.most;
    all.most = 0;
    return { name, now: waitedFor(cx), most };
  }
  if (what === "left") return { name, left: leftBehind(args[0] === "last") };
  if (what === "engine") return { name, engine: engine() };
  const counts = (one) => whole || one.mod === mod,
    its = () => all.draws.filter(counts),
    act = ACTS[what];
  let pressed = act ? null : 0; // When the page did it. A draw before that, or with no press at all, isn't its.
  const hit = () =>
    pressed === null || all.until
      ? undefined
      : (all.reached ?? its().find((one) => !one.cut && one.at >= pressed && (key === undefined || one.key === key)));
  // The step before has to be over, and what it left running with it.
  if (what !== "start" && !atOnce) await quiet(cx, Date.now(), counts);
  const from = what === "start" ? all.from : Date.now();
  // What was cut off since the last step told of its own counts too, though this one didn't do it.
  const before = {};
  if (what !== "start") {
    for (const one of untold()) before[one.mod] = (before[one.mod] ?? 0) + 1;
    all.draws = [];
    all.gaps = [];
    all.execs = {};
    all.moved = 0;
  }
  all.until = all.reached = null;
  if (act)
    all.todo[on] = (view, cx) => {
      all.until = act(view, args, cx) ?? null;
      pressed = Date.now();
    };
  else DO[what]?.(args);
  if (wait) await cx.sleep(wait);
  const notes = all.notes?.left;
  all.notes = null;
  if (!wait) {
    const cutOff = () => {
      const last = pressed === null ? null : its().findLast((one) => one.at >= pressed);
      return last?.cut && Date.now() - last.at > CUT;
    };
    while (!hit() && !cutOff() && Date.now() - from < MOST) await cx.sleep(16);
    await quiet(cx, from, counts);
  }
  if (act) all.todo[on] = null; // One that never got to its page isn't done in the middle of a later step.
  const shown = hit(),
    last = [its().at(-1), shown].reduce((a, b) => (b && !(a?.at >= b.at) ? b : a)),
    gaps = all.gaps.filter((gap) => gap.at + gap.ms > from),
    by = {},
    panels = {};
  for (const one of all.draws) {
    one.told = true;
    by[one.mod] = (by[one.mod] ?? 0) + one.ms;
    const its = (panels[one.mod] ??= { draws: 0, ms: 0, longest: 0, cut: 0, all: [] });
    its.all.push(one.ms);
    its.draws++;
    its.ms += one.ms;
    its.longest = Math.max(its.longest, one.ms);
    if (one.cut) its.cut++;
  }
  // A draw is on screen once the beat after it comes.
  const after = (one) =>
    one
      ? Math.max(
          one.at + one.ms,
          ...gaps.filter((gap) => gap.at <= one.at + one.ms && gap.at + gap.ms >= one.at).map((gap) => gap.at + gap.ms),
        ) - from
      : null;
  if (what === "stands") {
    for (const name of Object.keys(panels)) delete panels[name];
    // A part of a job has the job's name after its own, and is in its time already. After a start the docs are saved one part a second until
    // all are, which is over soon and no part of standing still.
    for (const [name, [draws, ms]] of globalThis.tcStood.tally)
      if (ms && !name.includes(", in ") && name !== "saving what docs say") panels[name] = { draws, ms };
  }
  const drawing = Object.values(what === "stands" ? panels : by).reduce((sum, one) => sum + (one.ms ?? one), 0);
  const box = activity ? all.activity : all.working;
  const list = sidebar && all.pages["tc-side agents"],
    spaces = sidebar === "spaces",
    closed = spaces && list?.inside?.find((view) => view.part === "spaces")?.drawnFolded,
    open = spaces ? (closed === undefined ? undefined : !closed) : list?.agents?.workingOpen,
    heading = spaces ? all.sideSpaces : all.sideAgents;
  all.working = all.activity = all.sideSpaces = all.sideAgents = null;
  return {
    name,
    ...(working && { box, working: all.pages["tc-docs"].home.list.hand.get("working")?.open ?? true }),
    ...(activity && { box, opened: all.pages["tc-docs"].activity.opened }),
    ...(sidebar && {
      box: open === undefined ? null : heading,
      opened: open,
    }),
    shown: after(shown),
    never: !wait && !shown,
    still: after(last),
    freeze: Math.max(0, ...gaps.map((gap) => gap.ms)),
    stood: gaps.map((gap) => gap.ms), // Each time the window stood still, for how often it did.
    draws: its().length,
    drawing,
    longest: Math.max(0, ...its().map((one) => one.ms)),
    cut: its().filter((one) => one.cut).length,
    by,
    panels,
    moved: all.moved ?? 0, // How often the pointer was somewhere else than a beat before.
    before,
    execs: all.execs,
    notes,
    clears: (all.clears ?? []).splice(0),
    saw: [...new Set(its().map((one) => String(one.key)))],
  };
}

// Until nothing that counts has drawn for a while: one mod's page, or every mod for a step that asks for the `whole` window.
async function quiet(cx, from, counts) {
  while (Date.now() - from < MOST) {
    const last = all.draws.findLast(counts),
      since = Date.now() - Math.max(from, last ? last.at + last.ms : 0);
    if (since > QUIET) return;
    await cx.sleep(20);
  }
}
