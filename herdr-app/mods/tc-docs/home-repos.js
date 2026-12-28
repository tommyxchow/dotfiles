// Where things stand, in Home's side column: a line for each project with something to say (shared/projects.js), and the quiet ones by their names in a last one.
// A line has how many things there need you, in red, the animals of the agents at work there, its last seven days of commits as squares, as the
// Commits under it has them, and how its newest push ended. With only one project on the go it's the repos you pushed to or committed in, the same way.

import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { run } from "herdr";
import { dayOf } from "./shared/activity.js";
import { figures, figuresPx } from "./shared/figures.js";
import { count, day, daysAgo } from "./shared/format.js";
import { drawnPx, textPx } from "./shared/lines.js";
import { ICON, TEXT, lookOf, textStyle } from "./shared/look.js";
import { lightsWords } from "./shared/motion.js";
import { OUT_PX, isOut, isWeb, openOut, outArrow } from "./shared/outward.js";
import { programMark } from "./shared/program-mark.js";
import { isMany, laneOf, lanes, isHere, lanesWith, only, projectIn, showOnly, spaceOf } from "./shared/projects.js";
import { tipOn } from "./shared/tip.js";
import { STARTS } from "./shared/today-front.js";
import { dressedAs } from "./shared/who.js";
import { stateMark } from "./shared/work-states.js";
import { cloudAgents, homeOf, opensIt } from "./home-cloud.js";
import { shadesOf, weeksOf } from "./home-grid.js";
import { LINE, LINE_PAD, goTo, heading, line, rows, section } from "./home-parts.js";
import { dayFill } from "./home-style.js";

const DAYS = 7,
  GAP = 14,
  BESIDE = 8, // Between a name and what's after it.
  MARK_GAP = 6,
  NIGHT = STARTS * 3_600_000; // A day of mine ends some hours after midnight, so what was done in it still counts as today's till then.
const daysTo = (now) =>
  Array.from({ length: DAYS }, (_, i) => {
    const at = new Date(now);
    at.setDate(at.getDate() - DAYS + 1 + i);
    return dayOf(at);
  });
// How many commits each repo had in the last week, today with it.
export function weekIn(days, now) {
  const sums = new Map();
  for (const day of daysTo(now))
    for (const [repo, n] of Object.entries(days[day] ?? {})) sums.set(repo, (sums.get(repo) ?? 0) + n);
  return sums;
}
const sum = (list) => list.reduce((all, n) => all + n, 0);
// Its commits on each of the last seven days, today last.
const weekOf = (days, repo, now) => daysTo(now).map((day) => days[day]?.[repo] ?? 0);
// Each repo with commits or a push in the last week, the busiest first: { repo, week, push }. `days` is what commits.mjs found, and `pushes` the newest of
// each (shared/activity.js).
export function reposIn(days, pushes, now) {
  const all = new Set(weekIn(days, now).keys());
  for (const { repo, at } of pushes.values()) if (daysAgo(at, now) < DAYS) all.add(repo);
  return [...all]
    .map((repo) => ({ repo, week: weekOf(days, repo, now), push: pushes.get(repo) ?? null }))
    .sort((a, b) => sum(b.week) - sum(a.week) || (b.push?.at ?? 0) - (a.push?.at ?? 0));
}

