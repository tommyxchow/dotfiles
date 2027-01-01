// Works out the projects for shared/projects.js, from what the pipeline knows of each session's folder and the activity log.

import { ASK_OPEN, wholeDoc } from "./shared/activity.js";
import { daysAgo } from "./shared/format.js";
import { EVERYDAY, LANES, isLane, linkedIn } from "./shared/lanes.js";

const slashed = (path) => path.replaceAll("\\", "/").replace(/\/+$/, "").toLowerCase();
const isIn = (folder, root) => Boolean(folder && root) && `${slashed(folder)}/`.startsWith(`${slashed(root)}/`);
export const projectNamed = (main) =>
  main
    ?.replace(/[\\/]+$/, "")
    .split(/[\\/]/)
    .at(-1)
    .replace(/\.git$/, "") || null;

// `agents` are the live ones as { address, name, folder, isHq }, `folders` the pipeline's, `entries` the log's, newest first,
// `clouds` the cloud's sessions that were started from here, `asks` what was asked for, `spaces` and `panes` Herdr's, and `own` this computer's lists of what's in which lane (lanes.js). HQ is over all of them, so it's in none, and the folder it runs in puts no project on the go.
export function projectsIn(
  { agents, folders, entries, clouds = [], asks = [], spaces, panes, own = {} },
  now = Date.now(),
) {
  // A session can be called anything, `constructor` too.
  const of = {},
    names = Object.create(null),
    live = new Set(),
    bare = new Set(), // The lanes with something that's in none of their projects.
    roots = new Map();
  for (const { address, name, folder, isHq } of agents) {
    const at = folders[folder],
      project = projectNamed(at?.main);
    if (!project && !isHq) bare.add(EVERYDAY);
    if (!project) continue;
    roots.set(project, [...(roots.get(project) ?? []), at.main, at.checkout]);
    if (isHq) continue;
    of[address] = project;
    live.add(project);
    if (name) names[name.toLowerCase()] = project;
  }
  // The log can have its name in another letter case.
  const asLive = (repo) => [...live].find((name) => name.toLowerCase() === repo.toLowerCase()) ?? repo;
  const closed = new Set(); // Who has something of today that says no repo.
  for (const { repo, by, at } of entries) {
    if (daysAgo(at, now) > 0) break;
    if (repo) live.add(asLive(repo));
    else if (by && by.toLowerCase() !== "hq") closed.add(by.toLowerCase());
  }
  // HQ has a hand in all of them, so one thing it did in a repo doesn't make the rest that one's.
  for (const { repo, by } of entries)
    if (repo && by && by.toLowerCase() !== "hq") names[by.toLowerCase()] ??= asLive(repo);
  // One in the cloud has pushed nothing yet for a while, and is in the repo it was started in from the start.
  for (const { name, repo } of clouds) if (name && repo) names[name.toLowerCase()] ??= asLive(repo.repo);
  // One that has pushed nothing, or whose doc is all there is of it, is in the project of what you asked it for. A doc goes by its folder. A name
  // or a folder used again goes by the newest of them.
  for (const { project, by, links = [] } of asks.toReversed()) {
    if (!project || isLane(project)) continue;
    const folders = (links ?? []).map((link) => /\/docs\/([^/]+)\/[^/]+\.md$/i.exec(slashed(wholeDoc(link)))?.[1]);
    for (const name of [by?.toLowerCase() === "hq" ? null : by, ...folders].filter(Boolean))
      names[name.toLowerCase()] ??= asLive(project);
  }
  if ([...closed].some((by) => !names[by])) bare.add(EVERYDAY);
  // Every project this computer knows of. A link says nothing of one that isn't, since it can go to anyone's repo.
  const heard = [
      ...new Map(
        [
          ...[...LANES.flatMap(({ projects }) => projects), ...Object.values(own).flat()],
          ...[...entries.map(({ repo }) => repo).filter(Boolean), ...roots.keys()],
        ].map((name) => [name.toLowerCase(), name]),
      ).values(),
    ],
    known = new Set(heard.map((name) => name.toLowerCase())),
    linked = (ask) => {
      const repo = linkedIn(ask);
      return repo && known.has(repo.toLowerCase()) ? repo : null;
    };
  // What's open, or was dealt with today, is on the go too, so the switch never hides a request that nothing in it brings back.
  for (const ask of asks) {
    if (!ASK_OPEN.includes(ask.stands) && daysAgo(ask.went, now) > 0) continue;
    const place = ask.project || names[ask.by?.toLowerCase()] || linked(ask) || EVERYDAY;
    if (isLane(place)) bare.add(place);
    else live.add(asLive(place));
  }
  const hqs = new Set(agents.filter(({ isHq }) => isHq).map(({ folder }) => folder)),
    tabs = new Map(spaces.flatMap((space) => (space.tabs ?? []).map((tab) => [tab.id, space.id]))),
    to = {};
  for (const [project, folders] of roots) {
    const its = panes.filter(({ tab, cwd }) => tabs.has(tab) && folders.some((root) => isIn(cwd, root))),
      pane = its.find(({ cwd }) => !hqs.has(cwd)) ?? its[0];
    if (pane) to[project] = tabs.get(pane.tab);
  }
  // One whose sessions have all closed still has its space, by a folder of its name on the way to a pane's.
  const taken = [...roots.values()].flat(); // Another project's can have a folder of that name in it.
  for (const project of live)
    if (!to[project]) {
      const pane = panes.find(
        ({ tab, cwd }) =>
          tabs.has(tab) &&
          cwd &&
          !hqs.has(cwd) &&
          !taken.some((root) => isIn(cwd, root)) &&
          slashed(cwd).split("/").includes(project.toLowerCase()),
      );
      if (pane) to[project] = tabs.get(pane.tab);
    }
  // In the order of the spaces, so the switch lists them as the sidebar does.
  const place = (project) => {
    const at = spaces.findIndex(({ id }) => id === to[project]);
    return at < 0 ? spaces.length : at;
  };
  return {
    active: [...live].sort((a, b) => place(a) - place(b) || a.localeCompare(b)),
    of,
    names: { ...names },
    heard,
    spaces: to,
    bare: [...bare],
    own,
  };
}
