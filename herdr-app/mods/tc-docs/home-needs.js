// What needs you: the headline, how the agents stand beside it, and a card for each thing that waits on you,
// as the sidebar's Inbox lists them. One you dealt with shows a check and folds away.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { run, shared } from "herdr";
import { glow, edgeRed } from "./glow.js";
import { ACTION_WIDTH, actionButton } from "./shared/actions.js";
import { hung, textButton } from "./shared/buttons.js";
import { BLANK } from "./shared/cheer.js";
import { openList } from "./shared/docs-open.js";
import { NAME_GAP, named as naming, namedPx } from "./shared/session-line.js";
import { harnessIcon } from "./shared/app-icon.js";
import { ICON, TEXT, dress, lookOf, mix } from "./shared/look.js";
import { LEAVE, LEAVE_GAP, leaveOf, leavePx, leaveWords } from "./shared/leave.js";
import { textPx, twoLines } from "./shared/lines.js";
import { DRIFT, PICK, checkOver, lifted, lit } from "./shared/motion.js";
import { askIn, besideAsk, cardsUnder } from "./shared/red-card.js";
import { tipOn } from "./shared/tip.js";
import { count, day } from "./shared/format.js";
import { CHECK, HIDDEN, goTo } from "./home-parts.js";
import { ASK, BESIDE_AT, CARD_X, CARD_Y, CARD_Y_SHORT, LEAD, SMALL } from "./home-style.js";
import { questionsIn } from "./questions.js";
import { DOC_LIST, NEEDS_DOCS, isDealtWith } from "./shared/docs-page.js";
import { flat, named, shownLetter } from "./shared/decision.js";
import { answersTo } from "./shared/doc-answers.js";
import { elsewhere, here as kept, inOnly, noneHere, placeOf, showOnly } from "./shared/projects.js";

// The list of cards that fold away, by a name of its own, since the Docs list has one too.
export const LEAVING = "home-needs";
const KINDS = {
  doc: ["doc needs you", "docs need you"],
  question: ["question needs you", "questions need you"],
  agent: ["agent needs you", "agents need you"],
  mixed: ["thing needs you", "things need you"],
};

// { lead, says, clear, needs }: a number and the words after it, or only words.
export function headlineOf(needs) {
  if (!needs) return { says: "", needs: false };
  if (needs.stale) return { says: "Can't tell what needs you", needs: false };
  // Of the project that's shown, as the cards under it are, whose last line counts the rest.
  const items = kept(needs.items, (item) => item.project),
    open = needs.open - (needs.items.length - items.length),
    kinds = new Set(items.map((item) => item.kind)),
    [one, many] = KINDS[kinds.size === 1 ? [...kinds][0] : "mixed"];
  if (open > 0) return { lead: String(open), says: open === 1 ? one : many, needs: true };
  if (needs.open > 0) return { says: noneHere(), needs: false };
  if (needs.older > 0)
    return { says: count(needs.older, "older doc is waiting", "older docs are waiting"), needs: false, older: true };
  return { says: needs.quiet?.says ?? "", clear: needs.quiet?.kind === "clear", needs: false };
}

// How the agents stand, in one line, in the order they matter in. Beside Home's headline the ones that need you are
// left out, since it has just counted them; `all` counts those too.
const STANDS = [
  ["blocked", (n) => count(n, "needs you", "need you")],
  ["wrong", (n) => `${n} went wrong`],
  ["working", (n) => `${n} working`],
  ["waiting", (n) => `${n} waiting`],
  ["shipped", (n) => `${n} shipped`],
  ["done", (n) => `${n} finished`],
  ["idle", (n) => `${n} with nothing new`],
];
export function agentsLine(work, all = false) {
  if (!work || work.stale) return "";
  const { agents } = work,
    said = STANDS.filter(([state]) => all || state !== "blocked")
      .map(([state, say]) => [agents.filter((agent) => agent.state === state).length, say])
      .filter(([n]) => n)
      .map(([n, say]) => say(n));
  if (!agents.length) return all ? "" : `No agents running${inOnly()}`;
  // The first count says what it counts, "1 agent working, 2 waiting", but not under the word Agents.
  return all
    ? said.join(", ")
    : said.join(", ").replace(/^(\d+) /, (_all, n) => `${n} ${n === "1" ? "agent" : "agents"} `);
}

