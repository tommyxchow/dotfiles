#!/usr/bin/env node
// Records a captioned walkthrough video of a page in a headless Chrome of its
// own, cuts the dead time, and checks the result so nobody has to watch it to
// know it worked. No packages: Chrome is driven over its DevTools protocol with
// Node's built-in WebSocket, and Chrome itself does the image work. A walk can
// also record a Playwright page instead, using the checked project's own
// Playwright. ffmpeg is used only when it is on PATH. See
// references/walkthrough.md.

import { spawn, spawnSync } from "node:child_process";
import { createReadStream, existsSync, realpathSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import http from "node:http";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { UI_FONT, annotation, fontCss, fontSource, lookOf, pageTheme, typeSize } from "./appearance.mjs";

export const DEFAULTS = {
  width: 1280,
  height: 720,
  thumbWidth: 160,
  thumbHeight: 90,
  // Grey levels a thumbnail pixel has to move before it counts as changed,
  // which keeps JPEG noise from reading as motion.
  pixelDelta: 24,
  // Share of thumbnail pixels that must change for a frame to count as motion.
  // A 48px spinner on a 1280x720 page moves about 0.3%, so it stays static.
  minChange: 0.01,
  sceneChange: 0.08,
  // Any change at all, about six thumbnail pixels: the cursor moving counts.
  // Below this, a step's frames show nothing new.
  captureChange: 0.0005,
  // Frames this long after a click, keypress, step, or navigation always play,
  // so the cursor glide and click ripple survive the cut.
  eventWindowMs: 900,
  staticHoldMs: 400,
  captionHoldMs: 1500,
  endHoldMs: 1500,
  settleMs: 500,
  // The caption bar sits in the bottom 12%, so change and blank checks skip it.
  captionBand: 0.12,
  blankStd: 4,
  blankShare: 0.5,
  // A caption-only change reads as frozen to freezedetect, so two quiet steps
  // in a row can hold about 3.5s; a stalled capture runs far longer.
  freezeSeconds: 5,
  fps: 30,
  maxTiles: 24,
  cut: true,
  keepFrames: false,
};

// ---------- pure helpers (tested in walk.test.mjs) ----------

export function changeShare(a, b, { width, rows, pixelDelta }) {
  const end = width * rows;
  let changed = 0;
  for (let i = 0; i < end; i++) {
    if (Math.abs(a[i] - b[i]) > pixelDelta) changed++;
  }
  return changed / end;
}

export function lumaStd(a, { width, rows }) {
  const end = width * rows;
  let sum = 0;
  let sumSq = 0;
  for (let i = 0; i < end; i++) {
    sum += a[i];
    sumSq += a[i] * a[i];
  }
  const mean = sum / end;
  return Math.sqrt(Math.max(0, sumSq / end - mean * mean));
}

function thumbGeometry(opts) {
  return {
    width: opts.thumbWidth,
    rows: Math.round(opts.thumbHeight * (1 - opts.captionBand)),
    pixelDelta: opts.pixelDelta,
  };
}

// Marks each frame active (motion worth playing) or static. A frame is compared
// with the last active frame, not its neighbour, so a slow change still adds up
// while a spinner turning in place never does.
export function classifyFrames(frames, events, opts) {
  const geo = thumbGeometry(opts);
  let ref = null;
  return frames.map((frame) => {
    const nearEvent = events.some((e) => frame.t >= e.t && frame.t - e.t <= opts.eventWindowMs);
    const active = ref === null || nearEvent || changeShare(ref, frame.thumb, geo) >= opts.minChange;
    if (active) ref = frame.thumb;
    return { ...frame, active };
  });
}

// Turns classified frames into a timeline of { index, ms }. Static frames fold
// into the frame before them, and each frame's hold is capped, which is what
// cuts the waiting out.
export function planCut(frames, steps, endT, opts) {
  const stepStarts = new Set();
  const stepEnds = new Set(steps.map((step) => lastFrameBy(frames, step.end)).filter((i) => i >= 0));
  for (const step of steps) {
    // The caption shows from the first frame painted after it was drawn.
    const index = frames.findIndex((f) => f.t >= (step.captionAt ?? step.start));
    if (index >= 0) stepStarts.add(index);
  }
  const items = [];
  frames.forEach((frame, i) => {
    const rawMs = (i + 1 < frames.length ? frames[i + 1].t : endT) - frame.t;
    // A step's first and settled last frames always play, so a small late
    // result, like a toast, is in the video as it is on the contact sheet.
    const kept = frame.active || stepStarts.has(i) || stepEnds.has(i) || i === frames.length - 1;
    if (opts.cut && !kept && items.length > 0) {
      const last = items[items.length - 1];
      last.rawMs += rawMs;
      last.folded = true;
    } else {
      items.push({ index: i, rawMs, folded: false, stepStart: stepStarts.has(i) });
    }
  });
  let deadRawMs = 0;
  let deadKeptMs = 0;
  items.forEach((item, i) => {
    if (!opts.cut) {
      item.ms = item.rawMs;
      return;
    }
    const isLast = i === items.length - 1;
    const cap = isLast ? opts.endHoldMs : item.stepStart ? opts.captionHoldMs : opts.staticHoldMs;
    item.ms = isLast ? cap : Math.min(item.rawMs, cap);
    if (item.folded || item.rawMs > cap) {
      deadRawMs += item.rawMs;
      deadKeptMs += item.ms;
    }
  });
  // Every step gets at least the caption time in the video, added to its
  // first frame, so a fast step's caption can still be read.
  if (opts.cut) {
    for (const step of steps) {
      const own = items.filter((item) => stepAt(frames[item.index].t, steps) === step);
      const first = own.find((item) => item.stepStart) ?? own[0];
      const total = own.reduce((sum, item) => sum + item.ms, 0);
      if (first && total < opts.captionHoldMs) first.ms += opts.captionHoldMs - total;
    }
  }
  const firstT = frames.length ? frames[0].t : endT;
  const rawMs = endT;
  const cutMs = items.reduce((sum, item) => sum + item.ms, 0);
  return {
    items,
    rawMs,
    cutMs,
    // The time before the first frame arrived is dead too.
    deadCutShare: opts.cut && deadRawMs + firstT > 0 ? 1 - deadKeptMs / (deadRawMs + firstT) : 0,
  };
}

function lastFrameBy(frames, t) {
  let index = -1;
  frames.forEach((f, i) => {
    if (f.t <= t) index = i;
  });
  return index;
}

// Where a raw moment lands in the cut video.
export function cutTimeAt(t, frames, items) {
  let elapsed = 0;
  for (const item of items) {
    if (frames[item.index].t >= t) return elapsed;
    elapsed += item.ms;
  }
  return elapsed;
}

// Scene-change frames for the contact sheet, plus each step's settled last
// frame, so every step shows even when nothing on screen jumped, and the frame
// at each click or highlight, which shows the box on its target.
export function pickScenes(frames, steps, opts, events = []) {
  const geo = thumbGeometry(opts);
  const picked = new Set();
  let last = null;
  frames.forEach((frame, i) => {
    if (last === null || changeShare(last, frame.thumb, geo) >= opts.sceneChange) {
      picked.add(i);
      last = frame.thumb;
    }
  });
  const required = new Set();
  const pointed = events.filter((e) => e.kind === "click" || e.kind === "highlight").map((e) => e.t);
  // Click tiles are kept only while they fit under the cap with every step's tile.
  const mustShow =
    steps.length + pointed.length <= opts.maxTiles ? [...steps.map((s) => s.end), ...pointed] : steps.map((s) => s.end);
  for (const t of pointed) {
    const index = lastFrameBy(frames, t);
    if (index >= 0) picked.add(index);
  }
  for (const t of mustShow) {
    const index = lastFrameBy(frames, t);
    if (index >= 0) {
      required.add(index);
      picked.add(index);
    }
  }
  let list = [...picked].sort((a, b) => a - b);
  if (list.length > opts.maxTiles) {
    const optional = list.filter((i) => !required.has(i));
    const room = Math.max(0, opts.maxTiles - required.size);
    const stride = optional.length / Math.max(1, room);
    const kept = Array.from({ length: room }, (_, k) => optional[Math.floor(k * stride)]);
    list = [...new Set([...required, ...kept])].sort((a, b) => a - b);
  }
  return list;
}

export function stepAt(t, steps) {
  let current = null;
  for (const step of steps) {
    if (step.start <= t) current = step;
  }
  return current;
}

// Checks that need no ffmpeg: a mostly blank video, a step where the page
// itself didn't change, and a step where the page changed but the recording
// didn't, which is what a stalled capture looks like.
export function builtInChecks(frames, steps, cut, opts) {
  const problems = [];
  if (frames.length < 2) problems.push("capture: fewer than two frames arrived");
  const geo = thumbGeometry(opts);
  const blankMs = cut.items
    .filter((item) => lumaStd(frames[item.index].thumb, geo) < opts.blankStd)
    .reduce((sum, item) => sum + item.ms, 0);
  if (cut.cutMs > 0 && blankMs / cut.cutMs >= opts.blankShare) {
    problems.push(`blank: ${Math.round((100 * blankMs) / cut.cutMs)}% of the video is one flat color`);
  }
  for (const step of steps) {
    const label = `step ${step.n} "${step.caption}"`;
    // A step that only pointed may leave the frame as it was, so it isn't judged.
    if (step.onlyPointed) continue;
    if (step.pageChanged === false) {
      problems.push(`${label}: the page didn't change`);
      continue;
    }
    const before = frames.filter((f) => f.t < step.start).at(-1);
    const after = frames.filter((f) => f.t <= step.end).at(-1);
    // The first step has nothing to compare with, since a fresh tab paints nothing.
    if (!before) continue;
    if (after === before || changeShare(before.thumb, after.thumb, geo) < opts.captureChange) {
      problems.push(`${label}: the page changed but the recording didn't`);
    }
  }
  return problems;
}

export function formatClock(ms) {
  const total = Math.max(0, Math.round(ms));
  const minutes = Math.floor(total / 60000);
  const seconds = ((total % 60000) / 1000).toFixed(1).padStart(4, "0");
  return `${minutes}:${seconds}`;
}

function srtTime(ms) {
  const total = Math.max(0, Math.round(ms));
  const h = String(Math.floor(total / 3600000)).padStart(2, "0");
  const m = String(Math.floor((total % 3600000) / 60000)).padStart(2, "0");
  const s = String(Math.floor((total % 60000) / 1000)).padStart(2, "0");
  const milli = String(total % 1000).padStart(3, "0");
  return `${h}:${m}:${s},${milli}`;
}

export function toSrt(cues) {
  return cues.map((cue, i) => `${i + 1}\n${srtTime(cue.startMs)} --> ${srtTime(cue.endMs)}\n${cue.text}\n`).join("\n");
}

// Reads ffmpeg's blackdetect and freezedetect lines from stderr.
export function parseDetect(stderr, durationS) {
  const black = [...stderr.matchAll(/black_start:([\d.]+) black_end:([\d.]+)/g)].map((m) => ({
    start: Number(m[1]),
    end: Number(m[2]),
  }));
  const freezeStarts = [...stderr.matchAll(/freeze_start: ([\d.]+)/g)].map((m) => Number(m[1]));
  const freezeEnds = [...stderr.matchAll(/freeze_end: ([\d.]+)/g)].map((m) => Number(m[1]));
  const freeze = freezeStarts.map((start, i) => ({ start, end: freezeEnds[i] ?? durationS }));
  return { black, freeze };
}

export function parseDuration(stderr) {
  const m = stderr.match(/Duration: (\d+):(\d+):([\d.]+)/);
  if (m) return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
  // MediaRecorder webm has no duration header, so fall back to the last progress time.
  const times = [...stderr.matchAll(/time=(\d+):(\d+):([\d.]+)/g)];
  const last = times.at(-1);
  return last ? Number(last[1]) * 3600 + Number(last[2]) * 60 + Number(last[3]) : null;
}

// ---------- ffmpeg ----------

export function findFfmpeg() {
  const probe = spawnSync("ffmpeg", ["-hide_banner", "-version"], { encoding: "utf8" });
  return probe.status === 0 ? "ffmpeg" : null;
}

function runFfmpeg(args) {
  const run = spawnSync("ffmpeg", ["-hide_banner", "-nostdin", ...args], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  return { ok: run.status === 0, stderr: run.stderr ?? "" };
}

// blackdetect runs twice, once on the negated picture, because a blank page is
// usually white and blackdetect only sees black. The caption bar is cropped off
// first, so the bar can't hide a blank page, and only a nearly empty frame
// (99.9%, a cursor and nothing else) counts, since a sparse real page, like a
// heading and one button, is 99.6% white.
export function ffmpegChecks(video, opts = DEFAULTS) {
  if (!findFfmpeg()) return { ran: false, problems: [] };
  const crop = `crop=iw:trunc(ih*${1 - opts.captionBand}):0:0`;
  const blank = "blackdetect=d=1:pic_th=0.999:pix_th=0.10";
  const filters = [
    ["black", `${crop},${blank}`],
    ["white", `${crop},negate,${blank}`],
  ];
  // A real-time video always freezes through a static wait, so only a cut one is checked.
  if (opts.cut) filters.push(["frozen", `freezedetect=n=-60dB:d=${opts.freezeSeconds}`]);
  const problems = [];
  let durationS = null;
  for (const [label, filter] of filters) {
    const { ok, stderr } = runFfmpeg(["-i", video, "-vf", filter, "-an", "-f", "null", "-"]);
    if (!ok) {
      problems.push(`${label}: ffmpeg couldn't read the video`);
      continue;
    }
    durationS ??= parseDuration(stderr);
    const found = parseDetect(stderr, durationS ?? 0);
    const spans = label === "frozen" ? found.freeze : found.black;
    for (const span of spans) {
      problems.push(`${label} from ${span.start.toFixed(1)}s to ${span.end.toFixed(1)}s`);
    }
  }
  return { ran: true, problems, durationS };
}

// ---------- Chrome ----------

export function findChrome(env = process.env, platform = process.platform) {
  if (env.CHROME_PATH) return env.CHROME_PATH;
  const candidates = {
    win32: [
      path.join(env.PROGRAMFILES ?? "C:\\Program Files", "Google/Chrome/Application/chrome.exe"),
      path.join(env["PROGRAMFILES(X86)"] ?? "C:\\Program Files (x86)", "Google/Chrome/Application/chrome.exe"),
      path.join(env.LOCALAPPDATA ?? "", "Google/Chrome/Application/chrome.exe"),
      path.join(env["PROGRAMFILES(X86)"] ?? "C:\\Program Files (x86)", "Microsoft/Edge/Application/msedge.exe"),
    ],
    darwin: [
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
      "/Applications/Chromium.app/Contents/MacOS/Chromium",
      "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    ],
  }[platform];
  if (candidates) return candidates.find((p) => existsSync(p)) ?? null;
  for (const name of ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser"]) {
    const which = spawnSync("which", [name], { encoding: "utf8" });
    if (which.status === 0) return which.stdout.trim();
  }
  return null;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Resolves when the promise does or after ms, and clears its timer either way
// so a lost race doesn't keep Node running.
async function within(promise, ms) {
  let timer;
  try {
    return await Promise.race([promise, new Promise((resolve) => (timer = setTimeout(resolve, ms)))]);
  } finally {
    clearTimeout(timer);
  }
}

async function waitForFile(file, timeoutMs, stopped) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline && !stopped()) {
    try {
      const text = await readFile(file, "utf8");
      if (text.includes("\n")) return text;
    } catch {
      // not written yet
    }
    await sleep(100);
  }
  throw new Error(`Chrome didn't open its debugging port within ${timeoutMs / 1000}s`);
}

// How long Chrome gets to start, and to open or close a tab. One that froze would otherwise hold a run for fetch's own five minutes, and
// on a busy computer, like CI's Windows with other tests going, a tab once took over 15 seconds.
const ANSWERS = 60_000;

// A headless Chrome with a throwaway profile and its own debugging port, so it
// never touches a browser someone else has open. picture.mjs uses it too.
// `waits` is how long a start can take, past which it's ended and cleaned up. A first start on a busy machine, like CI's Windows
// runner with other tests going, can take over 15 seconds.
export async function launchChrome({ width, height, waits = ANSWERS }, chrome = findChrome()) {
  if (!chrome) throw new Error("No Chrome found. Install Chrome or set CHROME_PATH.");
  // Named so that herdr-app/test/temp-folder.mjs, which this can't count on having, takes it away after a killed run.
  const profile = await mkdtemp(path.join(os.tmpdir(), `tc-tests-${process.pid}-`));
  const proc = spawn(
    chrome,
    [
      "--headless=new",
      "--remote-debugging-port=0",
      // Nothing is said over this pipe. Chrome closes by itself once its other end is gone, as it is when what started it was killed.
      "--remote-debugging-pipe",
      `--user-data-dir=${profile}`,
      `--window-size=${width},${height}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-extensions",
      "--hide-scrollbars",
      "--mute-audio",
      // The encoder tab plays frames in real time, so it can't be throttled.
      "--disable-background-timer-throttling",
      "--disable-renderer-backgrounding",
      "--disable-backgrounding-occluded-windows",
      "about:blank",
    ],
    // Windows' names for Temp, where Chrome leaves a folder of its own each time, so that goes with the profile.
    {
      stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"], // The last two are that pipe.
      env: { ...process.env, TEMP: profile, TMP: profile },
    },
  );
  const removeProfile = () =>
    rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }).catch(() => {});
  const messages = createInterface({ input: proc.stderr });
  let portFile;
  let failed = false;
  try {
    portFile = await Promise.race([
      waitForFile(path.join(profile, "DevToolsActivePort"), waits, () => failed),
      new Promise((_, reject) => {
        proc.once("error", (error) => reject(new Error(`couldn't start ${chrome}: ${error.message}`)));
        proc.once("exit", (code, signal) =>
          reject(new Error(`Chrome exited before opening its debugging port (${signal ?? code})`)),
        );
        // Chrome can refuse debugging and stay open, even with our own --user-data-dir.
        messages.on("line", (line) => {
          if (line.includes("DevTools remote debugging requires a non-default data directory"))
            reject(
              new Error("Chrome refused remote debugging. On Windows, check that USERPROFILE contains AppData/Local."),
            );
        });
      }),
    ]);
  } catch (error) {
    failed = true;
    proc.kill();
    await removeProfile();
    throw error;
  } finally {
    messages.close();
    // Keep draining the pipe, but a surviving Chrome child can't hold this command open.
    proc.stderr.resume();
    proc.stderr.unref();
  }
  const port = Number(portFile.split("\n")[0]);
  return {
    port,
    async newPage() {
      const res = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, {
        method: "PUT",
        signal: AbortSignal.timeout(ANSWERS),
      });
      const target = await res.json();
      return { id: target.id, cdp: await Cdp.connect(target.webSocketDebuggerUrl) };
    },
    async closePage(id) {
      await fetch(`http://127.0.0.1:${port}/json/close/${id}`, { signal: AbortSignal.timeout(ANSWERS) }).catch(
        () => {},
      );
    },
    async close() {
      const exited = new Promise((resolve) => proc.once("exit", resolve));
      proc.kill();
      await within(exited, 5000);
      await removeProfile();
    },
  };
}

