// The five steps (steps.js) as places along one piece of land, which is all Home has of the agents: every session stands at the step its work is at,
// doing what its animal does, its whole name under it and what it's doing under that, and walks on when the work does. HQ is at its
// left end. A step with nobody is still a place there, by what it's known by: a plan on a board, a house's frame, a lookout, a gate, a boat.
// Pressing one goes to it, and resting on it opens the card with the rest. Nobody is left out: a step too full for one row stands in
// more, and in a narrow pane the steps wrap like words, each row further down the one meadow (home-land.js).

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { WALK, hopsNow, movingFigure } from "./figure-moves.js";
import { homeOf, openedCloud, opensIt } from "./home-cloud.js";
import { firesOn } from "./home-fires.js";
import { GLINTS, MARKS, POND, grows, land, markIn, pastOf, ponds, roomPast } from "./home-land.js";
import { menuOf, openedCard } from "./home-opened.js";
import { byProject, goTo } from "./home-parts.js";
import { AGENT_X, AGENT_Y, SMALL, WALKER, walkerOf } from "./home-style.js";
import { CLOUD_ICON } from "./shared/cloud-row.js";
import { appIcon } from "./shared/app-icon.js";
import { hasMark } from "./shared/program-mark.js";
import { liveAs } from "./shared/animal-loop.js";
import { SINKS, waterOf } from "./shared/animals.js";
import { bodyOf, overhead, poseOf, reporterOf, signAt } from "./shared/figure.js";
import { textPx, wordLines } from "./shared/lines.js";
import { lightOn, lookOf, textStyle, mix } from "./shared/look.js";
import { at, box, down, solid } from "./shared/shapes.js";
import { HELD, PICK, isStill, lit } from "./shared/motion.js";
import { OVER as FADE } from "./shared/skeleton.js";
import { STEPS, nameOf } from "./shared/steps.js";
import { whereIn } from "./shared/steps-view.js";
import { tipOn } from "./shared/tip.js";
import { figures } from "./shared/figures.js";
import { NAME_WIDER, taskWords } from "./shared/names.js";
import { animalAt, namesOf } from "./shared/who.js";
import { stateMark } from "./shared/work-states.js";
import { isFlying } from "./shared/agent-animals.js";
import { holiday } from "./shared/holidays.js";

// HQ's own size, the room it has at the land's left end, and how far that is from the first step.
const BIG = 36,
  HEAD = 44,
  HEAD_GAP = 16;
// A step's name over its place, how far one step is from the next, the least room one has with nobody at it, and how much each of them has, or where closer
// together saves a row.
const TITLE = 16,
  APART = 6,
  LEAST = 62,
  PLACE = 84,
  CLOSER = 70,
  SAYS = 124, // With this much what most of them do is on two lines.
  STRETCH = 64; // How much more room each has where the land has it, so a few aren't lost on a wide one and say more.
// How much grass is under their feet, how far their names are under that, how tall a line is, and how many there are of those for a name and what it's
// doing. They're there with fewer words too, so nothing moves as those change, but where nobody in a row has more than a name, as with a session list that says
// the rest beside it, the row is as low as that.
const GRASS = 14,
  UNDER_LAND = 4,
  NAME = 16,
  NAMES = 2, // At the most, where a name is that long.
  LINES = 5;
// The highlight of one: the room it has over the tallest hat of the day, under its words, whose line has 2 more under its descenders, and
// beside its name. Then how far it stays from the card's own edge.
const OVER = 6,
  UNDER = 4,
  ASIDE = 7,
  EDGE = 8;
// The sky over the names of the first steps, but on a short page.
const AIR = 76;
// The most rows a step stands in while all five are beside each other.
const ROWS_MOST = 4;
// How much further a title is from the names over it than from its own place, so it reads as what's under it.
const BETWEEN = 8;
// Where they stand in a row, from its top, and how tall it is, `on` a holiday or not.
const TALL = WALKER.size,
  FEET = WALKER.under; // The air a drawing has under its feet.
// How far over the grass one is that flies: HQ, and the eagle as it works. Its shadow stays on the ground, over its name.
// The eagle has its wings up, so less of that keeps it clear of the title over it.
const LIFT = 12,
  EAGLE_LIFT = OVER;
const BIG_FEET = Math.round((FEET * BIG) / TALL);
export function lineOf(on) {
  const top = OVER + overhead(TALL, on);
  return { top, tall: top + TALL - FEET + GRASS + UNDER_LAND + LINES * NAME + UNDER };
}
const above = (short) => AGENT_Y + (short ? 0 : AIR);

