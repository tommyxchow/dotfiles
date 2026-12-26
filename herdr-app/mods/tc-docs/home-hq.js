// The five steps (steps.js) as one line across a card, which is all Home has of the agents: every session stands at the step its work is at,
// doing what its animal does, its whole name under it and what it's doing under that, and walks on when the work does. HQ stands at its
// head. Pressing one goes to it, and resting on it opens the card with the rest. Nobody is left out: a step too full for one line stands in
// rows, and in a narrow pane the steps wrap like words.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { WALK, character } from "./characters.js";
import { menuOf, openedCard } from "./home-opened.js";
import { goTo } from "./home-parts.js";
import { AGENT_X, AGENT_Y, GOAL, SMALL, WALKER, walkerOf } from "./home-style.js";
import { appIcon } from "./shared/app-icon.js";
import { hasMark } from "./shared/program-mark.js";
import { bodyOf, overhead, poseOf, reaches, reporterOf, signAt } from "./shared/figure.js";
import { isHq } from "./shared/hq.js";
import { textPx, wordLines } from "./shared/lines.js";
import { lookOf } from "./shared/look.js";
import { HELD, isStill, lifted, lit } from "./shared/motion.js";
import { terminals } from "./shared/one-read.js";
import { STEPS, nameOf } from "./shared/steps.js";
import { NAME_WIDER, taskWords } from "./shared/names.js";
import { namesOf, wearsAt } from "./shared/who.js";
import { stateMark } from "./shared/work-states.js";

// HQ's own size, the room it has at the line's head, and how far that is from the first step.
const BIG = 36,
  RAISED = 7, // How far the middle of its dragon is over that of its square.
  HEAD = 48,
  HEAD_GAP = 24;
// A step's name over its line, how far one step is from the next, and the least room one has with nobody at it, or with somebody.
const TITLE = 16,
  APART = 12,
  LEAST = 58,
  PLACE = 96,
  CLOSER = { least: 40, place: 72 }, // The same two where that saves them a row.
  STRETCH = 64; // How much more room each has where the line has it, so a few aren't lost on a wide one and say more.
// The line under their feet, how far their names are under it, and how tall a name is.
const FLOOR = 2,
  UNDER_FLOOR = 3,
  NAME = 16,
  DOING = 4; // How many lines like that what it's doing has under it, there with fewer words too, so nothing moves as those change.
// The highlight of one: the room it has over the tallest hat of the day, under its name, whose line has 2 more under its descenders, and
// beside the name. Then how far it stays from the card's own edge.
const OVER = 6,
  UNDER = 4,
  ASIDE = 7,
  EDGE = 8;
// The most rows a step stands in while all five are beside each other, or a full one would push the cards away.
const ROWS_MOST = 4;
// How much further a title is from the names over it than from its own line, so it reads as what's under it.
const BETWEEN = 8;
// Where they stand in a row, from its top, and how tall it is, `on` a holiday or not.
const TALL = WALKER.size,
  FEET = WALKER.under; // The air a drawing has under its feet, which the line is moved up by, so they stand on it.
const BIG_FEET = Math.round((FEET * BIG) / TALL);
export function lineOf(on) {
  const top = OVER + overhead(TALL, on);
  return { top, tall: top + TALL - FEET + FLOOR + UNDER_FLOOR + (1 + DOING) * NAME + UNDER };
}

// Where each one's work is: the step it's at, the last once that's live, and none while nothing is known of its work. Those stand
// after the line, so they don't push it along.
// What is still to ship has a place of its own while there's any, since under "Shipped" it would say it has.
const NONE = { id: "none", name: "Other" },
  LAST = STEPS.at(-1),
  TO_SHIP = { id: "to-ship", name: nameOf({ ...LAST, at: "now" }) };
export function stepOf({ steps }) {
  if (!steps) return NONE.id;
  const { id } = steps.find(({ at }) => at === "now") ?? { id: null };
  return id === LAST.id ? TO_SHIP.id : (id ?? LAST.id);
}
// `was` are they as your pointer came onto the page (crewOf in home-cards.js): till it leaves nobody walks on or has another
// name, since the room each has goes by those, so nothing moves under it.
export function standsAt(agents, was = agents) {
  const then = new Map(was.map((agent) => [agent.address, agent])),
    named = (agent) => {
      const { name } = then.get(agent.address) ?? agent;
      return name === agent.name ? agent : { ...agent, name };
    },
    by = Map.groupBy(agents.map(named), (agent) => stepOf(then.get(agent.address) ?? agent));
  return [...STEPS.slice(0, -1), TO_SHIP, LAST, NONE]
    .map(({ id, name }) => ({ id, name, all: by.get(id) ?? [] }))
    .filter(({ id, all }) => all.length || ![NONE.id, TO_SHIP.id].includes(id));
}
const roomOf = ({ name, address }, place) =>
  Math.max(place, Math.ceil(textPx(namesOf(name, address).lead, SMALL) * NAME_WIDER)) + 2 * ASIDE;

