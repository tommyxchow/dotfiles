// Puts words in a session's terminal and presses Enter, for every Send of ours.
//
// herdr-core holds them while it takes the session's box for one with a draft in it, up to a minute after the last key there,
// and as long again after each more. It goes by the keys alone, so a box emptied with Esc or Ctrl+W waits like a full one.
// Herdr's own `hc()` stops after 30 seconds, and what it was still holding then never goes. So this one waits as long as
// Herdr lets a command run.

import { exec, hc } from "herdr";
import { sendFailure } from "./send.js";

const LONGEST_MS = 600_000;

// What you send looks sent from the press. One that has been on its way for LATE_MS says that instead: a box that was emptied by
// hand holds it for three seconds, so one that's later than that waits for something.
export const LATE_MS = 4000;
export const isLate = (since) => Boolean(since) && Date.now() - since >= LATE_MS;
// `which` is what waits, where nothing beside it says so.
export const waitsIn = (name, which = null, one = true) =>
  `${which ? `${which} ${one ? "waits" : "wait"}` : "Waiting"} for your draft in ${name}`;
// What ends it. A box emptied with Esc or Ctrl+W can't be told from one with a draft, and herdr-core pastes after a draft that's a minute old.
export const heldTip = (one = true) =>
  `${one ? "It goes" : "They go"} once you send or clear what you typed there. After a minute without a key ${one ? "it goes" : "they go"} in behind your draft, and both are sent.`;

// Why what Docs was sending when it closed is back, for a few that ended the same way: each is { to, maybe }, `maybe` for one that may
// have arrived all the same, which nothing here can tell.
export function lostSays(ones) {
  const [{ to, maybe }] = ones,
    it = ones.length === 1;
  return maybe
    ? `${to} may have ${it ? "this" : "these"} already: Docs closed while ${it ? "it was" : "they were"} sending. Look there before you send again.`
    : `Couldn't send to ${to}: Docs closed before ${it ? "its" : "their"} turn came. What you sent is still here.`;
}

// Gives up with an error that says why, in words to put after "Couldn't send to HQ:".
export async function deliver(address, words) {
  const args = ["send", address, words],
    began = Date.now();
  let result;
  try {
    result = await exec("hc", args, { timeout: LONGEST_MS });
  } catch (e) {
    if (Date.now() - began >= LONGEST_MS)
      throw new Error("words of yours were waiting there for ten minutes. Send or clear those, then send again");
    // It rejects this soon only when it couldn't start, like where the shell's path lacks hc, so nothing went.
    result = await hc(args);
  }
  if (result.code !== 0) throw new Error(sendFailure(result));
}
