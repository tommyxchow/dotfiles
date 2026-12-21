// The agents as cards: what each one has in front of it (looks.js), its name and state, the line it says it's on, and
// the agent itself standing on the step its work is at. It walks to the next one when the work moves on. The rest,
// like its task and what it did lately, is on the card that resting on its name opens, the sidebar's own.

import { div, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agentCard, cardFacts } from "./shared/agent-card.js";
import { appIcon } from "./shared/app-icon.js";
import { codeFont } from "./shared/code-font.js";
import { figures } from "./shared/figures.js";
import { thousands } from "./shared/format.js";
import { flat } from "./shared/decision.js";
import { textPx } from "./shared/lines.js";
import { ICON, TEXT, lookOf } from "./shared/look.js";
import { isStill, lifted, lit } from "./shared/motion.js";
import { greenText } from "./shared/status.js";
import { STEPS } from "./shared/steps.js";
import { slotIn, slotLeft, slotTop, stepBar } from "./shared/steps-view.js";
import { stateColor, stateMark, workColor } from "./shared/work-states.js";
import { goTo, heading, icon, section } from "./home-parts.js";
import { nowOf } from "./home-steps.js";
import { AGENT_GAP, AGENT_LEAST, AGENT_LEAST_TWO, AGENT_PAD, AGENT_X, CODE, CODE_LINE, LEAD, LOOK, LOOK_NAME, LOOK_SHORT, LOOK_X, MAT, SMALL, WALKER, WALKERS, WALK_ROOM, addedLine, removedLine } from "./home-style.js";

// How many rows of cards Home shows before the rest are one click away: one on a short page and three on a tall one.
// In one column a row is a single card, so it takes one more.
const rowsOn = (at, across) => (at.short ? 1 : (at.tall ? 3 : 2) + (across === 1 ? 1 : 0));
// The corner of what's in front of it, level with the card's around it.
const inner = (t) => lookOf(t).box - AGENT_PAD;
// A walk to the next step. Slower than a control's motion, since nobody is waiting on it and it should be seen.
const WALK = { duration: 600, easing: "ease-in-out" }, ARRIVED = { duration: 150, easing: "ease-out", delay: 450 };

// ---- what it has in front of it

export function took(ms) {
  const minutes = Math.floor(ms / 60_000);
  return minutes < 1 ? "under 1m" : minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}
const JOB = { passed: ["shipped", "passed"], failed: ["wrong", "failed"], running: ["waiting", ""], waiting: ["next", "not started"], stopped: ["wrong", "cancelled"], skipped: [null, "skipped"] };
const RANK = ["failed", "stopped", "running", "waiting", "passed", "skipped"];
export function jobSays({ state, from, to }, now) {
  const [, word] = JOB[state];
  if (state === "running") return `${took(now - from)} so far`;
  return ["passed", "failed"].includes(state) && from && to ? `${word} in ${took(to - from)}` : word;
}

const JOB_H = 24, STEP_H = 18;
function jobs(t, { jobs: all }, tall, now) {
  const sorted = [...all].sort((a, b) => RANK.indexOf(a.state) - RANK.indexOf(b.state)), highOf = (job) => JOB_H + (job.step ? STEP_H : 0), rows = [];
  let left = tall - 12;
  for (const [i, job] of sorted.entries()) { if (left < highOf(job) + (i < sorted.length - 1 ? JOB_H : 0)) break; left -= highOf(job); rows.push(job); }
  return v_flex().size_full().px(LOOK_X).py(6).children(rows.map((job) => v_flex()
    .child(h_flex().h(JOB_H).gap(8).items_center()
      .child(h_flex().w(ICON).flex_none().justify_center().child(JOB[job.state][0] ? stateMark(t, JOB[job.state][0]) : icon("mods/tc-docs/minus.svg", lookOf(t).steps.skipped, 10)))
      .child(div().flex_1().min_w(0).truncate().child(job.name)).child(div().flex_none().text_color(job.state === "failed" ? stateColor(t, "wrong") : t.dim).child(jobSays(job, now))))
    .when(Boolean(job.step), (e) => e.child(div().h(STEP_H).line_height(`${STEP_H}px`).pl(ICON + 8).truncate().text_color(t.muted).child(job.step)))))
    .when(rows.length < all.length, (e) => e.child(h_flex().h(JOB_H).items_center().pl(ICON + 8).text_color(t.dim).child(`${all.length - rows.length} more`)));
}

