import { existsSync, readdirSync, readFileSync, statSync, renameSync, writeFileSync, unlinkSync } from "node:fs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { join } from "node:path";
import { homedir } from "node:os";
import { letFinish } from "../../../../herdr-app/mods/tc-side/let-finish.mjs";

const minute = 60000;
const hour = 3600000;
const known = [
  "Mobbin",
  "Parallel",
  "WebSearch",
  "WebFetch",
  "gh",
  "GitHub",
  "OpenCode",
  "OpenAI",
  "Claude",
  "Claude Code",
  "MCP",
  "chrome-devtools",
  "Exa",
  "Tavily",
  "Brave Search",
];

function reports(names) {
  const tools = [...known, ...names].map(RegExp.escape).join("|");
  const failure =
    /(?:(?:was|is|still|remains) )?(?:unavailable|missing|offline|disconnected)|(?:(?:is|was) not |(?:is|was)n’t |not )(?:available|installed|connected|authenticated|signed in)|need(?:s|ed)? (?:you to sign in|(?:a )?sign[- ]in|authentication)|failed to connect|could(?:n’t| not) be reached/;
  return new RegExp(String.raw`(?<![\w-])(${tools})(?: MCP)?[ (:,]+(?:which )?(?:${failure.source})\b`, "gi");
}

function failures(text, report) {
  const found = new Map();
  const words = text.replace(/[*`]/g, "").replaceAll("'", "’");
  for (const [, name] of words.matchAll(report)) found.set(name.toLowerCase(), name);
  return found;
}

// A move from unread to seen to archived keeps the file time. Count a close once,
// even when its summary and Checks both name the same outage.
export function closeCounts(state, now = Date.now(), dirs) {
  return toolReports(state, { since: now - 24 * hour + 1, until: now + 1 }, dirs).closes;
}

export function toolReports(state, { since, until }, dirs = ["closes", "closes/seen", "closes-archive"]) {
  const counts = new Map();
  const path = join(state, "tool-health.json");
  const { names = [], problems = [], checkedAt } = existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : {};
  const report = reports(names);
  for (const dir of dirs) {
    const folder = join(state, dir);
    if (!existsSync(folder)) continue;
    for (const file of readdirSync(folder, { withFileTypes: true })) {
      if (!file.isFile() || !file.name.endsWith(".md")) continue;
      const path = join(folder, file.name);
      try {
        const at = Math.floor(statSync(path).mtimeMs);
        if (at < since || at >= until) continue;
        for (const [key, name] of failures(readFileSync(path, "utf8"), report)) {
          const entry = counts.get(key) ?? { name, count: 0, current: false };
          entry.count++;
          if (dir !== "closes-archive") entry.current = true;
          counts.set(key, entry);
        }
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
      }
    }
  }
  return {
    checked: checkedAt >= since && checkedAt < until ? problems.map(({ tool }) => tool.replace(/^mcp:/, "")) : [],
    closes: [...counts.values()].sort((a, b) => a.name.localeCompare(b.name)),
  };
}

async function run(program, ...args) {
  // Both status commands may be renewing a sign-in. Never kill them halfway.
  if (program === "gh" || program === "claude") return letFinish(program, args, { ms: 5 * minute });
  const { stdout } = await promisify(execFile)(program, args, {
    timeout: 30000,
    windowsHide: true,
    killSignal: "SIGKILL",
  });
  return stdout;
}

function connections(output) {
  const down = new Map();
  const names = [];
  for (const line of output.replace(/\x1b\[[0-9;]*m/g, "").split(/\r?\n/)) {
    const match = /^(.+?): .* - (.+)$/.exec(line.trim());
    if (!match) continue;
    const [, name, status] = match;
    names.push(name);
    const reason = status.replace(/^[^a-z]+/i, "");
    const signIn =
      /^(?:needs authentication|authentication required|not authenticated|not signed in|sign-in required)\b/i.test(
        reason,
      );
    if (
      !signIn &&
      !/^(?:failed to connect|disconnected|not connected|connection failed|could not connect|unreachable|timed out)\b/i.test(
        reason,
      )
    )
      continue;
    const cost = /^mobbin$/i.test(name)
      ? "Screens are designed without real apps to compare with."
      : /parallel|search|brave|exa|tavily/i.test(name)
        ? "Research falls back to built-in search."
        : "Sessions can’t use its tools.";
    const title = /^mobbin$/i.test(name) ? "Mobbin" : name;
    down.set(
      name,
      `${title} ${signIn ? "needs you to sign in" : "is disconnected"}. ${cost} Type /mcp and pick ${name}.`,
    );
  }
  if (!names.length && !/no MCP servers configured/i.test(output)) throw Error("No connection status");
  return { names, down };
}

// After two starts that didn't finish, Claude Code stays out of full screen and says so only once (its
// fullscreen docs), so this says it where it gets seen. Each account keeps its own, and counts the starts
// for each version, so a mark left by an older one holds nothing back.
async function fullscreenOff(home, ask) {
  const marked = [];
  for (const [file, account, command] of [
    [join(home, ".claude.json"), "", "claude"],
    [join(home, ".claude2", ".claude.json"), " on the second account", "claude2"],
  ]) {
    try {
      const mark = JSON.parse(readFileSync(file, "utf8")).fullscreenAutoDisabled;
      if (mark) marked.push({ version: mark.version, account, command });
    } catch {
      continue; // no such account, or caught mid-write
    }
  }
  if (!marked.length) return [];
  // With no answer the mark is taken at its word.
  const running = await ask("claude", "--version")
    .then((output) => /\d+\.\d+\.\d+/.exec(output)?.[0])
    .catch(() => null);
  return marked
    .filter(({ version }) => !version || !running || version === running)
    .map(({ account, command }) => [
      command,
      `Claude turned full screen off${account} after starts that didn't finish. Type /tui fullscreen in a ${command} session.`,
    ]);
}

