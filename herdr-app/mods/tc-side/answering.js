// Answering in the sidebar: the open questions with their choices, what was picked, and the
// message that sends it. HQ's come from its board and go to HQ; a doc's come from the Docs
// page's row and go to the session that asked. A doc question's answer is kept where Docs keeps
// it, so either place shows what the other picked. inbox.js draws them.

import { run } from "herdr";
import { terminals } from "./shared/one-read.js";
import { read as shared, write as setShared } from "./shared/one-read.js"; // Herdr copies a value whole at each look.
import { toldKept } from "./shared/tell.js"; // A doc's questions, with when it was saved last.
import { DONE, alike, answerText, inDoc, isAnswered, sameChoice, sameQuestion, says } from "./shared/answer-text.js";
import {
  ANSWERS,
  BOARD_ANSWERS as OWN,
  answersTo,
  correctsAt,
  goesOn,
  goingSince,
  hasWords,
  withoutWords,
  isChanged,
  keepAnswers,
  keyNow,
  NOT_SENDING,
  marks as marksDoc,
  landed,
  leaveEarly,
  endsCut,
  isAnothers,
  merged,
  lostTo,
  mayHaveSince,
  pageSending,
  waitsOf,
  say,
  sendUnderWay,
  unsettled,
  waitsForLook,
  sentAs,
  unchanged,
  SEND_LIMIT,
  typedOver,
} from "./shared/doc-answers.js";
import { asRead, isSamePick, isSameWords, readForAll } from "./shared/read-words.js";
import { closeUps, pinOf } from "./shared/close-ups.js";
import {
  COMMENTED,
  commentsWent,
  countOf,
  leaveLongest,
  longFailure,
  howToReply,
  isStillYours,
  openOn,
  textOf,
  unsentOn,
  stillSays,
  wayOf,
} from "./shared/doc-comments.js";
import { asksStill, DOC_QUESTIONS } from "./shared/docs-page.js";
import { keyOf, slash } from "./shared/doc-paths.js";
import { logDecision } from "./shared/decided.js";
import { called } from "./shared/session-name.js";
import { closeBoxes, nameOfAsked, namesOfAsked } from "./shared/one-box.js";
import { capital, isHq, shownLetter } from "./shared/decision.js";
import {
  askedAgain,
  cameBack,
  goneBack,
  hasLeft,
  isOut,
  isReworded,
  isUnsent,
  knownBy,
  reworking,
  lastSaidOf,
  sameAs,
  went as sentNow,
  withBegun,
} from "./shared/sent-back.js";
import { isAgent } from "./shared/sessions.js";
import { chatAt, deliver, hasArrived, isLate, lostSays, SAID_MS, saysOfLost, TOO_SLOW } from "./shared/deliver.js";
import { NEXT } from "./shared/motion.js";
import { becomes, nextAt, stillDown, takeOff, writeDown } from "./shared/written-down.js";

// When the newest answer typed in chat that was looked at here was given, so none is taken twice, and the ones
// from before then that still wait for HQ or its board, by name.
// What was taken from the log is kept by name, since a line can be written after a later one. HEARD, the time of the last,
// was all that was kept before, so up to `since`, what it was then, everything was taken.
const HEARD = "tc.side.heard",
  WAITING = "tc.side.unheard",
  TAKEN = "tc.side.taken",
  TAKEN_DAYS = 3;
const againId = ({ again }) => `again ${again.row}`;
// Which of those a window has open, and when it last said so (`closeAgain`), and how long one is left alone after that.
const openAgain = (globalThis.tcAgain ??= new Map()),
  OPEN_MS = 10_000,
  LEFT_MS = 10 * 60_000;
const nameOf = ({ at, key }) => `${at} ${key}`,
  lineOf = (one) => `${nameOf(one)} ${one.doc ?? ""}`;
// How long one waits for its question while HQ is there: a board just saved takes a moment to be read, and
// after that HQ has taken the question off it.
const BOARD_READ_MS = 60_000;

// More than this is a form, and a page has the room for one: four closed questions are about as
// tall as three agents.
const MOST = 4;
// How long a doc's answered questions stay to say they went, once the doc has stopped asking.
const SENT_SHOWN_MS = 60000;

// For HQ's questions: the answers to those no doc asks, and for the others which doc question
// each one is, so its answer, which Docs keeps, is still found once the session has taken the
// question out of the doc: { said: { [board key]: { pick, note, sent, was } }, links: { [board key]:
// { doc, key, options, title, asked, id } }, sending: { [group]: when it began }, out: { [group]: what is on its way, for a
// sidebar that reloads meanwhile (`resume`) }, lost: what that left unsaid, kept as `failed` is, open: the numbers on the board,
// lines: the board's own, with those gone for less than a day (`pair`), wrote: what you wrote in your own words and haven't sent, as [{ ask, pick, note, read, inDoc }], with whether its doc has the note too (`track`) }.
// A link's `title` is the doc's, and `asked` is the board's line as an answer keeps it. One with `apart` and no doc
// is a line HQ turned into another question, `apart` being the key of the doc's old one, whose answer isn't this one's.
// A line has `turned`, whether it, or another with its number and doc, had other words before, and `first`, its doc's question as it was then (`isUnseen`).
// `again` has the questions opened again to change what you picked, once nothing asks them any more: [{ ask, by, at }] (`reopen`). Each is known
// by its answer's own place in the log, since a key in there can be another question's too, like "Ship it?" under the same number in two docs.
// `talks` has the Sends of a doc's comments on their own that wait for something else of that doc: { [send]: { key, list, to, chat, at, seen, by } }.
// `shelved` is what you typed to change one and then kept as it was, by the question (`shelvesOf`).
// An answer has `maybe` while an earlier change to it may have arrived, until the next one goes. What went before that is then no way back:
// going back to it is a change to send like any other.
const SHELVED = 20;
const own = () => ({
  again: [],
  said: {},
  links: {},
  sending: {},
  out: {},
  lost: [],
  wrote: [],
  talks: {},
  ...shared(OWN),
});
// Without those opened again, which no line of the board's is told by.
const onBoard = (said) => own().again.reduce((all, { ask }) => without(all, ask.key), said);
const keepOwn = (change) => setShared(OWN, { ...own(), ...change });
// How long a line HQ took off its board is known by, in case its number comes back as another question. One with a doc is remembered
// for longer, only to tell that its number had other words in that doc before (`turned`).
const GONE_MS = 86400_000,
  HAD_MS = 30 * GONE_MS;
// A send says it's under way every few seconds (`renew`), so one this long without a word has lost the sidebar that sent it.
const LOST_MS = 12_000,
  RENEW_MS = SEND_LIMIT / 3,
  DEAD_MS = 120_000; // Longer than any step of a send that says nothing.
// It says so here, by the send's name, which a sidebar that reloads finds in the same script engine. Shared state has it only every
// `RENEW_MS`: each write there draws every panel, and an answer can wait minutes for its session (2026-12-24, every five seconds then).
const beats = (globalThis.tcBeats ??= new Map());
// The Sends that look sent and haven't begun, which they do a frame later (`letGo` in inbox.js). A reload in between ends them, and Herdr tells a
// sidebar nothing as it goes, so the next one finds them here, and says so. A restart of Herdr in that moment, or an update that starts its script engine
// over, forgets them, and then they only show as not sent.
const drawnOnly = (globalThis.tcDrawnOnly ??= new Set());
// How long since a send was heard of, for certain. A word in shared state that's newer than ours is from another engine, which says so
// only that often, so it can be at it still.
const quietFor = (id, last) =>
  Date.now() - (beats.get(id) >= last ? beats.get(id) : Math.min(Date.now(), last + SAID_MS));
const without = (all, ...keys) => Object.fromEntries(Object.entries(all).filter(([key]) => !keys.includes(key)));

// The choices' words are in it, so a pick never moves to a choice that now says something else, and so are the worker and
// the doc, since two of them can ask the same thing under one number.
export const boardKeyOf = (q) =>
  [q.number, q.who, q.doc && slash(q.doc), q.text, ...q.options.map((o) => o.letter + o.label)].join("|");
const asBoard = (q) => ({ id: q.number, title: q.text, options: q.options }),
  asLine = (q) => ({ ...asBoard(q), boardKey: boardKeyOf(q), who: q.who, path: q.doc });
// Whether an answer was given to `who`'s question in the doc at `path`. HQ can name the doc later than the question, or
// one can't be found for a moment, so a doc is another only where both are known. One kept before 12/21 says neither.
const isTheirs = (asked, { who, path }) =>
  (asked?.who === undefined || (asked.who ?? "") === (who ?? "")) &&
  (!asked?.path || !path || slash(asked.path) === slash(path));
const isSameLine = (asked, q) => isReworded(asked, asBoard(q)) && isTheirs(asked, { who: q.who, path: q.doc });
// Whether a kept answer is still one to this line. Words alone are, whatever its choices are now, since they name none of them.
const goesTo = (answer, q) =>
  isSameLine(answer.asked, q) ||
  (isUnsent(answer) &&
    !answer.pick &&
    !answer.was &&
    String(answer.asked.id) === String(q.number) &&
    sameQuestion(answer.asked.title, q.text) &&
    isTheirs(answer.asked, { who: q.who, path: q.doc }));
// How a line of the board's is told to be one it had before (`pair`), for an answer that hasn't gone: HQ words a line again as it learns
// more, often while you're answering it, and what you typed is in sight there before you send it. Its words go first, since they
// say more than a number that another question can have by now. An answer that went is `isSameLine`'s, as nobody looks at it again.
const byWords = (line, q) => sameQuestion(line.title, q.text),
  byNumber = (line, q) => String(line.id) === String(q.number),
  SAME = [(line, q) => byNumber(line, q) && byWords(line, q), byWords, byNumber];
// Whether it only has another number, or small words changed, so who has read one has read the other.
const choicesIn = (of) => of?.split("|").slice(1).join("|"),
  saysTheSame = (line, q) => byWords(line, q) && choicesIn(line.of) === choicesIn(sameAs(asBoard(q)));
// Whether a pick still says there what it did, by the choices it was made from (`sameAs`).
// Whether an answer is the one that went as `sent`: the same words, or with none the same choice. A letter alone can mean another by now.
const isWhatWent = (sent, { pick = null, note = null, asked = undefined } = {}) =>
  note?.trim()
    ? sent.note?.trim() === note.trim()
    : Boolean(pick) &&
      sent.picked === pick &&
      !sent.note?.trim() &&
      (!asked?.of || pickStays(pick, asked, sent.options));
// Whether a pick still means the same under other words. "Yes" says nothing without what it was to, so it goes only with those.
export const holdsUp = (pick, options, was, now) =>
  sameQuestion(was, now) || !/^(?:yes|no|ok|go|skip)\b/i.test(options.find((o) => o.letter === pick)?.label ?? "");
const pickStays = (pick, asked, options) => {
  const option = options.find((o) => o.letter === pick);
  return Boolean(
    option &&
    asked?.of
      ?.split("|")
      .slice(1)
      .includes(`${pick} ${alike(option.label || option.why || "")}`),
  );
};
// An unsent answer on a line HQ has worded another way or given other choices, or null with nothing of it left. What it was a
// correction of went to the old line, so this is a first answer.
function movedTo(q, answer) {
  const pick =
    pickStays(answer.pick, answer.asked, q.options) && holdsUp(answer.pick, q.options, answer.asked.title, q.text)
      ? answer.pick
      : null;
  const moved = { ...answer, pick, words: null, sent: null, was: null };
  return isUnsent(moved) ? { ...moved, asked: { ...answer.asked, ...knownBy(asLine(q)) } } : null;
}
// Which chat is there now (deliver.js), or null where it isn't the one this is for: a session that was just cleared says so a moment later.
// What each session is on another round of, by its address or its name.
export const beingRedone = () => reworking(own().said);
// Where a question is answered: open in the list, or in the card over its row.
const PLACES = ["opened", "carded"];
const recommended = (ask) => ask.options.find((o) => o.recommended);
// What was just picked and isn't kept yet, as { id, group, ask, letter, read, over, to } (`press`): `over` is the pick it replaces, `to` what
// it made of the answer then, and `read` what you read as you pressed. It outlives a reload, as nothing else of a mod's does but what's
// shared, which is what takes long.
const pressed = () => (globalThis[Symbol.for("tc.side.picks")] ??= []);
const dropPressed = (id, goes = (_one) => true) => {
  const all = pressed();
  for (let i = all.length; i--;) if (all[i].id === id && goes(all[i])) all.splice(i, 1);
};
const pickOf = (answer) => answer.pick ?? null;
// Whether `answer` is what the press `one` made of it.
const isKeptIn = ({ to }, answer) => pickOf(answer) === pickOf(to) && Boolean(answer.sent) === Boolean(to.sent);

const leftId = ({ ask, note }) => `left|${JSON.stringify([ask.boardKey ?? ask.key, note])}`;
// Where a message says it's from. HQ gets every change to an earlier pick, and passes it on (`reopen`).
const fromHere = ({ again, who }) => {
  const whose = again && (again.whose ?? who); // None in one opened before 12/28.
  return `in the sidebar${whose && !isHq(whose) ? `, to pass on to ${whose}` : ""}`;
};
export const leftText = ({ ask, note }) =>
  `${ask.id ? `On question ${ask.id}, ` : "On "}"${ask.title}", which isn't asked any more: ${note.trim()}\n\nAnswered ${fromHere(ask)}.`;

export class Answering {
  // `now` gives the groups as they are at that moment, for one that waited its turn.
  // `failed` has each send that didn't go, as { to: who it was for, asks: those not sent since, why }, each with what was `picked`,
  // since its question can lose that meanwhile.
  // `typing` is the box for your own words (own-words.js), and `moved` the open question HQ worded another way: { from, to }.
  constructor(now = () => []) {
    this.now = now;
    this.typing = this.moved = null;
    this.box = `side ${Math.random()}`; // What the words of that box are written down under while they wait, and the last of those (`waits`).
    this.down = null;
    this.outgoing = new Map();
    this.pressing = new Map();
    this.pressedAt = new Map();
    this.queued = new Map();
    this.talking = new Map(); // The docs whose comments are being sent on their own, or just had their Send pressed (`sendComments`), by when.
    this.along = new Set(); // The docs whose comments go with answers whose Send was just pressed.
    this.unsaid = new Map(); // Why a doc's comments didn't go, by its key, as { why, ways }: `ways` says which (`wayOf`).
    this.failed = [];
    this.hq = () => null; // { address, name } while it runs, which inbox.js says.
    this.leaving = new Map(); // Why words sent on their own didn't go (`sendLeft`): { why, to }.
    this.quiet = new Set();
    this.opened = this.carded = null;
    this.seen = {};
    this.went = (_group, _ask) => {};
    this.heard = (_at) => {}; // Told up to when what another box handed over is kept or dropped, before it's off the list (shared/written-down.js).
  }