// Every project as it stands, as { shown, quiet }, in the order the switch has their lanes and in one the most commits first. One has something to say
// when it needs you, someone is at work there, its last push failed this week, or it had a commit or a push today, also when nobody is there any more. A lane that's one project is that
// one by the lane's name. Of the others a lane has a line of its own only for what's in none of its projects.
export function standing(days, pushes, needs, agents, now) {
  const working = agents.filter(({ state }) => state !== "idle").map((agent) => ({ agent, project: homeOf(agent) })),
    since = dayOf(now - NIGHT),
    dates = daysTo(now),
    pushed = new Map(),
    weeks = new Map(); // By the name in small letters, since the log can have it in others than its folder.
  for (const push of pushes.values()) {
    const name = push.repo.toLowerCase();
    if (!(pushed.get(name)?.at > push.at)) pushed.set(name, push);
  }
  dates.forEach((date, i) => {
    for (const [repo, n] of Object.entries(days[date] ?? {})) {
      const name = repo.toLowerCase();
      if (!weeks.has(name)) weeks.set(name, { repo, had: dates.map(() => 0) });
      weeks.get(name).had[i] += n;
    }
  });
  const isNews = ({ push = null, had = null }) =>
    Boolean(push && ((!push.passed && daysAgo(push.at, now) < DAYS) || dayOf(push.at) >= since)) ||
    dates.some((date, i) => date >= since && had?.[i]);
  // The switch has only what's on the go today, and these are to be heard of too.
  const its = lanesWith([
    ...[...pushed.values()].filter((push) => isNews({ push })).map(({ repo }) => projectIn({ repo })),
    ...[...weeks.values()].filter(isNews).map(({ repo }) => projectIn({ repo })),
    ...needs.map(({ project }) => project ?? null),
    ...working.filter(({ project }) => project).map(({ project }) => project),
  ]);
  const row = (name, isIts, repo = null) => ({
    name,
    repo,
    week: repo ? (weeks.get(repo.toLowerCase())?.had ?? dates.map(() => 0)) : null,
    needs: needs.filter((item) => isIts(item.project ?? null)).length,
    working: working.filter(({ project }) => isIts(project)).map(({ agent }) => agent),
    push: pushed.get(repo?.toLowerCase()) ?? null,
  });
  const isLoud = ({ week, needs, working, push }) => needs > 0 || working.length > 0 || isNews({ push, had: week });
  const all = its.flatMap(({ name, projects, inside }) => {
      if (!inside.length)
        return [row(name, (project) => laneOf(project) === name, projects.length === 1 ? projects[0] : null)];
      const is = (project, repo) => project?.toLowerCase() === repo.toLowerCase(),
        own = row(name, (project) => laneOf(project) === name && !inside.some((repo) => is(project, repo)));
      return [
        ...(isLoud(own) ? [own] : []),
        ...inside
          .map((repo) => row(repo, (project) => is(project, repo), repo))
          .sort((a, b) => sum(b.week) - sum(a.week)),
      ];
    }),
    loud = new Set(all.filter(isLoud));
  return { shown: all.filter((one) => loud.has(one)), quiet: all.filter((one) => !loud.has(one)) };
}
// The same with each where `was` had it, while the pointer is on the page: only what a line says changes, since a turn that ends would else take the line
// from under a press. One that's gone keeps its place with nobody and nothing on it, and a new one goes last in the quiet line, where it moves none.
export function inPlaceOf(was, its) {
  const now = new Map([...its.shown, ...its.quiet].map((one) => [one.name, one])),
    had = [...was.shown, ...was.quiet],
    place = (list) => list.map((one) => now.get(one.name) ?? { ...one, needs: 0, working: [] });
  return {
    shown: place(was.shown),
    quiet: [...place(was.quiet), ...[...now.values()].filter(({ name }) => !had.some((one) => one.name === name))],
  };
}

// ---- one line of them

// The squares of a project's last `days`, at the end of its line: smaller where the column is narrow, so its name keeps some room.
const WIDE = 330;
function weekSquares(room, days) {
  const [size, step] = room >= WIDE ? [10, 13] : [8, 10];
  return { size, step, wide: days * step - (step - size) };
}

