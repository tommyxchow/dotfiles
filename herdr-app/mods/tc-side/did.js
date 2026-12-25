// Tells whoever asked that you did your part of a request ("I've done it", shared/request-do.js), and knows who is checking it. It goes once
// the Undo is over, to the session that asked, or to HQ when that has ended, and waits while neither is there.
//
// Each press goes once. What's being sent is in shared state before it leaves, so another window, a reload or a restart finds it there: one that
// was cut off is looked up in the session (`hasArrived`) before it's sent again. In a session that can't be read, like OpenCode's, nothing can
// tell. That one goes again once the first can't be on its way any more: checking twice costs little, and one that's lost would stay for good.
//
// What you typed along with it goes in the same message. "Not now" and "Not needed" tell nobody anything, unless you typed something with them
// (request-notes.js), which goes the same way. When your words can't go yet a notice says so, once, since you may count on them being read.

import { notify, shared } from "herdr";

import { deliver, hasArrived, SAID_MS } from "./shared/deliver.js";
import { called, isHq } from "./shared/hq.js";
import { terminals } from "./shared/lists.js";
import { read, write } from "./shared/one-read.js";
import { checkIt, isChecked, noteOn } from "./shared/request-do.js";
import { begins, isSame, isSaving, notesOut, unpost, wentOut } from "./shared/request-notes.js";
import { sessionsByName } from "./picks.js";

const TOLD = "tc.asks.did", // By the request's number, or a note's `keyOf`: { did, to, who, words, began, last, until, sent }, `who` its name and `last` when whoever sends it said so last.
  UNDO_MS = 12_000, // A few seconds past its Undo (shared/undo-time.js), since saving that takes a moment.
  AGAIN_MS = 30_000,
  QUIET_MS = 70_000, // Past this since its panel last said so nobody is sending it any more, not even `hc` by itself (deliver.js).
  GONE_MS = 120_000, // A session started again, or whose machine dropped out for a moment, is still the one that was told.
  NEWS_MS = 60_000; // A press longer ago than this, as before a restart, is no news.
const keyOf = ({ number, at }) => `note ${number} ${at}`;
const warned = new Set(); // What a notice was about already.

