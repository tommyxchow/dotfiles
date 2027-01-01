// Panels at work in a window that keeps Herdr's own time, for a test that does things to them in any order: a key that lands between a press
// and the next draw, an update or a restart partway, a session that closes, a save or a message that never answers.
//
// Every way words of yours were lost or sent twice came from an order of events no test had thought of (2026-12-25). So here a test says
// what can happen, `anyOrder` does it at random, and `Words` keeps the books: what was typed, what may go to whom, and what may not come back.
//
//   const it = new Window(random(seed));
//   it.add(async () => new Panel(), { pane: "p2" });   // Made again by `starts`, with a fresh copy of its code.
//   it.press("request-1-did"); it.type("w3"); await it.pass(500);
//
// What's true of Herdr, and so here:
// - A press and a key change nothing on screen by themselves: that's the next draw, which comes once time passes (`pass`), or with `draw`.
// - A key goes to whatever had the keyboard as the window was last drawn, also once a press has moved it on.
// - A box that isn't drawn any more has no keyboard, and is told so only sometimes.
// - An update has the new copy start while the old one can still be read. Then the old one is gone: its timers, what it waited for, its boxes.
//   A restart takes the engine's memory along as well (`globalThis`), and leaves shared state and localStorage.

import { spawnSync } from "node:child_process";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { random } from "../random.mjs";
import { RAW } from "./fake-modules/gpui-kit.mjs";
import { EditorState, InputState } from "./fake-modules/gpui-base.mjs";
import { host } from "./fake-host.mjs";
import { leaveRoom } from "./room.mjs";
import { gate } from "./fake-modules/fs-at-once.mjs";

export { random };

// A copy of a panel's code is one of all it imports too, as an update has it.
const app = new URL("../", import.meta.url).href,
  resolved = new Map(),
  copyOf = (url) => /[?&]copy=(\d+)/.exec(url ?? "")?.[1];
registerHooks({
  resolve(specifier, context, next) {
    const copy = copyOf(context.parentURL);
    // The disk answers in the window's own time (`slowDisk`), or a round is another one each time it's played.
    if (copy && specifier === "fs/promises") return next(DISK, context);
    // Each restart needs fresh module state, but the same relative import still points at the same file.
    // Resolving it again made Node check the disk for every edge of every copy's import tree.
    let found;
    if (copy && specifier.startsWith(".")) {
      const key = `${context.parentURL.split("?")[0]}\n${specifier}`;
      if (!resolved.has(key)) resolved.set(key, { ...next(specifier, context), shortCircuit: true });
      found = resolved.get(key);
    } else found = next(specifier, context);
    if (!copy || copyOf(found.url) || !found.url.startsWith(app) || found.url.includes("/test/")) return found;
    return { ...found, url: `${found.url}${found.url.includes("?") ? "&" : "?"}copy=${copy}` };
  },
});
const DISK = new URL("fake-modules/fs-at-once.mjs", import.meta.url).href;
let copies = 0;
const FRAME = 16,
  settle = async (turns = 3) => {
    for (let i = 0; i < turns; i++) await new Promise((done) => setImmediate(done));
  };
export const STOPPED = "Herdr stopped this";
const realNow = Date.now,
  atOnce = gate.through,
  views = new WeakSet(); // An element says it has anything it's asked for, so this is how a view in a view is told from one.

// The window of now: the fakes of Herdr's boxes say to it what's done to them.
let its = null;
for (const Box of [InputState, EditorState]) {
  Box.prototype.focus = function () {
    InputState.focused = this;
    if (its) its.isDirty = true; // Where the keyboard goes draws the window by itself.
  };
  Box.prototype.blur = function () {
    if (InputState.focused !== this) return;
    InputState.focused = null;
    if (its) its.isDirty = true;
  };
}
InputState.made = (box) => its?.made(box);

