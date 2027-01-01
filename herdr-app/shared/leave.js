// Whether you can leave the computer, which Home says beside its headline and HQ's row under its name: "You can go. 2 agents
// finish alone, then this PC sleeps." or "Stay a minute. Nav flicker is stuck until you answer."
//
// A wrong "You can go" is worse than none, so it takes two that agree. HQ's background wait (hq-wait.sh) writes down which of its
// sessions it's listening for, and each draw here holds that against the sessions as they are now. Anything it didn't write
// about, like a session that blocked, ended its turn or was started since, takes the words away at once. Without HQ nobody
// picks up what a session ends with, so nothing is said and the usual counts stay.

import { LINE_HIGH, LINE_TALL, TEXT, lookOf, raised, textStyle, typeSize } from "./look.js";
import { div } from "gpui-kit";
import { Popover, v_flex } from "gpui-base";
import { window } from "herdr";
import { BUSY, solidButton } from "./buttons.js";
import { chatAt, deliver, hasArrived, outlives } from "./deliver.js";
import { duration, momentTip } from "./format.js";
import { homeData, WORK } from "./home-data.js";
import { panelKeys, lightsWords } from "./motion.js";
import { pretty } from "./pretty.js";
import { tipOn } from "./tip.js";
import { awayState, isAway } from "./tell-outside.js";
import { called } from "./session-name.js";
import { accountOf, hqAccount, local } from "./account.js";
import { named } from "./counted.js";
import { terminals } from "./one-read.js";
import { same } from "./lists.js";
import { textPx } from "./lines.js";
import { nameOf } from "./titles.js";
import { shownStatus, waitingOnly } from "./waiting.js";
import { tell, told, toldKept } from "./tell.js";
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
  NOTE_MS = 60 * 60_000,
  IDLE_S = 12 * 3600;
const validUntil = (fact) =>
  (fact.at + (fact.after === null || Object.keys(fact.busy).length ? HEARD_S : IDLE_S)) * 1000;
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
      ? {
          at: it.at,
          hq: it.hq,
          after: it.after ?? null,
          busy: it.busy,
          sleeps: it.sleeps ?? null,
          ...(it.next && { next: it.next }),
        }
      : null;
  } catch {
    return null;
  }
}

// The note is optional. Even a fresh wait can carry an old note, and a worker can ship before it stops.
function nextOf({ next, hq }, byAddress, marks, now) {
  if (!next) return null;
  const { address, at, what, when, why, until } = next,
    written = at * 1000;
  if (
    byAddress.get(address)?.parent !== hq ||
    marks[address] === "shipped" ||
    !Number.isFinite(at) ||
    written > now ||
    now - written > NOTE_MS ||
    ![what, when, why].every(
      (word) => typeof word === "string" && word.trim() && !/[\r\n\t]|\d:\d\d|\d\s*[ap]\.?m\b/i.test(word),
    ) ||
    what.length + when.length + why.length > 240
  )
    return null;
  const worker = homeData(WORK)?.agents?.find((one) => one.address === address);
  if (
    worker?.state === "shipped" ||
    worker?.shippedAt >= written ||
    worker?.steps?.some((step) => step.id === "shipped" && step.at === "done")
  )
    return null;
  return {
    what,
    when: Number.isFinite(until) && now < until * 1000 ? when : null,
    why,
    said: momentTip(written, { now, did: "HQ said this" }).title,
  };
}

