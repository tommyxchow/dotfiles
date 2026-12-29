// The pull requests of the day, for the doc called Today: yours that were opened, moved or merged, and those you reviewed, on every GitHub you're signed
// in to, a company's own too. The activity log knows only of work a session here finished, and where work goes through pull requests, that's half of a
// day. `activity today --pulls` runs it and keeps what it found, so the page has it with nobody asking GitHub again. It only reads.
//
// Before adding a field, look for it in the schema of the oldest GitHub Enterprise Server this should work on, as in herdr-app/mods/tc-side/reviews.mjs.

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { hosts } from "../herdr-app/mods/tc-side/reviews.mjs";

export const FRESH_MS = 5 * 60_000; // Asked again no sooner than this.
// A gh that's killed while it renews your sign-in signs you out, so this is past the three minutes that can take (reviews.mjs).
export const ASK_MS = 4 * 60_000;
const MOST = 50;
const QUERY = `query($from: DateTime!, $most: Int!) {
  viewer {
    login
    pullRequests(first: $most, orderBy: {field: UPDATED_AT, direction: DESC}) {
      nodes {
        number title url state isDraft createdAt updatedAt mergedAt headRefName reviewDecision
        repository { name }
      }
    }
    contributionsCollection(from: $from) {
      pullRequestReviewContributions(first: $most) {
        nodes {
          occurredAt
          pullRequestReview { state }
          pullRequest { number title url state author { login ... on User { name } } repository { name } }
        }
      }
    }
  }
}`;
const STANDS = { APPROVED: "approved", CHANGES_REQUESTED: "changes" };

// What one server said, as [{ url, number, title, repo, branch, state, stands, mine, opened, at, merged, by, reviewed }], only what had to do with the day.
export function pullsIn({ viewer }, began) {
  const mine = viewer.pullRequests.nodes
      .filter((pr) => pr?.repository)
      .map((pr) => ({
        url: pr.url,
        number: pr.number,
        title: pr.title,
        repo: pr.repository.name,
        branch: pr.headRefName,
        state: pr.state.toLowerCase(),
        stands: pr.isDraft ? "draft" : (STANDS[pr.reviewDecision] ?? "open"),
        mine: true,
        opened: Date.parse(pr.createdAt),
        at: Date.parse(pr.updatedAt),
        ...(pr.mergedAt && { merged: Date.parse(pr.mergedAt) }),
      }))
      .filter(({ at }) => at >= began),
    reviewed = new Map();
  for (const one of viewer.contributionsCollection?.pullRequestReviewContributions?.nodes ?? []) {
    const pr = one?.pullRequest,
      at = Date.parse(one?.occurredAt);
    if (!pr?.repository || !(at >= began) || pr.author?.login === viewer.login) continue;
    // The last word on it is the one that holds, and a comment after an approval takes nothing back.
    const was = reviewed.get(pr.url),
      state = one.pullRequestReview?.state,
      isLater = !was || at > was.reviewed.at;
    if (was && (state === "COMMENTED" || !isLater) && was.reviewed.state !== "COMMENTED") continue;
    if (was && !isLater && state === "COMMENTED") continue;
    reviewed.set(pr.url, {
      url: pr.url,
      number: pr.number,
      title: pr.title,
      repo: pr.repository.name,
      state: pr.state.toLowerCase(),
      by: pr.author?.name || pr.author?.login || "",
      at,
      reviewed: { at, state },
    });
  }
  return [...mine, ...reviewed.values()];
}

const run = promisify(execFile);
const askGh = (host, args) =>
  run("gh", ["api", "graphql", "--hostname", host, ...args], {
    timeout: ASK_MS,
    encoding: "utf8",
    maxBuffer: 8 * 1024 * 1024,
    windowsHide: true,
  }).catch((error) => error);

// { day, at, hosts: { "github.com": [pull] }, failed: ["ghe.example.com"] }. `had` is what was kept, and a server that gives no answer keeps what
// it said last that day.
export async function pullsToday({ day, began, now, had = null, servers = hosts(), ask = askGh }) {
  const last = had?.day === day ? had.hosts : {},
    failed = [];
  const answers = await Promise.all(
    servers.map(async (host) => {
      const from = new Date(began).toISOString();
      const { stdout } = await ask(host, ["-f", `query=${QUERY}`, "-f", `from=${from}`, "-F", `most=${MOST}`]);
      try {
        return [host, pullsIn(JSON.parse(stdout).data, began)];
      } catch {
        failed.push(host);
        return [host, last[host] ?? []];
      }
    }),
  );
  return { day, at: now, hosts: Object.fromEntries(answers), ...(failed.length && { failed }) };
}
