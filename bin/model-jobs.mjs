// `token-spend jobs`: what each finished worker of HQ's was, cost and came to, a line each in
// ~/.local/state/hq/model-jobs.jsonl. docs/models.md judges the model table by it, and the Analytics page counts it.
//
//   token-spend jobs add <session-id...>     as finished-workers.sh does for each worker it ends
//   token-spend jobs since <YYYY-MM-DD>      every worker started since that day, again too
//
// All of it is read from Claude Code's own transcripts, so an OpenCode worker gets no line.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileLines, listTranscripts } from "../plugins/tc/skills/hq/watch.mjs";
import { hold, replaceFile } from "./replace-file.mjs";
import { UNITS_PER_DOLLAR, localDay, priceKey, report } from "./token-spend.mjs";

// start-worker.sh ends every brief with this.
const BRIEF = "Ask HQ any questions in your closing message";
const short = (text, most) => {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > most ? `${line.slice(0, most - 1)}…` : line;
};
const textOf = (content) =>
  typeof content === "string"
    ? content
    : (content ?? [])
        .filter(({ type }) => type === "text")
        .map(({ text }) => text)
        .join("\n");

function* entriesOf(file) {
  for (const line of fileLines(file)) {
    if (!line.includes('"timestamp"')) continue;
    try {
      yield JSON.parse(line);
    } catch {} // The last one can be half written.
  }
}

const NUMBERS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
// How many findings a review opens with, as the review skill words it, or null when it opens another way.
export function foundIn(reviewText) {
  const said = /(✅)|❌\s*(\d+|[A-Za-z]+)/u.exec(reviewText.slice(0, 200));
  if (!said) return null;
  if (said[1]) return 0;
  const count = /^\d/.test(said[2]) ? Number(said[2]) : NUMBERS.indexOf(said[2].toLowerCase());
  return count < 0 ? null : count;
}

// One for each report it handed back, since a reviewer can be sent back for a second look.
function reviewsIn(file) {
  let kind;
  try {
    kind = JSON.parse(fs.readFileSync(file.replace(/\.jsonl$/, ".meta.json"), "utf8")).agentType;
  } catch {
    return [];
  }
  if (!/^(tc:)?reviewer/.test(kind ?? "")) return [];
  const handed = [];
  let at = 0,
    model = null,
    said = "";
  for (const { type, timestamp, message } of entriesOf(file)) {
    if (type !== "assistant") continue;
    at = Date.parse(timestamp);
    model = priceKey(message?.model) ?? model;
    said = textOf(message?.content) || said;
    for (const { name, input } of message?.content ?? [])
      if (name === "SubagentHandback") handed.push({ at, by: model, found: foundIn(input?.message ?? "") });
  }
  // One with no such tool ends on its report.
  return handed.length ? handed : [{ at, by: model, found: foundIn(said) }];
}

