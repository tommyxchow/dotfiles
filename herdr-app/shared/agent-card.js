// What a card about one agent says, in the order it's asked: what it's for, what it's doing now, how far it got, then
// what it said last, what it did lately and how full it is. The sidebar's rows open it on hover, and the Home
// page's cards are made of the same parts. `facts` is plain data, so any view can fill it in:
// { id, name, icon, state, says, task, note, steps, time, now, work: [{ icon, color, says, code, counts, url, change }], doing, said, model, context: { percent, says, high },
//   did: [{ id, icon, title, at }] }, and every one but `id` and `name` can be missing.
// `doc` is the one doc its work is written up in, { path, title, says, at }: `says` is where it stands there and `at` when it was saved. A press opens it, after `leaving(cx)`, which takes the card down.
// `code` is the end of what `says` says that's typed as it is, like a branch. `counts` are the lines a change has, drawn before what `says` of them, and `change` what a press on the line shows (open-changes.js), after `leaving(cx)`. `task` is what it's for, `time` which step it's at, since when and for how long, `note` a quiet line under the name, like whose work it is, with the sessions it names in `who` (session-line.js), and `shows` an element of the view's own.
// `footnote` is one quiet line under all of it, like why it says no more.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { namedLines } from "./session-line.js";
import { kindIcon } from "./activity-view.js";
import { lineCounts } from "./figures.js";
import { CODE_TEXT, codeWords } from "./code-font.js";
import { CARD_ROOM, CardParts, tooLong } from "./hover-card.js";
import { textPx } from "./lines.js";
import { ICON, LINE_HIGH, LINE_TALL, TEXT, typeSize, textStyle } from "./look.js";
import { forChat } from "./for-chat.js";
import { fullBar } from "./full-bar.js";
import { called, toldAs } from "./session-name.js";
import { wholeSentences } from "./last-words.js";
import { openDoc } from "./open-page.js";
import { day } from "./format.js";
import { lights, lightsWords } from "./motion.js";
import { openChange } from "./open-changes.js";
import { openPage } from "./outward.js";
import { openPull } from "./open-pull.js";
import { pageArrow } from "./work-rows.js";
import { projectOf } from "./projects.js";
import { copyMark, selectable } from "./select.js";
import { spentLine, spentOf } from "./spent.js";
import { namedSteps } from "./steps-view.js";
import { agentIcon } from "./plays.js";
import { opened, stateColor, stateMark, stateName, stateWords, stepState, timeSaid } from "./work-states.js";
import { pretty } from "./pretty.js";
import { lookOf } from "./look.js";
import { taskWords, whoWords } from "./names.js";
import { besides, breedAt, namesOf, withAnimal } from "./who.js";
import { runsLine } from "./runs-line.js";

// `LEAD` is the size of what an agent is for, a step over the words around it, and `LINE` how tall a line of a card's words is.
export const LINE = LINE_HIGH;
const GAP = 8,
  FOOT_GAP = 4, // Between its lines of facts, as between those of what it used (spent.js), so they read as one group.
  LEAD = typeSize.lead;
// Icons stand in a column of their own, on every card, and all its words start past it. One with no icon at its top has none.
export const COLUMN = ICON + GAP;
const WIDER = 1.06; // A title is semibold, a little wider.
const past = (el, column) => (column ? div().pl(column).child(el) : el);

// A color by the name plain data can carry: a theme color's, or "wrong" for the one trouble has.
export const hueIn = (t, name) => (name === "wrong" ? stateColor(t, "wrong") : t[name]);
// Facts another mod sent as plain data, with this theme's colors: `work` lines have a `hue` and `did` a `kind`.
export const drawn = (t, { work = [], did = [], ...rest }) => ({
  ...rest,
  work: work.map(({ hue, ...one }) => ({ ...one, color: hueIn(t, hue) })),
  did: did.map(({ kind, ...one }) => ({ ...one, icon: kindIcon(t, kind) })),
});
// How it stands, for its card: by name beside its own name, or as a line under it (`when`) that says since when too, where that's known.
// `quiet` is said beside the name of one that gets nowhere (progress.js in tc-side).
export const stands = (state, { quiet = "", ...times }, now = Date.now()) => {
  const when = timeSaid(state, times, now);
  return { says: quiet || (when ? null : stateName(state)), when };
};
// The same for one agent as the sidebar shares it (home-data.js). `said` is its last words, where the view has them.
export const cardFacts = (
  t,
  {
    address,
    name,
    app,
    state,
    wrong,
    says,
    task,
    steps,
    time,
    model,
    work,
    context,
    did,
    since,
    worked,
    shippedAt,
    sleeps,
    finished,
    doc,
    quiet,
  },
  said,
  moving = (_move) => null, // What `cards.moving(id)` gives, for the animal to do its move as the card comes up.
) => ({
  id: address,
  name,
  icon: app && agentIcon(t, withAnimal(app, address), { state, since, sleeps, finished }, moving),
  state,
  ...stands(state, { since, worked, shippedAt, quiet: state === "working" ? quiet : "" }),
  task,
  steps,
  time,
  model,
  now: stepState(state, wrong),
  doing: says,
  doc,
  said,
  ...drawn(t, { work, context, did }),
});
// What it said without the question at its end, which the card has over it already. A program's own line for that starts with a small letter where
// this has a capital, and may go without the full stop.
const without = (said, asked) => {
  const end = asked?.replace(/[.…\s]+$/, "").toLowerCase(),
    all = said.replace(/[.…\s]+$/, "");
  if (!end || !all.toLowerCase().endsWith(end)) return said;
  const rest = all.slice(0, -end.length).trimEnd();
  return !rest || /[.!?:]$/.test(rest) ? rest : said; // Only a whole sentence.
};
// An icon beside words that can take a few lines stands by the first of them.
const onLine = (el) => h_flex().h(LINE).flex_none().items_center().child(el);
const label = (t, words) => div().text_color(t.dim).child(words);