// Where each one's work is: the step it's at, the last once that's live, and none while nothing is known of its work. Those stand
// after the line, so they don't push it along.
// What is still to ship has a place of its own while there's any, since under "Shipped" it would say it has.
const NONE = { id: "none", name: "Other" },
  LAST = STEPS.at(-1),
  TO_SHIP = { id: "to-ship", name: nameOf({ ...LAST, at: "now" }) };
// Whether one can have words under its name (`doing`).
export const hasWords = ({ row, state, says, finished }) => Boolean(row || says || finished || state === "blocked");
export function stepOf({ steps }) {
  if (!steps) return NONE.id;
  const { id } = steps.find(({ at }) => at === "now") ?? { id: null };
  return id === LAST.id ? TO_SHIP.id : (id ?? LAST.id);
}
// `was` are they as your pointer came onto the page (crewOf in home-crew.js): till it leaves nobody walks on or has another
// name, since the room each has goes by those, so nothing moves under it.
export function standsAt(agents, was = agents, grouped = false) {
  const then = new Map(was.map((agent) => [agent.address, agent])),
    named = (agent) => {
      const { name } = then.get(agent.address) ?? agent;
      return name === agent.name ? agent : { ...agent, name };
    },
    shown = agents.map(named);
  if (grouped && shown.length)
    return byProject(shown, homeOf).map(({ id, name, agents }) => ({ id, name, all: agents, project: true }));
  const by = Map.groupBy(shown, (agent) => stepOf(then.get(agent.address) ?? agent));
  return [...STEPS.slice(0, -1), TO_SHIP, LAST, NONE]
    .map(({ id, name }) => ({ id, name, all: by.get(id) ?? [] }))
    .filter(({ id, all }) => all.length || ![NONE.id, TO_SHIP.id].includes(id));
}
// How wide a name is, in as many lines as it may have, and no wider than it has to be for that.
const nameLines = (lead, room) => wordLines(lead, SMALL, room / NAME_WIDER, NAMES);
const px = (words) => Math.ceil(textPx(words, SMALL) * NAME_WIDER);
function namePx(lead) {
  const words = lead.split(" ");
  return Math.min(
    px(lead),
    ...words
      .slice(1)
      .map((_, i) => 1 + Math.max(...[words.slice(0, i + 1), words.slice(i + 1)].map((half) => px(half.join(" "))))),
  );
}
// The cloud after the name of one there, and what's between them.
const CLOUD = { px: 12, gap: 4 },
  markPx = ({ row }) => (row ? CLOUD.gap + CLOUD.px : 0);
// How much wider each column of a step would be with its names on one line.
function wantsIn({ names, across, wide }) {
  const wants = Array(across).fill(0);
  for (let i = 0; i < names.length; i++) {
    const col = i % across;
    wants[col] = Math.max(wants[col], names[i].whole + 2 * ASIDE - wide[col]);
  }
  return wants;
}
// `wants` made to fit `spare`: all of them, or the same part of each.
function shared(wants, spare) {
  const part = Math.min(1, Math.max(0, spare) / (sum(wants) || 1));
  return wants.map((want) => Math.floor(want * part));
}
// How wide one's name is, on two lines and on one. It's measured once a draw, since every way they could stand is tried.
function nameOn(agent) {
  const { lead } = namesOf(agent.name, agent.address);
  return { least: namePx(lead) + markPx(agent), whole: px(lead) + markPx(agent) };
}

