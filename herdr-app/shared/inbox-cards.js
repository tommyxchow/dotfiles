// What resting on a row of the Inbox opens, in the agents' card's shape (shared/agent-card.js): a title, one quiet line
// of whose it is and where it's from, then what's in it. A question's card leads with the choice that counts, on a
// filled surface, so the answer is the first thing read and the others are there to weigh it against.
// Plain data goes in, so a Node test draws each without the Inbox.

import { fewOf } from "./format.js";
import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { COLUMN, LINE, cardWords } from "./agent-card.js";
import { harnessIcon } from "./app-icon.js";
import { byText } from "./by-text.js";
import { choiceRows, idBesideIcons } from "./decided-view.js";
import { REASON_LINES, asName, capital, pickSays, shownLetter } from "./decision.js";
import { called } from "./session-name.js";
import { withProject } from "./projects.js";
import { SMALL_LETTER, letterAt, letterBox } from "./choice-letter.js";
import { choiceLines, RECOMMENDED } from "./choice-row.js";
import { linesOf, textPx, twoLines } from "./lines.js";
import { CardParts, tooLong } from "./hover-card.js";
import { ICON, TEXT, lookOf, textStyle } from "./look.js";
import { selectable } from "./select.js";
import { pretty } from "./pretty.js";

export { COLUMN };
const GAP = 8,
  DOC = "mods/tc-docs/file-text.svg",
  CHECK = "mods/tc-docs/check.svg";
// How far the filled surface reaches past the words on it, which stay in line with the rest of the card.
const REACH = 8;
// The room a card has inside its padding, and what "Recommended" takes at the end of a line.
const ROOM = 312,
  TAG = 90;

// A reason ends with what its choice gives up, as "It's quick; drops the preview." or "Drops: the preview.", which is
// worth a line of its own. One that drops nothing has none, and "drops to 40ms" gives nothing up.
export const reasonOf = byText((text) => {
  const found =
    /(?:^|[;,]\s+|(?<=[.!?])\s+)[Dd]rops:?\s+(?!(?:to|by|from|in|off|out)\b)(.+?)(?:[.!?](?=\s+[^a-z\s]|\s*$)|$)/s.exec(
      text,
    );
  if (!found) return { why: text, drops: "" };
  const before = text.slice(0, found.index).trim(),
    after = text.slice(found.index + found[0].length).trim();
  return {
    why: [before && !/[.!?]$/.test(before) ? `${before}.` : before, after].filter(Boolean).join(" "),
    drops: /^nothing$/i.test(found[1]) ? "" : found[1],
  };
});

// It says that to you, since "Drops the preview" with a dash before it read as a stray mark and a word for the ones who write these.
export const givesUp = (drops) => `You give up ${drops}.`;

// Whose it is with its project, which the row can leave out, then when, and under it the doc it's in. Their icons stand in the column
// the card's number or icon is in, `column` wide, so every line of words starts where the title does.
/** @typedef {{ name?: string, address?: string | null, app?: string, project?: string }} Owner */
function from(
  t,
  /** @type {Owner} */ { name: own, address, app, project },
  { doc = "", when = "" } = {},
  column = COLUMN,
) {
  const name = own && withProject(called(own, address), project, true),
    end = when ? div().flex_none().text_color(lookOf(t).faint).child(when) : null,
    beside = (icon) => h_flex().absolute().left(-column).h(LINE).items_center().child(icon);
  const who =
    name &&
    div()
      .relative()
      .flex_1()
      .min_w(0)
      .children(harnessIcon(t, "card-from", app, Boolean(address)).map(beside))
      .child(name);
  if (!who && !doc && !end) return null;
  return (
    v_flex()
      .id("card-from")
      .text_color(t.muted)
      // Alone, when it was starts where the title does, since at the far end it would be by nothing.
      .when(Boolean(who || end), (el) => el.child(h_flex().gap(14).items_start().children([who, end].filter(Boolean))))
      .when(Boolean(doc), (el) =>
        el.child(
          div()
            .relative()
            .child(beside(svg(DOC).size(ICON)))
            .child(doc),
        ),
      )
  );
}