const sum = (list) => list.reduce((all, n) => all + n, 0);
// The room each of `across` has beside the others at a step, by the longest name under one another.
const columnsOf = (all, across, place = PLACE) =>
  Array.from({ length: across }, (_, i) =>
    Math.max(...all.filter((_one, j) => j % across === i).map((one) => roomOf(one, place))),
  );
const spareIn = (list, room) => room - sum(list.map(({ w }) => w)) - APART * (list.length - 1);

// Everybody in a line `room` px wide: { tall, titles, floors, places }, each at its own x and y. A step's room goes by its names, in as few
// rows as fit, closer together where that saves one, and those with no steps have a line of their own once they don't fit beside the five. Where the five don't fit beside each
// other either, they wrap like words. `row` is a row's own { top, tall }.
export function laidIn(steps, room, row) {
  const step = (one, across, { least, place } = { least: LEAST, place: PLACE }) => {
    const wide = columnsOf(one.all, across, place);
    return { ...one, across, wide, w: Math.max(least, textPx(one.name, SMALL), sum(wide)) };
  };
  const wrapped = (list) => {
    const lines = [[]];
    for (const one of list) {
      let across = one.all.length;
      while (across > 1 && sum(columnsOf(one.all, across)) > room) across--;
      const next = step(one, across);
      if (lines.at(-1).length && spareIn([...lines.at(-1), next], room) < 0) lines.push([]);
      lines.at(-1).push(next);
    }
    return lines;
  };
  const abreast = (list, rows, close) => {
    const all = list.map((one) => step(one, Math.ceil(one.all.length / rows), close));
    return spareIn(all, room) >= 0 ? all : null;
  };
  const five = steps.filter(({ id }) => id !== NONE.id),
    rest = steps.filter(({ id }) => id === NONE.id);
  const fits = (list, rows) => abreast(list, rows) ?? abreast(list, rows, CLOSER);
  let lines = null;
  for (let rows = 1; !lines && rows <= ROWS_MOST; rows++) {
    const all = fits(steps, rows),
      path = all ?? fits(five, rows);
    // One more row for everyone is no taller than a line of their own for the rest.
    const more = !all && path && fits(steps, rows + 1);
    if (path) lines = all || more ? [all ?? more] : [path, ...wrapped(rest)];
  }
  return (lines ?? wrapped(steps)).reduce((all, list) => onLine(all, list, room, row), {
    tall: 0,
    titles: [],
    floors: [],
    places: [],
  });
}
// Each one's width in `room`: all the same where the names allow it, so the steps read as one path, with the odd pixels to the first ones, and
// the last line ends where the card's words do. The others with no step take only what they need.
function widthsIn(list, room) {
  const open = list.filter(({ id }) => id !== NONE.id),
    fixed = new Map(list.filter(({ id }) => id === NONE.id).map((step) => [step, Math.min(room, step.w)]));
  let left = room - APART * (list.length - 1) - sum([...fixed.values()]);
  for (;;) {
    const even = open.filter((step) => !fixed.has(step)),
      each = Math.floor(left / even.length),
      wider = even.filter(({ w }) => w > each);
    if (!wider.length) {
      even.forEach((step, i) => fixed.set(step, each + (i < left - each * even.length ? 1 : 0)));
      return list.map((step) => fixed.get(step));
    }
    for (const step of wider) {
      fixed.set(step, Math.min(room, step.w));
      left -= fixed.get(step);
    }
  }
}
// `list` beside each other under what's there already.
function onLine({ tall, titles, floors, places }, list, room, row) {
  const widths = widthsIn(list, room),
    deepOf = ({ all, across }) => Math.max(1, Math.ceil(all.length / (across || 1)));
  const from = tall && tall + BETWEEN;
  let left = 0;
  list.forEach((step, i) => {
    const { id, all, across, wide } = step,
      w = widths[i],
      more = across ? Math.max(0, Math.min(STRETCH, Math.floor((w - sum(wide)) / across))) : 0,
      aside = Math.max(0, Math.floor((w - sum(wide) - across * more) / 2)); // So they stand in the middle of their line.
    titles.push({ ...step, x: left, y: from });
    for (let r = 0; r < deepOf(step); r++)
      floors.push({
        id: `${id}-${r}`,
        x: left,
        y: from + TITLE + r * row.tall + row.top + TALL - FEET,
        w,
        on: all.length > 0 && id !== NONE.id,
      });
    all.forEach((agent, j) => {
      const c = j % across,
        x = left + aside + sum(wide.slice(0, c)) + c * more;
      places.push({
        agent,
        step: id,
        x,
        y: from + TITLE + Math.floor(j / across) * row.tall,
        w: Math.min(room, wide[c] + more),
      });
    });
    left += w + APART;
  });
  const names = list.some(({ all }) => all.length) ? 0 : (1 + DOING) * NAME; // Nobody on the whole line needs no room for them.
  return { tall: from + TITLE + Math.max(...list.map(deepOf)) * row.tall - names, titles, floors, places };
}

