// HQ's own card, over the agents' on Home: how many need you or work, and every session standing in line beside it, each with what
// its step takes in hand. The ones that need you are in front, right beside HQ, and one that comes to need you walks there. Pressing one
// goes to it, and resting on it opens the same card its own does. There's none with no HQ running, nor while nobody has anything
// under way, as the agents have no part on Home then.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { WALK, character, overhead, reaches } from "./characters.js";
import { menuOf, openedCard } from "./home-opened.js";
import { goTo } from "./home-parts.js";
import { AGENT_X, AGENT_Y, GOAL, SMALL, WALKER, WALKERS } from "./home-style.js";
import { appIcon } from "./shared/app-icon.js";
import { faced } from "./shared/buttons.js";
import { figures } from "./shared/figures.js";
import { isHq } from "./shared/hq.js";
import { TEXT, lookOf } from "./shared/look.js";
import { HELD, isStill, lifted, lit } from "./shared/motion.js";
import { terminals } from "./shared/one-read.js";
import { tipOn } from "./shared/tip.js";
import { stateMark } from "./shared/work-states.js";

// Its own size, and the room one session takes: itself with what it holds, and its name under it.
const BIG = 36,
  // At least, so ten fit beside HQ on the usual page, each clear of the next and with about eight letters of its name.
  PLACE = 64,
  PLACE_MOST = 120,
  NAME = 16,
  MARK = 12;
// The highlight of one: the room it has over the tallest hat of the day, under its name, whose line has 2 more under its descenders, and
// beside a name that's cut. Then how far it stays from the card's own edge.
const OVER = 8,
  UNDER = 6,
  ASIDE = 6,
  EDGE = 8;
// The room HQ has beside the line, for two digits of "need you", how far that is from it, or the first one's red dot would read as one more
// count, how tall its name is with the count, and the least of it a line beside them is worth.
const WORDS = 164,
  WORDS_GAP = 12,
  WORDS_TALL = 40,
  LINE_LEAST = 348; // Five sessions. Under HQ there's room for more than that.
// The button for those with no place, how far it is from the last name, and how many of their names its tooltip has before it only counts them.
const MORE = 44,
  MORE_GAP = 8,
  MORE_NAMED = 8;
// Where they stand in the line, from its top, and how tall it is, `on` a holiday or not.
const TALL = WALKERS["icons/claude.svg"].size;
export function lineOf(on) {
  const top = OVER + overhead(TALL, on);
  return { top, tall: top + TALL + NAME + UNDER };
}

// The one count under its name: "3 need you", or else "9 working", or null, when the name says enough. More than one stuck out past
// the name with nothing over it, and one that only waits needs nothing of you.
export function countOf(agents) {
  const at = (state) => agents.filter((agent) => agent.state === state).length,
    yours = at("blocked"),
    works = at("working");
  if (yours) return ["blocked", yours, yours === 1 ? "needs you" : "need you"];
  return works ? ["working", works, "working"] : null;
}

const count = (t, [state, n, words]) =>
  h_flex()
    .id(`hq-count-${state}`)
    .h(20)
    .gap(6)
    .items_center()
    .child(h_flex().w(MARK).justify_center().child(stateMark(t, state)))
    .child(figures(n, TEXT).text_color(t.foreground))
    .child(div().text_color(t.muted).child(words));

// A program with no icon has nothing to stand there.
const stands = (t, agent, how) =>
  agent.app?.icon ? [character(t, agent, () => appIcon(agent.app, how.size, t), how)] : [];