const code = (t, { lines }, tall) => v_flex().size_full().overflow_hidden().map(codeFont()).text_size(CODE)
  .children(lines.slice(0, Math.ceil(tall / CODE_LINE)).map(([sign, text]) => h_flex().h(CODE_LINE).flex_none().items_center().px(LOOK_X).gap(6).whitespace_nowrap().when(sign !== " ", (e) => e.bg(sign === "+" ? addedLine(t) : removedLine(t)))
    .child(div().w(8).flex_none().text_color(sign === "+" ? greenText(t) : t.ansi1).child(sign === "-" ? "−" : sign)).child(div().text_color(sign === " " ? t.dim : t.foreground).child(text))));

// The top of it, as wide as the card, since a picture's title and its first panel are up there. One too low to fill
// the box sits in the middle with room all round, so it looks placed rather than cut short.
function picture(t, { image: path, size }, tall, _now, wide) {
  const highAt = (width) => (size ? Math.round((width * size.height) / size.width) : width);
  if (highAt(wide) >= tall) return image(path).w(wide).h(highAt(wide)).flex_none().rounded_t(inner(t) - 1);
  const inside = wide - 2 * MAT;
  return h_flex().size_full().items_center().justify_center().bg(lookOf(t).mat).child(image(path).w(inside).h(Math.min(highAt(inside), tall)).flex_none().rounded(4));
}

const words = (t, { words: said }) => div().size_full().px(LOOK_X).py(8).overflow_hidden().line_height("18px").text_color(t.muted).child(said);
const none = (t) => h_flex().size_full().items_center().justify_center().text_color(t.dim).child("Nothing to show");

const DRAWS = { image: picture, change: code, run: jobs, words, none };
// How much room what an agent has in front of it needs: none when there's nothing, or only the line the card says anyway,
// and less for a few words than for a picture or a change. One not known yet keeps its room, so nothing jumps as it comes.
export function roomFor(it, says, wide, most) {
  if (it?.kind === "none") return 0;
  if (it?.kind !== "words") return most;
  const lines = it.words.split("\n").reduce((sum, line) => sum + Math.max(1, Math.ceil(textPx(line, TEXT) / (wide - 2 * LOOK_X))), 0);
  return flat(it.words) === flat(says) ? 0 : lines <= 3 ? Math.min(most, LOOK_SHORT) : most;
}

function look(t, id, it, tall, wide) {
  const counts = it?.kind === "change" ? [it.added && div().text_color(greenText(t)).child(figures(`+${thousands(it.added)}`, SMALL)), it.removed && div().text_color(t.ansi1).child(figures(`−${thousands(it.removed)}`, SMALL))].filter(Boolean) : [];
  const bare = it?.kind === "none", name = it?.kind === "words" ? "Last said" : it?.name ?? "";
  return v_flex().id(`look-${id}`).w_full().flex_none().overflow_hidden().rounded(inner(t)).border_1().border_color(lookOf(t).rule).bg(t.background)
    .child(div().h(bare ? tall + LOOK_NAME : tall).w_full().flex_none().overflow_hidden().children(it ? [DRAWS[it.kind](t, it, tall, Date.now(), wide)] : []))
    .when(!bare, (e) => e.child(h_flex().h(LOOK_NAME).flex_none().px(LOOK_X).gap(8).items_center().border_t_1().border_color(lookOf(t).rule).text_size(SMALL).text_color(t.muted)
      .child(div().flex_1().min_w(0).truncate().text_ellipsis_middle().child(name)).children(counts)));
}

// ---- the agent on its steps

// Nothing is known of its work, so no step is done, skipped or under way. One that finished has no step still to come.
const unknown = ({ state }) => (state === "done" ? "No steps recorded" : "No step yet");
const NONE = STEPS.map(({ id }) => ({ id, at: "next" }));

