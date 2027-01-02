// All panels run in one script engine of 256MB, and every load of a panel's code stays in it until the engine is replaced, so installs
// fill it until every panel fails (docs/mods.md, "Every load of a panel's code stays in memory"). Herdr starts a new one by itself only
// when a panel on screen reloads while the engine is three quarters full, so this gets there on purpose: asked by the installer
// (fresh-engine.mjs), or once there's little room left for memory or tasks, it fills the engine and saves a file of its own.
// Take it out once Herdr fixes #1681, #1578 and #1643: this file and its test, fresh-engine.mjs and its test, and the lines that name
// them in shared/motion.js, mods/tc-side/main.js, install.sh and install-mods.sh. `filter` and `find` below stay until its engine frees what
// they turn down.

import { appHome, notify, readTextFile, run, window, writeTextFile } from "herdr";
import { anySending } from "./doc-answers.js";
import { anyFixing } from "./failures.js";
import { noted } from "./error-log.js";
import { isInBox, isTyping } from "./keep-typing.js";
import { keepBoxes } from "./one-box.js";
import { behindOnDisk, savedMark } from "./word-net.js";
import { write, writes } from "./one-read.js";
import { dragsTab } from "./hand-over.js";
import { changesSending } from "./panel-tab.js";
import { idleSeconds } from "./tell-outside.js";
import { onPc } from "./where.js";
import { scrolling, sliding } from "./quiet.js";
import { RESTS_MS } from "./undo-time.js";

const MB = 1 << 20,
  ONE = 4, // MB
  FREE = 36, // MB left for the panels to draw while the new engine starts.
  GOOD_MS = 45_000; // An older ask is from an install that gave up.
// The engine clears what isn't used once it holds half as much again as was left the last time, so from 171MB in use for good on it never
// does again and every panel fails within minutes. An install adds up to 18. Since it's cleared long before that point (clearing.js), what's
// free says little of how much is in use for good, so what its last clearing left counts as well. Counting loads can't tell: with your own docs
// and log in them they hold twice what a tidy private window does.
const KEPT = 150,
  LOW = 40,
  LAST = 16, // Below this even asking Herdr to replace the engine could close the window.
  STILL_MS = 60_000,
  URGENT_MS = 3000, // Only near the memory or host task limit.
  AGAIN_MS = 600_000, // No more than two starts in this much time, even across engines.
  PRESSURE_MS = 3_600_000; // At most one ordinary pressure restart an hour, even if a clearing dipped below 150 MB.
// Herdr also refuses the 1025th thing our panels wait for, and then none of them can load or read. At rest they wait for about 160.
// With no room for this many more at two looks in a row it's a leak, not a moment's work, and there's still room to save the file.
const ROOM = 300,
  LAST_ROOM = 60, // With no room for even these, take the next safe pause.
  COUNT_MS = 60_000;

// Up to 0.1.21 the engine never frees what a filter or find on `map.values()`, a set or any other iterator turns down. As such an engine is
// dropped it finds that still there and ends Herdr's whole window, as on 2026-12-26 (guide/code.md, "What ends the whole window"). So both are
// made of steps that free what they pass. For every panel, and before any draws, since this file loads with the first one.
const steps = globalThis.Iterator?.prototype;
if (steps) {
  steps.filter = function (keep) {
    return this.flatMap((one, at) => (keep(one, at) ? [one] : []));
  };
  steps.find = function (is) {
    let at = 0;
    for (const one of { [Symbol.iterator]: () => this }) if (is(one, at++)) return one;
  };
}

// Every panel's own copy of this file adds one as it loads. A new engine starts without it. One from before the lines above has no `sound`: it may
// hold such things already, so nothing here may have it dropped.
const all = (globalThis.tcEngine ??= {
  id: Math.random().toString(36).slice(2, 10),
  loads: 0,
  told: 0,
  held: [],
  busy: 0,
  sound: true,
});
all.loads += 1;
all.started ??= Date.now();

// Herdr swaps above 192 MB. Stop with room to spare instead of allocating right up to a failed save.
const fill = () => {
  while (all.held.length < 256 / ONE && fits(FREE + ONE)) all.held.push(new ArrayBuffer(ONE * MB));
};

