// The Inbox's side of what you picked while its work runs (shared/picked.js has the rules, shared/pick-rows.js the rows): which of them show
// now, and changing one, also after its question has left the board and its doc.

import { terminals } from "./shared/lists.js";
import { runsInCloud } from "./cloud.js";
import { called, isHq } from "./shared/hq.js";
import { asGrouped, shownPick } from "./shared/pick-rows.js";
import { changeSays, picksNow } from "./shared/picked.js";
import { tellKept, toldKept } from "./shared/tell.js";
import { nameOf } from "./shared/titles.js";
import { isLimited, waitingOnly } from "./shared/waiting.js";

const KEPT = "tc.side.picks",
  AT_WORK = new Set(["working", "blocked"]),
  WAITS_MS = 3_600_000;

// The sessions that run, by their name in lowercase. Two with one name can't be told apart, so theirs has null.
export function sessionsByName() {
  const byName = new Map();
  for (const k of terminals()) {
    if (k.state !== "live" || !k.program?.agent) continue;
    const name = isHq(k) ? "hq" : nameOf(k)?.toLowerCase();
    if (name) byName.set(name, byName.has(name) ? null : k);
  }
  return byName;
}

export class Picks {
  constructor() {
    this.list = []; // What picksNow gave last.
    this.shown = []; // The same as rows, plain.
    this.open = new Set(); // The lines of several that are open (pick-rows.js).
  }
  // `at` is { place, isSeen, pointed, read }. Gives whether anything shows another way than it did.
  look(answers, asks, at, now = Date.now()) {
    const before = toldKept(KEPT) ?? null,
      byName = sessionsByName();
    const runOf = ({ by, at: from = now }) => {
      const k = byName.get((by || "hq").toLowerCase());
      if (!k) return null;
      // Out of its turn with its tests or its watch on CI still running, it's at work as well, and Herdr has it as working. HQ always waits on
      // something, which says nothing of a pick. What still runs an hour after a pick with no request of its own is something like a dev server,
      // which never ends. One at its plan's limit goes on once that resets.
      const waits = waitingOnly(k);
      return {
        address: k.address,
        atWork: (AT_WORK.has(k.status) && !(waits && now - from > WAITS_MS)) || isLimited(k),
        turns: k.status === "working" && !(waits && isHq(k)),
      };
    };
    const { picks, kept } = picksNow(answers, before, {
      asks,
      runOf,
      runs: ({ by }) => runOf({ by })?.turns || runsInCloud(by || "hq", now),
      place: at.place,
      inSight: () => at.isSeen,
      pointed: at.pointed,
      read: at.read,
      now,
    });
    if (kept !== before) tellKept(KEPT, kept);
    const was = JSON.stringify(this.shown);
    this.list = picks;
    this.shown = asGrouped(
      picks.map((pick) =>
        shownPick(
          pick,
          pick.by && called(pick.by, runOf({ by: pick.by })?.address),
          Boolean(this.hears(pick.one, runOf)),
        ),
      ),
      this.shown,
      at.pointed,
    );
    return JSON.stringify(this.shown) !== was;
  }
  // `hq` is told by the Inbox, which knows the one on this computer.
  hq = () => null;
  // Who hears of a change: the session that does the work, or HQ once that has ended.
  hears({ by }, runOf) {
    return runOf({ by })?.address ?? this.hq()?.address ?? null;
  }
  of = (row) => this.list.find(({ one }) => one.row === row)?.one ?? null;
  // What to know before changing this one, or "" where that's plain.
  warns(isIt) {
    const pick = this.list.find(({ one }) => isIt(one));
    return pick ? changeSays(pick, pick.by && called(pick.by)) : "";
  }
}
