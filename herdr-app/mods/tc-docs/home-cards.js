// The agents as cards, each a glance for someone who doesn't follow them: what it's for, what it's doing now, the last thing
// it finished, and the agent itself standing on the step its work is at. It walks to the next one when the work moves on.
// Every card has its steps the same way, across its bottom from edge to edge, whatever else it says. Beside its words is the picture
// the agent saved of its work, when it has one (home-pictures.js).
// Resting on one opens the sidebar's own card with the rest (home-opened.js). They're the Agents page's: Home has each agent once, on the
// line of the five steps (home-agents.js).

import { div } from "gpui-kit";
import { settings } from "herdr";
import { h_flex, v_flex } from "gpui-base";
import { goalOf } from "./shared/agent-card.js";
import { appIcon } from "./shared/app-icon.js";
import { hasMark } from "./shared/program-mark.js";
import { day } from "./shared/format.js";
import { laterThan } from "./shared/home-data.js";
import { drawnPx, textPx, wordLines } from "./shared/lines.js";
import { inOnly, placeOf, projectOf } from "./shared/projects.js";
import { TEXT, lookOf, textStyle } from "./shared/look.js";
import { HELD, LIFT, isStill, lifted, lit } from "./shared/motion.js";
import { CHECKED_MS, STEPS_H, middleOf, ringAt, stepLine, whenOf } from "./shared/steps-view.js";
import { LIVE, RING, stateMark, stateName, stateWords, stepState } from "./shared/work-states.js";
import { WALK, movingFigure } from "./figure-moves.js";
import { reaches } from "./shared/figure.js";
import { isLoud, nameRed, taskWords, whoWords } from "./shared/names.js";
import { namesOf } from "./shared/who.js";
import { cloudAgents, cloudDoing, homeOf, inCloud, restSays } from "./home-cloud.js";
import { hqCard } from "./home-agents.js";
import { menuOf, openedCard } from "./home-opened.js";
import { LOADED } from "./home-rings.js";
import {
  agentProject,
  goTo,
  groupHeading,
  heading,
  icon,
  inGroups,
  onAgents,
  PROJECT_PAD,
  projectButton,
  section,
  startButton,
  stepBesideState,
} from "./home-parts.js";
import {
  AGENT_GAP,
  AGENT_LEAST,
  AGENT_LEAST_TWO,
  AGENT_X,
  AGENT_Y,
  GOAL,
  PICTURE,
  PICTURE_AT,
  PICTURE_GAP,
  LEAD,
  SECTION,
  SECTION_SHORT,
  SMALL,
  walkerOf,
  WALK_BARE,
  WALK_ROOM,
} from "./home-style.js";

// Its words come up where it stops.
const ARRIVED = { duration: 150, easing: "ease-out", delay: CHECKED_MS + 450 };

// ---- the agent on its steps

const BESIDE = 9; // Between it and the words, which an animal is a little wider than its square toward.
const CLEAR = 3; // Between its feet and the mark, which can stand a px over the line's box, or an × reads as part of them.

