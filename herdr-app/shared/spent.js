// How much of today's usage an agent took, at the foot of its card (agent-card.js): one line for all this computer used today, cut into a
// piece for each session with the biggest first, and its own piece lit. So how long that is says how much it took, and how far to the left
// how it ranks, and going from one card to the next only the light moves. The sidebar counts (tc-side/spent.js) and tells every panel.
//
// It's this computer's Claude Code alone. The plan's limits count claude.ai and other computers too, so nothing here is a share of those.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { figures } from "./figures.js";
import { duration } from "./format.js";
import { ICON, TEXT } from "./look.js";
import { isStill } from "./motion.js";
import { programMark } from "./program-mark.js";
import { PULSE, bar } from "./skeleton.js";
import { told } from "./tell.js";
import { tipOn } from "./tip.js";
import { dollars } from "./usage.js";

// { total, by: { <address>: { name, all, today, helpers, worked } | null }, others: [today, …], due: [address, …] }, in dollars at list price and
// ms, or nothing while nobody has counted. `others` are the sessions no terminal here has, and `due` the ones being counted for the first time.
export const SPENT = "tc.side.spent";

// The strand is as tall as the bar that says how full an agent is. The least of a piece is still seen, and what's smaller than that goes
// into one at the end.
const TALL = 4,
  APART = 2,
  LEAST = 3,
  LINE = 19,
  OVER = 4; // So it reads as the foot of the card and not as the end of the list over it.
// How many the tooltip names, with the rest in one line under them.
const NAMED = 4;

// What each session used today, the most first: { address, name, today }. One no terminal has is without the first two.
export const ranked = ({ by, others }) =>
  [
    ...Object.entries(by).flatMap(([address, one]) =>
      one?.today > 0 ? [{ address, name: one.name, today: one.today }] : [],
    ),
    ...others.map((today) => ({ today })),
  ].sort((a, b) => b.today - a.today);

// The strand's pieces, which with the gaps between them are `room` px: { px, own }.
export function pieces(all, address, room) {
  const total = all.reduce((sum, { today }) => sum + today, 0);
  if (!total) return [];
  const isOwn = (one) => one.address !== undefined && one.address === address,
    shown = all.filter((one) => isOwn(one) || (one.today / total) * room - APART >= LEAST),
    rest = shown.length < all.length,
    free = room - APART * (shown.length - 1 + (rest ? 1 : 0)),
    out = shown.map((one) => ({ px: Math.max(LEAST, Math.floor((one.today / total) * free)), own: isOwn(one) })),
    sum = () => out.reduce((all, { px }) => all + px, 0);
  if (rest) out.push({ px: Math.max(LEAST, free - sum()), own: false });
  // Rounding leaves a few px, or takes some where a small one is drawn larger than it is. The biggest has them, where it shows least.
  out[0].px += free - sum();
  return out;
}

// A used share rounds down, and one that's there never says none.
export function shareOf(part, total) {
  const percent = total ? (100 * part) / total : 0;
  return percent > 0 && percent < 1 ? "<1%" : `${Math.floor(percent)}%`;
}
const money = (n) => (n > 0 && n < 1 ? "<$1" : dollars(n));

// "waits" while it's being counted for the first time, else what's known of the agent, or null for one with nothing to say: one on another
// computer, in the cloud or in another program than Claude Code.
export function spentOf(address, it = told(SPENT)) {
  if (!it) return null;
  const own = it.by[address];
  if (own === undefined) return it.due.includes(address) ? "waits" : null;
  return own && { ...own, address, total: it.total, sessions: ranked(it) };
}

const line = (left, right) => h_flex().h(LINE).justify_between().items_center().child(left).child(right);

export function spentLine(t, address, room, own = spentOf(address)) {
  if (!own) return null;
  const id = `card-spent-${address}`,
    piece = (px, color) => div().h(TALL).w(px).flex_none().rounded(2).bg(color),
    whole = (strand, words) => v_flex().id(id).w(room).pt(OVER).gap(5).child(strand).child(words);
  if (own === "waits")
    return whole(
      piece(room, t.input),
      div()
        .id(`${id}-waits`)
        .when(!isStill(), (el) => el.loop("opacity", PULSE))
        .child(line(bar(t, 117, TEXT, LINE), bar(t, 142, TEXT, LINE))),
    );
  const { all, today, helpers, worked, total, sessions } = own,
    rank = (id) => tipOn(t, id, rankTip(sessions, address, total), { below: true }),
    strand = pieces(sessions, address, room);
  return whole(
    h_flex()
      .id(`${id}-strand`)
      .h(TALL)
      .gap(APART)
      .children(
        strand.length ? strand.map(({ px, own }) => piece(px, own ? t.muted : t.input)) : [piece(room, t.input)],
      )
      .map(rank(`${id}-strand`)),
    line(
      // The number comes last here and first there, each at the free end of its words, so nothing moves as it grows.
      h_flex()
        .id(`${id}-share`)
        .gap(5)
        .child(div().flex_none().text_color(t.dim).child("Today’s share"))
        .child(figures(shareOf(today, total), TEXT).text_color(t.foreground))
        .map(rank(`${id}-share`)),
      h_flex()
        .id(`${id}-all`)
        .gap(4)
        .text_color(t.dim)
        .child(figures(money(all), TEXT).text_color(t.muted))
        .child(div().flex_none().child("so far at API prices"))
        .map(
          tipOn(
            t,
            `${id}-all`,
            {
              title: "This session at API prices",
              under: "Only for comparing sessions. It isn’t a bill.",
              rows: [
                today < all && { label: "Today", value: money(today) },
                helpers > 0 && { label: "Its helpers so far", value: money(helpers) },
                worked >= 60_000 && { label: "At work so far", value: duration(worked) },
              ].filter(Boolean),
            },
            { below: true },
          ),
        ),
    ),
  );
}

// Where it stands among today's: the ones that used the most, in that order, and always itself. A session no terminal has any more has no
// name here: it's closed, or runs outside Herdr.
export function rankTip(all, address, total) {
  const place = all.findIndex((one) => one.address === address),
    shown = all.filter((_, i) => i < (place < NAMED ? NAMED : NAMED - 1) || i === place),
    others = all.length - shown.length,
    left = total - shown.reduce((sum, { today }) => sum + today, 0),
    named = ({ address: its, name }) =>
      its === address ? "This one" : its === undefined ? "One not open here" : name || "One with no name";
  return {
    title:
      place < 0
        ? "Nothing used today"
        : all.length === 1
          ? "The only session today"
          : `${place ? `${nth(place + 1)} most` : "The most"} of ${all.length} sessions today`,
    under: "Counts Claude Code on this computer only.",
    rows: [
      ...shown.map((one) => ({
        label: named(one),
        mark: programMark({ icon: "icons/claude.svg" }, ICON),
        value: shareOf(one.today, total),
      })),
      ...(others ? [{ label: others === 1 ? "1 other" : `${others} others`, value: shareOf(left, total) }] : []),
    ],
  };
}
const nth = (n) => n + (n % 100 > 10 && n % 100 < 14 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th"));
