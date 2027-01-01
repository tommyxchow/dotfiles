// What was answered to a comment, under its words (comments.js says where, and shared/doc-threads.js keeps it).

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { whenIn } from "./docs.js";
import { BETWEEN, LINE, PAD, SIDE, WORDS, WORDS_AT } from "./shared/comments.js";
import { appIcon } from "./shared/app-icon.js";
import { hung, textButton } from "./shared/buttons.js";
import { drawnBy, signedBy } from "./shared/doc-threads.js";
import { wide } from "./shared/lines.js";
import { distance, ICON, TEXT, textStyle } from "./shared/look.js";
import { uiFont } from "./shared/interface-font.js";
import { markdown } from "./shared/page.js";
import { NEW, unreadDot } from "./shared/news-dot.js";
import { chooses } from "./shared/pretty.js";
import { exactly, neat } from "./shared/quotes.js";

export const replyId = (id, i) => `${id}-${i}`;

// `all` is whether all of a long one shows, and `turns` changes that. The card at a pin has its own room around it and scrolls (`inCard`).
export function reply(
  t,
  { id, i, by, at, text, isNew, isAnswered },
  width,
  lines,
  { all = true, turns = null, inCard = false },
) {
  const name = `${inCard ? "card-" : ""}${replyId(id, i)}`,
    drawn = neat(text),
    room = width - WORDS_AT - SIDE,
    tall = text.split("\n").reduce((sum, line) => sum + Math.max(1, Math.ceil(wide(line, WORDS) / room)), 0),
    long = tall > lines + 2;
  return h_flex()
    .id(`reply-${name}`)
    .when(!inCard, (e) => e.px(SIDE).py(PAD))
    .gap(BETWEEN)
    .items_start()
    .font_family(uiFont())
    .child(
      h_flex()
        .h(LINE)
        .flex_none()
        .items_center()
        .child(appIcon(drawnBy(by), ICON, t) ?? svg("mods/tc-docs/bot.svg").size(ICON).text_color(t.muted)),
    )
    .child(
      v_flex()
        .flex_1()
        .min_w(0)
        .child(
          h_flex()
            .h(LINE)
            .gap(distance.next)
            .items_center()
            .text_size(TEXT)
            .child(div().min_w(0).truncate().map(textStyle.name).text_color(t.foreground).child(signedBy(by)))
            .child(
              h_flex()
                .flex_none()
                .relative()
                .items_center()
                .h(LINE)
                .text_color(t.muted)
                .pr(NEW + 6)
                .child(whenIn(at))
                .when(isNew && !isAnswered, (e) =>
                  e.child(
                    unreadDot(t)
                      .id(`new-reply-${name}`)
                      .absolute()
                      .right(0)
                      .top((LINE - NEW) / 2),
                  ),
                ),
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
    .mt(-4) // 28 tall in a line of 20.
    .child(hung(textButton(`answer-back-${replyId(id, i)}`, "Reply", t, onReply, null, true)));
