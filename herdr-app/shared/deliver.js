// Puts words in a session's terminal and presses Enter, for every Send of ours.
//
// herdr-core holds them while it takes the session's box for one with a draft in it, but only for a minute after the last key
// there. Then it pastes them behind the draft and sends both. It also goes by the keys alone, so a box emptied with Esc or Ctrl+W
// waits like a full one, and one whose draft is open in Notepad gets it. So this looks in the box first: only one seen empty gets it, and
// behind anything else, also a look that failed, it waits here.

import { appHome, checking, exec, hc, run, writeTextFile } from "herdr";
import { readdir, unlink } from "fs/promises";
import { claudeSession } from "./claude-session.js";
import { setShared, shared, terminals } from "./one-read.js";
import { textButton } from "./buttons.js";
import { textPx } from "./lines.js";
import { TEXT } from "./look.js";
import { AT_PROMPT, keyless, sendFailure } from "./send.js";
import { tipOn } from "./tip.js";
import { helper, linux, machineOf, onIts } from "./where.js";

const LONGEST_MS = 600_000;
const sendFolder = () => appHome().replace(/\\/g, "/");
// A reload can end the panel before its finally, even before the helper reads the file.
// Allow a full timeout for preparation and another for the helper in any other window.
export async function clearOldSends(cx = null) {
  try {
    if (checking()) return;
    // On the reload that interrupted a write its file is still new. Look once more after it ages out.
    cx?.timer.after(2 * LONGEST_MS, () => clearOldSends());
    const folder = sendFolder(),
      before = Date.now() - 2 * LONGEST_MS;
    for (const name of await readdir(folder)) {
      const match = /^send-(\d+)-[a-z0-9]+\.txt$/.exec(name);
      if (match && Number(match[1]) <= before) await unlink(`${folder}/${name}`).catch(() => {});
    }
  } catch {} // A private window can write here but can't always list the folder, and with its memory full Herdr can stop any of it.
}

// Windows limits the whole command to 32K UTF-16 units, including escaping quotes and backslashes.
const needsFile = (text) => text.length > 30000 || (text.length > 15000 && JSON.stringify(text).length > 30000);
const notPrepared = () => Object.assign(new Error("couldn't prepare the long message"), { long: true });

// Herdr's exec has no stdin. Give the helper one private file, then use hc connect's terminal.send.
// The helper also removes it, since a reload can interrupt this panel before it hears back.
async function withWords(text, run) {
  const file = `${sendFolder()}/send-${Date.now()}-${Math.random().toString(36).slice(2)}.txt`;
  try {
    await writeTextFile(file, keyless(text), null);
  } catch {
    throw notPrepared();
  }
  try {
    let path = file;
    if (linux()) {
      const result = await exec("wslpath", ["-u", file], { timeout: LOOK_MS }).catch(() => null);
      if (result?.code !== 0 || !result.stdout.trim()) throw notPrepared();
      path = result.stdout.trim();
    }
    return await run(path);
  } finally {
    // Not waited for: a disk that's slow at it held up "sent", and past two minutes Send both now called a message that had gone unsure.
    void unlink(file).catch(() => {});
  }
}

