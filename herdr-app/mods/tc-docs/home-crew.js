// Home's agents: each one once, on the land of the five steps (home-agents.js draws it), with what it's doing or did last
// under its name, and the way to the Agents page, which has every one in a table (home-table.js). Resting on one opens
// the sidebar's own card with the rest (home-opened.js).

import { distance } from "./shared/look.js";
import { h_flex, v_flex } from "gpui-base";
import { laterThan } from "./shared/home-data.js";
import { drawnPx } from "./shared/lines.js";
import { inOnly, projectOf } from "./shared/projects.js";
import { LIVE } from "./shared/work-states.js";
import { cloudAgents, cloudDoing, homeOf, inCloud, restSays } from "./home-cloud.js";
import { hqCard } from "./home-agents.js";
import { groupSwitch, groupSwitchPx, heading, section, startButton } from "./home-parts.js";
import { LEAD } from "./home-style.js";

// Those with something under way: a session that only sits there has a row on the Agents page.
export const busy = (agent) => agent.state !== "idle" || agent.steps;
// Every agent in its place. `kept` has how they were when the pointer came onto the page: each keeps its
// place and says how it is now, one that has closed stays as it was, and a new one waits. `line` is them on Home's, with those in the cloud, whoever needs you
// first, as the cards that ask you, `asks`, have them, and `asked` are the addresses of those. `lineWas` is that line as it was.
export function crewOf(work, kept = null, asks = []) {
  const live = work?.agents ?? [],
    held = (agent) => {
      const heldProject = kept?.projects?.get(agent.address);
      return heldProject === undefined || heldProject === projectOf(agent) ? agent : { ...agent, heldProject };
    },
    was = kept ? kept.agents.map(held) : live,
    cloud = inCloud(work?.cloud),
    lineWas = [...was, ...(kept ? inCloud(kept.cloud) : cloud)],
    now = new Map([...live, ...cloudAgents(work?.cloud)].map((agent) => [agent.address, agent])),
    place = (agent) => {
      const latest = now.get(agent.address) ?? agent;
      if (kept && agent.row) return { ...latest, heldProject: homeOf(agent) };
      return held(latest);
    };
  const isYours = ({ state }) => state === "blocked",
    turnOf = (agent) => asks.findIndex(({ address }) => address === agent.address) + 1 || asks.length + 1;
  const line = [
    ...lineWas.filter(isYours).sort((a, b) => turnOf(a) - turnOf(b)),
    ...lineWas.filter((agent) => !isYours(agent)),
  ];
  return {
    was,
    all: was.map(place),
    busy: was.filter(busy).map(place),
    line: line.map(place),
    lineWas,
    asked: new Set(asks.map(({ address }) => address)),
  };
}

// What the card of each of `agents` has read for it, once it may open.
function reads(view, agents) {
  view.pictures.want(agents, view.looks.cx);
  view.looks.want(agents, ({ address }) => view.cards.live(`crew-${address}`));
}
// What it reports now, or what it finished last once it has ended, unless it did something else since.
function saysOf({ state, says, since, finished }) {
  if (LIVE.has(state)) return says ?? (state === "blocked" ? "Needs an answer" : finished?.title);
  return finished && !(says && laterThan({ since }, finished)) ? finished.title : says;
}
// What one on Home's line says under its name: what it's doing, or what it did last. A question that has a card over it is on that one, so
// here it's only said that it needs you, as on its card. Only what needs you is as bright as the names.
function doingOf(t, view, agent) {
  const loud = ["blocked", "wrong"].includes(agent.state),
    words = agent.row
      ? cloudDoing(view, agent)
      : agent.state === "blocked" && view.crew.asked.has(agent.address)
        ? "Needs you"
        : saysOf(agent);
  return words ? { words, color: loud ? t.foreground : t.muted } : null;
}
// What the heading of the agents has beside those words and the switch: its name and the room between them.
const BESIDE_REST = 111,
  SAYS_LEAST = 100; // Enough for "1 in the back…", which its tooltip has whole.
// Home's: everyone once, on the land of the steps, and the way to the page with all of them.
export function agents(t, view) {
  const { crew, at, running, inCloud, hq } = view,
    behind = running.alone.length,
    empty = !hq && !crew.line.length && !behind && !inCloud.length && view.needs && !view.needs.stale,
    isBeside = crew.line.length > 0 && BESIDE_REST + SAYS_LEAST + groupSwitchPx() <= at.main,
    rest = [behind && `${behind} in the background`, restSays(inCloud, crew.line)].filter(Boolean).join(", "),
    // Cut to "1 more i…" it says nothing, and the page has them.
    says = empty
      ? `No agents running${inOnly()}`
      : Math.min(drawnPx(rest, LEAD), SAYS_LEAST) <= at.main - BESIDE_REST - (isBeside ? groupSwitchPx() : 0)
        ? rest || null
        : null;
  reads(
    view,
    crew.line.filter(({ row }) => !row),
  );
  // With no room for both, the switch goes under the words, as the one of Your requests does.
  const head = h_flex()
    .items_center()
    .gap(distance.blocks)
    .child(
      heading(t, "agents", "Agents", says, {
        says: empty ? "Open Agents" : "See all",
        go: (cx) => view.show("agents", cx),
      })
        .flex_1()
        .min_w(0),
    )
    .when(empty, (el) => el.child(startButton(t)))
    .when(isBeside, (el) => el.child(groupSwitch(t, view)));
  return section(
    "agents",
    crew.line.length > 0 && !isBeside
      ? v_flex()
          .gap(distance.near)
          .child(head)
          .child(h_flex().justify_end().child(groupSwitch(t, view)))
      : head,
    hqCard(t, view, at.main, (agent) => doingOf(t, view, agent)),
  );
}