// The same beside the headline, and how many pull requests wait for your review: that isn't in its number, since no work
// of yours is stuck on them, and without it Home would say all is clear over a list of them.
const standsIn = (work, toReview) =>
  [agentsLine(work), toReview > 0 && `${toReview} to review`].filter(Boolean).join(", ");

// What pressing a card opens, and its button's action. That's the one the doc's own card has in Docs, on a doc's card and on
// one for a doc's only question. Any other answer goes where the question is asked in full, and so does one to a doc that was
// saved since the sidebar listed it, so a button never answers what its card doesn't ask, or sends another pick than it says.
function actOf({ kind, path, question, address, there, title, onBoard, asks, pick }, actionOn) {
  const go =
    kind === "agent" || there
      ? () => goTo(address)
      : path
        ? () => run(`tc-docs.read=${path}${question ? `#${question}` : ""}`)
        : () => address && goTo(address);
  const own = path && !onBoard ? actionOn?.(path) : null;
  const same =
    own &&
    (kind === "doc" ? own.ask === title : own.kind === "send" && own.asks === asks && (!pick || own.pick === pick));
  return {
    go,
    action: same ? own : { kind: kind === "agent" || there ? "session" : path ? "answer" : "hq", press: go },
  };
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
const pickOf = ({ letter, pick }) => (letter && pick ? `${shownLetter(letter)}: ${pick}` : pick);
// Those questions as a small table, each with what's recommended level with the others', so both read straight down.
const ASK_ROW = 26,
  ASK_GAP = 16;
function asksTable(t, name, item, { list, most }, room, done) {
  const shown = list.slice(0, most),
    counted = shown.some((q) => q.number),
    numbers = counted ? Math.max(14, ...shown.map((q) => textPx(q.number ?? "", TEXT))) + 10 : 0,
    left = room - numbers,
    own = Math.min(Math.round(left * 0.6), Math.max(...shown.map((q) => textPx(q.title, TEXT) + 4)));
  const picks = shown.some((q) => q.pick) && left - own - ASK_GAP >= 120,
    go = (question) => (cx) => {
      cx.stop_propagation();
      if (!done) run(`tc-docs.read=${item.path}${question ? `#${question}` : ""}`);
    };
  const row = () => h_flex().items_center();
  return v_flex()
    .id(`${name}-asks`)
    .pt(8)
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
          .mx(-6)
          .px(6)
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

// How wide "Mark as done" is.
const MARK = textPx("Mark as done", TEXT) + 26;
// The gap between the headline and what stands beside it.
const HEAD_GAP = 18;
// Under this much room the line under a question has what's recommended and when, and not its doc's name too.
const LEAN = 780;

// How much of its line what a card is from can take beside what's recommended.
const FROM = 0.5,
  // The least of a name in it.
  NAME = 80;

// The least of what a button does that's worth reading, where it can't have all its room.
const DOES = 160;

// How wide what a session's card is from is.
const fromPx = (item) =>
  [item.from, placeOf(item.project)]
    .filter(Boolean)
    .reduce((sum, fact) => sum + textPx(fact, TEXT) + 10 + (item.app && fact === item.from ? ICON + NAME_GAP : 0), -8);

// `one` keeps several questions to one line, the rest on hover, so what's under the cards stays in sight. `still` is what a
// doc still asks and how many of those to list, { list, most }. Only the
// `first` card has the solid button, so there's one place to start and not a column of equal ones. `marked` is whether any card has a Mark as done,
// `lean` leaves out the doc's name on a line too narrow for that and what's recommended, and `holds` is what a session that stopped has in
// hand (shared/home-data.js), so "Push it to main?" says how much that is. `keeps` gives back where those go, as it was under a resting pointer.
function card(t, item, room, tight, done, one, actionOn, still, first, marked, lean, holds, keeps) {
  const { go: act, action } = actOf(item, actionOn),
    go = done ? () => {} : act,
    name = `needs-${item.id}`,
    listed = still?.most > 0;
  // Words that only spell out the questions give way to the doc's name where those are listed under it.
  const spelled = listed && item.doc && SEVERAL.test(item.title),
    asks = spelled ? item.doc : item.number ? `${item.number}. ${item.title}` : item.title;
  // The line under a question starts with what it's from, where its own words start, and then says what's recommended, so a card is two lines whether it has one or not. A narrow card gives that a line, and a short one there leaves it to the button's own words.
  const best = item.pick ? item : still,
    under = room < BESIDE_AT,
    pick =
      best?.pick &&
      !(under && tight) &&
      `${advised(best)}: ${[best.pick, best.why].filter(Boolean).join(/[.!?]$/.test(best.pick) ? " " : ". ")}`,
    led = pick && !under;
  const icon = item.from ? harnessIcon(t, name, item.app, item.runs) : [];
  const over = t.motion?.has(`${name}-lift`),
    mark =
      item.kind === "doc" &&
      textButton(
        `${name}-done`,
        "Mark as done",
        t,
        (cx) => {
          if (!over) go(cx);
          else if (!done) run(`tc-docs.asked-done=${JSON.stringify({ path: item.path, ask: item.title })}`);
        },
        null,
        true,
      )
        .opacity(over ? 1 : 0)
        .transition("opacity", PICK); // Under the pointer only, as in Docs, and until then a tap there is one on the card.
  const buttons = (row) =>
    row
      .id(`${name}-acts`)
      .flex_none()
      .gap(6)
      .items_center()
      .opacity(done ? 0 : 1)
      .transition("opacity", PICK);
  const besides = ACTION_WIDTH + (marked ? 14 + MARK : 0); // The buttons' room, Mark as done's own on every card once one of them has it, so words end at one edge.
  const apart = room - 28 - 8 - 12 - (under ? 0 : besides + 12),
    whole = apart + besides - ACTION_WIDTH;
  // One that fits on its line without that room gets it, and then Mark as done comes up on the line under it.
  const runs = !under && marked && textPx(asks, ASK) <= whole && twoLines(asks, ASK, apart).rest,
    words = runs ? whole : apart;
  const most = Math.round(words * 0.4); // Of its line, for a doc's title beside what the button does.
  const slim = Boolean(lean && led && item.doc),
    placed = placeOf(item.project),
    factsWith = (does, timed, place = placed) => {
      const facts = [
          item.kind === "question" && !does ? item.from : null,
          spelled || slim
            ? null
            : (item.doc ?? (item.kind === "agent" && item.title !== `${item.from} needs you` ? item.from : null)),
        ].filter(Boolean),
        byName = place && facts.includes(item.from); // Right after its session's name, where that's here.
      facts.push(...[!byName && place, item.at && timed && day(item.at)].filter(Boolean));
      return { does, facts, byName, place };
    };
  // What the button does says the pick too, so it's only here without one, and then it names the session. Where it doesn't fit whole
  // the time gives way first, as on the doc's card in Docs, and then it does, since the button's tooltip says it too.
  const its = pick ? null : action.does,
    fits = ({ facts }, least) =>
      facts.reduce(
        (sum, f) => sum + (f === item.doc ? Math.min(textPx(f, TEXT), most) : textPx(f, TEXT)) + 10,
        least,
      ) <= apart, // Mark as done comes up at the end of this line too, on a card whose title has that room.
    timed = factsWith(its, !under),
    bare = factsWith(its, false),
    needs = its ? namedPx(its, action.who ?? []) : 0,
    cap = Math.round(apart * FROM),
    // Beside what's recommended the time goes first where the line is short, and then the project, so the name is there and nothing runs over.
    short = ({ facts, place }) =>
      (facts.some((fact) => fact === item.from || fact === item.doc) ? NAME : 0) +
        [...facts.filter((fact) => ![item.from, item.doc, place].includes(fact)), place]
          .filter(Boolean)
          .reduce((sum, fact) => sum + textPx(fact, TEXT) + 10, icon.length ? ICON + NAME_GAP : 0) <=
      cap,
    beside = () => [factsWith(null, true), factsWith(null, false)].find(short) ?? factsWith(null, false, null),
    { does, facts, byName, place } = led
      ? beside()
      : its && fits(timed, needs)
        ? timed
        : its && fits(bare, Math.min(needs, DOES))
          ? bare
          : factsWith(null, true);
  const own = item.kind === "agent" && item.from && asks.startsWith(item.from) && icon.length > 0; // It says who, so that has its icon.
  const { lines, tip } = askIn(t, asks, words - (own ? ICON + 6 : 0), one && item.kind === "doc" && SEVERAL.test(asks));
  const { box } = lookOf(t),
    red = (part) => mix(t.background, t.needs, part),
    button = () =>
      actionButton(
        t,
        `${name}-go`,
        action.kind,
        (cx) => {
          if (!done) action.press(cx);
          cx.notify();
        },
        { ...action, quiet: !first },
      );
  // What it's from. Before what's recommended it takes at most this much of the line, and its longest names are cut.
  const from = () =>
    h_flex()
      .map((e) => (does ? e.flex_none() : e.min_w(0))) // Its words beside what the button does never shrink, so neither can it.
      .gap(10)
      .items_center()
      .id(`${name}-from`)
      .when(Boolean(led), (e) => e.max_w(cap).flex_none())
      .children(
        facts.map((fact) => {
          const words =
            fact !== item.from && fact !== item.doc
              ? div().flex_none()
              : (!does ? div().min_w(0) : div().flex_none().max_w(most)).truncate().text_color(t.muted);
          return fact === item.from && (icon.length || byName)
            ? h_flex()
                .min_w(0)
                .gap(NAME_GAP)
                .items_center()
                .children(icon)
                .child(words.child(fact))
                .children(byName ? [div().flex_none().child(place)] : [])
            : words.child(fact);
        }),
      );
  // After its name where they all fit there, and else on a line of their own, as many as fit, which a short page has no room for.
  // A session has no Mark as done, so its line runs on to the button.
  const runsOn = item.kind === "agent",
    line = (el) => el.when(!runsOn && !under && marked, (e) => e.pr(MARK + 6)),
    across = runsOn && !under ? whole : words;
  const holdsPx = (some) => some.reduce((sum, says) => sum + textPx(says, TEXT) + 10, 0),
    spot = keeps(
      !holds.length
        ? null
        : holdsPx(holds) + (facts.length ? fromPx(item) + 8 : 0) <= across
          ? "after"
          : tight
            ? null
            : "alone",
    );
  const after = spot === "after",
    alone = spot === "alone",
    some = holdsPx(holds) <= across ? holds : holds.slice(0, 1),
    says = after ? holds.map((words) => div().min_w(0).truncate().child(words)) : [];
  const clear = (el) => el.when(!under && marked && !runs, (e) => e.pr(MARK + 6)); // Of Mark as done, which sits over the end of these lines.
  return lifted(
    t,
    name,
    lit(t, `${name}-card`, h_flex().bg(t.background), {
      radius: box - 1,
      color: red(0.06),
      press: red(0.1),
      layer: name,
    })
      .w_full()
      .px(CARD_X)
      .py(tight ? CARD_Y_SHORT : CARD_Y)
      .gap(12)
      .items_start()
      .rounded(box)
      .border_1()
      .border_color(edgeRed(t))
      .cursor_pointer()
      .map(tipOn(t, `${name}-card`, tip ?? (slim ? item.doc : null)))
      .on_click((_e, cx) => {
        go(cx);
        cx.notify();
      })
      .child(glow(t, box - 1))
      .child(
        h_flex()
          .h(22)
          .flex_none()
          .items_center()
          .child(checkOver(t, `${name}-mark`, div().size(8).rounded_full().bg(t.needs), done, CHECK).mx(-3)),
      )
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          .child(
            own
              ? clear(h_flex()).gap(6).items_center().children(icon).child(v_flex().min_w(0).children(lines))
              : clear(v_flex()).children(lines),
          )
          .when(Boolean(pick) && under, (e) => e.child(div().h(20).truncate().text_color(t.muted).child(pick)))
          .when(Boolean(led || does || facts.length || after), (e) =>
            e.child(
              line(h_flex())
                .h(20)
                .gap(10)
                .items_center()
                .text_color(t.dim)
                .when(facts.length > 0, (e) => e.child(from()))
                .when(Boolean(led), (e) => e.child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(pick)))
                .children(says)
                .when(Boolean(does), (row) =>
                  row.child(
                    h_flex()
                      .min_w(0)
                      .text_color(t.muted)
                      .children(naming(t, does, action.who ?? [])),
                  ),
                ),
            ),
          )
          .when(alone, (e) =>
            e.child(
              h_flex()
                .id(`${name}-holds`)
                .h(20)
                .gap(10)
                .text_color(t.dim)
                .children(some.map((words) => div().min_w(0).truncate().child(words))),
            ),
          )
          .when(listed, (e) => e.child(asksTable(t, name, item, still, words, done)))
          .when(under, (e) =>
            e.child(
              buttons(h_flex())
                .pt(8)
                .child(button())
                .when(Boolean(mark) && words >= besides, (row) => row.child(mark)),
            ),
          ),
      )
      .when(!under, (e) =>
        e.child(
          besideAsk(buttons(h_flex()), !led && !does && !facts.length && !after && !alone)
            .relative()
            .when(Boolean(mark), (row) =>
              row.child(
                div()
                  .absolute()
                  .top(runs ? 14 : 0)
                  .right(ACTION_WIDTH + 6)
                  .child(mark),
              ),
            )
            .child(button()),
        ),
      ),
    (cx) => {
      go(cx);
      cx.notify();
    },
  );
}

export function needs(t, view, cx) {
  const { needs, work, motion, at, rest } = view,
    { headline, main: room, short } = at,
    said = headlineOf(needs),
    leave = needs && !needs.stale && (said.clear || said.needs) ? leaveOf(shared(LEAVE)) : null;
  // The check hangs in the page's edge where that has the room, so the words keep the column's line.
  const { clear } = lookOf(dress(t)),
    tick = Math.round(headline * clear.of),
    hangs = at.left >= tick + 8;
  // Whether you can go says more than how many are at work, so it takes the counts' place while that's known (shared/leave.js). Of its words the
  // most that fit beside the headline are said, and where there's no room there to say why, those that fit under it.
  const words = [said.lead, said.says].filter(Boolean).join(" "),
    left = room - textPx(words, headline) - HEAD_GAP - (said.clear && !hangs ? headline : 0),
    can =
      leave && leave.go === Boolean(said.clear)
        ? [left, room].map((px) => leaveWords(leave, px, LEAD, view.toReview)).find((said, i) => said.why || i)
        : null;
  const stands = needs?.stale
    ? HIDDEN
    : can
      ? [can.lead, can.rest].filter(Boolean).join(" ")
      : standsIn(work && { ...work, agents: view.ours(work.agents) }, view.toReview);
  const away = elsewhere(needs?.items ?? [], (item) => item.project),
    items = kept(needs?.items ?? [], (item) => item.project).map((item) => ({ key: item.id, ...item })),
    { shown, more } = cardsUnder(rest, motion, LEAVING, items, at, view.allNeeds);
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
  const asked = drawn.map((item) => {
    if (had.has(item.id)) return had.get(item.id).list;
    const now = live(item),
      list = rest.keepAll(`asks ${item.id}`, now, (q) => q.id);
    if (list !== now && view.asks.were.has(item.id)) had.set(item.id, view.asks.were.get(item.id));
    return list;
  });
  // A doc's only question can be what its card says already, and that one has just what's recommended.
  const told = asked.map(
      (list, i) =>
        had.get(drawn[i].id)?.told ?? (list.length === 1 && worded(drawn[i].title).includes(worded(list[0].title))),
    ),
    shares = shareOf(
      asked.map((list, i) => (told[i] ? 0 : list.length)),
      at.rows.asks,
    );
  view.asks.were = new Map(drawn.map((item, i) => [item.id, { list: asked[i], told: told[i] }]));
  const asksOf = new Map(
    drawn.map((item, i) => [
      item.id,
      told[i] ? { ...asked[i][0], ...(short && { pick: "" }), most: 0 } : { list: asked[i], most: shares[i] },
    ]),
  );
  const lean = room < LEAN;
  const marked = cards.some(({ item }) => item.kind === "doc");
  // It can come a while after its card, once Git was asked, and that's no time for the ones under it to move. The words are always as they are now.
  const holdsIn = (item) => [
    item.kind === "agent" ? (work?.agents.find(({ address }) => address === item.address)?.holds ?? []) : [],
    (spot) => rest.keep(`holds ${item.id} ${item.title}`, spot, room),
  ];
  // The words change at once, but what's over the cards keeps its height under a pointer.
  const beside = rest.keep("beside", (can ? leavePx(can, LEAD) : textPx(stands, LEAD)) <= left, room),
    lined = rest.keep("stands", Boolean(stands), room);
  const under = rest.keep("under", cards.length ? null : said.clear ? "cheer" : said.older ? "older" : null);
  const line =
    (beside ? stands : lined) &&
    (can
      ? h_flex()
          .id("can-go")
          .min_w(0)
          .items_baseline()
          .gap(LEAVE_GAP)
          .text_size(LEAD)
          .text_color(t.muted)
          .map(tipOn(t, "can-go", can.tip))
          .child(div().flex_none().font_semibold().text_color(t.foreground).child(can.lead))
          .child(div().min_w(0).truncate().child(can.rest))
      : div()
          .map((e) => (beside ? e.min_w(0).truncate() : e.flex_none()))
          .text_size(LEAD)
          .text_color(t.muted)
          .child(stands || BLANK));
  return v_flex()
    .id("section-needs")
    .w_full()
    .flex_none()
    .child(
      v_flex()
        .gap(4)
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
                .line_height(1.2)
                .font_semibold()
                .text_color(t.foreground)
                .relative()
                .when(Boolean(said.clear), (e) =>
                  e.child(
                    checkOver(t, "all-clear", null, true, clear.icon, tick)
                      .when(hangs, (e) =>
                        e
                          .absolute()
                          .left(-tick - 4)
                          .top((headline * 1.2 - tick) / 2),
                      )
                      .when(!hangs, (e) => e.self_start().mt((headline * 1.2 - tick) / 2)),
                  ),
                )
                .when(Boolean(said.lead), (e) => e.child(div().flex_none().child(said.lead)))
                .child(div().min_w(0).child(said.says)),
            )
            .when(beside && Boolean(line), (e) => e.child(line)),
        )
        .when(!beside && Boolean(line), (e) => e.child(line))
        .children(
          [under === "cheer" && (said.clear ? view.cheer() : BLANK)].filter(Boolean).map((line) =>
            div()
              .id("cheer")
              .opacity(line === BLANK ? 0 : 1)
              .transition("opacity", DRIFT)
              .text_size(ASK)
              .text_color(t.muted)
              .child(line),
          ),
        )
        .when(under === "older", (e) =>
          e.child(
            h_flex()
              .pt(6)
              .child(textButton("older-docs", "Open Docs", t, () => openList())),
          ),
        ),
    )
    .child(motion.room(LEAVING, short ? 6 : 10))
    .children(
      cards.flatMap(({ item, open, done }) =>
        motion.folded(
          `needs-${item.key}`,
          open,
          () => [
            card(
              t,
              item,
              room,
              short,
              done,
              !at.tall && !at.two && cards.length > 1,
              view.actionOn,
              asksOf.get(item.id),
              item.key === shown[0]?.key,
              marked,
              lean,
              ...holdsIn(item),
            ),
          ],
          8,
        ),
      ),
    )
    .when(more !== null || Boolean(away), (e) =>
      e.child(
        h_flex()
          .pt(8)
          .mb(-4)
          .when(more !== null, (row) =>
            row.child(
              div()
                .opacity(more ? 1 : 0)
                .child(
                  hung(
                    textButton(
                      "needs-more",
                      more || "Show more",
                      t,
                      () => more && view.showAll(!view.allNeeds),
                      null,
                      true,
                    ),
                  ),
                ),
            ),
          )
          .when(Boolean(away), (row) =>
            row.child(
              ((link) => (more === null ? hung(link) : link))(
                textButton(
                  "needs-elsewhere",
                  away,
                  t,
                  (cx) => {
                    showOnly(null);
                    cx.notify();
                  },
                  null,
                  true,
                ),
              ),
            ),
          ),
      ),
    );
}
