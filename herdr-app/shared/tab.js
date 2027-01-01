// What a tab says, in the row of tabs and in the search: its name, its picture and its mark, out of what is open in it. It names an agent and marks how it's
// doing the way the sidebar's agents list does, so a session is called and drawn the same in both places.

import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { home } from "herdr";
import { terminals } from "./one-read.js";
import { toldKept } from "./tell.js";
import { ICON, PIN_TILE, typeSize } from "./look.js";
import { docIn, shortTitle } from "./doc-tab.js";
import { figures, figuresPx } from "./figures.js";
import { count } from "./format.js";
import { pinLetters, pinTile } from "./pin-tile.js";
import { MOD, PAGES, gave, pageIn, pageOf } from "./pages.js";
import { PANELS } from "./panel-tab.js";
import { hasMark, programMark } from "./program-mark.js";
import { projectOf } from "./projects.js";
import { called, isHq } from "./session-name.js";
import { fallbackName, ownTitle } from "./titles.js";
import { inLine, namesOf, withAnimal } from "./who.js";
import { agentsNow, isLimited, waitingOnly } from "./waiting.js";
import { NEW, ringedMark, unreadDot } from "./news-dot.js";
import { headColor, MARKS, YOURS, rowMark, stateColor, stateMark, stateName, urgency, yoursOf } from "./work-states.js";

// One of our pages, which has no program to take a name or a picture from, by what it shows. It names its own tab too.
const pageOn = (pane) => (pane?.mod === MOD ? pageOf(pageIn(pane.pane)) : null);

// A terminal's folder as a name: "~" at home, else its last part.
export function folderName(cwd) {
  const path = (cwd ?? "").replace(/[\\/]+/g, "/").replace(/(.)\/$/, "$1"),
    own = home().replace(/[\\/]+/g, "/");
  return path.toLowerCase() === own.toLowerCase() ? "~" : path.split("/").pop() || path || null;
}

// The whole of it, with ~ for home. Windows says a path with either slash and any case.
export function folderPath(cwd) {
  if (!cwd) return "";
  const [path, own] = [cwd, home()].map((one) => one.replace(/\\/g, "/")),
    inHome = `${path}/`.toLowerCase().startsWith(`${own}/`.toLowerCase());
  return inHome ? `~${path.slice(own.length)}` : cwd;
}
// Where a pane works, in the fewest words: its project, or else its folder, and its branch. A folder that `called` says already is left out,
// and so is a worktree's, which only says its branch over again.
export function whereIn({ terminal, cwd, branch }, called) {
  const folder = projectOf({ address: terminal }) ?? folderName(cwd);
  return [folder?.toLowerCase() === called?.toLowerCase() ? null : folder, branch || null].filter(Boolean);
}

// One pane's name. `k` is its terminal, from terminals(). A name someone gave comes first. A shell with nothing
// running is called by where it is, since they're all the same shell.
export function paneName(pane, k) {
  if (!pane) return "Terminal";
  if (pane.mod) {
    const page = pageOn(pane);
    return page && (!pane.name || PAGES.some(({ name }) => name === pane.name))
      ? page.name
      : (pane.name ?? pane.title ?? pane.mod);
  }
  const { program } = pane;
  if (program?.agent)
    return (
      called(
        k?.name || k?.labels?.["tc.agent"] || pane.name || ownTitle(pane.title, program, pane.terminal),
        pane.terminal,
      ) || fallbackName(program)
    );
  return pane.name || (program?.shell && folderName(pane.cwd)) || program?.name || "Terminal";
}

// Over a terminal, name the session for an agent and the program for a shell.
export function stripName({ name, program, title, terminal }, k) {
  // A program that sets no title leaves the terminal's address ("t16"): that isn't a name.
  const own = title && title !== terminal && !/^t\d+$/.test(title) ? title : null;
  if (program?.agent) return name || paneName({ program, title: own, terminal }, k);
  return name || (program?.shell && program.name) || own || program?.name || "terminal";
}

// Each terminal by its address, with `told`, its agent's status as the sidebar has it. The one a terminal reports itself
// stays "done" after you've looked, and only this one goes back to rest.
export function liveTerminals(all = terminals()) {
  const told = new Map(agentsNow(all).map((agent) => [agent.address, agent.status]));
  // Over the terminal and not a copy, since a copy reads all of it, and then whoever draws it is woken by all of it (lists.js).
  return new Map(all.map((k) => [k.address, Object.assign(Object.create(k), { told: told.get(k.address) })]));
}

