// A press opens this part's changes in place. The sidebar shares the list, and each panel knows which card is open in it.

import { div } from "gpui-kit";
import { h_flex, v_flex, Popover, ScrollHandle } from "gpui-base";
import { withBar } from "./scroll-bar.js";
import { window as frame } from "herdr";
import { setShared, shared } from "./one-read.js";
import { changesIn, timeUsed, opened } from "./changed-parts.js";
import { counting } from "./counted.js";
import { keepLater, toldKept } from "./tell.js";
import { openActivity } from "./open-page.js";
import { CardParts, HoverCards, CARD_ENDS, CARD_SIDE, CARD_ROOM, WIDTH, STEP } from "./hover-card.js";
import { fileOf, linkTo, LINK_PAD } from "./activity-view.js";
import { imageCopier } from "./doc-images.js";
import { savedIn, drawnFrom } from "./spot.js";
import { fitted, drawn, opens } from "./saved-picture.js";
import { ICON, LINE_TALL, RAIL_W, ROW, TEXT, lookOf, raised, textStyle } from "./look.js";
import { iconButton, textButton } from "./buttons.js";
import { figures, figuresPx } from "./figures.js";
import { count, thousands } from "./format.js";
import { tipOn } from "./tip.js";
import { cornerDot, ringedDot } from "./news-dot.js";
import { BETWEEN, GROUP } from "./folded.js";
import { railWidth } from "./sidebar.js";

export const CHANGED = "tc.changed",
  SEEN = "tc.changed.seen";
export { NEW, unreadDot } from "./news-dot.js";
const HIT = 20,
  PAST_CENTER = 1;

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
const inSidebar = (part) => ["inbox", "spaces", "agents"].includes(part);
const cards = new WeakMap(),
  previews = new WeakMap(),
  hovered = new WeakMap(),
  closing = new WeakMap(),
  // Each mod clears its own folder on first use. The pane header supplies its own copier too.
  sideImages = imageCopier("side-changed-images"),
  docsImages = imageCopier("docs-changed-images");

