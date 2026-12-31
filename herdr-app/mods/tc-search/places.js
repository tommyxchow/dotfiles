// What the search finds besides commands: the five pages, the agents running now, the docs, and what else is open.
// Each is { id, kind, title, more, go } and any of `note` (quiet words after its name), `icon` (an svg's path) or `lead`
// (a drawn one), `state` (an agent's) and `at` (when a doc was saved).

import { div } from "gpui-kit";
import { agents, home, panes, run, shared, spaces } from "herdr";
import { terminals } from "./shared/one-read.js";
import { toldKept } from "./shared/tell.js";
import { appIcon } from "./shared/app-icon.js";
import { goToSession } from "./shared/doc-session.js";
import { slash } from "./shared/doc-paths.js";
import { openDoc, openPage } from "./shared/open-page.js";
import { DOC_LIST, taskOf } from "./shared/docs-page.js";
import { ICON } from "./shared/look.js";
import { MOD as PAGES_MOD, PAGES } from "./shared/pages.js";
import { basename } from "./shared/sessions.js";
import { DEFAULT_COLOR, markFill } from "./shared/space-colors.js";
import { askedOf, liveTerminals, paneName, paneState, picture, tabFace } from "./shared/tab.js";
import { fallbackName, nameOf, plainly, spoken } from "./shared/titles.js";
import { SHELLS_ONLY, isLimited, waitingOn } from "./shared/waiting.js";
import { GROUPS, groupOf, urgency } from "./shared/work-states.js";
import { inLine, namesOf, withAnimal } from "./shared/who.js";

const PAGE_WORDS = {
  home: "overview dashboard today usage commits needs you",
  agents: "pipeline steps cards sessions",
  docs: "plans reports briefing read",
  activity: "log timeline shipped decided went wrong",
  analytics: "numbers charts usage spend week month normal faster slow waits stats",
};
export const pageItems = () =>
  PAGES.map(({ id, name, icon }) => ({
    id: `page:${id}`,
    kind: "page",
    title: name,
    more: `page ${PAGE_WORDS[id] ?? ""}`,
    icon,
    go: () => openPage(id),
  }));

const saidBy = (k) => {
  const msg = typeof k.report === "string" ? k.report : k.report?.msg;
  return msg && !SHELLS_ONLY.test(msg) ? spoken(msg.replace(/\s+/g, " ")) : "";
};
const spaceNames = () => new Map(spaces().map((space) => [space.id, space.name]));

// Start in sidebar group order. Once you type, keep urgency as the tie-break for equally good matches.
export function agentItems(t, typed) {
  const priority = typed ? urgency : (state) => -GROUPS.indexOf(groupOf(state)),
    live = liveTerminals(),
    told = new Map(agents().map((agent) => [agent.address, agent])),
    named = spaceNames();
  // The name you gave the tab an agent is in, which is what the row of tabs calls it by.
  const tabs = new Map(
    spaces()
      .flatMap((space) => space.tabs)
      .filter((tab) => tab.named)
      .map((tab) => [tab.id, tab.name]),
  );
  const tabOf = new Map(panes().map((pane) => [pane.terminal, tabs.get(pane.tab)]));
  return terminals()
    .filter((k) => k.state === "live" && k.program?.agent)
    .map((each) => {
      const k = live.get(each.address),
        shown = paneState({ terminal: k.address, status: k.status }, k);
      // One with no pane stays "done" for good, since nothing marks it as seen, so it's at rest here as in the sidebar.
      const state = shown === "done" && !told.has(k.address) ? null : shown,
        busy = state === "blocked" || state === "working" || state === "waiting";
      const place = named.get(told.get(k.address)?.space) ?? "",
        says = busy ? (state === "blocked" && askedOf(k)) || (isLimited(k) && waitingOn(k)) || saidBy(k) : "",
        name = nameOf(k),
        own = name || fallbackName(k.program),
        folder = name ? "" : basename(k.cwd ?? ""),
        { lead: title, quiet, isTurned } = namesOf(own, k.address),
        // Its animal is the icon, as on every other row, so its name is said only beside one that has no name of its own.
        beside = isTurned || !name ? quiet : null;
      return {
        id: `agent:${k.address}`,
        kind: "agent",
        title,
        note: inLine(beside, says || (place === own ? "" : place)),
        more: `${own} ${quiet ?? ""} agent session ${k.program?.name ?? ""} ${folder} ${place} ${tabOf.get(k.address) ?? ""} ${k.address}`,
        lead: appIcon(withAnimal(k.program, k.address), ICON, t),
        state,
        since: k.created_ms ?? 0,
        go: () => goToSession(k.address),
      };
    })
    .sort((a, b) => priority(b.state) - priority(a.state) || b.since - a.since);
}

// Newest first, as Docs shares them. A doc's folder is its task, said after its name unless the name has it.
export function docItems() {
  const own = slash(home());
  return (toldKept(DOC_LIST) ?? []).map(({ path, title, at }) => {
    const task = taskOf(path, own) ?? "";
    return {
      id: `doc:${path}`,
      kind: "doc",
      path,
      title,
      note: [task, plainly(task)].some((name) => title.toLowerCase().includes(name.toLowerCase())) ? "" : plainly(task), // As Docs has it.
      more: `${task} ${path.slice(path.lastIndexOf("/") + 1)}`,
      icon: "mods/tc-docs/file-text.svg",
      at,
      go: (line = null) => openDoc(path, null, line),
    };
  });
}

// The spaces, then what's open in them that isn't an agent or one of our pages, since those are found by name already.
export function placeItems(t) {
  const colors = shared("space.colors") ?? {},
    all = panes(),
    live = liveTerminals(),
    items = [];
  for (const space of spaces()) {
    items.push({
      id: `space:${space.id}`,
      kind: "place",
      title: space.name,
      note: space.machine ?? "",
      more: "space workspace",
      go: () => run("space.select", { id: space.id }),
      lead: div()
        .size(10)
        .flex_none()
        .rounded(3)
        .bg(markFill(t, colors[space.id] ?? DEFAULT_COLOR)),
    });
  }
  for (const space of spaces())
    for (const tab of space.tabs) {
      const held = all.filter((pane) => pane.tab === tab.id),
        rest = held.filter((pane) => pane.mod !== PAGES_MOD && !pane.program?.agent);
      if (!rest.length) continue;
      const face = tabFace(tab, held, live),
        lead = held.find((pane) => pane.program?.agent) ?? held[0],
        ours = lead?.mod !== PAGES_MOD && !lead?.program?.agent;
      if (ours)
        items.push({
          id: `tab:${tab.id}`,
          kind: "place",
          title: face.name,
          note: space.name,
          more: `tab terminal ${face.others.join(" ")} ${space.name}`,
          lead: picture(face, t.muted),
          go: () => run("tab.select", { id: tab.id }),
        });
      for (const pane of rest) {
        if (ours && pane === lead) continue;
        const title = paneName(pane, live.get(pane.terminal));
        items.push({
          id: `pane:${pane.pane}`,
          kind: "place",
          title,
          note: [face.name, space.name]
            .filter((name, i, both) => name !== title && both.indexOf(name) === i)
            .join(", "),
          more: `pane terminal ${pane.program?.name ?? ""} ${face.name} ${space.name}`,
          lead: appIcon(withAnimal(pane.program, pane.terminal), ICON, t),
          go: () => run("pane.focus", { pane: pane.pane }),
        });
      }
    }
  return items;
}
