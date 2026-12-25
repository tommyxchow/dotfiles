// The five steps (steps.js) as one drawing wherever they show: five marks on a line, which fills in up to the step the work is at
// and stays faint past it. A step that's done is a filled dot in a quiet green. The
// one it's at is a ring in the work's color, one that went wrong a disc with an ×, and one ahead a faint small dot, planned or not, so there
// are always five. What CI came to is the last one's own mark, once the work is live: a disc with a check in it once it passed, a dashed ring while it
// runs and a dash where GitHub had no machine for it. A bare check there ran on from the line, and the two read as one bent line. Where it failed that's an ×, whatever step the work is at. A step it went past without doing is a hollow dot, so it's never taken for done. A list has them small.
// The hover card and the table on Agents have them large, with a check inside each one that's done, a slash through one it skipped, and each one's name with it. Only the size and
// the room between them differ, so marks learned in one place read the same in the next. A one-off's small ones
// leave out each step it skipped (`omit` in steps.js), and the rest keep their places, so a step is in line down a list and a review that starts moves nothing. When the work moves on under your eyes, the ring slides to
// its new step once the last one has its check, and the line fills in behind it. While an agent works a light leaves the ring for the next step (stepLight). Any other time it's simply there (`walks` in motion.js). The colors are the look's (look.js).

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { figures } from "./figures.js";
import { clock, day } from "./format.js";
import { textPx } from "./lines.js";
import { TEXT, lookOf } from "./look.js";
import { HELD, isStill } from "./motion.js";
import { STEPS, badCi, nameOf, whereOf } from "./steps.js";
import { LIVE, canTurn, stateColor, stateMark, stateName, stateWords } from "./work-states.js";

// How wide each mark is, in even px so none is blurred: `box` holds the largest, `edge` is the ring's own line, `sign` a disc
// with something in it, a little over the small ones' box so that can be read, and `icon` what's in it.
const SMALL = { box: 10, done: 6, now: 10, next: 4, skipped: 6, ci: 12, sign: 12, edge: 2, icon: 10 };
const LARGE = {
  icon: 12, // An odd one in an even box starts on half a pixel, which draws it up and to the left.
  box: 16,
  done: 16,
  now: 16,
  next: 6,
  edge: 2,
  skipped: 16,
  ci: 16,
  sign: 16,
};
const LINE = 2;
// A step that's done first gets its check, and then the ring and the line behind it move on together, slow enough to catch from
// the corner of an eye. `CHECKED_MS` is how long the ring waits for it.
const CHECK = { duration: 160, easing: "ease-out" };
export const CHECKED_MS = 140;
const MOVES = { duration: 320, delay: CHECKED_MS, easing: "ease-out" };

// While an agent works, a soft light leaves its ring for the next step, every three seconds. It says that something is going on,
// never how far along it is, so the line itself fills only when a step is done.
// Turning a drawing is the only motion that never stops and is cheap in Herdr 0.1.21 (docs/mods.md, "What a drawing costs"), ten steps a
// second. So the light is one of four on the rim of a wheel far larger than the line, which shows only through a slot as tall as the line. The wheel grows with the stretch, so
// each light leaves and arrives at the same moment on a short stretch and a long one, and Herdr turns them all by one clock.
const WHEEL = "mods/tc-side/step-light.svg",
  TURN = 12_000,
  RIM = 0.8, // How far out the lights are, as a share of the drawing's half (step-light.svg).
  HALF_ARC = Math.tan((23 * Math.PI) / 180); // Half the slot against how far the rim is: a light is in it for three quarters of the time.

// The room a row gives its five: under its status in words, and by themselves on a narrow sidebar. All leave whole px between marks.
// STATUS_PX holds the longest status with the longest time, "Waiting on CI 12:47am". The name comes first, so in a row where it would have
// less than NAME_PX the status has less: enough for "Needs you 12:47am", then for "Finished 12:47am".
export const STATUS_PX = 162,
  ROW_PX = 70;
const LESS = [STATUS_PX, 146, 130],
  NAME_PX = 225;
