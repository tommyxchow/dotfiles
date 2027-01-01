// What needs you: the headline, how the agents stand beside it, and a card for each thing that waits on you,
// as the sidebar's Inbox lists them. One you dealt with shows a check and folds away.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { machines, run, shared } from "herdr";
import { isHq } from "./shared/session-name.js";
import { terminals } from "./shared/one-read.js";
import { glow } from "./glow.js";
import { answerRows } from "./answer-rows.js";
import { openChange } from "./shared/open-changes.js";
import { actionButton, labelWidth } from "./shared/actions.js";
import { hung, textButton } from "./shared/buttons.js";
import { BLANK } from "./shared/cheer.js";
import { openDoc, openList } from "./shared/open-page.js";
import { CHANGE, asGrouped, besideOf, manyRow, opensLine, pickItems, pickRow } from "./shared/pick-rows.js";
import { NAME_GAP, iconPx, named as naming } from "./shared/session-line.js";
import { inPlace } from "./shared/cloud-row.js";
import { outArrow } from "./shared/outward.js";
import { harnessIcon } from "./shared/app-icon.js";
import { LEAD_TALL, ICON, TEXT, dress, lookOf, mix, textStyle, headlineLine, distance } from "./shared/look.js";
import { LEAVE_GAP, leaveControl, leaveFor, leavePx, leaveWords } from "./shared/leave.js";
import { textPx, twoLines } from "./shared/lines.js";
import { DRIFT, NO_FILL, PICK, checkOver, lifted, lightsWords, lit } from "./shared/motion.js";
import { hasMark } from "./shared/program-mark.js";
import { pretty } from "./shared/pretty.js";
import { askIn, cardsUnder } from "./shared/red-card.js";
import { tipOn } from "./shared/tip.js";
import { count, day } from "./shared/format.js";
import { HOME_ANSWERS, heardOf } from "./shared/home-data.js";
import { tell, told } from "./shared/tell.js";
import { CHECK, HIDDEN, LINE, LINE_PAD, WORDS, awayButton, goTo, onHeadline } from "./home-parts.js";
import { ASK, ASK_MARK, ASK_WORDS, BESIDE_AT, CARD_X, CARD_Y, CARD_Y_SHORT, LEAD, REACH, SMALL } from "./home-style.js";
import { opensIt } from "./home-cloud.js";
import { questionsIn } from "./questions.js";
import { DOC_LIST, NEEDS_DOCS, isDealtWith } from "./shared/docs-page.js";
import { capital, flat, named, shownLetter } from "./shared/decision.js";
import { isVideo } from "./shared/markdown.js";
import { answersTo } from "./shared/doc-answers.js";
import { elsewhere, here as kept, inOnly, noneHere, placeOf } from "./shared/projects.js";

const LEAVING = "home-needs",
  PICKS = "home-picks";
export function forgetNeeds(motion) {
  motion.forget(LEAVING);
  motion.forget(PICKS);
}
const KINDS = {
  doc: ["doc needs you", "docs need you"],
  question: ["question needs you", "questions need you"],
  agent: ["agent needs you", "agents need you"],
  request: ["request needs you", "requests need you"],
  mixed: ["thing needs you", "things need you"],
};

// { lead, says, clear, needs }: a number and the words after it, or only words.
export function headlineOf(needs) {
  if (!needs) return { says: "", needs: false };
  if (needs.stale) return { says: "Can't tell what needs you", needs: false };
  // Of the project that's shown, as the cards under it are, whose last line counts the rest.
  const items = kept(needs.items, (item) => item.project),
    requests = kept(needs.requests ?? [], ({ project }) => project).length, // In Your requests, further down.
    cloud = kept(needs.cloud ?? [], ({ project }) => project).length, // Among the agents.
    open = needs.open - (needs.items.length - items.length) + requests + cloud,
    kinds = new Set([...items.map((item) => item.kind), ...(requests ? ["request"] : []), ...(cloud ? ["agent"] : [])]),
    [one, many] = KINDS[kinds.size === 1 ? [...kinds][0] : "mixed"];
  if (open > 0) return { lead: String(open), says: open === 1 ? one : many, needs: true };
  if (needs.open > 0 || needs.requests?.length || needs.cloud?.length) return { says: noneHere(), needs: false };
  if (needs.older > 0)
    return { says: count(needs.older, "older doc is waiting", "older docs are waiting"), needs: false, older: true };
  // The sidebar can have said that HQ closed before this computer's sessions were known, so it's said only once they are and HQ isn't among them.
  const { quiet } = needs;
  if (
    quiet?.isClosed &&
    (!machines().some((m) => m.name === null && m.layout === "ready") ||
      terminals().some((k) => isHq(k) && !k.address.includes("/")))
  )
    return { says: "", needs: false };
  return { says: quiet?.says ?? "", clear: quiet?.kind === "clear", needs: false };
}

// How big its check is.
const checkIn = (t, headline) => Math.round(headline * lookOf(dress(t)).clear.of);
// How the agents stand, in one line, in the order they matter in. Beside Home's headline the ones that need you are
// left out, or the ones that went wrong when those are the headline, since it has just counted them; `all` counts those too.
const STANDS = [
  ["blocked", (n) => count(n, "needs you", "need you")],
  ["wrong", (n) => `${n} went wrong`],
  ["working", (n) => `${n} working`],
  ["waiting", (n) => `${n} waiting`],
  ["shipped", (n) => `${n} shipped`],
  ["done", (n) => `${n} finished`],
  ["idle", (n) => `${n} with nothing new`],
];
export function agentsLine(work, all = false, headed = "blocked") {
  if (!work || work.stale) return "";
  const { agents, alone = [] } = work, // `alone` are those with no terminal here, so none of `agents` is one.
    behind = alone.length > 0 && `${alone.length} in the background`,
    // One you've seen keeps its place under Finished a while, and one that shipped long ago is under Nothing new. There the line counts each as its
    // heading does.
    isIn = ({ state, group }) =>
      all && state === "idle" && group === "done"
        ? "done"
        : all && state === "shipped" && group === "idle"
          ? "idle"
          : state,
    said = STANDS.filter(([state]) => all || state !== headed)
      .map(([state, say]) => [agents.filter((agent) => isIn(agent) === state).length, say])
      .filter(([n]) => n)
      .map(([n, say]) => say(n));
  if (!said.length && behind)
    return `${all ? alone.length : count(alone.length, "agent", "agents")} working in the background`;
  if (behind) said.push(behind);
  if (!agents.length) return all ? "" : `No agents running${inOnly()}`;
  // The first count says what it counts, "1 agent working, 2 waiting", but not under the word Agents.
  return all
    ? said.join(", ")
    : said.join(", ").replace(/^(\d+) /, (_all, n) => `${n} ${n === "1" ? "agent" : "agents"} `);
}

