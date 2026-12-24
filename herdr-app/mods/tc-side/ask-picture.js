// The picture a question in the Inbox is about, small under its words. It's the one in its doc (tc-docs, `pictureOf`), and a press
// opens it big beside the sidebar (shared/ask-picture.js).

import { appHome, exec, settings } from "herdr";
import { div, image, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import * as fs from "fs/promises";
import { bigPicture } from "./shared/ask-picture.js";
import { forTheme, imageCopier } from "./shared/doc-images.js";
import { ICON, lookOf, raised } from "./shared/look.js";

// How tall it can be, so the choices under it stay in sight: less of a window that's short, as one with a larger interface is.
const MOST = 120,
  LEAST = 64,
  PART = 0.11;
const SHARP = 2 * MOST,
  WIDEST = 800; // The small copy's most, twice what's drawn, for a screen with twice the pixels.
const LIMIT_MS = 20_000; // For all the small copies of one look, which take about a second.
const copy = imageCopier("ask-images"); // Apart from the other mods' copies, since each starts by emptying its folder.

// Each in a copy small enough to draw well (small-picture.mjs). One that has none is drawn as it is.
async function shrink(found) {
  if (!found.length) return;
  const home = appHome().replace(/\\/g, "/"),
    jobs = [],
    has = async () => new Set(await fs.readdir(`${home}/ask-images`)),
    before = await has();
  for (const one of found) {
    const scale = Math.min(SHARP / one.size.height, WIDEST / one.size.width);
    if (scale >= 1) continue;
    one.small = one.path
      .split("/")
      .at(-1)
      .replace(/\.\w+$/, "-small.png");
    if (!before.has(one.small))
      jobs.push({
        from: `${home}/${one.path}`,
        to: `${home}/ask-images/${one.small}`,
        width: Math.max(1, Math.round(one.size.width * scale)),
        height: Math.max(1, Math.round(one.size.height * scale)),
      });
  }
  if (jobs.length) {
    const { stderr } = await exec("node", [`${home}/mods/tc-side/small-picture.mjs`, JSON.stringify(jobs)], {
      timeout: LIMIT_MS,
    });
    if (stderr?.trim()) console.log(`tc-side: ${stderr.trim()}`);
  }
  const now = await has();
  for (const one of found) if (now.has(one.small)) one.path = `ask-images/${one.small}`;
}

export class AskPictures {
  constructor() {
    this.known = new Map();
    this.over = null;
  }

  // Read ahead, so a question that opens has it at once. It's read again once its doc was saved, while it isn't there yet, and for one
  // with `again`, since it can be drawn again under the same name.
  ready(asks, cx) {
    const fresh = asks
      .filter(({ picture, again }) => {
        const one = this.known.get(picture?.file);
        return picture && !one?.reads && (again || one?.at !== picture.at || !one.path);
      })
      .map(({ picture }) => picture);
    if (!fresh.length) return;
    for (const { file, at } of fresh) this.known.set(file, { ...this.known.get(file), at, reads: true });
    cx.spawn(async (cx) => {
      const found = await Promise.all(
        fresh.map(async ({ file }) => ({
          size: null,
          ...(await copy(file, file, (ms) => cx.sleep(ms)).catch(() => null)),
        })),
      );
      const lights = found.filter(({ light }) => light).map((of) => ({ of, path: of.light, size: of.size }));
      await shrink([...found.filter(({ path, size }) => path && size), ...lights]).catch((e) =>
        console.log(`tc-side: no small pictures: ${e?.message ?? e}`),
      );
      for (const { of, path } of lights) of.light = path;
      const was = fresh.map(({ file }) => this.known.get(file));
      fresh.forEach(({ file, at }, i) => this.known.set(file, { ...found[i], at }));
      if (found.some(({ path, light }, i) => path !== was[i].path || light !== was[i].light)) cx.notify();
    });
  }

  // In a list, for none while it isn't read or is gone. `room` is how wide it can be, and `of` the question's id.
  draw(t, name, of, { picture }, room, press) {
    const { path, size } = forTheme(this.known.get(picture?.file), t) ?? {};
    if (!path || !size) return [];
    const id = `ask-picture-${name}`,
      up = bigPicture() === of,
      { corner, line } = lookOf(t),
      tall = (globalThis.window?.viewport_size?.().height ?? 1080) / (settings().zoom ?? 1);
    const scale = Math.min(1, (room - 2) / size.width, Math.max(LEAST, Math.min(MOST, tall * PART)) / size.height),
      wide = Math.round(size.width * scale),
      high = Math.round(size.height * scale);
    // No tooltip: over it, it'd cover the question, and under it the first choice.
    return [
      div()
        .id(id)
        .relative()
        .w(wide + 2)
        .h(high + 2)
        .mt(6)
        .mb(8)
        .flex_none()
        .rounded(corner)
        .border_1()
        .border_color(up ? t.muted : line)
        .overflow_hidden()
        .cursor_pointer()
        .on_hover((on, cx) => {
          if (on) this.over = id;
          else if (this.over === id) this.over = null;
          cx.notify();
        })
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click((_e, cx) => {
          cx.stop_propagation();
          this.over = null;
          press(cx);
        }) // Herdr never says the pointer left one the picture came over.
        .child(
          image(path)
            .w(wide)
            .h(high)
            .rounded(corner - 1),
        )
        .when(this.over === id, (el) =>
          el.child(
            h_flex()
              .absolute()
              .top(4)
              .right(4)
              .size(ICON + 8)
              .items_center()
              .justify_center()
              .rounded(corner - 2)
              .border_1()
              .border_color(line)
              .bg(t.popover)
              .map(raised.tip)
              .child(
                svg(`mods/tc-docs/${up ? "x" : "maximize-2"}.svg`)
                  .size(ICON)
                  .text_color(t.foreground),
              ),
          ),
        ),
    ];
  }
}
