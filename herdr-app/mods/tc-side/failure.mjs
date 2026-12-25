// Prints why a run on GitHub failed, as JSON, for whoever shows it (shared/failures.js): `node failure.mjs <address of a run> …`, all of one push,
// of which it takes the first that
// failed, or one that was called off when none did.
// { run, job, step, others, stopped, lines, more, hidden }: the first job that failed and the step it failed at, how many other jobs did, and the
// last few lines that say why, whole, with `more` for how many came before those. `hidden` is there in place of lines that could hold
// a password. It fails with the reason when GitHub doesn't answer, so the next look asks again.

import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { letFinish } from "./let-finish.mjs";
import { hosts } from "./reviews.mjs";
import { isSecret } from "./secrets.mjs";

const MOST = 5, // Lines, as many as a card has room for beside its buttons.
  LONGEST = 400,
  // How many of a run's failed jobs are asked what they said, until one says something.
  JOBS = 3;
const BAD = new Set(["failure", "timed_out", "startup_failure", "action_required"]);
// What GitHub adds to every failure, which says nothing of why.
const EMPTY = /^(Process completed with exit code \d+\.?|The process '.+' failed with exit code \d+\.?)$/;
const gh = (args) => letFinish("gh", args, { ms: 20_000 });

const COLORS = new RegExp(`${String.fromCharCode(27)}\\[[\\d;]*[A-Za-z]`, "g");
const tidy = (text) =>
  text
    .replace(COLORS, "")
    .replace(/\p{Cc}/gu, (it) => (it === "\n" ? it : " "))
    .trimEnd();
const cut = (line) => (line.length > LONGEST ? `${line.slice(0, LONGEST - 1)}…` : line);

// The end of a failed step's log, up to where GitHub says it ended: each line is the job, the step and the time before the words.
export function endOf(log, step) {
  const all = log
      .split("\n")
      .map((line) => line.split("\t"))
      .filter((parts) => parts.length > 2)
      .map(([, at, ...words]) => ({ at, words: tidy(words.join("\t").replace(/^\uFEFF?\S+Z ?/, "")) })),
    own = all.filter(({ at }) => at === step),
    lines = (own.length ? own : all).map(({ words }) => words),
    end = lines.findIndex((line) => line.startsWith("##[error]") && EMPTY.test(line.slice(9)));
  return lines
    .slice(0, end < 0 ? undefined : end)
    .filter((line) => line.trim() && !/^##\[(end)?group\]/.test(line))
    .map((line) => line.replace(/^##\[\w+\]/, ""));
}

export async function whyFailed(url, ask = gh) {
  const [, host, repo, id] = /^https:\/\/([^/]+)\/([^/]+\/[^/]+)\/actions\/runs\/(\d+)/.exec(url) ?? [];
  if (!id) throw new Error("not the address of a run on GitHub");
  const get = async (path) => JSON.parse(await ask(["api", "--hostname", host, `repos/${repo}/${path}`]));
  const { jobs } = await get(`actions/runs/${id}/jobs?per_page=100`),
    bad = jobs.filter((job) => BAD.has(job.conclusion)),
    failed = bad.length ? bad : jobs.filter((job) => job.conclusion === "cancelled"),
    stepOf = (job) =>
      job.steps?.find((step) => BAD.has(step.conclusion) || step.conclusion === "cancelled")?.name ?? null;
  let said = [],
    from = failed[0];
  for (const job of failed.slice(0, JOBS)) {
    const notes = await get(`check-runs/${job.id}/annotations?per_page=100`).catch(() => []);
    said = notes
      .filter((note) => note.annotation_level === "failure" && !EMPTY.test(note.message.trim()))
      .sort((a, b) => a.start_line - b.start_line)
      .flatMap((note) => tidy(note.message).split("\n"))
      .filter((line) => line.trim());
    if (said.length) {
      from = job;
      break;
    }
  }
  // Nothing marked as an error, so the end of what it printed has to do.
  if (!said.length && from && bad.length)
    said = endOf(
      await ask(["run", "view", "--job", String(from.id), "-R", `${host}/${repo}`, "--log-failed"]).catch(() => ""),
      stepOf(from),
    );
  const lines = [...new Set(said)],
    shown = lines.slice(-MOST),
    safe = !isSecret(shown.join("\n"));
  return {
    run: url,
    job: from?.name ?? null,
    step: from ? stepOf(from) : null,
    others: Math.max(0, failed.length - 1),
    ...(from && !bad.length && { stopped: true }),
    lines: safe ? shown.map(cut) : [],
    more: safe ? lines.length - shown.length : 0,
    ...(!safe && { hidden: true }),
  };
}

// The same for all the runs of one push, of which some can have passed. One that was only called off says so last.
export async function whyPushFailed(urls, ask = gh) {
  let said = null;
  for (const url of urls) {
    const one = await whyFailed(url, ask);
    if (!said?.job) said = one;
    if (one.job && !one.stopped) return one;
  }
  if (!said) throw new Error("no run to ask about");
  return said;
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)))
  try {
    // A check can link anywhere, and gh would ask that server, some with your token. So only one you're signed in to is asked.
    const known = hosts(),
      runs = process.argv.slice(2).filter((url) => known.includes(url.split("/")[2]));
    console.log(JSON.stringify(await whyPushFailed(runs)));
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
