// The agents as cards, each a glance for someone who doesn't follow them: what it's for, what it's doing now, the last thing
// it finished, and the agent itself standing on the step its work is at. It walks to the next one when the work moves on.
// Every card has its steps the same way, across its bottom from edge to edge, whatever else it says. Beside its words is the picture
// the agent saved of its work, when it has one (home-pictures.js).
// Resting on one opens the sidebar's own card with the rest, and with what the agent has in front of it, like its last
// change (home-looks.js).

import { div, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agentCard, cardFacts, goalOf } from "./shared/agent-card.js";
import { appIcon } from "./shared/app-icon.js";
import { codeFont } from "./shared/code-font.js";
import { forTheme } from "./shared/doc-images.js";
import { figures } from "./shared/figures.js";
import { day, duration, thousands } from "./shared/format.js";
import { laterThan } from "./shared/home-data.js";
import { textPx, wordLines } from "./shared/lines.js";
import { isMany, placeOf, projectOf, withProject } from "./shared/projects.js";
import { ICON, TEXT, isDark, lookOf } from "./shared/look.js";
import { HELD, isStill, lifted, lit } from "./shared/motion.js";
import { CHECKED_MS, STEPS_H, middleOf, stepLine, whereIn } from "./shared/steps-view.js";
import { LIVE, stateColor, stateMark, stateName, stateWords, stepState } from "./shared/work-states.js";
import { character } from "./characters.js";
import { goTo, heading, icon, section } from "./home-parts.js";
import {
  AGENT_GAP,
  AGENT_HIGH,
  AGENT_LEAST,
  AGENT_LEAST_TWO,
  AGENT_X,
  AGENT_Y,
  CODE,
  CODE_LINE,
  GOAL,
  LOOK,
  LOOK_NAME,
  LOOK_X,
  PICTURE,
  PICTURE_AT,
  PICTURE_IN,
  SMALL,
  WALKER,
  WALKERS,
  WALK_ROOM,
  addedLine,
  removedLine,
} from "./home-style.js";

// How many rows of cards Home shows before the rest are one click away: one on a short page and three on a tall one.
// In one column a row is a single card, so it takes one more.
const rowsOn = (at, across) => (at.short ? 1 : (at.tall ? 3 : 2) + (across === 1 ? 1 : 0));
// A walk to the next step. Slower than a control's motion, since nobody is waiting on it and it should be seen. The step it
// leaves gets its check first.
const WALK = { duration: 600, delay: CHECKED_MS, easing: "ease-in-out" },
  ARRIVED = { duration: 150, easing: "ease-out", delay: CHECKED_MS + 450 };

// ---- what it has in front of it

export function took(ms) {
  const minutes = Math.floor(ms / 60_000);
  return minutes < 1 ? "under 1m" : minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}
const JOB = {
  passed: ["done", "passed"],
  failed: ["wrong", "failed"],
  running: ["waiting", ""],
  waiting: ["next", "not started"],
  stopped: ["wrong", "cancelled"],
  skipped: [null, "skipped"],
};
const RANK = ["failed", "stopped", "running", "waiting", "passed", "skipped"];
export function jobSays({ state, from, to }, now) {
  const [, word] = JOB[state];
  if (state === "running") return `${took(now - from)} so far`;
  return ["passed", "failed"].includes(state) && from && to ? `${word} in ${took(to - from)}` : word;
}

const JOB_H = 24,
  STEP_H = 18,
  jobPx = (job) => JOB_H + (job.step ? STEP_H : 0);
