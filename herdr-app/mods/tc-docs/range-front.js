// What the page of a recap of any days (range-told.js) has under its cards, where Today's has only what was decided: what's still wrong, and of each
// project what you decided and what's still open, in Today's own rows and headings (today-front.js, which draws the rest of the page). Each list is
// short, and its heading leads to all of it, which is the page's own text.

import { h_flex, v_flex } from "gpui-base";
import { div } from "gpui-kit";
import { textPx } from "./shared/lines.js";
import { TEXT, textStyle, typeSize } from "./shared/look.js";
import { textButton } from "./shared/buttons.js";
import { thousands } from "./shared/format.js";
import { ELSE } from "./shared/stories.js";
import { wordLink } from "./shared/session-line.js";
import { spaced } from "./shared/spaced.js";
import { beyond, heading, text } from "./today-front.js";

const ROWS = 6, // As many as Today has,
  EACH = 3; // and of each of several projects.
// The way to all of something, which the keyboard gets to too.
const wayTo = (page, on, id, words, press) =>
  beyond(id, words, on.t, press)
    .relative()
    .children(page.stop(on, id, words, press));
const openPart = (i) => `range-${i}-open`;

// How many requests are still open, after what the days came to, and a press is at the first of them. Null with none.
export function openSays(page, on) {
  const { t, front, goes } = on,
    { asked, projects } = front.range,
    i = projects.findIndex(({ open }) => open.some(({ kind }) => kind === "asked"));
  if (!asked || i < 0) return null;
  const id = "range-asked",
    tip = "Go to what’s still open",
    go = (cx) => page.toPart(openPart(i), goes, cx);
  return h_flex()
    .child(
      wordLink(t, asked === 1 ? "One request is still open" : `${thousands(asked)} requests are still open`, {
        id,
        tip,
        go,
      })
        .relative()
        .children(page.stop(on, id, tip, go, { past: 4 })),
    )
    .child(div().flex_none().child("."));
}

// Its parts, as `draw` of TodayFront has them. `page` is that, which has the rows, and `on` what it draws with.
export function rangeParts(page, on) {
  const { t, front, room, follow, doc } = on,
    { projects, many, first, wrong } = front.range,
    isMany = front.range.of > 1,
    most = isMany ? EACH : ROWS,
    left = many - (front.better?.length ?? 0);
  // The way to all of a list, at its heading's end.
  const all = (name, more, place) =>
    more > 0 ? wayTo(page, on, `range-all-${name}`, `${thousands(more)} more`, follow(`#${place}`, doc)).mr(-8) : null;
  const lists = (one, i) =>
    [
      { kind: "decided", name: "You decided" },
      { kind: "open", name: "Still open" },
    ]
      .filter(({ kind }) => one[kind].length)
      .map(({ kind, name }, n) => {
        const lines = one[kind].slice(0, most);
        const list = () => {
          const more = all(`${kind}-${i}`, one.counts[kind] - most, one.places[kind]),
            title = isMany
              ? h_flex()
                  .items_center()
                  .justify_between()
                  .child(text(t, name, typeSize.intro).map(textStyle.title))
                  .children(more ? [more.my(-6)] : [])
              : heading(name, t, more);
          return v_flex()
            .w(room)
            .gap(isMany ? 2 : 4)
            .child(title)
            .child(
              v_flex().children(
                lines.map((line, n) => page.settled(on, `range-${kind}-${i}-${n}`, !n, ...rowOf(line, on))),
              ),
            );
        };
        return {
          id: kind === "open" ? openPart(i) : `range-${i}-${kind}`,
          guess: 40 + 44 * lines.length,
          // A project's name is over the first of its lists.
          ...(isMany && n && { gap: 16 }),
          el: () => (isMany && !n ? v_flex().gap(16).child(heading(one.name, t)).child(list()) : list()),
        };
      });
  return [
    left > 0 &&
      first && {
        id: "range-more",
        guess: 32,
        gap: 24,
        el: () =>
          h_flex().child(wayTo(page, on, "range-live", `${thousands(left)} more went live`, follow(`#${first}`, doc))),
      },
    wrong && {
      id: "range-wrong",
      guess: 40 + 60 * wrong.lines.length,
      el: () =>
        v_flex()
          .w(room)
          .child(heading("Still wrong", t, all("wrong", wrong.many - wrong.lines.length, wrong.place)))
          .children(
            wrong.lines.map((one, i) =>
              page.wrong(on, `range-wrong-${i}`, {
                ...one,
                says: spaced(isMany && one.project !== ELSE && one.project, one.says),
              }),
            ),
          ),
    },
    ...projects.flatMap(lists),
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
    .child(text(t, line.note, typeSize.lead, line.note === "Needs you" ? t.needs_words : t.foreground))
    .children(line.says ? [text(t, line.says, typeSize.small, t.muted)] : []);
  return [
    line.title,
    [stands],
    line.web ? { go: follow(line.web, doc), tip: "Open the pull request" } : { go: (cx) => story(line.id, cx) },
  ];
}

// The words of all of it, for a report: as wide while it says it did that, so nothing beside it moves.
export const copyRange = (copy) => (page, on) =>
  textButton("range-copy", copy.done ? "Copied" : "Copy as text", on.t, (cx) => copy.click(cx), null, true)
    .relative()
    .children(page.stop(on, "range-copy", "Copy as text", (cx) => copy.click(cx)))
    .min_w(textPx("Copy as text", TEXT) + 20)
    .justify_end()
    .mr(-10);
