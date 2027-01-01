// A busy day in Activity, drawn: the day in a few words, the heading of each part of the app, and what stands under a story's title,
// closed and open. shared/stories.js works out what a story is, and activity-page.js draws the row itself.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { kindOf } from "./shared/activity.js";
import { checkMark, choiceRows } from "./shared/decided-view.js";
import { figures } from "./shared/figures.js";
import { clock, count, daysAgo, longDay, momentTip } from "./shared/format.js";
import {
  TEXT,
  lookOf,
  mix,
  typeSize,
  textStyle,
  subheadingLine,
  SUMMARY_TALL,
  LINE_TALL,
  distance,
} from "./shared/look.js";
import { capital } from "./shared/decision.js";
import { lit, more } from "./shared/motion.js";
import { textPx, twoLines, wide, wordLines } from "./shared/lines.js";
import {
  headlineOf,
  eventsOf,
  isAnswer,
  pickedOf,
  shippedAs,
  troubleIn,
  under as underPlace,
} from "./shared/stories.js";
import { withMarks, wrapMarked } from "./shared/found-marks.js";
import { tipOn } from "./shared/tip.js";
import { pretty } from "./shared/pretty.js";

export const UNDER = 18; // A line under a row's title.
const LINE = 20,
  CHECK = 14,
  CHECK_GAP = 6,
  WHO_GAP = 10; // Between a name and what comes after it, as on Home's cards.

// ---- the day

const HEADLINE = typeSize.heading,
  REST = typeSize.summary,
  AHEAD = { next: "Next", you: "Needs you" };
const settled = (words, size, room) => wordLines(words, size, room, 20);
// The day in a few words, as patch notes open: its first sentence as the headline, the rest of them under it, and what's ahead quieter still.
export function dayHeadline(t, { at, now, ...said }, column) {
  const { title, rest } = headlineOf(now),
    ahead = Object.keys(AHEAD).filter((name) => said[name]),
    lead = Math.ceil(Math.max(0, ...ahead.map((name) => textPx(AHEAD[name], TEXT)))) + distance.blocks;
  return v_flex()
    .id(`headline-${at}`)
    .w(column)
    .pb(distance.next)
    .gap(distance.near)
    .child(
      v_flex()
        .text_size(HEADLINE)
        .line_height(subheadingLine)
        .map(textStyle.title)
        .text_color(t.foreground)
        .children(settled(title, HEADLINE, column).map((words) => div().child(words))),
    )
    .when(Boolean(rest), (el) =>
      el.child(
        v_flex()
          .text_size(REST)
          .line_height(SUMMARY_TALL)
          .text_color(mix(t.background, t.foreground, 0.86))
          .children(settled(rest, REST, column).map((words) => div().child(words))),
      ),
    )
    .children(
      ahead.map((name, i) =>
        h_flex()
          .when(i === 0, (el) => el.pt(distance.ends))
          .items_start()
          .text_size(TEXT)
          .line_height(LINE_TALL)
          .child(
            div()
              .w(lead)
              .flex_none()
              .text_color(name === "you" ? t.needs_words : lookOf(t).faint)
              .child(AHEAD[name]),
          )
          .child(div().flex_1().min_w(0).text_color(t.muted).child(pretty(said[name]))),
      ),
    )
    .map(tipOn(t, `headline-${at}`, momentTip(at, { did: "Written" })));
}
export const placeHead = (t, { name, many }, column) =>
  h_flex()
    .w(column)
    .pt(distance.groups)
    .pb(distance.near)
    .gap(distance.next)
    .items_baseline()
    .text_size(typeSize.lead)
    .child(div().map(textStyle.section).text_color(t.foreground).child(name))
    .child(div().text_color(t.dim).child(figures(many, TEXT)));

// ---- a story, closed

