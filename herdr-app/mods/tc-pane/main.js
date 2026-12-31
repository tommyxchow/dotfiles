// Modified by tc from Herdr's sheet-pane (version in mod.json), under the Apache License 2.0 (herdr-app/LICENSE in the
// dotfiles repo). The strip over each terminal in the `tc` layout. Changes here:
// - It's only over the panes of a split (make-layout.mjs). A session alone in its tab has the tab, which says the same (tc-tabs).
// - Over Home, Agents, Docs and Activity it's the page's own row (shared/page-bar.js), so a page has one and not two.
// - Its × asks first when the session in it is still working or waits on you, and else closes on a second press, with what that would
//   lose in its tooltip (shared/close-twice.js). Herdr's ends it at once.
// - Its colors are asked for by what they're for (ROLES in shared/look.js), like the rest of our mods.
// - How its session is doing has the mark it has everywhere else (shared/work-states.js), a check once it finished and a
//   red dot while it needs you, with the words in the strip's own color and size. Herdr's are a blue dot and a red chip.
//   It's the mark its tab has too (shared/tab.js), so one that only waits doesn't spin.
// - Its folder and branch are in the terminal's font, like the prompt under them.
// - A right click has the menu of the pane under it.
// - Your home folder is ~ on Windows as well, and each button says what it does.

