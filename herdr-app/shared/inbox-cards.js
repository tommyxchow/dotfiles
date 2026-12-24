// What resting on a row of the Inbox opens, in the agents' card's shape (shared/agent-card.js): a title, one quiet line
// of whose it is and where it's from, then what's in it. A question's card leads with the choice that counts, on a
// filled surface, so the answer is the first thing read and the others are there to weigh it against.
// Plain data goes in, so a Node test draws each without the Inbox.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { cardWords } from "./agent-card.js";
import { harnessIcon } from "./app-icon.js";
import { choiceRows, idBesideIcons } from "./decided-view.js";
import { capital, shownLetter } from "./decision.js";
import { called } from "./hq.js";
import { withProject } from "./projects.js";
import { SMALL_LETTER, letterAt, letterBox } from "./choice-letter.js";
import { textPx, twoLines } from "./lines.js";
import { ICON, TEXT, lookOf } from "./look.js";
import { selectable } from "./select.js";

export const COLUMN = ICON + 8;
const GAP = 8,
  LINE = 19,
  DOC = "mods/tc-docs/file-text.svg",
  CHECK = "mods/tc-docs/check.svg",
  MINUS = "mods/tc-docs/minus.svg";
// How far the filled surface reaches past the words on it, which stay in line with the rest of the card.
const REACH = 8;
// The room a card has inside its padding, and what "Recommended" takes at the end of a line.
const ROOM = 312,
  TAG = 90;

// A reason ends with what its choice gives up, as "It's quick; drops the preview." or "Drops: the preview.", which is
// worth a line of its own. One that drops nothing has none, and "drops to 40ms" gives nothing up.
export function reasonOf(text) {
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
}

// Whose it is with its project, which the row can leave out, and the doc it's in, then when. A doc's name that would be cut goes on a line of its own, whole.
function from(t, { name: own, address, app, project }, { doc, when } = {}, room = ROOM - COLUMN) {
  const name = own && withProject(called(own, address), project, true),
    icon = harnessIcon(t, "card-from", app, Boolean(address)),
    end = when ? div().flex_none().text_color(lookOf(t).faint).child(when) : null;
  const who =
    name &&
    h_flex()
      .min_w(0)
      .gap(5)
      .items_start()
      .children(icon.length ? [h_flex().h(LINE).flex_none().items_center().children(icon)] : [])
      .child(div().min_w(0).child(name));
  const its =
    doc &&
    h_flex()
      .min_w(0)
      .gap(5)
      .items_start()
      .child(h_flex().h(LINE).flex_none().items_center().child(svg(DOC).size(ICON)))
      .child(div().flex_1().min_w(0).child(doc));
  const beside =
    !who ||
    !its ||
    textPx(name, TEXT) + textPx(doc, TEXT) + (when ? textPx(when, TEXT) + 14 : 0) + 2 * (ICON + 5) + 14 <= room;
  const first = [who, beside && its].filter(Boolean);
  if (!first.length && !end) return null;
  return v_flex()
    .id("card-from")
    .text_color(t.muted)
    .child(
      h_flex()
        .gap(14)
        .items_start()
        .children(first)
        // Alone it starts where the title does, since at the far end it would be by nothing.
        .when(Boolean(end), (el) => el.children(first.length ? [div().flex_1(), end] : [end])),
    )
    .when(!beside, (el) => el.child(its));
}

// The same with what the session is for under it, in plain words, where the caller knows.
const forWhat = (t, task, its) =>
  task
    ? v_flex()
        .children(its ? [its] : [])
        .child(selectable("card-task", task, t.muted))
    : its;

// The two lines at the top of a card. `lead` stands in the column before the title, `column` wide, which is where the
// rest of the card's words start too.
export const cardTop = (t, lead, title, under, column = COLUMN) =>
  h_flex()
    .items_start()
    .child(div().w(column).flex_none().child(lead))
    .child(
      v_flex()
        .flex_1()
        .min_w(0)
        .child(
          div()
            .font_semibold()
            .child(typeof title === "string" ? selectable("card-title", title) : title),
        )
        .children(under ? [under] : []),
    );