async function sendFile(address, words, timeout, check) {
  return withWords(words, async (file) => {
    if (!(await check())) return false;
    mustRun(address);
    const result = await helper("tc-side/finish.mjs", ["send-file", address, file, String(timeout)], { timeout }).catch(
      () => null,
    );
    if (result?.code === 0 && result.stdout.trim() === "sent") return true;
    if (result?.stdout.trim() === "not prepared") throw notPrepared();
    if (result?.stdout.trim() === "refused") throw new Error(sendFailure(result));
    // Losing the reply is not a refusal. In particular, don't try the short comments again.
    throw mayHave();
  });
}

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
const WRITTEN_MS = 5000; // A session writes down what it got a moment after its turn begins.
// For what goes on once the card or the row it began in has closed, which ends the rest without a word (2026-12-25). It's no view's, and
// still ends with its page or a reload.
export const outlives = (cx, work) => cx.spawn(work, { owner: null });
// What's in the box there, in the words of `boxesAt` in finish.mjs. Only "empty" and "draft" say that the box was seen, and nothing here
// remembers a look: what's true now is asked right before it counts, since another panel's look or an older one can't tell it.
//
// Claude Code has a draft that's put away back in its box right after a message. The box is as free as an empty one till then, but a second message
// that looked by then would go in behind the draft and send it. So `seen.away` is when a message's own last look began, if that saw one or the window
// was too low to tell (`isBehind`).
const lookAt = async (address, seen = null) => {
  const began = Date.now();
  try {
    const { code, stdout } = await helper("tc-side/finish.mjs", ["box", address], {
      timeout: LOOK_MS,
    });
    const box = stdout.trim();
    if (seen) seen.away = box === "stashed" || box === "low" ? began : null;
    return code !== 0 ? "unknown" : box === "stashed" || box === "low" ? "empty" : box;
  } catch {
    return "unknown";
  }
};
// What's written in an editor there is a draft like any other, except to what types there.
const asDraft = (box) => (box === "editor" ? "draft" : box);
export const boxOf = async (address, seen) => asDraft(await lookAt(address, seen));
// Of several, read side by side in one go, as { address: box }, for what closes them. A draft that's put away goes with its session, so there it's one like any other.
export async function boxesOf(addresses) {
  const none = new Map(addresses.map((address) => [address, "unknown"]));
  try {
    const { code, stdout } = await helper("tc-side/finish.mjs", ["box", ...addresses], { timeout: LOOK_MS });
    const said = stdout.trim().split(/\r?\n/);
    return code === 0 && said.length === addresses.length
      ? new Map(addresses.map((one, i) => [one, said[i] === "stashed" ? "draft" : asDraft(said[i])]))
      : none;
  } catch {
    return none;
  }
}
// What keeps anything from being typed at the end of the draft there now, or null for nothing. Ask it right before.
export async function inTheWay(address) {
  const box = await seenAt(address);
  return box === "empty" || box === "draft" ? null : box;
}
async function seenAt(address, seen) {
  let box = "unknown";
  for (let left = 3; left && box === "unknown"; left--) box = await lookAt(address, seen);
  return box;
}
const sessionAt = (address) => terminals().find((k) => k.address === address);
const hasAgent = (address) => {
  const session = sessionAt(address);
  return Boolean(session) && session.program?.agent !== false;
};
// Its agent can quit at any time, also while a draft holds words up, and the shell it leaves behind would run them as commands.
// One that has closed is left to `hc`, which says so.
function mustRun(address) {
  const program = sessionAt(address)?.program;
  if (program && !program.agent) throw new Error("no agent is running there any more, only a shell");
}
// A terminal keeps its address while one agent quits and another starts in it, and `/clear` begins another chat there. So words go
// with the chat they were pressed for, and `deliver` looks who's there right before it types: with another one, they stay with you.
//
// Which chat is there, by the program that runs and, for Claude Code here, the chat it's in, which it writes down itself. Null where nothing
// can tell. Ask it in the press itself, before anything is waited for. Many answers of one press ask once, and no longer than that: what a
// panel that reloads was waiting for never ends, so nobody else can wait for it too.
const asking = new Map();
export function chatAt(address) {
  if (!asking.has(address)) {
    asking.set(
      address,
      chatNow(address).catch(() => null),
    );
    Promise.resolve().then(() => asking.delete(address));
  }
  return asking.get(address);
}
// What another panel asked, which has no end where that one reloaded meanwhile. Nothing can tell then.
export const knownSoon = (chat, cx) => Promise.race([chat, cx.sleep(LOOK_MS).then(() => null)]);
// The one in a session that has only just started. Claude Code writes down which it is up to half a minute after it's there, and another
// agent never does, so then it's the program alone. `keeps` gets each better answer as it comes, since a reload can end this.
const UP_MS = 60_000;
export async function chatOnceUp(address, cx, keeps) {
  let chat = null;
  for (let waited = 0; waited < UP_MS && !chat?.split(" ")[1]; waited += AGAIN_MS) {
    if (waited) await cx.sleep(AGAIN_MS);
    const now = await chatAt(address);
    if (chat && now && !isSame(chat, now)) return; // Another one started there.
    if (now && now !== chat) keeps((chat = now));
  }
}
async function chatNow(address) {
  const args = ["get", address, "--json"],
    said = await exec("hc", args, { timeout: LOOK_MS }).catch(() => hc(args));
  if (said.code !== 0) throw new Error(sendFailure(said));
  const pid = JSON.parse(said.stdout).foreground?.pid;
  if (!pid) return null;
  return machineOf(address) ? `${pid} ` : `${pid} ${await claudeIn(pid)}`;
}
// The chat Claude Code has in that program, and nothing for another agent, which has no such file. One that's there and can't be read tells
// nothing, so that's no answer.
async function claudeIn(pid) {
  for (let left = 3; ; left--)
    try {
      return (await claudeSession(pid)).session?.sessionId ?? "";
    } catch (e) {
      if (left <= 1) throw new Error(CANT_TELL, { cause: e });
    }
}
export const CANT_TELL = "nothing here can tell which chat is in that terminal";
// One with no id was asked before its file was there, or is another agent's.
function isSame(was, now) {
  const [pid, id] = was.split(" "),
    [its, chat] = now.split(" ");
  return pid === its && (!id || id === chat);
}
// `to` is { address, chat }, with what `chatAt` gave. Null where nothing can tell.
export async function isStillIn({ address, chat }) {
  const was = await chat,
    now = was && (await chatAt(address));
  return now ? isSame(was, now) : null;
}
// `isElse` tells it from what would hold back the next one too.
const hasLeft = () => Object.assign(new Error("the chat it was for isn't in that terminal any more"), { isElse: true });
const nothingLeft = () =>
  Object.assign(new Error("it changed while it waited, so it stays yours to send"), { isNothing: true });
