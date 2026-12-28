// What you said and what came back, as two parts: each has a line over it that says who speaks and when, "You asked at 12:13am" and "Nav flicker
// shipped it at 4:00pm", and then the words. A label names the speaker and not "Question" and "Answer", since many requests are wishes and what
// came back is news. Your words are the quiet part and what came back the bright one, and the room between the two is clearly more than any
// inside either, so they read as two things at a glance with no box or line.
//
// Your requests draw them unfolded, in the list and on the board (tc-docs/asked-one.js), and a question you picked for has your half of them
// on its line (pick-rows.js).
//
// To change it: `APART` is the room between the two, `askedLine` what's over yours, and `cameLine` what's over the other, by where it stands.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { appIcon } from "./app-icon.js";
import { clock, dayAt, daysAgo } from "./format.js";
import { textPx } from "./lines.js";
import { ICON, TEXT, lookOf, textStyle } from "./look.js";
import { pretty } from "./pretty.js";
import { NAME_GAP } from "./session-line.js";
import { tipOn } from "./tip.js";
import { stateMark } from "./work-states.js";

// The line as words, for a tooltip: "Nav flicker in billing shipped it at 4:00pm".
export const lineSays = (line) => `${line.name}${afterOf(line)}`;

const YOU = "mods/tc-docs/user.svg",
  TALL = 20,
  MEDIUM = 1.06; // How much wider a name is than the weight it's measured in.
export const APART = 18;

// What's after the name, with the space before it.
const afterOf = ({ rest, within = "" }) =>
  [within, rest]
    .filter(Boolean)
    .map((one) => (one.startsWith(",") ? one : ` ${one}`))
    .join("");

// When something was said, as the end of a sentence: "at 3:40pm" today, else "yesterday at 3:40pm".
export const saidAt = (at, now = Date.now()) => (daysAgo(at, now) <= 0 ? `at ${clock(at)}` : dayAt(at, { now }));

// Who speaks, as `speaker` draws it: `name` what they're called, `rest` the quiet words after it, and the icon, which is yours, the program
// of a session (`app`), or where that isn't known the mark of how it stands (`state`), so the column of icons has no hole.
export const askedLine = (at, now = Date.now()) => ({ isYou: true, name: "You", rest: `asked ${saidAt(at, now)}` });

// The mark of one that isn't over, by how its session stands.
const MARK = { "needs-you": "blocked", blocked: "blocked", working: "working", waiting: "waiting", turn: "waiting" };
// How each says that it came, with a session's name before it and with none known.
const CAME = {
  live: { by: "shipped it", state: "shipped", alone: "Live", lasts: true },
  done: { by: "finished it", state: "done", alone: "Done" },
  answered: { by: "answered", state: "done", alone: "Answered" },
  "not-doing": { alone: "Not doing", lasts: true },
};
// `whom` is the session it's from, as it's called, or null, `app` its program, and `within` its project where that isn't plain: "in billing".
// `went` is when it came to stand where it does and `at` when something last came of it. `stuck` is how its session stands when it isn't at
// work, or "turn" for one that nobody is at just now, `check` what's said while your part of it is checked, `isOwn` whether you closed it
// yourself, and `first` what one that isn't started waits for.
export function cameLine(
  {
    stands,
    whom = null,
    app = null,
    within = "",
    went,
    at = went,
    stuck = null,
    check = null,
    isOwn = false,
    first = "",
  },
  now = Date.now(),
) {
  const when = saidAt(went, now),
    since = `since ${when.replace(/^at /, "")}`,
    from = { name: whom, app, within, state: MARK[stuck ?? stands] },
    news = at - went > 60_000 ? `, last news ${saidAt(at, now)}` : "";
  if (check) return { state: "waiting", name: check, rest: `after you did your part ${when}` };
  if (stands === "needs-you")
    return whom ? { ...from, rest: `has needed you ${since}` } : { state: "blocked", name: "Needs you", rest: since };
  if (stands === "working") {
    if (!whom) return { state: "working", name: "Being worked on", rest: `${since}${news}` };
    if (stuck === "blocked") return { ...from, rest: "stopped and needs you before it goes on" };
    if (stuck === "waiting") return { ...from, rest: `is on it and waits for something to finish${news}` };
    if (stuck === "turn") return { ...from, rest: `has it, waiting its turn${news}` };
    return { ...from, rest: news ? `is on it${news}` : `has been on it ${since}` };
  }
  if (stands === "next") return { state: "next", name: "Not started", rest: first && `, ${first}` };
  const { by, state = null, alone, lasts = false } = CAME[stands];
  if (isOwn && stands === "done") return { isYou: true, name: "You", rest: `marked it as done ${when}` };
  return whom && by ? { ...from, state, rest: `${by} ${when}` } : { state, name: alone, rest: lasts ? since : when };
}

const iconOf = (t, { isYou = false, app = null, state = null }) =>
  isYou
    ? svg(YOU).size(ICON).flex_none().text_color(lookOf(t).faint)
    : (appIcon(app, ICON, t) ?? (state ? stateMark(t, state, true) : null));

const wide = (words) => textPx(words, TEXT);
// The line over a part. `room` is how wide it can be, and with less than it takes, the words that don't fit go under it. `out` is how far left
// of the words the column of a list's marks is, where the icon then stands, so all the words start at one edge. With none it's before the name.
export function speaker(t, id, line, { room, out = 0 }) {
  const { name, rest } = line,
    icon = iconOf(t, line),
    first = wide(name) * MEDIUM + (icon && !out ? ICON + NAME_GAP : 0),
    all = afterOf({ rest, within: line.within }),
    // Where the line can end: after any of its words.
    ends = [...all.matchAll(/ |$/g)].map(({ index }) => index),
    after = all.slice(0, ends.findLast((end) => first + wide(all.slice(0, end)) <= room) ?? 0),
    under = all.slice(after.length).replace(/^,? /, "");
  const box = icon && h_flex().size(ICON).flex_none().items_center().justify_center().child(icon);
  return v_flex()
    .id(`${id}-who`)
    .relative()
    .max_w(room)
    .text_size(TEXT)
    .line_height(`${TALL}px`)
    .text_color(lookOf(t).faint) // It's on a card, where the theme's dim is too faint.
    .children(
      box && out
        ? [
            box
              .absolute()
              .left(-out)
              .top((TALL - ICON) / 2),
          ]
        : [],
    )
    .child(
      h_flex()
        .h(TALL)
        .items_center()
        .children(box && !out ? [box.mr(NAME_GAP)] : [])
        .child(
          div()
            .id(`${id}-name`)
            .min_w(0)
            .truncate()
            .map(textStyle.label)
            .text_color(t.muted)
            .map(tipOn(t, `${id}-name`, name, { cut: TEXT }))
            .child(name),
        )
        .children(after ? [div().flex_none().whitespace_nowrap().child(after.replace(/^ /, "\u00a0"))] : []),
    )
    .children(under ? [div().child(pretty(under))] : []);
}

// Your half of a question you answered, where there's one line for it: "You picked" before what you did, as quiet as a line over a part.
export const PICKED = "picked",
  SAID = "said";
export const yoursPx = (did, size) => textPx("You", size) * MEDIUM + textPx(`\u00a0${did}\u00a0\u00a0`, size);
export const yours = (t, did) =>
  h_flex()
    .flex_none()
    .whitespace_nowrap()
    .text_color(t.dim)
    .child(div().map(textStyle.label).text_color(t.muted).child("You"))
    .child(`\u00a0${did}\u00a0\u00a0`);
