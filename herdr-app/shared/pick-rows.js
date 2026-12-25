// What you picked, while its work runs: a quiet row in the Inbox and on Home with its check, the question, your pick and where the work
// stands, one press that opens its doc at that question, and one that changes it. picked.js says which of them still show.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { textButton } from "./buttons.js";
import { capital, shownLetter } from "./decision.js";
import { count } from "./format.js";
import { textPx } from "./lines.js";
import { ICON, TEXT, lookOf } from "./look.js";
import { foldArrow } from "./motion.js";
import { WORKING, changeSays, isFinal, workSays } from "./picked.js";
import { tipOn } from "./tip.js";

const CHECK = "mods/tc-docs/check.svg",
  DOC = "mods/tc-docs/file-text.svg";
// A press on Home that the Inbox carries out, as { row, at }: it has the choices and the box for your own words.
export const CHANGE = "tc.picks.change";
export const pickKey = ({ row }) => `pick ${row}`;
// The line that stands for those being worked on, where there's more than one.
export const MANY = "picks-on";
export const manySays = (n) => `${count(n, "pick")} being worked on`;

// Plain, so Home can have it from the Inbox: `from` is one of picksNow's, `who` whose work it is as it's called, or null, and `can` whether
// anybody is there to hear a change.
export function shownPick({ one, state, says }, who, can) {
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
// In the order they're shown: one line for several being worked on, those under it while it's open, then the rest. That line says for all of
// them that they're being worked on, so there only what the work says of itself follows a pick.
export function pickItems(picks, open) {
  const on = picks.filter((pick) => pick.on ?? isOn(pick)),
    folds = on.length > 1;
  return [
    ...(folds ? [{ key: MANY, many: on.length }] : []),
    ...(folds && !open ? [] : on).map((pick) => ({
      key: pickKey(pick),
      pick: folds && pick.says === WORKING ? { ...pick, says: "" } : pick,
    })),
    ...picks.filter((pick) => !on.includes(pick)).map((pick) => ({ key: pickKey(pick), pick })),
  ];
}

// `at` is how the list around it is laid out: `lead` how wide the place of its check is, `gap` what's after that, `room` what its words
// have, `size` and `high` their lines, and `px` what's beside it. `presses` are { doc(cx), change(cx) }.
export function pickRow(t, pick, { lead, gap = 6, room, size = TEXT, high, px = 8, end = 20 }, presses) {
  const name = `pick-${pick.row}`,
    { faint } = lookOf(t),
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
        .child(
          svg(CHECK)
            .size(ICON)
            .text_color(pick.state === "done" ? t.finished : faint),
        ),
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

export const manyRow = (t, many, open, { lead, gap = 6, size = TEXT, high, px = 8 }, press) =>
  h_flex()
    .id(MANY)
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
    .when(lead > 0, (e) => e.child(div().w(lead).flex_none()))
    .child(manySays(many))
    .child(foldArrow(t, `${MANY}-arrow`, open));