// Its last week, a square a day, today last, in the same greens as Commits, by the same scale, so a square means as much on each. None for a week with nothing, since seven blanks say nothing.
const week = (t, { name, week: had }, { size, step, wide }, strength) =>
  h_flex()
    .id(`week-${name}`)
    .w(wide)
    .h(LINE)
    .flex_none()
    .gap(step - size)
    .items_center()
    .map(
      tipOn(
        t,
        `week-${name}`,
        had &&
          sum(had) > 0 && {
            title: `${count(sum(had), "commit")} in 7 days`,
            under: `${count(had.at(-1), "commit")} today`,
          },
      ),
    )
    .children(
      (sum(had ?? []) ? had : []).map((n) =>
        div()
          .size(size)
          .flex_none()
          .rounded(3)
          .bg(dayFill(t, strength(n))),
      ),
    );

const inside = (press) => (_e, cx) => {
  cx.stop_propagation();
  press(cx);
  cx.notify();
};
// The agents at work there, each a press from its session. As many as leave the name its room, and the rest as a number.
const EACH = ICON + BESIDE, // An animal, with the room before it.
  NAME_LEAST = 90,
  MEDIUM = 1.06; // How much wider the weight of a name is than the one it's measured in. Short of that a name shows as "s…".
// What a name keeps whatever is beside it. Zoomed in, every animal can round up a pixel, which came off a short name.
const nameLeast = (name) => Math.min(NAME_LEAST, Math.ceil(drawnPx(name, TEXT) * MEDIUM));
// Every name has the same room, so the dots after them stand in one column: as much as the longest takes, or the next while that would take an
// agent, or its number, from another line. A longer name pushes only its own.
function namesPx(shown, left) {
  const each = shown.map(({ name }) => nameLeast(name)),
    keeps = (names) =>
      shown.every((one, i) => {
        const has = Math.max(names, each[i]),
          many = fittingIn(left, one);
        return names <= each[i] || (fittingIn(left, one, has) === many && has + besidePx(one, many) <= left);
      });
  return each.toSorted((a, b) => b - a).find(keeps) ?? 0;
}
// What a line has after its name, with `shown` of its agents.
const besidePx = ({ needs, working }, shown) =>
  (needs ? needsPx(needs) + BESIDE : 0) +
  shown * EACH +
  (working.length > shown ? BESIDE + drawnPx(`+${working.length - shown}`, TEXT) : 0);
export function fittingIn(left, { name, needs, working }, names = nameLeast(name)) {
  const many = working.length,
    free = left - names - (needs ? needsPx(needs) + BESIDE : 0),
    fits = Math.max(0, Math.floor(free / EACH));
  if (many <= fits) return many;
  let shown = fits;
  while (shown && shown * EACH + BESIDE + drawnPx(`+${many - shown}`, TEXT) > free) shown--;
  return shown;
}
function crew(t, one, left, names, view) {
  const { name, working } = one,
    some = working.slice(0, fittingIn(left, one, Math.max(names, nameLeast(name)))),
    rest = working.slice(some.length);
  return [
    ...some.map((agent) => {
      const id = `works-${name}-${agent.address}`;
      return h_flex()
        .id(id)
        .flex_none()
        .h(20)
        .items_center()
        .map(lightsWords(t, id, { x: 3, inside: true }))
        .map(tipOn(t, id, { title: agent.name, ...(agent.task && { under: agent.task }) }))
        .on_click(inside((cx) => (agent.row ? opensIt(view, agent, cx) : goTo(agent.address))))
        .child(
          programMark(dressedAs(agent.app ?? {}, agent.address), ICON, t.muted)
            .relative()
            .top(-1),
        ); // An animal has more room under it than over it.
    }),
    ...(rest.length
      ? [
          div()
            .id(`works-${name}-rest`)
            .flex_none()
            .text_color(t.dim)
            .map(tipOn(t, `works-${name}-rest`, rest.map((agent) => agent.name).join(", ")))
            .child(`+${rest.length}`),
        ]
      : []),
  ];
}
// A red dot and how many, as the Inbox, the agents' groups and the tabs say it.
const DOT = 8,
  DOT_GAP = 6,
  needsPx = (needs) => DOT + DOT_GAP + figuresPx(needs, TEXT);