function jobs(t, { jobs: all }, tall, now) {
  const sorted = [...all].sort((a, b) => RANK.indexOf(a.state) - RANK.indexOf(b.state)),
    rows = [];
  let left = tall - 12;
  for (const [i, job] of sorted.entries()) {
    if (left < jobPx(job) + (i < sorted.length - 1 ? JOB_H : 0)) break;
    left -= jobPx(job);
    rows.push(job);
  }
  return v_flex()
    .size_full()
    .px(LOOK_X)
    .py(6)
    .children(
      rows.map((job) =>
        v_flex()
          .child(
            h_flex()
              .h(JOB_H)
              .gap(8)
              .items_center()
              .child(
                h_flex()
                  .w(ICON)
                  .flex_none()
                  .justify_center()
                  .child(
                    JOB[job.state][0]
                      ? stateMark(t, JOB[job.state][0])
                      : icon("mods/tc-docs/minus.svg", lookOf(t).steps.skipped, 10),
                  ),
              )
              .child(div().flex_1().min_w(0).truncate().child(job.name))
              .child(
                div()
                  .flex_none()
                  .text_color(job.state === "failed" ? stateColor(t, "wrong") : t.dim)
                  .child(jobSays(job, now)),
              ),
          )
          .when(Boolean(job.step), (e) =>
            e.child(
              div()
                .h(STEP_H)
                .line_height(`${STEP_H}px`)
                .pl(ICON + 8)
                .truncate()
                .text_color(t.muted)
                .child(job.step),
            ),
          ),
      ),
    )
    .when(rows.length < all.length, (e) =>
      e.child(
        h_flex()
          .h(JOB_H)
          .items_center()
          .pl(ICON + 8)
          .text_color(t.dim)
          .child(`${all.length - rows.length} more`),
      ),
    );
}

const code = (t, { lines }, tall) =>
  v_flex()
    .size_full()
    .overflow_hidden()
    .map(codeFont())
    .text_size(CODE)
    .children(
      lines.slice(0, Math.ceil(tall / CODE_LINE)).map(([sign, text]) =>
        h_flex()
          .h(CODE_LINE)
          .flex_none()
          .items_center()
          .px(LOOK_X)
          .gap(6)
          .whitespace_nowrap()
          .when(sign !== " ", (e) => e.bg(sign === "+" ? addedLine(t) : removedLine(t)))
          .child(
            div()
              .w(8)
              .flex_none()
              .text_color(sign === "+" ? t.added_words : t.removed)
              .child(sign === "-" ? "−" : sign),
          )
          .child(
            div()
              .text_color(sign === " " ? t.dim : t.foreground)
              .child(text),
          ),
      ),
    );

// The top of it, as wide as the card, since a picture's title and its first panel are up there.
const picturePx = ({ size }, wide) => (size ? Math.round((wide * size.height) / size.width) : wide);
const picture = (t, it, _tall, _now, wide) =>
  image(forTheme({ path: it.image, light: it.light }, t).path)
    .w(wide)
    .h(picturePx(it, wide))
    .flex_none()
    .rounded_t(lookOf(t).corner - 1);

const DRAWS = { image: picture, change: code, run: jobs };
// How tall each is whole, so a short one has no empty room under it.
const WHOLE = {
  image: picturePx,
  change: ({ lines }) => lines.length * CODE_LINE,
  run: ({ jobs: all }) => 12 + all.reduce((px, job) => px + jobPx(job), 0),
};
// Null with nothing in front of it, or nothing known yet.
function look(t, id, it, wide) {
  if (!it) return null;
  const counts =
    it.kind === "change"
      ? [
          it.added &&
            div()
              .text_color(t.added_words)
              .child(figures(`+${thousands(it.added)}`, SMALL)),
          it.removed &&
            div()
              .text_color(t.removed)
              .child(figures(`−${thousands(it.removed)}`, SMALL)),
        ].filter(Boolean)
      : [];
  const tall = Math.min(LOOK, WHOLE[it.kind](it, wide));
  return v_flex()
    .id(`look-${id}`)
    .w_full()
    .flex_none()
    .overflow_hidden()
    .rounded(lookOf(t).corner)
    .border_1()
    .border_color(lookOf(t).rule)
    .bg(t.background)
    .child(
      div()
        .id(`look-room-${id}`)
        .h(tall)
        .w_full()
        .flex_none()
        .overflow_hidden()
        .child(DRAWS[it.kind](t, it, tall, Date.now(), wide)),
    )
    .child(
      h_flex()
        .h(LOOK_NAME)
        .flex_none()
        .px(LOOK_X)
        .gap(8)
        .items_center()
        .border_t_1()
        .border_color(lookOf(t).rule)
        .text_size(SMALL)
        .text_color(t.muted)
        .child(
          div()
            .flex_1()
            .min_w(0)
            .truncate()
            .text_ellipsis_middle()
            .child(it.name ?? ""),
        )
        .children(counts),
    );
}

