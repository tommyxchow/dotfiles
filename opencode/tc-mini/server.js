// Mini has no TUI plugins. Its server shares events across locations and windows,
// so match a local Mini by session id, never by title, folder or the server's env.
import { execFile } from "node:child_process";
import {
  askedFor,
  CLEARED,
  finishTurn,
  labelsFor,
  liveEvents,
  liveTurn,
  run,
  treeLabel,
  turnEvents,
} from "../tc-context/tui.js";

// The service can outlive the terminal (or private test core) that started it.
function localEnv(address) {
  const env = { ...process.env };
  delete env.HC_SESSION;
  delete env.HC_TERMINAL_ID;
  if (address) env.HC_TERMINAL_ID = address;
  return env;
}

const request = (id, method, params) => JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n";
const list = request(1, "terminal.list", {});
async function terminals() {
  const output = await run("hc", ["connect"], { input: list, env: localEnv() });
  return JSON.parse(output)?.result?.terminals ?? [];
}

// Recheck ownership and update every matching window over one hc connection.
// The reply can span several chunks, especially with many workers running.
function writeLive(updates, matches) {
  const labels = Object.fromEntries(
    updates.map((line) => {
      const at = line.indexOf("=");
      return [line.slice(0, at), line.slice(at + 1)];
    }),
  );
  return new Promise((resolve, reject) => {
    const child = execFile(
      "hc",
      ["connect"],
      {
        env: localEnv(),
        windowsHide: true,
        timeout: 20_000,
        maxBuffer: 64 * 1024 * 1024,
      },
      (error) => (error ? reject(error) : resolve()),
    );
    let reply = "";
    child.stdin.on("error", () => {});
    child.stdout.setEncoding("utf8").on("data", function read(chunk) {
      reply += chunk;
      if (!reply.includes("\n")) return;
      child.stdout.off("data", read);
      try {
        const here = JSON.parse(reply).result.terminals.filter(matches);
        child.stdin.end(here.map((t, i) => request(i + 2, "terminal.label", { terminal: t.address, labels })).join(""));
      } catch {
        child.stdin.end();
      }
    });
    child.stdin.write(list);
  });
}

function miniArgs(terminal) {
  const argv = terminal.foreground?.argv ?? terminal.argv ?? [];
  // On Windows Git Bash's env stays in front of its program.
  const at = /(?:^|[\\/])env(?:\.exe)?$/i.test(argv[0]) && argv[1]?.startsWith("OPENCODE_CLI_CONFIG_CONTENT=") ? 2 : 0;
  if (/(?:^|[\\/])opencode(?:\.exe)?$/i.test(argv[at]) && argv[at + 1] === "mini") return argv.slice(at + 2);
}

function owns(t, sessionID) {
  if (Object.keys(t.records ?? {}).length) return t.records[sessionID]?.app === "opencode";
  const args = miniArgs(t);
  // -s can outlive its session after /new. Only trust it until the window
  // reports another session. The full TUI publishes its current id itself.
  const shown = t.labels?.["tc.session"];
  return args ? (!shown || shown === sessionID) && askedFor(args) === sessionID : shown === sessionID;
}

// A Mini can go on to another session, or its terminal to another program, while a turn runs. What's there now keeps its own labels.
function stillShows(t, sessionID) {
  if (Object.keys(t.records ?? {}).length) return Boolean(t.records[sessionID]);
  const shown = t.labels?.["tc.session"];
  return (t.status?.app ?? "opencode") === "opencode" && (!shown || shown === sessionID);
}

