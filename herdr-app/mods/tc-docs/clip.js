// A doc's video, playing in its own place. Herdr draws pictures and no video, but an animated picture moves, so it plays as short ones after
// each other, made by clip.mjs as it goes. There's no sound that way, so a button opens it in the computer's own player.
//
// It's a view of its own, since a picture that moves has the view it's in drawn again for each of its frames. One plays at a time, and only two
// pieces are open at once, however long it is: the one that shows and the one after. It stops by itself where nobody sees it, in a page
// that's scrolled away or a window that's minimized.

import { appHome, theme, window } from "herdr";
import * as fs from "fs/promises";
import { View, div, image, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { iconButton } from "./shared/buttons.js";
import { FLOAT_TALL, floatCorner } from "./shared/float-bar.js";
import { figures } from "./shared/figures.js";
import { FLOAT_PAD, TEXT, dress, lookOf, raised, shortCorner } from "./shared/look.js";
import { isStill } from "./shared/motion.js";
import { openOrSay } from "./shared/open-file.js";
import { helperOnPc, linux, seenOnPc } from "./shared/where.js";
import { FPS, MOST_S, PIECE, lengthOf } from "./clip-size.js";

const PIECE_MS = (1000 * PIECE) / FPS,
  LOOKS_MS = 60, // How often it's looked for a piece that isn't made yet.
  MAKES_MS = 180_000,
  RUN_MS = 15_000, // With a Linux behind the window a run ends after 25 seconds, so it takes several (where.js).
  HOME = () => appHome().replace(/\\/g, "/"),
  SCRIPT = "tc-docs/clip.mjs";
const PLAY = 64,
  INSET = 12,
  CHIP = 24;

// A video's first frame as a picture for the page, in a folder of Herdr's, and what's known of the video.
export async function firstFrame(path, folder) {
  const { code, stdout } = await helperOnPc(SCRIPT, ["first", seenOnPc(path), `${HOME()}/${folder}`], {
    timeout: 40_000,
  });
  if (code !== 0) return null;
  const { name, width, height, ...clip } = JSON.parse(stdout);
  return { path: `${folder}/${name}`, size: { width, height }, clip: { ...clip, file: path } };
}
// It plays here unless it's too long for that, nothing here can take it apart, or you asked for less motion, which holds an animated picture still.
const playsHere = ({ seconds }) => Boolean(seconds) && seconds <= MOST_S && !isStill();

// One for each page.
export class Clips {
  constructor() {
    this.now = null; // { file, own, view }, the one that's playing or held, which a save of its doc leaves be.
  }
  leave() {
    this.now?.own.end?.();
    this.now = null;
  }
  press({ path, clip }, cx) {
    if (!playsHere(clip)) return openOrSay(clip.file);
    this.leave();
    // What the page and the view both know, since the page only has a handle to that: how large it is, and how to end it.
    const own = {
      clip,
      base: path.replace(/\.\w+$/, ""),
    };
    // Started from the page's press, so it's the page that is drawn again: the view's own `cx` would draw only itself.
    const over = new Promise((done) => (own.over = done));
    cx.spawn(async (cx) => {
      await over;
      if (this.now?.own !== own) return;
      this.now = null;
      cx.notify();
    });
    this.now = { file: clip.file, own, view: cx.new(Clip, { own }) };
    cx.notify();
  }
  // Over the first frame: a button that plays it, with how long it is, or the video itself.
  frame(t, el, { id, path, wide, high, clip }, menu) {
    const on = this.now?.file === clip.file;
    if (on) Object.assign(this.now.own, { wide, high });
    const { rim } = lookOf(t);
    return el
      .relative()
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()) // The picture under it would be enlarged.
      .on_mouse_down("right", (e, cx) => menu({ id, path: "", file: clip.file }, e, cx))
      .child(
        on
          ? div()
              .absolute()
              .top(0)
              .left(0)
              .w(wide)
              .h(high)
              .rounded(lookOf(t).corner - 1)
              .overflow_hidden()
              .child(this.now.view)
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
                  .child(svg("mods/tc-docs/play.svg").size(24).ml(3).text_color(t.foreground)),
              )
              .child(chip(t, saysOf(clip))),
      );
  }
}
// How long it is, and where a press takes you when that isn't here.
const saysOf = (clip) =>
  [clip.seconds && lengthOf(clip.seconds), !playsHere(clip) && "Opens in your player"].filter(Boolean).join(" · ");
