// node can-merge.mjs <PR number or GitHub pull request URL>. Reads only.
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { pullOf } from "../../../../herdr-app/shared/pull-address.js";

const query = `query($owner:String!, $repo:String!, $number:Int!, $endCursor:String) {
  repository(owner:$owner,name:$repo) {
    url
    pullRequest(number:$number) {
      state headRefOid isDraft mergeable mergeStateStatus reviewDecision body
      latestOpinionatedReviews(first:100) { totalCount nodes { state commit { oid } } }
      commits(last:1) { nodes { commit { oid statusCheckRollup { state contexts(first:1) { totalCount } } } } }
      reviewThreads(first:100,after:$endCursor) {
        nodes { isResolved }
        pageInfo { hasNextPage endCursor }
      }
    }
  }
}`;

// Use the release headings and code-fence handling of the merge prompt itself.
function releaseSteps(body) {
  const dir = resolve(import.meta.dirname, "../../../../.claude/hooks");
  const result = spawnSync("jq", ["-Rrs", "-L", dir, "--arg", "mode", "report", "-f", resolve(dir, "merge-guard.jq")], {
    input: JSON.stringify({ body, files: [], changedFiles: 0 }),
    encoding: "utf8",
  });
  const lines = result.stdout?.trimEnd().split(/\r?\n/);
  if (result.status !== 0 || lines.pop() !== "end")
    throw Error("Could not check release steps. Check that jq is available.");
  return lines.map((line) => line.replace(/\p{Cc}/gu, " "));
}

export function report(pages) {
  const pr = pages.at(-1);
  if (!pr?.headRefOid || pages.some((p) => p?.headRefOid !== pr.headRefOid) || pr.reviewThreads.pageInfo.hasNextPage)
    throw Error("The head changed or the thread list is incomplete. Check again.");
  const reviews = pr.latestOpinionatedReviews;
  const optional = !pr.reviewDecision && reviews.nodes.length === 0 && reviews.totalCount === 0;
  const approved = reviews.nodes.some((r) => r.state === "APPROVED" && r.commit?.oid === pr.headRefOid);
  const commit = pr.commits.nodes[0]?.commit;
  const checks = commit?.oid === pr.headRefOid ? commit.statusCheckRollup : undefined;
  const noChecks = checks === null || checks?.contexts?.totalCount === 0;
  const open = pages.flatMap((p) => p.reviewThreads.nodes).filter((thread) => !thread.isResolved).length;
  const release = releaseSteps(pr.body);
  const missing = [];
  if (pr.state !== "OPEN") missing.push(`PR is ${pr.state}`);
  if (!optional && !approved) missing.push("approval on the newest commit");
  if (reviews.totalCount > reviews.nodes.length) missing.push("incomplete review list");
  if (pr.reviewDecision && pr.reviewDecision !== "APPROVED") missing.push(pr.reviewDecision);
  if (noChecks) missing.push("decide whether to merge without CI");
  else if (checks?.state !== "SUCCESS") missing.push("green CI");
  if (open) missing.push("resolve open threads");
  if (pr.mergeable !== "MERGEABLE") missing.push("clear conflicts or recheck");
  if (pr.isDraft !== false) missing.push("leave draft");
  if (pr.mergeStateStatus !== "CLEAN") missing.push(`GitHub: ${pr.mergeStateStatus}`);
  if (release.length) missing.push("confirm release steps");
  return [
    `Head: ${pr.headRefOid}`,
    optional ? "Approval: none required" : `Approval: ${approved ? "yes" : "no"} on ${pr.headRefOid.slice(0, 10)}`,
    `CI: ${noChecks ? "this repo reports no checks for this commit" : (checks?.state ?? "no result")}`,
    `Open threads: ${open}`,
    `Conflicts: ${pr.mergeable === "MERGEABLE" ? "none" : pr.mergeable}`,
    `Draft: ${pr.isDraft ? "yes" : "no"}`,
    `Release steps: ${release.join("; ") || "none named"}`,
    missing.length ? `Missing: ${missing.join(", ")}` : "can merge",
  ].join("\n");
}

export function checkPull(input, runGh = spawnSync) {
  const pull = pullOf(input);
  const number = pull?.number ?? /^([1-9]\d*)\/?$/.exec(input)?.[1];
  if (!number) throw Error("Give a PR number or a GitHub pull request URL.");
  const [owner, repo] = pull ? pull.repo.split("/") : ["{owner}", "{repo}"];
  const field = pull ? "-f" : "-F";
  const env = { ...process.env };
  if (pull && pull.host !== "github.com") {
    // A pasted host must have its own sign-in. gh also uses the public
    // token on some Enterprise hosts, so scope both sets before checking.
    if (pull.host !== env.GH_HOST?.toLowerCase()) {
      delete env.GH_TOKEN;
      delete env.GITHUB_TOKEN;
      delete env.GH_ENTERPRISE_TOKEN;
      delete env.GITHUB_ENTERPRISE_TOKEN;
    }
    const auth = runGh("gh", ["auth", "status", "--hostname", pull.host], { env, stdio: "ignore" });
    if (auth.status !== 0) throw Error(`Check your GitHub sign-in for ${pull.host}.`);
  }
  const run = runGh(
    "gh",
    [
      "api",
      "graphql",
      ...(pull ? ["--hostname", pull.host] : []),
      "--paginate",
      "--slurp",
      "-f",
      `query=${query}`,
      field,
      `owner=${owner}`,
      field,
      `repo=${repo}`,
      "-F",
      `number=${number}`,
    ],
    { encoding: "utf8", env },
  );
  if (run.status !== 0) throw Error("GitHub could not read the PR. Check the number, repository and sign-in.");
  const pages = JSON.parse(run.stdout);
  if (pages.some((p) => p.errors)) throw Error("GitHub returned an incomplete result. Check again.");
  const host = pull?.host ?? new URL(pages[0].data.repository.url).host;
  return `Host: ${host}\n${report(pages.map((p) => p.data.repository.pullRequest))}`;
}

if (import.meta.main) {
  try {
    console.log(checkPull(process.argv[2]));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
