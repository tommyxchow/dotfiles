// The same session can appear in the terminal list, the sidebar and the cloud.
// Home and `activity ask order` must agree about which request it has.
import { isLane, laneIn, linkedIn } from "./lanes.js";
import { nameOf } from "./titles.js";

export const STALE_MS = 3 * 60_000;
export const liveWorkers = (terminals) =>
  terminals.filter((k) => (k.state ?? "live") === "live" && (k.program?.agent || k.agent));

// Keep all addresses until the request tells us which project to look in. A name in atWork alone is
// useful between turns (undefined), but can't stand in for a session known to be elsewhere (null).
export function ownersOf(sessions, projects = {}, agents = [], cloud = [], alone = []) {
  const byAddress = new Set(sessions.map((k) => k.address)),
    rows = new Map(agents.map((agent) => [agent.address, agent])),
    choices = [];
  function add(name, address, born, its) {
    if (!name) return;
    choices.push({
      name: name.toLowerCase(),
      address,
      born,
      its,
      agent: rows.get(address),
      project: projects.of?.[address]?.toLowerCase(),
    });
  }
  const isHq = (k) => k.labels?.["tc.agent"] === "hq";
  for (const k of sessions) add(isHq(k) ? "hq" : nameOf(k), k.address, k.created_ms ?? 0, k);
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
    hq = sessions.find((k) => isHq(k) && !k.address?.includes("/")) ?? (byName.has("hq") ? null : undefined);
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
        here = lane ? all.filter((one) => laneIn(one.project, projects.own) === ask.project) : all;
      if ((!ask.project || lane) && here.some((one) => one.project !== here[0].project)) return null;
      const project = !lane && projectFor(ask, projects)?.toLowerCase(),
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

// A link can go to anyone's repo; count it only for a project known here.
const heardOf = new WeakMap();
export function projectFor(ask, projects) {
  if (ask.project) return ask.project;
  const { names = {}, active = [], heard = [] } = projects,
    name = ask.by?.toLowerCase();
  if (name && Object.hasOwn(names, name) && names[name]) return names[name];
  const linked = linkedIn(ask);
  if (!linked) return null;
  if (!heardOf.has(projects)) heardOf.set(projects, new Set([...active, ...heard].map((one) => one.toLowerCase())));
  return heardOf.get(projects).has(linked.toLowerCase()) ? linked : null;
}

export function requestRuns(asks, terminals, projects, work, now = Date.now()) {
  const fresh = work && now - work.at < STALE_MS ? work : null,
    owners = ownersOf(liveWorkers(terminals), projects, fresh?.agents, fresh?.cloud),
    runs = new Map();
  for (const ask of asks) {
    if (ask.stands !== "next" || !ask.by || ask.by.toLowerCase() === "hq") continue;
    const owner = owners.of(ask);
    if (owner?.its || (owner?.row && owner.row.stands !== "done")) runs.set(ask.number, owner.born);
  }
  return runs;
}