// A buffer that's thrown away at once, before anything else is made: with it still there, a clearing would count it as in use.
const fits = (mb) => {
  try {
    new ArrayBuffer(mb * MB);
    return true;
  } catch {
    return false;
  }
};
const hasRoom = (cx, room) => {
  const made = [];
  try {
    while (made.length < room) made.push(cx.timer.after(1, () => {}));
  } catch {} // Refused: that's what is asked here.
  for (const one of made) one.cancel();
  return made.length === room;
};
const isCrowded = (cx, now) => {
  if (now - (all.countedAt ?? -Infinity) >= COUNT_MS) {
    const short = !hasRoom(cx, ROOM);
    Object.assign(all, { countedAt: now, short, crowded: short && all.short });
  }
  return all.crowded && !hasRoom(cx, ROOM); // It may be over since.
};
const pointer = () => JSON.stringify(globalThis.window?.mouse_position?.() ?? null);
// isInBox and isTyping both skip the temporary input that takes keys as a panel reloads.
const takingKeys = () =>
  Object.values(globalThis[Symbol.for("tc.typing")]).some(({ box }) => box?.left && !box.left.lost);
function busy() {
  // Even after a save, the next key could go to a terminal if the box loses focus.
  if (isTyping() || isInBox() || takingKeys()) return "text box";
  if (recent(all.undoAt, Date.now(), RESTS_MS)) return "undo";
  if (dragsTab()) return "drag";
  if (scrolling() || sliding()) return "scroll or slide";
  if (anySending() || changesSending() || anyFixing()) return "send";
  return null;
}
// Only Herdr's status lists the overlays. A failed check cannot rule one out.
async function covered() {
  try {
    const { code, stdout } = await onPc("herdr-app", ["status"], { timeout: 5000 });
    const { errors, overlays } = JSON.parse(stdout);
    if (/out of memory|Null\\"null\\"/i.test(JSON.stringify(errors ?? []))) ranOut();
    return code !== 0 || !overlays.every((name) => name === "tc-notice");
  } catch {
    return true;
  }
}
const SAVED = "tc.engine.saved";
// Even copies of one panel can have separate stores. Our flush cannot confirm another
// copy's write. Only a known panel name can reach the notice or the log.
const panels = new Map([
  ["tc-docs", "Docs"],
  ["tc-changes", "Changes"],
  ["tc-side", "the sidebar"],
]);
function waitingOnDisk() {
  const behind = behindOnDisk();
  return behind.length ? (panels.get(behind[0]) ?? "save") : null;
}
const waitingFor = () => (keepBoxes() === true ? waitingOnDisk() : "save");
// A later write in shared.json proves Herdr persisted the shared drafts.
// Read outside the engine: the file can exceed readTextFile's 1 MB limit.
async function savedAt(cx) {
  const waiting = waitingFor();
  if (waiting) return waiting;
  // An exhaustion warning can save again within the same clock tick.
  const stamp = `${all.id}:${writes()}`;
  write(SAVED, stamp);
  const before = { shared: writes(), boxes: savedMark() };
  // After Send or Cancel, give the owner two of its half-second turns to take
  // the old draft off disk. A change during that second invalidates this check.
  await cx.sleep(1000);
  const result = await onPc(
    "node",
    [
      "-e",
      `const [file,key,stamp]=process.argv.slice(1), end=Date.now()+2000;
    function check(){
      if(JSON.parse(require('node:fs').readFileSync(file,'utf8'))[key]===stamp) console.log('saved');
      else if(Date.now()<end) setTimeout(check,100);
    }
    check()`,
      `${appHome()}/shared.json`,
      SAVED,
      stamp,
    ],
    { timeout: 5000 },
  ).catch(() => null);
  return result?.code === 0 && result.stdout.trim() === "saved" ? before : "save";
}
// The stamp covers shared.json. Local storage writes have their own queue.
async function flushed(before) {
  if (typeof before === "string") return before;
  try {
    await localStorage.flush();
    return before;
  } catch {
    return "save";
  }
}
async function checkDisk(cx, pause = 0) {
  const before = await savedAt(cx);
  if (typeof before !== "string" && (await covered())) return "overlay";
  // A stationary press can begin while we wait for the disk or the overlay list.
  if (pause && ((await idleSeconds()) ?? 0) * 1000 < pause) return "input";
  return flushed(before);
}

// Synchronous all the way to the handoff. Even returning from an async helper after
// the last keepBoxes lets a queued change slip between the two.
function checkSaved(before) {
  if (typeof before === "string") return before;
  const waiting = waitingFor();
  if (waiting) return waiting;
  // Asking again can itself discover a missed key or start a local write.
  return writes() === before.shared && savedMark() === before.boxes ? null : "changed while saving";
}
const blocked = (before) => busy() ?? checkSaved(before);

