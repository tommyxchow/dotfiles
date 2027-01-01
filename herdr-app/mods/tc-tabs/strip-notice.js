// A notice in the empty stretch of the row of tabs, on one line: how it went, what happened, then what to do about it. It takes no room of
// its own and covers nothing, so nothing moves for it but the words of Files and Changes, where the row is full.
// - One that says something failed stays until you close it, and so does one that asks for a sign-in. Any other goes by itself, and not
//   while the pointer is on it or another app is in front.
// - A failure slides in with a light in its own color, once. The light waits for the window to be in front, so one that comes while you're
//   elsewhere still draws your eye.
// - Once there was time to read it, it narrows to its mark and its title, about as wide as a tab, and stands still from then on. Its × never
//   moves, and resting on it says the rest.
// - Where a failure's words would be cut, they open in a card under the row (mods/tc-notice/card.js) as it comes, and with a press on it here
//   after that. Over the tabs, they'd cover one.
// - A failure has a button that takes a still of the window with its words already in the comment (shared/stills.js).
// - A press runs its action, like opening what it's about, and puts it away.

import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { run, window } from "herdr";
import { iconButton, textButton } from "./shared/buttons.js";
import { textPx } from "./shared/lines.js";
import { ICON, ROW, TEXT } from "./shared/look.js";
import { FAILED, GONE_MS, HELD, NO_FILL, isStill, lights, pop } from "./shared/motion.js";
import {
  cardIsUp,
  COMMENT_TIP,
  closeCard,
  commentOn,
  dropNotice,
  flare,
  isFailure,
  isReminder,
  isLit,
  isShort,
  lightUp,
  markOf,
  notices,
  openCard,
  saysOf,
  shorten,
  stays,
} from "./shared/notices.js";
import { takeOver } from "./shared/carry-on.js";
import { navCorner } from "./shared/nav-button.js";
import { programMark } from "./shared/program-mark.js";
import { tipOn, tipRoom } from "./shared/tip.js";

// What fails can say a sentence or two, about 100 letters. News that passes is read in one look, so it's no wider than that takes.
const MOST = 720,
  PASSING = 480,
  SHORT = 232; // As the widest tab there is. A title like "Couldn't copy the image" is whole in it.
// How long a failure is whole: long enough to look up, and then to read it at 15 letters a second, as slow subtitles go.
const LOOK_UP_MS = 3000,
  LETTER_MS = 1000 / 15,
  WHOLE_MS = 7000;
const lasts = (one) => {
  if (!stays(one)) return one.timeout ?? (one.level === "warning" ? 8000 : 5000);
  const { title, body } = saysOf(one);
  return Math.max(WHOLE_MS, LOOK_UP_MS + LETTER_MS * Math.min(MOST / 7, title.length + body.length));
};
/** @type {Transition} */
const NARROWS = { duration: 260, easing: "ease-in-out" };

export const LOOKS_MS = 100;
const GAP = 8,
  PAD = 9;
// With less room than this a notice says too little, so the words of Files and Changes give way to it, and with less than the second it's only
// its mark. A press on that opens its card, which has the ×, since a failure put away unread is lost.
export const NOTICE_PX = 260;
const WORDS_PX = 110,
  BODY_PX = 130; // The least of what comes after its title that says anything.

export class StripNotice {
  constructor(motion) {
    this.motion = motion;
    // The one that has come in, by its id: after an install, the one that was here before it.
    this.up = isLit(this.one?.id) ? this.one.id : null;
    this.left = new Map(); // How much longer each stays, by its id.
    this.closing = new Map(); // Until when each one on its way out is drawn, by its id.
    this.drawn = null; // The one last drawn, by its id.
    this.narrowing = null; // The one on its way to its title, and until when: { id, until }.
    this.copied = null;
    this.at = null; // Where a card under it goes, once the row has said (`place`).
    this.takes = 0; // How wide the last one drawn is at most.
    this.isCut = false; // Whether the row had no room for what the last one drawn is about.
    takeOver("notice", this, ["up", "left", "closing", "drawn", "narrowing"]); // Or what stands there would go and come in again.
  }
  get one() {
    return notices().at(-1) ?? null;
  }