const needing = (t, { name, needs }) =>
  h_flex()
    .id(`needs-${name}`)
    .flex_none()
    .items_center()
    .gap(DOT_GAP)
    .text_color(t.foreground)
    .map(tipOn(t, `needs-${name}`, `${needs} ${needs === 1 ? "needs" : "need"} you`))
    .child(div().size(DOT).flex_none().rounded_full().bg(t.needs))
    .child(figures(needs, TEXT));

// How its last push ended and when, which a press opens. A narrow column has when in its tooltip, to leave the name some room.
function pushOf(t, { name, push }, px, isNarrow) {
  const cell = h_flex().w(px).flex_none();
  if (!push) return cell;
  const id = `ci-${name}`,
    { passed, at, link } = push;
  return cell.child(
    h_flex()
      .id(id)
      .when(isOut(link), (e) => e.flex_1()) // Its arrow ends the line.
      .gap(MARK_GAP)
      .items_center()
      .map(
        tipOn(t, id, {
          title: `CI ${passed ? "passed" : "failed"} on the last push`,
          icon: `mods/tc-side/${passed ? "check-bold" : "circle-x"}.svg`,
          color: passed ? t.finished : t.wrong,
          under: day(at, { time: true }),
        }),
      )
      .when(isWeb(link), (e) =>
        e.map(lightsWords(t, id, { y: 2, inside: true })).on_click(inside((cx) => openOut(link, cx))),
      )
      .child(
        h_flex()
          .w(ICON)
          .flex_none()
          .justify_center()
          .child(stateMark(t, passed ? "done" : "wrong")),
      )
      .children(
        isNarrow
          ? []
          : [
              div()
                .text_color(passed ? t.muted : t.foreground)
                .child(day(at)),
            ],
      )
      .children(isOut(link) ? [outArrow(t).ml_auto()] : []),
  );
}

// A project in the switch filters Home. Others can still open a space or the last run.
const goesTo = ({ name, repo, push }) => {
  if (isMany() && lanes().some((lane) => lane.name === name || lane.projects.includes(name)))
    return () => showOnly(only() === name ? null : name);
  const space = spaceOf(repo);
  if (space) return () => run("space.select", { id: space });
  return isWeb(push?.link) ? (cx) => openOut(push.link, cx) : null;
};
// A lane can stand for one project under the lane's name, or for several rows together.
const matches = ({ name, repo }, scope) => scope && (scope === name || (repo && isHere(repo, scope)));
function lineOf(t, one, { at, strength, ci, left, names, isNarrow, view, scope }) {
  const { name, needs } = one,
    id = `project-${name}`,
    selected = matches(one, scope),
    go = goesTo(one);
  return (go ? line(t, id, go) : h_flex().id(id).h(LINE).flex_none().items_center())
    .when(Boolean(selected), (e) => e.bg(t.selected))
    .gap(GAP)
    .child(
      h_flex()
        .flex_1()
        .min_w(0)
        .gap(BESIDE)
        .items_center()
        .child(
          div()
            .id(`name-${id}`)
            .min_w(Math.max(names, nameLeast(name)))
            .truncate()
            .text_ellipsis_middle()
            .map(tipOn(t, `name-${id}`, name, { cut: TEXT }))
            .map(textStyle.label)
            .text_color(scope && !selected ? t.muted : t.foreground)
            .child(name),
        )
        .children(needs ? [needing(t, one)] : [])
        .children(crew(t, one, left, names, view)),
    )
    .child(week(t, one, at, strength))
    .children(ci ? [pushOf(t, one, ci, isNarrow)] : []);
}
const quietLine = (t, quiet, scope) =>
  h_flex()
    .flex_wrap()
    .gap_x(5)
    .py(LINE_PAD)
    .text_color(t.muted)
    .child(
      div()
        .mr(GAP - 5)
        .text_color(t.dim)
        .child("Quiet"),
    )
    .children(
      quiet.map((one, i) => {
        const id = `project-${one.name}`,
          go = goesTo(one);
        return h_flex()
          .max_w("100%")
          .child(
            div()
              .id(id)
              .min_w(0)
              .truncate()
              .px(4)
              .mx(-4)
              .rounded(lookOf(t).corner)
              .when(Boolean(matches(one, scope)), (e) => e.bg(t.selected).text_color(t.foreground).map(textStyle.label))
              .when(Boolean(go), (e) =>
                e.map(lightsWords(t, id)).on_click((_e, cx) => {
                  go(cx);
                  cx.notify();
                }),
              )
              .child(one.name),
          )
          .children(i < quiet.length - 1 ? [div().flex_none().child(",")] : []);
      }),
    );

