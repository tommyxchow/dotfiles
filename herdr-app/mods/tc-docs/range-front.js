// What the page of a recap of any days (range-told.js) has under its cards, where Today's has only what was decided: of each project what you decided
// and what's still open, in Today's own rows and headings (today-front.js, which draws the rest of the page). Each list is short, and its heading leads
// to all of it, which is the page's own text.

import { h_flex, v_flex } from "gpui-base";
import { textPx } from "./shared/lines.js";
import { TEXT, textStyle, typeSize } from "./shared/look.js";
import { textButton } from "./shared/buttons.js";
import { thousands } from "./shared/format.js";
import { beyond, heading, text } from "./today-front.js";

const ROWS = 6, // As many as Today has,
  EACH = 3; // and of each of several projects.

// Its parts, as `draw` of TodayFront has them. `page` is that, which has the rows, and `on` what it draws with.
export function rangeParts(page, on) {
  const { t, front, room, follow, doc } = on,
    { projects, many, first } = front.range,
    isMany = front.range.of > 1,
    most = isMany ? EACH : ROWS,
    left = many - (front.better?.length ?? 0);
  const rows = (one, i, kind) =>
    v_flex().children(
      one[kind].slice(0, most).map((line, n) => page.settled(on, `range-${kind}-${i}-${n}`, !n, ...rowOf(line, on))),
    );
  const lists = (one, i) =>
    [
      { kind: "decided", name: "You decided" },
      { kind: "open", name: "Still open" },
    ]
      .filter(({ kind }) => one[kind].length)
      .map(({ kind, name }) => {
        const more = one.counts[kind] - most;
        return {
          kind,
          name,
          rows: () => rows(one, i, kind),
          // The way to all of it, at its own heading's end.
          all: () =>
            more > 0
              ? beyond(`range-all-${kind}-${i}`, `${thousands(more)} more`, t, follow(`#${one.places[kind]}`, doc)).mr(
                  -10,
                )
              : null,
        };
      });
  const guess = (one) => 60 + 44 * Math.min(most, one.decided.length) + 44 * Math.min(most, one.open.length);
  const more = left > 0 &&
    first && {
      id: "range-more",
      guess: 32,
      gap: 24,
      el: () => h_flex().child(beyond("range-live", `${thousands(left)} more went live`, t, follow(`#${first}`, doc))),
    };
  if (!isMany)
    return [
      more,
      ...projects.flatMap((one, i) =>
        lists(one, i).map(({ kind, name, rows, all }) => ({
          id: `range-${kind}`,
          guess: guess(one) / 2,
          el: () =>
            v_flex()
              .w(room)
              .gap(4)
              .child(heading(name, t, all()))
              .child(rows()),
        })),
      ),
    ];
  return [
    more,
    ...projects.map((one, i) => ({
      id: `range-${i}`,
      guess: guess(one) + 40,
      el: () =>
        v_flex()
          .w(room)
          .gap(16)
          .child(heading(one.name, t))
          .children(
            lists(one, i).map(({ name, rows, all }) =>
              v_flex()
                .gap(2)
                .child(
                  h_flex()
                    .items_center()
                    .justify_between()
                    .child(text(t, name, typeSize.intro).map(textStyle.title))
                    .children([all()?.my(-6)].filter(Boolean)),
                )
                .child(rows()),
            ),
          ),
    })),
  ];
}
// A line of either list as what `settled` takes: what it's about, what came of it or where it stands, and where it's told whole.
function rowOf(line, on) {
  const { t, whole, story, follow, doc } = on,
    one = (words, color) => [text(t, words, typeSize.lead, color).flex_1().min_w(0)];
  if (line.kind === "decided")
    return [
      line.asked ?? line.title,
      one(line.asked ? line.title : "Done"),
      whole({ entry: line.id, asks: line.asked ?? line.title }),
    ];
  const stands = v_flex()
    .flex_1()
    .min_w(0)
    .child(
      text(
        t,
        line.note,
        typeSize.lead,
        line.kind === "wrong" ? t.wrong : line.note === "Needs you" ? t.needs_words : t.foreground,
      ),
    )
    .children(line.says ? [text(t, line.says, typeSize.small, t.muted)] : []);
  return [
    line.title,
    [stands],
    line.web ? { go: follow(line.web, doc), tip: "Open the pull request" } : { go: (cx) => story(line.id, cx) },
  ];
}

// The words of all of it, for a report: as wide while it says it did that, so nothing beside it moves.
export const copyRange = (t, copy) =>
  textButton("range-copy", copy.done ? "Copied" : "Copy as text", t, (cx) => copy.click(cx), null, true)
    .min_w(textPx("Copy as text", TEXT) + 20)
    .justify_center()
    .mr(-10);
