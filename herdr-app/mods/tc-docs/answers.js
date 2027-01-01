// Answering a doc's questions on the doc: its choices as cards to pick from, a note under each
// question, and a bar that sends every answer as one message to the session that asked.
// questions.js finds the questions and store.js keeps what was picked.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex, Textarea, TextareaState } from "gpui-base";
import { home, run, shared } from "herdr";
import { isFinished, needsYou, taskName, whenIn } from "./docs.js";
import { questionsIn, missedSome, pictureOf, picturesOf, isAnswered, leavesOut, answerText } from "./questions.js";
import { commentsText } from "./comment-store.js";
import { caretInSight, setWords } from "./shared/caret-in-sight.js";
import { readForAll, readInDoc } from "./shared/read-words.js";
import {
  COMMENTED,
  allComments,
  commentsOn,
  commentsWent,
  howToReply,
  fromWay,
  isStillYours,
  saysOf as commentWords,
  listOn,
  unsentOn,
  stillSays,
  wayOf,
  leaveLongest,
  longFailure,
} from "./shared/doc-comments.js";
import { lookClose } from "./pins.js";
import { copyImage, state, setDone, askAgain, asksNext, isMarked, followSends, stillAsRead } from "./store.js";
import { plain, resolvePath } from "./shared/markdown.js";
import { sessionFinder } from "./shared/doc-session.js";
import { isAgent, sessionName } from "./shared/sessions.js";
import { read, setShared, terminals } from "./shared/one-read.js";
import { tellOrWrite, withoutTime } from "./shared/tell.js";
import {
  ANSWERS,
  BOARD_ANSWERS,
  MOVED,
  answersTo,
  NOT_SENDING,
  endsCut,
  isCut,
  isAnothers,
  lostTo,
  mayHaveSince,
  askedAt,
  correctsAt,
  goingAnywhere,
  goingSince,
  isChanged,
  keepAnswers,
  keepWait,
  renamesWait,
  marks,
  keyNow,
  landed,
  say,
  sendUnderWay,
  sendsStill,
  merged,
  sentAs,
  takeEarly,
  typedOver,
  unchanged,
  waitingAt,
  waitsOf,
  withLost,
  SEND_LIMIT,
} from "./shared/doc-answers.js";
import { OWN_ANSWER, inDoc, ownAnswers, sameOnceTold, sameQuestion, useWays } from "./shared/answer-text.js";
import { aboutOf } from "./about.js";
import { DOC_QUESTIONS, PLANS } from "./shared/docs-page.js";
import { logDecision } from "./shared/decided.js";
import {
  askedAgain,
  cameBack,
  goneBack,
  hasLeft,
  hasStopped,
  isOnIt,
  isOut,
  isFromBefore,
  isReworded,
  pickedBefore,
  isUnsent,
  knownBy,
  lastSaidOf,
  went as sentNow,
  withBegun,
} from "./shared/sent-back.js";
import {
  bothPx,
  LATE_MS,
  bothButton,
  bothFailed,
  chatAt,
  deliver,
  hasArrived,
  heldTip,
  isHeld,
  isLate,
  onItsWay,
  lostSays,
  saysOfLost,
  waitsIn,
} from "./shared/deliver.js";
import { figures, figuresPx } from "./shared/figures.js";
import { inboxAsks } from "./onward.js";
import { isResting } from "./shared/at-rest.js";
import { ASIDE_TIP, SKIP_TIP, saysPlace } from "./shared/tour.js";
import { called, isHq } from "./shared/session-name.js";
import { clock, count, saysWhatGoes } from "./shared/format.js";
import { PICKS_WAIT } from "./shared/lessons.js";
import { textPx } from "./shared/lines.js";
import { markdown } from "./shared/page.js";
import { saysIn } from "./shared/link-says.js";
import { deadLines } from "./shared/dead-links.js";
import { linkTips } from "./shared/link-spots.js";
import { oldLabel, softly } from "./shared/soft-marks.js";
import {
  FLOAT_GAP,
  FLOAT_WORDS,
  STEPS_ROOM,
  floatCorner,
  floatRow,
  floatRule,
  floatSteps,
} from "./shared/float-bar.js";
import { withSign } from "./shared/notice.js";
import { slash } from "./shared/doc-paths.js";
import { joinBoxes, nameOfAsked, standAside } from "./shared/one-box.js";
import { isDue, typesOn } from "./shared/typing-rest.js";
import { GOES_MS, NEXT, NO_FILL, Motion, checkOver, lit } from "./shared/motion.js";
import { curly, neat } from "./shared/quotes.js";
import { LETTER, letterAt, letterBox, optionRow } from "./shared/choice-letter.js";
import { NOTE, OWN, PICK_FIRST, RECOMMENDED, WRITE_FIRST, choiceLines } from "./shared/choice-row.js";
import { fieldSend, joins, lastKept, pencil } from "./shared/own-words.js";
import { asName, isSentBack, listOf, shownLetter } from "./shared/decision.js";
import { Shine } from "./shared/finish.js";
import {
  distance,
  ICON,
  ROW,
  TEXT,
  WORDS_TALL,
  lookOf,
  nested,
  seenOver,
  typeSize,
  textStyle,
  BODY_TALL,
  LINE_TALL,
  stepsBack,
} from "./shared/look.js";
import { uiFont } from "./shared/interface-font.js";
import { BUSY, sendWords, solidButton, textButton } from "./shared/buttons.js";
import { saysEarly, turnedDown } from "./shared/meant.js";
import { goingTo, iconPx, named as naming, namedLines, namedPx, programAt, tipNaming } from "./shared/session-line.js";
import { sendKeys } from "./shared/shortcut.js";
import { tipOn } from "./shared/tip.js";
import { keeps } from "./keeps.js";
import { goesAlong, heard } from "./shared/word-net.js";
import { adds, keepNote, noteKeyOf, noteOf, pathOf, pathsBefore } from "./note-store.js";
import { hushed } from "./shared/quiet.js";
import { pretty } from "./shared/pretty.js";

// A picked choice's fill, then a stronger one once it's sent: it's the answer now, so it reads from across the desk.
const pickedFill = (t, sent) => (sent ? lookOf(t).on : lookOf(t).over);
const CHECK = "mods/tc-docs/check.svg",
  CLOCK = "mods/tc-side/clock.svg",
  ONWARD = "mods/tc-docs/arrow-right.svg";
export const SEND_ON = "Send and next";
export const sendOnPx = () => Math.ceil(textPx(SEND_ON, TEXT) * BOLDER) + 6 + ICON + 26;
export const onwardArrow = () => svg(ONWARD).size(ICON).flex_none();
export const SEND_OVER = 92,
  COPY_OVER = 132; // As wide as "Sending…" and "Copy comments" need, whatever it says.
const LETTER_GAP = 10; // Between a choice's letter and its words.
// In the bar: what's beside its words, the most "Send to" and a name take, how much wider that is in its weight, and how
// wide a line over the buttons can be when they are narrower. NEXT_LEAST is what Next keeps beside a long name.
const SEND_MOST = 220,
  BOLDER = 1.04,
  ASIDE = 360,
  NEXT_LEAST = 110;
const SLIP = 250; // A press this soon after another put a button under the pointer isn't one on that button.
const NOTE_ROWS = 8,
  NOTE_IDLE = 500; // How long typing rests before a note is kept, in ms.
const nameOf = (terminal) => sessionName(terminal, terminal.cwd ?? "") || terminal.address;

// The session asking, as its terminal says it: what a wait command names is remembered, so the
// bar can still say who it was once it has closed. One already closed is remembered too, or its
// answers would go to another session that calls the doc its plan.
export function askedBy(doc, address) {
  const terminal = terminals().find((t) => t.address === address),
    known = answersTo(doc).from;
  keepAnswers(doc, {
    from: { address, name: terminal ? nameOf(terminal) : known?.address === address ? known.name : null },
  });
}

// Who the answers go to: the session that asked, or, when none said so, the one the doc's header
// links to. `address` is null for one that has closed or was never known, and `guessed` is set for
// one found only by its name.
export function asker(doc, sessions = null, all = terminals()) {
  const { from } = answersTo(doc);
  if (!from) {
    const own = (sessions ?? sessionFinder()).of(doc, taskName(doc));
    return own?.address ? own : { address: null, name: null };
  }
  const found = all.find((t) => t.address === from.address && isAgent(t));
  return found ? { address: found.address, name: nameOf(found) } : { address: null, name: from.name };
}

// Who gets what you send from a doc: whoever its answers go to, which is the one its page names, or HQ when that one has closed
// or was never known, since HQ can pass them on. `instead` says it's HQ for that reason. With no HQ here they're copied.
export function sendsTo(doc, sessions = null, all = terminals()) {
  const to = asker(doc, sessions, all),
    hq = to.address ? null : all.find((t) => isAgent(t) && !t.address.includes("/") && t.labels?.["tc.agent"] === "hq");
  return hq ? { address: hq.address, name: nameOf(hq), instead: true } : to;
}

// Whether something you wrote for a doc hasn't gone yet, or is on its way: a comment or a note, with one still being typed,
// or a bare pick while the doc still asks. No tab with such a doc closes by itself.
// `goes` says what of it is on its way, for a tab you go on from yourself: that comes back without its tab.
export function holdsWords(doc, goes = null) {
  if (!goes && sendUnderWay(doc)) return true;
  const { drafts } = commentsOn(doc),
    asks = needsYou(doc, state());
  return (
    drafts.some(commentWords) || // A cleared edit or drawing with no words has nothing to send.
    listOn(doc).some((comment) => !comment.sent && !goes?.(wayOf(comment))) ||
    Object.entries(answersTo(doc).said).some(
      ([key, answer]) => isUnsent(answer) && !goes?.(key) && (asks || answer.note?.trim()),
    )
  );
}

// The Docs part in the sidebar marks a doc done after reading it again, in case this page is closed first or can't.
function tellRow(key, what = "answered") {
  try {
    run(`tc-docs.${what}=${key}`);
  } catch (e) {
    console.log(`tc-docs: no row to hear that answers went: ${e?.message ?? e}`);
  }
}

// Takes the answers HQ got before this doc was read, so they can't be sent again from here. A number can have another
// question by now, or one HQ words in its own way, which can't be told apart, so only one that asks the same takes it.
export function adopt(doc) {
  const { early } = answersTo(doc);
  if (!early) return;
  const questions = questionsIn(doc).filter((q) => sameQuestion(early[q.id]?.answer.asked?.title, plain(q.title))),
    taken = takeEarly(
      doc,
      questions.map((q) => q.id),
    );
  for (const [id, { answer, options }] of taken) {
    const q = questions.find((q) => q.id === id);
    say(doc, q, merged(answersTo(doc).said[q.key], inDoc(answer, options, choices(q))));
  }
  if (taken.length) tellRow(doc.key, "changed");
}

// A doc stops asking once nothing in it is left to answer.
export function settle(doc) {
  if (!doc) return;
  adopt(doc);
  const left = leftIn(doc);
  if (questionsIn(doc).length && !left.any) finish(doc, left);
}
function finish(doc, { named, went }) {
  // Its session can have taken the verdict out as it got the answers, which asks for nothing.
  goesQuiet(doc, {
    held: null,
    settled: { text: doc.verdict?.text, keys: questionsIn(doc).map((q) => q.key) },
    ...(named && { named: { ...named, went } }),
  });
}
function goesQuiet(doc, noted) {
  if (doc.verdict) setDone(doc, true, noted);
  keepAnswers(doc, { ...noted, owes: null });
}
// Finishes what a save that was cut off left (`asksNext` and `setDone` in store.js). A page can have an older copy of the doc, so what was noted goes by
// the verdict that was marked and not by the one here.
function paysUp(doc) {
  const { owes } = answersTo(doc);
  if (owes?.asks) askAgain(doc, owes.afresh);
  else if (owes) keepAnswers(doc, { ...(isMarked(doc, owes.noted.settled?.text) && owes.noted), owes: null });
}

// What a doc still asks, which is all that says whether it's done: `own` are its questions with no answer sent,
// `board` the numbers its verdict asks for that are on HQ's board with none, and `missed` whether it has choices
// that couldn't be read. A doc with questions of its own waits only for a number HQ's board has now, since
// another can be a year, or its own question's under another name. `named` is what's known of those on the board,
// as it's kept (settleNamed), or null for a verdict that names none, `went` the answers they have, and `waited`
// whether one was still missing a moment ago. One an earlier copy of the doc had, answered since this verdict,
// needs no other answer.
function leftIn(doc) {
  const kept = answersTo(doc),
    questions = questionsIn(doc),
    own = questions.filter((q) => !kept.said[q.key]?.sent),
    missed = missedSome(doc),
    numbers = doc.verdict?.kind === "needs" ? asksFor(doc) : null;
  if (!numbers) return { own, board: [], missed, named: null, went: "", any: own.length > 0 || missed };
  const text = doc.verdict.text,
    known = kept.named?.text === text ? kept.named : { text, at: doc.at, got: {}, went: null },
    here = new Set(questions.map((q) => String(q.id))),
    ids = numbers.filter((id) => !here.has(id));
  const stands = (one) => one.sent && !one.back && one.sent >= known.at && one.sent,
    find = (said, id) => Object.values(said ?? {}).filter((one) => one.asked?.id && String(one.asked.id) === id);
  const { said: there, links, open = [] } = (ids.length && read(BOARD_ANSWERS)) || {};
  const linked = (id) =>
    Object.values(links ?? {})
      .filter((link) => link.doc && link.id === id)
      .map((link) => answersTo({ key: link.doc }).said[link.key])
      .find(Boolean);
  const sentAt = (id) => {
    const one = find(there, id)[0] ?? linked(id);
    return one ? stands(one) : (known.got?.[id] ?? find(kept.said, id).map(stands).find(Boolean));
  };
  const got = Object.fromEntries(ids.map((id) => [id, sentAt(id)]).filter(([, sent]) => sent)),
    board = ids.filter((id) => !got[id] && (!questions.length || open.includes(id)));
  return {
    own,
    board,
    missed,
    named: { ...known, got, waits: board },
    waited: Boolean(known.waits?.length),
    went: ids
      .map((id) => got[id])
      .filter(Boolean)
      .join(),
    any: own.length > 0 || board.length > 0 || missed,
  };
}

// Whether all a doc still asks is on its way, so the sidebar can leave it out.
export function isAllOnWay(doc) {
  const { said } = answersTo(doc),
    asks = questionsIn(doc).filter(({ key }) => !said[key]?.sent || said[key].returned);
  if (!asks.length || !asks.every(({ key }) => goingSince(doc, key))) return false;
  const { board, missed } = leftIn(doc);
  return !board.length && !missed;
}
// Whether all a doc still asks waits on nobody (shared/at-rest.js), so it isn't one that needs you, though it can still be answered.
export function isAtRest(doc) {
  if (!questionsIn(doc).length) return false;
  const { own, board, missed } = leftIn(doc);
  return (
    !missed &&
    own.length + board.length > 0 &&
    own.every((q) => isResting(doc.path, q)) &&
    board.every((id) => isResting(doc.path, { id }))
  );
}
const boxOf = (doc, q) => `${keyNow(doc.key)}|${q.key}`; // What the box for a question of it goes by.
// A doc as it is where it was moved to.
export const whereNow = (doc) => {
  const key = keyNow(doc.key);
  return key === doc.key ? doc : { ...doc, key, path: pathOf(key) };
};

// What a page was sending, or had waiting its turn, when it closed or reloaded, and `takeUp` couldn't finish. Nothing can tell
// whether it arrived, so it comes back with `lost` saying so. Gives those words, or null when nothing of the doc's was cut short.
// The question of a kept answer: the one it was for, or that one written another way (`follow`).
const questionNow = (doc, key, { asked }) => {
  const all = questionsIn(doc);
  return (
    all.find((q) => q.key === key) ??
    all.find((q) => q.id && q.id === asked.id && sameQuestion(asked.title, plain(q.title)))
  );
};
const QUIET_MS = 3000; // Several looks of a page that still sends (`renew`).
const isOver = (at) => Date.now() - (at ?? 0) >= SEND_LIMIT;
// `left` is what was going, and `behind` the ids of the Sends that waited. Each is one of a page that's gone by its own time.
const cutShort = (kept) => ({
  left: isOver(kept.sending) && kept.goesTo && kept.sendId?.startsWith("page-") ? kept.goes : null,
  behind: waitsOf(kept)
    .filter(([, { at }]) => isOver(at))
    .map(([id]) => id),
});
function lose(key, doc) {
  const place = { key, asIs: true },
    kept = answersTo(place),
    { left, behind: waited } = cutShort(kept),
    behind = doc ? [] : waited, // Those go yet, but for a doc that's gone itself.
    all = Object.assign({}, left, ...behind.map((id) => kept.next[id].goes));
  if (!left && !behind.length) return null;
  const isOpen = (one) => (kept.said[one] ? !kept.said[one].sent : isStillYours({ key }, one)),
    isHere = (one) => Boolean(kept.said[one]) || listOn({ key }).some((c) => wayOf(c) === one),
    to = kept.goesTo ?? (doc && sendsTo(doc)),
    who = called(to?.name, to?.address);
  const back = Object.fromEntries(
      Object.keys(all)
        .filter(isOpen)
        .map((one) => [one, { to: who, maybe: Boolean(left?.[one]) }]),
    ),
    was = Object.fromEntries(Object.entries(kept.lost ?? {}).filter(([one]) => isOpen(one)));
  for (const id of behind) keepWait(place, id, null);
  keepAnswers(place, { ...(left && NOT_SENDING), lost: withLost(was, back) });
  return saysOfLost(
    Object.keys(back)
      .filter(isHere)
      .map((one) => back[one]),
  );
}
// Finds those, as { doc, kept, behind } for one to finish (`takeUp`). A doc has to be quiet twice, since a computer that wakes can run this before the page that's
// still sending says so.
const quiet = new Set();
export function bringBack(docs) {
  const back = [];
  for (const [key, kept] of Object.entries(read(ANSWERS) ?? {})) {
    const { left, behind } = cutShort(kept);
    if (!left && !behind.length) {
      quiet.delete(key);
      continue;
    }
    if (!quiet.delete(key)) {
      quiet.add(key);
      continue;
    }
    const doc = docs.find((one) => one.key === key);
    if (doc) {
      back.push({ doc, kept: left && kept, behind });
      continue;
    }
    // A doc that moved has it in its new place too, and there it's looked up. Said from here as well, the two could say different things.
    const isElsewhere = ({ key: at }) => at !== key && docs.some((one) => one.key === at);
    const places = left
      ? sentAs({ key }, kept.sendId).filter((at) => answersTo(at).sendId === kept.sendId)
      : behind.flatMap(waitingAt);
    if (places.some(isElsewhere)) continue;
    lose(key, doc);
  }
  return back;
}