// It walks with its ring, so only when its step has just changed (`walks` in motion.js). The five names are on the card that opens.
function walk(t, agent, room, view, turned = false) {
  const { address, steps, state, wrong } = agent,
    { size, under } = walkerOf(agent),
    body = hasMark({ ...agent.app, animal: agent.animal });
  const now = steps ? steps.findIndex(({ at }) => at === "now") : -1,
    at = !steps ? 0 : now < 0 ? steps.length - 1 : now,
    stand = (steps ? STEPS_H + CLEAR : 0) - under,
    middle = middleOf(at, room);
  const name = stepBesideState(agent);
  // It stands over the middle of its step's mark, and within the card at both ends. Its words go ahead of it on the last step, and wherever they don't fit after it.
  const x = Math.round(Math.max(0, Math.min(room - size, middle - size / 2))),
    ahead = x + size + BESIDE + textPx(name, SMALL) > room,
    moves = !isStill(),
    id = `${room}-${address}`;
  const pace = steps ? (t.motion?.walks?.(`walker-${id}`, at, WALK) ?? HELD) : HELD;
  const says = (id, on) =>
    h_flex()
      .id(`${id}-${address}`)
      .h(size)
      .gap(4)
      .text_size(SMALL)
      .whitespace_nowrap()
      .children(on && name ? [div().map(textStyle.name).text_color(t.foreground).child(name)] : []);
  return div()
    .relative()
    .w(room)
    .h(WALK_ROOM)
    .flex_none()
    .when(Boolean(steps), (e) =>
      e.child(
        div()
          .absolute()
          .left(0)
          .bottom(0)
          .child(stepLine(t, address, steps, stepState(state, wrong), room, { policy: WALK, ring: !turned })),
      ),
    )
    .child(
      says("ahead", ahead)
        .absolute()
        .bottom(stand)
        .left(0)
        .w(Math.max(0, x - BESIDE))
        .justify_end()
        .opacity(ahead ? 1 : 0)
        .when(moves, (e) => e.transition("opacity", ahead && pace !== HELD ? ARRIVED : HELD)),
    )
    .child(
      h_flex()
        .id(`walker-${id}`)
        .absolute()
        .bottom(stand)
        .left(x)
        .gap(BESIDE)
        .items_center()
        .when(moves, (e) => e.transition("left", pace))
        .children(
          body
            ? [
                movingFigure(t, agent, () => appIcon(agent.app, size, t), {
                  size,
                  id: `walker-${id}`,
                  card: `agent-${address}`,
                  turn: view.crew.busy.indexOf(agent),
                  entries: view.log.entries,
                  step: steps?.[at]?.id ?? null,
                  arrived: at === (steps?.length ?? 1) - 1,
                  moving: view.cards.moving(`home-${address}`),
                }),
                says("step", !ahead),
              ]
            : [says("step", !ahead)],
        ),
    );
}

// ---- the card

const LINE = 20;
// Whether two lines say the same: the log cuts a long one and drops its full stop.
const plain = (words) => words.trim().toLowerCase().replace(/[.:]$/, "");
function same(one, other) {
  const [a, b] = [plain(one ?? ""), plain(other ?? "")];
  return (
    a === b || (a.endsWith("…") && b.startsWith(a.slice(0, -1))) || (b.endsWith("…") && a.startsWith(b.slice(0, -1)))
  );
}

// What a card has to say: { over, own, who, inFolder, title, lines }. `over` is the words above the title, `own` and `who` apart: whose work it is, or the folder of
// one with no goal known, whose own name is the title then. A line is there only when something said it: what the agent
// reports now, red or orange when that's what stops it, and what it finished last. One that ended has just the last, unless it did
// something else since.
export function saysOf(t, agent, grouped = false, usual = null) {
  const { state, says, finished, folder } = agent,
    { lead: name, quiet, isTurned } = namesOf(agent.name, agent.address),
    goal = goalOf(agent),
    color = stateWords(t, state);
  const project = agentProject(agent),
    place = folder?.split(/[\\/]/).filter(Boolean).at(-1) ?? "",
    task = isTurned ? quiet : name,
    own = goal ? task : [task, agent.name, project].some((one) => same(place, one)) ? "" : place,
    by = !isTurned && quiet,
    // Who does it, after what it's called, and where.
    who = [by, !grouped && placeOf(project, false, usual)].filter(Boolean).join(" "),
    over = [own, who].filter(Boolean).join(" "),
    doing = says ?? (state === "blocked" ? "Needs an answer" : null),
    told = finished && !same(finished.title, says),
    rested = says && { words: says, color: t.muted };
  const done = finished && {
    words: finished.title,
    color: t.muted,
    at: finished.at,
    mark: finished.kind === "shipped" ? "shipped" : "done",
  };
  const lines = LIVE.has(state)
    ? [doing && { words: doing, color }, told && done]
    : told && laterThan(agent, finished)
      ? [rested, done]
      : [done || rested];
  // With the character first, what it's for is the first line under it.
  if (isTurned)
    lines.unshift({ words: goal ?? task, color: !goal && isLoud(agent) ? nameRed(t) : t.foreground, isTask: true });
  return {
    over,
    own,
    who,
    inFolder: !goal && Boolean(own),
    title: isTurned ? name : (goal ?? name),
    isNamed: !isTurned && !goal, // Whether that's the agent's own name.
    lines: lines.filter(Boolean),
  };
}
// Since when it has been that way, as the sidebar says it, or when it ended, which what it finished says for itself when its line has its
// time (`timed`). One whose work shipped goes back to that after a later turn, so when it came to rest isn't when it shipped.
function sinceOf(agent, now, timed) {
  const { state, since, finished } = agent;
  if (finished && (state === "shipped" || (!LIVE.has(state) && !laterThan(agent, finished))))
    return timed ? null : day(finished.at, { now });
  if (!since || state === "shipped") return null;
  return LIVE.has(state) ? whenOf(since, now) : day(since, { now });
}