  // The groups of questions, each sent as one message: { id, to, title, asks }, and the paths of
  // the docs drawn this way. `questions` are the board's, and `hq` is { address, name }.
  groups(questions, hq) {
    const docs = toldKept(DOC_QUESTIONS) ?? [],
      { said, links } = own(),
      now = Date.now(),
      named = new Set(questions.map((q) => q.doc).filter(Boolean));
    const board = questions.map((q) => {
      const doc = q.doc && docs.find((d) => d.path === q.doc),
        boardKey = boardKeyOf(q),
        found =
          doc && (doc.questions.find((d) => d.id === q.number) ?? sameUnder(doc, q, questions, links[boardKey]?.key));
      const known = links[boardKey],
        link = known?.doc ? known : null,
        went = link && answersTo({ key: link.doc }).said[link.key];
      // A line that asks what the doc does, or what HQ asked before in its own words, isn't another question, unless the
      // doc's answer went.
      const isBack =
        known?.apart &&
        found &&
        (sameQuestion(q.text, found.title) || (found.key === known.apart && sameQuestion(q.text, known.was))) &&
        !answersTo(doc).said[found.key]?.sent;
      const isOld =
        known?.apart &&
        !isBack &&
        (found?.key === known.apart || (found && isReworded(answersTo(doc).said[known.apart]?.asked, found)));
      // One answered here before Docs had read its doc, which asks something else under that number, keeps its answer here.
      const early = found && said[boardKey],
        isOther = Boolean(early && (isAnswered(early) || isChanged(early)) && !sameQuestion(q.text, found.title));
      const there = found && !isOld && !isOther ? { ...found, doc: doc.key } : null;
      // Once its answer went, it stays the question that was answered, whatever the doc asks since, unless that asks the
      // same in other words and has a correction of it, still to send or sent.
      const newer = there && answersTo(doc).said[found.key],
        isCorrected =
          there &&
          went?.sent &&
          (newer?.sent > went.sent || correctsAt(newer) >= went.sent) &&
          isReworded(went.asked, found);
      const use = there && (isCorrected || !(went?.sent || isChanged(went))) ? there : link,
        from = there?.key === use?.key ? there : use;
      return {
        id: q.number,
        who: q.who,
        terminal: q.terminal,
        title: q.text,
        picture: from?.picture,
        pictures: from?.pictures,
        inDoc: from?.title,
        options: from?.options || q.options,
        alone: Boolean(from?.alone || q.alone),
        live: Boolean(from?.live || q.live),
        kept: from?.kept,
        board: q.options,
        toDo: Boolean(q.toDo),
        doc: use ? { key: use.doc } : null,
        path: q.doc,
        key: use?.key ?? boardKey,
        boardKey,
        apart: (Boolean(known?.apart) || isOther) && !use,
      };
    });
    const others = docs.filter(
      (doc) =>
        !named.has(doc.path) &&
        doc.whole &&
        doc.to.address &&
        !doc.to.guessed &&
        doc.questions.length <= MOST &&
        // One with nothing left to answer asks for something else, which its own row says.
        ((doc.needs && asksStill(doc) && doc.questions.some((q) => !answersTo(doc).said[q.key]?.sent)) ||
          doc.questions
            .map((q) => answersTo(doc).said[q.key])
            .some((a) => now - a?.sent < SENT_SHOWN_MS || isChanged(a))),
    );
    return [
      ...(board.length ? [{ id: "hq", to: hq, title: null, asks: board }] : []),
      ...others.map((doc) => ({
        id: doc.path,
        to: doc.to,
        title: doc.title,
        asks: doc.questions.map((q) => ({ ...q, who: doc.to.name, doc, path: doc.path })),
      })),
      ...own().again.map(({ ask }) => ({
        id: againId(ask),
        to: hq,
        title: null,
        again: true,
        asks: [ask],
      })),
    ].filter((group) => !group.again || group.to);
  }
  // Opens what you picked as `one` in the log has it, to change it as any answer is changed: its choices with the one that went, and the box for
  // your own words. What you send goes to HQ, which passes it on: nothing here can prove who asked. Another session can have the name, the terminal or
  // the chat's label by now, and the log took its word from that label (2026-12-28).
  reopen(one) {
    const { id, key, title, pick, says: said, over = [], note, at, by, who = by, doc, gone, row } = one,
      options = [
        ...(pick ? [{ letter: pick, label: said ?? "" }] : []),
        ...over.map(({ letter, says }) => ({ letter, label: says ?? "" })),
      ]
        .sort((a, b) => a.letter.localeCompare(b.letter))
        .map((option) => ({ why: "", ...option })),
      // `apart`, since its doc has moved on and must not take this for an answer to what it asks now.
      ask = {
        id,
        key: `again ${row}`,
        title,
        options,
        who: by,
        path: doc ? slash(doc) : null,
        doc: null,
        apart: true,
        alone: false,
        // What the log knows it by, so the change takes the place of what was picked, also where its doc is gone.
        again: { row, pick, says: said ?? "", key, path: doc || gone ? slash(doc || gone) : null, whose: who },
      };
    const { again, said: all } = own(),
      had = again.find((other) => againId(other.ask) === againId(ask)),
      its = all[ask.key];
    // One left from before says an older pick, unless something in it still waits for its Send.
    if (!had || (its?.sent && its.sent < at))
      keepOwn({
        again: [...again.filter((other) => other !== had), { ask, by, at: Date.now() }],
        said: { ...all, [ask.key]: { pick, note: note ?? "", words: null, sent: at, asked: asAsked(ask), told: null } },
      });
    this.opened = `${againId(ask)}|${ask.key}`;
    openAgain.set(ask.key, Date.now());
    this.wasOpen = ask.key;
  }
  // Whether what you sent still stands, though it's open to be changed or has a change that hasn't gone. Not one its session sent back.
  stands(group, ask, answer = this.answer(ask)) {
    if (this.since(group, ask)) return false;
    return answer.sent ? !isOut(answer) : isChanged(answer) && !answer.was.back && !this.isUnsure(ask, answer);
  }
  // Whether a change to it may have arrived already, so what went before may not stand, and nothing here may say that it does.
  isUnsure(ask, answer = this.kept(ask)) {
    return isChanged(answer) && (Boolean(answer.maybe) || this.mayHave(ask));
  }
  // By what's saved: a pick that's only pressed is worked out with this (`withPress`), so asking for it here never ends.
  mayHave(ask) {
    return (
      this.fails().some(
        ({ maybe, asks }) =>
          maybe && asks.some((was) => isOne(whereNow(was), ask) || this.isLeftOn(was, ask, this.saved(ask))),
      ) || Boolean(ask.doc && answersTo(ask.doc).lost?.[ask.key]?.maybe)
    );
  }
  // Closes one that stands with nothing changed: another pick is dropped, and what you typed can be put back the next time you change it.
  // Its boxes are closed first, so what's kept is all there is to drop.
  keepAsItIs(group, ask) {
    closeBoxes(namesOfAsked(ask));
    this.catchUp();
    if (!this.since(group, ask)) dropPressed(idOf(group, ask)); // One that waits for another answer to its doc is dropped as well.
    const { was, note } = this.kept(ask);
    if (isChanged(this.kept(ask)) && !this.since(group, ask)) {
      const words = note?.trim() && note.trim() !== (was.note ?? "").trim() ? note : null;
      this.unfail([ask]);
      // In one save where they're in one place. A doc's answer is in another, so there they're put aside first.
      if (words && ask.doc) this.shelve(ask, words);
      this.keep(
        ask,
        { ...was, copied: null, was: null },
        null,
        null,
        words && !ask.doc ? this.withShelved(ask, words) : null,
      );
      if (ask.doc && ask.path) tellDocs(`changed=${ask.path}`);
      this.setWrote(own().wrote.filter((one) => !isSameAsk(one.ask, ask) || !hasWords(note, one.note))); // Or they'd be up as words whose question is gone.
    }
    if (this.opened === idOf(group, ask)) this.opened = null;
    this.wasOpen = ask.key; // Closed right here, however soon after it opened.
  }
  shelvedOf(ask) {
    const { shelved = {} } = own();
    return shelved[shelvesOf(this, ask).find((id) => shelved[id])] ?? null;
  }
  // Under its doc as well, since two docs can ask the same. What you dropped from it before is kept in front.
  shelve(ask, words) {
    keepOwn(this.withShelved(ask, words));
  }
  // Gives what to save, for the same save as what takes them out of the answer: Herdr can stop between two.
  withShelved(ask, words) {
    const { shelved = {} } = own(),
      ids = shelvesOf(this, ask),
      had = this.shelvedOf(ask),
      hasAll = (one, other) => `\n${one}\n`.includes(`\n${other}\n`),
      // Pressed again where Herdr stopped it halfway, they're in front already.
      all = !had || hasAll(words, had) ? words : hasAll(had, words) ? had : `${had}\n${words}`;
    return {
      shelved: Object.fromEntries([...Object.entries(without(shelved, ...ids)).slice(1 - SHELVED), [ids[0], all]]),
    };
  }
  // What a press can put back: nothing over words you're typing now.
  canUnshelve(ask) {
    const { was, note } = this.kept(ask),
      trimmed = (words) => (words ?? "").trim();
    return trimmed(note) === trimmed((was ?? this.kept(ask)).note) ? this.shelvedOf(ask) : null;
  }
  // By a press alone, or a Send for all of them would take words you had dropped. Its boxes are closed first, so what you've typed since this was
  // drawn is kept, and comes after them.
  unshelve(ask) {
    closeBoxes(namesOfAsked(ask));
    this.catchUp();
    const { shelved = {} } = own(),
      words = this.shelvedOf(ask);
    if (!words) return;
    const { was, note } = this.kept(ask),
      typed = (note ?? "").trim() === ((was ?? this.kept(ask)).note ?? "").trim() ? null : note,
      shelf = { shelved: without(shelved, ...shelvesOf(this, ask)) };
    // They leave here in the save that has them in the answer, or for a doc's, which is kept elsewhere, in the one after it: Herdr can stop
    // between two, and with this one first they were nowhere.
    this.note(
      ask,
      typed?.trim() && !hasWords(words, typed) ? `${words}\n${typed}` : words,
      null,
      this.reading(ask),
      null,
      shelf,
    );
    if (this.shelvedOf(ask) !== null) keepOwn(shelf); // They were the answer already.
  }
  // Those you closed with nothing changed, or whose change went, are only in the log again. Another window can have one open, which says so
  // here, or in shared state only that it was opened lately.
  closeAgain() {
    let isOpen = false; // Here, for so long that a window of another Herdr has to hear it again.
    const now = Date.now(),
      { again, said, out } = own(),
      done = again.filter(({ ask, at = 0 }) => {
        const id = againId(ask),
          heard = openAgain.get(ask.key);
        if (this.opened === `${id}|${ask.key}`) {
          openAgain.set(ask.key, now);
          isOpen ||= now - at > LEFT_MS / 2;
          return false;
        }
        if (this.wasOpen === ask.key) openAgain.set(ask.key, 0); // Closed right here.
        else if (now - (heard ?? at) < (heard === undefined ? LEFT_MS : OPEN_MS)) return false;
        return (
          !this.outgoing.has(id) &&
          !out[id] &&
          !this.pressing.has(`${id}|${ask.key}`) &&
          !pressed().some((one) => one.id === `${id}|${ask.key}`) &&
          !(said[ask.key] && isChanged(said[ask.key]) && !said[ask.key].sent)
        );
      });
    this.wasOpen = again.find(({ ask }) => this.opened === `${againId(ask)}|${ask.key}`)?.ask.key ?? null;
    if (!done.length && !isOpen) return;
    for (const { ask } of done) openAgain.delete(ask.key);
    keepOwn({
      again: again
        .filter((one) => !done.includes(one))
        .map((one) => (one.ask.key === this.wasOpen ? { ...one, at: now } : one)),
      said: done.reduce((all, { ask }) => without(all, ask.key), said),
    });
  }

  // Whether the doc at `path` asks something, not answered yet, that none of these groups does.
  // One the board names with no question of the same number is taken to ask what the board does.
  // One with questions Docs couldn't read may ask any of them, so it keeps its row while it asks. So does one that
  // asks something else under a number whose answer went, or that HQ gave to another question.
  asksMore(path, groups) {
    const doc = (toldKept(DOC_QUESTIONS) ?? []).find((d) => d.path === path),
      asks = groups.flatMap((group) => group.asks).filter((ask) => ask.path === path),
      numbered = (ask, q) => ask.boardKey && ask.id === q.id;
    const isOver = (ask) => {
      const answer = this.answer(ask);
      return (ask.doc || ask.apart) && (answer.sent || isChanged(answer));
    };
    const shown = (q) =>
      asks.some(
        (ask) =>
          ask.key === q.key ||
          (numbered(ask, q) &&
            (!(isOver(ask) || ask.apart) || isReworded({ of: sameAs(ask), title: titleOf(ask) }, q))),
      );
    return (
      Boolean(doc?.needs) &&
      (!doc.whole ||
        (doc.questions.some((q) => asks.some((ask) => ask.key === q.key || numbered(ask, q))) &&
          doc.questions.some((q) => !shown(q) && !answersTo(doc).said[q.key]?.sent)))
    );
  }

  // An answer from before Docs had read its doc, with what the doc has for it, until link moves it there. `asDoc` puts it in the doc's choices.
  early(ask, asDoc = (early) => inDoc(early, ask.board, ask.options)) {
    const early = ask.doc && ask.boardKey && own().said[ask.boardKey];
    return early ? merged(answersTo(ask.doc).said[ask.key], asDoc(early)) : null;
  }
  // With what's typed in its box and not kept yet, so all that shows or sends an answer has the words on screen.
  answer(ask, kept = this.kept(ask)) {
    const draft = this.typing?.draft(askId(ask)) ?? null;
    // `isUnsure` would come back here, and the first letter typed has it kept with the answer (`unfail`).
    return draft === null ? kept : noted(ask, kept, draft, this.typing.read, isChanged(kept) && Boolean(kept.maybe));
  }
  // The same as it shows. One on its way looks sent from the press, `sent` being when that was, and `going` says it isn't known
  // to have arrived. What's kept still has it as one to send, so nothing takes it for one that went, a reload least of all.
  shown(group, ask) {
    const answer = this.answer(ask),
      since = answer.sent ? 0 : this.since(group, ask);
    return since ? { ...answer, sent: since, going: true } : answer;
  }
  // When the Send that has this answer on its way was pressed, or 0.
  since(group, ask) {
    const { asks = [], next = [] } = own().out[group.id] ?? {},
      id = idOf(group, ask);
    const one = this.pressing.has(id)
      ? { pressed: this.pressing.get(id) }
      : [...asks, ...next].find((one) => isOne(one, ask) || (!one.picked && follows(one, ask)));
    return one ? (one.pressed ?? one.at) : ask.doc ? goingSince(ask.doc, ask.key) : 0;
  }
  // With what's only been pressed so far.
  kept(ask) {
    const saved = this.saved(ask);
    if (!pressed().length) return saved;
    const id = askId(ask);
    return pressed().reduce((now, one) => (one.id === id ? this.withPress(one, now) : now), saved);
  }
  saved(ask) {
    const answer = this.early(ask) ?? (ask.doc ? answersTo(ask.doc) : own()).said[ask.key] ?? {};
    // A copy went wherever it was pasted, never to HQ, which still waits for the answer.
    return ask.boardKey && answer.sent && answer.copied ? { ...answer, sent: null, copied: null } : answer;
  }
  // The notes kept for it, also in the words HQ had for it before or has by now: its number and its choices are the same then.
  notesOf(ask) {
    const of = ask.doc ? null : sameAs({ id: ask.id, options: ask.board ?? ask.options }),
      others = of ? Object.values(own().said).filter(({ asked }) => asked?.of === of && isTheirs(asked, ask)) : [];
    return [this.saved(ask), ...others].map(({ note }) => note ?? "");
  }
  told(ask) {
    return lastSaidOf((ask.doc ? answersTo(ask.doc) : own()).said, ask.key, ask.id);
  }
  // `along` is what else of ours is saved with it.
  keep(ask, value, before = null, from = null, along = null) {
    // One the board asks too is joined to its doc's question at once, so it stays with that one if HQ gives its number to another.
    if (ask.doc) {
      say(ask.doc, ask, value);
      if (ask.boardKey) this.join(ask);
    }
    this.track(ask, value, before, from, ask.doc ? along : { ...along, said: { ...own().said, [ask.key]: value } });
  }
  // Keeps what you wrote with a question's answer. One that went is changed by it, as by another pick, and Docs has to hear of
  // that, since its doc may count as done.
  // `had` is what of it was kept last, which its question may have lost since, and `read` what you read as you wrote it. `first` is what was kept before
  // Herdr stopped this the last time, where that's another.
  note(ask, words, had = null, read = this.reading(ask), first = had, along = null) {
    this.catchUp();
    const kept = this.saved(ask), // A pick that still waits goes on top of it.
      next = noted(ask, kept, words, read, this.isUnsure(ask, kept)),
      early = this.early(ask);
    if (next === kept) return;
    this.keep(ask, next, [kept.note, had, first], null, along);
    if (ask.doc && ask.path && (Boolean(kept.sent) !== Boolean(next.sent) || (early && isChanged(next))))
      tellDocs(`changed=${ask.path}`);
  }
  // From here on its doc has its answer, and the board only which question of it this is.
  join(ask) {
    const { lines = [] } = own();
    if (lines.some(({ key, first }) => key === ask.boardKey && !first))
      keepOwn({
        lines: lines.map((line) => (line.key === ask.boardKey ? { ...line, first: wordsFor(ask).doc } : line)),
      });
    const { said, links } = own(),
      link = links[ask.boardKey];
    if (said[ask.boardKey] || link?.doc !== ask.doc.key || link.key !== ask.key || !link.asked)
      keepOwn({
        said: without(said, ask.boardKey),
        links: {
          ...links,
          [ask.boardKey]: {
            doc: ask.doc.key,
            key: ask.key,
            options: ask.options,
            title: ask.inDoc,
            asked: { of: sameAs({ id: ask.id, options: ask.board }), title: ask.title, who: ask.who, path: ask.path },
            id: ask.id,
          },
        },
      });
  }
  // Notes which doc question each of the board's is, with the choices its letters were picked from. One
  // answered before Docs had read its doc moves there. Where its letter is another choice there, a pick
  // is asked again, and one that already went stays as the words it was, never as that other choice.
  link(groups) {
    this.catchUp();
    // Not during a send, which looks for each answer where it was.
    for (const ask of groups.filter((group) => !this.sending(group)).flatMap((group) => group.asks)) {
      if (!ask.boardKey || !ask.doc) continue;
      const early = this.early(ask);
      if (early) {
        this.keep(ask, early);
        if ((early.sent || isChanged(early)) && ask.path) tellDocs(`changed=${ask.path}`);
      }
      this.join(ask);
    }
  }
  // What is kept for the board, without the questions it no longer asks.
  forget(questions) {
    // Where another window read the board first, what you're typing goes on its line in its new words, in place of what was kept.
    const from = this.opened,
      at = this.typing?.at?.ask.boardKey,
      ahead = Boolean(at) && from === `hq|${at}` && (own().lines ?? []).some(({ was }) => was.includes(at));
    if (!ahead) this.typing?.keep();
    this.catchUp();
    const went = this.pair(questions);
    this.stay(questions, went);
    if (ahead && this.opened === from) this.typing.keep();
    this.reword(questions, went);
    this.part(questions, went);
    const { said, links, open: before, again: reopened } = own(),
      asked = new Set([...questions.map(boardKeyOf), ...reopened.map(({ ask }) => ask.key)]),
      open = questions.map((q) => q.number),
      left = (all, or = (_one) => false) =>
        Object.fromEntries(Object.entries(all).filter(([key, one]) => asked.has(key) || or(one)));
    const isKept = (link) =>
      link.id && !open.includes(link.id) && Date.now() - (link.apart ? link.at : sentIn(link)) < GONE_MS;
    if (before?.join() !== open.join()) keepOwn({ open });
    // One asked again under its number, with other choices, has no answer now, which a doc that asks for it has to hear.
    const again = questions.filter(
      (q) =>
        !said[boardKeyOf(q)] &&
        !links[boardKeyOf(q)] &&
        Object.entries(said).some(
          ([key, one]) => !asked.has(key) && (one.sent || one.told) && String(one.asked?.id) === String(q.number),
        ),
    );
    if ([said, links].some((all) => Object.keys(all).some((key) => !asked.has(key))))
      keepOwn({
        said: {
          ...left(said),
          ...Object.fromEntries(
            again.map((q) => [
              boardKeyOf(q),
              {
                pick: null,
                note: null,
                sent: null,
                asked: { id: q.number },
                told: lastSaidOf(
                  Object.fromEntries(
                    Object.entries(said).filter(([, one]) => isTheirs(one.asked, { who: q.who, path: q.doc })),
                  ),
                  boardKeyOf(q),
                  q.number,
                ),
              },
            ]),
          ),
        },
        links: left(links, isKept),
      });
  }

