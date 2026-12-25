#!/usr/bin/env node
// cloud-sessions: the Claude Code sessions that run in the cloud, for Herdr's sidebar and for HQ's wait.
//
//   cloud-sessions list [--ask]      those that aren't finished, as JSON. With --ask GitHub is asked for each one's last push
//                                    and pull request, in one question for all, at most every three minutes
//   cloud-sessions wait [--looks]    for hq-wait.sh: prints one that waits on the person, once, and with --looks asks for a new
//                                    look when the last is old. Exit 0 with something to say, 3 while one may still run, 1 with none
//   cloud-sessions unread            for inbox-check.sh: each that ended over an hour ago and whose last words no session here has read
//                                    since, as "<what says which end it was><tab><what to say>"
//   cloud-sessions add <id> <name> <title> <goal> <folder> [branch]   start-cloud.sh notes one it started
//
// Nothing tells a script here how a cloud session stands: `claude agents --json`, `claude mcp serve` and `claude -p` list only this
// computer's (2.1.358, tried 2026-12-25). An open session's ListAgents tool does say it, and Claude Code writes that answer in the
// session's own log, so the last such answer is read from there, with its time. No sign-in is read and nothing at Anthropic is asked.
// Once `claude agents --json` lists cloud sessions, that can take the logs' place.
import { execFile, execFileSync } from "node:child_process";
import {
  closeSync,
  fstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { listTranscripts } from "../plugins/tc/skills/hq/watch.mjs";

const MIN = 60_000,
  HOUR = 60 * MIN;
// How old a look may get while a session runs before HQ is asked for another. A turn of HQ's costs a little of the plan's limit, and a
// prompt nobody sees costs the session's whole wait.
export const LOOK_MS = 20 * MIN;
const ASK_MS = 3 * MIN;
// One this new may not be in the cloud's list yet.
const NEW_MS = MIN;
// With no look and no push for this long, nobody can say it still runs, so it goes.
export const QUIET_MS = 12 * HOUR;
// A log is read only from its end the first time: HQ's was 169 MB on 2026-12-25.
const FIRST = 4 << 20;
const NEEDS = "requires_action",
  RUNS = "running";
// Any other name, like "pending", is one that's still there.
const isLive = (row) => Boolean(row) && row.status !== "idle";

export const isId = (id) => /^(?:session|cse)_[A-Za-z0-9]+$/.test(id);
export const urlOf = (id) => `https://claude.ai/code/${id ?? ""}`;
const clean = (words) =>
  String(words ?? "")
    .replace(/[\p{Cc}\p{Cf}]+/gu, " ")
    .trim();

// ---- what an open session last saw

// The cloud's rows in a line of a session's log, as { at, rows: [{ title, ref, status }], whole }, or null for any other line. An answer
// with no cloud session in it says nothing of them, since a session with no way to the cloud gives the same one. `whole` is whether it
// had every row there is.
export function lookIn(line) {
  if (!line.includes('"type":"cloud"') || !line.includes('"sections"')) return null;
  let it;
  try {
    it = JSON.parse(line);
  } catch {
    return null;
  }
  const sections = it.toolUseResult?.sections,
    at = Date.parse(it.timestamp);
  if (!Array.isArray(sections) || !at) return null;
  const rows = sections
    .flatMap((one) => (Array.isArray(one?.rows) ? one.rows : []))
    .filter((row) => row?.type === "cloud" && typeof row.name === "string");
  if (!rows.length) return null;
  return {
    at,
    rows: rows.map(({ name, ref, status }) => ({ title: clean(name), ref: String(ref ?? ""), status: String(status) })),
    whole: sections.every((one) => !(one?.total > (one?.rows?.length ?? 0))),
  };
}

// The new look, where one that still stands as it did keeps the time that was first seen.
export function joined(was, look) {
  const before = new Map((was?.rows ?? []).map((row) => [`${row.ref} ${row.title}`, row]));
  return {
    ...look,
    rows: look.rows.map((row) => {
      const old = before.get(`${row.ref} ${row.title}`);
      return { ...row, since: old?.status === row.status ? old.since : look.at };
    }),
  };
}

// The cloud session whose words a line of a session's log asked for, as { at, ids }, or null for any other line.
export function readIn(line) {
  if (!line.includes("__list_events") || !line.includes('"tool_use"')) return null;
  let it;
  try {
    it = JSON.parse(line);
  } catch {
    return null;
  }
  const at = Date.parse(it.timestamp),
    ids = (Array.isArray(it.message?.content) ? it.message.content : [])
      .filter((one) => one?.type === "tool_use" && one.name?.endsWith("__list_events") && isId(one.input?.session_id))
      .map((one) => one.input.session_id);
  return at && ids.length ? { at, ids } : null;
}

// Reads what the logs gained since the last time, and returns { files, look, reads }: `reads` is when each session's words were last
// asked for, and `from`, since when that is kept.
export function scan(projects, was = {}, now = Date.now()) {
  const reads = { from: was.reads?.from ?? now, by: { ...was.reads?.by } },
    files = {},
    found = [];
  for (const { file, size } of listTranscripts(projects, now - QUIET_MS)) {
    const known = was.files?.[file],
      from = known <= size ? known : Math.max(0, size - FIRST);
    files[file] = from;
    if (from === size) continue;
    let fd;
    try {
      fd = openSync(file, "r");
    } catch {
      continue; // It went since it was listed.
    }
    try {
      const bytes = Buffer.alloc(Math.max(0, fstatSync(fd).size - from)),
        text = bytes.subarray(0, readSync(fd, bytes, 0, bytes.length, from)),
        end = text.lastIndexOf(10) + 1; // A line still being written waits.
      files[file] = from + end;
      for (const line of text.toString("utf8", 0, end).split("\n")) {
        const look = lookIn(line);
        if (look) found.push(look);
        const read = readIn(line);
        for (const id of read?.ids ?? []) reads.by[id] = Math.max(reads.by[id] ?? 0, read.at);
      }
    } finally {
      closeSync(fd);
    }
  }
  let look = was.look ?? null;
  for (const one of found.sort((a, b) => a.at - b.at)) if (!(look?.at >= one.at)) look = joined(look, one);
  return { files, look, reads };
}

// ---- which ones there are

// Each noted one with its row in the last look, the newest first, so of two with one title the later one gets the row that runs.
function rowsOf(noted, look) {
  const taken = new Set();
  return [...noted]
    .sort((a, b) => b.started - a.started)
    .map((one) => {
      const looked = look && look.at > one.started,
        same = (looked ? look.rows : []).filter((row) => !taken.has(row) && [one.title, one.name].includes(row.title)),
        row = same.find(({ status }) => status === NEEDS) ?? same.find(isLive) ?? same[0];
      if (row) taken.add(row);
      return { one, looked, row };
    });
}

// Those that ended over an hour ago with nobody here having asked for their words since, each { key, name, url }. An end is as old as
// the look that first saw it, and one from before the reading was kept says nothing.
export function unreadOf({ noted = [], look = null, reads = null }, now = Date.now()) {
  return rowsOf(noted, look).flatMap(({ one, row }) => {
    if (!row || isLive(row) || !reads || row.since < reads.from || now - row.since < HOUR) return [];
    // HQ can read one it knows is over right before that look.
    if (reads.by[one.id] >= row.since - 2 * MIN) return [];
    return [{ key: `${one.id} ${row.since}`, name: one.name, url: urlOf(one.id) }];
  });
}

// Those that aren't finished, the ones that wait on the person first and then the oldest first, so none moves as others come. Each is
// { id, name, title, goal, started, url, state, since, seen, push, pr }: `state` is "needs", "running" as of `seen`, or null where
// nobody has looked since it started or last pushed. One nobody noted has no id, and its url is the list of them all.
export function sessionsNow({ noted = [], look = null, github = {} }, now = Date.now()) {
  const rows = rowsOf(noted, look),
    taken = new Set(rows.map(({ row }) => row));
  const own = rows.flatMap(({ one, looked, row }) => {
    const { push = null, pr = null, over = null } = github[one.id] ?? {};
    // It can go on after its pull request closed, which only a look from later says.
    if (over > one.started && !(isLive(row) && look.at > over)) return [];
    const settled = looked && look.at > one.started + NEW_MS,
      moved = push?.at > (look?.at ?? 0), // It did something since that look.
      seen = isLive(row) || (settled && (row || look.whole)) ? look.at : null;
    if (seen && !moved && !isLive(row)) return [];
    if (now - Math.max(one.started, seen ?? 0, push?.at ?? 0) > QUIET_MS) return [];
    const state = !seen || moved ? null : row.status === NEEDS ? "needs" : "running";
    return [{ ...one, url: urlOf(one.id), state, since: state ? row.since : null, seen, push, pr }];
  });
  const others = (look && now - look.at < QUIET_MS ? look.rows : [])
    .filter((row) => !taken.has(row) && [NEEDS, RUNS].includes(row.status))
    .map((row) => ({
      id: null,
      ref: row.ref,
      name: row.title,
      title: row.title,
      goal: null,
      started: null,
      url: urlOf(),
      state: row.status === NEEDS ? "needs" : "running",
      since: row.since,
      seen: look.at,
      push: null,
      pr: null,
    }));
  const first = ({ state }) => (state === "needs" ? 0 : 1);
  return [...own, ...others].sort((a, b) => first(a) - first(b) || (a.started ?? a.since) - (b.started ?? b.since));
}

// ---- GitHub

// The repo a remote names, as { host, owner, repo }, or null for one that isn't on a server.
export function repoOf(remote) {
  const [, host, owner, repo] =
    /^(?:https?:\/\/(?:[^/@]+@)?|ssh:\/\/(?:[^/@]+@)?|[^/@:]+@)([^/:]+)(?::\d+)?[/:]([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/.exec(
      remote.trim(),
    ) ?? [];
  return host ? { host, owner, repo } : null;
}
export function questionFor(sessions) {
  const asks = sessions.map(
    (_, i) => `s${i}: repository(owner: $o${i}, name: $r${i}) {
      ref(qualifiedName: $q${i}) { target { ... on Commit { committedDate messageHeadline url } } }
      pullRequests(headRefName: $b${i}, first: 1, orderBy: { field: CREATED_AT, direction: DESC }) { nodes { number title url isDraft closedAt } }
    }`,
  );
  const names = sessions.flatMap((_, i) => ["o", "r", "q", "b"].map((one) => `$${one}${i}: String!`));
  return {
    query: `query(${names.join(", ")}) { ${asks.join("\n")} }`,
    fields: sessions.flatMap(({ repo, branch }, i) => [
      `o${i}=${repo.owner}`,
      `r${i}=${repo.repo}`,
      `q${i}=refs/heads/${branch}`,
      `b${i}=${branch}`,
    ]),
  };
}
// What's from before the session started is somebody else's: its branch can be an old one.
export function answerFor(said, { started }) {
  const commit = said?.ref?.target,
    at = Date.parse(commit?.committedDate),
    pr = said?.pullRequests?.nodes?.[0],
    over = Date.parse(pr?.closedAt) || null;
  return {
    push: at > started ? { at, title: commit.messageHeadline, url: commit.url } : null,
    pr: pr && !over ? { number: pr.number, title: pr.title, url: pr.url, draft: pr.isDraft } : null,
    over,
  };
}
// As herdr-app/mods/tc-side/reviews.mjs asks it, whose notes say why the limit is so long.
const ask = (host, sessions) =>
  new Promise((resolve) => {
    const { query, fields } = questionFor(sessions);
    execFile(
      "gh",
      ["api", "graphql", "--hostname", host, "-f", `query=${query}`, ...fields.flatMap((one) => ["-f", one])],
      { timeout: 4 * MIN, encoding: "utf8", windowsHide: true },
      (_error, stdout) => {
        let data = null;
        try {
          ({ data } = JSON.parse(stdout));
        } catch {}
        // A repo it couldn't read is null, and what was known of it stays.
        resolve(sessions.flatMap((one, i) => (data?.[`s${i}`] ? [[one.id, answerFor(data[`s${i}`], one)]] : [])));
      },
    );
  });

// ---- the files

const folderOf = (home) => path.join(home, ".local/state/cloud-sessions");
const read = (file) => {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return null;
  }
};
function write(file, value) {
  mkdirSync(path.dirname(file), { recursive: true });
  const next = `${file}.${process.pid}`;
  writeFileSync(next, `${JSON.stringify(value)}\n`);
  // Windows refuses while another run has the file open, which is over within a moment.
  for (let tries = 1; ; tries++)
    try {
      return renameSync(next, file);
    } catch (error) {
      if (tries < 50 && ["EPERM", "EACCES", "EBUSY"].includes(error.code)) {
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5 + Math.random() * 10);
        continue;
      }
      rmSync(next, { force: true });
      throw error;
    }
}
// Each in a file of its own, so two that start at once never write over each other.
const notedIn = (dir) => {
  try {
    return readdirSync(path.join(dir, "noted"))
      .filter((name) => name.endsWith(".json"))
      .map((name) => read(path.join(dir, "noted", name)))
      .filter((one) => isId(one?.id) && one.started > 0);
  } catch {
    return [];
  }
};

export async function listNow(home, { asks = false } = {}, now = Date.now()) {
  const dir = folderOf(home),
    was = read(path.join(dir, "look.json")) ?? {},
    { files, look, reads } = scan(path.join(home, ".claude/projects"), was, now);
  // Two runs can read the same lines, and the older one's file only means they're read once more.
  if (JSON.stringify(files) !== JSON.stringify(was.files ?? {}))
    write(path.join(dir, "look.json"), { files, look, reads });
  const noted = notedIn(dir),
    kept = path.join(dir, "github.json");
  let github = read(kept) ?? { at: 0, by: {} };
  const known = () => sessionsNow({ noted, look, github: github.by }, now);
  const pushes = known().filter((one) => one.repo && one.branch);
  if (asks && pushes.length && !(now - github.at >= 0 && now - github.at < ASK_MS)) {
    write(kept, { ...github, at: now }); // Before it's asked, so a second window doesn't.
    const hosts = Map.groupBy(pushes, ({ repo }) => repo.host),
      said = await Promise.all([...hosts].map(([host, sessions]) => ask(host, sessions)));
    github = { at: now, by: { ...github.by, ...Object.fromEntries(said.flat()) } };
    write(kept, github);
  }
  return { at: look?.at ?? null, sessions: known(), unread: unreadOf({ noted, look, reads }, now) };
}

// What HQ's wait has to say. A look HQ made itself says who waits already, but one made in another session doesn't reach it.
export function newsOf({ at, sessions }, told = {}, looks = false, now = Date.now()) {
  const waits = sessions.filter(({ state }) => state === "needs"),
    keyOf = ({ id, ref, since }) => `${id ?? ref} ${since}`,
    fresh = waits.filter((one) => !told.waits?.includes(keyOf(one)));
  // From when one could last have been seen: the last look, or the start of the first where nobody has looked yet.
  // Those that only wait on the person stay as they are until they answer, and a push after that says so.
  const unsure = sessions.filter(({ state }) => state !== "needs"),
    starts = unsure.flatMap(({ started }) => started ?? []),
    from = Math.max(at ?? 0, told.asked ?? 0, starts.length ? Math.min(...starts) : 0),
    old = looks && unsure.length > 0 && now - from >= LOOK_MS;
  return {
    lines: [
      ...fresh.map(({ name, url }) => `${name}: waits on the person, who can only answer it at ${url}`),
      ...(old
        ? [
            `look: nobody has looked at ${unsure.map(({ name }) => name).join(", ")} for ${LOOK_MS / MIN} minutes, so call ListAgents`,
          ]
        : []),
    ],
    told: { waits: waits.map(keyOf), asked: old ? now : (told.asked ?? 0) },
  };
}

async function main([command, ...words]) {
  const home = os.homedir(),
    dir = folderOf(home);
  if (command === "add") {
    const [id, name, title, goal, folder, branch = ""] = words;
    if (!isId(id ?? "") || !name || !folder) throw new Error("add takes <id> <name> <title> <goal> <folder> [branch]");
    let remote = "";
    try {
      remote = execFileSync("git", ["-C", folder, "remote", "get-url", "origin"], { encoding: "utf8" });
    } catch {}
    const one = { id, name: clean(name), title: clean(title) || clean(name), goal: clean(goal), started: Date.now() };
    write(path.join(dir, "noted", `${id}.json`), { ...one, repo: repoOf(remote), branch: branch || null });
    return 0;
  }
  if (command === "list") {
    const { at, sessions } = await listNow(home, { asks: words.includes("--ask") });
    console.log(JSON.stringify({ at, sessions }));
    return 0;
  }
  if (command === "unread") {
    for (const { key, name, url } of (await listNow(home)).unread)
      console.log(
        `${key}\tNobody has read the last words of ${name}, which ended in the cloud over an hour ago: ${url}`,
      );
    return 0;
  }
  if (command === "wait") {
    const file = path.join(dir, "told.json"),
      was = read(file) ?? { waits: [], asked: 0 },
      now = await listNow(home),
      { lines, told } = newsOf(now, was, words.includes("--looks"));
    if (JSON.stringify(told) !== JSON.stringify(was)) write(file, told);
    if (lines.length) console.log(lines.join("\n"));
    return lines.length ? 0 : now.sessions.length ? 3 : 1;
  }
  console.error(
    "usage: cloud-sessions list [--ask] | wait [--looks] | unread | add <id> <name> <title> <goal> <folder> [branch]",
  );
  return 64;
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)))
  try {
    process.exitCode = await main(process.argv.slice(2));
  } catch (error) {
    console.error(`cloud-sessions: ${error.message}`);
    process.exitCode = 2;
  }