const titled = (t, words, needs = false) =>
  taskWords(t, div().h(LINE).truncate().text_size(GOAL).line_height(`${LINE}px`), { needs }).child(words);
// Over the lines, between the words and the one that walks, and how far over the bottom of their line words end.
const LINES_GAP = 6,
  WALK_GAP = 6,
  UNDER_WORDS = 3,
  PICTURE_TOP = LINE + PICTURE_GAP - UNDER_WORDS;
// How far it comes up over the row it walks in, as it works and with what it wears, or less than none.
function overRow(agent) {
  const { steps } = agent,
    { size, under } = walkerOf(agent),
    stand = (steps ? STEPS_H + CLEAR : 0) - under;
  return Math.ceil(reaches(agent, size) - ((steps ? WALK_ROOM : WALK_BARE) - stand - size));
}
// How many lines a card has under its first, in all, and how many of them what it's for may take.
const LINES = 4,
  TITLE = 2,
  TITLE_NARROW = 3;
// Beside a picture, how much room what it finished needs to have its time on its line. With less the time is up beside its state.
const TIMED_AT = 240;
// What one card shows, laid out: { picture, room, words, lines, timed } and what it says. `room` is the words'. Beside a picture they
// have about half the card, so what it does now can take two lines, and what it's for (`words`) a third when that needs only one. `timed` says
// whether one of the lines has its time.
function laidOut(t, agent, view, width, grouped) {
  const says = saysOf(t, agent, grouped, view.usual),
    picture = width >= PICTURE_AT ? view.pictures.framed(t, agent, "small", PICTURE) : null;
  const room = width - 2 * AGENT_X - (picture ? picture.wide + PICTURE_GAP : 0),
    long = says.lines.length > 0 && wordLines(says.lines[0].words, TEXT, room, 2).length > 1;
  const title = says.over ? wordLines(says.title, GOAL, room, picture && !long ? TITLE_NARROW : TITLE) : [],
    roomy = !picture || room >= TIMED_AT;
  let left = LINES - title.length;
  const lines = says.lines.flatMap((line, i) => {
    if (left < 1) return []; // What it does now comes first, so what it finished before is what goes.
    const at = roomy ? line.at : null,
      most = Math.max(picture ? Math.min(2, left) : 1, left - (says.lines.length - 1 - i));
    const shown = at ? [line.words] : wordLines(line.words, TEXT, room, most);
    left -= shown.length;
    return shown.map((words) => ({ words, color: line.color, at, mark: line.mark }));
  });
  const tall = Math.max(
    (says.over ? LINE : 0) + (title.length || 1) * LINE + (lines.length ? LINES_GAP + lines.length * LINE : 0),
    picture ? PICTURE_TOP + picture.high + PICTURE_GAP + overRow(agent) - WALK_GAP : 0,
  );
  const gap = Math.max(WALK_GAP, overRow(agent) + UNDER_WORDS); // A tall one in a hat stays 6px clear of the last line.
  return {
    ...says,
    picture,
    room,
    words: title,
    lines,
    tall: tall + gap + (agent.steps ? WALK_ROOM : WALK_BARE),
    timed: lines.some(({ at }) => at),
  };
}