  // The words on screen for this question now (read-words.js), which an answer given to it keeps. Its row has HQ's words, so its doc's are
  // read there only where they're the same.
  reading(ask) {
    const { hq, doc } = wordsFor(ask);
    return { hq, doc: !hq || isSameWords(hq, doc) ? doc : null, under: doc, shown: asRead(ask).of };
  }
  // Whether another window has read this line's new words already, and this one still shows the old.
  isBehind({ boardKey }) {
    const { lines = [] } = own();
    return !lines.some(({ key }) => key === boardKey) && lines.some(({ was }) => was.includes(boardKey));
  }
  // Whether this answer was given to other words than those it would go to now. Its row shows both, so its own Send there takes it, and Send
  // for all of them never does.
  isUnseen(ask) {
    const answer = this.answer(ask),
      { read, pick } = answer;
    if (!isUnsent(answer) || ask.again) return false; // Nobody words one from the log anew.
    if (this.isBehind(ask)) return true;
    const line = (own().lines ?? []).find(({ key }) => key === ask.boardKey);
    if (!read) return Boolean(line?.turned); // From before this was kept.
    if (!isSamePick(read, pick, ask.options)) return true;
    const { hq, doc } = wordsFor(ask);
    if (!hq) return !isSameWords(read.doc, doc);
    if (read.under && doc && !isSameWords(read.under, doc)) return true; // Its doc would count the new question as answered.
    if (isSameWords(read.hq, hq) || isSameWords(read.doc, hq)) return false;
    // HQ's first words for a doc's question are taken to ask what the doc did then, since they nearly always say it shorter.
    const isFirst = !line?.turned && (!line?.first || isSameWords(line.first, doc));
    return Boolean(read.hq) || !isFirst || !read.doc;
  }

  // Which line each one that's gone went on as, as a Map of its old key to that question. No two go on as one, nor one as two, and
  // one that's still there goes nowhere. The board's lines are kept for it, with the keys each had before (`was`), and those that
  // left it for a day, since HQ can take one off and put it back in other words.
  pair(questions) {
    const now = Date.now(),
      { said, links, lines = [] } = own(),
      keys = new Set(questions.map(boardKeyOf)),
      known = new Map(lines.map((line) => [line.key, line]));
    // Answers from before lines were kept.
    for (const [key, { asked, id }] of [...Object.entries(onBoard(said)), ...Object.entries(links)])
      if (asked?.who && !known.has(key) && !lines.some((line) => line.was.includes(key)))
        known.set(key, {
          key,
          id: asked.id ?? id,
          title: asked.title,
          of: asked.of,
          who: asked.who,
          path: asked.path ?? null,
          was: [],
        });
    const left = [...known.values()]
        .filter((line) => !keys.has(line.key) && now - (line.gone ?? now) < GONE_MS)
        .sort((a, b) => (b.gone ?? now) - (a.gone ?? now)),
      fresh = questions.filter((q) => !known.has(boardKeyOf(q))),
      went = new Map();
    for (const isIt of SAME)
      for (const q of fresh) {
        if ([...went.values()].includes(q)) continue;
        const line = left.find(
          (one) => !went.has(one.key) && one.who && isTheirs(one, { who: q.who, path: q.doc }) && isIt(one, q),
        );
        if (line) went.set(line.key, q);
      }
    const next = questions.map((q) => {
      const key = boardKeyOf(q),
        from = [...went].find(([, one]) => one === q)?.[0],
        line = known.get(from ?? key),
        was = from ? [...line.was, from] : (line?.was ?? []),
        hadOthers = () => lines.some((one) => q.doc && one.path === q.doc && byNumber(one, q) && !saysTheSame(one, q));
      const turned = line ? line.turned || Boolean(from && !saysTheSame(line, q)) : hadOthers();
      return {
        key,
        id: q.number,
        title: q.text,
        of: sameAs(asBoard(q)),
        ...(turned && { turned }),
        ...(line?.first && { first: line.first }),
        who: q.who,
        path: q.doc ?? null,
        was: was.filter((old) => !keys.has(old)),
      };
    });
    next.push(
      ...left
        .filter(({ key }) => !went.has(key))
        .map((line) => ({
          ...line,
          was: line.was.filter((old) => !keys.has(old)),
          gone: line.gone ?? now,
        })),
      ...lines.filter(({ key, path, gone }) => path && !keys.has(key) && now - gone >= GONE_MS && now - gone < HAD_MS),
    );
    if (JSON.stringify(next) !== JSON.stringify(lines)) keepOwn({ lines: next });
    // Another window can have read the board first, and paired them.
    for (const { key, was } of next)
      for (const old of was) {
        const q = !went.has(old) && questions.find((q) => boardKeyOf(q) === key);
        if (q) went.set(old, q);
      }
    return went;
  }
  // Every key the line with this one has had.
  keysOf(key) {
    const line = (own().lines ?? []).find((one) => one.key === key || one.was.includes(key));
    return line ? [line.key, ...line.was] : [key];
  }
  // Whether this answer to the line with this key is on its way, or may have arrived, under any wording the line has had. It stays
  // where it is then. One written since is another answer.
  isOut(key, answer) {
    const { out, lost } = own(),
      keys = this.keysOf(key),
      its = (sent) => keys.includes(sent.boardKey) && isWhatWent(sent, answer);
    return (
      this.pressing.has(`hq|${key}`) ||
      Object.values(out).some(({ asks, next }) => [...asks, ...next].some(its)) ||
      lost.some(({ maybe, asks }) => maybe && asks.some(its))
    );
  }

  // A line HQ turned into another question under its number, while the doc still has the one that was answered, is
  // asked on its own until the doc has it too.
  // An answer that hasn't gone stays with its line instead (`pair`).
  part(questions, went = new Map()) {
    const asked = new Set(questions.map(boardKeyOf)),
      { links } = own(),
      stays = (key, link, q) => {
        const answer = !link.apart && answersTo({ key: link.doc }).said[link.key];
        return (
          went.get(key) === q &&
          isUnsent(answer) &&
          !answer.was &&
          !this.isOut(key, answer) &&
          (!answer.pick ||
            (pickStays(answer.pick, link.asked, q.options) &&
              holdsUp(answer.pick, q.options, link.asked.title, q.text)))
        );
      },
      gone = Object.entries(links).filter(
        ([key, link]) =>
          !asked.has(key) &&
          (link.apart || (link.asked && (sentIn(link) || isAnswered(answersTo({ key: link.doc }).said[link.key])))),
      );
    const apart = questions
      .filter((q) => !links[boardKeyOf(q)])
      .map((q) => [
        q,
        gone.find(
          ([key, link]) => link.id === q.number && !isReworded(link.asked, asBoard(q)) && !stays(key, link, q),
        )?.[1],
      ])
      .filter(([, link]) => link);
    if (apart.length)
      keepOwn({
        links: {
          ...links,
          ...Object.fromEntries(
            apart.map(([q, link]) => [
              boardKeyOf(q),
              {
                apart: link.apart ?? link.key,
                was: link.apart ? link.was : link.asked.title,
                id: q.number,
                at: Date.now(),
              },
            ]),
          ),
        },
      });
  }

  // Everything you wrote in your own words and haven't sent is also in `wrote`, whatever becomes of its question and whichever
  // place keeps its answer, so it can always be shown. Every answer kept here goes through this. `before` is what it said till now, one or more.
  // `more` is what's kept in the same save, since Herdr can stop this between two, and then what you replaced would stay as unsent.
  track(ask, value, before = null, from = null, more = null) {
    const { wrote } = own(),
      note = isUnsent(value) && value.note?.trim() ? value.note : null,
      its = (one) =>
        ([before].flat().includes(one.note) || hasWords(value.note, one.note)) &&
        (follows(one.ask, ask) || Boolean(from && isSameAsk(one.ask, from)));
    const at = wrote.findIndex(its),
      left = wrote.filter((one) => !its(one));
    if (note !== null)
      left.splice(at < 0 ? left.length : at, 0, {
        ask: briefly(ask),
        pick: value.pick ?? null,
        note,
        read: value.read,
        ...(ask.doc && hasWords(answersTo(ask.doc).said[ask.key]?.note, note) && { inDoc: true }),
      }); // In its place, so nothing is written where nothing changed.
    this.setWrote(left, more);
  }
  setWrote(wrote, more = null) {
    if (more || JSON.stringify(wrote) !== JSON.stringify(own().wrote)) keepOwn({ ...more, wrote });
  }
  // The question that goes on with what was written for `ask`: the same one, or with no pick to lose the same with other choices.
  // Or HQ's line that its own went on as, once `reword` has moved what it could: `onLine` is for the box you're in, which waits for that.
  heir(ask, groups, onLine = true) {
    const asks = groups.flatMap((group) => group.asks),
      wrote = own().wrote.find((one) => isSameAsk(one.ask, ask)),
      { pick } = wrote ?? this.kept(ask);
    return (
      asks.find((one) => isSameAsk(ask, one)) ??
      (pick ? null : asks.find((one) => follows(ask, one))) ??
      (onLine ? this.wentOnAs(ask, asks, wrote ?? this.kept(ask)) : null) ??
      null
    );
  }
  wentOnAs(ask, asks, answer) {
    if (!ask.boardKey || this.isOut(ask.boardKey, answer)) return null;
    const line = (own().lines ?? []).find(({ was }) => was.includes(ask.boardKey));
    return line ? asks.find((one) => one.boardKey === line.key) : null;
  }
  // Whether one waits, since its question's answer, or its own words, are on the way somewhere.
  isBusy(one, ask, groups) {
    return (
      isOnWay(one) ||
      this.holds(
        groups.find(({ asks }) => asks.includes(ask)),
        ask,
      )
    );
  }
  // Whether a question asked now has yet to get back what was written for it.
  owes(groups) {
    return own().wrote.some((one) => {
      const ask = this.heir(one.ask, groups);
      return ask && this.lacks(ask, one) && !this.isBusy(one, ask, groups);
    });
  }
  // Whether it has nothing of it, or only its first words, as where its doc had not got the rest yet.
  lacks(ask, { note, inDoc }) {
    const now = this.kept(ask);
    return !now.sent && (now.note == null || (!inDoc && now.note !== note && goesOn(note, now.note)));
  }
  // Keeps `wrote` in step with the questions: words go back to one that's asked again, and follow one that was changed or answered elsewhere.
  bringBack(groups) {
    this.catchUp();
    this.setWrote(inDocs(own().wrote));
    for (const one of own().wrote) {
      const ask = this.heir(one.ask, groups);
      if (!ask || this.isBusy(one, ask, groups)) continue;
      const now = this.kept(ask);
      if (this.lacks(ask, one)) {
        this.keep(
          ask,
          {
            ...now,
            pick:
              now.pick ??
              ((isSameAsk(one.ask, ask) &&
                alike(says(one.ask.options, one.pick)) === alike(says(ask.options, one.pick))) ||
              (sameChoice(one.pick, one.ask.options, ask.options) &&
                holdsUp(one.pick, ask.options, one.ask.title, ask.title))
                ? one.pick
                : null),
            note: one.note,
            read: readForAll(now, one),
            words: null,
            sent: null,
            asked: { ...now.asked, ...knownBy(asAsked(ask)) },
          },
          one.note,
          one.ask,
        );
        // They went with HQ's line, so its doc doesn't have them to send too.
        if (!ask.doc && one.ask.doc) dropThere(one, this.kept(ask).pick);
      } else if (hasWords(now.note, one.note)) this.track(ask, now, one.note, one.ask);
    }
  }
  // What you wrote that no question on screen has, as { ask, note, why }: "gone", "maybe" where it can have arrived, "hq" while HQ
  // isn't running, "doc" where only its doc still asks, and "other" where its question has another answer by now. `there` says what
  // is known by now: { hq, board, docs }.
  left(groups, there) {
    const { lost } = own(),
      asks = groups.flatMap((group) => group.asks);
    return inDocs(own().wrote).flatMap((one) => {
      const { ask, note } = one;
      if (this.leavingOf(one)?.at) return [{ ask, note, title: ask.title, why: "gone" }];
      const onBoard = Boolean(ask.boardKey),
        its = (now) => hasWords(this.kept(now).note, note) || hasWords(this.answer(now).note, note);
      const same = asks.find((now) => isSameAsk(ask, now)),
        heir = this.heir(ask, groups);
      if (
        isOnWay(one) ||
        (heir && this.lacks(heir, one) && !this.isBusy(one, heir, groups)) ||
        (heir && its(heir)) ||
        asks.some((now) => (follows(ask, now) || isInDoc(ask, now)) && its(now)) ||
        (onBoard ? there.hq && !there.board : !there.docs)
      )
        return [];
      const doc = onBoard ? null : (toldKept(DOC_QUESTIONS) ?? []).find((doc) => doc.key === ask.doc?.key),
        maybe = lost.find((was) => was.maybe && was.asks.some((sent) => isFor(sent, one)));
      return [
        {
          ask,
          note,
          title: ask.title,
          to: maybe?.to,
          at: maybe?.at,
          slow: maybe?.why,
          why: maybe
            ? "maybe"
            : same
              ? "other"
              : onBoard && !there.hq
                ? "hq"
                : doc?.questions.some(({ key }) => key === ask.key) && !answersTo(doc).said[ask.key]?.sent
                  ? "doc"
                  : "gone",
        },
      ];
    });
  }
  // Who can still take those words: HQ for its own questions, and the session a doc's are for. Null with that one closed, or its agent.
  takes({ ask }) {
    if (ask.boardKey || ask.again) return this.hq();
    const to =
      (toldKept(DOC_QUESTIONS) ?? []).find(({ key }) => key === ask.doc?.key)?.to ?? answersTo(ask.doc ?? {}).from;
    return to?.address && !to.guessed && terminals().some((k) => k.address === to.address && isAgent(k)) ? to : null;
  }
  // Sends them on their own, with what they were about, since that's no longer asked and its number may be another question's.
  // It's kept as any other send is, so a reload or another window doesn't offer it again.
  // `to` has its `chat` where a reload cut it off.
  async sendLeft(one, to, cx, isHere = false) {
    const pressedFor = to.chat === undefined ? chatAt(to.address) : to.chat;
    const id = leftId(one),
      at = Date.now(),
      going = { group: { id, to, asks: [] }, id: `side-${at}-${Math.random()}` };
    if (this.leavingOf(one)?.at) return;
    this.leaving.delete(id);
    this.outgoing.set(id, going);
    this.keepGoing(going, {
      id: going.id,
      to: called(to.name, to.address),
      at: to.address,
      asks: [{ ...one.ask, picked: null, note: one.note, at }],
      next: [],
      words: leftText(one),
    });
    this.markSending(going, at);
    cx.notify();
    try {
      const chat = await pressedFor;
      this.keepGoing(going, { chat });
      if (!isHere)
        await deliver(
          { address: to.address, chat },
          leftText(one),
          cx,
          (until) => this.isBusyTill(going, until),
          null,
          () => this.goesOn(going),
        );
      this.putAway(one);
      dropThere(one);
    } catch (e) {
      if (e?.maybe) this.loses(going.kept, true, cx, TOO_SLOW);
      else if (this.isOurs(going)) this.leaving.set(id, { why: e?.message ?? String(e), to });
    }
    if (this.outgoing.get(id) === going) this.outgoing.delete(id);
    this.endGoing(going);
    cx.notify();
  }
  // { at, to } for one on its way, { why, to } for one that didn't go, or null.
  leavingOf(one) {
    const id = leftId(one),
      out = own().out[id];
    return out ? { at: out.asks[0].at, to: { address: out.at, name: out.to } } : (this.leaving.get(id) ?? null);
  }
  // What was typed while the answer before it is on its way, which is only in its box: written down until it's kept, for a restart meanwhile.
  waits(ask, words, had, read) {
    const one = { box: this.box, id: nameOfAsked(ask), key: null, words, had, read, ask: briefly(ask), at: nextAt() };
    // By what's there and not by `down`, since Herdr can have stopped this before it was set.
    const was = stillDown().findLast(({ box }) => box === this.box);
    writeDown(one, was?.at, this.down?.words ?? was?.words);
    this.down = { words };
  }
  // What of it another window's Inbox has kept already, or null.
  keptOf() {
    return this.down && !stillDown().some(({ box }) => box === this.box) ? this.down.words : null;
  }
  // Also where `down` says nothing, since Herdr can have stopped `waits` right after its save.
  waitsNoMore() {
    takeOff(({ box }) => box === this.box);
    this.down = null;
  }
  // The Inbox's box goes on with what the one that stood in for it wrote down (own-words.js), as if it had been written from there.
  goesOnWith({ box, words }) {
    Object.assign(this, { box, down: { words } });
  }
  // Another window's Inbox does, so they're that one's.
  leavesThose() {
    Object.assign(this, { box: `side ${Math.random()}`, down: null });
  }
  // It's dropped from its question's answer too, or it would be up again once that's asked again, and from what's written down for it. A doc that
  // still asks it has it in its box, where you see it, so there it stays.
  putAway({ ask, note }) {
    // Not one that says more than the row did, since you haven't seen that.
    this.offList((one) => one.box !== this.box && one.ask && isSameAsk(one.ask, ask) && hasWords(note, one.words));
    if (!isAskedInDoc(ask)) {
      dropThere({ ask, note });
      // Where it got its doc while an answer was on its way, HQ's line can still have it as well.
      if (ask.doc && ask.boardKey) dropThere({ ask: { ...ask, doc: null, key: ask.boardKey }, note });
    }
    this.setWrote(own().wrote.filter((one) => one.note !== note || !isSameAsk(one.ask, ask)));
    this.unfail([ask]);
  }
  // Words handed over by another box than the Inbox's, or typed as it was started over: over what that box `had`, and with what its question
  // got meanwhile. With HQ closed or the question gone it's `ask` as it was, or something older would come back in their place.
  // `tried` are those that box had here before, which can be kept by now (`writeDown`), and then what it had is those.
  take(ask, words, before, read, { over = typedOver, first = (_as) => {}, tried = [] } = {}) {
    const { note, sent } = this.kept(ask),
      wrote = note == null && !sent && own().wrote.find((one) => isSameAsk(one.ask, ask));
    if (wrote) this.keep(ask, { ...this.kept(ask), pick: wrote.pick, note: wrote.note, read: wrote.read }, wrote.note); // `forget` had it go, and its pick with it.
    const had = tried.findLast(({ as }) => !sent && as === note)?.had ?? before,
      // Home's next try after a stopped one, with lines from elsewhere since. A shorter one can be all there with a line you took out.
      isIn =
        !sent &&
        !tried.some(({ as }) => as === note) &&
        tried.at(-1)?.as === words &&
        words.trim().length > (before ?? "").trim().length &&
        hasWords(note, words),
      as = isIn ? note : over(sent ? null : note, had, words);
    first(as);
    this.note(ask, as, had, read);
  }
  // What was written down (shared/written-down.js): all of it is kept, and only then it's taken off there.
  takeDown(ask, one) {
    this.take(ask, one.words, one.had, one.read, { first: (as) => becomes(one, as), tried: one.tried });
    this.offList(({ box, at }) => box === one.box && at === one.at);
  }
  // Heard first: stopped in between, its page still shows what's on the list, where the other way round it would show those words for good.
  offList(isIts) {
    for (const one of stillDown()) if (isIts(one)) this.heard(one.at);
    takeOff(isIts);
  }