// What it's for leads where that's known, with whose it is small above it, since that's what tells one agent from the
// next to someone who doesn't follow them. Without it the name leads.
export const goalOf = ({ task, name }) =>
  task && ![name, called(name)].some((own) => own.trim().toLowerCase() === task.trim().toLowerCase()) ? task : null;
// In a card that opens, `picks` lets the words be selected, and its project is always said, since the row it opens from can leave that out. A card on the page is one button, which that would take the press from.
export function cardHead(
  t,
  { id, name, icon, state = null, says = null, when = null, task = null, note = null, who = [], steps = null },
  picks = false,
) {
  // The steps under it have its mark on the one it's at, and one agent has one ring on a card too.
  const mark = steps ? null : stateMark(t, state);
  const goal = goalOf({ task, name }),
    column = icon ? COLUMN : 0,
    { lead, quiet, isTurned } = namesOf(name, id),
    beside = besides(
      isTurned ? null : picks ? breedAt(id) : quiet,
      picks ? projectOf({ address: id, name }) : null,
      true,
    ),
    under = isTurned ? (goal ?? quiet) : goal,
    words = (what, said, color) => (picks ? selectable(`card-${what}-${id}`, said, color) : pretty(said));
  return v_flex()
    .id(`card-head-${id}`)
    .gap(2)
    .child(
      h_flex()
        .gap(GAP)
        .items_start()
        // By the first line of a name that takes a few.
        .when(column > 0, (el) => el.child(onLine(icon)))
        .child(
          div()
            .flex_1()
            .min_w(0)
            .map((el) =>
              // Its task and who does it, a step under what it's for, or as the title where nothing says that. On the next line where there's no room.
              el
                .flex()
                .flex_wrap()
                .gap_x(6)
                .child(
                  // Or a long one is one line past the card's edge.
                  div()
                    .min_w(0)
                    .max_w_full()
                    .map((e) => (goal && !isTurned ? taskWords(t, e, { under: true }) : e.map(textStyle.title)))
                    .child(words("name", lead, goal && !isTurned ? t.muted : null)),
                )
                .when(Boolean(beside), (el) =>
                  el.child(whoWords(t, div()).child(words("beside", beside, lookOf(t).faint))),
                ),
            ),
        )
        .when(Boolean(says), (el) =>
          el.child(
            h_flex()
              .flex_none()
              .gap(6)
              .items_center()
              .text_color(stateWords(t, state, t.muted))
              .children([mark, div().child(says)].filter(Boolean)),
          ),
        ),
    )
    .when(Boolean(under), (el) =>
      el.child(div().pl(column).text_size(LEAD).when(!isTurned, textStyle.title).child(words("goal", under))),
    )
    .when(Boolean(when), (el) =>
      el.child(
        h_flex()
          .id(`card-when-${id}`)
          .pl(column)
          .gap(6)
          .items_start()
          .text_color(stateWords(t, state, t.muted))
          // One at rest has no mark, and Herdr draws nothing of a card with an empty child in it.
          .children([mark].filter(Boolean).map((one) => onLine(one)))
          .child(div().flex_1().min_w(0).child(pretty(when))),
      ),
    )
    .when(Boolean(note), (el) =>
      el.child(
        div()
          .pl(column)
          .text_color(t.muted)
          .child(who.length ? namedLines(t, note, who) : words("note", note, t.muted)),
      ),
    );
}

