// What a card about one agent says: what it's on and where that stands, who has it, what it's doing and
// said last, how full it is, and what it did lately. The sidebar's rows open it on hover, and the Home
// page's cards are made of the same parts. `facts` is plain data, so any view can fill it in:
// { id, name, icon, state, says, age, task, steps, now, work: [{ icon, color, says, url }], doing, said, model, context: { percent, says, high },
//   did: [{ id, icon, title, at }] }, and every one but `id` and `name` can be missing.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { kindIcon } from "./activity-view.js";
import { appIcon } from "./app-icon.js";
import { duration } from "./format.js";
import { ICON } from "./look.js";
import { amberText } from "./status.js";
import { namedSteps } from "./steps-view.js";
import { stateColor, stateMark, workColor, workState } from "./work-states.js";

const GAP = 8, METER_PX = 48;

// A color by the name plain data can carry: a theme color's, or "wrong" for the one trouble has.
export const hueIn = (t, name) => (name === "wrong" ? stateColor(t, "wrong") : t[name]);
// Facts another mod sent as plain data, with this theme's colors: `work` lines have a `hue` and `did` a `kind`.
export const drawn = (t, { work = [], did = [], ...rest }) => ({ ...rest, work: work.map(({ hue, ...one }) => ({ ...one, color: hueIn(t, hue) })), did: did.map(({ kind, ...one }) => ({ ...one, icon: kindIcon(t, kind) })) });
// The same for one agent as the sidebar shares it (home-data.js). `said` is its last words, where the view has them.
const STATE_SAYS = { done: "Finished", idle: "Idle" };
export const cardFacts = (t, { address, name, app, state, wrong, says, task, steps, model, work, context, did, since }, said) => ({ id: address, age: since ? duration(Date.now() - since, { words: true }) : null, name, icon: app && appIcon(app, ICON, t), state: state === "done" ? "shipped" : state, says: STATE_SAYS[state] ?? workState(state)?.name,
  task, steps, model, now: workColor(t, state === "shipped" ? "idle" : state, wrong), doing: says, said, ...drawn(t, { work, context, did }) });
const label = (t, words) => div().text_color(t.dim).child(words);

export const cardHead = (t, { id, name, icon, state, says, age, task }) => v_flex().id(`card-head-${id}`)
  .child(h_flex().gap(GAP).items_center().when(Boolean(icon), (el) => el.child(icon)).child(div().flex_1().min_w(0).font_semibold().child(name))
    .when(Boolean(says), (el) => el.child(h_flex().flex_none().gap(6).items_center().text_color(state === "blocked" || state === "wrong" ? stateColor(t, state) : t.muted).children([stateMark(t, state), div().child(age ? `${says}, ${age}` : says)].filter(Boolean)))))
  .when(Boolean(task) && task.toLowerCase() !== name.toLowerCase(), (el) => el.child(div().text_color(t.muted).child(task)));

// How full an agent is, as a bar.
export const fullBar = (t, { percent, high, width = METER_PX }) => div().w(width).h(4).flex_none().rounded(2).bg(t.input)
  .child(div().w(Math.round((width * Math.min(percent, 100)) / 100)).h_full().rounded(2).bg(high ? t.ansi3 : t.muted));

export const cardMeter = (t, { id, context, model }) => h_flex().id(`card-meter-${id}`).gap(GAP).items_center().text_color(t.dim)
  .when(Boolean(context), (el) => el.child(fullBar(t, context))
    .child(div().flex_none().when(context.high, (words) => words.text_color(amberText(t))).child(context.says)))
  .when(Boolean(model), (el) => el.child(div().flex_1()).child(div().flex_none().child(model)));

// What its one line is, by its state.
const DOING = { blocked: "Needs", working: "Now", waiting: "Now" };
export const cardWords = (t, title, words) => v_flex().child(label(t, title)).child(div().text_color(t.foreground).child(words));

export function agentCard(t, facts) {
  const { id, state, steps, now, work = [], doing, said, model, context, did = [] } = facts;
  return v_flex().gap(10).children([
    cardHead(t, facts),
    steps && namedSteps(t, id, steps, now ?? stateColor(t, state) ?? t.foreground),
    work.length > 0 && v_flex().gap(2).children(work.map((one, i) => h_flex().id(`fact-${id}-${i}`).gap(GAP).items_center().when(Boolean(one.url), (el) => el.cursor_pointer().hover((s) => s.underline()).on_click((_e, cx) => cx.open_url(one.url))).child(svg(one.icon).size(ICON).flex_none().text_color(one.color)).child(div().flex_1().min_w(0).child(one.says)))),
    doing && cardWords(t, DOING[state] ?? "Status", doing),
    said && said !== doing && cardWords(t, "Last said", said),
    did.length > 0 && v_flex().gap(2).child(label(t, "Lately")).children(did.map((one) => h_flex().id(`did-${id}-${one.id}`).gap(GAP).items_center().child(one.icon).child(div().flex_1().min_w(0).truncate().child(one.title)).child(div().flex_none().text_color(t.dim).child(one.at)))),
    (context || model) && cardMeter(t, facts),
  ].filter(Boolean));
}
