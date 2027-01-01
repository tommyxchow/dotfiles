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
import { promisify } from "node:util";

// How many to ask for of each kind, those that want you by name and those that want you or a team of yours. GitHub gives up
// on a question after about ten seconds: 100 pull requests failed about half the time, and 50 took five to nine. When it
// still does, it's asked again for the smaller number.
const MOST = 20,
  FEWER = 10;
// Search can sort by creation, not request time. Sort the results by their actual request events.
const WAITING = "is:open is:pr draft:false archived:false sort:created-desc";
// Two lists, so that a team's old ones never push out a new one that wants you by name. Reviewers are named by id: without
// the right to read a team, GitHub gives null for it and answers the rest.
// The viewer's own list needs no search syntax or local repo. Take one full page, most recently updated first.
// Enterprise Server 3.19 has this connection and the plain ISSUE search type.
const query = (added) => `query($named: String!, $all: String!, $most: Int!) {
  viewer {
    id
    pullRequests(states: [OPEN], first: 100, orderBy: {field: UPDATED_AT, direction: DESC}) {
      pageInfo { hasNextPage }
      nodes {
        number title url updatedAt createdAt headRefOid isDraft reviewDecision
        commits(last: 1) { nodes { commit { oid committedDate } } }
        reviews(last: 1, states: [CHANGES_REQUESTED]) { nodes { submittedAt commit { oid } } }
        repository { nameWithOwner }
        statusCheckRollup { state }
      }
    }
  }
  named: search(query: $named, type: ISSUE, first: $most) { pageInfo { hasNextPage endCursor } nodes { ...pr } }
  all: search(query: $all, type: ISSUE, first: $most) { issueCount nodes { ...pr } }
  ${added
    .map(({ repo, number }, i) => {
      const [owner, name] = repo.split("/");
      return `added${i}: repository(owner: ${JSON.stringify(owner)}, name: ${JSON.stringify(name)}) {
      pullRequest(number: ${number}) { ...pr state headRefOid viewerLatestReview { state commit { oid } } }
    }`;
    })
    .join("\n")}
}
${fragment}`;
const fragment = `fragment pr on PullRequest {
  number title url createdAt additions deletions changedFiles
  author { login ... on User { name } }
  repository { name }
  statusCheckRollup { state }
  reviewRequests(first: 20) { nodes { asCodeOwner requestedReviewer { ... on Node { id } ... on Team { name } } } }
  timelineItems(last: 20, itemTypes: [REVIEW_REQUESTED_EVENT]) { nodes { ... on ReviewRequestedEvent { createdAt requestedReviewer { ... on Node { id } } } } }
}`;
const CI = { SUCCESS: "passed", FAILURE: "failed", ERROR: "failed", PENDING: "running", EXPECTED: "running" };
const DECISION = { APPROVED: "approved", CHANGES_REQUESTED: "changes" };