import { View, div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { checking, props, run, theme } from "herdr";
import { panes } from "./shared/one-read.js";
import { CloseTwice } from "./shared/close-twice.js";
import { codeWords } from "./shared/code-font.js";
import { stripAt, stripSays, stripUp } from "./shared/edges.js";
import { cut } from "./shared/page-edge.js";
import { dress, shortCorner, typeSize, textStyle } from "./shared/look.js";
import { menuTall, openMenu } from "./shared/open-menu.js";
import { PageBar, barIn } from "./shared/page-bar.js";
import { imageCopier } from "./shared/doc-images.js";
import { BAR, SHOWS, stripDrawn } from "./shared/pages.js";
import { isHq } from "./shared/hq.js";
import { hasMark, programMark } from "./shared/program-mark.js";
import { folderPath, liveTerminals, markOf, stripName } from "./shared/tab.js";
import { keysFor } from "./shared/shortcut.js";
import { tipOn, tipRoom } from "./shared/tip.js";
import { hear } from "./shared/tell.js";
import { stateMark, stateName } from "./shared/work-states.js";
import { dressedAs } from "./shared/who.js";

const copyChange = imageCopier("pane-changed-images");

function icon(p, size, color) {
  return hasMark(p) ? programMark(p, size, color) : null;
}

/**
 * @param {Theme} theme
 * @returns {Theme}
 */
function programInk(theme, background) {
  const rgb = [1, 3, 5].map((i) => parseInt(background.slice(i, i + 2), 16));
  const linear = (channel) => {
    const srgb = channel / 255;
    return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  };
  const light = 0.2126 * linear(rgb[0]) + 0.7152 * linear(rgb[1]) + 0.0722 * linear(rgb[2]);
  const black = (light + 0.05) / 0.05;
  const white = 1.05 / (light + 0.05);
  const ink = black >= white ? 0 : 255;
  /** @returns {Color} */
  const mix = (weight) =>
    `#${rgb
      .map((channel) =>
        Math.round(channel + (ink - channel) * weight)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")}`;
  const foreground = mix(1);
  return {
    ...theme,
    foreground,
    muted: foreground,
    dim: mix(0.78),
    hover: mix(0.12),
    pressed: mix(0.22),
    picked: foreground,
    working: foreground,
    needs: foreground,
    needs_words: foreground,
    finished: foreground,
    wrong: foreground,
  };
}

export default class Pane extends View {
  init(_e, cx) {
    this.hovered = false;
    this.closer = new CloseTwice();
    this.bar = new PageBar(cx, copyChange);
    if (!checking()) hear(this, cx, [BAR, SHOWS], (cx) => cx.notify());
  }

  /** @param {(command: string | null, args, cx) => void} act */
  button(t, id, icon, says, command, args, act = run, color = t.dim) {
    return div()
      .id(id)
      .accessibility_label(says)
      .relative()
      .p(3)
      .rounded(shortCorner(t, 20))
      .text_color(color)
      .when(color !== t.dim, (el) => el.bg(t.hover))
      .hover((s) => s.bg(t.hover).text_color(color === t.dim ? t.foreground : color))
      .active((s) => s.bg(t.pressed))
      .on_click((_e, cx) => {
        cx.stop_propagation();
        act(command, args, cx);
      })
      .child(svg(`mods/tc-docs/${icon}.svg`).size(14))
      .map(tipOn(this.dressed, id, { title: says, keys: keysFor(command, args?.direction) })); // In the theme's colors, whatever a program draws under the strip.
  }

  // After its first press it says so in red, or as strongly as the colors a program paints under it let it.
  closing(t, pane, painted) {
    const id = `ph-x-${pane}`,
      armed = this.closer.words("pane", pane),
      press = (_command, _args, cx) => {
        if (this.closer.close("pane", pane, cx)) this.bar.motion.tips?.now(id, this.under, cx);
        cx.notify();
      };
    return this.button(
      t,
      id,
      "x",
      armed ?? "Close pane",
      armed ? null : "pane.close",
      null,
      press,
      !armed ? t.dim : painted ? t.foreground : t.error_words,
    ).on_mouse_down("left", ({ bounds }) => {
      this.under = bounds;
    });
  }

  render(cx) {
    // Every pane of a split has this strip, so together they say how it's split (shared/edges.js).
    const pane = props()?.pane;
    return this.bar.motion
      .drawing(cx, () => this.draw(cx))
      .on_window_mouse_up("left", (e) => stripSays(pane, e))
      .on_mouse_down_out((e) => stripAt(pane, e)); // For a tab that's dragged beside it (shared/beside.js).
  }
  draw(cx) {
    const pane = props()?.pane;
    const all = panes();
    const p = all.find((p) => p.pane === pane);
    stripUp(pane);
    stripDrawn(pane); // For a page under it, which can't tell its pane otherwise.
    if (!p) return div();
    if (p.mod === "tc-docs") return this.bar.draw(dress(this.bar.motion.on(theme(), cx)), p, barIn(p.pane), cx);
    const base = (this.dressed = dress(this.bar.motion.on(theme(), cx)));
    const background = p.program_background;
    const t = background ? programInk(base, background) : base;
    const terminal = liveTerminals().get(p.terminal);
    const name = stripName(p, terminal);
    const pic = icon(
      p.program?.agent ? dressedAs(p.program, p.terminal) : p.program,
      14,
      p.focused ? t.foreground : t.dim,
    );
    const st = markOf(p, terminal);
    // Its tab right above has the same mark, so it's here only where the tab holds another terminal it could be of.
    const shares = all.some((one) => one !== p && one.tab === p.tab && one.terminal);
    const inCode = codeWords();
    // Herdr tells us when history opens or closes. Stay inside the strip, clear of the first line of text.
    const history = p.scroll?.from_bottom > 0 ? cut(t) : null;
    return (
      h_flex()
        .id(`pane-head-${pane}`)
        .map(tipRoom(this.dressed, `pane-head-${pane}`, 14))
        .size_full()
        .px(14)
        .gap(8)
        .items_center()
        .when(!background, (el) => el.bg(t.background))
        .when(Boolean(history), (el) =>
          el.relative().child(div().id(`history-${pane}`).absolute().left(0).right(0).bottom(0).h(1).bg(history)),
        )
        .text_size(typeSize.pane)
        .on_hover((hovered, cx) => {
          this.hovered = hovered;
          cx.notify();
        })
        .on_click(() => run("pane.focus", { pane }))
        // What a right click on the terminal under it has, which Files and Changes have nowhere else.
        .on_mouse_down("right", (e, cx) => {
          cx.stop_propagation();
          openMenu(
            e.position,
            { width: 210, height: menuTall(8) },
            { tab: "strip", target: { pane, terminal: p.terminal } },
          );
        })
        .when(Boolean(pic), (el) =>
          el.child(
            div()
              .flex_none()
              .opacity(p.focused || background ? 1 : 0.6)
              .child(pic),
          ),
        )
        .child(
          div()
            .flex_none()
            .truncate()
            .max_w(260)
            .map(textStyle.name)
            .text_color(p.focused ? t.foreground : t.muted)
            .child(name),
        )
        .when(p.zoomed, (el) =>
          el.child(
            h_flex()
              .id(`ph-zoomed-${pane}`)
              .flex_none()
              .h(20)
              .px(7)
              .gap(5)
              .items_center()
              .rounded(shortCorner(t, 20))
              .bg(`${t.picked}24`)
              .text_size(typeSize.small)
              .map(textStyle.label)
              .text_color(t.picked)
              .cursor_pointer()
              .hover((s) => s.bg(`${t.picked}38`))
              .map(tipOn(base, `ph-zoomed-${pane}`, { title: "Show all panes", keys: keysFor("pane.zoom") }))
              .on_click((_e, cx) => {
                cx.stop_propagation();
                run("pane.zoom", { pane });
              })
              .child(svg("mods/tc-docs/minimize-2.svg").size(12))
              .child(`Zoomed · ${all.filter((o) => o.tab === p.tab).length} panes`),
          ),
        )
        // The dot is a word's, not code's, so it keeps the app's font. The folder gives way before the branch, and each at its start.
        .child(
          h_flex()
            .flex_1()
            .min_w(0)
            .items_baseline()
            .text_color(t.dim)
            .child(
              div().min_w(0).flex_shrink(1000).truncate().text_ellipsis_start().map(inCode).child(folderPath(p.cwd)),
            )
            .when(Boolean(p.branch), (e) =>
              e
                .child(div().flex_none().child("\u00a0·\u00a0"))
                .child(div().min_w(0).truncate().text_ellipsis_start().map(inCode).child(p.branch)),
            ),
        )
        .when(Boolean(st) && st !== "blocked" && shares, (el) => el.child(stateMark(t, st)))
        .when(st === "blocked", (el) =>
          el.child(
            h_flex()
              .flex_none()
              .gap(6)
              .items_center()
              .map(textStyle.label)
              .text_color(t.foreground)
              .child(stateMark(t, st))
              .child(stateName(st)),
          ),
        )
        .when(
          this.hovered,
          (el) =>
            el
              .child(
                this.button(t, `ph-r-${pane}`, "panel-right", "Split right", "pane.split", {
                  direction: "right",
                  pane,
                }),
              )
              .child(
                this.button(t, `ph-d-${pane}`, "panel-bottom", "Split down", "pane.split", { direction: "down", pane }),
              )
              .child(
                this.button(
                  t,
                  `ph-z-${pane}`,
                  p.zoomed ? "minimize-2" : "maximize-2",
                  p.zoomed ? "Show all panes" : "Zoom",
                  "pane.zoom",
                  { pane },
                ),
              )
              .children(isHq(terminal) ? [] : [this.closing(t, pane, Boolean(background))]), // HQ stays (shared/close-tab.js).
        )
    );
  }
}
