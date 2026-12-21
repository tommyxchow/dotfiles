// Where the last week's work went: each repo with its commits, and how its newest push ended.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { dayOf } from "./shared/activity.js";
import { figures } from "./shared/figures.js";
import { day, daysAgo, thousands } from "./shared/format.js";
import { textPx, wide } from "./shared/lines.js";
import { ICON, TEXT } from "./shared/look.js";
import { stateMark } from "./shared/work-states.js";
import { LINE, LINE_PAD, heading, line, rows, section } from "./home-parts.js";
import { tipOn } from "./shared/tip.js";
import { SMALL } from "./home-style.js";

const DAYS = 7, GAP = 16;
// How many commits each repo had in the last week, today with it.
export function weekIn(days, now) {
  const from = new Date(now), sums = new Map(); from.setDate(from.getDate() - DAYS + 1);
  for (const [day, repos] of Object.entries(days)) if (day >= dayOf(from)) for (const [repo, n] of Object.entries(repos)) sums.set(repo, (sums.get(repo) ?? 0) + n);
  return sums;
}
// Each repo with commits or a push in the last week, the busiest first: { repo, commits, push }. `days` is what
// commits.mjs found, and `pushes` the newest of each (shared/activity.js).
export function reposIn(days, pushes, now) {
  const sums = new Map([...[...pushes.values()].filter((push) => daysAgo(push.at, now) < DAYS).map(({ repo }) => [repo, 0]), ...weekIn(days, now)]);
  return [...sums].map(([repo, commits]) => ({ repo, commits, push: pushes.get(repo) ?? null })).sort((a, b) => b.commits - a.commits || (b.push?.at ?? 0) - (a.push?.at ?? 0));
}

export function repos(t, view) {
  const all = reposIn(view.commits?.days ?? {}, view.log.pushes, Date.now());
  if (!all.length) return null;
  const shown = all.slice(0, view.at.rows.repos), pushed = shown.some(({ push }) => push), widest = (name, words, more = 0) => 2 + Math.max(textPx(name, SMALL), ...shown.map((one) => (words(one) ? textPx(words(one), TEXT) + more : 0)));
  // Both columns are only as wide as what's in them, since a narrow page has little left for the names.
  const counts = widest("Commits", ({ commits }) => thousands(commits)), ci = pushed ? widest("Last push", ({ push }) => push && day(push.at), ICON + 6) : 0, names = view.at.side - counts - GAP - (ci && ci + GAP);
  const named = h_flex().h(18).gap(GAP).items_center().text_size(SMALL).text_color(t.dim).child(div().flex_1()).child(h_flex().w(counts).flex_none().justify_end().child("Commits")).when(pushed, (e) => e.child(h_flex().w(ci).flex_none().justify_end().child("Last push")));
  return section("repos", heading(t, "repos", "Repos", "last 7 days"), rows(LINE_PAD, named, ...shown.map(({ repo, commits, push }) => {
    const id = `repo-${repo}`, open = push?.link, parts = [div().flex_1().min_w(0).truncate().text_color(t.foreground).child(repo),
      h_flex().w(counts).flex_none().justify_end().text_color(t.muted).child(figures(thousands(commits), TEXT)),
      pushed && h_flex().w(ci).flex_none().gap(6).justify_end().items_center().children(push ? [stateMark(t, push.passed ? "shipped" : "wrong"), div().text_color(push.passed ? t.muted : t.foreground).child(day(push.at))] : [])].filter(Boolean), cut = wide(repo, TEXT) > names ? repo : null;
    // Its last run on GitHub is the way on. One with no run known has nothing to open.
    return (open ? line(t, id, (cx) => cx.open_url(push.link)).gap(GAP).map(tipOn(t, id, `${cut ? `${cut}. ` : ""}CI ${push.passed ? "passed" : "failed"} on the last push. Opens it on GitHub`)) : h_flex().id(id).h(LINE).flex_none().gap(GAP).items_center().map(tipOn(t, id, cut))).children(parts);
  })));
}
