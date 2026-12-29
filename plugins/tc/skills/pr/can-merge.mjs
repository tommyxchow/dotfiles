// node can-merge.mjs <PR number or github.com pull request URL>. Reads only.
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

const query = `query($owner:String!, $repo:String!, $number:Int!, $endCursor:String) {
  repository(owner:$owner,name:$repo) {
    pullRequest(number:$number) {
      state headRefOid isDraft mergeable mergeStateStatus reviewDecision body
      latestOpinionatedReviews(first:100) { totalCount nodes { state commit { oid } } }
      commits(last:1) { nodes { commit { oid statusCheckRollup { state } } } }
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
  const ci = commit?.oid === pr.headRefOid ? commit.statusCheckRollup?.state : null;
  const open = pages.flatMap((p) => p.reviewThreads.nodes).filter((thread) => !thread.isResolved).length;
  const release = releaseSteps(pr.body);
  const missing = [];
  if (pr.state !== "OPEN") missing.push(`PR is ${pr.state}`);
  if (!optional && !approved) missing.push("approval on the newest commit");
  if (reviews.totalCount > reviews.nodes.length) missing.push("incomplete review list");
  if (pr.reviewDecision && pr.reviewDecision !== "APPROVED") missing.push(pr.reviewDecision);
  if (ci !== "SUCCESS") missing.push("green CI");
  if (open) missing.push("resolve open threads");
  if (pr.mergeable !== "MERGEABLE") missing.push("clear conflicts or recheck");
  if (pr.isDraft !== false) missing.push("leave draft");
  if (pr.mergeStateStatus !== "CLEAN") missing.push(`GitHub: ${pr.mergeStateStatus}`);
  if (release.length) missing.push("confirm release steps");
  return [
    optional ? "Approval: none required" : `Approval: ${approved ? "yes" : "no"} on ${pr.headRefOid.slice(0, 10)}`,
    `CI: ${ci ?? "no result"}`,
    `Open threads: ${open}`,
    `Conflicts: ${pr.mergeable === "MERGEABLE" ? "none" : pr.mergeable}`,
    `Draft: ${pr.isDraft ? "yes" : "no"}`,
    `Release steps: ${release.join("; ") || "none named"}`,
    missing.length ? `Missing: ${missing.join(", ")}` : "can merge",
  ].join("\n");
}

if (import.meta.main) {
  try {
    const match = /^(?:https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/pull\/)?([1-9]\d*)\/?$/.exec(process.argv[2]);
    if (!match) throw Error("Give a PR number or a GitHub pull request URL.");
    const [, owner = "{owner}", repo = "{repo}", number] = match;
    const field = match[1] ? "-f" : "-F";
    const run = spawnSync(
      "gh",
      [
        "api",
        "graphql",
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
      { encoding: "utf8" },
    );
    if (run.status !== 0) throw Error("GitHub could not read the PR. Check the number, repository and sign-in.");
    const pages = JSON.parse(run.stdout);
    if (pages.some((p) => p.errors)) throw Error("GitHub returned an incomplete result. Check again.");
    console.log(report(pages.map((p) => p.data.repository.pullRequest)));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
