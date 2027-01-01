// A lane is the part of life a thing is for, the level over a project. It comes by itself from the project a thing is in (projects.js),
// so nobody files anything. This calls nothing of Herdr's, since bin/activity.mjs reads it too.
//
// To tune it, change LANES: their names, in the order the pages have them, what one holds in a few words (`says`) where its name doesn't tell, and the projects of each, by the folder of the repo's main
// checkout. A project that's in no list is in `rest`, and what has no project is in `none`. What a computer keeps to itself, like the projects
// of a job, goes in LANES_FILE there, as { "Work": ["billing"] }, which `activity lane <project> <lane>` writes. That one wins.

export const LANES = [
  { name: "Setup", projects: ["dotfiles"], says: "Your own tools" },
  { name: "Projects", projects: [], rest: true },
  { name: "Work", projects: [] },
  { name: "Everyday", projects: [], none: true, says: "In no project" },
];
export const LANES_FILE = "lanes.json"; // Beside the activity log's days, so it's watched and backed up with them.

const same = (a, b) => a.toLowerCase() === b.toLowerCase(),
  REST = LANES.find(({ rest }) => rest).name;
export const EVERYDAY = LANES.find(({ none }) => none).name;
// A lane's name as it's written here, from how anyone types it, or null for what is none.
export const laneNamed = (words) => LANES.find(({ name }) => same(name, words))?.name ?? null;
export const laneSays = (name) => LANES.find((lane) => lane.name === name)?.says ?? null;
export const isLane = (name) => LANES.some((lane) => lane.name === name);

// A computer's own file as it's written there, or null for text that isn't one, like a lane with no list.
export function lanesFile(text) {
  try {
    const said = JSON.parse(text.replace(/^\uFEFF/, "")); // Windows PowerShell saves one with that mark.
    if (!said || typeof said !== "object" || Array.isArray(said)) return null;
    return Object.entries(said).every(([name, its]) => !laneNamed(name) || Array.isArray(its)) ? said : null;
  } catch {
    return null;
  }
}
// Its lists as { lane: [project] }, without whatever else someone wrote in it. A lane that's there twice, in two letter cases, has both.
function listsIn(said) {
  const lists = {};
  for (const [name, its] of Object.entries(said)) {
    const lane = laneNamed(name);
    if (lane) (lists[lane] ??= []).push(...its.filter((one) => typeof one === "string" && one));
  }
  return lists;
}
export function lanesFrom(text) {
  const said = lanesFile(text);
  return said && listsIn(said);
}
// The lane of a project, of a lane's own name, which is where a thing is that was put in one and in none of its projects, or of nothing.
export function laneIn(place, own = {}) {
  if (!place) return EVERYDAY;
  if (isLane(place)) return place;
  const has = (projects = []) => projects.some((one) => same(one, place));
  return (LANES.find(({ name }) => has(own[name])) ?? LANES.find(({ projects }) => has(projects)))?.name ?? REST;
}
// A computer's own file with one project moved, and all else in it as it was. Where the project would be anyway isn't written down.
export function movedTo(said, project, lane) {
  const isIt = (one) => typeof one === "string" && same(one, project),
    kept = Object.entries(said).flatMap(([name, its]) => {
      if (!laneNamed(name) || !its.some(isIt)) return [[name, its]];
      const rest = its.filter((one) => !isIt(one));
      return rest.length ? [[name, rest]] : [];
    });
  if (laneIn(project, listsIn(Object.fromEntries(kept))) !== lane) {
    const list = kept.find(([name]) => laneNamed(name) === lane);
    if (list) list[1] = [...list[1], project];
    else kept.push([lane, [project]]);
  }
  return Object.fromEntries(kept);
}

// The lanes with something in them, each with its projects and `inside`, those worth a row of their own under it. Setup alone is dotfiles, so
// a second row would say it twice, and "Projects" alone says of none which it is. `bare` are lanes with something that's in no project.
export const lanesOf = (projects, bare = [], own = {}) =>
  LANES.map(({ name, projects: ours }) => {
    const its = projects.filter((one) => laneIn(one, own) === name);
    return { name, projects: its, inside: its.length === 1 && ours.includes(its[0]) ? [] : its };
  }).filter(({ name, projects }) => projects.length || bare.includes(name));

// Which project a request is for, by itself: the one its links go to, when they agree, or the setup's own for a part of Herdr. Whoever asks
// goes by it only for a project that's known here, since a link can go to anyone's repo.
const REPO = /^https:\/\/github\.com\/[^/]+\/([^/#?]+)/i;
export function linkedIn({ links = [], on = "" }) {
  const repos = new Set(links.map((link) => REPO.exec(link)?.[1].toLowerCase()).filter(Boolean));
  if (repos.size === 1) return REPO.exec(links.find((link) => REPO.test(link)))[1];
  return repos.size === 0 && on && on !== "none" ? LANES[0].projects[0] : null;
}
