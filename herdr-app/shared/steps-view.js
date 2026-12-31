// The five steps (steps.js) as one drawing wherever they show: five marks on a line, which fills in up to the step the work is at
// and stays faint past it. A step that's done is a filled dot in a quiet green, and one ahead a
// faint small dot, planned or not, so there are always five. The one it's at has the mark of how the work stands (`face`), so nothing beside the steps says it again: a ring that turns
// while it works, one of separate dots while something runs in the background, a red dot while it needs you, a disc with an × where it went wrong and a plain ring at rest. What CI came to is the last one's own mark, once the work is live: a disc with a check in it once it passed, a ring of dots while it
// runs and a dash where GitHub had no machine for it. A bare check there ran on from the line, and the two read as one bent line. Where it failed that's an ×, whatever step the work is at. A step it went past without doing is a hollow dot, so it's never taken for done. A list has them small.
// The hover card and the table on Agents have them large, with a check inside each one that's done, a slash through one it skipped, and each one's name with it. Only the size and
// the room between them differ, so marks learned in one place read the same in the next. When the work moves on under your eyes, the ring slides to
// its new step once the last one has its check, and the line fills in behind it. While an agent works that ring turns (stepRing). Any other time it's simply there (`walks` in motion.js). The colors are the look's (look.js).

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { figures } from "./figures.js";
import { clock, day } from "./format.js";
import { textPx } from "./lines.js";
import { TEXT, lookOf, textStyle, typeSize } from "./look.js";
import { HELD, isStill } from "./motion.js";
import { STEPS, badCi, nameOf, whereOf } from "./steps.js";
import { LIVE, canTurn, stateColor, stateMark, stateName, stateWords, turningRing } from "./work-states.js";

// How wide each mark is, in even px so none is blurred: `box` holds the largest, `edge` is the ring's own line, `sign` a disc
// with something in it, a little over the small ones' box so that can be read, and `icon` what's in it.
const SMALL = { box: 12, done: 6, now: 12, next: 4, skipped: 6, ci: 12, sign: 12, dot: 10, edge: 2, icon: 10 };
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
  dot: 14,
};
const LINE = 2;
// A step that's done first gets its check, and then the ring and the line behind it move on together, slow enough to catch from
// the corner of an eye. `CHECKED_MS` is how long the ring waits for it.
const CHECK = { duration: 160, easing: "ease-out" };
export const CHECKED_MS = 140;
const MOVES = { duration: 320, delay: CHECKED_MS, easing: "ease-out" };

// While an agent works the ring of the step it's at turns, as the mark of one at work does everywhere (work-states.js), and the line stands still: it
// says "here, now" and never how far along it is. A light that ran on to the next step read as progress nobody had measured (Tommy, 12/26).

// The room a row gives its five: ROW_PX at the end of an agent's name in the sidebar, and STATUS_PX under its status in words on Agents. All leave whole px between marks.
// STATUS_PX holds the longest status with the longest time, "Waiting for CI 12:47am". The name comes first, so where it would have
// less than NAME_PX the status has less: enough for "Needs you 12:47am", then for "Finished 12:47am".
export const STATUS_PX = 164,
  ROW_PX = 72;
const LESS = [STATUS_PX, 148, 132],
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
// This goes over the steps or beside them, where there's room, and it reads without color. `width` is what it takes. `mark` false is for words whose
// steps stand right by them, since those have the state's mark: one agent has one ring in any one view.
const MARK = 14,
  APART = 4;
