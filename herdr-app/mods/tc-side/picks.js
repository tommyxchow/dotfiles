// The Inbox's side of what you picked while its work runs (shared/picked.js has the rules, shared/pick-rows.js the rows): which of them show
// now, and changing one, also after its question has left the board and its doc.

import { terminals } from "./shared/lists.js";
import { aloneNow, namesInCloud } from "./cloud.js";
import { isWorkedOn, steadyAtWork } from "./shared/at-work.js";
import { keepLast, lastKnown, reads, takeOver } from "./shared/carry-on.js";
import { DOC_QUESTIONS } from "./shared/docs-page.js";
import { DOZES } from "./shared/figure.js";
import { called, isHq } from "./shared/session-name.js";
import { asGrouped, shownPick } from "./shared/pick-rows.js";
import { askedBy, changeSays, picksNow } from "./shared/picked.js";
import { tell, tellKept, told, toldKept } from "./shared/tell.js";
import { nameOf } from "./shared/titles.js";
import { isLimited, waitingOnly } from "./shared/waiting.js";

const KEPT = "tc.side.picks",
  NOW_AT_WORK = "tc.side.at-work", // Through a reload only, since after a restart nobody was at work a moment ago.
  LAST = "inbox.picks", // localStorage: what showed last.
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
  constructor(persist = false) {
    this.persist = persist;
    this.list = []; // What picksNow gave last.
    this.hasAll = true; // Whether `look` gets every answer there is, or a day of the log can't be read.
    this.shown = []; // The same as rows, plain.
    this.works = null; // The names of the sessions at work now, here and in the cloud, as `sees` had them.
    this.waited = new Map(); // Since when each session only waits on what it runs, by its address.
    this.open = new Set(); // The lines of several that are open (pick-rows.js).
    // The log takes seconds to read, and until 2026-12-25 every pick was gone for that long after an update.
    if (persist && !takeOver("picks", this, ["list", "shown", "open", "waited"]))
      lastKnown(LAST, this, ({ open, ...was }) => ({ ...was, open: new Set(open) }));
  }
  // The names of those in a turn at this moment, also of two that share one, or waiting on their own tests or CI. After an hour of that it's
  // something like a dev server, which never ends. HQ always waits on something, which says nothing.
  turning(now) {
    const names = new Set();
    for (const k of terminals()) {
      if (k.state !== "live" || !k.program?.agent) continue;
      const waits = waitingOnly(k);
      if (!waits) this.waited.delete(k.address);
      else if (!this.waited.has(k.address)) this.waited.set(k.address, now);
      const isHqs = isHq(k),
        name = isHqs ? "hq" : nameOf(k)?.toLowerCase();
      if (!name || k.status !== "working") continue;
      if (!waits || (!isHqs && now - this.waited.get(k.address) < WAITS_MS)) names.add(name);
    }
    return names;
  }
  // Who is at work, with when each came to rest (shared/at-work.js). Gives whether another name is among them than was. Between two turns
  // only a time changes, which nothing shows.
  sees(now = Date.now()) {
    const worked = told(NOW_AT_WORK) ?? {},
      alone = this.alone(now).map(({ name }) => name.toLowerCase()),
      turning = [...this.turning(now), ...namesInCloud(now), ...alone],
      // Keep the longer history across a reload. Picks still have their own shorter pause.
      requests = steadyAtWork(worked, turning, now, DOZES),
      works = steadyAtWork(worked, turning, now),
      names = Object.keys(works).sort(),
      atWork = Object.keys(requests).sort();
    if (requests !== worked) tell(NOW_AT_WORK, requests, { quiet: true });
    const isOther =
      names.join("\n") !== [...(this.works?.names ?? [])].join("\n") ||
      atWork.join("\n") !== (this.works?.atWork ?? []).join("\n");
    this.works = { names: isOther || !this.works ? new Set(names) : this.works.names, since: works, atWork };
    return isOther;
  }
  // Those that work with no terminal, as [{ name, project }].
  alone(now = Date.now()) {
    return aloneNow(
      terminals()
        .filter((k) => k.state === "live" && k.program?.agent)
        .map((k) => ({ name: nameOf(k), folder: k.cwd })),
      now,
    );
  }
  // For Home, also before the first look, so that one finds nothing new and has the Inbox drawn for nothing.
  get atWork() {
    if (!this.works) this.sees();
    return this.works.atWork;
  }
  keep() {
    if (this.persist) keepLast(LAST, { list: this.list, shown: this.shown, open: [...this.open] });
  }
  // `at` is { place, isSeen, pointed, read, named, reported, board, heard }: `board` is what HQ's asks, `heard` every answer, also those sent back. Gives whether anything shows another way than it did. Only with answers that were read: with none
  // it forgets what each pick has been through.
  look(answers, asks, at, now = Date.now()) {
    const before = toldKept(KEPT) ?? null,
      byName = sessionsByName(),
      isOther = this.sees(now),
      { names, since } = this.works;
    const runOf = ({ by, at: from = now }) => {
      const k = byName.get((by || "hq").toLowerCase());
      if (!k) return null;
      // Out of its turn with its tests or its watch on CI still running, it's at work as well, and Herdr has it as working, for an hour as
      // above. One at its plan's limit goes on once that resets.
      const waits = waitingOnly(k);
      return {
        address: k.address,
        // Between two of its turns it isn't done yet.
        atWork:
          (AT_WORK.has(k.status) && !(waits && now - from > WAITS_MS)) ||
          isLimited(k) ||
          since[(by || "hq").toLowerCase()] > 0,
      };
    };
    const { picks, kept } = picksNow(answers, before, {
      asks,
      runOf,
      runs: ({ by }, one) => isWorkedOn(names, { by, at: one.at }, now),
      place: at.place,
      inSight: () => at.isSeen,
      pointed: at.pointed,
      read: at.read,
      named: at.named,
      reported: at.reported,
      askedIn: (one) => askedBy(one, { docs: toldKept(DOC_QUESTIONS), board: at.board, heard: at.heard }),
      now,
      hasAll: this.hasAll,
    });
    if (kept !== before) tellKept(KEPT, kept);
    const was = JSON.stringify(this.shown);
    this.list = picks;
    this.shown = asGrouped(
      picks.map((pick) =>
        shownPick(pick, pick.by && called(pick.by, runOf({ by: pick.by })?.address), Boolean(this.hq())),
      ),
      this.shown,
      at.pointed,
    );
    reads(this);
    if (JSON.stringify(this.shown) === was) return isOther;
    this.keep();
    return true;
  }
  // `hq` is told by the Inbox, which knows the one on this computer. It hears of every change (`reopen` in answering.js).
  hq = () => null;
  of = (row) => this.list.find(({ one }) => one.row === row)?.one ?? null;
  // What to know before changing this one, or "" where that's plain.
  warns(isIt) {
    const pick = this.list.find(({ one }) => isIt(one));
    return pick ? changeSays(pick, pick.by && called(pick.by)) : "";
  }
}
