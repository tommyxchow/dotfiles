// A press opens this part's changes in place. The sidebar shares the list, and each panel knows which card is open in it.

import { div } from "gpui-kit";
import { h_flex, v_flex, Popover, ScrollHandle } from "gpui-base";
import { withBar } from "./scroll-bar.js";
import { window as frame } from "herdr";
import { setShared, shared } from "./one-read.js";
import { changesIn, timeUsed, opened } from "./changed-parts.js";
import { counting } from "./counted.js";
import { keepLater, toldKept } from "./tell.js";
import { openActivity } from "./docs-open.js";
import { CardParts, CARD_ENDS, CARD_SIDE, CARD_ROOM, WIDTH, STEP } from "./hover-card.js";
import { fileOf, linkTo, LINK_PAD } from "./activity-view.js";
import { imageCopier } from "./doc-images.js";
import { savedIn, drawnFrom } from "./spot.js";
import { fitted, drawn, opens } from "./saved-picture.js";
import { LINE_TALL, TEXT, RAIL_W, lookOf, raised, textStyle } from "./look.js";
import { railWidth } from "./sidebar.js";
import { tipOn } from "./tip.js";

export const CHANGED = "tc.changed",
  SEEN = "tc.changed.seen";
const HIT = 24,
  RAIL_HIT = 12;
// The dot on what's new, wherever one is.
export const NEW = 8;
export const unreadDot = (t) => div().size(NEW).flex_none().rounded_full().bg(t.unread);

const seen = () => shared(SEEN) ?? [];
// The sidebar checks once a second. Only the front window charges time, and a missed stretch
// (sleep, restart or a hidden window) never counts. Save with the other panel state.
const USED = "tc.changed.used";
let lastUse = 0,
  pointer,
  moved = 0;
export function changesNow({ asks, entries }) {
  const now = Date.now(),
    read = seen(),
    used = toldKept(USED) ?? {};
  // Use the same three-minute reading interval as use-count. The pointer works even with counting off.
  const front = frame()?.active;
  // A second window's sidebar can run between any two checks in the front one.
  if (!front) return changesIn(asks, read, entries, now, used);
  if (!counting().press) {
    const spot = globalThis.window?.mouse_position?.();
    if (spot && pointer && (spot.x !== pointer.x || spot.y !== pointer.y)) moved = now;
    pointer = spot;
  }
  const active = now - Math.max(counting().sign ?? 0, moved) < 180_000;
  const elapsed = now - lastUse;
  lastUse = active ? now : 0;
  if (active && elapsed > 0 && elapsed <= 60_000) {
    const next = timeUsed(asks, read, used, now, elapsed);
    if (JSON.stringify(next) !== JSON.stringify(used)) keepLater(USED, next, true);
    return changesIn(asks, read, entries, now, next);
  }
  return changesIn(asks, read, entries, now, used);
}
export const changeOn = (part) => {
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
  hovered = new WeakMap(),
  closing = new WeakMap(),
  // Each mod clears its own folder on first use. The pane header supplies its own copier too.
  sideImages = imageCopier("side-changed-images"),
  docsImages = imageCopier("docs-changed-images");

export function forgetChange(motion) {
  const card = cards.get(motion);
  if (card) {
    card.scroll.release();
    const until = markRead(card.rows);
    if (!changeOn(card.part)) closing.set(motion, { id: card.id, rows: card.rows, quiet: true, until });
    const over = hovered.get(motion);
    if (over?.id === card.id) over.quiet = true;
  }
  cards.delete(motion);
}

// A card can outlive the shared list. Its trigger stays until the sidebar publishes the new deadline.
function shownChange(owner, id, part) {
  const card = cards.get(owner);
  const over = hovered.get(owner);
  // Herdr omits the leave event when a keyboard command replaces the page.
  if (over && over.drawn < owner.draws - 1) hovered.delete(owner);
  else if (over?.id === id) over.drawn = owner.draws;
  if (card?.id === id) return card;
  if (hovered.get(owner)?.id === id) return over;
  const live = changeOn(part),
    last = closing.get(owner);
  if (last?.id === id) {
    if (!live && Date.now() < last.until) return last;
    closing.delete(owner);
  }
  return live;
}

export const railHasChange = (t, part) => Boolean(shownChange(t.motion ?? t, `changed-${part}-rail`, part));

function markRead(rows) {
  const read = opened(seen()),
    until = Date.now() + 120_000;
  for (const { key } of rows) read.set(key, until);
  setShared(
    SEEN,
    [...read].map(([key, until]) => ({ key, until })),
  );
  return until;
}

// Only the close-up saved for this result, never an arbitrary screenshot beside it.
async function preview(link, cx, copy) {
  const file = fileOf(link),
    it = await savedIn(file.slice(0, file.lastIndexOf("/")));
  if (!it || it.of !== file.split("/").at(-1)) return null;
  return drawnFrom(it, copy, (ms) => cx.sleep(ms));
}

export function changeCard(t, rows, pictures, close, scroll = null) {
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
    )
    .map((el) => withBar(t, "changed-card", el, div().relative().w(WIDTH), { scroll }));
}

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
  const id = `changed-${part}${rail ? "-rail" : ""}`,
    owner = t.motion ?? t,
    current = cards.get(owner),
    up = current?.id === id,
    one = shownChange(owner, id, part);
  if (!one) return null;
  const { rows, quiet } = one,
    title = rows[0].title,
    under = rows.length === 1 ? "Press to see it" : `and ${rows.length - 1} more, press to see them`;
  const look = quiet
    ? div().size(NEW).flex_none().rounded_full().border_1().border_color(t.dim).opacity(0.75)
    : unreadDot(t);
  const toggle = (open, cx) => {
    if (open) {
      if (rail) {
        list?.reset();
        t.motion?.away?.();
      }
      const pictures = new Map();
      if (cards.has(owner)) forgetChange(owner);
      cards.set(owner, { pictures, id, part, rows, quiet: true, scroll: ScrollHandle.new() });
      for (const { number, picture, before } of rows)
        if (picture)
          cx.spawn(async (cx) => {
            pictures.set(number, await Promise.all([before && preview(before, cx, copy), preview(picture, cx, copy)]));
            cx.notify();
          });
      markRead(rows);
    } else if (cards.get(owner)?.id === id) {
      forgetChange(owner);
    }
    cx.notify();
  };
  const trigger = h_flex()
    .id(id)
    .size(rail ? RAIL_HIT : HIT)
    .when(!rail, (e) => e.mx((NEW - HIT) / 2))
    .flex_none()
    .items_center()
    .justify_center()
    .cursor_pointer()
    .accessibility_label(`Changed: ${title}`)
    .on_hover((over, cx) => {
      if (over) hovered.set(owner, { id, rows, quiet, drawn: owner.draws });
      else if (hovered.get(owner)?.id === id) {
        hovered.delete(owner);
        cx.notify();
      }
    })
    .when(!up, tipOn(t, id, { title, under }))
    .child(look);
  return Popover.new(`${id}-popover`)
    .open(up)
    .on_open_change(toggle)
    .trigger(trigger)
    .when(up, (el) =>
      el.content(
        changeCard(
          t,
          rows,
          current.pictures,
          (cx) => {
            list?.reset();
            toggle(false, cx);
          },
          current.scroll,
        ).when(rail, (card) => {
          // Inbox joins its cell. The other lists start a gap beyond the rail.
          const inset = part === "agents" ? (railWidth() - RAIL_W) / 2 : 0;
          return card.ml(RAIL_HIT + inset + (part === "inbox" ? 0 : STEP));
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
