// What you picked, while its work runs: a quiet row in the Inbox and on Home with the mark of its work, the question, your pick and where that
// stands. A press on it opens its choices again, and its paper opens its doc at that question. picked.js says which of them still show.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { isTwice, shortButton } from "./buttons.js";
import { capital, shownLetter } from "./decision.js";
import { figures } from "./figures.js";
import { count } from "./format.js";
import { textPx } from "./lines.js";
import { inkFirst } from "./ink.js";
import { ICON, TEXT, lookOf, textStyle } from "./look.js";
import { foldArrow, lights, swap } from "./motion.js";
import { WORKING, changeSays, isFinal, workSays } from "./picked.js";
import { tipOn } from "./tip.js";
import { stateMark } from "./work-states.js";

const CHECK = "mods/tc-docs/check.svg",
  DOC = "mods/tc-docs/file-text.svg";
// A press on Home that the Inbox carries out, as { row, at }: it has the choices and the box for your own words.
export const CHANGE = "tc.picks.change";
export const pickKey = ({ row }) => `pick ${row}`;
// The lines that stand for several: those whose session is at work now, those that wait for one, and those whose work is done or that needed
// none, which can still be changed. "8 picks being worked on" with nobody on five of them misled (Tommy, 12/25).
export const MANY = "picks-on",
  WAITING = "picks-waiting",
  SETTLED = "picks-settled";
const isOver = ({ state }) => state === "done" || state === "none";
// Those that finish while the pointer is on the list stay under the line they were in.
const standsAt = (many) => (isOver(many) ? "settled" : many.key === MANY ? "being worked on" : "waiting their turn");
const manySays = (many) => `${count(many.count, "pick")} ${standsAt(many)}`;

// Plain, so Home can have it from the Inbox: `from` is one of picksNow's, `who` whose work it is as it's called, or null, and `can` whether
// anybody is there to hear a change.
export function shownPick({ one, state, says, turns = false, began, isSent }, who, can) {
  return {
    row: one.row,
    id: one.id,
    title: one.title,
    did: one.says || one.pick ? "picked" : "said",
    words: one.says ? capital(one.says) : one.pick ? shownLetter(one.pick) : `\u201c${one.note.trim()}\u201d`,
    state,
    turns,
    says: workSays({ state, says, turns, began, isSent }, who),
    came: (isOver({ state }) && says) || null, // What the work says of itself. "Nav has finished" is what the check says already.
    path: one.doc ? one.doc.replaceAll("\\", "/") : null,
    question: String(one.id ?? one.key),
    // What can't be undone only takes your words.
    change: can ? (isFinal(one) ? "Add a comment" : "Change your pick") : null,
    tip: changeSays({ one, state, says, began }, who) || null,
  };
}
// The line it's in.
const lineOf = (pick) => (isOver(pick) ? SETTLED : pick.turns ? MANY : WAITING);
// The same picks, each still under the line it was in while the pointer is on the list, since one that finishes would move the others.
export function asGrouped(picks, before, isHeld) {
  const was = new Map(before.map((pick) => [pick.row, pick.on]));
  return picks.map((pick) => ({ ...pick, on: isHeld && was.has(pick.row) ? was.get(pick.row) : lineOf(pick) }));
}
// The mark of several at once: their work turns while any of it does, which none that waits has.
const marksOf = (picks) => ({
  state: ["working", "sent", "none"].find((one) => picks.some(({ state }) => state === one)) ?? "done",
  turns: picks.some(({ turns }) => turns),
});
// In the order they're shown, `open` having the key of each line that's open. One of a kind has its own row, and several are one line with those
// under it while it's open. The rows come before the lines, since one right under a closed line reads as what's in it. The line of those being
// worked on says so for all of them, so there only what the work says of itself follows a pick. `under` is the line one is under.
export function pickItems(picks, open) {
  const groups = [MANY, WAITING, SETTLED].map((key) => ({
      key,
      picks: picks.filter((pick) => (pick.on ?? lineOf(pick)) === key),
    })),
    lines = groups.filter(({ picks }) => picks.length > 1);
  const itemOf = (pick) => ({ key: pickKey(pick), pick });
  return [
    ...groups.filter((one) => !lines.includes(one)).flatMap(({ picks }) => picks.map(itemOf)),
    ...lines.flatMap(({ key, picks }) => {
      const marks = marksOf(picks);
      return [
        { key, many: { key, count: picks.length, ...marks } },
        ...(open.has(key) ? picks : []).map((pick) => ({
          ...itemOf(key === MANY && pick.says === WORKING ? { ...pick, says: "" } : pick),
          under: key,
        })),
      ];
    }),
  ];
}
// A press on one of the lines.
export const opensLine = (open, key) => (open.delete(key) ? false : Boolean(open.add(key)));

// How its work stands, as an agent's row says it: the ring, an empty circle for one nobody is on, and a check, which the ring turns into,
// once nothing is left to do. The ring holds still here for as long as it isn't drawn over the list, since both lists are in a view of their own, where one that turns has all around it laid
// out at each step (docs/mods.md, "What a drawing costs"). One of those in `over` has its ring drawn over the list, where it can turn.
function workMark(t, id, pick, isDrawn) {
  const { state, turns } = pick,
    before = turns && isDrawn ? [] : [stateMark(t, turns ? "working" : "next", true)];
  return swap(
    t,
    `${id}-mark`,
    isOver(pick),
    h_flex().size(ICON).flex_none().justify_center().children(before),
    svg(CHECK)
      .size(ICON)
      .flex_none()
      .text_color(state === "done" ? t.finished : lookOf(t).faint),
  );
}

