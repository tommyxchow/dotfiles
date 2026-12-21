// What needs you: the headline, how the agents stand beside it, and a card for each thing that waits on you,
// as the sidebar's Inbox lists them. One you dealt with shows a check and folds away.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { run } from "herdr";
import { glow, edgeRed } from "./glow.js";
import { ACTION_WIDTH, actionButton } from "./shared/actions.js";
import { textButton } from "./shared/buttons.js";
import { cheer } from "./shared/cheer.js";
import { openList } from "./shared/docs-open.js";
import { NAME_GAP } from "./shared/activity-view.js";
import { harnessIcon } from "./shared/app-icon.js";
import { TEXT, dress, lookOf, mix } from "./shared/look.js";
import { textPx } from "./shared/lines.js";
import { PICK, checkOver, lifted, lit } from "./shared/motion.js";
import { askIn, besideAsk, cardsIn } from "./shared/red-card.js";
import { tipOn } from "./shared/tip.js";
import { count, day } from "./shared/format.js";
import { CHECK, HIDDEN, goTo } from "./home-parts.js";
import { ASK, BESIDE_AT, CARD_X, CARD_Y, CARD_Y_SHORT, LEAD } from "./home-style.js";

// The list of cards that fold away, by a name of its own, since the Docs list has one too.
export const LEAVING = "home-needs";
const KINDS = { doc: ["doc needs you", "docs need you"], question: ["question needs you", "questions need you"], agent: ["agent needs you", "agents need you"], mixed: ["thing needs you", "things need you"] };

// { lead, says, clear, needs }: a red number and the words after it, or only words.
export function headlineOf(needs) {
  if (!needs) return { says: "", needs: false };
  if (needs.stale) return { says: "Can't tell what needs you", needs: false };
  const kinds = new Set(needs.items.map((item) => item.kind)), [one, many] = KINDS[kinds.size === 1 ? [...kinds][0] : "mixed"];
  if (needs.open > 0) return { lead: String(needs.open), says: needs.open === 1 ? one : many, needs: true };
  if (needs.older > 0) return { says: count(needs.older, "older doc is waiting", "older docs are waiting"), needs: false, older: true };
  return { says: needs.quiet?.says ?? "", clear: needs.quiet?.kind === "clear", needs: false };
}

// How the agents stand, in one line, in the order they matter in. Beside Home's headline the ones that need you are
// left out, since it has just counted them; `all` counts those too.
const STANDS = [["blocked", (n) => count(n, "needs you", "need you")], ["wrong", (n) => `${n} went wrong`], ["working", (n) => `${n} working`], ["waiting", (n) => `${n} waiting`], ["shipped", (n) => `${n} shipped`], ["done", (n) => `${n} finished`], ["idle", (n) => `${n} idle`]];
export function agentsLine(work, all = false) {
  if (!work || work.stale) return "";
  const { agents } = work, said = STANDS.filter(([state]) => all || state !== "blocked").map(([state, say]) => [agents.filter((agent) => agent.state === state).length, say]).filter(([n]) => n).map(([n, say]) => say(n));
  if (!agents.length) return all ? "" : "No agents running";
  // The first count says what it counts, "1 agent working, 2 waiting", but not under the word Agents.
  return all ? said.join(", ") : said.join(", ").replace(/^(\d+) /, (_all, n) => `${n} ${n === "1" ? "agent" : "agents"} `);
}