  // Every LOOKS_MS, on the row's own timer: a wait begun as another panel wakes this one is that panel's, and ends with it. What was said
  // comes in, stays its time and leaves the way it came, and then one from before it that's still to be closed is back.
  look(cx) {
    const { one } = this;
    if (!one) return;
    for (const old of notices()) if (old !== one && !stays(old)) dropNotice(old.id); // Passing news has passed once there's newer.
    if (this.closing.has(one.id)) {
      if (Date.now() < this.closing.get(one.id)) return;
      dropNotice(one.id);
      this.closing.delete(one.id);
      this.left.delete(one.id);
      for (const part of ["notice", "notice-close", "notice-comment", "notice-copy"]) this.motion.over.delete(part); // Herdr doesn't say the pointer left what goes away under it.
      cx.notify();
    } else if (this.up !== one.id) {
      if (this.drawn !== one.id) return cx.notify(); // Drawn once where it comes from, or it would just be there.
      this.up = one.id;
      if (stays(one) && !isReminder(one) && this.isCut && !isLit(one.id)) openCard(one, this.at, true);
      cx.notify();
    } else if (window()?.active === false || isReminder(one)) {
      return;
    } else if (stays(one) && !isLit(one.id)) {
      lightUp(one.id);
      cx.notify();
    } else if (!isShort(one.id) && !this.motion.has("notice") && !cardIsUp(one.id)) {
      const left = (this.left.get(one.id) ?? lasts(one)) - LOOKS_MS;
      this.left.set(one.id, left);
      if (left > 0) return;
      if (!stays(one)) return this.close(one, cx);
      shorten(one.id);
      this.narrowing = { id: one.id, until: Date.now() + NARROWS.duration + LOOKS_MS };
      cx.notify();
    } else if (this.narrowing?.id === one.id && Date.now() >= this.narrowing.until) {
      this.narrowing = null;
      cx.notify();
    }
  }
  close(one, cx) {
    this.closing.set(one.id, Date.now() + GONE_MS);
    if (this.up === one.id) this.up = null;
    if (cardIsUp(one.id)) closeCard();
    cx.notify();
  }

