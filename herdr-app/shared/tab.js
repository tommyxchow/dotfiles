// What a tab says, in the row of tabs and in the search: its name, its picture and its mark, out of what is open in it. It names an agent and marks how it's
// doing the way the sidebar's agents list does, so a session is called and drawn the same in both places.

import { div, image, svg } from "gpui-kit";
import { agents, home, shared, terminals } from "herdr";
import { ICON } from "./look.js";
import { NEEDS_DOCS, asksNow } from "./docs-page.js";
import { figures } from "./figures.js";
import { count } from "./format.js";
import { MOD, PAGES, pageIn, pageOf } from "./pages.js";
import { PANELS } from "./panel-tab.js";
import { ownTitle } from "./titles.js";
import { waitingOnly } from "./waiting.js";
import { MARKS, rowMark, stateName, urgency } from "./work-states.js";

// Our page, which has no program to take a name or a picture from, by what it shows. It names its own tab too.
const pageOn = (pane) => (pane?.mod === MOD ? pageOf(pageIn(pane.tab)) : null);

// A terminal's folder as a name: "~" at home, else its last part.
export function folderName(cwd) {
  const path = (cwd ?? "").replace(/[\\/]+/g, "/").replace(/(.)\/$/, "$1"), own = home().replace(/[\\/]+/g, "/");
  return path.toLowerCase() === own.toLowerCase() ? "~" : path.split("/").pop() || path || null;
}

// One pane's name. `k` is its terminal, from terminals(). A name someone gave comes first. A shell with nothing
// running is called by where it is, since they're all the same shell.
export function paneName(pane, k) {
  if (!pane) return "Terminal";
  if (pane.mod) { const page = pageOn(pane); return page && (!pane.name || PAGES.some(({ name }) => name === pane.name)) ? page.name : pane.name ?? pane.title ?? pane.mod; }
  const { program } = pane;
  if (program?.agent) return k?.name || k?.labels?.["tc.agent"] || pane.name || ownTitle(pane.title, program, pane.terminal) || program.name;
  return pane.name || (program?.shell && folderName(pane.cwd)) || program?.name || "Terminal";
}

// The name over a terminal, which says what runs in it, where a tab's says which session or folder it is.
export function stripName({ name, program, title, terminal }) {
  // A program that sets no title leaves the terminal's address ("t16"): that isn't a name.
  const own = title && title !== terminal && !/^t\d+$/.test(title) ? title : null;
  return name || ((program?.agent || program?.shell) && program.name) || own || program?.name || "terminal";
}

// Each terminal by its address, with `told`, its agent's status as the sidebar has it. The one a terminal reports itself
// stays "done" after you've looked, and only this one goes back to rest.
export function liveTerminals() {
  const told = new Map(agents().map((agent) => [agent.address, agent.status]));
  return new Map(terminals().map((k) => [k.address, { ...k, told: told.get(k.address) }]));
}

// How the agent in a pane is doing, by its row's mark, or null for one at rest and for anything that's no agent.
export function paneState(pane, k) {
  const told = k?.told ?? pane.status, status = told === "working" && waitingOnly(k) ? "waiting" : told;
  // At rest by its own word, its work can still say more, and only the sidebar knows that (shared/work-states.js).
  if (status === "done" || status === "idle") return shared(MARKS)?.[pane.terminal] ?? (status === "done" ? "done" : null);
  return status === "error" ? "blocked" : status ?? null;
}

// A pane's mark on its tab. A check there is news, that it finished and you haven't looked, so work that shipped keeps its
// own only in the lists, or checks would pile up along the row.
function markOf(pane, k) {
  const state = paneState(pane, k);
  return state !== "shipped" ? state : (k?.told ?? pane.status) === "done" ? "done" : null;
}

export const worst = (states) => states.reduce((top, next) => (urgency(next) > urgency(top) ? next : top), null);
// What an agent says it's doing or asking, while it is.
const report = (state, k) => { const says = state === "blocked" || state === "working" ? k?.report?.msg ?? k?.report : null; return typeof says === "string" && says ? `: ${says.length > 140 ? `${says.slice(0, 139)}…` : says}` : ""; };

// Everything a tab draws. The pane it's named after is its first agent's, else its first. `panes` and `live`
// (liveTerminals) are looked up once a draw for all the tabs. `says` is its tooltip, and `about` what a card on it is about:
// the pane its mark is for, else the one it's named after, as { agent }, or null for one with no more to say. `asks` is how many
// docs need you, on the tab that holds Docs, as the Inbox counts them. A session's with Docs beside it is about the session.
export function tabFace(tab, panes, live) {
  const own = panes.filter((pane) => pane.tab === tab.id), lead = own.find((pane) => pane.program?.agent) ?? own[0], program = lead?.program;
  const nameOf = (pane) => paneName(pane, live.get(pane?.terminal));
  // One named after its program was named by Herdr, not by anyone.
  const name = tab.named && tab.name !== program?.name ? tab.name : nameOf(lead);
  const states = own.map((pane) => markOf(pane, live.get(pane.terminal))), state = worst(states), others = own.filter((pane) => pane !== lead).map(nameOf);
  const marked = state ? own[states.indexOf(state)] : lead, k = live.get(marked?.terminal);
  const asks = pageOn(lead)?.id === "docs" ? (shared(NEEDS_DOCS) ?? []).filter((doc) => asksNow(doc.at)).length : 0;
  const doing = stateName(state) && `${stateName(state)}${report(state, k)}`;
  return {
    name, state, asks, others, icon: program?.icon ?? (pageOn(lead) ?? PANELS.find(({ mod }) => mod === lead?.mod))?.icon ?? null, tint: program ? Boolean(program.tint) : true,
    about: marked?.program?.agent && k ? { agent: { address: k.address, name: nameOf(marked), app: marked.program, says: report(state, k).slice(2) || null } } : null,
    says: [[name, ...others].join(", "), doing, asks > 0 && count(asks, "doc needs you", "docs need you")].filter(Boolean).join(" · "),
  };
}

// What stands at its end: how many docs need you, on the Docs tab, or how its agent is doing.
export const tabMark = (t, { asks, state }, still = false) => (asks ? div().text_color(t.needs_words).child(figures(asks, 12)) : rowMark(t, state, still));

// Its picture: its program's own icon, or one of ours in the color of the words beside it.
export const picture = ({ icon, tint }, ink) => (icon ? (tint ? svg(icon).text_color(ink) : image(icon)).size(ICON).flex_none() : null);

// Where its name is cut when it's too long. A session's is one word with dashes, and those on one task start alike, so it
// keeps both ends. Any other, like a doc's title, is a phrase, which reads on from its start and loses its end.
export const cutName = (el, name) => el.truncate().when(!/\s/.test(name), (e) => e.text_ellipsis_middle());
