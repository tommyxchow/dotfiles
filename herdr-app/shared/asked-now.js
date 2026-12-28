// How each thing you asked for stands now, for Home and for the search over the whole window, so both say the same of one.

import { svg } from "gpui-kit";
import { NEEDS_DOCS } from "./docs-page.js";
import { NEEDS, STALE_MS, WORK, homeData } from "./home-data.js";
import { isHq } from "./hq.js";
import { isLane } from "./lanes.js";
import { shared, terminals } from "./one-read.js";
import { askIn, isHere, projectOf } from "./projects.js";
import { nameOf } from "./titles.js";
import { stateMark } from "./work-states.js";

// Where an ask can stand, the ones still open first and in the order they matter: its mark, as every session's
// (work-states.js) and what the row says. What's over what came of it is `cameLine` in two-parts.js.
export const STANDS = new Map(
  Object.entries({
    "needs-you": { mark: "blocked", says: "Needs you" },
    working: { mark: "working", says: "Being worked on" },
    next: { mark: "next", says: "Not started" },
    live: { mark: "shipped", says: "Live" },
    done: { mark: "done", says: "Done" },
    answered: { mark: "done", says: "Answered" },
    "not-doing": { says: "Not doing" },
  }),
);
// None of the six states says that one won't be done.
const notDoing = () => svg("mods/tc-side/circle-slash.svg").size(12).flex_none();
// The mark of how one stands, where nothing turns.
export const standsMark = (t, stands) =>
  STANDS.get(stands)?.mark ? stateMark(t, STANDS.get(stands).mark, true) : notDoing().text_color(t.dim);

const live = () => terminals().filter((k) => k.state === "live" && k.program?.agent);
// The sessions running now, by the name the agents list gives each: { address, program }. The newest of a name, since a
// session started again keeps it. Asked once for a draw, since every row looks in it.
export const running = () =>
  new Map(
    live()
      .sort((a, b) => (a.created_ms ?? 0) - (b.created_ms ?? 0))
      .map((k) => [nameOf(k), k]),
  );

// Keep all addresses until the request tells us which project to look in. A name in atWork alone is
// useful between turns (undefined), but can't stand in for a session known to be elsewhere (null).
export function requestOwners(agents = [], cloud = [], alone = []) {
  const sessions = live(),
    byAddress = new Map(sessions.map((k) => [k.address, k])),
    rows = new Map(agents.map((agent) => [agent.address, agent])),
    choices = [];
  function add(name, address, born) {
    if (!name) return;
    const its = byAddress.get(address);
    choices.push({
      name: name.toLowerCase(),
      address,
      born,
      its,
      agent: rows.get(address),
      project: projectOf({ address })?.toLowerCase(),
    });
  }
  for (const k of sessions) add(isHq(k) ? "hq" : nameOf(k), k.address, k.created_ms ?? 0);
  for (const agent of agents) if (!byAddress.has(agent.address)) add(agent.name, agent.address, agent.born ?? 0);
  for (const row of cloud)
    if (row.name)
      choices.push({
        name: row.name.toLowerCase(),
        row,
        born: row.started ?? 0,
        project: row.repo?.repo?.toLowerCase(),
      });
  for (const { name, project } of alone)
    choices.push({ name: name.toLowerCase(), project: project?.toLowerCase(), born: 0 });
  const byName = Map.groupBy(choices, (one) => one.name),
    // Inbox sends checks to this computer's labeled HQ, even with a remote HQ or a namesake.
    hq = sessions.find((k) => isHq(k) && !k.address.includes("/")) ?? (byName.has("hq") ? null : undefined);
  for (const list of byName.values()) list.sort((a, b) => b.born - a.born);
  return {
    hq,
    choices,
    of(ask) {
      const name = ask.by?.toLowerCase();
      if (name === "hq") return hq && { its: hq, address: hq.address };
      const all = byName.get(name);
      if (!all) return undefined;
      // The project's name index remembers just one project per name. It can't disambiguate two.
      const lane = isLane(ask.project),
        here = lane ? all.filter((one) => isHere(one.project, ask.project)) : all;
      if ((!ask.project || lane) && here.some((one) => one.project !== here[0].project)) return null;
      const project = !lane && askIn(ask)?.toLowerCase(),
        exact = project ? here.filter((one) => one.project === project) : here,
        // A folder the sidebar hasn't identified yet can still belong to this project.
        matches = exact.length ? exact : here.filter((one) => !one.project),
        // Prefer a matching terminal even when its row hasn't arrived yet.
        local = matches.filter((one) => one.its),
        [first, second] = local.length ? local : matches;
      if (!first || first.born === second?.born) return null;
      return first;
    },
  };
}

// `asks` as the log has them, with what you've answered and what a session is on. `heard` (activity.js) is whoever asks' own.
export function nowOf(heard, asks, answers) {
  const work = homeData(WORK),
    owners = work && Date.now() - work.at < STALE_MS ? requestOwners(work.agents, work.cloud) : requestOwners(),
    runs = new Map();
  for (const ask of asks) {
    if (ask.stands !== "next" || !ask.by) continue;
    const k = owners.of(ask)?.its;
    if (k && !isHq(k)) runs.set(ask.number, k.created_ms ?? 0);
  }
  return heard.in(asks, answers, shared(NEEDS_DOCS), {
    runs,
    items: homeData(NEEDS)?.items, // As the Inbox has it now.
  });
}
