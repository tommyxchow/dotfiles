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
import { active, isMany, projectOf, spaceOf } from "./shared/projects.js";
import { stateMark } from "./shared/work-states.js";
import { OUT_PX, isOut, openOut, outArrow } from "./shared/outward.js";
import { LINE, LINE_PAD, heading, line, rows, section } from "./home-parts.js";
import { tipOn } from "./shared/tip.js";
import { SMALL } from "./home-style.js";

const DAYS = 7,
  GAP = 16;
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
  const sums = new Map([
    ...[...pushes.values()].filter((push) => daysAgo(push.at, now) < DAYS).map(({ repo }) => [repo, 0]),
    ...weekIn(days, now),
  ]);
  return [...sums]
    .map(([repo, commits]) => ({ repo, commits, push: pushes.get(repo) ?? null }))
    .sort((a, b) => b.commits - a.commits || (b.push?.at ?? 0) - (a.push?.at ?? 0));
}

// Every project on the go, those with the most commits first, so the one you're on stays at the top.
export function projectsIn(days, pushes, needs, agents, now) {
  const week = weekIn(days, now),
    many = (list, of, project) => list.filter((one) => of(one) === project).length,
    working = agents.filter(({ state }) => state === "working");
  return active()
    .map((repo) => ({
      repo,
      commits: week.get(repo) ?? 0,
      needs: many(needs, (item) => item.project, repo),
      working: many(working, projectOf, repo),
      push: pushes.get(repo) ?? null,
    }))
    .sort((a, b) => b.commits - a.commits);
}
function projects(view) {
  const all = projectsIn(
    view.commits?.days ?? {},
    view.log.pushes,
    view.needs?.items ?? [],
    view.team ?? [],
    Date.now(),
  );
  const columns = [
      ["Needs you", ({ needs }) => needs, "foreground"],
      ["Working", ({ working }) => working, "muted"],
    ].map(([name, of, color]) => ({ name, of, color, px: 2 + textPx(name, SMALL) })),
    ci =
      2 +
      Math.max(
        textPx("Last push", SMALL),
        ...all.map(({ push }) => (push ? textPx(day(push.at), TEXT) + ICON + 6 : 0)),
      );
  const leaves = ({ repo, push }) => !spaceOf(repo) && isOut(push?.link),
    out = all.some(leaves);
  const cell = (px) => h_flex().w(px).flex_none().gap(6).justify_end().items_center();
  return (t) => {
    const named = h_flex()
      .h(18)
      .gap(GAP)
      .items_center()
      .text_size(SMALL)
      .text_color(t.dim)
      .child(div().flex_1())
      .children(columns.map(({ name, px }) => cell(px).child(name)))
      .child(cell(ci).child("Last push"))
      .children(outCell(t, out, false));
    return section(
      "repos",
      heading(t, "repos", "Projects"),
      rows(
        LINE_PAD,
        named,
        ...all.map((one) => {
          const { repo, push } = one,
            id = `project-${repo}`,
            space = spaceOf(repo),
            go = space ? () => run("space.select", { id: space }) : leaves(one) ? (cx) => openOut(push.link, cx) : null;
          return (go ? line(t, id, go).gap(GAP) : h_flex().id(id).h(LINE).flex_none().gap(GAP).items_center())
            .child(
              div()
                .id(`name-${id}`)
                .flex_1()
                .min_w(0)
                .truncate()
                .text_ellipsis_middle()
                .map(tipOn(t, `name-${id}`, repo, { cut: TEXT }))
                .text_color(t.foreground)
                .child(repo),
            )
            .children(
              columns.map(({ of, color, px }) =>
                cell(px)
                  .text_color(t[color])
                  .children(of(one) ? [figures(String(of(one)), TEXT)] : []),
              ),
            )
            .child(
              cell(ci)
                .id(`ci-${repo}`)
                .map(tipOn(t, `ci-${repo}`, ciTip(t, push)))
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
            )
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
    widest = (name, words, more = 0) =>
      2 + Math.max(textPx(name, SMALL), ...shown.map((one) => (words(one) ? textPx(words(one), TEXT) + more : 0)));
  const leaves = ({ push }) => isOut(push?.link),
    out = shown.some(leaves);
  // Both columns are only as wide as what's in them, since a narrow page has little left for the names.
  const counts = widest("Commits", ({ commits }) => thousands(commits)),
    ci = pushed ? widest("Last push", ({ push }) => push && day(push.at), ICON + 6) : 0;
  return (t) => {
    const named = h_flex()
      .h(18)
      .gap(GAP)
      .items_center()
      .text_size(SMALL)
      .text_color(t.dim)
      .child(div().flex_1())
      .child(h_flex().w(counts).flex_none().justify_end().child("Commits"))
      .when(pushed, (e) => e.child(h_flex().w(ci).flex_none().justify_end().child("Last push")))
      .children(outCell(t, out, false));
    return section(
      "repos",
      heading(t, "repos", "Repos", "last 7 days"),
      rows(
        LINE_PAD,
        named,
        ...shown.map(({ repo, commits, push }) => {
          const id = `repo-${repo}`,
            open = leaves({ push }),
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
              pushed &&
                h_flex()
                  .id(`ci-${repo}`)
                  .w(ci)
                  .flex_none()
                  .map(tipOn(t, `ci-${repo}`, ciTip(t, push)))
                  .gap(6)
                  .justify_end()
                  .items_center()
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
            ].filter(Boolean);
          // Its last run on GitHub is the way on. One with no run known has nothing to open.
          return (
            open
              ? line(t, id, (cx) => openOut(push.link, cx)).gap(GAP)
              : h_flex().id(id).h(LINE).flex_none().gap(GAP).items_center()
          )
            .children(parts)
            .children(outCell(t, out, open));
        }),
      ),
    );
  };
}
