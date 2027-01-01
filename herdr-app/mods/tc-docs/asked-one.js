// One of your requests: how it stands, and all it says and does once it's open. Your requests as a list (home-asked.js) and as a board
// (asked-board.js) both draw from this, so a press, a button and what came of it are the same in either.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { ASK_LINKS_MOST, waitsFor } from "./shared/activity.js";
import { requestOwners } from "./shared/asked-now.js";
import { fileOf, linkName } from "./shared/activity-view.js";
import { hung, isTwice, textButton } from "./shared/buttons.js";
import { workingInCloud } from "./shared/cloud-row.js";
import { daysAgo } from "./shared/format.js";
import { called, isHq } from "./shared/session-name.js";
import { STALE_MS } from "./shared/home-data.js";
import { LETTER } from "./shared/choice-letter.js";
import { isHqsNow, isWorkedOn } from "./shared/at-work.js";
import { textPx, wordLines } from "./shared/lines.js";
import { draftBlocks, isDraft } from "./shared/markdown.js";
import { drawPiece } from "./shared/page.js";
import { chooses } from "./shared/pretty.js";
import { capital } from "./shared/decision.js";
import { linkTip } from "./shared/link-says.js";
import { linkLabels } from "./shared/request-links.js";
import { beforeAfter, resultIn } from "./shared/request-pictures.js";
import { shownStatus } from "./shared/waiting.js";
import { pressPull } from "./shared/open-pull.js";
import { isOut, outArrow, outAtEnd } from "./shared/outward.js";
import { sentences } from "./shared/gist.js";
import { ROW, TEXT, lookOf, seenOver, distance } from "./shared/look.js";
import { askIn, here, placeOf } from "./shared/projects.js";
import { tipOn } from "./shared/tip.js";
import {
  DID,
  NOT_NEEDED,
  NOT_NOW,
  TURNS,
  checkSays,
  isChecked,
  isPutAway,
  isStarted,
  mayOpen,
  missedSays,
  start,
  startOf,
} from "./shared/request-do.js";
import { pasted, stepList } from "./shared/request-parts.js";
import { draftOf, notesOut } from "./shared/request-notes.js";
import { askGroup } from "./shared/today.js";
import { APART, askedLine, cameLine, lineSays, saidAt, speaker } from "./shared/two-parts.js";
import { trade, keyStop } from "./shared/row-end.js";
import { shortDay } from "./shared/usage.js";
import { stateName } from "./shared/work-states.js";
import { withAnimal, withPastAnimal } from "./shared/who.js";
import { PAIR, PEEK, forget, isPair, pairOf, peek, pictureOf } from "./asked-pictures.js";
import { docLink } from "./docs.js";
import { goTo } from "./home-parts.js";
import { LEAD } from "./home-style.js";

// The one group that says nothing of how one stands, only that it's new to you, so it has the mark of that (`unreadDot`) and the board has no column for it.
export const NEWS = "new";
// What your requests stand under, on the list and on the board, in their order: `state` is the one whose mark and color a heading has
// (work-states.js), by the agents' own name where it's one of theirs. There are as few as say what you'd do about them, since eight that were
// mostly folded took reading (Tommy, 12/25: "there's so many sections that it almost becomes exhaustive"). What's new has its own by Tommy's pick that evening. What a merged one holds besides is
// said at its heading's end (`besides`), in the words that had a heading of their own.
/** @type {{ id: string, state: string, name: string, besides: ((n: number) => string) | null }[]} */
export const GROUPS = [
  { id: "needs-you", state: "blocked", name: stateName("blocked"), besides: null }, // By `needsName`.
  // Of those that are over, the ones that were while you were away. Once you've been away again they're under Finished, where the board has them all along.
  { id: NEWS, state: NEWS, name: "New since you looked", besides: null },
  { id: "working", state: "working", name: stateName("working"), besides: null },
  { id: "waiting", state: "waiting", name: stateName("waiting"), besides: null },
  // With those that can't be begun before a day still to come, the last in it.
  { id: "next", state: "next", name: "Not started", besides: (n) => `${n} ${n > 1 ? "start" : "starts"} later` },
  // What you asked for, what you were told, and what went live besides (asked-landed.js).
  { id: "finished", state: "done", name: stateName("done"), besides: null },
];
const UNDER = {
  waits: "next",
  later: "next",
  today: "finished",
  earlier: "finished",
  pausing: "working",
  unknown: "waiting",
  blocked: "needs-you",
  check: "waiting",
};
export const groupOf = (place) => UNDER[place] ?? place;

// What the ones that need you go under. The headline counts them with the cards under it, so by the cards they're what's left of its number, and
// with none there they are all of it.
export const needsName = (needs) =>
  !needs?.stale && here(needs?.items ?? [], ({ project }) => project).length ? "Also needs you" : "Needs you";

