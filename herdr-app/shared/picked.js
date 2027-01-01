// What became of a pick after you made it, so its line stays in the Inbox and on Home while its work runs and goes by itself after. No Herdr
// imports, so Node can test it.
//
// A pick is known to be worked on by the request tied to its question (`activity ask <n> --question 41`), where that stands, or else by the
// session that asked, while that is at work. With neither, it only settled something.

import { isFrom, waitsFor, weighed } from "./activity.js";
import { sentences } from "./gist.js";
import { isHq } from "./decision.js";

const MINUTE = 60_000,
  DAY = 24 * 60 * MINUTE;
// A session begins on an answer within moments. One that hasn't by then had nothing to do for it.
const BEGINS_MS = MINUTE,
  LEAST_MS = 10_000, // A pick with no work behind it stays at least this long.
  SEEN_MS = 20_000, // It stays this long once you've been there to see it.
  SENT_MS = 3 * MINUTE; // How long one that waits says it was sent before showing whether work began.

// What's still to do comes before what's over, when more than one request is tied to a question.
const FIRST = ["working", "next", "needs-you"],
  // One that hasn't begun counts only once something was said of it since the pick: an old one can be about another question with that number.
  rankOf = ({ stands, at }, one) => {
    const rank = FIRST.indexOf(stands);
    return rank < 0 || (rank > 0 && at < one.at) ? FIRST.length : rank;
  };
// The requests tied to a pick's question. Only a new line in the log changes which those are, and that comes with a new list, while each pick
// asks every second: going through 817 requests each time was most of what the picks cost (2026-12-25).
const tied = new WeakMap(); // By the list of requests: { some, of }, those with any question, and by a pick those that are its own.
function tiedTo(one, asks) {
  if (!tied.has(asks))
    tied.set(asks, { some: asks.filter((ask) => ask.questions?.length || ask.came?.length), of: new WeakMap() });
  const { some, of } = tied.get(asks);
  if (!of.has(one))
    of.set(
      one,
      some.filter((ask) => isFrom(ask, one)),
    );
  return of.get(one);
}
// The request a pick is for, of all that are tied to its question and were still open when you answered, or were said to be over since: one a session
// is at work on, then one that's still to do, then the newest. `isOn(ask)` is whether its session is at work now.
export const askFor = (one, asks, isOn = (_ask) => false) =>
  tiedTo(one, asks)
    .filter(
      (ask) =>
        // Numbers are used again, so one nobody touched for a day is about another question, unless it still waits on this one.
        (Math.abs(ask.at - one.at) < DAY ||
          (ask.stands === "needs-you" && ask.at < one.at && ask.questions?.length > 0)) &&
        (["next", "working", "needs-you"].includes(ask.stands) || ask.at >= one.at || ask.went >= one.at - MINUTE),
    )
    .map((ask) => ({ ask, rank: ask.stands === "working" && isOn(ask) ? -1 : rankOf(ask, one) }))
    .sort((a, b) => a.rank - b.rank || b.ask.at - a.ask.at)[0]?.ask ?? null;

