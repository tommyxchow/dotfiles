// Puts words in a session's terminal and presses Enter, for every Send of ours.
//
// herdr-core holds them while it takes the session's box for one with a draft in it, up to a minute after the last key there,
// and as long again after each more. It goes by the keys alone, so a box emptied with Esc or Ctrl+W waits like a full one.
// Herdr's own `hc()` stops after 30 seconds, and what it was still holding then never goes. So this one waits as long as
// Herdr lets a command run.

import { exec, hc, setShared, shared, terminals } from "herdr";
import { textButton } from "./buttons.js";
import { textPx } from "./lines.js";
import { TEXT } from "./look.js";
import { sendFailure } from "./send.js";
import { tipOn } from "./tip.js";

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

// "Send both now", for one that waits. It never happens by itself, since a draft can be half written.
//
// What waits stays with herdr-core, so nothing can go twice. This only ends the draft: the keys go to its end, leave a blank line, and
// on the empty line under that press Ctrl+U, which herdr-core takes for a box that was cleared. So it pastes what it held right there and
// presses Enter, and both are one message. The space is what Ctrl+U takes away: on a line with nothing on it, it would take the line.
// `end` is for OpenCode and `ctrl+end` for Claude Code, and each does nothing in the other.
const TO_END = ["end", "ctrl+end"],
  END_DRAFT = ["ctrl+j", "ctrl+j", "space", "ctrl+u"];
const BLOCKED = "it's waiting on a prompt. Answer it there first";
// It has arrived well before this, so past it the button is there to press again.
const JOINS_MS = 10_000;
// The last press for each session, by its address: when, and why it didn't work if it didn't. The Inbox, Docs and Changes can all show
// the line for one answer, and each has a copy of this file, so it's where all of them see it. `since` is when what waits was sent: a
// press from before that was for something else.
const PRESSES = "tc.send.both";
const pressOf = (address, since) => {
  const press = shared(PRESSES)?.[address];
  return press && press.at >= since ? press : null;
};
const isJoining = (address, since) => {
  const press = pressOf(address, since);
  return Boolean(press && !press.why && Date.now() - press.at < JOINS_MS);
};
const note = (address, press) => setShared(PRESSES, { ...shared(PRESSES), [address]: press });
export async function sendBoth(address, since) {
  if (isJoining(address, since)) return;
  const at = Date.now();
  note(address, { at });
  // Keys go into a prompt too, where these could answer it. The first two answer nothing, and herdr-core holds them until nobody has
  // typed there for three seconds, so a prompt that came up meanwhile is seen before the rest go.
  const press = async (keys) => {
    if (terminals().find((k) => k.address === address)?.status === "blocked") throw new Error(BLOCKED);
    const result = await hc(["keys", address, ...keys]);
    if (result.code !== 0) throw new Error(sendFailure(result));
  };
  try {
    await press(TO_END);
    await press(END_DRAFT);
  } catch (e) {
    note(address, { at, why: e?.message ?? String(e) });
  }
}
// Why the last press didn't, to say in place of what waits, or null.
export const bothFailed = (address, since) => {
  const why = pressOf(address, since)?.why;
  return why ? `Couldn't send both: ${why}.` : null;
};
const BOTH = "Send both now",
  SENDING_BOTH = "Sending both…";
export const BOTH_PX = Math.ceil(textPx(SENDING_BOTH, TEXT)) + 24;
// The button for it, at the end of the line that says what waits. It keeps its width as its words change.
export const bothButton = (t, id, address, since) =>
  textButton(id, isJoining(address, since) ? SENDING_BOTH : BOTH, t, (cx) =>
    cx.spawn(async (cx) => {
      const sent = sendBoth(address, since);
      cx.notify();
      await sent;
      cx.notify();
    }),
  )
    .w(BOTH_PX)
    .justify_center()
    .map(tipOn(t, id, "One message: your draft, a blank line, then this"));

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