// ---- the agent on its steps

// Nothing is known of its work, so there are no steps: five empty marks would read as none of them done.
const UNKNOWN = { name: "No steps", count: "" },
  NOTHING = { name: "", count: "" };
const BESIDE = 6; // Between it and the words.
const CLEAR = 3; // Between its feet and the mark, which can stand a px over the line's box, or an × reads as part of them.

// It walks with its ring, so only when its step has just changed (`walks` in motion.js). The five names are on the card that opens.
function walk(t, agent, room, view) {
  const { address, steps, state, wrong } = agent,
    { size, under } = WALKERS[agent.app?.icon] ?? WALKER,
    body = Boolean(agent.app?.icon);
  const now = steps ? steps.findIndex(({ at }) => at === "now") : -1,
    at = !steps ? 0 : now < 0 ? steps.length - 1 : now,
    stand = STEPS_H + CLEAR - under,
    middle = middleOf(at, room);
  const { name, count } = steps ? (whereIn(steps, state) ?? NOTHING) : UNKNOWN; // At it again after it shipped: its state is at the card's top.
  // It stands over the middle of its step's mark, and within the card at both ends. Its words go ahead of it on the last step, and wherever they don't fit after it.
  const x = Math.round(Math.max(0, Math.min(room - size, middle - size / 2))),
    ahead = x + size + BESIDE + textPx(`${name} ${count}`, SMALL) > room,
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
      .children(
        on
          ? [
              div()
                .font_medium()
                .text_color(steps ? t.foreground : t.muted)
                .child(name),
              count && div().text_color(t.muted).child(count),
            ].filter(Boolean)
          : [],
      );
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
          .child(stepLine(t, address, steps, stepState(state, wrong), room, { policy: WALK })),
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
                character(t, agent, () => appIcon(agent.app, size, t), {
                  size,
                  id: `walker-${id}`,
                  card: `agent-${address}`,
                  turn: view.crew.busy.indexOf(agent),
                  entries: view.log.entries,
                  arrived: at === (steps?.length ?? 1) - 1,
                }),
                says("step", !ahead),
              ]
            : [says("step", !ahead)],
        ),
    );
}

// ---- the card

// The one that opens on it is as wide as it is, where that leaves its lines room, and never so wide its lines are hard to follow.
const CARD_LEAST = 300,
  CARD_MOST = 340,
  CARD_SIDES = 2 * 14 + 2;
// With a picture it's wider, so the picture can be read, and it runs across the top, inside the card's edge.
const OPENED = 400,
  OPENED_PICTURE = { least: 120, most: 300 };
const LINE = 20;
// Whether two lines say the same: the log cuts a long one and drops its full stop.
const plain = (words) => words.trim().toLowerCase().replace(/[.:]$/, "");
function same(one, other) {
  const [a, b] = [plain(one ?? ""), plain(other ?? "")];
  return (
    a === b || (a.endsWith("…") && b.startsWith(a.slice(0, -1))) || (b.endsWith("…") && a.startsWith(b.slice(0, -1)))
  );
}