// An icon in that column, level with the first line.
export const cardIcon = (icon) => h_flex().h(LINE).items_center().child(icon);

// Where a question's words start on its card, past its number.
export const columnOf = (id) => idBesideIcons(id) + 6;

// What was answered, with its check right after it, since one at the far end would stand alone. A pixel down is the middle of the words.
const checked = (t, el, high = LINE) => [
  el.min_w(0),
  h_flex().h(high).flex_none().items_center().child(svg(CHECK).size(ICON).relative().top(1).text_color(t.finished)),
];

// What a choice says beside its letter, on a card and where you pick it (inbox.js): its name with what it is at the end,
// its reason, and what it gives up. An `id` lets the words be selected. `on` is the one that counts, your pick or else the recommended one, `room` how
// wide its words can be and `high` how tall a line of them is. `end` is what your pick has at the end of its first line in place of
// "Your pick", like Send, and `ends` its room, kept clear of every choice's name so a pick moves no words.
export function choiceWords(
  t,
  { label, why: whole, recommended },
  { on, picked, sent, note = "", room, high = LINE, id = null, end = null, ends = 0 },
) {
  const { faint } = lookOf(t),
    { why, drops } = label ? reasonOf(whole) : { why: whole, drops: "" },
    tag = picked && (sent || !end) ? (sent ? "" : "Your pick") : recommended ? "Recommended" : "",
    name = capital(label || why);
  const words = (part, said, color) => (id ? selectable(`${id}-${part}`, said, color) : said);
  // Beside a name of more than one line the tag would squeeze every line, so it goes over it.
  const named = div()
      .when(ends > 0, (el) => el.max_w(room - ends))
      .text_color(on || !sent ? t.foreground : faint)
      .when(on, (el) => el.font_medium())
      .child(sent && on ? name : words("name", name, on || !sent ? t.foreground : faint)),
    over = Boolean(tag) && Boolean(twoLines(name, TEXT, room - TAG - ends).rest),
    tagged = () => div().flex_none().truncate().text_color(faint).child(tag);
  return (
    v_flex()
      .flex_1()
      .min_w(0)
      .children(over ? [tagged()] : [])
      .child(
        h_flex()
          .gap(GAP)
          .items_start()
          .children(sent && on ? checked(t, named, high) : [named.flex_1().min_w(0)])
          .when(Boolean(tag) && !over, (el) => el.child(tagged()))
          .when(Boolean(end), (el) => el.child(h_flex().flex_none().ml_auto().child(end))),
      )
      .when(Boolean(label && why), (el) =>
        el.child(
          div()
            .text_color(sent && !on ? faint : t.muted)
            .child(words("why", why, sent && !on ? faint : t.muted)),
        ),
      )
      .when(Boolean(drops), (el) =>
        el.child(
          h_flex()
            .gap(5)
            .items_start()
            .text_color(faint)
            .child(h_flex().h(high).flex_none().items_center().child(svg(MINUS).size(ICON)))
            .child(
              div()
                .flex_1()
                .min_w(0)
                .child(words("drops", `Drops ${drops}`, faint)),
            ),
        ),
      )
      // With what it came with.
      .when(on && picked && Boolean(note?.trim()), (el) =>
        el.child(
          div()
            .mt(4)
            .text_color(t.foreground)
            .child(words("note", `Your note: ${note.trim()}`, t.foreground)),
        ),
      )
  );
}