// `over` is empty where the title would only say it again, and the title goes up to its line then. `tall` is its row's.
function card(
  t,
  agent,
  view,
  width,
  tall,
  { over, own: task, who, inFolder, isNamed, title, picture, room, words, lines, timed, isSaid },
) {
  const { box, card: fill, cardOver, cardPress } = lookOf(t),
    now = Date.now();
  const { address, state, steps, wrong } = agent,
    needs = isLoud(agent),
    go = () => goTo(address),
    id = `agent-${address}`,
    own = `home-${address}`,
    since = sinceOf(agent, now, timed);
  const side = v_flex()
    .w(room)
    .flex_none()
    .pt(AGENT_Y)
    .child(
      h_flex()
        .w(width - 2 * AGENT_X) // Over the picture too, so how it stands is in one place on every card.
        .h(LINE)
        .flex_none()
        .gap(6)
        .items_center()
        .children(inFolder ? [icon("mods/tc-files/folder.svg", lookOf(t).faint)] : [])
        .child(
          over
            ? h_flex()
                .flex_1()
                .min_w(0)
                .gap(6)
                .children(
                  [
                    task &&
                      taskWords(t, div().min_w(0).truncate(), { under: true, needs: needs && !inFolder }).child(task),
                    who &&
                      whoWords(
                        t,
                        div()
                          .min_w(0)
                          .max_w(width / 2)
                          .truncate(),
                      ).child(who),
                  ].filter(Boolean),
                )
            : titled(t, title, needs && isNamed)
                .flex_1()
                .min_w(0),
        )
        // The step it stands on has its mark, and one agent has one ring.
        .children(
          steps ? [] : [view.turns?.has(id) ? div().size(RING).flex_none() : stateMark(t, state)].filter(Boolean),
        )
        // How wide what's said after the mark comes out places the ring the page turns there.
        .children(
          isSaid && !since
            ? []
            : [
                h_flex()
                  .id(`tail-${LOADED}-${address}`)
                  .flex_none()
                  .gap(6)
                  .on_size_change((size, cx) => view.turns?.measured(id, size.width / (settings().zoom ?? 1), cx))
                  .children(
                    isSaid
                      ? []
                      : [
                          div()
                            .flex_none()
                            .text_color(stateWords(t, state, t.muted))
                            .child(stateName(state)),
                        ],
                  )
                  .when(Boolean(since), (e) => e.child(div().flex_none().text_color(lookOf(t).faint).child(since))),
              ],
        ),
    )
    .when(Boolean(over), (e) =>
      e.child(
        v_flex()
          .id(`title-${address}`)
          .flex_none()
          .children(words.map((one) => titled(t, one, needs && isNamed))),
      ),
    )
    .child(
      v_flex()
        .id(`lines-${address}`)
        .pt(LINES_GAP)
        .children(
          lines.map(({ words, color, at, mark }) =>
            h_flex()
              .h(LINE)
              .flex_none()
              .gap(8)
              .items_center()
              .child(div().flex_1().min_w(0).truncate().text_color(color).child(words))
              .when(Boolean(at), (e) =>
                e
                  .child(stateMark(t, mark))
                  .child(div().flex_none().ml(-2).text_color(lookOf(t).faint).child(day(at, { now }))),
              ),
          ),
        ),
    );
  const face = div()
    .relative()
    .id(`face-${address}`)
    .w(width)
    .h(AGENT_Y + tall + AGENT_Y)
    .pl(AGENT_X)
    .child(side)
    .child(
      div()
        .absolute()
        .left(AGENT_X)
        .bottom(AGENT_Y)
        .child(walk(t, agent, width - 2 * AGENT_X, view, view.turns?.has(id))),
    )
    .when(Boolean(picture), (e) =>
      e.child(
        picture.el
          .id(`picture-${address}`)
          .absolute()
          .right(AGENT_X)
          .top(AGENT_Y + PICTURE_TOP),
      ),
    );
  const { more, wide, head } = openedCard(t, agent, view, own, width, onAgents);
  return lifted(
    t,
    id,
    lit(t, `${id}-card`, v_flex().w(width).flex_none().bg(fill), {
      radius: box,
      color: cardOver,
      press: cardPress,
      layer: id,
    })
      .rounded(box)
      .cursor_pointer()
      .on_click((_e, cx) => {
        view.cards.hide(cx); // One about to open would come up over the session.
        go();
        cx.notify();
      })
      .on_mouse_down("right", (e, cx) => {
        view.cards.hide(cx);
        view.menu(menuOf(agent), e, cx);
      })
      .child(view.cards.card(own, t, face, more, { below: true, width: wide, head, lights: id })),
    go,
  );
}
// Those with something under way: a session that only sits there has a card on the Agents page.
export const busy = (agent) => agent.state !== "idle" || agent.steps;
// Every agent in its place. `kept` has how they were when the pointer came onto the page: each keeps its
// place and says how it is now, one that has closed stays as it was, and a new one waits. `line` is them on Home's, with those in the cloud, whoever needs you
// first, as the cards that ask you, `asks`, have them, and `asked` are the addresses of those. `lineWas` is that line as it was.
export function crewOf(work, kept = null, asks = []) {
  const live = work?.agents ?? [],
    held = (agent) => {
      const heldProject = kept?.projects?.get(agent.address);
      return heldProject === undefined || heldProject === projectOf(agent) ? agent : { ...agent, heldProject };
    },
    was = kept ? kept.agents.map(held) : live,
    cloud = inCloud(work?.cloud),
    lineWas = [...was, ...(kept ? inCloud(kept.cloud) : cloud)],
    now = new Map([...live, ...cloudAgents(work?.cloud)].map((agent) => [agent.address, agent])),
    place = (agent) => {
      const latest = now.get(agent.address) ?? agent;
      if (kept && agent.row) return { ...latest, heldProject: homeOf(agent) };
      return held(latest);
    };
  const isYours = ({ state }) => state === "blocked",
    turnOf = (agent) => asks.findIndex(({ address }) => address === agent.address) + 1 || asks.length + 1;
  const line = [
    ...lineWas.filter(isYours).sort((a, b) => turnOf(a) - turnOf(b)),
    ...lineWas.filter((agent) => !isYours(agent)),
  ];
  return {
    was,
    all: was.map(place),
    busy: was.filter(busy).map(place),
    line: line.map(place),
    lineWas,
    asked: new Set(asks.map(({ address }) => address)),
  };
}