// The same with what the session is for under it, in plain words, where the caller knows.
const forWhat = (t, task, its) =>
  task
    ? v_flex()
        .children(its ? [its] : [])
        .child(selectable("card-task", task, t.muted))
    : its;

// The two lines at the top of a card. `lead` stands in the column before the title, `column` wide, which is where the
// rest of the card's words start too. `end` stands at the right of both, level with the title.
export const cardTop = (t, lead, title, under, column = COLUMN, end = null) =>
  h_flex()
    .items_start()
    .child(div().w(column).flex_none().child(lead))
    .child(
      v_flex()
        .flex_1()
        .min_w(0)
        .child(
          div()
            .map(textStyle.title)
            .child(typeof title === "string" ? selectable("card-title", title) : title),
        )
        .children(under ? [under] : []),
    )
    .children(end ? [end] : []);
// An icon in that column, level with the first line.
export const cardIcon = (icon) => h_flex().h(LINE).items_center().child(icon);

// Where a question's words start on its card, past its number.
export const columnOf = (id) => Math.max(COLUMN, idBesideIcons(id) + 6);

// What was answered, with its check right after it, since one at the far end would stand alone. A pixel down is the middle of the words.
const checkAt = (t, high) =>
  h_flex().h(high).flex_none().items_center().child(svg(CHECK).size(ICON).relative().top(1).text_color(t.finished));
const checked = (t, el, high = LINE) => [el.min_w(0), checkAt(t, high)];

// What a choice says beside its letter on a card: its name with what it is at the end, its reason, and what it gives up. An `id` lets
// the words be selected. `on` is the one that counts, your pick or else the recommended one, and `room` how wide its words can be.
export function choiceWords(
  t,
  { label, why: whole, recommended },
  { on, picked, sent, note = "", room, high = LINE, id = null },
) {
  const { faint } = lookOf(t),
    { why, drops } = label ? reasonOf(whole) : { why: whole, drops: "" },
    tag = picked ? (sent ? "" : "Your pick") : recommended ? "Recommended" : "",
    name = capital(label ? asName(label) : why);
  const words = (part, said, color) => (id ? selectable(`${id}-${part}`, said, color) : pretty(said));
  // It comes right after the name, or under a name of more than one line.
  const named = div()
      .text_color(on || !sent ? t.foreground : faint)
      .when(on, textStyle.name)
      .child(sent && on ? pretty(name) : words("name", name, on || !sent ? t.foreground : faint)),
    under = Boolean(tag) && Boolean(twoLines(name, TEXT, room - TAG).rest),
    tagged = () => div().flex_none().truncate().text_color(faint).child(tag);
  return (
    v_flex()
      .flex_1()
      .min_w(0)
      .child(
        h_flex()
          .gap(GAP)
          .items_start()
          .children(sent && on ? checked(t, named, high) : [tag && !under ? named.min_w(0) : named.flex_1().min_w(0)])
          .when(Boolean(tag) && !under, (el) => el.child(tagged())),
      )
      .children(under ? [tagged()] : [])
      .when(Boolean(label && why), (el) =>
        el.child(
          div()
            .text_color(sent && !on ? faint : t.muted)
            .child(words("why", why, sent && !on ? faint : t.muted)),
        ),
      )
      .when(Boolean(drops), (el) =>
        el.child(
          div()
            .text_color(faint)
            .child(words("drops", givesUp(drops), faint)),
        ),
      )
      // With what it came with.
      .when(on && picked && Boolean(note?.trim()), (el) =>
        el.child(
          div()
            .text_color(t.foreground)
            .child(words("note", `Your note: ${note.trim()}`, t.foreground)),
        ),
      )
  );
}