const sum = (list) => list.reduce((all, n) => all + n, 0);
// The room each of `across` has beside the others at a step, by the longest name under one another.
function columnsOf(names, across, place = PLACE) {
  const widths = Array(across).fill(place + 2 * ASIDE);
  for (let i = 0; i < names.length; i++) {
    const col = i % across;
    widths[col] = Math.max(widths[col], names[i].least + 2 * ASIDE);
  }
  return widths;
}
// How many rows a step stands in.
const deepOf = ({ all, across }) => Math.max(1, Math.ceil(all.length / (across || 1)));
// How tall each row of these steps is, by how many lines of words it can have: none with nobody there but HQ's name.
function tallOf(list, row, head) {
  const lines = !list.some(({ all }) => all.length)
    ? Number(head > 0)
    : list.some(({ speaks }) => speaks)
      ? LINES
      : NAMES + Number(list.some(({ project }) => project));
  return row.tall - (LINES - lines) * NAME;
}
const heightOf = (list, row, head) => TITLE + Math.max(...list.map(deepOf)) * tallOf(list, row, head);
// How far past the start of its place the first one at a step stands, for what the step is known by. The sign of one that needs you is at its shoulder and is
// clear of that too. Its room is there with no sign, so nobody moves as one comes.
const CLEAR = 2;
function pastIn({ id, all }, wide) {
  const mark = MARKS[id];
  if (!mark || mark.isWater || !all.length) return pastOf(id);
  const sign = Math.floor((wide[0] - TALL) / 2) + signAt(bodyOf(all[0]), true);
  return Math.max(mark.past, mark.wide + CLEAR - sign);
}
const spareIn = (list, room) => room - sum(list.map(({ w }) => w)) - APART * (list.length - 1);

// Everybody on land `room` px wide: { tall, titles, rows, places }, each at its own x and y, and `rows` how far down each row starts. A step's room
// goes by its names, and they stand the way that's least tall: beside each other in as many rows as the fullest one needs, or wrapped like words, closer
// together where that saves a row. `row` is a row's own { top, tall }, and HQ has the first
// `head` px of the first line. `says` tells whether one has words under its name.
export function laidIn(list, room, row, head = 0, says = (_agent) => true) {
  const steps = list.map((one) => ({ ...one, names: one.all.map(nameOn), speaks: one.all.some(says) }));
  const step = (one, across, place = PLACE) => {
    const wide = columnsOf(one.names, across, place),
      past = pastIn(one, wide);
    return {
      ...one,
      across,
      wide,
      past,
      w: Math.max(LEAST, one.project ? 0 : textPx(one.name, SMALL), past + sum(wide)),
    };
  };
  const wrapped = (list, first, place) => {
    const lines = [[]],
      free = () => room - (lines.length > 1 ? 0 : first);
    for (const one of list) {
      let across = one.all.length;
      const over = (wide) => pastIn(one, wide) + sum(wide) > free();
      while (across > 1 && over(columnsOf(one.names, across, place))) across--;
      const next = step(one, across, place);
      if (lines.at(-1).length && spareIn([...lines.at(-1), next], free()) < 0) lines.push([]);
      lines.at(-1).push(next);
    }
    return lines;
  };
  const abreast = (list, rows, place) => {
    const all = list.map((one) => step(one, Math.ceil(one.all.length / rows), place));
    return spareIn(all, room - head) >= 0 ? all : null;
  };
  const five = steps.filter(({ id }) => id !== NONE.id),
    rest = steps.filter(({ id }) => id === NONE.id),
    places = [PLACE, CLOSER];
  // Every way there is, the one it reads best in first: all beside each other, the five with the rest under them, and all as words wrap.
  const ways = [];
  for (let rows = 1; !ways.length && rows <= ROWS_MOST; rows++)
    for (const place of places) {
      const all = abreast(steps, rows, place),
        path = !all && rest.length ? abreast(five, rows, place) : null;
      if (all) ways.push([all]);
      if (path) ways.push(...places.map((near) => [path, ...wrapped(rest, 0, near)]));
    }
  ways.push(...places.map((place) => wrapped(steps, head, place)));
  // Height depends on the rows alone. Only divide up spare pixels and place agents in the winning arrangement.
  let best,
    least = Infinity;
  for (const lines of ways) {
    const tall = lines.reduce((n, list, i) => n + (i ? BETWEEN : 0) + heightOf(list, row, i ? 0 : head), 0);
    if (tall < least) {
      best = lines;
      least = tall;
    }
  }
  return best.reduce((all, list, i) => onLine(all, list, room, row, i ? 0 : head), {
    tall: 0,
    titles: [],
    rows: [],
    places: [],
  });
}
// Each one's width in `room`: all the same where the names allow it, so the steps read as one path, with the odd pixels to the first ones, and
// the last line ends where the card's words do. The others with no step take only what they need.
function widthsIn(list, room) {
  const open = list.filter(({ id }) => id !== NONE.id),
    fixed = new Map(list.filter(({ id }) => id === NONE.id).map((step) => [step, Math.min(room, step.w)]));
  let left = room - APART * (list.length - 1) - sum([...fixed.values()]);
  // What's spare goes to names in two lines first, and then to whoever has little room for what they do.
  const spare = left - sum(open.map(({ w }) => w)),
    names = shared(
      open.map((step) => sum(wantsIn(step))),
      spare,
    ),
    words = shared(
      open.map(({ wide }, i) => Math.max(0, wide.length * SAYS - sum(wide) - names[i])),
      spare - sum(names),
    ),
    least = (step) => step.w + names[open.indexOf(step)] + words[open.indexOf(step)];
  for (;;) {
    const even = open.filter((step) => !fixed.has(step)),
      each = Math.floor(left / even.length),
      wider = even.filter((step) => least(step) > each);
    if (!wider.length) {
      even.forEach((step, i) => fixed.set(step, each + (i < left - each * even.length ? 1 : 0)));
      return list.map((step) => fixed.get(step));
    }
    for (const step of wider) {
      fixed.set(step, Math.min(room, least(step)));
      left -= fixed.get(step);
    }
  }
}
// `list` beside each other under what's there already, from `head` on.
function onLine({ tall, titles, rows, places }, list, room, row, head) {
  const widths = widthsIn(list, room - head),
    deep = Math.max(...list.map(deepOf)),
    each = tallOf(list, row, head);
  const from = tall && tall + BETWEEN;
  let left = head;
  for (let r = 0; r < deep; r++) rows.push(from + TITLE + r * each);
  list.forEach((step, i) => {
    const { id, all, across } = step,
      w = widths[i],
      had = step.wide.map((px) => Math.min(px, w)), // A longer name breaks.
      spare = Math.max(0, w - sum(had)),
      gets = shared(wantsIn({ ...step, wide: had }), spare - step.past),
      wide = had.map((px, c) => px + gets[c]),
      past = Math.min(Math.max(roomPast(id), step.past), spare - sum(gets)), // All of its mark where there's room for that.
      free = w - past - sum(wide),
      more = across ? Math.max(0, Math.min(STRETCH, Math.floor(free / across))) : 0,
      aside = Math.max(0, Math.floor((free - across * more) / 2)); // So they stand in the middle of what their mark leaves.
    titles.push({ ...step, x: left, y: from, w });
    let x;
    all.forEach((agent, j) => {
      const c = j % across;
      if (!c) x = left + (MARKS[id]?.isWater ? 0 : past) + aside;
      places.push({
        agent,
        step: step.project ? stepOf(agent) : id,
        x,
        y: from + TITLE + Math.floor(j / across) * each,
        tall: each,
        w: Math.min(room, wide[c] + more),
      });
      x += wide[c] + more;
    });
    left += w + APART;
  });
  return { tall: from + heightOf(list, row, head), titles, rows, places };
}