function walk(t, agent, room) {
  const { address, steps, state, wrong } = agent, { size, under } = WALKERS[agent.app?.icon] ?? WALKER, body = agent.app && appIcon(agent.app, size, t), slot = slotIn(room);
  const now = steps ? steps.findIndex(({ at }) => at === "now") : -1, at = !steps ? 0 : now < 0 ? 5 : now, left = slotLeft(at, slot), stand = slotTop(t) - under;
  const color = steps && workColor(t, state === "shipped" ? "idle" : state, wrong), label = !steps ? unknown(agent) : now === 5 ? "To ship" : steps[at].name; // "Shipped" would say it has.
  // On the last step it stands at the very end and the name goes ahead of it, where there's room, once it's there.
  const last = at === 5, x = last ? left + slot - size : left, moves = !isStill(), says = (id, on) => h_flex().id(`${id}-${address}`).h(size).text_size(SMALL).text_color(t.muted).whitespace_nowrap().child(on ? label : "");
  return div().relative().w(room).h(WALK_ROOM).flex_none()
    .child(div().absolute().left(0).bottom(0).child(stepBar(t, address, steps ?? NONE, color, slot)))
    .child(says("ahead", last).absolute().bottom(stand).left(0).w(x - 4).justify_end().opacity(last ? 1 : 0).when(moves, (e) => e.transition("opacity", last ? ARRIVED : { duration: 1 })))
    .child(h_flex().id(`walker-${address}`).absolute().bottom(stand).left(x).gap(4).items_center()
      .when(moves, (e) => e.transition("left", WALK)).children(body ? [body, says("step", !last)] : [says("step", !last)]));
}

// ---- the card

// The one that opens on it is as wide as it is, where that leaves its lines room.
const CARD_LEAST = 300, CARD_MOST = 340;

function card(t, agent, view, width, tall) {
  const { box, card: fill, cardOver, cardPress } = lookOf(t);
  const { address, name, state } = agent, [says, color] = nowOf(t, agent), wide = width - 2 * AGENT_PAD - 2, go = () => goTo(address), id = `agent-${address}`, mark = stateMark(t, state === "done" ? "shipped" : state);
  const foot = v_flex().id(`foot-${address}`).w(width).px(AGENT_X).pt(8).pb(12)
    .child(h_flex().h(20).gap(8).items_center().child(div().flex_1().min_w(0).truncate().text_ellipsis_middle().text_size(LEAD).font_medium().text_color(t.foreground).child(name)).child(h_flex().w(ICON).flex_none().justify_center().children(mark ? [mark] : [])))
    .child(div().h(20).line_height("20px").truncate().text_color(color).child(says))
    .child(div().pt(6).child(walk(t, agent, width - 2 * AGENT_X)));
  return lifted(t, id, lit(t, `${id}-card`, v_flex().w(width).flex_none().bg(fill), { radius: box, color: cardOver, press: cardPress, layer: id }).rounded(box).cursor_pointer()
    .on_click((_e, cx) => { go(); cx.notify(); })
    .when(tall > 0, (e) => e.child(div().p(AGENT_PAD).pb(0).child(look(t, address, view.looks.of(agent), tall, wide))))
    .child(view.cards.card(`home-${address}`, t, foot, () => agentCard(t, cardFacts(t, agent, view.looks.said(agent, view.cards.openingOf(`home-${address}`)))), { below: true, width: Math.min(CARD_MOST, Math.max(CARD_LEAST, width)) })), go);
}

// Those with something under way: a session that only sits there has a card on the Agents page.
const busy = (agent) => agent.state !== "idle" || agent.steps;

const acrossOf = ({ main }) => { const fit = (least) => Math.floor((main + AGENT_GAP) / (least + AGENT_GAP)); return Math.max(1, fit(AGENT_LEAST), Math.min(2, fit(AGENT_LEAST_TWO))); };
function grid(t, view, shown) {
  const { at, work } = view, across = Math.min(acrossOf(at), shown.length || 1), width = Math.floor((at.main - AGENT_GAP * (across - 1)) / across), most = at.short ? LOOK_SHORT : LOOK;
  view.looks.want(shown, work.agents);
  // One agent, or two where three fit, still fill the row. A row is as high as its fullest card, so its steps stay level.
  const needs = shown.map((agent) => roomFor(view.looks.of(agent), nowOf(t, agent)[0], width - 2 * AGENT_PAD - 2, most)), highOf = (i) => { const from = i - (i % across); return Math.max(...needs.slice(from, from + across)); };
  return h_flex().flex_wrap().items_start().gap(AGENT_GAP).children(shown.map((agent, i) => card(t, agent, view, width, highOf(i))));
}

// Home's: a few of them, and the way to the page with every one and its steps.
export function agents(t, view) {
  const all = view.work?.agents ?? [], across = acrossOf(view.at), shown = all.filter(busy).slice(0, across * rowsOn(view.at, across));
  if (!shown.length) return null;
  return section("agents", heading(t, "agents", "Agents", all.length, { says: "See all", go: (cx) => view.show("agents", cx) }), grid(t, view, shown));
}
// The Agents page's, every one.
export const cards = (t, view) => grid(t, view, view.work.agents);
