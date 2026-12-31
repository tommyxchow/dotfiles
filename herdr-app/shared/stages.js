// Where the work of a doc stands, for the word beside its kind in Docs: building, in testing, in review or merged. The kind says what a doc is
// and stays, and this changes with its pull request. The sidebar knows both the doc a session is on and the work in its folder, so it
// works this out (tc-side/work.js) and Docs only draws it. No Herdr imports, so Node can test it.

// { [the doc's path]: the id of its stage }, told by the sidebar.
export const STAGES = "tc.stages";
const SAYS = { building: "Building", testing: "In testing", review: "In review", merged: "Merged" };
export const stageSays = (id) => SAYS[id] ?? null;

const MOST = 400; // Docs whose pull request is kept, the last ones first to stay.
const pullOf = (row) => [row, ...(row?.also ?? [])].find((one) => one?.number && one.url);

// Which pull request each doc's work is in, since a session closes long before anyone looks for that: a Map by path of { url, stands }, from
// what it was and `works`, { path, row } for each session with a doc now. `standsOf` says how one stands, as testing, review, merged or closed,
// or null where nothing is known now, and then it stays what it was. One that belongs to a doc stays its own, since a session can start on
// another doc before it leaves that branch. With two for one doc, the first stays till its session goes or it merges. The same Map where nothing changed.
export function pullsOf(was, works, standsOf) {
  const now = new Map(was),
    goesOn = (stands) => ["testing", "review"].includes(stands),
    theirs = new Set([...was.values()].map(({ url }) => url)),
    here = Map.groupBy(
      works.flatMap(({ path, row }) => (pullOf(row) ? [{ path, url: pullOf(row).url }] : [])),
      ({ path }) => path,
    );
  for (const [path, one] of now) {
    const stands = standsOf(one.url) ?? one.stands;
    if (stands !== one.stands) now.set(path, { ...one, stands });
  }
  for (const [path, pulls] of here) {
    const had = now.get(path);
    if (goesOn(had?.stands) && pulls.some(({ url }) => url === had.url)) continue;
    // Only one that's open, or two that are over would take turns.
    const next = pulls.find(({ url }) => !theirs.has(url) && goesOn(standsOf(url)));
    if (!next) continue;
    now.delete(path); // Last, so the oldest go first.
    now.set(path, { url: next.url, stands: standsOf(next.url) });
    theirs.add(next.url);
  }
  const kept = [...now].slice(-MOST);
  return kept.length === was.size && kept.every(([path, one]) => was.get(path) === one) ? was : new Map(kept);
}

// The stage of each, by its path. One that was closed has none. Work with no pull request yet is being built, also on a doc whose last one is over.
export function stagesOf(pulls, works) {
  const stages = {};
  for (const [path, { stands }] of pulls) if (stands && stands !== "closed") stages[path] = stands;
  for (const { path, row } of works)
    if (
      !["testing", "review"].includes(stages[path]) &&
      row &&
      !pullOf(row) &&
      [row, ...row.also].some(({ state }) => ["lines", "push"].includes(state))
    )
      stages[path] = "building";
  return stages;
}