// Saving a file to retry a panel that didn't start also reloads its copies that did. Hand off in the
// same turn as the final draft check, and never overlap a restart or a second disk check.
// An engine that restarts waits for a minute of quiet. One panel is back in a moment with all its words, and an empty place is in the way until
// then, so a pause in your typing is enough.
export async function reloadSafely(cx, retry) {
  const now = Date.now(),
    active = window()?.active !== false,
    at = pointer();
  const unsafe = () =>
    !all.sound ||
    all.exhausted ||
    all.restarting ||
    recent(all.ownAt, Date.now(), GOOD_MS) ||
    globalThis.tcClearing?.over ||
    globalThis.tcClearing?.left >= KEPT ||
    busy();
  if (recent(all.busy, now, GOOD_MS) || unsafe() || (active && window()?.platform !== "windows")) return;
  all.busy = now;
  try {
    if (active && ((await idleSeconds()) ?? 0) * 1000 < URGENT_MS) return;
    const before = await checkDisk(cx, active ? URGENT_MS : 0);
    if (all.busy !== now || unsafe() || pointer() !== at || active !== (window()?.active !== false)) return;
    // A reload at 192 MB can replace the whole engine. Leave room for the new views as well.
    if (!fits(256 - KEPT) || checkSaved(before)) return;
    all.busy = 0; // The panel that's loaded again can be the one that asks, and then nothing below runs.
    await retry();
  } finally {
    if (all.busy === now) all.busy = 0;
  }
}

const unsaved = () =>
  notify({
    level: "error",
    title: "Drafts may be unsaved",
    body: "Refresh paused. Copy your drafts before closing Herdr.",
  });
const reminder = (panel) => `Open ${panel} so Herdr can finish saving what you typed.`;
function remind(now, urgent, why) {
  // Any other delay can keep us from reaching the disk check. It says nothing
  // about whether a pending save caught up. Never use this answer for a restart.
  let pending = why;
  if (why !== "save" && ![...panels.values()].includes(why)) {
    if (!urgent && !all.waiting && !all.reminder) return;
    // Files writes after a pause. While it has the keyboard, only warn for another
    // panel's overdue storage. The real restart still needs every box to say yes.
    const editing = globalThis[Symbol.for("tc.typing")]["tc-files"]?.box && (why === "text box" || isInBox());
    pending = editing ? waitingOnDisk() : waitingFor();
  }
  if (all.reminder && !behindOnDisk().some((mod) => reminder(panels.get(mod)) === all.reminder))
    all.reminder = undefined;
  if (!pending) {
    all.waiting = undefined;
    return;
  }
  if (all.waiting?.pending !== pending) all.waiting = { pending, since: now, told: false };
  if (!urgent || all.waiting.told || now - all.waiting.since < 30_000) return;
  if (pending !== "save") {
    all.reminder = reminder(pending);
    notify({ level: "info", title: all.reminder });
  } else unsaved();
  all.waiting.told = true;
}
// The restart button and the new row of tabs use the same local storage. The
// ordinary disk check flushes this too, before the last synchronous draft check.
const PLACE = "tc.restart.place";
async function place(...args) {
  const result = await onPc(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-File", `${appHome()}/mods/tc-tabs/window-place.ps1`, ...args],
    { timeout: 5000 },
  );
  if (result.code !== 0) throw Error("Window placement failed");
  return result.stdout.trim();
}
const validPlace = (value) => /^-?\d+,-?\d+,\d+,\d+,[01]$/.test(value);
export async function restoreWindow() {
  const saved = localStorage.getItem(PLACE);
  if (!saved) return;
  localStorage.removeItem(PLACE);
  const [at, bounds] = saved.split(":");
  if (window()?.platform === "windows" && recent(Number(at), Date.now(), GOOD_MS) && validPlace(bounds))
    await place("-After", at, "restore", bounds);
}

// Only a press on the notice can restart the window. Never restart it on a timer.
export async function restartWindow(cx) {
  if (!all.exhausted || all.restarting) return;
  all.restarting = true;
  try {
    if (!busy() && window()?.platform === "windows") {
      // Placement is optional. A missing helper mustn't strand a dying engine.
      const bounds = await place("read").catch(() => null);
      if (validPlace(bounds)) localStorage.setItem(PLACE, `${Date.now()}:${bounds}`);
      else console.log("tc-tabs: couldn't read the window position before restart");
    }
    if (!busy() && !blocked(await checkDisk(cx))) return run("app.restart");
  } catch {
    // A dying engine may not be able to read its boxes.
  } finally {
    all.restarting = false;
  }
  localStorage.removeItem(PLACE);
  unsaved();
}