export function forgetChange(motion) {
  previews.get(motion)?.reset();
  if (hovered.get(motion)?.left) hovered.delete(motion);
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
  if (over && over.drawn < owner.draws - 1) {
    hovered.delete(owner);
    previews.get(owner)?.reset();
  } else if (over?.id === id) {
    if (over.left && !previews.get(owner)?.shows(id)) hovered.delete(owner);
    else over.drawn = owner.draws;
  }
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

// Both the page menu and the sidebar headings start their icon eight pixels in.
// Only the corner fits between the icon's centre and the chevron on a narrow page.
export function onHeading(t, part, copy = undefined) {
  const dot = changedDot(t, part, { copy, heading: true });
  if (!dot) return null;
  return div()
    .absolute()
    .top(0)
    .left(8 + ICON / 2 + PAST_CENTER)
    .child(dot);
}

const COUNT_HIT = 12;
export const railChange =
  (t, part, list = null, ground = t.chrome, above = true) =>
  (cell) => {
    const dot = changedDot(t, part, { rail: true, list, ground });
    if (!dot) return cell;
    // Spaces belongs to the whole list. When there's no Inbox there is only a gap below it.
    const corner = div().absolute();
    if (part === "spaces") {
      corner.left_1_2().ml(-HIT / 2);
      if (above) corner.top(0);
      else corner.bottom(0);
    } else corner.right(0).top(part === "agents" ? -2 : 0);
    return cell.relative().child(corner.child(dot));
  };

export function changedDot(
  t,
  part,
  {
    rail = false,
    heading = false,
    list = null,
    ground = inSidebar(part) ? t.chrome : t.background,
    copy = inSidebar(part) ? sideImages : docsImages,
  } = {},
) {
  const id = `changed-${part}${rail ? "-rail" : ""}`,
    owner = t.motion ?? t,
    current = cards.get(owner),
    up = current?.id === id,
    one = shownChange(owner, id, part);
  if (!one) return null;
  const { rows, quiet } = one,
    title = rows[0].title;
  const spaces = rail && part === "spaces",
    width = heading ? ICON / 2 + 4 - PAST_CENTER : rail && !spaces ? COUNT_HIT : HIT,
    height = spaces ? GROUP - BETWEEN : rail ? COUNT_HIT : HIT;
  const look = rail
    ? ringedDot(t, width / 2, height / 2, { quiet, ground })
    : cornerDot(t, heading ? -PAST_CENTER : -2, ROW / 2, { quiet, ground });
  const toggle = (open, cx) => {
    if (open) {
      previews.get(owner)?.hide(cx);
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
  // A rest shows the notes without taking focus or marking anything read. A press pins
  // the same card, loads its pictures and gives Escape and outside clicks to the popover.
  const fromCenter = spaces ? width / 2 : width - RAIL_W / 2;
  const beside = rail ? railWidth() / 2 + fromCenter + (part === "inbox" ? 0 : STEP) : 0;
  const peek = previews.get(owner);
  const trigger = div()
    .id(id)
    .relative()
    .w(width)
    .h(height)
    .flex_none()
    .cursor_pointer()
    .accessibility_label(`Changed: ${title}`)
    .on_mouse_move(({ bounds }, cx) => {
      // The button under the corner has its own tooltip.
      cx.stop_propagation();
      const preview = previews.get(owner);
      if (!preview) return;
      if (bounds) preview.near = { id, box: bounds };
      preview.uncovers();
      if (preview.lost.has(id)) preview.enter(id, "row", cx);
    })
    .on_hover((over, cx) => {
      if (over) {
        hovered.set(owner, { id, rows, quiet, drawn: owner.draws });
        // HoverCards owns a scroll handle, which Herdr can only create in an event or init.
        if (!cards.has(owner) && cx.timer) {
          if (!previews.has(owner)) {
            const preview = new HoverCards();
            preview.quiet = true;
            preview.redraw = (cx) => {
              if (preview.warm) t.motion?.tips?.away();
              cx.notify();
            };
            previews.set(owner, preview);
          }
          const preview = previews.get(owner);
          if (list) preview.nextTo(list.beside);
          preview.enter(id, "row", cx);
        }
      } else if (hovered.get(owner)?.id === id) {
        const peek = previews.get(owner);
        peek?.leave(id, "row", cx);
        // Crossing onto the preview leaves the trigger. Keep the snapshot until the card closes.
        if (peek?.shows(id)) hovered.get(owner).left = true;
        else hovered.delete(owner);
        cx.notify();
      }
    })
    .child(look)
    .when(!current && peek?.shows(id), (el) =>
      el.children(
        peek
          .surface(id, div().size_full(), "top_left", (over) =>
            changeCard(
              t,
              rows,
              new Map(),
              (cx) => {
                // The preview has no pictures, so only Open in Activity calls this.
                markRead(rows);
                hovered.delete(owner);
                peek.hide(cx);
              },
              peek.scroll,
            ).on_hover(over),
          )
          .map((one) => (rail ? one.absolute().top(height).left(beside).size(0) : one.absolute().inset_0())),
      ),
    );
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
        ).when(rail, (card) => card.ml(beside)),
      ),
    );
}

// The switch for showing what changed in a doc, in the bar at its foot. It's words, "16 changes", quiet while that's hidden and in the color of
// what's tinted while it shows. Where there's no room for them it's a highlighter with the number, and at the very least the highlighter alone.
// `since` is when the doc was read, and `more` what the bar has no room to say of them: both are on its hover.
const PEN = "mods/tc-docs/highlighter.svg";
/** @typedef {"words" | "number" | "pen"} SwitchForm */
const switchSays = (n, form) => (form === "words" ? count(n, "change") : thousands(n));
/** @param {SwitchForm} form */
export const switchPx = (n, form) =>
  form === "pen" ? ROW : 2 * 10 + (form === "number" ? ICON + 6 : 0) + figuresPx(switchSays(n, form), TEXT);
export function changeSwitch(
  t,
  id,
  n,
  shows,
  onClick,
  { form = /** @type {SwitchForm} */ ("words"), since = "", more = "", radius = lookOf(t).corner } = {},
) {
  const does = shows ? "Hide" : "Show",
    rest = `${since}${more && `. ${more}.`}`,
    tip = `${does} ${form === "pen" ? count(n, "change") : "what changed"}${rest}`;
  const button =
    form === "pen"
      ? iconButton(id, PEN, true, t, onClick, tip, radius)
      : textButton(
          id,
          figures(switchSays(n, form), TEXT),
          t,
          onClick,
          form === "number" ? PEN : null,
          true,
          false,
          radius,
        ).map(tipOn(t, id, tip));
  return button
    .when(shows, (e) => e.text_color(t.unread_words).hover((s) => s.text_color(t.unread_words)))
    .accessibility_label(`${does} ${count(n, "change")}${rest}`);
}