export class Window {
  constructor(roll = random(1)) {
    its = this;
    this.roll = roll;
    this.now = Math.max(realNow(), Date.now());
    Date.now = () => this.now;
    this.copy = 0; // Which start this is.
    this.panels = [];
    this.timers = [];
    this.errors = [];
    this.screens = new Map(); // By its panel: what it drew last.
    this.keyboard = null; // What had it as the window was last drawn: { box, panel }.
    this.told = null; // The box that was last told it has the keyboard.
    this.isDirty = true;
    this.drew = 0;
    this.boxes = [];
    this.isBrisk = false;
    InputState.focused = null;
  }
  // Until the given time the disk takes that long to answer, as on a busy computer.
  slowDisk(ms) {
    const until = this.now + ms;
    gate.through = async (_name, _args, work) => {
      if (this.now < until) await new Promise((done) => this.after(until - this.now, done));
      return work();
    };
  }
  close() {
    gate.through = atOnce;
    Date.now = realNow;
    its = null;
  }
  some(all) {
    return all[Math.floor(this.roll() * all.length)];
  }
  chance(of) {
    return this.roll() < of;
  }

  // ---- a panel's side of it

  cx(panel, more = {}) {
    const { copy } = this,
      isOver = () => this.copy !== copy || panel.isGone,
      runs = (fn, ...given) => {
        if (isOver()) return;
        try {
          return fn(...given);
        } catch (e) {
          this.failed(e);
        }
      },
      // Whether it's a timer's own work under way, and not a press or what waited for something.
      timed = (fn) => {
        this.isTimer = true;
        try {
          runs(fn, cx);
        } finally {
          this.isTimer = false;
        }
      },
      cx = {
        bind_keys() {},
        notify: (view = cx.view) => {
          if (isOver()) return;
          (view ?? panel).isDirty = true;
          this.isDirty = true;
        },
        stop_propagation() {},
        prevent_default() {},
        open_url() {},
        write_to_clipboard() {},
        read_from_clipboard: () => "",
        theme: () => ({ typography: { mono: "Nordwand Mono", mono_md: { size: 13 } } }),
        // The page's own keyboard, which takes it from a box.
        focus_handle: () => ({
          focus: () => {
            InputState.focused = null;
          },
          is_focused: () => false,
        }),
        new: (View, props) => this.nested(panel, View, props, more),
        // Nothing that waits is heard of again once its copy is gone.
        sleep: (ms) => new Promise((done) => this.after(ms, () => isOver() || done())),
        spawn: (fn) => {
          const task = runs(fn, cx);
          task?.catch?.((e) => isOver() || this.failed(e));
        },
        timer: {
          after: (ms, fn) => this.after(ms, () => timed(fn)),
          every: (ms, fn) => {
            const again = () => {
              if (isOver()) return;
              timed(fn);
              this.after(ms, again);
            };
            this.after(ms, again);
          },
        },
        ...more,
        isOver,
      };
    return cx;
  }
  // A view in a view keeps its last drawing until it's told to draw, whatever is drawn around it. Its `cx` is its own, and so is a press in it.
  nested(panel, View, props, more) {
    const cx = this.cx(panel, more),
      view = new View(props),
      entity = {
        view,
        cx,
        isDirty: true,
        released: false,
        set_props: (next) => {
          view.update?.(next);
          entity.isDirty = this.isDirty = true;
        },
        release: () => (entity.released = true),
      };
    cx.view = entity;
    views.add(entity);
    view.init?.(props, cx);
    Object.defineProperty(entity, RAW, {
      value: {
        get children() {
          throw new Error("this window reads a view by its drawing");
        },
      },
    });
    return entity;
  }
  after(ms, fn) {
    this.timers.push({ at: this.now + Math.max(ms, 1), fn });
  }
  failed(e) {
    if (e?.message === STOPPED) return; // It goes on with its next timer, as Herdr has it.
    this.errors.push(
      String(e?.stack ?? e)
        .split("\n")
        .slice(0, 6)
        .join("\n"),
    );
  }
  made(box) {
    this.boxes.push({ box, copy: this.copy });
  }
  // What Herdr runs for a panel, like a command or an answer to one, which one that's gone never hears of.
  answers(ms, fn) {
    const { copy } = this;
    return new Promise((done, fails) =>
      this.after(ms, () => {
        if (this.copy !== copy) return;
        try {
          done(fn());
        } catch (e) {
          fails(e);
        }
      }),
    );
  }

