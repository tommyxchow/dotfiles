// Puts words in a session's terminal and presses Enter, for every Send of ours.
//
// herdr-core holds them while it takes the session's box for one with a draft in it, but only for a minute after the last key
// there. Then it pastes them behind the draft and sends both. It also goes by the keys alone, so a box emptied with Esc or Ctrl+W
// waits like a full one. So this looks in the box first: what a draft holds up waits here, and only an empty box gets it.

import { exec, hc, run, shared } from "herdr";
import { setShared, terminals } from "./one-read.js";
import { textButton } from "./buttons.js";
import { textPx } from "./lines.js";
import { TEXT } from "./look.js";
import { keyless, sendFailure } from "./send.js";
import { tipOn } from "./tip.js";
import { helper, machineOf, onIts } from "./where.js";

const LONGEST_MS = 600_000;

// What you send looks sent from the press. One that has been on its way for LATE_MS says that, in one quiet line. Time alone
// doesn't say why, since a busy computer is as slow as a draft, so only `isHeld` says it waits for one.
export const LATE_MS = 4000;
export const isLate = (since) => Boolean(since) && Date.now() - since >= LATE_MS;

// The sessions with a send held up by words that were seen in their box, by address. Shared, since the Inbox, Docs and Changes
// can each show a send another one made.
const DRAFTS = "tc.send.drafts";
const noteDraft = (address, at) => {
  // Every one of ours in the window draws again for it, so one still there is noted anew only now and then.
  const { [address]: was = 0, ...rest } = shared(DRAFTS) ?? {};
  if (at ? at - was > LONGEST_MS / 2 : was) setShared(DRAFTS, at ? { ...rest, [address]: at } : rest);
};
const hasDraft = (address) => Date.now() - (shared(DRAFTS)?.[address] ?? 0) < LONGEST_MS;
export const isHeld = (address, since) => isLate(since) && hasDraft(address);

// Past a send's usual second or so, and between one look and the next.
const LOOK_AT_MS = 2000,
  AGAIN_MS = 3000,
  LOOK_MS = 10_000,
  STEP_MS = 250;
// herdr-core never lets go of a draft begun after our look before this, so a send ended by then hasn't gone.
const BEHIND_MS = 40_000;
export const boxOf = async (address) => {
  try {
    const { code, stdout } = await helper("tc-side/finish.mjs", ["box", address], {
      timeout: LOOK_MS,
    });
    return code === 0 ? stdout.trim() : "unknown";
  } catch {
    return "unknown";
  }
};
const sessionAt = (address) => terminals().find((k) => k.address === address);
// Its agent can quit at any time, also while a draft holds words up, and the shell it leaves behind would run them as commands.
// One that has closed is left to `hc`, which says so.
function mustRun(address) {
  const program = sessionAt(address)?.program;
  if (program && !program.agent) throw new Error("no agent is running there any more, only a shell");
}
// An empty box that's still taken for a full one gets Ctrl+U, which clears nothing there and tells herdr-core so. It's pressed
// once, right after the look: `hc keys` would keep it until a pause, and it could then take words typed meanwhile.
async function freeBox(address, isGoing, seen, cx) {
  const turn = sessionAt(address)?.turn;
  let pressed = false;
  await cx.sleep(LOOK_AT_MS);
  while (isGoing()) {
    const box = await boxOf(address),
      session = sessionAt(address);
    if (!isGoing()) return;
    noteDraft(address, box === "draft" ? Date.now() : 0);
    if (box === "draft") {
      pressed = false;
      seen.draft = true;
    }
    // A new turn says it has arrived, before `hc` is done.
    else if (box === "empty" && !pressed && session?.status !== "blocked" && session?.turn === turn) {
      try {
        run("terminal.send_key", { keys: "ctrl-u", terminal: address });
        pressed = true;
      } catch {} // One in no open tab takes no keys, and goes a minute after its last one.
    }
    await cx.sleep(AGAIN_MS);
  }
}
// `which` is what waits, where nothing beside it says so.
export const waitsIn = (name, which = null, one = true) =>
  `${which ? `${which} ${one ? "waits" : "wait"}` : "Waiting"} for your draft in ${name}`;
