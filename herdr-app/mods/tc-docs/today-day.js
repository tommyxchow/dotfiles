// A whole day on Today's front page, read down in one go like a year in review: a few big things, each set its own way, a number or two with room
// around them, and everything else behind one line that opens in place. Space and the size of the type tell things apart, never a line, a box or a
// column. What's big, which part of a picture is shown and which row a thing is in are worked out in shared/recap.js, and this only draws it.

import { h_flex, v_flex } from "gpui-base";
import { div, svg } from "gpui-kit";
import { DAY_KINDS, linesIn, moreIn } from "./shared/day-told.js";
import { MOST, ROWS, aboutOf, biggestOf, clearOf, goesOn, isClear, numbersOf, setOut } from "./shared/recap.js";
import { TEXT, textStyle, typeSize, tallAt, LEAD_TALL, LINE_TALL, SUMMARY_TALL } from "./shared/look.js";
import { capital } from "./shared/decision.js";
import { clock } from "./shared/format.js";
import { wordLines } from "./shared/lines.js";
import { isVideo } from "./shared/markdown.js";
import { foldArrow, lightsWords } from "./shared/motion.js";
import { pretty } from "./shared/pretty.js";
import { curly } from "./shared/quotes.js";
import { STARTS, headlineIn, seenOf } from "./shared/today-front.js";
import { hung, textButton } from "./shared/buttons.js";
import { titled } from "./shared/page.js";

const GAP = 24, // Between two side by side,
  BESIDE = 48, // and between a picture and the words beside it.
  STACKS = 640, // Narrower than this, what stands side by side goes one under another.
  AIR = 72, // Between two rows, and around the numbers half as much again.
  AIR_NARROW = 48,
  LARGE = 0.58, // How much of the page a picture with words beside it takes.
  VIDEO = 16 / 9,
  UNREAD = [1600, 900], // What a picture is taken for until its size is known.
  FEW = 3, // Fewer things than this stay in sight, since a fold would take as much room.
  READS = 720; // As wide as a line is read at.
const FOLD = "day-more",
  OPENED = "today.day-open"; // The day whose rest you opened.
const set = (words) => pretty(curly(words));
// Every title here is in the reading font's light one, whatever its size, so they're one voice.
const setAt = (px) =>
  titled(typeSize.title)(div())
    .text_size(px)
    .line_height(px > typeSize.title ? 1.1 : 1.25);
const clamp = (least, n, most) => Math.max(least, Math.min(n, most));

const isOpened = (day) => localStorage.getItem(OPENED) === day;
export function turnOpen(day) {
  if (isOpened(day)) localStorage.removeItem(OPENED);
  else localStorage.setItem(OPENED, day);
  return isOpened(day);
}

// ---- what's told

const NOTHING = { groups: [], counts: {} };
// The day in the parts it's drawn in: `own` is what the headline is about, whose picture goes under it, `wrong` what still is, `big` the things told
// by themselves and `rest` the others, by what they're about. `lead` is the story whose title the headline is, if it's one's, `first` those of the
// night, which come before the day's own, and `said` what's told somewhere else on the page, each { line, title, link }. Two can have the same words, or
// the same doc, so each of those is one line of the day and never all that look like it.
export function dayParts(day, { head, lead = null, first = [], said = [] }) {
  const { groups } = day ?? NOTHING,
    all = groups.flatMap(({ lines }) => lines),
    wrong = all.filter(({ kind }) => kind === "wrong"),
    gone = new Set(wrong),
    take = (its) => {
      const free = all.filter((one) => !gone.has(one)),
        linked = free.filter(({ link, title }) => link && link === its.link && goesOn(its.title, title)),
        found =
          free.find(({ id }) => id && id === its.line) ??
          free.find(({ title }) => title === its.title) ??
          (linked.length === 1 ? linked[0] : null);
      if (found) gone.add(found);
      return found;
    },
    line = lead && take(lead);
  for (const its of said) take(its);
  const about = lead ?? (head.isOwn ? aboutOf(head.title, all) : null),
    own = about && clearOf(about.picture) ? { ...about, isTold: Boolean(lead) } : null,
    without = (gone) =>
      groups
        .map((group) => ({ ...group, lines: group.lines.filter((one) => !gone.has(one)) }))
        .filter(({ lines }) => lines.length),
    before = first.filter((one) => !own || lead || (one.line !== about.id && one.title !== about.title));
  if (own && !line) gone.add(about);
  const big = [...before, ...biggestOf(without(gone))].slice(0, Math.max(before.length, MOST));
  // The large number is all of the day, as its counts are, also what's only in Activity.
  const { more = 0 } = day ?? NOTHING;
  return { own, wrong, big, rest: without(new Set([...gone, ...big])), all: linesIn(day ?? NOTHING) + more, more };
}

