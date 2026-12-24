// Prints what each agent last had in front of it, as JSON: the newest picture in its task's folder or the newest change
// in its checkout, and the jobs of the CI run its work is in. The card that opens on an agent on Home (home-looks.js) runs it as
// `node look.mjs <agents>`, where each agent is { id, folder, docs, since, until, known, run }: its checkout, the folders its
// pictures could be in, when it started and when it came to rest, since a change made there later is someone else's, the `key` of what the page has, and the address of a run or pull request.
// It answers { <id>: { seen, run } }: `seen` is { same: true } when that key still stands, and null with nothing since it
// started. Either is left out when Git or GitHub didn't answer, so the page keeps what it had.

import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import {
  closeSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  readdirSync,
  realpathSync,
  rmSync,
  statSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { repoAt } from "./commits.mjs";
import { secretIn } from "./secrets.mjs";
import { letFinish } from "../tc-side/let-finish.mjs";

const GIT_MS = 10_000;
// More lines than a card has room for, each past the longest it can show. A checkout with more changes than FILES is
// a big move, where any of them says as much as the newest.
const LINES = 10,
  WIDE = 160,
  FILES = 300,
  READ = 200_000;
const PICTURE = /\.(png|jpe?g|gif|webp|bmp)$/i;
// Nobody reads the first of these as work. The rest can hold a secret, and hiding one too many costs nothing.
const DULL = [
  /(\.lock(\.hcl)?|-lock\.(json|ya?ml)|\.lockb|\.map|\.min\.(js|css)|\.snap)$/i,
  /credential|secret|passw|service[-_]?account|adminsdk|(api|private)[-_]?key|(^|\/)\.(aws|ssh|gnupg|docker|kube)\/|\.envs?([./_-]|$)|[-_.](rsa|dsa|ecdsa|ed25519)\b/i,
  /(^|\/)(\.envrc|env\.(prod\w*|dev\w*|local|staging|test)|local\.settings\.json|auth\.json|\.dev\.vars[^/]*|[._]netrc|vault\.ya?ml|keys\.json|\.npmrc|\.yarnrc[^/]*|\.pypirc|\.pgpass|\.my\.cnf|\.s3cfg|\.htpasswd|kubeconfig|[^/]*[._-]?tokens?(\.(json|txt|ya?ml))?)$/i,
  /\.(pem|key|p12|pfx|p8|jks|keystore|ppk|kdbx|gpg|asc|tfvars(\.json)?|tfstate|mobileprovision)(\.(bak|backup|old|local|enc))?$/i,
];
export const dull = (path) => DULL.some((one) => one.test(path));
// Names miss some, so a private key, a login in an address, a well-known kind of token, or anything given to a name
// like API_KEY or password in the change itself hides it too.
const KEYED =
  /PRIVATE KEY( BLOCK)?-----|\b(:\/\/[^\s:/@]+:[^\s:/@]+@|gh[pousr]_|github_pat_|glpat-|xox[abeprs]-|xapp-|hf_\w{20}|GOCSPX-|ya29\.|whsec_|AWS_SECRET_ACCESS_KEY\s*[=:]|ASIA[A-Z\d]{12}|(sk|rk)[-_][\w-]{16}|npm_\w{20}|AKIA[A-Z\d]{12}|AIza[\w-]{20}|eyJ[\w-]{10,}\.eyJ)/;
const keyed = (text) => KEYED.test(text) || secretIn(text);
// `whole` is all of the change, since the line that says what a key is can be past the ones a card has room for. The
// sign in front of each line goes, so a value on the line after its name still reads as its value.
export const drawable = (hunk, whole = "") =>
  Boolean(hunk?.lines.length) &&
  !keyed(whole.replace(/^[ +-]/gm, "")) &&
  !keyed(hunk.lines.map(([, text]) => text).join("\n"));

const run = (command, args, timeout, env = {}) =>
  new Promise((done, fail) =>
    execFile(
      command,
      args,
      {
        encoding: "utf8",
        timeout,
        maxBuffer: 32e6,
        windowsHide: true,
        env: { ...process.env, GIT_OPTIONAL_LOCKS: "0", ...env },
      },
      (error, out) => (error ? fail(Object.assign(error, { out: out ?? "" })) : done(out)),
    ),
  );
// A name with brackets in it, like a Next.js route, is that name and not a pattern.
const git = (folder, ...args) =>
  run("git", ["--literal-pathspecs", "-C", folder, "-c", "core.quotepath=off", ...args], GIT_MS, { LC_ALL: "C" });
const timeOf = (path) => {
  try {
    const it = statSync(path);
    return it.isFile() ? Math.round(it.mtimeMs) : 0;
  } catch {
    return 0;
  }
};
const newest = (paths, since) =>
  paths
    .map((path) => ({ path, at: timeOf(path) }))
    .filter(({ at }) => at >= since)
    .sort((a, b) => b.at - a.at);

// ---- pictures

const startOf = (path) => {
  let file;
  try {
    file = openSync(path);
    const start = Buffer.alloc(80);
    readSync(file, start);
    return start;
  } catch {
    return null;
  } finally {
    if (file !== undefined) closeSync(file);
  }
};
// The light copy picture.mjs writes beside a picture, by its note as shared/markdown.js has it. It's never the newest picture itself, since
// it goes with the other one.
const isLight = (path) =>
  /-light\.png$/i.test(path) &&
  Boolean(startOf(path)?.toString("latin1", 37).startsWith('iTXtherdr\0\0\0\0\0{"theme":"light"'));
// Where a picture's is, or null. One of another size is of an older drawing.
function lightOf(path) {
  const light = path.replace(/\.png$/i, "-light$&");
  if (light === path || !isLight(light)) return null;
  const [its, size] = [light, path].map((one) => startOf(one)?.toString("latin1", 16, 24));
  return its === size ? light : null;
}

export function pictureIn(folders, since) {
  const paths = folders.flatMap((folder) => {
    try {
      return readdirSync(folder)
        .filter((name) => PICTURE.test(name))
        .map((name) => join(folder, name));
    } catch {
      return [];
    }
  });
  return newest(paths, since).find(({ path }) => !isLight(path)) ?? null;
}
async function picture({ path, at }) {
  const light = lightOf(path),
    [small, smallLight] = await Promise.all([copyOf(path), light && copyOf(light)]);
  return {
    kind: "image",
    key: `${path} ${at}`,
    at,
    name: basename(path),
    path: (small ?? path).replace(/\\/g, "/"),
    // One drawn as it is has its light copy beside it, where Home finds it.
    ...(small && smallLight && { light: smallLight.replace(/\\/g, "/") }),
  };
}

// Herdr shrinks a picture by leaving rows out, which breaks up the words in one, so a card gets a copy made with the
// system's own tool: about as wide as two cards, which is what a card takes on a screen of double density.
const WIDTH = 640,
  SHRINK_MS = 10_000,
  COPIES = join(tmpdir(), "herdr-home-pictures"),
  KEEP_MS = 24 * 3_600_000;
const POWERSHELL = `Add-Type -AssemblyName System.Drawing
$from = [System.Drawing.Image]::FromFile($env:LOOK_FROM); $wide = [int]$env:LOOK_WIDTH
if ($from.Width -le $wide) { exit }
$to = New-Object System.Drawing.Bitmap $wide, ([int][Math]::Max(1, [Math]::Round($from.Height * $wide / $from.Width)))
$draw = [System.Drawing.Graphics]::FromImage($to); $draw.InterpolationMode = 'HighQualityBicubic'; $draw.PixelOffsetMode = 'HighQuality'
$draw.DrawImage($from, 0, 0, $to.Width, $to.Height); $to.Save($env:LOOK_TO, [System.Drawing.Imaging.ImageFormat]::Png)`;
// Where the copy is, or null for one that's small enough or that the tool can't read, which is drawn as it is.
export async function smaller(path) {
  const to = join(COPIES, `${createHash("sha1").update(path).digest("hex")}.png`),
    start = Date.now() - 2000;
  try {
    mkdirSync(COPIES, { recursive: true });
    if (process.platform === "win32")
      await run("powershell", ["-NoProfile", "-NonInteractive", "-Command", POWERSHELL], SHRINK_MS, {
        LOOK_FROM: path,
        LOOK_TO: to,
        LOOK_WIDTH: String(WIDTH),
      });
    else if (
      process.platform === "darwin" &&
      Number(/pixelWidth: (\d+)/.exec(await run("sips", ["-g", "pixelWidth", path], SHRINK_MS))?.[1]) > WIDTH
    )
      await run("sips", ["--resampleWidth", String(WIDTH), "-s", "format", "png", path, "--out", to], SHRINK_MS);
  } catch {
    return null;
  }
  return timeOf(to) >= start ? to : null;
}

// One copy when two agents have the same picture up. The page keeps its own of each, so those a day old can go.
const copies = new Map();
function copyOf(path) {
  if (!copies.size) tidy();
  if (!copies.has(path)) copies.set(path, smaller(path));
  return copies.get(path);
}
export function tidy(folder = COPIES, before = Date.now() - KEEP_MS) {
  let names = [];
  try {
    names = readdirSync(folder);
  } catch {
    /* None made yet. */
  }
  for (const name of names)
    try {
      const path = join(folder, name),
        at = timeOf(path);
      if (at && at < before) rmSync(path);
    } catch {
      /* In use, so next time. */
    }
}

// ---- changes

// The files `git status -z` lists. A rename has the old name after it.
export function filesIn(status) {
  const parts = status.split("\0").filter(Boolean),
    files = [];
  for (let i = 0; i < parts.length; i++) {
    files.push(parts[i].slice(3));
    if (/^(R|C|.R|.C)/.test(parts[i])) i++;
  }
  return files;
}

// The part of a diff worth a glance, as [sign, text] each, without the indent they share: its biggest hunk, then the ones
// after it while there's room. It starts at the first line that changed, or two lines before the first new one when more
// than that went. `added` and `removed` count the whole file.
export function hunkOf(diff) {
  const hunks = [];
  let added = 0,
    removed = 0;
  for (const line of diff.split("\n")) {
    if (line.startsWith("@@")) {
      hunks.push([]);
      continue;
    }
    if (!hunks.length || !/^[ +-]/.test(line)) continue;
    const sign = line[0];
    if (sign === "+") added++;
    else if (sign === "-") removed++;
    hunks.at(-1).push([sign, line.slice(1)]);
  }
  const size = (hunk) => hunk.filter(([sign]) => sign !== " ").length,
    most = hunks.reduce((top, hunk) => (size(hunk) > size(top) ? hunk : top), []);
  const first = Math.max(
      0,
      most.findIndex(([sign, text]) => sign !== " " && text.trim()),
      most.findIndex(([sign, text]) => sign === "+" && text.trim()) - 2,
    ),
    rest = hunks.slice(hunks.indexOf(most) + 1);
  return { lines: shown([...most.slice(first), ...rest.flatMap((hunk) => [[" ", ""], ...hunk])]), added, removed };
}
function shown(lines) {
  const some = lines.slice(0, LINES).map(([sign, text]) => [sign, text.replace(/\r$/, "").replace(/\t/g, "  ")]),
    indent = Math.min(...some.filter(([, text]) => text.trim()).map(([, text]) => /^ */.exec(text)[0].length));
  return some.map(([sign, text]) => [sign, text.slice(Number.isFinite(indent) ? indent : 0).slice(0, WIDE)]);
}

// Its folder too, since many files in a repo can share a name.
const called = (path) => path.split("/").slice(-2).join("/");

// A file Git doesn't have yet, whole, as added lines. Null for an empty one, one that isn't text, and one too big to be
// anybody's typing.
function fresh(path) {
  const { size } = statSync(path);
  if (!size || size > READ) return null;
  const all = readFileSync(path),
    words = all.toString("utf8");
  if (all.includes(0) || keyed(words)) return null;
  const lines = words.replace(/\n$/, "").split("\n"),
    from = Math.max(
      0,
      lines.findIndex((line) => line.trim()),
    );
  return { lines: shown(lines.slice(from).map((text) => ["+", text])), added: lines.length, removed: 0 };
}

// The commits made in this checkout, not ones it only moved to, as badge.mjs tells them apart. A merge isn't one, since
// what it brings in is other people's work.
const MADE =
  /^(commit(?! \(merge\))|cherry-pick|revert|am)\b|^(rebase|pull)\b.*\((pick|continue|reword|edit|squash|fixup)\)/;
// Read out of Git's own log of where HEAD went, `<from> <to> <who> <seconds> <zone>\t<what>` a line, since each look asks
// this of every agent and starting Git costs more than the rest of it.
const WHEN = /^\S+ (\S+) .* (\d+) [+-]\d+\t/;
function committed(root, since, until) {
  const dot = join(root, ".git"),
    dir = statSync(dot).isDirectory()
      ? dot
      : resolve(root, /^gitdir: (.+)$/m.exec(readFileSync(dot, "utf8"))?.[1].trim() ?? "");
  let log = "";
  try {
    log = readFileSync(join(dir, "logs", "HEAD"), "utf8");
  } catch {
    /* None made yet. */
  }
  const line = log
      .split("\n")
      .findLast((line) => MADE.test(line.split("\t")[1] ?? "") && WHEN.exec(line)?.[2] * 1000 <= until),
    [, sha, at] = WHEN.exec(line ?? "") ?? [];
  return sha && at * 1000 >= since ? { sha, at: at * 1000 } : null;
}
// What a commit changed most, tests and docs only when there's nothing else.
const ASIDE = /(^|\/)(tests?|docs)\/|\.(test|spec)\.|\.md$/i;
async function commitLook(root, { sha, at }) {
  const files = (await git(root, "show", "--format=", "--numstat", "--no-renames", sha))
    .split("\n")
    .map((line) => line.split("\t"))
    .filter(([added, , path]) => path && added !== "-" && !dull(path))
    .map(([added, removed, path]) => ({ path, size: Number(added) + Number(removed) }));
  for (const { path } of files.sort((a, b) => ASIDE.test(a.path) - ASIDE.test(b.path) || b.size - a.size).slice(0, 3)) {
    const diff = await git(root, "show", "--format=", "--no-color", "--no-ext-diff", "-U1", sha, "--", path),
      hunk = hunkOf(diff);
    if (drawable(hunk, diff)) return { kind: "change", key: sha, at, name: called(path), path, ...hunk };
  }
  return null;
}

// The newest change in a checkout since then: one not committed yet, or the last commit made there.
async function changeIn(root, since, until, before, known) {
  const commit = committed(root, since, until),
    status = await git(root, "status", "--porcelain=v1", "-z", "-uall");
  const files = newest(
    filesIn(status)
      .slice(0, FILES)
      .filter((path) => !dull(path))
      .map((path) => join(root, path))
      .filter((path) => !isLight(path)),
    Math.max(since, commit?.at ?? 0),
  ).filter(({ at }) => at <= until);
  for (const { path, at } of files.slice(0, 5)) {
    if (at < before) return null; // A picture is newer.
    const key = `${path} ${at}`,
      name = path.slice(root.length + 1).replace(/\\/g, "/");
    if (key === known) return { same: true };
    if (PICTURE.test(path)) return picture({ path, at });
    const diff = await git(root, "diff", "HEAD", "--no-color", "--no-ext-diff", "-U1", "--", name).catch((err) => {
      if (/unknown revision|bad revision/.test(err.message)) return "";
      throw err;
    }); // No commit yet.
    let hunk = null;
    try {
      hunk = diff ? hunkOf(diff) : fresh(path);
    } catch {
      /* Gone since. */
    }
    if (drawable(hunk, diff)) return { kind: "change", key, at, name: called(name), path: name, ...hunk };
  }
  if (!commit || commit.at < before) return null;
  return commit.sha === known ? { same: true } : commitLook(root, commit);
}

// `mine` is whether its checkout is its own: in one it shares, Git can't say whose change it is.
async function seen({ docs = [], since, until = Infinity, known }, root, mine) {
  const image = pictureIn(docs, since),
    change = root && mine ? await changeIn(root, since, until, image?.at ?? 0, known) : null;
  if (change) return change;
  return image && (`${image.path} ${image.at}` === known ? { same: true } : picture(image));
}

// ---- CI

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

export async function look(agents) {
  const roots = agents.map(({ folder }) => {
    try {
      return realpathSync.native(repoAt(folder).folder);
    } catch {
      return null;
    }
  }); // As the disk spells it, so one folder typed two ways is one.
  return Object.fromEntries(
    await Promise.all(
      agents.map(async (agent, i) => [
        agent.id,
        {
          seen: agent.skip
            ? null
            : await seen(agent, roots[i], roots.filter((root) => root === roots[i]).length === 1).catch(
                () => undefined,
              ),
          run: agent.run ? await runLook(agent.run) : null,
        },
      ]),
    ),
  );
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(new URL(import.meta.url)))
  console.log(JSON.stringify(await look(JSON.parse(process.argv[2]))));