  // The open one stays open in its new words, with the keyboard in its box.
  stay(questions, went = new Map()) {
    const from = this.opened,
      key = from?.startsWith("hq|") ? from.slice(3) : null,
      { said, links } = own();
    if (!key || questions.some((q) => boardKeyOf(q) === key)) return;
    const now =
      questions.find(
        (q) => (said[key]?.asked && goesTo(said[key], q)) || (links[key]?.asked && isSameLine(links[key].asked, q)),
      ) ?? (said[key]?.sent || (isUnsent(said[key]) && this.isOut(key, said[key])) ? null : went.get(key));
    if (now) {
      this.opened = `hq|${boardKeyOf(now)}`;
      this.moved = { from, to: this.opened };
    }
  }
  // One HQ writes another way keeps its answer, sent or not, while its number, its choices, what it asks and whose it is
  // are the same. So it does with the doc question it was joined to, where the answer can be.
  reword(questions, went = new Map()) {
    const { said, links } = own(),
      kept = Object.values(onBoard(said)).filter((answer) => (answer.sent || isUnsent(answer)) && answer.asked?.of),
      joined = Object.values(links).filter((link) => link.doc && link.asked);
    const again = (all, find) =>
      Object.fromEntries(
        questions
          .filter((q) => !all[boardKeyOf(q)])
          .map((q) => [boardKeyOf(q), find(q)])
          .filter(([, one]) => one),
      );
    const moved = (q) => {
      const key = [...went.keys()].find(
        (old) => went.get(old) === q && isUnsent(said[old]) && !this.isOut(old, said[old]),
      );
      return key ? movedTo(q, said[key]) : null;
    };
    const answers = again(said, (q) => kept.find((answer) => goesTo(answer, q)) ?? moved(q)),
      docs = again(links, (q) => joined.find((link) => isSameLine(link.asked, q)));
    if (Object.keys(answers).length || Object.keys(docs).length)
      keepOwn({ said: { ...said, ...answers }, links: { ...links, ...docs } });
  }
  // One sent back asks again once its session has closed. A doc's own is up to Docs.
  follow(groups) {
    this.catchUp();
    for (const group of groups)
      for (const ask of group.asks.filter((one) => !one.doc)) {
        const answer = this.answer(ask),
          here = goneBack(answer);
        if (here) this.keep(ask, here);
        if (!isOut(answer)) continue;
        const now = withBegun(answer);
        if (now !== answer) this.keep(ask, now);
        if (hasLeft(now)) this.keep(ask, cameBack(answer));
      }
  }

  // Closes the open question once it's answered elsewhere, in Docs or in chat, and says whether it did. One opened after it
  // was sent stays open, to change what was picked.
  settle(groups) {
    if (this.fails().length) this.unfail(groups.flatMap((group) => group.asks).filter((ask) => this.answer(ask).sent)); // It went another way.
    return PLACES.filter((which) => this.settles(which, groups)).length > 0;
  }
  settles(which, groups) {
    const id = this[which],
      { group, ask } =
        (id &&
          groups
            .flatMap((group) => group.asks.map((ask) => ({ group, ask })))
            .find(({ group, ask }) => idOf(group, ask) === id)) ||
        {};
    if (!id) this.seen[which] = null;
    if (!ask) return false;
    if (this.pressing.has(id)) return false; // `release` closes that one.
    // One opened while its answer was on its way stays open as that arrives.
    const answer = this.shown(group, ask),
      sent = answer.sent || answer.was?.sent || 0,
      seen = this.seen[which],
      came = Boolean(answer.sent) && seen?.id === id && !seen.going && sent > seen.sent;
    this.seen[which] = { id, sent, going: Boolean(answer.going) };
    if (came) this[which] = null;
    return came;
  }

  // Takes the answers typed in chat, which bin/activity.mjs wrote in the log, as if they had gone from here.
  // `answers` are the log's, the oldest first, `groups` what is asked now, and `there` whether HQ and its board are,
  // which an answer to one of its questions waits for.
  hear(answers, groups, there = true) {
    this.typing?.keep(false);
    this.catchUp();
    const last = shared(HEARD) ?? 0,
      before = shared(WAITING) ?? [],
      typedOnes = answers.filter((one) => one.typed),
      kept = shared(TAKEN),
      { since, names: taken } = kept ?? { since: last, names: [] };
    const fresh = typedOnes.filter(
      (one) => (one.at > since && !taken.includes(lineOf(one))) || before.includes(nameOf(one)),
    );
    // One the log no longer has stays for a while, since a read can miss a day's file, and what is dropped counts as taken.
    const timeOf = (name) => parseInt(name, 10),
      old = Date.now() - TAKEN_DAYS * 86_400_000,
      here = typedOnes.map(lineOf),
      gone = taken.filter((name) => !here.includes(name)),
      dropped = gone.filter((name) => timeOf(name) < old);
    const next = {
      since: Math.max(since, ...dropped.map(timeOf)),
      names: [...new Set([...gone.filter((name) => timeOf(name) >= old), ...here])],
    };
    if (JSON.stringify(next) !== JSON.stringify(kept)) setShared(TAKEN, next);
    // One that waits is let go by its age, since another window's read can be a moment older and miss it.
    const waiting = before.filter((name) => timeOf(name) >= old && !typedOnes.some((one) => nameOf(one) === name));
    if (!fresh.length) {
      if (waiting.join() !== before.join()) setShared(WAITING, waiting);
      return;
    }
    const board = groups.find((group) => group.id === "hq")?.asks ?? [],
      docs = toldKept(DOC_QUESTIONS) ?? [],
      told = new Set();
    for (const one of fresh) {
      const { id, key, title, pick, note, doc, to, typed, at } = one,
        path = doc && slash(doc),
        onBoard = key === `board-${id}`;
      // HQ's board asked it, or else the doc did, whether or not HQ's board asks it too.
      const ask = onBoard
        ? (board.find((ask) => isStill(ask, one)) ?? (path && offBoard(one, path, docs, board)))
        : path && {
            doc: { key: keyOf(path) },
            key,
            path,
            id: id || null,
            title,
            options: docs.find((one) => one.path === path)?.questions.find((q) => q.key === key)?.options ?? [],
          };
      if (!ask && onBoard && (!there || Date.now() - at < BOARD_READ_MS)) waiting.push(nameOf(one));
      if (!ask || Math.max(this.answer(ask).sent ?? 0, correctsAt(this.answer(ask))) >= at) continue;
      // Its letter is the board's, which can be another choice in the doc. HQ has the answer, so it stays as its words.
      const said = { pick: pick || null, note, sent: at };
      const heard = {
        words: null,
        maybe: false,
        ...sentNow(asAsked(ask), onBoard && ask.doc ? inDoc(said, ask.board, ask.options) : said, {
          at,
          to: to || typed,
          who: ask.boardKey || ask.was ? ask.who : null,
          via: ask.boardKey || ask.was ? true : Boolean(to) && to !== typed,
        }),
      };
      // A note written meanwhile still has to go.
      this.keep(ask, merged(this.answer(ask), heard));
      // Nothing says it didn't go, should the same answer's own send fail or find its question gone.
      for (const was of [...this.outgoing.values()]
        .flatMap(({ asks = [] }) => asks)
        .concat([...this.queued.values()].flat().map((one) => one.ask)))
        if (isOne(was, ask)) was.typed = true;
      this.unfail([ask]);
      if (ask.doc && ask.path) told.add(ask.path);
    }
    const latest = Math.max(...fresh.map((one) => one.at));
    if (latest > last) setShared(HEARD, latest);
    if (waiting.join() !== before.join()) setShared(WAITING, waiting);
    for (const path of told) tellDocs(`answered=${path}`);
  }
  waitsToHear() {
    return (shared(WAITING) ?? []).length > 0;
  }

  // `asks` are the ones it's about, since a doc's send holds only what is that doc's.
  sending(group, asks = group.asks) {
    return (
      this.outgoing.has(group.id) ||
      Boolean(own().out[group.id]) ||
      Date.now() - (own().sending[group.id] ?? 0) < SEND_LIMIT ||
      docsOf({ asks }).some(sendUnderWay)
    );
  }
  // Whether any answer, from here or a doc's page, was sent and isn't known to have gone, so it may still come back.
  onWay() {
    return (
      pageSending() ||
      this.pressing.size + this.talking.size > 0 ||
      this.outgoing.size > 0 ||
      Object.keys(own().out).length > 0
    );
  }
  // Whether this answer is on its way or next in line, and so can't be changed. Nor can the rest of a doc that Docs is sending from,
  // which are kept in the same place, or any of a group that another window is sending from.
  holds(group, ask) {
    return this.pressing.has(idOf(group, ask)) || this.goes(group, ask);
  }
  // The same without one whose Send was only just pressed.
  goes(group, ask) {
    const going = this.outgoing.get(group.id),
      { asks = [], next = [] } = own().out[group.id] ?? {};
    if (!going) return Boolean(ask.doc && goingSince(ask.doc, ask.key)) || this.sending(group, [ask]);
    if (this.isDocsOwn(going, ask)) return true;
    // Words alone go on as the question's answer when it gets another choice, so that one waits for them too.
    return (
      [...going.asks, ...(going.along ?? []), ...(this.queued.get(group.id) ?? []).map((one) => one.ask)].some((one) =>
        isOne(one, ask),
      ) || [...asks, ...next].some((one) => !one.picked && follows(one, ask))
    );
  }
  // Whether its doc is held by another send than `going`, where Docs can have it waiting behind this too.
  isDocsOwn(going, ask) {
    return (
      Boolean(ask.doc && goingSince(ask.doc, ask.key)) ||
      docsOf({ asks: [ask] }).some((doc) => isAnothers(doc, idIn(going.id, doc)))
    );
  }
  // Says a send is still under way, or over, to Docs and to another window's sidebar. A board
  // question's doc is held by its path too, since Docs may read the doc for the first time during
  // the send, and could then send the same pick. `id` names the send, so a doc moved during it is found, and each doc's
  // part has a name of its own, so one's answers are never left in another that is held with it.
  markSending(going, at) {
    const { group, id } = going;
    if (at) beats.set(id, at);
    else beats.delete(id);
    const marks = this.marksOf(going, at);
    keepOwn({ sending: at ? { ...own().sending, [group.id]: at } : without(own().sending, group.id) });
    for (const { place, sendId, goes, named } of marks)
      if (at)
        marksDoc(
          place,
          { sending: at, sendId, goes, has: { to: { address: group.to.address, name: group.to.name }, goes: named } },
          group.to,
        );
      else keepAnswers(place, NOT_SENDING);
  }
  // The marks a send has in what Docs keeps, as { place, sendId, goes, named }, `named` being all of it that has a name there: those to leave while it's under way, or those to take off.
  marksOf({ group, id, comments = [], kept, back }, at) {
    const { asks = [], next = [] } = own().out[group.id] ?? {},
      // One pressed since another window's send was taken over isn't in its group, and has its mark all the same.
      docs = docsOf({ asks: [...group.asks, ...asks, ...next, ...(kept?.next ?? [])] }),
      mine = (doc) =>
        [...asks, ...next].filter((ask) => (ask.doc?.key ?? (ask.path && docAt(ask.path).key)) === doc.key);
    // One Docs hasn't been read for has no name there, so then the whole doc waits.
    const ways = (doc) =>
      comments.filter(({ key }) => key === doc.key).flatMap(({ list, at }) => list.map((c) => [wayOf(c), at]));
    const named = (doc) =>
      Object.fromEntries([
        ...mine(doc)
          .filter((ask) => ask.doc)
          .map((ask) => [ask.key, ask.pressed ?? ask.at]),
        ...ways(doc),
      ]);
    return [...docs, ...comments.filter(({ key }) => !docs.some((doc) => doc.key === key))].flatMap((doc) => {
      const sendId = idIn(id, doc);
      return sentAs(doc, sendId)
        .filter((place) =>
          at
            ? (mine(doc).length || ways(doc).length) && !isAnothers(place, sendId) && !waitsForLook(place, back) // Docs can still find out about that one.
            : answersTo(place).sendId === sendId,
        )
        .map((place) => ({
          place,
          sendId,
          goes: mine(doc).every((ask) => ask.doc) ? named(doc) : null,
          named: named(doc),
        }));
    });
  }
  // Every mark is looked at each time, since one can be lost, as with a doc that's moved onto its path. Only then, or once one is
  // old or from before the clock was set back, are they written.
  renew(cx) {
    const now = Date.now(),
      isFresh = (at) => at <= now && now - at < RENEW_MS;
    this.letDead(now, cx);
    for (const going of this.outgoing.values()) {
      beats.set(going.id, now);
      const isHeld = this.marksOf(going, now).every(({ place, sendId }) => {
        const kept = answersTo(place);
        return kept.sendId === sendId && isFresh(kept.sending);
      });
      if (!isHeld || !isFresh(own().sending[going.group.id])) this.markSending(going, now);
    }
  }

  // What has been on its way for long enough to say so, as { group, asks } by the session it's for.
  // So has what the Docs page sent for a doc that none of the groups asks for: `asked` is the paths they do. Comments on their own
  // have no asks, but `comments`, how many, and `since`.
  late(groups, asked) {
    const docs = (toldKept(DOC_QUESTIONS) ?? [])
      .filter((doc) => !asked.has(doc.path) && answersTo(doc).goesTo)
      .map((doc) => ({
        id: doc.path,
        to: answersTo(doc).goesTo,
        asks: doc.questions.map((q) => ({ ...q, doc, path: doc.path })),
      }));
    const alone = [...this.outgoing.values()]
      .filter(({ asks, comments }) => !asks?.length && isLate(comments?.[0]?.at))
      .map(({ group, comments }) => ({ group, asks: [], comments: countOf(comments), since: comments[0].at }));
    return [...groups, ...docs]
      .map((group) => ({
        group,
        asks: group.asks.filter((ask) => !this.answer(ask).sent && isLate(this.since(group, ask))),
      }))
      .filter(({ asks }) => asks.length)
      .map((one) => ({ ...one, since: Math.min(...one.asks.map((ask) => this.since(one.group, ask))) }))
      .concat(alone);
  }
  // The numbers and picks of a few answers, like "41A, 42A and 43B", or null for more, or for one without either.
  tagsOf(asks) {
    const tags = asks.map((ask) => {
      const { pick } = this.answer(ask);
      return ask.id && pick ? `${ask.id}${shownLetter(pick)}` : null;
    });
    return tags.includes(null) || tags.length > 3
      ? null
      : tags.length > 1
        ? `${tags.slice(0, -1).join(", ")} and ${tags.at(-1)}`
        : tags[0];
  }

