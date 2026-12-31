// What a × that ends a session asks, just under itself: on a tab, over a pane and in the usage card. A middle click on a tab asks there too,
// and a key, a menu or a list in the middle of the window (`lookFirst`), but those only where there's something to lose: a session at rest
// with an empty box closes at once. The question is drawn by mods/tc-ask,
// which also has the one in the middle of the window for a key or a menu. Both read each session's box as the last thing before they
// close, and stay open where anything isn't as they say. Herdr closes without looking, so what lands in the moment after that read is lost.

import { closeOverlay, settings } from "herdr";
import { boxesOf } from "./deliver.js";
import { wake } from "./tell.js";
import { SOLID_MIN } from "./buttons.js";
import { openDialog } from "./dialog.js";
import {
  closePane,
  closeSession,
  closeTab,
  closesAs,
  closing,
  goesBack,
  holdsSession,
  look,
  paneAsks,
  removeWorktree,
  sessionAsks,
  short,
  stillSends,
  tabAsks,
} from "./close-tab.js";
import { overflows, textPx } from "./lines.js";
import { latest } from "./lists.js";
import { TEXT, typeSize } from "./look.js";
import { openMenu } from "./open-menu.js";
import { panes, spaces } from "./one-read.js";
import { windowRoom } from "./place.js";
import { isShell, keeps, lookAt, whyWords } from "./session-stands.js";
import { liveTerminals, paneName } from "./tab.js";

// Past this nobody waits for the answer. The usual one is there in a second or two.
const ANSWER_MS = 15_000;
// How long a read of several boxes can take before the first of them is too old to go by, and how often it tries for a quicker one. A usual one
// takes a third of a second.
const FRESH_MS = 1000,
  TRIES = 3;
const HIDDEN = "Couldn't check for words typed there";
const NAMED = 4; // The most sessions of one tab it names.
export const UNDER = { width: 300, pad: 14, line: 20 };

const WAYS = {
  tab: [tabAsks, closeTab],
  pane: [paneAsks, closePane],
  session: [sessionAsks, closeSession],
  worktree: [null, removeWorktree], // Only `lookFirst` asks about one.
};

// Where nobody could tell whether anything is lost.
const UNSURE = new Set(["hidden", "unsure", "nogit", "other", "away", "gone"]),
  loses = ({ why }) => Boolean(why) && why !== "unseen" && !UNSURE.has(why);

// Only a box that was seen says what's in it. Any other may hold words, like one with something over it or that never got painted.
const isHidden = (box) => box !== undefined && box !== "empty" && box !== "draft";

// Whether its box can be read: an agent's on this computer.
const canRead = ({ k }) => Boolean(k?.program?.agent) && !k.address.includes("/");

// Each session it would end, with the pane it's in. A page ends none, nor does a terminal whose program has gone.
function sessionsIn(what, id, live) {
  const isLive = (k) => !k || (k.state ?? "live") === "live";
  if (what === "session") {
    const k = live.get(id);
    return k && isLive(k) ? [{ pane: panes().find((one) => one.terminal === id) ?? { terminal: id }, k }] : [];
  }
  const tabs =
    (what === "space" || what === "worktree") &&
    new Set(
      spaces()
        .find((one) => one.id === id)
        ?.tabs?.map((tab) => tab.id),
    );
  return panes()
    .filter((pane) => pane.terminal && (tabs ? tabs.has(pane.tab) : pane[what] === id))
    .map((pane) => ({ pane, k: live.get(pane.terminal) }))
    .filter(({ k }) => isLive(k));
}

