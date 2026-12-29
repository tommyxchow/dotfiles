// What went wrong and still is. Activity has the whole day, with each thing's story.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { kindIcon } from "./shared/activity-view.js";
import { openActivity } from "./shared/docs-open.js";
import { day, daysAgo } from "./shared/format.js";
import { drawnPx, linesOf, wide } from "./shared/lines.js";
import { TEXT } from "./shared/look.js";
import { failureIn, isDismissed, whoHas } from "./shared/failures.js";
import { fixPx, FIX_TALL, failureLine, failureMenu, rowButton } from "./shared/failure-view.js";
import { tipOn } from "./shared/tip.js";
import { LINE_PAD, WORDS, heading, line, placeIn, placePx, pressable, rows, section, spreadOut } from "./home-parts.js";
import { ASK_MARK as MARK, ASK_WORDS as WORDS_AT } from "./home-style.js";

const isPush = ({ id }) => id.startsWith("failed-");

// One that passed again is over, and Activity says so, so this is only there when something is left to look at: a push CI
// failed until one passes, and anything else, which nothing says the end of, for its day.
// One the page lists as a failed push already isn't said twice.
export function wrong(view) {
  const now = Date.now(),
    listed = new Set(view.loose.flatMap(({ failure }) => failure?.runs ?? [])),
    open = view.rest.keepAll(
      `wrong ${view.scope}`,
      view.log.entries.filter(
        (entry) =>
          entry.kind === "wrong" &&
          !entry.fixed &&
          (isPush(entry)
            ? !entry.links?.some((link) => listed.has(link)) &&
              !failureIn(entry)?.runs.some((run) => isDismissed(run, now))
            : daysAgo(entry.at, now) <= 0),
      ),
      (entry) => entry.id,
    ); // One that's over waits for the pointer to go.
  if (!open.length) return null;
  const shown = open.slice(0, 3),
    room = view.at.main,
    sizes = [];
  const words = shown.map((entry) => {
    const at = day(entry.at),
      failure = failureIn(entry, view.crew.all.find(({ name }) => name === entry.by)?.address),
      has = failure && whoHas(failure),
      free = room - wide(at, TEXT) - 10 - placePx(entry),
      { first: lines, cut } = linesOf(entry.title, "", TEXT, free, 2);
    sizes.push({
      mark: true,
      inset: -WORDS_AT,
      gap: WORDS_AT - MARK,
      lines: lines.map((words) => drawnPx(words, TEXT)),
      end: drawnPx(at, TEXT) + placePx(entry),
      up: LINE_PAD,
      under: has && {
        wide: drawnPx(`${has.says} · ${failure.title}`, TEXT),
        button: has.can ? [fixPx(), FIX_TALL] : null,
      },
    });
    return { entry, at, failure, lines, cut };
  });
  view.lists?.("wrong", () => sizes);
  return (t) =>
    section(
      "wrong",
      heading(t, "wrong", "Went wrong", open.length, { says: "See all", go: () => openActivity("wrong") }),
      rows(
        LINE_PAD,
        // Their marks stand in the margin, as those of your requests do, so the words start under the heading.
        ...words.map(({ entry, at, failure, lines, cut }) => {
          const id = `wrong-${entry.id}`;
          const row = pressable(
            t,
            id,
            h_flex()
              .py(LINE_PAD)
              .gap(WORDS_AT - MARK)
              .items_start(),
            () => openActivity(`wrong/${entry.id}`),
          )
            .map(tipOn(t, id, cut ? entry.title : null))
            .child(
              h_flex()
                .h(WORDS)
                .flex_none()
                .items_center()
                .child(
                  kindIcon(t, "wrong").when(Boolean(failure && whoHas(failure).on), (el) => el.text_color(t.muted)),
                ),
            )
            .child(spreadOut(lines).flex_1().text_color(t.foreground))
            .children(placeIn(t, entry).map((el) => el.line_height(`${WORDS}px`)))
            .child(div().flex_none().line_height(`${WORDS}px`).text_color(t.dim).child(at));
          return v_flex()
            .ml(-WORDS_AT)
            .child(failure ? withFix(t, id, row, failure) : row);
        }),
      ),
    );
}
// Under it who has it and what was pushed, in line with its words, and Fix it.
const withFix = (t, id, row, failure) =>
  v_flex()
    .map(failureMenu(t, failure))
    .child(row)
    .child(
      h_flex()
        .pl(WORDS_AT)
        .gap(8)
        .items_center()
        .child(
          h_flex()
            .flex_1()
            .min_w(0)
            .text_color(t.muted)
            .children(failureLine(t, failure, undefined, failure.title)),
        )
        .children([rowButton(t, id, failure)].filter(Boolean)),
    );