const acrossOf = ({ main }) => {
  const fit = (least) => Math.floor((main + AGENT_GAP) / (least + AGENT_GAP));
  return Math.max(1, fit(AGENT_LEAST), Math.min(2, fit(AGENT_LEAST_TWO)));
};
// How far into its first draw it still starts another card. Herdr stops a draw at 50ms and shows an error in its place, which a busy
// computer got to in an update (2026-12-25).
const LATE = 32;
// The cards of `shown`, as `one` draws each. The first time, those it has no time for are only their boxes until the draw right after,
// which gets at least one further. Once they've all been there none is a box again, or it would blink.
function inTime(t, shown, one, boxOf) {
  const { motion } = t,
    least = motion?.cards ?? 1;
  let had = 0;
  const all = shown.map((agent, i) => {
    if (had < i || (i >= least && motion?.spent >= LATE)) return boxOf(i);
    had++;
    return one(agent, i);
  });
  if (!motion) return all;
  motion.cards = had < shown.length ? had + 1 : Infinity;
  if (had < shown.length) motion.turnSoon();
  return all;
}
// What the card of each of `agents` has read for it, once it may open.
function reads(view, agents) {
  view.pictures.want(agents, view.looks.cx);
  view.looks.want(agents, ({ address }) => view.cards.live(`home-${address}`) || view.cards.live(`crew-${address}`));
}
// Where the page turns the ring of each card at work, from the corner of all the cards, which stand in groups under a heading 20 high and 8 over
// its own. `wides` and `tall` are each card's, across all groups. What an open card shows lies over the rows above or under its own, and a ring
// would be drawn over that too, so while one is open only its row turns.
function turningIn(t, view, groups, { across, wides, tall, laid }) {
  const spots = [],
    between = view.at.short ? SECTION_SHORT : SECTION;
  let top = 0,
    nth = 0,
    opened = null; // The top of the row with a card open.
  for (const agents of groups) {
    let row = top + 20 + 8;
    for (let i = 0; i < agents.length; i++, nth++) {
      const agent = agents[i],
        col = i % across,
        id = `agent-${agent.address}`,
        high = 2 * AGENT_Y + tall[nth];
      if (col === 0 && i > 0) row += 2 * AGENT_Y + tall[nth - across] + AGENT_GAP;
      const left = wides.slice(nth - col, nth).reduce((sum, wide) => sum + wide, 0) + col * AGENT_GAP;
      if (view.cards.live(`home-${agent.address}`)) opened = row;
      if (stepState(agent.state, agent.wrong) !== "working") continue;
      const lift = t.motion?.has(`${id}-lift`) ? LIFT : 0;
      if (agent.steps) {
        const at = ringAt(t, agent.address, agent.steps, "working", wides[nth] - 2 * AGENT_X, { policy: WALK }),
          end = row + high - AGENT_Y - STEPS_H; // The top of its steps' line, at the bottom of the card.
        if (at) spots.push({ key: id, row, x: left + AGENT_X + at.x, y: end + at.top + at.px / 2 - lift, px: at.px });
      } else {
        const said = !laid[nth].isSaid || Boolean(sinceOf(agent, Date.now(), laid[nth].timed)),
          tail = said ? view.turns.tails.get(id) : 0,
          x = left + wides[nth] - AGENT_X - (tail ? tail + 6 : 0) - RING / 2;
        if (tail !== undefined) spots.push({ key: id, row, x, y: row + AGENT_Y + LINE / 2 - lift });
      }
    }
    if (agents.length) top = row + 2 * AGENT_Y + tall[nth - 1] + between;
  }
  return Object.assign(
    spots.filter(({ row }) => opened === null || row === opened),
    { high: top - between },
  );
}
// The cards of each group, as wide in all of them, so they stand in the same columns.
function grids(t, view, sections) {
  const { at } = view,
    groups = sections.map(({ agents }) => agents),
    shown = groups.flat(),
    across = Math.min(acrossOf(at), Math.max(1, shown.length)), // By all of them, so none gets wider as one changes group.
    width = Math.floor((at.main - AGENT_GAP * (across - 1)) / across);
  // The few px that don't divide go to the first columns, so the last one ends where the page does.
  const over = Math.floor(at.main - AGENT_GAP * (across - 1) - width * across), // Zoomed, a page is part of a px wider.
    wides = groups.flatMap((group) => group.map((_, i) => width + (i % across < over ? 1 : 0)));
  reads(view, shown);
  const laid = sections.flatMap(({ id, agents, name }) =>
    agents.map((agent) => ({
      ...laidOut(t, agent, view, width, Boolean(name)),
      isSaid: !name && stateName(agent.state) === stateName(id), // The heading over it says how it stands (Tommy, 12/28).
    })),
  );
  // Each card is as tall as its row, and a row is only of its own group.
  const tall = groups.flatMap((group, nth) => {
    const from = groups.slice(0, nth).reduce((sum, { length }) => sum + length, 0),
      own = laid.slice(from, from + group.length);
    return own.map((_, i) =>
      Math.max(...own.slice(i - (i % across), i - (i % across) + across).map(({ tall }) => tall)),
    );
  });
  const all = inTime(
    t,
    shown,
    (agent, i) => card(t, agent, view, wides[i], tall[i], laid[i]),
    (i) =>
      div()
        .id(`card-room-${i}`)
        .w(wides[i])
        .h(2 * AGENT_Y + tall[i])
        .flex_none()
        .rounded(lookOf(t).box)
        .bg(lookOf(t).card),
  );
  const cut = { across, wides, tall, laid };
  view.turns?.spot("cards", () => turningIn(t, view, groups, cut), t.motion?.cx);
  // One agent, or two where three fit, still fill the row.
  return groups.map((group) => h_flex().flex_wrap().items_start().gap(AGENT_GAP).children(all.splice(0, group.length)));
}

