// Which project a thing is from, for every page and the Inbox. A project is a repo, by the folder of its main checkout,
// as the activity log names one. The sidebar works it out (tc-side/projects.js) and shares it, and the rest reads it here.
// With one project on the go nothing says its name. From two on a row does where that tells you something, always as "in billing":
// a list leaves out the one most of its rows share (`usualIn`), Docs always says it, and so does every hover card. One switch over the
// pages (page-bar.js) shows all of them or one.

import { EVERYDAY, linkedIn } from "./lanes.js";
import { oneRead, read, readSteady, write } from "./one-read.js";
import { toldKept } from "./tell.js";

// { active, of, names, spaces }: the projects on the go, each session's by its address and by its name, and the space to go to for each.
export const PROJECTS = "tc.projects";
// The one shown, or null for all. Herdr keeps it past a restart, and every page says what it leaves out.
export const ONLY = "tc.projects.only";

const NONE = { active: [], of: {}, names: {}, spaces: {} };
const known = () => toldKept(PROJECTS, readSteady) ?? NONE;
export const active = () => known().active;
export const isMany = () => active().length > 1;
// One that's no longer on the go isn't held to, or its switch would be gone with the rest still hidden.
export const only = () => {
  const name = read(ONLY) ?? null;
  return isMany() && active().includes(name) ? name : null;
};
export const showOnly = (name) => write(ONLY, name);

// A session's: by its address while it runs, else by its name, which the log knows of a closed one.
export const projectOf = ({ address = null, name = null }) =>
  known().of[address] ?? known().names[name?.toLowerCase()] ?? null;
// What was asked for is where it says it is, else where the session that has it is, or where its links go.
export const askIn = (ask) =>
  ask.project ? projectIn({ repo: ask.project }) : (projectOf({ name: ask.by }) ?? projectIn({ repo: linkedIn(ask) }));
// An entry of the log's, whose repo is only there on what was pushed or shipped. The rest have the session's name.
// One that was put in Everyday by hand has none, whoever it's by.
export const projectIn = ({ repo = null, by = null }) =>
  repo === EVERYDAY
    ? null
    : repo
      ? (active().find((name) => name.toLowerCase() === repo.toLowerCase()) ?? repo)
      : projectOf({ name: by });
// What a session's project goes by, for what's kept until it changes, and what only the names above do.
export const projectsKey = () => JSON.stringify([known().active, known().of, known().names]);
export const namesKey = () => JSON.stringify([known().names, known().active]);
export const spaceOf = (project) => known().spaces[project] ?? null;

// A long name is cut in its middle, or it would push out the session's own, and two repos can start alike.
const LONG = 16,
  cut = (name) => (name.length > LONG ? `${name.slice(0, 8)}…${name.slice(-7)}` : name);
// What a row says of its project, or "" where that goes without saying. `whole` is for a list the switch leaves whole, like the sidebar's agents.
// `usual` is the one its list leaves out.
export const inProject = (project, whole = false, usual = null) =>
  project && project !== usual && isMany() && (whole || !only()) ? `in ${cut(project)}` : "";
// What such a row leaves out, for resting on it: its project, or that none is known, or it would pass for one of the usual one's.
export const leftOut = (project, whole = false, usual = null) => {
  if (!usual || !isMany() || (only() && !whole)) return "";
  if (!project) return "no project";
  return project === usual ? `in ${project}` : "";
};
// `inProject` for an entry of the log, whose title can have it already, as a failed push's does.
export const inRepo = (entry, whole = false, usual = null) => {
  const project = projectIn(entry);
  return entry.title?.endsWith(`in ${project}`) ? "" : inProject(project, whole, usual);
};
// A session's name with it: "invoice-export in billing".
export const withProject = (name, project, whole = false, usual = null) =>
  [name, inProject(project, whole, usual)].filter(Boolean).join(" ");

// The project most rows of a list share, which goes without saying there, or null where each row says its own: with a few rows, or
// with no clear majority. It takes two thirds of them to become the one and half to stay it, so a session that starts or ends
// doesn't turn every row's words on and off. `keeper` is what the list belongs to, like its page, and `projects` has one for each row.
const ENOUGH = 4,
  TAKES = 2 / 3,
  KEEPS = 1 / 2;
const usuals = new WeakMap();
export function usualIn(keeper, list, projects) {
  if (!usuals.has(keeper)) usuals.set(keeper, new Map());
  const lists = usuals.get(keeper),
    was = lists.get(list),
    many = new Map();
  let known = 0;
  for (const project of projects)
    if (project) {
      many.set(project, (many.get(project) ?? 0) + 1);
      known += 1;
    }
  const holds = (project, part, least) => isMany() && known >= least && many.get(project) >= known * part,
    usual = holds(was, KEEPS, ENOUGH - 1) ? was : ([...many.keys()].find((one) => holds(one, TAKES, ENOUGH)) ?? null);
  lists.set(list, usual);
  return usual;
}

// After words about the one shown, or "" with all: "No agents running in billing".
export const inOnly = () => (only() ? ` in ${cut(only())}` : "");
// In place of a count where nothing here needs you and something elsewhere does.
export const noneHere = () => `Nothing${inOnly()} needs you`;

// Whether it's known to be another project's than the one shown. For what needs you, and for the Inbox, that's all that's kept
// out of sight, so one that no project is known for shows, and says so with `placeOf`.
export const isElsewhere = (project, shown = only()) => Boolean(project && shown && project !== shown);
// In one reading, since a click has a long list go through it too, and outside a draw each look copies what was shared.
export const here = (list, projectOf) =>
  oneRead(() => {
    const shown = only(); // Once for them all, here and below: looking it up for each of several hundred docs is most of a draw.
    return shown ? list.filter((one) => !isElsewhere(projectOf(one), shown)) : list;
  });
// The same for everything else, where only the project's own shows. What none is known for is `unplaced`, and goes behind one
// quiet line at the end of the list, so nothing is lost and nothing is passed off as the project's. `loose` is once that was pressed.
export const isOurs = (project, loose = false, shown = only()) => !shown || project === shown || (loose && !project);
export const ours = (list, projectOf, loose = false) =>
  oneRead(() => {
    const shown = only();
    return shown ? list.filter((one) => isOurs(projectOf(one), loose, shown)) : list;
  });
export const unplaced = (list, projectOf) => oneRead(() => (only() ? list.filter((one) => !projectOf(one)) : []));
export const withNone = (many) => `${many} with no project`;
export const placeOf = (project) => (project ? inProject(project) : only() ? "no project" : "");
// What needs you in the others, for the line that brings it back: "3 more in billing and blog", without
// the "more" where nothing else is listed, or null with none.
export function elsewhere(list, projectOf) {
  const names = [...new Set(list.map(projectOf).filter((project) => isElsewhere(project)))],
    many = list.filter((one) => isElsewhere(projectOf(one))).length;
  return many
    ? `${many}${many < list.length ? " more" : ""} in ${names.length > 2 ? `${names.length} other projects` : names.join(" and ")}`
    : null;
}