export function statusWords(
  t,
  id,
  { state, steps, since = null, began = null, quiet = "" },
  { width = STATUS_PX, now = Date.now(), mark = true, turned = false } = {},
) {
  const byStep = whereIn(steps, state),
    { name, isOn } = byStep ?? { name: stateName(state) ?? "", isOn: false },
    from = isOn ? began : since,
    loud = !byStep && (state === "blocked" || state === "wrong");
  const when = from ? whenOf(from, now) : "",
    lead = mark ? MARK + APART : 0,
    fits = (says) => says && lead + APART + textPx(name, TEXT) + textPx(says, TEXT) <= width,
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
      .when(mark, (el) =>
        el.child(
          h_flex()
            .w(MARK)
            .flex_none()
            .justify_center()
            .children(turned ? [] : [stateMark(t, state)].filter(Boolean)),
        ),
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
export const statusBlock = (
  t,
  id,
  { state, steps, since, began, now },
  { width = STATUS_PX, line = 18, turned = false } = {},
) =>
  v_flex()
    .id(`status-block-${id}`)
    .w(width)
    .flex_none()
    .child(
      h_flex()
        .h(line)
        .items_center()
        .child(statusWords(t, id, { state, steps, since, began }, { width, mark: !steps, turned })),
    )
    .when(Boolean(steps), (el) =>
      el.child(
        h_flex()
          .h(line)
          .items_center()
          .child(stepLine(t, id, steps, now, width, { ring: !turned })),
      ),
    );

// What each step's mark is, by its size's name, which one says how the work stands now (`on`), and what CI came to where the last one shows it.
// Only one the work has passed says why, and until then it's a step ahead like the rest. CI has the last one's place once the work is live, and
// before that only where it went wrong, so nothing ahead reads as passed. With nothing known of CI, live work has a check there. The state itself comes before both: one at work again after it
// shipped, or on the CI that failed, has its ring there, and one that went wrong since its ×, as nothing else in a row says so.
const NOW = new Set(["blocked", "working", "waiting"]);
function marksOf(steps, now = null) {
  const last = steps.length - 1,
    at = steps.findIndex((step) => step.at === "now"),
    on = at < 0 ? last : at,
    bad = badCi(steps),
    came = bad ? "failed" : at >= 0 ? null : steps[last].ci?.state,
    speaks = on === last && (NOW.has(now) || (at < 0 && (now === "wrong" ? !bad : !came))),
    checks = speaks ? null : came;
  return {
    bad,
    checks,
    on,
    isHere: speaks || (at >= 0 && !(checks && on === last)),
    kinds: steps.map(({ at, why }, i) =>
      checks && i === last ? "ci" : speaks && i === last ? "now" : at === "skipped" && !why ? "next" : at,
    ),
  };
}

// How the work stands, as the mark of the step it's at: a red dot while it needs you, a ring of dots while something runs in the background, a disc
// with an × or a check. Null for what's a ring of its own, turning or at rest.
function face(t, now, size, ink) {
  const disc = (icon, color) =>
    h_flex()
      .size(size.sign)
      .flex_none()
      .items_center()
      .justify_center()
      .rounded_full()
      .bg(color)
      .child(svg(`mods/tc-side/${icon}.svg`).size(size.icon).flex_none().text_color(ink));
  return (
    {
      blocked: () => div().size(size.dot).flex_none().rounded_full().bg(stateColor(t, now)),
      waiting: () => svg("mods/tc-side/circle-dots.svg").size(size.now).flex_none().text_color(stateColor(t, now)),
      wrong: () => disc("x-bold", stateColor(t, now)),
      done: () => disc("check-bold", t.finished),
    }[now]?.() ?? null
  );
}

// The marks on their line, `room` px wide. `now` is how the work stands at its step, by a state's name (stepState in
// work-states.js), which says its color and whether it's a ring or an ×, and none at rest, which is gray. `policy` is how it moves, where something else
// moves with it. `ring` false leaves the place of the ring that turns empty, for a list that draws it over the row itself (stepRing).
export function stepLine(t, id, steps, now, room = ROW_PX, { large = false, policy = MOVES, ring = true } = {}) {
  const size = large ? LARGE : SMALL,
    { done, plain, ahead, next, skipped } = lookOf(t).steps,
    shipped = !steps.some((step) => step.at === "now"),
    behind = shipped ? t.finished : done,
    ink = large ? t.popover : t.background;
  const { bad, checks, kinds, on, isHere } = marksOf(steps, now),
    left = kinds.map((kind, i) => middleOf(i, room, size) - size[kind] / 2),
    right = left.map((x, i) => x + size[kinds[i]]);
  // Another width is another drawing, so the marks don't slide when a panel is resized.
  const name = (what) => `${what}-${room}-${id}`,
    still = isStill(),
    pace = t.motion?.walks?.(name(large ? "large" : "small"), shipped ? "shipped" : on, policy) ?? HELD,
    moves = (el, side) => (still ? el : el.transition(side, pace)),
    icon = (path, color) => svg(path).size(size.icon).flex_none().text_color(color);
  // Green says it's known, so the line out of a hollow one stays gray.
  const unsure = (i) => kinds[i] === "skipped";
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
  const stops = steps.map((_, i) => i).filter((i) => i === on || (i > 0 && i < on && (unsure(i) || unsure(i - 1))));
  const filled = stops.map((stop, k) => {
    const start = k ? stops[k - 1] : 0,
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
        .map((el) => ciMark(t, el, checks, { size, ink, green: behind, plain, icon, quiet: steps.at(-1).ci?.quiet }));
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
  // Where it can't turn it's its state's ring all the same, holding still (work-states.js).
  const stands = bad && now === "wrong" ? null : (now ?? (shipped ? "done" : null)),
    turnsHere = !still && (canTurn(t) || !ring),
    color = stands === "done" ? t.finished : (stateColor(t, stands) ?? t.muted),
    sign =
      now === "working" && isHere && !turnsHere
        ? turningRing(color, size.now, true)
        : stands === "done" && !shipped
          ? null
          : face(t, stands, size, ink);
  // It slides as a plain ring and turns once it's there, which takes one more draw.
  const works = now === "working" && isHere && !still,
    byList = works && !ring && pace === HELD,
    own = ring && stepRing(t, id, steps, now, room, { large, policy });
  if (works && !ring && !byList) t.motion.drawAfter((pace.delay ?? 0) + pace.duration);
  const here = () =>
    h_flex()
      .id(`here-${id}-${steps[on].id}`)
      .size_full()
      .items_center()
      .justify_center()
      .rounded_full()
      .map((el) => (sign ? el.child(sign) : el.border(size.edge).border_color(color)));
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
        isHere &&
          !own &&
          !byList &&
          moves(
            div()
              .id(name("now"))
              .absolute()
              .left(mid(on) - size.now / 2)
              .top((size.box - size.now) / 2)
              .size(size.now),
            "left",
          ).child(here()),
        own,
      ].filter(Boolean),
    );
}

// Where `stepLine` has the ring that turns, as { x, px }, its middle from the line's left and how wide it is, or null while nothing turns there.
export function ringAt(t, id, steps, now, room = ROW_PX, { large = false, policy = MOVES } = {}) {
  const size = large ? LARGE : SMALL,
    { on, isHere } = marksOf(steps, now),
    shipped = !steps.some((step) => step.at === "now");
  if (isStill()) return null;
  // Asked whatever the state, so work that starts on a new step is known to have come from another. Meanwhile the row's own ring slides there.
  const walking = (t.motion?.walks?.(`turns-${room}-${id}`, shipped ? "shipped" : on, policy) ?? HELD) !== HELD;
  if (now !== "working" || !isHere) return null;
  if (walking) {
    t.motion.drawAfter((policy.delay ?? 0) + policy.duration);
    return null;
  }
  return { x: middleOf(on, room, size), px: size.now, top: (size.box - size.now) / 2 };
}

// The ring that turns, alone on the place `stepLine` has it, or null where nothing works. Herdr turns one cheaply only in a panel's own view, so a
// list whose rows are views of their own draws this over each row. `held` is the ring as it stands while rows pass each other.
export function stepRing(t, id, steps, now, room = ROW_PX, { large = false, policy = MOVES, held = false } = {}) {
  if (!canTurn(t)) return null;
  const at = ringAt(t, id, steps, now, room, { large, policy });
  return (
    at &&
    div()
      .id(`turns-${room}-${id}`)
      .absolute()
      .left(at.x - at.px / 2)
      .top(at.top)
      .child(turningRing(stateColor(t, now), at.px, held))
  );
}

// The right end of an agent's first line: its five steps in `room` px, or with none known its state's mark alone, where the last of the five would be.
// That's all it takes then, so the name has the rest. Steps that turn up later move no mark. It has one ring at most, and no word beside it: the step's
// name and since when are on the card. `state` is how the row stands and `now` how its work does (stepState). `ring` is as stepLine's.
export const endPx = (steps, room = ROW_PX) => (steps && room >= ROW_PX ? room : SMALL.box);
export function rowEnd(t, id, { state, steps = null, now = null }, { room = ROW_PX, ring = true } = {}) {
  if (endPx(steps, room) > SMALL.box) return stepLine(t, id, steps, now, room, { ring });
  const mark = state === "working" && !ring ? null : stateMark(t, state, isStill());
  return h_flex()
    .id(`state-${id}`)
    .relative()
    .size(SMALL.box)
    .flex_none()
    .items_center()
    .justify_center()
    .children(mark ? [mark] : []);
}
// The ring that turns in it, for a list that draws it over the row (stepRing), or null.
export function rowRing(t, id, { state, steps = null, now = null }, { room = ROW_PX, held = false } = {}) {
  if (steps && room >= ROW_PX) return stepRing(t, id, steps, now, room, { held });
  return state === "working"
    ? div()
        .absolute()
        .right(0)
        .top(0)
        .child(stateMark(t, state, isStill() || held))
    : null;
}
// How far its state's mark is from its right edge, middle to edge.
export const markFrom = (steps, now, room = ROW_PX) =>
  steps && room >= ROW_PX ? room - middleOf(marksOf(steps, now).on, room) : SMALL.box / 2;

// What CI came to, in the last one's place. Only a failure has a color that's loud. All are full discs but the ring, since nothing
// is known yet while it runs.
function ciMark(t, el, state, { size, ink, green, plain, icon, quiet }) {
  if (state === "running")
    return el.child(svg("mods/tc-side/circle-dots.svg").size(size.ci).flex_none().text_color(green));
  const [sign, color] = { failed: ["x-bold", quiet ? t.muted : stateColor(t, "wrong")], unrun: ["minus-bold", plain] }[
    state
  ] ?? ["check-bold", green];
  return el.bg(color).child(icon(`mods/tc-side/${sign}.svg`, ink));
}

export const columnsRoom = (column) => (STEPS.length - 1) * column + LARGE.box;
// The large ones in a table: every mark is at the left of its column, `column` px wide, and `columnNames` has each name centered
// over it. `each` can add to a step's own place, like a tooltip, since a mark alone is small to point at.
export function stepColumns(t, id, steps, now, column, { tall = LARGE.box, each = null, turned = false } = {}) {
  return div()
    .relative()
    .w(STEPS.length * column)
    .h(tall)
    .flex_none()
    .child(
      h_flex()
        .h(tall)
        .items_center()
        .child(stepLine(t, id, steps, now, columnsRoom(column), { large: true, ring: !turned })),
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

const NAME = typeSize.small;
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
              .when(at === "now", textStyle.label),
          ),
        ),
    );
}