// The same beside the headline, but for a page that draws each agent under it (no `work`), and how many pull requests wait for your
// review: that isn't in its number, since no work of yours is stuck on them, and without it Home would say all is clear over a list of them.
const standsIn = (work, toReview, headed) =>
  [agentsLine(work, false, headed), toReview > 0 && `${toReview} to review`].filter(Boolean).join(", ");

// What pressing a card opens, and its button's action. That's the one the doc's own card has in Docs, on a doc's card and on
// one for a doc's only question. Any other answer goes where the question is asked in full, and so does one to a doc that was
// saved since the sidebar listed it, so a button never answers what its card doesn't ask, or sends another pick than it says.
const GOES = new Set(["type", "session"]);
const inInbox = (id, more = {}) =>
  tell(HOME_ANSWERS, [...(told(HOME_ANSWERS) ?? []), { id, show: true, ...more, at: Date.now() }]); // The Inbox opens it.
function actOf({ id, kind, path, question, address, there, title, onBoard, asks, pick, from, app }, actionOn) {
  const inside = kind === "agent" || there; // What it asks is in that session's terminal.
  const go = inside
    ? () => goTo(address)
    : path
      ? () => run(`tc-docs.read=${path}${question ? `#${question}` : ""}`)
      : () => inInbox(id);
  const own = path && !onBoard ? actionOn?.(path) : null;
  const same =
    own &&
    (kind === "doc" ? own.ask === title : own.kind === "send" && own.asks === asks && (!pick || own.pick === pick));
  const action = same ? own : { kind: inside ? "session" : "answer", press: go },
    [who] = GOES.has(action.kind) ? (action.who ?? []) : [];
  return { go, action: { ...action, to: inside && from ? { name: from, app } : (who ?? null) } };
}

// Several of a doc's questions in one title, "41. When? 42. Which?".
const worded = (text) =>
  flat(text)
    .toLowerCase()
    .replace(/[?.!]+$/, "");
const SEVERAL = /^\d+\. .+ (?:Questions? )?\d+\. ?/;

// The questions a doc still asks, as { id, title, letter, pick, why }, where `pick` is the choice it recommends. Its own words say
// only that there are some, so this is what lets you see from here whether you'd change anything.
export function asksIn(doc) {
  const { said } = answersTo(doc);
  // A heading over some lettered lines can read as a question too. One with no number and nothing recommended asks too little to be here.
  return questionsIn(doc)
    .filter((q) => !said[q.key]?.sent && (q.id || q.options.some((option) => option.recommended)))
    .map((q) => {
      const best = q.options.find((option) => option.recommended);
      const [, letters, words] = /^([a-z]{1,2})\. (.+)$/.exec(q.id ? "" : q.title) ?? [];
      return {
        id: String(q.id ?? q.key),
        number: q.id ?? letters,
        title: words ?? q.title,
        letter: best?.letter ?? null,
        pick: best ? named(best) : "",
        why: best?.label?.text ? flat(best.body?.text ?? best.why).replace(/^recommended[:,.]?\s*/i, "") : "",
      };
    });
}
// How many of each doc's questions show, with `most` for all the docs together: as many each, and what one leaves goes to the next.
export function shareOf(counts, most) {
  const shares = counts.map(() => 0);
  for (let left = most; left > 0 && shares.some((n, i) => n < counts[i]);)
    shares.forEach((n, i) => {
      if (left && n < counts[i]) {
        shares[i]++;
        left--;
      }
    });
  // A line that says there's one more takes the room of the one.
  return shares.map((n, i) => (n && counts[i] === n + 1 ? n + 1 : n));
}
// A choice as the Inbox names it, "20A", so it can be said back as it's read. A question with no number of its own has only the letter.
const tagOf = ({ number, letter }) => (letter ? `${/^\d/.test(number ?? "") ? number : ""}${shownLetter(letter)}` : "");
const advised = (q) => ["Recommended", tagOf(q)].filter(Boolean).join(" ");
const pickOf = ({ letter, pick }) => (letter && pick ? `${shownLetter(letter)}: ${capital(pick)}` : capital(pick));
// Those questions as a small table, each with what's recommended level with the others', so both read straight down.
const ASK_ROW = 26,
  ASK_GAP = 16;
function asksTable(t, name, item, { list, most }, room, counts) {
  const shown = list.slice(0, most),
    counted = shown.some((q) => q.number),
    numbers = counted ? Math.max(14, ...shown.map((q) => textPx(q.number ?? "", TEXT))) + 10 : 0,
    left = room - numbers,
    own = Math.min(Math.round(left * 0.6), Math.max(...shown.map((q) => textPx(q.title, TEXT) + 4)));
  const picks = shown.some((q) => q.pick) && left - own - ASK_GAP >= 120,
    go = (question) => (cx) => {
      cx.stop_propagation();
      if (counts()) run(`tc-docs.read=${item.path}${question ? `#${question}` : ""}`);
    };
  const row = () => h_flex().items_center();
  return v_flex()
    .id(`${name}-asks`)
    .pt(distance.next)
    .when(picks, (e) =>
      e.child(
        row()
          .h(18)
          .text_size(SMALL)
          .text_color(t.muted)
          .child(
            div()
              .w(numbers + own + ASK_GAP)
              .flex_none(),
          )
          .child("Recommended"),
      ),
    )
    .children(
      shown.map((q) => {
        const id = `${name}-ask-${q.id}`;
        return lit(t, id, row(), { color: `${t.foreground}0c`, press: `${t.foreground}14` })
          .h(ASK_ROW)
          .mx(-distance.ends)
          .px(distance.ends)
          .cursor_pointer()
          .on_click((_e, cx) => go(q.id)(cx))
          .map(
            tipOn(
              t,
              id,
              textPx(q.title, TEXT) > (picks ? own : left) ||
                (picks && textPx(pickOf(q), TEXT) > left - own - ASK_GAP - 14)
                ? { title: q.title, under: q.pick && `${advised(q)}: ${q.pick}` }
                : null,
            ),
          )
          .when(counted, (e) =>
            e.child(
              div()
                .w(numbers)
                .flex_none()
                .text_color(t.dim)
                .child(q.number ?? ""),
            ),
          )
          .child(
            div()
              .map((e) => (picks ? e.w(own).flex_none() : e.flex_1().min_w(0)))
              .truncate()
              .text_color(t.foreground)
              .child(q.title),
          )
          .when(picks && Boolean(q.pick), (e) =>
            e.child(div().flex_1().min_w(0).ml(ASK_GAP).truncate().text_color(t.muted).child(pickOf(q))),
          );
      }),
    )
    .when(list.length > shown.length, (e) =>
      e.child(
        row()
          .h(ASK_ROW)
          .text_color(t.dim)
          .child(div().w(numbers).flex_none())
          .child(`${list.length - shown.length} more in the doc`),
      ),
    );
}

const ACTS_GAP = distance.blocks;
// The gap between the headline and what stands beside it.
const HEAD_GAP = 18;
const ENDS_FROM = 260; // With less room than this a closed card has its whole question and who asks under each other, as it has once it's open.
// What a session has in hand, in words, and what a press on each shows (shared/open-changes.js), which are the same rows of its work.
const heldBy = (agent) => ({
  holds: agent?.holds ?? [],
  shows: (agent?.work ?? []).flatMap(({ change }) => change ?? []),
});
// A question that goes on after its mark, "Delete it? It holds seven settings", asks in its first part, and the rest goes with what it's from.
const asked = (title) => {
  const [, asks, more] = /^(.{8,}?\?) (\S.*)$/s.exec(title) ?? [];
  return asks ? { asks, more } : { asks: title, more: "" };
};
// What a line that's closed has at its end, what's recommended or else who asks: how much of the line that can take where the question needs the rest, and the arrow's own room.
const ENDS = 0.45,
  ENDS_GAP = 14,
  ARROW = ICON + 12,
  PICTURED = ICON + 6;
const RECOMMENDED = "Recommended";
// What the dot at the left takes: its box is as wide as the check that comes over it, and MARK_IN of it hangs out on each side.
const MARK_IN = 3,
  MARK_PX = ICON - 2 * MARK_IN;
// What a line says once you've picked or written something on its card or in the Inbox, in the Inbox's words: { tag, says }, or null before that.
function yoursOf(answer) {
  const { letter, name } = answer?.options.find((option) => option.letter === answer.picked) ?? {},
    note = answer?.note?.trim().replace(/\s+/g, " ");
  if (letter) return { tag: "Your pick", says: [pickOf({ letter, pick: name }), note].filter(Boolean).join(". ") };
  return note ? { tag: "Your note", says: note } : null;
}
// A line of a question, as red-card.js has it, and the least of what one goes on to say, or of what a button does, that's worth reading beside something.
const ASK_LINE = 22,
  LEAST = 160;
// How many lines an open question can have where its answers are under it, since you decide on its words there.
const ASK_MOST = 4;
// What a card recommends in a few words, "A: Push them", or for a doc with several questions "1A, 2B".
function bestOf(item, still) {
  const list = still?.list ?? [],
    best = item.pick ? item : list.length === 1 ? list[0] : still;
  if (best?.pick) return pickOf(best);
  const picks = list.filter((q) => q.letter);
  return picks.length > 3 ? `${picks.length} answers` : picks.map(tagOf).join(", ");
}

const sentence = ({ pick, why }) => [pick, why].filter(Boolean).join(/[.!?]$/.test(pick) ? " " : ". ");

// One card. `open` has all of it: what it's from, and what you can answer or do there. The rest are one line each with what's recommended at
// its end, and a press opens it. `still` is what a doc still asks and how many of those to list, { list, most }. `holds` is what a session
// that stopped has in hand (shared/home-data.js), so "Push it to main?" says how much that is, and `keeps` gives back whether it has a line.
// `answers` is where what's pressed goes ({ on, press, did } of answer-rows.js), with `off` while a press doesn't count.
function card(
  t,
  item,
  room,
  tight,
  done,
  open,
  { action: actionOn, still, holds, shows = [], keeps, answers, typing, off, toOpen, pictures, high },
) {
  const { go: act, action } = actOf(item, actionOn),
    name = `needs-${item.id}`,
    counts = () => !done && !off(),
    go = (cx) => counts() && (open ? act : toOpen)(cx),
    listed = still?.most > 0,
    answer = item.answer ? typing.answer(item, answers.on(item.id, item.answer, item.key)) : null,
    each = item.pictures ?? [];
  // Words that only spell out the questions give way to the doc's name where those are listed under it.
  const spelled = listed && item.doc && SEVERAL.test(item.title),
    { asks: said, more } = asked(spelled ? item.doc : item.title),
    asks = item.number && !spelled ? `${item.number}. ${said}` : said;
  const { box } = lookOf(t),
    typed = open ? typing.boxFor(item.key) : null, // The box for your own words.
    red = (part) => mix(t.background, t.needs, part),
    narrow = room < BESIDE_AT,
    words = room - 2 * CARD_X - 2 - MARK_PX - distance.blocks;
  const drawn = answer && open && !done && typing.drew(item, answer, Boolean(typed));
  const told = item.pick ? item : still, // What's recommended, where that's one thing.
    toldSays = told?.pick ? `${advised(told)}: ${sentence(told)}` : "";
  // Made anew for each place it's drawn, since a card that folds draws its line and what's under it at once, and Herdr takes an element once.
  const hasIcon = Boolean(item.from) && hasMark(item.app),
    icon = (at) => (hasIcon ? harnessIcon(t, `${name}${at}`, item.app, item.runs) : []),
    place = placeOf(item.project),
    failed = answer?.failed, // Why an answer didn't go, which matters more than what's recommended.
    yours = failed ? null : yoursOf(answer),
    tag = yours?.tag ?? RECOMMENDED,
    best = failed ? "" : (yours?.says ?? bestOf(item, still));

  // Open, the question has two lines, or up to ASK_MOST where it's answered here, all but the first in what folds, and closed one, shorter by what's at its end.
  const label = !narrow && best ? textPx(tag, TEXT) + 8 : 0,
    own = item.kind === "agent" && item.from && asks.startsWith(item.from) && hasIcon, // It says who, so that has its icon.
    who = best || own || failed ? null : (item.from ?? (spelled ? null : item.doc)),
    ends = words >= ENDS_FROM,
    stacks = !ends,
    end = ends && (failed || best || who),
    pictured = !open && Boolean(item.picture) && !pictures.isGone(item.picture), // A closed one says that it has a picture to look at.
    marked = pictured && !stacks, // Beside the question, or in a narrow card by the arrow.
    lead = (own ? ICON + 6 : 0) + (marked ? PICTURED : 0),
    endPx = end
      ? Math.min(
          Math.max(Math.round(words * ENDS), Math.floor(words - lead - ARROW - ENDS_GAP - textPx(asks, ASK) * 1.05)),
          label + Math.ceil(textPx(end, TEXT) * 1.05) + (who && hasIcon ? iconPx(item.app) : 0),
        ) + ENDS_GAP
      : stacks && item.picture
        ? PICTURED + ENDS_GAP
        : 0;
  const { lines, tip } = askIn(
      t,
      asks,
      words - lead - (stacks || !open ? endPx + ARROW : 0),
      !stacks && !open ? 1 : answer ? ASK_MOST : 2,
    ),
    // Only for what the line cuts, since the rest is there to read.
    isCut =
      tip || !ends || (end && label + textPx(end, TEXT) + (who && hasIcon ? iconPx(item.app) : 0) > endPx - ENDS_GAP),
    closedTip = isCut && {
      title: asks,
      copy: item.command,
      under: failed || (best && `${tag} ${best}`) || who || null,
    };
  // Only the question, clear of the picture and the actions in the open card.
  const question =
    open && tip
      ? lines.map((line, i) =>
          line.map(tipOn(t, `${name}-ask-${i}`, item.command ? { title: asks, copy: item.command } : tip)),
        )
      : lines;
  const picture = () =>
    svg(`mods/tc-docs/${isVideo(item.picture.file) ? "play" : "image"}.svg`)
      .size(ICON)
      .flex_none()
      .text_color(t.dim);
  const first = h_flex()
    .h(ASK_LINE)
    .items_center()
    .when(!open && closedTip, (e) => e.id(`${name}-ask`).map(tipOn(t, `${name}-ask`, closedTip)))
    .child(
      h_flex()
        .w(stacks || !open ? words - endPx - ARROW : words)
        .gap(distance.icon)
        .children(own ? icon("") : [])
        .child(
          div()
            .when(!marked, (e) => e.flex_1())
            .min_w(0)
            .child(question[0]),
        )
        .children(marked ? [picture()] : []),
    )
    .when(!open, (e) =>
      e.child(
        h_flex()
          .id(`${name}-best`)
          .flex_1()
          .min_w(0)
          .pl(ENDS_GAP)
          .gap(distance.next)
          .justify_end()
          .when(ends && Boolean(failed), (e) =>
            e.child(div().min_w(0).truncate().text_color(t.error_words).child(failed)),
          )
          .when(ends && Boolean(best), (e) =>
            e
              .when(label > 0, (e) => e.child(div().flex_none().text_color(t.dim).child(tag)))
              .child(div().min_w(0).truncate().text_color(t.muted).child(best)),
          )
          .when(ends && Boolean(who), (e) =>
            e.child(
              h_flex()
                .min_w(0)
                .gap(NAME_GAP)
                .items_center()
                .children(who === item.from ? icon("-end") : [])
                .child(div().min_w(0).truncate().text_color(t.muted).child(who)),
            ),
          )
          .children(stacks && pictured ? [picture()] : [])
          .child(svg("mods/tc-docs/chevron-right.svg").size(ICON).flex_none().ml(distance.near).text_color(t.dim)),
      ),
    );

  // What it's from: its session or doc first, under the question's own words, then when, and what the question went on to say.
  const facts = [
      item.kind === "question" ? item.from : null,
      spelled
        ? null
        : (item.doc ?? (item.kind === "agent" && item.title !== `${item.from} needs you` ? item.from : null)),
    ].filter(Boolean),
    byName = place && facts.includes(item.from);
  facts.push(...[!byName && place, item.at && day(item.at)].filter(Boolean));
  const factPx = (fact) =>
      textPx(fact, TEXT) +
      10 +
      (fact === item.from ? iconPx(item.app) + (byName ? textPx(place, TEXT) + NAME_GAP : 0) : 0),
    fromPx = facts.reduce((sum, fact) => sum + factPx(fact), 0),
    // A narrow card has as many as fit whole beside the first, which says who asks. The rest are there once it's open.
    fit = facts.findIndex((_fact, i) => i && facts.slice(0, i + 1).reduce((sum, one) => sum + factPx(one), 0) > words),
    seen = stacks && fit > 0 ? facts.slice(0, fit) : facts,
    later = facts.slice(seen.length),
    beside = more && (words - fromPx >= LEAST || !facts.length);
  const holdsPx = (some) => some.reduce((sum, says) => sum + textPx(says, TEXT) + 10, 0),
    holding = keeps(Boolean(holds.length) && !(narrow && tight)),
    after = holding && !more && holdsPx(holds) + fromPx <= words,
    some = holdsPx(holds) <= words ? holds : holds.slice(0, 1),
    // What's only on this computer shows its code with a press, beside the question of what to do with it.
    has = () =>
      some.map((words, i) => {
        const el = div().min_w(0).truncate();
        return !shows[i]
          ? el.child(words)
          : el
              .id(`${name}-shows-${i}`)
              .map(lightsWords(t, `${name}-shows-${i}`, { x: 4, inside: true }))
              .text_color(t.muted)
              .hover((s) => s.text_color(t.foreground))
              .on_click((_e, cx) => {
                cx.stop_propagation();
                openChange(shows[i]);
                cx.notify();
              })
              .child(words); // Last, over its light.
      });
  const from = (facts = seen, last = !later.length) =>
    h_flex()
      .id(last ? `${name}-from` : `${name}-who`)
      .h(20)
      .gap(distance.next)
      .items_center()
      .text_color(t.dim)
      .children(
        facts.map((fact) => {
          const el = (fact === item.from || fact === item.doc ? div().min_w(0).truncate() : div().flex_none())
            .when(fact === item.from || fact === item.doc, (e) => e.text_color(t.muted))
            .child(fact);
          return fact === item.from && (hasIcon || byName)
            ? h_flex()
                .min_w(0)
                .gap(NAME_GAP)
                .items_center()
                .children(own ? [] : icon(""))
                .child(el)
                .children(byName ? [div().flex_none().child(place)] : [])
            : el;
        }),
      )
      .children(last && after ? has() : [])
      .when(Boolean(last && beside), (e) =>
        e.child(
          div()
            .id(`${name}-more`)
            .flex_1()
            .min_w(0)
            .truncate()
            .map(tipOn(t, `${name}-more`, more, { cut: TEXT }))
            .child(more),
        ),
      );
  const wide = labelWidth(action, words);
  const buttons = () =>
    h_flex()
      .gap(ACTS_GAP)
      .items_center()
      .id(`${name}-acts`)
      .pt(distance.blocks)
      .pb(3) // With the card's own, as much under the button as over it.
      .child(
        actionButton(
          t,
          `${name}-go`,
          action.kind,
          (cx) => {
            if (counts()) {
              if (action.kind === "send") answers.did(item.id); // The others only take you there.
              action.press(cx);
            }
            cx.notify();
          },
          { ...action, room: words },
        ),
      )
      .when(Boolean(action.does) && words >= wide + 120 + LEAST, (row) =>
        row.child(
          h_flex()
            .flex_1()
            .min_w(0)
            .text_color(t.muted)
            .children(naming(t, action.does, action.who ?? [])),
        ),
      );
  // One of its pictures, which a press opens big beside the sidebar with the question there to answer.
  const shown = (picture, room, others = 0) =>
    pictures.draw(
      t,
      `${name}-picture-${picture.letter ?? ""}`,
      picture,
      { room, high: pictures.highIn(high, others) },
      () => counts() && inInbox(item.id, { picture: picture.index }),
    );
  // With one under each choice there's none over them. Where the choices are the session's to show, all of them are here.
  const over = () => {
    const its = !each.length ? [item.picture].filter(Boolean) : answer ? [] : each;
    return its.map((one) => shown(one, words, its.length - 1)).filter(Boolean);
  };
  // The rest of the question and who asks, which a narrow card has closed too, so nothing in it moves as it opens.
  const asking = () => [
    ...question.slice(1),
    ...(stacks && failed && !open
      ? [div().id(`${name}-failed`).h(20).truncate().text_color(t.error_words).child(failed)]
      : []),
    ...(facts.length || (more && beside) ? [from()] : []),
  ];
  const inside = () => [
    ...(stacks ? [] : asking()),
    ...(later.length ? [from(later, true)] : []),
    ...(more && !beside
      ? [
          div()
            .id(`${name}-more`)
            .h(20)
            .truncate()
            .text_color(t.dim)
            .map(tipOn(t, `${name}-more`, more, { cut: TEXT }))
            .child(more),
        ]
      : []),
    ...(told?.pick && !answer && !listed
      ? [
          div()
            .id(`${name}-told`)
            .h(20)
            .truncate()
            .text_color(t.muted)
            .map(
              tipOn(
                t,
                `${name}-told`,
                textPx(toldSays, TEXT) > words ? { title: advised(told), under: sentence(told) } : null,
              ),
            )
            .child(toldSays),
        ]
      : []),
    ...(holding && !after
      ? [h_flex().id(`${name}-holds`).h(20).gap(distance.next).text_color(t.dim).children(has())]
      : []),
    ...(listed ? [asksTable(t, name, item, still, words, counts)] : []),
    ...over().map((el) => el.mt(8).mb(4)), // Further from the choices than they are from each other.
    ...(answer
      ? [
          answerRows(
            t,
            name,
            answer,
            words,
            done || answer.busy || answer.sending
              ? null
              : (letter, send, cx) =>
                  counts() && (!send || typing.shown.get(item.key) === drawn) && typing.press(item, letter, send, cx),
            {
              done,
              shows: (letter, room) => {
                const its = each.find((one) => one.letter === letter);
                return its ? shown(its, room, each.length - 1) : null;
              },
              box: typed,
              redraw: typing.redraw,
            },
          )
            .pt(distance.next)
            .pb(3), // With the card's own, as much under them as over them.
        ]
      : []),
    // One you answer here has its button in the field or beside the choice, and a press on the card still opens its doc.
    ...(answer ? [] : [buttons()]),
  ];
  return lifted(
    t,
    name,
    lit(t, `${name}-card`, h_flex().bg(t.background), {
      radius: box - 1,
      color: done ? NO_FILL : red(0.06),
      press: red(0.1),
      layer: name,
    })
      .w_full()
      .px(CARD_X)
      .py(tight ? CARD_Y_SHORT : CARD_Y)
      .gap(distance.blocks)
      .items_start()
      .rounded(box)
      .border_1()
      .border_color(NO_FILL)
      .cursor_pointer()
      .on_click((_e, cx) => {
        go(cx);
        cx.notify();
      })
      .children(glow(t, name, box, done))
      .child(
        h_flex()
          .h(ASK_LINE)
          .flex_none()
          .items_center()
          .child(checkOver(t, `${name}-mark`, div().size(8).rounded_full().bg(t.needs), done, CHECK).mx(-MARK_IN)),
      )
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          .child(first)
          .children(stacks ? asking() : [])
          .children(t.motion?.folded ? t.motion.folded(`open-${item.key}`, open, inside) : open ? inside() : []),
      ),
    (cx) => {
      go(cx);
      cx.notify();
    },
  );
}

// A `key` for each that it keeps from one draw to the next. Its id can't be that, since it has its words and choices in it, and changes too when
// HQ takes over a doc's question or names the doc of one of its own. So one with a new id takes the key of one that's gone, where both have
// the same number and the same doc or the same one asking. For a question the sidebar says it (`thread`), since what's typed on its card goes along, and
// HQ uses a number again. `was` is what this gave the last time: { key, thread, number, path, from } by id.
function keyed(items, was = new Map()) {
  const out = new Map(
      items
        .filter(({ id }) => was.has(id))
        .map(({ id, thread, number, path, from }) => [id, { key: was.get(id).key, thread, number, path, from }]),
    ),
    gone = [...was].filter(([id]) => !out.has(id)).map(([, one]) => one),
    taken = new Set([...out.values()].map(({ key }) => key));
  for (const item of items) {
    const { id, thread, number, path, from } = item;
    if (out.has(id)) continue;
    const at = gone.findIndex((one) =>
      thread && one.thread
        ? one.thread === thread
        : number && one.number === number && ((path && one.path === path) || (from && one.from === from)),
    );
    let key = at < 0 ? id : gone.splice(at, 1)[0].key;
    for (let n = 2; taken.has(key); n++) key = `${id} (${n})`;
    out.set(id, { key, thread, number, path, from });
    taken.add(key);
  }
  return out;
}

// What you picked, while its work runs, under what still needs you, as the Inbox has it. A card that still shows its check comes first.
function picked(t, { needs, motion, asks: own, rest, rings }, cards, room, cx) {
  const shown = new Set(cards.map(({ item }) => `${item.path ?? ""} ${item.number ?? item.title}`)),
    picks = kept(needs?.picks ?? [], ({ project }) => project).filter(
      ({ path, id, title }) => !shown.has(`${path ?? ""} ${id ?? title}`),
    ),
    at = {
      lead: ASK_MARK,
      gap: ASK_WORDS - ASK_MARK,
      px: REACH,
      high: WORDS,
      pad: LINE_PAD,
      room: room - ASK_WORDS - 20,
      over: rings?.on.map(({ key }) => key),
    },
    grouped = (own.picks = asGrouped(picks, own.picks ?? [], rest.resting)),
    isHeld = asGrouped(picks, [], false).some(({ on }, i) => on !== grouped[i].on),
    underOf = (line) => (line ? `${PICKS}-under-${line}` : null),
    isShut = (line) => Boolean(line) && !own.picksOpen.has(line),
    // Those under a line you closed are there until they've folded.
    has = (line) => !isShut(line) || motion.folds.has(underOf(line)),
    rows = motion.leaving(PICKS, pickItems(grouped, { has }), cx, {
      done: () => false,
      stays: ({ under }) => isShut(under),
      held: ({ many }) => (many ? 0 : rest.held()),
      all: true,
    });
  // By those in sight, also one that's on its way out. It stays as it is under the pointer, unless a press there opened or closed some.
  at.beside =
    room >= 400
      ? rest.keep(
          "picks-beside",
          besideOf(
            rows.flatMap(({ item }) => item.pick ?? []),
            at.room,
          ),
          `${room} ${[...own.picksOpen].join(" ")}`,
        )
      : 0;
  if (isHeld) rest.waits = true; // Drawn again once the pointer goes.
  const lay = rings?.lay("needs", t.motion) ?? ((_id, el) => el);
  if (!rows.length) return [];
  return [
    v_flex()
      .id(PICKS)
      .ml(-REACH)
      .mr(-REACH)
      .pt(distance.next)
      .children(
        motion.underLines(
          rows.map(({ item: { key, pick, many, under }, open }) => ({
            under: underOf(under),
            open: !isShut(under),
            draw: () =>
              motion.folded(`${PICKS}-${key}`, open, () => [
                lay(
                  key,
                  many
                    ? manyRow(t, many, own.picksOpen.has(many.key), at, (cx) => {
                        motion.fold(underOf(many.key), opensLine(own.picksOpen, many.key), cx);
                        cx.notify();
                      })
                    : pickRow(t, pick, at, {
                        doc: () => openDoc(pick.path, { id: pick.id, key: pick.question }),
                        change: () => tell(CHANGE, { row: pick.row, at: Date.now() }),
                      }),
                  pick?.turns ? [{ key, mid: LINE / 2, left: 0 }] : [],
                ),
              ]),
          })),
        ),
      ),
  ];
}

// Another card's answers come under the pointer as one opens, and a second press that quick was meant for the line.
export const SETTLES = 400;

export function needs(t, view, cx) {
  const { needs, work, motion, at, rest } = view,
    { headline, main: room, short } = at,
    said = headlineOf(needs),
    showLeave = needs && !needs.stale && (said.clear || said.needs),
    leave = leaveFor(view.asks, Boolean(showLeave));
  const { clear } = lookOf(dress(t)),
    tick = checkIn(t, headline);
  // Whether you can go says more than how many are at work, so it takes the counts' place while that's known (shared/leave.js). Of its words the
  // most that fit beside the headline are said, and where there's no room there to say why, those that fit under it.
  const words = [said.lead, said.says].filter(Boolean).join(" "),
    left = room - textPx(words, headline) - HEAD_GAP - (said.clear ? headline / 4 + tick : 0),
    can =
      leave && ("request" in leave || leave.go === Boolean(said.clear))
        ? [left, room].map((px) => leaveWords(leave, px, LEAD, view.toReview)).find((said, i) => said.why || i)
        : null;
  const stands = needs?.stale
    ? HIDDEN
    : can
      ? [can.lead, can.rest].filter(Boolean).join(" ")
      : standsIn(
          !view.drawsAgents && view.running,
          view.toReview,
          needs?.quiet?.kind === "wrong" ? "wrong" : "blocked",
        );
  const asking = [...(needs?.items ?? []), ...(needs?.requests ?? []), ...(needs?.cloud ?? [])].map(
      ({ project }) => project,
    ),
    away = elsewhere([...asking, ...view.reviewsIn], (project) => project),
    mine = kept(needs?.items ?? [], (item) => item.project),
    keys = (view.asks.keys = keyed(mine, view.asks.keys)),
    items = mine.map((item) => ({ ...item, key: keys.get(item.id).key })),
    { shown: fit, more } = cardsUnder(rest, motion, LEAVING, items, at, view.allNeeds);
  // The open one stays in sight however many come in over it, in the last one's place.
  const opened = items.find(({ key }) => key === view.asks.open),
    shown = opened && !fit.includes(opened) ? [...fit.slice(0, -1), opened] : fit;
  // Only what was dealt with shows a check. Neither that nor one that was taken back goes while the pointer is on the page, since the cards
  // under it would move up. One the cards have no more room for goes at once, as a new one took its place.
  const here = new Set(items.map((item) => item.key)),
    needing = shared(NEEDS_DOCS),
    listed = shared(DOC_LIST);
  const cards = motion.leaving(LEAVING, shown, cx, {
    done: (item) =>
      !here.has(item.key) &&
      (item.kind === "doc" ? isDealtWith(item.path, needing, listed) : Boolean(needs?.went?.includes(item.id))),
    held: ({ key }) => (here.has(key) ? 0 : rest.held()),
    all: true,
  });
  // The headline counts what needs you in Your requests and in the cloud too, so under fewer cards than its number the last line says where the rest are.
  const further =
      cards.length > 0 &&
      view.further.length > 0 &&
      textButton(
        "needs-requests",
        `${view.further.length} more in your requests`,
        t,
        () => run(`tc-docs.request=${view.further[0].number}`),
        null,
        true,
      ),
    inCloud = kept(needs?.cloud ?? [], ({ project }) => project),
    clouded =
      cards.length > 0 &&
      inCloud.length > 0 &&
      textButton(
        "needs-cloud",
        `${inCloud.length} more ${inCloud.length === 1 ? "needs" : "need"} you in ${inPlace(inCloud[0].row)}`,
        t,
        (cx) => opensIt(view, inCloud[0], cx),
        null,
        true,
      ).child(outArrow(t));
  // One on HQ's board has a card of its own.
  const carded = new Set(
    [...items, ...cards.map(({ item }) => item)]
      .filter((item) => item.kind === "question")
      .map((item) => `${item.path}#${item.question}`),
  );
  // One on its way out keeps the questions it had, and so does any while the pointer is on the page, since a doc is read before what needs you
  // is counted again. Otherwise it and the ones under it would change height.
  const drawn = cards.map(({ item }) => item),
    had = new Map(
      cards
        .filter(({ item, going }) => going && view.asks.were.has(item.id))
        .map(({ item }) => [item.id, view.asks.were.get(item.id)]),
    );
  const live = (item) => {
    const doc = item.kind === "doc" && view.docs?.find((one) => one.path === item.path);
    return doc ? asksIn(doc).filter((q) => !carded.has(`${item.path}#${q.id}`)) : [];
  };
  const asks = drawn.map((item) => {
    if (had.has(item.id)) return had.get(item.id).list;
    const now = live(item),
      list = rest.keepAll(`asks ${item.id}`, now, (q) => q.id);
    if (list !== now && view.asks.were.has(item.id)) had.set(item.id, view.asks.were.get(item.id));
    return list;
  });
  // A doc's only question can be what its card says already, and that one has just what's recommended.
  const told = asks.map(
      (list, i) =>
        had.get(drawn[i].id)?.told ?? (list.length === 1 && worded(drawn[i].title).includes(worded(list[0].title))),
    ),
    // Only one card is open, and one that just closed keeps its list until it has.
    shares = asks.map((list, i) => (told[i] ? 0 : shareOf([list.length], at.rows.asks)[0]));
  view.asks.were = new Map(drawn.map((item, i) => [item.id, { list: asks[i], told: told[i] }]));
  const asksOf = new Map(
    drawn.map((item, i) => [item.id, told[i] ? { ...asks[i][0], most: 0 } : { list: asks[i], most: shares[i] }]),
  );
  // One card is open, the first until you open another. It stays open as others come and go. Once it's dealt with the next one opens, at once
  // where you answered it here, and else when the pointer has gone, since the ones under it move.
  const { asks: own } = view,
    was = cards.findIndex(({ item }) => item.key === own.open),
    staying = cards.filter(({ going }) => !going).map(({ item }) => item.key),
    stays = staying.includes(own.open) || (was >= 0 && !own.pressed.wentHere(cards[was].item.id) && rest.held() > 0),
    next = stays ? own.open : (cards.slice(was + 1).find(({ going }) => !going)?.item.key ?? staying[0] ?? null);
  const turnTo = (id, cx) => {
    if (own.open && id) motion.swap(`open-${own.open}`, `open-${id}`, cx);
    if (own.open) own.openedAt = Date.now();
    own.open = id;
  };
  if (next !== own.open) turnTo(next, cx);
  // Asked in other words, or another question by now, it's no more what a press was meant for than one that just opened.
  const openId = cards.find(({ item }) => item.key === own.open)?.item.id;
  if (own.openId !== openId && own.openKey === own.open) own.openedAt = Date.now();
  Object.assign(own, { openId, openKey: own.open });
  own.pictures.want(
    cards.map(({ item }) => item),
    own.open,
    view.looks.cx,
  );
  // Its box follows the open one. One that's on its way out has nothing more to say.
  own.items = items;
  view.typing.look(items, own.open, cx, needs && ((id) => heardOf(needs, id)));
  // It can come a while after its card, once Git was asked, and that's no time for the ones under it to move. The words are always as they are now.
  const holdsIn = (item) => ({
    ...heldBy(item.kind === "agent" && work?.agents.find(({ address }) => address === item.address)),
    keeps: (has) => rest.keep(`holds ${item.id} ${item.title}`, has, room),
  });
  // The words change at once, but what's over the cards keeps its height under a pointer.
  const beside = rest.keep("beside", (can ? leavePx(can, LEAD) : textPx(stands, LEAD)) <= left, room),
    lined = rest.keep("stands", Boolean(stands), room);
  const under = rest.keep("under", cards.length ? null : said.clear ? "cheer" : said.older ? "older" : null);
  const cheer = under === "cheer" && said.clear ? view.cheer() : null;
  if (!can) view.asks.leaveOpen = null;
  const line =
    (beside ? stands : lined) &&
    (can
      ? leaveControl(
          t,
          "can-go",
          can,
          h_flex()
            .id("can-go")
            .min_w(0)
            .items_baseline()
            .gap(LEAVE_GAP)
            .text_size(LEAD)
            .line_height(LEAD_TALL)
            .text_color(t.muted)
            .child(div().flex_none().map(textStyle.emphasis).text_color(t.foreground).child(can.lead))
            .child(div().min_w(0).truncate().child(can.rest)),
          view.asks,
        )
      : div()
          .map((e) => (beside ? e.min_w(0).truncate() : e.flex_none()))
          .text_size(LEAD)
          .line_height(LEAD_TALL)
          .text_color(t.muted)
          .child(pretty(stands) || BLANK));
  if (needs && !needs.stale)
    view.lists("needs", () => [
      {
        wide: Math.round(textPx(words, headline)),
        beside: beside && stands ? Math.round(can ? leavePx(can, LEAD) : textPx(stands, LEAD)) : 0,
        under: under === "cheer" || (!beside && stands) ? Math.round(textPx(stands || words, LEAD)) : 0,
        cards: staying.length,
        more: more !== null || Boolean(away) || Boolean(further) || Boolean(clouded),
      },
    ]);
  return v_flex()
    .id("section-needs")
    .w_full()
    .flex_none()
    .child(
      v_flex()
        .gap(distance.near)
        .child(
          h_flex()
            .min_h(Math.round(headline * 1.2))
            .gap(HEAD_GAP)
            .items_baseline()
            .child(
              h_flex()
                .map((e) => (beside ? e.flex_none() : e.min_w(0)))
                .gap(headline / 4)
                .items_baseline()
                .text_size(headline)
                .line_height(headlineLine)
                .map(textStyle.title)
                .text_color(t.foreground)
                // A separate number aligns with the last baseline of wrapped words, reading “things need / 26 you”.
                .when(Boolean(said.lead) && left >= 0, (e) => e.child(div().flex_none().child(said.lead)))
                .child(
                  div()
                    .min_w(0)
                    .child(left < 0 ? pretty(words) : said.says),
                )
                // After the words, which start on the column's edge as every heading does.
                .when(Boolean(said.clear), (e) =>
                  e.child(
                    div()
                      .flex_none()
                      .self_start()
                      .mt((headline * 1.2 - tick) / 2)
                      .child(checkOver(t, "all-clear", null, true, clear.icon, tick)),
                  ),
                ),
            )
            .when(beside && Boolean(line), (e) => e.child(onHeadline(line, headline))),
        )
        .when(!beside && Boolean(line), (e) => e.child(line))
        .children(
          [under === "cheer" && (cheer ?? BLANK)].filter(Boolean).map((line) =>
            div()
              .id("cheer")
              .opacity(line === BLANK ? 0 : 1)
              .transition("opacity", DRIFT)
              .text_size(ASK)
              .text_color(t.muted)
              .child(pretty(line)),
          ),
        )
        .when(under === "older", (e) =>
          e.child(
            h_flex()
              .pt(distance.ends)
              .child(hung(textButton("older-docs", "Open Docs", t, () => openList(), null, true))),
          ),
        ),
    )
    .child(motion.room(LEAVING, short ? distance.next : distance.blocks))
    .children(
      cards.flatMap(({ item, open, done }) =>
        motion.folded(
          `${LEAVING}-${item.key}`,
          open,
          () => [
            card(t, item, room, short, done, item.key === own.open, {
              action: view.actionOn,
              still: asksOf.get(item.id),
              ...holdsIn(item),
              answers: own.pressed,
              typing: view.typing,
              pictures: own.pictures,
              high: view.height,
              off: () => Date.now() - Math.max(own.openedAt, own.pictures.movedAt) < SETTLES,
              toOpen: (cx) => turnTo(item.key, cx),
            }),
          ],
          8,
        ),
      ),
    )
    .when(more !== null || Boolean(away) || Boolean(further) || Boolean(clouded), (e) =>
      e.child(
        h_flex()
          .id("needs-under")
          .flex_wrap()
          .ml(-REACH) // Each line of it starts under the headline, and not only the first.
          .pt(distance.next)
          .mb(-distance.near)
          .when(more !== null, (row) =>
            row.child(
              div()
                .opacity(more ? 1 : 0)
                .child(
                  textButton(
                    "needs-more",
                    more || "Show more",
                    t,
                    () => more && view.showAll(!view.allNeeds),
                    null,
                    true,
                  ).px(REACH),
                ),
            ),
          )
          // The sidebar has said what's in the cloud before the log with your requests is read, so they don't push it along.
          .when(Boolean(clouded), (row) => row.child(clouded.px(REACH)))
          .when(Boolean(further), (row) => row.child(further.px(REACH)))
          .when(Boolean(away), (row) => row.child(awayButton(t, "needs-elsewhere", away).px(REACH))),
      ),
    )
    .children(picked(t, view, cards, room, cx));
}
