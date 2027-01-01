// Closes a tab, a pane or a space. One with an agent still working or waiting on your answer asks first, since closing ends its
// session for good and its question with it, and so does one that takes its space along. The shortcuts come here too, through tc-tabs (own-keys.js). A command from a shell
// or an agent never asks. The question is ours (tc-ask), and stays true while it's open, so it's worked out here on each draw.
// Whatever holds more than shells has its boxes read first (lookFirst in close-check.js), and asks where words are typed in one or nobody
// could tell. A space that holds only idle shells and our own pages closes at once. HQ stays open until its tab's menu closes it.

import { notify, openOverlay, panes, run, spaces } from "herdr";
import { terminals } from "./one-read.js";
import { toldKept } from "./tell.js";
import { openDialog } from "./dialog.js";
import { pageSending } from "./doc-answers.js";
import { count } from "./format.js";
import { isHq } from "./session-name.js";
import { idleShells } from "./idle-shells.js";
import { LISTENS } from "./own-keys.js";
import { MOD } from "./pages.js";
import { PANELS, changesSending } from "./panel-tab.js";
import { askedOf, liveTerminals, paneName, tabFace } from "./tab.js";
import { staysOpen } from "./tab-pins.js";
import { spoken } from "./titles.js";
import { isLimited, waitingOn } from "./waiting.js";
import { YOURS, yoursOf } from "./work-states.js";
import { withAnimal } from "./who.js";

// The most of a name the title takes, about two lines: a session's own title can be a whole sentence.
const NAME = 60;
export const short = (name) => {
  const letters = [...name];
  return letters.length > NAME
    ? `${letters
        .slice(0, NAME - 1)
        .join("")
        .replace(/\s+\S*$/, "")}…`
    : name;
};

const STATE = { working: "working", blocked: "blocked", error: "blocked" };
// One at its usage limit stopped partway, so closing it ends work too. It says that and not that it needs you.
// One at rest that asked you something needs you too, as its tab says, unless the question under a × has just `warned` of it (close-check.js).
const stateOf = (k, status, warned) =>
  isLimited(k)
    ? "waiting"
    : (STATE[status] ?? (!warned && yoursOf(toldKept(YOURS), k?.address, status) ? "blocked" : undefined));
const agentIn = (pane, k, state) => {
  const says = isLimited(k) ? waitingOn(k) : ((state === "blocked" ? askedOf(k) : null) ?? k?.report?.msg ?? k?.report);
  return {
    pane: pane.pane,
    name: paneName(pane, k),
    app: withAnimal(pane.program, pane.terminal),
    state,
    says: typeof says === "string" && says ? spoken(says) : null,
  };
};

const isLive = (k) => (k.state ?? "live") === "live";

