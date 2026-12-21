// The six steps work goes through, the same six everywhere: the sidebar's bars, its hover card, and HQ's
// status (the `hq` skill's status.md, which steps.test.mjs holds to these names). No Herdr imports, so
// Node can test it.

// `none` is why a step is skipped: nothing says it happened, which isn't proof that it didn't.
export const STEPS = [
  { id: "plan", name: "Plan", none: "no plan file" },
  { id: "build", name: "Build", none: "no change recorded" },
  { id: "ci", name: "CI", none: "no passing run" },
  { id: "review", name: "Review", none: "none recorded" },
  { id: "uat", name: "UAT", none: "not recorded" },
  { id: "shipped", name: "Shipped", none: "not pushed" },
];
const indexOf = new Map(STEPS.map(({ id }, i) => [id, i]));

// The terminal label a session, or HQ for it, sets to say where its work is: `tc.step=review`. The ones
// before the last are done, as in `tc.step=plan,build,review`.
export const STEP_LABEL = "tc.step";
export function labelled(value) {
  const ids = String(value ?? "").toLowerCase().split(",").map((id) => id.trim()).filter((id) => indexOf.has(id));
  return ids.length ? { now: ids.at(-1), done: ids.slice(0, -1) } : null;
}

export const laterOf = (a, b) => (indexOf.get(b) > indexOf.get(a) ? b : a);

// The six for one piece of work: { id, name, at, why }. `at` is "done", "now", "next" or "skipped", and `why` is
// there for a skipped one it has passed; one still ahead that nothing asks for has none. `now` is
// the step it's at, or null once it shipped. `done` are the steps something says are behind it, and
// `expected` those still sure to come. A step nothing speaks for is skipped, wherever it stands, so it can't be
// taken for done.
export function stepsOf({ now, done = [], expected = [] }) {
  const at = now == null ? STEPS.length : indexOf.get(now);
  return STEPS.map(({ id, name, none }, i) => {
    if (i === at) return { id, name, at: "now" };
    if (done.includes(id) || (now == null && id === "shipped")) return { id, name, at: "done" };
    // Work that isn't there yet still has to be built, checked and shipped. A review or a try by hand may not be coming.
    if (i > at && (expected.includes(id) || ["build", "ci", "shipped"].includes(id))) return { id, name, at: "next" };
    return { id, name, at: "skipped", why: i > at ? "" : none };
  });
}

// Where the work is, in words: { name: "Review", count: "4 of 6" }. At the last step it's "To ship", since "Shipped" would
// say it has, and "6 of 6" would too, so neither that nor live work has a count.
export function whereOf(steps) {
  const at = steps.findIndex((step) => step.at === "now"), last = steps.length - 1;
  return at < 0 ? { name: STEPS[last].name, count: "" } : at === last ? { name: "To ship", count: "" } : { name: steps[at].name, count: `${at + 1} of ${steps.length}` };
}

// Why the hollow ones are hollow, a line each: "Plan skipped: no plan file", then "No review or UAT planned".
export function gapsOf(steps) {
  const gaps = steps.filter(({ at }) => at === "skipped"), ahead = gaps.filter(({ why }) => !why).map(({ name }) => (name === name.toUpperCase() ? name : name.toLowerCase()));
  return [...gaps.filter(({ why }) => why).map(({ name, why }) => `${name} skipped: ${why}`), ...(ahead.length ? [`No ${ahead.join(" or ")} planned`] : [])];
}
