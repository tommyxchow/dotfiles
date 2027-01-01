// Tells whoever asked that you did your part of a request ("I've done it", shared/request-do.js), and knows who is checking it. It goes once
// the log has it, which is after its Undo (shared/asked-settled.js), to the session that asked, or to HQ when that has ended, and waits while neither is there.
//
// Each press goes once. What's being sent is in shared state before it leaves, so another window, a reload or a restart finds it there: one that
// was cut off is looked up in the session (`hasArrived`) before it's sent again. In a session that can't be read, like OpenCode's, nothing can
// tell. That one stays as it is (`unsure`), with a button that sends it again: by itself it went there twice.
//
// What you typed along with it goes in the same message. "Not now" and "Not needed" tell nobody anything, unless you typed something with them
// (request-notes.js), which goes the same way. When your words can't go yet a notice says so, once, since you may count on them being read.

import { notify } from "herdr";

import { chatAt, deliver, hasArrived, SAID_MS } from "./shared/deliver.js";
import { reads, takeOver } from "./shared/carry-on.js";
import { called, isHq } from "./shared/session-name.js";
import { terminals } from "./shared/lists.js";
import { read, shared, write } from "./shared/one-read.js";
import { checkIt, isChecked, noteOn } from "./shared/request-do.js";
import { begins, isOver, notesOut, openOn } from "./shared/request-notes.js";
import { sessionsByName } from "./picks.js";

const TOLD = "tc.asks.did", // By the request's number, or a note's `keyOf`: { did, to, who, words, began, last, until, left, sent, unsure }, `who` its name, `last` when whoever sends it said so last, and `left` whether it may be there by now: until then it waits for its turn.
  AGAIN_MS = 30_000,
  QUIET_MS = 70_000, // Past this since its panel last said so nobody is sending it any more, not even `hc` by itself (deliver.js).
  BUSY_MS = 600_000, // How long after it began to go it's looked up again by itself, before you're asked.
  GONE_MS = 120_000, // A session started again, or whose machine dropped out for a moment, is still the one that was told.
  NEWS_MS = 60_000; // A press longer ago than this, as before a restart, is no news.
const keyOf = ({ number, at }) => `note ${number} ${at}`;
const warned = new Set(); // What a notice was about already.

export class Checks {
  constructor(persist = false) {
    this.list = []; // { ask, who, has }, `who` null while nobody is there to check it.
    if (persist) takeOver("checks", this, ["list"]);
    this.going = new Map(); // Where each is being sent from here, by the request's number.
    this.again = new Map(); // Not before then, after one that failed.
    this.hasAll = true; // Whether `look` gets every request there is, or a day of the log can't be read.
    this.gone = new Map(); // Since when the session that was told isn't there.
  }
  // `asks` are all there are. Gives whether anything shows another way.
  look(asks, hq, cx, now = Date.now()) {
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
      } else if (its?.unsure) return { who: its.who, has: false, unsure: key };
      else if (its) {
        if (!this.going.has(key) && now - its.last >= QUIET_MS) this.takeUp(job, its, cx);
        return { who: its.who, has: false };
      }
      if (!isHeld) {
        if (next) this.tell(job, next, who, cx, now, told?.began);
        else if (typed && now - did < NEWS_MS)
          warn(`${key} ${did}`, "Your note waits for HQ", `What you wrote on “${title}” goes once HQ is open.`);
      }
      return { who: who || null, has: false };
    };
    // Before the checks, since one you put away first and did after was pressed in that order.
    const unsure = [];
    for (const note of notesOut()) {
      const { id, title, by, at } = note,
        says = go({ key: keyOf(note), did: at, by, title, words: noteOn(note), typed: true, note });
      if (says.has) isOver(id);
      // Its request has no row any more that could say so.
      if (says.unsure) unsure.push({ ask: { id: says.unsure, number: note.number, title, by, did: at }, ...says });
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
        };
      return { ask, ...go(job, Boolean(openOn(number))) }; // Another press on it, like "Mark as done", may be about to settle it.
    });
    this.list.push(...unsure);
    if (this.hasAll) this.forget(asks, [...mine.map(({ number }) => String(number)), ...notesOut().map(keyOf)]);
    reads(this);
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
  // You looked there. Another window can have heard that first, and be sending it.
  sendAgain(key) {
    if (!shared(TOLD)?.[key]?.unsure) return;
    this.again.delete(key);
    this.note(key, null);
  }
  isThere(key) {
    if (shared(TOLD)?.[key]?.unsure) this.note(key, { sent: true, unsure: false });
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
    const { key, did, words, note } = job;
    // Asked afresh, as a copy can be half a minute old and another window may have begun meanwhile.
    if (!this.isFree(key, to, now) || shared(TOLD)?.[key]?.began !== before) return;
    this.gone.delete(key);
    if (note) begins(note.id, true);
    this.note(key, { did, to, who, words, began: now, last: now, until: 0, left: false, sent: false });
    const its = { address: to, chat: chatAt(to), leaves: () => this.note(key, { left: true }) },
      isOurs = () => this.isOurs(key, now);
    this.run(job, to, cx, now, (cx) => deliver(its, words, cx, (until) => this.note(key, { until }), null, isOurs));
  }
  // One whose panel went while it was sending it.
  takeUp(job, { to, words, began, last, until, left }, cx) {
    const { key } = job;
    if (!this.isFree(key, to, Date.now()) || shared(TOLD)?.[key]?.last !== last) return;
    this.note(key, { last: Date.now() });
    this.run(job, to, cx, began, async (cx) => {
      if (left === false) throw new Error("it was still waiting there");
      if (!(await hasArrived(to, { text: words, since: began, last, until }, cx))) throw new Error("it never arrived");
    });
  }
  // Whether it's still the one that began then. A computer that slept can have another window take it up meanwhile.
  isOurs(key, began) {
    return shared(TOLD)?.[key]?.began === began;
  }
  run({ key, did, title, typed, note }, to, cx, began, send) {
    this.going.set(key, to);
    cx.spawn(async (cx) => {
      while (this.going.get(key) === to) {
        await cx.sleep(SAID_MS);
        if (this.going.get(key) === to && this.isOurs(key, began)) this.note(key, { last: Date.now() });
      }
    });
    cx.spawn(async (cx) => {
      try {
        await send(cx);
        this.note(key, { sent: true });
      } catch (err) {
        const its = shared(TOLD)?.[key],
          // Herdr's computer can be too busy to look, and then it's looked up again later. Not for good: one whose session is gone can't be looked up
          // either, and holds up all the others to it.
          isOut = err?.maybe && ((err.isBusy && Date.now() - began < BUSY_MS) || Date.now() < (its?.until ?? 0));
        if (!this.isOurs(key, began)) {
          // Whoever has it says what comes of it.
        } else if (err?.maybe && !isOut) {
          this.note(key, { unsure: true });
          warn(
            `${key} ${did} unsure`,
            `${its?.who ?? "The session"} may have this already`,
            `Nothing here can tell whether “${title}” got there, so it isn't sent again by itself. Look there first.`,
          );
        } else if (!isOut) {
          this.note(key, null);
          if (note) begins(note.id, false);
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
