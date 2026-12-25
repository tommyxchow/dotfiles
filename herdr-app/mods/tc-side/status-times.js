// Since when each session stands as it does, and how long it worked for that. Herdr says when a session began to work, stopped or came to a
// prompt, whether or not anyone looked. What a row says beyond that, like "Waiting" for CI or "Needs you" for a question in a doc, is known only
// from looking, so where nobody did for a while that time is left out, never guessed.

// `was` is what was kept of a session: { s, at, turn }, its status, with `idle` for done, and when it came to that, with `late` on a time
// that could be sooner, and `worked`: how long it was at work since it last rested, before this, or null where that isn't known.
// `is` is how it stands now: { status, own, stopped, turn, born, unsure }. `own` is since when, by Herdr, where that's the status Herdr has
// for it too, `stopped` when it last stopped, or null while it's at work, and `unsure` says the status can have been so before this look.
// `gap` says nobody looked for a while. Gives what to keep, or null where that stays as it is.
export function standsSince(was, { status, own = null, stopped = null, turn = 0, born = 0, unsure = false }, now, gap) {
  const s = status === "done" ? "idle" : status;
  if (was && !(was.at >= born)) was = null; // Another session had this address.
  const entry = (at, { late = false, worked = undefined } = {}) => ({
    s,
    at,
    turn,
    ...(late && { late }),
    ...(worked !== undefined && { worked }),
  });
  if (was?.s !== s) {
    // Herdr counts a wait for a command of its own as work, so back from one it began just now.
    const isBack = s === "working" && was?.s === "waiting" && !gap,
      at = own === null || isBack ? now : Math.min(own, now);
    return entry(at, { late: own === null && (gap || unsure), worked: workedBy(was, s, stopped ?? now, gap) });
  }
  const isNew = own !== null && own > was.at,
    moved = turn !== was.turn;
  if (s === "working") {
    // In the same turn it only stopped at a prompt, let through before anyone looked, and goes on with what it was at.
    if (isNew) return entry(own, { worked: gap ? null : moved ? 0 : workedBy(was, "waiting", own, gap) });
    return gap && was.worked !== null ? { ...was, turn, worked: null } : moved ? { ...was, turn } : null; // It can have slept with the computer.
  }
  if (!moved) return null; // It did nothing, so it stands as it did, also after a gap.
  // A turn too short to be seen, or one nobody was there for.
  if (isNew) return entry(own, { worked: null });
  return gap && own === null ? entry(was.at, { late: true, worked: null }) : { ...was, turn };
}
// How long it had worked by `end`, as it goes from `was` to the status `s`.
function workedBy(was, s, end, gap) {
  if (s === "working" && (!was || was.s === "idle")) return gap ? null : 0;
  if (!was || gap) return null;
  if (was.s === "idle") return s === "idle" ? undefined : 0;
  if (was.s !== "working") return was.worked ?? null;
  return was.late || typeof was.worked !== "number" ? null : was.worked + Math.max(0, end - was.at);
}
