// A press opens this part's changes in place. The sidebar shares the list, and each panel knows which card is open in it.

import { div } from "gpui-kit";
import { h_flex, v_flex, Popover } from "gpui-base";
import { setShared, shared } from "./one-read.js";
import { changesIn, opened } from "./changed-parts.js";
import { tomorrow } from "./at-rest.js";
import { openActivity } from "./docs-open.js";
import { CardParts, CARD_ENDS, CARD_SIDE, CARD_ROOM, WIDTH, STEP } from "./hover-card.js";
import { fileOf, linkTo, LINK_PAD } from "./activity-view.js";
import { imageCopier } from "./doc-images.js";
import { savedIn, drawnFrom } from "./spot.js";
import { fitted, drawn, opens } from "./saved-picture.js";
import { LINE_TALL, TEXT, lookOf, raised, textStyle } from "./look.js";
import { tipOn } from "./tip.js";

export const CHANGED = "tc.changed",
  SEEN = "tc.changed.seen";
const HIT = 24;
// The dot on what's new, wherever one is.
export const NEW = 8;
export const unreadDot = (t) => div().size(NEW).flex_none().rounded_full().bg(t.unread);

const seen = () => shared(SEEN) ?? [];
export const changesNow = ({ asks, entries }) => changesIn(asks, seen(), entries);
const changeOn = (part) => {
  const rows = shared(CHANGED)?.[part];
  if (!Array.isArray(rows) || !rows.length) return null;
  const read = seen();
  return {
    rows,
    quiet: rows.every(({ key }) => read.some((one) => (typeof one === "string" ? one : one.key) === key)),
  };
};
// Which it is, for a part that's drawn again only when something it says changes.
export const changeKey = (part) => {
  const one = changeOn(part);
  return one ? `${one.quiet}:${one.rows.map((row) => row.key).join()}` : "";
};
const cards = new WeakMap(),
  overRail = new WeakSet(),
  // Each mod clears its own folder on first use. The pane header supplies its own copier too.
  sideImages = imageCopier("side-changed-images"),
  docsImages = imageCopier("docs-changed-images");

export function forgetChange(motion) {
  cards.delete(motion);
  overRail.delete(motion);
}

// Only the close-up saved for this result, never an arbitrary screenshot beside it.
async function preview(link, cx, copy) {
  const file = fileOf(link),
    it = await savedIn(file.slice(0, file.lastIndexOf("/")));
  if (!it || it.of !== file.split("/").at(-1)) return null;
  return drawnFrom(it, copy, (ms) => cx.sleep(ms));
}

export function changeCard(t, rows, pictures, close) {
  const { box, rim, corner } = lookOf(t);
  return v_flex()
    .id("changed-card")
    .w(WIDTH)
    .max_h(460)
    .overflow_y_scroll()
    .px(CARD_SIDE - 1)
    .py(CARD_ENDS)
    .gap(2 * STEP)
    .rounded(box)
    .border_1()
    .border_color(rim)
    .bg(t.popover)
    .map(raised.menu)
    .text_size(TEXT)
    .line_height(LINE_TALL)
    .text_color(t.foreground)
    .on_scroll_wheel((_e, cx) => cx.stop_propagation())
    .children(
      rows.map(({ number, title, more, entry }) => {
        const [before, after] = pictures.get(number) ?? [];
        const images =
          after &&
          [before, after].flatMap((saved, i) => {
            const width = before ? (CARD_ROOM - STEP) / 2 : CARD_ROOM;
            const image = fitted(t, saved, width);
            if (!image) return [];
            return [
              opens(
                t,
                `changed-picture-${number}${i ? "" : "-before"}`,
                saved,
                drawn({ ...image, width, high: Math.round((image.high * width) / image.width) }).rounded(corner),
                close,
                {
                  small: true,
                  alt: more || title,
                },
              ),
            ];
          });
        const activity = linkTo(
          t,
          `changed-activity-${number}`,
          "Open in Activity",
          title,
          (cx) => {
            close(cx);
            openActivity(entry);
          },
          { quiet: true },
        )
          .flex_none()
          .my(-LINK_PAD);
        return new CardParts({
          top: h_flex()
            .items_start()
            .gap(STEP)
            .child(div().flex_1().min_w(0).map(textStyle.section).child(title))
            .child(activity),
          body: [more && div().text_color(t.muted).child(more), images && h_flex().gap(STEP).children(images)],
        })
          .whole()
          .flex_none();
      }),
    );
}

