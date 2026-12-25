// A × that ends a session: on a tab, over a pane, and in the usage card (tc-side/heavy-sessions.js). One at work or waiting on you
// asks as it always did (close-tab.js). Any other ends on a second press in the same spot, and after the first the × says what
// closing it would lose, or only to press again. A slip is then harmless, and nothing has to be undone.

import { panes, terminals } from "./one-read.js";
import { closePane, closeTab, goesBack, paneAsks, short, tabAsks } from "./close-tab.js";
import { keeps, lookAt, shortWhy } from "./session-stands.js";
import { liveTerminals, paneName } from "./tab.js";

// How long it waits for the second press, and how soon that can come: the second half of a double click is one slip, not two.
const ARMED_MS = 4000,
  TWICE_MS = 300;
// Past this nobody waits for the answer. The usual one is there in a second or two.
const ANSWER_MS = 15_000;
// The most sessions of one tab it names.
const NAMED = 3;

// What a × says after its first press, for a session that stands like this.
const reason = (stand, looking) =>
  stand.why !== "unseen" ? `${shortWhy(stand)}.` : looking ? "Checking…" : "Not checked.";
export const againWords = (stand, looking = false) =>
  !stand.why
    ? "Press again to close"
    : `${reason(stand, looking)} ${looking && stand.why === "unseen" ? "Close now?" : "Close anyway?"}`;

// Which × had its first press, for all of one view.
export class Twice {
  constructor() {
    this.armed = null;
  }
  on(id) {
    return this.armed?.id === id;
  }
  // What this press on `id` is: "first", "second", or a "slip".
  press(id, cx, now = Date.now()) {
    if (this.on(id)) {
      if (now - this.armed.at < TWICE_MS) return "slip";
      this.armed = null;
      return "second";
    }
    this.armed = { id, at: now };
    this.wait(cx);
    return "first";
  }
  // It goes back by itself, this long after it last said something new. While it's still looking it waits for the answer, which a
  // busy computer can take longer over than this.
  wait(cx) {
    const mine = this.armed,
      turn = (mine.turn = (mine.turn ?? 0) + 1);
    cx.timer.after(ARMED_MS, (cx) => {
      if (this.armed !== mine || mine.turn !== turn || mine.looking) return;
      this.armed = null;
      cx.notify();
    });
  }
}

// Each session a tab or a pane would end, with the pane it's in. A page ends none, nor does a terminal whose program has gone.
function sessionsIn(what, id) {
  const live = liveTerminals();
  return panes()
    .filter((pane) => pane.terminal && pane[what] === id)
    .map((pane) => ({ pane, k: live.get(pane.terminal) }))
    .filter(({ k }) => !k || (k.state ?? "live") === "live");
}

// The × of a tab or a pane, as `what` says. It's looked into on the first press, since every × there is would be a lot to keep up with.
export class CloseTwice extends Twice {
  // Returns whether it now says something.
  close(what, id, cx, now) {
    const own = sessionsIn(what, id),
      [asks, go] = what === "tab" ? [tabAsks, closeTab] : [paneAsks, closePane];
    if (!own.length || (what === "pane" && goesBack(id)) || asks(id) === "now") {
      this.armed = null;
      go(id);
      return false;
    }
    const was = this.press(id, cx, now);
    if (was === "second") go(id, true);
    if (was === "first") this.look(own, cx);
    return was !== "second";
  }
  look(own, cx) {
    const mine = this.armed,
      due = own.filter(({ pane, k }) => k && !keeps(k, terminals(), { tab: pane.tab, seen: true })).map(({ k }) => k);
    if (!due.length) return;
    mine.looking = true;
    cx.spawn(async (cx) => {
      const said = await lookAt(due, cx.timer, ANSWER_MS);
      if (this.armed !== mine) return;
      Object.assign(mine, { looking: false, said });
      this.wait(cx);
      cx.notify();
    });
  }
  // What it says after the first press, or null for one that had none.
  words(what, id) {
    if (!this.on(id)) return null;
    const { said, looking } = this.armed,
      all = terminals(),
      own = sessionsIn(what, id),
      stays = own
        .map(({ pane, k }) => {
          const why = k ? keeps(k, all, { tab: pane.tab, seen: true }) : "unsure",
            known = said?.get(pane.terminal);
          return {
            name: short(paneName(pane, k)),
            program: pane.program,
            ...(why ? { why } : known?.turn === (k.turn ?? 0) ? known : { why: "unseen" }),
          };
        })
        .filter(({ why }) => why);
    if (own.length < 2 || !stays.length || stays.every(({ why }) => why === "unseen"))
      return againWords(stays[0] ?? { why: null }, looking);
    // What they share is said once, on a line of its own.
    const [first] = stays,
      words = againWords(first, looking);
    if (stays.length === 1) return `${first.name}: ${words}`;
    if (stays.every((one) => reason(one, looking) === reason(first, looking)))
      return `${stays.length} sessions: ${words}`;
    const more = stays.length - NAMED;
    return [
      ...stays.slice(0, NAMED).map((one) => `${one.name}: ${reason(one, looking)}`),
      ...(more > 0 ? [`And ${more} more.`] : []),
      "Close anyway?",
    ].join("\n");
  }
}
