// Copying a picture out of a doc: the button that shows on it under the pointer, the menu a right click
// opens. shared/clip-image.js puts it on the clipboard.

import { appHome, notify } from "herdr";
import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { askButton, askRow, hqHere } from "./shared/ask-hq.js";
import { iconButton } from "./shared/buttons.js";
import { copyPicture } from "./shared/clip-image.js";
import { ROW, dress, lookOf, raised } from "./shared/look.js";
import { RightMenu } from "./right-menu.js";
import { Motion, checkOver } from "./shared/motion.js";

// An SVG is a drawing, not pixels, so only its path can be copied.
const hasPixels = (path) => /\.(?:png|jpe?g|gif|webp|bmp)$/i.test(path ?? "");
const DONE_MS = 1500; // As long as the check on Docs' other copy buttons.
const LEAST = 120; // A picture smaller than this either way is a badge or an icon, and the button would cover it.
const INSET = 8; // How far the button is from the picture's corner.

// One for each page. A picture is { id, path, file }: `path` is Herdr's own copy, which is what's on
// screen, and `file` the picture in the doc's folder. `back` gives the page the keyboard.
export class Pictures {
  constructor(cx, back) {
    this.menu = new RightMenu("picture-menu", cx, back);
    this.over = null;
    this.busy = null;
    this.next = null;
    this.done = null;
  }

  // The page is going elsewhere. Herdr doesn't say the pointer left what goes away under it.
  leave(cx) {
    this.over = null;
    if (this.menu.open) this.menu.setOpen(false, cx);
  }

  flash(id, cx) {
    const press = (this.press = {});
    this.done = id;
    cx.notify();
    cx.spawn(async (cx) => {
      await cx.sleep(DONE_MS);
      if (this.press === press) {
        this.done = null;
        cx.notify();
      }
    });
  }
  // The last picture or path asked for is what ends up on the clipboard, so one asked for while the system works goes after it.
  copy(picture, cx) {
    const { id, path, file } = picture;
    if (this.busy) {
      this.next = this.busy === id ? null : { id, run: (cx) => this.copy(picture, cx) };
      cx.notify();
      return;
    }
    this.busy = id;
    this.done = null;
    cx.notify();
    cx.spawn(async (cx) => {
      const after = () => {
        const next = this.next;
        this.busy = this.next = null;
        next?.run(cx);
        return Boolean(next);
      };
      try {
        await copyPicture(`${appHome().replace(/\\/g, "/")}/${path}`);
        if (!after()) this.flash(id, cx);
      } catch (e) {
        console.log(`tc-docs: can't copy ${file}: ${e?.message ?? e}`);
        if (after()) return;
        cx.write_to_clipboard(file);
        cx.notify();
        notify({
          title: "Couldn't copy the image",
          body: "Its path is copied, so you can paste that.",
          level: "error",
        });
      }
    });
  }
  copyPath(picture, cx) {
    cx.write_to_clipboard(picture.file);
    this.flash(picture.id, cx);
    if (this.busy) this.next = { id: null, run: (cx) => this.copyPath(picture, cx) };
  }

  // Null for one that can't be copied. It's there but dim while the system works, about a second.
  button(t, picture, radius) {
    const id = `copy-${picture.id}`,
      done = this.done === picture.id;
    if (!hasPixels(picture.path)) return null;
    return iconButton(
      id,
      checkOver(t, id, "mods/tc-docs/copy.svg", done),
      this.busy !== picture.id && this.next?.id !== picture.id,
      t,
      (cx) => {
        cx.stop_propagation();
        this.copy(picture, cx);
      },
      done ? "Copied" : "Copy image",
      radius,
    );
  }

  // HQ gets where the picture is, so it can open it.
  asks(t, picture, radius) {
    return hqHere() && askButton(t, `to-hq-picture-${picture.id}`, picture.file, { box: ROW, radius, among: true });
  }

  // `el` is the box a picture is drawn in, `wide` by `high`, with the buttons at its corner while the pointer is on it. One
  // says that a press anywhere on the picture enlarges it, so it only looks like a button, and the press goes through it.
  frame(theme, el, picture, { wide, high, opens = false }) {
    const t = dress(theme),
      { corner, line } = lookOf(t),
      { id } = picture,
      big = Math.min(wide, high ?? wide) >= LEAST,
      button = big && this.button(t, picture, corner - 1),
      asks = button && this.asks(t, picture, corner - 1);
    const shows = [this.over, this.busy, this.next?.id, this.done].includes(id);
    return el
      .relative()
      .on_hover((over, cx) => {
        if (over) this.over = id;
        else if (this.over === id) this.over = null;
        if (t.motion instanceof Motion) t.motion.lights(cx);
        else cx.notify();
      })
      .on_mouse_down("right", (e, cx) => this.ask(picture, e, cx))
      .when(big && Boolean(button || opens), (e) =>
        e.child(
          h_flex()
            .id(`copy-at-${id}`)
            .absolute()
            .top(INSET)
            .right(INSET)
            .rounded(corner)
            .border_1()
            .border_color(line)
            .bg(t.popover)
            .map(raised.tip)
            .opacity(shows ? 1 : 0)
            .transition("opacity", 120)
            .when(opens, (e) =>
              e.child(
                iconButton(`enlarge-${id}`, "mods/tc-docs/maximize-2.svg", true, t, () => {}, "Enlarge", corner - 1),
              ),
            )
            // A press on this one isn't one on the picture.
            .when(Boolean(button), (e) =>
              e.child(
                div()
                  .id(`copy-in-${id}`)
                  .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
                  .on_click((_e, cx) => cx.stop_propagation())
                  .flex()
                  .child(button)
                  .children(asks ? [asks] : []),
              ),
            ),
        ),
      );
  }

  // A right click on a picture. The page draws the menu there.
  ask(picture, e, cx) {
    this.menu.ask(
      [
        ...(hasPixels(picture.path)
          ? [{ id: "picture-image", label: "Copy image", action: (cx) => this.copy(picture, cx) }]
          : []),
        { id: "picture-path", label: "Copy path", action: (cx) => this.copyPath(picture, cx) },
        ...askRow(picture.file, "picture-ask"),
      ],
      e,
      cx,
    );
  }
}