const chip = (t, words) =>
  h_flex()
    .absolute()
    .left(INSET)
    .bottom(INSET)
    .h(CHIP)
    .px(8)
    .items_center()
    .rounded(shortCorner(t, CHIP))
    .bg(t.popover)
    .text_size(TEXT)
    .text_color(t.foreground)
    .child(figures(words, TEXT));

export class Clip extends View {
  init({ own }, cx) {
    this.own = own;
    this.clip = own.clip;
    this.base = own.base;
    own.end = () => this.end();
    this.at = 0; // The piece that shows.
    this.made = 0; // How many are there.
    this.count = null; // How many there will be, once that's known.
    this.held = false; // Paused, and `stopping` until the piece that shows is over.
    this.stopping = false;
    this.drew = true;
    this.stop = `${HOME()}/${this.base}.${Math.random().toString(36).slice(2)}.stop`; // Its own, since another page can play the same one.
    this.make(cx);
    this.wait(cx);
  }
  end() {
    this.ended = true;
    if (!this.count) fs.writeFile(this.stop, "").catch(() => {}); // Or it goes on making them for nobody.
    this.timer?.cancel?.();
    this.own.over();
  }
  piece(k) {
    return `${this.base}.${k}.webp`;
  }
  still(k) {
    return `${this.base}.${k}.still.webp`;
  }
  there(name) {
    return fs.exists(`${HOME()}/${name}`);
  }
  make(cx) {
    const base = `${HOME()}/${this.base}`;
    cx.spawn(async (cx) => {
      let failed = false;
      const run = ["pieces", seenOnPc(this.clip.file), base, this.stop, ...(linux() ? [String(RUN_MS)] : [])];
      const more = async () => {
        for (;;) {
          const { code, stdout } = await helperOnPc(SCRIPT, run, { timeout: MAKES_MS });
          if (code !== 0) return (failed = true);
          this.count = JSON.parse(stdout).count;
          if (this.count !== null) return;
        }
      };
      const making = more().then(
        () => {},
        () => {
          failed = true;
        },
      );
      making.catch(() => {});
      while (!this.ended && !failed && this.made !== this.count)
        if (this.count !== null || (await this.there(this.piece(this.made)))) this.made = this.count ?? this.made + 1;
        else await cx.sleep(LOOKS_MS);
      if (failed && this.made) this.count = this.made; // It ends there.
      if (failed && !this.made && !this.ended) {
        openOrSay(this.clip.file); // It can't be taken apart, but the player may still know it.
        this.end();
      }
    });
  }
  // Until the first piece is there. Its own first frame is on the page meanwhile.
  wait(cx) {
    this.timer = cx.timer.after(LOOKS_MS, (cx) => {
      if (this.ended) return;
      if (!this.made) return this.wait(cx);
      this.playing = true;
      cx.notify();
      this.next(cx, PIECE_MS);
    });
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
      Object.assign(this, { held: true, stopping: false });
      cx.notify();
      return;
    }
    if (this.at + 1 === this.count) return this.end();
    if (this.at + 1 >= this.made) {
      this.drew = true;
      return this.next(cx, LOOKS_MS);
    }
    this.at++;
    cx.notify();
    this.next(cx, PIECE_MS + Math.min(0, this.due - Date.now()));
  }
  toggle(cx) {
    if (this.held) {
      Object.assign(this, { held: false, drew: true });
      this.next(cx, 0);
    } else this.stopping = !this.stopping;
    cx.notify();
  }
  // Goes to where the line was pressed, as far as it's made.
  seek(share, cx) {
    if (!this.playing) return;
    const total = this.count ?? Math.ceil((this.clip.seconds * 1000) / PIECE_MS);
    this.at = Math.max(0, Math.min(this.made - 1, Math.floor(share * total)));
    this.turned = (this.turned ?? 0) + 1;
    this.timer?.cancel?.();
    Object.assign(this, { held: false, stopping: false, drew: true });
    cx.notify();
    this.next(cx, PIECE_MS);
  }
  render(cx) {
    this.drew = true;
    const { at, held } = this,
      { wide, high } = this.own,
      t = dress(theme());
    if (!wide) return div();
    const all = (path) =>
        image(path)
          .rounded(lookOf(t).corner - 1)
          .w(wide)
          .h(high),
      layer = (name) => div().id(name).absolute().top(0).left(0),
      paused = held || this.stopping,
      total = this.count ?? Math.ceil((this.clip.seconds * 1000) / PIECE_MS),
      done = Math.min(1, (at + 1) / total);
    const button = (id, icon, tip, press) =>
      iconButton(id, `mods/tc-docs/${icon}.svg`, true, t, press, tip, floatCorner(t));
    return div()
      .id("clip")
      .relative()
      .w(wide)
      .h(high)
      .cursor_pointer()
      .on_hover((on, cx) => {
        this.over_it = on;
        cx.notify();
      })
      .on_click((_e, cx) => this.toggle(cx))
      .children(
        this.playing
          ? [
              // Under the piece, for the moment it takes Herdr to have it up: where it ends if it's held, and where the one before ended if not.
              layer("still").child(all(this.still(held || !at ? at : at - 1)).opacity(held || at ? 1 : 0)),
              ...(held ? [] : [layer(`now-${at}-${this.turned ?? 0}`).child(all(this.piece(at)))]),
              ...(at + 1 < this.made
                ? [
                    layer(`ahead-${at + 1}`)
                      .opacity(0)
                      .child(all(this.piece(at + 1))),
                    layer(`ahead-still-${at}`)
                      .opacity(0)
                      .child(all(this.still(at))),
                  ]
                : []),
            ]
          : [],
      )
      .child(
        h_flex()
          .id("clip-bar")
          .absolute()
          .left(INSET)
          .right(INSET)
          .bottom(INSET)
          .h(FLOAT_TALL)
          .px(FLOAT_PAD)
          .gap(8)
          .items_center()
          .rounded(lookOf(t).box)
          .border_1()
          .border_color(lookOf(t).rim)
          .bg(t.popover)
          .map(raised.tip)
          .cursor_default()
          .opacity(this.over_it || paused ? 1 : 0)
          .transition("opacity", 120)
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .child(button("clip-toggle", paused ? "play" : "pause", paused ? "Play" : "Pause", (cx) => this.toggle(cx)))
          .child(
            h_flex()
              .id("clip-line")
              .flex_1()
              .h(24)
              .items_center()
              .cursor_pointer()
              .on_mouse_down("left", (e, cx) => {
                cx.stop_propagation();
                this.seek((e.position.x - e.bounds.x) / e.bounds.width, cx);
              })
              .child(
                div()
                  .id("clip-track")
                  .relative()
                  .w_full()
                  .h(4)
                  .rounded(2)
                  .overflow_hidden()
                  .bg(t.border)
                  .child(
                    div()
                      .h(4)
                      .rounded(2)
                      .w(`${done * 100}%`)
                      .bg(t.foreground),
                  ),
              ),
          )
          .child(
            div()
              .text_size(TEXT)
              .text_color(t.dim)
              .child(
                figures(
                  `${lengthOf(Math.min(this.clip.seconds, ((at + 1) * PIECE_MS) / 1000))} / ${lengthOf(this.clip.seconds)}`,
                  TEXT,
                ),
              ),
          )
          .child(
            button(
              "clip-out",
              "arrow-up-right",
              this.clip.sound ? "Play with sound in your player" : "Play in your player",
              (cx) => {
                if (!paused) this.toggle(cx);
                openOrSay(this.clip.file);
              },
            ),
          ),
      );
  }
}
