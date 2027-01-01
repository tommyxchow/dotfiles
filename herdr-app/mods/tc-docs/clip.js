// A doc's video, playing in its own place. Herdr draws pictures and no video, but an animated picture moves, so it plays as short ones after
// each other, made by clip.mjs as it goes. There's no sound that way, so a button opens it in the computer's own player.
//
// It's a view of its own, since a picture that moves has the view it's in drawn again for each of its frames. One plays at a time, and only two
// pieces are open at once, however long it is: the one that shows and the one after. It stops by itself where nobody sees it, in a page
// that's scrolled away or a window that's minimized.
//
// The same one goes on where it was when it's enlarged. There it has its controls from the start (`rests`), so a press can put a pin on it. A
// before and an after are two `tracks` with one clock, so they move together.
//
// Its frames and its controls are views apart, since Herdr doesn't draw a view again with the page around it: the page only says where each is.

import { appHome, theme, window } from "herdr";
import * as fs from "fs/promises";
import { View, div, image, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { iconButton } from "./shared/buttons.js";
import { lengthOf } from "./shared/clip-length.js";
import { ON_PICTURE } from "./shared/clip-mark.js";
import { FLOAT_TALL, floatCorner } from "./shared/float-bar.js";
import { figures } from "./shared/figures.js";
import { distance, FLOAT_PAD, TEXT, dress, inCorner, lookOf, mix, raised } from "./shared/look.js";
import { isStill } from "./shared/motion.js";
import { ringedDot } from "./shared/ringed.js";
import { openOrSay } from "./shared/open-file.js";
import { helperOnPc, linux, seenOnPc } from "./shared/where.js";
import { FPS, MOST_S, PIECE } from "./clip-size.js";
import { spaced } from "./shared/spaced.js";

const PIECE_MS = (1000 * PIECE) / FPS,
  LOOKS_MS = 60, // How often it's looked for a piece that isn't made yet.
  MAKES_MS = 180_000,
  RUN_MS = 15_000, // With a Linux behind the window a run ends after 25 seconds, so it takes several (where.js).
  HOME = () => appHome().replace(/\\/g, "/"),
  SCRIPT = "tc-docs/clip.mjs";
export const INSET = 8; // How far in the controls are, a bar with the corners of every bar that floats.
const PLAY = 64,
  CHIP = 24,
  TELLS = 240, // The least its controls are wide with the time in them.
  MARK = 10,
  MARK_HIT = 16,
  RELEASES_MS = 2000;

// It plays here unless it's too long for that, nothing here can take it apart, or you asked for less motion, which holds an animated picture still.
const playsHere = ({ seconds }) => Boolean(seconds) && seconds <= MOST_S && !isStill();
// What its pieces are named by: which version of the file it is, which its first frame's name begins with (picture-id.mjs) at whatever width it is.
const baseOf = (path) => path.replace(/(\/[0-9a-f]{16})[-.][^/]*$|\.\w+$/, "$1");
const START = -1; // Its first frame, before the first piece.
// Which piece a second is in, and the second its last frame is, which is what a pause shows.
const pieceAt = (second) => (second > 0 ? Math.floor((second * FPS) / PIECE) : START),
  secondOf = (piece) => (piece === START ? 0 : Math.round((100 * ((piece + 1) * PIECE - 0.5)) / FPS) / 100);

// Herdr ends a task without a word when the view that began it closes, and a pair's does as it's scrolled away (row-views.js).
const NOBODYS = { owner: null };
// One for each page.
export class Clips {
  // `redraw` has the page drawn, from wherever.
  constructor(redraw = () => {}) {
    this.redraw = redraw;
    this.goal = null; // { file, second, plays }, asked for before there was anything to show it.
    this.now = null; // { file, own, view }, the one that's playing or held, which a save of its doc leaves be.
  }
  leave() {
    this.asks = this.goal = null;
    this.now?.own.end?.();
    this.now = null;
  }
  press({ path, clip }, cx) {
    if (!playsHere(clip)) return openOrSay(clip.file);
    this.begin(clip.file, [{ path, clip }], cx, { pressed: true });
  }
  // `tracks` are one video as { path, clip }, or a before and an after, where one of them can be a picture, with no `clip`. With `rests` it waits
  // for a press, and with `stays` it's ready for the next one once it's over.
  begin(file, tracks, cx, { rests = false, stays = false, pressed = false, goal = null, goesOn = false } = {}) {
    this.leave();
    // What the page and the view both know, since the page only has a handle to that: how large it is, and how to end it.
    const own = {
      tracks: tracks.map((one) => ({ ...one, base: baseOf(one.path) })),
      rests,
      stays,
      pressed,
      goal,
      goesOn,
    };
    // Started from the page's press, so it's the page that is drawn again: the view's own `cx` would draw only itself.
    const over = new Promise((done) => (own.over = done));
    const view = cx.new(Clip, { own }),
      now = { file, own, view, sides: tracks.map((_, side) => cx.new(Side, { own, side })) };
    own.stopped = () => this.redraw(); // Which marks are there goes by that, and those are the page's.
    own.redraw = (cx) => [view, ...now.sides].forEach((one) => cx.notify(one));
    cx.spawn(async (cx) => {
      await over;
      if (this.now === now) {
        this.now = null;
        if (own.stays) this.begin(file, tracks, cx, { rests: true, stays: true });
        this.redraw();
      }
      await cx.sleep(RELEASES_MS); // Until nothing on screen has it.
      for (const one of [now.view, ...now.sides]) one.release();
    }, NOBODYS);
    this.now = now;
    cx.notify();
  }
  // Whether the file was saved again since this one began, so its pieces are of how it was.
  isOld(tracks) {
    const { own } = this.now;
    return tracks.some(({ path, clip }, i) => clip && baseOf(path) !== own.tracks[i]?.base);
  }
  // Whether it's left for the newer one. At rest it only has the page's own first frame, which is of the newer one already.
  isLeft(tracks) {
    return this.isOld(tracks) && !(this.isWritten && !this.now.own.isResting());
  }
  // One in a page that's held as it was before that goes. One that plays goes on to its end.
  isPast(file, tracks) {
    const { now } = this;
    if (now?.file !== file || !now.own.isHeld() || !this.isOld(tracks)) return false;
    now.own.cx.timer.after(0, () => this.now === now && this.leave()); // Not while this is drawn.
    return true;
  }
  // For the enlarged one, asked for at each draw, which can't make a view itself. One that's playing in the page goes on. One that was saved
  // again begins again, though not while a comment on what it was is `written`.
  ready(file, tracks, cx, { plays = false, written = false } = {}) {
    this.isWritten = written;
    if (this.now?.file === file && !this.isLeft(tracks)) {
      this.now.own.stays = true;
      return;
    }
    if (this.asks === file) return;
    this.asks = file;
    cx.timer.after(0, (cx) => {
      if (this.asks !== file) return;
      this.asks = null;
      if (this.now?.file === file && !this.isLeft(tracks)) return; // A comment can have been begun since.
      const second = this.goal?.file === file ? this.goal.second : 0,
        goal = second > 0 ? pieceAt(second) : null,
        goesOn = Boolean(this.goal?.plays);
      this.goal = null;
      this.begin(file, tracks, cx, {
        rests: !((plays || goal !== null) && tracks.every(({ clip }) => !clip || playsHere(clip))),
        stays: true,
        goal,
        goesOn,
      });
    });
  }
  // It's back in its page, where one that never played is only its first frame.
  home() {
    this.asks = this.goal = null;
    if (!this.now) return;
    if (this.now.own.isResting()) this.leave();
    else Object.assign(this.now.own, { stays: false, marks: [] });
  }
  toggle() {
    this.now?.own.toggle();
  }
  // The same from the pointer, which is over it then.
  pointed() {
    this.now?.own.press();
  }
  // For what's written on the frame that shows. One on its way to a comment's own frame still goes there, unless it's to stop `here`.
  hold(here = false) {
    this.isWritten = true; // Until the next draw says.
    this.now?.own.hold(here);
  }
  // With `plays` one that isn't up yet goes on from there.
  goTo(file, second, plays = false) {
    if (this.now?.file === file) this.now.own.goTo(pieceAt(second));
    else this.goal = { file, second, plays };
  }
  // Where one that stopped in a group is now, as a picture, or null for its first frame.
  stillOf(file) {
    return this.now?.file === file ? this.now.own.stillNow() : null;
  }
  // What a mark on this video is on, as the player has it and never the page, which can know of a newer one by then: the second, and the copy
  // that's of the version that shows, or null for the page's own while it's on its first frame.
  frameOf(file) {
    const second = this.second(),
      its = second > 0 && this.now.own.tracks.find(({ clip }) => clip?.file === file);
    return { second, copy: its ? its.path : null };
  }
  // The same for these, whichever copies of them they are, as { second, plays }, or null when it's others that are up.
  placeIn(tracks) {
    const up = this.now?.own.tracks ?? [],
      isThese = up.length === tracks.length && tracks.every(({ clip }, i) => clip?.file === up[i].clip?.file);
    return isThese ? { second: this.second(), plays: !this.now.own.isHeld() } : null;
  }
  // Which second is on screen, and whether one is: while it plays, none.
  second() {
    return secondOf(this.now?.own.pieceNow() ?? START);
  }
  shows(second) {
    const { own } = this.now ?? {};
    return own ? own.isHeld() && own.pieceNow() === pieceAt(second) : pieceAt(second) === START;
  }
  // Whether a file's first frame is what the page has of it now.
  isFirst(file) {
    return !this.now?.own.tracks.some(({ clip }) => clip?.file === file) || this.shows(0);
  }
  // The moving frames of one that's up, for each side to be filled with, and its controls, or null. They're `room` wide, and `marks` are the
  // comments on it, { id, second, sent }, each opened with `openMark(id)`.
  parts(file, { room, marks = [], openMark = null }) {
    if (this.now?.file !== file) return null;
    const { own, sides, view } = this.now,
      says = JSON.stringify([room >= TELLS, marks]),
      isNews = own.says !== undefined && own.says !== says;
    Object.assign(own, { says, tells: room >= TELLS, marks, openMark });
    if (isNews) own.cx.timer.after(0, (cx) => this.now?.view === view && cx.notify(view)); // Not while this is drawn.
    return { sides, bar: view, hover: own.hover, toggle: own.press };
  }
  // The same for a before and an after in a page, whose controls are there from the start: the middle is where their line is taken hold of.
  pair(t, file, tracks, room) {
    const up = this.isPast(file, tracks) ? null : this.parts(file, { room });
    if (up) return up;
    const { clip } = tracks.reduce((most, one) =>
        one.clip?.seconds > (most.clip?.seconds ?? 0) || !most.clip ? one : most,
      ),
      outside = tracks.findLast((one) => one.clip && !playsHere(one.clip));
    return {
      sides: null,
      hover: () => {},
      bar: controls(
        t,
        { clip, tells: room >= TELLS, plays: !outside, paused: true, shown: true },
        { toggle: (cx) => (outside ? openOrSay(outside.clip.file) : this.begin(file, tracks, cx, { pressed: true })) },
      ),
    };
  }
  // Over the first frame: a button that plays it, with how long it is, or the video itself.
  frame(t, el, { id, path, wide, high, clip }) {
    const on = this.isPast(clip.file, [{ path, clip }]) ? null : this.parts(clip.file, { room: wide - 2 * INSET });
    const { rim } = lookOf(t);
    return el
      .relative()
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()) // The picture under it would be enlarged.
      .child(
        on
          ? div()
              .id(`clip-${id}`)
              .absolute()
              .top(0)
              .left(0)
              .w(wide)
              .h(high)
              .rounded(lookOf(t).corner - 1)
              .overflow_hidden()
              .cursor_pointer()
              .on_hover(on.hover)
              .on_click(on.toggle)
              .child(on.sides[0])
              .child(atFoot(on.bar))
          : h_flex()
              .id(`clip-play-${id}`)
              .absolute()
              .top(0)
              .left(0)
              .w(wide)
              .h(high)
              .items_center()
              .justify_center()
              .cursor_pointer()
              .accessibility_label("Play the video")
              .on_click((_e, cx) => this.press({ path, clip }, cx))
              .child(
                h_flex()
                  .size(PLAY)
                  .rounded_full()
                  .border_1()
                  .border_color(rim)
                  .bg(t.popover)
                  .map(raised.tip)
                  .items_center()
                  .justify_center()
                  .child(svg("mods/tc-docs/play.svg").size(24).ml(3).text_color(t.foreground)), // By eye: a triangle in a circle looks too far left in the middle.
              )
              .child(chip(t, saysOf(clip))),
      );
  }
}
// The controls, over the foot of what they're for.
export const atFoot = (bar, { left = INSET, right = INSET, bottom = INSET } = {}) =>
  div().absolute().left(left).right(right).bottom(bottom).h(FLOAT_TALL).child(bar);
