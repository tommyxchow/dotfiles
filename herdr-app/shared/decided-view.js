// How a question you answered is drawn, in the Inbox's list, its card, and Activity: the question, then its choices
// behind their letters, the one you picked bright with a green check and the rest quiet. The marks say which won, so no
// row has to spell it out. The list has what you picked first and the rest on one line; the others have them as asked. decision.js reads the answers out of the log.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { capital, listOf, toldIn } from "./decision.js";
import { textPx } from "./lines.js";
import { ICON, TEXT, lookOf } from "./look.js";

// The one that also says a sent answer went, here and in Docs.
const CHECK = "mods/tc-docs/check.svg";
// A question's number takes an icon's place, where two digits fit, so every question's words start on one column. Any
// three digits get the room of the widest, a semibold 0, so titles start together there too.
const DIGIT_EM = 0.64;
export const idPx = (n, size = TEXT) => Math.max(ICON + 2, String(n ?? "").length < 3 && size <= TEXT ? 0 : Math.ceil(String(n).length * DIGIT_EM * size));

// Its choices in the order they were asked, as { letter, words, won }. An answer in your own words is the one that won,
// in quotes, and one sent back for another round has none, since nothing did. A choice whose words the log never got is
// said in full, "Picked a", and the ones like it that lost are one line at the end, since a letter alone says nothing.
export function choicesOf({ pick, says, over = [], note, back }) {
  if (!pick) return back || !note ? [] : [{ letter: "", words: `\u201c${note.replace(/\s+/g, " ")}\u201d`, won: true }];
  const all = [{ letter: pick, says, won: true }, ...over.map((one) => ({ ...one, won: false }))].sort((a, b) => a.letter.localeCompare(b.letter)), bare = all.filter((one) => !one.says && !one.won).map((one) => one.letter);
  return [...all.filter((one) => one.says || one.won).map(({ letter, says, won }) => (says ? { letter, words: capital(says), won } : { letter: "", words: `Picked ${letter}`, won })), ...(bare.length ? [{ letter: "", words: `Over ${listOf(bare)}`, won: false }] : [])];
}
// What stands before a choice's words: a check at the end of the number's column for the one that won, then its letter, which is
// what an answer is called in chat. A letter keeps its line's height, so it shares a baseline with the words.
const LETTER_EM = 0.62;
export const letterPx = (size = TEXT) => Math.ceil(size * LETTER_EM);
const letterOf = (t, letter, size, high) => div().w(letterPx(size)).h(high).line_height(`${high}px`).flex_none().text_color(lookOf(t).faint).child(letter);
// In the middle of the line's height the check stands 2px over a small letter, which sits low in its line, so it goes down
// to the same rows, bottom on the baseline. Beside words, which start with a capital, half of that is their middle.
export const checkMark = (t, won, wide, high, letter = "") => h_flex().w(wide).h(high).flex_none().items_center().justify_end().when(won, (el) => el.child(svg(CHECK).size(ICON).relative().top(letter ? 2 : 1).text_color(t.ansi2)));
// A choice on a line of its own, its words from `draw`.
export const choiceRow = (t, { letter, words, won }, { wide, high, gap, size = TEXT }, draw) => h_flex().gap(gap).items_start().child(checkMark(t, won, wide, high, letter)).when(Boolean(letter), (el) => el.child(letterOf(t, letter, size, high)))
  .child(draw(words).flex_1().min_w(0).text_color(won ? t.foreground : lookOf(t).faint).when(won, (el) => el.font_medium()));
// The ones that lost, side by side on one line under the one that won. One that fits its share of the line stays
// whole, so only the long ones are cut short, and where a share is too little to read, they go on as many lines as they need.
const LOST_MIN = 96, LOST_GAP = 18;
export function lostRow(t, lost, { wide, high, gap }, room, draw) {
  const share = (room - LOST_GAP * (lost.length - 1)) / lost.length, fits = ({ letter, words }) => (letter ? letterPx() + gap : 0) + textPx(words, TEXT) <= share;
  return h_flex().pl(wide + gap).gap_x(LOST_GAP).when(share < LOST_MIN, (el) => el.flex_wrap()).children(lost.map((one) => h_flex().gap(gap).items_start().map((el) => (fits(one) ? el.flex_none() : el.min_w(0).max_w_full()))
    .when(Boolean(one.letter), (el) => el.child(letterOf(t, one.letter, TEXT, high))).child(draw(one.words).min_w(0).text_color(lookOf(t).faint))));
}

// All of one answer's choices, a line each in the order asked, and its note under the choice it came with.
export function choiceRows(t, one, at) {
  const { wide, high, gap, size = TEXT } = at, words = (text) => div().line_height(`${high}px`).child(text);
  const note = (letter = "") => words(`Your note: ${one.note}`).mb(4).pl(wide + gap + (letter ? letterPx(size) + gap : 0)).text_color(t.muted);
  return [...choicesOf(one).flatMap((choice) => [choiceRow(t, choice, at, words), ...(choice.won && one.pick && one.note ? [note(choice.letter)] : [])]), ...(one.back && one.note ? [note()] : [])];
}

// An Activity entry's answers, whole, but for a question its title has already asked, or null for one that isn't a list of them, whose own words are shown then.
export function answersStory(t, entry, { size = TEXT, high = Math.round(size * 1.45), gap = 6 } = {}) {
  const answers = toldIn(entry);
  if (!answers) return null;
  const said = answers.length === 1 && entry.title.endsWith(answers[0].title), wide = said ? ICON : Math.max(...answers.map((one) => idPx(one.id, size))), words = (text) => div().line_height(`${high}px`).child(text);
  return v_flex().gap(12).children(answers.map((one) => v_flex().gap(2)
    .when(!said, (el) => el.child(h_flex().gap(gap).items_start().text_color(t.muted).child(words(one.id ?? "").w(wide).flex_none().whitespace_nowrap().font_semibold().text_color(lookOf(t).faint)).child(words(one.title).flex_1().min_w(0))))
    .children(choiceRows(t, one, { wide, high, gap, size }))));
}