function setup(ctx) {
  const controller = new AbortController();
  const serverStarted = Math.floor(Date.now() - process.uptime() * 1000);
  // Mini drops its record at idle. A foreground program can also hide the
  // window, so remember each live terminal for the duration of this turn.
  const active = new Map();
  const inProject = (location) =>
    location.directory === ctx.location.directory && location.workspaceID === ctx.location.workspaceID;
  async function handle(event) {
    if (event.created < serverStarted) return;
    const { sessionID } = event.data;
    const previous = active.get(sessionID);
    const step = event.type === "session.step.started";
    if (liveEvents.includes(event.type) && (!step || previous?.live || previous?.unmatched)) {
      previous?.live?.update(event);
      return;
    }
    // The first step can see a working record that hadn't reached Herdr
    // at execution start. It's also the first event after a plugin reload.
    const starting = event.type === "session.execution.started" || event.type === "session.moved" || step;
    active.delete(sessionID);
    await previous?.live?.stop();
    if (step && event.location && !inProject(event.location)) return;
    const session = await ctx.session.get({ sessionID });
    if (session.parentID || !inProject(session.location)) return;
    const workers = [];
    // A full window that has the session open now records the turn. One that was there as it began can have closed since. When both
    // tell of one message, the log takes it once.
    let full = false;
    for (const t of await terminals()) {
      if (t.state !== "live" || event.created < (t.created_ms ?? 0) || !/^t[a-z0-9]+$/.test(t.address)) continue;
      if (previous?.ids?.has(t.address)) workers.push(t);
      else if (t.status?.app === "opencode" && owns(t, sessionID)) {
        if (miniArgs(t)) workers.push(t);
        else full = true;
      }
    }
    if (!workers.length) {
      if (step) active.set(sessionID, { unmatched: true });
      return;
    }
    // Record a turn once under its worker, even with an unnamed viewer open.
    const named = (t) => (t.name || t.labels?.["tc.agent"] ? 1 : 0);
    workers.sort((a, b) => named(b) - named(a));
    const targets = workers.map((worker) => localEnv(worker.address));
    if (starting) {
      const ids = new Set(workers.map((t) => t.address));
      const live = liveTurn(sessionID, session, null, (labels) =>
        writeLive(
          labels,
          (t) =>
            active.get(sessionID)?.live === live &&
            ids.has(t.address) &&
            t.state === "live" &&
            t.status?.app === "opencode" &&
            owns(t, sessionID),
        ),
      );
      if (controller.signal.aborted) return;
      active.set(sessionID, { ids, live });
    } else {
      await finishTurn(event, session, { targets, saveHistory: !full });
    }
    const labels = starting ? null : await labelsFor(sessionID, session.location);
    await Promise.all(
      workers.map(async (worker, index) => {
        if (!stillShows(worker, sessionID)) return;
        const changed = worker.labels?.["tc.session"] !== sessionID;
        const context = labels ?? (changed ? CLEARED : []);
        const clear = worker.labels?.["tc.doing"] ? ["tc.doing="] : [];
        const tree = treeLabel(sessionID, session.location, worker.cwd);
        if (tree !== "tc.tree=" || worker.labels?.["tc.tree"]) clear.push(tree);
        await run("hc", ["label", worker.address, `tc.session=${sessionID}`, ...context, ...clear], {
          env: targets[index],
        });
      }),
    );
    if (step) active.get(sessionID)?.live?.update(event);
  }
  async function listen() {
    for await (const event of ctx.event.subscribe({
      types: [...turnEvents, ...liveEvents, "session.moved"],
      signal: controller.signal,
    })) {
      await handle(event).catch(() => {});
    }
  }
  listen().catch(() => {});
  return async () => {
    controller.abort();
    const turns = new Map(active);
    active.clear();
    await Promise.all([...turns.values()].map((turn) => turn.live?.stop()));
    if (![...turns.values()].some((turn) => turn.live)) return;
    for (const t of await terminals().catch(() => [])) {
      const id = t.labels?.["tc.session"];
      if (turns.get(id)?.ids?.has(t.address) && t.labels["tc.doing"] && owns(t, id))
        await run("hc", ["label", t.address, "tc.doing="], { env: localEnv(t.address) });
    }
  };
}

export default { id: "tc.opencode.mini", setup };