// How full it is, right under what it used, whose bar is alike, and then what runs it. Each has a line of its own: side by side a long model
// was cut. One too long for a line goes on.
export const cardMeter = (t, { id, context, model }) =>
  v_flex()
    .id(`card-meter-${id}`)
    .gap(FOOT_GAP)
    .text_color(t.dim)
    .when(Boolean(context), (el) =>
      el.child(
        h_flex()
          .h(LINE)
          .gap(GAP)
          .items_center()
          .child(fullBar(t, context))
          .child(
            div()
              .flex_none()
              .when(context.high, (words) => words.text_color(t.nearly_full_words))
              .child(context.says),
          ),
      ),
    )
    .when(Boolean(model), (el) => el.child(runsLine(t, `card-model-${id}`, model, true)));

// What its one line is, by its state. The head says that one needs you, so what it asks stands on its own.
const DOING = { blocked: "", working: "Now", waiting: "Now" };
// `id` is its own within the card. With `copies`, a button at the end of the title's line copies that. It's there while the pointer is on
// these words, and while it says it did. It lies over them, so nothing moves as it comes and Herdr shows it without a draw of the view.
export const cardWords = (t, id, title, words, { color = t.foreground, copies = null } = {}) =>
  v_flex()
    .relative()
    .when(Boolean(title), (el) => el.child(label(t, title)))
    .child(selectable(id, words, color))
    .when(Boolean(copies), (el) =>
      el.child(
        div()
          .id(`${id}-over`)
          .absolute()
          .inset_0()
          .opacity(t.motion?.copied === `${id}-copy` ? 1 : 0)
          .hover((s) => s.opacity(1))
          .child(
            h_flex()
              .absolute()
              .top(0)
              .right(-4) // Copy's glyph ends where the card's lines do.
              .h(LINE)
              .items_center()
              .children(copyMark(t, `${id}-copy`, copies)),
          ),
      ),
    );

// Each part of a branch up to a slash or a dash is its own, so a long one goes on to the next line there, each as tall as the
// card's own lines (hover-card.js).
function withCode({ says, code }) {
  if (!code || !says.endsWith(code)) return pretty(says);
  const inCode = codeWords(),
    lead = says.slice(0, -code.length).trimEnd();
  return h_flex()
    .flex_wrap()
    .items_baseline()
    .children(lead ? [div().flex_none().child(`${lead}\u00a0`)] : [])
    .children(
      code
        .match(/[^/-]*[/-]?/g)
        .filter(Boolean)
        .map((part) => div().max_w("100%").map(inCode).line_height(LINE_TALL).child(part)),
    );
}

// Its doc: where the work stands in the doc's own words, and when that was saved. Its title is left out where the card's head has said it.
const DOC_CORNER = 6,
  DOC_X = 6,
  DOC_Y = 4;
const ARROW = 12;
function docPart(t, { id, name, task, doc, leaving = (_cx) => {} }) {
  const { path, title, says, at } = doc,
    same = (words) => words?.trim().toLowerCase() === title.trim().toLowerCase(),
    named = !same(task) && !same(name),
    part = `agent-doc-${id}`;
  return h_flex()
    .id(part)
    .mx(-DOC_X)
    .px(DOC_X)
    .py(DOC_Y)
    .gap(GAP)
    .items_start()
    .rounded(DOC_CORNER)
    .cursor_pointer()
    .map(lights(t, part, { radius: DOC_CORNER }))
    .on_click((_e, cx) => {
      cx.stop_propagation();
      leaving(cx);
      openDoc(path);
    })
    .child(
      h_flex()
        .h(LINE)
        .flex_none()
        .items_center()
        .child(svg("mods/tc-docs/file-text.svg").size(ICON).text_color(t.muted)),
    )
    .child(
      v_flex()
        .flex_1()
        .min_w(0)
        // The time stands on the first line, and the second has the card's whole width.
        .child(
          h_flex()
            .gap(GAP)
            .items_start()
            .child(
              div()
                .flex_1()
                .min_w(0)
                .child(pretty(named ? title : says || "Its doc")),
            )
            .when(Boolean(at), (el) => el.child(div().flex_none().text_color(t.dim).child(day(at))))
            // It goes somewhere, which the card's other lines don't.
            .child(
              h_flex()
                .h(LINE)
                .flex_none()
                .items_center()
                .child(svg("mods/tc-docs/arrow-right.svg").size(ARROW).text_color(t.dim)),
            ),
        )
        .when(Boolean(named && says), (el) => el.child(div().text_color(t.muted).child(pretty(says)))),
    );
}

// Whether a card would say more than the name and the state its row or tab shows already. One that wouldn't doesn't open (Tommy, 12/31).
const PARTS = ["steps", "doing", "doc", "said", "context", "shows"];
const isFull = (facts) =>
  PARTS.some((part) => facts[part]) || facts.work?.length > 0 || facts.did?.length > 0 || Boolean(spentOf(facts.id));