class Cdp {
  #ws;
  #nextId = 1;
  #pending = new Map();
  #handlers = new Map();

  static async connect(url) {
    const ws = new WebSocket(url);
    await new Promise((resolve, reject) => {
      ws.onopen = resolve;
      ws.onerror = () => reject(new Error(`couldn't connect to ${url}`));
    });
    return new Cdp(ws);
  }

  constructor(ws) {
    this.#ws = ws;
    ws.onmessage = (event) => this.#receive(JSON.parse(event.data));
    ws.onclose = () => {
      for (const { reject } of this.#pending.values()) reject(new Error("the browser connection closed"));
      this.#pending.clear();
    };
  }

  #receive(msg) {
    if (msg.id !== undefined) {
      const pending = this.#pending.get(msg.id);
      if (!pending) return;
      this.#pending.delete(msg.id);
      clearTimeout(pending.timer);
      if (msg.error) pending.reject(new Error(`${pending.method}: ${msg.error.message}`));
      else pending.resolve(msg.result);
      return;
    }
    for (const fn of this.#handlers.get(msg.method) ?? []) fn(msg.params);
  }

  send(method, params = {}, timeoutMs = 30000) {
    const id = this.#nextId++;
    this.#ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.#pending.delete(id);
        reject(new Error(`${method} got no answer within ${timeoutMs / 1000}s`));
      }, timeoutMs);
      this.#pending.set(id, { resolve, reject, timer, method });
    });
  }

  on(method, fn) {
    if (!this.#handlers.has(method)) this.#handlers.set(method, []);
    this.#handlers.get(method).push(fn);
  }

  once(method) {
    return new Promise((resolve) => {
      const fn = (params) => {
        const list = this.#handlers.get(method);
        list.splice(list.indexOf(fn), 1);
        resolve(params);
      };
      this.on(method, fn);
    });
  }

  evaluate(expression, timeoutMs) {
    return evaluateOver(this, expression, timeoutMs);
  }

  close() {
    this.#ws.close();
  }
}