// From a draw's catch, before even formatting its error. A later successful draw can't make dropping this engine safe.
export function ranOut() {
  all.exhausted = true;
  all.held.length = 0;
}

const save = async (path, what) => writeTextFile(path, `${JSON.stringify(what)}\n`, await readTextFile(path));
const recent = (at, now, ms) => Number.isFinite(at) && at <= now && now - at < ms;
// Ignore an unreadable request. An unreadable restart history must block a swap.
async function marker(path) {
  try {
    const previous = await readTextFile(path);
    if (previous == null) return { previous, starts: [] };
    const { id, at, starts = [], reasons, pressureAt } = JSON.parse(previous);
    if (Number.isFinite(at) && Array.isArray(starts) && starts.every(Number.isFinite))
      return { previous, id, at, starts, pressureAt, why: reasons?.at(-1)?.why };
  } catch {}
  return null;
}
function warn(now, why) {
  const limit = why === "restart limit";
  if (limit ? all.limited : all.reported) return;
  const pressure =
    why === "input"
      ? "Panel memory warning. A restart is waiting for input to stop."
      : why === "text box"
        ? "Panel memory warning. A restart is waiting for a text box to lose focus."
        : "Panel memory is nearly full.";
  const says = limit
    ? "Panel restart limit reached. Hold installs and protect unsaved drafts. Do not force a refresh."
    : `${pressure} Hold installs, keep the window open and protect unsaved drafts. Do not force a refresh.`;
  noted({ panel: "tc-side", says, trace: [`Engine ${all.id}: ${why}`] }, now);
  all.reported = true;
  if (limit) all.limited = true;
}

async function warnToClose(cx, now) {
  // An older check can resume while this one is still confirming the save.
  if (all.warned || now - (all.warning ?? -Infinity) < GOOD_MS) return;
  all.warning = now;
  let saved = false;
  try {
    saved = checkSaved(await flushed(await savedAt(cx))) === null;
  } catch {} // Never promise a save we couldn't confirm.
  const body = saved
    ? "Your drafts were saved. Close Herdr’s window and open it again. Your terminals will keep running."
    : "Copy any drafts you can. Some saves couldn’t be confirmed. Close Herdr’s window and open it again.";
  noted({ panel: "tc-side", says: `Panel memory is full. Hold installs. ${body}`, trace: [`Engine ${all.id}`] }, now);
  notify({ level: "error", title: "Restart Herdr’s window", body, action: { name: "tc-tabs.restart-window" } });
  all.warned = true;
}

// One sample per two-second look, on the sidebar's report and on the marker the next engine inherits.
// Keep only fixed reasons and times. A pointer location or the words in a box don't belong in a log.
function record(now, why) {
  const reasons = (all.reasons ??= []);
  while (reasons.length && reasons[0].at < now - 90_000) reasons.shift();
  if (why) reasons.push({ at: now, why });
  return reasons;
}

