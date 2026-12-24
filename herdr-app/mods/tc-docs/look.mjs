// Prints the jobs of the CI run each agent waits on, as JSON. The card that opens on an agent on Home (home-looks.js) runs it as
// `node look.mjs <agents>`, where each agent is { id, run }, with `run` the address of a run or pull request. It answers { <id>: run },
// and leaves out one GitHub didn't answer for, so the page keeps what it had.

import { realpathSync } from "node:fs";
import { letFinish } from "../tc-side/let-finish.mjs";

const ENDED = {
  success: "passed",
  failure: "failed",
  timed_out: "failed",
  startup_failure: "failed",
  action_required: "failed",
  error: "failed",
  cancelled: "stopped",
  skipped: "skipped",
  neutral: "skipped",
};
const when = (text) => {
  const at = Date.parse(text ?? "");
  return at > 0 ? at : null;
}; // GitHub writes the year 1 for "not yet".
// The part that tells a workflow's jobs apart: "macos-latest" of "test (macos-latest)" and "test (windows-latest)".
export function jobNames(names) {
  const parts = names.map((name) => /^(.+) \((.+)\)$/.exec(name));
  return names.length > 1 && parts.every((part) => part && part[1] === parts[0][1])
    ? parts.map((part) => part[2])
    : names;
}
const jobsOf = (jobs) => {
  const names = jobNames(jobs.map((job) => job.name));
  return jobs.map((job, i) => ({ ...job, name: names[i] }));
};

// GitHub's checks end with an error code while one runs or fails, with the answer printed all the same.
const github = (args) => letFinish("gh", args).catch(({ out }) => out);
// Undefined when GitHub didn't answer, and null for an address that's neither a run nor a pull request.
export async function runLook(url, ask = github) {
  const [, repo, id] = /^https:\/\/(.+?)\/actions\/runs\/(\d+)/.exec(url) ?? [],
    [, number] = /\/pull\/(\d+)/.exec(url) ?? [];
  try {
    if (id) {
      const { jobs, headBranch } = JSON.parse(await ask(["run", "view", id, "-R", repo, "--json", "jobs,headBranch"]));
      return {
        url,
        name: `CI on ${headBranch}`,
        jobs: jobsOf(
          jobs.map((job) => ({
            name: job.name,
            state:
              job.status === "completed"
                ? (ENDED[job.conclusion] ?? "skipped")
                : when(job.startedAt) && job.status === "in_progress"
                  ? "running"
                  : "waiting",
            from: when(job.startedAt),
            to: when(job.completedAt),
            step:
              job.steps?.find((step) => step.conclusion === "failure" || step.status === "in_progress")?.name ?? null,
          })),
        ),
      };
    }
    if (number) {
      const checks = JSON.parse(await ask(["pr", "checks", url, "--json", "name,state,bucket,startedAt,completedAt"]));
      return {
        url,
        name: `CI on #${number}`,
        jobs: jobsOf(
          checks.map((job) => ({
            name: job.name,
            state:
              {
                pass: "passed",
                fail: "failed",
                pending: job.state === "IN_PROGRESS" ? "running" : "waiting",
                cancel: "stopped",
              }[job.bucket] ?? "skipped",
            from: when(job.startedAt),
            to: when(job.completedAt),
          })),
        ),
      };
    }
  } catch {
    return undefined;
  }
  return null;
}

export const look = async (agents) =>
  Object.fromEntries(await Promise.all(agents.map(async ({ id, run }) => [id, await runLook(run)])));

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(new URL(import.meta.url)))
  console.log(JSON.stringify(await look(JSON.parse(process.argv[2]))));