// Where there's room for both on one line, your pick has a column of its own, so all of them start at one place down the list.
const BESIDE_GAP = 24,
  BESIDE_LEAST = 60,
  saysOf = (pick) => pick.came || pick.words;
// As wide as the longest of `picks` needs and two fifths of the `room` at most, so short ones leave the questions their room and no white at the end.
export const besideOf = (picks, room, size = TEXT) =>
  Math.min(
    Math.round(room * 0.4),
    Math.max(BESIDE_LEAST, ...picks.map((pick) => Math.ceil(textPx(saysOf(pick) ?? "", size) * 1.05))),
  );
// What you read on resting there: how the work stands and what a press does. A question or a pick that's cut says the rest of itself.
function restSays(pick) {
  const [title, ...under] = [
    pick.came ? pick.did && `You ${pick.did} ${pick.words}` : pick.says,
    pick.tip,
    pick.change && `Press to ${pick.change[0].toLowerCase()}${pick.change.slice(1)}`,
  ].filter(Boolean);
  return title && { title, under };
}

// The question, and one quiet line under it: your pick, or once it's over what came of it. The mark says that it's being worked on, and the rest
// is on resting there: "You picked", the pick, a dot and the news on one line in three colors were "a lot going on" (Tommy, 12/27).
// `at` is how the list around it is laid out: `lead` how wide the place of its mark is, `gap` what's after that, `room` what its words
// have, `size` and `high` their lines, `px` what's beside it, `beside` how wide the column of the picks is where they have one (besideOf), and `over` the keys of those whose ring the list draws. `presses` are { doc(cx), change(cx) }.
export function pickRow(
  t,
  pick,
  { lead, inset = 0, gap = 6, room, size = TEXT, high, px = 8, pad = 6, beside = 0, over = [] },
  presses,
) {
  const name = `pick-${pick.row}`;
  const line = (words) => div().min_w(0).truncate().line_height(`${high}px`).text_size(size).child(words);
  return h_flex()
    .id(name)
    .px(px)
    .py(pad)
    .when(beside > 0, (el) => el.h(high + 2 * pad))
    .gap(gap)
    .flex_none()
    .items_start()
    .rounded(lookOf(t).corner)
    .text_color(t.muted)
    .when(Boolean(pick.change), (el) =>
      el
        .cursor_pointer()
        .map(lights(t, name))
        // The second click of a double one would close what the first one opened.
        .on_click((e, cx) => {
          if (!isTwice(e)) presses.change(cx);
        }),
    )
    .map(tipOn(t, name, restSays(pick)))
    .child(
      h_flex()
        .w(lead)
        .pl(inset)
        .h(high)
        .flex_none()
        .items_center()
        .child(workMark(t, name, pick, over.includes(pickKey(pick)))),
    )
    .child(
      (beside ? h_flex().items_center().gap(BESIDE_GAP) : v_flex())
        .flex_1()
        .min_w(0)
        .child(
          h_flex()
            .when(beside > 0, (el) => el.flex_1().min_w(0))
            .gap(8)
            .items_center()
            .child(
              line(pick.title)
                .id(`${name}-title`)
                .flex_1()
                .map(beside ? textStyle.row : textStyle.name)
                .text_color(t.foreground)
                .map(tipOn(t, `${name}-title`, pick.title, { cut: size })),
            )
            .when(Boolean(pick.path), (el) =>
              el.child(
                shortButton(t, `${name}-doc`, high + 4, { pad: 4 })
                  .my(-2)
                  .mx(-4)
                  .map(tipOn(t, `${name}-doc`, "Open its doc at this question"))
                  .on_click((_e, cx) => {
                    cx.stop_propagation?.();
                    presses.doc(cx);
                  })
                  .child(svg(DOC).size(ICON)),
              ),
            ),
        )
        .child(
          line(saysOf(pick))
            .id(`${name}-words`)
            .map(tipOn(t, `${name}-words`, saysOf(pick), { cut: size }))
            .map((el) => (beside ? el.w(beside).flex_none() : el.mt(4))),
        ),
    );
}

// Its arrow is on the left, as on every line that folds. Its words say how those under it stand, so it has no mark of its own: with one, two picks
// being worked on had three rings (Tommy, 12/27). As a `heading` it's
// like those around it in the Inbox, its name in their gray with the number after it.
export const manyRow = (t, many, open, { lead, gap = 6, size = TEXT, high, px = 8, pad = 6, heading = false }, press) =>
  h_flex()
    .id(many.key)
    .h(high + 2 * pad)
    .px(px)
    .gap(gap)
    .flex_none()
    .items_center()
    .rounded(lookOf(t).corner)
    .cursor_pointer()
    .text_size(size)
    .text_color(heading ? lookOf(t).faint : t.muted)
    .map(lights(t, many.key))
    .on_click((_e, cx) => press(cx))
    .child(
      h_flex()
        .w(lead)
        .flex_none()
        .when(heading, inkFirst("chevron-down.svg"))
        .child(foldArrow(t, `${many.key}-arrow`, open)),
    )
    .children(
      heading
        ? [
            div()
              .min_w(0)
              .truncate()
              .map(textStyle.section)
              .child(`Picks ${standsAt(many)}`),
            div().flex_1().child(figures(many.count, size)),
          ]
        : [div().flex_1().min_w(0).truncate().child(manySays(many))],
    );