// Nothing that sends waits for anything between this and `hc`.
async function mustBe(address, was) {
  mustRun(address);
  const now = await chatNow(address);
  if (!was || !now) throw new Error(CANT_TELL);
  if (!isSame(was, now)) throw hasLeft();
  mustRun(address); // It can have quit during the look.
}
// The words to send, once who's there and what they say both hold: either can change during the look at the other. `fresh` answers at once where
// nothing has changed, so nothing comes between.
async function readyFor(address, chat, words, fresh) {
  for (;;) {
    if (fresh) words = await fresh();
    if (words === null) throw nothingLeft();
    await mustBe(address, chat);
    if (!fresh || (await fresh()) === words) return words;
  }
}
// All that has to hold as words go in: what they say, whose chat it is and what its box holds. Any of it can take long, and what was
// asked before that is old by then, so it's asked again. The box comes last, since an old look at it costs a draft. `looked` is when
// it was last seen, as `box`.
const OLD_MS = 250;
async function lastLook(address, chat, words, fresh, looked = 0, box = null, seen = null) {
  let asked = 0;
  const isOld = (at) => Date.now() - at > OLD_MS;
  for (let left = 2; left && (isOld(asked) || isOld(looked)); left--) {
    if (isOld(asked)) {
      words = await readyFor(address, chat, words, fresh);
      asked = Date.now();
    }
    if (isOld(looked)) {
      box = await seenAt(address, seen);
      looked = Date.now();
    }
  }
  return { words, box, looked };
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
  `${which ? `${which} ${one ? "waits" : "wait"}` : "Waiting"} for what you typed in ${name}`;
export const onItsWay = (name) => `Still on its way to ${name}`;
export const heldTip = (one = true) => `${one ? "It goes" : "They go"} once you send or clear what you typed there.`;

// "Send both now", for one that waits. It never happens by itself, since a draft can be half written.
//
// The keys go to the draft's end, leave a blank line, and on the empty line under that press Ctrl+U, which herdr-core takes for a box that
// was cleared. All that waits for it here then goes in right there with one Enter, so it's one message with the draft. The space is what
// Ctrl+U takes away: on a line with nothing on it, it would take the line.
// `end` is for OpenCode and `ctrl-end` for Claude Code, and each does nothing in the other.
const END_DRAFT = ["end", "ctrl-end", "ctrl-j", "ctrl-j", "space", "ctrl-u"];
const BLOCKED = "it's waiting on a prompt. Answer it there first",
  TYPED = "you typed there again, so it waits for that",
  LOOKED_UP = "Herdr was updated while it waited, and is looking up whether it arrived. It goes by itself",
  MAY_HAVE = "it may have arrived already. Look there before you send it again",
  SLEPT = "it took too long. Press it again",
  EDITING = "what you typed is open in an editor there. Close that first",
  COVERED = "something is open over its box there. Close that first",
  UNSEEN = "Herdr couldn't see what's open there. Press it again",
  LINE_LEFT = "What you typed has a blank line at its end now";

// What waits here for a draft to go, in the order it was sent: each { address, chat, words, fresh, more, seen, by, back }. The Inbox, Docs and Changes
// each have a copy of this file, so they share it. `more` gives what's behind it in line, as { words, back }, and `by` is the press that
// has it, as { at, went }. `seen` is when its own wait last ran. One whose panel reloaded can still be taken along for a while, since the
// panel's next copy first looks up whether it arrived, but what's behind it in line is that copy's. `why` ends the wait of one meant for another chat.
const waits = (globalThis.tcSendWaits ??= new Set()),
  holds = (globalThis.tcSendHolds ??= new Set()); // What herdr-core has itself, each { address, until }, since one that's cut off never says it's over.
const isHolding = (address) => [...holds].some((one) => one.address === address && Date.now() < one.until);
// Whether another message is going in where that look saw a draft put away, or went in too short a while before it for the draft to be back.
const wentIn = (globalThis.tcSendWent ??= new Map()), // When the last one was over, by address.
  BACK_MS = 5000; // A guess. It was back in the next look each time (2026-12-31), and a busy computer takes longer.
const isBehind = (address, { away = null }) =>
  away !== null && (isHolding(address) || away < (wentIn.get(address) ?? 0) + BACK_MS);
const ASLEEP_MS = 3000,
  GONE_MS = 5000; // Its panel's next copy stops looking for it well after this and a send.
const waitingAt = (address) => {
  for (const one of waits) if (Date.now() - one.seen > GONE_MS) waits.delete(one);
  return [...waits].filter(
    (one) => one.address === address && !one.by && !one.isElse && !one.isNothing && one.isOurs?.() !== false,
  );
};

// The last press for each session, by its address: when, until when it's under way, and why it didn't work if it didn't. It's where all of
// them see it too. `since` is when what waits was sent: a press from before that was for something else.
const PRESSES = "tc.send.both",
  JOINS_MS = 10_000, // What herdr-core has goes well before this.
  OVER_MS = 120_000; // And one press is over by this, however busy the computer is.
const pressOf = (address, since) => {
  const press = shared(PRESSES)?.[address];
  return press && press.at >= since ? press : null;
};
const isJoining = (address, since) => {
  const press = pressOf(address, since);
  return Boolean(press && !press.why && Date.now() < press.until);
};
const note = (address, press) => setShared(PRESSES, { ...shared(PRESSES), [address]: press });
export async function sendBoth(address, since, cx) {
  if (isJoining(address, since)) return;
  const at = Date.now(),
    by = { at },
    // A computer that slept during a look, or what waits having gone by itself since: what was pressed then is no longer so.
    goesOn = () => {
      if (Date.now() - at >= OVER_MS || its.some((one) => one.by !== by)) throw new Error(SLEPT);
    };
  // What of them is still as it was sent, until none has changed since it was asked: another's close-ups can take long. One with nothing left goes no
  // further, here or by itself.
  const settle = async () => {
    for (let isSame = false; !isSame;) {
      isSame = true;
      for (const one of its) {
        const now = one.fresh ? await one.fresh() : one.words;
        if (now === one.words) continue;
        isSame = false;
        if (now !== null) one.words = now;
        else {
          one.back?.();
          Object.assign(one, { by: null, back: null, isNothing: true });
        }
      }
      its = its.filter((one) => !one.isNothing);
      goesOn();
    }
  };
  let its = [],
    says,
    eye = { at: 0 }, // When its box was last seen.
    typed = null; // How the keys went in, and when.
  note(address, { at, until: at + OVER_MS });
  by.went = new Promise((resolve) => (says = resolve));
  try {
    mayType(address);
    const now = waitingAt(address).length ? await chatNow(address) : null;
    goesOn();
    // Only what waits after that look is this press's, and only what's for the chat that's there, as the draft is. The rest is back with you.
    const all = waitingAt(address);
    if (all.length && !now) throw new Error(CANT_TELL);
    its = all.filter(({ chat }) => isSame(chat, now));
    for (const one of all) its.includes(one) ? (one.by = by) : (one.isElse = true);
    for (const one of its) one.leaves?.();
    await settle();
    if (!its.length && all.length) throw all.some((one) => one.isNothing) ? nothingLeft() : hasLeft();
    if (!its.length && !isHolding(address)) throw new Error(LOOKED_UP); // A draft ended for nothing would only have a blank line under it.
    const behind = new Map();
    for (const one of its) {
      const more = Date.now() - one.seen < ASLEEP_MS && (await one.more?.());
      if (!more) continue;
      one.back = more.back;
      behind.set(one, more.words);
    }
    // The draft can be open in an editor by now, and Herdr calls the session idle meanwhile.
    await mustShow(address);
    goesOn();
    typed = { way: await endDraft(address), at: Date.now() };
    // `hc keys` waits for a pause, in which an editor can open.
    if (typed.way === "hc") await mustShow(address);
    eye.at = Date.now();
    const wordsNow = async () => {
      await settle();
      return its.length ? its.flatMap((one) => [one.words, behind.get(one) ?? []].flat()).join("\n\n") : null;
    };
    // What waits gives up on this press by its own clock, which starts as the words go, or it could send them again while they're on their way.
    const types = () => {
      goesOn();
      if (its.some((one) => one.isOurs?.() === false)) throw new Error(LOOKED_UP);
      by.at = Date.now();
    };
    if (its.length) await sendNow({ address, chat: now, eye }, wordsNow, cx, types);
    note(address, { at, until: its.length ? 0 : at + JOINS_MS });
    says("yes");
  } catch (e) {
    let why = e?.message ?? String(e);
    if (!e?.maybe) for (const one of its) letBack(one, by);
    says(e?.maybe ? "maybe" : "no");
    // Backspace in an editor opened since would take letters of the draft.
    const isSeen = async () => Date.now() - eye.at <= OLD_MS || (await inTheWay(address)) === null;
    if (
      typed &&
      !e?.isHeld &&
      !e?.isElse &&
      !e?.maybe &&
      !((await isSeen()) && undoEnd(address, typed)) &&
      hasAgent(address)
    )
      why += `. ${LINE_LEFT}`;
    note(address, { at, until: 0, why });
  }
}
// It waits on as it did, with what's behind it.
function letBack(one, by) {
  if (one.by !== by || one.over) return; // Another press has it by now, or it was given up on, which has been said.
  one.back?.();
  one.by = one.back = null;
  one.tried = true;
}
// Whether the press that has one took it along. A panel that closed or was stopped in the middle never says, so past the longest a press
// takes, what the session got does. Where nothing can tell it's neither sent again nor taken for sent: you're asked to look.
async function tookAlong(one, cx) {
  const { by } = one;
  let said = null;
  by.went.then((is) => (said = is));
  while (said === null && Date.now() - by.at < OVER_MS) {
    await cx.sleep(STEP_MS);
    one.seen = Date.now();
    one.isOurs?.(); // It's at it still.
  }
  if (one.isNothing) throw nothingLeft(); // What that press took along was the others'.
  // With no words it hadn't even asked what this one says.
  said ??= one.words ? await cameSince(one.address, by.at, one.words, cx) : "no";
  if (said === "maybe") throw mayHave();
  if (said === "yes") return true;
  letBack(one, by);
  return false;
}
const mustShow = async (address) => mustBeIn(await seenAt(address));
function mustBeIn(box) {
  if (box !== "empty" && box !== "draft")
    throw new Error({ editor: EDITING, blocked: BLOCKED, covered: COVERED }[box] ?? UNSEEN);
}
const mayHave = () => Object.assign(new Error(MAY_HAVE), { maybe: true });
// Whether a message is there: "yes", "no", or "maybe" where nothing can tell, as in OpenCode, on another computer or after a few looks that failed.
async function cameSince(address, since, text, cx) {
  try {
    return (await hasArrived(address, { text, since, last: 0, until: Date.now() + WRITTEN_MS }, cx)) ? "yes" : "no";
  } catch {
    return "maybe";
  }
}
// Keys go into a prompt too, where these could answer it.
function mayType(address) {
  mustRun(address);
  if (sessionAt(address)?.status === "blocked") throw new Error(BLOCKED);
}
const keysNow = (address, all) => {
  for (const keys of all) run("terminal.send_key", { keys, terminal: address });
};
// Pressed as you would, so at once. One in no open tab takes none of those, and `hc keys` first waits until nobody has typed for three seconds.
async function endDraft(address) {
  mayType(address);
  try {
    keysNow(address, END_DRAFT);
    return "keys";
  } catch {
    const result = await hc(["keys", address, ...END_DRAFT.map((keys) => keys.replace("-", "+"))]);
    if (result.code !== 0) throw new Error(sendFailure(result));
    return "hc";
  }
}
// Takes the blank line back, so the draft is as it was, and says whether it did. Only right after it was typed: later it'd be words of yours
// that it takes, and `hc keys` waits for longer than that.
const UNDO_MS = 1000;
function undoEnd(address, { way, at }) {
  if (way !== "keys" || Date.now() - at > UNDO_MS) return false;
  try {
    mayType(address);
    keysNow(address, ["backspace", "backspace"]);
    return true;
  } catch {
    return false; // Nothing takes keys there any more.
  }
}
const STARTS_MS = 2000; // One that fails sooner never started.
// By Herdr's own `hc`, where ours couldn't start. It's stopped after 30 seconds, and what it sent can have arrived all the same.
async function byHerdr(address, args, words, cx) {
  const began = Date.now();
  try {
    return await hc(args);
  } catch (e) {
    if (Date.now() - began < STARTS_MS) throw e;
    const came = await cameSince(address, began, words, cx);
    if (came === "yes") return { code: 0 };
    throw came === "maybe" ? mayHave() : e;
  }
}
// `types` is called right before each try, and stops it by throwing. `fresh` is as for `deliver`.
// `eye.at` is when its box was last seen with nothing in the way.
async function sendNow({ address, chat, eye }, fresh, cx, types) {
  const ready = async (was) => {
    const last = await lastLook(address, chat, was, fresh, eye.at, "draft");
    mustBeIn(last.box);
    eye.at = last.looked;
    return last.words;
  };
  let words = await ready(null),
    result;
  while (needsFile(words)) {
    const sent = await sendFile(address, words, BEHIND_MS, async () => {
      const current = await ready(words);
      mayType(address);
      types();
      if (current === words) return true;
      words = current;
      return false;
    });
    if (sent) return;
  }
  mayType(address); // Its agent can have quit, or asked something, while the keys went in.
  types();
  const args = () => ["send", address, keyless(words)],
    began = Date.now();
  try {
    result = await exec("hc", args(), { timeout: BEHIND_MS });
  } catch {
    // herdr-core held it for words typed since, and it's ended before that would paste it behind them. On a busy computer it can also have
    // gone without `hc` saying so yet, and then it isn't sent again.
    if (Date.now() - began >= BEHIND_MS) {
      const came = await cameSince(address, began, words, cx);
      if (came === "yes") return;
      throw came === "maybe" ? mayHave() : Object.assign(new Error(TYPED), { isHeld: true });
    }
    words = await ready(words);
    if (needsFile(words)) return sendNow({ address, chat, eye }, fresh, cx, types);
    types();
    result = await byHerdr(address, args(), words, cx);
  }
  if (result.code !== 0) throw new Error(sendFailure(result));
}
// Why the last press didn't, to say in place of what waits, or null. `name` is whose box it is, where nothing beside it says so.
export const bothFailed = (address, since, name = null) => {
  const why = pressOf(address, since)?.why;
  return why ? `Couldn't send both${name ? ` to ${name}` : ""}: ${why}.` : null;
};
const BOTH = "Send both now",
  SENDING_BOTH = "Sending both…";
export const bothPx = () => Math.ceil(textPx(SENDING_BOTH, TEXT)) + 24;
// The button for it, at the end of the line that says what waits. It keeps its width as its words change.
export const bothButton = (t, id, address, since) =>
  textButton(id, isJoining(address, since) ? SENDING_BOTH : BOTH, t, (cx) => {
    outlives(cx, (cx) => sendBoth(address, since, cx)); // What it notes has the button drawn again as it's over.
    cx.notify();
  })
    .w(bothPx())
    .justify_center()
    .map(
      tipOn(t, id, {
        title: "Goes as one message",
        lesson: { name: "send-both", under: "What you typed there, a blank line, then this" },
      }),
    );

// Why what Docs was sending when it closed is back, for a few that ended the same way: each is { to, maybe }, `maybe` for one that may
// have arrived all the same, which nothing here can tell. `by` is "sidebar" where that sent them.
export const TOO_SLOW = "sending took too long, and nothing here can tell whether it arrived"; // `by` is "slow" for that.
export function lostSays(ones) {
  const [{ to, maybe, by }] = ones,
    it = ones.length === 1;
  return maybe
    ? `${to} may have ${it ? "this" : "these"} already: ${by === "slow" ? TOO_SLOW : `${by === "sidebar" ? "the sidebar reloaded" : "Docs closed"} while ${it ? "it was" : "they were"} sending`}. Look there before you send again.`
    : `Couldn't send to ${to}: Docs closed before ${it ? "its" : "their"} turn came. What you sent is still here.`;
}

// The same for any of them, or null for none. Those that may have arrived come first, since sending them again would send them twice, and then
// `why`, what a later send ran into, which says more than that they didn't go.
export function saysOfLost(ones, why = null) {
  const maybe = ones.filter((one) => one.maybe),
    some = maybe.length || why ? maybe : ones;
  return [some.length && lostSays(some), why].filter(Boolean).join(" ") || null;
}

// One look for whether a message arrived: "yes", "no", "unknown" where nothing can tell, or null where the look failed.
const hasCome = async (address, since, text) => {
  try {
    if (needsFile(text)) {
      if (machineOf(address)) return "unknown";
      return await withWords(text, async (file) => {
        const result = await helper("tc-side/finish.mjs", ["arrived-file", address, String(since), file], {
          timeout: LOOK_MS,
        });
        return result.code === 0 ? result.stdout.trim() : null;
      });
    }
    const { code, stdout } = await helper(
      "tc-side/finish.mjs",
      ["arrived", onIts(address), String(since), keyless(text)],
      { timeout: LOOK_MS, on: machineOf(address) },
    );
    return code === 0 ? stdout.trim() : null;
  } catch {
    return null;
  }
};
// Whether a message that a reload cut off has arrived all the same. `hc` goes on without the panel that ran it, up to the limit it was
// given, so only past that does none there mean it never will. `text` is the message, `since` when its Send was pressed, `last` when
// its panel last said it was sending, and `until` when that limit is over where it's a longer one. Where nothing can tell it fails
// with `maybe`, and you're asked. `isBusy` says that only the looks failed, so another time can tell.
export const SAID_MS = 25_000; // A panel says it's sending at least this often.
const LOOKS = 3; // One can fail on a busy computer.
export async function hasArrived(address, { text, since, last, until = 0 }, cx) {
  const over = Math.max(until, last + SAID_MS + BEHIND_MS);
  for (let wait = STEP_MS, failed = 0; ;) {
    const isOver = Date.now() >= over,
      got = await hasCome(address, since, text);
    if (got === "yes") return true;
    if (got === "no" && isOver) return false;
    failed = got === "no" ? 0 : failed + 1;
    if (got === "unknown" || failed >= LOOKS)
      throw Object.assign(new Error("nothing here can tell whether it arrived"), {
        maybe: true,
        isBusy: got !== "unknown",
      });
    wait = Math.min(wait * 2, LOOK_MS);
    await cx.sleep(isOver ? wait : Math.max(0, Math.min(wait, over - Date.now()))); // That can pass during the look, and Herdr takes no wait below 0.
  }
}

// Gives up with an error that says why, in words to put after "Couldn't send to HQ:". `holds` hears when a message that can't be
// stopped sooner is over, for `hasArrived`. `more` gives what's behind this one in line, which goes along with it in Send both now.
// `isOurs` says whether it's still for this panel to send, asked right before it goes, where another can take it over.
// `to` is { address, chat }: the chat that was there when Send was pressed (`chatAt`). Its `leaves` is told right before anything can be there.
// `words` can be a function, asked again right before each try, for what can change while a draft is in the way: null says nothing is left to send.
export async function deliver(
  { address, chat: asked, shorter = null, leaves = null },
  says,
  cx,
  holds = null,
  more = null,
  isOurs = null,
) {
  const began = Date.now(),
    chat = await asked,
    fresh = typeof says === "function" ? says : null,
    seen = { draft: false }; // Kept for the whole of it: only a box seen empty, or room made under the draft, says it's no longer in the way.
  let words = fresh ? "" : says;
  try {
    if (!chat) throw new Error(CANT_TELL); // Said at once, however long a draft is in the way.
    for (;;) {
      let box = await boxOf(address, seen);
      // One look can fail on a busy computer.
      for (let again = 0; box === "unknown" && again < 2; again++) {
        await cx.sleep(STEP_MS);
        box = await boxOf(address, seen);
      }
      if (box === "blocked" && !seen.draft) throw new Error(AT_PROMPT);
      if (box === "draft") seen.draft = true;
      if (box === "empty") seen.draft = false;
      if (seen.draft || !isFree(box)) {
        if (seen.draft) noteDraft(address, Date.now());
        box = await boxFrees(address, began, { chat, words, fresh, more, isOurs, leaves }, seen, cx);
        if (box === WENT) return;
        seen.draft = false;
      }
      const isReadable = box === "empty";
      const last = await lastLook(address, chat, words, fresh, Date.now(), box, seen);
      words = last.words;
      if (last.box !== box) {
        if (Date.now() - began >= LONGEST_MS) throw new Error(UNSEEN_TOO_LONG);
        continue;
      }
      if (isOurs?.() === false) throw new Error(TAKEN);
      if (!isReadable) holds?.(Date.now() + LONGEST_MS);
      try {
        if (await send(address, chat, words, fresh, box, seen, isOurs, leaves, cx)) return;
      } catch (e) {
        // Only before hc has seen any words. The caller leaves the largest comment
        // pending and rebuilds the message and its receipts on the next look.
        if (!e?.long || !fresh) throw e;
        if ((await fresh()) === words && !shorter?.()) throw e;
      }
      if (Date.now() - began >= LONGEST_MS) throw new Error(HELD_TOO_LONG);
    }
  } finally {
    noteDraft(address, 0);
  }
}
// Whether a message can go in with what a look found. Another program, with no box to read, gets it as `hc` sends it, and one that has closed is
// left to `hc`, which says so.
const isFree = (box) => ["empty", "none", "gone"].includes(box);
const WENT = "went";
// Until nothing is in the way there any more, which gives what that look found, or Send both now has sent this with the draft, which gives
// WENT. After a draft a program with no box won't do: the agent's own can be behind it.
async function boxFrees(address, began, { chat, words, fresh, more, isOurs, leaves }, seen, cx) {
  const one = {
    address,
    chat,
    words,
    fresh,
    more,
    isOurs,
    leaves,
    seen: Date.now(),
    by: null,
    back: null,
    tried: false,
    over: false,
  };
  // A look at the box takes seconds on a busy computer, and a press during one doesn't wait for it.
  const next = async () => {
    await cx.sleep(STEP_MS);
    one.seen = Date.now();
    if (!one.over) waits.add(one); // Taken off by a computer that stood still for longer than that. This can still run once it has gone.
    if (one.isElse) throw hasLeft();
    if (one.isNothing) throw nothingLeft();
    if (one.by) return tookAlong(one, cx);
    if (isOurs?.() === false) throw new Error(TAKEN);
    return false;
  };
  waits.add(one);
  try {
    for (;;) {
      for (let waited = 0; waited < AGAIN_MS; waited += STEP_MS) if (await next()) return WENT;
      if (Date.now() - began >= LONGEST_MS) throw new Error(seen.draft ? HELD_TOO_LONG : UNSEEN_TOO_LONG);
      mustRun(address);
      let box = null,
        pressed = false; // One that failed leaves the box other than the look before it saw.
      const look = boxOf(address, seen).then((is) => (box = is));
      while (box === null) {
        const went = await Promise.race([look.then(() => false), next()]);
        if (went) return WENT;
        pressed ||= one.tried;
      }
      // Pressed as that look ended.
      while (one.by) {
        if (await tookAlong(one, cx)) return WENT;
        pressed = true;
      }
      one.tried = false;
      if (pressed) continue;
      if (isFree(box) && !(box === "none" && seen.draft)) return box;
      if (box === "draft") seen.draft = true;
      if (seen.draft) noteDraft(address, Date.now()); // Another send there that ended took it away.
    }
  } finally {
    one.over = true;
    waits.delete(one);
  }
}
const TAKEN = "another window sends it now";
const HELD_TOO_LONG = "words of yours were waiting there for ten minutes. Send or clear those, then send again";
const UNSEEN_TOO_LONG = "its box couldn't be seen for ten minutes. Close what's open over it there, then send again";
// Whether it went. Where the box can be read it's stopped before herdr-core would paste it behind a draft begun since.
async function send(address, chat, words, fresh, box, seen, isOurs, leaves, cx) {
  const isReadable = box === "empty",
    args = () => ["send", address, keyless(words)],
    began = Date.now(),
    timeout = isReadable ? BEHIND_MS : LONGEST_MS;
  mustRun(address);
  if (isBehind(address, seen)) {
    await cx.sleep(STEP_MS);
    return false; // It looks again.
  }
  leaves?.();
  let result,
    going = true;
  const hold = { address, until: began + timeout };
  holds.add(hold);
  if (isReadable) outlives(cx, (cx) => freeBox(address, () => going, seen, cx));
  try {
    if (needsFile(words))
      return await sendFile(address, words, timeout, async () => {
        const last = await lastLook(address, chat, words, fresh);
        if (isOurs?.() === false) throw new Error(TAKEN);
        return last.words === words && last.box === box;
      });
    result = await exec("hc", args(), { timeout });
  } catch (error) {
    if (needsFile(words)) throw error;
    if (Date.now() - began >= timeout) {
      // It can have gone all the same, also in the middle of a turn, and then it isn't sent again.
      const came = await cameSince(address, began, words, cx);
      if (came === "maybe") throw mayHave(); // Also with a draft there by now, which can have been begun after it was in.
      if (came === "no" && !isReadable) throw new Error(HELD_TOO_LONG);
      return came === "yes";
    }
    // It rejects at once only when it couldn't start, like where the shell's path lacks hc, so nothing went. Any later it can have.
    if (Date.now() - began >= STARTS_MS) {
      const came = await cameSince(address, began, words, cx);
      if (came === "yes") return true;
      if (came === "maybe") throw mayHave();
    }
    const last = await lastLook(address, chat, words, fresh);
    words = last.words;
    if (last.box !== box || needsFile(words)) return false;
    if (isOurs?.() === false) throw new Error(TAKEN);
    result = await byHerdr(address, args(), words, cx);
  } finally {
    going = false;
    holds.delete(hold);
    for (const [one, at] of wentIn) if (Date.now() - at > LONGEST_MS) wentIn.delete(one);
    wentIn.set(address, Date.now());
  }
  if (result.code !== 0) throw new Error(sendFailure(result));
  return true;
}