  waiting(group) {
    return group.asks.filter((ask) => {
      const a = this.answer(ask);
      return isAnswered(a) && !a.sent;
    });
  }
  // Shows what was picked and keeps it two frames later, since keeping it draws every mod in the window again, and a press has to
  // look pressed before that. `picks` are { group, ask, letter }. Whatever else reads or keeps an answer has it from here on:
  // `kept` gives it, and what changes any of them keeps it first (`catchUp`), a sidebar that reloaded meanwhile too.
  press(picks, cx) {
    this.marks(picks);
    cx.notify();
    cx.timer.after(NEXT, (cx) => {
      this.keepAll();
      cx.notify();
    });
  }
  keepAll() {
    this.typing?.keep();
    this.catchUp();
  }
  // The first half of that, for one that's drawn by itself before the rest is. It saves nothing, which could be cut off before this shows.
  marks(picks) {
    for (const { group, ask, letter } of picks) {
      const id = idOf(group, ask),
        read = this.reading(ask),
        next = this.holds(group, ask) ? null : this.picked(ask, letter, this.kept(ask), read);
      if (!next) continue;
      // One at most waits for each question: several quick picks come to what the last one made. One that was cut off right after its save
      // stays too, since Docs hasn't heard of it.
      const now = this.saved(ask),
        to = next.value;
      dropPressed(id, (one) => !(one.began && isKeptIn(one, now)));
      const over = this.kept(ask);
      if (!isKeptIn({ to }, over))
        pressed().push({ id, group, ask, letter: pickOf(to) ?? pickOf(over), read, over: pickOf(over), to });
    }
  }
  // `now` with a pick that was pressed and isn't kept yet. Only the letter is held, never the whole answer, so words kept since stay on it. It
  // goes on top of the pick it was made over, and where that's another by now, like one made in Docs since, the newer one stands.
  withPress(one, now) {
    if (isKeptIn(one, now) || pickOf(now) !== one.over) return now;
    try {
      return this.picked(one.ask, one.letter, now, one.read)?.value ?? now;
    } catch {
      return now; // A bug, which `catchUp` says. Every row, count and button asks for this, so none of them would show.
    }
  }
  // Each stays among those pressed until it's kept, since Herdr stops whatever runs too long on a busy computer, and that lost the pick
  // (2026-12-25). So what's cut off is done over by the next that asks, and until then it still shows as picked and goes with Send.
  catchUp() {
    const all = pressed();
    for (let i = 0; i < all.length;) {
      const one = all[i];
      // Another answer to its doc is on its way, so this one waits until that's over. One that's on its way itself is no longer changed.
      if (this.holds(one.group, one.ask) && !this.since(one.group, one.ask)) {
        i++;
        continue;
      }
      try {
        this.keepPressed(one);
      } catch (e) {
        // A bug, since what Herdr stops never gets here. One that can't be kept mustn't hold up the others, and still goes with Send.
        console.error(`a pick that couldn't be kept: ${e?.message ?? e}`);
        i++;
        continue;
      }
      const at = all.indexOf(one);
      if (at >= 0) all.splice(at, 1);
    }
  }
  // Without what's typed in its box, which that keeps by itself: kept here too, a word you then corrected went out with its correction.
  keepPressed(one) {
    const { group, ask, letter, read, over, began } = one;
    if (this.holds(group, ask)) return;
    const now = this.saved(ask);
    // Kept already, by a try that was cut off and is finished here, or the same pick came from elsewhere. To press it once more would
    // take it back.
    if (isKeptIn(one, now)) {
      if (began) this.keepPick(ask, { value: now, was: began.was }, began.note);
      return;
    }
    const next = pickOf(now) === over && this.picked(ask, letter, now, read);
    if (!next) return;
    one.began = { was: next.was, note: now.note ?? null };
    this.keepPick(ask, next, one.began.note);
  }
  keepPick(ask, { value, was }, before = null) {
    this.unfail([ask]);
    this.keep(ask, value, before);
    // Docs marked the doc done once this went, so it asks again there, or is done again once the change is taken back.
    if (was && ask.doc && ask.path) tellDocs(`changed=${ask.path}`);
  }
  pick(group, ask, letter) {
    if (this.holds(group, ask)) return;
    this.typing?.keep();
    this.catchUp();
    const next = this.picked(ask, letter);
    if (!next) return;
    dropPressed(idOf(group, ask)); // It's in `next`.
    this.keepPick(ask, next);
  }
  // The answer once `letter` is picked, and what went before it, as { value, was }, or null where that changes nothing.
  // A question already sent can be answered again: a new pick waits to be sent like the first,
  // and taking it back, or picking what was sent, leaves the answer that went.
  picked(ask, letter, answer = this.answer(ask), read = this.reading(ask)) {
    // `asked` stays with it, since a doc that asks for its number finds it by that, and so does its question once it's worded another way.
    const isUnsure = this.isUnsure(ask, answer),
      { pick, note, words: went, sent, was: before, asked, told } = answer,
      out = isOut(answer),
      was = sent ? { pick, note, words: went, sent, asked, told, back: out } : (before ?? null);
    if (sent && pick === letter) return null;
    const back = was && (pick === letter || was.pick === letter),
      words = (n) => (n ?? "").trim();
    // The note it was sent back with is told already, so a pick starts without it. A note written since still has to go.
    const value =
      back && !isUnsure && words(note) === (was.back ? "" : words(was.note))
        ? { ...was, copied: null, was: null }
        : {
            pick: back ? was.pick : pick === letter ? null : letter,
            note: out ? "" : note,
            read,
            words: null,
            sent: null,
            copied: null,
            was,
            back: false,
            returned: false,
            told: out ? askedAgain(answer).told : (told ?? null),
            ...(answer.corrects && { corrects: answer.corrects }),
            ...((isUnsure || answer.maybe) && { maybe: isUnsure }),
            asked: { ...asked, ...knownBy(asAsked(ask)) },
          };
    return { value, was };
  }
  // HQ reads a letter by its board, so where the doc's is another choice the answer says which. And "Done" says what was done, since its number
  // can be something else by the time it's read.
  spelled(ask, { pick, note }) {
    if (!pick && note?.trim() === DONE && !ask.options.length) return { ...ask, did: ask.title };
    if (ask.again) {
      const { pick: old, says: meant } = ask.again,
        now = says(ask.options, pick);
      return pick && old && pick !== old
        ? { ...ask, says: `${now ? `${now}, ` : ""}instead of ${old}${meant ? `: ${meant}` : ""}` }
        : ask;
    }
    return ask.board && ask.doc && pick && !sameChoice(pick, ask.board, ask.options)
      ? { ...ask, says: says(ask.options, pick) }
      : ask;
  }
  leftToRecommend(group) {
    return group.asks.filter(
      // One that's live already has its pick.
      (ask) => !ask.alone && !ask.live && !this.holds(group, ask) && !isAnswered(this.answer(ask)) && recommended(ask),
    );
  }
  // Those it leaves, since each needs an answer of its own.
  leftOut(group) {
    return group.asks.filter((ask) => ask.alone && !ask.live && !isAnswered(this.answer(ask)) && recommended(ask));
  }
  // And those with nothing to pick, which only your own words answer.
  wordless(group) {
    return group.asks.filter(
      (ask) => !ask.options.length && !ask.live && !this.holds(group, ask) && !isAnswered(this.answer(ask)),
    );
  }
  recommend(groups, cx) {
    this.press(
      // One you picked since the button was drawn has its answer, and the same letter again would take that back.
      groups.flatMap(([group, asks]) =>
        asks.filter((ask) => !this.kept(ask).pick).map((ask) => ({ group, ask, letter: recommended(ask).letter })),
      ),
      cx,
    );
  }

  // An answer in full: its pick with that choice's words, and its note, unless that's `aside`.
  meant(ask, aside = false) {
    const { pick, note } = this.answer(ask);
    return JSON.stringify([pick ?? null, alike(says(ask.options, pick)), aside ? null : (note?.trim() ?? "")]);
  }

  // Every send that didn't go, or may not have (`maybe`), whichever window's sidebar sent it.
  fails() {
    return [...this.failed, ...own().lost];
  }
  // Whether `ask` is the line `was` went from, in other words now, and still has what went.
  isLeftOn(was, ask, answer = this.answer(ask)) {
    return (
      Boolean(was.boardKey && ask.boardKey) &&
      this.keysOf(ask.boardKey).includes(was.boardKey) &&
      isWhatWent(was, { ...answer, asked: { of: sameAs({ id: ask.id, options: ask.options }) } })
    );
  }
  // Why a send didn't go, under the first of its questions that still has that answer to send, with how many do.
  failure(group, ask) {
    for (const { to, asks, why, maybe, comments } of this.fails()) {
      const left = this.waiting(group).filter((one) =>
        asks.some(
          (was) =>
            this.isLeftOn(was, one) ||
            (isOne(whereNow(was), one) && (was.picked ?? null) === (this.answer(one).pick ?? null)),
        ),
      );
      if (maybe && left[0] && isOne(left[0], ask))
        return `${to} may have ${left.length > 1 ? (this.tagsOf(left) ?? `these ${left.length}`) : "this"} already: ${why || "the sidebar reloaded while it was sending"}. Look there before you send again.`;
      if (left[0] && isOne(left[0], ask))
        return saysOfLost(
          left.map((one) => one.doc && answersTo(one.doc).lost?.[one.key]).filter(Boolean),
          `Couldn't send to ${to}: ${why}. Your ${left.length > 1 ? "answers" : "answer"}${comments ? ` and ${comments > 1 ? "comments" : "comment"}` : ""} ${left.length > 1 || comments ? "are" : "is"} still here.`,
        );
    }
    // What the Docs page was sending when it closed says so here too, under the first of those that ended the same way.
    const lost = ask.doc && answersTo(ask.doc).lost,
      one = lost?.[ask.key];
    if (!one)
      return isUnsent(this.answer(ask)) && this.isUnsure(ask)
        ? "An earlier change may have arrived already. Send this one, and it's the one that counts."
        : null;
    const same = this.waiting(group).filter(
      (other) => other.doc?.key === ask.doc.key && lost[other.key]?.maybe === one.maybe && !this.since(group, other),
    );
    return same[0] && isOne(same[0], ask) ? lostSays(same.map((other) => lost[other.key])) : null;
  }
  // The rest of them, whose answer no question in `groups` has now: { says, ask, to, at } for each, `at` being the address of the one it was for. It says which question it was for, so
  // it's never told of under another, and stays until that one is answered or it's dismissed.
  missed(groups) {
    const asked = groups.flatMap((group) => group.asks);
    return this.fails()
      .filter((one) => !one.maybe)
      .flatMap(({ to, at, asks, why }) =>
        asks.flatMap((old) => {
          const was = whereNow(old),
            ask = asked.find((one) => isOne(was, one) || this.isLeftOn(old, one)),
            kept = was.doc && answersTo(was.doc).said[was.key],
            answer = ask ? this.answer(ask) : kept;
          // Sent another way since the press, like in Docs or in chat, or it has another answer now.
          if (
            ask
              ? answer.sent || (was.picked ? answer.pick : isAnswered(answer))
              : answer?.sent >= was.at || (was.picked && answer?.pick && answer.pick !== was.picked)
          )
            return [];
          if (this.isTakenBack(was, ask)) return [];
          const name = was.picked ? `${was.id ?? ""}${shownLetter(was.picked)}` : was.id ? `note on ${was.id}` : "note";
          return [
            {
              ask: was,
              to,
              at,
              says: `Your ${name} for \u201c${capital(titleOf(was))}\u201d didn't go to ${to}: ${why}.${!ask && isUnsent(kept || undefined) ? " It's still in the doc." : ""}`,
            },
          ];
        }),
      );
  }
  // Whether its pick was taken back, in Docs or another window, rather than lost with its question: that leaves an answer without
  // it. `ask` is what asks it now, if anything does.
  isTakenBack(was, ask) {
    const now = ask
      ? (this.early(ask, (early) => early) ?? (ask.doc ? answersTo(ask.doc) : own()).said[ask.key])
      : was.doc && answersTo(was.doc).said[was.key];
    return (
      Boolean(now?.asked?.of) &&
      !(was.picked ? now.pick : isAnswered(now)) &&
      (!ask || alike(says(was.options, was.picked)) === alike(says(ask.options, was.picked)))
    );
  }
  // `comments` is how many were to go with them.
  fail(group, asks, why, comments = 0) {
    this.unfail(asks);
    const left = asks.filter((ask) => !ask.typed);
    if (left.length)
      this.failed.push({
        to: called(group.to.name, group.to.address),
        at: group.to.address,
        asks: left,
        why,
        comments,
      });
  }
  // Nor is it said of one asked again with other choices, once that is answered.
  unfail(asks) {
    // One that may have arrived is still so once nothing says it any more, also while you change it again.
    for (const ask of asks) {
      const answer = this.kept(ask);
      if (!answer.maybe && this.isUnsure(ask, answer)) this.keep(ask, { ...answer, maybe: true });
    }
    const { lost } = own(),
      without = (all) =>
        all
          .map((one) => ({
            ...one,
            asks: one.asks.filter((old) => {
              const was = whereNow(old);
              return !asks.some((ask) => isOne(was, ask) || isAskedAgain(was, ask) || this.isLeftOn(old, ask));
            }),
          }))
          .filter((one) => one.asks.length),
      left = without(lost),
      many = (all) => all.reduce((sum, one) => sum + one.asks.length, 0);
    this.failed = without(this.failed);
    if (many(left) !== many(lost)) keepOwn({ lost: left });
  }