// What's known of the sessions `what` would end: `said` from the look at their work, and `boxes` from the one at what's typed there.
export class CloseCheck {
  constructor(what, id, { said = [], boxes = [] } = {}) {
    this.what = what;
    this.id = id;
    this.said = new Map(said);
    this.boxes = new Map(boxes);
    this.looking = false;
  }
  // Each with why it isn't done with, or null. The list is Herdr's own, since a panel's copy can be a frame behind a new turn.
  sessions() {
    const all = latest(),
      live = liveTerminals(all);
    return sessionsIn(this.what, this.id, live).map(({ pane, k }) => {
      const plain = k ? keeps(k, all, { tab: pane.tab, seen: true }) : "unsure",
        known = this.said.get(pane.terminal);
      const box = this.boxes.get(pane.terminal);
      const stand =
        box === "draft"
          ? { why: "typed" }
          : plain
            ? { why: plain }
            : known?.turn !== (k.turn ?? 0)
              ? { why: "unseen" }
              : isHidden(box) && !known.why
                ? { why: "hidden" }
                : { why: known.why, note: known.note };
      return { address: pane.terminal, name: paneName(pane, k), program: pane.program ?? k?.program, k, ...stand };
    });
  }
  // All an answer goes by. One that changed since it was drawn isn't the one you pressed for.
  state() {
    return JSON.stringify(
      this.sessions().map(({ address, k, why, note }) => [
        address,
        k?.created_ms,
        k?.turn,
        (k?.told ?? k?.status) === "done" ? "idle" : (k?.told ?? k?.status), // You looked at it, and nothing else.
        k?.program?.key ?? k?.program?.name,
        k?.foreground?.pid,
        why,
        note,
        isHidden(this.boxes.get(address)),
      ]),
    );
  }
  // Whether each is a shell or may never have been asked anything, so a look may find there's nothing to lose. One started with its first
  // message has no turn yet while it's at work on that, and only the look tells those apart.
  mayBeEmpty() {
    const own = this.sessions();
    return own.length > 0 && own.every(({ k, why }) => why === "unseen" && (isShell(k) || !k.turn));
  }
  isEmpty() {
    return this.sessions().every(
      ({ address, k, why }) => (why === null && isShell(k)) || (why === "fresh" && this.boxes.get(address) === "empty"),
    );
  }
  // Whether each is a shell or an agent whose box was read and is empty. Anything else has something to lose, or nobody could tell.
  isBlank() {
    return this.sessions().every(({ address, k }) => k && (isShell(k) || this.boxes.get(address) === "empty"));
  }
  // Reads the boxes, and says whether it can close with no question: nothing typed, and nothing else changed meanwhile. Close right after
  // it, with no wait between.
  async isSafe() {
    const was = this.state();
    await this.read();
    return this.isBlank() && this.state() === was;
  }
  async look(cx) {
    this.looking = true;
    const due = this.sessions()
      .filter(({ why }) => why === "unseen")
      .map(({ k }) => k);
    await Promise.all([this.read(), due.length && lookAt(due, cx.timer, ANSWER_MS).then((said) => (this.said = said))]);
    this.looking = false;
  }
  // The boxes of the agents in it. False where there's none to read.
  hasBoxes() {
    return this.boxed().length > 0;
  }
  boxed() {
    return this.sessions()
      .filter(canRead)
      .map(({ address }) => address);
  }
  // One out of sight is watched for up to 5 seconds, and the answer waits for the slowest. By then the others' is old, so those are read again.
  // Where they never come together quickly, nobody can say that none got words meanwhile.
  async read() {
    let due = this.boxed(),
      found = new Map(),
      tries = 0;
    while (due.length) {
      const at = Date.now(),
        now = await boxesOf(due),
        seen = due.filter((address) => !isHidden(now.get(address)));
      found = new Map([...found, ...now]);
      const isOld = seen.length > 1 && Date.now() - at > FRESH_MS;
      if (isOld && ++tries === TRIES) {
        for (const address of seen) if (found.get(address) === "empty") found.set(address, "unknown");
        break;
      }
      due = isOld || seen.length < due.length ? seen : [];
    }
    this.boxes = found;
  }
  // The last read before a close. One that couldn't be read when the question was drawn and is empty now is no reason to ask again, so it
  // counts as it was.
  async readAgain() {
    const was = this.boxes;
    await this.read();
    for (const [address, box] of this.boxes)
      if (box === "empty" && isHidden(was.get(address))) this.boxes.set(address, was.get(address));
  }
  // One line for each, as { says, bad, unsure }, as many from the first draw on, so no button moves. `bad` is only for what is lost for sure.
  lines() {
    const own = this.sessions(),
      many = own.length > 1,
      isCut = own.length > NAMED + 1,
      risk = ({ address, why }) => (why === "typed" ? 2 : isHidden(this.boxes.get(address)) ? 1 : 0);
    if (isCut) own.sort((a, b) => risk(b) - risk(a)); // So words are named, not left to "And 3 more".
    const shown = isCut ? own.slice(0, NAMED) : own;
    const reason = ({ why, note, program }) =>
      !why
        ? "Nothing unfinished"
        : why === "hidden"
          ? HIDDEN
          : why === "unsure"
            ? "Couldn't check for unfinished work"
            : why !== "unseen"
              ? whyWords({ why, note, program })
              : this.looking
                ? "Checking…"
                : "Not checked";
    // Under what's lost, what nobody could see.
    const isAlso = ({ address, why }) =>
        Boolean(why) && !["typed", "hidden"].includes(why) && isHidden(this.boxes.get(address)),
      full = (says) => (says.endsWith("…") ? says : `${says}.`),
      said = (one) => [reason(one), ...(isAlso(one) ? [HIDDEN] : [])].map(full).join(" ");
    const lines = shown.map((one) => ({
      says: `${many ? `${short(one.name)}: ` : ""}${said(one)}`,
      bad: loses(one),
      unsure: UNSURE.has(one.why) || isAlso(one),
    }));
    if (many) lines.unshift({ says: `This ends ${own.length} sessions.` });
    const rest = own.slice(shown.length),
      typed = rest.some(({ why }) => why === "typed") ? ", with words typed, not sent." : "";
    return rest.length ? [...lines, { says: `And ${rest.length} more${typed}`, bad: rest.some(loses) }] : lines;
  }
  // What a question that already says why has to add: words typed there and not sent, or that nothing here could tell.
  unsent() {
    const own = this.sessions(),
      names = (list) => (own.length > 1 ? ` in ${list.map(({ name }) => short(name)).join(", ")}` : " there"),
      typed = own.filter(({ why }) => why === "typed"),
      runs = own.filter(({ k }) => k?.program && !k.program.agent && !isShell(k)),
      unknown = own.filter(
        (one) =>
          !runs.includes(one) && !isShell(one.k ?? {}) && (!canRead(one) || isHidden(this.boxes.get(one.address))),
      );
    return [
      ...(typed.length ? [{ says: `Words typed${names(typed)}, not sent.`, bad: true }] : []),
      ...(runs.length ? [{ says: `Something still running${names(runs)}.`, bad: true }] : []),
      ...(unknown.length ? [{ says: `Couldn't check for words typed${names(unknown)}.`, unsure: true }] : []),
    ];
  }
}

