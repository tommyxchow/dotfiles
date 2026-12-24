import assert from "node:assert/strict";

// Runs `work` until one run takes under `ms`, five times at most, and gives back what it returned. One run proves little,
// since a busy machine can stop it for longer than the work takes. Work that really got slow is slow every time.
export function under(ms, work, says = "it") {
  const took = [];
  while (took.length < 5) {
    const from = performance.now(),
      result = work();
    took.push(Math.round(performance.now() - from));
    if (took.at(-1) < ms) return result;
  }
  assert.fail(`${says} took ${took.join(", ")} ms, over ${ms} each time`);
}