export const statusPx = (room) => LESS.find((px) => room - px >= NAME_PX) ?? LESS.at(-1);
// How tall the small ones are, and where the middle of step `i` is in `room` px, which the first and the last mark fill to its edges.
export const STEPS_H = SMALL.box;
export const middleOf = (i, room, { box } = SMALL) => Math.round(box / 2 + (i * (room - box)) / (STEPS.length - 1));

export const isShipped = (steps) => steps.at(-1).at === "done";

// The step by its name (`whereOf`), or null where its state says more: with none known, and for one at it again after its work
// shipped, since "Shipped" isn't what it's doing.
export const whereIn = (steps, state) =>
  steps && !(isShipped(steps) && state !== "wrong" && LIVE.has(state)) ? whereOf(steps) : null;

// Since when it stands as it does: the clock for half a day, past midnight too, then the day. It's a moment and not how long ago, so it never
// ticks. For work that's live that's when it went live, `shippedAt`, or nothing where that isn't known, since a session's own time moves with
// every later turn.
const CLOCK_MS = 12 * 3_600_000;
export const sinceOf = ({ state, steps, since, shippedAt }) =>
  steps && isShipped(steps) && state !== "wrong" && !LIVE.has(state) ? (shippedAt ?? null) : since;
// A clock time, and after half a day the day.
export const whenOf = (at, now) => (now - at < CLOCK_MS ? clock(at) : day(at, { now }));

// Where an agent's work stands, in words, the same wherever it shows: its state's mark, the step it's at and when that began, "Review 7:40am".
// With no steps it's the state by name, and since when that is, "Finished 2:12am". `began` is the step's own time and `since` the state's, which
// moves with every turn, so one is never said for the other: a step nobody saw begin has no time.
// This goes over the steps, so nobody has to know the marks by heart or point at one, and it reads without color. `width` is what the two share. `ring` false
// leaves the ring's place empty, for a list that draws it there itself (row-views.js).
const MARK = 14,
  APART = 4;
export function statusWords(
  t,
  id,
  { state, steps, since = null, began = null, quiet = "" },
  { width = STATUS_PX, now = Date.now(), ring = true } = {},
) {
  const byStep = whereIn(steps, state),
    { name, isOn } = byStep ?? { name: stateName(state) ?? "", isOn: false },
    from = isOn ? began : since,
    loud = !byStep && (state === "blocked" || state === "wrong");
  const when = from ? whenOf(from, now) : "",
    fits = (says) => says && MARK + 2 * APART + textPx(name, TEXT) + textPx(says, TEXT) <= width,
    // One that gets nowhere says that instead.
    end = fits(quiet) ? quiet : fits(when) ? when : "";
  return (
    h_flex()
      .id(`status-words-${id}`)
      .w(width)
      .flex_none()
      .gap(APART)
      .items_center()
      .whitespace_nowrap()
      .child(
        h_flex()
          .w(MARK)
          .flex_none()
          .justify_center()
          .children([(ring || state !== "working") && stateMark(t, state)].filter(Boolean)),
      )
      // Quieter than the agent's name, so a list reads down its names.
      .child(
        div()
          .flex_1()
          .min_w(0)
          .truncate()
          .text_color(loud ? stateWords(t, state) : state === "idle" || state === "shipped" ? lookOf(t).faint : t.muted)
          .child(name),
      )
      // One that gets nowhere stands out from the times of the others.
      .when(Boolean(end), (el) =>
        el.child(figures(end, TEXT).text_color(end === quiet ? t.foreground : lookOf(t).faint)),
      )
  );
}

// Both, one over the other, `line` high each, where a row has them to itself. Without steps it's the words alone.
export const statusBlock = (t, id, { state, steps, since, began, now }, { width = STATUS_PX, line = 18 } = {}) =>
  v_flex()
    .id(`status-block-${id}`)
    .w(width)
    .flex_none()
    .child(
      h_flex()
        .h(line)
        .items_center()
        .child(statusWords(t, id, { state, steps, since, began }, { width })),
    )
    .when(Boolean(steps), (el) =>
      el.child(
        h_flex()
          .h(line)
          .items_center()
          .child(stepLine(t, id, steps, now, width)),
      ),
    );

