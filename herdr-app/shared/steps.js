// The five steps work goes through, the same five everywhere: the sidebar's rows, its hover card, and HQ's
// status (the `hq` skill's status.md, which steps.test.mjs holds to these names). No Herdr imports, so
// Node can test it.

import { clock, day } from "./format.js";

// `none` is why a step is skipped: nothing says it happened, which isn't proof that it didn't.
export const STEPS = [
  { id: "plan", name: "Plan", none: "no plan file" },
  { id: "build", name: "Build", none: "no change recorded" },
  { id: "review", name: "Review", none: "none recorded" },
  { id: "uat", name: "UAT", none: "not recorded" },
  { id: "shipped", name: "Shipped", none: "not pushed" },
];
const indexOf = new Map(STEPS.map(({ id }, i) => [id, i]));
// CI is no step: work has shipped once it's pushed and live, and what GitHub's checks came to is said on Shipped, as `ci` there,
// { state, says, url }. This is whether that went wrong.
export const badCi = (steps) => ["failed", "stopped"].includes(steps.at(-1).ci?.state);

// The terminal label a session, or HQ for it, sets to say where its work is: `tc.step=review`. The ones
// before the last are done, as in `tc.step=plan,build,review`. CI was a step of its own until 12/23, so one at `ci` is at Shipped,
// and one past it had nothing more to say of it than GitHub does.
export const STEP_LABEL = "tc.step";
export function labelled(value) {
  const said = String(value ?? "")
      .toLowerCase()
      .split(",")
      .map((id) => id.trim())
      .filter((id) => id === "ci" || indexOf.has(id)),
    ids = said.filter((id, i) => id !== "ci" || i === said.length - 1);
  return ids.length ? { now: ids.at(-1) === "ci" ? "shipped" : ids.at(-1), done: ids.slice(0, -1) } : null;
}

export const laterOf = (a, b) => (indexOf.get(b) > indexOf.get(a) ? b : a);

// The five for one piece of work: { id, name, at, why }. `at` is "done", "now", "next" or "skipped", and `why` is
// there for a skipped one it has passed; one still ahead that nothing asks for has none. `now` is
// the step it's at, or null once it shipped. `done` are the steps something says are behind it, and
// `expected` those still sure to come. `ci` goes on the last one, where it's known. A step nothing speaks for is skipped, wherever it
// stands, so it can't be taken for done. All five are there on every row, so a skipped one looks the same in each.
export function stepsOf({ now, done = [], expected = [], ci = null }) {
  const at = now == null ? STEPS.length : indexOf.get(now);
  const steps = STEPS.map(({ id, name, none }, i) => {
    if (i === at) return { id, name, at: "now" };
    if (done.includes(id) || (now == null && id === "shipped")) return { id, name, at: "done" };
    // Work that isn't there yet still has to be built and shipped. A review or a try by hand may not be coming.
    if (i > at && (expected.includes(id) || ["build", "shipped"].includes(id))) return { id, name, at: "next" };
    return { id, name, at: "skipped", why: i > at ? "" : none };
  });
  if (ci) Object.assign(steps.at(-1), { ci });
  return steps;
}

// A step's name as the work stands: at the last one it's "To ship", since "Shipped" would say it has.
export const nameOf = ({ id, name, at }) => (at === "now" && id === "shipped" ? "To ship" : name);
// Where the work is, in words: { name: "Review", isOn: true }. `isOn` says it's at that step, so a list can say since when. Work that's live or
// only waits to go out isn't: there a list says when that began.
export function whereOf(steps) {
  const at = steps.findIndex((step) => step.at === "now"),
    last = steps.length - 1;
  if (at === last && steps[last].ci?.state === "running") return { name: "Waiting for CI", isOn: false };
  return at < 0 ? { name: STEPS[last].name, isOn: false } : { name: nameOf(steps[at]), isOn: at < last };
}

// Since when it's at a step, in words: the clock for half a day, past midnight too, and then the day. Not for the last one: it's only at that while it
// waits to be merged, which its state says.
export const WORKED_ON = new Map(STEPS.slice(0, -1).map(({ id, name }) => [id, name]));
const CLOCK_MS = 12 * 3_600_000;
export const sinceSaid = (step, began, now = Date.now()) =>
  began && WORKED_ON.has(step)
    ? `${WORKED_ON.get(step)} since ${now - began < CLOCK_MS ? clock(began) : day(began, { now, within: true })}`
    : null;
