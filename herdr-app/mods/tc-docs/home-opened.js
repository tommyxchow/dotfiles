// The card that opens on an agent on Home and on Agents: the sidebar's own (shared/agent-card.js) under the whole of the picture the
// agent saved (home-pictures.js), and with the CI run it waits on (home-looks.js). What's in it is whole or isn't there, so it has no code
// and no part of a picture.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agentCard, cardFacts } from "./shared/agent-card.js";
import { openDoc } from "./shared/open-page.js";
import { WORK } from "./shared/home-data.js";
import { ICON, lookOf, nested, distance } from "./shared/look.js";
import { opens } from "./shared/saved-picture.js";
import { quiets, told } from "./shared/tell.js";
import { opened, stateColor, stateMark } from "./shared/work-states.js";
import { goTo, icon } from "./home-parts.js";
import { LOOK, LOOK_NAME, LOOK_X, PICTURE_OPENED, SMALL } from "./home-style.js";

// ---- the CI run it waits on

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
    .py(distance.ends)
    .children(
      rows.map((job) =>
        v_flex()
          .child(
            h_flex()
              .h(JOB_H)
              .gap(distance.next)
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

// A CI run's jobs, or null with none. A short list has no empty room under it.
const wholeJobs = ({ jobs: all }) => 12 + all.reduce((px, job) => px + jobPx(job), 0);
function look(t, id, run) {
  if (!run?.jobs.length) return null;
  const tall = Math.min(LOOK, wholeJobs(run));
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
        .h(tall)
        .w_full()
        .flex_none()
        .overflow_hidden()
        .child(jobs(t, run, tall, Date.now())),
    )
    .child(
      h_flex()
        .h(LOOK_NAME)
        .flex_none()
        .px(LOOK_X)
        .items_center()
        .border_t_1()
        .border_color(lookOf(t).rule)
        .text_size(SMALL)
        .text_color(t.muted)
        .child(div().flex_1().min_w(0).truncate().text_ellipsis_middle().child(run.name)),
    );
}

// ---- the card

// The one that opens on it is as wide as it is, where that leaves its lines room, and never so wide its lines are hard to follow.
const CARD_LEAST = 300,
  CARD_MOST = 340,
  CARD_SIDES = 2 * 14 + 2;
// With a picture it's wider, so the picture can be read: its frame's room, its own edge and the card's, and what it's set in by.
const INSET = 8,
  OPENED = PICTURE_OPENED.wide + 2 + 2 + 2 * INSET;

// `own` is its id among the cards that open, and `width` how wide what it opens on is. Gives { more, wide, head } as hover-card.js takes them.
export function openedCard(t, agent, view, own, width, shown = (agent) => agent) {
  const { address } = agent,
    round = nested(lookOf(t).box, INSET + 1);
  const drawn = view.pictures.framed(t, agent, "big", PICTURE_OPENED, round),
    big = view.cards.asOpened(own, "picture", Boolean(drawn)) ? drawn : null,
    wide = big ? OPENED : Math.min(CARD_MOST, Math.max(CARD_LEAST, width));
  // Its jobs go on under your eyes. A run that comes once the card is up is in the next one.
  const run = () => {
    const it = view.looks.of(agent),
      had = view.cards.asOpened(own, "run", it);
    return it?.url === had?.url ? it : had;
  };
  // The page isn't drawn for what only this card has (`onHome`), so it takes that as it is now.
  const now = () => told(WORK)?.agents?.find((one) => one.address === address) ?? agent;
  const more = () => {
    const agent = shown(now());
    view.cards.heard = quiets();
    return agentCard(t, {
      ...cardFacts(
        t,
        agent,
        view.cards.asOpened(own, "said", view.looks.said(agent, view.cards.openingOf(own))),
        view.cards.moving(own),
      ),
      doc: view.cards.asOpened(own, "doc", agent.doc),
      leaving: (cx) => view.cards.hide(cx),
      shows: look(opened(t), address, run()),
      room: wide - CARD_SIDES,
    });
  };
  // Set in, with an edge of its own, since it's often of Herdr itself and would read as the card's own rows. A press opens the one it's of, big.
  const head = big && {
    high: big.high + INSET,
    el: v_flex()
      .flex_none()
      .px(INSET)
      .pt(INSET)
      .child(opens(t, `opened-${address}`, view.pictures.whole(agent), big.el, (cx) => view.cards.hide(cx), { round })),
  };
  return { more, wide, head };
}

// A right click on an agent, as on its row in the sidebar.
export const menuOf = ({ address, doc }) => [
  { id: "agent-session", label: "Go to session", action: () => goTo(address) },
  ...(doc ? [{ id: "agent-doc", label: "Open its doc", action: () => openDoc(doc.path) }] : []),
];
