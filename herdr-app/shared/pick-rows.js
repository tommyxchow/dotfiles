// What you picked, while its work runs: a quiet row in the Inbox and on Home with the mark of its work, the question, your pick and where that
// stands, one press that opens its doc at that question, and one that changes it. picked.js says which of them still show.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { textButton } from "./buttons.js";
import { capital, shownLetter } from "./decision.js";
import { count } from "./format.js";
import { textPx } from "./lines.js";
import { ICON, TEXT, lookOf } from "./look.js";
import { foldArrow, swap } from "./motion.js";
import { WORKING, changeSays, isFinal, workSays } from "./picked.js";
import { tipOn } from "./tip.js";
import { stateMark } from "./work-states.js";

const CHECK = "mods/tc-docs/check.svg",
  DOC = "mods/tc-docs/file-text.svg";
// A press on Home that the Inbox carries out, as { row, at }: it has the choices and the box for your own words.
export const CHANGE = "tc.picks.change";
export const pickKey = ({ row }) => `pick ${row}`;
// The lines that stand for several: those being worked on, and those whose work is done or that needed none, which can still be changed.
export const MANY = "picks-on",
  SETTLED = "picks-settled";
const manySays = ({ key, count: n }) => `${count(n, "pick")} ${key === MANY ? "being worked on" : "settled"}`;

// Plain, so Home can have it from the Inbox: `from` is one of picksNow's, `who` whose work it is as it's called, or null, and `can` whether
// anybody is there to hear a change.
export function shownPick({ one, state, says, turns = false }, who, can) {
  return {
    row: one.row,
    id: one.id,
    title: one.title,
    words: one.says
      ? capital(one.says)
      : one.pick
        ? `Picked ${shownLetter(one.pick)}`
        : `\u201c${one.note.trim()}\u201d`,
    state,
    turns,
    says: workSays({ state, says }, who),
    path: one.doc ? one.doc.replaceAll("\\", "/") : null,
    question: String(one.id ?? one.key),
    // What can't be undone only takes your words.
    change: can ? (isFinal(one) ? "Comment" : "Change") : null,
    tip: changeSays({ one, state }, who) || null,
  };
}
const isOn = ({ state }) => state === "working" || state === "sent";
// The same picks, each still under the line it was in while the pointer is on the list, since one that finishes would move the others.
export function asGrouped(picks, before, isHeld) {
  const was = new Map(before.map((pick) => [pick.row, pick.on]));
  return picks.map((pick) => ({ ...pick, on: isHeld && was.has(pick.row) ? was.get(pick.row) : isOn(pick) }));
}
// The mark of several at once: their work turns while any of it does.
const marksOf = (picks) => ({
  state: ["working", "sent", "none"].find((one) => picks.some(({ state }) => state === one)) ?? "done",
  turns: picks.some(({ turns }) => turns),
});
// In the order they're shown, `open` having the key of each line that's open. One of a kind has its own row, and several are one line with those
// under it while it's open. The rows come before the lines, since one right under a closed line reads as what's in it. The line of those being
// worked on says so for all of them, so there only what the work says of itself follows a pick.
export function pickItems(picks, open) {
  const on = picks.filter((pick) => pick.on ?? isOn(pick)),
    groups = [
      { key: MANY, picks: on },
      { key: SETTLED, picks: picks.filter((pick) => !on.includes(pick)) },
    ],
    lines = groups.filter(({ picks }) => picks.length > 1);
  const itemOf = (pick) => ({ key: pickKey(pick), pick });
  return [
    ...groups.filter((one) => !lines.includes(one)).flatMap(({ picks }) => picks.map(itemOf)),
    ...lines.flatMap(({ key, picks }) => [
      { key, many: { key, count: picks.length, ...marksOf(picks) } },
      ...(open.has(key) ? picks : []).map((pick) =>
        itemOf(key === MANY && pick.says === WORKING ? { ...pick, says: "" } : pick),
      ),
    ]),
  ];
}
// A press on one of the lines.
export const opensLine = (open, key) => (open.delete(key) ? false : Boolean(open.add(key)));