// How the agent in a pane is doing, by its row's mark, or null for one at rest and for anything that's no agent.
export function paneState(pane, k) {
  const told = k?.told ?? pane.status,
    status = (told === "working" && waitingOnly(k)) || isLimited(k) ? "waiting" : told;
  if (yoursOf(toldKept(YOURS), pane.terminal, status)) return "blocked";
  // At rest by its own word, its work can still say more, and only the sidebar knows that (shared/work-states.js).
  // One that only waits on a command can have shipped, or its CI failed.
  if (["done", "idle", "waiting"].includes(status))
    return toldKept(MARKS)?.[pane.terminal] ?? (status === "idle" ? null : status);
  return status === "error" ? "blocked" : (status ?? null);
}

// A pane's mark on its tab. A check there is news, that it finished and you haven't looked, so work that shipped keeps its
// own only in the lists, or checks would pile up along the row.
export function markOf(pane, k) {
  const state = paneState(pane, k);
  return state !== "shipped" ? state : (k?.told ?? pane.status) === "done" ? "done" : null;
}

export const worst = (states) => states.reduce((top, next) => (urgency(next) > urgency(top) ? next : top), null);
// What one that stopped for something open has for you (YOURS), or null for one stopped on a prompt or an error of its own.
export const askedOf = (k) =>
  !isLimited(k) && [k?.told, k?.status].some((status) => status === "blocked" || status === "error")
    ? null
    : (toldKept(YOURS)?.[k?.address]?.says ?? null);
// What an agent says it's doing or asking, while it is.
const report = (state, k) => {
  // One stopped for a question says that, not its last words.
  const asked = state === "blocked" && askedOf(k);
  const says = asked || (state === "blocked" || state === "working" ? (k?.report?.msg ?? k?.report ?? k?.says) : null);
  return typeof says === "string" && says ? `: ${says.length > 140 ? `${says.slice(0, 139)}…` : says}` : "";
};

// The pane a tab is named after, of those in it.
export const leadOf = (own) => own.find((pane) => pane.program?.agent) ?? own.find((pane) => pane.program) ?? own[0];

// Everything a tab draws. `quiet` is its session's other name (who.js), for where the first leaves it room. The pane it's named after is its first agent's, else its first
// terminal's, else its first. `panes` and `live`
// (liveTerminals) are looked up once a draw for all the tabs. What an agent says is read only by the card or tooltip that says it, since a view
// that read it is drawn at each word of any agent's (lists.js). `says` is its tooltip, and `about` what a card on it is about:
// the pane its mark is for, else the one it's named after, as { agent, others }, or null for one with no more to say. The tab that holds
// Docs goes by the doc it's about (doc-tab.js), and needs you while that one does, as a session's does. `asks` is how many
// docs need you in all, as the Inbox counts them, and `given` whether someone named it. A session's with Docs beside it is about the session.
export function tabFace(tab, panes, live) {
  const own = panes.filter((pane) => pane.tab === tab.id),
    lead = leadOf(own),
    program = lead?.program;
  const nameOf = (pane) => paneName(pane, live.get(pane?.terminal));
  const doc = pageOn(lead)?.id === "docs" ? docIn(lead.pane, tab, own.length === 1) : null,
    asks = doc?.waits ?? 0;
  // One named after its program was named by Herdr, not by anyone, and one named after its page or as Files by that.
  const opened = program && own.some((pane) => PANELS.some(({ mod, name }) => mod === pane.mod && name === tab.name)),
    given = tab.named && tab.name !== program?.name && !opened && !(own.some(pageOn) && gave(tab)),
    title = given ? null : doc?.title,
    name = given ? tab.name : title ? shortTitle(title, doc.path ?? "") : nameOf(lead);
  const states = own.map((pane) => markOf(pane, live.get(pane.terminal))),
    agents = worst(states),
    state = doc?.asks ? "blocked" : agents,
    others = own.filter((pane) => pane !== lead).map(nameOf);
  const marked = agents ? own[states.indexOf(agents)] : lead,
    k = live.get(marked?.terminal);
  const more = asks - (doc?.asks ? 1 : 0),
    other = doc?.asks ? "more " : doc?.path ? "other " : "";
  const doing = () => stateName(state) && `${stateName(state)}${report(state, doc?.asks ? { says: doc.says } : k)}`;
  const names = title || !program?.agent ? { lead: name, quiet: null } : namesOf(name, lead.terminal, given);
  return {
    name: names.lead,
    quiet: names.quiet,
    // What its session is on, whichever of the two leads, and whether that's the name it has.
    task: names.isTurned ? names.quiet : names.lead,
    isTask: Boolean(program?.agent && !title && !given),
    given: Boolean(given),
    // Whether its name is none that counts or spins: a page's, or an agent's that has no title yet.
    settled: !given && (program?.agent ? name === fallbackName(program) : Boolean(!program && pageOn(lead))),
    agent: Boolean(program?.agent),
    // Whether HQ runs in it, which stays open, so its tab has no ×.
    hq: own.some((pane) => pane.terminal && isHq(live.get(pane.terminal))),
    state,
    asks,
    others,
    icon: program?.icon ?? (pageOn(lead) ?? PANELS.find(({ mod }) => mod === lead?.mod))?.icon ?? null,
    tint: program ? Boolean(program.tint) : true,
    animal: program?.agent ? (withAnimal(program, lead.terminal).animal ?? null) : null,
    about:
      marked?.program?.agent && k
        ? {
            // The card names the marked agent, which can differ from the one the tab names.
            get others() {
              return marked === lead ? others : own.filter((pane) => pane !== marked).map(nameOf);
            },
            agent: {
              address: k.address,
              name: nameOf(marked),
              app: withAnimal(marked.program, marked.terminal),
              get says() {
                return report(state, k).slice(2) || null;
              },
            },
          }
        : null,
    says: {
      title: [title || inLine(names.lead, names.quiet), ...(given && doc?.asks ? [doc.title] : []), ...others].join(
        ", ",
      ),
      get under() {
        return [doing(), more > 0 && count(more, `${other}doc needs you`, `${other}docs need you`)]
          .filter(Boolean)
          .join(", and ");
      },
    },
  };
}

