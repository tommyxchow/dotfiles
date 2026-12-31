// The picture a question on Home is about, over its choices and as wide as they are, or one under each choice where every one has its own. They're the
// Inbox's (`picture` and `pictures` in shared/home-data.js), and a press opens one big beside the sidebar, where the question opens to be answered.

import { div, image } from "gpui-kit";
import { AskCopies } from "./shared/ask-copies.js";
import { lengthOn } from "./shared/clip-mark.js";
import { imageCopier } from "./shared/doc-images.js";
import { enlarges } from "./shared/saved-picture.js";
import { lookOf } from "./shared/look.js";
import { PICK } from "./shared/motion.js";
import { pictureBlock } from "./shared/page.js";
import { CARD_X, MAIN_MOST } from "./home-style.js";

const COPIES = "home-images",
  copy = imageCopier(COPIES);
// How much of the page's height one can take, so its question and the first choices are in sight with it, and the least that still says something.
const PART = 0.5,
  LEAST = 120;
// The shape one is taken to have until its file was read once: about what picture.mjs draws for choices side by side.
const USUAL = { width: 2240, height: 930 };
const SIZES = "home.question-pictures"; // localStorage: how big each was, so its room is there from the first draw after a restart.
const SHARP = 2 * (MAIN_MOST - 2 * CARD_X);
const EVERY_MS = 60_000; // How often one that wasn't there is looked for again.

export class QuestionPictures extends AskCopies {
  constructor() {
    super(COPIES, copy, { high: SHARP, wide: SHARP });
    try {
      this.sizes = new Map(JSON.parse(localStorage.getItem(SIZES)));
    } catch {
      this.sizes = new Map();
    }
    this.readFor = null;
    this.shapes = new Map(); // The room each was last given, by its file.
    this.openFiles = new Set(); // The open card's.
    this.movedAt = 0; // When the room of one of those last changed, which moves the choices under it.
  }

  // All of them are read ahead, so a card that opens has its own at once. `open` is the card that's open, whose picture is read again as it
  // opens, since one can be drawn again under the same name.
  want(items, open, cx) {
    const asks = items.flatMap(({ key, picture, pictures = [] }) =>
        [picture, ...pictures].filter(Boolean).map((picture) => ({ picture, key })),
      ),
      now = [
        open,
        Math.floor(Date.now() / EVERY_MS),
        ...asks.map(({ picture }) => `${picture.file} ${picture.at}`),
      ].join();
    if (!asks.length || now === this.readFor) return;
    const opened = open !== this.readOpen;
    this.readFor = now;
    this.readOpen = open;
    this.openFiles = new Set(asks.filter(({ key }) => key === open).map(({ picture }) => picture.file));
    this.files = new Set(asks.map(({ picture }) => picture.file));
    this.ready(
      asks.map(({ picture, key }) => ({ picture, again: opened && key === open })),
      cx,
    );
  }
  came(cx) {
    for (const [file, { size, gone }] of this.known) {
      if (!size && !gone) continue; // Still read.
      const shape = gone ? "none" : `${size.width} ${size.height}`,
        { width, height } = this.sizes.get(file) ?? USUAL;
      if (this.openFiles.has(file) && shape !== (this.shapes.get(file) ?? `${width} ${height}`))
        this.movedAt = Date.now();
      this.shapes.set(file, shape);
      if (gone) this.sizes.delete(file);
      else this.sizes.set(file, size);
    }
    for (const file of this.sizes.keys()) if (!this.files.has(file)) this.sizes.delete(file);
    localStorage.setItem(SIZES, JSON.stringify([...this.sizes]));
    cx.notify();
  }

  // One in at most `room` by `high`, whole, or null for one that's gone. Its room is there while it's read.
  draw(t, id, picture, { room, high }, press) {
    const it = this.of(picture, t);
    if (this.isGone(picture)) return null;
    const { corner, line } = lookOf(t),
      size = it?.size ?? this.sizes.get(picture.file) ?? USUAL,
      by = Math.min(1, (room - 2) / size.width, Math.max(LEAST, high) / size.height),
      [wide, tall] = [size.width, size.height].map((px) => Math.max(1, Math.round(px * by)));
    return enlarges(
      t,
      id,
      div()
        .w(wide + 2)
        .h(tall + 2)
        .overflow_hidden()
        .rounded(corner)
        .border_1()
        .border_color(line)
        .bg(t.background)
        .relative()
        .children(it?.path ? [] : [pictureBlock(t, id, wide, tall, Boolean(it?.slow)).absolute().top(0).left(0)])
        .child(
          div()
            .id(`${id}-in`)
            .opacity(it?.path ? 1 : 0)
            .transition("opacity", PICK)
            .children(
              it?.path
                ? [
                    image(it.path)
                      .w(wide)
                      .h(tall)
                      .rounded(corner - 1),
                    ...lengthOn(it, wide, corner),
                  ]
                : [],
            ),
        ),
      press,
      { clip: it?.clip ?? null },
    ).w(wide + 2); // As wide as the picture, so its button is on it, and what's beside it isn't pressed.
  }
  // How tall one can be on a page of `height`, where it shares that with `others` more like it.
  highIn(height, others = 0) {
    return Math.round((height * PART) / (others ? (others + 1) * 0.75 : 1));
  }
}