// What closing it would come to, as { title, says, also, name, action, asks, panes, agents, command }, or null once it's gone. `agents` is
// each one it would end in the middle of something, at work or waiting on you, and any of those makes it ask.
export function closing(what, id, warned = false) {
  if (what === "worktree") {
    const it = closing("space", id, warned);
    return (
      it && {
        ...it,
        title: `Remove worktree “${short(it.name)}”?`,
        action: "Remove worktree…",
        asks: it.agents.length > 0 || it.hq,
        whole: false,
        command: { overlay: removal(id) },
      }
    );
  }
  if (what === "session") return closingSession(id, warned);
  const all = panes(),
    live = liveTerminals(),
    pane = what === "pane" ? all.find((one) => one.pane === id) : null;
  const space = spaces().find((one) =>
      what === "space" ? one.id === id : one.tabs?.some((tab) => tab.id === (pane?.tab ?? id)),
    ),
    tabs = space?.tabs ?? [];
  if (!(what === "pane" ? pane : space)) return null;
  const own = pane
    ? [pane]
    : all.filter((one) => (what === "space" ? tabs.some((tab) => tab.id === one.tab) : one.tab === id));
  const ends = own.filter((one) => one.terminal).length,
    hq = own.some((one) => isHq(live.get(one.terminal))),
    agents = own.flatMap((one) => {
      const k = live.get(one.terminal),
        state = stateOf(k, k?.told ?? one.status, warned);
      return state ? [agentIn(one, k, state)] : [];
    });
  const n = agents.filter(({ state }) => state === "working").length,
    limited = agents.filter(({ state }) => state === "waiting").length,
    waits = agents.length - n - limited;
  // The last tab takes the space with it, and so does the last pane in that one.
  const tab = tabs.find((one) => one.id === (pane?.tab ?? id)),
    last = what !== "space" && tabs.length === 1 && (!pane || all.filter((one) => one.tab === pane.tab).length < 2);
  const name =
    what === "space" ? space.name : pane ? paneName(pane, live.get(pane.terminal)) : tabFace(tab, all, live).name;
  const work = n && `${n > 1 ? `${n} agents are` : "one agent is"} still working`,
    need = waits && `${waits > 1 ? `${waits}${n ? "" : " agents"} need` : `one${n ? "" : " agent"} needs`} you`,
    stopped =
      limited &&
      `${limited > 1 ? `${limited}${n || waits ? "" : " agents"} are` : `one${n || waits ? "" : " agent"} is`} at the usage limit`,
    said = [work, need, stopped].filter(Boolean);
  const loses = hq
    ? `This ends HQ${ends > 1 ? ` and ${count(ends - 1, "other terminal")}` : ""}, and anything it started may end too.`
    : ends < 2
      ? said.length
        ? `Its agent ${n ? "is still working" : waits ? "needs you" : "is at its usage limit"}, and this ends it.`
        : ends
          ? "This ends its terminal."
          : "Nothing is running in it."
      : `This ends ${count(ends, "terminal")}${said.length > 1 ? `. ${said[0][0].toUpperCase()}${said.slice(0, -1).join(", ").slice(1)}` : ""}${said.length ? `, and ${said.at(-1)}` : ""}.`;
  const also = last ? `It's the last tab in ${short(space.name)}, so the space closes too.` : null;
  return {
    title: hq && what !== "space" ? "Close HQ?" : `Close ${what} “${short(name)}”?`,
    name,
    says: also ? `${loses} ${also}` : loses,
    also,
    action: `Close ${hq && what !== "space" ? "HQ" : what}${last ? " and space" : ""}`,
    asks: agents.length > 0 || last || what === "space" || hq,
    hq, // Whether it would end the live HQ.
    pinned: what !== "space" && staysOpen(pane?.tab ?? id) && (!pane || aloneIn(pane, all)), // And whether its tab stays until it's unpinned.
    panes: own.map((one) => one.pane),
    agents,
    command:
      pane && !last
        ? { name: "pane.close", args: { pane: id } }
        : {
            name: what === "space" ? "space.close" : "tab.close",
            args: { id: what === "pane" ? pane.tab : id, confirmed: true },
          },
    whole: last || what === "space",
    space, // Whether the space goes with it, and which one that is.
  };
}

// The same for a session with no pane, like what HQ runs. What was started under it can go with it or outlast it, by how it was
// started, which nothing here tells, so it says both.
function closingSession(address, warned) {
  const k = liveTerminals().get(address);
  if (!k || !isLive(k)) return null;
  const bare = { pane: address, terminal: address, program: k.program },
    state = stateOf(k, k.told ?? k.status, warned),
    others = terminals().some((one) => one.parent === address && isLive(one)),
    name = paneName(bare, k),
    also = others ? "Anything it started may end too." : null;
  return {
    title: `Close session “${short(name)}”?`,
    name,
    says: `${state ? `It ${{ working: "is still working", waiting: "is at its usage limit" }[state] ?? "needs you"}, and this ends it.` : "This ends it."}${also ? ` ${also}` : ""}`,
    also,
    action: "Close session",
    asks: Boolean(state) || others || isHq(k),
    hq: isHq(k),
    panes: [address],
    agents: state ? [{ ...agentIn(bare, k, state), bare: true }] : [],
    command: { name: "terminal.kill", args: { terminal: address } },
    whole: false,
  };
}

// Closing one of these while it sends stops it before it notes what went, so the same could go again (closeHalf in open-page.js
// asks it for half a page).
const SENDERS = [
  { mod: MOD, name: "Docs", sending: pageSending },
  { mod: "tc-changes", name: "Changes", sending: changesSending },
];