// How its agent is doing, or whether its doc needs you, for the list of tabs. With no dot, the number is other docs than the one it names.
const COUNT = typeSize.small,
  BESIDE = 5;
const both = ({ asks, state }) => state === "blocked" && asks > 1;
const many = (t, face) =>
  div()
    .text_color(both(face) ? t.foreground : t.needs_words)
    .child(figures(face.asks, COUNT));
export const tabMark = (t, face) =>
  both(face)
    ? h_flex().gap(BESIDE).items_center().child(rowMark(t, "blocked")).child(many(t, face))
    : face.asks && face.state !== "blocked"
      ? many(t, face)
      : rowMark(t, face.state);

// In the row the mark is on the picture's corner, where a page's button has its dot, so it takes no room. How many docs need you follows the
// name, as part of what the tab says.
export const tabCount = (t, face) => (countPx(face) ? many(t, face).ml(BESIDE).flex_none() : null);
export const countPx = (face) =>
  both(face) || (face.asks && face.state !== "blocked") ? BESIDE + figuresPx(face.asks, COUNT) : 0;
const SMALL = 10; // A check or a ring any smaller loses its shape.
export function markedPicture(t, face, ink, ground, still = false) {
  const pic = picture(face, ink),
    { state } = face;
  if (!state) return pic;
  if (!pic)
    return h_flex()
      .size(ICON)
      .flex_none()
      .items_center()
      .justify_center()
      .child(rowMark(t, state, still)); // One with no picture has its mark there.
  // Each ends where the dot does, clear of the first letter.
  const px = state === "blocked" ? NEW : SMALL,
    mark = state === "blocked" ? unreadDot(t, stateColor(t, state)) : stateMark(t, state, still, SMALL);
  return div()
    .relative()
    .child(pic)
    .child(ringedMark(ICON + 1 - (px - NEW) / 2, -1, px, ground, mark));
}

// A pinned one's, on its tile, whose corner the mark is on. With its name away (`small`) a dot there also says that docs need you.
export function pinnedPicture(t, face, ink, ground, { small = false, still = false } = {}) {
  const state = face.state ?? (small && face.asks ? "blocked" : null),
    px = state === "blocked" ? NEW : SMALL,
    mark =
      state === "blocked"
        ? unreadDot(t, stateColor(t, state))
        : state === "done" // Heavier and brighter than on a tab with a name: here the mark is all there is to read.
          ? svg("mods/tc-side/check-bold.svg").size(SMALL).flex_none().text_color(headColor(t, "done"))
          : stateMark(t, state, still, SMALL);
  return pinTile(t, { picture: picture(face, ink), letters: pinLetters([face.name])[0] }, { ink })
    .relative()
    .when(Boolean(state), (el) => el.child(ringedMark(PIN_TILE - 1, 1, px, ground, mark)));
}

// Its picture: its session's animal, its program's own icon, or one of ours in the color of the words beside it.
export const picture = (face, ink) => (hasMark(face) ? programMark(face, ICON, ink) : null);

// A task reads from the start. A single file or folder name keeps both ends.
export const cutName = (el, { name, isTask }) =>
  el.truncate().when(!isTask && !/\s/.test(name), (e) => e.text_ellipsis_middle());
