// The pull requests that wait for your review, over your own, as the sidebar lists them: what each is and how long it has
// waited. Resting on one opens the same card there, with who wrote it, its size and its CI. With none waiting the section
// appears only when GitHub has something to say about either list.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { hung, textButton } from "./shared/buttons.js";
import { LEAD_TALL, ROW, textStyle } from "./shared/look.js";
import {
  NOTICE_ICON,
  REVIEWS,
  SIGNED_OUT,
  dismissedAt,
  dismissSignOut,
  reviewCard,
  waitSays,
} from "./shared/review-card.js";
import { pullMark } from "./shared/titles.js";
import { heading, icon, pressable, rows, section } from "./home-parts.js";
import { isOut, outArrow } from "./shared/outward.js";
import { ASK_MARK, ASK_WORDS, LEAD } from "./home-style.js";

// Whether they all show, kept on this computer.
const ALL = "reviews.all";
export function reviews({ reviews: list, githubNotice, signOut, at, cards }) {
  if (githubNotice === SIGNED_OUT && signOut <= dismissedAt()) githubNotice = null;
  if (!list.length && !githubNotice) return null;
  return (t, { clicks }) => drawn(t, { list, githubNotice, signOut, at, cards, clicks });
}
function drawn(t, { list, githubNotice, signOut, at, cards, clicks }) {
  // The button takes a row's room, so it never holds back just one.
  const most = at.rows.reviews,
    over = list.length > most + 1,
    all = over && localStorage.getItem(ALL) === "true",
    shown = over && !all ? list.slice(0, most) : list;
  const row = (review) =>
    cards.card(
      review.id,
      t,
      pressable(t, review.id, h_flex(), (cx) => clicks.press(review, cx))
        .h(ROW)
        .gap(ASK_WORDS - ASK_MARK)
        .items_center()
        .child(icon(pullMark(review), t.muted))
        // The name is larger than the words after it, so they share a baseline. The waits are compared, so they end on one line.
        .child(
          h_flex()
            .flex_1()
            .min_w(0)
            .gap(12)
            .items_baseline()
            .child(
              div()
                .flex_1()
                .min_w(0)
                .truncate()
                .text_size(LEAD)
                .line_height(LEAD_TALL)
                .map(textStyle.row)
                .text_color(t.foreground)
                .child(review.name),
            )
            .child(
              div()
                .flex_none()
                .text_color(t.muted)
                .child(clicks.says(review.id) ?? waitSays(review)),
            ),
        )
        .child(isOut(review.url) ? outArrow(t) : icon("mods/tc-docs/arrow-right.svg", t.dim, 12)),
      () => reviewCard(t, review),
    );
  return section(
    REVIEWS.id,
    heading(t, REVIEWS.id, REVIEWS.name, list.length || null, null, REVIEWS.says),
    // Their marks stand in the margin, as those of your requests do, so the words start under the heading.
    rows(
      (ROW - 20) / 2,
      ...(githubNotice
        ? [
            h_flex()
              .ml(-ASK_WORDS)
              .h(ROW)
              .gap(ASK_WORDS - ASK_MARK)
              .items_center()
              .text_color(t.muted)
              .child(icon(NOTICE_ICON, t.muted))
              .child(div().min_w(0).truncate().map(textStyle.row).child(githubNotice))
              .children(dismissSignOut(t, githubNotice, signOut)),
          ]
        : []),
      ...shown.map((review) => v_flex().ml(-ASK_WORDS).child(row(review))),
    ),
  ).when(over, (e) =>
    e.child(
      h_flex().child(
        hung(
          textButton(
            "reviews-more",
            all ? "Show fewer" : `Show ${list.length - most} more`,
            t,
            () => localStorage.setItem(ALL, String(!all)),
            null,
            true,
          ),
        ).mb(-4),
      ),
    ),
  );
}