export class Checks {
  constructor() {
    this.list = []; // { ask, who, has }, `who` null while nobody is there to check it.
    this.going = new Map(); // Where each is being sent from here, by the request's number.
    this.again = new Map(); // Not before then, after one that failed.
    this.gone = new Map(); // Since when the session that was told isn't there.
  }
  // `asks` are all there are, and `isTakenBack` whether you pressed Undo on one. Gives whether anything shows another way.
  look(asks, hq, cx, isTakenBack = (_ask) => false, now = Date.now()) {
    const mine = asks.filter(isChecked),
      sessions = sessionsByName(),
      alive = new Set(
        terminals()
          .filter((k) => k.state === "live" && k.program?.agent)
          .map(({ address }) => address),
      ),
      was = JSON.stringify(this.list);
    // One message, { key, did, by, title, words, typed }, `did` when you pressed and `typed` whether you wrote something with it.
    const go = (job, isHeld) => {
      const { key, did, by, title, typed } = job,
        told = (read(TOLD) ?? {})[key],
        its = told?.did === did ? told : null,
        own = isHq(by || "hq") ? null : sessions.get(by.toLowerCase()),
        next = own?.address ?? hq,
        who = next && (next === hq ? "HQ" : called(by, next));
      if (its?.sent) {
        if (alive.has(its.to)) this.gone.delete(key);
        else if (!this.gone.has(key)) this.gone.set(key, now);
        const isGone = this.gone.has(key) && now - this.gone.get(key) >= GONE_MS;
        if (!isGone || next === its.to) return { who: its.who, has: true };
      } else if (its) {
        if (!this.going.has(key) && now - its.last >= QUIET_MS) this.takeUp(job, its, cx);
        return { who: its.who, has: false };
      }
      if (!isHeld && now - did >= UNDO_MS) {
        if (next) this.tell(job, next, who, cx, now, told?.began);
        else if (typed && now - did < NEWS_MS)
          warn(`${key} ${did}`, "Your note waits for HQ", `What you wrote on “${title}” goes once HQ is open.`);
      }
      return { who: who || null, has: false };
    };
    // Before the checks, since one you put away first and did after was pressed in that order.
    for (const note of notesOut()) {
      const { number, title, by, at } = note,
        logged = note.saving && asks.find((ask) => ask.number === number);
      if (isSaving(note, now) || (note.saving && !asks.length)) continue;
      // Nobody heard whether its press was saved, and the log says it wasn't: the request is as it was, with your words as a draft.
      if (logged && !note.began && (logged.note?.as !== note.as || !isSame(logged.note.words, note.words))) {
        unpost((one) => one.number === number && one.at === at);
        continue;
      }
      const { has } = go(
        { key: keyOf(note), did: at, by, title, words: noteOn(note), typed: true, note, own: note },
        isTakenBack(note),
      );
      if (has) unpost((one) => one.number === number && one.at === at);
    }
    this.list = mine.map((ask) => {
      const { number, did, by, title, note } = ask,
        job = {
          key: String(number),
          did,
          by,
          title,
          words: checkIt(ask),
          typed: note?.at === did,
          own: note?.at === did ? { number, words: note.words } : null,
        };
      return { ask, ...go(job, isTakenBack(ask)) };
    });
    this.forget(asks, [...mine.map(({ number }) => String(number)), ...notesOut().map(keyOf)]);
    return JSON.stringify(this.list) !== was;
  }
  // Those that were settled since need no remembering.
  forget(asks, keys) {
    const all = read(TOLD) ?? {},
      over = Object.keys(all).filter((key) => !this.going.has(key) && !keys.includes(key));
    if (!asks.length || !over.length) return;
    for (const key of over) this.gone.delete(key);
    write(TOLD, Object.fromEntries(Object.entries(all).filter(([key]) => !over.includes(key))));
  }
  note(key, its) {
    const { [key]: was, ...rest } = shared(TOLD) ?? {};
    write(TOLD, its ? { ...rest, [key]: { ...was, ...its } } : rest);
  }
  // One at a time to each session, since two would paste into one box.
  isFree(key, to, now) {
    return (
      !this.going.has(key) &&
      now >= (this.again.get(key) ?? 0) &&
      !Object.entries(shared(TOLD) ?? {}).some(
        ([other, its]) => other !== key && its.to === to && !its.sent && now - its.last < QUIET_MS,
      )
    );
  }
  tell(job, to, who, cx, now, before) {
    const { key, did, words, note, own } = job;
    // Asked afresh, as a copy can be two seconds old and another window may have begun meanwhile.
    if (!this.isFree(key, to, now) || shared(TOLD)?.[key]?.began !== before) return;
    this.gone.delete(key);
    if (note) begins(note, true);
    if (own) wentOut(own.number, own.words); // Where a reload kept the press from doing so.
    this.note(key, { did, to, who, words, began: now, last: now, until: 0, sent: false });
    this.run(job, to, cx, (cx) => deliver(to, words, cx, (until) => this.note(key, { until })));
  }
  // One whose panel went while it was sending it.
  takeUp(job, { to, words, began, last, until }, cx) {
    const { key } = job;
    if (!this.isFree(key, to, Date.now()) || shared(TOLD)?.[key]?.last !== last) return;
    this.note(key, { last: Date.now() });
    this.run(job, to, cx, async (cx) => {
      if (!(await hasArrived(to, { text: words, since: began, last, until }, cx))) throw new Error("it never arrived");
    });
  }
  run({ key, did, title, typed, note }, to, cx, send) {
    this.going.set(key, to);
    cx.spawn(async (cx) => {
      while (this.going.get(key) === to) {
        await cx.sleep(SAID_MS);
        if (this.going.get(key) === to) this.note(key, { last: Date.now() });
      }
    });
    cx.spawn(async (cx) => {
      try {
        await send(cx);
        this.note(key, { sent: true });
      } catch (err) {
        const its = shared(TOLD)?.[key],
          isOut = err?.maybe && Date.now() < (its?.until ?? 0);
        if (!isOut) {
          this.note(key, null);
          if (note) begins(note, false);
          if (typed)
            warn(
              `${key} ${did}`,
              `Couldn't reach ${its?.who ?? "the session"} yet`,
              `What you wrote on “${title}” is kept, and goes as soon as it can.`,
            );
        }
        this.again.set(key, Date.now() + AGAIN_MS);
        console.log(`request ${key}: ${err?.message ?? err}`);
      }
      this.going.delete(key);
    });
  }
}
// Once for each, since it's tried again every half a minute.
function warn(what, title, body) {
  if (warned.has(what)) return;
  warned.add(what);
  notify({ title, body, level: "warning" });
}