  // `make(cx, load)` gives the panel's view, and is asked again after an update: `load(path)` is `import` of this copy's code, from herdr-app.
  async add(make, { render = (view, cx) => view.render(cx), more = {} } = {}) {
    const panel = { make, render, more, view: null, cx: null };
    this.panels.push(panel);
    await this.start(panel);
    return panel;
  }
  // Its tab closes: nothing it waited for comes back, and nothing it wrote down goes with it.
  closes(panel) {
    panel.isGone = true;
    this.panels = this.panels.filter((one) => one !== panel);
    this.screens.delete(panel);
    if (this.keyboard?.panel !== panel) return;
    this.keyboard = this.told = InputState.focused = null;
  }
  async start(panel) {
    panel.cx = this.cx(panel, panel.more);
    panel.isDirty = true;
    panel.view = await panel.make(panel.cx, (path) => import(`${app}${path}?copy=${this.code}`));
  }
  // An update, or with `restart` Herdr closing and opening again. The code is another copy each time, but for `isNew: false`, which only comes
  // right after another.
  async starts({ restart = false, isNew = true } = {}) {
    const old = this.copy,
      { lender } = globalThis.tcLists ?? {};
    if (isNew || restart || !this.code) this.code = ++copies;
    if (restart) {
      for (const key of Object.keys(globalThis)) if (/^tc[A-Z]/.test(key)) delete globalThis[key];
      for (const key of Object.getOwnPropertySymbols(globalThis))
        if (/^tc[.-]/.test(Symbol.keyFor(key) ?? "")) delete globalThis[key];
      globalThis.tcLists = { ears: new Set(), lender };
      InputState.focused = null;
      this.ends(old);
    }
    host.copy = ++this.copy; // Which copy asks for a command (`commandAll` in fake-modules/herdr.mjs).
    for (const panel of this.panels) await this.start(panel);
    if (!restart) this.ends(old);
    this.isDirty = true;
    await settle();
  }
  // What the copy before had can't be read any more.
  ends(copy) {
    for (const one of this.boxes) {
      if (one.copy !== copy) continue;
      const gone = () => {
        throw new Error("a box that went with its copy");
      };
      Object.assign(one.box, {
        value: gone,
        set_value: gone,
        selected_range: gone,
        set_selected_range: gone,
        listeners: {},
      });
      if (InputState.focused === one.box) InputState.focused = null;
    }
    this.boxes = this.boxes.filter((one) => one.copy !== copy);
  }

  // ---- what happens in it

  draw() {
    this.isDirty = false;
    this.drew = this.now;
    for (const panel of this.panels) {
      try {
        if (panel.isDirty || !this.screens.has(panel)) {
          panel.isDirty = false;
          panel.screen = seen(panel.render(panel.view, panel.cx), panel.cx);
        }
        this.screens.set(panel, whole(panel.screen));
      } catch (e) {
        this.failed(e);
      }
    }
    // Who has the keyboard is told as the window has been drawn.
    const box = InputState.focused,
      panel = box && this.panels.find((panel) => this.shows(panel, box));
    if (!panel) InputState.focused = null;
    const { told } = this,
      now = panel ? box : null;
    this.keyboard = panel ? { box, panel } : null;
    if (told === now) return;
    this.told = now;
    const was = this.boxes.some((one) => one.box === told) ? told : null;
    // One that's still drawn is always told. One that isn't there any more, only sometimes.
    if (was && (this.panels.some((panel) => this.shows(panel, was)) || this.chance(0.5)))
      this.tells(was, "blur", this.has ?? this.panels[0]);
    if (panel) this.tells(now, "focus", panel);
    this.has = panel;
  }
  tells(box, event, panel, e = {}) {
    this.isKey = event === "change"; // As `isTimer`, for a test that has Herdr stop what this sets off.
    try {
      box.listeners[event]?.(e, panel.cx);
    } catch (error) {
      this.failed(error);
    } finally {
      this.isKey = false;
    }
  }
  shows(panel, box) {
    return Boolean(this.screens.get(panel)) && some(this.screens.get(panel), (one) => one.box === box);
  }
  // Time goes by: what's due is done in its order, with a draw after whatever asks for one. A panel that something moves in all the time draws
  // each frame, so with `isBrisk` a long wait looks less often.
  async pass(ms) {
    const until = this.now + ms,
      frame = this.isBrisk ? Math.max(FRAME, ms / 60) : FRAME;
    await settle();
    for (;;) {
      this.timers.sort((a, b) => a.at - b.at);
      const [next] = this.timers,
        draws = this.isDirty ? Math.max(this.now, this.drew + frame) : Infinity,
        at = Math.min(draws, next?.at ?? Infinity);
      if (at > until) break;
      this.now = Math.max(this.now, at);
      if (at === draws) this.draw();
      else {
        const due = this.timers.filter((one) => one.at <= this.now);
        this.timers = this.timers.filter((one) => one.at > this.now);
        for (const { fn } of due) fn();
      }
      await settle(2);
    }
    this.now = until;
  }