// The × of one view's tabs, panes or rows.
export class CloseAsk {
  constructor() {
    this.quiet = null; // The one being looked into, before it's known whether it needs a question.
    this.reading = new Set(); // The tabs a middle click is on its way to close. Several can be, one press after another.
  }
  // A middle click on a tab. `bounds` is where the question goes, and `leaving` as for `press`.
  middle(id, bounds, cx, leaving = null) {
    if (this.isLooking(id)) return;
    const it = closing("tab", id),
      asks = (cx) => {
        leaving?.(cx);
        askUnder("tab", id, bounds, check);
      },
      check = new CloseCheck("tab", id);
    // `closeTab` says that HQ stays, and closes what has only shells and pages.
    if (it?.hq || !holdsSession(it)) return closeTab(id);
    if (stillSends(it)) return;
    if (it.asks) return asks(cx);
    this.reading.add(id);
    cx.spawn(async (cx) => {
      const isSafe = await check.isSafe();
      this.reading.delete(id);
      if (isSafe) closeTab(id, true);
      else if (closing("tab", id)) asks(cx); // The press's own has ended by now.
      cx.notify();
    });
  }
  // `bounds` is the ×, in window px. `leaving` is for what would lie over the question or stay lit under it.
  press(pressed, on, bounds, cx, leaving = null) {
    if (this.isLooking(on)) return;
    this.quiet = null;
    const [what, id] = closesAs(pressed, on),
      [asks, go] = WAYS[what],
      check = new CloseCheck(what, id);
    // The last tab with nothing but shells is looked into by `closeTab` itself.
    if (!check.sessions().length || (what === "pane" && goesBack(id)) || asks(id) === "maybe") return go(id);
    if (stillSends(closing(what, id))) return;
    if (asks(id) || !check.mayBeEmpty()) {
      leaving?.(cx);
      return askUnder(what, id, bounds);
    }
    const mine = (this.quiet = { id: on });
    cx.spawn(async (cx) => {
      const was = check.state();
      await check.look(cx);
      // The look at its work takes longer than the one at its box, and words can come meanwhile.
      if (check.isEmpty()) await check.read();
      if (this.quiet !== mine) return;
      this.quiet = null;
      const isSame = new CloseCheck(what, id).state() === was;
      if (isSame && check.isEmpty()) go(id, true);
      else if (check.sessions().length) {
        leaving?.(cx);
        askUnder(what, id, bounds, isSame ? check : undefined);
      }
      cx.notify();
    });
  }
  isLooking(id) {
    return this.quiet?.id === id || this.reading.has(id);
  }
}