// One that is no animal and whose program has no icon has nothing to stand there.
const drawn = (t, agent, how) =>
  hasMark({ ...agent.app, wears: agent.wears })
    ? [character(t, agent, () => appIcon(agent.app, how.size, t), how)]
    : [];

// One in its place. Its state is at its shoulder, clear of its tail, and only where that asks something of you. `doing` gives
// what it's on now, as { words, color }, or null.
function one(t, view, { agent, step, x, y, w }, i, pace, { top, tall }, doing) {
  const { address, name, state, needs } = agent,
    { lead } = namesOf(name, address),
    room = w - 2 * ASIDE,
    now = doing(agent),
    { size, under } = walkerOf(agent),
    id = `crew-${address}`,
    loud = ["blocked", "wrong"].includes(state);
  const face = v_flex()
    .id(`${id}-face`)
    .w(w)
    .h(tall)
    .items_center()
    .pt(top)
    .child(
      h_flex()
        .relative()
        .h(TALL)
        .flex_none()
        .items_end()
        .pb(FEET - under)
        .children(
          drawn(t, agent, {
            size,
            id,
            card: id,
            turn: i,
            entries: view.log.entries,
            step,
            moving: view.cards.moving(id),
          }),
        )
        .when(loud, (e) =>
          e.child(
            div()
              .absolute()
              .left(signAt(bodyOf(agent), poseOf(agent) === "waves"))
              .top(1)
              .child(stateMark(t, state)),
          ),
        ),
    )
    .child(
      div()
        .mt(FLOOR + UNDER_FLOOR - FEET)
        .w(room + 2) // Its width is measured, and a rounded pixel less would cut it.
        .h(NAME)
        .line_height(`${NAME}px`)
        .text_size(SMALL)
        .text_center()
        .truncate()
        .map((e) => taskWords(t, e, { needs: needs ?? loud }))
        .child(lead),
    )
    .children(
      (now ? wordLines(now.words, SMALL, room, DOING) : []).map((words) =>
        div()
          .w(room + 2)
          .h(NAME)
          .line_height(`${NAME}px`)
          .text_size(SMALL)
          .text_center()
          .truncate()
          .text_color(now.color)
          .child(words),
      ),
    );
  const card = openedCard(t, agent, view, id, Infinity); // As wide as it goes, since a place is narrow.
  return div()
    .id(`${id}-place`)
    .absolute()
    .top(y)
    .left(x)
    .when(!isStill(), (e) => e.transition("left", pace).transition("top", pace))
    .child(
      lit(t, id, div(), { radius: lookOf(t).corner })
        .cursor_pointer()
        .on_click((_e, cx) => {
          cx.stop_propagation();
          view.cards.hide(cx); // One about to open would come up over the session.
          goTo(address);
          cx.notify();
        })
        // It goes on to the page, which puts the menu where it hears the press was.
        .on_mouse_down("right", (e, cx) => {
          view.cards.hide(cx);
          view.menu(menuOf(agent), e, cx);
        })
        .child(view.cards.card(id, t, face, card.more, { below: true, width: card.wide, head: card.head, lights: id })),
    );
}

const title = (t, { id, name, x, y }) =>
  h_flex()
    .id(`crew-step-${id}`)
    .absolute()
    .left(x)
    .top(y)
    .h(TITLE)
    .items_center()
    .whitespace_nowrap()
    .text_size(SMALL)
    .text_color(t.muted)
    .child(name);

