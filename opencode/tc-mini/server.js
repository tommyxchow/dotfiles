// Mini has no TUI plugins. Its server shares events across locations and windows,
// so match a local Mini by session id, never by title, folder or the server's env.
import { askedFor, CLEARED, finishTurn, labelsFor, run, turnEvents } from "../tc-context/tui.js";

// The service can outlive the terminal (or private test core) that started it.
function localEnv(address) {
  const env = { ...process.env };
  delete env.HC_SESSION;
  delete env.HC_TERMINAL_ID;
  if (address) env.HC_TERMINAL_ID = address;
  return env;
}

async function terminals() {
  const request = { jsonrpc: "2.0", id: 1, method: "terminal.list", params: {} };
  const output = await run("hc", ["connect"], { input: JSON.stringify(request) + "\n", env: localEnv() });
  return JSON.parse(output)?.result?.terminals ?? [];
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
  async function handle(event) {
    if (event.created < serverStarted) return;
    const { sessionID } = event.data;
    const starting = event.type === "session.execution.started" || event.type === "session.step.started";
    const previous = active.get(sessionID);
    // The first step can see a working record that hadn't reached Herdr
    // at execution start. Don't ask again on every model call.
    if (event.type === "session.step.started" && previous !== null) return;
    active.delete(sessionID);
    const session = await ctx.session.get({ sessionID });
    if (
      session.parentID ||
      session.location.directory !== ctx.location.directory ||
      session.location.workspaceID !== ctx.location.workspaceID
    )
      return;
    const workers = [];
    // A full window that has the session open now records the turn. One that was there as it began can have closed since. When both
    // tell of one message, the log takes it once.
    let full = false;
    for (const t of await terminals()) {
      if (t.state !== "live" || event.created < (t.created_ms ?? 0) || !/^t[a-z0-9]+$/.test(t.address)) continue;
      if (previous?.has(t.address)) workers.push(t);
      else if (t.status?.app === "opencode" && owns(t, sessionID)) {
        if (miniArgs(t)) workers.push(t);
        else full = true;
      }
    }
    if (!workers.length) {
      if (event.type === "session.execution.started") active.set(sessionID, null);
      return;
    }
    // Record a turn once under its worker, even with an unnamed viewer open.
    const named = (t) => (t.name || t.labels?.["tc.agent"] ? 1 : 0);
    workers.sort((a, b) => named(b) - named(a));
    const targets = workers.map((worker) => localEnv(worker.address));
    if (starting) {
      active.set(sessionID, new Set(workers.map((t) => t.address)));
    } else {
      await finishTurn(event, session, { targets, saveHistory: !full });
    }
    const labels = starting ? null : await labelsFor(sessionID, session.location);
    await Promise.all(
      workers.map(async (worker, index) => {
        if (!stillShows(worker, sessionID)) return;
        const changed = worker.labels?.["tc.session"] !== sessionID;
        const context = labels ?? (changed ? CLEARED : []);
        await run("hc", ["label", worker.address, `tc.session=${sessionID}`, ...context], { env: targets[index] });
      }),
    );
  }
  async function listen() {
    for await (const event of ctx.event.subscribe({
      types: [...turnEvents, "session.step.started"],
      signal: controller.signal,
    })) {
      await handle(event).catch(() => {});
    }
  }
  listen().catch(() => {});
  return () => controller.abort();
}

export default { id: "tc.opencode.mini", setup };