// One that is no animal and whose program has no icon has nothing to stand there.
const drawn = (t, agent, how) =>
  hasMark({ ...agent.app, animal: agent.animal })
    ? [movingFigure(t, agent, () => appIcon(agent.app, how.size, t), how)]
    : [];

// A line of the words under one. Its width is measured, and a rounded pixel less would cut it.
const lineIn = (room = null) =>
  div()
    .when(room !== null, (e) => e.w(room + 2))
    .h(NAME)
    .line_height(`${NAME}px`)
    .text_size(SMALL)
    .text_center()
    .truncate();

// The id of what moves of one, over the land.
const livesAt = (address) => `lives-${address}`;
// One in its place. Its state is at its shoulder, clear of its tail, and only where that asks something of you. `doing` gives
// what it's on now, as { words, color }, or null.
function one(t, view, { agent, step, x, y, w, tall }, i, pace, top, doing) {
  const { address, name, state, needs } = agent,
    { lead } = namesOf(name, address),
    room = w - 2 * ASIDE,
    names = nameLines(lead, room - markPx(agent)),
    now = doing(agent),
    label = view.byProject ? whereIn(agent.steps, state)?.name : null,
    { size, under } = walkerOf(agent),
    lines = Math.floor((tall - lineOf().tall) / NAME) + LINES, // What its row has room for.
    id = `crew-${address}`,
    loud = ["blocked", "wrong"].includes(state);
  const face = v_flex()
    .id(`${id}-face`)
    .w(w)
    .items_center()
    .pt(top)
    .pb(UNDER)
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
            onLine: true,
            lives: Boolean(view.rings?.has(livesAt(address))),
          }).map((el) =>
            waterOf(bodyOf(agent)?.animal) === "swims"
              ? el.relative().top(SINKS)
              : isFlying(agent)
                ? el.relative().top(-(agent.animal === "eagle" ? EAGLE_LIFT : LIFT))
                : el,
          ),
        )
        .when(loud, (e) =>
          e.child(
            div()
              .absolute()
              .left(signAt(bodyOf(agent), ["faces", "stuck"].includes(poseOf(agent))))
              .top(1)
              .child(stateMark(t, state)),
          ),
        ),
    )
    .child(
      v_flex()
        .mt(GRASS + UNDER_LAND - FEET)
        .children(
          names.map((words, i) => {
            const line = (el) => taskWords(t, el, { needs: needs ?? loud }).child(words);
            return agent.row && i === names.length - 1
              ? h_flex()
                  .w(room + 2)
                  .h(NAME)
                  .gap(CLOUD.gap)
                  .items_center()
                  .justify_center()
                  .child(line(lineIn().min_w(0)))
                  .child(svg(CLOUD_ICON).size(CLOUD.px).flex_none().text_color(lookOf(t).faint))
              : line(lineIn(room));
          }),
        )
        .when(Boolean(label), (e) => e.child(lineIn(room).text_color(t.muted).child(label)))
        .children(
          (now && now.words !== label
            ? wordLines(now.words, SMALL, room, lines - names.length - Number(Boolean(label)))
            : []
          ).map((words) => lineIn(room).text_color(now.color).child(words)),
        ),
    );
  // A picture can be ready for every agent. Frame only the one under the pointer and the one handing off to it.
  const card = !view.cards.holds(id)
    ? null
    : agent.row
      ? openedCloud(t, agent, view, id)
      : openedCard(t, agent, view, id, Infinity);
  return div()
    .id(view.byProject ? `project-${id}-place` : `${id}-place`)
    .absolute()
    .top(y)
    .left(x)
    .when(!isStill(), (e) => e.transition("left", pace).transition("top", pace))
    .child(
      lit(t, id, div(), { radius: lookOf(t).corner, color: lightOn(t) })
        .cursor_pointer()
        .on_click((_e, cx) => {
          cx.stop_propagation();
          view.cards.hide(cx); // One about to open would come up over the session.
          if (agent.row) opensIt(view, agent, cx);
          else goTo(address);
          cx.notify();
        })
        // It goes on to the page, which puts the menu where it hears the press was.
        .on_mouse_down("right", (e, cx) => {
          view.cards.hide(cx);
          if (!agent.row) view.menu(menuOf(agent), e, cx);
        })
        .child(
          view.cards.card(id, t, face, card?.more, { below: true, width: card?.wide, head: card?.head, lights: id }),
        ),
    );
}