async function evaluateOver(cdp, expression, timeoutMs) {
  const result = await cdp.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, timeoutMs);
  if (result.exceptionDetails) {
    const detail = result.exceptionDetails;
    throw new Error(detail.exception?.description ?? detail.text);
  }
  return result.result.value;
}

// A Playwright CDP session in the same shape as Cdp, so a Walk records a
// Playwright page exactly as it records its own Chrome's.
class SessionCdp {
  #session;

  constructor(session) {
    this.#session = session;
  }

  async send(method, params = {}, timeoutMs = 30000) {
    let timer;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${method} got no answer within ${timeoutMs / 1000}s`)), timeoutMs);
    });
    try {
      return await Promise.race([this.#session.send(method, params), timeout]);
    } finally {
      clearTimeout(timer);
    }
  }

  on(method, fn) {
    this.#session.on(method, fn);
  }

  once(method) {
    return new Promise((resolve) => this.#session.once(method, resolve));
  }

  evaluate(expression, timeoutMs) {
    return evaluateOver(this, expression, timeoutMs);
  }

  close() {
    this.#session.detach().catch(() => {});
  }
}

// ---------- the page overlay: caption bar, cursor, click ripple, highlight ----------

// A caption must read over any site. Keep it on the dark surface, even on a light page.
const night = pageTheme("dark"),
  edge = lookOf(night).rule;
const caption = `600 ${typeSize.feature}px "${UI_FONT}",system-ui,sans-serif`;
const OVERLAY = `(() => {
  if (window.__walk) return;
  let root = null;
  const ensure = () => {
    if (root && root.host.isConnected) return root;
    const host = document.createElement('div');
    host.setAttribute('data-walk-overlay', '');
    host.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483647';
    root = host.attachShadow({ mode: 'open' });
    root.innerHTML = \`<style>
      .cursor{position:fixed;left:0;top:0;width:18px;height:18px;margin:-11px 0 0 -11px;border-radius:50%;
        background:${annotation};border:2px solid ${night.foreground};box-shadow:0 0 0 1px rgba(0,0,0,.45);
        transition:transform .35s ease-out}
      .ripple{position:fixed;width:46px;height:46px;margin:-25px 0 0 -25px;border-radius:50%;
        border:3px solid ${annotation};animation:ripple .55s ease-out forwards}
      @keyframes ripple{from{transform:scale(.3);opacity:1}to{transform:scale(1.7);opacity:0}}
      .box{position:fixed;border:3px solid ${annotation};border-radius:${lookOf(night).corner}px;
        box-shadow:0 0 0 5px ${annotation}40}
      .caption{position:fixed;left:0;right:0;bottom:0;padding:11px 20px;
        font:600 ${typeSize.feature}px/1.35 "Walk ${UI_FONT}",system-ui,sans-serif;color:${night.foreground};
        background:${night.background}db;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      [hidden]{display:none}
    </style><div class="box" hidden></div><div class="cursor"></div><div class="caption" hidden></div>\`;
    (document.body ?? document.documentElement).appendChild(host);
    return root;
  };
  const el = (sel) => ensure().querySelector(sel);
  window.__walk = {
    state(s) {
      if (s.caption) this.caption(s.caption);
      el('.cursor').style.transition = 'none';
      this.move(s.x, s.y);
      el('.cursor').offsetWidth;
      el('.cursor').style.transition = '';
    },
    caption(text) { const c = el('.caption'); c.textContent = text; c.hidden = !text; },
    move(x, y) { el('.cursor').style.transform = 'translate(' + x + 'px,' + y + 'px)'; },
    ripple(x, y) {
      const r = document.createElement('div');
      r.className = 'ripple'; r.style.left = x + 'px'; r.style.top = y + 'px';
      ensure().appendChild(r); setTimeout(() => r.remove(), 700);
    },
    box(rect) {
      const b = el('.box');
      if (!rect) { b.hidden = true; return; }
      Object.assign(b.style, { left: rect.x - 4 + 'px', top: rect.y - 4 + 'px',
        width: rect.w + 8 + 'px', height: rect.h + 8 + 'px' });
      b.hidden = false;
    },
  };
})()`;

// Finds a target on the page: a CSS selector, or { text } for the control a
// person would read, the way a user would look for it.
const LOCATE = `(target) => {
  const visible = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  let el = null;
  if (typeof target === 'string') {
    el = [...document.querySelectorAll(target)].find(visible) ?? null;
  } else {
    const want = target.text.trim().toLowerCase();
    const controls = [...document.querySelectorAll('a,button,[role=button],[role=link],[role=tab],[role=menuitem],[role=option],input[type=submit],input[type=button],label,summary,[aria-label]')].filter(visible);
    const textOf = (c) => (c.innerText || c.value || c.getAttribute('aria-label') || '').trim().toLowerCase();
    // A section labelled with a button's words contains that button, so keep the innermost match.
    const innermost = (list) => list.find((c) => !list.some((o) => o !== c && c.contains(o))) ?? null;
    el = innermost(controls.filter((c) => textOf(c) === want)) ?? innermost(controls.filter((c) => textOf(c).includes(want)));
  }
  if (!el) return null;
  el.scrollIntoView({ block: 'center', inline: 'center' });
  const r = el.getBoundingClientRect();
  return { x: r.x, y: r.y, w: r.width, h: r.height };
}`;

const PRESENT = `(target) => {
  if (typeof target === 'string') {
    return [...document.querySelectorAll(target)].some((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
  }
  return document.body.innerText.toLowerCase().includes(target.text.toLowerCase());
}`;

// A cheap fingerprint of what the page holds: its markup, form values, URL, and
// scroll. The overlay lives in a shadow root, so it never changes this.
const FINGERPRINT = `(() => {
  const fields = [...document.querySelectorAll('input,select,textarea')]
    .map((el) => (el.type === 'checkbox' || el.type === 'radio' ? el.checked : el.value));
  const text = location.href + '|' + scrollX + ',' + scrollY + '|' + JSON.stringify(fields) + '|' + document.documentElement.outerHTML;
  let hash = 0;
  for (let i = 0; i < text.length; i++) hash = (hash * 31 + text.charCodeAt(i)) | 0;
  const focus = document.activeElement ? [...document.querySelectorAll('*')].indexOf(document.activeElement) : -1;
  return { page: hash, focus };
})()`;

const KEYS = {
  Enter: { code: "Enter", keyCode: 13, text: "\r" },
  Tab: { code: "Tab", keyCode: 9 },
  Escape: { code: "Escape", keyCode: 27 },
  Backspace: { code: "Backspace", keyCode: 8 },
  ArrowDown: { code: "ArrowDown", keyCode: 40 },
  ArrowUp: { code: "ArrowUp", keyCode: 38 },
  ArrowLeft: { code: "ArrowLeft", keyCode: 37 },
  ArrowRight: { code: "ArrowRight", keyCode: 39 },
  " ": { code: "Space", keyCode: 32, text: " " },
};

// A Playwright locator, as opposed to a CSS selector or { text }.
const isLocator = (target) => typeof target?.boundingBox === "function";

const describe = (target) => {
  if (typeof target === "string") return target;
  return isLocator(target) ? String(target) : `"${target.text}"`;
};

// ---------- the processing page: thumbnails, contact sheet, Chrome's encoder ----------

const processingPage = () => `<!doctype html><meta charset="utf-8"><style>${fontCss(undefined, [600])}</style><script>
const load = async (src) => { const img = new Image(); img.src = src; await img.decode(); return img; };
window.__thumbs = async (names, w, h) => {
  const c = new OffscreenCanvas(w, h); const ctx = c.getContext('2d', { willReadFrequently: true });
  const out = [];
  for (const name of names) {
    ctx.drawImage(await load('/files/frames/' + name), 0, 0, w, h);
    const px = ctx.getImageData(0, 0, w, h).data; const grey = new Uint8Array(w * h);
    for (let p = 0; p < w * h; p++) grey[p] = (px[p * 4] * 77 + px[p * 4 + 1] * 150 + px[p * 4 + 2] * 29) >> 8;
    let s = ''; for (let i = 0; i < grey.length; i += 8192) s += String.fromCharCode(...grey.subarray(i, i + 8192));
    out.push(btoa(s));
  }
  return out;
};
window.__sheet = async (tiles, cols, tw, th) => {
  const label = 30, rows = Math.ceil(tiles.length / cols);
  const c = document.createElement('canvas'); c.width = cols * tw; c.height = rows * (th + label);
  await document.fonts.load('${caption}');
  const ctx = c.getContext('2d'); ctx.fillStyle = '${night.background}'; ctx.fillRect(0, 0, c.width, c.height);
  for (let i = 0; i < tiles.length; i++) {
    const x = (i % cols) * tw, y = Math.floor(i / cols) * (th + label);
    ctx.drawImage(await load('/files/frames/' + tiles[i].name), x, y, tw, th);
    ctx.strokeStyle = '${edge}'; ctx.strokeRect(x + 0.5, y + 0.5, tw - 1, th + label - 1);
    ctx.fillStyle = '${night.foreground}'; ctx.font = '600 ${typeSize.lead}px "${UI_FONT}",system-ui,sans-serif';
    let text = tiles[i].label; while (ctx.measureText(text).width > tw - 16 && text.length > 4) text = text.slice(0, -2) + '…';
    ctx.fillText(text, x + 8, y + th + 20);
  }
  const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
  await fetch('/upload/contact-sheet.png', { method: 'POST', body: blob });
  return blob.size;
};
window.__encode = async (timeline, w, h, fps) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const ctx = c.getContext('2d');
  let next = load('/files/frames/' + timeline[0].name);
  const mime = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find((m) => MediaRecorder.isTypeSupported(m));
  const rec = new MediaRecorder(c.captureStream(fps), { mimeType: mime, videoBitsPerSecond: 2500000 });
  const chunks = []; rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  const stopped = new Promise((r) => (rec.onstop = r));
  ctx.drawImage(await next, 0, 0, w, h);
  rec.start(1000);
  let due = performance.now();
  const tick = 1000 / fps;
  for (let i = 0; i < timeline.length; i++) {
    const img = await next;
    if (i + 1 < timeline.length) next = load('/files/frames/' + timeline[i + 1].name);
    due += timeline[i].ms;
    // The canvas stream only emits a frame when the canvas is painted, so a
    // hold is repainted every tick or it collapses to nothing in the video.
    do {
      ctx.drawImage(img, 0, 0, w, h);
      await new Promise((r) => setTimeout(r, Math.min(tick, Math.max(0, due - performance.now()))));
    } while (performance.now() < due);
  }
  rec.stop(); await stopped;
  const blob = new Blob(chunks, { type: 'video/webm' });
  await fetch('/upload/walk.webm', { method: 'POST', body: blob });
  return { mime, bytes: blob.size };
};
// Draws each pane's latest frame side by side, with the step caption across the bottom.
window.__compose = async (list, pw, ph) => {
  await document.fonts.load('${caption}');
  const n = list[0].srcs.length;
  const c = new OffscreenCanvas(pw * n, ph); const ctx = c.getContext('2d');
  const cache = new Map();
  for (const f of list) {
    for (let i = 0; i < n; i++) {
      const src = f.srcs[i];
      if (!cache.has(src)) cache.set(src, await load('/files/' + src));
      ctx.drawImage(cache.get(src), i * pw, 0, pw, ph);
    }
    for (const src of cache.keys()) if (!f.srcs.includes(src)) cache.delete(src);
    ctx.fillStyle = '${edge}';
    for (let i = 1; i < n; i++) ctx.fillRect(i * pw - 1, 0, 2, ph);
    if (f.caption) {
      ctx.fillStyle = '${night.background}db'; ctx.fillRect(0, ph - 48, pw * n, 48);
      ctx.fillStyle = '${night.foreground}'; ctx.font = '${caption}'; ctx.textBaseline = 'middle';
      let text = f.caption; while (ctx.measureText(text).width > pw * n - 40 && text.length > 4) text = text.slice(0, -2) + '…';
      ctx.fillText(text, 20, ph - 24);
    }
    const blob = await c.convertToBlob({ type: 'image/jpeg', quality: 0.85 });
    await fetch('/upload/frames/' + f.name, { method: 'POST', body: blob });
  }
};
</script>`;

const UPLOADS = new Set(["contact-sheet.png", "walk.webm"]);
const COMPOSED_FRAME = /^frames\/\d{6}\.jpg$/;

// Serves the frames to the processing page and takes its uploads, on loopback only.
export async function serveOutput(outDir) {
  // picture.mjs uses this module's Chrome helpers, so load it once both are ready.
  const { toolPng } = await import("./picture.mjs");
  const server = http.createServer(async (req, res) => {
    // Any site open in a browser can send requests here, so only this page's own count.
    const own = `127.0.0.1:${server.address().port}`;
    if (req.headers.host !== own || (req.headers.origin ?? `http://${own}`) !== `http://${own}`) {
      res.writeHead(403).end();
      return;
    }
    const url = new URL(req.url, "http://127.0.0.1");
    if (req.method === "GET" && url.pathname === "/") {
      res.writeHead(200, { "content-type": "text/html" }).end(processingPage());
      return;
    }
    if (req.method === "GET" && url.pathname.startsWith("/files/")) {
      const file = path.resolve(outDir, decodeURIComponent(url.pathname.slice("/files/".length)));
      if (!file.startsWith(path.resolve(outDir) + path.sep) || !existsSync(file)) {
        res.writeHead(404).end();
        return;
      }
      res.writeHead(200, { "content-type": "image/jpeg" });
      createReadStream(file).pipe(res);
      return;
    }
    const name = url.pathname.slice("/upload/".length);
    if (
      req.method === "POST" &&
      url.pathname.startsWith("/upload/") &&
      (UPLOADS.has(name) || COMPOSED_FRAME.test(name))
    ) {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const bytes = Buffer.concat(chunks);
      await writeFile(path.join(outDir, name), name === "contact-sheet.png" ? toolPng(bytes, "walk.mjs") : bytes);
      res.writeHead(204).end();
      return;
    }
    res.writeHead(404).end();
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { url: `http://127.0.0.1:${server.address().port}/`, close: () => server.close() };
}

// ---------- the walk ----------

class Walk {
  constructor(opts, browser, page) {
    this.opts = opts;
    this.browser = browser;
    this.page = page;
    this.cdp = page?.cdp;
    // Says which pane an error came from in a side-by-side recording.
    this.label = "";
    this.t0 = Date.now();
    this.frames = [];
    this.writes = [];
    this.events = [];
    this.steps = [];
    this.errors = [];
    this.requests = new Map();
    this.cursor = { x: opts.width / 2, y: opts.height / 2 };
    this.caption = "";
  }

  now() {
    return Date.now() - this.t0;
  }

  async start() {
    const { cdp, opts } = this;
    await mkdir(path.join(opts.out, "frames"), { recursive: true });
    cdp.on("Page.screencastFrame", ({ data, metadata, sessionId }) => {
      cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
      const name = `${String(this.frames.length).padStart(6, "0")}.jpg`;
      const t = metadata.timestamp ? metadata.timestamp * 1000 - this.t0 : this.now();
      this.frames.push({ name, t });
      this.writes.push(writeFile(path.join(opts.out, "frames", name), Buffer.from(data, "base64")));
    });
    cdp.on("Runtime.consoleAPICalled", ({ type, args }) => {
      if (type !== "error" && type !== "assert") return;
      const text = args.map((a) => a.value ?? a.description ?? a.type).join(" ");
      this.logError(`console.${type}`, text);
    });
    cdp.on("Runtime.exceptionThrown", ({ exceptionDetails }) => {
      this.logError("uncaught", exceptionDetails.exception?.description ?? exceptionDetails.text);
    });
    cdp.on("Network.requestWillBeSent", ({ requestId, request }) => {
      this.requests.set(requestId, `${request.method} ${request.url}`);
    });
    cdp.on("Network.responseReceived", ({ requestId, response }) => {
      // Chrome asks every page for a favicon, and a dev server without one isn't a finding.
      if (response.status >= 400 && new URL(response.url).pathname !== "/favicon.ico") {
        this.logError("request", `${response.status} ${this.requests.get(requestId) ?? response.url}`);
      }
    });
    cdp.on("Network.loadingFailed", ({ requestId, errorText, canceled }) => {
      if (!canceled) this.logError("request", `${errorText} ${this.requests.get(requestId) ?? ""}`.trim());
    });
    cdp.on("Page.loadEventFired", () => {
      this.restoreOverlay().catch(() => {});
    });
    await Promise.all([cdp.send("Page.enable"), cdp.send("Runtime.enable"), cdp.send("Network.enable")]);
    // A Playwright page is already sized by its context, with any device settings it was given.
    if (!this.page.page)
      await cdp.send("Emulation.setDeviceMetricsOverride", {
        width: opts.width,
        height: opts.height,
        deviceScaleFactor: 1,
        mobile: false,
      });
    // A strict style-src would block the overlay's inline styles.
    await cdp.send("Page.setBypassCSP", { enabled: true });
    // A private family name keeps the recording from changing the site's own text.
    const source = fontSource("SemiBold");
    if (source)
      await cdp.send("Page.addScriptToEvaluateOnNewDocument", {
        source: `document.fonts.add(new FontFace("Walk ${UI_FONT}", "${source}", {weight:"600"}))`,
        runImmediately: true,
      });
    await cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: OVERLAY });
    await cdp.send("Page.startScreencast", {
      format: "jpeg",
      quality: 80,
      maxWidth: opts.width,
      maxHeight: opts.height,
    });
  }

  logError(kind, text) {
    const t = this.now();
    this.errors.push({
      at: new Date(this.t0 + t).toISOString(),
      t,
      step: stepAt(t, this.steps)?.n ?? null,
      kind: `${this.label}${kind}`,
      text,
    });
  }

  async overlay(code) {
    try {
      await this.cdp.evaluate(`${OVERLAY}; ${code}`, 5000);
    } catch {
      // A navigation can wipe the page mid-call; the load handler puts the overlay back.
    }
  }

  restoreOverlay() {
    return this.overlay(`__walk.state(${JSON.stringify({ caption: this.caption, ...this.cursor })})`);
  }

  mark(kind, detail) {
    this.events.push({ t: this.now(), kind, detail });
  }

  flagStep(flag) {
    const step = this.steps.at(-1);
    if (step) step[flag] = true;
  }

  async goto(url) {
    this.mark("goto", url);
    const loaded = this.cdp.once("Page.loadEventFired");
    const result = await this.cdp.send("Page.navigate", { url });
    if (result.errorText) throw new Error(`couldn't open ${url}: ${result.errorText}`);
    await within(loaded, 30000);
    await this.restoreOverlay();
  }

  async step(caption, action) {
    const step = {
      n: this.steps.length + 1,
      caption,
      start: this.now(),
      captionAt: null,
      end: null,
      failed: null,
      pageChanged: null,
      pressedKeys: false,
      clicked: false,
      pointed: false,
      onlyPointed: false,
    };
    this.steps.push(step);
    this.caption = `${step.n}. ${caption}`;
    this.mark("step", caption);
    await this.overlay(`__walk.caption(${JSON.stringify(this.caption)})`);
    step.captionAt = this.now();
    const before = await this.fingerprint();
    try {
      await action?.(this);
      await sleep(this.opts.settleMs);
      const after = await this.fingerprint();
      // A step that only pointed at something is meant to leave the page alone.
      step.onlyPointed = step.pointed && !step.clicked && !step.pressedKeys;
      // Focus counts only in a step that pressed keys, so Tab reads as a
      // change while a click on a dead button, which focuses it, doesn't.
      if (before && after && !step.onlyPointed) {
        step.pageChanged = before.page !== after.page || (step.pressedKeys && before.focus !== after.focus);
      }
    } catch (error) {
      step.failed = error.message;
      this.logError("step failed", `step ${step.n} "${caption}": ${error.message}`);
      throw error;
    } finally {
      step.end = this.now();
    }
  }

  fingerprint() {
    return this.cdp.evaluate(FINGERPRINT, 5000).catch(() => null);
  }

  async locate(target, timeoutMs) {
    if (isLocator(target)) {
      await target.scrollIntoViewIfNeeded({ timeout: timeoutMs });
      const box = await target.boundingBox({ timeout: timeoutMs });
      if (!box) throw new Error(`couldn't find ${describe(target)} on the page`);
      return { x: box.x, y: box.y, w: box.width, h: box.height };
    }
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const box = await this.cdp.evaluate(`(${LOCATE})(${JSON.stringify(target)})`).catch(() => null);
      if (box) return box;
      if (Date.now() > deadline) throw new Error(`couldn't find ${describe(target)} on the page`);
      await sleep(200);
    }
  }

  // Glides the overlay's cursor to the target's centre, with the box around it
  // when withBox, before any real input reaches the page.
  async pointAt(target, timeout, { withBox }) {
    const box = await this.locate(target, timeout);
    const x = Math.round(box.x + box.w / 2);
    const y = Math.round(box.y + box.h / 2);
    this.mark("move", describe(target));
    await this.overlay(`${withBox ? `__walk.box(${JSON.stringify(box)}); ` : ""}__walk.move(${x}, ${y})`);
    this.cursor = { x, y };
    await sleep(450);
    return { x, y };
  }

  async click(target, { timeout = 10000 } = {}) {
    const { x, y } = await this.pointAt(target, timeout, { withBox: true });
    this.flagStep("clicked");
    this.mark("click", describe(target));
    if (isLocator(target)) {
      // Playwright's own click, so its checks that the target is visible,
      // enabled, and not covered still apply.
      await target.click({ timeout });
    } else {
      const mouse = { x, y, button: "left", clickCount: 1 };
      await this.cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
      await this.cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", ...mouse });
      await this.cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", ...mouse });
    }
    await this.overlay(`__walk.ripple(${x}, ${y})`);
    await sleep(400);
    await this.overlay("__walk.box(null)");
  }

  // Points at the target and hovers it, so hover states show, without clicking.
  async moveTo(target, { timeout = 10000 } = {}) {
    this.flagStep("pointed");
    const { x, y } = await this.pointAt(target, timeout, { withBox: false });
    if (isLocator(target)) await target.hover({ timeout });
    else await this.cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
  }

  // Boxes the target for a moment to show where to look, with no input at all.
  async highlight(target, { timeout = 10000, ms = 1200 } = {}) {
    this.flagStep("pointed");
    await this.pointAt(target, timeout, { withBox: true });
    this.mark("highlight", describe(target));
    await sleep(ms);
    await this.overlay("__walk.box(null)");
  }

  async type(target, text, { timeout = 10000 } = {}) {
    await this.click(target, { timeout });
    this.mark("type", describe(target));
    // One character at a time reads like typing in the video; long text goes in at once.
    if (text.length > 40) {
      if (isLocator(target)) await target.page().keyboard.type(text);
      else await this.cdp.send("Input.insertText", { text });
    } else {
      // Each character is a few pixels, under the motion bar, so marking each
      // one keeps the whole word playing instead of jumping.
      for (const ch of text) {
        this.mark("key", ch);
        // Playwright types real key events, which an app listening for keydown needs.
        if (isLocator(target)) await target.page().keyboard.type(ch);
        else await this.cdp.send("Input.insertText", { text: ch });
        await sleep(45);
      }
    }
  }

  async press(key) {
    const spec = KEYS[key];
    if (!spec) throw new Error(`press() knows ${Object.keys(KEYS).join(", ")}, not ${key}`);
    this.mark("press", key);
    if (this.steps.length) this.steps[this.steps.length - 1].pressedKeys = true;
    const base = { key, code: spec.code, windowsVirtualKeyCode: spec.keyCode, nativeVirtualKeyCode: spec.keyCode };
    await this.cdp.send("Input.dispatchKeyEvent", { type: "keyDown", ...base, text: spec.text });
    await this.cdp.send("Input.dispatchKeyEvent", { type: "keyUp", ...base });
  }

  async waitFor(target, { timeout = 30000 } = {}) {
    const deadline = Date.now() + timeout;
    for (;;) {
      const present = await this.cdp.evaluate(`(${PRESENT})(${JSON.stringify(target)})`).catch(() => false);
      if (present) return;
      if (Date.now() > deadline) throw new Error(`${describe(target)} didn't show within ${timeout / 1000}s`);
      await sleep(200);
    }
  }

  wait(ms) {
    return sleep(ms);
  }

  evaluate(expression) {
    return this.cdp.evaluate(expression);
  }

  async finish() {
    await sleep(this.opts.settleMs);
    const endT = this.now();
    await this.stopCapture();
    return this.render(endT);
  }

  async stopCapture() {
    await this.cdp.send("Page.stopScreencast").catch(() => {});
    await Promise.all(this.writes);
    this.cdp.close();
    await this.browser.closePage(this.page.id);
  }

  async render(endT) {
    const server = await serveOutput(this.opts.out);
    const proc = await this.browser.newPage();
    try {
      return await this.process(proc.cdp, server.url, endT);
    } finally {
      proc.cdp.close();
      server.close();
    }
  }

  // Runs on the processing page before the frames are read; panes compose theirs here.
  async prepareFrames() {}

  async process(cdp, url, endT) {
    const { opts } = this;
    await cdp.send("Page.enable");
    const loaded = cdp.once("Page.loadEventFired");
    await cdp.send("Page.navigate", { url });
    await loaded;
    await this.prepareFrames(cdp, endT);

    const thumbs = [];
    for (let i = 0; i < this.frames.length; i += 100) {
      const names = this.frames.slice(i, i + 100).map((f) => f.name);
      const batch = await cdp.evaluate(
        `__thumbs(${JSON.stringify(names)}, ${opts.thumbWidth}, ${opts.thumbHeight})`,
        120000,
      );
      thumbs.push(...batch.map((b64) => new Uint8Array(Buffer.from(b64, "base64"))));
    }
    const frames = classifyFrames(
      this.frames.map((f, i) => ({ ...f, thumb: thumbs[i] })),
      this.events,
      opts,
    );
    const cut = planCut(frames, this.steps, endT, opts);
    const problems = builtInChecks(frames, this.steps, cut, opts);

    const tiles = pickScenes(frames, this.steps, opts, this.events).map((i) => {
      const step = stepAt(frames[i].t, this.steps);
      const at = formatClock(cutTimeAt(frames[i].t, frames, cut.items));
      return { name: frames[i].name, label: step ? `${step.n}. ${step.caption} · ${at}` : `start · ${at}` };
    });
    // Tiles keep the page's shape, so a phone-sized walk isn't stretched sideways.
    const tileWidth = Math.round((240 * opts.width) / opts.height);
    if (tiles.length) await cdp.evaluate(`__sheet(${JSON.stringify(tiles)}, 3, ${tileWidth}, 240)`, 120000);

    const timeline = cut.items.map((item) => ({ name: frames[item.index].name, ms: item.ms }));
    let video = null;
    let encoder = "none, no frames to encode";
    if (timeline.length === 0) {
      // Nothing to encode; walk.json still lists the capture problem.
    } else if (findFfmpeg()) {
      video = path.join(opts.out, "walk.mp4");
      const list = timeline.map((f) => `file 'frames/${f.name}'\nduration ${(f.ms / 1000).toFixed(3)}`);
      // The concat demuxer ignores the last duration unless the file repeats.
      list.push(`file 'frames/${timeline.at(-1).name}'`);
      await writeFile(path.join(opts.out, "frames.txt"), list.join("\n") + "\n");
      const run = runFfmpeg([
        "-y",
        "-f",
        "concat",
        "-safe",
        "0",
        "-i",
        path.join(opts.out, "frames.txt"),
        "-vf",
        `fps=${opts.fps},scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p`,
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "28",
        "-movflags",
        "+faststart",
        video,
      ]);
      if (!run.ok) throw new Error(`ffmpeg couldn't encode the video:\n${run.stderr.slice(-2000)}`);
      encoder = "ffmpeg (H.264)";
    } else {
      const result = await cdp.evaluate(
        `__encode(${JSON.stringify(timeline)}, ${opts.width}, ${opts.height}, ${opts.fps})`,
        cut.cutMs + 120000,
      );
      video = path.join(opts.out, "walk.webm");
      encoder = `Chrome MediaRecorder (${result.mime})`;
    }

    const ffmpeg = video ? ffmpegChecks(video, opts) : { ran: false, problems: [] };
    problems.push(...ffmpeg.problems);

    const stepRows = this.steps.map((step, i) => {
      const startMs = cutTimeAt(step.start, frames, cut.items);
      const next = this.steps[i + 1];
      const endMs = next ? cutTimeAt(next.start, frames, cut.items) : cut.cutMs;
      return { ...step, video: { startMs, endMs } };
    });
    await writeFile(
      path.join(opts.out, "captions.srt"),
      toSrt(stepRows.map((s) => ({ startMs: s.video.startMs, endMs: s.video.endMs, text: `${s.n}. ${s.caption}` }))),
    );
    await writeFile(
      path.join(opts.out, "steps.log"),
      stepRows
        .map((s) => {
          const line = `${s.n}. ${s.caption}  video ${formatClock(s.video.startMs)}  raw ${formatClock(s.start)}-${formatClock(s.end)}`;
          return s.failed ? `${line}  FAILED: ${s.failed}` : line;
        })
        .join("\n") + "\n",
    );
    await writeFile(
      path.join(opts.out, "errors.log"),
      this.errors
        .map((e) => `${e.at}  +${(e.t / 1000).toFixed(1)}s  step ${e.step ?? "-"}  ${e.kind}  ${e.text}`)
        .join("\n") + (this.errors.length ? "\n" : ""),
    );

    const summary = {
      video,
      encoder,
      bytes: video ? (await stat(video)).size : 0,
      rawMs: cut.rawMs,
      cutMs: cut.cutMs,
      deadCutShare: cut.deadCutShare,
      frames: { captured: frames.length, kept: cut.items.length },
      contactSheet: tiles.length ? path.join(opts.out, "contact-sheet.png") : null,
      steps: stepRows.map(({ n, caption, start, end, failed, pageChanged, video: v }) => ({
        n,
        caption,
        start,
        end,
        failed,
        pageChanged,
        video: v,
      })),
      errors: this.errors,
      checks: { ffmpeg: ffmpeg.ran, ok: problems.length === 0, problems },
    };
    await writeFile(path.join(opts.out, "walk.json"), JSON.stringify(summary, null, 2) + "\n");
    if (!opts.keepFrames) {
      await rm(path.join(opts.out, "frames"), { recursive: true, force: true });
      await rm(path.join(opts.out, "frames.txt"), { force: true });
    }
    return summary;
  }
}

// Runs a walk and always writes what it recorded, even when a step throws.
// The summary's checks.problems is empty when the video is safe to share.
export async function recordWalk(options, script) {
  const opts = resolveOptions(options);
  const browser = await launchChrome(opts);
  let failure = null;
  try {
    const page = await browser.newPage();
    const walk = new Walk(opts, browser, page);
    await walk.start();
    try {
      await script(walk);
    } catch (error) {
      failure = error;
    }
    const summary = await walk.finish();
    if (failure) {
      failure.summary = summary;
      throw failure;
    }
    return summary;
  } finally {
    await browser.close();
  }
}

function resolveOptions(options) {
  if (!options?.out) throw new Error("a walk needs an out folder for the video and logs");
  return { ...DEFAULTS, ...options, out: path.resolve(options.out) };
}

// ---------- recording a Playwright page ----------

// The checked project's own Playwright, found the way the project's code
// would find it, so this skill folder never carries a package.
export function loadPlaywright(from = process.cwd()) {
  const dir = path.resolve(from);
  const requireFrom = createRequire(path.join(dir, "noop.js"));
  for (const name of ["playwright", "@playwright/test", "playwright-core"]) {
    try {
      return requireFrom(name);
    } catch (error) {
      // A package that is there but broken should say so, not read as missing.
      if (error.code !== "MODULE_NOT_FOUND" || !error.message.includes(`'${name}'`)) throw error;
    }
  }
  throw new Error(
    `No Playwright in ${dir} or the folders above it. Run the walk from the project that has Playwright installed, or record with recordWalk, which needs no package.`,
  );
}

// Lays the panes' frames on one timeline: each moment shows every pane's
// latest frame, plus a frame wherever a caption changes, so a step's caption
// shows even when no pane repainted. A pane's frames from before its first
// page load (since[pane]) are the empty start page and are skipped. It starts
// once every pane has painted, so a pane that never does leaves no frames and
// fails the capture check.
export function composeTimeline(paneFrames, steps, since = []) {
  const moments = paneFrames
    .flatMap((frames, pane) =>
      frames
        .filter((f) => since[pane] === undefined || f.t >= since[pane])
        .map((f) => ({ t: f.t, pane, src: `pane-${pane + 1}/frames/${f.name}` })),
    )
    .concat(steps.map((step) => ({ t: step.captionAt ?? step.start, pane: null })))
    .sort((a, b) => a.t - b.t);
  const current = paneFrames.map(() => null);
  const list = [];
  for (const moment of moments) {
    if (moment.pane !== null) current[moment.pane] = moment.src;
    if (current.includes(null)) continue;
    const step = stepAt(
      moment.t,
      steps.map((s) => ({ ...s, start: s.captionAt ?? s.start })),
    );
    const caption = step ? `${step.n}. ${step.caption}` : "";
    const last = list.at(-1);
    if (last && last.t === moment.t) {
      Object.assign(last, { srcs: [...current], caption });
    } else {
      list.push({ name: `${String(list.length).padStart(6, "0")}.jpg`, t: moment.t, srcs: [...current], caption });
    }
  }
  return list;
}

// Several pages recorded side by side as one walk: one set of steps, one
// caption across the whole frame, and each pane's cursor drawn in its own page.
class PanesWalk extends Walk {
  constructor(opts, browser, panes) {
    super(opts, browser, null);
    this.panes = panes;
    panes.forEach((pane, i) => {
      Object.assign(pane, {
        t0: this.t0,
        steps: this.steps,
        events: this.events,
        errors: this.errors,
        label: `pane ${i + 1} `,
      });
    });
  }

  async start() {
    await mkdir(path.join(this.opts.out, "frames"), { recursive: true });
    await Promise.all(this.panes.map((pane) => pane.start()));
  }

  // The caption is drawn across the composed frame instead of into each page.
  async overlay() {}

  async fingerprint() {
    const all = await Promise.all(this.panes.map((pane) => pane.fingerprint()));
    if (all.includes(null)) return null;
    return { page: all.map((f) => f.page).join(), focus: all.map((f) => f.focus).join() };
  }

  async stopCapture() {
    await Promise.all(this.panes.map((pane) => pane.stopCapture()));
  }

  async prepareFrames(cdp) {
    const list = composeTimeline(
      this.panes.map((pane) => pane.frames),
      this.steps,
      this.panes.map((pane) => pane.navigatedAt),
    );
    const { width, height } = this.panes[0].opts;
    for (let i = 0; i < list.length; i += 100) {
      await cdp.evaluate(`__compose(${JSON.stringify(list.slice(i, i + 100))}, ${width}, ${height})`, 120000);
    }
    this.frames = list.map(({ name, t }) => ({ name, t }));
  }

  async finish() {
    const summary = await super.finish();
    if (!this.opts.keepFrames) {
      await Promise.all(this.panes.map((pane) => rm(pane.opts.out, { recursive: true, force: true })));
    }
    return summary;
  }
}

const recordings = new WeakMap();

function playwrightHost(context) {
  return {
    async newPage() {
      const page = await context.newPage();
      return { id: page, page, cdp: new SessionCdp(await context.newCDPSession(page)) };
    },
    closePage: (page) => page.close().catch(() => {}),
  };
}

async function playwrightWalk(opts, context) {
  const host = playwrightHost(context);
  const walk = new Walk(opts, host, await host.newPage());
  recordings.set(walk.page.page, walk);
  // The walk script navigates with Playwright, so the walk learns of each page
  // load here and keeps the frames after it in the cut.
  walk.cdp.on("Page.frameNavigated", ({ frame }) => {
    if (frame.parentId) return;
    walk.navigatedAt ??= walk.now();
    walk.mark("goto", frame.url);
  });
  return walk;
}

// Records a new page in a new context of a browser the walk script launched
// with the project's Playwright. finish() writes the same video, logs, contact
// sheet, and checks as recordWalk, closes the context, and leaves the browser open.
export async function startRecording(browser, { out, size, contextOptions, ...options } = {}) {
  const viewport = contextOptions?.viewport ?? {
    width: size?.width ?? DEFAULTS.width,
    height: size?.height ?? DEFAULTS.height,
  };
  const opts = resolveOptions({ ...options, ...viewport, out });
  const context = await browser.newContext({ ...contextOptions, viewport });
  try {
    const walk = await playwrightWalk(opts, context);
    await walk.start();
    return {
      page: walk.page.page,
      step: (caption, action) => walk.step(caption, action),
      finish: () => walk.finish().finally(() => context.close()),
    };
  } catch (error) {
    await context.close();
    throw error;
  }
}

// Records two or more pages side by side, each in a context of its own so
// each can be a different signed-in user. panes holds each one's context options.
export async function startPanes(browser, { out, panes = [{}, {}], size, ...options } = {}) {
  if (panes.length < 2) throw new Error("startPanes records two or more pages; use startRecording for one");
  const pane = {
    width: size?.width ?? Math.round(DEFAULTS.width / panes.length),
    height: size?.height ?? DEFAULTS.height,
  };
  const opts = resolveOptions({ ...options, out, width: pane.width * panes.length, height: pane.height });
  const contexts = await Promise.all(
    panes.map((contextOptions) => browser.newContext({ ...contextOptions, viewport: pane })),
  );
  const closeAll = () => Promise.all(contexts.map((context) => context.close().catch(() => {})));
  try {
    const walks = await Promise.all(
      contexts.map((context, i) =>
        playwrightWalk({ ...opts, ...pane, out: path.join(opts.out, `pane-${i + 1}`) }, context),
      ),
    );
    const lead = new PanesWalk(opts, playwrightHost(contexts[0]), walks);
    await lead.start();
    return {
      pages: walks.map((walk) => walk.page.page),
      step: (caption, action) => lead.step(caption, action),
      finish: () => lead.finish().finally(closeAll),
    };
  } catch (error) {
    await closeAll();
    throw error;
  }
}

async function recordingOf(page) {
  const walk = recordings.get(page);
  if (!walk) throw new Error("This page isn't being recorded. Open it with startRecording or startPanes.");
  return walk;
}

// Each one moves the overlay's cursor (and box) onto the locator before the real action.
export async function clickOn(page, locator, options) {
  return (await recordingOf(page)).click(locator, options);
}

export async function moveTo(page, locator, options) {
  return (await recordingOf(page)).moveTo(locator, options);
}

export async function highlight(page, locator, options) {
  return (await recordingOf(page)).highlight(locator, options);
}

export async function pressOn(page, key) {
  const walk = await recordingOf(page);
  walk.flagStep("pressedKeys");
  walk.mark("press", key);
  await page.keyboard.press(key);
}

export async function typeInto(page, locator, text, options) {
  return (await recordingOf(page)).type(locator, text, options);
}

export function formatSummary(s) {
  const lines = [
    s.video ? `video: ${s.video} (${(s.bytes / 1024).toFixed(0)} KB, ${s.encoder})` : "video: none, no frames arrived",
    `length: ${formatClock(s.rawMs)} raw, ${formatClock(s.cutMs)} cut, ${Math.round(100 * s.deadCutShare)}% of the dead time removed`,
    s.contactSheet ? `contact sheet: ${s.contactSheet}` : "contact sheet: none (no frames)",
    `errors: ${s.errors.length} logged`,
    s.checks.ok
      ? `checks: clean${s.checks.ffmpeg ? "" : " (built-in only, ffmpeg not on PATH)"}`
      : `checks: ${s.checks.problems.length} problem(s)\n  ${s.checks.problems.join("\n  ")}`,
  ];
  return lines.join("\n");
}

// `node walk.mjs check <video>` runs the ffmpeg checks on any video.
// argv keeps the skills link's path while import.meta.url has the real file,
// so both sides go through realpath. argv[1] may not exist as written, like
// `node runner` for runner.js, and then this module is being imported.
export function isMain(moduleUrl) {
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(moduleUrl));
  } catch {
    return false;
  }
}

if (isMain(import.meta.url)) {
  const [command, video] = process.argv.slice(2);
  if (command !== "check" || !video) {
    console.error(
      "usage: node walk.mjs check <video>\nTo record a walk, import recordWalk; see references/walkthrough.md.",
    );
    process.exit(2);
  }
  const result = ffmpegChecks(video);
  if (!result.ran) {
    console.error("ffmpeg is not on PATH, so the video checks cannot run.");
    process.exit(2);
  }
  console.log(result.problems.length ? result.problems.join("\n") : "clean: no black, white, or frozen stretch");
  process.exit(result.problems.length ? 1 : 0);
}
