// What was answered to a comment, under its words (comments.js says where, and shared/doc-threads.js keeps it).

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { whenIn } from "./docs.js";
import { BETWEEN, LINE, PAD, SIDE, WORDS, WORDS_AT } from "./shared/comments.js";
import { appIcon } from "./shared/app-icon.js";
import { hung, textButton } from "./shared/buttons.js";
import { signedBy } from "./shared/doc-threads.js";
import { wide } from "./shared/lines.js";
import { ICON, TEXT, UI_FONT } from "./shared/look.js";
import { markdown } from "./shared/page.js";
import { chooses } from "./shared/pretty.js";
import { exactly, neat } from "./shared/quotes.js";
import { dressedAs } from "./shared/who.js";

const DOT = 8; // The one an unread doc has.
export const replyId = (id, i) => `${id}-${i}`;

// `all` is whether all of a long one shows, and `turns` changes that.
export function reply(t, { id, i, by, at, text, isNew, isAnswered }, width, lines, { all, turns }) {
  const name = replyId(id, i),
    drawn = neat(text),
    room = width - WORDS_AT - SIDE,
    tall = text.split("\n").reduce((sum, line) => sum + Math.max(1, Math.ceil(wide(line, WORDS) / room)), 0),
    long = tall > lines + 2;
  return h_flex()
    .id(`reply-${name}`)
    .px(SIDE)
    .py(PAD)
    .gap(BETWEEN)
    .items_start()
    .font_family(UI_FONT)
    .child(
      h_flex()
        .h(LINE)
        .flex_none()
        .items_center()
        .child(
          appIcon(dressedAs(by.app, by.address), ICON, t) ?? svg("mods/tc-docs/bot.svg").size(ICON).text_color(t.muted),
        ),
    )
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
            .child(div().min_w(0).truncate().font_medium().text_color(t.foreground).child(signedBy(by)))
            .child(div().flex_none().text_color(t.muted).child(whenIn(at)))
            .when(isNew && !isAnswered, (e) =>
              e.child(div().id(`new-reply-${name}`).size(DOT).flex_none().rounded_full().bg(t.unread)),
            ),
        )
        .child(
          div()
            .text_size(WORDS)
            .line_height(`${LINE}px`)
            .text_color(t.foreground)
            .when(long && !all, (e) => e.max_h(lines * LINE).overflow_hidden())
            .child(
              markdown(
                `reply-words-${name}`,
                drawn,
                [],
                exactly(chooses(`reply-words-${name}`), text, drawn),
              ).selectable(true),
            ),
        )
        .when(long, (e) =>
          e.child(
            h_flex().child(hung(textButton(`whole-${name}`, all ? "Show less" : "Show more", t, turns, null, true))),
          ),
        ),
    );
}

// Under the last of them, where the box for it opens.
export const goOn = (t, { id, i }, onReply) =>
  h_flex()
    .pl(WORDS_AT)
    .pb(PAD - 4)
    .mt(-4)
    .child(hung(textButton(`answer-back-${replyId(id, i)}`, "Reply", t, onReply, null, true)));