// No part of HQ's note can make a leave check pass.
export function leaveOf(said, all = terminals(), marks = toldKept(MARKS) ?? {}, now = Date.now()) {
  const running = all.filter((k) => k.state === "live" && k.program?.agent),
    hqs = running.filter(isHq),
    [hq] = hqs;
  if (!said || hqs.length !== 1) return null;
  if (said.stops?.length) {
    const held = said.stops.flatMap(({ name, since }) => {
      if (!(since > 0 && since <= now)) return [];
      const who = said.stops.length === 1 ? "Waiting" : `${called(name)} has been waiting`;
      return [`${who} for ${duration(now - since, { words: true })}.`];
    });
    return {
      go: false,
      names: said.stops.map(({ name }) => called(name)),
      number: said.stops.length === 1 ? (said.stops[0].number ?? null) : null,
      ...(held.length && { held: held.join(" ") }),
    };
  }
  const { fact, clear } = said,
    others = running.filter((k) => k !== hq);
  if (!clear || !fact || fact.hq !== hq.address || Object.values(marks).includes("wrong")) return null;
  // HQ at work can be about to ask you something.
  if (!RESTS.has(hq.status) && !waitingOnly(hq)) return null;
  const busy = Object.keys(fact.busy);
  if (now / 1000 - fact.at < -60 || now > validUntil(fact) || (fact.after !== null && !(hq.turn > fact.after)))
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
  const next = (busy.length || fact.after === null) && nextOf(fact, byAddress, marks, now);
  return {
    go: true,
    names: busy.map((address) => called(nameOf(byAddress.get(address)), address) || "An agent"),
    sleeps: fact.sleeps === "early" ? true : fact.sleeps,
    ...(next && { next }),
    ...(!busy.length && fact.after === null && { listening: true }),
    ...(isAway() && { away: true }),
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
  if (leave.request) {
    const request = leave.request;
    const [lead, rest] =
      expired(request) || request.check
        ? ["Unconfirmed.", request.busy && !expired(request) ? "Checking with HQ…" : "Try again with HQ."]
        : request.error
          ? ["Not sent.", "Try again with HQ."]
          : request.sent
            ? ["Waiting.", "HQ hasn't confirmed yet."]
            : ["Sending…", "Autopilot request."];
    const fits = leavePx({ lead, rest }, size) <= room;
    return {
      lead,
      rest: fits ? rest : "",
      why: fits,
      tip: requestDetail(request) || (request.sent ? "Waiting for HQ to confirm." : "Sending to HQ…"),
    };
  }
  const { go, names, next, away } = leave,
    n = names.length,
    done = !n && !leave.listening,
    fullLead = !go ? "Stay a minute." : done ? "All done." : away ? "Working without you." : "You can go.",
    lead = go && away && !done && leavePx({ lead: fullLead, rest: "" }, size) > room ? "Autopilot." : fullLead;
  const fits = (whys, ...bare) => {
    const all = [true, false].flatMap((why) => (why ? whys : bare).map((rest) => ({ lead, rest, why })));
    return all.find((one) => leavePx(one, size) <= room) ?? all.at(-1);
  };
  if (!go) {
    const stuck = (who, many) =>
        `${who} ${many > 1 ? "are" : "is"} stuck until you answer${leave.number ? ` ${leave.number}` : ""}.`,
      whole = stuck(listed(names), n) + (leave.held ? ` ${leave.held}` : "");
    // The shortest is for a narrow sidebar. It leaves out what to do, so Home rather says it all on a line of its own.
    const said = fits(
      [
        ...(n > 2 ? [stuck(`${names[0]} and ${n - 1} more`, n)] : [whole]),
        ...(leave.held && n <= 2 ? [stuck(listed(names), n)] : []),
        stuck(n, n),
      ],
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
  const reasons = [...(then ? own.map((who) => `${who}${then}.${more}`) : []), ...own.map((who) => `${who}.${more}`)];
  if (next || away || done) {
    const what = next && !done ? `Next to see: ${next.what}` : null,
      full = done
        ? "See Activity for what changed."
        : what
          ? `${what}${next.when ? `, ${next.when}` : ""}.`
          : "Questions wait for you here.",
      options = [full + more, ...(what && next.when ? [`${what}.${more}`] : []), ...(what ? reasons : [])],
      said = fits(options, more.trim()),
      tip = [
        lead !== fullLead && fullLead,
        said.rest !== full + more && full,
        what && next.why,
        what && next.said,
        then && !said.rest.includes(then) && `${own[0]}${then}.`,
      ]
        .filter(Boolean)
        .join("\n");
    return { ...said, tip: tip || null };
  }
  const said = fits(reasons, more.trim());
  const left = [n > 1 && listed(names), then && !said.rest.includes(then) && `${own[0]}${then}.`]
    .filter(Boolean)
    .join("\n");
  return { ...said, tip: left || null };
}

// One request across Home and the sidebar. Delivery means HQ got the words, only the Inbox's
// read of the autopilot file means it acted on them. Nothing here writes that file.
const REQUEST = "tc.leave.request",
  RETRY_MS = 3 * 60_000;
const expired = (request) => request?.busy && Date.now() >= request.at + RETRY_MS;
// One that failed or was never confirmed says so for this long, since you can have left by then, and the advice comes back after. It's kept, so
// a later press still checks whether HQ got it.
const SAID_MS = NOTE_MS;
const settled = (request) => Boolean(request) && (!request.busy || expired(request));
function shownRequest(address) {
  const request = pending(address);
  return settled(request) && Date.now() >= request.at + SAID_MS ? null : request;
}
function requestDetail(request) {
  if (request?.check && request.busy && !expired(request)) return "Checking whether HQ got the request…";
  if (!expired(request)) return request?.error;
  return request.sent
    ? "HQ hasn't confirmed. You can ask again."
    : "Try again to check whether HQ got the request before sending.";
}
// A row woken by another panel can miss a draw. Check what it actually drew
// on its own panel's tick, even when the rest of Home and the list didn't change.
export function leaveFor(owner, showAdvice = true) {
  const said = toldKept(LEAVE);
  const request = shownRequest(localHq());
  const leave = showAdvice && !request ? leaveOf(said) : null;
  const next = leave && "next" in leave ? leave.next : null;
  const showsAge = next || (leave && "held" in leave);
  owner.leaveDrawn = {
    said,
    request: told(REQUEST),
    marks: toldKept(MARKS),
    mode: awayState(),
    expires: Math.min(
      leave?.go ? validUntil(said.fact) + 1 : Infinity,
      next ? said.fact.next.at * 1000 + NOTE_MS + 1 : Infinity,
      next?.when ? said.fact.next.until * 1000 : Infinity,
      showsAge ? (Math.floor(Date.now() / 60_000) + 1) * 60_000 : Infinity,
      request ? request.at + (settled(request) ? SAID_MS : RETRY_MS) : Infinity,
    ),
  };
  return request ? { request } : leave;
}
export function leaveChanged(owner) {
  const was = owner.leaveDrawn;
  if (!was) return false;
  return (
    !same(was.said, toldKept(LEAVE)) ||
    was.request !== told(REQUEST) ||
    !same(was.marks, toldKept(MARKS)) ||
    was.mode !== awayState() ||
    Date.now() >= was.expires
  );
}
function localHq() {
  const live = terminals().filter((k) => k.state === "live" && isHq(k));
  return live.length === 1 && local(live[0]) ? live[0].address : null;
}
function pending(address) {
  const request = told(REQUEST);
  return request?.address === address && request.mode === awayState() ? request : null;
}
function askHq(address, mode, go, cx) {
  const still = () => address === localHq() && mode === awayState() && leaveOf(toldKept(LEAVE))?.go === go;
  const prior = pending(address);
  if (address !== localHq() || mode !== awayState() || (prior?.busy && !expired(prior))) return;
  const check = prior?.check ?? (prior?.busy && !prior.sent ? prior : null);
  if (go === undefined || !still()) {
    tell(REQUEST, {
      address,
      mode,
      at: Date.now(),
      check,
      error: "Couldn't send to HQ: the advice changed. Try again when HQ is ready.",
    });
    return cx.notify();
  }
  const chat = chatAt(address),
    words = isAway() ? "I'm back." : "Work without me until I'm back.";
  let request = { address, mode, busy: true, at: Date.now(), check };
  tell(REQUEST, request);
  cx.notify();
  outlives(cx, async (cx) => {
    const current = () => pending(localHq()) === request;
    try {
      // A panel can disappear while hc still has the message. Only a definite no permits a second send.
      const arrived =
        check && (await hasArrived(address, { text: words, since: check.at, last: check.at, until: check.until }, cx));
      if (!current()) return;
      if (!arrived) {
        request = { ...request, check: null, at: Date.now() };
        tell(REQUEST, request);
        await deliver(
          { address, chat },
          () => (current() && still() ? words : null),
          cx,
          (until) => {
            if (current()) {
              request = { ...request, until };
              tell(REQUEST, request);
            }
          },
          null,
          current,
        );
      }
      if (current()) tell(REQUEST, { ...request, at: Date.now(), check: null, sent: true });
    } catch (error) {
      if (current())
        tell(
          REQUEST,
          error.maybe
            ? {
                address,
                mode,
                at: Date.now(),
                check: request.check ?? request,
                error: "Couldn't check whether HQ got the request. Try again to check.",
              }
            : { address, mode, at: Date.now(), error: `Couldn't send to HQ: ${error.message}.` },
        );
    }
    cx.notify();
  });
}

// `owner` holds the card open in its own view. The folded list stays up with it.
export function leaveControl(t, id, can, trigger, owner) {
  const address = localHq(),
    away = isAway(),
    open = Boolean(address && owner.leaveOpen === address);
  const action = away ? "I'm back" : "Work without me";
  const [title, ...under] = (can.tip || action).split("\n");
  const button = trigger.when(!open, tipOn(t, id, { title, under }));
  if (!address) return button;
  const change = (up, cx) => {
    owner.leaveOpen = up ? address : null;
    if (up) owner.cards?.hide(cx);
    cx.notify();
  };
  const press = button
    .map(lightsWords(t, id, { x: 3, inside: Boolean(owner.cards) }))
    .role("button")
    .tab_index(0)
    .focus((s) => s.bg(t.selected))
    .map(
      panelKeys(t, (e, cx) => {
        if (e.is_held || !(e.key === "enter" || e.key === "space" || (open && e.key === "escape"))) return;
        cx.stop_propagation();
        change(!open, cx);
      }),
    )
    .accessibility_label(`${can.lead} ${can.rest} ${action}`);
  const menu = Popover.new(`${id}-menu`).open(open).on_open_change(change).trigger(press);
  if (open) {
    const request = shownRequest(address),
      mode = awayState(),
      go = leaveOf(toldKept(LEAVE))?.go;
    menu.content(leaveCard(t, id, away, request, (cx) => askHq(address, mode, go, cx)));
  }
  return (
    div()
      .min_w(0)
      // The card opens by Herdr's own popover, so this is where a press on it is heard.
      .map(named(id))
      .on_click((_e, cx) => cx.stop_propagation())
      .child(menu)
  );
}

export function leaveCard(t, id, away, request, send) {
  const { box, rim, drop } = lookOf(t);
  const busy = request?.busy && !expired(request);
  const detail =
    requestDetail(request) ||
    (request?.sent
      ? "Waiting for HQ to confirm."
      : request?.busy
        ? "Sending to HQ…"
        : away
          ? "HQ keeps working, and questions wait for you here."
          : "HQ keeps working until you come back. Questions wait for you here.");
  return v_flex()
    .id(`${id}-card`)
    .w(254)
    .mt(drop)
    .p(12)
    .pt(5) // A line has 7px over its letters, so they start as far down as the button is from the foot.
    .gap(8)
    .rounded(box)
    .border_1()
    .border_color(rim)
    .bg(t.popover)
    .map(raised.menu)
    .text_size(TEXT)
    .line_height(LINE_TALL)
    .text_color(t.foreground)
    .child(div().map(textStyle.label).child("Autopilot"))
    .child(
      div()
        .id(`${id}-says`)
        .min_h(2 * LINE_HIGH) // The button stays under the pointer, however little it says.
        .text_color(request?.error ? t.wrong : t.muted)
        .child(pretty(detail)),
    )
    .child(
      solidButton(`${id}-send`, away ? "I'm back" : "Work without me", t, send, busy ? BUSY : false).when(!busy, (el) =>
        el
          .role("button")
          .tab_index(0)
          .focus((s) => s.border_1().border_color(t.foreground))
          .map(
            panelKeys(t, (e, cx) => {
              if (e.is_held || (e.key !== "enter" && e.key !== "space")) return;
              cx.stop_propagation();
              send(cx);
            }),
          ),
      ),
    );
}