// ---- the big things

// The part of a picture that's shown, [wide, high], or null for one told in words.
const sizeOf = ({ picture }) => {
  const its = seenOf(picture, true);
  if (!its || !isClear(picture)) return null;
  return its.view?.slice(2) ?? its.size ?? UNREAD;
};
const shapeOf = (one) => {
  const size = sizeOf(one);
  return size && size[0] / size[1];
};
const quiet = (t, words, px = typeSize.summary) =>
  div().text_size(px).line_height(tallAt(px)).text_color(t.muted).child(set(words));
const within = (words, px, room, most) => wordLines(words, px, room, most).join(" ");
// Its words: a title as large as its row, and what else there is to know under it. A long title gives its first thought, and the rest goes under. Of
// a question the answer is the news.
function wordsOf(page, on, one, { px, wide, id }) {
  const { t } = on,
    isAsked = Boolean(one.says) && (one.asked === true || /\?$/.test(one.title)),
    [head, more] = isAsked ? [one.says, one.title] : [one.title, one.says],
    its = headlineIn(head) ?? { title: head, rest: "" },
    under = [typeof one.asked === "string" && one.asked, its.rest, more].filter(Boolean).join(" ");
  return page.words(
    on,
    `front-story-${id}`,
    { id: one.id, link: one.web ?? one.link },
    v_flex()
      .gap(px >= typeSize.title ? 10 : 8)
      .max_w(wide)
      .child(
        setAt(px)
          .text_color(t.foreground)
          .child(set(within(its.title, px, wide, 5))),
      )
      .children(under ? [quiet(t, within(under, typeSize.summary, wide, 3))] : []),
  );
}
const shotOf = (page, on, one, id, wide, high) => {
  const its = seenOf(one.picture, true),
    drawn = its && page.picture(on, id, its, one.title, wide, Math.round(high), wide < on.room);
  return drawn ?? null;
};
// As tall as a picture as wide as the page gets, so the next thing starts in the same view.
const highest = (height) => clamp(280, height * 0.45, 500);
// How tall a picture is in a row `wide`, so all of its width shows and nothing stands on an empty ground.
const tallOf = (one, wide, least, most) => clamp(least, wide / (shapeOf(one) ?? VIDEO), most);