// Whether something in it is still sending, which it then says.
export function stillSends(it) {
  const busy = SENDERS.find(
    ({ mod, sending }) => sending() && panes().some((one) => one.mod === mod && it?.panes.includes(one.pane)),
  );
  if (busy) notify({ title: `${busy.name} is still sending`, body: "Close it once that's done.", level: "info" });
  return Boolean(busy);
}

// The terminals a space would lose, when all that's plain from here says they're shells with nobody in them, else null.
const PAGES = new Set([MOD, ...PANELS.map(({ mod }) => mod)]);
function shellsIn({ space, panes: ids }) {
  const own = panes().filter((one) => ids.includes(one.pane)),
    here = new Set(own.map((one) => one.terminal).filter(Boolean));
  if (
    space.machine ||
    !own.every((one) => (one.terminal ? one.program?.shell && !one.program.agent && !one.status : PAGES.has(one.mod)))
  )
    return null;
  // One with no pane can still belong to it: a helper a shell started, or one kept in the space out of sight.
  return terminals().some(
    (k) =>
      (k.state ?? "live") === "live" &&
      !here.has(k.address) &&
      (here.has(k.parent) || k.labels?.["herdr.space"] === space.id),
  )
    ? null
    : [...here];
}
// Whether closing it ends anything but shells: a session, which can have words typed in it, or a program that still runs.
export function holdsSession(it) {
  const live = liveTerminals(),
    all = panes();
  return Boolean(
    it?.panes.some((id) => {
      const pane = all.find((one) => one.pane === id),
        address = pane ? pane.terminal : id, // One with no pane goes by its own address.
        k = live.get(address),
        program = k?.program ?? pane?.program;
      return address && (!k || isLive(k)) && !(program?.shell && !program.agent);
    }),
  );
}
// What closing this comes to, as [what, id]: a session in a pane closes as that does, and a pane alone in its tab takes the tab along.
export function closesAs(what, id) {
  const pane = what !== "tab" && panes().find((one) => one[what === "session" ? "terminal" : what] === id);
  if (!pane || goesBack(pane.pane)) return [what, id];
  return aloneIn(pane) ? ["tab", pane.tab] : ["pane", pane.pane];
}
// A session by its own address. One in a pane closes as its × there does.
export function closeSession(address, warned) {
  const pane = panes().find((one) => one.terminal === address);
  if (pane && !goesBack(pane.pane)) closePane(pane.pane, warned);
  else close("session", address, { warned });
}
// Whether a tab, a pane or a session is the live HQ's, which has no × and says what ends it in its menu.
export const holdsHq = (what, id) => {
  const live = liveTerminals();
  return what === "session"
    ? isHq(live.get(id))
    : panes().some((one) => one[what] === id && one.terminal && isHq(live.get(one.terminal)));
};
// Whether that puts a question before a ×: "now", "maybe" where a look at its shells decides (see `close`), or null. What one at rest
// asks isn't in it, since the × says that itself.
const asksOf = (it) => (!it?.asks ? null : it.whole && !it.agents.length && shellsIn(it) ? "maybe" : "now");
export const tabAsks = (id) => asksOf(closing("tab", id, true));
export function paneAsks(id) {
  const pane = panes().find((one) => one.pane === id);
  return pane && aloneIn(pane) ? tabAsks(pane.tab) : asksOf(closing("pane", id, true));
}
export function sessionAsks(address) {
  const pane = panes().find((one) => one.terminal === address);
  return pane && !goesBack(pane.pane) ? paneAsks(pane.pane) : asksOf(closingSession(address, true));
}

// A look takes up to a second or so, and a menu or a list that closed has stopped by then, so tc-tabs does it, which stays. Without
// it there's no telling, so it asks. A second press during a look is the same question.
export const LOOK = "look=";
const looking = new Map(),
  LOOK_MS = 10_000;