export const LINE = 20,
  BUTTONS_GAP = 8,
  WHOLE = Infinity, // As many lines as it takes.
  MEDIUM = 1.06; // How much wider a button's word is than the weight it's measured in.
// What you typed for one, once it's sent, and what's left of it where it can't be any more.
const TYPED_MOST = 4,
  WAITS = "wrote, and it hasn't gone yet",
  UNSENT = "wrote this and didn't send it";
const COPIED_MS = 2000,
  BUTTON_MOST = 220,
  READS = 560, // About 80 letters, the longest line that's easy to read.
  READS_LEAST = 260, // Narrower than this beside a picture, the words go over it.
  BESIDE = 24,
  SAID_MOST = 8, // Of your own words. A dictated ask is three to six.
  NARROW_LETTER = 4, // Narrower than a letter is on average in any text.
  LINES_MOST = 4; // What came of one shows whole up to here, which the longest so far (12/24) needs beside a picture in a narrow pane.

// A request normally has plain sentences. Keep its breaks only where it actually includes a draft.
const replies = new WeakMap();
function withDraft(ask, words) {
  if (!/`{3}|~{3}/.test(words)) return null;
  if (replies.get(ask)?.words !== words) {
    const blocks = draftBlocks(words);
    replies.set(ask, { words, blocks: blocks.some(isDraft) ? blocks : null });
  }
  return replies.get(ask).blocks;
}

// Since when a row stands where it does, or for one that isn't started when you asked, which is what its edge says.
export const sinceOf = ({ stands, asked, went }) => (stands === "next" ? asked : went);
// What came of it, each sentence from a line of its own, in the lines it takes, and whether that's all of it. Every line is as far from the
// next, or one that starts a sentence reads as further away than one that wraps.
function cameOf(more, room, whole, most = LINES_MOST) {
  const all = sentences(more).map((one) => wordLines(one, LEAD, room, WHOLE));
  if (whole || all.flat().length <= most) return { paragraphs: all, all: true };
  const shown = [];
  for (const lines of all) {
    if (shown.flat().length + lines.length > most) break;
    shown.push(lines);
  }
  return { paragraphs: shown.length ? shown : [wordLines(sentences(more)[0], LEAD, room, most)], all: false };
}

const wordsIn = (words, room) => [wordLines(words, LEAD, room, WHOLE)];

// What you said with your own breaks kept, and whether that's all of it: the first lines as they're cut, or each paragraph whole, which Herdr
// wraps by itself. Finding where each line of a long one ends takes most of what a draw may, so only what can show is measured.
function saidOf(said, room, whole) {
  const all = said
    .split("\n")
    .map((one) => one.trim())
    .filter(Boolean);
  if (whole) return { lines: all, all: true };
  const most = Math.ceil(((SAID_MOST + 1) * room) / NARROW_LETTER),
    lines = [];
  let isCut = false;
  for (const one of all) {
    if (lines.length > SAID_MOST) break;
    lines.push(...wordLines(one.slice(0, most), LEAD, room, SAID_MOST + 1 - lines.length));
    if (one.length > most) isCut = true;
  }
  if (!isCut && lines.length <= SAID_MOST) return { lines, all: true };
  const shown = lines.slice(0, SAID_MOST),
    last = shown.pop().replace(/[\s,.;:…]+$/, "");
  return { lines: [...shown, ...wordLines(`${last}…`, LEAD, room, 1)], all: false };
}

// What a link is called, by the page's own rule for docs. Only the docs whose paths are as long are compared, since each unfolded row asks again in every draw.
export const knownIn = (docs) => (link) => {
  if (/^https?:/i.test(link)) return { name: linkName(link) };
  const file = fileOf(link),
    near = docs?.filter(({ path }) => path.length === file.length) ?? [],
    path = docLink(
      file,
      file,
      near.map((doc) => doc.path),
    ),
    doc = path && near.find((one) => one.path === path);
  return { name: doc?.title ?? linkName(file) };
};

// The sidebar keeps a session between turns in atWork, even while it's waiting. Keep both facts still under the pointer.
export function atWorkIn({ needs, work = null, crew = null, inCloud = [], rest, scope = "" }) {
  const stopped = [];
  const now = Date.now(),
    fresh = needs && !needs.stale && (needs.at == null || now - needs.at < STALE_MS),
    agents = work?.agents ?? crew?.all ?? [],
    cloud = work?.cloud ?? inCloud,
    sessions = requestOwners(agents, cloud, fresh ? needs.alone : []);
  for (const { agent, its, row, address } of sessions.choices) {
    const key = row ? `cloud:${row.id}` : address,
      terminal = its && shownStatus(its),
      state = row?.stands ?? agent?.state;
    if ([state, terminal].some((one) => one === "blocked" || one === "error")) stopped.push([key, "blocked"]);
    else if (state === "waiting" || terminal === "waiting") stopped.push([key, "waiting"]);
    // A cloud row with no current status or sign of life can't borrow another project's active name.
    else if (row && !state && !workingInCloud(row, now)) stopped.push([key, "waits"]);
  }
  // The loading timeout can hide the sidebar's cards before it has sent its first list of active names.
  const staleReport = Boolean(needs && !needs.neverReported && !fresh),
    facts = [fresh ? needs.atWork : null, stopped, fresh ? needs.checks : null, staleReport],
    [working, waiting, checks, stale] = rest
      ? JSON.parse(rest.keep("asked-at-work", JSON.stringify(facts), scope))
      : facts;
  return { atWork: working && new Set(working), stuck: new Map(waiting), checks, sessions, stale };
}
// Where one stands. One you put away waits for tomorrow, beside what waits for another date. And once it's known who is at work (`atWork`), one whose
// session isn't has a place of its own, as a pick has a line. The group it goes under is `groupOf` of this.
export function placeIn(ask, work, now) {
  if (!ask.settled && isPutAway(ask)) return "later";
  const its = askGroup(ask, now),
    id = its === "answers" ? "today" : its;
  if (id !== "working") return id;
  const { atWork, stuck, checks, sessions } = work,
    checking = isChecked(ask),
    check = checking && checks?.[ask.number];
  if (checking && !check?.has) return "check";
  // If its own session went away the sidebar may have sent the check to HQ.
  const owner = check?.who === "HQ" ? { by: "hq", at: ask.at } : ask,
    active = atWork && isWorkedOn(atWork, owner, now),
    // Only attribute an unnamed request to HQ within the same window as isWorkedOn. One that names it waits its turn after that too: what HQ does
    // this minute, like asking you something, says nothing of it.
    isOld = owner.by?.toLowerCase() === "hq" && !isHqsNow(owner.at, now),
    session = isOld ? undefined : !owner.by && active ? sessions?.hq : sessions?.of(owner),
    state = stuck?.get(session?.row ? `cloud:${session.row.id}` : session?.address);
  // Until the sidebar reports, keep the log's group. An empty list is an answer.
  if (state === "blocked") return "blocked";
  if (!atWork && !work.stale) return "working";
  if (state === "waiting") return active ? "pausing" : "waiting";
  if (state === "waits") return checking ? "check" : "waits";
  if (active && session !== null) return "working";
  if (checking) return "check";
  return atWork ? "waits" : "unknown";
}

// The day one can be begun, "From Jan 4", or null for any other.
export function fromDay(ask, now) {
  const day = waitsFor(ask, now);
  return day && `From ${daysAgo(day, now) === -1 ? "tomorrow" : shortDay(day)}`;
}

export const waitingFor = (place) => {
  if (place === "unknown") return "Status unavailable";
  if (place === "check") return "Waiting for a check";
  if (place === "blocked") return "Waiting for your answer";
  if (place === "waiting" || place === "pausing") return "Waiting for a job to finish";
  if (place === "waits") return "Waiting its turn";
  return null;
};

const STUCK = { waits: "turn", pausing: "waiting", waiting: "waiting", blocked: "blocked" };
// What came of one as the line over it says it (shared/two-parts.js), and `quiet`, what stands there while there's nothing to read yet. `facts`
// are from `standsNow`.
export function replyOf(ask, view, { its, project, check, waits, place, has }, now = Date.now()) {
  const { stands, by, went, at } = ask,
    whom = by ? called(by, its?.address) : null,
    app = by
      ? (withAnimal(its?.program, its?.address) ?? withPastAnimal(view.log.apps?.names.get(by.toLowerCase()), by))
      : null,
    day = stands === "next" && fromDay(ask, now),
    // What it waits for, or who has it. With neither its words say that nobody does.
    first = waits
      ? `it comes ${waits}`
      : day
        ? `it can start ${day.replace(/^From (?!tomorrow)/, "on ").replace(/^From /, "")}`
        : stands === "next" && whom
          ? `${whom} has it`
          : "";
  return {
    line:
      !check && (place === "unknown" || (!whom && waitingFor(place)))
        ? { state: place === "blocked" ? "blocked" : "waiting", name: waitingFor(place), rest: "" }
        : cameLine(
            {
              stands,
              whom,
              app,
              within: placeOf(project),
              went,
              at,
              stuck: STUCK[place] ?? null,
              check: check && has,
              isOwn: Boolean(ask.before),
              first,
            },
            now,
          ),
    quiet:
      stands === "next"
        ? first
          ? "Nothing has come back yet."
          : "Nobody is on it yet."
        : stands === "working"
          ? "Nothing has come back yet."
          : "Nothing was written down about it.",
  };
}
const origin = (ask) =>
  ask.offer ? { isYou: true, name: "Started from Ideas", rest: saidAt(ask.asked) } : askedLine(ask.asked);
// Both of its times, for resting on the one its row has: when you asked, and when it came to stand there.
export const timesOf = (ask, view, facts) => ({
  title: lineSays(origin(ask)),
  under: ask.stands === "next" ? null : lineSays(replyOf(ask, view, facts).line),
});
// Whether your words only say the title again, which is right over them.
const flat = (words) =>
  words
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
export const isTitle = ({ said, title }) => !said || ` ${flat(title)} `.includes(` ${flat(said)} `);

// How one stands, before anything is measured: `check` once you did your part, `its` the session on it, `whom` what that's called, `has`
// what's said of it at its edge, and `who` the session named in that.
export function standsNow(ask, view, sessions, place, checks) {
  const isAway = !ask.settled && isPutAway(ask),
    check = !ask.settled && isChecked(ask) ? (checks?.[ask.number] ?? {}) : null, // You did your part.
    { its, agent, row } = (check?.who === "HQ" ? { its: sessions.hq } : sessions.of(ask)) ?? {},
    whom = ask.stands === "working" && ask.by && !check ? called(ask.by, its?.address) : null, // The only ones that say who.
    waits =
      ask.stands === "next" &&
      ask.questions?.length > 0 &&
      `after question${ask.questions.length > 1 ? "s" : ""} ${ask.questions.join(" and ")}`,
    project = askIn(ask),
    app =
      whom &&
      (withAnimal(its?.program, its?.address) ??
        withPastAnimal(view.log.apps?.names.get(ask.by.toLowerCase()), ask.by));
  return {
    place,
    isYours: ask.stands === "needs-you" && !isAway,
    isAway,
    check,
    isNew: view.looked.isNew(ask),
    isNews: view.looked.isNews(ask),
    its,
    agent,
    row,
    project,
    whom,
    waits,
    who: whom && !waitingFor(place) ? [{ name: whom, app }] : [],
    has:
      check && (place === "working" || check.has === false)
        ? checkSays(check)
        : (waitingFor(place) ?? (whom ? [whom, placeOf(project)].filter(Boolean).join(" ") : waits && capital(waits))),
  };
}

// Whether its own note box is in sight, for the page to look after (`notes`, request-words.js).
export const isWritten = (ask, list) =>
  ask.stands === "needs-you" && !ask.settled && list.open.has(ask.number) && !isPutAway(ask);
// Whether there's a button for what you do about one, which is known before it's drawn.
export const hasStep = (ask, sessions) => Boolean(ask.copy || ask.links.length || sessions.of(ask)?.its || sessions.hq);

// What `ask` does and shows past its title. `t` is of the view it's drawn in and `whole` the list's or the board's, where one that's settled
// goes on from. `words` is how wide its words can be, `facts` are from `standsNow`, and
// `folds(ask)` gives what starts it on its way out. With `paged` a press that changes the list runs on the page. `out` is how far left of
// its words the list has its marks, where the icons of who speaks stand too.
export function oneOf(
  ask,
  {
    t,
    whole,
    view,
    words,
    facts,
    sessions,
    known,
    folds,
    paged = t !== whole,
    card = false,
    out = 0,
    open = view.list.open.has(ask.number),
  },
) {
  const { looked, list } = view,
    { isYours, isAway, check, its, whom } = facts,
    id = `asked-${ask.number}`,
    gone = ask.settled,
    draft = isYours && !gone ? view.notes.wordsOf(ask).replace(/\s+/g, " ") : "",
    links = ask.links.slice(0, ASK_LINKS_MOST);
  const press = (cx, e) => {
    // Moving a row or a card can put a different request under the second click.
    if (isTwice(e)) return;
    if (!open) {
      looked.open(ask);
      links.forEach(forget);
    }
    turn(!open, cx);
  };
  // What it says and what you can do with it are over and under its main button, so they fold together.
  const turn = (on, cx) => {
    list.turn(ask.number, on);
    if (on) view.notes.opens(ask);
    for (const part of [`${id}-who`, id, `${id}-low`]) t.motion.fold(part, on, cx);
    if (t.motion.sizes.has(`${id}-title`)) t.motion.eases(`${id}-title`, cx, { opens: on, folds: true });
    if (card) view.notes.redraw(cx); // A press on a card draws its column again, and the page has to hear that a note box came or went.
  };
  // Apply the press while this is still the row on screen. Only the redraw can wait for the page.
  const onRequest = (press) => (cx) => {
    if (!view.currentRequests()) return;
    press(cx);
    if (view.onPage) view.onPage(() => {});
    else cx.notify();
  };
  // With `box`, what its note box shows goes along: for a button beside that, and not for one in the menu of a right-click.
  const settling = (as, box) =>
    onRequest((cx) => {
      // The timer belongs to the page, since the section can go.
      list.settled.settle(ask, as, view.cx, folds(ask), box);
      // It's drawn in the list from here on, which hasn't seen how tall it is.
      if (open && isYours) {
        whole.motion.sizes.set(`${id}-low`, t.motion.sizes.get(`${id}-low`));
        whole.motion.fold(`${id}-low`, false, cx);
      }
    });
  const undo = onRequest((cx) => {
    if (list.settled.undo(ask, cx) && open && isYours) t.motion.fold(`${id}-low`, true, cx);
  });
  const overUndo = (over) => {
    if (!over || view.currentRequests()) list.settled.rests(ask, over, view.undoOwner);
  };
  // On the page, since the row's own view and its timers go once it's settled or the group folds.
  const onList = (press) => (paged ? () => view.onPage(press) : press);
  const settle = (as) => ({ action: settling(as, view.notes), inMenu: settling(as, null) });
  if (open && isYours) list.sends.set(ask.number, settling("did", view.notes));
  const drop = { id: `${id}-drop`, label: NOT_NEEDED, ...settle("dropped") },
    done = { id: `${id}-done`, label: "Mark as done", ...settle("done") },
    did = { id: `${id}-did`, label: DID, ...settle("did") };
  const settles = isAway
    ? [{ id: `${id}-back`, label: "Bring back", action: onRequest(() => list.settled.bringBack(ask)) }, drop]
    : isYours
      ? [did, { id: `${id}-later`, label: NOT_NOW, ...settle("later"), tip: "Back tomorrow" }, drop]
      : check && check.who === null
        ? [done] // With nobody there to check it, you can say yourself that it's right.
        : ask.stands === "next"
          ? [drop, done]
          : [];
  const inMenu = [];
  let next;
  if (facts.canMove && !gone) {
    const key = `${id}-next`,
      label = ask.startsNext ? "Undo Do next" : "Do next";
    const change = onRequest((cx) => {
      const was = list.settled.it.get(ask.number),
        as = ask.startsNext ? "reset" : "first";
      if (was && !was.saved && was.press.as === (ask.startsNext ? "first" : "reset"))
        list.settled.undo({ ...ask, pressId: was.press.id }, cx);
      else list.settled.settle(ask, as, view.cx, () => {});
    });
    const move = (cx, e) => {
      if (!isTwice(e)) change(cx);
    };
    inMenu.push({ id: key, label, action: change });
    const button = { id: key, icon: "mods/tc-docs/arrow-up-to-line.svg", tip: label, does: move, line: LINE };
    next = (time) =>
      ask.startsNext
        ? textButton(key, "Starts next", t, move, null, true)
            .px(distance.near)
            .mx(-distance.near)
            .h(LINE)
            .relative()
            .map(tipOn(t, key, label))
            .child(keyStop(t, { ...button, bare: true }))
        : trade(t, id, time, button);
  }
  inMenu.push(...settles.map(({ action, inMenu = action, ...one }) => ({ ...one, action: inMenu })));
  // `what` is its own words, or a link that isn't opened.
  const copiesOf = (what) =>
    onList((cx) => {
      cx.write_to_clipboard(what);
      list.copied = `${ask.number} ${what}`;
      cx.notify();
      cx.timer.after(COPIED_MS, (cx) => {
        if (list.copied === `${ask.number} ${what}`) list.copied = null;
        cx.notify();
      });
    });
  const isCopied = (what) => list.copied === `${ask.number} ${what}`,
    copies = copiesOf(ask.copy);
  // What you do about one that needs you, the likeliest first, as in the Inbox (tc-side/request-rows.js): one press starts it, and then it's
  // the one that says you did it.
  const first = isYours && !gone ? startOf(ask) : null,
    begins = card ? first?.short : first?.label, // A card has no room for the address too.
    isOn = Boolean(first) && isStarted(ask);
  const begin = onList((cx) => {
    start(ask);
    looked.open(ask);
    if (!open) turn(true, cx);
    if (ask.copy) copies(cx);
    if (first.page) view.follow(first.page, cx);
    cx.notify();
    cx.timer.after(TURNS, (cx) => cx.notify());
  });
  const wasCopied = isCopied(ask.copy);
  const steps = () => {
    const labels = linkLabels(
        links,
        links.map((link) => known(link).name),
        { isStep: true },
      ),
      own = its && !isHq(its) ? its : null,
      // With nothing else to press, only HQ knows what it's about.
      session = own ?? (links.length || ask.copy ? null : sessions.hq);
    return [
      ...(isOn ? [did] : []),
      ...(first && !isOn
        ? [
            {
              id: `${id}-start`,
              label: wasCopied ? "Copied" : begins,
              usual: begins,
              tip: first.tip ?? (card ? first.label : null),
              out: Boolean(first.page),
              action: begin,
            },
          ]
        : []),
      ...(ask.copy && isOn
        ? [{ id: `${id}-copy`, label: wasCopied ? "Copied" : "Copy again", usual: "Copy again", action: copies }]
        : []),
      ...links.flatMap((link, i) =>
        link === first?.page && !isOn
          ? []
          : [
              {
                id: `${id}-link-${i}`,
                label: !mayOpen(link)
                  ? isCopied(link)
                    ? "Copied"
                    : "Copy its address"
                  : link === first?.page
                    ? `Open ${linkName(link)}`
                    : labels[i],
                tip: linkTip(t, link),
                out: isOut(link) && mayOpen(link),
                action: (cx) => (mayOpen(link) ? view.follow(link, cx) : copiesOf(link)(cx)),
              },
            ],
      ),
      ...(session
        ? [
            {
              id: `${id}-session`,
              label: own ? "Go to session" : "Go to HQ",
              tip: own ? `Go to ${whom ?? called(ask.by, own.address)}` : null,
              action: () => goTo(session.address),
            },
          ]
        : []),
    ];
  };
  const asButton = ({ id, label, usual = null, tip = null, out = false, action }, quiet) =>
    textButton(id, div().min_w(0).truncate().text_ellipsis_middle().child(label), t, action, null, quiet)
      .max_w(Math.min(words, BUTTON_MOST + (usual ? 40 : 0)))
      // As wide while it says "Copied", so what's beside it stays put.
      .when(Boolean(usual), (e) => e.min_w(Math.min(words, textPx(usual, TEXT) + (out ? 40 : 24))).justify_center())
      .children(out ? [outArrow(t)] : [])
      .map(tipOn(t, id, tip === label ? null : tip));
  const all = isYours && !gone ? steps() : [],
    // Where there's more to press, the session is in the quiet line under it, or it would wrap there by itself.
    session = all.slice(1).find((one) => one.id === `${id}-session`),
    does = all.filter((one) => one !== session);
  // Your words, to read over while you can still take them back.
  const typedLines = gone && ask.typed ? ask.typed.split("\n") : [],
    typed = typedLines.slice(0, TYPED_MOST).map((line, i) =>
      div()
        .id(`${id}-typed-${i}`)
        .max_w(READS)
        .line_height(`${LINE}px`)
        .text_size(LEAD)
        .text_color(t.muted)
        .child(`${line || "\u00a0"}${i === TYPED_MOST - 1 && typedLines.length > TYPED_MOST ? " …" : ""}`),
    );
  // In the place of the buttons, so it's in sight where you pressed one, however short the pane is: what's over it stays as it is till it goes.
  // A card has no room for Undo beside what it says. There it's at the right end under it all, so a second click of the same press isn't on it.
  const behind = () => {
    const says = div().min_w(0).text_color(t.muted).child(ask.says),
      undoes = ask.leaves ? [] : [textButton(`${id}-undo`, "Undo", t, undo).on_hover(overUndo)],
      line = h_flex().id(`${id}-taken`).w_full().items_center();
    return v_flex()
      .pt(BUTTONS_GAP)
      .pb(distance.near)
      .children(
        card
          ? [
              line.py((ROW - LINE) / 2).child(says.line_height(`${LINE}px`)),
              ...typed,
              h_flex().h(ROW).mt(distance.near).justify_end().children(undoes),
            ]
          : [line.h(ROW).gap(BUTTONS_GAP).child(says.truncate()).children(undoes), ...typed],
      );
  };
  // The likeliest is there with the row shut too.
  const main = () =>
    h_flex()
      .w_full()
      .flex_wrap()
      .gap(BUTTONS_GAP)
      .pt(BUTTONS_GAP)
      .pb(distance.near)
      .children((open ? does : does.slice(0, 1)).map((one, i) => asButton(one, i > 0)))
      .children(
        // It goes only from its box, which a press on the row opens.
        draft && !open
          ? [
              h_flex()
                .id(`${id}-draft`)
                .relative()
                .top(1) // The button beside it has its words this much lower.
                .h(ROW)
                .flex_1()
                .min_w(0)
                .items_center()
                .child(div().min_w(0).truncate().text_color(t.muted).child(`Unsent note: ${draft}`)),
            ]
          : [],
      );
  // On a card they take more than one line, so there each line's words start where the card's do, and not only the first's.
  const REACH = 8,
    each = (button) => (card ? button.px(REACH) : button),
    hangs = (el) => (card ? el.ml(-REACH) : el);
  const rest = () =>
    hangs(h_flex())
      .flex_wrap()
      .gap(card ? 0 : BUTTONS_GAP)
      .pb(distance.near)
      .children(
        [...settles, session]
          .filter((one) => one && !(isOn && one === did))
          .map((one, i) => (i || card ? each(asButton(one, true)) : hung(asButton(one, true)))),
      );
  // As tall as a question's, and as wide as what's over it.
  const noteBox = () =>
    view.notes
      .box(t, id, ask, onList, {
        padX: 8,
        padY: (ROW - 2 - LINE) / 2,
        gap: 10,
        line: LINE,
        mark: LETTER.box,
      })
      .max_w(READS)
      .mt(distance.near)
      .mb(distance.near);
  const written = () => {
    const { note } = ask,
      said = [
        ...notesOut()
          .filter(({ number }) => number === ask.number)
          .map(({ words }) => [WAITS, words]),
        ...(note ? [[`wrote ${saidAt(note.at)}`, note.words]] : []),
        ...(!isYours && draftOf(ask.number) ? [[UNSENT, draftOf(ask.number)]] : []),
      ];
    return said.map(([rest, typed], i) =>
      v_flex()
        .id(`${id}-wrote-${i}`)
        .pt(APART)
        .max_w(READS)
        .line_height(`${LINE}px`)
        .child(speaker(t, `${id}-wrote-${i}`, { isYou: true, name: "You", rest }, { room: words, out }))
        .children(
          typed.split("\n").map((line) =>
            div()
              .text_size(LEAD)
              .text_color(t.muted)
              .child(line || "\u00a0"),
          ),
        ),
    );
  };
  const buttons = (shown) => {
    if (isYours) return []; // They're under it, in sight with the row shut too.
    const found = links.map(known),
      labels = linkLabels(
        links,
        found.map(({ name }) => name),
      );
    const own = its && !isHq(its) ? its : null; // HQ keeps this list, and has nothing more to say about it.
    const to = links.flatMap((link, i) => {
      if (shown.includes(link)) return []; // It's in sight.
      const name = `${id}-link-${i}`,
        says = linkTip(t, link),
        opens = !ask.did || mayOpen(link), // The same as while it needed you.
        out = isOut(link) && opens;
      const button = textButton(
        name,
        div()
          .min_w(0)
          .truncate()
          .text_ellipsis_middle()
          .child(opens ? labels[i] : "Copy its address"),
        t,
        (cx) => (opens ? view.follow(link, cx) : cx.write_to_clipboard(link)),
        null,
        true,
      )
        .max_w(Math.min(words, BUTTON_MOST))
        .children(out ? [outArrow(t)] : [])
        .map(tipOn(t, name, says));
      return [{ button, out }];
    });
    const here = to.filter(({ out }) => !out),
      away = to.filter(({ out }) => out),
      leaves = away.map(({ button }) => button);
    const stays = [
      ...(ask.copy
        ? [
            // As wide as "Copied", so what's beside it stays put.
            textButton(`${id}-copy`, isCopied(ask.copy) ? "Copied" : "Copy", t, copies)
              .min_w(textPx("Copied", TEXT) * MEDIUM + 22)
              .justify_center(),
          ]
        : []),
      ...here.map(({ button }) => button),
      ...(own
        ? [
            textButton(`${id}-session`, "Go to session", t, () => goTo(own.address), null, true).map(
              tipOn(t, `${id}-session`, `Go to ${whom ?? called(ask.by, own.address)}`),
            ),
          ]
        : []),
    ];
    // First on the row with no fill, its words start where the row's do.
    const near = [...stays, ...settles.filter((one) => isAway || one !== settles[1]).map((one) => asButton(one, true))],
      lead = near.length ? near : leaves;
    if (card) {
      lead.forEach(each);
      if (ask.copy) lead[0].ml(REACH); // It has a fill, whose edge stands where the words start.
    } else if (lead.length && !ask.copy) lead[0] = hung(lead[0]);
    return outAtEnd(near, leaves, BUTTONS_GAP, BUTTONS_GAP);
  };
  // What came of it is what you opened the row for, so that's the bright part and your own words step back. What you have to do is quiet while
  // the row is shut, where its title leads.
  const linesOf = ({ paragraphs }, color) =>
      paragraphs.flat().map((line) =>
        div()
          .h(LINE)
          .line_height(`${LINE}px`)
          .whitespace_nowrap()
          .text_size(LEAD)
          .text_color(gone ? t.dim : color)
          .child(line),
      ),
    cameLines = (it, isOpen) => linesOf(it, isOpen ? t.foreground : t.muted);
  const more = missedSays(ask),
    SAID = `${ask.number} said`; // Each part goes on by itself.
  const showAll = (name, key) =>
    h_flex().child(hung(textButton(`${id}-${name}`, "Show all", t, () => list.all(key), null, true)));
  // The lines of it past the first `from`, which a row that needs you shows closed too.
  const came = (room, from = 0) => {
    const blocks = withDraft(ask, more);
    if (blocks)
      return blocks.map((_, i) => {
        const key = `${id}-more-${i}`;
        return drawPiece(
          t,
          key,
          blocks,
          i,
          { column: room, height: room },
          {
            owner: list,
            key: id,
            onLink: (url, cx) => pressPull(url) || view.follow(url, cx),
            picks: chooses(key, true),
            ground: card
              ? lookOf(t).lane.card
              : seenOver(t.background, list.marked(ask.number, t) ? lookOf(t).fresh : t.hover),
            picture: (b) => {
              const image = pictureOf(b.src, t.motion.cx);
              return image === undefined ? { loading: true } : (image ?? {});
            },
          },
        );
      });
    const it = cameOf(more, room, list.whole.has(ask.number));
    return [...cameLines(it, true).slice(from), ...(it.all ? [] : [showAll("all", ask.number)])];
  };
  // Your half, which is only its line where the title over it has your words already.
  const wide = Math.min(READS, words),
    yours = () => {
      const shown = ask.offer && ask.said === `${ask.title} · ${more}`;
      const it = shown || isTitle(ask) ? null : saidOf(ask.said, wide, list.whole.has(SAID));
      return v_flex()
        .id(`${id}-said`)
        .child(speaker(t, `${id}-you`, origin(ask), { room: words, out }))
        .children(it ? [linesIn(it)] : [])
        .children(it && !it.all ? [showAll("said-all", SAID)] : []);
    };
  const linesIn = ({ lines }) =>
    v_flex()
      .w(wide)
      .text_size(LEAD)
      .line_height(`${LINE}px`)
      .text_color(t.muted)
      .children(lines.map((line) => div().child(line)));
  const reply = open || t.motion.folds.has(id) ? replyOf(ask, view, facts) : null,
    whose = (room = words) => speaker(t, `${id}-came`, reply.line, { room, out });
  // What you have to do never waits for a press.
  const todo = isYours && more ? cameOf(more, wide, false, 2) : { paragraphs: [] },
    todos = todo.paragraphs.flat();
  // On one that needs you what's asked of you is first, and your own words are under its buttons, or opening it would push down the one you're
  // about to press.
  const over = () => (isYours ? [v_flex().pt(distance.near).child(whose())] : []);
  const inside = () => {
    if (isYours)
      return [
        ...(todos.length ? came(wide, todos.length) : []),
        ...(ask.steps ? [stepList(t, id, ask.steps, { tall: LINE, size: LEAD }).max_w(READS)] : []),
        ...(ask.copy ? [pasted(t, id, ask.copy, { tall: LINE }).max_w(READS)] : []),
      ];
    // The draw this is in, which on a row drawn again by itself isn't the list's.
    const { cx } = t.motion,
      picture = resultIn(links),
      both = beforeAfter(links),
      sides = both?.map((link) => pictureOf(link, cx)),
      isBoth = Boolean(sides) && isPair(sides),
      found = picture && !isBoth && pictureOf(picture, cx),
      shown = isBoth ? both : found === null || !picture ? [] : [picture], // One that can't be drawn keeps its button.
      seenPx = isBoth ? PAIR.wide : PEEK,
      beside = shown.length > 0 && words - seenPx - BESIDE >= READS_LEAST,
      room = beside ? words - seenPx - BESIDE : words,
      all = gone ? [] : buttons(shown),
      see = isBoth
        ? pairOf(t, `${id}-pair`, both, sides, words)
        : shown.length > 0 && peek(t, `${id}-picture`, picture, found);
    return [
      v_flex().pt(distance.ends).child(yours()),
      h_flex()
        .items_start()
        .gap(BESIDE)
        .pt(APART)
        .pb(distance.near)
        .child(
          v_flex()
            .flex_1()
            .min_w(0)
            .child(whose(room))
            .children(more ? came(Math.min(READS, room)) : linesOf({ paragraphs: wordsIn(reply.quiet, room) }, t.muted))
            .children(written())
            .when(Boolean(see) && !beside, (e) => e.child(h_flex().pt(distance.blocks).child(see)))
            .when(all.length > 0, (e) =>
              e.child(
                hangs(h_flex())
                  .w_full()
                  .flex_wrap()
                  .gap(card ? 0 : BUTTONS_GAP)
                  .pt(ask.copy ? 12 : 4) // Words with no fill have a button's height around them already.
                  .children(all),
              ),
            ),
        )
        .when(beside, (e) => e.child(see)),
    ];
  };
  return {
    id,
    gone,
    open,
    links,
    press,
    inMenu,
    next,
    does,
    main,
    // While it can still be taken back, in the place of `main`: what you did, and your words with it.
    behind,
    over,
    under: () => [
      rest(),
      noteBox(),
      v_flex()
        .pt(APART - 8) // Its buttons have room of their own under them.
        .pb(distance.next)
        .child(yours()),
    ],
    todos,
    inside,
    // The lines of what you have to do, which show with it shut too, and all of them once it's open.
    todoLines: () =>
      open && withDraft(ask, more)
        ? []
        : cameLines(open && todos.length ? cameOf(more, wide, true) : todo, open).slice(0, todos.length),
  };
}