// How its work stands, as an agent's row says it: the ring, an empty circle for one nobody has begun, and a check, which the ring turns into,
// once nothing is left to do. The ring holds still here, since both lists are in a view of their own, where one that turns has all around it laid
// out at each step (docs/mods.md, "What a drawing costs"). One of those in `over` has its ring drawn over the list, where it can turn.
function workMark(t, id, { state }, isOver) {
  const isDone = state === "done" || state === "none",
    before = state === "working" && isOver ? [] : [stateMark(t, state === "sent" ? "next" : "working", true)];
  return swap(
    t,
    `${id}-mark`,
    isDone,
    h_flex().size(ICON).flex_none().justify_center().children(before),
    svg(CHECK)
      .size(ICON)
      .flex_none()
      .text_color(state === "done" ? t.finished : lookOf(t).faint),
  );
}

// `at` is how the list around it is laid out: `lead` how wide the place of its mark is, `gap` what's after that, `room` what its words
// have, `size` and `high` their lines, `px` what's beside it, and `over` the keys of those whose ring the list draws. `presses` are { doc(cx), change(cx) }.
export function pickRow(t, pick, { lead, gap = 6, room, size = TEXT, high, px = 8, end = 20, over = [] }, presses) {
  const name = `pick-${pick.row}`,
    endPx = pick.change ? textPx(pick.change, TEXT) + 22 : 0,
    saysPx = pick.says ? textPx(`\u00a0· ${pick.says}`, size) : 0,
    left = room - (endPx ? endPx + 8 : 0),
    // Your pick has at least half, and what the work says gets the rest.
    most = Math.max(left - textPx(pick.words, size), left / 2);
  const line = (words) => div().min_w(0).truncate().line_height(`${high}px`).text_size(size).child(words);
  return h_flex()
    .id(name)
    .px(px)
    .py(6)
    .gap(gap)
    .flex_none()
    .items_start()
    .text_color(t.muted)
    .child(
      h_flex()
        .w(lead)
        .h(high)
        .flex_none()
        .items_center()
        .child(workMark(t, name, pick, over.includes(pickKey(pick)))),
    )
    .child(
      v_flex()
        .flex_1()
        .min_w(0)
        .child(
          h_flex()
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
                h_flex()
                  .id(`${name}-doc`)
                  .h(high + 4)
                  .my(-2)
                  .px(4)
                  .mx(-4)
                  .flex_none()
                  .items_center()
                  .rounded(4)
                  .cursor_pointer()
                  .hover((s) => s.text_color(t.foreground).bg(t.hover))
                  .map(tipOn(t, `${name}-doc`, "Open its doc at this question"))
                  .on_click((_e, cx) => presses.doc(cx))
                  .child(svg(DOC).size(ICON)),
              ),
            ),
        )
        .child(
          h_flex()
            .h(high)
            .mt(2)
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
            )
            .child(div().flex_1())
            .when(Boolean(pick.change), (el) =>
              el.child(
                textButton(`${name}-change`, pick.change, t, (cx) => presses.change(cx), null, true)
                  .h(end)
                  .flex_none()
                  .mr(-10) // It has no fill, so its words end where the row's do.
                  .my((high - end) / 2)
                  .map(tipOn(t, `${name}-change`, pick.tip)),
              ),
            ),
        ),
    );
}

export const manyRow = (t, many, open, { lead, gap = 6, size = TEXT, high, px = 8, over = [] }, press) =>
  h_flex()
    .id(many.key)
    .h(high + 12)
    .px(px)
    .gap(gap)
    .flex_none()
    .items_center()
    .rounded(lookOf(t).corner)
    .cursor_pointer()
    .text_size(size)
    .text_color(t.muted)
    .hover((s) => s.bg(t.hover))
    .on_click((_e, cx) => press(cx))
    .child(
      h_flex()
        .w(lead)
        .flex_none()
        .children(open ? [] : [workMark(t, many.key, many, over.includes(many.key))]), // Open, each row under it has its own.
    )
    .child(manySays(many))
    .child(foldArrow(t, `${many.key}-arrow`, open));
