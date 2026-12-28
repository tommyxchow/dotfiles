// What you picked, while its work runs: a quiet row in the Inbox and on Home with the mark of its work, the question, your pick and where that
// stands. A press on it opens its choices again, and its paper opens its doc at that question. picked.js says which of them still show.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { isTwice, shortButton } from "./buttons.js";
import { capital, shownLetter } from "./decision.js";
import { thousands } from "./format.js";
import { textPx } from "./lines.js";
import { ICON, TEXT, lookOf, textStyle } from "./look.js";
import { foldArrow, lights, swap } from "./motion.js";
import { WORKING, changeSays, isFinal, workSays } from "./picked.js";
import { tipOn } from "./tip.js";
import { PICKED, SAID, yours, yoursPx } from "./two-parts.js";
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
const manySays = (many) =>
  `${many.count === 1 ? "pick" : "picks"} ${isOver(many) ? "settled" : many.key === MANY ? "being worked on" : "waiting their turn"}`;

// Plain, so Home can have it from the Inbox: `from` is one of picksNow's, `who` whose work it is as it's called, or null, and `can` whether
// anybody is there to hear a change.
export function shownPick({ one, state, says, turns = false, began, isSent }, who, can) {
  return {
    row: one.row,
    id: one.id,
    title: one.title,
    did: one.says || one.pick ? PICKED : SAID,
    words: one.says ? capital(one.says) : one.pick ? shownLetter(one.pick) : `\u201c${one.note.trim()}\u201d`,
    state,
    turns,
    says: workSays({ state, says, turns, began, isSent }, who),
    path: one.doc ? one.doc.replaceAll("\\", "/") : null,
    question: String(one.id ?? one.key),
    // What can't be undone only takes your words.
    change: can ? (isFinal(one) ? "Add a comment" : "Change your pick") : null,
    tip: changeSays({ one, state, began }, who) || null,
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

// `at` is how the list around it is laid out: `lead` how wide the place of its mark is, `gap` what's after that, `room` what its words
// have, `size` and `high` their lines, `px` what's beside it, and `over` the keys of those whose ring the list draws. `presses` are { doc(cx), change(cx) }.
export function pickRow(
  t,
  pick,
  { lead, inset = 0, gap = 6, room, size = TEXT, high, px = 8, pad = 6, beside = false, over = [] },
  presses,
) {
  const name = `pick-${pick.row}`,
    saysPx = pick.says ? textPx(`\u00a0· ${pick.says}`, size) : 0,
    // Your pick has at least half, and what the work says gets the rest.
    left = (beside ? room / 2 : room) - (pick.did ? yoursPx(pick.did, size) : 0), // An Inbox from before an update says no more than your words.
    most = Math.max(left - textPx(pick.words, size), left / 2);
  const line = (words) => div().min_w(0).truncate().line_height(`${high}px`).text_size(size).child(words);
  return h_flex()
    .id(name)
    .px(px)
    .py(pad)
    .when(beside, (el) => el.h(high + 2 * pad))
    .gap(gap)
    .flex_none()
    .items_start()
    .rounded(lookOf(t).corner)
    .text_color(t.muted)
    .when(Boolean(pick.change), (el) =>
      el
        .cursor_pointer()
        .map(lights(t, name))
        .map(tipOn(t, name, { title: pick.change, under: pick.tip }))
        // The second click of a double one would close what the first one opened.
        .on_click((e, cx) => {
          if (!isTwice(e)) presses.change(cx);
        }),
    )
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
      (beside ? h_flex().items_center().gap(12) : v_flex())
        .flex_1()
        .min_w(0)
        .child(
          h_flex()
            .when(beside, (el) => el.flex_1().min_w(0))
            .gap(8)
            .items_center()
            .child(
              line(pick.title)
                .id(`${name}-title`)
                .flex_1()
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
          h_flex()
            .h(high)
            .map((el) => (beside ? el.max_w(room / 2).min_w(0) : el.mt(2)))
            .children(pick.did ? [yours(t, pick.did).text_size(size).line_height(`${high}px`)] : [])
            .child(
              line(pick.words)
                .id(`${name}-words`)
                .text_color(t.foreground)
                .map(tipOn(t, `${name}-words`, pick.words, { cut: size })),
            )
            .when(saysPx > 0, (el) =>
              el.child(
                line(`\u00a0· ${pick.says}`)
                  .id(`${name}-says`)
                  .flex_none()
                  .max_w(Math.min(saysPx + 2, most))
                  .map(tipOn(t, `${name}-says`, pick.says, { cut: size })),
              ),
            ),
        ),
    );
}

// Its arrow is on the left, as on every line that folds, and how it stands at its end, open too, so nothing but the arrow moves.
export function manyRow(
  t,
  many,
  open,
  { lead, gap = 6, size = TEXT, high, px = 8, pad = 6, over = [], heading = false },
  press,
) {
  // Only in the sidebar is this a section heading. Its leading number stays regular.
  const number = `${thousands(many.count)} `,
    words = manySays(many);
  return h_flex()
    .id(many.key)
    .h(high + 2 * pad)
    .px(px)
    .gap(gap)
    .flex_none()
    .items_center()
    .rounded(lookOf(t).corner)
    .cursor_pointer()
    .text_size(size)
    .text_color(t.muted)
    .map(lights(t, many.key))
    .on_click((_e, cx) => press(cx))
    .child(
      h_flex()
        .w(lead)
        .flex_none()
        .child(foldArrow(t, `${many.key}-arrow`, open)),
    )
    .child(
      heading
        ? h_flex()
            .flex_1()
            .min_w(0)
            .child(div().flex_none().child(number))
            .child(div().min_w(0).truncate().map(textStyle.section).child(words))
        : div()
            .flex_1()
            .min_w(0)
            .truncate()
            .child(number + words),
    )
    .child(workMark(t, many.key, many, over.includes(many.key)));
}