// HQ often opens with who the worker is, where it works and on which model, which says nothing of the job.
const goalOf = (brief) =>
  short(
    brief
      .trim()
      .replace(/^#+\s*/, "")
      .replace(/^(?:(?:You are|Repo|Claude|Opus|Sonnet)\b[^\n]*?[.!?]\s+)+/, "")
      .split("\n")[0],
    200,
  );
// Without the harness's own words around a message from another chat.
const toldIn = (text) => text.replace(/<[^>]*>/g, " ").replace(/^\s*Another Claude session sent a message:?/, "");

// Null for a chat that isn't a worker's, or that never answered.
export function jobOf(id, files) {
  const main = files.find((one) => one.main);
  if (!main) return null;
  let brief = null,
    name = null,
    cwd = null,
    effort = null,
    began = 0,
    ended = 0,
    closed = false;
  const models = [],
    after = [];
  for (const entry of entriesOf(main.file)) {
    const { type, message, attachment } = entry;
    cwd ??= entry.cwd;
    if (type === "assistant") {
      const model = message?.model;
      if (!/^claude-/.test(model ?? "")) continue; // An error is written as an answer of no model.
      if (models.at(-1) !== model) models.push(model);
      effort = entry.effort ?? effort;
      ended = Date.parse(entry.timestamp);
      closed ||= /^\W*Checks:/m.test(textOf(message.content));
      continue;
    }
    const queued = attachment?.type === "queued_command";
    if (type !== "user" && !queued) continue;
    const origin = (entry.origin ?? attachment?.origin)?.kind,
      text = textOf(queued ? attachment.prompt : message?.content);
    if (!text || (origin !== "human" && origin !== "peer")) continue;
    if (brief === null) {
      if (!text.includes(BRIEF)) return null;
      brief = text;
      began = Date.parse(entry.timestamp);
    } else if (closed && !text.includes("[Subagent hand-back]")) after.push(short(toldIn(text), 140));
  }
  if (brief === null || !models.length) return null;
  for (const line of fileLines(main.file)) {
    if (!line.startsWith('{"type":"agent-name"')) continue;
    name = JSON.parse(line).agentName;
    break;
  }
  const reviews = files
    .filter((one) => !one.main)
    .flatMap(({ file }) => reviewsIn(file))
    .sort((a, b) => a.at - b.at)
    .map(({ by, found }) => ({ by, found }));
  const folder = (cwd ?? "").replaceAll("\\", "/"),
    project = /\/worktrees\/([^/]+)\//.exec(folder)?.[1] ?? folder.split("/").pop();
  return {
    date: localDay(began),
    job: name ?? id,
    session: id,
    kind: goalOf(brief),
    project,
    branch: folder.includes("/worktrees/") ? folder.split("/").pop() : null,
    built: models.at(-1),
    effort,
    // Every model it ran on, in order, when it changed along the way.
    ...(new Set(models).size > 1 && { models }),
    min: Math.round((ended - began) / 60000),
    dollars: null,
    reviews,
    // What it was told after its first full close. Whether that was a redo or new work is for whoever reads it.
    after,
    began,
  };
}

function linesIn(file) {
  try {
    return fs.readFileSync(file, "utf8").split("\n").filter(Boolean);
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
}
const sessionOf = (line) => {
  try {
    return JSON.parse(line).session;
  } catch {}
};

// A worker that went on after its line was written has it replaced. Nothing else in the file changes.
export function save(file, jobs) {
  const fresh = new Set(jobs.map(({ session }) => session)),
    kept = linesIn(file).filter((line) => !fresh.has(sessionOf(line)));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const next = `${file}.${process.pid}`;
  fs.writeFileSync(next, `${[...kept, ...jobs.map((job) => JSON.stringify(job))].join("\n")}\n`);
  replaceFile(next, file);
}

export function collect({ projectsDir, ids = null, since = 0, now = Date.now() }) {
  const chats = new Map();
  for (const file of listTranscripts(projectsDir, since)) {
    if (ids && !ids.has(file.id)) continue;
    chats.set(file.id, [...(chats.get(file.id) ?? []), file]);
  }
  const jobs = [...chats].map(([id, files]) => jobOf(id, files)).filter((job) => job && job.began >= since);
  if (!jobs.length) return [];
  const first = Math.min(...jobs.map(({ began }) => began)),
    days = Math.ceil((now - first) / 86_400_000) + 1,
    spent = report({ projectsDir, days, now, ids: new Set(jobs.map(({ session }) => session)) }),
    costs = new Map(spent.bySession.map(({ id, units }) => [id, Number((units / UNITS_PER_DOLLAR).toFixed(2))]));
  return jobs
    .sort((a, b) => a.began - b.began)
    .map(({ began, ...job }) => ({ ...job, dollars: costs.get(job.session) ?? null }));
}

const pause = (ms) => new Promise((done) => setTimeout(done, ms));
export async function main([what, ...rest], { home = os.homedir(), now = Date.now() } = {}) {
  const file = path.join(home, ".local/state/hq/model-jobs.jsonl"),
    projectsDir = path.join(home, ".claude", "projects"),
    since = what === "since" && /^\d{4}-\d\d-\d\d$/.test(rest[0] ?? "") ? Date.parse(`${rest[0]}T00:00`) : null;
  if (what === "add" ? !rest.length : !since || rest.length > 1) {
    console.error("usage: token-spend jobs add <session-id...> | jobs since <YYYY-MM-DD>");
    return 2;
  }
  const jobs = collect({ projectsDir, now, ...(since ? { since } : { ids: new Set(rest) }) });
  // Two sweeps can end workers at once, and each writes the whole file.
  let free;
  for (const until = Date.now() + 20_000; !(free = hold(`${file}.lock`)); await pause(100)) {
    if (Date.now() < until) continue;
    console.error("token-spend jobs: another one has had the log for 20s, so nothing was written");
    return 1;
  }
  try {
    if (jobs.length) save(file, jobs);
  } finally {
    free();
  }
  console.log(`${jobs.length} ${jobs.length === 1 ? "job" : "jobs"} written`);
  return 0;
}