  // Keeps what a send under way said where a reload can't lose it, or lets it go.
  remember(id, more) {
    const { out } = own();
    keepOwn({ out: more ? { ...out, [id]: { ...out[id], ...more } } : without(out, id) });
  }
  // The same for `going`, which has it too. Another window takes over one that was quiet for long (`resume`), as after the computer stood
  // still, and from then on only that one sends it: `by` says whose it is.
  keepGoing(going, more) {
    if (!going.by) {
      going.by = `by-${Math.random()}`;
      this.remember(going.group.id, { ...more, by: going.by });
    } else if (this.isOurs(going)) this.remember(going.group.id, more);
    going.kept = { ...going.kept, ...more };
  }
  isOurs(going) {
    return own().out[going.group.id]?.by === going.by;
  }
  // The same, asked at each step of it, by which it's known to be at it still: Herdr ends whatever runs too long on a busy computer, for good and
  // without a word, and all that was sent after such a one waited behind it for ever (2026-12-25).
  goesOn(going) {
    going.seen = Date.now();
    return this.isOurs(going);
  }
  // What can't be stopped sooner, up to `until`, says nothing meanwhile.
  isBusyTill(going, until) {
    going.seen = until;
    this.keepGoing(going, { until });
  }
  // Lets go of one that was ended so, for `resume` to finish as after a reload. Only a few ticks in a row say it: a computer that wakes can
  // run this before the send does.
  letDead(now, cx) {
    for (const [id, going] of this.outgoing) {
      going.seen ??= now;
      going.silent = now - going.seen > DEAD_MS ? (going.silent ?? 0) + 1 : 0;
      if (going.silent < 3) continue;
      console.log(
        `tc-side: a send to ${called(going.group.to?.name, going.group.to?.address)} was cut off, so it's looked up and finished`,
      );
      this.outgoing.delete(id);
      beats.delete(going.id);
      const queued = (this.queued.get(id) ?? []).filter((one) => !one.isKept); // The others are kept with it.
      this.queued.delete(id);
      if (this.isOurs(going)) {
        if (queued.length) this.queued.set(id, queued); // Behind it still.
        continue;
      }
      // Another window finished it, or is at it, and has none of these.
      this.endGoing(going);
      if (queued.length) cx.spawn((cx) => this.sendStill(going.group, queued, cx));
    }
  }
  // Once it's over, which gives whether it was still ours.
  endGoing(going) {
    const isOurs = this.isOurs(going);
    if (isOurs) this.remember(going.group.id, null);
    if (own().out[going.group.id]?.id !== going.id) this.markSending(going, null); // Or the one that took it over is at it still.
    return isOurs;
  }
  // Takes over a send whose sidebar reloaded before it heard how it went. It has to be quiet twice, since a computer that wakes can
  // run this before the window that's still sending says so. It's marked as sending again at once, so no other window takes it too.
  resume(cx) {
    this.saysCut(cx);
    for (const [id, was] of Object.entries(own().out)) {
      const last = own().sending[id] ?? 0;
      if (this.outgoing.has(id) || quietFor(was.id, last) < LOST_MS) {
        this.quiet.delete(was.id);
        continue;
      }
      if (!this.quiet.delete(was.id)) {
        this.quiet.add(was.id);
        continue;
      }
      const group = {
          id,
          to: { address: was.at, name: was.to, chat: was.chat ?? null },
          asks: [...was.asks, ...was.next],
        },
        going = { group, id: was.id, asks: was.asks, comments: was.comments ?? [], next: was.next, kept: was };
      going.back = Date.now();
      going.seen = Math.max(Date.now(), was.until ?? 0); // It looks for longer than one step takes.
      this.keepGoing(going, {}); // Ours now.
      this.outgoing.set(id, going);
      this.markSending(going, Date.now());
      cx.spawn((cx) => this.takeUp(was, going, last, cx));
    }
    // And a doc's comments that still waited for their turn.
    for (const [name, was] of Object.entries(own().talks)) {
      if (quietFor(name, was.seen) < LOST_MS) this.quiet.delete(name);
      else if (!this.quiet.delete(name)) this.quiet.add(name);
      else cx.spawn((cx) => this.sendComments({ ...was, chat: was.chat ?? null, name }, cx));
    }
  }
  // Finishes it: what has arrived counts as sent, and what hasn't is sent, with what waited behind it. Where nothing can tell, or
  // the question isn't as it went, it comes back saying so, and only a press sends it again.
  async takeUp(was, going, last, cx) {
    const { id, to } = going.group,
      { chat } = to, // What it was pressed for.
      since = Math.min(...[...was.asks, ...going.comments].map((one) => one.pressed ?? one.at));
    let isHere = false,
      maybe = was.words === undefined; // As a version before this one kept it.
    try {
      if (was.words) isHere = await hasArrived(was.at, { text: was.words, since, last, until: was.until }, cx);
    } catch {
      maybe = true;
    }
    if (this.outgoing.get(id) !== going) return; // Let go of meanwhile, and another is at it.
    const isTaken = !this.isOurs(going), // By another window again, which can have finished it and be at the next by now.
      pressed = (this.queued.get(id) ?? []).filter((one) => !isTaken || !one.isKept); // Meanwhile, so behind all of this.
    this.queued.delete(id);
    this.outgoing.delete(id);
    this.endGoing(going);
    cx.notify();
    if (isTaken) {
      if (pressed.length) await this.sendStill(going.group, pressed, cx);
      return;
    }
    // One you pressed again since goes by that press, which can be for another chat.
    was = { ...was, next: was.next.filter((one) => !pressed.some(({ ask }) => isOne(one, ask))) };
    const left = own().wrote.find((one) => leftId(one) === id);
    if (left && !maybe) {
      // The version before 12/28 sent these to whichever session had the name.
      if (!isHere && left.ask.again && was.at !== this.hq()?.address) {
        this.leaving.set(id, { why: "HQ passes these on now, so send them once more", to });
        return cx.notify();
      }
      return this.sendLeft(left, to, cx, isHere);
    }
    if (!was.asks.length && !maybe) {
      const [doc] = going.comments;
      return isHere ? this.commentsGone(going) : this.sendComments({ ...doc, to, chat }, cx);
    }
    const choices = (options) =>
        options?.map(({ letter, label, why, more, recommended }) => [letter, label, why, more, recommended]),
      question = ({ id, key, boardKey, path, title, inDoc, options, board }) =>
        JSON.stringify([id, key, boardKey, path, title, inDoc, choices(options), choices(board)]),
      matches = (one, ask) => !this.isBehind(ask) && question(one) === question(ask),
      group = this.now().find((one) => one.id === id && one.to?.address === was.at),
      still = (ones) =>
        (group?.asks ?? []).filter((ask) => {
          const { pick, note, sent } = this.answer(ask),
            one = !sent && ones.find((one) => isOne(one, ask));
          return (
            one &&
            matches(one, ask) &&
            (pick ?? null) === (one.picked ?? null) &&
            (note ?? "").trim() === (one.note ?? "").trim()
          );
        }),
      // As they were pressed before the reload, which is what tells whether one that may have arrived goes again.
      ids = (asks) =>
        asks.map((ask) => {
          const { pressed, at } = [...was.asks, ...was.next].find((one) => isOne(one, ask));
          this.pressedAt.set(idOf(group, ask), pressed ?? at);
          return idOf(group, ask);
        }),
      asks = still(was.asks),
      next = maybe ? [] : still(was.next),
      isBack = maybe || (!isHere && asks.length < was.asks.length);
    const dropped = isBack ? was.next : was.next.filter((one) => !next.some((ask) => isOne(one, ask)));
    this.loses(isBack ? was : { ...was, asks: [], comments: [], next: dropped }, maybe, cx);
    // HQ takes a question off its board as it gets the answer, so what has arrived goes by what was kept of it.
    if (isHere) this.send(group ?? going.group, cx, [], { came: was });
    const ways = waysOf(going.comments),
      nextOf = (ask) => was.next.find((one) => isOne(one, ask)),
      // With when it was pressed, which tells what may have arrived since.
      pressedOf = (ask, ones) => {
        const { pressed, at } = ones.find((one) => isOne(one, ask));
        return { ...ask, pressed: pressed ?? at };
      },
      sends = [
        ...(isHere || isBack
          ? []
          : [[chat, asks.map((ask) => ({ ask: pressedOf(ask, was.asks), id: idOf(group, ask), ways }))]]),
        // Pressed again right behind it, so what waited goes after that one as it did.
        ...(isBack
          ? []
          : [...Map.groupBy(next, (ask) => nextOf(ask).chat ?? null)].map(([its, asks]) => [
              its,
              asks.map((ask) => ({
                ask: pressedOf(ask, was.next),
                id: idOf(group, ask),
                ways: nextOf(ask).ways ?? [], // None from before 12/27, which didn't write them down.
                matches: (_group, now) => matches(ask, now),
              })),
            ])),
      ],
      turned = sends.flatMap(([its, all]) => {
        if (!all.length) return [];
        return this.sendThose(group, cx, ids(all.map(({ ask }) => ask)), its, all).left;
      }),
      goes = pressed.length ? this.sendStill(group ?? going.group, pressed, cx) : null,
      others = waysIn([
        ...(isHere || isBack ? [{ ways }] : []),
        ...sends.flatMap(([, all]) => all).filter(({ ask }) => !turned.some((one) => one.ask === ask)),
        ...pressed,
      ]);
    // After the answers, which would be turned away while a doc's comments are on their way.
    for (const { ways, chat: its = null, pressed: since, at, ...ask } of dropped)
      turned.push({ ask, ways, to: was.at, chat: its, at: since ?? at, why: isBack ? RELOADED : null });
    for (const one of turned) this.sendsAlone(group ?? going.group, one, others, cx);
    await goes;
  }
  // Says of what couldn't be finished that it's back, `maybe` for one that may have arrived, with `slow` where no reload was in the way.
  loses(was, maybe, cx, slow = "") {
    const { to, at, asks, next } = was,
      why = RELOADED;
    if (asks.length || next.length) {
      this.unfail([...asks, ...next]);
      keepOwn({
        lost: [
          ...own().lost,
          ...(asks.length ? [{ to, at, asks, why: maybe ? slow : why, maybe }] : []),
          ...(next.length ? [{ to, at, asks: next, why }] : []),
        ],
      });
    }
    for (const doc of was.comments ?? []) {
      // Those of an answer say it under that too, and go again only with a press all the same.
      const waits = doc.list.map(wayOf).filter((one) => isStillYours(doc, one));
      lostTo(doc, waits, { to, maybe, by: slow ? "slow" : "sidebar" });
    }
    cx.notify();
  }

  // Shows that a Send was pressed: `parts` are [group, asks], held from here on. Their boxes are closed first, with the words in them kept, so
  // no key after the press is part of it. Nothing is sent yet, and it looks sent all the same. What it gives goes to `release` two frames
  // later. A sidebar that reloads before then has them all as answers not sent. `docs` are those whose comments go on their own.
  // `chat` is the one they were pressed for, where another panel knows.
  hold(parts, docs = [], chat = undefined) {
    for (const { key } of docs) this.talking.set(keyNow(key), Date.now());
    this.catchUp(); // A pick isn't kept once it's held.
    const shown = new Map(parts.flatMap(([, asks]) => asks.map((ask) => [ask, this.meant(ask)])));
    closeBoxes([...shown.keys()].flatMap(namesOfAsked));
    // Words another box or its doc had for it as well are with yours now. You haven't seen them as one, so that's shown first, and the next press sends it.
    const goes = parts
      .map(([group, asks]) => [group, asks.filter((ask) => shown.get(ask) === this.meant(ask))])
      .filter(([, asks]) => asks.length);
    const held = goes.map(([group, asks]) => [group, asks.map((ask) => this.asPressed(group, ask, chat))]);
    for (const { key } of goes.flatMap(([, asks]) => this.commentsWith(asks))) this.along.add(key);
    for (const [group, asks] of goes)
      for (const ask of asks) {
        const id = idOf(group, ask),
          now = Date.now();
        this.pressing.set(id, now);
        this.pressedAt.set(id, now);
      }
    return held;
  }
  // Notes a press for as long as it's only drawn as sent.
  presses(held, docs) {
    const press = {
      by: this,
      seenBy: new Set(), // Every window looks.
      asks: held.map(([group, next]) => [
        { id: group.id, to: group.to },
        next.map(({ ask }) => ask),
        new Set(next.flatMap(({ ways }) => ways)).size,
      ]),
      docs,
    };
    drawnOnly.add(press);
    return press;
  }
  begins(press) {
    return drawnOnly.delete(press);
  }
  // Says of those a reload ended that they didn't go. Which chat was there at the press isn't known by then, so only another press sends them.
  saysCut(cx) {
    for (const press of drawnOnly) {
      if (press.by === this) continue;
      // Another window's can still begin until the next look, also after a freeze.
      if (!press.seenBy.has(this)) {
        press.seenBy.add(this);
        continue;
      }
      this.begins(press);
      for (const [group, asks, comments] of press.asks) this.fail(group, asks, CUT, comments);
      for (const doc of press.docs) this.saysUnsent(doc.key, doc.to, doc.list, CUT);
      cx.notify();
    }
  }
  saysUnsent(key, to, list, why) {
    this.unsaid.set(key, {
      why: `Couldn't send to ${called(to.name, to.address)}: ${why}. ${list.length > 1 ? "They're" : "It's"} still here.`,
      ways: list.map(wayOf),
    });
  }
  // Lets them go: each is sent, or says why it wasn't. Where one was answered closes with it, and what's opened there next stays.
  release(held, cx) {
    const ids = held.flatMap(([group, next]) => next.map(({ ask }) => idOf(group, ask)));
    for (const id of ids) this.pressing.delete(id);
    this.along.clear();
    this.typing?.keep();
    this.catchUp();
    for (const which of PLACES) if (ids.includes(this[which])) this[which] = null;
    const going = Promise.all(held.map(([group, next]) => this.sendStill(group, next, cx)));
    cx.notify(); // One that doesn't go changes nothing else that would draw why.
    return going;
  }
  // When its Send was pressed, once: a later one has its own.
  pressed(group, ask) {
    const id = idOf(group, ask),
      at = this.pressedAt.get(id) ?? Date.now();
    if (!this.pressing.has(id)) this.pressedAt.delete(id);
    return at;
  }
  // Whether its Send was only just pressed, which took its words out of the box: it has no box till `release` closes it.
  isShut(id) {
    return this.pressing.has(id);
  }
  // An answer as it was when its Send was pressed. `ways` are the comments that go along, as they said it then: one that's new or says
  // something else by the time it goes was never confirmed, so it stays yours and the rest goes without it (481a, 12/27).
  asPressed(group, ask, chat = chatAt(group.to.address), ways = waysOf(this.commentsWith([ask]))) {
    const { pick, note } = this.answer(ask);
    return {
      ask: { ...ask, picked: pick, note, at: Date.now(), pressed: this.pressed(group, ask) },
      meant: this.meant(ask),
      ways,
      to: group.to.address,
      chat, // Which one is there now (deliver.js).
    };
  }

