// Where the last week's work went: each repo with its commits, and how its newest push ended. With more than one project on
// the go (shared/projects.js) it's how each stands: what needs you there, what's working and the last push.

import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { run } from "herdr";
import { dayOf } from "./shared/activity.js";
import { figures } from "./shared/figures.js";
import { day, daysAgo, thousands } from "./shared/format.js";
import { textPx } from "./shared/lines.js";
import { ICON, TEXT } from "./shared/look.js";
import { isMany, laneOf, lanes, projectOf, spaceOf } from "./shared/projects.js";
import { stateMark } from "./shared/work-states.js";
import { OUT_PX, isOut, isWeb, openOut, outArrow } from "./shared/outward.js";
import { LINE, LINE_PAD, heading, line, rows, section } from "./home-parts.js";
import { tipOn } from "./shared/tip.js";
import { SMALL } from "./home-style.js";

const DAYS = 7,
  GAP = 16,
  MARK_GAP = 6,
  PUSH = "Last push";
// How many commits each repo had in the last week, today with it.
export function weekIn(days, now) {
  const from = new Date(now),
    sums = new Map();
  from.setDate(from.getDate() - DAYS + 1);
  for (const [day, repos] of Object.entries(days))
    if (day >= dayOf(from)) for (const [repo, n] of Object.entries(repos)) sums.set(repo, (sums.get(repo) ?? 0) + n);
  return sums;
}
// Each repo with commits or a push in the last week, the busiest first: { repo, commits, push }. `days` is what
// commits.mjs found, and `pushes` the newest of each (shared/activity.js).
export function reposIn(days, pushes, now) {
  /** @type {Map<string, number>} */
  const sums = new Map([
    ...[...pushes.values()]
      .filter((push) => daysAgo(push.at, now) < DAYS)
      .map(/** @returns {[string, number]} */ ({ repo }) => [repo, 0]),
    ...weekIn(days, now),
  ]);
  return [...sums]
    .map(([repo, commits]) => ({ repo, commits, push: pushes.get(repo) ?? null }))
    .sort((a, b) => b.commits - a.commits || (b.push?.at ?? 0) - (a.push?.at ?? 0));
}

// Every lane with something in it, as the switch has them, each with its projects under it, those with the most commits first. A lane that's
// one project is that one's row by the lane's name.
export function lanesNow(days, pushes, needs, agents, now) {
  const week = weekIn(days, now),
    working = agents.filter(({ state }) => state === "working");
  const row = (name, isIts, repo = null) => ({
    name,
    repo,
    commits: week.get(repo) ?? 0,
    needs: needs.filter((item) => isIts(item.project)).length,
    working: working.filter((agent) => isIts(projectOf(agent))).length,
    push: pushes.get(repo) ?? null,
  });
  return lanes().flatMap(({ name, projects, inside }) => [
    row(name, (project) => laneOf(project) === name, projects.length === 1 && !inside.length ? projects[0] : null),
    ...inside
      .map((repo) => ({ ...row(repo, (project) => project === repo, repo), isInside: true }))
      .sort((a, b) => b.commits - a.commits),
  ]);
}
// How wide the last push is for these, and its name and one of them drawn. Its mark stands first, in one place on every row, so the times start in one
// line too, whatever they say.
function pushes(all) {
  const px =
      2 +
      Math.max(
        textPx(PUSH, SMALL),
        ...all.map(({ push }) => (push ? ICON + MARK_GAP + textPx(day(push.at), TEXT) : 0)),
      ),
    cell = () => h_flex().w(px).flex_none().gap(MARK_GAP).items_center();
  return {
    named: () => cell().child(PUSH),
    cell: (t, { repo, name = repo, push }) =>
      cell()
        .id(`ci-${name}`)
        .map(tipOn(t, `ci-${name}`, ciTip(t, push)))
        .children(
          push
            ? [
                stateMark(t, push.passed ? "done" : "wrong"),
                div()
                  .text_color(push.passed ? t.muted : t.foreground)
                  .child(day(push.at)),
              ]
            : [],
        ),
  };
}
function projects(view) {
  const { items = [], requests = [] } = view.needs ?? {}, // As the page's headline counts them.
    all = lanesNow(view.commits?.days ?? {}, view.log.pushes, [...items, ...requests], view.team ?? [], Date.now());
  const columns = [
      { name: "Needs you", of: ({ needs }) => needs, color: "foreground" },
      { name: "Working", of: ({ working }) => working, color: "muted" },
    ].map((one) => ({ ...one, px: 2 + textPx(one.name, SMALL) })),
    ci = all.some(({ push }) => push) && pushes(all);
  const leaves = ({ repo, push }) => !spaceOf(repo) && isOut(push?.link),
    out = all.some(leaves);
  const cell = (px) => h_flex().w(px).flex_none().justify_end().items_center();
  return (t) => {
    const named = h_flex()
      .h(18)
      .gap(GAP)
      .items_center()
      .text_size(SMALL)
      .text_color(t.dim)
      .child(div().flex_1())
      .children(columns.map(({ name, px }) => cell(px).child(name)))
      .children(ci ? [ci.named()] : [])
      .children(outCell(t, out, false));
    return section(
      "repos",
      heading(t, "repos", "Where things stand"),
      rows(
        LINE_PAD,
        named,
        ...all.map((one) => {
          const { name, repo, push, isInside = false } = one,
            id = `project-${name}`,
            space = spaceOf(repo),
            go = space
              ? () => run("space.select", { id: space })
              : isWeb(push?.link)
                ? (cx) => openOut(push.link, cx)
                : null;
          return (go ? line(t, id, go).gap(GAP) : h_flex().id(id).h(LINE).flex_none().gap(GAP).items_center())
            .children(isInside ? [div()] : []) // In from its lane by the row's own gap.
            .child(
              div()
                .id(`name-${id}`)
                .flex_1()
                .min_w(0)
                .truncate()
                .text_ellipsis_middle()
                .map(tipOn(t, `name-${id}`, name, { cut: TEXT }))
                .text_color(isInside ? t.muted : t.foreground)
                .child(name),
            )
            .children(
              // The first is only as wide as its number, so a name has the room under that column's heading.
              columns.map(({ of, color, px }, i) =>
                (i ? cell(px) : h_flex().flex_none())
                  .text_color(t[color])
                  .children(of(one) ? [figures(String(of(one)), TEXT)] : []),
              ),
            )
            .children(ci ? [ci.cell(t, one)] : [])
            .children(outCell(t, out, leaves(one)));
        }),
      ),
    );
  };
}