// The sidebar's foot looks every other second. It says how much has piled up, and does what the installer asks for.
export async function tendEngine(cx, now = Date.now()) {
  const checking = recent(all.busy, now, GOOD_MS);
  try {
    if (!all.exhausted && !fits(LAST)) ranOut();
    // Don't wait on a slow input or disk check to save the last words.
    if (checking) {
      if (all.exhausted) await warnToClose(cx, now);
      return;
    }
    all.busy = now;
    const beganCheck = Date.now();
    const app = appHome();
    const starting = recent(all.ownAt, now, GOOD_MS);
    if (!starting) all.held.length = 0;
    const { left, over } = globalThis.tcClearing ?? {};
    const urgent = over || left >= 171 || (!starting && !fits(LOW));
    // Zero means this engine hasn't measured a clearing yet. Once a clearing
    // succeeds below the line, later growth is a new reason to replace it.
    if (!urgent && left > 0 && left < KEPT) all.loop = false;
    const repeated = all.urgent && urgent;
    all.urgent = urgent;
    const report = async (why) => {
      if (all.exhausted) {
        await warnToClose(cx, now);
        why = "exhausted";
      } else if (why !== undefined) {
        remind(now, urgent, why);
        if (why === "restart limit" || (repeated && !starting)) warn(now, why);
      }
      const { id, loads, sound, started } = all;
      const state = {
        id,
        loads,
        sound,
        started,
        tight: urgent || starting,
        exhausted: Boolean(all.exhausted),
      };
      const reasons = record(now, why);
      const key = JSON.stringify([state, why ?? ""]);
      if (all.told === key && now - all.checked < 15_000) return;
      // Only a panel loaded in this engine can read ahead. Include the last clearing without adding a probe or a write.
      await save(`${app}/panel-engine.json`, {
        ...state,
        checked: now,
        keptMB: left,
        clearedAt: globalThis.tcClearing?.clearedAt,
        panels: globalThis.tcPieces && Object.keys(globalThis.tcPieces.of),
        ...(reasons.length && { reasons }),
      });
      all.told = key;
      all.checked = now;
    };
    if (all.exhausted) return await report("exhausted");
    if (!all.sound) return await report("old engine");
    const began = `${app}/mods/tc-side/engine.json`;
    // Check on the first high reading, even during startup, before reporting pressure to HQ.
    let last;
    if (all.loop == null && (urgent || left >= KEPT)) {
      last = await marker(began);
      if (!last) return await report("marker unreadable");
      all.loop =
        (last.why === "pressure" || last.why === "failed clearing") &&
        last.at <= now &&
        Math.abs(last.at - all.started) < GOOD_MS;
      if (all.loop) {
        noted(
          {
            panel: "tc-side",
            says: "Panel memory was already full after a restart. Hold installs. Do not force a refresh.",
            trace: [`Engine ${all.id}`],
          },
          now,
        );
        all.reported = true;
      }
    }
    const at = pointer();
    if (at !== all.pointer) Object.assign(all, { pointer: at, movedAt: now });
    if (starting || now - all.started < 60_000) return await report("starting");
    const asked = await marker(`${app}/panel-engine-ask.json`);
    const requested = asked?.id === all.id && recent(asked.at, now, GOOD_MS);
    const nearLimit = urgent || !hasRoom(cx, LAST_ROOM);
    const ordinary = !requested && !nearLimit;
    if (ordinary && all.loop) return await report("full after restart");
    if (ordinary && !(left >= KEPT) && !isCrowded(cx, now)) {
      return await report("");
    }
    const activity = busy();
    if (activity) return await report(activity);
    const active = window()?.active !== false;
    const pause = nearLimit ? URGENT_MS : STILL_MS;
    if (active && now - all.movedAt < pause) return await report("pointer");
    last ??= await marker(began);
    if (!last) return await report("marker unreadable");
    const starts = last.starts.filter((at) => recent(at, now, AGAIN_MS));
    if (starts.length >= 2) return await report("restart limit");
    if (!requested && !over && (recent(all.ownAt, now, AGAIN_MS) || recent(last.at, now, AGAIN_MS)))
      return await report("ten-minute wait");
    if (ordinary && recent(last.pressureAt, now, PRESSURE_MS)) return await report("hourly pressure limit");
    // If the file was written but Herdr didn't reload, give it as long again without the buffers.
    if (recent(all.ownAt, now, GOOD_MS * 2) && !requested) return await report("no new engine yet");
    // HIDIdleTime alone cannot distinguish a held mouse button from a pause on a Mac.
    if (active && window()?.platform !== "windows") return await report("active window");
    if (active && ((await idleSeconds()) ?? 0) * 1000 < pause) return await report("input");
    await report();
    if (all.exhausted) return;
    const stopped = blocked(await checkDisk(cx, active ? pause : 0));
    if (!fits(LAST)) ranOut();
    if (all.exhausted) return await report("exhausted");
    if (pointer() !== at || active !== (window()?.active !== false)) return await report("pointer or focus changed");
    if (stopped) return await report(stopped);
    all.waiting = undefined;
    all.reminder = undefined;
    // The ten minutes start at the handoff. Checking disk and input can take seconds.
    const handoff = now + (Date.now() - beganCheck);
    if (requested && !recent(asked.at, handoff, GOOD_MS)) return await report("expired request");
    all.ownAt = handoff;
    fill();
    // No asynchronous read between the final check and handing the file to Herdr.
    starts.push(handoff);
    const reasons = record(handoff, over ? "failed clearing" : requested ? "installer" : "pressure");
    const pressureAt = ordinary ? handoff : last.pressureAt;
    await writeTextFile(
      began,
      JSON.stringify({ after: all.id, at: handoff, starts, reasons, pressureAt }),
      last.previous,
    );
  } catch (e) {
    all.held.length = 0;
    if (e == null || /out of memory/i.test(e?.message ?? e)) ranOut();
    console.log(`The panels' script engine couldn't be looked after: ${e?.message ?? e}`);
  } finally {
    if (!checking && all.busy === now) all.busy = 0;
  }
}