function handOver(what, id) {
  try {
    run(`${LISTENS}.${LOOK}${what} ${id}`);
  } catch {
    openDialog({ close: what, id });
  }
}
export async function look(asked, timer) {
  const [, what, id] = /^(\w+) (.+)$/.exec(asked),
    it = closing(what, id),
    shells = it && shellsIn(it);
  if (Date.now() - (looking.get(id) ?? 0) < LOOK_MS) return;
  looking.set(id, Date.now());
  const idle = Boolean(shells) && (await idleShells(shells, timer));
  looking.delete(id);
  close(what, id, { looked: { idle, shells: shells?.join() } });
}

const hqStays = () => notify({ title: "HQ stays open", body: "Right-click its tab to close it.", level: "info" });
const pinStays = ({ name }) =>
  notify({ title: `“${short(name)}” is pinned`, body: "Right-click its tab to unpin it first.", level: "info" });
// `looked` is what the look at its shells just found. By then it can hold something else, and that is asked about. `warned` says its boxes
// were read just now and had nothing in them, so never pass it without that (close-check.js). `menu` is a pick from a right-click menu, the only way that ends HQ.
const close = (what, id, { looked = null, warned = false, menu = false } = {}) => {
  const it = closing(what, id, warned);
  if (!it && (looked || what === "session")) return;
  if (it?.hq && !menu) return hqStays();
  if (it?.pinned) return pinStays(it);
  if (stillSends(it)) return;
  const shells = it?.whole && !it.agents.length ? shellsIn(it) : null;
  if (shells && !looked) handOver(what, id);
  else if (shells && looked.idle && looked.shells === shells.join()) run(it.command.name, it.command.args);
  else if (it?.asks) openDialog({ close: what, id });
  else if (!warned && holdsSession(it)) handOver(what, id);
  else if (what === "worktree") openOverlay(removal(id));
  else if (what === "session") run(it.command.name, it.command.args);
  else run(`${what}.close`, what === "pane" ? { pane: id } : { id });
};
export const closeTab = (id, warned, menu) => close("tab", id, { warned, menu });
export const closeSpace = (id, menu) => close("space", id, { menu });
// Herdr's own box asks before it removes a worktree, and says nothing of the agents that ends. So ours comes first where there
// are any, and leads on to that one, which still warns of changes that would be lost.
/** @returns {import("herdr").OverlaySpec} */
const removal = (id) => ({
  mod: "worktree",
  kind: "dialog",
  width: 440,
  height: 260,
  props: { space: id, action: "remove" },
});
export const removeWorktree = (id, warned) => close("worktree", id, { warned, menu: true });
// A worker of HQ's that opened beside it to be answered (side.mjs in the hq skill names such a pane). Closing the pane puts the
// worker back under HQ, since he never opened it, and what it's doing would end with it.
const OPENED_ITSELF = "side:";
export const goesBack = (id) =>
  `${id}`.startsWith(OPENED_ITSELF) && panes().some((one) => one.pane === id && one.terminal);
const aloneIn = (pane, all = panes()) => all.filter((one) => one.tab === pane.tab).length < 2;
// Alone in its tab, a pane takes the tab with it, so that's what is asked about.
export function closePane(id, warned, menu) {
  const all = panes(),
    pane = all.find((one) => one.pane === id);
  if (goesBack(id)) run("terminal.park", { terminal: pane.terminal });
  else if (pane && aloneIn(pane, all) && closing("tab", pane.tab, warned)?.asks) closeTab(pane.tab, warned, menu);
  else close("pane", id, { warned, menu });
}

// The same for what's in front of you, by Herdr's command.
export function closeHere(command) {
  const space = spaces().find((one) => one.active),
    tab = space?.tabs.find((one) => one.active),
    inTab = panes().filter((one) => one.tab === tab?.id),
    // With a session's window over the tab no pane has the keyboard.
    pane = inTab.find((one) => one.focused) ?? (inTab.length === 1 ? inTab[0] : null);
  const [close, id] = {
    "tab.close": [closeTab, tab?.id],
    "pane.close": [closePane, pane?.pane],
    "space.close": [closeSpace, space?.id],
  }[command];
  if (id) close(id);
  else if (command === "pane.close" && holdsHq("tab", tab?.id)) hqStays();
  // Herdr's own, with nothing named, would close one with no look at what's typed in it.
  else if (inTab.length)
    notify({ title: "No pane was closed", body: "Click the one to close, then try again.", level: "info" });
}
