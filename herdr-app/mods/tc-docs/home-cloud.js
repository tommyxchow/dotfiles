// The sessions that run in the cloud, as agents on Home's steps (home-hq.js): each once, as its own animal, on the step it said it's at, with the cloud the
// sidebar has for them after its name. All of it is what the sidebar told already (WORK in shared/home-data.js), so Home asks nobody.
// One that never said its step isn't put on one: it's counted beside the heading, or, when it needs you, stands with the others that have none.

import { CLOUD_ICON, cloudCard, endOf, inPlace, underSays } from "./shared/cloud-row.js";
import { HARNESSES } from "./shared/harness.js";
import { WORK } from "./shared/home-data.js";
import { projectIn } from "./shared/projects.js";
import { told } from "./shared/tell.js";
import { wearsAt } from "./shared/who.js";
import { agentProject, goTo } from "./home-parts.js";

// One as the agents of this computer are, with its `row`.
const asAgent = (row) => ({
  address: row.id,
  name: row.name,
  app: row.other ? { icon: CLOUD_ICON, tint: true } : HARNESSES.claude,
  state: row.stands ?? "idle",
  since: row.stands === "idle" ? (row.since ?? null) : null, // One nobody knows of isn't asleep.
  finished: null,
  wears: row.other ? null : wearsAt(row.id),
  steps: endOf(row).steps,
  row,
});
// The project of an agent, or of one in the cloud, whose repo is known.
export const homeOf = (agent) =>
  agent.row && agent.heldProject === undefined ? projectIn({ repo: agent.row.repo?.repo }) : agentProject(agent);
export const cloudAgents = (rows) => (rows ?? []).map(asAgent);
const hasPlace = ({ steps, state }) => Boolean(steps) || state === "blocked";
export const inCloud = (rows) => cloudAgents(rows).filter(hasPlace);
// What the heading says of the ones that aren't on `line`, or null with none.
export function restSays(rows, line) {
  const all = cloudAgents(rows),
    there = new Set(line.map(({ address }) => address)),
    rest = all.filter((agent) => !hasPlace(agent) && !there.has(agent.address));
  return rest.length
    ? `${rest.length} ${rest.length < all.length ? "more " : ""}in ${inPlace(rest[0].row)}, no step yet`
    : null;
}

export function cloudDoing({ clicks }, { row }) {
  const { lead, says } = underSays(row);
  return clicks.says(row.id) ?? ([lead, says].filter(Boolean).join(" · ") || null);
}
// Opens in the browser, as from the sidebar's row. One that needs you still does after, there too.
export function opensIt({ clicks }, { row }, cx) {
  clicks.press(row, cx, goTo);
}
// The sidebar's own card on it, as hover-card.js takes it, with what's known by the time it's up.
export const openedCloud = (t, { row }, view, own) => ({
  more: () => {
    const now = told(WORK)?.cloud?.find(({ id }) => id === row.id) ?? row;
    return cloudCard(t, now, Date.now(), view.cards.moving(own));
  },
});