// What pressing a card opens, and its button's action. That's the one the doc's own card has in Docs, on a doc's card and on
// one for a doc's only question. Any other answer goes where the question is asked in full, and so does one to a doc that was
// saved since the sidebar listed it, so a button never answers what its card doesn't ask.
function actOf({ kind, path, question, address, title, onBoard, asks }, actionOn) {
  const go = kind === "agent" ? () => goTo(address) : path ? () => run(`tc-docs.read=${path}${question ? `#${question}` : ""}`) : () => address && goTo(address);
  const own = path && !onBoard ? actionOn?.(path) : null;
  const same = own && (kind === "doc" ? own.ask === title : own.kind === "send" && own.asks === asks);
  return { go, action: same ? own : { kind: kind === "agent" ? "session" : path ? "answer" : "hq", press: go } };
}

// Several of a doc's questions in one title, "41. When? 42. Which?".
const SEVERAL = /^\d+\. .+ (?:Questions? )?\d+\. ?/;

// `one` keeps several questions to one line, the rest on hover, so what's under the cards stays in sight.
function card(t, item, room, tight, done, one, actionOn) {
  const { go: act, action } = actOf(item, actionOn), go = done ? () => {} : act, name = `needs-${item.id}`;
  // What the button does names the session, and in a narrow pane it has the time's room.
  const under = room < BESIDE_AT;
  const facts = [item.doc ?? (item.kind === "agent" ? (item.title === `${item.from} needs you` ? null : item.from) : null), item.kind === "doc" ? null : item.kind === "question" && !action.does ? item.from : null, item.at && !(under && action.does) && day(item.at)].filter(Boolean), icon = item.from ? harnessIcon(t, name, item.app, item.runs) : [];
  const over = t.motion?.has(`${name}-lift`), mark = item.kind === "doc" && textButton(`${name}-done`, "Mark as done", t, (cx) => { if (!over) go(cx); else if (!done) run(`tc-docs.mark-done=${item.path}`); }, null, true).opacity(over ? 1 : 0).transition("opacity", PICK); // Under the pointer only, as in Docs, and until then a tap there is one on the card.
  const buttons = (row) => row.id(`${name}-acts`).flex_none().gap(6).items_center().opacity(done ? 0 : 1).transition("opacity", PICK);
  const marking = textPx("Mark as done", TEXT) + 26, besides = ACTION_WIDTH + 14 + marking; // The buttons' room, Mark as done's own even where a card has none, so words end at one edge.
  const words = room - 28 - 8 - 12 - (under ? 0 : besides + 12), asks = item.number ? `${item.number}. ${item.title}` : item.title;
  const most = Math.round(words * 0.4); // Of its line, for a doc's title beside what the button does.
  const { lines, tip } = askIn(t, asks, words, one && item.kind === "doc" && SEVERAL.test(asks));
  const { box } = lookOf(t), red = (part) => mix(t.background, t.blocked, part), button = () => actionButton(t, `${name}-go`, action.kind, (cx) => { if (!done) action.press(cx); cx.notify(); }, action);
  return lifted(t, name, lit(t, `${name}-card`, h_flex().bg(t.background), { radius: box - 1, color: red(0.06), press: red(0.1), layer: name }).w_full().px(CARD_X).py(tight ? CARD_Y_SHORT : CARD_Y).gap(12).items_start().rounded(box).border_1().border_color(edgeRed(t)).cursor_pointer()
    .map(tipOn(t, `${name}-card`, tip)).on_click((_e, cx) => { go(cx); cx.notify(); })
    .child(glow(t, box - 1))
    .child(h_flex().h(22).flex_none().items_center().child(checkOver(t, `${name}-mark`, div().size(8).rounded_full().bg(t.blocked), done, CHECK).mx(-3)))
    .child(v_flex().flex_1().min_w(0).when(!under && !mark, (e) => e.pr(marking))
      .children(lines)
      .when(facts.length > 0, (e) => e.child(h_flex().h(20).gap(10).items_center().text_color(t.dim).children(facts.map((fact, i) => { const words = i && fact !== item.from ? div().flex_none() : (!action.does ? div().min_w(0) : div().flex_none().max_w(most)).truncate().text_color(t.muted); return fact === item.from && icon.length ? h_flex().min_w(0).gap(NAME_GAP).items_center().children(icon).child(words.child(fact)) : words.child(fact); }))
        .when(Boolean(action.does), (row) => row.child(div().min_w(0).truncate().text_color(t.muted).child(action.does)))))
      .when(under, (e) => e.child(buttons(h_flex()).pt(8).child(button()).when(Boolean(mark) && words >= besides, (row) => row.child(mark)))))
    .when(!under, (e) => e.child(besideAsk(buttons(h_flex()), !facts.length).when(Boolean(mark), (row) => row.child(mark)).child(button()))), (cx) => { go(cx); cx.notify(); });
}

export function needs(t, view, cx) {
  const { needs, work, motion, at } = view, { headline, main: room, short } = at, said = headlineOf(needs), stands = needs?.stale ? HIDDEN : agentsLine(work);
  const items = (needs?.items ?? []).map((item) => ({ key: item.id, ...item })), { shown, more } = cardsIn(items, short, view.allNeeds);
  const cards = motion.leaving(LEAVING, shown, cx), here = new Set(items.map((item) => item.key));
  const words = [said.lead, said.says].filter(Boolean).join(" "), beside = textPx(words, headline) + 24 + textPx(stands, LEAD) + (said.clear ? headline : 0) <= room;
  // The check hangs in the page's edge where that has the room, so the words keep the column's line.
  const { clear } = lookOf(dress(t)), tick = Math.round(headline * clear.of), hangs = view.at.left >= tick + 8;
  const line = stands && div().flex_none().text_size(LEAD).text_color(t.muted).child(stands);
  return v_flex().id("section-needs").w_full().flex_none()
    .child(v_flex().gap(4)
      .child(h_flex().min_h(Math.round(headline * 1.2)).gap(18).items_baseline()
        .child(h_flex().min_w(0).gap(headline / 4).items_baseline().text_size(headline).line_height(1.2).font_semibold().text_color(t.foreground)
          .relative().when(Boolean(said.clear), (e) => e.child(checkOver(t, "all-clear", null, true, clear.icon, tick).when(hangs, (e) => e.absolute().left(-tick - 4).top((headline * 1.2 - tick) / 2))))
          .when(Boolean(said.lead), (e) => e.child(div().flex_none().text_color(t.ansi9).child(said.lead))).child(div().min_w(0).child(said.says)))
        .when(beside && Boolean(line), (e) => e.child(line)))
      .when(!beside && Boolean(line), (e) => e.child(line))
      .children([said.clear && cheer()].filter(Boolean).map((line) => div().text_size(ASK).text_color(t.muted).child(line)))
      .when(Boolean(said.older), (e) => e.child(h_flex().pt(6).child(textButton("older-docs", "Open Docs", t, () => openList())))))
    .child(motion.room(LEAVING, short ? 6 : 10))
    .children(cards.flatMap(({ item, going }) => motion.folded(`needs-${item.key}`, !going, () => [card(t, item, room, short, going && !here.has(item.key), !at.tall && !at.two && cards.length > 1, view.actionOn)], 8)))
    .when(Boolean(more), (e) => e.child(h_flex().pt(8).child(textButton("needs-more", more, t, () => view.showAll(!view.allNeeds), null, true).ml(-10))));
}
