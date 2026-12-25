// A comment's thread in the doc: under its first words, the last thing said while it's folded, and all of it with a field to go on once it's open.
// What's said on each is in shared/doc-threads.js, and comments.js draws your own words and says where each thread is.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { whenIn } from "./docs.js";
import { isNew, nameOf, saidIn } from "./shared/doc-threads.js";
import { BETWEEN, BUBBLE, FILLED, LINE, PAD, SIDE, WORDS } from "./shared/comments.js";
import { appIcon } from "./shared/app-icon.js";
import { textButton } from "./shared/buttons.js";
import { ICON, ROW, TEXT, UI_FONT, WORDS_TALL, lookOf, nested } from "./shared/look.js";
import { Motion, NO_FILL, lit } from "./shared/motion.js";
import { markdown } from "./shared/page.js";
import { plain } from "./shared/markdown.js";
import { chooses } from "./shared/pretty.js";
import { curly, exactly, neat } from "./shared/quotes.js";
import { dressedAs } from "./shared/who.js";

const FOOT = 6, // From the field and its button to the card's edge.
  DOT = 8; // The one an unread doc has.
export const bodyId = (id) => `thread-body-${id}`,
  lastId = (id) => `thread-last-${id}`;

// One that has gone, or has more on it than its first words. Any other is only a comment you're still to send.
export const isThread = ({ c, more, thread }) =>
  Boolean(c.sent || c.was || more?.length || thread?.replies.length || thread?.settled);

const dot = (t) => div().size(DOT).flex_none().rounded_full().bg(t.unread);
const iconOf = ({ app, address }, t) =>
  appIcon(dressedAs(app, address), ICON, t) ?? svg("mods/tc-docs/bot.svg").size(ICON).text_color(t.muted);