// How far up a pair's names go to be clear of them.
export const LIFT = FLOAT_TALL + INSET;
// How long it is, and where a press takes you when that isn't here.
const saysOf = (clip) => spaced(clip.seconds && lengthOf(clip.seconds), !playsHere(clip) && "Opens in your player");
const chip = (t, words) => {
  const { gap, corner } = inCorner(lookOf(t).corner);
  return h_flex()
    .absolute()
    .left(gap - 1) // It's placed inside the picture's line.
    .bottom(gap - 1)
    .h(CHIP)
    .px(distance.side)
    .items_center()
    .rounded(corner)
    .bg(ON_PICTURE.shade)
    .text_size(TEXT)
    .text_color(ON_PICTURE.words)
    .child(figures(words, TEXT));
};

export class Clip extends View {
  init({ own }, cx) {
    this.own = own;
    this.cx = cx; // The page's presses come without this view's own.
    // What moves, and `sides` with the picture beside a video too.
    this.sides = own.tracks.map((one) => ({ ...one, made: 0, count: null })); // `made` pieces are there, of `count` once that's known.
    this.tracks = this.sides.filter(({ clip }) => clip);
    this.clip = this.tracks.reduce((most, { clip }) => (clip.seconds > (most?.seconds ?? 0) ? clip : most), null) ?? {
      ...this.tracks[0].clip,
    };
    this.at = 0; // The piece that shows.
    this.held = false; // Paused, and `stopping` until the piece that shows is over.
    this.stopping = false;
    this.over_it = own.pressed; // The pointer that pressed it was there already, which Herdr doesn't say.
    this.goesOn = own.goesOn; // And whether it plays from there.
    this.goal = own.goal; // The piece it's to hold at, once that's made.
    this.rests = own.rests; // Its first frame, with nothing made yet.
    this.drew = true;
    Object.assign(own, {
      end: () => this.end(),
      toggle: () => this.toggle(cx),
      press: () => this.press(),
      hold: (here) => this.hold(cx, here),
      goTo: (piece) => this.goTo(piece, cx),
      hover: (on) => {
        this.over_it = on;
        cx.notify();
      },
      frames: (t, side) => this.frames(t, side),
      cx,
      stillNow: () => (this.playing ? this.still(this.sides[0], this.at) : null),
      isResting: () => this.rests,
      isHeld: () => this.rests || this.held,
      pieceNow: () => (this.playing ? this.at : START),
    });
    if (!this.rests) this.start(cx);
  }
  press() {
    this.over_it = true;
    this.toggle(this.cx);
  }
  start(cx) {
    this.rests = false;
    // Its own, since another page can play the same one.
    this.stop = `${HOME()}/${this.tracks[0].base}.${Math.random().toString(36).slice(2)}.stop`;
    for (const track of this.tracks) this.make(track, cx);
    this.wait(cx);
  }
  end() {
    if (this.ended) return;
    this.ended = true;
    if (this.stop && this.tracks.some(({ count }) => !count)) fs.writeFile(this.stop, "").catch(() => {}); // Or it goes on making them for nobody.
    this.timer?.cancel?.();
    this.own.over();
  }
  piece({ base }, k) {
    return `${base}.${k}.webp`;
  }
  still({ base }, k) {
    return `${base}.${k}.still.webp`;
  }
  // A private window may not look in there, which Herdr throws at once. It plays once clip.mjs says that all of them are made.
  async there(name) {
    try {
      return await fs.exists(`${HOME()}/${name}`);
    } catch {
      return false;
    }
  }
  // How many pieces can be shown by now: a track that's over holds its last one while the other goes on.
  made() {
    return Math.min(...this.tracks.map(({ made, count }) => (made === count ? Infinity : made)));
  }
  // How many there will be, once that's known.
  count() {
    return this.tracks.every(({ count }) => count !== null) ? Math.max(...this.tracks.map(({ count }) => count)) : null;
  }
  total() {
    return this.count() ?? Math.ceil((this.clip.seconds * 1000) / PIECE_MS);
  }
  make(track, cx) {
    const base = `${HOME()}/${track.base}`;
    cx.spawn(async (cx) => {
      let failed = false;
      const run = ["pieces", seenOnPc(track.clip.file), base, this.stop, ...(linux() ? [String(RUN_MS)] : [])];
      const more = async () => {
        for (;;) {
          const { code, stdout } = await helperOnPc(SCRIPT, run, { timeout: MAKES_MS });
          if (code !== 0) return (failed = true);
          track.count = JSON.parse(stdout).count;
          if (track.count !== null) return;
        }
      };
      const making = more().then(
        () => {},
        () => {
          failed = true;
        },
      );
      making.catch(() => {});
      while (!this.ended && !failed && track.made !== track.count)
        if (track.count !== null || (await this.there(this.piece(track, track.made))))
          track.made = track.count ?? track.made + 1;
        else await cx.sleep(LOOKS_MS);
      if (failed && track.made) track.count = track.made; // It ends there.
      if (failed && !track.made && !this.ended) {
        openOrSay(track.clip.file); // It can't be taken apart, but the player may still know it.
        this.end();
      }
    });
  }
  // Until the first piece is there, or the one that's to be shown. Its own first frame is on the page meanwhile.
  wait(cx) {
    this.timer = cx.timer.after(LOOKS_MS, (cx) => {
      if (this.ended) return;
      const { goal } = this;
      if (!this.made() || (goal !== null && this.made() <= goal && this.made() !== Infinity)) return this.wait(cx);
      this.playing = true;
      if (goal !== null) {
        this.goal = null;
        if (!this.goesOn) return this.rest(goal, cx);
        this.at = Math.min(goal, this.total() - 1);
      }
      this.own.redraw(cx);
      this.own.stopped();
      this.next(cx, PIECE_MS);
    });
  }
  rest(piece, cx) {
    Object.assign(this, { at: Math.min(piece, this.total() - 1), held: true, stopping: false });
    this.own.redraw(cx);
    this.own.stopped();
  }
  next(cx, ms) {
    this.due = Date.now() + ms;
    this.timer = cx.timer.after(Math.max(0, ms), (cx) => this.turn(cx));
  }
  // A piece is over. Its last frame stays up until the next one is there, so one that's late is a wait and never a jump.
  turn(cx) {
    if (this.ended || this.held) return;
    const seen = this.drew && window()?.visible !== false;
    this.drew = false;
    if (this.stopping || !seen) {
      this.rest(this.at, cx);
      return;
    }
    if (this.at + 1 === this.count()) return this.end();
    if (this.at + 1 >= this.made()) {
      this.drew = true;
      return this.next(cx, LOOKS_MS);
    }
    this.at++;
    this.own.redraw(cx);
    this.next(cx, PIECE_MS + Math.min(0, this.due - Date.now()));
  }
  // What its button says.
  isPaused() {
    return this.rests || this.held || this.stopping || (this.goal !== null && !this.goesOn);
  }
  toggle(cx) {
    if (this.rests) {
      const outside = this.tracks.findLast(({ clip }) => !playsHere(clip));
      if (outside) return openOrSay(outside.clip.file);
      this.start(cx);
    } else if (this.goal !== null && this.goesOn) this.goesOn = false;
    else if (this.goal !== null) {
      // On its way to a moment, and now it's to play instead.
      this.timer?.cancel?.();
      this.goal = null;
      if (!this.playing) return this.wait(cx);
      Object.assign(this, { held: false, drew: true });
      this.next(cx, 0);
    } else if (this.held) {
      Object.assign(this, { held: false, drew: true });
      this.next(cx, 0);
    } else if (this.playing) this.stopping = !this.stopping;
    else return this.end(); // Paused with nothing of it moving yet, so it's still on its first frame.
    this.own.redraw(cx);
    this.own.stopped();
  }
  hold(cx, here = false) {
    const goes = this.goal !== null;
    if (goes && !here && !this.goesOn) return;
    if (goes) {
      this.timer?.cancel?.();
      Object.assign(this, { goal: null, goesOn: false });
      if (this.playing) return this.rest(this.at, cx);
      this.end();
    } else if (!this.rests && !this.held && !this.stopping) this.toggle(cx);
  }
  // Holds at a piece, for a comment that was put there. The first frame is what it's on before it plays, so that's a new start.
  goTo(piece, cx) {
    if (piece === START) {
      if (!this.rests) this.end();
      return;
    }
    if (this.rests && !this.tracks.every(({ clip }) => playsHere(clip))) return;
    this.timer?.cancel?.();
    if (this.playing && piece < this.made()) return this.rest(piece, cx);
    Object.assign(this, { goal: piece, goesOn: false });
    if (this.rests) this.start(cx);
    else this.wait(cx);
    this.own.redraw(cx);
  }
  // Goes to where the line was pressed, as far as it's made.
  seek(share, cx) {
    if (!this.playing) return;
    this.at = Math.max(0, Math.min(this.made() - 1, this.total() - 1, Math.floor(share * this.total())));
    this.turned = (this.turned ?? 0) + 1;
    this.timer?.cancel?.();
    Object.assign(this, { held: false, stopping: false, drew: true, goal: null, goesOn: false });
    this.own.redraw(cx);
    this.own.stopped();
    this.next(cx, PIECE_MS);
  }
  // One track's frames, filling what they're in.
  frames(t, nth) {
    this.drew = true;
    const side = this.sides[nth],
      { at, held } = this,
      { corner } = lookOf(t),
      fill = (el) => el.absolute().top(0).left(0).size_full(),
      all = (path) => fill(image(path)).rounded(corner - 1),
      layer = (id) => fill(div().id(`${id}-${nth}`));
    if (!side.clip || !this.playing) return []; // Its picture is under it already.
    const last = side.count === null ? Infinity : side.count - 1,
      isOver = at > last;
    return [
      // Under the piece, for the moment it takes Herdr to have it up: where it ends if it's held, and where the one before ended if not.
      layer("still").child(
        all(this.still(side, Math.min(last, held || !at ? at : at - 1))).opacity(held || at ? 1 : 0),
      ),
      ...(held || isOver ? [] : [layer(`now-${at}-${this.turned ?? 0}`).child(all(this.piece(side, at)))]),
      ...(at < last && at + 1 < side.made
        ? [
            layer(`ahead-${at + 1}`)
              .opacity(0)
              .child(all(this.piece(side, at + 1))),
            layer(`ahead-still-${at}`)
              .opacity(0)
              .child(all(this.still(side, at))),
          ]
        : []),
    ];
  }
  render() {
    this.drew = true;
    const paused = this.isPaused(),
      { tells = true, marks = [], openMark = null } = this.own;
    return controls(
      dress(theme()),
      {
        clip: this.clip,
        plays: this.tracks.every(({ clip }) => playsHere(clip)),
        paused,
        shown: this.over_it || paused,
        now: this.playing ? Math.min(this.clip.seconds, ((this.at + 1) * PIECE_MS) / 1000) : 0,
        done: this.playing ? Math.min(1, (this.at + 1) / this.total()) : 0,
        tells,
        marks,
      },
      {
        toggle: () => this.press(),
        seek: (share) => this.seek(share, this.cx),
        out: () => {
          this.hold(this.cx);
          openOrSay(this.clip.file);
        },
        openMark,
      },
    );
  }
}
// One track's frames, which fill what the page puts them in.
class Side extends View {
  init({ own, side }) {
    this.own = own;
    this.side = side;
  }
  render() {
    return div()
      .relative()
      .size_full()
      .children(this.own.frames(dress(theme()), this.side));
  }
}

