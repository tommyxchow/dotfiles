// How a question you answered is drawn, in the Inbox's list, its card, and Activity: the question, then its choices
// behind their letters, the one you picked bright with a green check and the rest quiet. The marks say which won, so no
// row has to spell it out. Each has a line of its own, in the order asked. decision.js reads the answers out of the log.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { capital, listOf, shownLetter, toldIn } from "./decision.js";
import { ICON, TEXT, lookOf } from "./look.js";
import { pretty } from "./pretty.js";

// The one that also says a sent answer went, here and in Docs.
const CHECK = "mods/tc-docs/check.svg";
// How wide a question's number is drawn: an icon's place, or the room its digits need if each were the widest, a semibold
// 4, so in a list that takes the widest of its numbers every title starts on one column.
const DIGIT_EM = 0.652;
export const idPx = (n, size = TEXT) => Math.max(ICON + 2, Math.ceil(String(n ?? "").length * DIGIT_EM * size));
// The same beside icons, where two digits stand in an icon's place so that titles line up with the lists around them. "44"
// is under a pixel wider than that and runs into the space after it, so it's drawn with `whitespace_nowrap`.
export const idBesideIcons = (n) => Math.max(ICON + 2, idPx(n) - 1);

// Its choices in the order they were asked, as { letter, words, won }. An answer in your own words is the one that won,
// in quotes, and one sent back for another round has none, since nothing did. A choice whose words the log never got is
// said in full, "Picked A", and the ones like it that lost are one line at the end, since a letter alone says nothing.
export function choicesOf({ pick, says, over = [], note, back }) {
  if (!pick) return back || !note ? [] : [{ letter: "", words: `\u201c${note.replace(/\s+/g, " ")}\u201d`, won: true }];
  const all = [{ letter: pick, says, won: true }, ...over.map((one) => ({ ...one, won: false }))].sort((a, b) =>
      a.letter.localeCompare(b.letter),
    ),
    bare = all.filter((one) => !one.says && !one.won).map((one) => one.letter);
  return [
    ...all
      .filter((one) => one.says || one.won)
      .map(({ letter, says, won }) =>
        says ? { letter, words: capital(says), won } : { letter: "", words: `Picked ${shownLetter(letter)}`, won },
      ),
    ...(bare.length ? [{ letter: "", words: `Over ${listOf(bare.map(shownLetter))}`, won: false }] : []),
  ];
}
// What stands before a choice's words: a check at the end of the number's column for the one that won, then its letter, which is
// what an answer is called in chat. A letter keeps its line's height, so it shares a baseline with the words.
const LETTER_EM = 0.74;
export const letterPx = (size = TEXT) => Math.ceil(size * LETTER_EM);
const letterOf = (t, letter, size, high) =>
  div()
    .w(letterPx(size))
    .h(high)
    .line_height(`${high}px`)
    .flex_none()
    .text_color(lookOf(t).faint)
    .child(shownLetter(letter));
// A pixel under the middle of the line's height is the middle of a capital, which both a letter and the words start with.
export const checkMark = (t, won, wide, high) =>
  h_flex()
    .w(wide)
    .h(high)
    .flex_none()
    .items_center()
    .justify_end()
    .when(won, (el) => el.child(svg(CHECK).size(ICON).relative().top(1).text_color(t.finished)));
// A choice on a line of its own, its words from `draw`.
export const choiceRow = (t, { letter, words, won }, { wide, high, gap, size = TEXT }, draw) =>
  h_flex()
    .gap(gap)
    .items_start()
    .child(checkMark(t, won, wide, high))
    .when(Boolean(letter), (el) => el.child(letterOf(t, letter, size, high)))
    .child(
      draw(words)
        .flex_1()
        .min_w(0)
        .text_color(won ? t.foreground : lookOf(t).faint)
        .when(won, (el) => el.font_medium()),
    );

// All of one answer's choices, a line each in the order asked, and its note under the choice it came with. A list hands over how it
// draws the words, to keep each on its line.
export function choiceRows(t, one, at, words = (text) => div().line_height(`${at.high}px`).child(pretty(text))) {
  const { wide, gap, size = TEXT } = at;
  const note = (letter = "") =>
    words(`Your note: ${one.note}`)
      .mb(4)
      .pl(wide + gap + (letter ? letterPx(size) + gap : 0))
      .text_color(t.muted);
  return [
    ...choicesOf(one).flatMap((choice) => [
      choiceRow(t, choice, at, words),
      ...(choice.won && one.pick && one.note ? [note(choice.letter)] : []),
    ]),
    ...(one.back && one.note ? [note()] : []),
  ];
}

// An Activity entry's answers, whole, but for a question its title has already asked, or null for one that isn't a list of them, whose own words are shown then.
export function answersStory(t, entry, { size = TEXT, high = Math.round(size * 1.45), gap = 6 } = {}) {
  const answers = toldIn(entry);
  if (!answers) return null;
  const said = answers.length === 1 && entry.title.endsWith(answers[0].title),
    wide = said ? ICON : Math.max(...answers.map((one) => idPx(one.id, size))),
    words = (text) => div().line_height(`${high}px`).child(pretty(text));
  return v_flex()
    .gap(12)
    .children(
      answers.map((one) =>
        v_flex()
          .gap(2)
          .when(!said, (el) =>
            el.child(
              h_flex()
                .gap(gap)
                .items_start()
                .text_color(t.muted)
                .child(
                  words(one.id ?? "")
                    .w(wide)
                    .flex_none()
                    .whitespace_nowrap()
                    .font_semibold()
                    .text_color(lookOf(t).faint),
                )
                .child(words(one.title).flex_1().min_w(0)),
            ),
          )
          .children(choiceRows(t, one, { wide, high, gap, size })),
      ),
    );
}