export const saysMore = (facts) =>
  isFull(facts) || ["when", "note", "model", "footnote"].some((part) => facts[part]) || goalOf(facts) !== null;
// How wide the longest line of a card with nothing but a few words is, or null for one with sentences, steps or a chart, which takes all of its width.
function wordsPx({ id, name, icon, state, says, when, note, model, footnote, ...rest }) {
  if (isFull({ id, ...rest }) || model || footnote || goalOf({ name, task: rest.task })) return null;
  const { lead, quiet, isTurned } = namesOf(name, id),
    beside = besides(isTurned ? null : breedAt(id), projectOf({ address: id, name }), true),
    mark = stateName(state) ? ICON + 6 : 0,
    head =
      textPx(lead, TEXT) * WIDER +
      (beside ? 6 + textPx(beside, TEXT) : 0) +
      (says ? GAP + mark + textPx(says, TEXT) : 0);
  const lines = [
    head,
    isTurned ? textPx(quiet, LEAD) : 0,
    when ? mark + textPx(when, TEXT) : 0,
    note ? textPx(note, TEXT) : 0,
  ];
  return (icon ? COLUMN : 0) + Math.max(...lines);
}
export function agentCard(theme, facts) {
  const t = opened(theme); // Or what turns on the row under it would stand still here.
  const {
    id,
    name,
    state,
    steps,
    time,
    now,
    work = [],
    doing,
    doc,
    said,
    model,
    context,
    did = [],
    shows,
    footnote,
    leaving = () => {},
    room = CARD_ROOM,
  } = facts;
  const column = facts.icon ? COLUMN : 0,
    wide = room - column;
  const saying = said && without(said, doing),
    spent = spentLine(t, id, wide),
    full = (context || model) && cardMeter(t, facts),
    foot = [spent, full, footnote && label(t, pretty(footnote))].filter(Boolean);
  // Who it is stays at the top, and what it used and how full it is at the foot, while the rest scrolls.
  return new CardParts({
    top: cardHead(t, facts, true),
    words: wordsPx(facts),
    long: tooLong(goalOf(facts) ?? called(name, id), LEAD, wide),
    foot: foot.length > 0 && past(v_flex().gap(FOOT_GAP).children(foot), column),
    body: [
      doc && docPart(t, facts),
      doing && past(cardWords(t, `card-doing-${id}`, DOING[state] ?? "Status", doing), column),
      steps &&
        v_flex()
          .pl(column)
          .gap(2) // With the steps' own 2, half of what's between two parts, so the line reads as theirs.
          .children(
            [
              time && div().id(`time-${id}`).text_color(t.muted).child(pretty(time)),
              namedSteps(t, id, steps, now, wide),
            ].filter(Boolean),
          ),
      work.length > 0 &&
        v_flex()
          .gap(2)
          .children(
            work.map((one, i) =>
              h_flex()
                .id(`fact-${id}-${one.id ?? i}`)
                .gap(GAP)
                .items_start() // By the first line of one that takes two.
                .when(Boolean(one.url || one.change), (el) =>
                  el.map(lightsWords(t, `fact-${id}-${one.id ?? i}`, { x: DOC_X })).on_click((_e, cx) => {
                    if (one.url) {
                      if (!openPull(one.url, { target: id })) return openPage(one.url, cx);
                      return leaving(cx);
                    }
                    leaving(cx);
                    openChange(one.change);
                  }),
                )
                .child(onLine(svg(one.icon).size(ICON).text_color(one.color)))
                .when(Boolean(one.counts), (el) => el.child(lineCounts(t, one.counts, TEXT)))
                .child(
                  div()
                    .flex_1()
                    .min_w(0)
                    .when(Boolean(one.counts), (el) => el.text_color(t.muted))
                    .child(withCode(one)),
                )
                .children(one.url ? [onLine(pageArrow(t, { id: `fact-${id}-${one.id ?? i}`, url: one.url }))] : []),
            ),
          ),
      saying &&
        past(
          cardWords(t, `card-said-${id}`, "Last said", wholeSentences(saying), {
            copies: forChat(said, `${toldAs(name, id)} (${id}), the last thing it said`),
          }),
          column,
        ),
      did.length > 0 &&
        v_flex()
          .gap(2)
          .child(past(label(t, "Lately"), column))
          .children(
            did.map((one) =>
              h_flex()
                .id(`did-${id}-${one.id}`)
                .gap(GAP)
                .items_start() // By the first line of one that takes a few.
                .child(onLine(one.icon))
                .child(div().flex_1().min_w(0).child(pretty(one.title)))
                .child(div().flex_none().text_color(t.dim).child(one.at)),
            ),
          ),
      shows, // A picture of the work, as wide as the card.
    ],
  });
}