// Never persist command output: even a server URL can be private.
async function github(ask) {
  try {
    await ask("gh", "auth", "status", "--active", "--hostname", "github.com");
    return [];
  } catch (error) {
    const reason = [error.message, error.out, error.stderr].join("\n");
    // gh also calls the token invalid when the network is down.
    if (/not logged in|refresh token .*was rejected|bad credentials|HTTP 401/i.test(reason))
      return ["GitHub needs you to sign in. Sessions can’t open pull requests. Run gh auth login."];
    return ["GitHub didn’t answer. Sessions may be unable to open pull requests. Check your connection to github.com."];
  }
}

async function openCode(ask) {
  const signIn = "OpenCode has no OpenAI sign-in. Astra workers can’t start. Run opencode auth login and pick OpenAI.";
  try {
    const providers = JSON.parse(await ask("opencode", "auth", "list", "--format", "json"));
    const ready = providers.some((p) => p.id === "openai" && p.connections.some((c) => c.type === "credential"));
    return ready ? [] : [signIn];
  } catch {
    return ["OpenCode didn’t answer. Astra workers may not start. Run opencode auth list."];
  }
}

async function inspect(ask, astra, home) {
  const [mcp, gh, ai] = await Promise.all([
    ask("claude", "mcp", "list")
      .then(connections)
      .catch(() => null),
    github(ask),
    astra ? openCode(ask) : [],
  ]);
  const failures = new Map();
  if (mcp) {
    for (const [name, message] of mcp.down) failures.set(`mcp:${name}`, message);
  } else {
    failures.set("claude", "Claude couldn’t list connections. Sessions may be missing tools. Type /mcp to check them.");
  }
  if (gh.length) failures.set("gh", gh[0]);
  if (ai.length) failures.set("opencode", ai[0]);
  for (const [account, message] of await fullscreenOff(home, ask)) failures.set(`fullscreen:${account}`, message);
  return { failures, names: mcp?.names };
}

export async function check(state, ask = run, now = Date.now(), start = false, home = homedir()) {
  const path = join(state, "tool-health.json");
  const lock = `${path}.lock`;
  if (now - statSync(lock, { throwIfNoEntry: false })?.mtimeMs > 12 * minute) unlinkSync(lock);
  try {
    writeFileSync(lock, "", { flag: "wx" });
  } catch (error) {
    if (error.code === "EEXIST") return;
    throw error;
  }
  try {
    const previous = existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : {};
    const age = now - previous.checkedAt;
    // A restart just after wake must not turn one outage into two observations.
    if (age >= 0 && age < (previous.problems?.length ? 5 * minute : start ? 0 : hour)) return;
    const terminals = await ask("hc", "ls", "--json")
      .then(JSON.parse)
      .catch(() => null);
    // Only a computer whose own builders.md gives work to the provider `openai` needs that sign-in, and a row there ends
    // with the last day it counts.
    const builders = join(state, "builders.md"),
      today = new Date(now).toLocaleDateString("sv");
    const astra =
      existsSync(builders) &&
      readFileSync(builders, "utf8")
        .split("\n")
        .some((line) => /\bopenai\b/.test(line) && !(/(\d{4}-\d\d-\d\d)\s*\|\s*$/.exec(line)?.[1] < today)) &&
      (terminals?.terminals?.some(
        (t) => t.parent === process.env.HC_TERMINAL_ID && t.agent === "opencode" && (t.state ?? "live") === "live",
      ) ??
        previous.astra);
    const { failures, names = previous.names } = await inspect(ask, astra, home);
    // A new explanation needs confirmation too. Keep the old notice until then.
    const prior = age >= 5 * minute && age < 24 * hour ? previous.problems : [];
    const problems = [];
    for (const [tool, message] of failures) {
      const old = prior.find((p) => p.tool === tool);
      const alert = age < 15 * minute && old?.message === message ? message : old?.alert;
      problems.push({ tool, message, alert });
    }
    // A failed list says nothing about individual connections.
    if (failures.has("claude")) {
      for (const old of prior) if (old.alert && old.tool.startsWith("mcp:")) problems.push(old);
    }
    const alerts = problems.map((p) => p.alert).filter(Boolean);
    writeFileSync(`${path}.new`, JSON.stringify({ checkedAt: now, problems, alerts, astra, names }));
    renameSync(`${path}.new`, path);
  } finally {
    unlinkSync(lock);
  }
}

if (import.meta.main && ["start", "wait"].includes(process.argv[2])) {
  await check(process.argv[3], run, Date.now(), process.argv[2] === "start");
}

if (import.meta.main && process.argv[2] === "closes") {
  for (const { name, count, current } of closeCounts(process.argv[3])) {
    if (current)
      console.log(
        `${name}: ${count} close${count === 1 ? "" : "s"} reported trouble in the last day. Tell the user now.`,
      );
  }
}