// Where the words of one start, and how wide they are.
function titleAt({ id, name, x, w, all }, inside) {
  const wide = Math.ceil(textPx(name, SMALL)) + 2,
    over = x + w < inside ? (POND - wide) / 2 : 0;
  return { wide, left: !all.length && MARKS[id]?.isWater ? x + Math.max(0, Math.round(w - wide - over)) : x };
}
// What of the first row stands in front of the bay, as boxes up from the land's foot, each with a little air: whoever is there, each step's name and its mark.
const inFront = ({ places, titles, rows }, inside, top) => {
  const isFirst = ({ y }) => y === rows[0] || y + TITLE === rows[0],
    high = top + TALL - FEET + GRASS; // From the names down to the foot.
  return [
    ...places.filter(isFirst).map(({ x, w }) => ({ x: AGENT_X + x + (w - TALL) / 2, y: 0, w: TALL, h: high - 2 })),
    ...titles.filter(isFirst).flatMap((step) => {
      const { left, wide } = titleAt(step, inside);
      return [
        { x: AGENT_X + left - 8, y: high - 2, w: wide + 16, h: TITLE + 4 },
        ...(MARKS[step.id] ? [{ x: AGENT_X + step.x, y: 0, w: step.w, h: 30 }] : []),
      ];
    }),
  ];
};