// What a search found in the lines under a title (`markFound`), or their words as they are. `line` is for one cut at `room`, `words` for one that wraps.
/** @type {{ line: (text: string, room: number) => any, words: (text: string) => any }} */
const PLAIN = { line: (text) => text, words: (text) => text };
export function markFound(t, spotsOf) {
  const marks = {
    any: false,
    line(text, room) {
      const spots = spotsOf(text);
      if (!spots.length) return text;
      marks.any = true;
      return withMarks(t, text, spots, { size: TEXT, room });
    },
    words(text) {
      const spots = spotsOf(text);
      if (!spots.length) return text;
      marks.any = true;
      return wrapMarked(t, text, spots);
    },
  };
  return marks;
}
const under = () => div().text_size(TEXT).line_height(`${UNDER}px`);
const cut = (el) => el.min_w(0).truncate();
// The first line under a title: whose it is, then what came of it, which goes on under the name where it's longer. `who` is the name as
// { el, px }, or null.
export function quietLine(t, who, words, room, marks = PLAIN) {
  if (!who)
    return words
      ? [
          under()
            .text_color(t.muted)
            .child(marks.words(pretty(words))),
        ]
      : [];
  const { first, rest } = twoLines(words, TEXT, room, who.px + WHO_GAP);
  return [
    h_flex()
      .gap(WHO_GAP)
      .text_size(TEXT)
      .line_height(`${UNDER}px`)
      .child(who.el)
      .when(Boolean(first), (el) =>
        el.child(
          cut(div())
            .text_color(t.muted)
            .child(marks.line(first, room - who.px - WHO_GAP)),
        ),
      ),
    ...(rest ? [under().text_color(t.muted).child(marks.words(rest))] : []),
  ];
}
const line = () => h_flex().gap(CHECK_GAP).items_center().text_size(TEXT).line_height(`${UNDER}px`);
// What was asked, then what was picked, which the eye lands on. Where the two don't fit on a line the pick has its own, so neither is cut
// for the other.
const ASK_GAP = 8;
function pickLines(t, one, asked, room, marks) {
  const { won } = pickedOf(one),
    mark = one.back ? [] : [checkMark(t, true, CHECK, UNDER)];
  if (!won) return [wonLine(t, mark, marks.words(asked))];
  const ask = cut(div()).text_color(lookOf(t).faint).child(marks.line(asked, room)),
    markPx = one.back ? 0 : CHECK + CHECK_GAP;
  if (wide(asked, TEXT) + ASK_GAP + markPx + wide(won, TEXT) > room)
    return [under().child(ask), wonLine(t, mark, marks.words(won))];
  return [
    line()
      .child(ask.mr(ASK_GAP - CHECK_GAP))
      .children(mark)
      .child(div().flex_none().text_color(t.foreground).child(marks.line(won, room))),
  ];
}
// Over as many lines as it takes.
const wonLine = (t, mark, won) =>
  line().items_start().children(mark).child(div().flex_1().min_w(0).text_color(t.foreground).child(won));
// The same under its own question, which is the title: whose it was, the pick, and what that beat.
function answerLines(t, who, one, room, marks) {
  const { won, over } = pickedOf(one),
    mark = one.back ? [] : [checkMark(t, true, CHECK, UNDER)],
    whoPx = who ? who.px + WHO_GAP : 0;
  if (!won) return quietLine(t, who, "", room);
  if (whoPx + CHECK + CHECK_GAP + textPx(won, TEXT) > room)
    return [
      ...quietLine(t, who, "", room),
      wonLine(t, mark, marks.words(won)),
      ...(over
        ? [
            under()
              .pl(mark.length ? CHECK + CHECK_GAP : 0)
              .child(cut(div()).text_color(lookOf(t).faint).child(marks.line(over, room))),
          ]
        : []),
    ];
  return [
    line()
      .children(who ? [who.el.mr(WHO_GAP - CHECK_GAP)] : [])
      .children(mark)
      .child(div().flex_none().text_color(t.foreground).child(marks.line(won, room)))
      .children(
        over
          ? [
              cut(div())
                .flex_1()
                .text_color(lookOf(t).faint)
                .child(marks.line(over, room - whoPx - CHECK - 2 * CHECK_GAP - wide(won, TEXT))),
            ]
          : [],
      ),
  ];
}
const PICKS_MOST = 2;
// `heading` is the place it's under, where it has one, and `room` how wide its lines are. A `slim` one is a title and a time, unless its title leaves out what
// you picked, what you were told, what came of what you asked for, or what still stands wrong.
export function storyUnder(t, story, { who = null, heading = null, room, slim = false, marks = PLAIN }) {
  const { asks, decisions, says } = story,
    alone = decisions.length === 1 && !asks.length && !story.entries.length;
  if (alone) {
    const [{ says, why }] = decisions,
      repeats = says && why && capital(says).startsWith(capital(why.replace(/[\s.\u2026]+$/, ""))); // The pick's own words, cut short.
    return [
      ...answerLines(t, who, decisions[0], room, marks),
      ...(why && !repeats
        ? [
            under()
              .text_color(t.muted)
              .child(marks.words(pretty(why))),
          ]
        : []),
    ];
  }
  const trouble = troubleIn(story),
    wrong =
      trouble && capital(shippedAs(trouble)) !== story.title
        ? [
            line()
              .child(svg(kindOf("wrong").icon).size(CHECK).flex_none().text_color(t.wrong))
              .child(
                cut(div())
                  .text_color(t.foreground)
                  .child(marks.line(shippedAs(trouble), room - CHECK - CHECK_GAP)),
              ),
          ]
        : [];
  if (slim && !isAnswer(story))
    return [...(story.asIs ? quietLine(t, null, capital(says.replace(/\.$/, "")), room) : []), ...wrong];
  // A question asked again has one line, as it was answered last.
  const picks = new Map();
  for (const one of decisions) {
    const asked = underPlace(heading, capital(one.title));
    if (!picks.has(asked)) picks.set(asked, one);
  }
  const also = asks.length > 1 ? `${count(asks.length - 1, "more request")} done` : "",
    came = capital(says.replace(/\.$/, "")),
    both = [came, also].filter(Boolean).join(", and "),
    fits = wide(both, TEXT) + (who ? who.px + WHO_GAP : 0) <= room,
    // What came of it, and how much more there is to it where that fits on the line. An open row lists all of it.
    words = came && !fits ? came : capital(both);
  return [
    ...quietLine(t, who, words, room, marks),
    ...wrong,
    ...[...picks].slice(0, PICKS_MOST).flatMap(([asked, one]) => pickLines(t, one, asked, room, marks)),
    // After the ones it's more than.
    ...(picks.size > PICKS_MOST
      ? [
          under()
            .text_color(lookOf(t).faint)
            .child(count(picks.size - PICKS_MOST, "more pick")),
        ]
      : []),
  ];
}
// What its look comes from.
export const storyKey = ({ title, says, asks, decisions, entries }) =>
  JSON.stringify([
    title,
    says,
    asks.length,
    entries.length,
    decisions.map(({ title, says, pick, note, why, back }) => [title, says, pick, note, why, back]),
  ]);

