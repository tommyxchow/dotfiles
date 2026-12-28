// Whether you can leave the computer, which Home says beside its headline and HQ's row under its name: "You can go. 2 agents
// finish alone, then this PC sleeps." or "Stay a minute. Nav flicker is stuck until you answer."
//
// A wrong "You can go" is worse than none, so it takes two that agree. HQ's background wait (hq-wait.sh) writes down which of its
// sessions it's listening for, and each draw here holds that against the sessions as they are now. Anything it didn't write
// about, like a session that blocked, ended its turn or was started since, takes the words away at once. Without HQ nobody
// picks up what a session ends with, so nothing is said and the usual counts stay.

import { typeSize } from "./look.js";
import { window } from "herdr";
import { called } from "./hq.js";
import { accountOf, hqAccount, local } from "./account.js";
import { terminals } from "./one-read.js";
import { textPx } from "./lines.js";
import { nameOf } from "./titles.js";
import { shownStatus, waitingOnly } from "./waiting.js";
import { toldKept } from "./tell.js";
import { MARKS } from "./work-states.js";

// What the sidebar shares for it: { fact, clear, stops }. `fact` is HQ's file, `clear` whether the Inbox has nothing at all for you, and
// `stops` who waits on your answer with nothing else to do, as { name, number }, with the question's number where it has one.
export const LEAVE = "tc.side.leave";
// The file in HQ's folder: { at, hq, after, busy, sleeps }. `at` is when it was written, in seconds, `hq` the terminal HQ runs in, `busy` the
// turn each session at work was in, by its address, and `sleeps` true or false for what this computer does once they're done, "early" where it
// can sleep before that, or null where that isn't known. `after` is null while the wait listens. Once it has ended it's the turn HQ was in, since what it ended with is
// HQ's to look at first.
export const FACT = "can-go.json";
// The wait writes it every two minutes, so past two of those and a bit it has stopped. One that ended with nothing at work left nothing to miss, and
// that holds for the rest of the day.
const HEARD_S = 5 * 60,
  IDLE_S = 12 * 3600;
// From here on a plan's limit cuts sessions off partway. It's where HQ stops starting new ones.
const SPENT = 99;

const RESTS = new Set(["idle", "done"]);
// One that hasn't said anything yet is only starting.
const atWork = (k) => k.status === "working" || (!k.status && !k.turn);
const isHq = (k) => k.labels?.["tc.agent"] === "hq" && Boolean(k.program?.agent);
// `limits` is like "5h:82:1766273400 7d:40:", and one whose reset has passed says nothing anymore.
const nearLimit = (k, now) =>
  [...(k.labels?.limits ?? "").matchAll(/:([\d.]+):(\d*)/g)].some(
    ([, used, resets]) => Number(used) >= SPENT && !(resets && Number(resets) * 1000 <= now),
  );
// A turn that ended and nobody has looked at. HQ reads its own sessions' ends, and any other can have asked something in chat. OpenCode is idle
// after one, never done.
const unseen = (k) => (k.turn ?? 0) > (Number(k.labels?.["herdr.seen"]) || 0);

export function readFact(text) {
  try {
    const it = JSON.parse(text);
    return Number.isFinite(it?.at) && typeof it.hq === "string" && it.busy && typeof it.busy === "object"
      ? { at: it.at, hq: it.hq, after: it.after ?? null, busy: it.busy, sleeps: it.sleeps ?? null }
      : null;
  } catch {
    return null;
  }
}

