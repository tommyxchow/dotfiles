// The rows common to Cards, Steps and Table. Only the sidebar's local workers have the facts those views need.
import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { dayOf } from "./shared/activity.js";
import { openActivity } from "./shared/open-page.js";
import { clock } from "./shared/format.js";
import { harnessOf } from "./shared/harness.js";
import { called } from "./shared/session-name.js";
import { foldArrow } from "./shared/motion.js";
import { taskWords } from "./shared/names.js";
import { terminals } from "./shared/one-read.js";
import { rowAnimal } from "./shared/plays.js";
import { here, leftOut, placeOf, projectIn } from "./shared/projects.js";
import { NAME_GAP, named, programAt } from "./shared/session-line.js";
import { keptForDay, shippedOn } from "./shared/shipped.js";
import { TEXT, distance } from "./shared/look.js";
import { tipOn } from "./shared/tip.js";
import { nameOf } from "./shared/titles.js";
import { cloudAgents, cloudDoing, homeOf, opensIt } from "./home-cloud.js";
import { LINE, LINE_PAD, goTo, heading, line, pressable, rows, section } from "./home-parts.js";

// From an icon to the name after it, as in Steps and the table, so every name on the page starts in one column.
const NAME_AT = distance.next;

export function hqRow({ hq }) {
  if (!hq) return null;
  return (t) =>
    line(t, "agents-hq", () => goTo(hq.address))
      .gap(NAME_AT - NAME_GAP) // The icon has a gap of its own.
      .children(named(t, "HQ", [{ name: "HQ", app: programAt(hq.address) }]));
}

// The Inbox knows their names and projects, but has no terminal to open.
export function background({ running, usual }) {
  const jobs = running?.alone ?? [];
  if (!jobs.length) return null;
  return (t) =>
    section(
      "background",
      heading(t, "background", "In the background", jobs.length),
      rows(
        LINE_PAD,
        ...jobs.map(({ name, project }, i) => {
          const words = called(name),
            place = placeOf(project, false, usual),
            hidden = place ? "" : leftOut(project, false, usual);
          return h_flex()
            .h(LINE)
            .items_center()
            .gap(distance.next)
            .child(
              div()
                .min_w(0)
                .truncate()
                .map(
                  hidden
                    ? tipOn(t, `background-${i}`, { title: words, under: hidden })
                    : tipOn(t, `background-${i}`, words, { cut: TEXT }),
                )
                .child(words),
            )
            .when(Boolean(place), (el) => el.child(div().min_w(0).truncate().text_color(t.dim).child(place)));
        }),
      ),
    );
}

export function cloudRows({ inCloud, usual }) {
  if (!inCloud.length) return null;
  return (t, view) =>
    section(
      "cloud",
      heading(t, "cloud", "Cloud", inCloud.length),
      rows(
        LINE_PAD,
        ...cloudAgents(inCloud).map((agent) => {
          const id = `agents-${agent.address}`,
            name = called(agent.name),
            place = placeOf(homeOf(agent), false, usual),
            hidden = place ? "" : leftOut(homeOf(agent), false, usual),
            doing = cloudDoing(view, agent);
          return line(t, id, (cx) => opensIt(view, agent, cx))
            .gap(NAME_AT)
            .map(hidden ? tipOn(t, id, { title: name, under: hidden }) : tipOn(t, id, name, { cut: TEXT }))
            .child(rowAnimal(t, { ...agent.app, animal: agent.animal }, agent))
            .child(
              taskWords(t, div().min_w(0).truncate(), { needs: agent.state === "blocked", alone: true }).child(name),
            )
            .when(Boolean(place), (el) =>
              el.child(
                div()
                  .min_w(0)
                  .truncate()
                  .text_ellipsis_middle()
                  .text_color(t.dim)
                  .map(tipOn(t, `${id}-project`, place, { cut: TEXT }))
                  .child(place),
              ),
            )
            .when(Boolean(doing), (el) =>
              el.child(
                div()
                  .min_w(0)
                  .truncate()
                  .text_color(agent.state === "blocked" ? t.foreground : t.muted)
                  .map(tipOn(t, `${id}-doing`, doing, { cut: TEXT }))
                  .child(doing),
              ),
            );
        }),
      ),
    );
}

// A closing message can be followed by another turn, or never become a shipment.
// Keep the latest close per session and only link to work Activity actually lists.
const today = keptForDay((closes, day) =>
  closes.filter(({ by, at }) => by && by.toLowerCase() !== "hq" && dayOf(at) === day).sort((a, b) => b.at - a.at),
);
export function ended(log, now) {
  if (!log.ready) return [];
  const shipped = new Map(shippedOn(log.entries, now).map((ship) => [ship.entry.id, ship]));
  const sessions = Map.groupBy(here(today(log.closes, now), projectIn), (one) => one.session || one.by);
  return [...sessions.values()].map((group) => ({
    last: group[0],
    ship: group.map(({ id }) => shipped.get(id)).find(Boolean),
  }));
}

const FOLD = "agents-finished";
export const liveNames = () =>
  terminals()
    .filter((k) => k.state === "live")
    .map(nameOf)
    .filter(Boolean);

export function finished({ ended, team, jobs, cloud, terminalNames, crew, running, inCloud, fold }) {
  if (!ended.length) return null;
  // A close can predate a move to another project, or arrive before the sidebar's first answer.
  const names = new Set(terminalNames.map((name) => name.toLowerCase()));
  for (const { name } of [...team, ...jobs, ...cloud]) names.add(name.toLowerCase());
  const done = ended.filter(({ last }) => !names.has(last.by.toLowerCase()));
  if (!done.length) return null;
  const busy = Boolean(crew.all.length || running?.alone.length || inCloud.length);
  if (fold.busy !== busy) Object.assign(fold, { busy, open: !busy });
  return (t) => {
    const toggle = (cx) => {
      fold.open = !fold.open;
      t.motion.fold(FOLD, fold.open, cx);
    };
    return section(
      "finished",
      pressable(t, FOLD, h_flex().items_center().gap(distance.icon), toggle)
        .child(foldArrow(t, FOLD, fold.open))
        .child(heading(t, "finished", "Finished today", done.length)),
      ...t.motion.folded(FOLD, fold.open, () => [
        rows(
          LINE_PAD,
          ...done.map(({ last, ship }) => {
            const name = called(last.by),
              id = `finished-${last.id}`,
              words = ship?.words || last.title,
              row = ship
                ? line(t, id, () => openActivity(`shipped/${ship.entry.id}`))
                : h_flex().h(LINE).items_center();
            return row
              .gap(distance.next)
              .map(tipOn(t, id, [name, words].filter(Boolean).join(": "), { cut: TEXT }))
              .child(
                h_flex()
                  .items_center()
                  .min_w(0)
                  .children(named(t, name, [{ name, app: harnessOf(last.session) }])),
              )
              .child(
                div()
                  .min_w(0)
                  .flex_1()
                  .truncate()
                  .text_color(t.muted)
                  .child(words ?? ""),
              )
              .child(div().flex_none().text_color(t.dim).child(clock(last.at)));
          }),
        ),
      ]),
    );
  };
}