// ---- a story, open

const WHEN = 58,
  WHEN_GAP = 10;
export const EVENT_IN = WHEN + WHEN_GAP; // How far in what happened starts.
// "Mon" up to six days before the story, then "12/5".
const shortDay = (at, now) => {
  const d = new Date(at);
  return daysAgo(at, now) < 7 ? longDay(at).slice(0, 3) : `${d.getMonth() + 1}/${d.getDate()}`;
};
// What happened, in order: when, what it was, and its words. `under` gives what else goes under one, and one with
// nothing there that isn't the `main` entry can be pressed to read that one instead.
export function storyEvents(t, id, story, main, under, onEntry) {
  const events = eventsOf(story);
  // A day or a time stands beside the first it's true of.
  const whenOf = ({ at }) => (daysAgo(at, story.at) > 0 ? shortDay(at, story.at) : clock(at));
  return v_flex()
    .gap(distance.blocks)
    .children(
      events.map(({ at, what, words, ask, left, decision, entry }, i) => {
        const key = `${id}-event-${i}`,
          told = entry ? under({ entry }) : [],
          other = entry && entry !== main && !told.length;
        const row = (
          other
            ? lit(t, key, h_flex(), { ...more(t) })
                .mx(-distance.side) // Its light reaches past its words, which stay in line with the others.
                .px(distance.side)
                .my(-distance.near)
                .py(distance.near)
                .cursor_pointer()
                .on_click(() => onEntry(entry))
            : h_flex().id(key)
        )
          .gap(WHEN_GAP)
          .items_start()
          .child(
            div()
              .id(`${key}-at`)
              .w(WHEN)
              .flex_none()
              .text_size(TEXT)
              .line_height(`${LINE}px`)
              .text_color(lookOf(t).faint)
              .map(tipOn(t, `${key}-at`, momentTip(at), { within: key }))
              .child(
                i > 0 && whenOf(events[i - 1]) === whenOf(events[i])
                  ? ""
                  : daysAgo(at, story.at) > 0
                    ? whenOf(events[i])
                    : figures(whenOf(events[i]), TEXT),
              ),
          );
        const same = capital(words) === story.title, // Its title, right above.
          outcome = left,
          choices = decision && choiceRows(t, decision, { wide: CHECK, high: LINE, gap: CHECK_GAP, size: TEXT });
        return row.child(
          v_flex()
            .flex_1()
            .min_w(0)
            .gap(distance.set)
            .line_height(`${LINE}px`)
            .child(
              h_flex()
                .gap(distance.icon)
                .items_start()
                .child(
                  div()
                    .flex_none()
                    .text_color(lookOf(t).faint)
                    .child(same && ask ? "You asked for this" : what),
                )
                .when(!same, (el) =>
                  // What came of an ask is what you came to read, so the ask steps back for it.
                  el.child(
                    div()
                      .flex_1()
                      .min_w(0)
                      .text_color(outcome ? t.muted : t.foreground)
                      .child(pretty(words)),
                  ),
                ),
            )
            .children(told)
            .when(Boolean(outcome), (el) => el.child(div().text_color(t.foreground).child(pretty(outcome))))
            .children(ask ? under({ ask }) : [])
            .children(choices ?? [])
            .when(Boolean(decision?.why), (el) =>
              el.child(
                div()
                  .pl(CHECK + CHECK_GAP)
                  .text_color(t.muted)
                  .child(pretty(decision.why)),
              ),
            ),
        );
      }),
    );
}