const DRAWS = {
  // As wide as the page. The words come first, so it's plain that it isn't the headline's.
  wide(page, on, [one], { id }) {
    const { room, height } = on;
    return v_flex()
      .gap(20)
      .child(wordsOf(page, on, one, { px: typeSize.title, wide: Math.min(room, READS), id }))
      .children([shotOf(page, on, one, id, room, tallOf(one, room, 160, highest(height)))].filter(Boolean));
  },
  // Two of one height, so their words start on one line.
  pair(page, on, some, { id }) {
    const wide = Math.floor((on.room - GAP) / 2),
      high = Math.min(...some.map((one) => tallOf(one, wide, 170, wide * 0.6)));
    return h_flex()
      .items_start()
      .gap(GAP)
      .children(
        some.map((one, i) =>
          v_flex()
            .w(wide)
            .flex_none()
            .gap(12)
            .children([shotOf(page, on, one, `${id}-${i}`, wide, high)].filter(Boolean))
            .child(wordsOf(page, on, one, { px: typeSize.shortTitle, wide, id: `${id}-${i}` })),
        ),
      );
  },
  beside(page, on, [one], { id, isTurned }) {
    const wide = Math.round(on.room * LARGE),
      shot = shotOf(page, on, one, id, wide, tallOf(one, wide, 140, wide * 0.58)),
      words = div()
        .flex_1()
        .min_w(0)
        .child(
          wordsOf(page, on, one, {
            px: on.room >= 900 ? typeSize.title : typeSize.shortTitle,
            wide: on.room - wide - BESIDE,
            id,
          }),
        ),
      both = shot ? [shot, words] : [words];
    return h_flex()
      .items_center()
      .gap(BESIDE)
      .children(isTurned ? both.toReversed() : both);
  },
  told(page, on, some, { id }) {
    const wide = some.length > 1 ? Math.floor((on.room - GAP) / 2) : Math.min(on.room, READS);
    return h_flex()
      .items_start()
      .gap(GAP)
      .children(
        some.map((one, i) =>
          div()
            .w(wide)
            .flex_none()
            .child(wordsOf(page, on, one, { px: typeSize.shortTitle, wide: wide - 24, id: `${id}-${i}` })),
        ),
      );
  },
};
// On a narrow page each is its picture over its words, whatever row it's from.
function stacked(page, on, some, { id }) {
  return v_flex()
    .gap(AIR_NARROW)
    .children(
      some.map((one, i) =>
        v_flex()
          .gap(12)
          .children(
            shapeOf(one)
              ? [shotOf(page, on, one, `${id}-${i}`, on.room, tallOf(one, on.room, 120, on.room))].filter(Boolean)
              : [],
          )
          .child(wordsOf(page, on, one, { px: typeSize.shortTitle, wide: on.room, id: `${id}-${i}` })),
      ),
    );
}
// A number as large as the headline's own words, over what it counts.
function numbers({ t, room }, all) {
  const isNarrow = room < STACKS;
  return h_flex()
    .id("day-numbers")
    .items_start()
    .gap(GAP)
    .py(isNarrow ? 0 : AIR / 4)
    .children(
      all.map(({ n, says }) =>
        v_flex()
          .w(Math.floor((room - GAP) / 2))
          .flex_none()
          .gap(4)
          .child(
            setAt(isNarrow ? typeSize.front : typeSize.number)
              .line_height(1)
              .text_color(t.foreground)
              .child(n.toLocaleString("en-US")),
          )
          .child(quiet(t, says, typeSize.intro)),
      ),
    );
}

// The rows of the big things for the page (`order` in today-front.js), each { id, guess, gap, pictures, el }.
export function bigRows(page, on, { own, big, all }, counts) {
  const { t, room, phase, height } = on,
    isNarrow = room < STACKS,
    air = isNarrow ? AIR_NARROW : AIR,
    count = numbersOf({
      all,
      counts,
      kinds: DAY_KINDS,
      when: phase === "past" ? "that day" : "today",
      isCounted: Boolean(on.head.counts),
    }),
    srcs = (some) => some.flatMap((one) => page.srcs(t, seenOf(one.picture, true)).slice(-1)),
    // Under the headline's own picture the next is of another size.
    [wide, ...after] = ROWS,
    rows = setOut(big, sizeOf, own ? [...after, wide] : ROWS).filter(({ id }) => id !== "numbers" || count.length);
  const its = rows.map(({ id: kind, of, isTurned }, i) => {
    const id = `${kind}-${i}`;
    return {
      id: kind === "numbers" ? "numbers" : `big-${id}`,
      guess: kind === "numbers" ? 130 : kind === "told" ? 90 : kind === "wide" ? 560 : 400,
      gap: air,
      pictures: srcs(of),
      el: () =>
        kind === "numbers" ? numbers(on, count) : (isNarrow ? stacked : DRAWS[kind])(page, on, of, { id, isTurned }),
    };
  });
  if (!own) return its;
  const picture = seenOf(own.picture),
    [across, high] = picture.view?.slice(2) ?? picture.size ?? [VIDEO, 1],
    tall = Math.round(clamp(160, (room * high) / across, highest(height))),
    isPlayed = isVideo(picture.src);
  return [
    {
      id: "own",
      guess: tall + 40,
      gap: isNarrow ? 24 : 40,
      pictures: isPlayed ? page.srcs(t, picture) : page.srcs(t, picture).slice(-1),
      el: () => {
        const player = isPlayed && page.asked.has(picture.src) ? on.pair(picture, room, "own") : null;
        const drawn = player
          ? div().my(-12).child(player)
          : page.picture(on, "own", picture, own.title, room, tall, false);
        if (drawn && !player) on.filled({ wide: room, high: tall }, "own");
        return v_flex()
          .gap(10)
          .children(drawn ? [drawn] : [])
          .children(
            own.isTold
              ? []
              : [
                  page.words(
                    on,
                    "front-story-own",
                    { id: own.id, link: own.web ?? own.link },
                    quiet(t, own.title).max_w(READS).self_start(),
                  ),
                ],
          );
      },
    },
    ...its,
  ];
}