  // What a panel has on screen with this id, or in all of them.
  at(id, panel = null) {
    for (const one of panel ? [panel] : this.panels) {
      const screen = this.screens.get(one),
        found = screen && first(screen, (part) => part.id === id);
      if (found) return { ...found, panel: one };
    }
    return null;
  }
  all(accept, panel = null) {
    const out = [];
    for (const one of panel ? [panel] : this.panels)
      if (this.screens.get(one))
        each(this.screens.get(one), (part) => accept(part) && out.push({ ...part, panel: one }));
    return out;
  }
  // A press on what was last drawn. Gives whether there was something to press.
  async press(part, e = {}) {
    const one = typeof part === "string" ? this.at(part) : part;
    if (!one?.on.on_click) return false;
    try {
      one.on.on_click({ click_count: 1, ...e }, one.cx);
    } catch (error) {
      // What's still on screen of a copy that's gone does nothing but fail, at its first box. What it did before that stands.
      if (!one.cx.isOver()) this.failed(error);
    }
    await settle(1);
    return true;
  }
  // A key, or a word for one, that comes where the keyboard was as the window was last drawn. Gives the box it went to.
  async type(word) {
    const { box, panel } = this.keyboard ?? {};
    if (!box || !this.boxes.some((one) => one.box === box)) return null;
    const words = box.value(),
      now = words && !/\s$/.test(words) ? `${words} ${word}` : `${words}${word}`;
    box.set_value(now);
    box.set_selected_range({ start: now.length, end: now.length });
    this.tells(box, "change", panel);
    await settle(1);
    return box;
  }
  async enter() {
    const { box, panel } = this.keyboard ?? {};
    if (!box || !this.boxes.some((one) => one.box === box)) return null;
    // Herdr puts the line in first.
    const words = `${box.value()}\n`;
    box.set_value(words);
    box.set_selected_range({ start: words.length, end: words.length });
    this.tells(box, "change", panel);
    this.tells(box, "submit", panel, { shift: false });
    await settle(1);
    return box;
  }
  // A key that isn't a letter goes to what the box is in, from the inside out, until something stops it.
  async key(key) {
    const { box, panel } = this.keyboard ?? {};
    if (!box) return null;
    let isStopped = false;
    for (const part of above(this.screens.get(panel), (one) => one.box === box) ?? []) {
      try {
        part.on.on_key_down?.({ key }, { ...part.cx, stop_propagation: () => (isStopped = true) });
      } catch (error) {
        this.failed(error);
      }
      if (isStopped) break;
    }
    await settle(1);
    return box;
  }
}

// ---- what was drawn, as it was: a view in a view is read once, since looking in it draws it afresh

function seen(node, cx) {
  if (node === null || typeof node !== "object") return { text: String(node ?? ""), on: {}, parts: [], cx };
  if (views.has(node)) {
    if (node.released) throw new Error("a released view was drawn");
    return { entity: node };
  }
  const raw = node[RAW] ?? node,
    box = ["input", "textarea", "editor"].includes(raw.kind) ? raw.arg : null;
  return {
    id: raw.elementId,
    on: { ...raw.handlers },
    box,
    tip: raw.tip,
    // One that's switched off is still there, with a press that does nothing.
    isLive:
      (raw.calls ?? []).some(([name]) => name === "cursor_pointer") &&
      !raw.calls.some(([name, [much]]) => name === "opacity" && much < 1),
    text: raw.kind === "text_view" ? raw.arg.text : "",
    parts: [...(raw.children ?? [])].map((one) => seen(one, cx)),
    cx,
  };
}
// The same with what each view in it drew last, which draws now where it was told to.
function whole(part) {
  const { entity } = part;
  if (entity) {
    // One that was let go since is still in the last drawing of what it's in.
    if (!entity.released && (entity.isDirty || !entity.drawn)) {
      entity.isDirty = false;
      entity.drawn = seen(entity.view.render(entity.cx), entity.cx);
    }
    return entity.drawn ? whole(entity.drawn) : { on: {}, parts: [], text: "" };
  }
  return part.parts.length ? { ...part, parts: part.parts.map(whole) } : part;
}
const each = (part, does) => (does(part), part.parts.forEach((one) => each(one, does)));
const first = (part, accept) => {
  if (accept(part)) return part;
  for (const one of part.parts) {
    const found = first(one, accept);
    if (found) return found;
  }
  return null;
};
const some = (part, accept) => Boolean(first(part, accept));
const above = (part, accept) => {
  if (accept(part)) return [part];
  for (const one of part.parts) {
    const found = above(one, accept);
    if (found) return [...found, part];
  }
  return null;
};
// Its words as they're on screen, with what's typed in its boxes since.
// `isTyped` for its boxes alone.
export const wordsIn = (part, isTyped = false) => {
  const out = [];
  each(part, ({ text, box }) => out.push(box ? box.value() : isTyped ? null : text));
  return out.filter(Boolean).join(" ");
};

