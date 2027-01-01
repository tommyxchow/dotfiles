// The Kitchen sink: every part of our Herdr UI in each of its states, drawn by the parts themselves with made-up words, for
// ../../kitchen-sink.mjs to photograph and check. For development only, so the installer never sees it. What's on it is sections.js.
//
// It's laid out as sheets side by side, each small enough to be seen at full size, and a turn is as many as the window has room
// for. Each part is a view of its own, so one that's slow or broken is only itself. sink.json in the app's folder says what to
// show, and sink-out-<n>.json what it came to.

import { View, div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { appHome, checking, readTextFile, theme, writeTextFile } from "herdr";
import {
  base,
  between,
  drawnWhole,
  enter,
  isCut,
  openWorld,
  READ_ROUNDS,
  wake,
  within,
  worldOf,
} from "./sink-world.js";
import { SPARE, columnBefore, cutOff, ink, isFloating, scrollsOf, upOf } from "./ink.js";
import { shapes, toldShapes } from "./shapes.js";
import { writeReply } from "./reply.js";
// Over what ink.js does, since it goes by what an id is called, and a name of our own would hide its end: nothing would look pointed at.
import "./shared/probe.js";
import { SECTIONS } from "./sections.js";
import { STAMP } from "./stamp.js";
import { ROOM, placed } from "./zoom.js";
import { followCodeFont } from "./shared/code-font.js";
import { TEXT, dress, isDark, lookOf } from "./shared/look.js";
import { uiFont } from "./shared/interface-font.js";
import { Motion, setStill } from "./shared/motion.js";
import { marksLayer } from "./shared/soft-marks.js";
import { oneRead } from "./shared/one-read.js";
import { Tips } from "./shared/tip.js";

between.forget = () => oneRead(() => {}, 0);

// As much as a session sees at full size in one picture, or as the window has room for on a smaller screen.
let WIDE = 1256,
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
// A part is timed over a few draws, in each for as long as the clock can tell. Herdr cuts a draw off at 50 ms.
const TURN_MS = 5,
  TIMES = 5,
  STEP_MS = 60,
  OPENS_MS = 15_000, // Far more than the fullest page takes to open on a busy computer.
  CUT_MOST = 3; // How many pages can take longer than that.

let keys = 0; // Of what the words are in.
const ends = /@(over|down)$/,
  realNow = () => globalThis.sinkClock.now(); // The made-up one goes slower after a while.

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
  // told by the pointer itself where it is (metal.js). ../probe.js does the rest, by how an id ends.
  held(draw, { says = ["Resting", "Pointed at", "Pressed"], key = null, w = 72 } = {}) {
    return ["", "@over", "@down"].map((end, i) => {
      if (key && end) Object.assign(this.motion.key(`${key}${end}`), { x: 20, w, lit: true, down: end === "@down" });
      const el = draw(end);
      if (end) this.motion.over.add(`${key ?? ""}${end}`);
      return [says[i], el];
    });
  }
  // For a switch what's picked, and for a button whether it's on. Nothing is pressed here, so each is as it starts.
  picks = (_name, start, t) => [start, t, () => {}];
  turns = (_name, start, draw) => draw(start, () => {});
  states(t, cx) {
    const { draw, id, pages } = this.own;
    if (pages) {
      const failed = pages.find(({ error }) => error);
      if (failed)
        this.own.error = `${failed.says}: ${failed.error?.message ?? failed.error} ${failed.error?.stack ?? ""}`.slice(
          0,
          600,
        );
      return pages.map((page) => [page.says, boxed(t, page)]);
    }
    ink.at = `${id} `;
    const all = draw(t, this, cx).map(([says, el], i) => {
      ink.at = `${id} ${i} `; // One given as a function has its names to itself.
      return [says, typeof el === "function" ? el() : el];
    });
    ink.at = "";
    return all;
  }
  render(cx) {
    this.own.isCut = true; // Until it ends, which one that Herdr cuts off never does.
    const all = within(base, () => this.drawn(cx));
    this.own.isCut = false;
    this.own.draws = (this.own.draws ?? 0) + 1;
    return all;
  }
  drawn(cx) {
    const { own } = this;
    setStill(true); // Each draw, since our panels ask the system about it at their own time.
    return this.motion.drawing(cx, () => {
      const t = dress(this.motion.on(theme(), cx));
      followCodeFont(cx);
      shapes.part = own.id;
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
      own.says = states.map(([says]) => says).filter(Boolean);
      own.leaves = ink.leaves;
      if (ink.photo === null) own.plain = ink.leaves; // The ones that were laid out as they are, which say how wide they are.
      // The captions are its own, so they aren't among what's checked.
      ink.leaves = null;
      return h_flex()
        .relative()
        .children(marksLayer(t, cx)) // Once for the part, which draws many times over while it's timed.
        .w(WIDE - 2 * PAD)
        .items_start()
        .gap(16)
        .font_family(uiFont())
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
      at = realNow();
    let times = 0,
      states;
    do {
      ink.leaves = [];
      states = this.states(t, cx);
      times++;
    } while (realNow() - at < TURN_MS);
    (own.took ??= []).push((realNow() - at) / times);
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

// A whole page in a box of its own size.
export const boxed = (t, { view, w, h, bg, error }) =>
  Object.assign(div(), { bare: true }) // The window's edge, which is no box of ours.
    .relative()
    .flex_none()
    .w(w)
    .h(h)
    .overflow_hidden()
    .rounded(8)
    .border_1()
    .border_color(lookOf(t).line)
    .bg(t[bg] ?? t.background)
    .child(
      error
        ? div()
            .text_color(t.error_words)
            .child(`Couldn't open. ${error.message ?? error}`)
        : view,
    );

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
    this.only = new Set(); // Nothing until it's asked for.
    if (checking()) return;
    for (const part of this.parts) part.view = cx.new(Part, { own: part });
    cx.timer.every(40, (cx) => cx.spawn((cx) => this.look(cx)));
  }

  async look(cx) {
    if (this.busy) return;
    this.busy = true;
    try {
      const next = JSON.parse(await readTextFile(`${appHome()}/sink.json`));
      if (next.stamp === STAMP && next.n !== this.asked.n) {
        this.asked = next;
        const said = await this.answer(next, cx).catch((error) => ({
          failed: `${error?.message ?? "it ran out of memory"} ${error?.stack ?? ""}`, // Then the engine has no room for an error either.
        }));
        await writeReply(`${appHome()}/sink-out-${next.n}.json`, { n: next.n, ...said }, writeTextFile);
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
  // Each view of a page only draws when it's told to, and a page takes a while, so it's waited for.
  async inked(cx) {
    const pages = this.shown().flatMap(({ pages = [] }) => pages.filter(({ made }) => made)),
      was = pages.map(({ made }) => made.draws);
    for (const { view, made } of pages) for (const one of [view, ...made.views].filter(Boolean)) wake(cx, one);
    for (let waits = 0; waits < 100 && pages.some(({ made }, i) => made.draws === was[i]); waits++) await cx.sleep(20);
  }
  shown = () => (this.turn === null ? this.parts : this.turn.flatMap(({ parts }) => parts));

  async answer({ does, only, turn, photo }, cx) {
    // The turn that's up, with each box in a color of its own.
    if (does === "boxes") {
      Object.assign(shapes, { on: true, all: [] });
      this.again(cx);
      await this.inked(cx);
      await cx.sleep(90);
      const cut = (await drawnWhole(cx, this.shown())).map(({ id }) => id);
      return { cut, shapes: toldShapes((world) => this.pageOf(world), lookOf(dress(theme())).field) };
    }
    shapes.on = false;
    if (does === "sheets") {
      this.turn = null;
      ink.photo = null;
      fit();
      this.only = only?.length ? new Set(only) : null;
      await this.open(cx, only);
      await this.measure(cx);
      this.sheets = this.paged();
      return {
        sheets: this.sheets.map(({ name, sections, tall, parts }) => ({
          name,
          sections,
          tall,
          pages: parts.some(({ pages }) => pages),
          parts: parts.map(({ id, name, says, section, not, y, tall, cells }) => ({
            id,
            name,
            says,
            section: section.name,
            sectionId: section.id,
            sectionNot: section.not,
            not,
            y,
            tall,
            zoom: cells && zoomed(cells, y),
          })),
        })),
        wide: WIDE,
        left: PAD + NAME + 16, // Where a part's own pictures start, past its name.
        order: this.parts.map(({ id, section }) => [id, section.id]),
        width: globalThis.window?.viewport_size?.().width ?? WIDE,
        dark: isDark(dress(theme())),
        missing: this.wanted()
          .filter(({ id }) => !this.tall.has(id))
          .map(({ id }) => id),
      };
    }
    if (does === "theme") return { dark: isDark(dress(theme())), page: theme().background };
    // After a change of theme. Code on a page is read again to have its new colors, and only an open world has anything to read.
    if (does === "recolor") {
      for (const { pages = [] } of this.parts)
        for (const page of pages)
          if (page.view && page.recolors)
            await this.unlessCut(page, cx, (cx) =>
              this.inWorld(page, () => {
                this.opening = page;
                cx.notify();
                return this.goOn(page, cx);
              }),
            );
      return {};
    }
    if (does === "time") {
      ink.photo = null;
      this.turn = null; // Only what's in the window is drawn.
      this.timing = true;
      cx.notify();
      await cx.sleep(60);
      const timed = this.wanted().filter(({ pages }) => !pages); // A whole page's time is stress.mjs's to tell.
      for (const part of timed) Object.assign(part, { time: true, took: [], ms: undefined });
      // One that's cut off gets another turn, and then has no time.
      for (let stuck = 0; stuck < 2;) {
        const now = timed.filter(({ time }) => time),
          many = () => now.reduce((sum, { took }) => sum + took.length, 0),
          had = many();
        if (!now.length) break;
        for (const { view } of now) cx.notify(view);
        for (let wait = 20; wait-- && many() === had;) await cx.sleep(25);
        stuck = many() === had ? stuck + 1 : 0;
      }
      await cx.sleep(60);
      this.timing = false;
      return { times: timed.map(({ id, ms, real }) => ({ id, ms, real })) };
    }
    if (does === "turn") {
      ink.photo = photo ?? null;
      this.turn = turn.map((i) => this.sheets[i]);
      let first = 0;
      for (const part of this.shown()) {
        part.first = first;
        first += (part.leaves?.length ?? 0) + SPARE;
      }
      if (photo === 0) Object.assign(ink, { views: new Map(), next: first });
      this.again(cx);
      await this.inked(cx);
      await cx.sleep(photo === null || photo === undefined ? 260 : 90);
      if (photo === null || photo === undefined) this.again(cx); // What a first draw measured is in the second.
      await cx.sleep(60);
      await drawnWhole(cx, this.shown());
      return {
        dark: isDark(dress(theme())),
        leaves: photo === 0 ? this.told() : undefined,
        wants: photo === 0 ? this.wants() : undefined,
        cut: photo === undefined ? [] : this.cut(),
        errors: this.shown()
          .filter((part) => part.error || isCut(part))
          .map(({ id, error }) => ({ id, error: error || "this computer was too full for Herdr to draw all of it" })),
      };
    }
    return {};
  }
  // Whole pages, one after another, each with a moment to read its made-up files (sink-world.js).
  // While a page's world is open its code reads from it, and what it waits for comes.
  async inWorld(page, does) {
    const world = (page.made ??= worldOf(within(worldOf(), page.world))); // Its facts are from the moment its clock starts.
    world.failed = (error) => (page.error ??= error);
    const close = (page.close = openWorld(world));
    enter(world);
    try {
      await does(world);
    } catch (error) {
      page.error = error;
    } finally {
      ink.at = "";
      close();
      this.opening = null;
      enter(base);
    }
  }
  // What it does once it's read, like opening a file.
  async goOn(page, cx) {
    within(page.made, () => page.later(cx));
    cx.notify(page.view);
    await cx.sleep(page.rests ?? 20);
    await this.restOf(page, cx);
  }
  // Until nothing it asked for is still to come, and it's drawn with all of that, which may have it ask for more.
  async restOf({ made: world, view }, cx) {
    let asked = -1,
      drawn = { work: -1, draws: 0 };
    for (let turns = 0; turns < 300; turns++) {
      if (!world.due && asked === world.work) {
        if (drawn.work !== asked) {
          drawn = { work: asked, draws: world.draws };
          cx.notify(view);
        } else if (world.draws > drawn.draws) return;
      }
      asked = world.work;
      await cx.sleep(5);
    }
  }
  // Herdr ends a task whose code goes on for too long without a word, and what waits for it waits for ever. So a page opens in one of its own.
  async unlessCut(page, cx, opens) {
    let isDone = false;
    cx.spawn(async (cx) => {
      await opens(cx);
      isDone = true;
    });
    for (const until = realNow() + OPENS_MS; !isDone && realNow() < until;) await cx.sleep(10);
    if (isDone) return;
    page.isCut = true;
    page.error = new Error("Herdr cut it off as it opened or changed its colors");
    page.made?.cuts.clear(); // Nothing more of it is drawn, so nothing waits for that.
    page.close?.();
    this.opening = null;
    enter(base);
  }
  async open(cx, only) {
    const cut = [];
    for (const part of this.parts)
      for (const page of part.pages ?? []) {
        if (page.view || (only?.length && !only.includes(part.section.id))) continue;
        globalThis[Symbol.for("herdr.repoStatus.v2")]?.clear(); // Files and Changes keep what Git said last, by folder.
        await this.unlessCut(page, cx, (cx) =>
          this.inWorld(page, async (world) => {
            ink.at = `${part.id} ${page.says} `;
            page.view = page.open(cx);
            ink.at = "";
            this.opening = page; // What a first draw asks for is read too.
            cx.notify();
            await cx.sleep(30);
            // A few times, since the sidebar says some things only once a page that shows them has said it's there, and then until
            // a round asks for as much as the one before.
            for (let rounds = 0, same = 0, had = -1; rounds < READ_ROUNDS && same < 2; rounds++) {
              const before = world.work;
              let from = realNow();
              world.rounds++;
              // In a real window each of these is a step of its own, and Herdr ends one that goes on for half a second.
              for (const does of [...world.next.splice(0), ...world.ticks]) {
                if (realNow() - from > STEP_MS) {
                  await cx.sleep(1);
                  from = realNow();
                }
                does(cx);
              }
              await this.restOf(page, cx);
              same = world.work - before === had ? same + 1 : 0;
              had = world.work - before;
            }
            page.kept = world.store;
            if (page.later) await this.goOn(page, cx);
          }),
        );
        if (page.isCut) cut.push(`${part.id}, ${page.says}`);
        // Something they share never comes, and a minute of silence would only say that the window never answered.
        if (cut.length === CUT_MOST) throw new Error(`these never finished opening: ${cut.join("; ")}`);
      }
  }
  // How tall each part is, once two draws of all of them say the same: a height is only known when the frame after its draw is there, which
  // on a full computer takes a while.
  async measure(cx) {
    for (let rounds = 0, was = null; rounds < 12; rounds++) {
      const parts = this.wanted(),
        from = parts.map(({ draws = 0 }) => draws);
      this.again(cx, parts);
      // One that Herdr cut off is asked again in the next round.
      for (let waits = 0; waits < 100 && parts.some(({ draws = 0 }, i) => draws === from[i]); waits++)
        await cx.sleep(20);
      const now = JSON.stringify(parts.map(({ id }) => this.tall.get(id) ?? null));
      if (now === was && !now.includes("null") && !parts.some(({ isCut }) => isCut)) return;
      was = now;
    }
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

  // Which page a made-up world is of, as told() names it, or null for the one that every part shares.
  pageOf(world) {
    for (const { id, pages = [] } of this.shown())
      for (const { made, says } of pages) if (made === world) return `${id}, ${says}`;
    return null;
  }

  // The parts whose photos don't go together, as told() names them.
  cut() {
    const pages = cutOff();
    return this.shown().flatMap(({ id, pages: own = [] }) =>
      own.filter(({ made }) => pages.includes(made)).map(({ says }) => `${id}, ${says}`),
    );
  }

  // What has to be in sight on the pages of these photos, for ../ink.mjs.
  wants = () =>
    this.shown().flatMap(({ id, pages = [] }) =>
      pages
        .filter(({ shows, foot }) => shows || foot)
        .map(({ says, h, shows, foot }) => ({ part: `${id}, ${says}`, tall: h, shows, foot })),
    );

  // What each piece of text and each icon is, for ../ink.mjs. `within` is everything it's in, from the inside out.
  told() {
    const columnOf = (el) => {
      const column = columnBefore(el);
      return column && { wide: column.wide, leaves: column.leaves.map((one) => (one.key ??= ++keys)) };
    };
    const facts = ({ el, kind, says, prose = false }) => {
      const up = [];
      for (let one = el; one; one = one.within) up.push(one);
      const from = (name) => up.find((one) => one[name] !== undefined)?.[name],
        within = up.map((one) => (one.key ??= ++keys)),
        chain = [];
      for (let one = el; one; one = upOf(one)) chain.push([(one.key ??= ++keys), one.named ?? null]);
      return {
        kind,
        prose,
        floats: up.find((one) => one.raised || (one.loose && one.filled))?.key ?? null,
        says: says.slice(0, 200),
        size: from("set_text_size") ?? TEXT,
        code: ![undefined, uiFont()].includes(from("set_font_family")),
        read: up.some((one) => one.opens),
        cuts: up.slice(0, 2).some((one) => one.set_truncate),
        row: within.slice(1, 4),
        within,
        chain, // The same past the edge of a view, each with its id.
        scrolls: scrollsOf(el),
        isOver: isFloating(el),
        column: kind === "words" ? columnOf(el) : null,
      };
    };
    return [
      ...this.shown().flatMap((part) =>
        (part.leaves ?? []).map((leaf, i) => ({
          ...facts(leaf),
          n: (part.first ?? 0) + i,
          part: part.id,
          box: [part.boxes.get(i), part.boxes.get(leaf.says)].find((one) => one?.says === leaf.says)?.px ?? null, // One in its place before was another text.
          whole: this.whole.get(`${part.id} ${i}`) ?? null,
        })),
      ),
      // How wide the words of a page wanted to be isn't asked, so none of its count as cut.
      ...this.shown().flatMap((part) =>
        (part.pages ?? []).flatMap(({ says, made }) =>
          [...ink.views.values()]
            .filter(({ page }) => page === made)
            .flatMap(({ first, leaves }) =>
              leaves.map((leaf, i) => ({
                ...facts(leaf),
                n: first + i,
                part: `${part.id}, ${says}`,
                page: true,
                box: null,
                whole: null,
              })),
            ),
        ),
      ),
    ].filter(({ kind, within }) => kind === "words" || within.length > 1); // An icon that was made and never put anywhere isn't on it.
  }

  render(cx) {
    if (checking()) return div(); // Herdr's own look at a mod draws it once, with none of its parts made.
    const t = dress(theme()),
      dark = ink.photo !== null,
      page = dark ? "#000000" : t.background;
    const whole = div()
      .id("sink")
      .relative()
      .size_full()
      .overflow_hidden()
      .bg(page)
      .font_family(uiFont())
      .text_size(TEXT);
    if (this.opening)
      return whole
        .child(boxed(t, this.opening))
        .children(
          this.opening.beside ? [div().absolute().top(0).left(1200).w(430).h(1000).child(this.opening.beside)] : [],
        );
    if (this.turn === null)
      return whole.children(
        (this.timing ? this.wanted().filter(({ pages }) => !pages) : this.wanted()).map((part) =>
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