// What a card has to say: { over, inFolder, title, lines }. `over` is the quiet words above the title: whose work it is, or the folder of
// one with no goal known, whose own name is the title then. `usual` is the project most cards share, which none of those says. A line is there only when something said it: what the agent
// reports now, red or orange when that's what stops it, and what it finished last. One that ended has just the last, unless it did
// something else since.
export function saysOf(t, agent, usual = null) {
  const { name, state, says, finished, folder } = agent,
    goal = goalOf(agent),
    color = stateWords(t, state);
  const project = projectOf(agent),
    place = folder?.split(/[\\/]/).filter(Boolean).at(-1) ?? "",
    own = goal ? name : same(place, name) || (place === project && isMany()) ? "" : place,
    over =
      project || state !== "blocked"
        ? withProject(own, project, false, usual)
        : [own, placeOf(project)].filter(Boolean).join(", "),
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
  return { over, inFolder: !goal && Boolean(own), title: goal ?? name, lines: lines.filter(Boolean) };
}
// How long it has been that way, or when it ended, which what it finished says for itself when its line has its
// time (`timed`). One whose work shipped goes back to that after a later turn, so when it came to rest isn't when it shipped.
function sinceOf(agent, now, timed) {
  const { state, since, finished } = agent;
  if (finished && (state === "shipped" || (!LIVE.has(state) && !laterThan(agent, finished))))
    return timed ? null : day(finished.at, { now });
  if (!since || state === "shipped") return null;
  return !LIVE.has(state) ? day(since, { now }) : now - since < 60_000 ? null : duration(now - since);
}

const titled = (t, words) =>
  div().h(LINE).truncate().text_size(GOAL).line_height(`${LINE}px`).font_medium().text_color(t.foreground).child(words);
// How many lines a card has under its first, in all, and how many of them what it's for may take.
const LINES = 4,
  TITLE = 2,
  TITLE_NARROW = 3;
// Beside a picture, how much room what it finished needs to have its time on its line. With less the time is up beside its state.
const TIMED_AT = 240;
// What one card shows, laid out: { picture, room, words, lines, timed } and what it says. `room` is the words'. Beside a picture they
// have about half the card, so what it does now can take two lines, and what it's for (`words`) a third when that needs only one. `timed` says
// whether one of the lines has its time.
function laidOut(t, agent, view, width) {
  const says = saysOf(t, agent, view.usual),
    picture = width >= PICTURE_AT ? view.pictures.of(agent, "small", isDark(t)) : null;
  const room = width - AGENT_X - (picture ? 12 + PICTURE.wide + PICTURE_IN : AGENT_X),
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
  return { ...says, picture, room, words: title, lines, timed: lines.some(({ at }) => at) };
}