// With a … where it goes on, since its card would look like all of it.
export function firstLine(text) {
  const [first, ...rest] = curly(text).trim().split("\n"),
    line = plain(first).replace(/^(?:[-*+]|#+)\s+/, "");
  return rest.length ? `${line.replace(/[.,:;…]+$/, "")}…` : line;
}

// All that's drawn after the first words, but one in its box.
const saidOn = ({ thread, more, from = thread.seen }) =>
  saidIn({ thread: { ...thread, seen: from }, more: more.filter((one) => !one.box).map(({ c }) => c) });

// The last thing said, on one line, without how many there are where it's `thin`, since its words need the room.
function last(t, entry, onOpen, thin) {
  const said = saidOn({ ...entry, more: entry.more.filter((one) => !one.removed) }),
    { reply, c } = said.at(-1) ?? {};
  if (!reply && !c) return [];
  const waits = Boolean(c) && !c.sent, // Yours, still to send.
    fresh = isNew(entry.thread) || waits,
    { box } = lookOf(t);
  return [
    lit(t, lastId(entry.c.id), h_flex(), { radius: box, color: NO_FILL })
      .px(SIDE)
      .pb(PAD)
      .gap(BETWEEN)
      .items_center()
      .cursor_pointer()
      .on_click((_e, cx) => {
        cx.stop_propagation();
        onOpen(cx);
      })
      .font_family(UI_FONT)
      .line_height(`${LINE}px`)
      .child(
        reply
          ? iconOf(reply.by, t)
          : svg(waits ? FILLED : BUBBLE)
              .size(ICON)
              .flex_none()
              .text_color(waits ? t.foreground : t.muted),
      )
      .child(
        div()
          .flex_1()
          .min_w(0)
          .truncate()
          .text_size(WORDS)
          .text_color(fresh ? t.foreground : t.muted)
          .child(firstLine((reply ?? c).text)),
      )
      .child(
        h_flex()
          .flex_none()
          .gap(8)
          .items_center()
          .text_size(TEXT)
          .text_color(t.muted)
          .when(isNew(entry.thread), (e) => e.child(dot(t)))
          .child(
            [
              !thin && said.length > 1 && `${said.length} replies`,
              reply ? whenIn(reply.at) : c.sent ? whenIn(c.sent) : "Not sent yet",
            ]
              .filter(Boolean)
              .join(" · "),
          ),
      ),
  ];
}

// What a session said, with who it was over it.
function said(t, id, i, { reply: { by, at, text }, isNew }) {
  const drawn = neat(text),
    words = `thread-words-${id}-${i}`;
  return h_flex()
    .id(`thread-reply-${id}-${i}`)
    .px(SIDE)
    .py(PAD)
    .gap(BETWEEN)
    .items_start()
    .font_family(UI_FONT)
    .child(h_flex().h(LINE).flex_none().items_center().child(iconOf(by, t)))
    .child(
      v_flex()
        .flex_1()
        .min_w(0)
        .child(
          h_flex()
            .h(LINE)
            .gap(8)
            .items_center()
            .text_size(TEXT)
            .child(div().min_w(0).truncate().font_medium().text_color(t.foreground).child(nameOf(by)))
            .when(isNew, (e) => e.child(dot(t)))
            .child(div().flex_none().text_color(t.muted).child(whenIn(at))),
        )
        .child(
          div()
            .text_size(WORDS)
            .line_height(`${LINE}px`)
            .text_color(t.foreground)
            .child(markdown(words, drawn, [], exactly(chooses(words), text, drawn)).selectable(true)),
        ),
    );
}

// Where you go on with it: a field that opens the one text box a page has, and the way to put the thread away.
function foot(t, entry, { onReply, onSettle }) {
  const { box, field, fieldOver, fieldLine, fieldLineOver } = lookOf(t),
    corner = nested(box, FOOT),
    { id } = entry.c,
    waits = [entry.c, ...entry.more.map((one) => one.c)].some((c) => c && !c.sent);
  return (
    h_flex()
      .px(FOOT)
      .pb(FOOT)
      .pt(FOOT - PAD / 3)
      .gap(FOOT)
      .items_center()
      .child(
        h_flex()
          .id(`thread-field-${id}`)
          .flex_1()
          .min_w(0)
          .h(ROW)
          .px(SIDE - FOOT - 1)
          .gap(BETWEEN)
          .items_center()
          .rounded(corner)
          .border_1()
          .border_color(fieldLine)
          .bg(field)
          .cursor_text()
          .hover((s) => s.border_color(fieldLineOver).bg(fieldOver))
          .font_family(UI_FONT)
          .text_size(TEXT)
          .line_height(WORDS_TALL)
          .text_color(t.muted)
          .on_click((_e, cx) => {
            cx.stop_propagation();
            onReply(cx);
            cx.notify();
          })
          .child(svg(BUBBLE).size(ICON).flex_none().text_color(t.dim)) // As its box has one, so the words start where they will there.
          .child("Reply"),
      )
      // Not while words of yours still have to go: it would be put away with them.
      .when(!waits || Boolean(entry.settled), (e) =>
        e.child(
          textButton(`settle-${id}`, entry.settled ? "Reopen" : "Settle", t, onSettle, null, false, false, corner),
        ),
      )
  );
}

// What's under the first words. `mine` draws a comment of yours and `writer` the box for one, both as wide as the card.
export function under(t, entry, { onOpen, onReply, onSettle, mine, writer, reads = false, thin = false }) {
  const { id } = entry.c,
    moves = t.motion instanceof Motion,
    writes = entry.more.some((one) => one.box);
  const all = () => [
    ...saidOn(entry).map((one, i) =>
      one.reply ? said(t, id, i, one) : mine(entry.more.find(({ c }) => c?.id === one.c.id)),
    ),
    ...(writes
      ? [
          div()
            .px(FOOT)
            .pb(FOOT)
            .pt(FOOT)
            .child(
              writer(
                entry.more.find((one) => one.box),
                FOOT,
              ),
            ),
        ]
      : []),
    ...(writes || reads ? [] : [foot(t, entry, { onReply, onSettle })]),
  ];
  const fold = (name, open, rows) => (moves ? t.motion.folded(name, open, rows) : open ? rows() : []);
  return [...fold(lastId(id), !entry.open, () => last(t, entry, onOpen, thin)), ...fold(bodyId(id), entry.open, all)];
}