// ---- the books

// What was typed, a word at a time, and what each press meant for it. A test says what happened, and this what may never be:
// - a word that's lost, or that two messages have;
// - one that goes with a press that didn't show it, or after it was taken back;
// - one you dropped that's back in a box by itself;
// - one that reaches a session it wasn't for.
export class Words {
  constructor() {
    this.all = new Map(); // By the word: { place, is, went }. `is` "draft", "goes", "dropped", or "late" for one typed after a press took its box.
  }
  static in(text) {
    return String(text ?? "").match(/\bw\d+\b/g) ?? [];
  }
  next() {
    return `w${this.all.size + 1}`;
  }
  typed(word, place, { late = false } = {}) {
    this.all.set(word, { place, is: late ? "late" : "draft", pressed: 0, went: [] });
  }
  // `shown` are the words that were on screen where Send was pressed.
  sends(shown) {
    this.set(shown, "goes");
    this.presses = (this.presses ?? 0) + 1;
    for (const word of new Set(shown))
      if (this.all.has(word))
        Object.assign(this.all.get(word), { by: this.presses, pressed: this.all.get(word).pressed + 1 });
    return this.presses;
  }
  // The words that press sent, where they haven't got there yet.
  sentBy(press) {
    return [...this.all]
      .filter(([, one]) => one.by === press && one.is === "goes" && !one.went.length)
      .map(([word]) => word);
  }
  // What went already stands, and is what the box goes back to.
  drops(shown, place) {
    this.set(
      shown.filter((word) => !this.all.get(word)?.went.length),
      "dropped",
    );
    for (const [, one] of this.all) if (one.place === place && one.is === "draft") one.is = "dropped";
  }
  // Taken back, or put back: they're what you type on with.
  back(shown) {
    this.set(shown, "draft");
  }
  set(words, is) {
    for (const word of words) if (this.all.has(word)) this.all.get(word).is = is;
  }
  of(place, is) {
    return [...this.all].filter(([, one]) => one.place === place && (!is || one.is === is)).map(([word]) => word);
  }
  // A message that got there. `isFor(place)` says whether it was for whoever got it.
  arrives(text, isFor) {
    const wrong = [];
    for (const word of new Set(Words.in(text))) {
      const one = this.all.get(word);
      if (!one) continue;
      // An answer you add to goes again as a whole, with the words that went before.
      if (one.went.includes(text) || one.went.length >= Math.max(one.pressed, 1)) wrong.push(`${word} went twice`);
      one.went.push(text);
      if (one.is === "dropped") wrong.push(`${word} went after it was dropped`);
      if (one.is === "draft") wrong.push(`${word} went with no press that showed it, or after it was taken back`);
      if (one.is === "late") wrong.push(`${word} went with a press before it was typed`);
      if (!isFor(one.place)) wrong.push(`${word} went to a session it wasn't for`);
    }
    return wrong;
  }
  // `boxes` are the words in boxes and drafts on screen, and `kept` all there is that could still have one, by its name (`heldIn`).
  // `toSend` leaves out what's only said of words on their way, and is just what a press could send. `leaves(place)` is whether what went from there leaves its box for good, where an answer stays to be changed.
  wrong({ boxes, toSend = boxes, kept, leaves = () => false }) {
    const up = new Set(Words.in(boxes)),
      again = new Set(Words.in(toSend)),
      wrong = [];
    for (const [word, one] of this.all) {
      if (one.is === "dropped" && up.has(word)) wrong.push(`${word} was dropped, and is back by itself`);
      if (one.went.length && again.has(word) && leaves(one.place))
        wrong.push(`${word} went, and is still there to send`);
      if (["draft", "goes"].includes(one.is) && !one.went.length && !heldIn(kept, word).length)
        wrong.push(`${word} is lost`);
    }
    return wrong;
  }
}