  // In `room` px, or null with nothing to say. `at` is where a card under it goes.
  draw(t, room, at = { end: 0, top: 0 }) {
    const { one } = this;
    this.at = at;
    this.drawn = one?.id ?? null;
    if (!one) return null;
    const { title, command, ...said } = saysOf(one),
      body = said.body.replace(/\s+/g, " "),
      more = notices().length - 1,
      small = room < WORDS_PX,
      fits = Math.min(room, stays(one) ? MOST : PASSING),
      titlePx = textPx(title, TEXT);
    const [mark, color] = markOf(one),
      shut = cardIsUp(one.id),
      wide = titlePx + (body ? GAP + textPx(body, TEXT) : 0),
      around = 2 + 2 * PAD + ICON + GAP + ROW + (isFailure(one) ? ROW : 0) + (command ? 130 : 0) + (more ? 34 : 0),
      // Only its title is left of a failure that has been read. One with a button has nothing to lose.
      narrowing = this.narrowing?.id === one.id,
      short = !small && !command && isShort(one.id),
      whole = !small && titlePx + around <= fits,
      says = Boolean(body) && (wide + around <= fits || fits - around - GAP - titlePx >= BODY_PX),
      shows = says && (!short || narrowing),
      full = small ? ROW : Math.min(fits, says ? wide + around : titlePx + around),
      px = short ? Math.min(full, SHORT, titlePx + around) : full,
      cut = px < wide + around;
    this.isCut = !whole;
    this.takes = full; // Short, it leaves the rest of that empty, so what's beside it stays where it is.
    // The × is in the notice, whose own press would run what it's about.
    const close = (cx) => {
      cx.stop_propagation();
      this.close(one, cx);
    };
    return pop(
      h_flex()
        .id(`notice-${one.id}`)
        .map(tipRoom(t, "notice", 6))
        .role("status")
        .h(ROW)
        .w(px)
        .transition("width", short && !isStill() ? NARROWS : HELD)
        .flex_none()
        .items_center()
        .gap(GAP)
        .when(!small, (el) => el.pl(PAD))
        .when(small, (el) => el.justify_center())
        .rounded(navCorner(t))
        .bg(stays(one) ? t.selected : t.hover)
        // A thin edge in its color, which no tab has, tells it from one more tab in a full row.
        .when(stays(one), (el) => el.border_1().border_color(`${color(t)}80`))
        .text_size(TEXT)
        .text_color(t.foreground)
        // On the bare row a press would start to move the window.
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .when(stays(one) && !isReminder(one), (el) => el.child(flare(t, one, isLit(one.id), navCorner(t))))
        // It hears the pointer either way, since its time stands still under it.
        .map(lights(t, "notice", { radius: navCorner(t), color: one.action?.name || !whole ? t.hover : NO_FILL }))
        .when(Boolean(one.action?.name) || !whole, (el) => el.cursor_pointer())
        .on_click((_e, cx) => {
          if (!whole) {
            if (cardIsUp(one.id)) closeCard(); // Asked now, since a card that goes by itself doesn't draw the row.
            else openCard(one, at);
            return cx.notify();
          }
          if (!one.action?.name) return;
          close(cx);
          run(one.action.name, one.action.args ?? {});
        }),
      this.up === one.id,
      stays(one) ? { left: 14 } : { top: -6 },
      stays(one) ? FAILED : undefined,
    )
      .map(tipOn(t, "notice", cut && !shut && !narrowing && { title, under: command || body, copy: command }))
      .child(one.icon ? programMark(one, ICON, color(t)) : svg(mark).size(ICON).flex_none().text_color(color(t)))
      .when(!small, (el) =>
        el
          // Its width is an estimate, so without the body the title takes what's left of it, and the × stays at the end.
          .child((shows ? div().flex_initial() : div().flex_1()).min_w(0).truncate().child(title))
          // It has the gap before it in itself, so the edge can come in over all of it as it fades.
          .when(shows, (el) =>
            el.child(
              div()
                .id("notice-body")
                .flex_1()
                .min_w(0)
                .ml(-GAP)
                .overflow_hidden()
                .opacity(short ? 0 : 1)
                .transition("opacity", NARROWS)
                .child(div().w_full().min_w(0).pl(GAP).truncate().text_color(t.muted).child(body)),
            ),
          )
          .when(more > 0, (el) => el.child(div().flex_none().text_color(t.dim).child(`+${more}`)))
          // In a tight row its card has the button.
          .when(Boolean(command) && whole, (el) =>
            el.child(
              textButton(
                "notice-copy",
                this.copied === one.id ? "Copied" : "Copy command",
                t,
                (cx) => {
                  cx.write_to_clipboard(command);
                  this.copied = one.id;
                },
                null,
                true,
                false,
                navCorner(t),
              ),
            ),
          )
          .child(
            h_flex()
              .flex_none()
              .when(isFailure(one), (el) =>
                el.child(
                  iconButton(
                    "notice-comment",
                    "mods/tc-docs/message-area.svg",
                    true,
                    t,
                    (cx) => {
                      cx.stop_propagation();
                      commentOn(one);
                    },
                    COMMENT_TIP,
                    navCorner(t),
                  ),
                ),
              )
              .child(iconButton("notice-close", "mods/tc-docs/x.svg", true, t, close, "Close", navCorner(t))),
          ),
      );
  }
}