// A question: `ask` as { id, title, options }, `answer` as { pick, note, sent, own }, `last` a note that went with the
// round before. `own` is an answer in your own words, in quotes, and `under` replaces the line of whose it is. `choices` are
// drawn instead of its own where it can be answered on the card (inbox.js).
export function questionCard(
  t,
  { ask, answer = {}, owner = {}, doc = "", when = "", last = "", under = null, task = "", choices = null },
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
  return v_flex()
    .gap(8)
    .child(
      cardTop(
        t,
        div()
          .whitespace_nowrap()
          .font_semibold()
          .text_color(sent ? faint : t.foreground)
          .child(ask.id ? String(ask.id) : "?"),
        ask.title,
        under ?? forWhat(t, task, from(t, owner, { doc, when }, ROOM - column)),
        column,
      ),
    )
    .children(choices ?? ask.options.map(row))
    .when(Boolean(own), (el) =>
      el.child(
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
                sent ? checked(t, div().font_medium().child(own)) : [div().flex_1().min_w(0).font_medium().child(own)],
              ),
          ),
      ),
    )
    .when(Boolean(note) && !answer.own && !answer.pick, (el) =>
      el.child(
        div()
          .pl(column)
          .text_color(t.muted)
          .child(`Your ${ask.options.length ? "note" : "answer"}: ${note}`),
      ),
    )
    .when(Boolean(last), (el) => el.child(div().pl(column).text_color(t.muted).child(last)));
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
          .font_semibold()
          .text_color(lookOf(t).faint)
          .child(one.id ? String(one.id) : "?");
  return v_flex()
    .gap(8)
    .child(
      cardTop(
        t,
        lead,
        titled(mark && one.id ? `${one.id}. ${one.title}` : one.title),
        under ?? from(t, owner, { doc, when }, ROOM - column),
        column,
      ),
    )
    .child(
      v_flex()
        .gap(2)
        .children(choiceRows(t, one, { wide: column - 6, high: LINE, gap: 6 })),
    );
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
export function askLine(t, { id, title, options = [] }, column, words) {
  const pick = options.find((option) => option.recommended),
    number = id && div().whitespace_nowrap().font_semibold().text_color(t.foreground).child(String(id));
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
            pick?.label && words("pick", `Recommended ${shownLetter(pick.letter)}: ${pick.label}`, t.muted),
          ].filter(Boolean),
        ),
    );
}
export function docCard(t, { title, owner = {}, task = "", when, why, ask, questions = [], points = [] }) {
  const { faint } = lookOf(t),
    more = questions.length - ASKED;
  const line = (lead, column, words) =>
      h_flex()
        .items_start()
        .child(div().w(column).flex_none().child(lead))
        .child(v_flex().flex_1().min_w(0).children(words)),
    inset = (el) => div().pl(COLUMN).child(el);
  const shown = questions.slice(0, ASKED),
    column = asksColumn(shown);
  return (
    v_flex()
      .gap(10)
      .child(
        cardTop(
          t,
          cardIcon(svg(DOC).size(ICON).text_color(t.muted)),
          title,
          forWhat(t, task, from(t, owner, { when })),
        ),
      )
      .when(Boolean(why), (el) =>
        el.child(inset(cardWords(t, "card-why", "Why you have this", why, { color: t.muted }))),
      )
      // Not when that's only its questions, which say it again with what each recommends.
      .when(saysMore(ask, questions), (el) => el.child(inset(cardWords(t, "card-ask", "Needs you", ask))))
      .when(questions.length > 0, (el) =>
        el.child(
          v_flex()
            .gap(6)
            .children(
              shown.map((one, i) =>
                askLine(t, one, column, (part, said, color) => selectable(`card-${part}-${i}`, said, color)),
              ),
            )
            .when(more > 0, (list) => list.child(inset(div().text_color(faint).child(`and ${more} more`)))),
        ),
      )
      .when(!questions.length && points.length > 0, (el) =>
        el.child(
          v_flex()
            .gap(5)
            .child(inset(div().text_color(t.dim).child("In short")))
            .children(points.map((said, i) => line(point(t), COLUMN, [selectable(`card-point-${i}`, said)]))),
        ),
      )
  );
}
