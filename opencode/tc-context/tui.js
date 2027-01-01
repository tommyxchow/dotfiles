// In the Herdr desktop app, publish this OpenCode session's model, effort, and
// context use as labels on its terminal, the same `model`, `effort`, `ctx`, and
// `ctxhigh` .claude/statusline-command.sh writes for Claude Code, with the model's
// window after the tokens and `ctxleft` for room before a summary. The
// tc-side sidebar mod's agents list draws a row's model and effort and its context bar from
// them, and an OpenCode hq reads its own `ctx` with `hc get`. It also saves each
// finished turn's reply for hq, as save-close.sh does for a Claude worker. In or
// out of the desktop app, each turn's end also saves the docs in ~/docs that
// changed, as the docs-history hook does for Claude Code, and a finished task's
// reply goes to the activity log, as activity-close.sh sends it. In the desktop
// app a message typed here that answers an open question is written there too,
// as activity-said.sh does. One typed while a turn runs starts no turn of its
// own, so it is read when the next turn starts.
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { copyFile, link, mkdir, readFile, rename, stat, unlink, utimes, writeFile } from "node:fs/promises";
import { takeLock, releaseLock } from "../../herdr-app/mods/tc-side/owner-lock.mjs";
import { homedir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";

// The Claude statusline's soft ceiling: 50% on a window of 1M or more.
const CTX_HIGH_PCT = 50;
const CTX_HIGH_MIN_WINDOW = 1_000_000;

export function run(command, args, { input, env = process.env } = {}) {
  return new Promise((resolve) => {
    const child = execFile(
      command,
      args,
      { env, windowsHide: true, timeout: 20_000, maxBuffer: 64 * 1024 * 1024 },
      (error, stdout) => resolve(error ? null : stdout),
    );
    if (input) {
      child.stdin.on("error", () => {});
      child.stdin.end(input);
    }
  });
}

// Both plugin hosts run in the opencode binary. Use its API without relying on PATH.
async function reply(...args) {
  const stdout = await run(process.execPath, ["api", ...args]);
  if (!stdout) return null;
  try {
    return JSON.parse(stdout);
  } catch {
    return null; // A reply cut off mid-write; the next turn publishes again.
  }
}
const server = async (...args) => (await reply(...args))?.data ?? null;

// The statusline's format: tokens in K, or M with one decimal from a million up.
function tok(n) {
  if (n >= 999_500) return `${Math.floor(Math.max(n, 1_000_000) / 100_000) / 10}M`;
  return `${Math.round(n / 1000)}K`;
}

const windows = new Map();
async function modelLimits(model, directory) {
  const key = JSON.stringify([directory, model.providerID, model.id]);
  if (!windows.has(key)) {
    const models = await server("model.list", "--param", `location[directory]=${directory}`);
    const found = models?.find((m) => m.providerID === model.providerID && m.id === model.id);
    if (!found?.limit?.context) return undefined;
    windows.set(key, found.limit);
  }
  return windows.get(key);
}

const EMPTY_CONTEXT = ["ctx=", "ctxhigh=", "ctxleft="];
export const CLEARED = ["model=", "effort=", ...EMPTY_CONTEXT];

// OpenCode's calculateCeiling in packages/core/src/session/compaction.ts.
// The next request can include new tool results, so this is an estimate.
async function summaryAt({ input, context }, location, client) {
  // A server plugin has no client of its own.
  const entries = client
    ? await client.config.get({ location }, { signal: AbortSignal.timeout(2000) })
    : await reply("config.get", "--param", `location[directory]=${location.directory}`);
  const settings = {};
  for (const entry of entries) {
    if (entry.type === "document") Object.assign(settings, entry.info.compaction);
  }
  if (settings.auto === false) return null;
  const window = input ? Math.min(input, context) : context;
  const buffer =
    typeof settings.buffer === "string"
      ? Math.round((window * Number.parseFloat(settings.buffer)) / 100)
      : settings.buffer;
  if (buffer < window) return window - buffer;
  return window - Math.max(Math.floor(window * 0.15), window >= 32_000 ? 16_000 : 0);
}

// Null keeps the last successful read of this session.
export async function labelsFor(sessionID, location, client) {
  // The newest two entries are a finished turn's idle record and its last
  // reply, whose token counts are the prompt's size. Anything more pulls in
  // whole tool outputs.
  const messages = await server(
    "session.message.list",
    "--param",
    `sessionID=${sessionID}`,
    "--param",
    "order=desc",
    "--param",
    "limit=2",
  );
  if (!messages) return null;
  const last = messages.find((m) => m.type === "assistant" && m.tokens);
  // No reply in a non-empty list means something newer is queued, so keep
  // the current labels; an empty session has nothing to show yet.
  if (!last) return messages.length ? null : CLEARED;
  return contextLabels(last, location, client);
}

async function contextLabels(last, location, client, turn = {}) {
  const effort = `effort=${last.model?.variant ?? ""}`;
  const model = `model=${last.model?.id ?? ""}`;
  if (!last.tokens) return [model, effort];
  const limits = last.model && location?.directory ? await modelLimits(last.model, location.directory) : undefined;
  // `input` excludes cached tokens here. This is the sum OpenCode's footer shows.
  const { input = 0, output = 0, reasoning = 0, cache = {} } = last.tokens;
  const used = input + output + reasoning + (cache.read ?? 0) + (cache.write ?? 0);
  if (!limits || !used) return [model, effort, ...EMPTY_CONTEXT];
  const window = limits.context;
  // In Mini the config lookup starts a process. Reuse it until the model
  // changes or the turn ends, even when automatic summaries are off.
  turn.ceiling ??= summaryAt(limits, location, client).catch(() => {
    turn.ceiling = undefined;
    return null;
  });
  const ceiling = await turn.ceiling;
  const room = ceiling ? Math.max(0, ceiling - used) : null;
  const left = room === null ? "" : room > 0 && room < 1000 ? "<1K" : tok(room);
  const pct = Math.min(100, Math.floor((used * 100) / window));
  const label = `${pct}% ${tok(used)}/${tok(window)}`;
  // Same advance warning as Claude's statusline for a limit below the full window.
  const high = (pct >= CTX_HIGH_PCT && window >= CTX_HIGH_MIN_WINDOW) || (ceiling && used >= ceiling * 0.8);
  return [model, effort, ...(high ? [`ctxhigh=${label}`, "ctx="] : [`ctx=${label}`, "ctxhigh="]), `ctxleft=${left}`];
}

// hq reads a worker's whole last reply from closes/<name>.md, since its screen
// cuts long ones off. No state folder means hq has never run on this machine.
const HQ_STATE = join(homedir(), ".local", "state", "hq");
// No dots or slashes, so the name can't point outside closes/.
const CLOSE_NAME = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;

// The terminal's hc name, which a worker hq started carries, else the
// tc.agent label hq gives a session it picked up.
async function closeName(terminal, env) {
  try {
    const t = JSON.parse(await run("hc", ["get", terminal, "--json"], { env }));
    return [t.name, t.labels?.["tc.agent"]].find((n) => n);
  } catch {
    return undefined;
  }
}

// Text only: reasoning and tool output would flood hq's context.
async function lastReply(sessionID) {
  const [last] =
    (await server(
      "session.message.list",
      "--param",
      `sessionID=${sessionID}`,
      "--param",
      "order=desc",
      "--param",
      "type=assistant",
      "--param",
      "limit=1",
    )) ?? [];
  return (last?.content ?? [])
    .filter((part) => part.type === "text")
    .map((part) => part.text)
    .join("\n\n");
}

// The folder a session works in, which is another than this window's once it was moved.
const folderOf = (session) => session?.location?.directory ?? process.cwd();

// The end of a turn as Claude Code's hook tells it, so `activity close` has one
// shape to read. Commands the session runs see the same id, in
// OPENCODE_SESSION_ID, which is how a push finds its closing message.
function logClose(sessionID, text, session, env) {
  if (!/Checks[^\n]*:/.test(text)) return;
  const child = execFile(
    "node",
    [join(homedir(), ".local", "bin", "activity"), "close"],
    { env, windowsHide: true, timeout: 20_000 },
    () => {},
  );
  child.stdin?.on("error", () => {}); // No node, or no log on this machine.
  child.stdin?.end(
    JSON.stringify({
      hook_event_name: "Stop",
      session_id: sessionID,
      cwd: folderOf(session),
      name: session?.title,
      last_assistant_message: text,
    }),
  );
}

// The last message of each session the log has taken, by its id and time. Until there is one, only what is
// typed after this window opened counts.
const heard = new Map();
let opened = 0;

// The messages typed since then, the oldest first. A page is five, since most turns have one, and more
// are read until the last one taken, or an older one, turns up.
async function typedSince(sessionID) {
  const list = (...params) =>
    reply(
      "session.message.list",
      ...[`sessionID=${sessionID}`, "type=user", ...params].flatMap((one) => ["--param", one]),
    );
  const last = heard.get(sessionID) ?? { at: opened },
    since = [];
  let page = await list("order=desc", "limit=5");
  while (page?.data) {
    // The last one isn't there once it was undone, and what is older was read before it.
    const at = page.data.findIndex((m) => m.id === last.id || m.time.created < last.at);
    since.push(...(at < 0 ? page.data : page.data.slice(0, at)));
    if (at >= 0 || !page.data.length || !page.cursor?.next) return since.reverse();
    page = await list(`cursor=${page.cursor.next}`, "limit=50");
  }
  return []; // A page that can't be read now is read at the next turn.
}

// Whether the log took a message. It says no when it couldn't be reached or written.
const taken = ({ text, time }, sessionID) =>
  new Promise((resolve) => {
    const child = execFile(
      "node",
      [join(homedir(), ".local", "bin", "activity"), "said"],
      { windowsHide: true, timeout: 20_000 },
      (error) => resolve(!error),
    );
    child.stdin?.on("error", () => {}); // No node, or no log on this machine.
    child.stdin?.end(
      JSON.stringify({
        hook_event_name: "UserPromptSubmit",
        session_id: sessionID,
        prompt: text,
        typed_at: time.created,
      }),
    );
  });

// Each is told until the log takes it, one look at a time so none is told twice.
let saying = Promise.resolve();
const logSaid = (sessionID) =>
  (saying = saying
    .then(async () => {
      for (const message of await typedSince(sessionID)) {
        // One with no digit answers nothing by number.
        if (/\d/.test(message.text ?? "") && !(await taken(message, sessionID))) return;
        heard.set(sessionID, { id: message.id, at: message.time.created });
      }
    })
    .catch(() => {}));

// A turn that failed, or that someone stopped, leaves no close, so a one-line notice in the shape save-close.sh gives it says
// why. None for one another turn took over from, or that ended with the program.
const NOTICE = /^Turn (stopped on [a-z_]+|interrupted \([a-z_]+, [a-z_]+\)), with no close/;
const BEFORE = "\n\nThe close before it, still unread:\n";
function noticeOf({ type, data }) {
  if (type === "session.execution.failed")
    return `Turn stopped on ${data.error?.type?.match(/^[a-z_]+$/)?.[0] ?? "unknown"}, with no close: ${data.error?.message?.replace(/\s+/g, " ").slice(0, 300) || "no error text"}`;
  return {
    user: "Turn interrupted (user, stop), with no close.",
    inactivity: "Turn interrupted (system, inactivity), with no close.",
  }[data.reason];
}

const saving = new Map();
async function saveClose(env, text) {
  const terminal = env.HC_TERMINAL_ID;
  // A session in a private test window (herdr-app/try.sh) is nobody's worker, whatever its name.
  if (!terminal || env.HC_SESSION?.startsWith("try-")) return;
  try {
    await stat(HQ_STATE);
  } catch {
    return;
  }
  const name = await closeName(terminal, env);
  if (!name || !CLOSE_NAME.test(name) || name === "hq") return; // hq reads closes, never writes its own
  // A session started only to try something is named test-<what it tries>,
  // and its last message is nobody's close.
  if (name.startsWith("test-")) return;
  if (!text.trim()) return; // an empty reply would overwrite a real close with nothing
  // Another turn can end while Windows still has this one's file open.
  const previous = saving.get(name) ?? Promise.resolve();
  const next = previous.catch(() => {}).then(() => writeClose(name, terminal, text));
  saving.set(name, next);
  try {
    await next;
  } finally {
    if (saving.get(name) === next) saving.delete(name);
  }
}

async function writeClose(name, terminal, text) {
  const dir = join(HQ_STATE, "closes");
  await mkdir(dir, { recursive: true });
  const lock = join(dir, `.${name}.lock`);
  const until = performance.now() + 1200;
  let owner;
  do {
    try {
      owner = takeLock(lock);
      if (owner) break;
    } catch {
      break;
    }
    await wait(100);
  } while (performance.now() < until);
  async function pending() {
    const id = `${name}-pending-${Date.now()}-${randomUUID()}`;
    const tmp = join(dir, `.${id}.tmp`);
    await writeFile(tmp, text, { flag: "wx" });
    try {
      await link(tmp, join(dir, `${id}.md`));
    } finally {
      await unlink(tmp).catch(missing);
    }
  }
  if (!owner) return pending();
  try {
    try {
      await mkdir(join(dir, "seen"), { recursive: true });
      await saveLocked(dir, name, text);
    } catch {
      await pending();
      return;
    }
    if (/^[*_ ]*checks:/im.test(text)) {
      await mkdir(join(dir, "reports"), { recursive: true });
      const tmp = join(dir, `.${name}.${randomUUID()}.tmp`);
      await writeFile(tmp, text, { flag: "wx" });
      try {
        await rename(tmp, join(dir, "reports", `${name}-${terminal}.md`));
      } finally {
        await unlink(tmp).catch(missing);
      }
    }
  } finally {
    releaseLock(lock, owner);
  }
}

function missing(error) {
  if (error.code === "ENOENT") return null;
  throw error;
}

async function saveLocked(dir, name, text) {
  // As in save-close.sh, a full close, with its Checks: line, is also kept in reports/, and what hq hasn't read
  // yet stays whole, with this below it. A stop notice goes on top instead, and comes off once the worker carries on.
  const file = join(dir, `${name}.md`);
  const read = () => readFile(file, "utf8").catch((error) => (error.code === "ENOENT" ? null : undefined));
  const before = await read();
  const there = (before ?? "").trimEnd();
  const unread = NOTICE.test(there) ? there.split(BEFORE).slice(1).join(BEFORE) : there;
  // Written beside the close and renamed over it, so hq never reads half of one.
  if (!there) await keepRead(name);
  const id = `${name}-pending-${Date.now()}-${randomUUID()}`;
  const tmp = join(dir, `.${id}.tmp`);
  await writeFile(
    tmp,
    !unread ? text : NOTICE.test(text) ? `${text}${BEFORE}${unread}` : `${unread}\n\n## After that\n\n${text}`,
    { flag: "wx" },
  );
  // As in windows.mjs, give a busy file up to a second. HQ may have read it or another writer replaced it.
  for (let left = 50; before !== undefined && (await read()) === before; left--) {
    try {
      await rename(tmp, file);
      return;
    } catch (error) {
      if (!left || !["EBUSY", "EACCES", "EPERM"].includes(error.code)) break;
      await wait(20);
    }
  }
  // HQ may have taken the earlier reply while we waited. Link only this one under the usual name
  // without replacing anything that arrived since. If it's still taken or busy, HQ reads the pending file.
  try {
    if (there && (await read()) === null) await keepRead(name);
    if (unread) await writeFile(tmp, text);
    await link(tmp, file).catch(() => link(tmp, join(dir, `${id}.md`)));
  } finally {
    await unlink(tmp).catch(missing);
  }
}

// As keep_read in save-close.sh: hq moves a close it has read into seen/, over the one before, so that one is copied to the
// archive before the next is saved, with its time.
async function keepRead(name) {
  const read = join(HQ_STATE, "closes", "seen", `${name}.md`),
    prior = await stat(read).catch(missing);
  if (!prior) return;
  const { atime, mtime } = prior,
    now = new Date(),
    two = (n) => String(n).padStart(2, "0");
  const when = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}-${two(now.getHours())}${two(now.getMinutes())}${two(now.getSeconds())}`,
    kept = join(HQ_STATE, "closes-archive", `${name}-${when}_earlier.md`);
  await mkdir(join(HQ_STATE, "closes-archive"), { recursive: true });
  let dest = kept;
  try {
    await copyFile(read, dest, constants.COPYFILE_EXCL);
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    dest = kept.replace(/_earlier\.md$/, `-${randomUUID()}_earlier.md`);
    await copyFile(read, dest, constants.COPYFILE_EXCL);
  }
  if (!(await readFile(read)).equals(await readFile(dest))) throw new Error("The archived close changed.");
  await utimes(dest, atime, mtime);
}

// docs-history prints nothing and never fails the turn; with no node, or before
// the installer ran, there is simply no save.
function saveDocs(sessionID, session, env) {
  const child = execFile(
    "node",
    [join(homedir(), ".local", "bin", "docs-history"), "hook"],
    { env, windowsHide: true },
    () => {},
  );
  child.stdin.on("error", () => {}); // node is missing, so nothing reads this.
  child.stdin.end(
    JSON.stringify({ harness: "OpenCode", session_id: sessionID, cwd: folderOf(session), name: session?.title }),
  );
}

// The session `-s` names, which its server can be working on before this window shows it.
export function askedFor(argv) {
  const at = argv.findIndex((arg) => /^(-s|--session)(=|$)/.test(arg));
  return at < 0 ? undefined : (argv[at].split("=")[1] ?? argv[at + 1]);
}

// Moving a session doesn't change the terminal's launch folder. Only name
// checkouts inside Herdr's worktree directory, relative to that directory.
export function treeLabel(id, location, launch) {
  const root = join(homedir(), ".herdr", "worktrees").replaceAll("\\", "/") + "/";
  const normalized = (path) => path?.replaceAll("\\", "/").replace(/\/+$/, "");
  const directory = normalized(location?.directory);
  if (!directory?.startsWith(root) || directory === normalized(launch)) return "tc.tree=";
  const folder = directory.slice(root.length);
  return /^[\w-][\w.-]*\/[\w-][\w.-]*$/.test(folder) ? `tc.tree=${id}:${folder}` : "tc.tree=";
}

const settled = ["session.execution.succeeded", "session.execution.interrupted", "session.execution.failed"];
export const turnEvents = ["session.execution.started", ...settled];

export const liveEvents = [
  "session.step.started",
  "session.step.ended",
  "session.tool.input.started",
  "session.tool.called",
  "session.tool.success",
  "session.tool.failed",
  "session.compaction.started",
  "session.retry.scheduled",
];

// Only a known kind leaves the plugin. In particular no tool title, command,
// argument, assistant text or error message can become a terminal label.
function activity({ type, data }) {
  if (type === "session.tool.success" || type === "session.tool.failed") return "work";
  if (type === "session.compaction.started") return "summary";
  if (type === "session.retry.scheduled") return "retry";
  if (type === "session.tool.input.started") {
    if (data.name === "edit" || data.name === "write") return "patch";
    return [
      "read",
      "grep",
      "glob",
      "patch",
      "shell",
      "webfetch",
      "websearch",
      "skill",
      "subagent",
      "todowrite",
    ].includes(data.name)
      ? data.name
      : "work";
  }
  if (type !== "session.tool.called") return;
  const command = data.input?.command;
  if (typeof command !== "string") return;
  if (/^(?:node --test|bun (?:run )?test|(?:bash )?\S+\.test\.sh)\b/.test(command)) return "test";
  if (/^git (?:diff|status|show)\b/.test(command)) return "diff";
  if (/^git commit\b/.test(command)) return "commit";
  if (/^push-watch\b/.test(command)) return "ci";
  return "shell";
}

// At most one update per ten seconds. A live description gets a fresh stamp
// halfway to the sidebar's one-minute expiry even when the tool goes quiet.
const UPDATE_MS = 10_000,
  REFRESH_MS = 30_000;
export function liveTurn(sessionID, session, client, send) {
  let model = session?.model,
    tokens,
    kind,
    timer,
    busy,
    writing,
    stopped,
    dirty,
    previous,
    refresh = Infinity,
    last = -Infinity;
  const turn = {};
  function schedule() {
    if (stopped || busy || (!dirty && !kind)) return;
    clearTimeout(timer);
    const delay = (dirty ? last + UPDATE_MS : refresh) - Date.now();
    if (delay > 0) timer = setTimeout(flush, delay);
    else flush();
  }
  function flush() {
    timer = undefined;
    dirty = false;
    last = Date.now();
    const action = kind;
    busy = contextLabels({ model, tokens }, session?.location, client, turn)
      .then((labels) => {
        if (stopped) return;
        // Token counts often change without changing the rounded numbers.
        // Compare before starting hc, leaving the stamp out of the comparison.
        const key = JSON.stringify([action, ...labels]);
        if (key === previous && last < refresh) return;
        previous = key;
        refresh = action ? last + REFRESH_MS : Infinity;
        if (action) labels.push(`tc.doing=${sessionID}:${last}:${action}`);
        writing = true;
        return send(labels);
      })
      .catch(() => {
        previous = undefined;
        refresh = last + REFRESH_MS;
      })
      .finally(() => {
        busy = null;
        writing = false;
        schedule();
      });
  }
  return {
    update(event) {
      const { type, data } = event;
      if (type === "session.step.started") {
        if (!data.model) return;
        if (model?.id !== data.model.id || model?.providerID !== data.model.providerID) {
          tokens = turn.ceiling = undefined;
        }
        model = data.model;
        if (kind === "retry" || kind === "summary") kind = "work";
      } else if (type === "session.step.ended") tokens = data.tokens;
      else kind = activity(event) ?? kind;
      if (!model) return;
      dirty = true;
      schedule();
    },
    stop() {
      stopped = true;
      clearTimeout(timer);
      // A lookup can finish in the background. Only a write already in
      // flight must finish before the terminal's final labels go out.
      return writing ? busy : undefined;
    },
  };
}

export async function finishTurn(event, current, { targets = [process.env], saveHistory = true } = {}) {
  const { sessionID } = event.data;
  const session = current?.location ? current : await server("session.get", "--param", `sessionID=${sessionID}`);
  if (saveHistory) saveDocs(sessionID, session, targets[0]);
  if (current?.parentID || session?.parentID) return;
  const success = event.type === "session.execution.succeeded";
  const text = success ? await lastReply(sessionID) : noticeOf(event);
  if (!text) return;
  if (success && saveHistory) logClose(sessionID, text, session, targets[0]);
  const results = await Promise.allSettled(targets.map((env) => saveClose(env, text)));
  for (const result of results)
    if (result.status === "rejected")
      console.error(
        "OpenCode couldn't save a reply for HQ. Check the session and the HQ closes folder.",
        result.reason.code,
      );
}

// OpenCode 2's TUI calls `setup` and runs the function it returns on dispose.
function setup(api) {
  opened = Date.now();
  const terminal = process.env.HC_TERMINAL_ID;
  const routeSession = () => {
    const route = api.ui.router.current();
    return route.type === "session" ? route.sessionID : undefined;
  };
  // The server tells of every window's sessions. This window's are any that began a turn on screen, and the one
  // it was started for, as with `-s`, since a turn can begin before its window opens. It shows
  // that one a moment after this runs, and with `-c` only that says which it is. They stay its own when another
  // is on screen, where a subagent that ends can wake one for one more turn. A subagent's reply is no close.
  const own = new Set([askedFor(process.argv)].filter(Boolean)),
    startedFor = process.argv.some((arg) => /^(-s|--session|-c|--continue)(=|$)/.test(arg));
  const stopSaving = api.data.listen(({ details: event }) => {
    const sessionID = event.data?.sessionID,
      shown = routeSession(),
      started = event.type === "session.execution.started";
    if (
      shown &&
      ((startedFor && !own.size) || (started && sessionID === shown)) &&
      !api.data.session.get(shown)?.parentID
    )
      own.add(shown);
    if (!sessionID || (sessionID !== shown && !own.has(sessionID))) return;
    // One can be opened on screen, where what it says is still for its session and not for you.
    const session = api.data.session.get(sessionID);
    if (terminal && started && !session?.parentID) logSaid(sessionID);
    if (settled.includes(event.type)) finishTurn(event, session).catch(() => {});
  });

  if (!terminal) return stopSaving;

  let chain = Promise.resolve();
  let disposed = false;
  let published;
  let live;
  const launch = process.cwd();
  function publish(movedTo) {
    live?.stop();
    live = null;
    const sessionID = routeSession();
    chain = chain
      .then(async () => {
        // The numbers follow the view, but answers belong to the top session, even with a nested subagent open.
        let owner = sessionID;
        let location;
        while (owner) {
          const session = api.data.session.get(owner) ?? (await server("session.get", "--param", `sessionID=${owner}`));
          if (owner === sessionID) location = movedTo ?? session?.location;
          if (!session?.parentID) break;
          owner = session.parentID;
        }
        const labels = sessionID ? await labelsFor(sessionID, location, api.client) : CLEARED;
        // A queued message or failed read must never carry a different session's warning over.
        const update = labels ?? (sessionID === published ? [] : CLEARED);
        if (disposed || sessionID !== routeSession()) return;
        const tree = treeLabel(owner, location, launch);
        const sent = await run("hc", ["label", terminal, `tc.session=${owner ?? ""}`, ...update, "tc.doing=", tree]);
        if (sent !== null) published = sessionID;
      })
      .catch(() => {});
  }

  // A turn ending is when the context size settles.
  const unsubscribe = api.data.listen(({ details: event }) => {
    const id = event.data?.sessionID;
    if (!id || id !== routeSession()) return;
    if (shown !== id || settled.includes(event.type) || event.type === "session.moved") {
      shown = id;
      publish(event.type === "session.moved" ? event.data.location : undefined);
    }
    if (!liveEvents.includes(event.type)) return;
    live ??= liveTurn(id, api.data.session.get(id), api.client, (labels) => {
      chain = chain.then(() => {
        if (!disposed && id === routeSession()) return run("hc", ["label", terminal, ...labels]);
      });
      return chain;
    });
    live.update(event);
  });
  // Opening another session in this TUI changes whose numbers belong here.
  // Publishing once up front also clears labels an earlier program in this
  // terminal left behind, when the TUI opens on its home screen.
  let shown = routeSession();
  publish();
  const poll = setInterval(() => {
    if (routeSession() === shown) return;
    shown = routeSession();
    publish();
  }, 1000);
  return () => {
    disposed = true;
    live?.stop();
    clearInterval(poll);
    unsubscribe();
    stopSaving();
    // Labels outlive the program, so clear them for whatever runs here next.
    // Queued behind any publish in flight, so its labels can't land after.
    return chain.then(() => run("hc", ["label", terminal, "tc.session=", "tc.doing=", "tc.tree=", ...CLEARED]));
  };
}

export default { id: "tc.opencode.context-labels", setup };
