// How a question you answered is drawn, in the Inbox's list, its card, and Activity: the question, then its choices
// in the order asked. The same mark says what you picked at the heading in Docs.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { capital, listOf, shownLetter, toldIn } from "./decision.js";
import { ICON, LINE_HIGH, TEXT, lookOf, textStyle, WORDS_TALL } from "./look.js";
import { uiFont } from "./interface-font.js";
import { pretty } from "./pretty.js";

// The one that also says a sent answer went, here and in Docs.
const CHECK = "mods/tc-docs/check.svg";
export const answerMark = (t, letter) =>
  h_flex()
    .flex_none()
    .items_center()
    .gap(4)
    .font_family(uiFont())
    .text_size(TEXT)
    .line_height(WORDS_TALL)
    .map(textStyle.row)
    .text_color(t.muted)
    .child(svg(CHECK).size(12).flex_none().relative().top(1).text_color(t.finished))
    .child(
      div()
        .whitespace_nowrap()
        .child(letter ? `You picked ${letter}` : "You added a note"),
    );
// How wide a question's number is drawn: an icon's place, or the room its digits need if each were the widest, a semibold
// 4, so in a list that takes the widest of its numbers every title starts on one column.
const DIGIT_EM = 0.652;
const idPx = (n, size = TEXT) => Math.max(ICON + 2, Math.ceil(String(n ?? "").length * DIGIT_EM * size));
// The same beside icons, where two digits stand in an icon's place so that titles line up with the lists around them. "44"
// is up to three pixels wider than that and runs into the space after it, so it's drawn with `whitespace_nowrap`.
export const idBesideIcons = (n) => Math.max(ICON, idPx(n) - 3);

// Its choices in the order they were asked, as { letter, words, won }. An answer in your own words is the one that won,
// in quotes, and one sent back for another round has none, since nothing did. A choice whose words the log never got is
// shown by its mark alone. The ones like it that lost are one line at the end.
export function choicesOf({ pick, says, over = [], note, back }) {
  if (!pick) return back || !note ? [] : [{ letter: "", words: `\u201c${note.replace(/\s+/g, " ")}\u201d`, won: true }];
  const all = [{ letter: pick, says, won: true }, ...over.map((one) => ({ ...one, won: false }))].sort((a, b) =>
      a.letter.localeCompare(b.letter),
    ),
    bare = all.filter((one) => !one.says && !one.won).map((one) => one.letter);
  return [
    ...all
      .filter((one) => one.says || one.won)
      .map(({ letter, says, won }) => ({ letter, words: capital(says ?? ""), won })),
    ...(bare.length ? [{ letter: "", words: `Over ${listOf(bare.map(shownLetter))}`, won: false }] : []),
  ];
}
// An alternative's letter shares a baseline with its words.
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
    .pl(wide + gap)
    .when(won || Boolean(letter), (el) =>
      el.child(won ? answerMark(t, shownLetter(letter)).h(high) : letterOf(t, letter, size, high)),
    )
    .when(Boolean(words), (el) =>
      el.child(
        draw(words)
          .flex_1()
          .min_w(0)
          .text_color(won ? t.foreground : lookOf(t).faint)
          .when(won, textStyle.label),
      ),
    );

// All of one answer's choices, a line each in the order asked, and its note under the choice it came with. A list hands over how it
// draws the words, to keep each on its line.
export function choiceRows(t, one, at, words = (text) => div().line_height(`${at.high}px`).child(pretty(text))) {
  const { wide, gap } = at;
  const note = () =>
    words(`Your note: ${one.note}`)
      .mb(4)
      .pl(wide + gap)
      .text_color(t.muted);
  return [
    ...choicesOf(one).flatMap((choice) => [
      choiceRow(t, choice, at, words),
      ...(choice.won && one.pick && one.note ? [note()] : []),
    ]),
    ...(one.back && one.note ? [note()] : []),
  ];
}

// An Activity entry's answers, whole, but for a question its title has already asked, or null for one that isn't a list of them, whose own words are shown then.
export function answersStory(t, entry, { size = TEXT, high = LINE_HIGH, gap = 6 } = {}) {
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
                    .map(textStyle.emphasis)
                    .text_color(lookOf(t).faint),
                )
                .child(words(one.title).flex_1().min_w(0)),
            ),
          )
          .children(choiceRows(t, one, { wide, high, gap, size })),
      ),
    );
}