// ---- the rest

const LINE = 38, // How tall the line over the rest is.
  LEAST_LINE = 22; // And one of those behind it, at the least.

// The first `most` lines of these groups.
function firstOf(groups, most) {
  const some = [];
  for (const group of groups) {
    if (most <= 0) break;
    some.push({ ...group, lines: group.lines.slice(0, most) });
    most -= group.lines.length;
  }
  return some;
}
const KIND = { fixed: "Fixed", read: "Looked into", built: "Waiting to merge" };
const noteOf = (one) => one.note ?? KIND[one.kind];
// One of the rest: its words and, more quietly, how it stands. A decision has its question first.
function smallLine(page, on, one, id) {
  const { t } = on;
  return page.words(
    on,
    id,
    { id: one.id, link: one.web ?? one.link },
    v_flex()
      .gap(1)
      .children(one.asked ? [quiet(t, one.asked, typeSize.lead)] : [])
      .child(div().text_size(typeSize.lead).line_height(LEAD_TALL).text_color(t.foreground).child(set(one.title)))
      .children(noteOf(one) ? [quiet(t, noteOf(one), TEXT)] : []),
  );
}
const named = (t, name) =>
  div().text_size(TEXT).line_height(LINE_TALL).map(textStyle.name).text_color(t.foreground).child(name);
// Everything that isn't one of the big things, behind one line that says how much it is. `blocks` are what else goes there, each { name, el(wide) },
// and `many` how many there are of those under way.
// Under it is the way to what Activity alone has, `more` of them.
export function restRow(page, on, { rest, big, own, more }, { blocks, many, of, moved }) {
  const { t, room, phase } = on,
    lines = rest.reduce((sum, { lines }) => sum + lines.length, 0),
    left = moved + lines,
    isFolded = (big.length > 0 || Boolean(own)) && left + many >= FEW,
    open = !isFolded || isOpened(of),
    wide = Math.min(room, READS),
    beyond = moreIn({ more });
  if (!left && !blocks.length && !beyond) return null;
  const says = [
    left &&
      `${left.toLocaleString("en-US")} more ${left === 1 ? "thing" : "things"} ${phase === "past" ? "that day" : "today"}`,
    many && `${many} under way`,
  ]
    .filter(Boolean)
    .join(", and ");
  // While it opens or closes only what's in sight is drawn and moves, or a long day would start late and rush by.
  const all = () => {
    const most = t.motion.folds.has(FOLD) ? Math.ceil(page.under("rest", LINE) / LEAST_LINE) : Infinity,
      some = firstOf(rest, most);
    return [
      v_flex()
        .w(wide)
        .gap(32)
        .when(isFolded, (el) => el.pt(28))
        .children(
          some.map(({ name, lines }) =>
            v_flex()
              .gap(2)
              .children(name ? [named(t, name).pb(2)] : [])
              .children(lines.map((one, i) => smallLine(page, on, one, `front-small-${name || "all"}-${i}`))),
          ),
        )
        .children(
          lines < most ? blocks.map(({ name, el }) => v_flex().gap(6).child(named(t, name)).child(el(wide))) : [],
        ),
    ];
  };
  const activity = beyond
    ? [
        hung(textButton("front-beyond", beyond, t, on.activity, null, true))
          .self_start()
          .when(left > 0 || blocks.length > 0, (el) => el.mt(20)),
      ]
    : [];
  return {
    id: "rest",
    guess: (open ? 40 + left * 34 : 40) + (beyond ? LINE : 0),
    gap: AIR_NARROW,
    pictures: [],
    el: () =>
      !isFolded
        ? v_flex()
            .children(left || blocks.length ? all() : [])
            .children(activity)
        : v_flex()
            .child(
              // Most of the day is behind it, so it's as large as a title and not one more sentence.
              setAt(typeSize.shortTitle)
                .id(FOLD)
                .flex()
                .self_start()
                .items_center()
                .gap(8)
                .text_color(t.foreground)
                .map(lightsWords(t, FOLD, { x: 8, y: 4 }))
                .on_click((_e, cx) => {
                  t.motion.rooms.set(FOLD, page.under("rest", LINE));
                  t.motion.fold(FOLD, turnOpen(of), cx);
                  cx.notify();
                })
                .child(div().min_w(0).child(pretty(says)))
                .child(foldArrow(t, FOLD, open)),
            )
            .children(t.motion.folded(FOLD, open, all))
            .children(activity),
  };
}
// What was decided for you, each with the way to change it. The day has them too, so there they're left out.
export const madeBlock = (page, on, made) =>
  made.length
    ? [
        {
          name: "Decided for you",
          el: () =>
            v_flex()
              .id("front-decided")
              .children(
                made.map((one, i) =>
                  h_flex()
                    .id(`front-made-${i}`)
                    .items_center()
                    .gap(16)
                    .child(
                      v_flex()
                        .flex_1()
                        .min_w(0)
                        .py(5)
                        .children(one.says ? [quiet(on.t, one.title, typeSize.lead)] : [])
                        .child(
                          div()
                            .text_size(typeSize.lead)
                            .line_height(LEAD_TALL)
                            .text_color(on.t.foreground)
                            .child(set(one.says || one.title)),
                        ),
                    )
                    // Off HQ's list since, so only its doc has it.
                    .children(
                      one.gone && !one.path
                        ? []
                        : [
                            textButton(
                              `front-change-${i}`,
                              one.gone ? "Open" : "Change",
                              on.t,
                              (cx) => on.change(one, cx),
                              null,
                              true,
                            ).flex_none(),
                          ],
                    ),
                ),
              ),
        },
      ]
    : [];