// When each pick was last named by a push to a main branch, like "456a", from the log's lines: its commits say whose pick they carry out. Only
// numbers of three digits and more, since a doc's own "9a" can be any doc's.
export function namedIn(lines) {
  const named = new Map();
  for (const { push, at, change, title, commits } of weighed(lines)) {
    if (push !== "passed") continue;
    // A push GitHub saw before its commits got here has only its title.
    const words = (commits?.length ? commits : [{ title: change ?? title }])
      .filter(({ title }) => title && !/^revert\b/i.test(title)) // Taken back.
      .map(({ title, more = "" }) => `${title}\n${more}`)
      .join("\n");
    for (const [one] of words.matchAll(/\b\d{3,5}[a-h]\b/gi))
      named.set(one.toLowerCase(), Math.max(at, named.get(one.toLowerCase()) ?? 0));
  }
  return named;
}
// When each session last handed in its report, by its name in lowercase, from the log's lines.
export function reportedIn(lines) {
  const reported = new Map();
  for (const { closed, by, at } of lines)
    if (closed && by) reported.set(by.toLowerCase(), Math.max(at, reported.get(by.toLowerCase()) ?? 0));
  return reported;
}
// What's left is for you to do, as in "Next you copy your clips onto it", and not "Next you'll get two pictures".
const IS_YOURS = /\bnext,? you\b(?!['\u2019]| (?:will|get|see|have|can)\b)|\byour turn\b|\bthe rest is yours\b/i,
  // What one that isn't begun waits for, as in "The switch goes once the open work is in".
  WAITS_ON =
    /\b(?:once|until|after|(?:starts|begins|goes|comes|runs) when|as soon as|not before|waits? for|waiting for)\b/i;
const parkedOn = (ask, now) => {
  const why = sentences(ask.more ?? "").find(
    (one) => WAITS_ON.test(one) || waitsFor({ ...ask, title: "", more: one }, now),
  );
  return why ? `Parked. ${why}` : null;
};

// Where it stands: { state, says, by }, `state` one of
//   sent      its session has it, possibly back in the queue after work began
//   working   it's being worked on, `says` in the session's own words where it said some since
//   done      that work is finished, `says` what came of it
//   none      nothing works on it, so it only settled something
// `run` is the session that asked, { name, address, atWork }, or null when it has ended, and `kept` what's remembered of this pick, { worked, done }.
export function standsAt(
  one,
  {
    asks = [],
    run = null,
    kept: { worked = false } = {},
    isOn,
    wentOn = (_ask) => false,
    named = new Map(),
    now = Date.now(),
  },
) {
  const ask = askFor(one, asks, isOn),
    isBusy = ask ? ask.stands === "working" && Boolean(isOn?.(ask)) : Boolean(run?.atWork) && !isHq(one.by);
  // It went out, also where nobody marked its request. A session that's still on it wins, since some go out in steps.
  // Marking the request next after a push says there's still work left.
  const since = ask?.stands === "next" ? Math.max(one.at, ask.at) : one.at;
  if (!isBusy && one.pick && named.get(`${one.id}${one.pick}`.toLowerCase()) > since)
    return { state: "done", says: "", by: ask?.by ?? one.by };
  if (ask) {
    const said = ask.at >= one.at ? (sentences(ask.more ?? "")[0] ?? "") : "";
    if (ask.stands === "working" && !isBusy && ask.at >= one.at && IS_YOURS.test(ask.more ?? ""))
      return { state: "done", says: said, by: ask.by };
    if (["live", "done", "answered"].includes(ask.stands)) return { state: "done", says: said, by: ask.by };
    if (ask.stands === "not-doing") return { state: "none", says: "", by: ask.by };
    // Nobody marked the request, and what came of it was yours to pick from. That its session reported and is gone isn't enough: of 27 that did, over
    // nine days, several had stopped partway and the rest went to another session.
    if (ask.stands === "working" && !isBusy && wentOn(ask)) return { state: "done", says: WENT_ON, by: ask.by };
    if (ask.stands === "working") return { state: "working", says: said, by: ask.by };
    // Said to be next since you picked it, so that its session is busy is about something else.
    if (ask.stands === "next" && ask.at >= one.at)
      return { state: "sent", says: parkedOn(ask, now) ?? said, by: ask.by ?? one.by };
  }
  // You kept what's live already, with nothing to add, so there's nothing to do for it, however busy its session is.
  if (!ask && one.live && !one.note) return { state: "none", says: "", by: one.by };
  // HQ works on many things at once, so that it's busy says nothing of this one.
  if (isHq(one.by)) return { state: ask ? "sent" : "none", says: "", by: one.by };
  if (run?.atWork) return { state: "working", says: "", by: one.by };
  if (worked) return { state: "done", says: "", by: one.by };
  return { state: run && now - one.at < BEGINS_MS ? "sent" : "none", says: "", by: one.by };
}

// For `askedIn` below: the questions the pick's doc had asked when it was made, from what Docs and HQ's board ask now and every answer there is, also
// those sent back. Null while Docs or the log hasn't been read.
export const askedBy = ({ doc, at }, { docs, board = [], heard }) =>
  docs && heard
    ? [
        ...(docs.find(({ path }) => path === doc)?.questions ?? []).map(({ id }) => id),
        ...board.filter((one) => one.doc === doc).map(({ number }) => number),
        ...heard.filter((one) => one.doc === doc && one.at <= at).map(({ id }) => id),
      ]
    : null;
// The picks whose line still shows, the newest first. `kept` is { from, its: { [row]: { at, worked, done, seen, place, gone } } }, which outlives Herdr:
// `runOf({ by })` gives the session of that name as `standsAt` has it, and `runs({ by }, one)` whether it's at work now, here or in the cloud (at-work.js).
// `from` is when this was first looked at, since what you answered before that is in Decided already. Gives { picks, kept }, with `kept` the same
// object while nothing in it changed. `place` is where in the window you are, `inSight(row)` whether its line is on screen in the window you use,
// `pointed` whether the pointer is on the list, which then stays as it is, and `read` the docs open now, `named` the picks that pushes named (namedIn), `reported` when each session last reported (reportedIn), and `hasAll` whether these are all the answers there are.
// `askedIn(pick)` is the numbers of the questions its doc had asked by now, answered ones too, or null where that isn't known. Those from before a pick
// can't be what came of it, also where you change your answer to one.
export function picksNow(
  answers,
  before,
  {
    asks,
    runOf,
    runs = (_at, _one) => false,
    place,
    inSight,
    pointed = false,
    read = [],
    named,
    reported = new Map(),
    askedIn = (_one) => null,
    now = Date.now(),
    hasAll = true,
  },
) {
  const from = before?.from ?? now,
    was = before?.its ?? {},
    // With a day of the log missing, each it can't tell of stays as it was.
    its = hasAll ? {} : Object.fromEntries(Object.entries(was).filter(([, { at }]) => now - at <= DAY)),
    picks = [];
  const begins = (one) => {
      const beside = one.doc && askedIn(one)?.map(String);
      return { at: one.at, place, ...(beside && { beside }) };
    },
    // When the session of its request reported on it, or undefined.
    reportOn = (one, ask) => {
      const at = ask && reported.get(ask.by?.toLowerCase());
      return at > Math.max(ask?.at, one.at) ? at : undefined;
    },
    // A question its doc asked since, which you answered once the pick's session had reported and was gone.
    nextPick = (one, { beside }, ask) => {
      const at = reportOn(one, ask);
      return (
        Boolean(beside && at) &&
        !runOf(ask) &&
        answers.some(
          (next) =>
            next.at > at &&
            !next.back &&
            next.doc === one.doc &&
            String(next.id) !== String(one.id) &&
            !beside.includes(String(next.id)),
        )
      );
    };
  for (const one of answers) {
    if (one.at < from || now - one.at > DAY) continue;
    const old = was[one.row]?.at === one.at ? was[one.row] : begins(one);
    if (old.gone) {
      // A push may have finished only part of it. A busy session alone doesn't bring a pick back.
      // One that only went on to your next pick comes back for that too, since its work can have been left halfway.
      const ask = old.done && askFor(one, asks),
        isAgain = ask?.stands === "next" || (old.went && ask?.stands === "working");
      if (!isAgain || ask.at <= old.done) {
        its[one.row] = old;
        continue;
      }
    }
    const at = standsAt(one, {
        asks,
        run: runOf(one),
        kept: old,
        isOn: (ask) => runs(ask, one),
        wentOn: (ask) => nextPick(one, old, ask),
        named,
        now,
      }),
      next = { ...old };
    if (at.state === "working") next.worked = true;
    if (old.gone || at.state === "working" || at.state === "sent") {
      delete next.gone;
      delete next.done;
      delete next.seen;
      delete next.then;
      delete next.went;
    }
    if (at.state === "done") {
      if (at.says === WENT_ON) next.went = true;
      else delete next.went;
      next.done ??= now;
      // The window can be in front with nobody at the computer, so it takes a sign of you since: the pointer here, or somewhere else opened.
      next.then ??= place ?? null;
      if (inSight(one.row) && (pointed || next.then !== (place ?? null))) next.seen ??= now;
      const isRead = one.doc && read.includes(one.doc);
      if (!pointed && !isRead && next.seen && now - next.seen >= SEEN_MS) next.gone = true;
      if (isRead) next.seen = Math.min(next.seen ?? now, now - SEEN_MS); // Gone as soon as you leave its doc.
    }
    if (at.state === "none") {
      // You went on to something else since, after it had its moment.
      if (next.place !== place) next.moved = true;
      if (!pointed && next.moved && now - one.at >= LEAST_MS) next.gone = true;
    }
    // A request can say it's being worked on long after its session ended or came to rest.
    const turns = at.state === "working" && Boolean(runs(at, one));
    // Whether anybody was on it yet, which such a request doesn't show.
    if (turns || (at.state === "working" && (!askFor(one, asks) || (!isHq(at.by) && reportOn(one, askFor(one, asks))))))
      next.began = true;
    const isSame = JSON.stringify(old) === JSON.stringify(next) && was[one.row] === old;
    its[one.row] = isSame ? old : next;
    if (!next.gone) picks.push({ one, ...at, turns, began: Boolean(next.began), isSent: now - one.at < SENT_MS });
  }
  const isSame =
    before &&
    Object.keys(was).length === Object.keys(its).length &&
    Object.keys(its).every((row) => was[row] === its[row]);
  return { picks, kept: isSame ? before : { from, its } };
}

// Whether its own words say it can't be undone, so its line doesn't suggest that it can.
export const isFinal = ({ title = "", says = "", why = "" }) =>
  /\b(?:can(?:'|\u2019)?t|cannot|can not) be (?:undone|taken back|reversed)\b|\bno (?:undo|way back)\b/i.test(
    [title, says, why].join(" "),
  );
// What its quiet line says of its work, and what changing it now means, for the line and for when it's open to change.
export const WORKING = "Working on it",
  WENT_ON = "Went on to your next pick",
  RESTS = "Not finished yet", // Begun, and nobody is on it at this moment.
  WAITS = "Not started yet";
export const workSays = ({ state, says, turns = true, began = state === "working", isSent = true }, who) =>
  says ||
  {
    sent: isSent ? `Sent${who ? ` to ${who}` : ""}` : began ? RESTS : WAITS,
    working: turns ? WORKING : began ? RESTS : WAITS,
    done: `${who || "Its session"} has finished`,
    none: "",
  }[state];
export function changeSays({ one, state: stands, says = "", began = true }, who) {
  const its = who || "Its session",
    state = stands === "working" && !began ? "sent" : stands;
  if (isFinal(one))
    return state === "sent"
      ? "Once it has begun, this can't be undone."
      : "This can't be undone, but your words still reach the session.";
  // HQ passes a change on to who asked (`reopen` in answering.js).
  const isHqs = who === "HQ";
  if (state === "working")
    return `${its} has started${isHqs ? ", and hears of a change once you send it" : ". HQ passes your change on"}.`;
  if (state === "done")
    return `${says === WENT_ON ? "The work has gone on from it" : "The work is done already"}. ${isHqs ? "HQ gets your change and" : `HQ passes your change on, and ${who || "its session"}`} undoes what it can.`;
  return "";
}