// How strong the line is where it hasn't played yet: enough to be seen as something to press, well under what has.
const REST = 0.42;
// Play, how far it is, with the comments on it, how long it is, and the way to the computer's own player.
function controls(
  t,
  { clip, plays, paused, shown, tells, now = 0, done = 0, marks = [] },
  { toggle, seek = null, out = null, openMark = null },
) {
  const { seconds, sound, file } = clip;
  const button = (id, icon, tip, press) =>
    iconButton(id, `mods/tc-docs/${icon}.svg`, true, t, press, tip, floatCorner(t));
  return h_flex()
    .id("clip-bar")
    .w_full()
    .h(FLOAT_TALL)
    .px(FLOAT_PAD)
    .gap(distance.next)
    .items_center()
    .rounded(lookOf(t).box)
    .border_1()
    .border_color(lookOf(t).rim)
    .bg(t.popover)
    .map(raised.tip)
    .cursor_default()
    .opacity(shown ? 1 : 0)
    .transition("opacity", 120)
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .child(
      button(
        "clip-toggle",
        paused ? "play" : "pause",
        !plays ? "Play in your player" : paused ? "Play" : "Pause",
        toggle,
      ),
    )
    .child(
      h_flex()
        .id("clip-line")
        .relative()
        .flex_1()
        .min_w(0)
        .h(24)
        .items_center()
        .when(Boolean(seek), (e) =>
          e.cursor_pointer().on_mouse_down("left", (e, cx) => {
            cx.stop_propagation();
            seek((e.position.x - e.bounds.x) / e.bounds.width);
          }),
        )
        .child(
          div()
            .id("clip-track")
            .relative()
            .w_full()
            .h(4)
            .rounded(2)
            .overflow_hidden()
            .bg(mix(t.popover, t.foreground, REST))
            .child(
              div()
                .h(4)
                .rounded(2)
                .w(`${done * 100}%`)
                .bg(t.foreground),
            ),
        )
        .children(marks.map((one) => markOn(t, one, seconds, openMark))),
    )
    .when(Boolean(seconds) && tells, (e) =>
      e.child(
        div()
          .flex_none()
          .text_size(TEXT)
          .text_color(t.dim)
          .child(figures(`${lengthOf(now)} / ${lengthOf(seconds)}`, TEXT)),
      ),
    )
    .when(plays, (e) =>
      e.child(
        button(
          "clip-out",
          "arrow-up-right",
          sound ? "Play with sound in your player" : "Play in your player",
          out ?? (() => openOrSay(file)),
        ),
      ),
    );
}
// A comment on the line, where in the video it is. A press goes there.
const markOn = (t, { id, second, sent }, seconds, open) =>
  h_flex()
    .id(`clip-mark-${id}`)
    .absolute()
    .top(0)
    .left(`${Math.min(100, (100 * second) / seconds)}%`)
    .ml(-MARK_HIT / 2)
    .w(MARK_HIT)
    .h(24)
    .items_center()
    .justify_center()
    .cursor_pointer()
    .accessibility_label(`Your comment at ${lengthOf(second)}`)
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click((_e, cx) => {
      cx.stop_propagation();
      open?.(id);
    })
    .child(ringedDot(div(), MARK, { width: 1.5, line: t.popover, fill: sent ? t.dim : t.focus }));