export const onItsWay = (name) => `Still on its way to ${name}`;
export const heldTip = (one = true) => `${one ? "It goes" : "They go"} once you send or clear what you typed there.`;

// "Send both now", for one that waits. It never happens by itself, since a draft can be half written.
//
// This only ends the draft: the keys go to its end, leave a blank line, and on the empty line under that press Ctrl+U, which
// herdr-core takes for a box that was cleared. `deliver` then sends what it held, which goes in right there with one Enter, so both
// are one message. The space is what Ctrl+U takes away: on a line with nothing on it, it would take the line.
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
    mustRun(address);
    if (terminals().find((k) => k.address === address)?.status === "blocked") throw new Error(BLOCKED);
    const result = await hc(["keys", address, ...keys]);
    if (result.code !== 0) throw new Error(sendFailure(result));
  };
  try {
    await press(TO_END);
    await press(END_DRAFT);
    note(address, { at, ended: true });
  } catch (e) {
    note(address, { at, why: e?.message ?? String(e) });
  }
}
// Why the last press didn't, to say in place of what waits, or null. `name` is whose box it is, where nothing beside it says so.
export const bothFailed = (address, since, name = null) => {
  const why = pressOf(address, since)?.why;
  return why ? `Couldn't send both${name ? ` to ${name}` : ""}: ${why}.` : null;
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
    .map(
      tipOn(t, id, {
        title: "Goes as one message",
        lesson: { name: "send-both", under: "Your draft, a blank line, then this" },
      }),
    );

// Why what Docs was sending when it closed is back, for a few that ended the same way: each is { to, maybe }, `maybe` for one that may
// have arrived all the same, which nothing here can tell. `by` is "sidebar" where that sent them.
export function lostSays(ones) {
  const [{ to, maybe, by }] = ones,
    it = ones.length === 1;
  return maybe
    ? `${to} may have ${it ? "this" : "these"} already: ${by === "sidebar" ? "the sidebar reloaded" : "Docs closed"} while ${it ? "it was" : "they were"} sending. Look there before you send again.`
    : `Couldn't send to ${to}: Docs closed before ${it ? "its" : "their"} turn came. What you sent is still here.`;
}

// Whether a message that a reload cut off has arrived all the same. `hc` goes on without the panel that ran it, up to the limit it was
// given, so only past that does none there mean it never will. `text` is the message, `since` when its Send was pressed, `last` when
// its panel last said it was sending, and `until` when that limit is over where it's a longer one. Where nothing can tell it fails
// with `maybe`, and you're asked.
export const SAID_MS = 25_000; // A panel says it's sending at least this often.
const LOOKS = 3; // One can fail on a busy computer.
export async function hasArrived(address, { text, since, last, until = 0 }, cx) {
  const over = Math.max(until, last + SAID_MS + BEHIND_MS);
  for (let wait = STEP_MS, failed = 0; ;) {
    const isOver = Date.now() >= over;
    let got = null;
    try {
      const { code, stdout } = await helper(
        "tc-side/finish.mjs",
        ["arrived", onIts(address), String(since), keyless(text)],
        { timeout: LOOK_MS, on: machineOf(address) },
      );
      if (code === 0) got = stdout.trim();
    } catch {}
    if (got === "yes") return true;
    if (got === "no" && isOver) return false;
    failed = got ? 0 : failed + 1;
    if (got === "unknown" || failed >= LOOKS)
      throw Object.assign(new Error("nothing here can tell whether it arrived"), { maybe: true });
    wait = Math.min(wait * 2, LOOK_MS);
    await cx.sleep(isOver ? wait : Math.max(0, Math.min(wait, over - Date.now()))); // That can pass during the look, and Herdr takes no wait below 0.
  }
}

// Gives up with an error that says why, in words to put after "Couldn't send to HQ:". `holds` hears when a message that can't be
// stopped sooner is over, for `hasArrived`.
export async function deliver(address, words, cx, holds = null) {
  const began = Date.now(),
    seen = { draft: false }; // Kept for the whole of it: only a box seen empty, or room made under the draft, says it's no longer in the way.
  try {
    for (;;) {
      let box = await boxOf(address);
      // One look can fail on a busy computer. Where there's no box to read, like in another program, it goes as `hc` sends it.
      for (let again = 0; box === "unknown" && again < 2; again++) {
        await cx.sleep(STEP_MS);
        box = await boxOf(address);
      }
      if (box === "draft") seen.draft = true;
      if (box === "empty") seen.draft = false;
      const isReadable = seen.draft || box === "empty";
      if (seen.draft) {
        noteDraft(address, Date.now());
        await draftEnds(address, began, cx);
        seen.draft = false;
      }
      if (!isReadable) holds?.(Date.now() + LONGEST_MS);
      if (await send(address, words, isReadable, seen, cx)) return;
      takeRoom(address, began); // Room made for a send that was stopped is no yes to words typed since.
      if (Date.now() - began >= LONGEST_MS) throw new Error(HELD_TOO_LONG);
    }
  } finally {
    noteDraft(address, 0);
  }
}
// Whether Send both now has made room there. It's for one send, so it isn't taken for the next too.
function takeRoom(address, began) {
  const press = pressOf(address, began);
  if (press?.ended) note(address, { at: press.at });
  return Boolean(press?.ended);
}
// Until the draft there was sent or cleared, or Send both now has made room under it. Only a box seen empty says it's gone: after
// a look that failed `hc` could paste right behind it. A session that has closed is left to `hc`, which says so.
async function draftEnds(address, began, cx) {
  for (let gone = 0; ;) {
    for (let waited = 0; waited < AGAIN_MS; waited += STEP_MS) {
      await cx.sleep(STEP_MS);
      if (takeRoom(address, began)) return;
    }
    if (Date.now() - began >= LONGEST_MS) throw new Error(HELD_TOO_LONG);
    gone = sessionAt(address) ? 0 : gone + 1;
    mustRun(address);
    if (gone > 2 || (await boxOf(address)) === "empty") return;
    noteDraft(address, Date.now()); // Another send there that ended took it away.
  }
}
const HELD_TOO_LONG = "words of yours were waiting there for ten minutes. Send or clear those, then send again";
// Whether a turn that began since is about these words. It can be about another message, which got there while this one never did. So the
// session is looked in for a few seconds, since it's written down there a moment after, and only where it can't be read does a turn say yes.
const WRITTEN_MS = 5000;
async function isInTurn(address, words, since, cx) {
  try {
    return await hasArrived(address, { text: words, since, last: 0, until: Date.now() + WRITTEN_MS }, cx);
  } catch {
    return true;
  }
}
// Whether it went. Where the box can be read it's stopped before herdr-core would paste it behind a draft begun since.
async function send(address, words, isReadable, seen, cx) {
  const args = ["send", address, keyless(words)],
    began = Date.now(),
    timeout = isReadable ? BEHIND_MS : LONGEST_MS,
    turn = sessionAt(address)?.turn;
  mustRun(address);
  let result,
    going = true;
  if (isReadable) cx.spawn((cx) => freeBox(address, () => going, seen, cx));
  try {
    result = await exec("hc", args, { timeout });
  } catch {
    if (Date.now() - began >= timeout) {
      if (!isReadable) throw new Error(HELD_TOO_LONG);
      if (seen.draft || sessionAt(address)?.turn === turn) return false; // A draft held it, so a turn was about something else.
      return isInTurn(address, words, began, cx);
    }
    // It rejects this soon only when it couldn't start, like where the shell's path lacks hc, so nothing went.
    mustRun(address);
    result = await hc(args);
  } finally {
    going = false;
  }
  if (result.code !== 0) throw new Error(sendFailure(result));
  return true;
}
