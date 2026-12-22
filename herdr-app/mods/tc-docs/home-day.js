// What the day came to, in words: what shipped, what you decided, and what went wrong and still is. Today's counts are
// beside them (home-side.js), and Activity has all of it with each one's story.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { dayOf } from "./shared/activity.js";
import { kindIcon } from "./shared/activity-view.js";
import { idPx } from "./shared/decided-view.js";
import { answered, capital, flat } from "./shared/decision.js";
import { openActivity } from "./shared/docs-open.js";
import { clock, day, daysAgo, longDay } from "./shared/format.js";
import { textPx, wide } from "./shared/lines.js";
import { TEXT } from "./shared/look.js";
import { tipOn } from "./shared/tip.js";
import { LINE_PAD, heading, line, pressable, rows, section } from "./home-parts.js";
import { WHOSE_AT } from "./home-style.js";

// "feat(inbox): show what you decided" is about the Inbox. A commit's subject says what changed in plain words, where what a
// session closed with is often only "CI passed for 8331a6ef".
const SUBJECT = /^[a-z]+(?:\(([^)]+)\))?!?: (.+)$/s;
// The ones a capital first letter gets wrong.
const AREAS = new Map(["UI", "CI", "HQ", "PR", "API", "CLI", "OpenCode"].map((name) => [name.toLowerCase(), name]));
export function changeOf({ change, title, repo }) {
  const [, area, words] = SUBJECT.exec(change ?? "") ?? [];
  return { area: AREAS.get(area) ?? capital(area ?? repo ?? ""), words: capital(words ?? (change || title)) };
}

// The newest that shipped, by day, as [{ at, rows }] with no more than `most` rows in all. Two sessions can close on one commit.
export function shippedIn(entries, most) {
  const seen = new Set(), rows = []; // The same words in another repo are another change.
  for (const entry of entries) {
    if (rows.length === most) break;
    const said = { entry, ...changeOf(entry) }, key = [entry.repo, said.area, said.words].join("\n");
    if (entry.kind !== "shipped" || seen.has(key)) continue;
    seen.add(key); rows.push(said);
  }
  return [...Map.groupBy(rows, ({ entry }) => dayOf(entry.at)).values()].map((rows) => ({ at: rows[0].entry.at, rows }));
}
// "Yesterday", or a day by its name and date.
const dayName = (at, now) => (daysAgo(at, now) === 1 ? "Yesterday" : longDay(at));

const AREA_MOST = 92, WHO = 116, TIME = 62;
export function shipped(t, view) {
  const now = Date.now(), days = shippedIn(view.log.entries, view.at.rows.shipped), room = view.at.main;
  if (!days.length) return null;
  const today = daysAgo(days[0].at, now) <= 0, whose = room >= WHOSE_AT;
  const area = Math.min(AREA_MOST, Math.max(...days.flatMap(({ rows: some }) => some.map((row) => textPx(row.area, TEXT) + 2)))), left = room - area - 10 - (whose ? WHO + 10 : 0) - TIME - 10;
  const row = ({ entry, area: about, words }) => { const id = `shipped-${entry.id}`; return line(t, id, () => openActivity(entry.id)).map(tipOn(t, id, wide(words, TEXT) > left ? words : null))
    .child(div().w(area).flex_none().truncate().text_color(t.dim).child(about)).child(div().flex_1().min_w(0).truncate().text_color(t.foreground).child(words))
    .when(whose, (e) => e.child(div().w(WHO).flex_none().flex().justify_end().text_color(t.dim).child(div().min_w(0).truncate().child(entry.by))))
    .child(div().w(TIME).flex_none().flex().justify_end().text_color(t.dim).child(clock(entry.at))); };
  // No count: Today's is of closing messages, and two of those can be one change.
  return section("shipped", heading(t, "shipped", today ? "Shipped today" : "Last shipped", today ? null : dayName(days[0].at, now), { says: "See all", go: () => openActivity("shipped") }),
    rows(LINE_PAD, ...days.flatMap(({ at, rows: some }, i) => [...(i ? [div().id(`shipped-day-${dayOf(at)}`).pt(10).pb(4).text_color(t.dim).child(dayName(at, now))] : []), ...some.map(row)])));
}

