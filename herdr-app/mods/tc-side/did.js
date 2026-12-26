// Tells whoever asked that you did your part of a request ("I've done it", shared/request-do.js), and knows who is checking it. It goes once
// the Undo is over, to the session that asked, or to HQ when that has ended, and waits while neither is there.
//
// Each press goes once. What's being sent is in shared state before it leaves, so another window, a reload or a restart finds it there: one that
// was cut off is looked up in the session (`hasArrived`) before it's sent again. In a session that can't be read, like OpenCode's, nothing can
// tell. That one goes again once the first can't be on its way any more: checking twice costs little, and one that's lost would stay for good.

import { reads, takeOver } from "./shared/carry-on.js";
import { shared } from "herdr";

import { deliver, hasArrived, SAID_MS } from "./shared/deliver.js";
import { called, isHq } from "./shared/hq.js";
import { terminals } from "./shared/lists.js";
import { read, write } from "./shared/one-read.js";
import { checkIt, isChecked } from "./shared/request-do.js";
import { sessionsByName } from "./picks.js";

const TOLD = "tc.asks.did", // By the request's number: { did, to, who, words, began, last, until, sent }, `who` its name and `last` when whoever sends it said so last.
  UNDO_MS = 12_000, // A little past the eight seconds of its Undo, since saving that takes a moment.
  AGAIN_MS = 30_000,
  QUIET_MS = 70_000, // Past this since its panel last said so nobody is sending it any more, not even `hc` by itself (deliver.js).
  GONE_MS = 120_000; // A session started again, or whose machine dropped out for a moment, is still the one that was told.

export class Checks {
  constructor(persist = false) {
    this.list = []; // { ask, who, has }, `who` null while nobody is there to check it.
    if (persist) takeOver("checks", this, ["list"]);
    this.going = new Map(); // Where each is being sent from here, by the request's number.
    this.again = new Map(); // Not before then, after one that failed.
    this.hasAll = true; // Whether `look` gets every request there is, or a day of the log can't be read.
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
    this.list = mine.map((ask) => {
      const { number, did, by } = ask,
        told = (read(TOLD) ?? {})[number],
        its = told?.did === did ? told : null,
        own = isHq(by || "hq") ? null : sessions.get(by.toLowerCase()),
        next = own?.address ?? hq,
        who = next && (next === hq ? "HQ" : called(by, next));
      if (its?.sent) {
        if (alive.has(its.to)) this.gone.delete(number);
        else if (!this.gone.has(number)) this.gone.set(number, now);
        const isGone = this.gone.has(number) && now - this.gone.get(number) >= GONE_MS;
        if (!isGone || next === its.to) return { ask, who: its.who, has: true };
      } else if (its) {
        if (!this.going.has(number) && now - its.last >= QUIET_MS) this.takeUp(ask, its, cx);
        return { ask, who: its.who, has: false };
      }
      if (next && !isTakenBack(ask) && now - did >= UNDO_MS) this.tell(ask, next, who, cx, now, told?.began);
      return { ask, who: who || null, has: false };
    });
    if (this.hasAll) this.forget(asks, mine);
    reads(this);
    return JSON.stringify(this.list) !== was;
  }
  // Those that were settled since need no remembering.
  forget(asks, mine) {
    const all = read(TOLD) ?? {},
      over = Object.keys(all).filter(
        (number) => !this.going.has(Number(number)) && !mine.some((ask) => String(ask.number) === number),
      );
    if (!asks.length || !over.length) return;
    for (const number of over) this.gone.delete(Number(number));
    write(TOLD, Object.fromEntries(Object.entries(all).filter(([number]) => !over.includes(number))));
  }
  note(number, its) {
    const { [number]: was, ...rest } = shared(TOLD) ?? {};
    write(TOLD, its ? { ...rest, [number]: { ...was, ...its } } : rest);
  }
  // One at a time to each session, since two would paste into one box.
  isFree(number, to, now) {
    return (
      !this.going.has(number) &&
      now >= (this.again.get(number) ?? 0) &&
      !Object.entries(shared(TOLD) ?? {}).some(
        ([other, its]) => Number(other) !== number && its.to === to && !its.sent && now - its.last < QUIET_MS,
      )
    );
  }
  tell(ask, to, who, cx, now, before) {
    const { number, did } = ask;
    // Asked afresh, as a copy can be half a minute old and another window may have begun meanwhile.
    if (!this.isFree(number, to, now) || shared(TOLD)?.[number]?.began !== before) return;
    const words = checkIt(ask);
    this.gone.delete(number);
    this.note(number, { did, to, who, words, began: now, last: now, until: 0, sent: false });
    this.run(number, to, cx, (cx) => deliver(to, words, cx, (until) => this.note(number, { until })));
  }
  // One whose panel went while it was sending it.
  takeUp({ number }, { to, words, began, last, until }, cx) {
    if (!this.isFree(number, to, Date.now()) || shared(TOLD)?.[number]?.last !== last) return;
    this.note(number, { last: Date.now() });
    this.run(number, to, cx, async (cx) => {
      if (!(await hasArrived(to, { text: words, since: began, last, until }, cx))) throw new Error("it never arrived");
    });
  }
  run(number, to, cx, send) {
    this.going.set(number, to);
    cx.spawn(async (cx) => {
      while (this.going.get(number) === to) {
        await cx.sleep(SAID_MS);
        if (this.going.get(number) === to) this.note(number, { last: Date.now() });
      }
    });
    cx.spawn(async (cx) => {
      try {
        await send(cx);
        this.note(number, { sent: true });
      } catch (err) {
        const isOut = err?.maybe && Date.now() < (shared(TOLD)?.[number]?.until ?? 0);
        if (!isOut) this.note(number, null);
        this.again.set(number, Date.now() + AGAIN_MS);
        console.log(`request ${number}: ${err?.message ?? err}`);
      }
      this.going.delete(number);
    });
  }
}
