// Prints your open pull requests and those that want your review, or your team's, on every GitHub you're signed in to:
// { hosts: { "github.com": { total, reviews, own } } }, or { error } for one that gave no answer. reviews.js runs it. It only
// reads, and nothing is written there.
//
// A GitHub Enterprise Server can be behind github.com, so before adding a field, look for it in the schema of the oldest
// one this should work on: docs.github.com/public/ghes-<version>/schema.docs-enterprise.graphql.
import { execFile } from "node:child_process";
import { readFileSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// How many to ask for of each kind, those that want you by name and those that want you or a team of yours. GitHub gives up
// on a question after about ten seconds: 100 pull requests failed about half the time, and 50 took five to nine. When it
// still does, it's asked again for the smaller number.
const MOST = 20,
  FEWER = 10;
// A draft isn't ready to be read, and nothing in an archived repo can be. The oldest first, since the list is by how long
// each has waited, and a pull request is mostly sent for review the day it's opened.
const WAITING = "is:open is:pr draft:false archived:false sort:created-asc";
// Two lists, so that a team's old ones never push out a new one that wants you by name. Reviewers are named by id: without
// the right to read a team, GitHub gives null for it and answers the rest.
// The viewer's own list needs no search syntax or local repo. Take one full page, most recently updated first.
// Enterprise Server 3.19 has this connection and the plain ISSUE search type.
const QUERY = `query($named: String!, $all: String!, $most: Int!) {
  viewer {
    id
    pullRequests(states: [OPEN], first: 100, orderBy: {field: UPDATED_AT, direction: DESC}) {
      pageInfo { hasNextPage }
      nodes {
        number title url updatedAt isDraft reviewDecision
        repository { nameWithOwner }
        statusCheckRollup { state }
      }
    }
  }
  named: search(query: $named, type: ISSUE, first: $most) { nodes { ...pr } }
  all: search(query: $all, type: ISSUE, first: $most) { issueCount nodes { ...pr } }
}
fragment pr on PullRequest {
  number title url createdAt additions deletions changedFiles
  author { login ... on User { name } }
  repository { name }
  statusCheckRollup { state }
  reviewRequests(first: 20) { nodes { requestedReviewer { ... on Node { id } ... on Team { name } } } }
  timelineItems(last: 20, itemTypes: [REVIEW_REQUESTED_EVENT]) { nodes { ... on ReviewRequestedEvent { createdAt requestedReviewer { ... on Node { id } } } } }
}`;
const CI = { SUCCESS: "passed", FAILURE: "failed", ERROR: "failed", PENDING: "running", EXPECTED: "running" };
const DECISION = { APPROVED: "approved", CHANGES_REQUESTED: "changes" };

function ownOf(pr, host) {
  return {
    number: pr.number,
    title: pr.title,
    url: pr.url,
    repo: `${host}/${pr.repository.nameWithOwner}`.toLowerCase(),
    review: pr.isDraft ? "draft" : (DECISION[pr.reviewDecision] ?? "open"),
    ci: CI[pr.statusCheckRollup?.state] ?? null,
    at: Date.parse(pr.updatedAt),
  };
}

// The servers you're signed in to, as gh itself finds them: the names in its hosts file, and what the environment adds.
// `gh auth status` would list them too, but it asks each server first.
export function hostsIn(text, env = {}) {
  const named = text
    .split(/\r?\n/)
    .map((line) => /^(["']?)([^\s#"']+)\1:(?:\s|$)/.exec(line)?.[2])
    .filter(Boolean);
  return [...new Set([env.GH_HOST, (env.GH_TOKEN || env.GITHUB_TOKEN) && "github.com", ...named].filter(Boolean))];
}
export function hosts(env = process.env) {
  const folder =
    env.GH_CONFIG_DIR ||
    (env.XDG_CONFIG_HOME
      ? join(env.XDG_CONFIG_HOME, "gh")
      : process.platform === "win32" && env.APPDATA
        ? join(env.APPDATA, "GitHub CLI")
        : join(homedir(), ".config", "gh"));
  let text = "";
  try {
    text = readFileSync(join(folder, "hosts.yml"), "utf8");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  return hostsIn(text, env);
}

// One pull request in the few words the sidebar needs. `mine` is whether it asks for you by name rather than for a team
// of yours, `team` which one when only one is asked, and `asked` when that was.
export function reviewOf(pr, me) {
  const wanted = (pr.reviewRequests?.nodes ?? []).map((one) => one?.requestedReviewer).filter(Boolean),
    teams = wanted.filter((one) => one.name);
  const mine = wanted.some((one) => one.id === me),
    whose = new Set(mine ? [me] : teams.map((one) => one.id));
  const events = (pr.timelineItems?.nodes ?? []).filter((one) => one?.createdAt),
    asked = events.filter((one) => whose.has(one.requestedReviewer?.id));
  return {
    number: pr.number,
    title: pr.title,
    url: pr.url,
    repo: pr.repository.name,
    by: pr.author?.name || pr.author?.login || null,
    added: pr.additions,
    removed: pr.deletions,
    files: pr.changedFiles,
    ci: CI[pr.statusCheckRollup?.state] ?? null,
    mine,
    team: !mine && teams.length === 1 ? teams[0].name : null,
    asked: Date.parse((asked.at(-1) ?? events.at(-1))?.createdAt ?? pr.createdAt),
  };
}

// Any gh command can first renew your sign-in, which takes up to two minutes after up to one of waiting for another gh, and
// one that's killed halfway signs you out. So this is past both, and nobody is waiting on it.
const ASK_MS = 4 * 60_000;
const ask = (host, most = MOST) =>
  new Promise((resolve) => {
    execFile(
      "gh",
      [
        "api",
        "graphql",
        "--hostname",
        host,
        "-f",
        `query=${QUERY}`,
        "-f",
        `named=user-review-requested:@me ${WAITING}`,
        "-f",
        `all=review-requested:@me ${WAITING}`,
        "-F",
        `most=${most}`,
      ],
      { timeout: ASK_MS, encoding: "utf8", maxBuffer: 8 * 1024 * 1024, windowsHide: true },
      (error, stdout, stderr) => {
        // gh fails when any part of the answer couldn't be read, like one organization that wants another sign-in, and still
        // prints the rest of it.
        let data;
        try {
          data = JSON.parse(stdout).data;
        } catch {}
        const mine = data?.viewer?.pullRequests,
          reviews = data?.named?.nodes && data.all?.nodes;
        if (reviews || mine?.nodes) {
          const found = new Map(
            (reviews ? [...data.named.nodes, ...data.all.nodes] : [])
              .filter((pr) => pr?.url && pr.repository)
              .map((pr) => [pr.url, reviewOf(pr, data.viewer?.id)]),
          );
          return resolve({
            ...(reviews && { total: Math.max(data.all.issueCount ?? 0, found.size), reviews: [...found.values()] }),
            partial: !reviews || !mine?.nodes,
            own: mine?.nodes?.filter((pr) => pr?.url && pr.repository?.nameWithOwner).map((pr) => ownOf(pr, host)),
            more: mine?.pageInfo?.hasNextPage,
          });
        }
        // What gh says when the server gave up: its 5xx, or the web page sent in place of an answer.
        if (most > FEWER && /HTTP 5\d\d|invalid character/.test(stderr)) return resolve(ask(host, FEWER));
        resolve({
          error: `gh api graphql on ${host}: ${stderr.trim().split("\n")[0] || error?.code || "no answer"}`,
        });
      },
    );
  });

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)))
  try {
    console.log(
      JSON.stringify({
        hosts: Object.fromEntries(await Promise.all(hosts().map(async (host) => [host, await ask(host)]))),
      }),
    );
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