  // Sends the answers named in `ids` (`idOf`), or all that wait. One sent while another to the same session is on its way
  // goes right after it, since they're kept in the same places, and only if it's still asked by the same session and answered as it was then.
  // `came` is one a reload cut off that has arrived, as it was kept, which only has to be said (`takeUp`).
  // `chat` is the one it was pressed for, and `confirmed` has what each was pressed with, as { id, ways, matches }: no other comments go along.
  async send(
    group,
    cx,
    ids = this.waiting(group).map((ask) => idOf(group, ask)),
    { came = null, chat = chatAt(group.to.address), confirmed = [] } = {},
  ) {
    this.typing?.keep();
    const pressOf = (ask) => confirmed.find(({ id }) => id === idOf(group, ask));
    if (this.outgoing.has(group.id)) {
      const more = group.asks
        .filter((ask) => ids.includes(idOf(group, ask)) && !this.holds(group, ask))
        .map((ask) => ({
          ...this.asPressed(group, ask, chat, pressOf(ask)?.ways),
          matches: pressOf(ask)?.matches,
          isKept: this.isOurs(this.outgoing.get(group.id)),
        }));
      this.unfail(more.map(({ ask }) => ask));
      if (more.length) {
        this.queued.set(group.id, [...(this.queued.get(group.id) ?? []), ...more]);
        this.keepNext(group.id);
        void this.tellsWhose(group.id, more);
        this.markSending(this.outgoing.get(group.id), Date.now());
        cx.notify();
      }
      return;
    }
    if (!came) for (const doc of docsOf(group)) endsCut(doc, group.to);
    // One that waited, or that a reload cut off, was pressed before.
    const pressedAt = (ask) => this.pressedAt.get(idOf(group, ask)) ?? Date.now(),
      list = came
        ? came.asks
        : this.waiting(group)
            .filter((ask) => ids.includes(idOf(group, ask)))
            .filter((ask) => !ask.doc || !mayHaveSince(ask.doc, ask.key, pressedAt(ask)))
            .map((ask) => ({ ...ask })),
      began = came ? Math.min(...list.map(({ pressed, at }) => pressed ?? at)) : Date.now();
    // What doesn't go now goes by its next press, not by this one.
    const isBusy = !came && this.sending(group, list);
    for (const id of ids)
      if (!came && (isBusy || !list.some((ask) => idOf(group, ask) === id))) this.pressedAt.delete(id);
    if (!list.length) return;
    if (isBusy) {
      // Its doc has something else on its way. One that's on its way itself has nothing to say.
      const left = list
        .filter((ask) => !this.since(group, ask))
        .map((ask) => ({ ...ask, picked: this.answer(ask).pick, note: this.answer(ask).note }));
      if (left.length) this.fail(group, left, "another answer was on its way");
      cx.notify();
      return;
    }
    const went = Object.fromEntries(
        list.map((ask) => [
          ask.key,
          { ...this.answer(ask), ...(came && { pick: ask.picked ?? null, note: ask.note ?? "" }) },
        ]),
      ),
      // A doc's comments go by the last press on an answer to that doc, which is what they went along with.
      pressedFor = ({ path }) =>
        Math.max(...list.filter((ask) => ask.path && slash(ask.path) === slash(path)).map(pressedAt)),
      ways = confirmed.length ? list.flatMap((ask) => pressOf(ask)?.ways ?? []) : null,
      comments =
        came?.comments ??
        withOnly(
          (ways ? this.confirmed(ways) : this.commentsWith(list)).map((doc) => ({ ...doc, at: began })),
          (doc, way) => !mayHaveSince(doc, way, pressedFor(doc)),
        ),
      going = { group, id: `side-${Date.now()}-${Math.random()}`, asks: list, comments };
    for (const { key } of comments) this.unsaid.delete(key);
    this.unfail(list);
    let why = null,
      isElse = false, // Whether it was for another chat than the one that's there.
      isUnknown = false; // Whether it may have arrived all the same.
    const words = answerText(
        group.title ?? (group.again ? list[0].title : null), // It has left the board, so its number alone may say nothing.
        list.map((ask) => this.spelled(ask, went[ask.key])),
        went,
        fromHere(list[0]),
      ),
      isWhole = !comments.length;
    this.link([group]); // The session may take a question out of its doc as soon as it has the answer.
    this.outgoing.set(group.id, going);
    this.keepGoing(going, {
      id: going.id,
      to: called(group.to.name, group.to.address),
      at: group.to.address,
      asks: list.map((ask) => ({
        ...ask,
        picked: went[ask.key].pick,
        note: went[ask.key].note,
        at: began,
        pressed: this.pressed(group, ask),
      })),
      comments,
      next: [],
      words: isWhole ? words : null, // For `takeUp`.
    });
    this.markSending(going, Date.now());
    cx.notify();
    try {
      if (!came) {
        const its = await chat;
        this.keepGoing(going, { chat: its });
        await deliver(
          { address: group.to.address, chat: its, shorter: () => this.shorten(going) },
          isWhole ? words : this.saysNow(going, words, group.title && docsOf(group).length === 1 ? true : "named"),
          cx,
          (until) => this.isBusyTill(going, until),
          () => this.takeAlong(group, going),
          () => this.goesOn(going),
        );
      }
      this.commentsGone(going);
      for (const ask of list) this.went(group, ask);
      const at = Date.now(),
        asked = this.now().find((one) => one.id === group.id)?.asks ?? [];
      // One HQ worded another way meanwhile has a copy of its answer (`reword`), which went too.
      const again = (ask) =>
        asked.filter(
          (one) =>
            !ask.doc &&
            one.boardKey !== ask.boardKey &&
            (isOne(ask, one) || (!went[ask.key].pick && follows(ask, one))),
        );
      for (const ask of list)
        for (const there of ask.doc
          ? sentAs(ask.doc, idIn(going.id, ask.doc)).map((doc) => ({ ...ask, doc }))
          : [ask, ...again(ask)]) {
          // Its line can have been given a doc meanwhile, where the letter can be another choice, so it's compared in the board's.
          const found = there.doc && !ask.doc,
            now = (found && this.early(there, (early) => early)) || this.answer(there),
            sent = {
              read: went[ask.key].read, // For Undo.
              ...sentNow(
                asAsked(there),
                { pick: went[ask.key].pick, note: went[ask.key].note },
                { at, ...toldOf(ask, group) },
              ),
            };
          const stands = unchanged(went, { [ask.key]: now })(ask) ? sent : landed(now, went[ask.key], sent, began);
          if (!stands) continue;
          this.keep(there, found ? inDoc(stands, ask.board, there.options) : stands);
          if (found && there.path) tellDocs(`answered=${there.path}`);
        }
      this.dropsOlder(list, went, asked);
      // Its question can be gone by now, with nothing left to mark, and its words went all the same.
      this.setWrote(
        own().wrote.filter(
          (one) =>
            !list.some(
              (ask) =>
                (isSameAsk(one.ask, ask) || follows(ask, one.ask)) &&
                one.note.trim() === (went[ask.key].note ?? "").trim(),
            ),
        ),
      );
      // Docs takes these as it reads their doc, or it could send them again, and the doc would ask on.
      for (const ask of list)
        if (ask.path && !ask.doc && !ask.apart)
          for (const place of sentAs(docAt(ask.path), idIn(going.id, docAt(ask.path)))) {
            leaveEarly(
              place,
              ask.id,
              sentNow(ask, { pick: went[ask.key].pick, note: went[ask.key].note }, { at, ...toldOf(ask, group) }),
              ask.board,
            );
            tellDocs(`changed=${place.key}`);
          }
      const logged = list.map(asLogged),
        paths = new Set(logged.map((ask) => ask.path).filter(Boolean)),
        answers = Object.fromEntries(list.map((ask, i) => [logged[i].key, went[ask.key]]));
      cx.spawn(() =>
        logDecision(logged, answers, {
          by: list.every((ask) => ask.who === list[0].who) ? list[0].who : group.to.name,
          to: group.to.address,
          path: paths.size === 1 ? [...paths][0] : null,
        }),
      );
      // Docs decides whether the doc still asks for anything.
      for (const path of new Set(
        group.asks
          .filter((ask) => ask.doc)
          .flatMap((ask) =>
            sentAs(ask.doc, idIn(going.id, ask.doc)).map(({ key }) => (key === ask.doc.key ? ask.path : key)),
          ),
      ))
        tellDocs(`answered=${path}`);
    } catch (e) {
      why = e?.message ?? String(e);
      isElse = Boolean(e?.isElse);
      isUnknown = Boolean(e?.maybe);
      // Kept as one that a reload cut off is, with those that went along, or a reload or its question's end would have it never sent.
      if (isUnknown) this.loses({ ...going.kept, next: [] }, true, cx, TOO_SLOW);
      else if (this.isOurs(going))
        this.fail(
          group,
          list.map((ask) => ({ ...ask, picked: went[ask.key].pick, note: went[ask.key].note, at: began })),
          why,
          countOf(going.comments),
        );
    }
    const { along } = going,
      queued = this.queued.get(group.id) ?? [];
    if (this.outgoing.get(group.id) !== going) return cx.notify(); // Let go of meanwhile (`letDead`), and another is at it.
    this.outgoing.delete(group.id);
    this.queued.delete(group.id);
    const isOurs = this.endGoing(going),
      next = isOurs ? queued : queued.filter((one) => !one.isKept); // The window that took it over has those too.
    cx.notify();
    if (along && why === null) await this.send(group, cx, [], { came: { asks: along, comments: [] } }); // In the same message, so it only has to be said.
    if (!next.length) return;
    // With this one not sent the next would fail too, so each says the same and waits to be pressed again. Not where it was for another
    // chat: the next can be for the one that's there.
    if (why !== null && isOurs && !isElse) {
      const says = isUnknown ? "the one before it may not have arrived" : why;
      for (const one of next) {
        this.fail(group, [one.ask], says);
        this.sendsAlone(group, { ...one, why: says }, waysOf(going.comments), cx);
      }
      cx.notify();
      return;
    }
    await this.sendStill(group, next, cx);
  }
  // What went can also be kept in words HQ's line had before, from a box that still showed those. Back in them, it'd be one to send again.
  dropsOlder(list, went, asked) {
    const { said } = own(),
      older = list.flatMap((ask) =>
        ask.boardKey
          ? this.keysOf(ask.boardKey).filter(
              (key) =>
                key !== ask.boardKey &&
                !asked.some((one) => one.boardKey === key) &&
                isUnsent(said[key]) &&
                (said[key].pick ?? null) === (went[ask.key].pick ?? null) &&
                (said[key].note ?? "").trim() === (went[ask.key].note ?? "").trim(),
            )
          : [],
      );
    if (older.length) keepOwn({ said: without(said, ...older) });
  }
  shorten(going) {
    if (!this.isOurs(going)) return false;
    const { all, left } = (going.shortened ??= { all: going.comments, left: new Set() });
    if (!leaveLongest(going.comments, going.asks.length, left)) return false;
    for (const { key, list } of withOnly(all, (_doc, way) => left.has(way)))
      this.saysUnsent(key, going.group.to, list, longFailure(list.length));
    return true;
  }
  // What `going` says with its comments, for `deliver`, which asks right before it types it: a draft can be in the way for minutes. A comment
  // that says something else by then, is taken away or is open in its box stays yours, and none is ever added. Null once nothing is left.
  saysNow(going, words, beside) {
    const { address } = going.group.to;
    let said = null;
    return async () => {
      for (;;) {
        if (!this.isOurs(going)) return said ?? ""; // Another window sends it by now, which is seen before it goes.
        const comments = withOnly(going.comments, (doc, way) => !going.shortened?.left.has(way) && stillSays(doc, way)),
          isLess = countOf(comments) < countOf(going.comments);
        if (said !== null && !isLess) return said;
        if (!words && !comments.length) return null;
        if (isLess) {
          this.markSending(going, null); // Or the ones that stay would be marked as on their way.
          going.comments = comments;
          this.markSending(going, Date.now());
        }
        said = [words, ...(await wordsOf(comments, address, beside))].filter(Boolean).join("\n\n");
        going.says = said;
        // With what goes along, since after a reload it's looked up as the one message it is. Close-ups take a second, so it looks once more.
        this.keepGoing(going, { comments, words: [said, going.alongSays].filter(Boolean).join("\n\n") });
      }
    };
  }
  // What waits behind `going`, for Send both now to put in the same message, as { words, back }, or null: those still asked as you answered
  // them, in the same chat. One whose doc has comments goes after, with those. `back` has them wait as they did, for a message that didn't go.
  async takeAlong(group, going) {
    const chats = new Map(
        await Promise.all((this.queued.get(group.id) ?? []).map(async (one) => [one, await one.chat])),
      ),
      queued = this.queued.get(group.id) ?? [],
      later = this.now().find((one) => one.id === group.id),
      here = waysOf(going.comments),
      its = queued.flatMap((one) => {
        const { ask: was, meant, to, aside, ways } = one,
          ask = later?.asks.find((its) => isOne(was, its));
        return ask &&
          chats.get(one) &&
          chats.get(one) === going.kept.chat &&
          later.to.address === to &&
          meant === this.meant(ask, aside) &&
          (!one.matches || one.matches(later, ask)) &&
          !ways.some((way) => !here.includes(way) && this.isToSend(way))
          ? [{ was, ask: { ...ask, picked: was.picked, note: was.note, at: was.at, pressed: was.pressed } }]
          : [];
      });
    if (!its.length || !this.isOurs(going)) return null;
    const asks = its.map(({ ask }) => ask),
      went = Object.fromEntries(
        asks.map((ask) => [ask.key, { ...this.answer(ask), pick: ask.picked ?? null, note: ask.note ?? "" }]),
      ),
      words = answerText(
        later.title,
        asks.map((ask) => this.spelled(ask, went[ask.key])),
        went,
        "in the sidebar",
      ),
      before = going.kept,
      left = queued.filter(({ ask }) => !its.some(({ was }) => was === ask));
    going.along = asks;
    going.alongSays = words;
    this.queued.set(group.id, left);
    // After a reload they're looked up as the one message they are.
    this.keepGoing(going, {
      asks: [...before.asks, ...asks],
      next: left.map(asKept),
      words: `${before.words}\n\n${words}`,
    });
    return {
      words,
      back: () => {
        going.along = going.alongSays = null;
        const since = (this.queued.get(group.id) ?? []).filter((one) => !left.includes(one));
        this.queued.set(group.id, [...queued, ...since]);
        // Its comments can be fewer by now, so those stay as they are.
        this.keepGoing(going, {
          asks: before.asks,
          words: going.says ?? before.words,
          next: [...queued, ...since].map(asKept),
        });
      },
    };
  }
  // ---- a doc's comments

  // Which of `talking` are a doc's, wherever it was as that began.
  talksOf({ key }) {
    return [...this.talking.keys()].filter((one) => keyNow(one) === keyNow(key));
  }
  // The docs with comments you made in Docs and haven't sent, as { key, path, title, to, list, writing }: `list` has those that can go, and
  // `writing` says how many are still open in their box, which stay. `to` is who gets them, null where only the doc can send them.
  commented() {
    // Those that go with an answer waiting its turn go then. One written since doesn't, so it's here to send.
    const queued = new Set([...this.queued.values()].flat().flatMap(({ ways }) => ways));
    return (shared(COMMENTED) ?? [])
      .map((doc) => ({
        ...doc,
        to: doc.to.address && !doc.to.guessed ? doc.to : null,
        // A send that doesn't say what of the doc it has holds all of it.
        list:
          this.talksOf(doc).length || this.along.has(doc.key) || (sendUnderWay(doc) && !answersTo(doc).goes)
            ? []
            : unsentOn(doc).filter((c) => !queued.has(wayOf(c))),
        writing: openOn(doc).length,
      }))
      .filter(({ list, writing }) => list.length || writing);
  }
  // Those that go along with these answers, being on the docs that asked. HQ can name one its own way.
  commentsWith(asks) {
    const paths = new Set(asks.map((ask) => ask.path && slash(ask.path)));
    return this.commented()
      .filter(({ path, list }) => list.length && paths.has(slash(path)))
      .map(({ key, path, title, list }) => ({ key, path, title, list }));
  }
  // Those a Send was pressed with, `ways`, that are still to send just as they were. Another Send of their doc's comments waiting its turn
  // leaves all of the doc out of `commented`, and has no say in these.
  confirmed(ways) {
    return (shared(COMMENTED) ?? [])
      .map((doc) => ({ ...doc, list: unsentOn(doc).filter((c) => ways.includes(wayOf(c))) }))
      .filter(({ list }) => list.length)
      .map(({ key, path, title, list }) => ({ key, path, title, list }));
  }
  // Whether that very comment, as it was, is still one to send.
  isToSend(way) {
    return (shared(COMMENTED) ?? []).some((doc) => stillSays(doc, way));
  }
  // One edited since goes again, and one removed meanwhile says it went, in Docs. The doc can have been moved, and they went with it.
  commentsGone({ group, id, comments }) {
    const at = Date.now();
    for (const { key, list } of comments)
      for (const place of sentAs({ key }, idIn(id, { key }))) commentsWent(place, list, { at, to: group.to.address });
  }
  // Sends a doc's comments on their own, once nothing else of it is on its way: those in `list`, as they were when Send was pressed, to who
  // they were for then, `was`, and the `chat` that was there. One that something else has on its way, at the press or while this
  // waits, isn't taken along if it comes back, since it can have arrived: that's said, and it goes with a press of its own.
  // `pressed` says when that was, where a reload cut them off.
  async sendComments({ key, list: confirmed, to: was, chat = undefined, at: pressed = null, name = null }, cx) {
    const mine = (one) => keyNow(one.key) === key; // Docs says a moment later that a doc has moved.
    const talks = this.talksOf({ key });
    key = keyNow(key);
    const ways = confirmed.map(wayOf),
      pressedFor = chat === undefined ? chatAt(was.address) : chat;
    const at = pressed ?? this.talking.get(talks[0]) ?? Date.now(),
      theirs = {},
      sees = () => {
        const kept = answersTo({ key });
        Object.assign(theirs, kept.goes, ...waitsOf(kept).map(([, { goes }]) => goes));
      };
    sees();
    for (const one of talks) this.talking.delete(one);
    this.talking.set(key, at);
    const since = Date.now(),
      // It can wait for minutes, so what was pressed is kept where a reload can't lose it (`resume`), as what an answer waits with is. `by` is
      // whose it is: another window takes over one that's quiet for too long, and then this one lets go.
      by = `${since}-${Math.random()}`,
      isOurs = () => own().talks[name]?.by === by,
      keeps = (change) => keepOwn({ talks: { ...own().talks, [name]: { ...own().talks[name], ...change, by } } });
    if (name) keeps({ seen: since });
    while (unsettled({ key }) || waitsForLook({ key }, since)) {
      if (!name) {
        name = `talk-${by}`;
        keeps({ key, list: confirmed, to: { address: was.address, name: was.name }, at, seen: since });
        void Promise.resolve(pressedFor).then(
          (chat) => isOurs() && keeps({ chat }),
          () => {},
        );
      }
      const now = Date.now();
      beats.set(name, now);
      if (now - own().talks[name].seen >= RENEW_MS) keeps({ seen: now });
      await cx.sleep(NEXT);
      if (!isOurs()) break;
      key = keyNow(key);
      sees();
    }
    for (const one of this.talksOf({ key })) this.talking.delete(one);
    if (name) {
      beats.delete(name);
      if (!isOurs()) {
        cx.notify();
        return;
      }
    }
    const over = () => name && keepOwn({ talks: without(own().talks, name) });
    const now = (shared(COMMENTED) ?? []).find(mine)?.to,
      to = now?.address ? now : was; // With nobody to send them to any more, it says so of who they were for.
    endsCut({ key }, to);
    const doc = this.confirmed(ways).find(mine),
      list = (doc?.list ?? []).filter(
        (c) => (pressed !== null || !theirs[wayOf(c)]) && !mayHaveSince({ key }, wayOf(c), at),
      );
    if (!list.length) {
      over();
      cx.notify();
      return;
    }
    const { path, title } = doc,
      id = `comments ${key}`,
      going = {
        group: { id, to, asks: [] },
        id: `side-${Date.now()}-${Math.random()}`,
        asks: [],
        comments: [{ key, path, title, list, at }],
      };
    for (const one of this.unsaid.keys()) if (keyNow(one) === keyNow(key)) this.unsaid.delete(one);
    this.outgoing.set(id, going);
    this.keepGoing(going, {
      id: going.id,
      to: called(to.name, to.address),
      at: to.address,
      asks: [],
      comments: going.comments,
      next: [],
      words: null, // Until they're about to go.
    });
    over(); // Only now that it's kept as on its way.
    this.markSending(going, Date.now());
    cx.notify();
    try {
      if (was.address !== to.address) throw new Error(MOVED);
      const chat = await pressedFor;
      this.keepGoing(going, { chat });
      await deliver(
        { address: to.address, chat, shorter: () => this.shorten(going) },
        this.saysNow(going, "", false),
        cx,
        (until) => this.isBusyTill(going, until),
        null,
        () => this.goesOn(going),
      );
      this.commentsGone(going);
    } catch (e) {
      if (e?.maybe) this.loses(going.kept, true, cx, TOO_SLOW);
      else if (this.isOurs(going) && !e?.isNothing) this.saysUnsent(key, to, going.comments[0].list, e?.message ?? e);
    }
    if (this.outgoing.get(id) === going) this.outgoing.delete(id);
    this.endGoing(going);
    cx.notify();
  }
  // Why a doc's comments are still here after a Send, or null.
  commentsFailed({ key, list }) {
    const { lost } = answersTo({ key }),
      ones = list.map((c) => lost?.[wayOf(c)]).filter(Boolean),
      { why, ways = [] } = [...this.unsaid].findLast(([one]) => keyNow(one) === keyNow(key))?.[1] ?? {};
    // They can have gone from Docs since.
    return saysOfLost(ones, list.some((c) => ways.includes(wayOf(c))) ? why : null);
  }