// The question numbers a verdict asks for, as "answer question 164 in the HQ chat", "three left, questions 177, 178
// and 179" or "four ideas (118 to 121)", or null when that isn't clearly all it asks: another number in it, a "then",
// or a part that could be a second request, like "and say if it ships". Asking on is the safe way to be wrong.
const GAP = "(?:,\\s*(?:and\\s+)?|\\s*(?:and|&|to|-|–)\\s*)",
  LIST = `\\d{1,4}(?:${GAP}\\d{1,4})*`;
// One on its own counts where a request starts, as in "239, whether it goes live, and 240, where it shows".
const NAMES = new RegExp(
  `\\bquestions?\\s+(${LIST})\\b|\\((?:questions?\\s+)?(${LIST})\\)|(?<=^|,\\s+and\\s+)(${LIST})(?=\\s*(?:,\\s+[a-z]|$))`,
  "gi",
);
const STARTS = /^(?:#|questions?\b|(?:answer|pick|choose|decide)\b|\w+ picks?\b)/i,
  GOES_ON = /^(?:#|$|(?:questions?|how|which|what|whether|when|where|why|who|if|in the)\b)/i;
// What joins another request, so what follows needs a number of its own. After a bare comma it can say more of the last.
const JOINED = /\s*[()\u2014]\s*(?:and\s+)?|[;:.!?]\s+(?:and\s+)?|,\s+and\s+|\s+(?:and|&|plus|with|-|\u2013)\s+/,
  ORDERED = /\d|\b(?:then|before|after|once|also|as well)\b/i;
const MOST_ASKED = 50; // A range past this is a year or a size.
export function numbersIn(text) {
  let backwards = false; // As "118-20" writes 118 to 120.
  const numbers = [],
    rest = text.replace(NAMES, (_all, named, inside, alone) => {
      const parts = (named ?? inside ?? alone).match(/\d+|to|-|–/gi);
      parts.forEach((part, i) => {
        if (!/\d/.test(part)) return;
        const from = /\d/.test(parts[i - 1] ?? "0") ? Number(part) : Number(parts[i - 2]) + 1;
        if (from > Number(part)) backwards = true;
        for (let id = from; id <= Number(part) && numbers.length <= MOST_ASKED; id++) numbers.push(String(id));
      });
      return "#";
    });
  const requests = rest.split(JOINED).filter((part) => part.trim()),
    parts = requests.flatMap((one) => one.split(/,\s+/)).map((part) => part.trim());
  const clear =
    STARTS.test(parts[0]) &&
    requests.every((one) => one.includes("#")) &&
    parts.slice(1).every((part) => GOES_ON.test(part));
  return !numbers.length || numbers.length > MOST_ASKED || backwards || ORDERED.test(rest) || !clear ? null : numbers;
}

// A doc whose verdict asks for questions that aren't in it, but on HQ's board, stops asking once those are
// answered there, by answers newer than the verdict. `named` keeps { text, at, got, went, waits }: the verdict, when
// it was first seen, when each question was answered, since HQ takes one off its board after, the answers that
// settled it, so Undo or its session asking again stands until there's a new answer, and the numbers still waited
// for. One changed or sent back asks again.
export function settleNamed(docs) {
  for (const doc of docs) {
    if (doc.verdict?.kind !== "needs" || sendUnderWay(doc)) continue;
    const left = leftIn(doc),
      { named, went } = left,
      asking = needsYou(doc, state());
    if (!named || left.missed) continue;
    // One its own answers settled can have been done before HQ put the number up.
    if (!asking && left.board.length && (named.went || answersTo(doc).settled?.text === named.text)) {
      named.went = null;
      keepAnswers(doc, { held: null, settled: null, named, ...asksNext() });
      askAgain(doc);
    }
    if (!left.any && went && went !== named.went) {
      if (asking) {
        finish(doc, left);
        continue;
      }
      named.went = went;
    }
    if (JSON.stringify(named) !== JSON.stringify(answersTo(doc).named)) keepAnswers(doc, { named });
  }
}
const asked = new WeakMap(); // It's looked at each second.
function asksFor(doc) {
  if (!asked.has(doc)) asked.set(doc, numbersIn(plain(doc.verdict.text)));
  return asked.get(doc);
}

// What the sidebar can answer. One just answered stays a while, so the sidebar can say it went,
// and one with an answer changed since stays until that's sent.
// A choice's reason goes as its first sentence, `why`, which is what a sidebar row has room for, and
// whole as `more` when there is more of it, for the card that resting on a question opens. Every mod
// reads the shared state, so even that has an end.
const JUST_SENT = 5 * 60000,
  WHY_MAX = 300,
  MORE_MAX = 1200;
const reason = (words) => {
  const why = (/^.*?[.!?](?=\s|$)/.exec(words)?.[0] ?? words).slice(0, WHY_MAX);
  return why === words
    ? { why }
    : { why, more: words.length > MORE_MAX ? `${words.slice(0, MORE_MAX).trimEnd()}…` : words };
};
const flat = (part) => plain(part.text).replace(/\s+/g, " ").trim();
const choices = (q) =>
  q.options.map((o) => ({
    letter: o.letter,
    label: flat(o.label).replace(/\.$/, ""),
    ...reason(flat(o.body) || plain(o.shows ?? "").trim()),
    recommended: o.recommended,
  }));
export function publishQuestions(docs, sessions = sessionFinder()) {
  const now = Date.now(),
    all = terminals();
  const asking = docs
    .map((doc) => {
      adopt(doc);
      const questions = questionsIn(doc);
      if (!questions.length) return null; // Most docs, and this runs each second.
      const needs = needsYou(doc, state()),
        { said } = answersTo(doc);
      if (!needs && !questions.some((q) => now - said[q.key]?.sent < JUST_SENT || isChanged(said[q.key]))) return null;
      return {
        key: doc.key,
        path: doc.path,
        title: doc.title,
        at: doc.at,
        asked: askedAt(doc),
        needs,
        whole: !missedSome(doc),
        to: asker(doc, sessions, all),
        questions: questions.map((q) => {
          // `at` says when to look at the file again.
          const picture = (index) => ({ file: resolvePath(doc.blocks[index].src, doc.path), index, at: doc.at }),
            index = pictureOf(doc, q),
            each = picturesOf(doc, q);
          return {
            key: q.key,
            id: q.id,
            title: plain(q.title),
            options: choices(q),
            ...(q.alone && { alone: true }),
            ...(q.live && { live: true }),
            ...(q.kept && { kept: q.kept }),
            ...(doc.blocks[index]?.src && { picture: picture(index) }),
            ...(each.length && { pictures: each.map(({ index, letter }) => ({ letter, ...picture(index) })) }),
          };
        }),
      };
    })
    .filter(Boolean);
  tellOrWrite(DOC_QUESTIONS, asking, withoutTime);
}

// The one doc each session has: the one it named (`tc.plan`), or else its newest plan. With where its work stands and when it was
// saved, for the session's card (shared/agent-card.js).
const isPlan = ({ path }) => /\/(?:docs\/[^/]+\/plan|\.claude\/plans\/[^/]+)\.md$/i.test(path);
export function publishPlans(docs, sessions = sessionFinder()) {
  const found = new Map(),
    has = (address, doc) =>
      found.set(address, {
        address,
        path: doc.path,
        title: doc.title,
        at: doc.at,
        says: aboutOf(doc).stands || aboutOf(doc).line,
        ...(isFinished(doc) && { settled: true }),
      });
  for (const doc of docs) for (const address of sessions.naming(doc)) has(address, doc);
  // One that named its doc has no other. HQ, also one that was replaced (restart.sh), sends its workers' docs, which aren't its own.
  const known = new Set([
    ...found.keys(),
    ...terminals()
      .filter((k) => isHq(k) || k.labels?.["tc.agent"] === "hq-retired")
      .map((k) => k.address),
  ]);
  // Settled only once all of its plans are: a write-up it finished since doesn't end the plan it's still on.
  for (const doc of docs.filter(isPlan).sort((a, b) => b.at - a.at)) {
    const address = sessions.of(doc, taskName(doc))?.address;
    if (!address || known.has(address)) continue;
    if (!found.has(address)) has(address, doc);
    else if (!isFinished(doc)) delete found.get(address).settled;
  }
  const plans = [...found.values()];
  // In no order: the newest come first, and whoever reads it looks for a session. Without where each stands, which only its card says:
  // a session changes that every few minutes, and each time every panel drew for it.
  tellOrWrite(PLANS, plans, (all) =>
    all
      .map(({ address, path, title, settled }) => [address, path, title, settled])
      .sort(([a], [b]) => (a < b ? -1 : 1)),
  );
}

// The docs with a comment that hasn't gone, for the Inbox, which sends them too and has a row for each.
export function publishComments(docs, sessions = sessionFinder()) {
  const all = terminals(),
    kept = allComments();
  const waiting = docs
    .filter(({ key }) => kept[key] && (kept[key].drafts?.some(commentWords) || listOn({ key }).some((c) => !c.sent)))
    .map((doc) => {
      const { address, name, guessed } = sendsTo(doc, sessions, all);
      return { key: doc.key, path: doc.path, title: doc.title, to: { address, name, ...(guessed && { guessed }) } };
    });
  if (JSON.stringify(waiting) !== JSON.stringify(shared(COMMENTED) ?? [])) setShared(COMMENTED, waiting);
}

const asSidebar = (q) => ({ id: q.id, title: plain(q.title), options: choices(q) });

// Keeps each doc's answers in step with its session, which edits the doc as it works on them:
// - A question that asks the same, written another way, keeps its answer (isReworded), sent or not.
// - One that only lost its number, as a settled one does, keeps its pick (pickedBefore).
// - Once every answer has gone it stops asking, also when nothing told this page that they went.
// - A new verdict over questions that are all answered waits until that session stops, so its edits on
//   the way don't ask you again. One that only names those questions asks nothing new.
// - A question sent back asks again once that session has closed.
// - One the doc didn't have when it went quiet asks at once. `settled` is what it had: { text, keys }.
export function follow(docs, now = Date.now()) {
  const all = read(ANSWERS) ?? {}; // The copy the rest of this goes by, since one more of it took 3ms each second.
  // One doc that can't be followed never keeps the rest from asking.
  for (const doc of docs) {
    const kept = all[doc.key];
    if (kept)
      try {
        paysUp(doc);
        if (kept.said && !sendsStill(kept)) followOne(doc, now);
      } catch (e) {
        console.log(`tc-docs: couldn't follow ${doc.key}: ${e?.message ?? e}`);
      }
  }
}
function followOne(doc, now) {
  reword(doc);
  // It's gone through each second for every doc you ever answered, so what's kept is only looked up again once something in it changed.
  let { said: kept } = answersTo(doc);
  const questions = questionsIn(doc),
    asks = doc.verdict?.kind === "needs",
    text = doc.verdict?.text;
  for (const q of questions) {
    const here = goneBack(kept[q.key]);
    if (!here) continue;
    say(doc, q, here);
    ({ said: kept } = answersTo(doc));
  }
  noteOut(doc, questions, kept);
  if (!asks || !questions.length) return;
  const { said, held, ready, settled } = answersTo(doc),
    keys = questions.map((q) => q.key),
    left = leftIn(doc),
    { own: open, board, missed } = left;
  const asking = needsYou(doc, state()),
    again = (change = {}, afresh = true) => {
      keepAnswers(doc, { held: null, settled: null, ...change, ...asksNext(afresh) });
      askAgain(doc, afresh);
    };
  // Marked done by hand, a doc has nothing settled, and stays done.
  const back = questions.filter(
    (q) => (asking || settled) && isOut(said[q.key]) && !said[q.key].copied && hasLeft(said[q.key], now),
  );
  if (back.length) {
    keepAnswers(doc, asksNext(false));
    for (const q of back) say(doc, q, cameBack(said[q.key]));
    again({ settled }, false);
  } else if (asking) {
    if (open.length || board.length || missed) {
      // What it settled stands while all that's open can go back to how it was, with a pick taken back or a session here again.
      if (settled && (board.length || missed || !open.every((q) => isOut(said[q.key]?.was) || said[q.key]?.returned)))
        keepAnswers(doc, { settled: null });
      return;
    }
    // Every answer has gone, so it's done, whoever was meant to say so. Only a request since for something they don't cover isn't.
    if (left.waited || !asksMore(doc, left, lastOf(questions, said).sent)) return finish(doc, left);
    if (ready !== text && settled?.text !== text && isOnIt(lastOf(questions, said).asked)) {
      goesQuiet(doc, { held: text, settled: { text, keys } });
    }
  } else if (settled && (missed || open.some((q) => !settled.keys.includes(q.key)))) again();
  // It has edited the doc since the answers went, so it has heard them.
  else if (held === text && !open.length) {
    const last = lastOf(questions, said);
    if (hasStopped({ ...last, asked: { ...last.asked, begun: true } }, now)) again({ ready: text });
  }
}
// Whether its verdict is newer than the answers that went, and doesn't just name what they answered.
function asksMore(doc, { named }, sent) {
  const { settled } = answersTo(doc);
  if (settled ? settled.text === doc.verdict.text : askedAt(doc) <= sent) return false;
  const here = new Set(questionsIn(doc).map((q) => String(q.id)));
  return !named || !asksFor(doc).every((id) => here.has(id) || named.got[id]);
}
// Its questions without those that keep a pick from before, which ask nothing now, unless it has no others.
const askedIn = (doc, said) => {
  const questions = questionsIn(doc),
    now = questions.filter((q) => !isFromBefore(said[q.key]));
  return now.length ? now : questions;
};
const lastOf = (questions, said) => questions.map((q) => said[q.key]).reduce((a, b) => (b.sent > a.sent ? b : a));
// Marks the questions sent back that the doc asks another way now, or doesn't ask while it's settled, as
// `off`, and those passed on whose session has begun. They stay sent back, since the session can undo either.
function noteOut(doc, questions, said) {
  const out = Object.entries(said).filter(([, answer]) => isOut(answer));
  if (!out.length) return;
  const here = new Set(questions.map((q) => q.key)),
    numbers = new Set(questions.map((q) => q.id)),
    settled = doc.verdict?.kind === "good";
  const next = out
    .map(([key, answer]) => ({
      key,
      answer,
      off: settled || (!here.has(key) && numbers.has(answer.asked?.id)),
      now: withBegun(answer),
    }))
    .filter(({ answer, off, now }) => off !== Boolean(answer.off) || now !== answer);
  if (next.length)
    keepAnswers(doc, {
      said: {
        ...said,
        ...Object.fromEntries(next.map(({ key, off, now }) => [key, { ...now, off }])),
      },
    });
}
// Each doc's answers as they were gone through last, as JSON. For 200 of them that took most of 54ms a time (2026-12-24). `said` is the
// copy that was of: while there's no newer one, nothing in it can be another, and writing 300 docs' out each second took 5ms.
const reworded = new WeakMap();
function reword(doc) {
  const { said } = answersTo(doc),
    last = reworded.get(doc);
  if (last?.said === said) return;
  const was = JSON.stringify(said);
  if (last?.was === was) return void (last.said = said);
  rewordNow(doc, said);
  // Only once nothing's left to change, since a page with an older copy of the doc can change it back.
  if (JSON.stringify(answersTo(doc).said) === was) reworded.set(doc, { was, said });
}
function rewordNow(doc, said) {
  const questions = questionsIn(doc),
    here = new Set(questions.map((q) => q.key));
  const all = Object.entries(said).filter(([key, answer]) => answer.asked && !here.has(key)),
    left = all.filter(([, answer]) => answer.sent && answer.asked.of),
    unsent = all.filter(([, answer]) => isUnsent(answer) || correctsAt(answer));
  // First, since a correction still to send comes before the answer it corrects, and a question that has one is settled by it.
  if (unsent.length) keepUnsent(doc, questions, unsent);
  if (!left.length && !Object.values(said).some(isFromBefore)) return;
  const { said: now } = answersTo(doc);
  // The newest that went stands, which can be newer than the one a question already has.
  left.sort(([, one], [, other]) => other.sent - one.sent);
  for (const q of questions.filter((q) => !now[q.key] || now[q.key].sent)) {
    const answer = left.find(([, one]) => isReworded(one.asked, asSidebar(q)) && !(now[q.key]?.sent >= one.sent))?.[1];
    // The old one stays too, since the sidebar may still know the question by it.
    if (answer) keepAnswers(doc, { said: { ...answersTo(doc).said, [q.key]: answer } });
  }
  // Looked at anew each time, since a later round can have another answer.
  for (const q of questions.filter((q) => !q.id && (!now[q.key] || isFromBefore(now[q.key])))) {
    const { [q.key]: had, ...said } = answersTo(doc).said;
    if (had && !isFromBefore(had)) continue;
    const alike = (one) =>
        sameOnceTold(plain(one.title), plain(q.title)) || sameOnceTold(plain(q.title), plain(one.title)),
      answer = pickedBefore(said, asSidebar(q));
    // One pick can't settle two that ask the same.
    if (answer && !questions.some((one) => one !== q && alike(one))) {
      if (answer.sent !== had?.sent)
        keepAnswers(doc, { said: { ...said, [q.key]: { ...answer, before: answer.sent } } });
    } // Only while the one it's a copy of is kept, so your answer never goes.
    else if (had && Object.values(said).some(({ asked }) => asked?.id === had.asked.id)) keepAnswers(doc, { said });
  }
  const { settled } = answersTo(doc),
    moved = questions.filter((q) => !now[q.key] && answersTo(doc).said[q.key]?.sent).map((q) => q.key);
  if (settled && moved.length) keepAnswers(doc, { settled: { ...settled, keys: [...settled.keys, ...moved] } });
}
// What was picked or written for the doc's questions as they no longer are, and never sent: { key, says, answer }, each to
// show under question `q`. One whose number has gone from the doc is under the last question still open, or the last of all.
// `of` is the ones to place, when they aren't what's kept.
function leftFor(doc, q, of = answersTo(doc).said) {
  const { said } = answersTo(doc),
    questions = questionsIn(doc),
    here = new Set(questions.map((one) => one.key)),
    last = questions.findLast((one) => !said[one.key]?.sent) ?? questions.at(-1);
  return Object.entries(of)
    .filter(([key, answer]) => !here.has(key) && isUnsent(answer) && answer.asked?.title)
    .map(([key, answer]) => {
      const { id, title, of: choices } = answer.asked,
        own = (one) => (id ? one.id === id : !one.id && sameQuestion(title, plain(one.title))),
        words =
          answer.pick &&
          choices
            ?.split("|")
            .find((part) => part.startsWith(`${answer.pick} `))
            ?.slice(2);
      const from = !own(q)
        ? `from ${id ? `question ${id}, ` : ""}“${title}”`
        : sameQuestion(title, plain(q.title))
          ? "from before its choices changed"
          : `from when it asked “${title}”`;
      return {
        key,
        answer,
        own: own(q),
        shown: questions.some(own) ? own(q) : q === last,
        from,
        pick:
          answer.pick &&
          [shownLetter(answer.pick), words && words[0].toUpperCase() + words.slice(1)].filter(Boolean).join(": "),
      };
    })
    .filter((one) => one.shown);
}
// What you picked or wrote and haven't sent goes along with its question. A pick stays behind where a choice says
// something else now, but the note is your own words, so it goes too, as long as the question still asks the same.
function keepUnsent(doc, questions, unsent) {
  for (const [key, answer] of unsent) {
    const { said } = answersTo(doc),
      { pick, note, told } = answer,
      { [key]: _old, ...rest } = said;
    // Where the question has an answer that went, this is a correction of it only if it began from that one or a later one.
    const corrects = (q) => said[q.key]?.sent && correctsAt(answer) >= said[q.key].sent,
      same = questions.find(
        (q) => (said[q.key]?.sent ? corrects(q) : !isAnswered(said[q.key])) && isReworded(answer.asked, asSidebar(q)),
      );
    if (same) {
      keepAnswers(doc, { said: { ...rest, [same.key]: corrects(same) ? answer : { ...said[same.key], ...answer } } });
      continue;
    }
    const q =
      note?.trim() &&
      questions.find((q) => !said[q.key]?.sent && !said[q.key]?.note?.trim() && isAlike(answer.asked, q));
    if (q)
      keepAnswers(doc, {
        said: {
          ...rest,
          ...(pick && { [key]: { ...answer, note: "" } }),
          [q.key]: {
            ...said[q.key],
            note,
            read: readForAll(said[q.key], { note, read: answer.read }),
            ...(told && { told }),
            asked: knownBy(asSidebar(q)),
          },
        },
      });
  }
}
// The number and what it asks. A number alone can be another question by now, and so can one that says more: "Approved for
// tonight" was never about "Deploy to staging and production?". What stays behind is shown under the question (leftFor).
const isAlike = ({ id, title }, q) => (id ?? null) === (q.id ?? null) && sameQuestion(title, plain(q.title));
// The session says its doc is ready, so what was sent back is asked afresh, and what waited for it to stop is asked now.
export function askNow(doc) {
  paysUp(doc);
  const { said, held } = answersTo(doc),
    text = doc.verdict?.text,
    questions = questionsIn(doc),
    back = questions.filter((q) => isOut(said[q.key]));
  if (!text) return;
  const again = held === text || questions.some((q) => !said[q.key]?.sent || isOut(said[q.key]));
  keepAnswers(doc, {
    ready: text,
    held: null,
    ...(again && { settled: null, ...asksNext() }),
    said: {
      ...said,
      ...Object.fromEntries(
        questions
          .filter((q) => said[q.key]?.was || said[q.key]?.returned)
          .map((q) => [q.key, { ...said[q.key], ...(isOut(said[q.key].was) && { was: null }), returned: false }]),
      ),
      ...Object.fromEntries(back.map((q) => [q.key, askedAgain(said[q.key])])),
    },
  });
  if (again) askAgain(doc);
}

// The name a choice, or what is between two of them, folds under.
export const choiceAt = (doc, at) => `choice-${doc.key}|${at}`;
// Its choices as one, for what folds them.
export const choicesOf = (doc, q) => `choices-${doc.key}|${q.key}`;

// The line around a card. Its padding and this go on what's inside it, since Herdr won't draw a box shorter than its own.
const edge = (round, color) => div().absolute().inset_0().rounded(round).border_1().border_color(color);
// What that line says, and a name for its height with those words at that width. It always says something, since Herdr won't draw an empty
// child and lays its error over the whole page: a choice that's only a picture may have no words.
const saysOf = (option, answer) => {
  const says = [
    option &&
      (asName(plain(curly(option.label.text))) ||
        plain(curly(option.body.text)) ||
        curly(option.shows) ||
        `Choice ${shownLetter(option.letter)}`),
    curly(answer.words),
    curly(answer.note?.trim()),
  ].filter(Boolean);
  return says.length ? says : ["Answered"];
};
const lineId = (q, option, answer, width) => `line-${q.key}|${width}|${saysOf(option, answer).join("|")}`;

// Each choice by the part of the doc it is, for a list of questions, since a page asks for every part it draws.
const choiceAtPart = new WeakMap();

// How long until answers that just went have closed up. Until then nothing else writes or reads a doc, on the page or on
// the Docs part in the sidebar, since each of those draws the whole page again and takes a frame from the move.
let goes = 0;
// Nor while the sidebar's fill slides to another page. A clock set back in the middle doesn't make it longer.
export const playing = () => {
  const left = goes - Date.now();
  return Math.max(left > 0 && left <= GOES_MS ? left : 0, hushed());
};

// Whether what the bar says went should have arrived by now, and whether a draft there is why.
const isSlow = (told) => Boolean(told?.going && told.to?.address) && isLate(told.at);
const waitsThere = (told) => isSlow(told) && isHeld(told.to.address, told.at);

// Each turn a session begins is counted, so one it began since a message went to it is one with that message in it.
// Only for one that was at rest: the turn after a busy one can be about anything that was waiting.
const turnOf = (address) => terminals().find((k) => address && k.address === address)?.turn ?? null;
const begun = (told) => (told.begun ||= told.turn != null && turnOf(told.to.address) > told.turn);

const inUi = (el) => el.font_family(uiFont());
// Whether what's kept is what a row with a button was drawn for.
const isStill = (kept, drawn) =>
  Boolean(kept) && (kept.pick ?? null) === (drawn.pick ?? null) && (kept.note ?? "") === (drawn.note ?? "");
let made = 0;
export class Answers {
  // `latest` reads the doc again and gives it back, or null once it's gone or when it can't be read.
  // `comments` are the ones on the doc's other parts (comments.js), which go in the same message.
  // `pressing` has the questions each doc's Send was just pressed with, drawn once more before they close, `closing` those the
  // sidebar sent, for the same, and `onWay` each send from its press until all that comes of it is done.
  constructor(latest, comments) {
    this.latest = latest;
    this.comments = comments;
    this.dead = null; // The page's, for the links in a choice (dead-links.js).
    this.made = Date.now();
    this.lacks = null; // The question whose field says that it waits for an answer, since Send was pressed with none.
    this.sends = `answers-send ${++made}`; // Its Send's name for meant.js, since two Docs panes each have one.
    this.barSaid = null; // What the bar's last draw had of each answer, as { key, said, may }, for its Send to be held against.
    // One is its own wherever it's kept: a doc that moved has it in both places for a while.
    comments.since = (_doc, comment) => {
      const way = wayOf(comment);
      return [...this.onWay.values()].findLast(({ keys }) => keys.includes(way))?.at ?? goingAnywhere(way);
    };
    this.outgoing = new Map();
    this.pressing = new Map();
    this.closing = new Set();
    this.closed = new Set();
    this.onWay = new Map();
    this.behind = new Map();
    this.queued = new Set();
    this.busy = 0;
    this.pane = () => null; // The page's own, as those a page sets are, which are none until it does.
    this.stands = this.grew = this.took = this.wentBy = this.cameBack = this.leftOut = this.tellLost = undefined;
    this.notes = new Map();
    this.moves = undefined; // The moves its boxes have followed (`move`).
    joinBoxes(this);
    this.failures = new Map(); // Why what was sent from a doc is back, by its key. You can be on another by then, and have sent that.
    this.told = null;
    this.shine = new Shine(); // Behind the check that says so, once more than one answer has really gone and nothing is left to ask.
    this.turnedAt = 0; // When a press in the bar last put another button under the pointer.
    this.unfolded = new Set();
    this.justSent = new Set();
    this.dropped = [];
    this.writing = null;
  } // `writing` is the note being typed: { key, question }.

  // The questions to draw as cards: all of them while the doc asks, then only the answered ones.
  // One answered in chat instead goes back to the plain list it was written as.
  shown(doc) {
    const questions = questionsIn(doc);
    if (!questions.length || needsYou(doc, state())) return questions;
    const { said } = answersTo(doc);
    return questions.filter((q) => said[q.key]?.sent || isChanged(said[q.key]));
  }
  // Whether it's with its session and more can be said to it. A doc that asks for nothing now has nowhere to send that from.
  takesMore(doc, answer) {
    return isOut(answer) && doc.verdict?.kind === "needs";
  }

  // What you sent looks sent from the press, and what's kept says so only once it arrived. This is when the Send that has a
  // question's answer or a comment (`wayOf`) on its way was pressed, here or in the sidebar, or 0.
  since(doc, key) {
    return (
      [...this.onWay.values()].findLast((one) => one.key === doc.key && one.keys.includes(key))?.at ??
      goingSince(doc, key)
    );
  }
  // The answers as they show. One on its way has `going`, since it can still come back.
  seen(doc) {
    const said = this.said(doc);
    for (const { key } of questionsIn(doc)) {
      const at = !said[key]?.sent && this.since(doc, key);
      if (at) said[key] = { ...said[key], sent: at, going: true };
    }
    return said;
  }
  // Where each question stands, as { at, state, letter }: "open" while it needs an answer, "picked" with one that hasn't gone, "sent" once
  // it has, or null for one with none in a doc that asks for nothing now. All at once, since each look goes through the whole doc.
  standings(doc, asks = this.asking(doc)) {
    const said = this.seen(doc);
    return questionsIn(doc).map(({ at, key, id, live }) => {
      const answer = said[key];
      if (answer?.sent) return { at, state: "sent", letter: null };
      if (isAnswered(answer)) return { at, state: "picked", letter: answer.pick ? shownLetter(answer.pick) : null };
      return { at, state: asks && !isResting(doc.path, { key, id, live }) ? "open" : null, letter: null };
    });
  }
  // The same for its choices, which are drawn open once more after the press, to close from.
  asDrawn(doc) {
    const seen = this.seen(doc),
      said = this.said(doc);
    for (const q of questionsIn(doc)) {
      const answer = seen[q.key];
      // One with a note and no pick stays open, since nothing was decided, and its note is over the box from the press.
      if (answer?.going && isSentBack(q, answer)) seen[q.key] = { ...askedAgain(answer), out: true, going: true };
      else if (answer?.going && this.holdsOpen(doc, q)) seen[q.key] = said[q.key];
      // As it went, without what's being typed under it.
      else if (this.takesMore(doc, answer))
        seen[q.key] = { ...askedAgain(answersTo(doc).said[q.key]), copied: answer.copied, out: true };
    }
    return seen;
  }
  // What a question's box has in it: what's written for it and hasn't gone.
  boxed(doc, q) {
    return noteOf(doc, q.key);
  }
  // Who has what was sent, as it's called now.
  holder(doc, answer) {
    const k = terminals().find(({ address }) => address === answer?.asked?.to),
      to = k ? { address: k.address, name: nameOf(k) } : sendsTo(doc);
    return called(to.name, to.address);
  }
  holdsOpen(doc, q) {
    return Boolean(this.pressing.get(doc.key)?.includes(q.key)) || this.closing.has(this.noteKey(doc, q));
  }
  // The open question Send goes to while there's nothing it could send, or null. `may` is as `send`'s `just`, and `first` is the key of the one
  // the walk is at, which comes before any other.
  openWith(doc, may = null, first = null) {
    if (this.blocked(doc) || !this.asking(doc) || this.comments.waiting(doc).length) return null;
    if (this.waiting(doc).some(({ key }) => !may || may.includes(key))) return null;
    const said = this.seen(doc);
    const open = askedIn(doc, said).filter((q) => !isAnswered(said[q.key]) && (!may || may.includes(q.key)));
    return open.find(({ key }) => key === first) ?? open[0] ?? null;
  }
  // Whether the doc still asks for something, as it shows, and what's kept of all the docs with that in it.
  asking(doc) {
    return needsYou(doc, state()) && !this.allGone(doc);
  }
  allGone(doc) {
    const going = (q) => Boolean(this.since(doc, q.key));
    if (![...this.onWay.values()].some((one) => one.key === doc.key && one.answers) && !questionsIn(doc).some(going))
      return false;
    const { own, board, missed } = leftIn(doc);
    return !board.length && !missed && own.every(going);
  }
  // What the top of a doc says once every question in it has your answer, with those it names on HQ's board: "You picked 242A", and for
  // just one the words of that choice, or yours. One with only a note isn't decided, so it says who has it: "With HQ since 10:44am".
  // Null for one marked done with something still open.
  pickedIn(doc) {
    const { said, early } = answersTo(doc),
      questions = askedIn(doc, said),
      here = new Set(questions.map((q) => String(q.id))),
      ones = [
        ...questions.map((q) => ({
          id: q.id,
          answer: said[q.key],
          out: isSentBack(q, said[q.key]),
          at: said[q.key]?.sent || this.since(doc, q.key),
          label: () => plain(q.options.find((o) => o.letter === said[q.key].pick)?.label.text ?? ""),
        })),
        ...((doc.verdict?.kind === "needs" && asksFor(doc)) || [])
          .filter((id) => !here.has(id) && early?.[id])
          .map((id) => ({
            id,
            answer: early[id].answer,
            out: isOut(early[id].answer),
            at: early[id].answer.sent,
            label: () => early[id].options?.find((o) => o.letter === early[id].answer.pick)?.label ?? "",
          })),
      ];
    if (!ones.length || ones.some(({ at }) => !at)) return null;
    // Then it was marked done by hand, whatever you picked before.
    if (!answersTo(doc).settled && ones.every(({ answer }) => isFromBefore(answer))) return null;
    const outs = ones.filter(({ out, answer }) => out && !answer.copied);
    if (outs.length === ones.length) {
      const [{ answer, at }] = outs.toSorted((a, b) => b.at - a.at);
      return {
        label: `With ${this.holder(doc, answer)} since ${whenIn(at)}`,
        text: ones.length > 1 ? "" : answer.note.trim(),
      };
    }
    const own = ones.filter((one) => !outs.includes(one)),
      tags = own.map(({ id, answer }) => `${id ?? ""}${shownLetter(answer.pick)}`),
      verb = own.every(({ answer }) => answer.pick) ? "picked" : "answered";
    const [{ answer, label }] = own;
    return {
      label: tags.some((tag) => !tag)
        ? `You answered${own.length > 1 ? ` all ${own.length}` : ""}`
        : tags.length > 3
          ? `You ${verb} ${tags.length}`
          : `You ${verb} ${listOf(tags)}`,
      text: outs.length
        ? `${outs.every(({ id }) => id) ? listOf(outs.map(({ id }) => id)) : "The rest"} ${outs.length > 1 ? "are" : "is"} with ${this.holder(doc, outs[0].answer)}`
        : ones.length > 1
          ? ""
          : ((answer.pick ? label() : answer.note) ?? "").trim().replace(/\.$/, ""),
    };
  }
  stateOf(docs) {
    const kept = state(),
      gone = docs.filter((doc) => needsYou(doc, kept) && (this.allGone(doc) || isAtRest(doc)));
    return gone.length
      ? { ...kept, done: { ...kept.done, ...Object.fromEntries(gone.map((doc) => [doc.key, doc.verdict.text])) } }
      : kept;
  }
  // Whether nothing more can go from here for now: a copy is being made, or another page is sending something it doesn't name.
  blocked(doc) {
    const own = this.outgoing.get(doc.key);
    return own ? own.copies : sendUnderWay(doc) && !answersTo(doc).goes;
  }

  // Shared, so a second page showing this doc can't send it again or change a pick on its way.
  sending(doc) {
    return this.outgoing.has(doc.key) || sendUnderWay(doc);
  }

  // Whether anything from here is on its way, whatever the bar says of it: that's forgotten once you go to another doc.
  goes(doc) {
    return this.sending(doc) || [...this.onWay.values()].some(({ key }) => key === doc.key);
  }

  // Finishes what this page was sending as it reloaded. Of a page that's gone the part in the sidebar does it, once it has been quiet (`bringBack`).
  resume(docs, cx) {
    for (const [key, left, behind] of this.cutOff()) {
      const doc = docs.find((one) => one.key === key);
      if (doc) cx.spawn((cx) => this.takeUp(doc, left, behind, cx));
    }
  }
  // What a page before this one in its pane left on its way. It's asked at each tick, five times a second, and looking through a hundred docs'
  // answers for it took half of a page's work at rest. So it's looked for once in each copy of them, and `read` gives another after any write.
  cutOff() {
    const own = this.pane(),
      all = read(ANSWERS);
    if (!own || !all) return [];
    if (this.lookedIn?.all === all && this.lookedIn.own === own) return this.lookedIn.found;
    const isMine = (id) => {
      const [, began, by] = /^page-(\d+)-[^@]*@(.+)$/.exec(id ?? "") ?? [];
      return by === own && Number(began) < this.made;
    };
    const found = Object.entries(all).flatMap(([key, kept]) => {
      const left = kept.sending && kept.goes && kept.goesTo && isMine(kept.sendId) ? kept : null,
        behind = waitsOf(kept)
          .map(([id]) => id)
          .filter(isMine);
      return left || behind.length ? [[key, left, behind]] : [];
    });
    this.lookedIn = { all, own, found };
    return found;
  }
  nameOf(began) {
    return `page-${began}-${Math.random()}@${this.pane() ?? ""}`;
  }
  // Goes on with a send that a reload cut off (`left`), and with those that waited behind it (`behind`, their ids): what has arrived counts as
  // sent, and what hasn't is sent, as far as it's still what you sent. `words` are the message as it went, which it had only once it was about to go.
  async takeUp(doc, left, behind, cx) {
    // Begun by a timer, whose work Herdr can stop at any save. Halfway through, this would say it's sending from here on, and never send.
    await cx.sleep(NEXT);
    if (this.outgoing.has(doc.key)) return;
    // Both are this one's from here on, by names of its own, so nobody else finds them to finish.
    const waits = this.takes(doc, behind),
      sendId = this.nameOf(Date.now()),
      its = left ? sentAs(doc, left.sendId).filter((at) => answersTo(at).sendId === left.sendId) : [];
    for (const at of its) keepAnswers(at, { sendId });
    if (its.length) {
      const { sending: last, goes, goesTo, words, until, went } = left;
      let isHere = false,
        lost = null;
      // It's said to be on its way meanwhile, as it was, and so is what waits.
      this.outgoing.set(doc.key, { doc, id: sendId });
      keepAnswers(doc, { sending: Date.now() });
      try {
        // One a version before this one kept says neither.
        if (words === undefined || !went) throw new Error("it doesn't say what went");
        const since = Math.min(...Object.values(goes));
        isHere = words !== null && (await hasArrived(goesTo.address, { text: words, since, last, until }, cx));
      } catch (e) {
        lost = e?.message ?? String(e);
      }
      // A press just now has the doc for two frames, and nothing else goes from it in those.
      while (!lost && !isHere && this.pressing.has(doc.key)) await cx.sleep(NEXT);
      this.outgoing.delete(doc.key);
      doc = whereNow(doc);
      // A doc that moved during it has all of it in both places. Still on its way in the old one, it couldn't go again from the new one.
      for (const at of sentAs(doc, sendId))
        if (!isHere && at.key !== doc.key && answersTo(at).sendId === sendId) keepAnswers(at, NOT_SENDING);
      if (lost) {
        console.log(`tc-docs: couldn't finish what ${doc.key} was sending: ${lost}`);
        keepAnswers(doc, { sending: 1 });
        const says = lose(doc.key, doc);
        if (says) this.tellLost?.(doc, says);
        cx.notify();
      } else if (isHere) await this.arrived(doc, { sendId, goes, goesTo, went }, cx);
      else {
        keepAnswers(doc, NOT_SENDING);
        this.goOn(doc, goes, went, goesTo, cx);
      }
    }
    // What waited goes right behind it, as one pressed meanwhile does.
    for (const { id, goes, went, chat } of waits) {
      while (this.pressing.has((doc = whereNow(doc)).key) || this.blocked(doc)) await cx.sleep(NEXT);
      if (this.stopsWaiting(id)) this.goOn(doc, goes, went, { ...(left?.goesTo ?? sendsTo(doc)), chat }, cx);
    }
  }
  // Takes over the Sends that waited in a page that's gone. That page finds none of them left if it wakes.
  takes(doc, ids) {
    return waitsOf(answersTo(doc))
      .filter(([was]) => ids.includes(was))
      .map(([was, one]) => {
        const id = this.nameOf(Date.now()),
          places = waitingAt(was);
        // In each place one save puts it under this page's name and ends it under the other's, so it's never in neither.
        this.queued.add(id);
        for (const at of places) renamesWait(at, was, id, { ...one, at: Date.now() });
        return { ...one, id };
      });
  }
  // Notes that a Send waits, for the sidebar, the other pages, and for whoever finishes it if this page goes (`renew` keeps it up). Which chat
  // it's for is known a moment after the press.
  waitsBehind(doc, id, waits, chat) {
    this.queued.add(id);
    keepWait(doc, id, { ...waits, at: Date.now() });
    Promise.resolve(chat).then((chat) => {
      for (const at of waitingAt(id)) keepWait(at, id, { ...answersTo(at).next[id], chat });
    });
  }
  // Takes that out again as its turn comes, and gives whether it was still there: one that somebody took over is theirs to send.
  stopsWaiting(id) {
    const places = waitingAt(id);
    this.queued.delete(id);
    for (const at of places) keepWait(at, id, null);
    return places.length > 0;
  }
  // Sends what hasn't gone, `went` being the answers as you sent them. One that's another by now, or whose question is, comes back instead,
  // and so do all of them with nobody there to get them any more. `to` has the chat they were pressed for, and no other gets them.
  goOn(doc, goes, went, to, cx) {
    const now = sendsTo(doc),
      said = this.said(doc),
      left = {},
      back = [];
    for (const [key, at] of Object.entries(goes)) {
      if (went && !went[key]) {
        left[key] = at; // A comment: one edited since has another key, so it isn't sent.
        continue;
      }
      const q = went && questionNow(doc, key, went[key]);
      if (q && said[q.key]?.sent) continue;
      if (q && now.address && unchanged({ [q.key]: went[key] }, said)(q)) left[q.key] = at;
      else back.push(q?.key ?? key);
    }
    if (!now.address) back.push(...Object.keys(left));
    if (back.length) {
      const how = { to: called((to ?? now).name, (to ?? now).address), maybe: false };
      lostTo(doc, back, how);
      this.tellLost?.(doc, lostSays(back.map(() => how)));
      cx.notify();
    }
    if (now.address && Object.keys(left).length) this.send(doc, cx, { again: left, chat: to?.chat ?? null });
  }
  // Marks as sent what a message had that has arrived. Its session can have taken the question out since, as it does with an answered one,
  // so this goes by what was kept with the send.
  async arrived(doc, { sendId, goes, goesTo, went }, cx) {
    const at = Date.now(),
      since = Math.min(...Object.values(goes)),
      comments = Object.keys(goes)
        .filter((key) => !went[key])
        .map(fromWay);
    for (const place of sentAs(doc, sendId)) {
      commentsWent(place, comments, { at, to: goesTo.address, copied: false });
      const { said } = answersTo(place),
        now = place.key === doc.key ? this.said(doc) : said,
        sent = {};
      for (const [key, { ask: _ask, ...one }] of Object.entries(went))
        for (const there of new Set([key, (place.key === doc.key && questionNow(doc, key, one)?.key) || key])) {
          const gone = { ...one, sent: at, was: null };
          if (now[there]?.sent) continue;
          if (unchanged({ [there]: one }, now)({ key: there })) sent[there] = gone;
          else sent[there] = landed(now[there], one, gone, since) ?? now[there];
        }
      keepAnswers(place, {
        ...NOT_SENDING,
        said: { ...said, ...Object.fromEntries(Object.entries(sent).filter(([, answer]) => answer)) },
      });
      tellRow(place.key);
    }
    const list = Object.entries(went).map(([key, { ask }]) => ({ ...ask, key }));
    cx.notify();
    followSends(true);
    try {
      settle(await this.latest(doc.key, cx));
      if (list.length) {
        const asked = went[list[0].key].asked;
        await logDecision(list, went, {
          by: (asked?.via ? asked.who : goesTo.name) ?? "",
          to: goesTo.address,
          path: doc.path,
          instead: asked?.via,
        });
      }
    } catch (e) {
      console.log(`tc-docs: what a reload cut off had arrived, but not everything after: ${e?.message ?? e}`);
    }
  }
  renew() {
    const isOld = (at) => Date.now() - (at ?? 0) > SEND_LIMIT / 3;
    for (const { doc, id } of this.outgoing.values())
      for (const at of sentAs(doc, id)) {
        if (isOld(answersTo(at).sending)) keepAnswers(at, { sending: Date.now() });
      }
    for (const id of this.queued)
      for (const at of waitingAt(id)) {
        const one = answersTo(at).next[id];
        if (isOld(one.at)) keepWait(at, id, { ...one, at: Date.now() });
      }
  }

  noteKey(doc, q) {
    this.move();
    return boxOf(doc, q);
  }

  // What was picked and written, with a note still being typed.
  said(doc) {
    const { said } = answersTo(doc),
      now = { ...said };
    for (const q of questionsIn(doc)) {
      const note = this.notes.get(this.noteKey(doc, q));
      if (note?.typed) now[q.key] = { ...now[q.key], note: note.input.value() };
    }
    return now;
  }

  // As the Inbox or Home sends or drops the answer to one of these: the words in its note's box are kept, and what's there from here on is
  // another box, or the next key would bring them all back.
  closeFor(names) {
    this.move();
    let any = false;
    for (const [at, note] of [...this.notes]) {
      const { doc, q, input } = note,
        paths = [doc.path, ...pathsBefore(doc.key)];
      if (!paths.some((path) => names.includes(nameOfAsked({ path: slash(path), key: q.key })))) continue;
      heard(input); // Nobody asks it again.
      keeps.ends(note.back);
      this.keepNote(doc, q, note);
      keeps.forget(input);
      this.notes.delete(at);
      if (this.writing?.key === note.key) this.writing = null;
      if (note.focused) input.blur();
      this.ready(doc);
      any = true;
    }
    return any;
  }

  // As Herdr closes (`keepBoxes` in one-box.js). Each goes by the doc it was typed in, which can't be read just then, or isn't on screen.
  keepsNow() {
    this.move();
    for (const note of this.notes.values()) this.keepNote(note.doc, note.q, note);
  }

  // Herdr makes a text box only outside a render, so each is made as its doc opens. One nobody is
  // typing in follows what another page showing this doc wrote.
  ready(doc) {
    const { said } = answersTo(doc),
      asks = needsYou(doc, state());
    for (const q of questionsIn(doc)) {
      if (!asks && !this.takesMore(doc, said[q.key]) && !isChanged(said[q.key])) continue;
      const key = this.noteKey(doc, q),
        kept = this.boxed(doc, q),
        known = this.notes.get(key);
      if (known) {
        if (!known.typed && known.input.value() !== kept) {
          setWords(known.input, kept);
          known.input.set_selected_range({ start: kept.length, end: kept.length }); // To go on at their end.
        }
        if (!known.typed) known.had = kept;
        continue;
      }
      const input = TextareaState.new({ value: kept }),
        note = { input, doc, q, key, focused: false, typed: 0, had: kept, filled: Boolean(kept.trim()) };
      input.set_auto_grow(1, NOTE_ROWS);
      const place = () => ({
        page: note.doc.key,
        box: "note",
        key: note.q.key,
        read: note.read,
        asked: knownBy(asSidebar(note.q)),
      });
      const inNet = {
        place,
        isOpen: () => !isGone(),
        isDone: () => isGone(),
        had: () => note.had,
        keeps: () => {
          Object.assign(note, typesOn(note));
          this.keepNote(note.doc, note.q, note);
        },
      };
      const typing = () =>
        keeps.on(
          input,
          () => {
            this.keepNote(note.doc, note.q, note);
            return { ...place(), words: input.value(), held: this.stands?.() };
          },
          inNet,
        );
      const isGone = () => this.notes.get(note.key) !== note; // It was closed, and a key can still come for it (`closeFor`).
      input.on("change", (_e, cx) => {
        keeps.hears(input, inNet);
        if (isGone()) return;
        caretInSight(input, cx);
        const value = input.value(),
          filled = Boolean(value.trim());
        if (!note.typed) {
          // What's kept can have changed since the last key.
          const kept = this.boxed(note.doc, note.q);
          note.filled = Boolean(kept.trim());
          if (value === kept) return;
        }
        const first = !note.typed;
        Object.assign(note, { ...typesOn(note), read: readInDoc(asSidebar(note.q)) });
        if (first) standAside([nameOfAsked({ path: slash(note.doc.path), key: note.q.key })]);
        // The box draws its own words, and drawing a long doc again takes several frames, so a key does that
        // only when it changes something else: the first one, or whether there's a note at all.
        if (this.writing?.key === note.key && filled === note.filled && !this.failures.has(note.doc.key)) return;
        note.filled = filled;
        this.failures.delete(note.doc.key);
        if (this.lacks === note.key) this.lacks = null;
        if (this.writing?.key !== note.key) this.writing = { key: note.key, question: note.q.key };
        cx.notify();
      });
      input.on("focus", (_e, cx) => {
        if (isGone()) return;
        caretInSight(input, cx);
        note.focused = true;
        typing();
        this.grew?.(cx);
        cx.notify();
      });
      input.on("blur", (_e, cx) => {
        if (isGone()) return;
        note.focused = false;
        keeps.off(input);
        this.writing = null;
        this.move();
        this.keepNotes(note.doc);
        cx.notify();
      });
      this.notes.set(key, note);
      keeps.watches(input, inNet);
    }
  }

  // The note typed in as Docs was reloaded goes on, with its question written another way too. For one that's gone, what was kept stays with it.
  typeOn(doc, typed, overdue) {
    const { was } = typed;
    if (!sendUnderWay(doc)) reword(doc);
    this.ready(doc);
    const questions = questionsIn(doc),
      at = noteKeyOf(doc, was),
      // With no note there was nothing to go along. Two that ask the same can't be told apart.
      alike = was.asked ? questions.filter((q) => isReworded(was.asked, asSidebar(q)) || isAlike(was.asked, q)) : [],
      key = questions.some((q) => q.key === at) || was.words.trim() || alike.length !== 1 ? at : alike[0].key,
      note = this.notes.get(this.noteKey(doc, { key })),
      kept = this.boxed(doc, { key });
    if (!note) {
      if (overdue) keeps.give(typed); // It doesn't ask any more.
      return;
    }
    joins(typed, kept, { box: keeps.isIn(note.input) ? note.input : null, had: note.had, tried: note.tried });
    was.key = key; // For another start before the keyboard is back.
    this.writing = { key: note.key, question: key };
    note.focused = keeps.has(typed); // A box out of view is drawn only with the keyboard in it.
    note.back = typed;
    keeps.give(
      typed,
      note.input,
      (words) => {
        if (words !== this.boxed(note.doc, { key }))
          Object.assign(note, {
            ...typesOn(note),
            had: was.words,
            read: was.read, // Its question can have other words since the reload.
            filled: Boolean(words.trim()),
          });
      },
      () => {
        note.focused = false;
        this.writing = null;
        this.keepNotes(note.doc);
      },
    );
  }

  // A doc can move while a note in it is being typed, after its answers went along, so its boxes go to where it is now. Whoever looks for one asks
  // for this first (`noteKey`), which costs nothing while no doc has moved since.
  move() {
    const moves = read(MOVED);
    if (this.moves === moves) return;
    // Herdr can stop this anywhere, and then it's done again, so a box is at its new place before it leaves the old one.
    for (const [from, note] of [...this.notes]) {
      const { doc, q } = note,
        to = boxOf(doc, q);
      if (to === from) continue;
      if (note.typed || !this.notes.get(to)?.typed) this.notes.set(to, note);
      note.doc = whereNow(doc);
      note.key = to;
      if (this.writing?.key === from) this.writing = { key: to, question: q.key };
      this.notes.delete(from);
    }
    // What the bar says of the last Send goes along too.
    for (const [from, failed] of [...this.failures]) {
      const to = keyNow(from);
      if (to === from) continue;
      this.failures.set(to, failed);
      this.failures.delete(from);
    }
    if (this.told) this.told.key = keyNow(this.told.key);
    this.moves = moves;
  }
  // Takes what isn't sent along to a question its session just worded another way, with the box you may be typing in.
  catchUp(doc) {
    if (!sendUnderWay(doc)) reword(doc);
    const questions = questionsIn(doc),
      here = new Set(questions.map((q) => this.noteKey(doc, q))),
      { said } = answersTo(doc);
    for (const [from, note] of this.notes) {
      if (
        !from.startsWith(`${keyNow(doc.key)}|`) ||
        here.has(from) ||
        !(note.typed || (note.focused && !said[note.q.key]?.sent))
      )
        continue; // Words that went stay behind.
      const about = knownBy(asSidebar(note.q)),
        q = questions.find((q) => isReworded(about, asSidebar(q))) ?? questions.find((q) => isAlike(about, q)),
        key = q && this.noteKey(doc, q);
      if (!q) {
        this.keepNote(doc, note.q, note); // Its box goes, so the words are kept under what they were for.
        // Used or dismissed since, and Herdr needn't say the box lost the keyboard. An empty one can be back with its question in a moment.
        if (note.input.value().trim() && !answersTo(doc).said[note.q.key]?.note) keeps.forget(note.input);
        // What you go on typing is about the question with its number now, and with no box to go to it would be lost.
        const next = note.focused && note.q.id && questions.find((q) => q.id === note.q.id);
        if (next) this.typesNext = this.noteKey(doc, next);
      }
      if (!q || this.notes.get(key)?.typed) continue;
      this.notes.delete(from);
      this.notes.set(key, Object.assign(note, { doc, q, key }));
      goesAlong(note.input);
      if (this.writing?.key === from) this.writing = { key, question: q.key };
    }
  }

  // Every mod draws again when shared state changes, so a note is kept once the typing rests.
  keepNotes(doc, rested = 0) {
    for (const q of questionsIn(doc)) {
      const note = this.notes.get(this.noteKey(doc, q));
      if (note?.typed && (!rested || isDue(note, rested))) this.keepNote(doc, q, note);
    }
  }
  keepNote(doc, q, note) {
    if (!note.typed) return;
    const { read } = note,
      words = note.input.value(),
      had = lastKept({ words: note.had, tried: note.tried }, noteOf(doc, q.key));
    this.sawItself(doc, q, { note: words });
    // Herdr can stop this on a busy computer. They count as typed until they're kept, and ones that were kept aren't added again.
    const was = note.back?.was, // For whoever goes on with them after another reload.
      over = (now) => {
        const as = typedOver(now, had, words);
        for (const one of [note, was]) if (one) one.tried = [...(one.tried ?? []), { as, words }].slice(-8);
        return as;
      };
    keepNote(doc, q.key, { over, read, asked: knownBy(asSidebar(q)) });
    if (was) Object.assign(was, { words, tried: null });
    Object.assign(note, { typed: 0, had: words, tried: null });
  }
  // Lets go of an answer that stayed behind. As with a comment, its place says so until Undo or the doc is left, and that
  // follows its question as the answer would have.
  drop(doc, { key, answer: drawn }) {
    const { [key]: answer, ...said } = answersTo(doc).said;
    if (!answer || (drawn && !isStill(answer, drawn))) return;
    this.dropped.push({ key, answer });
    keepAnswers(doc, { said });
  }
  restore(doc, one) {
    const { said } = answersTo(doc);
    if (said[one.key]) return; // Something else is there by now. It stays here to be taken back.
    keepAnswers(doc, { said: { ...said, [one.key]: one.answer } });
    this.dropped = this.dropped.filter((other) => other.key !== one.key);
  }
  // Takes a note that stayed behind over to the question as it is now, after what its box has. Only a click does this.
  // Another page can have taken it over, let it go or changed it since this one drew it, and then this press does nothing: what it was about isn't there.
  use(doc, q, { key, answer }) {
    if (this.sending(doc)) return;
    this.keepNotes(doc);
    const { [key]: old, ...said } = answersTo(doc).said;
    if (!isStill(old, answer)) return;
    const note = [said[q.key]?.note?.trim(), answer.note.trim()].filter(Boolean).join("\n");
    keepAnswers(doc, {
      said: {
        ...said,
        ...(answer.pick && { [key]: { ...answer, note: "" } }),
        [q.key]: { ...said[q.key], note, read: readInDoc(asSidebar(q)), returned: false, asked: this.about(doc, q) },
      },
    });
    const box = this.notes.get(this.noteKey(doc, q));
    if (box) {
      setWords(box.input, note);
      box.had = note;
    }
  }
  // Who was told of its last round stays with it.
  about(doc, q) {
    return { ...answersTo(doc).said[q.key]?.asked, ...knownBy(asSidebar(q)) };
  }
  // A note typed in a doc that isn't on screen any more, like one that moved, is kept all the same.
  rest(here) {
    this.move();
    for (const note of this.notes.values())
      if (note.doc.key !== here?.key && isDue(note, NOTE_IDLE)) this.keepNote(note.doc, note.q, note);
  }
  // Whether the session has only now begun on what was sent, which the bar then says.
  heard(doc) {
    return this.told?.key === doc.key && !this.told.begun && begun(this.told);
  }
  // `rested` is how long the typing has to have rested.
  tick(doc, rested = NOTE_IDLE) {
    adopt(doc);
    this.catchUp(doc);
    this.keepNotes(doc, rested);
    this.ready(doc);
    if (this.typesNext) this.notes.get(this.typesNext)?.input.focus();
    this.typesNext = null;
  }

  pick(doc, q, letter) {
    const kept = answersTo(doc).said[q.key],
      pick = !kept?.sent && kept?.pick === letter ? null : letter;
    if (
      this.blocked(doc) ||
      this.holdsOpen(doc, q) ||
      this.since(doc, q.key) ||
      (kept?.sent && !this.takesMore(doc, kept))
    )
      return;
    this.failures.delete(doc.key);
    this.lacks = null;
    this.sawItself(doc, q, { pick });
    if (adds(doc, q.key, { pick, read: readInDoc(asSidebar(q)) }, knownBy(asSidebar(q)))) return;
    say(doc, q, {
      pick,
      read: readInDoc(asSidebar(q)),
      returned: false,
      asked: this.about(doc, q),
    });
  }

  // The recommended choice for each question with no answer yet, but not where it can't be undone.
  leftToRecommend(doc) {
    const said = this.seen(doc);
    return questionsIn(doc).filter((q) => !q.alone && !isAnswered(said[q.key]) && q.options.some((o) => o.recommended));
  }
  recommend(doc) {
    for (const q of this.leftToRecommend(doc)) this.pick(doc, q, q.options.find((o) => o.recommended).letter);
  }

  // What you pick or write here you see yourself do, so the next press is about that too.
  sawItself(doc, q, change) {
    if (this.barSaid?.key !== doc.key) return;
    this.barSaid.said[q.key] = { ...this.barSaid.said[q.key], ...change };
    this.barSaid.may?.add(q.key);
  }

  // Whether what waits here is what the page showed as it was last drawn. Another window, the Inbox or Home can have changed an answer
  // since. Words in a box on this page are on screen as you type them, but not those another box put there meanwhile, which would go along
  // (`typedOver`). One you take back from being set aside can go since, which the button didn't say. `just` as for `send`.
  isAsShown(doc, just = null) {
    const { key, said = {}, may = null } = this.barSaid ?? {},
      now = this.seen(doc),
      words = (one) => one?.trim() ?? "",
      isRead = (q) => {
        const note = this.notes.get(this.noteKey(doc, q)),
          kept = answersTo(doc).said[q.key];
        return note?.typed
          ? Boolean(kept?.sent) || words(kept?.note) === words(note.had)
          : words(now[q.key].note) === words(said[q.key]?.note);
      };
    return (
      key !== doc.key ||
      this.waiting(doc).every(
        (q) =>
          (just && !just.includes(q.key)) ||
          ((may?.has(q.key) ?? true) && (now[q.key].pick ?? null) === (said[q.key]?.pick ?? null) && isRead(q)),
      )
    );
  }
  turnDown(doc, cx) {
    this.tick(doc, 0); // Words from two boxes stand together in this one now, for the next press.
    turnedDown(this.sends);
    saysEarly(this.sends, cx, true);
  }

  waiting(doc) {
    const said = this.seen(doc);
    return questionsIn(doc).filter((q) => isAnswered(said[q.key]) && !said[q.key].sent);
  }

  // Whether all this doc asks has an answer that the Inbox can send, `asks` being what it has (onward.js), so you can go on from it.
  carried(doc, asks = inboxAsks()) {
    const { own, board, missed } = leftIn(doc),
      said = this.said(doc),
      has = (which) => asks.some((ask) => ask.to.address && which(ask));
    return (
      !missed &&
      own.length + board.length > 0 &&
      own.every(
        ({ key }) =>
          isAnswered(said[key]) && !said[key].returned && has((ask) => ask.doc === doc.key && ask.key === key),
      ) &&
      board.every((id) => has((ask) => ask.answered && String(ask.number) === id))
    );
  }
  allAnswered(doc) {
    const said = this.seen(doc);
    return !missedSome(doc) && questionsIn(doc).every(({ key }) => isAnswered(said[key]));
  }
  // Whether the doc asks for nothing more once its own questions have gone.
  settles(doc) {
    const { board, missed } = leftIn(doc);
    return questionsIn(doc).length > 0 && !board.length && !missed;
  }
  // Whether a press in the bar is one on what stands there now, and not the end of a double click on what stood there before.
  meant() {
    return Date.now() - this.turnedAt > SLIP;
  }

  // For a button that turns the page, which puts another under the pointer. False for a press that came too soon, which a solid one says.
  turns(press) {
    return (cx, e) => {
      if (!this.meant()) return false;
      this.turnedAt = Date.now();
      press(cx, e);
    };
  }

  // One message with every answer not sent yet, or a copy of it when nobody is there to get it.
  // The doc stops asking once nothing in it is left to answer. `only` leaves a comment that's still open in its box.
  // Gives { to, said } once it went, `said` being each pick with its words, and null when it didn't.
  // It shows as sent right after the press. More of the doc sent meanwhile goes right behind it, since they're kept in the same place.
  // `just` has the keys of the only answers that may go, on the walk through every question, where one you skipped or set aside stays.
  // `field` is the one written answer the arrow showed. It never takes comments, even drafts in another window.
  // `again` has the keys of what a reload cut off (`takeUp`), which is all that goes. `then` is called in the press itself, once your words
  // are taken and it shows as sent, for the page to go on without waiting for it, with the keys of the answers that go. Not for a copy, which you paste next.
  // `chat` is which one of that session's `again` is for (deliver.js).
  // `counted` has the IDs the picture's button counted. The box can take more letters without another draw.
  async send(
    doc,
    cx,
    { only = false, just = null, counted = null, field = null, again = null, then = null, chat = undefined } = {},
  ) {
    if (this.blocked(doc) || this.pressing.has(doc.key)) return null;
    const asks = needsYou(doc, state());
    if (asks) {
      adopt(doc);
      this.catchUp(doc);
      this.keepNotes(doc);
    }
    // Saving a follow-up can make another answer pending. The field never confirms a batch,
    // even if the other answer or a comment arrived between the press and this callback.
    if (
      field &&
      (this.fieldTarget(doc, field)?.address !== field.address || this.seen(doc)[field.key]?.note !== field.note)
    )
      return null;
    const began = Date.now(),
      pressedAt = (key) => again?.[key] ?? began,
      isSure = (key) => !mayHaveSince(doc, key, pressedAt(key)); // That was said when it was found out.
    let list = asks || again ? this.waiting(doc) : [],
      comments = field ? [] : only || again ? unsentOn(doc) : this.comments.take(doc);
    if (field) list = list.filter(({ key }) => key === field.key);
    if (just) list = list.filter(({ key }) => just.includes(key));
    if (counted) comments = comments.filter((c) => counted.has(c.id));
    if (again) {
      list = list.filter(({ key }) => again[key] && isSure(key));
      comments = comments.filter((c) => again[wayOf(c)] && isSure(wayOf(c)));
    }
    const to = sendsTo(doc);
    if (!list.length && !comments.length) return null;
    const pressedFor = chat === undefined && to.address ? chatAt(to.address) : chat;
    const went = this.said(doc),
      id = this.nameOf(began),
      from = doc,
      before = this.behind.get(doc.key),
      waits = Boolean(before) || this.sending(doc),
      /** @type {PromiseWithResolvers<void>} */
      turned = Promise.withResolvers();
    // The doc can be moved during the send, so the send is kept, and ended, wherever it is by then.
    const over = (change) => {
      this.outgoing.delete(doc.key);
      for (const at of sentAs(doc, id))
        keepAnswers(at, {
          ...(!isAnothers(at, id) && NOT_SENDING),
          ...change(at),
        });
    };
    const ends = () => {
      this.onWay.delete(id);
      if (this.behind.get(from.key) === turned.promise) this.behind.delete(from.key);
      turned.resolve();
      this.busy--;
      cx.notify();
    };
    this.failures.delete(doc.key);
    this.told = null;
    this.busy++;
    this.pressing.set(
      doc.key,
      list.map((q) => q.key),
    );
    this.behind.set(doc.key, turned.promise);
    const told = {
      key: doc.key,
      text: to.address ? `Sent to ${called(to.name, to.address)}` : "Copied",
      at: began,
      to,
      turn: null,
      going: true,
      went: list.length > 0,
    };
    const keys = [...list.map((q) => q.key), ...comments.map(wayOf)],
      goesAs = Object.fromEntries(keys.map((key) => [key, pressedAt(key)])),
      asSent = (q, at) => ({
        read: went[q.key].read, // For Undo.
        ...sentNow(asSidebar(q), went[q.key], {
          at,
          to: to.address,
          copied: !to.address,
          ...(to.instead && { who: asker(doc).name, via: true }),
        }),
      }),
      // As they'll be kept once they're there, for a reload to say so by.
      wentAs = () =>
        Object.fromEntries(
          list.map((q) => [
            q.key,
            { ...asSent(q, null), was: went[q.key].was ? { sent: went[q.key].was.sent } : null, ask: asSidebar(q) },
          ]),
        ),
      waiting = { goes: goesAs, went: wentAs(), chat: null };
    let back = false;
    const says = () => {
      this.onWay.set(id, { key: doc.key, keys, at: began, answers: list.length > 0 });
      if (to.address && list.length && !this.asking(doc)) told.text = `All sent to ${called(to.name, to.address)}`;
      this.told = told;
    };
    // The choices get ready to move in the draw of the press. A copy says so only once it's made, since you paste it next.
    const drawn = cx.sleep(2 * NEXT),
      shows = async () => {
        says();
        await drawn;
        this.pressing.delete(from.key);
        if (back) return;
        if (!list.length) {
          cx.notify();
          return;
        }
        const ends = (goes = Date.now() + GOES_MS);
        cx.notify();
        await cx.sleep(GOES_MS);
        if (goes === ends) goes = 0; // Unless another was sent since.
        followSends(true); // The Docs part in the sidebar and the tab's dot go once this has played, since that draws them all.
        if (!back && !again && !just) this.wentBy?.(doc, list, cx); // The walk goes on by itself, to the one it's at.
      };
    let shown = to.address ? shows() : null;
    if (waits) this.waitsBehind(doc, id, waiting, pressedFor);
    if (to.address)
      cx.spawn(async (cx) => {
        await cx.sleep(LATE_MS + NEXT);
        if (told.going) cx.notify();
      });
    try {
      if (to.address) then?.(list.map(({ key }) => key));
    } catch (e) {
      console.log(`tc-docs: couldn't go on from ${doc.key}: ${e?.message ?? e}`); // It still has to go.
    }
    if (before) await before;
    for (;;) {
      while (this.sending((doc = whereNow(doc)))) await cx.sleep(NEXT); // The sidebar, or another page, has some of it on its way.
      // One that a reload cut off and nobody finished, as where the page didn't know its own pane yet, is looked up first, or it could go again.
      const { sending, sendId } = answersTo(doc);
      if (!to.address || !isCut(doc)) break;
      // It waits from here on, if it didn't yet, or another page could send the same meanwhile.
      if (!this.queued.has(id)) this.waitsBehind(doc, id, waiting, pressedFor);
      // A computer that wakes can run this before the page that's still sending says so, so it has to be quiet twice.
      await cx.sleep(QUIET_MS);
      doc = whereNow(doc);
      const cut = answersTo(doc);
      if (!isCut(doc) || cut.sending !== sending || cut.sendId !== sendId) continue;
      // What waits behind it is left to the pages it waits in, like this one. The sidebar's it finishes itself, once it's back.
      if (cutShort(cut).left) await this.takeUp(doc, cut, [], cx);
      else endsCut(doc, to);
    }
    // What waited its turn goes only as it was when it was sent, from wherever its doc is by then.
    if (this.queued.has(id)) {
      const isMine = this.stopsWaiting(id);
      if (asks) adopt(doc);
      told.key = doc.key;
      if (this.onWay.has(id)) this.onWay.get(id).key = doc.key;
      const wanted = list,
        now = answersTo(doc).said,
        same = unchanged(went, this.said(doc)),
        here = new Set(
          this.comments
            .all(doc)
            .filter((c) => !c.sent)
            .map(wayOf),
        );
      for (const key of keys) if (!isSure(key)) delete goesAs[key];
      list = list.filter((q) => isMine && isSure(q.key) && !now[q.key]?.sent && same(q));
      comments = comments.filter((c) => isMine && isSure(wayOf(c)) && here.has(wayOf(c)));
      const changed = wanted.filter((q) => isMine && isSure(q.key) && !now[q.key]?.sent && !same(q));
      if (changed.length)
        this.leftOut?.(
          doc,
          changed.map(({ key }) => key),
        );
      // All of it went another way meanwhile, or is another's to send, so nothing is left to send or to say.
      if (!list.length && !comments.length && (!isMine || wanted.every((q) => now[q.key]?.sent || !isSure(q.key)))) {
        told.going = false;
        await (shown ?? drawn);
        this.pressing.delete(from.key);
        if (this.told === told) this.told = null;
        ends();
        return null;
      }
    }
    this.outgoing.set(doc.key, { doc, id, copies: !to.address });
    lose(doc.key, doc); // One this waited out says so too.
    const messageOf = (seen) =>
      [
        list.length && answerText(doc.title, list, went),
        comments.length && commentsText(doc, comments, list.length > 0, seen, to.address),
        comments.length && howToReply(to.address),
      ]
        .filter(Boolean)
        .join("\n\n");
    const pinned = comments.some(({ on }) => on.spot),
      left = new Set();
    marks(
      doc,
      {
        sending: Date.now(),
        sendId: id,
        words: to.address && !pinned ? messageOf() : null, // For `takeUp`.
        goes: to.address ? goesAs : null,
        went: to.address ? wentAs() : null,
        goesTo: to.address ? { address: to.address, name: to.name } : null,
      },
      to,
    );
    cx.notify();
    const turn = isOnIt({ to: to.address }) ? null : turnOf(to.address);
    try {
      // As it's sent, so the close-ups are of the spots the message names. It takes about a second with a pin, and no time without one.
      const says = async () =>
        messageOf(
          comments.some(({ on }) => on.spot)
            ? await lookClose(doc, comments, (file) => this.copyOf(file, doc, cx))
            : undefined,
        );
      let text = await says();
      const keep = (change) => {
        for (const at of sentAs(doc, id)) keepAnswers(at, change);
      };
      // A draft there can be in the way for minutes. A comment that says something else by then, or is gone, stays yours, as in the sidebar.
      const textNow = async () => {
        for (;;) {
          const gone = comments.filter((c) => left.has(wayOf(c)) || !stillSays(doc, wayOf(c)));
          if (!gone.length) return text;
          comments = comments.filter((c) => !gone.includes(c));
          for (const c of gone) delete goesAs[wayOf(c)];
          if (!list.length && !comments.length) return null;
          text = await says();
          keep({ goes: goesAs, words: text });
        }
      };
      if (!text) throw new Error("what you were sending changed before its turn came");
      if (to.address && pinned) keep({ words: text });
      if (to.address) {
        const { address, name } = to,
          chat = await pressedFor;
        keep({ goesTo: { address, name, chat } });
        const shorter = () => leaveLongest([{ list: comments }], list.length, left);
        await deliver({ address, chat, shorter }, textNow, cx, (until) => keep({ until }));
      } else cx.write_to_clipboard(text);
    } catch (e) {
      back = true;
      told.going = false;
      await (shown ?? drawn);
      this.pressing.delete(from.key);
      over(() => ({}));
      if (this.told === told) this.told = null;
      const failed = {
        key: doc.key,
        keys: Object.keys(goesAs),
        to: called(to.name, to.address),
        why: e?.message ?? String(e),
        text: `Couldn't send to ${called(to.name, to.address)}: ${e?.message ?? e}. Your ${list.length ? `answers${comments.length ? " and comments" : ""}` : "comments"} are still here.`,
      };
      // One that may have arrived is kept, for every page and for the Sends that wait. The row shows none of it itself either way.
      if (e?.maybe || (again && !this.pane()))
        lostTo(whereNow(doc), failed.keys, { to: failed.to, maybe: Boolean(e?.maybe), by: "slow" });
      else this.failures.set(whereNow(doc).key, failed);
      followSends(true);
      ends();
      this.cameBack?.(whereNow(doc), failed);
      return null;
    }
    const gone = {
      to,
      said: list.map((q) => ({
        letter: went[q.key].pick,
        words: plain(q.options.find((o) => o.letter === went[q.key].pick)?.label.text ?? "").replace(/\.$/, ""),
      })),
    };
    // They have gone, so nothing past here can say they didn't.
    try {
      await drawn;
      // Read before it's said, so what's sent, done and told is one draw. The session may have added a question meanwhile, so
      // only a doc that's still as it was read is marked done at once.
      const known = list.length ? await stillAsRead(doc) : null;
      const at = Date.now(),
        places = sentAs(doc, id).map(({ key }) => key);
      for (const key of places) commentsWent({ key }, comments, { at, to: to.address, copied: !to.address });
      over((place) => {
        const now = place.key === doc.key ? this.said(doc) : answersTo(place).said;
        const sent = Object.fromEntries(list.map((q) => [q.key, asSent(q, at)])),
          same = unchanged(went, now);
        return {
          said: {
            ...answersTo(place).said,
            ...Object.fromEntries(
              list
                .map((q) => [q.key, same(q) ? sent[q.key] : landed(now[q.key], went[q.key], sent[q.key], began)])
                .filter(([, answer]) => answer),
            ),
          },
        };
      });
      // At once, since the tab can be closed from here on, and that would end this.
      const path = known?.path ?? (places.at(-1) ?? doc.key).replace(/^~(?=\/)/, slash(home()));
      const logged = list.length
        ? logDecision(list, went, {
            by: (to.instead ? asker(doc).name : to.name) ?? "",
            to: to.address,
            path,
            instead: to.instead,
          })
        : null;
      // One that was held can't tell whose turn began meanwhile: that can be about what they typed there.
      Object.assign(told, { at, going: false, turn: isLate(began) ? null : turn });
      if (list.length && known?.key === doc.key) settle(known);
      if (left.size) {
        const toName = called(to.name, to.address),
          why = longFailure(left.size);
        this.failures.set(whereNow(doc).key, {
          key: doc.key,
          keys: [...left],
          to: toName,
          why,
          text: `Sent the rest to ${toName}, but ${why}. ${left.size === 1 ? "It's" : "They're"} still here.`,
        });
        if (this.told === told) this.told = null;
      } else if (to.address && list.length && !needsYou(known ?? doc, state())) {
        told.text = `All sent to ${called(to.name, to.address)}`;
        if (list.length > 1 && this.told === told) this.shine.starts(); // The bar may be about a later send by now.
      }
      shown ??= shows();
      cx.notify();
      if (!list.length) {
        await shown;
        ends();
        return gone;
      } // Comments answer nothing, so the doc asks what it did.
      // The rest draws the page again, so it waits until that has played.
      await shown;
      for (const key of places) tellRow(key);
      let now = null;
      try {
        for (const key of places) now = (await this.latest(key, cx)) ?? now;
        settle(now);
      } catch (e) {
        console.log(`tc-docs: couldn't mark ${doc.key} answered: ${e?.message ?? e}`);
      }
      await logged;
    } catch (e) {
      console.log(`tc-docs: the answers went, but not everything after: ${e?.message ?? e}`);
    }
    ends();
    return gone;
  }
  // An answer already sent, open again to change and send once more.
  change(doc, q) {
    const { pick, note, sent, copied } = answersTo(doc).said[q.key];
    this.unfolded.delete(this.noteKey(doc, q));
    keepAnswers(doc, {
      said: {
        ...answersTo(doc).said,
        [q.key]: {
          pick,
          note,
          read: readInDoc(asSidebar(q)),
          asked: this.about(doc, q),
          corrects: { sent, note, copied },
        },
      },
    });
  }

  // ---- drawing

  // The question whose choices block `index` is one of, and which choice it is.
  at(doc, index, shown = this.shown(doc)) {
    if (!choiceAtPart.has(shown))
      choiceAtPart.set(
        shown,
        new Map(shown.flatMap((question) => question.options.map((o, nth) => [o.at, { question, nth }]))),
      );
    return choiceAtPart.get(shown).get(index) ?? null;
  }

  // The block with the note box being typed in, which is the question's last choice, or -1.
  // One that went can still have the keyboard, and nothing is typed in it any more.
  typingAt(doc) {
    return (
      questionsIn(doc)
        .find((q) => this.notes.get(this.noteKey(doc, q))?.focused && !this.asDrawn(doc)[q.key]?.sent)
        ?.options.at(-1).at ?? -1
    );
  }

  // An answered question is one line with what was picked, and a click shows its choices again.
  // Its first choice draws the line, and the others draw nothing.
  folded(doc, q) {
    return Boolean(this.asDrawn(doc)[q.key]?.sent) && !this.unfolded.has(this.noteKey(doc, q));
  }
  // While they move, the picked one grows out of this line or shrinks back to it, and `bar` is the part over it that comes
  // in to hide them.
  line(t, doc, q, width, bar = null) {
    const key = this.noteKey(doc, q),
      answer = this.asDrawn(doc)[q.key],
      open = this.unfolded.has(key),
      option = q.options.find((o) => o.letter === answer.pick);
    // Open, the picked choice below has all of it.
    const below = Boolean(option) && (open || Boolean(bar)),
      named = Boolean(option?.label.text),
      [says] = saysOf(option, answer);
    const inside = (el) =>
      below
        ? (bar?.inside(el) ?? el)
        : t.motion instanceof Motion
          ? t.motion.measures(lineId(q, option, answer, width))(el)
          : el;
    return (below && bar ? bar.box : (el) => el)(
      lit(t, `answered-${q.key}`, h_flex(), { radius: lookOf(t).box })
        .w_full()
        .items_start()
        .line_height(BODY_TALL)
        .rounded(lookOf(t).box)
        .child(edge(lookOf(t).box, below ? t.border : `${t.foreground}90`))
        .when(!below, (e) => e.bg(pickedFill(t, true)))
        .cursor_pointer()
        .on_click((_e, cx) => {
          if (open) this.unfolded.delete(key);
          else this.unfolded.add(key);
          cx.notify();
        })
        // Their own words show whole, under the pick they came with.
        .child(
          inside(h_flex())
            .flex_1()
            .min_w(0)
            .px(distance.box)
            .py(distance.blocks)
            .gap(LETTER_GAP)
            .items_start()
            .when(below, (e) =>
              e
                .child(
                  div()
                    .flex_1()
                    .min_w(0)
                    .text_size(typeSize.ui)
                    .line_height(LINE_TALL)
                    .map(textStyle.button)
                    .text_color(t.muted)
                    .child("Hide the other choices"),
                )
                .children(this.changes(t, doc, q)),
            )
            .when(!below, (e) =>
              e.children(option ? [this.letter(t, q, option, true)] : []).child(
                v_flex()
                  .flex_1()
                  .min_w(0)
                  .gap(distance.set)
                  .child(div().text_color(t.foreground).when(named, textStyle.emphasis).child(pretty(says)))
                  .child(this.foot(t, doc, q, option, answer)),
              ),
            ),
        ),
    );
  }
  // What's under the name of what was picked: when it went, the way to change it, and your own words with it.
  foot(t, doc, q, option, answer) {
    return v_flex()
      .gap(distance.set)
      .child(
        h_flex()
          .gap(distance.blocks)
          .items_center()
          .child(
            div()
              .flex_1()
              .min_w(0)
              .child(this.went(t, { ...answer, sent: answer.sent ?? Date.now() }, this.check(t, q))),
          )
          .children(answer.sent ? this.changes(t, doc, q) : []),
      )
      .children(
        saysOf(option, answer)
          .slice(1)
          .map((words) => div().text_color(t.foreground).child(pretty(words))),
      );
  }
  // Not while it's on its way, since what arrives then would be another answer than the one that shows.
  changes(t, doc, q) {
    return !needsYou(doc, state()) || !answersTo(doc).said[q.key]?.sent
      ? []
      : [
          lit(t, `change-${q.key}`, h_flex(), { radius: nested(lookOf(t).box, 8), color: t.selected })
            .cursor_pointer()
            .flex_none()
            .h(28)
            .px(distance.side)
            .my(-4) // 28 tall in a line of 20.
            .mr(-6) // Its words end near the box's own.
            .items_center()
            .text_size(typeSize.ui)
            .line_height(LINE_TALL)
            .map(textStyle.button)
            .text_color(t.muted)
            .hover((s) => s.text_color(t.foreground))
            .on_click((_e, cx) => {
              cx.stop_propagation();
              this.change(doc, q);
              cx.notify();
            })
            .child("Change"),
        ];
  }
  // How tall that line is, for the picked choice to end at. One not drawn yet is counted from its words.
  lineTall(t, doc, q, width) {
    const answer = answersTo(doc).said[q.key] ?? {},
      option = q.options.find((o) => o.letter === answer.pick),
      room = width - 28 - (option ? LETTER.box + LETTER_GAP : 0);
    return (
      t.motion?.sizes.get(lineId(q, option, answer, width)) ??
      saysOf(option, answer).reduce(
        (sum, words) =>
          sum +
          2 +
          24 *
            words
              .split("\n")
              .reduce((lines, line) => lines + Math.max(1, Math.ceil(textPx(line, typeSize.body) / room)), 0),
        43.5,
      )
    );
  }
  // Green, as a sent answer is in the Inbox. With the letter and the words over it, it says what was picked and that it went.
  check(t, q) {
    return checkOver(t, `check-${q.key}`, null, true, CHECK);
  }
  // `lead` is what stands before when it went.
  went(t, answer, lead) {
    const late = Boolean(answer.going) && isLate(answer.sent); // Then the bar says so.
    return h_flex()
      .gap(distance.icon)
      .items_center()
      .text_size(typeSize.ui)
      .line_height(LINE_TALL)
      .map(textStyle.label)
      .text_color(t.foreground)
      .child(late ? svg(CLOCK).size(ICON).flex_none().text_color(t.muted) : lead)
      .child(
        div()
          .text_color(t.muted)
          .child(late ? "On its way" : `${answer.copied ? "Copied" : "Sent"} ${whenIn(answer.sent)}`),
      );
  }

  // In front of the choice's words, level with their first line. It stays once it's sent, since what you picked is still "B".
  letter(t, q, option, on) {
    return letterAt(24, letterBox(t, `letter-${q.key}-${option.letter}`, option.letter, on));
  }

  // Its choices fold away as it's sent, and open and close with a click on its line. `near(i)` says whether a block is
  // near the view: a question that isn't only changes, since nobody would see it move.
  foldChanged(doc, asks, motion, near, cx) {
    const was = this.choices?.key === doc.key ? this.choices.now : null;
    // What the sidebar sends is drawn open once more too, for its choices to close from.
    for (const q of asks) {
      const id = this.noteKey(doc, q);
      if (!goingSince(doc, q.key)) this.closed.delete(id);
      else if (!this.closed.has(id)) {
        this.closed.add(id);
        if (was?.get(q.key)?.sent === false && !this.outgoing.has(doc.key)) {
          this.closing.add(id);
          cx.timer.after(2 * NEXT, (cx) => {
            this.closing.delete(id);
            cx.notify();
          });
        }
      }
    }
    const seen = this.asDrawn(doc),
      now = new Map(asks.map((q) => [q.key, { shut: this.folded(doc, q), sent: Boolean(seen[q.key]?.sent) }]));
    this.choices = { key: doc.key, now };
    const going = new Set(asks.filter((q) => this.holdsOpen(doc, q)).map((q) => q.key));
    for (const q of asks) {
      const { shut } = now.get(q.key),
        before = was?.get(q.key),
        first = q.options[0].at,
        all = Array.from({ length: q.options.at(-1).at - first + 1 }, (_, i) => first + i);
      const parts = [
        choicesOf(doc, q),
        ...all.filter((at) => !q.options.some((o) => o.at === at)).map((at) => choiceAt(doc, at)),
      ]; // With a picture between two of them.
      if (before && before.shut !== shut && all.some(near)) {
        // Sent just now, they had no line over them yet, and a note under them.
        if (shut && !before.sent) this.justSent.add(q.key);
        else this.justSent.delete(q.key);
        for (const id of parts) motion.fold(id, !shut, cx);
      } else if (going.has(q.key)) {
        this.justSent.add(q.key);
        for (const id of parts) motion.ready(id);
      } else for (const id of parts) motion.stays(id);
    }
  }

  // A choice as a card. `marks` are [from, to, color] in the block's own source.
  // `part` is how it's moving, from Motion.
  // `noteOn(name, inset, page)` is what stands beside its words, for `was` of softly, and its `weave(text, marks)` puts what they were before in them.
  card(
    /** @type {Drawn} */ theme,
    doc,
    { question: q, nth, fresh = false, isNew = false, isWet = true },
    id,
    marks,
    onLink,
    part,
    width,
    noteOn = (_name, _inset, _page) => null,
  ) {
    const answer = this.asDrawn(doc)[q.key] ?? {},
      option = q.options[nth],
      on = answer.pick === option.letter,
      open = !answer.sent && !answer.going && !this.blocked(doc) && !this.holdsOpen(doc, q);
    // On its way to the line it closes to: what's under its name changes places with what became of it.
    const leaves = theme.motion?.folds.has(choicesOf(doc, q)) && this.justSent.has(q.key);
    // One you didn't take, once your answer is sent.
    const t = answer.sent && !on && !leaves ? stepsBack(theme) : theme;
    const named = Boolean(option.label.text),
      dead = this.dead?.of(doc);
    const {
        card: own,
        marks: { pane: blue },
      } = lookOf(t),
      face = fresh ? blue : own,
      fill = pickedFill(t, answer.sent);
    const words = (part, name) => {
      const note = noteOn(name, 14 + LETTER.box + LETTER_GAP, on ? seenOver(face, fill) : face),
        its = marks.flatMap(([from, to, color, look]) => {
          // Words that only went are right after the one before them.
          const at = part.range(from === to ? from - 1 : from, to),
            // What runs on from the name has said there what stood in its place.
            isOn = name === "body" && named && Boolean(option.label.range(from, to)),
            its = isOn && look?.was ? { ...look, was: "" } : look,
            end = at && Math.min(at[1], part.text.length);
          if (from === to) return at && its?.was ? [[end, end, color, its]] : [];
          return at && at[0] < end ? [[at[0], end, color, its]] : [];
        }),
        said = note?.weave?.(part.text, its) ?? { text: part.text, marks: its },
        drawn = neat(said.text);
      return softly(
        t,
        `${id}-${name}`,
        drawn,
        said.marks,
        { size: typeSize.body, line: 1.5, font: inUi, weight: named && name === "label" ? "emphasis" : null },
        (left, clear) =>
          markdown(`${id}-${name}`, drawn, left, null, clear)
            .on_link_click(onLink)
            // Herdr draws Markdown in the page's own color unless it's given one itself.
            .when(t !== theme, (e) => e.text_color(name === "label" || !named ? t.foreground : t.muted)),
        note,
      )
        .map(
          deadLines(t, `${id}-${name}`, drawn, dead, {
            size: typeSize.body,
            line: 1.5,
            font: inUi,
            weight: named && name === "label" ? "emphasis" : null,
          }),
        )
        .map(linkTips(t, `${id}-${name}`, drawn, saysIn(t, doc, { dead })));
    };
    // A name over its reason ends without the mark that joined them, so "**a. Yes.**", "**a. Yes,** since" and "**a. Yes**" look the same.
    const // One over a picture keeps the full stop of its sentence, but not a colon that led to the picture.
      name = {
        ...option.label,
        text: option.body.text ? asName(option.label.text) : option.label.text.replace(/:$/, ""),
      };
    // Find can land on the word the tag stands for.
    const hit =
      option.tagAt && marks.find(([from, to, , look]) => look?.found && from < option.tagAt[1] && to > option.tagAt[0]);
    // It came to this choice, or went from it, since the doc was read.
    const moved = marks.find(([, , , look]) => look?.advice)?.[3],
      given = moved?.advice === "given" && moved;
    const tag = () =>
      div()
        .flex_none()
        .mt(2) // Down onto the choice's line of letters.
        .rounded(4)
        .when(Boolean(given), (e) =>
          e
            .px(distance.near)
            .mx(-distance.near)
            .bg(given.wet ? given.strong : given.fill),
        )
        .when(Boolean(hit), (e) => e.bg(hit[2]))
        .text_size(typeSize.ui)
        .line_height(LINE_TALL)
        .map(textStyle.label)
        .text_color(given ? t.foreground : t.muted)
        .child(RECOMMENDED);
    const untag = () =>
      oldLabel(t, `${id}-was-tag`, RECOMMENDED)
        .flex_none()
        .mt(2) // Down onto the choice's line of letters.
        .text_size(typeSize.ui)
        .line_height(LINE_TALL)
        .text_color(t.muted);
    // It comes right after the choice's name, or goes below a name it won't fit beside.
    const tagged = option.recommended && (!(on && answer.sent) || leaves || Boolean(hit)),
      untagged = !tagged && moved?.advice === "gone",
      tags = [isNew && (!answer.sent || leaves) && "New", (tagged || untagged) && RECOMMENDED].filter(Boolean);
    const below =
      tags.length > 0 &&
      textPx(plain((named ? name : option.body).text), typeSize.body) >
        width -
          2 * 14 -
          LETTER.box -
          LETTER_GAP -
          tags.reduce((sum, words) => sum + distance.next + textPx(words, typeSize.ui), 0);
    // A blue card alone among gray ones could pass for the picked one, so it says what the blue means.
    const withTags = (el) =>
      el
        .when(tags[0] === "New", (e) =>
          e.child(
            div()
              .flex_none()
              .mt(2) // Down onto the choice's line of letters.
              .text_size(typeSize.ui)
              .line_height(LINE_TALL)
              .map(textStyle.label)
              .text_color(isWet ? t.unread_words : t.dim)
              .child("New"),
          ),
        )
        .when(tagged, (e) => e.child(tag()))
        .when(untagged, (e) => e.child(untag()));
    const tagRow = () => withTags(h_flex().flex_none().gap(distance.next));
    const spot = `choice-${q.key}-${option.letter}`;
    const card = optionRow(t, spot, { on, open, part, face: on && answer.sent ? NO_FILL : face, fill })
      .when(open, (e) =>
        e.on_click((_e, cx) => {
          this.pick(doc, q, option.letter);
          this.took?.(option.at, cx);
          cx.notify();
        }),
      )
      .child(
        part
          .inside(h_flex())
          .flex_1()
          .min_w(0)
          .px(distance.box)
          .py(distance.blocks)
          .gap(LETTER_GAP)
          .items_start()
          .child(this.letter(t, q, option, on))
          .child(
            v_flex()
              .flex_1()
              .min_w(0)
              .gap(distance.set)
              .line_height(BODY_TALL)
              .children(
                choiceLines(
                  {
                    names: [
                      div()
                        .text_color(t.foreground)
                        .when(named, textStyle.emphasis)
                        .child(named ? words(name, "label") : words(option.body, "body")),
                    ],
                    below,
                    tag: below
                      ? (on ? part.fades(part.gap(22, "tag")) : div().h(22)).overflow_hidden().child(tagRow())
                      : tags.length
                        ? (on ? part.fades(tagRow()) : tagRow()).id(`${spot}-tag`)
                        : null,
                    reasons: [
                      div()
                        .relative()
                        .when(named && Boolean(option.body.text), (e) =>
                          e.child(
                            (on ? part.fades(div()) : div())
                              .id(`${spot}-more`)
                              .child(words(option.body, "body").text_color(t.muted)),
                          ),
                        )
                        .when(on && leaves, (e) =>
                          e.child(
                            part
                              .comes(div())
                              .id(`${spot}-went`)
                              .absolute()
                              .top(0)
                              .left(0)
                              .right(0)
                              .child(this.foot(t, doc, q, option, answer)),
                          ),
                        ),
                    ],
                  },
                  (name, tag) => h_flex().gap(distance.next).items_start().child(name.min_w(0)).child(tag),
                ),
              )
              .when(on && Boolean(answer.sent) && !leaves, (e) => e.child(this.went(t, answer, this.check(t, q))))
              .when(on && Boolean(answer.sent) && !leaves && Boolean(answer.note?.trim()), (e) =>
                e.child(
                  div()
                    .mt(distance.ends)
                    .text_color(t.foreground)
                    .child(pretty(`Your note: ${answer.note.trim()}`)),
                ),
              ),
          ),
      );
    // The picked one stays, all but what's under its name, since it's the line they fold to.
    return (on ? div() : part.fades(div())).id(`${spot}-comes`).w_full().child(card);
  }

  // What you wrote or picked for a question the doc no longer asks that way, still to send, and what you just dismissed of it.
  leftover(t, doc, q, shows = (_one) => true) {
    const left = leftFor(doc, q).filter(shows),
      dropped = leftFor(doc, q, Object.fromEntries(this.dropped.map((one) => [one.key, one.answer]))).filter(shows);
    return [
      left.length > 0 &&
        v_flex()
          .id(`left-${q.key}`)
          .px(distance.box - 1)
          .pt(distance.near)
          .gap(distance.next)
          .line_height(BODY_TALL)
          .children(
            left.map((one) =>
              v_flex()
                .gap(distance.set)
                .child(
                  div()
                    .text_size(typeSize.ui)
                    .line_height(LINE_TALL)
                    .map(textStyle.label)
                    .text_color(t.muted)
                    .child(`Not sent, ${one.from}`),
                )
                .children(
                  [one.pick, one.answer.note?.trim()]
                    .filter(Boolean)
                    .map((words) => div().text_color(t.foreground).child(pretty(words))),
                )
                .child(
                  h_flex()
                    .pt(distance.near)
                    .gap(distance.next)
                    .when(one.own && Boolean(one.answer.note?.trim()), (e) =>
                      e.child(
                        textButton(`use-${one.key}`, "Use", t, () => this.use(doc, q, one)).map(
                          tipOn(t, `use-${one.key}`, "Put it in the note below"),
                        ),
                      ),
                    )
                    .child(textButton(`drop-${one.key}`, "Dismiss", t, () => this.drop(doc, one))),
                ),
            ),
          ),
      ...dropped.map((one) =>
        h_flex()
          .id(`dropped-${one.key}`)
          .px(distance.box - 1)
          .pt(distance.near)
          .gap(distance.icon)
          .items_center()
          .line_height(WORDS_TALL)
          .text_size(typeSize.ui)
          .map(textStyle.label)
          .text_color(t.muted)
          .child("Answer dismissed")
          .child(textButton(`restore-${one.key}`, "Undo", t, () => this.restore(doc, one))),
      ),
    ].filter(Boolean);
  }
  // Under an answered question only what was for one that's gone, since then no open one is left for it to stand under.
  leftUnder(t, doc, q) {
    return this.asking(doc) ? this.leftover(t, doc, q, (one) => !one.own) : [];
  }

  // The arrow is the bar's Send only when the field is all it would send. Recheck at the press:
  // a pick, a comment or a new recipient can have arrived since this row was drawn.
  fieldTarget(doc, q) {
    if (this.blocked(doc) || !this.asking(doc)) return null;
    // An edit in a different window can still be hidden behind the sent
    // version here. The field arrow takes just its answer in that case.
    const { box } = this.comments;
    for (const comment of this.comments.waiting(doc)) {
      if (box?.id !== comment.id || !commentsOn(doc).list.some((c) => c.id === box.id && c.sent && c.text === box.text))
        return null;
    }
    const waiting = this.waiting(doc);
    if (waiting.length !== 1 || waiting[0].key !== q.key || this.seen(doc)[q.key]?.pick) return null;
    const to = sendsTo(doc);
    return to.address ? to : null;
  }
  note(t, doc, q, here, send, onward) {
    const note = this.notes.get(this.noteKey(doc, q)),
      drawn = this.asDrawn(doc)[q.key];
    const { corner, field, fieldLine, fieldLineOver } = lookOf(t);
    const lacks = this.lacks === this.noteKey(doc, q) && !isAnswered(this.seen(doc)[q.key]);
    const hint = lacks ? (q.options.length ? PICK_FIRST : WRITE_FIRST) : drawn?.pick ? NOTE : OWN,
      filled = !drawn?.going && !drawn?.pick && note?.input.value().trim(),
      to = filled && here() && this.fieldTarget(doc, q),
      next = to && onward(),
      target = to && `Send to ${called(to.name, to.address)}`;
    const box = h_flex()
      .id(`note-${q.key}`)
      .w_full()
      .min_h(38)
      .px(distance.box - 1)
      .py(distance.next)
      .items_start()
      .gap(LETTER_GAP)
      .rounded(corner)
      .border_1()
      .border_color(lacks ? t.wrong : note?.focused ? t.focus : fieldLine)
      .bg(field)
      .when(!drawn?.going, (e) => e.cursor_text())
      .when(!note?.focused && !drawn?.going && !lacks, (e) => e.hover((s) => s.border_color(fieldLineOver)))
      .child(pencil(t, LETTER.box, 20, note?.focused));
    const last = drawn?.out ? drawn.told : lastSaidOf(answersTo(doc).said, q.key, q.id);
    // To say why the button that takes the others' recommended choices leaves this one.
    const leaves = leavesOut(questionsIn(doc)).includes(q) && !drawn?.going && !drawn?.sent;
    // What you said last time, as a sent answer reads, so an empty box doesn't look like a note that got lost.
    return v_flex()
      .gap(distance.next)
      .when(leaves, (e) =>
        e.child(
          div()
            .id(`own-${q.key}`)
            .px(distance.box - 1)
            .pt(distance.near)
            .text_size(typeSize.ui)
            .line_height(LINE_TALL)
            .text_color(t.muted)
            .opacity(isAnswered(this.seen(doc)[q.key]) ? 0 : 1) // It keeps its room, so a pick moves nothing.
            .child(OWN_ANSWER),
        ),
      )
      .when(Boolean(last), (e) =>
        e.child(
          v_flex()
            .id(`told-${q.key}`)
            .px(distance.box - 1)
            .pt(distance.near)
            .gap(distance.set)
            .line_height(BODY_TALL)
            .child(
              drawn?.out && !drawn.copied
                ? h_flex()
                    .gap(distance.icon)
                    .text_size(typeSize.ui)
                    .line_height(LINE_TALL)
                    .map(textStyle.label)
                    .text_color(t.foreground)
                    .child(`With ${this.holder(doc, drawn)}`)
                    .child(
                      div()
                        .text_color(t.muted)
                        .child(`since ${whenIn(last.at)}`),
                    )
                : this.went(t, { sent: last.at, copied: drawn?.copied }, "Your last note"),
            )
            .child(div().text_color(t.foreground).child(pretty(last.text))),
        ),
      )
      .children(this.leftover(t, doc, q))
      .child(
        // Its words are over it from the press, so until they have gone it's empty and takes none.
        box
          .when(Boolean(note) && !drawn?.going, (el) => el.on_click(() => note.input.focus()))
          .child(
            div()
              .relative()
              .flex_1()
              .min_w(0)
              .min_h(20)
              .text_size(typeSize.lead)
              .line_height(LINE_TALL)
              .when(drawn?.going || !note?.input.value(), (el) =>
                el.child(
                  div()
                    .id(`hint-${q.key}`)
                    .absolute()
                    .inset_0()
                    .truncate()
                    .text_color(lacks ? t.foreground : t.muted)
                    .child(hint),
                ),
              )
              .when(Boolean(note) && !drawn?.going, (el) =>
                el.child(
                  Textarea.new(note.input)
                    .w_full()
                    .text_size(typeSize.lead)
                    .line_height(LINE_TALL)
                    .text_color(t.foreground),
                ),
              ),
          )
          .child(
            fieldSend(
              t,
              `note-send-${q.key}`,
              20,
              13,
              to
                ? (cx, e) => {
                    if (!here() || this.fieldTarget(doc, q)?.address !== to.address) return false;
                    return send(cx, e, { key: q.key, address: to.address, note: note.input.value() });
                  }
                : null,
              next ? `${target}, then open “${next.title}”` : target,
              false,
              doc.key,
            ),
          ),
      );
  }

  copyOf(src, doc, cx) {
    return copyImage(src, doc.path, (ms) => cx.sleep(ms));
  }
  // The same Send in an enlarged picture's bar, for the comments written there. It goes with what's picked in the doc, as the doc's
  // own does, and its tooltip says so. `just` gives the keys of the only answers that may go along, as `send` has it, and is asked again at the press.
  // Null while there's nothing to send, since most pictures are only looked at: the bar gets it with the first comment.
  // `writes` is while a box over the picture is open, whose own button is the loud one then. `then` hears who it went to, once it's there.
  sendOver(t, doc, writes = false, just = () => null, then = null) {
    const to = sendsTo(doc),
      who = called(to.name, to.address),
      waiting = this.comments.waiting(doc),
      comments = waiting.length,
      may = just(),
      picks = this.asking(doc) ? this.waiting(doc).filter(({ key }) => !may || may.includes(key)) : [],
      sending = this.blocked(doc),
      ready = !sending && comments > 0;
    const what = [comments && count(comments, "comment"), picks.length && count(picks.length, "answer")]
        .filter(Boolean)
        .join(" and "),
      verb = to.address ? "Send" : "Copy",
      many = comments + picks.length, // Its width never changes, so what each number is stays in the tooltip.
      label = to.address ? (many > 1 ? `${verb} ${many}` : verb) : "Copy comments",
      done = this.told?.key === doc.key && !comments,
      late = done && waitsThere(this.told),
      slow = done && isSlow(this.told);
    if (!ready && !sending && !done) return null;
    const says = sending ? "Sending…" : done ? (this.told.to.address ? "Sent" : "Copied") : label,
      press = (cx) =>
        cx.spawn(async (cx) => {
          // A later pick can't join a button that didn't count it. Setting one aside can still take it out.
          const now = just();
          const allowed = may ? picks.map(({ key }) => key).filter((key) => !now || now.includes(key)) : now;
          const gone = await this.send(doc, cx, { just: allowed, counted: new Set(waiting.map((c) => c.id)) });
          if (gone) then?.(gone.to);
        });
    return (
      ready && writes
        ? textButton("zoomed-send", says, t, press, null, false, false, floatCorner(t)).px(0).justify_center()
        : solidButton("zoomed-send", says, t, press, sending ? BUSY : done, false, floatCorner(t))
    )
      .w(to.address ? SEND_OVER : COPY_OVER)
      .map(
        tipOn(
          t,
          "zoomed-send",
          ready
            ? `${writes && this.comments.input.value().trim() ? "Add this and " + verb.toLowerCase() : verb} ${what}${to.address ? ` to ${who}` : ""}`
            : late
              ? { title: waitsIn(who), under: heldTip() }
              : slow
                ? onItsWay(who)
                : null,
          tipNaming(t, [{ name: who, app: programAt(to.address) }]),
        ),
      );
  }
  failedOn(doc) {
    const failed = this.failures.get(doc.key),
      isLeft = (key) =>
        this.waiting(doc).some((q) => q.key === key) || this.comments.waiting(doc).some((c) => wayOf(c) === key);
    return this.lostOn(doc, failed?.keys.some(isLeft) ? failed.text : null); // Or it went another way since.
  }
  // Only while some of it is still here to send. `why` is what a later send ran into.
  lostOn(doc, why = null) {
    const { lost, said } = answersTo(doc);
    if (!lost) return why;
    const answers = needsYou(doc, state())
        ? questionsIn(doc)
            .filter(({ key }) => isAnswered(said[key]) && !said[key].sent)
            .map(({ key }) => key)
        : [],
      words = this.comments
        .all(doc)
        .filter((c) => !c.sent)
        .map(wayOf);
    return saysOfLost(
      [...answers, ...words].filter((one) => lost[one] && !this.since(doc, one)).map((one) => lost[one]),
      why,
    );
  }

  // Whether the bar has anything of theirs in it.
  shows(doc) {
    return (
      this.told?.key === doc.key ||
      (questionsIn(doc).length > 0 && this.asking(doc)) ||
      this.comments.waiting(doc).length > 0
    );
  }
  // Its rows in the bar that floats over the page, as { rows, wide, steps }, or null with nothing to say. It stays after everything
  // is sent, to say so, until the doc is left. `room` is how wide a row can be. The words and the buttons share a row while
  // they fit. Else the session's name gives way in a short pane and goes on the button's tooltip, and in any other the words
  // go over the buttons. `arrows` are the two that step through the questions, or null, and lead the words. The count stays how
  // many are answered as they step: that's what is left to do, and the page shows which one they're at. A short pane leaves
  // the arrows out before it gives up its one row, and so does one too narrow for them beside the count. `steps` says
  // whether they're there. `tools` are the buttons that lead the bar, as { el, wide }, at the start of its first row of buttons. They're left
  // out where that row has no room for them, or a short pane would need a second one, and `led` says whether they're there.
  // `tour` is where the walk through every question is while it's at one of this doc's, as { nth, of, skip, aside } (shared/tour.js), with `may`,
  // the keys of the answers that may go.
  // `onward` gives the doc that Send goes on to once every question has an answer, as { title, under }, or null on the last one, and `send` is what
  // a press does. The button is as wide as the longer of what it says, so a pick moves nothing.
  bar(
    t,
    doc,
    {
      room,
      short,
      tools = null,
      arrows = null,
      missing = null, // What Send does while nothing is picked: goes to the question and says so there.
      next = /** @returns {{ el?: import("gpui-kit").NativeElement, wide?: number, last?: boolean }} */ (_room) => ({}),
      leave = (_answered) => null,
      onward = () => null,
      send = (cx, _e) => cx.spawn((cx) => this.send(doc, cx)),
      closed = null,
      tour = null,
    },
    button,
  ) {
    if (!this.shows(doc)) return null;
    const questions = questionsIn(doc),
      asks = questions.length > 0 && this.asking(doc),
      told = this.told?.key === doc.key ? this.told : null,
      late = waitsThere(told),
      slow = isSlow(told) && !late,
      comments = this.comments.waiting(doc).length;
    const words = (el) =>
      el.px(FLOAT_WORDS).flex_none().whitespace_nowrap().map(textStyle.button).text_color(t.foreground);
    const leads = (on, row) =>
      on ? floatRow().w_full().child(tools.el).child(floatRule(t)).child(row.flex_1()) : row.w_full();
    // Once all of it has gone, the way on to the next doc that needs you, or Close (`leave`) where there's none. It says one thing at a
    // time: that it was sent, and then, in the same room, that the session has begun on it.
    if (!asks && !comments) {
      const its = told.to?.address
          ? [{ name: called(told.to.name, told.to.address), app: programAt(told.to.address) }]
          : [],
        there = late ? [goingTo("answer-told", told.to.name, told.to.address)] : [],
        px = (words) => namedPx(words, its) + ICON + 6 + 2 * FLOAT_WORDS,
        says = late
          ? (bothFailed(told.to.address, told.at, its[0].name) ?? waitsIn(its[0].name))
          : slow
            ? onItsWay(its[0].name)
            : begun(told)
              ? `${its[0].name} is on it`
              : told.text,
        when = late || slow ? "" : begun(told) ? `, sent at ${clock(told.at)}` : ` at ${clock(told.at)}`,
        // Pick the row once for both receipts. The bar itself holds its width under the pointer.
        least =
          late || slow || told.turn == null
            ? 0
            : Math.max(
                px(`${told.text} at ${clock(told.at)}`),
                px(`${its[0].name} is on it, sent at ${clock(told.at)}`),
              ),
        both = late ? bothPx() + FLOAT_GAP : 0,
        led = Boolean(tools) && Math.max(px(says + when), least) + both + tools.wide <= room,
        free = room - both - (led ? tools.wide : 0),
        way = told.went ? next(Math.max(free - px(says + when) - FLOAT_GAP, NEXT_LEAST)) : {},
        leaves = !way.el && !(told.going && told.went) ? leave(told.went) : null, // Answers can come back, and only a comment leaves Close as it was.
        on = leaves ?? (way.el && !(late && px(says) + FLOAT_GAP + way.wide > free) ? way : null);
      const most = free - (on ? on.wide + FLOAT_GAP : 0),
        after = when + (way.last && !leaves && !late && !slow ? ". No other doc needs you." : ""),
        whole = says + after,
        full = Math.max(px(whole), least),
        wide = Math.min(full, most);
      return {
        wide: wide + both + (on ? on.wide + FLOAT_GAP : 0),
        led,
        one: true,
        rows: [
          leads(
            led,
            floatRow()
              .justify_between()
              .child(
                words(h_flex())
                  .id("answer-told")
                  .h(ROW)
                  .max_w(most)
                  .gap(distance.icon)
                  .items_center()
                  .child(
                    late || slow
                      ? svg(CLOCK).size(ICON).flex_none().text_color(t.muted)
                      : div()
                          .relative()
                          .size(ICON)
                          .flex_none()
                          .children(this.shine.draw(t, "told", ICON / 2, ICON / 2, t.motion?.cx))
                          .child(checkOver(t, "told", null, t.motion?.here("told") ?? true)),
                  )
                  .child(
                    px(whole) > most
                      ? h_flex()
                          .min_w(0)
                          .children(naming(t, whole, late ? there : its))
                      : h_flex()
                          .children(naming(t, says, late ? there : its))
                          .child(
                            h_flex()
                              .whitespace_nowrap()
                              .map(textStyle.detail)
                              .text_color(t.muted)
                              .children(naming(t, after, its)),
                          ),
                  )
                  .when(late || px(whole) > most, (e) => e.map(tipOn(t, "answer-told", late ? heldTip() : whole))),
              )
              .child(
                h_flex()
                  .flex_none()
                  .gap(FLOAT_GAP)
                  .children([late && bothButton(t, "answer-both", told.to.address, told.at), on?.el].filter(Boolean)),
              ),
          ).id("answer-bar"),
        ],
      };
    }
    const said = this.seen(doc);
    this.barSaid = { key: doc.key, said: { ...said }, may: tour?.may ? new Set(tour.may) : null };
    const asked = askedIn(doc, said),
      answered = asked.filter((q) => isAnswered(said[q.key])).length,
      sent = asked.filter((q) => said[q.key]?.sent).length,
      sending = this.blocked(doc),
      goes = asks ? this.waiting(doc).filter(({ key }) => !tour || tour.may.includes(key)).length : 0,
      picked = goes > 0,
      ready = !sending && (picked || comments > 0);
    const by = asker(doc),
      to = sendsTo(doc),
      who = called(to.name, to.address),
      app = programAt(to.address),
      failed = this.failedOn(doc);
    // The button names who gets these, so only its tooltip says why it isn't the one that wrote the doc.
    const gone =
      !by.address && by.name
        ? `${called(by.name)} has closed${to.instead ? `, so ${who} gets these` : ready ? ", so copy these instead" : ""}`
        : !to.address && ready
          ? "No session to send these to, so copy them"
          : null;
    // Not once it has closed: whoever gets these next isn't the one that stopped.
    const back = by.address ? questions.filter((q) => said[q.key]?.returned) : [];
    const stopped = back.length
      ? `${who} still asks ${back.every((q) => q.id) ? listOf(back.map((q) => q.id)) : "the same"} after your answer.`
      : null;
    // What went wrong or to look out for is on a line above, or on the button in a pane too short for one.
    const rest = (asks && sent === asked.length && leftIn(doc).any ? "Answer the rest in chat." : null) ?? stopped,
      held = late
        ? (bothFailed(told.to.address, told.at, called(told.to.name, told.to.address)) ??
          waitsIn(called(told.to.name, told.to.address)))
        : slow
          ? onItsWay(called(told.to.name, told.to.address))
          : null,
      aside = failed ?? held ?? rest,
      gets = held && !failed ? told.to : to; // Who that names.
    // On the walk the words beside Send say how far you are, so where more goes than the answer it's at, the button says what.
    const stays = Boolean(tour?.ask) && ready && !isAnswered(said[tour.ask.key]),
      tells = Boolean(tour && to.address) && ready && (stays || goes + comments > 1),
      brief = tells ? `Send ${goes + comments}` : "Send"; // Where there's no room for more.
    const counted = (does) =>
        [
          asks && (tour ? saysPlace(tour) : `${answered} of ${asked.length} ${does}`),
          comments && !tells && `${comments} unsent comment${comments === 1 ? "" : "s"}`,
        ].filter(Boolean),
      counts = counted(sent && sent === answered ? "sent" : "answered");
    const on = to.address ? onward() : null, // The next doc, whether or not this one is ready to go on from.
      goesOn = Boolean(on) && (tour ? !stays : this.allAnswered(doc));
    const named = to.address && `Send to ${who}`,
      long = named && textPx(named, TEXT) + iconPx(app) > SEND_MOST - 26,
      name = tells
        ? `Send ${saysWhatGoes(goes, comments)}`
        : goesOn
          ? SEND_ON
          : long
            ? "Send"
            : named || (!comments ? "Copy answers" : picked ? "Copy both" : "Copy comments");
    const alone = leavesOut(questions),
      skips = alone.length > 0,
      theirs = alone.filter((q) => !isAnswered(this.seen(doc)[q.key]));
    const left = this.leftToRecommend(doc).length,
      recommends = asks && !tour && !sending && left > 0,
      takes = questions.filter((q) => !q.alone && q.options.some((o) => o.recommended)).length,
      tookPx = (words) => textPx(words, TEXT) + 22,
      tookWays = useWays(skips ? takes : asked.length, skips),
      // On the walk through them all it's the ways to leave this one for now.
      waysPx = tour && asks ? textPx("Skip", TEXT) + textPx("Set aside", TEXT) + 2 * 22 + FLOAT_GAP : 0,
      // Its room counts from the first question to the last, or the bar would have a row more or less as you pick.
      beforePx = asks && !tour && takes ? tookPx(tookWays[0]) : waysPx;
    const onPx = sendOnPx(),
      wordsPx = (label) =>
        label === named
          ? Math.ceil(textPx("Send", TEXT) * BOLDER) + textPx(` to ${who}`, TEXT) + iconPx(app)
          : Math.ceil(textPx(label, TEXT) * BOLDER) + (goesOn ? 6 + ICON : 0),
      // `cut` is for one with no room, which is as narrow as its words.
      sendPx = (label, cut = false) =>
        Math.max(
          72,
          wordsPx(label) + 26,
          // On the walk it's at least as wide in every doc, so it's where you just pressed it.
          on && !cut && label !== "Send" ? Math.max(onPx, tour ? 0 : wordsPx(long ? "Send" : named) + 26) : 0,
        ),
      sayPx = figuresPx(counted("answered").join(", "), TEXT) + 2 * FLOAT_WORDS,
      px = (label, cut = false) => sendPx(label, cut) + (beforePx ? beforePx + FLOAT_GAP : 0);
    const laid = (ahead) => {
      const stepped = sayPx + STEPS_ROOM - 2 * FLOAT_WORDS,
        over = sayPx + 2 * ROW + 4,
        steps = Boolean(arrows) && ahead + (short ? stepped + px(named ? brief : name, Boolean(named)) : over) <= room,
        lead = ahead + (steps ? stepped : sayPx + FLOAT_GAP);
      const fits = (label, cut = false) => lead + px(label, cut) <= room,
        whole = fits(name),
        cuts = !whole && ((short && fits(brief, true)) || px(name) > room),
        cut = cuts && Boolean(named),
        label = cut ? brief : name,
        one = whole || (short && fits(label, cut));
      return {
        steps,
        label,
        cut,
        one,
        led: ahead > 0,
        wide: one ? lead + px(label, cut) : Math.max(ahead + (steps ? over : sayPx), px(label, cut)),
      };
    };
    const beside = tools && tools.wide + sayPx <= room ? laid(tools.wide) : null,
      { steps, label, cut, one, led, wide } = beside && (beside.one || !short) ? beside : laid(0);
    // Both counts can be wider than a row even with the buttons below. Keep each on its own line then.
    const stacked = counts.length > 1 && sayPx > room,
      together = counts.join(", "),
      count = stacked
        ? v_flex()
            .items_center()
            .children(counts.map((line) => figures(line, TEXT)))
        : figures(together, TEXT),
      drawn = figuresPx(together, TEXT),
      says = (ends) =>
        steps
          ? floatSteps(
              t,
              h_flex()
                .id("answer-counts")
                .when(!ends, (e) => e.justify_end())
                .child(count),
              drawn,
              ...arrows,
              ends,
              true,
            )
          : floatRow()
              .justify_between()
              .child(
                words(h_flex())
                  .id("answer-counts")
                  .when(!ends, (e) => (led ? e.ml_auto().justify_end() : e.flex_1().justify_center()))
                  .child(count),
              )
              .children(ends ? [ends] : []);
    // In a narrow pane the words for all the picks at once get shorter, before the row goes over the bar's edge.
    const way = Math.max(
        0,
        tookWays.findIndex(
          (words, i) => tookPx(words) + FLOAT_GAP + sendPx(label, cut) <= room || i === tookWays.length - 1,
        ),
      ),
      takesAll = useWays(skips ? left : asked.length, skips);
    // The one a press goes to while there's nothing to send: on the walk the one you're at, and else the first that's open.
    const open = tour ? tour.ask : asked.find((q) => !isAnswered(said[q.key]));
    const face = sending
      ? "Sending…"
      : !tour && told && !ready && named && sent && !open
        ? "Sent"
        : label === named
          ? sendWords(t, who, ready || sending || Boolean(open && missing), app)
          : goesOn
            ? h_flex().gap(distance.icon).items_center().child(label).child(onwardArrow())
            : label;
    // What it stands for: on the walk the next question's Send comes right where this one's was, and an answer can change under it.
    const about = JSON.stringify([
      doc.key,
      tour?.ask?.key,
      to.address,
      comments,
      asked.map(({ key }) => [key, said[key]?.pick, said[key]?.sent]),
    ]);
    const go = solidButton(
      "answers-send",
      face,
      t,
      send,
      sending ? BUSY : !ready && (open && missing ? (cx) => missing(open, cx) : true),
      false,
      undefined,
      false,
      about,
      this.sends,
    )
      .min_w(sendPx(label, cut))
      .map(
        tipOn(
          t,
          "answers-send",
          named && (ready || label === brief)
            ? {
                title: goesOn ? `${named}, then open “${on.title}”` : named,
                keys: ready ? sendKeys() : [],
                under: [gone, goesOn && on.under].filter(Boolean),
              }
            : gone,
          tipNaming(
            t,
            [
              { name: who, app },
              { name: called(by.name), app: closed },
            ].filter(({ name }) => name),
          ),
        ),
      );
    const buttons = () =>
      floatRow()
        .justify_end()
        .when(!one, (e) => e.w_full())
        .when(recommends, (e) => e.min_w(tookPx(takesAll[way]) + FLOAT_GAP + sendPx(label, cut)))
        .when(waysPx > 0, (e) =>
          e
            .flex_wrap()
            .child(
              button("skip-question", "Skip", tour.skip)
                .map(tipOn(t, "skip-question", SKIP_TIP))
                .when(!one, (b) => b.flex_1().min_w(tookPx("Skip")).justify_center()),
            )
            .child(
              button("aside-question", "Set aside", tour.aside)
                .map(tipOn(t, "aside-question", ASIDE_TIP))
                .when(!one, (b) => b.flex_1().min_w(tookPx("Set aside")).justify_center()),
            ),
        )
        .when(recommends, (e) =>
          e.child(
            button("recommend", takesAll[way], () => {
              if (!this.meant()) return;
              this.turnedAt = Date.now();
              this.recommend(doc);
            })
              .min_w(tookPx(takesAll[way]))
              .justify_center()
              .when(!one, (b) => b.flex_1())
              .map(
                tipOn(t, "recommend", {
                  title:
                    [way && takesAll[0], theirs.length && ownAnswers(theirs.map(({ id, title }) => id ?? `“${title}”`))]
                      .filter(Boolean)
                      .join(". ") || null,
                  lesson: PICKS_WAIT,
                }),
              ),
          ),
        )
        .child(go.when(!one && !recommends && !waysPx, (e) => e.flex_1().justify_center()));
    return {
      wide,
      steps,
      one,
      led,
      rows: [
        ...(aside
          ? [
              h_flex()
                .id("answer-aside")
                .max_w(Math.min(room, Math.max(wide, ASIDE)))
                .pl(FLOAT_WORDS)
                .pt(distance.near)
                .pb(distance.ends)
                .gap(FLOAT_GAP)
                .items_start()
                .map(textStyle.button)
                .line_height(LINE_TALL)
                .text_color(failed ? t.foreground : t.muted)
                .child(
                  div()
                    .flex_1()
                    .min_w(0)
                    .pr(FLOAT_WORDS)
                    .child(
                      ((words) => (failed ? withSign(t, words) : words))(
                        namedLines(t, aside, [goingTo("answer-aside", gets.name, gets.address)]),
                      ),
                    ),
                )
                .children(late && !failed ? [bothButton(t, "answer-both", told.to.address, told.at)] : []),
            ]
          : []),
        ...(one
          ? [leads(led, says(buttons())).id("answer-bar")]
          : [leads(led, says()).id("answer-says").min_h(ROW).mb(FLOAT_GAP), buttons().id("answer-bar")]),
      ],
    };
  }
}