// ---- what you decided

// Reading every answer back out of the log takes a few milliseconds, so it's done once for each reading of the log. The
// last answer to a question counts, so they're read oldest first.
const known = new WeakMap();
// "Push it" over "Hold it" is a yes to the one thing asked and says nothing on its own, so Activity has those. It's the
// first of two choices, in no words but the yes and a verb, and the other is a no. A no is told, also when it was the first
// choice, like "Keep them" over "Delete them", and so is a yes with more to it.
const YES = /^(?:yes\b[,:]? ?)?(?:\S+ (?:it|them|this|that))?$/i, NO = /^(?:no|not|don['’]t|hold|keep|leave|skip|wait)\b/i;
const isApproval = ({ pick, says, over }) => pick === "a" && over.length === 1 && Boolean(says) && YES.test(flat(says)) && NO.test(flat(over[0].says));
const tagOf = ({ id, pick }) => (id ? `${id}${pick ?? ""}` : "");
function answersIn(entries) {
  if (!known.has(entries)) known.set(entries, answered(entries.filter((entry) => entry.kind === "decided").reverse()).filter((one) => !isApproval(one)));
  return known.get(entries);
}
// What was picked, over what was asked, since the pick is what you come back for.
export function decided(t, view) {
  const shown = answersIn(view.log.entries).slice(0, view.at.rows.decided);
  if (!shown.length) return null;
  // No count: Today's is of the times you answered, and one of those can hold twenty answers.
  const wideId = Math.max(...shown.map((one) => idPx(tagOf(one)))), room = view.at.side - wideId - 10;
  return section("decided", heading(t, "decided", "You decided", null, { says: "See all", go: () => openActivity("decided") }), rows(6, ...shown.map((one) => {
    const id = `decided-${one.row}`, says = capital(flat(one.says || one.note)), cut = Math.max(wide(says, TEXT), wide(one.title, TEXT)) > room;
    return pressable(t, id, h_flex().py(6).gap(10).items_start(), () => openActivity(one.entry)).map(tipOn(t, id, cut ? `${one.title} ${says}` : null))
      .child(div().w(wideId).flex_none().whitespace_nowrap().text_color(t.dim).child(tagOf(one))).child(v_flex().flex_1().min_w(0).child(div().truncate().text_color(t.foreground).child(says || one.title)).when(Boolean(says), (e) => e.child(div().truncate().text_color(t.dim).child(one.title))));
  })));
}

// ---- what went wrong and still is

const isPush = ({ id }) => id.startsWith("failed-");

// One that passed again is over, and Today's count says so, so this is only there when something is left to look at: a push CI
// failed until one passes, and anything else, which nothing says the end of, for its day.
export function wrong(t, view) {
  const now = Date.now(), open = view.log.entries.filter((entry) => entry.kind === "wrong" && !entry.fixed && (isPush(entry) || daysAgo(entry.at, now) <= 0));
  if (!open.length) return null;
  const shown = open.slice(0, 3), room = view.at.side - 14 - 10 - TIME - 10;
  return section("wrong", heading(t, "wrong", "Went wrong", open.length, { says: "See all", go: () => openActivity("wrong") }), rows(LINE_PAD, ...shown.map((entry) => { const id = `wrong-${entry.id}`; return line(t, id, () => openActivity(entry.id)).map(tipOn(t, id, wide(entry.title, TEXT) > room ? entry.title : null))
    .child(kindIcon(t, "wrong")).child(div().flex_1().min_w(0).truncate().text_color(t.foreground).child(entry.title)).child(div().flex_none().text_color(t.dim).child(day(entry.at))); })));
}