// Over what its step is known by, which for one with nobody at the water is the boat, whose water goes on toward the land's end.
function title(t, { id, name, x, y, w, all, project }, inside, first) {
  if (project)
    return h_flex()
      .id(`hill-${id}`)
      .absolute()
      .left(x)
      .top(y)
      .w(w)
      .h(TITLE)
      .items_center()
      .justify_center()
      .gap(6)
      .text_size(SMALL)
      .text_color(t.muted)
      .child(
        div()
          .min_w(0)
          .truncate()
          .text_ellipsis_middle()
          .map(textStyle.name)
          .text_color(t.foreground)
          .map(tipOn(t, `hill-${id}-name`, name, { cut: SMALL }))
          .child(name),
      )
      .child(figures(all.length, SMALL));
  const { left } = titleAt({ id, name, x, w, all }, inside);
  const isOnSky = y === first; // Where no gray reads at dusk, nor any word over the city's lights, so the name has some of the page's own color under it.
  return h_flex()
    .id(`crew-step-${id}`)
    .absolute()
    .left(isOnSky ? left - 6 : left)
    .when(isOnSky, (el) =>
      el
        .px(6)
        .rounded(TITLE / 2)
        .bg(at(t.background, 0.72)),
    )
    .top(y)
    .h(TITLE)
    .items_center()
    .whitespace_nowrap()
    .text_size(SMALL)
    .text_color(isOnSky ? mix(t.muted, t.foreground, 0.5) : t.muted)
    .child(name);
}

// How the land lies, for the next start (`bareLand`): where each step is and how many stood there, and nothing of who.
const layOf = (line, about) => ({
  ...about,
  tall: line.tall,
  rows: line.rows,
  titles: line.titles.map(({ id, name, x, y, w, all, project }) => ({ id, name, x, y, w, project, n: all.length })),
});
// The land with its steps and nobody on it, while nobody can say who's there. It lies as it did the last time in a pane as wide, so nothing
// moves as they come. As { tall, el }.
export function bareLand(t, view, room, was) {
  const inside = room - 2 * AGENT_X,
    { short } = view.at,
    isSame = was?.room === room && was.short === short && was.grouped === Boolean(view.byProject),
    line = isSame
      ? { ...was, places: [], titles: was.titles.map(({ n, ...one }) => ({ ...one, all: { length: n } })) }
      : laidIn(standsAt([]), inside, lineOf()),
    over = above(short),
    tall = over + line.tall + EDGE;
  hillsEnd(view, line, { over, tall });
  return {
    tall,
    el: div()
      .id("bare-land")
      .relative()
      .w(room)
      .h(tall)
      .children(groundOf(t, view, room, line, { over, tall }))
      .child(
        div()
          .absolute()
          .left(AGENT_X)
          .top(over)
          .w(inside)
          .h(line.tall)
          .child(stepsOn(t, view, line, inside)),
      ),
  };
}
// As Home first opens, before its pictures are read (home-skeleton.js).
const fadesIn = (el, its) =>
  its ? el.opacity(its.shows).transition("opacity", { ...FADE, delay: its.delay ?? 0 }) : el;
const stepsOn = (t, view, line, inside) =>
  fadesIn(div().id("land-steps").absolute().inset_0(), view.firstLand?.steps).children(
    line.titles.map((step) => title(t, step, inside, line.titles[0].y)),
  );
// Where the hills end on the page, for the sky behind them (home-sky.js).
function hillsEnd(view, line, { over, tall }) {
  if (view.rings) view.rings.hills = tall - (over + line.rows[0] + lineOf().top + TALL - FEET + GRASS);
}
// `shades` are of whoever stands on it.
const groundOf = (t, view, room, line, { over, tall, shades = [] }) => {
  const row = lineOf();
  return land(
    t,
    line.rows.map((y) => ({ foot: over + y + row.top + TALL - FEET + GRASS })),
    line.titles.map(({ id, x, y, w }) => ({
      id,
      x: AGENT_X + x,
      w: x + w < room - 2 * AGENT_X ? w : w + 8, // The water at the end goes on toward the land's edge.
      row: line.rows.indexOf(y + TITLE),
    })),
    { room, tall, shades, open: true },
  );
};