const ciTip = (t, push) =>
  push && {
    title: `CI ${push.passed ? "passed" : "failed"} on the last push`,
    icon: `mods/tc-side/${push.passed ? "check-bold" : "circle-x"}.svg`,
    color: push.passed ? t.finished : t.wrong,
  };

// A column for the arrow where any of the rows leaves the app, so the dates stay in line.
const outCell = (t, some, out) =>
  some
    ? [
        h_flex()
          .w(OUT_PX)
          .ml(6 - GAP)
          .flex_none()
          .children(out ? [outArrow(t)] : []),
      ]
    : [];

export function repos(view) {
  if (isMany()) return projects(view);
  const all = reposIn(view.commits?.days ?? {}, view.log.pushes, Date.now());
  if (!all.length) return null;
  const shown = all.slice(0, view.at.rows.repos),
    pushed = shown.some(({ push }) => push),
    widest = (name, words) =>
      2 + Math.max(textPx(name, SMALL), ...shown.map((one) => (words(one) ? textPx(words(one), TEXT) : 0)));
  const leaves = ({ push }) => isOut(push?.link),
    out = shown.some(leaves);
  // Both columns are only as wide as what's in them, since a narrow page has little left for the names.
  const counts = widest("Commits", ({ commits }) => thousands(commits)),
    ci = pushed && pushes(shown);
  return (t) => {
    const named = h_flex()
      .h(18)
      .gap(GAP)
      .items_center()
      .text_size(SMALL)
      .text_color(t.dim)
      .child(div().flex_1())
      .child(h_flex().w(counts).flex_none().justify_end().child("Commits"))
      .children(ci ? [ci.named()] : [])
      .children(outCell(t, out, false));
    return section(
      "repos",
      heading(t, "repos", "Repos", "last 7 days"),
      rows(
        LINE_PAD,
        named,
        ...shown.map((one) => {
          const { repo, commits, push } = one,
            id = `repo-${repo}`,
            parts = [
              div()
                .id(`name-${id}`)
                .flex_1()
                .min_w(0)
                .truncate()
                .map(tipOn(t, `name-${id}`, repo, { cut: TEXT }))
                .text_color(t.foreground)
                .child(repo),
              h_flex()
                .w(counts)
                .flex_none()
                .justify_end()
                .text_color(t.muted)
                .child(figures(thousands(commits), TEXT)),
              ci && ci.cell(t, one),
            ].filter(Boolean);
          // Its last run on GitHub is the way on. One with no run known has nothing to open.
          return (
            isWeb(push?.link)
              ? line(t, id, (cx) => openOut(push.link, cx)).gap(GAP)
              : h_flex().id(id).h(LINE).flex_none().gap(GAP).items_center()
          )
            .children(parts)
            .children(outCell(t, out, leaves(one)));
        }),
      ),
    );
  };
}