const reasonIn = ({ label, why, more }, room, most) => {
  const whole = more ?? why ?? "",
    { why: says, drops } = label ? reasonOf(whole) : { why: "", drops: "" };
  // One with no name is its reason, which then stands where a name would.
  const { first, second, cut } = linesOf(says, drops ? givesUp(drops) : "", TEXT, room, most),
    name = linesOf(capital(label ? asName(label) : whole), "", TEXT, room, label ? Infinity : most + 1);
  return { whole, names: name.first, says: first, gives: second, cut: cut || name.cut };
};
// The lines as they're drawn, and `at`, the one with room for `ends` px at its end: the first if it can, or else the last that does. Only
// where none does is the name kept clear of it.
function linedUp(option, { room, ends, most = REASON_LINES }) {
  const its = reasonIn(option, room, most);
  if (!its.names.length) return { ...its, names: [""], below: false, at: 0 };
  const { names, says, gives } = its,
    last = names.length - 1,
    marked = Boolean(option.recommended),
    // "Recommended" is one more word of the name, after its last one or on the next line.
    wraps = marked && textPx(names[last], TEXT) > room - TAG,
    all = [...names, ...says, ...gives],
    fits = (line, i) => textPx(line, TEXT) + (marked && i === last ? TAG : 0) <= room - ends,
    at = fits(all[0], 0) ? 0 : all.findLastIndex(fits),
    // With no other line for Send, both go on one of their own.
    below = wraps || (marked && at < 0);
  if (below) return { ...its, below, at: names.length };
  if (at >= 0) return { ...its, below, at };
  const kept = reasonIn(option, room - ends, most);
  return { ...its, names: kept.names, cut: option.label ? its.cut : kept.cut, below, at: 0 };
}
// The whole of one whose reason is cut there, for its tooltip, or null.
export function cutReason(option, how) {
  const { whole, cut } = linedUp(option, how);
  if (!cut) return null;
  if (!option.label) return whole;
  const { why, drops } = reasonOf(whole);
  return { title: capital(asName(option.label)), under: [why, drops && givesUp(drops)] };
}
// The same as choiceWords where you pick one (inbox.js), line by line, so what's drawn is as tall before a pick as after it. `end` is what
// your pick has at the end of a line, like Send, and `ends` its room.
export function pickWords(
  t,
  option,
  { on, picked, sent, stands = false, note = "", room, high, end = null, ends, most = REASON_LINES },
) {
  const { faint } = lookOf(t),
    { names, says, gives, below, at } = linedUp(option, { room, ends, most }),
    tag = option.recommended && !(picked && sent) && !stands ? RECOMMENDED : "",
    slot = end ?? ((sent && on) || stands ? checkAt(t, high) : null);
  const line = (says, color) => div().whitespace_nowrap().text_color(color).child(says),
    lines = choiceLines(
      {
        tag: tag ? div().flex_none().truncate().text_color(faint).child(tag) : below ? div().h(high) : null,
        below,
        at,
        end: slot,
        // Its weight stays as you pick it, or what's after it on the line would move.
        names: names.map((name) =>
          line(name, on || !sent ? t.foreground : faint).when(Boolean(on && sent), textStyle.name),
        ),
        reasons: [
          ...says.map((one) => line(one, sent && !on ? faint : t.muted)),
          ...gives.map((one) => line(one, faint)),
        ],
      },
      (el, label, action) =>
        h_flex()
          .gap(GAP)
          .items_start()
          .child(label ? el.min_w(0) : el.flex_1().min_w(0))
          .children(label ? [label] : [])
          .children(action ? [h_flex().flex_none().ml_auto().child(action)] : []),
    );
  return (
    v_flex()
      .flex_1()
      .min_w(0)
      .children(lines)
      // With what it came with.
      .when(on && picked && Boolean(note?.trim()), (el) =>
        el.child(
          div()
            .text_color(t.foreground)
            .child(pretty(`Your note: ${note.trim()}`)),
        ),
      )
  );
}