// Where no tree or stone may stand: on whoever is there with all the lines a row has, so none goes as somebody says more, on a step's name and on its mark.
function takenOn(line, { inside, over, top, hq }) {
  const stands = (x, y, w, wide = TALL) => [
      { x: AGENT_X + x + (w - wide) / 2 - ASIDE, y: over + y, w: wide + 2 * ASIDE, h: top + TALL + GRASS },
    ],
    feet = top + TALL - FEET;
  return [
    ...(hq
      ? [{ x: AGENT_X - ASIDE, y: over, w: HEAD + 2 * ASIDE, h: TITLE + feet + GRASS + UNDER_LAND + NAME + UNDER }]
      : []),
    ...line.places.flatMap(({ agent, x, y, w, tall }) => [
      ...stands(x, y, w, waterOf(bodyOf(agent)?.animal) ? 2 * TALL : TALL),
      { x: AGENT_X + x, y: over + y + feet, w, h: tall - feet },
    ]),
    ...line.titles.flatMap((step) => {
      const { left, wide } = step.project ? { left: step.x, wide: step.w } : titleAt(step, inside),
        mark =
          MARKS[step.id] &&
          markIn({ id: step.id, x: AGENT_X + step.x, w: step.x + step.w < inside ? step.w : step.w + 8 });
      return [
        { x: AGENT_X + left, y: over + step.y, w: wide, h: TITLE },
        ...(mark ? [{ ...mark, y: over + step.y + TITLE + feet + GRASS - mark.up }] : []),
      ];
    }),
  ];
}
// `doing` says what one of them is on, as `one` takes it.
export function hqCard(t, view, room, doing) {
  const { lineWas: was, line: every } = view.crew,
    { hq } = view,
    inside = room - 2 * AGENT_X,
    row = lineOf(),
    grouped = view.byProject && every.length,
    // Only the headings and positions change. Keep one landscape, one HQ and the same agents and hover cards.
    places = standsAt(every, was, grouped),
    // While your pointer is on the page a row stays as tall as it was, whatever they say meanwhile.
    speaks = (agent) => view.crew.spoke?.has(agent.address) ?? hasWords(agent),
    line = laidIn(places, inside, row, hq ? HEAD + HEAD_GAP : 0, speaks),
    over = above(view.at.short),
    tall = over + line.tall + EDGE;
  view.keepsLand?.(layOf(line, { room, short: view.at.short, grouped: Boolean(view.byProject) }));
  const onLand = (id) => fadesIn(div().id(`land-${id}`).absolute().inset_0(), view.firstLand?.crew);
  // Everyone moves up as one walks on, so they all go by who stands where, and not by their own place: a pane made wider moves nobody at a walk.
  const stands = line.places.map(({ agent, step }) => `${step}:${agent.address}`).join(" "),
    pace = t.motion?.walks?.(grouped ? "crew-projects" : "crew", stands, WALK) ?? HELD;
  const others = div()
    .id("hq-line")
    .absolute()
    .left(AGENT_X)
    .top(over)
    .w(inside)
    .h(line.tall)
    .child(stepsOn(t, view, line, inside))
    .when(Boolean(grouped), (el) =>
      el.children(
        line.titles
          .filter(({ x, w }) => x + w < inside)
          .map(({ x, y, w }) => {
            // A boundary continues down through the wrapped rows of the same projects.
            const until = line.titles.find((other) => other.y > y)?.y ?? line.tall,
              half = (until - y) / 2,
              ink = lookOf(t).line,
              // It comes and goes with the land, or it would be a table's line over it.
              part = (from, fill) => solid(box(0, from, 1, half, 0), fill);
            return div()
              .absolute()
              .top(y)
              .left(x + w + APART / 2)
              .w(1)
              .h(until - y)
              .child(part(0, down(at(ink, 0), ink, 0, 0.6)))
              .child(part(half, down(ink, at(ink, 0), 0.4, 1)));
          }),
      ),
    )
    .child(onLand("crew").children(line.places.map((place, i) => one(t, view, place, i, pace, row.top, doing))));
  // The others are all to its right, and so whoever reported last is.
  const looks = reporterOf(line.places.map(({ agent }) => agent)) ? "right" : "stands",
    itself = hq && { app: hq.program, name: "hq", state: "working", hq: true, looks, animal: animalAt(hq.address) };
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
  const go = (cx) => {
    goTo(hq.address);
    cx.notify();
  };
  const who = !hq
    ? []
    : [
        div()
          .id("hq-stands")
          .absolute()
          .left(AGENT_X - ASIDE)
          .top(over)
          .w(HEAD + 2 * ASIDE)
          // From the same parts as the others' (`one`), or its name is a pixel off theirs at 125%.
          .child(
            lit(t, "agent-hq", v_flex(), { radius: lookOf(t).corner, color: lightOn(t) })
              .absolute()
              .top(TITLE)
              .left(0)
              .w(HEAD + 2 * ASIDE)
              .items_center()
              .pt(row.top)
              .pb(UNDER)
              .cursor_pointer()
              .on_click((_e, cx) => {
                cx.stop_propagation();
                go(cx);
              })
              .child(
                h_flex()
                  .h(TALL)
                  .flex_none()
                  .items_end()
                  .children(own.map((el) => el.relative().top(BIG_FEET - FEET - LIFT))),
              )
              .child(
                lineIn(HEAD)
                  .mt(GRASS + UNDER_LAND - FEET)
                  .map(textStyle.label)
                  .text_color(t.foreground)
                  .child("HQ"),
              ),
          ),
      ];
  hillsEnd(view, line, { over, tall });
  const isBare = Boolean(view.firstLand) && !view.firstLand.crew.shows; // No shadow, and no light on water, before who it belongs to.
  // A different layout gets its own land and places. Walking between them crosses names over one another.
  // Each pond is where its animal goes, and doesn't walk along.
  const wet = line.places.flatMap(({ agent, x, y, w }) => {
      const animal = bodyOf(agent)?.animal,
        kind = waterOf(animal),
        { size } = walkerOf(agent);
      if (!kind) return [];
      const at = AGENT_X + x + Math.round((w - size) / 2) + size / 2;
      return [
        { key: agent.address, animal, x: at, feet: over + y + row.top + TALL - FEET + (kind === "swims" ? SINKS : 0) },
      ];
    }),
    water = ponds(t, wet);
  // The light on them moves only while someone works, as on the hills.
  view.rings?.glint(
    "agents",
    isBare || !every.some(({ state }) => state === "working")
      ? []
      : wet.map(({ key, animal, x, feet }) => {
          const { x: on, down } = GLINTS[waterOf(animal)];
          return { key, up: tall - feet - down, left: x + on };
        }),
    view.motion.cx,
  );
  // What each does goes on for as long as its agent does, and holds still while anyone walks.
  const walks = pace !== HELD,
    living = line.places.flatMap(({ agent, x, y, w }) => {
      const animal = bodyOf(agent)?.animal,
        as = liveAs(animal, poseOf(agent)),
        { size } = walkerOf(agent);
      if (!as || holiday()?.is || hopsNow(t, `crew-${agent.address}`)) return [];
      const sinks = waterOf(animal) === "swims" ? SINKS : 0,
        foot = over + y + row.top + TALL + sinks - (isFlying(agent) ? EAGLE_LIFT : 0);
      return [
        {
          key: livesAt(agent.address),
          animal,
          as,
          size,
          up: tall - foot,
          left: AGENT_X + x + Math.round((w - size) / 2),
        },
      ];
    });
  view.rings?.lives("agents", isBare || walks ? [] : living, view.motion.cx);
  if (walks) t.motion.drawAfter?.(WALK.duration);
  view.rings?.fires(
    "agents",
    isBare
      ? null
      : firesOn(t, { room, up: view.rings.hills, over: inFront(line, inside, row.top), short: view.at.short }),
    view.motion.cx,
  );
  const growing = {
    first: over + line.rows[0] + row.top + TALL - FEET + GRASS,
    room,
    tall,
    taken: takenOn(line, { inside, over, top: row.top, hq: Boolean(hq) }),
  };
  const body = div()
    .id(grouped ? "agents-project-land" : "agents-land")
    .when(!isStill(), (el) => el.transition("height", PICK))
    .relative()
    .w(room)
    .h(tall)
    .children(
      groundOf(t, view, room, line, {
        over,
        tall,
        // Whoever swims has a pond there instead.
        shades: isBare
          ? []
          : [
              ...(hq ? [{ x: AGENT_X + HEAD / 2, feet: over + TITLE + row.top + TALL - FEET }] : []),
              ...line.places
                .filter(({ agent }) => waterOf(bodyOf(agent)?.animal) !== "swims")
                .map(({ x, y, w }) => ({ x: AGENT_X + x + w / 2, feet: over + y + row.top + TALL - FEET })),
            ],
      }),
    )
    .child(onLand("grows").children(grows(t, growing)))
    .child(onLand("ponds").children(water.under))
    .child(onLand("hq").children(who))
    .child(others)
    .child(onLand("over").children(water.over));
  // The land is HQ's to press, under everyone who stands on it.
  return div()
    .id(hq ? "agent-hq-card" : "agent-line")
    .w(room)
    .flex_none()
    .when(Boolean(hq), (el) => el.cursor_pointer().on_click((_e, cx) => go(cx)))
    .child(body);
}