// What a key, a menu or a list does before it closes something (`handOver` in close-tab.js), as "tab t1". tc-tabs does it, which stays.
// A second press while it reads is the same one.
const firsts = new Map();
export async function lookFirst(asked, timer) {
  const [, what, id] = /^(\w+) (.+)$/.exec(asked);
  if (!holdsSession(closing(what, id))) return look(asked, timer);
  if (Date.now() - (firsts.get(asked) ?? 0) < ANSWER_MS) return;
  firsts.set(asked, Date.now());
  const check = new CloseCheck(what, id),
    isSafe = await check.isSafe();
  firsts.delete(asked);
  if (isSafe) return WAYS[what][1](id, true);
  const [its, on] = what === "worktree" ? [what, id] : closesAs(what, id);
  if (closing(its, on)) openDialog({ close: its, id: on, found: { boxes: [...check.boxes] } });
}

// The light in the first pane's corner is above any popup, so it goes while a question is over it (tc-tabs/corner.js).
export const ASKING = "tc.close.asking";
// The tab it asks about stays lit, so it's plain which one that is.
const up = (globalThis[Symbol.for("tc.close.asking")] ??= { on: null, by: null, overlay: null });
export const isAsking = () => Boolean(up.on);
export const asksAbout = (id) => up.on === id;
// `by` is the question itself, since one that goes has no say in another's.
export function asking(on, by = null) {
  if (on === null && up.by !== by) return;
  const isNew = up.on !== on;
  Object.assign(up, { on, by });
  if (!isNew) return;
  wake(ASKING);
}

// "Close" says it all beside its name, but not where the space goes too.
export const actionOf = (it) => (it?.whole ? it.action : "Close");
// Its Close is right under the ×, wherever the window has room for that.
function askUnder(what, id, bounds, check = new CloseCheck(what, id)) {
  const { width, pad, line } = UNDER,
    zoom = settings()?.zoom ?? 1,
    room = windowRoom(),
    it = closing(what, id),
    middle = width - pad - 1 - Math.max(SOLID_MIN, textPx(actionOf(it), TEXT) + 26) / 2,
    titled = overflows(it?.title ?? "", width - 2 * (pad + 1), typeSize.summary) ? 2 : 1, // A long name takes a second line.
    height = 2 * (pad + 1) + 21 * titled + 4 + line * Math.max(2, check.lines().length + (it?.also ? 2 : 0)) + pad + 28;
  const x =
    bounds &&
    Math.max(room.left * zoom, Math.min((room.right - width) * zoom, bounds.x + bounds.width / 2 - middle * zoom));
  if (up.overlay) closeOverlay(up.overlay); // A quick second press is the same question.
  asking(id); // Until the question is up and says so itself, or its tab would lose the × for a moment.
  up.overlay = openMenu(
    bounds && { ...bounds, x, width: 0 },
    { width, height },
    { close: what, id, under: true, found: { said: [...check.said], boxes: [...check.boxes] } },
    "tc-ask",
    { gap: 4 },
  );
  if (!up.overlay) asking(null);
}