// Who stands on it in a card `room` wide: { hq, room, beside, line }.
function hqLine({ crew: { was, line: every } }, room) {
  const hq = terminals().find(isHq);
  const inside = room - 2 * AGENT_X,
    steps = standsAt(every, was),
    row = lineOf(),
    wide = laidIn(steps, inside - (hq ? HEAD + HEAD_GAP : 0), row),
    under = laidIn(steps, inside, row),
    // Over the line HQ takes a line of its own, so it's there only where that saves a row.
    beside =
      Boolean(hq) && wide.titles.filter(({ y }) => !y).length >= STEPS.length && wide.tall < under.tall + row.tall,
    line = hq && !beside ? under : wide;
  return { hq, inside, beside, line, row };
}
// `doing` says what one of them is on, as `one` takes it.
export function hqCard(t, view, room, doing) {
  const { hq, inside, beside, line, row } = hqLine(view, room);
  const { box, card: fill, cardOver, cardPress, thread } = lookOf(t);
  // Everyone moves up as one walks on, so they all go by who stands where, and not by their own place: a pane made wider moves nobody at a walk.
  const stands = line.places.map(({ agent, step }) => `${step}:${agent.address}`).join(" "),
    pace = t.motion?.walks?.("crew", stands, WALK) ?? HELD;
  const floor = ({ id, x, y, w, on }) =>
    div()
      .id(`crew-floor-${id}`)
      .absolute()
      .left(x)
      .top(y)
      .w(w)
      .h(FLOOR)
      .rounded(FLOOR / 2)
      .bg(on ? t.dim : thread)
      .when(!isStill(), (e) => e.transition("left", pace).transition("width", pace));
  const others = div()
    .id("hq-line")
    .relative()
    .w(inside - (beside ? HEAD + HEAD_GAP : 0))
    .h(line.tall)
    .flex_none()
    .children(line.floors.map(floor))
    .children(line.titles.map((step) => title(t, step)))
    .children(line.places.map((place, i) => one(t, view, place, i, pace, row, doing)));
  // The others are all to its right, and so whoever reported last is.
  const looks = reporterOf(line.places.map(({ agent }) => agent)) ? "right" : "stands",
    itself = hq && { app: hq.program, name: "hq", state: "working", hq: true, looks, wears: wearsAt(hq.address) };
  // Its dragon moves as you rest on it too, though it has no card.
  const { plays } = view.cards;
  const own = hq
    ? drawn(t, itself, {
        size: BIG,
        id: "hq",
        card: "agent-hq",
        turn: 0,
        entries: [],
        moving: view.cards.moving("hq"),
      }).map((el) =>
        div()
          .id("hq-itself")
          .flex_none()
          .on_hover(plays.rests("hq", (cx) => cx.notify()))
          .child(el),
      )
    : [];
  const says = div().font_medium().text_color(t.foreground).whitespace_nowrap().child("HQ");
  // On the same line as the first row, or alone over the rest, where its tail starts at the edge the words do.
  const who = !hq
    ? []
    : beside
      ? [
          v_flex()
            .w(HEAD)
            .flex_none()
            .items_center()
            .pt(TITLE + row.top + TALL - FEET - BIG + BIG_FEET)
            .children(own)
            .child(
              says
                .mt(FLOOR + UNDER_FLOOR - BIG_FEET)
                .h(NAME)
                .line_height(`${NAME}px`)
                .text_size(SMALL),
            ),
        ]
      : [
          h_flex()
            .pl(6)
            .gap(24)
            .items_center()
            .children(own)
            .child(says.mb(2 * RAISED).text_size(GOAL)),
        ];
  const body = (beside ? h_flex().items_start().gap(HEAD_GAP) : v_flex().gap(4))
    .px(AGENT_X)
    .pb(EDGE)
    // Alone on top, HQ has its own hat clear of the edge too.
    .pt(hq && !beside ? Math.max(AGENT_Y, Math.ceil(reaches(itself, BIG)) + EDGE) : AGENT_Y)
    .children(who)
    .child(others);
  if (!hq) return div().id("agent-line").w(room).flex_none().rounded(box).bg(fill).child(body);
  const id = "agent-hq",
    go = () => goTo(hq.address);
  return lifted(
    t,
    id,
    lit(t, `${id}-card`, div().w(room).flex_none().bg(fill), {
      radius: box,
      color: cardOver,
      press: cardPress,
      layer: id,
    })
      .rounded(box)
      .cursor_pointer()
      .on_click((_e, cx) => {
        go();
        cx.notify();
      })
      .child(body),
    go,
  );
}