  // Each of what waited goes, or says why it didn't. One that was taken back or went another way meanwhile has nothing to say.
  async sendStill(group, next, cx) {
    const groups = this.now(),
      later = groups.find((one) => one.id === group.id),
      still = [],
      left = []; // Those whose answer doesn't go, though the comments you confirmed with it do.
    for (const one of next) {
      const { ask: was, meant, to } = one,
        now = groups.find((one) => one.asks.some((ask) => isOne(was, ask))),
        ask = now?.asks.find((ask) => isOne(was, ask)),
        answer = ask && this.answer(ask),
        isSame = ask && meant === this.meant(ask) && (!one.matches || one.matches(now, ask));
      // Behind another one from here it only waits its turn (`send`), which leaves out one its doc is holding.
      if (
        isSame &&
        now === later &&
        later.to.address === to &&
        (this.outgoing.has(later.id) ? !this.isDocsOwn(this.outgoing.get(later.id), ask) : !this.sending(later, [ask]))
      ) {
        this.pressedAt.set(idOf(later, ask), was.pressed);
        still.push({ ...one, id: idOf(later, ask) });
        continue;
      }
      left.push(one);
      if (ask && (answer.sent || this.isTakenBack(was, ask))) continue;
      const other = now ?? later,
        isGone = !later && (!now || group.id === "hq");
      this.fail(
        group,
        [!isGone && isAnswered(answer ?? {}) ? { ...was, picked: answer.pick ?? was.picked } : was],
        isGone
          ? "it wasn't there when this one's turn came"
          : (now && now !== later) || (other.to.address !== to && other.to.name !== group.to.name)
            ? `${called(other.to.name, other.to.address)} asks this now`
            : other.to.address !== to
              ? MOVED
              : isSame
                ? "another answer was on its way"
                : ask && isAnswered(answer) && (answer.pick || !was.picked)
                  ? "it changed while it waited"
                  : "the question changed or went away while it waited",
      );
    }
    // Those of another chat wait behind the first ones, as they'd do had they been pressed now.
    const sent = [...Map.groupBy(still, (one) => one.known ?? one.chat)].map(([, ones]) =>
        this.sendThose(
          later,
          cx,
          ones.map(({ id }) => id),
          ones[0].chat,
          ones,
        ),
      ),
      turned = sent.flatMap((one) => one.left),
      others = waysIn(still.filter(({ ask }) => !turned.some((one) => one.ask === ask)));
    // After the answers, which would be turned away while a doc's comments are on their way.
    for (const one of [...left.map((one) => ({ ...one, at: one.ask.pressed })), ...turned])
      this.sendsAlone(group, one, others, cx);
    await Promise.all(sent.map(({ over }) => over));
  }
  // Sends `confirmed`, each with its `ask`. Gives { over, left }: `left` are those turned away right then, like one that may have arrived meanwhile,
  // as `sendsAlone` takes them.
  sendThose(group, cx, ids, chat, confirmed) {
    const over = this.send(group, cx, ids, { chat, confirmed }),
      going = [
        ...(this.outgoing.get(group.id)?.asks ?? []),
        ...(this.queued.get(group.id) ?? []).map(({ ask }) => ask),
      ],
      left = confirmed.filter(({ ask }) => !going.some((one) => isOne(one, ask)));
    return {
      over,
      left: left.map(({ ask, ways }) => ({ ask, ways, to: group.to.address, chat, at: ask.pressed ?? ask.at })),
    };
  }
  // The comments of an answer that doesn't go itself, but for `others`, which go with another one. On their own they only go to who their doc is
  // for, and not where there's a `why`. Every answer that waited and doesn't go comes through here, or its comments would stay without a word.
  sendsAlone(group, { ask: was, ways, to, chat, at, why = null }, others, cx) {
    for (const { key, list } of this.confirmed((ways ?? []).filter((way) => !others.includes(way)))) {
      const its = (shared(COMMENTED) ?? []).find((one) => one.key === key)?.to;
      if (!why && its?.address === to) cx.spawn((cx) => this.sendComments({ key, list, to: its, chat, at }, cx));
      else this.saysUnsent(key, group.to, list, why ?? this.whyAlone(was));
    }
  }
  whyAlone(was) {
    const ask = this.now()
        .flatMap(({ asks }) => asks)
        .find((ask) => isOne(was, ask)),
      isBack = ask && this.isTakenBack(was, ask);
    return `the answer it was with ${ask && this.answer(ask).sent ? "had gone already" : isBack ? "was taken back" : "changed while it waited"}`;
  }
  // Keeps what waits behind what's on its way there, for after a reload.
  keepNext(id) {
    const going = this.outgoing.get(id);
    this.keepGoing(going, { next: [...(going.next ?? []), ...(this.queued.get(id) ?? []).map(asKept)] });
  }
  // And whose each is, once that's known. Until then nothing can tell, so after a reload it's back with you.
  async tellsWhose(id, more) {
    for (const one of more) one.ask.chat = one.known = await one.chat;
    if (more.some((one) => this.queued.get(id)?.includes(one))) this.keepNext(id);
  }
}

const MOVED = "it started again while this one waited",
  CUT = "the sidebar was updated right then",
  RELOADED = "the sidebar reloaded before its turn came";
// A question by the group it's in, since two docs can ask the same one.
export const idOf = (group, ask) => `${group.id}|${ask.boardKey ?? ask.key}`;
// The same from the question alone: the board's are in one group, and each doc's in the doc's own.
const askId = (ask) => idOf({ id: ask.boardKey ? "hq" : ask.again ? againId(ask) : ask.path }, ask);
// Where words dropped from it are kept, the first for new ones: the doc's question where it has one, as on HQ's board, whose line can be
// reworded or go. Under its doc as well as its key, since two docs can ask the same.
const shelvesOf = (answering, ask) => [
  ...(ask.doc ? [`${ask.doc.key}|${ask.key}`] : []),
  ...(ask.boardKey ? answering.keysOf(ask.boardKey).map((key) => `hq|${key}`) : ask.doc ? [] : [askId(ask)]),
];
// An answer with `words` as what you wrote. What went stays as `was`, as in `pick`, and is the answer again once the words are.
function noted(ask, answer, words, read, isUnsure = false) {
  const { pick = null, note, words: went, sent, was: before, asked, told } = answer,
    same = (one) => (one ?? "").trim() === words.trim(),
    out = isOut(answer);
  if ((note ?? "") === words || (sent && same(note))) return isUnsent(answer) ? { ...answer, read } : answer;
  const was = sent ? { pick, note, words: went, sent, asked, told, back: out } : (before ?? null);
  if (was && !isUnsure && pick === (was.pick ?? null) && same(was.note)) return { ...was, copied: null, was: null };
  return {
    pick,
    note: words,
    read,
    words: null,
    sent: null,
    copied: null,
    was,
    back: false,
    returned: false,
    told: out ? askedAgain(answer).told : (told ?? null),
    ...(answer.corrects && { corrects: answer.corrects }),
    ...((isUnsure || answer.maybe) && { maybe: isUnsure }),
    asked: { ...asked, ...knownBy(asAsked(ask)) },
  };
}
// Asked first, since a draw compares each question with all that's on its way, and spelling out the choices of both each time had Herdr
// cut the draw off with twenty answers in line (2026-12-25).
const hasSameId = (a, b) => String(a.id) === String(b.id);
// Whether two are the same question, the one rule for it from the press until it has gone. HQ or a doc can have worded it
// another way since, and one a doc asks can have come onto HQ's board. The doc's own question is the same whatever HQ's line says.
const isOne = (a, b) =>
  a.again || b.again
    ? a.again?.row === b.again?.row
    : a.boardKey && b.boardKey
      ? a.boardKey === b.boardKey ||
        isSameInDoc(a, b) ||
        (hasSameId(a, b) &&
          isReworded(knownBy({ ...a, options: a.board }), { ...b, options: b.board }) &&
          isTheirs(a, b))
      : isSameInDoc(a, b) ||
        (Boolean(a.doc && b.doc) &&
          a.doc.key === b.doc.key &&
          hasSameId(a, b) &&
          isReworded(knownBy(asAsked(a)), asAsked(b)));
// The same one still open under the same id, whatever its words are now.
const isSameAsk = (a, b) => askId(a) === askId(b) || isOne(a, b);
// Whether one goes on as the other for an answer in words, which no choice can change the meaning of. A doc that moved is known by its
// file's name, once the old one is gone.
const follows = (a, b) =>
  isSameAsk(a, b) ||
  (a.id != null &&
    String(a.id) === String(b.id) &&
    sameQuestion(a.title, b.title) &&
    isTheirs(a, b) &&
    !(a.doc && b.doc && a.doc.key !== b.doc.key)) ||
  hasMoved(a, b);
// Whether its doc still asks this one, as far as Docs could read it.
const isAskedInDoc = (ask) =>
  Boolean(ask.doc) &&
  !answersTo(ask.doc).said[ask.key]?.sent &&
  (toldKept(DOC_QUESTIONS) ?? []).some(
    (doc) => doc.key === ask.doc.key && (!doc.whole || doc.questions.some(({ key }) => key === ask.key)),
  );
// Takes words that went elsewhere out of their question's answer, and the pick with them where that went too (`picked`). What else it
// says stays, and with nothing left it's what was sent there before, or none. HQ can have worded it anew since, and then its answer is
// there in those words too (`reword`).
function dropThere({ ask, note }, picked = null) {
  const { said, lines = [] } = ask.doc ? answersTo(ask.doc) : own(),
    // One with words of its own is another question, which got the number since, and a line in them can say the same.
    isOwn = (key) => own().wrote.some((one) => one.ask.boardKey === key),
    anew = lines.filter(({ key, was }) => was.includes(ask.boardKey) && !isOwn(key)).map(({ key }) => key);
  const without = (there) => {
    const pick = there.pick === picked ? null : there.pick,
      rest = withoutWords(there.note, note),
      changed = rest || (pick && pick !== there.was?.pick);
    return there.was && !changed ? { ...there.was, copied: null, was: null } : { ...there, pick, note: rest };
  };
  const has = [ask.key, ...anew].filter((key) => isUnsent(said[key]) && hasWords(said[key].note, note));
  if (!has.length) return;
  if (ask.doc) say(ask.doc, ask, without(said[ask.key]));
  else keepOwn({ said: { ...said, ...Object.fromEntries(has.map((key) => [key, without(said[key])])) } });
}
const fileOf = (key) => key.split("/").at(-1);
const hasMoved = (a, b) =>
  Boolean(a.doc && b.doc) &&
  a.doc.key !== b.doc.key &&
  fileOf(a.doc.key) === fileOf(b.doc.key) &&
  !(toldKept(DOC_QUESTIONS) ?? []).some(({ key }) => key === a.doc.key) &&
  isReworded(knownBy(asAsked(a)), asAsked(b));
// Whether what was sent for a question is what's written here.
const isFor = (sent, { ask, note }) => follows(sent, ask) && hasWords(sent.note, note);
// Whether these words are on their way, from here or from their doc's page, which doesn't say which ones it sends.
const isOnWay = (one) =>
  Object.values(own().out).some(({ asks, next }) => [...asks, ...next].some((sent) => isFor(sent, one))) ||
  Boolean(
    one.ask.doc &&
    sendUnderWay(one.ask.doc) &&
    answersTo(one.ask.doc).sendId?.startsWith("page-") &&
    hasWords(answersTo(one.ask.doc).said[one.ask.key]?.note, one.note),
  );
// What you wrote for docs' questions, by what the docs have now: Docs moves a note along with its question, or to another when you
// say so there. One it sent, or that you changed there, isn't waiting here any more.
function inDocs(wrote) {
  return wrote.reduce((list, one) => {
    const { ask, note } = one,
      said = ask.doc ? answersTo(ask.doc).said : {},
      there = said[ask.key];
    if (!ask.doc || (there && !there.sent && hasWords(there.note, note))) return [...list, one];
    const have = Object.entries(said).filter(([, answer]) => hasWords(answer.note, note)),
      [key, answer] = have.find(([, answer]) => !answer.sent) ?? [];
    if (key)
      return wrote.some((other) => other !== one && isInDoc(other.ask, ask) && other.ask.key === key)
        ? list
        : [
            ...list,
            {
              ...one,
              pick: answer.pick ?? null,
              ask: {
                ...ask,
                key,
                id: answer.asked?.id ?? ask.id,
                title: answer.asked?.title ?? ask.title,
                inDoc: answer.asked?.title ?? ask.inDoc,
              },
            },
          ];
    return have.length || there?.sent || (one.inDoc && there?.note != null) ? list : [...list, one];
  }, []);
}
// Whether `b` is `a` asked on in another row: by its doc once HQ dropped its line, or in the place its doc moved to.
export const isAskedOn = (a, b) => follows(a, b) || (isInDoc(a, b) && a.key === b.key);
const isInDoc = (a, b) => Boolean(a.doc && b.doc) && a.doc.key === b.doc.key;
// A question as far as it's needed to know it by later.
export const briefly = ({ id, key, boardKey, title, inDoc, options, board, doc, path, who, apart, again }) => ({
  id,
  key,
  boardKey,
  title,
  inDoc,
  options,
  board,
  doc: doc && { key: doc.key },
  path,
  who,
  apart,
  ...(again && { again }),
});
const isSameInDoc = (a, b) => Boolean(a.doc && b.doc) && a.doc.key === b.doc.key && a.key === b.key;
// Whether it's the same question with other choices.
const isAskedAgain = (a, b) =>
  (a.id ?? null) === (b.id ?? null) &&
  sameQuestion(titleOf(a), titleOf(b)) &&
  (a.doc && b.doc ? a.doc.key === b.doc.key : isTheirs(a, b));
// One whose doc moved, in the doc its answer went along to.
const whereNow = (ask) => {
  if (!ask.doc || answersTo(ask.doc).said[ask.key]) return ask;
  const [key, more] = Object.entries(shared(ANSWERS) ?? {})
    .filter(([, { said } = {}]) => isReworded(said?.[ask.key]?.asked, asAsked(ask)))
    .map(([key]) => key);
  return key && !more ? { ...ask, doc: { ...ask.doc, key }, path: null } : ask;
};
// When a link's answer went, or 0.
const sentIn = (link) => answersTo({ key: link.doc }).said[link.key]?.sent || 0;
// A question as its answer is kept with it: where a doc asks it too, in the doc's words, since Docs looks for it by them.
const titleOf = (ask) => ask.inDoc ?? ask.title,
  asAsked = (ask) => ({ ...ask, title: titleOf(ask) });
// The words of HQ's line for it and of its doc, each null where it has none. One opened again to change it has only the log's.
export const wordsFor = (ask) => ({
  hq: ask.boardKey ? asRead({ title: ask.title, options: ask.board }) : null,
  doc: ask.doc ? asRead(asAsked(ask)) : null,
  ...(ask.again && { log: asRead(ask) }),
});
// The log's words for one: its choices' own question. A line on the board that names only letters has the doc's choices, so
// under the board's title it could say something nobody picked.
const asLogged = (ask) =>
  ask.again
    ? { ...ask, key: ask.again.key, path: ask.again.path }
    : ask.board && !ask.board.some((one) => one.label)
      ? asAsked(ask)
      : ask;
// Whether one of the board's questions is still what an answer in the log was given to: its number, whose it is, what it
// asks, and the choice its letter stood for.
const isStill = (ask, { id, title, pick, says: meant, who, doc }) =>
  ask.id === id &&
  isTheirs({ who: who || undefined, path: doc }, ask) &&
  sameQuestion(title, ask.title) &&
  (!pick || alike(meant ?? "") === alike(says(ask.board, pick)));
// The question of the board's own doc that asks the same, with the same choices, under another number or none: the one this line was
// joined to (`linked`), or one with no answer yet, since HQ can ask again what was answered, and that's still open. Null where two could
// be it, or where the board has a line for that number too.
function sameUnder(doc, q, questions, linked) {
  const { said } = answersTo(doc),
    has = (answer) => isAnswered(answer) || Boolean(answer?.sent) || isChanged(answer);
  const same = doc.questions.filter(
    (one) =>
      sameQuestion(q.text, one.title) &&
      q.options.length === one.options.length &&
      q.options.every(({ letter }) => sameChoice(letter, q.options, one.options)) &&
      !questions.some(({ number }) => number === one.id) &&
      (one.key === linked || !has(said[one.key])),
  );
  return same.length === 1 ? same[0] : null;
}
// An answer to a line HQ has taken off its board by now, as the question its doc still asks: by its words, or by its number where what
// was picked is that letter there too. A number alone can be another question, and a "Yes" to it too. The same words can be asked again with
// other choices, so what was picked has to be one of them, unless the doc is as it was when you answered. A note alone says nothing of them.
function offBoard({ id, title, pick, says: meant, who, at }, path, docs, board) {
  if (board.some((ask) => ask.id === id)) return null;
  const doc = docs.find((one) => one.path === path && one.needs),
    was = [{ letter: pick, label: meant ?? "" }],
    same = doc?.questions.filter((q) => {
      const isIts = pick && sameChoice(pick, was, q.options);
      return sameQuestion(title, q.title)
        ? isIts || doc.at < at
        : q.id === id && isIts && holdsUp(pick, was, title, q.title);
    });
  const q = same?.find((one) => one.id === id) ?? (same?.length === 1 ? same[0] : null);
  return q ? { ...q, doc: { key: doc.key }, path, board: was, was: true, who: who || null } : null;
}
// Who an answer went to, and whose question it is where HQ asked it for another session.
const toldOf = (ask, group) => ({
  to: group.to.address,
  who: ask.boardKey ? ask.who : null,
  via: Boolean(ask.boardKey),
});
// What was picked or sent is kept already, so with no Docs part in the sidebar to hear this, nothing here has failed.
function tellDocs(words) {
  try {
    run(`tc-docs.${words}`);
  } catch (e) {
    console.log(`tc-side: Docs didn't hear ${words}: ${e?.message ?? e}`);
  }
}
const idIn = (id, doc) => `${id} ${doc.key}`,
  docAt = (path) => ({ key: keyOf(slash(path)) });
// The part of a message for each doc's comments, with the close-ups of what's pinned on its pictures, and how `to` replies to them.
const wordsOf = async (docs, to, /** @type {boolean | "named"} */ beside = false) => {
  const parts = await Promise.all(
    docs.map(async (doc) => {
      const pins = doc.list.filter(({ on }) => on.spot).map((c) => pinOf(c, doc.path)),
        cut = await closeUps(pins);
      // Which picture each is on, also where no close-up could be cut. That it has changed since only Docs can tell, which has the doc.
      const seen = Object.fromEntries(pins.map(({ id, files }) => [id, { ...cut[id], file: files[1] }]));
      return textOf(doc, doc.list, { beside, seen, to });
    }),
  );
  return [...parts, parts.length && howToReply(to)].filter(Boolean);
};
// Which comments those are, each as it said it, of docs that have a `list`.
const waysOf = (docs) => docs.flatMap(({ list }) => list.map(wayOf));
const withOnly = (docs, isIt) =>
  docs.map((doc) => ({ ...doc, list: doc.list.filter((c) => isIt(doc, wayOf(c))) })).filter(({ list }) => list.length);
// One that waits its turn, for after a reload.
const asKept = ({ ask, ways }) => ({ ...ask, ways });
// The comments that go with these answers.
const waysIn = (ones) => ones.flatMap(({ ways }) => ways ?? []);
// The docs a group's questions are in, by the doc Docs read or else the path the board names.
const docsOf = (group) => [
  ...new Map(
    group.asks
      .map((ask) => ask.doc ?? (ask.path && docAt(ask.path)))
      .filter(Boolean)
      .map((doc) => [doc.key, doc]),
  ).values(),
];
