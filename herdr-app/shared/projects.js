// Which project a thing is from, for every page and the Inbox. A project is a repo, by the folder of its main checkout,
// as the activity log names one. The sidebar works it out (tc-side/projects.js) and shares it, and the rest reads it here.
// With one project on the go nothing says its name. From two on a row does where that tells you something, always as "in billing":
// a list leaves out the one most of its rows share (`usualIn`), Docs always says it, and so does every hover card. A project is in a lane
// (lanes.js), and what has none is Everyday, which a row says the same way. One switch over the pages (page-bar.js) shows all, a lane or one project.

import { EVERYDAY, isLane, laneIn, lanesOf, linkedIn } from "./lanes.js";
import { oneRead, read, readSteady, write } from "./one-read.js";
import { toldKept } from "./tell.js";

// { active, of, names, heard, spaces, bare, own }: the projects on the go, each session's by its address and by its name, every one this
// computer knows of, the space to go to for each, the lanes with something in none of their projects, and this computer's own lists of what's in which.
export const PROJECTS = "tc.projects";
// The one shown, or null for all. Herdr keeps it past a restart, and every page says what it leaves out.
export const ONLY = "tc.projects.only";

const NONE = { active: [], of: {}, names: {}, spaces: {} };
const known = () => toldKept(PROJECTS, readSteady) ?? NONE;
export const active = () => known().active;
// Worked out once for each telling, since every row of a long list asks.
const worked = new WeakMap();
function work() {
  const told = known(),
    had = worked.get(told);
  if (had) return had;
  const { active, bare, own, heard = [] } = told,
    made = {
      lanes: lanesOf(active, bare, own),
      of: new Map(),
      heard: new Set([...active, ...heard].map((name) => name.toLowerCase())),
    };
  worked.set(told, made);
  return made;
}
export function laneOf(project) {
  const { of } = work();
  if (!of.has(project)) of.set(project, laneIn(project, known().own));
  return of.get(project);
}
// The lanes with something in them, for the switch and wherever a page counts by them.
export const lanes = () => work().lanes;
// The same of any projects, as Analytics has those of a month.
export const lanesAmong = (projects, bare = []) => lanesOf(projects, bare, known().own);
// The same with `more` projects in them, which had nothing of today. A null one is what has no project.
export const lanesWith = (more) =>
  lanesOf(
    // In whichever letter case each came first, those on the go before the others.
    [...active(), ...more.filter((name) => name && !isLane(name))].filter(
      (name, i, all) => all.findIndex((one) => one.toLowerCase() === name.toLowerCase()) === i,
    ),
    [
      ...new Set([
        ...(known().bare ?? []),
        ...more.filter((name) => isLane(name)),
        ...(more.includes(null) ? [EVERYDAY] : []),
      ]),
    ],
    known().own,
  );
export const isMany = () => active().length > 1 || (known().bare?.length > 0 && lanes().length > 1);
// The lane or project shown. One with nothing in it any more isn't held to, or its switch would be gone with the rest still hidden. A project
// that's the whole of its lane goes by the lane, as in the switch.
export const only = () => {
  const name = read(ONLY) ?? null;
  if (!name || !isMany()) return null;
  const lane = lanes().find((one) => one.name === name || one.projects.includes(name));
  if (!lane) return null;
  return lane.name === name || lane.inside.length ? name : lane.name;
};
export const showOnly = (name) => write(ONLY, name);

// A session's: by its address while it runs, else by its name, which the log knows of a closed one.
export function projectOf({ address = null, name = null }) {
  const { of, names } = known(),
    by = name?.toLowerCase();
  return of[address] ?? (by && Object.hasOwn(names, by) ? names[by] : null); // One can be called `constructor`.
}
// What was asked for is where it says it is, else where the session that has it is, or where its links go. That's only for a project that's
// known here, since a link can go to anyone's repo.
export function askIn(ask) {
  if (ask.project) return projectIn({ repo: ask.project });
  const its = projectOf({ name: ask.by });
  if (its) return its;
  const linked = linkedIn(ask);
  return linked && work().heard.has(linked.toLowerCase()) ? projectIn({ repo: linked }) : null;
}
// An entry of the log's, whose repo is only there on what was pushed or shipped. The rest have the session's name.
// One that was put in Everyday by hand has none, whoever it's by.
export const projectIn = ({ repo = null, by = null }) =>
  repo === EVERYDAY
    ? null
    : repo
      ? (active().find((name) => name.toLowerCase() === repo.toLowerCase()) ?? repo)
      : projectOf({ name: by });
// What a session's project goes by, for what's kept until it changes, and what only the names above do.
export const projectsKey = () =>
  JSON.stringify([known().active, known().of, known().names, known().heard, known().own]);
export const namesKey = () => JSON.stringify([known().names, known().active, known().heard, known().own]);
export const spaceOf = (project) => known().spaces[project] ?? null;

// A long name is cut in its middle, or it would push out the session's own, and two repos can start alike.
const LONG = 16,
  cut = (name) => (name.length > LONG ? `${name.slice(0, 8)}…${name.slice(-7)}` : name);
// Whether what's shown is of several places, so a row's own tells you something: all of them, or a lane with projects of its own to tell apart.
const isMixed = () => {
  const shown = only();
  return shown ? lanes().some(({ name, inside }) => name === shown && inside.length > 1) : isMany();
};
// What a row says of its project, or "" where that goes without saying. `whole` is for a list the switch leaves whole, like the sidebar's agents.
// `usual` is the one its list leaves out.
export const inProject = (project, whole = false, usual = null) =>
  project && project !== usual && (whole ? isMany() : isMixed()) ? `in ${cut(project)}` : "";
// The same where one with no project says so too, since it could be anyone's: "in Everyday".
export const placeOf = (project, whole = false, usual = null) => inProject(project || EVERYDAY, whole, usual);
// What such a row leaves out, for resting on it: its project, or that it has none, or it would pass for one of the usual one's.
export const leftOut = (project, whole = false, usual = null) => {
  if (!usual || !(whole ? isMany() : isMixed())) return "";
  return !project || project === usual ? `in ${project || EVERYDAY}` : "";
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

// After words about what's shown, or "" with all: "No agents running in billing".
export const inOnly = () => (only() ? ` in ${cut(only())}` : "");
// In place of a count where nothing here needs you and something elsewhere does.
export const noneHere = () => `Nothing${inOnly()} needs you`;

// Whether something of `project` is in what's shown.
export const isHere = (project, shown = only()) => !shown || shown === (isLane(shown) ? laneOf(project) : project);
// In one reading, since a click has a long list go through it too, and outside a draw each look copies what was shared.
export const here = (list, projectOf) =>
  oneRead(() => {
    const shown = only(); // Once for them all: looking it up for each of several hundred docs is most of a draw.
    return shown ? list.filter((one) => isHere(projectOf(one), shown)) : list;
  });
// What needs you in the others, for the line that brings it back: "3 more in billing and Everyday", by the lane where it's another one than
// what's shown is in, without the "more" where nothing else is listed, or null with none.
export function elsewhere(list, projectOf) {
  const shown = only(),
    lane = isLane(shown) ? shown : laneOf(shown),
    nameOf = (project) => (laneOf(project) === lane ? (project ?? EVERYDAY) : laneOf(project)),
    away = list.map(projectOf).filter((project) => !isHere(project, shown)),
    names = [...new Set(away.map(nameOf))];
  return away.length
    ? `${away.length}${away.length < list.length ? " more" : ""} in ${names.length > 2 ? `${names.length} other ${names.some(isLane) ? "places" : "projects"}` : names.join(" and ")}`
    : null;
}