// What each step's mark is, by its size's name, and what CI came to where the last one shows it. Only one the work has passed says why, and
// until then it's a step ahead like the rest. CI has the last one's place once the work is live, and before that only where it went wrong, so nothing
// ahead reads as passed.
function marksOf(steps) {
  const bad = badCi(steps),
    checks = bad ? "failed" : steps.some((step) => step.at === "now") ? null : steps.at(-1).ci?.state;
  return {
    bad,
    checks,
    kinds: steps.map(({ at, why }, i) =>
      checks && i === steps.length - 1 ? "ci" : at === "skipped" && !why ? "next" : at,
    ),
  };
}

// The marks on their line, `room` px wide. `now` is how the work stands at its step, by a state's name (stepState in
// work-states.js), which says its color and whether it's a ring or an ×, and none at rest, which is gray. `policy` is how it moves, where something else
// moves with it. `light` false leaves out the light that travels, for a list that draws it over the row itself (stepLight).
export function stepLine(t, id, steps, now, room = ROW_PX, { large = false, policy = MOVES, light = true } = {}) {
  const size = large ? LARGE : SMALL,
    { done, plain, ahead, next, skipped } = lookOf(t).steps,
    at = steps.findIndex((step) => step.at === "now"),
    shipped = at < 0,
    on = shipped ? steps.length - 1 : at,
    omitted = (i) => !large && Boolean(steps[i].omit),
    first = steps.findIndex((_, i) => !omitted(i)),
    behind = shipped ? t.finished : done,
    ink = large ? t.popover : t.background;
  const { bad, checks, kinds } = marksOf(steps),
    left = kinds.map((kind, i) => middleOf(i, room, size) - size[kind] / 2),
    right = left.map((x, i) => x + size[kinds[i]]);
  // Another width is another drawing, so the marks don't slide when a panel is resized.
  const name = (what) => `${what}-${room}-${id}`,
    still = isStill(),
    pace = t.motion?.walks?.(name(large ? "large" : "small"), shipped ? "shipped" : on, policy) ?? HELD,
    moves = (el, side) => (still ? el : el.transition(side, pace)),
    icon = (path, color) => svg(path).size(size.icon).flex_none().text_color(color);
  // Green says it's known, so the line out of a hollow one stays gray.
  const unsure = (i) => kinds[i] === "skipped" && !omitted(i);
  // A filled line and a faint one, under the dots. They stop at the ring and at a hollow one, which show what's behind them, and
  // start and end in the middle of a dot. Few pieces, since a list draws this on every row.
  const mid = (i) => middleOf(i, room, size),
    line = (what, from, color) =>
      div()
        .id(name(what))
        .absolute()
        .left(from)
        .top((size.box - LINE) / 2)
        .h(LINE)
        .bg(color);
  // The first one is there at Plan too, 0px long, since only a piece that was there before can grow. The one past a step that has just
  // turned hollow is new, so that one is simply there.
  const stops = steps.map((_, i) => i).filter((i) => i === on || (i > first && i < on && (unsure(i) || unsure(i - 1))));
  const filled = stops.map((stop, k) => {
    const start = k ? stops[k - 1] : first,
      from = kinds[start] === "skipped" ? right[start] : mid(start);
    return moves(
      line(`fill-${steps[start].id}`, from, !shipped && unsure(start) ? plain : behind).w(
        Math.max(0, (kinds[stop] === "done" ? mid(stop) : left[stop]) - from),
      ),
      "width",
    );
  });
  // The next piece waits at the ring with no length, since only one that's already there can grow.
  if (on > 0 && on < steps.length - 1 && unsure(on - 1))
    filled.push(moves(line(`fill-${steps[on].id}`, mid(on), behind).w(0), "width"));
  const marks = steps.map(({ id: step }, i) => {
    // Under the ring its check is there already, unseen, since only a piece that was there before can fade in. While the ring is still on its
    // way the dot it comes to stays, and gives way as it lands.
    const under = kinds[i] === "now",
      walking = pace !== HELD,
      kind = under ? (walking ? "next" : "done") : kinds[i],
      wide = size[kind];
    if (omitted(i)) return null;
    const fade = under
      ? walking
        ? { ...CHECK, delay: (pace.delay ?? 0) + pace.duration / 2 }
        : HELD
      : walking && i <= on
        ? CHECK
        : i === on + 1
          ? HELD
          : null;
    const mark = div()
      .id(`step-${id}-${step}`)
      .absolute()
      .left(mid(i) - wide / 2)
      .top((size.box - wide) / 2)
      .size(wide)
      .rounded_full()
      .when(under || Boolean(fade), (el) => el.opacity(under ? 0 : 1))
      .when(!still && Boolean(fade), (el) => el.transition("opacity", fade));
    if (kind === "ci")
      return mark
        .flex()
        .items_center()
        .justify_center()
        .map((el) => ciMark(t, el, checks, { size, ink, green: behind, plain, icon }));
    return kind === "next"
      ? mark.bg(next)
      : kind === "skipped"
        ? large
          ? mark.child(svg("mods/tc-side/circle-slash.svg").size(wide).text_color(skipped))
          : mark.border_1().border_color(skipped)
        : large
          ? mark.bg(behind).flex().items_center().justify_center().child(icon("mods/tc-side/check-bold.svg", ink))
          : mark.bg(behind);
  });
  // An × is where it went wrong, so one on Shipped leaves the step it's at a plain ring.
  const wrong = now === "wrong" && !bad,
    color = stateColor(t, bad && now === "wrong" ? null : now) ?? t.muted,
    face = () => h_flex().id(`here-${id}-${steps[on].id}`).size_full().items_center().justify_center().rounded_full();
  const here = () =>
      !wrong
        ? face().border(size.edge).border_color(color)
        : face().bg(color).child(icon("mods/tc-side/x-bold.svg", ink)),
    hereWide = wrong ? size.sign : size.now;
  return div()
    .id(`steps-${id}`)
    .relative()
    .w(room)
    .h(size.box)
    .flex_none()
    .children(
      [
        ...filled,
        on < steps.length - 1 &&
          moves(line("ahead", right[on], ahead).right(room - (checks ? left.at(-1) : mid(steps.length - 1))), "left"),
        ...marks,
        !shipped &&
          kinds[on] !== "ci" &&
          moves(
            div()
              .id(name("now"))
              .absolute()
              .left(mid(on) - hereWide / 2)
              .top((size.box - hereWide) / 2)
              .size(hereWide),
            "left",
          ).child(here()),
        light && stepLight(t, id, steps, now, room, { large, policy }),
      ].filter(Boolean),
    );
}