// One of the line, the `i`th from its start. Its state is at its shoulder, clear of what it holds and wears, and only where that asks something of you.
function one(t, view, agent, i, wide, { top, tall }) {
  const { address, name, state, steps } = agent,
    { size } = WALKERS[agent.app?.icon] ?? WALKER,
    id = `crew-${address}`,
    pace = t.motion?.walks?.(id, i, WALK) ?? HELD,
    now = steps?.find(({ at }) => at === "now"),
    loud = ["blocked", "wrong"].includes(state);
  const face = v_flex()
    .id(`${id}-face`)
    .w(wide)
    .h(tall)
    .items_center()
    .pt(top)
    .child(
      h_flex()
        .relative()
        .h(TALL)
        .flex_none()
        .items_end()
        .children(stands(t, agent, { size, id, card: id, turn: i, entries: view.log.entries, tool: now?.id ?? null }))
        .when(loud, (e) => e.child(div().absolute().left(-11).top(1).child(stateMark(t, state)))),
    )
    .child(
      div()
        .w(wide - 2 * ASIDE)
        .h(NAME)
        .line_height(`${NAME}px`)
        .text_size(SMALL)
        .text_center()
        .truncate()
        .text_color(loud ? t.foreground : t.muted)
        .child(name),
    );
  const card = openedCard(t, agent, view, id, Infinity); // As wide as it goes, since a place is narrow.
  return div()
    .id(`${id}-place`)
    .absolute()
    .top(0)
    .left(i * wide)
    .when(!isStill(), (e) => e.transition("left", pace))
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

// Those with no place, as tall as the ones that stand: "+2", with their names on a tooltip, and a press opens the page with every one.
function rest(t, view, left, { top }) {
  const { key, keyOver, keyPress } = lookOf(t),
    names = left.slice(0, MORE_NAMED).map(({ name }) => name),
    more = left.length - names.length;
  return div()
    .absolute()
    .top(top)
    .child(
      faced(t, "crew-more", h_flex().id("crew-more"), { face: key, over: keyOver, press: keyPress })
        .w(MORE)
        .h(TALL)
        .items_center()
        .justify_center()
        .text_size(TEXT)
        .text_color(t.muted)
        .map(
          tipOn(t, "crew-more", {
            title: `${left.length} more`,
            under: [...names, ...(more ? [`and ${more} more`] : [])].join(", "),
          }),
        )
        .on_click((_e, cx) => {
          cx.stop_propagation();
          view.show("agents", cx);
        })
        .child(`+${left.length}`),
    );
}

// Who stands on it in a card `room` wide: { hq, room, inside, beside, wide, shown, left }, `wide` the room each has and `left` those with no
// place, who have a button at its end. Null with no HQ or nobody to stand there.
export function hqLine(view, room) {
  const hq = terminals().find(isHq),
    { all, busy, line: every } = view.crew;
  if (!hq || !all.length) return null;
  const inside = room - 2 * AGENT_X,
    beside = inside - WORDS - WORDS_GAP >= LINE_LEAST,
    line = beside ? inside - WORDS - WORDS_GAP : inside,
    places = Math.max(1, Math.floor(line / PLACE)),
    stand = Math.max(1, Math.floor((line - MORE_GAP - MORE) / PLACE)), // Those that stand beside the button.
    // It's never there for one alone, since the others can stand a little closer for that one. Those with nothing new are the first without a place.
    first = [...every.filter((agent) => busy.includes(agent)), ...every.filter((agent) => !busy.includes(agent))],
    kept = new Set(every.length <= Math.max(places, stand + 1) ? every : first.slice(0, stand)),
    shown = every.filter((agent) => kept.has(agent)),
    left = every.filter((agent) => !kept.has(agent)),
    wide = Math.min(PLACE_MOST, Math.floor((line - (left.length ? MORE_GAP + MORE : 0)) / Math.max(1, shown.length)));
  return { hq, room, inside, beside, wide, shown, left };
}
export function hqCard(t, view, { hq, room, inside, beside, wide, shown, left }) {
  const said = countOf(view.crew.all),
    line = lineOf(),
    { box, card: fill, cardOver, cardPress } = lookOf(t),
    go = () => goTo(hq.address);
  const who = h_flex()
    .w(beside ? WORDS : inside)
    .flex_none()
    .gap(24)
    .items_center()
    .children(
      stands(
        t,
        { app: hq.program, name: "hq", state: "working" },
        { size: BIG, id: "hq", card: "agent-hq", turn: 0, entries: [], tool: "hq" },
      ),
    )
    .child(
      v_flex()
        .flex_1()
        .min_w(0)
        .min_h(WORDS_TALL)
        .justify_center() // So the card stays as tall with no count.
        .child(div().h(20).line_height("20px").text_size(GOAL).font_medium().text_color(t.foreground).child("HQ"))
        .children(said ? [count(t, said)] : []),
    );
  const others = div()
    .id("hq-line")
    .relative()
    .w(wide * shown.length + (left.length ? MORE_GAP + MORE : 0))
    .h(line.tall)
    .flex_none()
    .when(!beside, (e) => e.ml(-ASIDE)) // Its first name starts where the card's words do.
    .children(shown.map((agent, i) => one(t, view, agent, i, wide, line)))
    .when(left.length > 0, (e) => e.child(rest(t, view, left, line).left(shown.length * wide + MORE_GAP)));
  const id = "agent-hq";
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
      .child(
        (beside ? h_flex().items_center().justify_between() : v_flex().gap(8))
          .px(AGENT_X)
          .pb(EDGE)
          // Alone on top, HQ has its own hat clear of the edge too.
          .pt(beside ? EDGE : Math.max(AGENT_Y, Math.ceil(reaches({ app: hq.program }, BIG)) + EDGE / 2))
          .child(who)
          .child(others),
      ),
    go,
  );
}