// What one on Home's line says under its name: what it's doing, or what it did last. A question that has a card over it is on that one, so
// here it's only said that it needs you, as on its card. Only what needs you is as bright as the names.
function doingOf(t, view, agent) {
  const loud = ["blocked", "wrong"].includes(agent.state),
    words = agent.row
      ? cloudDoing(view, agent)
      : agent.state === "blocked" && view.crew.asked.has(agent.address)
        ? "Needs you"
        : saysOf(t, agent).lines.find(({ isTask }) => !isTask)?.words;
  return words ? { words, color: loud ? t.foreground : t.muted } : null;
}
// What the heading of the agents has beside those words: its name, See all, By project and the room between them.
const BESIDE_REST = 262,
  SAYS_LEAST = 100; // Enough for "1 in the back…", which its tooltip has whole.
// Home's: everyone once, on the land of the steps, and the way to the page with their cards.
export function agents(t, view) {
  const { crew, at, running, inCloud, hq } = view,
    behind = running.alone.length,
    empty = !hq && !crew.line.length && !behind && !inCloud.length && view.needs && !view.needs.stale,
    rest = [behind && `${behind} in the background`, restSays(inCloud, crew.line)].filter(Boolean).join(", "),
    // Cut to "1 more i…" it says nothing, and See all has them.
    says = empty
      ? `No agents running${inOnly()}`
      : Math.min(drawnPx(rest, LEAD), SAYS_LEAST) <= at.main - BESIDE_REST
        ? rest || null
        : null;
  reads(
    view,
    crew.line.filter(({ row }) => !row),
  );
  return section(
    "agents",
    h_flex()
      .items_center()
      .gap(12)
      .child(
        heading(t, "agents", "Agents", says, { says: empty ? "Open" : "See all", go: (cx) => view.show("agents", cx) })
          .flex_1()
          .min_w(0),
      )
      .when(empty, (el) => el.child(startButton(t)))
      // Its words end where the column does, and only its fill reaches past it.
      .when(crew.line.length > 0, (el) => el.child(projectButton(t, view).mr(-PROJECT_PAD))),
    hqCard(t, view, at.main, (agent) => doingOf(t, view, agent)),
  );
}
// The Agents page's, every one, under how it stands.
export function cards(t, view) {
  const groups = inGroups(view.crew, view.byProject),
    drawn = grids(t, view, groups);
  return v_flex()
    .gap(view.at.short ? SECTION_SHORT : SECTION)
    .children(groups.map((group, i) => section(`cards-${group.id}`, groupHeading(t, group), drawn[i])));
}