// The light alone, on the place `stepLine` has it, or null where nothing works. Herdr draws what turns over all else, and cheaply only in a panel's own
// view, so a list whose rows are views of their own draws this over each row.
export function stepLight(t, id, steps, now, room = ROW_PX, { large = false, policy = MOVES } = {}) {
  const size = large ? LARGE : SMALL,
    on = steps.findIndex((step) => step.at === "now"),
    last = steps.length - 1;
  if (isStill() || !canTurn(t)) return null;
  // The step's change is the bigger moment, so the light waits for the ring to be there. Asked whatever the state, so work that starts on a new
  // step is known to have come from another.
  const walking = (t.motion?.walks?.(`light-${room}-${id}`, on, policy) ?? HELD) !== HELD;
  if (now !== "working" || on < 0) return null;
  if (walking) {
    t.motion.drawAfter((policy.delay ?? 0) + policy.duration);
    return null;
  }
  // To the next mark that's drawn. On the last step there's none, so it comes in from the one before, if that's drawn.
  const { kinds } = marksOf(steps),
    shown = (i) => large || !steps[i].omit,
    next = steps.findIndex((_, i) => i > on && shown(i)),
    from = on < last ? on : steps.findLastIndex((_, i) => i < on && shown(i)),
    to = on < last ? next : on;
  if (from < 0 || to < 0) return null;
  const left = middleOf(from, room, size) + size[kinds[from]] / 2,
    slot = middleOf(to, room, size) - size[kinds[to]] / 2 - left,
    rim = slot / 2 / HALF_ARC,
    wheel = Math.ceil((2 * rim) / RIM);
  return div()
    .id(`light-${room}-${id}`)
    .absolute()
    .left(left)
    .top((size.box - LINE) / 2)
    .w(slot)
    .h(LINE)
    .overflow_hidden()
    .child(
      svg(WHEEL)
        .absolute()
        .left((slot - wheel) / 2)
        .top(LINE / 2 + rim - wheel / 2)
        .size(wheel)
        .text_color(on < last ? stateColor(t, now) : lookOf(t).steps.glint)
        .spin(TURN),
    );
}