// A question: `ask` as { id, title, options }, `answer` as { pick, note, sent, own }, `last` a note that went with the
// round before. `own` is an answer in your own words, in quotes, and `under` replaces the line of whose it is. `choices` are
// drawn instead of its own where it can be answered on the card (inbox.js), with `foot` to send it from there.
/**
 * @typedef {{ pick?: string | null, note?: string, words?: string, sent?: boolean, own?: { words: string } }} Answer
 * @typedef {{ id: string, title: string, options: { letter: string, label?: string, why?: string, more?: string, recommended?: boolean }[] }} Ask
 * @typedef {{ ask: Ask, answer?: Answer, owner?: Owner, doc?: string, when?: string, last?: string, under?: unknown, task?: string, choices?: unknown[], foot?: unknown, lead?: unknown }} Question
 */
export function questionCard(
  t,
  /** @type {Question} */
  {
    ask,
    answer = {},
    owner = {},
    doc = "",
    when = "",
    last = "",
    under = null,
    task = "",
    choices = null,
    foot = null,
    lead = null, // In its number's place, for what's no question.
  },
) {
  const { faint, corner } = lookOf(t),
    sent = Boolean(answer.sent),
    column = columnOf(ask.id),
    note = answer.note?.trim();
  // What went in your own words, or as a note alone, picks none of them.
  const own = answer.own?.words ?? (!answer.pick && answer.words ? `\u201c${answer.words}\u201d` : ""),
    counts = answer.pick ?? (sent || own ? null : ask.options.find((option) => option.recommended)?.letter);
  const surface = (el, on) => el.when(on, (box) => box.mx(-REACH).px(REACH).py(7).rounded(corner).bg(t.selected));
  const row = (option) => {
    const { letter } = option,
      on = letter === counts;
    return surface(h_flex(), on)
      .id(`card-choice-${letter}`)
      .items_start()
      .child(
        letterAt(LINE, letterBox(t, `card-choice-${letter}`, letter, answer.pick === letter, SMALL_LETTER)).w(column),
      )
      .child(
        choiceWords(
          t,
          { ...option, why: option.more ?? option.why },
          { on, picked: answer.pick === letter, sent, note, room: ROOM - column, id: `card-choice-${letter}` },
        ),
      );
  };
  return new CardParts({
    long: tooLong(ask.title, TEXT, ROOM - column),
    top: cardTop(
      t,
      lead ??
        div()
          .whitespace_nowrap()
          .map(textStyle.title)
          .text_color(sent ? faint : t.foreground)
          .child(ask.id ? String(ask.id) : "?"),
      ask.title,
      under ?? forWhat(t, task, from(t, owner, { doc, when }, column)),
      column,
    ),
    foot,
    body: [
      ...(choices ?? ask.options.map(row)),
      own &&
        surface(h_flex(), true)
          .id("card-own")
          .items_start()
          .child(div().w(column).flex_none())
          .child(
            h_flex()
              .flex_1()
              .min_w(0)
              .gap(GAP)
              .items_start()
              .children(
                sent
                  ? checked(t, div().map(textStyle.label).child(pretty(own)))
                  : [div().flex_1().min_w(0).map(textStyle.label).child(pretty(own))],
              ),
          ),
      note &&
        !answer.own &&
        !answer.pick &&
        div()
          .pl(column)
          .text_color(t.muted)
          .child(pretty(`Your ${ask.options.length ? "note" : "answer"}: ${note}`)),
      last && div().pl(column).text_color(t.muted).child(pretty(last)),
    ],
  });
}

// One you answered, as the log has it (shared/decision.js), drawn as the list and Activity draw it. Nothing on it is
// left to pick, so no choice has the filled surface of one that can be. `titled` draws its title. With a `mark`, its kind's icon in
// Activity, that leads as on every card there, and the number is in the title.
export function answeredCard(
  t,
  one,
  { owner = {}, doc = "", when = "", under = null, mark = null, titled = (words) => words } = {},
) {
  const column = mark ? COLUMN : columnOf(one.id),
    lead = mark
      ? cardIcon(mark)
      : div()
          .whitespace_nowrap()
          .map(textStyle.emphasis)
          .text_color(lookOf(t).faint)
          .child(one.id ? String(one.id) : "?");
  return new CardParts({
    long: tooLong(one.title, TEXT, ROOM - column),
    top: cardTop(
      t,
      lead,
      titled(mark && one.id ? `${one.id}. ${one.title}` : one.title),
      under ?? from(t, owner, { doc, when }, column),
      column,
    ),
    body: [
      v_flex()
        .gap(2)
        .children(choiceRows(t, one, { wide: column - 6, high: LINE, gap: 6 })),
    ],
  });
}

