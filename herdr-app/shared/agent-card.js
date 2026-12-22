// What a card about one agent says, in the order it's asked: what it's for, what it's doing now, how far it got, then
// what it said last, what it did lately and how full it is. The sidebar's rows open it on hover, and the Home
// page's cards are made of the same parts. `facts` is plain data, so any view can fill it in:
// { id, name, icon, state, says, age, task, note, steps, now, work: [{ icon, color, says, counts, url }], doing, said, model, context: { percent, says, high },
//   did: [{ id, icon, title, at }] }, and every one but `id` and `name` can be missing.
// `counts` are the lines a change has, drawn before what `says` of them. `task` is what it's for, `note` a quiet line under the name, like whose work it is, and `shows` an element of the view's own.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { kindIcon } from "./activity-view.js";
import { appIcon } from "./app-icon.js";
import { lineCounts } from "./figures.js";
import { duration } from "./format.js";
import { ICON, TEXT } from "./look.js";
import { amberText } from "./status.js";
import { namedSteps } from "./steps-view.js";
import { stateColor, stateMark, stateName, workColor } from "./work-states.js";

// `LEAD` is the size of what an agent is for, a step over the words around it.
const GAP = 8, METER_PX = 48, LEAD = 14;

// A color by the name plain data can carry: a theme color's, or "wrong" for the one trouble has.
export const hueIn = (t, name) => (name === "wrong" ? stateColor(t, "wrong") : t[name]);
// Facts another mod sent as plain data, with this theme's colors: `work` lines have a `hue` and `did` a `kind`.
export const drawn = (t, { work = [], did = [], ...rest }) => ({ ...rest, work: work.map(({ hue, ...one }) => ({ ...one, color: hueIn(t, hue) })), did: did.map(({ kind, ...one }) => ({ ...one, icon: kindIcon(t, kind) })) });
// The same for one agent as the sidebar shares it (home-data.js). `said` is its last words, where the view has them.
export const cardFacts = (t, { address, name, app, state, wrong, says, task, steps, model, work, context, did, since }, said) => ({ id: address, age: since ? duration(Date.now() - since, { words: true }) : null, name, icon: app && appIcon(app, ICON, t), state: state === "done" ? "shipped" : state, says: stateName(state),
  task, steps, model, now: workColor(t, state === "shipped" ? "idle" : state, wrong), doing: says, said, ...drawn(t, { work, context, did }) });
const label = (t, words) => div().text_color(t.dim).child(words);

// What it's for leads where that's known, with whose it is small above it, since that's what tells one agent from the
// next to someone who doesn't follow them. Without it the name leads.
export const goalOf = ({ task, name }) => (task && task.trim().toLowerCase() !== name.trim().toLowerCase() ? task : null);
export function cardHead(t, { id, name, icon, state, says, age, task, note }) {
  const goal = goalOf({ task, name });
  return v_flex().id(`card-head-${id}`).gap(2)
    .child(h_flex().gap(GAP).items_center().when(Boolean(icon), (el) => el.child(icon)).child(div().flex_1().min_w(0).when(Boolean(goal), (el) => el.text_color(t.muted)).when(!goal, (el) => el.font_semibold()).child(name))
      .when(Boolean(says), (el) => el.child(h_flex().flex_none().gap(6).items_center().text_color(state === "blocked" || state === "wrong" ? stateColor(t, state) : t.muted).children([stateMark(t, state), div().child(age ? `${says}, ${age}` : says)].filter(Boolean)))))
    .when(Boolean(goal), (el) => el.child(div().text_size(LEAD).font_semibold().child(goal)))
    .when(Boolean(note), (el) => el.child(div().text_color(t.muted).child(note)));
}

// How full an agent is, as a bar.
export const fullBar = (t, { percent, high, width = METER_PX }) => div().w(width).h(4).flex_none().rounded(2).bg(t.input)
  .child(div().w(Math.round((width * Math.min(percent, 100)) / 100)).h_full().rounded(2).bg(high ? t.ansi3 : t.muted));

export const cardMeter = (t, { id, context, model }) => h_flex().id(`card-meter-${id}`).gap(GAP).items_center().text_color(t.dim)
  .when(Boolean(context), (el) => el.child(fullBar(t, context))
    .child(div().flex_none().when(context.high, (words) => words.text_color(amberText(t))).child(context.says)))
  .when(Boolean(model), (el) => el.child(div().flex_1()).child(div().flex_none().child(model)));

// What its one line is, by its state. The head says that one needs you, so what it asks stands on its own.
const DOING = { blocked: "", working: "Now", waiting: "Now" };
export const cardWords = (t, title, words, color = t.foreground) => v_flex().when(Boolean(title), (el) => el.child(label(t, title))).child(div().text_color(color).child(words));

export function agentCard(t, facts) {
  const { id, state, steps, now, work = [], doing, said, model, context, did = [], shows } = facts;
  return v_flex().gap(10).children([
    cardHead(t, facts),
    doing && cardWords(t, DOING[state] ?? "Status", doing, state === "blocked" ? stateColor(t, state) : t.foreground),
    steps && namedSteps(t, id, steps, now ?? stateColor(t, state) ?? t.foreground),
    work.length > 0 && v_flex().gap(2).children(work.map((one, i) => h_flex().id(`fact-${id}-${i}`).gap(GAP).items_center().when(Boolean(one.url), (el) => el.cursor_pointer().hover((s) => s.underline()).on_click((_e, cx) => cx.open_url(one.url))).child(svg(one.icon).size(ICON).flex_none().text_color(one.color)).when(Boolean(one.counts), (el) => el.child(lineCounts(t, one.counts, TEXT))).child(div().flex_1().min_w(0).when(Boolean(one.counts), (el) => el.text_color(t.muted)).child(one.says)))),
    said && said !== doing && cardWords(t, "Last said", said),
    did.length > 0 && v_flex().gap(2).child(label(t, "Lately")).children(did.map((one) => h_flex().id(`did-${id}-${one.id}`).gap(GAP).items_center().child(one.icon).child(div().flex_1().min_w(0).truncate().child(one.title)).child(div().flex_none().text_color(t.dim).child(one.at)))),
    shows,
    (context || model) && cardMeter(t, facts),
  ].filter(Boolean));
}