// `over` is empty where the title would only say it again, and the title goes up to its line then.
function card(t, agent, view, width, { over, inFolder, title, picture, room, words, lines, timed }) {
  const { box, card: fill, cardOver, cardPress } = lookOf(t),
    wide = Math.min(CARD_MOST, Math.max(CARD_LEAST, width)),
    now = Date.now();
  const { address, state } = agent,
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
        .h(LINE)
        .flex_none()
        .gap(6)
        .items_center()
        .children(inFolder ? [icon("mods/tc-files/folder.svg", lookOf(t).faint)] : [])
        .child(
          over
            ? div()
                .flex_1()
                .min_w(0)
                .truncate()
                .when(!over.includes("…"), (e) => e.text_ellipsis_middle())
                .text_color(t.muted)
                .child(over)
            : titled(t, title).flex_1().min_w(0).text_ellipsis_middle(),
        )
        .children([stateMark(t, state)].filter(Boolean))
        .child(
          div()
            .flex_none()
            .text_color(stateWords(t, state, t.muted))
            .child(stateName(state)),
        )
        .when(Boolean(since), (e) => e.child(div().flex_none().text_color(lookOf(t).faint).child(since))),
    )
    .when(Boolean(over), (e) =>
      e.child(
        v_flex()
          .id(`title-${address}`)
          .flex_none()
          .children(words.map((one) => titled(t, one))),
      ),
    )
    .child(
      v_flex()
        .id(`lines-${address}`)
        .pt(6)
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
    .h(AGENT_HIGH)
    .pl(AGENT_X)
    .child(side)
    .child(
      div()
        .absolute()
        .left(AGENT_X)
        .bottom(AGENT_Y)
        .child(walk(t, agent, width - 2 * AGENT_X, view)),
    )
    .when(Boolean(picture), (e) =>
      e.child(
        image(picture.image)
          .id(`picture-${address}`)
          .absolute()
          .right(PICTURE_IN)
          .top(PICTURE_IN)
          .w(PICTURE.wide)
          .h(PICTURE.high)
          .rounded(box - PICTURE_IN),
      ),
    );
  // The card that opens on it.
  const drawn = view.pictures.across(t, agent, OPENED - 2, OPENED_PICTURE, box - 1),
    big = view.cards.asOpened(own, "picture", Boolean(drawn)) ? drawn : null,
    openWide = big ? OPENED : wide;
  // Under a picture of the work, a change says little more, but the CI run it waits on does.
  const newest = () => {
    const it = view.looks.of(agent);
    return big && it?.kind !== "run" ? null : it;
  };
  // A run's jobs go on under your eyes. Anything else that comes once the card is up is in the next one.
  const seen = () => {
    const it = newest(),
      had = view.cards.asOpened(own, "seen", it);
    return had?.kind === "run" && it?.url === had.url ? it : had;
  };
  const more = () =>
    agentCard(t, {
      ...cardFacts(t, agent, view.cards.asOpened(own, "said", view.looks.said(agent, view.cards.openingOf(own)))),
      shows: look(t, address, seen(), openWide - CARD_SIDES),
      room: openWide - CARD_SIDES,
    });
  // A line under the picture, since one of a page is as white as the card in light and its words would read as the card's.
  const head = big && {
    high: big.high + 1,
    el: v_flex()
      .flex_none()
      .child(big.el.id(`opened-${address}`))
      .child(div().h(1).w_full().bg(lookOf(t).rule)),
  };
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
        go();
        cx.notify();
      })
      .child(view.cards.card(own, t, face, more, { below: true, width: openWide, head, lights: id })),
    go,
  );
}
// Those with something under way: a session that only sits there has a card on the Agents page.
export const busy = (agent) => agent.state !== "idle" || agent.steps;
// Every agent in its place, and which have a card on Home. `kept` is how they were when the pointer came onto the page: each keeps its
// place and says how it is now, one that has closed stays as it was, and a new one waits.
export function crewOf(work, kept = null) {
  const live = work?.agents ?? [];
  if (!kept) return { all: live, busy: live.filter(busy) };
  const now = new Map(live.map((agent) => [agent.address, agent])),
    place = (agent) => now.get(agent.address) ?? agent;
  return { all: kept.map(place), busy: kept.filter(busy).map(place) };
}

const acrossOf = ({ main }) => {
  const fit = (least) => Math.floor((main + AGENT_GAP) / (least + AGENT_GAP));
  return Math.max(1, fit(AGENT_LEAST), Math.min(2, fit(AGENT_LEAST_TWO)));
};
function grid(t, view, shown) {
  const { at, work } = view,
    across = Math.min(acrossOf(at), shown.length || 1),
    width = Math.floor((at.main - AGENT_GAP * (across - 1)) / across);
  view.pictures.want(shown, view.looks.cx);
  view.looks.want(shown, work.agents, ({ address }) => view.cards.live(`home-${address}`));
  // One agent, or two where three fit, still fill the row.
  return h_flex()
    .flex_wrap()
    .items_start()
    .gap(AGENT_GAP)
    .children(shown.map((agent) => card(t, agent, view, width, laidOut(t, agent, view, width))));
}

// Home's: a few of them, and the way to the page with every one and its steps.
export function agents(t, view) {
  const { all, busy } = view.crew,
    across = acrossOf(view.at),
    shown = busy.slice(0, across * rowsOn(view.at, across));
  if (!shown.length) return null;
  return section(
    "agents",
    heading(t, "agents", "Agents", all.length, { says: "See all", go: (cx) => view.show("agents", cx) }),
    grid(t, view, shown),
  );
}
// The Agents page's, every one.
export const cards = (t, view) => grid(t, view, view.crew.all);
