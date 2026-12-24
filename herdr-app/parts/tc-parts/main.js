// The board: every part of our Herdr UI in each of its states, drawn by the parts themselves with made-up words, for
// ../../board.mjs to photograph and check. For development only, so the installer never sees it. What's on it is sections.js.
//
// It's laid out as sheets side by side, each small enough to be seen at full size, and a turn is as many as the window has room
// for. Each part is a view of its own, so one that's slow or broken is only itself. board.json in the app's folder says what to
// show, and board-out-<n>.json what it came to.

import { View, div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import "./shared/probe.js";
import { appHome, checking, readTextFile, theme, writeTextFile } from "herdr";
import { ink } from "./ink.js";
import { SECTIONS } from "./sections.js";
import { STAMP } from "./stamp.js";
import { ROOM, placed } from "./zoom.js";
import { followCodeFont } from "./shared/code-font.js";
import { TEXT, UI_FONT, dress, isDark, lookOf } from "./shared/look.js";
import { Motion, setStill } from "./shared/motion.js";
import { Tips } from "./shared/tip.js";

// As much as a session sees at full size in one picture, or as the window has room for on a smaller screen.
let WIDE = 1880,
  TALL = 1960;
const PAD = 24,
  NAME = 132,
  HEAD = 44,
  APART = 18;
const inside = () => WIDE - 2 * PAD - NAME - 16;
function fit() {
  const { width, height } = globalThis.window?.viewport_size?.() ?? {};
  WIDE = Math.min(WIDE, Math.floor(width ?? WIDE));
  TALL = Math.min(TALL, Math.floor(height ?? TALL));
  ROOM.wide = Math.min(ROOM.wide, inside());
}
// Numbers left free after a part's, for one that draws a few more the next time.
const SPARE = 16;
// A part is timed over a few draws, in each for as long as the clock can tell. Herdr cuts a draw off at 50 ms.
const TURN_MS = 5,
  TIMES = 5;

const ends = /@(over|down)$/;

// One part: its name, and its states in a line that wraps, each under what it is.
export class Part extends View {
  init({ own }, cx) {
    this.own = own;
    this.motion = new Motion();
    this.motion.tips = new Tips();
    this.made = own.make?.(cx); // For what no draw may make.
    own.boxes = new Map();
    own.it = this;
  }
  // The same thing at rest, pointed at and pressed. `draw` takes the end of its id, and `w` is how wide a main button is, which is
  // told by the pointer itself where it is (metal.js).
  held(draw, { says = ["Resting", "Pointed at", "Pressed"], key = null, w = 72 } = {}) {
    return ["", "@over", "@down"].map((end, i) => {
      if (key && end) Object.assign(this.motion.key(`${key}${end}`), { x: 20, w, lit: true, down: end === "@down" });
      const el = draw(end);
      if (end) this.motion.over.add(`${key ?? ""}${end}`);
      return [says[i], el];
    });
  }
  states(t, cx) {
    const { draw, id } = this.own;
    ink.at = `${id} `;
    const all = draw(t, this, cx).map(([says, el], i) => {
      ink.at = `${id} ${i} `; // One given as a function has its names to itself.
      return [says, typeof el === "function" ? el() : el];
    });
    ink.at = "";
    return all;
  }
  render(cx) {
    const { own } = this;
    setStill(true); // Each draw, since our panels ask the system about it at their own time.
    return this.motion.drawing(cx, () => {
      const t = dress(this.motion.on(theme(), cx));
      followCodeFont(cx);
      ink.first = own.first ?? 0;
      ink.leaves = [];
      ink.boxes = own.boxes;
      own.error = null;
      let states;
      try {
        states = own.time ? this.timed(t, cx) : this.states(t, cx);
        for (const id of globalThis.partsProbe?.drawn.keys() ?? []) if (ends.test(id)) this.motion.over.add(id);
      } catch (error) {
        ink.at = "";
        own.error = `${error?.message ?? error} ${error?.stack ?? ""}`.slice(0, 600);
        states = [["", div().text_color(t.error_words).child(`Couldn't draw. ${own.error}`)]];
      }
      own.leaves = ink.leaves;
      if (ink.photo === null) own.plain = ink.leaves; // The ones that were laid out as they are, which say how wide they are.
      // The captions are the board's own, so they aren't among what's checked.
      ink.leaves = null;
      return h_flex()
        .w(WIDE - 2 * PAD)
        .items_start()
        .gap(16)
        .font_family(UI_FONT)
        .text_size(TEXT)
        .text_color(t.foreground)
        .child(div().w(NAME).flex_none().pt(20).font_medium().text_color(t.muted).child(own.name))
        .child(
          h_flex()
            .w(inside())
            .flex_wrap()
            .items_start()
            .gap_x(26)
            .gap_y(14)
            .children(
              states.map(([says, el]) =>
                v_flex()
                  .gap(4)
                  .max_w(inside())
                  .children(says ? [div().text_size(11).text_color(t.dim).child(says)] : [])
                  .child(el),
              ),
            ),
        );
    });
  }
  timed(t, cx) {
    const { own } = this,
      at = Date.now();
    let times = 0,
      states;
    do {
      ink.leaves = [];
      states = this.states(t, cx);
      times++;
    } while (Date.now() - at < TURN_MS);
    (own.took ??= []).push((Date.now() - at) / times);
    own.time = own.took.length < TIMES;
    // The middle one, since a first draw also reads what the later ones keep, and other programs take their turns.
    if (!own.time) own.ms = own.took.sort((a, b) => a - b)[TIMES >> 1];
    return states;
  }
}

// Where the small things and the room for their copies are on a sheet whose part starts at `y`.
const zoomed = (cells, y) => {
  const on = (at) => ({ ...at, x: at.x + PAD + NAME + 16, y: at.y + y });
  return placed(cells, ROOM.wide).at.map(({ small, big }) => ({ small: on(small), big: on(big) }));
};

export default class Board extends View {
  init(_props, cx) {
    this.sections = SECTIONS;
    this.parts = SECTIONS.flatMap((section) =>
      section.parts.map((part) => ({ ...part, section, id: `${section.id}: ${part.name}` })),
    );
    this.asked = { n: 0 };
    this.tall = new Map();
    this.whole = new Map();
    this.turn = null;
    this.sheets = null;
    if (checking()) return;
    for (const part of this.parts) part.view = cx.new(Part, { own: part });
    cx.timer.every(40, (cx) => cx.spawn((cx) => this.look(cx)));
  }

  async look(cx) {
    if (this.busy) return;
    this.busy = true;
    try {
      const next = JSON.parse(await readTextFile(`${appHome()}/board.json`));
      if (next.stamp === STAMP && next.n !== this.asked.n) {
        this.asked = next;
        const said = await this.answer(next, cx);
        await writeTextFile(`${appHome()}/board-out-${next.n}.json`, JSON.stringify({ n: next.n, ...said }));
      }
    } catch (error) {
      if (this.asked.n) console.log(`BOARD ${error?.message ?? error} ${JSON.stringify(error?.stack ?? "")}`); // No file yet, or half written.
    } finally {
      this.busy = false;
    }
  }
  again(cx, parts = this.shown()) {
    cx.notify();
    for (const { view } of parts) cx.notify(view);
  }
  shown = () => (this.turn === null ? this.parts : this.turn.flatMap(({ parts }) => parts));

  async answer({ does, only, turn, photo }, cx) {
    if (does === "sheets") {
      this.turn = null;
      ink.photo = null;
      fit();
      this.only = only?.length ? new Set(only) : null;
      this.measuring = true;
      this.again(cx);
      // Until every part has said how tall it is, and none says otherwise for a moment.
      for (let left = 50, was = null; left--;) {
        await cx.sleep(60);
        const now = JSON.stringify([...this.tall]);
        if (this.tall.size === this.wanted().length && now === was) break;
        was = now;
      }
      this.measuring = false;
      this.sheets = this.paged();
      return {
        sheets: this.sheets.map(({ name, sections, tall, parts }) => ({
          name,
          sections,
          tall,
          parts: parts.map(({ id, name, y, tall, cells }) => ({
            id,
            name,
            y,
            tall,
            zoom: cells && zoomed(cells, y),
          })),
        })),
        wide: WIDE,
        width: globalThis.window?.viewport_size?.().width ?? WIDE,
        dark: isDark(dress(theme())),
        missing: this.wanted()
          .filter(({ id }) => !this.tall.has(id))
          .map(({ id }) => id),
      };
    }
    if (does === "theme") return { dark: isDark(dress(theme())) };
    if (does === "time") {
      ink.photo = null;
      this.turn = null; // Only what's in the window is drawn.
      cx.notify();
      await cx.sleep(60);
      for (const part of this.wanted()) Object.assign(part, { time: true, took: [], ms: undefined });
      // One that's cut off gets another turn, and then has no time.
      for (let stuck = 0; stuck < 2;) {
        const now = this.wanted().filter(({ time }) => time),
          many = () => now.reduce((sum, { took }) => sum + took.length, 0),
          had = many();
        if (!now.length) break;
        for (const { view } of now) cx.notify(view);
        for (let wait = 20; wait-- && many() === had;) await cx.sleep(25);
        stuck = many() === had ? stuck + 1 : 0;
      }
      await cx.sleep(60);
      return { times: this.wanted().map(({ id, ms, real }) => ({ id, ms, real })) };
    }
    if (does === "turn") {
      ink.photo = photo ?? null;
      this.turn = turn.map((i) => this.sheets[i]);
      let first = 0;
      for (const part of this.shown()) {
        part.first = first;
        first += (part.leaves?.length ?? 0) + SPARE;
      }
      this.again(cx);
      await cx.sleep(photo === null || photo === undefined ? 260 : 90);
      if (photo === null || photo === undefined) this.again(cx); // What a first draw measured is in the second.
      await cx.sleep(60);
      return {
        dark: isDark(dress(theme())),
        leaves: photo === 0 ? this.told() : undefined,
        errors: this.shown()
          .filter(({ error }) => error)
          .map(({ id, error }) => ({ id, error })),
      };
    }
    return {};
  }
  wanted = () => this.parts.filter(({ section }) => !this.only || this.only.has(section.id));

  // Sections go on one after another, and a sheet ends where the next part doesn't fit.
  paged() {
    const sheets = [];
    let sheet = null;
    for (const part of this.wanted()) {
      const tall = Math.ceil(this.tall.get(part.id) ?? 0);
      const fresh = !sheet || sheet.at !== part.section,
        head = fresh ? HEAD : 0;
      if (
        !sheet ||
        sheet.tall + head + tall + PAD > TALL ||
        (part.section.alone && fresh) ||
        (fresh && sheet.at?.alone)
      ) {
        sheet = { parts: [], heads: [], sections: [], tall: PAD, at: null };
        sheets.push(sheet);
      }
      if (sheet.at !== part.section) {
        sheet.heads.push({ name: part.section.name, y: sheet.tall });
        sheet.sections.push(part.section.id);
        sheet.tall += HEAD;
        sheet.at = part.section;
      }
      sheet.parts.push(Object.assign(part, { y: sheet.tall, tall }));
      sheet.tall += tall + APART;
    }
    for (const one of sheets) one.name = one.sections.join("-");
    return sheets;
  }

  // Words that can be cut, again with all the room they want and out of sight, for how wide they'd be.
  lengths() {
    return this.shown().flatMap((part) =>
      (part.plain ?? []).flatMap(({ el, kind, says }, i) => {
        const up = [el, el.within, el.within?.within, el.within?.within?.within].filter(Boolean);
        if (kind !== "words" || !up.slice(0, 2).some((one) => one.set_truncate)) return [];
        const from = (name) => up.find((one) => one[name] !== undefined)?.[name],
          weight = ["font_semibold", "font_bold", "font_medium"].find((name) => from(`set_${name}`)),
          family = from("set_font_family");
        return [
          div()
            .id(`long-${part.id}-${i}`)
            .absolute()
            .top(0)
            .left(0)
            .text_color("#00000000")
            .whitespace_nowrap()
            .text_size(from("set_text_size") ?? TEXT)
            .when(Boolean(weight), (e) => e[weight]())
            .when(Boolean(family), (e) => e.font_family(family))
            .on_size_change((size) => this.whole.set(`${part.id} ${i}`, size.width))
            .child(says),
        ];
      }),
    );
  }

  // What each piece of text and each icon is, for ../ink.mjs.
  told() {
    return this.shown().flatMap((part) =>
      (part.leaves ?? []).map(({ el, kind, says }, i) => {
        const up = [];
        for (let one = el; one; one = one.within) up.push(one);
        const from = (name) => up.find((one) => one[name] !== undefined)?.[name],
          cuts = up.slice(0, 2).some((one) => one.set_truncate);
        return {
          n: (part.first ?? 0) + i,
          part: part.id,
          kind,
          says: says.slice(0, 200),
          size: from("set_text_size") ?? TEXT,
          cuts,
          box: part.boxes.get(i) ?? null,
          whole: this.whole.get(`${part.id} ${i}`) ?? null,
          read: up.some((one) => one.opens),
          row: up.slice(1, 4).map((one) => (one.key ??= Math.random().toString(36).slice(2, 9))),
        };
      }),
    );
  }

  render(cx) {
    if (checking()) return div(); // Herdr's own look at a mod draws it once, with none of its parts made.
    const t = dress(theme()),
      dark = ink.photo !== null,
      page = dark ? "#000000" : t.background;
    const whole = div()
      .id("board")
      .relative()
      .size_full()
      .overflow_hidden()
      .bg(page)
      .font_family(UI_FONT)
      .text_size(TEXT);
    if (this.turn === null)
      return whole.children(
        this.wanted().map((part) =>
          div()
            .id(`tall-${part.id}`)
            .absolute()
            .top(0)
            .left(0)
            .child(part.view)
            .on_size_change((size) => this.tall.set(part.id, size.height)),
        ),
      );
    return whole
      .children(
        this.turn.map((sheet, i) =>
          div()
            .absolute()
            .top(0)
            .left(i * WIDE)
            .w(WIDE)
            .h(TALL)
            .children(
              sheet.heads.map(({ name, y }) =>
                h_flex()
                  .absolute()
                  .top(y)
                  .left(PAD)
                  .w(WIDE - 2 * PAD)
                  .h(HEAD - 14)
                  .items_center()
                  .border_b_1()
                  .border_color(dark ? page : lookOf(t).rule)
                  .text_size(16)
                  .font_semibold()
                  .text_color(dark ? page : t.foreground)
                  .child(name),
              ),
            )
            .children(sheet.parts.map((part) => div().absolute().top(part.y).left(PAD).child(part.view))),
        ),
      )
      .children(dark ? [] : this.lengths());
  }
}