// The lines of these, in `side` px, their weeks in the greens `strength` has for a day's commits. `view` is Home's, for a press on one in the cloud.
export function standingRows({ shown, quiet }, side, strength, view = null) {
  const scope = only(),
    isNarrow = side < WIDE,
    // Only as wide as what's in it, since a narrow page has little left for the names.
    whens = shown.flatMap(({ push }) => (push ? [drawnPx(day(push.at), TEXT)] : [])),
    out = shown.some(({ push }) => isOut(push?.link)) ? MARK_GAP + OUT_PX : 0,
    ci = whens.length ? ICON + (isNarrow ? 0 : MARK_GAP + 2 + Math.max(...whens)) + out : 0,
    at = weekSquares(side, DAYS),
    left = side - GAP - at.wide - (ci ? GAP + ci : 0),
    names = namesPx(shown, left);
  return (t) =>
    rows(
      LINE_PAD,
      ...shown.map((one) => lineOf(t, one, { at, strength, ci, left, names, isNarrow, view, scope })),
      ...(quiet.length ? [quietLine(t, quiet, scope)] : []),
    );
}

// As drawn last while the page is held, and else as it is now. `isLate` says that they differ, so letting go draws it again.
const placesOf = ({ shown, quiet }) => JSON.stringify([shown, quiet].map((list) => list.map(({ name }) => name)));
function steady({ stands = { drawn: null, isLate: false }, isHeld }, its) {
  const was = isHeld ? stands.drawn : null;
  stands.drawn = was ? inPlaceOf(was, its) : its;
  stands.isLate = Boolean(was) && placesOf(stands.drawn) !== placesOf(its);
  return stands.drawn;
}
// Of the lane or project that's shown, or of all.
export const daysOf = ({ commits: { days } }) => {
  const name = only();
  return name
    ? Object.fromEntries(
        Object.entries(days).map(([day, repos]) => [
          day,
          Object.fromEntries(Object.entries(repos).filter(([repo]) => isHere(repo, name))),
        ]),
      )
    : days;
};
export function repos(view) {
  const now = Date.now(),
    days = view.commits?.days ?? {},
    { pushes } = view.log,
    { items = [], requests = [], cloud = [] } = view.needs ?? {}, // As the page's headline counts them.
    many = isMany();
  const all = [...(view.team ?? []), ...cloudAgents(view.work?.cloud)];
  const its = many
    ? steady(view, standing(days, pushes, [...items, ...requests, ...cloud], all, now))
    : {
        shown: reposIn(days, pushes, now)
          .slice(0, view.at.rows.repos)
          .map((one) => ({ ...one, name: one.repo, needs: 0, working: [] })),
        quiet: [],
      };
  if (!its.shown.length && !its.quiet.length) return null;
  const draw = standingRows(its, view.at.side, shadesOf(weeksOf(view.commits ? daysOf(view) : {}, now)), view);
  return (t) =>
    section(
      "repos",
      many ? heading(t, "repos", "Where things stand") : heading(t, "repos", "Repos", "last 7 days"),
      draw(t),
    );
}