// What CI came to, in the last one's place. Only a failure has a color that's loud. All are full discs but the ring, since nothing
// is known yet while it runs.
function ciMark(t, el, state, { size, ink, green, plain, icon }) {
  if (state === "running")
    return el.child(svg("mods/tc-side/circle-dashed.svg").size(size.ci).flex_none().text_color(green));
  const [sign, color] = { failed: ["x-bold", stateColor(t, "wrong")], unrun: ["minus-bold", plain] }[state] ?? [
    "check-bold",
    green,
  ];
  return el.bg(color).child(icon(`mods/tc-side/${sign}.svg`, ink));
}

// The large ones in a table: every mark is at the left of its column, `column` px wide, and `columnNames` has each name centered
// over it. `each` can add to a step's own place, like a tooltip, since a mark alone is small to point at.
export function stepColumns(t, id, steps, now, column, { tall = LARGE.box, each = null } = {}) {
  return div()
    .relative()
    .w(STEPS.length * column)
    .h(tall)
    .flex_none()
    .child(
      h_flex()
        .h(tall)
        .items_center()
        .child(stepLine(t, id, steps, now, (STEPS.length - 1) * column + LARGE.box, { large: true })),
    )
    .when(Boolean(each), (el) =>
      el.children(
        steps.map((step, i) =>
          each(
            step,
            div()
              .id(`cell-${id}-${step.id}`)
              .absolute()
              .left(i * column)
              .top(0)
              .w(column)
              .h(tall),
          ),
        ),
      ),
    );
}

const NAME = 12;
// A step's name, `middle` px from the left of what holds it.
const named = (name, middle) =>
  h_flex()
    .absolute()
    .top(0)
    .left(middle - 40)
    .w(80)
    .justify_center()
    .whitespace_nowrap()
    .text_size(NAME)
    .child(name);
export const columnNames = (steps, column) =>
  div()
    .relative()
    .w(STEPS.length * column)
    .h(20)
    .flex_none()
    .children(steps.map(({ name }, i) => named(name, i * column + LARGE.box / 2)));

// The large ones with each step's name centered under its mark, in `room` px. The first name and the last end at its edges, so the
// line starts and stops a little inside them. The marks are the same whole px apart in any room, so the last can be up to 3 short of it.
function endsOf(steps, room) {
  const half = (step) => Math.round(textPx(step.name, NAME) / 2),
    left = half(steps[0]) - LARGE.box / 2,
    between = Math.floor((room - left - half(steps.at(-1)) - LARGE.box / 2) / (STEPS.length - 1));
  return { left, long: between * (STEPS.length - 1) + LARGE.box };
}
export function namedSteps(t, id, steps, now, room) {
  const { faint } = lookOf(t),
    { left, long } = endsOf(steps, room);
  return v_flex()
    .id(`named-${id}`)
    .w(room)
    .gap(4)
    .pt(2)
    .child(
      div()
        .pl(left)
        .child(stepLine(t, id, steps, now, long, { large: true })),
    )
    .child(
      div()
        .relative()
        .h(18)
        .children(
          steps.map(({ id: step, name, at }, i) =>
            named(nameOf({ id: step, name, at }), left + middleOf(i, long, LARGE))
              .id(`name-${id}-${step}`)
              .text_color(at === "now" ? t.foreground : at === "done" ? t.muted : faint)
              .when(at === "now", (el) => el.font_medium()),
          ),
        ),
    );
}
