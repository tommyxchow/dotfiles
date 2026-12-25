// Works out the projects for shared/projects.js, from what the pipeline knows of each session's folder and the activity log.

import { daysAgo } from "./shared/format.js";

const slashed = (path) => path.replaceAll("\\", "/").replace(/\/+$/, "").toLowerCase();
const isIn = (folder, root) => Boolean(folder && root) && `${slashed(folder)}/`.startsWith(`${slashed(root)}/`);
export const projectNamed = (main) =>
  main
    ?.replace(/[\\/]+$/, "")
    .split(/[\\/]/)
    .at(-1)
    .replace(/\.git$/, "") || null;

// `agents` are the live ones as { address, name, folder, isHq }, `folders` the pipeline's, `entries` the log's, newest first,
// `spaces` and `panes` Herdr's. HQ is over all of them, so it's in none, and the folder it runs in puts no project on the go.
export function projectsIn({ agents, folders, entries, spaces, panes }, now = Date.now()) {
  const of = {},
    names = {},
    live = new Set(),
    roots = new Map();
  for (const { address, name, folder, isHq } of agents) {
    const at = folders[folder],
      project = projectNamed(at?.main);
    if (!project) continue;
    roots.set(project, [...(roots.get(project) ?? []), at.main, at.checkout]);
    if (isHq) continue;
    of[address] = project;
    live.add(project);
    if (name) names[name.toLowerCase()] = project;
  }
  // The log can have its name in another letter case.
  const asLive = (repo) => [...live].find((name) => name.toLowerCase() === repo.toLowerCase()) ?? repo;
  for (const { repo, at } of entries) {
    if (daysAgo(at, now) > 0) break;
    if (repo) live.add(asLive(repo));
  }
  // HQ has a hand in all of them, so one thing it did in a repo doesn't make the rest that one's.
  for (const { repo, by } of entries)
    if (repo && by && by.toLowerCase() !== "hq") names[by.toLowerCase()] ??= asLive(repo);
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
  return { active: [...live].sort((a, b) => place(a) - place(b) || a.localeCompare(b)), of, names, spaces: to };
}