// The folded list stays up while the pointer crosses into the dot's card.
export const readingChange = (motion, part) => cards.get(motion)?.id === `changed-${part}`;
export const onRailDot = (t, part) => {
  const id = `changed-${part}-rail`;
  return Boolean(shared(CHANGED)?.[part]?.length) && (overRail.has(t.motion) || cards.get(t.motion)?.id === id);
};
export const railChange =
  (t, part, list = null) =>
  (cell) => {
    const dot = changedDot(t, part, { rail: true, list });
    return dot ? cell.relative().child(div().absolute().top(0).right(0).child(dot)) : cell;
  };

export function changedDot(
  t,
  part,
  { rail = false, list = null, copy = ["inbox", "spaces", "agents"].includes(part) ? sideImages : docsImages } = {},
) {
  const one = changeOn(part);
  if (!one) return null;
  const { rows, quiet } = one,
    title = rows[0].title;
  const look = quiet
    ? div().size(NEW).flex_none().rounded_full().border_1().border_color(t.dim).opacity(0.75)
    : unreadDot(t);
  const id = `changed-${part}${rail ? "-rail" : ""}`,
    owner = t.motion ?? t,
    current = cards.get(owner),
    up = current?.id === id;
  const toggle = (open, cx) => {
    if (open) {
      if (rail) {
        list?.reset();
        t.motion?.away?.();
      }
      const pictures = new Map();
      cards.set(owner, { pictures, id });
      for (const { number, picture, before } of rows)
        if (picture)
          cx.spawn(async (cx) => {
            pictures.set(number, await Promise.all([before && preview(before, cx, copy), preview(picture, cx, copy)]));
            cx.notify();
          });
      if (!quiet) {
        const read = opened(seen()),
          until = tomorrow();
        for (const { key } of rows) read.set(key, until);
        setShared(
          SEEN,
          [...read].map(([key, until]) => ({ key, until })),
        );
      }
    } else if (cards.get(owner)?.id === id) {
      forgetChange(owner);
    }
    cx.notify();
  };
  const trigger = h_flex()
    .id(id)
    .size(rail ? 12 : HIT)
    .when(!rail, (e) => e.mx((NEW - HIT) / 2))
    .flex_none()
    .items_center()
    .justify_center()
    .cursor_pointer()
    .accessibility_label(`Changed: ${title}`)
    .when(rail && Boolean(list), (e) =>
      e.on_hover((on, cx) => {
        if (on) overRail.add(owner);
        else overRail.delete(owner);
        cx.notify();
      }),
    )
    .when(!up, tipOn(t, id, title))
    .child(look);
  return Popover.new(`${id}-popover`)
    .open(up)
    .on_open_change(toggle)
    .trigger(trigger)
    .when(up, (el) =>
      el.content(
        changeCard(t, rows, current.pictures, (cx) => {
          list?.reset();
          toggle(false, cx);
        }),
      ),
    );
}

// The switch for showing what changed in a doc, in the bar at its foot: a square in the color of what's tinted, filled while it is.
export const switchTip = (shows) => (shows ? "Hide what changed" : "Show what changed");
export const switchMark = (t, shows) =>
  div()
    .size(10)
    .rounded(3)
    .flex_none()
    .border_1()
    .border_color(t.unread)
    .when(shows, (e) => e.bg(t.unread));