// Where in all this a word is: each place it's at, with what's there.
export function heldIn(kept, word) {
  const has = new RegExp(`\\b${word}\\b`),
    out = [],
    look = (it, path) => {
      if (it instanceof Map) it = Object.fromEntries(it);
      if (it && typeof it === "object") for (const [key, value] of Object.entries(it)) look(value, `${path}.${key}`);
      else if (typeof it === "string" && has.test(it)) out.push(`${path}: ${JSON.stringify(it)}`);
    };
  look(kept, "");
  return out;
}

// Does `steps` things of `does`, by name and at random, and checks after each. `begins(it)` gives { does, often, wrong, ends }: `often` is how much
// likelier one is than the rest, `wrong()` what's amiss by now, and `ends()` lets everything come to rest and says what's amiss then.
// Throws with the seed and every step up to there, which `SEED=<n>` does again. `WORD=w7` says after each step where that word is, in `kept()`.
export async function anyOrder(seed, steps, begins) {
  const it = new Window(random(seed * 7919)),
    done = [],
    fails = (wrong) => {
      if (wrong.length) throw new Error(`seed ${seed}: ${[...new Set(wrong)].join("; ")}\n  ${done.join("\n  ")}`);
    };
  try {
    const { does, often = {}, wrong, ends, kept } = await begins(it),
      names = Object.keys(does).flatMap((name) => Array(often[name] ?? 1).fill(name));
    fails([...it.errors, ...(await wrong())]);
    for (let tries = 0; done.length < steps && tries < steps * 20; tries++) {
      const name = it.some(names),
        said = await does[name]();
      if (said === false) continue; // There was nothing to do it to.
      done.push(said ? `${name}: ${said}` : name);
      if (process.env.SAYS === "2") console.log(done.at(-1)); // Right as it's done, among what a harness says itself.
      if (process.env.WORD) console.log([done.at(-1), ...heldIn(kept(), process.env.WORD)].join("\n      "));
      fails([...it.errors, ...(await wrong())]);
    }
    done.push("the end");
    fails([...it.errors, ...(await ends()), ...(await wrong())]);
    return done;
  } finally {
    delete host.refuseShared;
    delete host.afterShared;
    it.close();
  }
}
// `runs` tests of it, each from its own seed. `STEPS=<n>` says how long one is, and `SAYS=1` has it print what it did.
// More than `AT_ONCE` go in a program of their own by that many, one after the other, since the code each loads is never let go: forty in one took 3 GB.
const AT_ONCE = 8;
// What run-tests.sh gives a file, which a program that the file starts doesn't get. Without it Node keeps what it could let go.
export const HEAP = "--max-old-space-size=1024";
// `atOnce` is for a file whose rounds load more than most.
// `known` are rounds that fail and why, { [seed]: reason }, for a fault that can't be mended yet.
export function rounds(name, { from, runs, begins, atOnce = AT_ONCE, known = {}, grouped = false }) {
  const { STEPS = 30, SAYS } = process.env;
  // `grouped` keeps that shape, and the name that goes with it, for a file with no more than `atOnce`. The program it starts has a SEED.
  if (runs > atOnce || (grouped && !process.env.SEED)) {
    leaveRoom();
    const { NODE_TEST_CONTEXT: _, ...env } = process.env; // With it, Node takes the program for a part of this one.
    for (let seed = from; seed < from + runs; seed += atOnce) {
      const now = Math.min(atOnce, from + runs - seed);
      test(`${name} (${seed} to ${seed + now - 1})`, () => {
        const { status, stdout, stderr } = spawnSync(process.execPath, [HEAP, process.argv[1]], {
          env: { ...env, SEED: seed, RUNS: now },
          encoding: "utf8",
        });
        if (SAYS) console.log(stdout);
        if (status) throw new Error(/Error: (seed [^]*?)\n\s+at /.exec(stdout)?.[1] ?? `${stdout}\n${stderr}`);
      });
    }
    return;
  }
  for (let seed = from; seed < from + runs; seed++)
    test(`${name} (${seed})`, { todo: known[seed] ?? false }, async () => {
      const done = await anyOrder(seed, Number(STEPS), begins);
      if (SAYS) console.log(done.join("\n"));
    });
}
