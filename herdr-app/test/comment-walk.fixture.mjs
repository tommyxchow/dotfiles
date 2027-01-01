// The walk of comment-saves-walk.test.mjs and comment-saves-walk-2.test.mjs, which says what it is.
import assert from "node:assert/strict";
import { test } from "node:test";
import { describeStep, kinds, replay } from "./comment-saves.fixture.mjs";

// WALK_DEPTH=5 WALK_PART=1/8 through 8/8 split the same tree across processes.
// WALK_MS instead keeps expanding all starting cases in breadth-first order
// until there are no new states or the time budget runs out.
// WALK_TRACE=1 prints each mismatch as JSON. Stop at the first mismatch on
// a path and count a sequence once even when two checks disagree.
// Stop on both sides of every write, including a second stop before retry.
// At a repeated state only a shorter path can uncover more continuations.
// `half` is the part of the tree to walk unless WALK_PART names one: each of the two test files takes its own.
export const walkComments = (half) =>
  test("walk comment actions and stop each write", async (t) => {
    // Both histories need more steps than the default depth. Check every
    // intermediate state as well as the final Send.
    const [part, total] = (process.env.WALK_PART ?? half).split("/").map(Number);
    const a = (action) => ({ action, who: 0 });
    const check = (kind, count, path) => {
      const { faults } = replay(kind, count, path, () => {});
      assert.deepEqual(faults, [], path.map(describeStep).join(", "));
    };
    // Once is enough for these, so only the first part has them.
    if (part === 1) {
      check("saved", 1, ["queue", "remove", "late", "undo"].map(a));
      const twice = [
        { action: "open", who: 1 },
        a("remove"),
        { action: "type", who: 1, words: "Second window", beforeRedraw: true },
        a("remove"),
        a("undo"),
        a("undo"), // The older Undo waits while the new draft stands.
        a("open"),
        a("cancel"),
        a("undo"),
        a("restart"),
        a("open"), // The page that loads last has the box.
        a("cancel"),
      ];
      check("editing", 2, twice);
      for (const [index, step] of twice.entries())
        if (step.action === "remove" || step.action === "undo")
          for (const stop of ["before", "after"]) check("editing", 2, twice.with(index, { ...step, stop, nth: 1 }));
    }
    const budget = Number(process.env.WALK_MS),
      deadline = budget ? performance.now() + budget : Infinity,
      depth = budget ? Infinity : Number(process.env.WALK_DEPTH ?? 3);
    const examples = new Map(),
      queue = [];
    let roots = 0,
      reached = 0,
      states = 0,
      paths = 0,
      stops = 0,
      failures = 0;
    for (const count of [1, 2])
      for (const kind of kinds) {
        const visited = new Set();
        function walk(steps, cut) {
          const { choices, faults, writes, state } = replay(kind, count, steps, null, steps.length === depth);
          if (steps.length) {
            paths++;
            if (cut) stops++;
            if (faults.length) {
              failures++;
              if (process.env.WALK_TRACE === "1") console.log(JSON.stringify({ kind, count, steps, faults }));
              const label = `${kind} ${count}: ${steps.map(describeStep).join(", ")}: ${faults.join("; ")}`,
                reason = [kind, faults[0].split(" ")[0], steps.find((s) => s.stop)?.action, steps.at(-1).action].join(
                  "/",
                );
              if (!examples.has(reason) || examples.get(reason).length > label.length) examples.set(reason, label);
            }
            if (cut < 2 && !steps.at(-1).stop)
              for (let nth = 1; nth <= writes; nth++)
                for (const stop of ["before", "after"])
                  walk([...steps.slice(0, -1), { ...steps.at(-1), stop, nth }], cut + 1);
          }
          if (steps.length === depth || faults.length) return;
          const key = cut + state;
          if (visited.has(key)) return;
          visited.add(key);
          queue.push({ steps, cut, choices, walk });
        }
        walk([], 0);
      }
    for (const { steps, cut, choices, walk } of queue) {
      if (performance.now() >= deadline) break;
      // The pages of a replay are only let go once the script rests, since each was in a list of weak references (one-box.js).
      await new Promise((rests) => setImmediate(rests));
      states++;
      for (const choice of choices) {
        if (!steps.length && roots++ % total !== part - 1) continue;
        reached = steps.length + 1;
        walk([...steps, choice], cut);
      }
    }
    t.diagnostic(
      `depth ${reached}${states < queue.length ? " (partial)" : ""}, part ${part}/${total}: ${paths} sequences, ${stops} interrupted, ${states} states expanded, ${failures} failures`,
    );
    assert.equal(failures, 0, [...examples.values()].join("\n"));
  });