// { go: true, names, sleeps } or { go: false, names, number }, or null with nothing sure to say.
export function leaveOf(said, all = terminals(), marks = toldKept(MARKS) ?? {}, now = Date.now()) {
  const running = all.filter((k) => k.state === "live" && k.program?.agent),
    hqs = running.filter(isHq),
    [hq] = hqs;
  if (!said || hqs.length !== 1) return null;
  if (said.stops?.length)
    return {
      go: false,
      names: said.stops.map(({ name }) => called(name)),
      number: said.stops.length === 1 ? (said.stops[0].number ?? null) : null,
    };
  const { fact, clear } = said,
    others = running.filter((k) => k !== hq);
  if (!clear || !fact || fact.hq !== hq.address || Object.values(marks).includes("wrong")) return null;
  // HQ at work can be about to ask you something.
  if (!RESTS.has(hq.status) && !waitingOnly(hq)) return null;
  const age = now / 1000 - fact.at,
    busy = Object.keys(fact.busy);
  if (
    age < -60 ||
    age > (busy.length || fact.after === null ? HEARD_S : IDLE_S) ||
    (fact.after !== null && !(hq.turn > fact.after))
  )
    return null;
  const account = hqAccount(running);
  if (
    running.some((k) => (busy.includes(k.address) || (local(k) && accountOf(k) === account)) && nearLimit(k, now)) ||
    (busy.length && fact.sleeps === "early")
  )
    return null;
  const byAddress = new Map(others.map((k) => [k.address, k]));
  if (
    !busy.every((address) => {
      const k = byAddress.get(address);
      return k && atWork(k) && shownStatus(k) !== "waiting" && (k.turn ?? 0) === fact.busy[address];
    })
  )
    return null;
  // One whose turn ended with a command of its own left running can have asked something, so it isn't at work above. One that a session at work started is on that one's work.
  const under = (k) => {
    for (let at = k; at; at = byAddress.get(at.parent)) if (at.address in fact.busy) return true;
    return false;
  };
  const quiet = (k) => (!k.status && k.turn > 0) || (RESTS.has(k.status) && (k.parent === hq.address || !unseen(k)));
  if (!others.every((k) => (under(k) && atWork(k)) || quiet(k))) return null;
  return {
    go: true,
    names: busy.map((address) => called(nameOf(byAddress.get(address)), address) || "An agent"),
    sleeps: fact.sleeps === "early" ? true : fact.sleeps,
  };
}

export const computer = () => ({ windows: "this PC", macos: "this Mac" })[window()?.platform] ?? "this computer";
const listed = (names) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);
// The space between the two parts, which are drawn side by side.
export const LEAVE_GAP = 4;
// Words draw about 5% narrower than they're counted, the bold ones too, and this leaves some of that as a margin.
export const leavePx = ({ lead, rest }, size) =>
  Math.ceil(textPx(lead, size) * 0.97) + (rest ? LEAVE_GAP + Math.ceil(textPx(rest, size) * 0.97) : 0);

// What it says in `room`: { lead, rest, why, tip }, the most of it that fits whole, since a sentence cut with "…" is no answer. `reviews` is how many
// pull requests wait for your review, which stop nobody's work but do wait for you, so they stay longest. `why` is whether it still says why, and
// `tip` what was left out, for a tooltip.
export function leaveWords(leave, room = Infinity, size = typeSize.ui, reviews = 0) {
  const { go, names } = leave,
    n = names.length,
    lead = go ? "You can go." : "Stay a minute.";
  const fits = (whys, ...bare) => {
    const all = [true, false].flatMap((why) => (why ? whys : bare).map((rest) => ({ lead, rest, why })));
    return all.find((one) => leavePx(one, size) <= room) ?? all.at(-1);
  };
  if (!go) {
    const stuck = (who, many) =>
        `${who} ${many > 1 ? "are" : "is"} stuck until you answer${leave.number ? ` ${leave.number}` : ""}.`,
      whole = stuck(listed(names), n);
    // The shortest is for a narrow sidebar. It leaves out what to do, so Home rather says it all on a line of its own.
    const said = fits(
      [...(n > 2 ? [stuck(`${names[0]} and ${n - 1} more`, n)] : [whole]), stuck(n, n)],
      `${n} ${n > 1 ? "are" : "is"} stuck.`,
      "",
    );
    return { ...said, tip: said.rest === whole ? null : whole };
  }
  const own =
    n === 1
      ? [`${names[0]} finishes alone`, "1 agent finishes alone"]
      : n
        ? [`${n} agents finish alone`]
        : ["No agent is working"];
  const it = computer(),
    then =
      leave.sleeps === true
        ? n
          ? `, then ${it} sleeps`
          : `, and ${it} sleeps by itself`
        : leave.sleeps === false
          ? `, and ${it} stays on`
          : "",
    more = reviews ? ` ${reviews} to review.` : "";
  const said = fits(
    [...(then ? own.map((who) => `${who}${then}.${more}`) : []), ...own.map((who) => `${who}.${more}`)],
    more.trim(),
  );
  const left = [n > 1 && listed(names), then && !said.rest.includes(then) && `${own[0]}${then}.`]
    .filter(Boolean)
    .join("\n");
  return { ...said, tip: left || null };
}