function ownOf(pr, host) {
  const ci = CI[pr.statusCheckRollup?.state] ?? null,
    head = pr.commits?.nodes?.[0]?.commit,
    last = pr.reviews?.nodes?.[0],
    changed =
      head?.oid &&
      head.oid === pr.headRefOid &&
      head.oid !== last?.commit?.oid &&
      Date.parse(head.committedDate) > Date.parse(last?.submittedAt);
  const decision = DECISION[pr.reviewDecision] ?? "open";
  return {
    number: pr.number,
    title: pr.title,
    url: pr.url,
    repo: `${host}/${pr.repository.nameWithOwner}`.toLowerCase(),
    sha: pr.headRefOid,
    review: pr.isDraft ? "draft" : decision === "changes" && changed && ci !== "failed" ? "rereview" : decision,
    ci,
    at: Date.parse(pr.updatedAt),
    opened: Date.parse(pr.createdAt),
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

async function settings() {
  const dir = join(homedir(), ".config", "tc");
  let file = "reviews.json";
  const read = (empty) => {
    try {
      return JSON.parse(readFileSync(join(dir, file), "utf8").replace(/^\uFEFF/, ""));
    } catch (error) {
      if (error.code === "ENOENT") return empty;
      throw error;
    }
  };
  try {
    const config = read({});
    const { repos = [], byHand = false } = config;
    let { added = [] } = config;
    if (typeof added === "string" && /^[\w-]+\.json$/.test(added) && added !== file) {
      file = added;
      added = read([]);
    }
    if (
      typeof config !== "object" ||
      Array.isArray(config) ||
      typeof byHand !== "boolean" ||
      !Array.isArray(repos) ||
      !repos.every((r) => typeof r === "string" && /^(?:[\w.-]+(?::\d+)?\/)?[\w-]+\/[\w.-]+$/.test(r)) ||
      !Array.isArray(added)
    )
      throw new Error();
    const { pullOf } = await import("./shared/pull-address.js").catch(() => import("../../shared/pull-address.js"));
    return {
      repos: repos.map((r) => r.toLowerCase()),
      byHand,
      added: added.map(({ pr, at, why }) => {
        const pull = typeof pr === "string" && pullOf(pr),
          asked = typeof at === "number" ? at : typeof at === "string" ? Date.parse(at) : NaN;
        if (!pull || !Number.isFinite(asked) || asked <= 0 || typeof why !== "string" || !why.trim()) throw new Error();
        return { ...pull, asked, why };
      }),
    };
  } catch {
    return { repos: [], added: [], warning: `Couldn't read ${file}` };
  }
}

function forHost(options, host, onlyHost) {
  const repos = [];
  let held = false;
  for (const filter of options.repos) {
    const parts = filter.split("/");
    if (parts.length === 3) {
      if (parts.shift() === host.toLowerCase()) repos.push(parts.join("/"));
    } else if (onlyHost) repos.push(filter);
    else held = true;
  }
  return {
    ...options,
    repos,
    none: options.repos.length > 0 && !repos.length,
    held,
    added: options.added.filter((one) => one.host === host.toLowerCase()),
  };
}

function requested(data, { repos, byHand, added, none }, errors = []) {
  const me = data.viewer?.id,
    missing = [],
    found = new Map();
  for (const pr of none ? [] : [...data.named.nodes, ...data.all.nodes]) {
    if (!pr?.url || !pr.repository) continue;
    if (repos.length && !repos.includes(pr.url.split("/").slice(3, 5).join("/").toLowerCase())) continue;
    if (byHand && (!me || !pr.reviewRequests?.nodes?.some((r) => r?.requestedReviewer?.id === me && !r.asCodeOwner)))
      continue;
    found.set(pr.url, reviewOf(pr, me));
  }
  for (const [i, { asked, why }] of added.entries()) {
    const pr = data[`added${i}`]?.pullRequest;
    if (!pr?.url) {
      const key = `added${i}`;
      if (!errors.some(({ type, path }) => type === "NOT_FOUND" && path?.[0] === key)) return null;
      missing.push(key);
      continue;
    }
    const last = pr.viewerLatestReview;
    if (pr.state !== "OPEN" || (last?.commit?.oid && last.commit.oid === pr.headRefOid && last.state !== "PENDING"))
      continue;
    const one = found.get(pr.url);
    if (!one || one.asked <= asked) found.set(pr.url, { ...reviewOf(pr, me), mine: true, team: null, asked, why });
  }
  return {
    ...(missing.length && { warning: `Couldn't find chat requests: ${missing.join(", ")}` }),
    total: byHand || none ? found.size : Math.max(data.all.issueCount ?? 0, found.size),
    reviews: [...found.values()],
  };
}

// Any gh command can first renew your sign-in, which takes up to two minutes after up to one of waiting for another gh, and
// one that's killed halfway signs you out. So this is past both, and nobody is waiting on it.
const ASK_MS = 4 * 60_000;
const exec = promisify(execFile);
const moreNamed = `query($named: String!, $most: Int!, $after: String!) {
  named: search(query: $named, type: ISSUE, first: $most, after: $after) {
    pageInfo { hasNextPage endCursor } nodes { ...pr }
  }
}
${fragment}`;

async function ask(host, options, most = MOST) {
  const waiting = [WAITING, ...options.repos.map((repo) => `repo:${repo}`)].join(" ");
  async function page(after) {
    const args = [
      "api",
      "graphql",
      "--hostname",
      host,
      "-f",
      `query=${after ? moreNamed : query(options.added)}`,
      "-f",
      `named=user-review-requested:@me ${waiting}`,
      "-f",
      after ? `after=${after}` : `all=review-requested:@me ${waiting}`,
      "-F",
      `most=${most}`,
    ];
    // A nonzero exit can still carry the other lists in stdout.
    const result = await exec("gh", args, {
      timeout: ASK_MS,
      encoding: "utf8",
      maxBuffer: 8 * 1024 * 1024,
      windowsHide: true,
    }).catch((error) => error);
    try {
      return JSON.parse(result.stdout);
    } catch {
      return { error: result.stderr?.trim().split("\n")[0] || result.code || "no answer" };
    }
  }
  const { data, errors, error } = await page();
  const mine = data?.viewer?.pullRequests;
  let reviews = data?.named?.nodes && data.all?.nodes;
  if (!reviews && !mine?.nodes) {
    if (most > FEWER && /HTTP 5\d\d|invalid character/.test(error)) return ask(host, options, FEWER);
    return { error: `gh api graphql on ${host}: ${error || "no answer"}` };
  }
  // Automatic requests can fill the first page. Read only the named search again.
  if (options.byHand && reviews && !options.none) {
    const seen = new Set();
    let info = data.named.pageInfo;
    while (info?.hasNextPage) {
      const cursor = info.endCursor;
      const next = cursor && !seen.has(cursor) && (await page(cursor)).data?.named;
      if (!next?.nodes) {
        reviews = null; // Keep the last complete list, even when a later page fails.
        break;
      }
      seen.add(cursor);
      data.named.nodes.push(...next.nodes);
      info = next.pageInfo;
    }
  }
  const found = !options.warning && reviews && requested(data, options, errors);
  return {
    ...(options.warning && { warning: options.warning }),
    ...found,
    partial: !found || !mine?.nodes,
    own: mine?.nodes?.filter((pr) => pr?.url && pr.repository?.nameWithOwner).map((pr) => ownOf(pr, host)),
    more: mine?.pageInfo?.hasNextPage,
  };
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)))
  try {
    const options = await settings(),
      servers = hosts();
    console.log(
      JSON.stringify({
        hosts: Object.fromEntries(
          await Promise.all(
            servers.map(async (host) => {
              const scoped = forHost(options, host, servers.length === 1);
              const result = await ask(host, scoped);
              if (scoped.held)
                result.warning = [
                  result.warning,
                  "Kept unassigned filters here. Use host/owner/repo in reviews.json with multiple hosts.",
                ]
                  .filter(Boolean)
                  .join(" ");
              return [host, result];
            }),
          ),
        ),
      }),
    );
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