// Whether an ask has words that aren't its questions'.
const saysMore = (ask, questions) =>
  /[\p{L}\p{N}]/u.test(
    questions.reduce((left, { id, title }) => left.replace(`${id}. ${title}`, "").replace(title, ""), ask),
  );

// A doc that needs you: why you have it, what it asks, its questions with what each recommends, or else its first points.
const ASKED = 3;
const point = (t) =>
  cardIcon(
    div()
      .size(4)
      .ml((ICON - 4) / 2)
      .rounded(2)
      .bg(lookOf(t).faint),
  );
// One question with what it recommends under it, beside its number, here and in the list under a doc's tab (tab-asks.js).
// `words(part, said, color)` draws each. `asksColumn` is where the words of all of them start, so they line up.
export const asksColumn = (questions) => Math.max(COLUMN, ...questions.map(({ id }) => columnOf(id)));
// How wide the longest of its lines is.
export const askPx = ({ title, options = [] }, column) => {
  const pick = options.find((option) => option.recommended);
  return column + Math.max(textPx(title, TEXT), pick ? textPx(`Recommended ${pickSays(pick.letter, pick)}`, TEXT) : 0);
};
export function askLine(t, { id, title, options = [] }, column, words) {
  const pick = options.find((option) => option.recommended),
    number = id && div().whitespace_nowrap().map(textStyle.emphasis).text_color(t.foreground).child(String(id));
  return h_flex()
    .items_start()
    .child(
      div()
        .w(column)
        .flex_none()
        .child(number || point(t)),
    )
    .child(
      v_flex()
        .flex_1()
        .min_w(0)
        .children(
          [
            words("question", title),
            pick && words("pick", `Recommended ${pickSays(pick.letter, pick)}`, t.muted),
          ].filter(Boolean),
        ),
    );
}
export function docCard(t, { title, owner = {}, task = "", when, why, ask, questions = [], points = [] }) {
  const { faint } = lookOf(t),
    shown = fewOf(questions, ASKED),
    more = questions.length - shown.length;
  const line = (lead, column, words) =>
      h_flex()
        .items_start()
        .child(div().w(column).flex_none().child(lead))
        .child(v_flex().flex_1().min_w(0).children(words)),
    inset = (el) => div().pl(COLUMN).child(el);
  const column = asksColumn(shown);
  return new CardParts({
    long: tooLong(title, TEXT, ROOM - COLUMN),
    top: cardTop(
      t,
      cardIcon(svg(DOC).size(ICON).text_color(t.muted)),
      title,
      forWhat(t, task, from(t, owner, { when })),
    ),
    body: [
      why && inset(cardWords(t, "card-why", "Why you have this", why, { color: t.muted })),
      // Not when that's only its questions, which say it again with what each recommends.
      saysMore(ask, questions) && inset(cardWords(t, "card-ask", "Needs you", ask)),
      questions.length > 0 &&
        v_flex()
          .gap(6)
          .children(
            shown.map((one, i) =>
              askLine(t, one, column, (part, said, color) => selectable(`card-${part}-${i}`, said, color)),
            ),
          )
          .when(more > 0, (list) => list.child(inset(div().text_color(faint).child(`and ${more} more`)))),
      !questions.length &&
        points.length > 0 &&
        v_flex()
          .gap(5)
          .child(inset(div().text_color(t.dim).child("In short")))
          .children(points.map((said, i) => line(point(t), COLUMN, [selectable(`card-point-${i}`, said)]))),
    ],
  });
}