// ---- its top and its end

// What's next, told as the big things are: the goal, and its steps under it.
export const nextRow = (page, on, { goal, steps }) => ({
  id: "tomorrow",
  guess: 160,
  gap: on.room < STACKS ? AIR_NARROW : AIR,
  pictures: [],
  el: () =>
    v_flex()
      .gap(10)
      .child(quiet(on.t, "Tomorrow", TEXT))
      .children(
        goal
          ? [
              setAt(typeSize.title)
                .max_w(READS)
                .text_color(on.t.foreground)
                .child(set(goal.replace(/\.$/, ""))),
            ]
          : [],
      )
      .children(
        steps.length
          ? [
              page.rows(
                on,
                "tomorrow",
                steps.map((one) => ({ ...one, says: capital(one.says) })),
              ),
            ]
          : [],
      ),
});
// What's still wrong, right under the headline, so it's never behind the fold line.
export const wrongLines = (page, on, wrong) =>
  v_flex()
    .pt(20)
    .gap(2)
    .children(
      wrong.map((one, i) =>
        page.words(
          on,
          `front-wrong-${i}`,
          { id: one.id, link: one.web ?? one.link },
          v_flex()
            .max_w(READS)
            .child(
              div()
                .text_size(typeSize.summary)
                .line_height(SUMMARY_TALL)
                .text_color(on.t.wrong)
                .child(set(`Still wrong: ${one.title}`)),
            )
            .children(one.says ? [quiet(on.t, one.says, typeSize.lead)] : []),
        ),
      ),
    );
// The day's last words, once it's late or over: from its first change to its last, by `went` as minutes into it. `title` is the page's, with its weekday.
export function endRow({ t, room, phase }, went, title) {
  const [day] = /\b\w+day\b(?=, )/.exec(title.replace(/^Today, /, "")) ?? [];
  if ((phase !== "past" && phase !== "night") || went.length < 2 || !day) return null;
  const at = (minutes) => clock(new Date(2000, 0, 1, STARTS, minutes).getTime()),
    from = `from the first change at ${at(went[0][0])} to the last at ${at(went.at(-1)[0])}.`;
  return {
    id: "end",
    guess: 80,
    gap: AIR,
    pictures: [],
    el: () =>
      setAt(room < STACKS ? typeSize.shortTitle : typeSize.title)
        .max_w(READS)
        .text_color(t.muted)
        .child(set(`${phase === "past" ? "That was" : "That’s"} ${day}, ${from}`)),
  };
}
export const homeArrow = (t) => svg("mods/tc-docs/arrow-right.svg").size(12).flex_none().text_color(t.muted);
