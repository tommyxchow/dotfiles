// The report on a pull request, as the file a session writes and Changes draws: what the change means for whoever uses the thing, how risky it is,
// and its parts. The tldr skill's `report.mjs` checks one with this before it's kept, and Changes checks it again before it shows. So which files
// changed, and by how much, always comes from git, and every one of them is in a part or among what's left out.
//
// A stranger's code and description are behind all of its words, so they're only ever shown as plain text. Nothing here is of Herdr's, so Node
// tests it directly: `git` takes its arguments and gives { code, stdout, stderr }.

import { pullOf, samePull } from "./pull-address.js";

const SHA = /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/;
export const RISKS = ["low", "medium", "high"];
// What fits on one screen, in parts, in steps and in characters.
export const MOST = { parts: 8, steps: 5, what: 420, why: 260, title: 44, says: 170, guess: 120, step: 32, left: 60 };
const PATH_MOST = 1000,
  TEXT_MOST = 400_000, // Of the whole file, in characters. Herdr ends a task that computes for half a second, and what waits for it would wait for ever.
  PATHS_MOST = 3000, // In all of its lists.
  FOLDERS_MOST = 40; // Each is looked for among every changed file.

// Where the one of a pull request is kept, and what's written of it until it has been checked.
const folder = (home) => `${home.replace(/[\\/]+$/, "").replaceAll("\\", "/")}/.local/state/tldr/reports`;
const nameOf = ({ host, repo, number }) =>
  [...(host === "github.com" ? [] : [host]), ...repo.split("/"), number]
    .join("-")
    .replace(/[^\w.-]/g, "-")
    .toLowerCase();
export const reportPath = (pull, home) => `${folder(home)}/${nameOf(pull)}.json`;
export const draftPath = (pull, home) => `${folder(home)}/${nameOf(pull)}.draft.json`;

// Control characters, zero-width ones and those that turn the reading direction round.
const UNSEEN = /[\p{Cc}\p{Cf}\p{Co}\p{Cs}\u034f\u115f\u1160\u3164\uffa0]/gu;
const plain = (words) => words.replace(/\s/g, " ").replace(UNSEEN, "").replace(/ +/g, " ").trim();
// A path as it can stand in a line of text: one whose name would break the line, or hide in it, as JSON has it.
export const asLine = (path) =>
  /[\p{Cc}\p{Cf}\u2028\u2029"]/u.test(path)
    ? JSON.stringify(path).replace(
        /[\p{Cc}\p{Cf}\u2028\u2029]/gu,
        (one) => `\\u${one.codePointAt(0).toString(16).padStart(4, "0")}`,
      )
    : path;
const listed = (paths, most = 8) =>
  paths.slice(0, most).map(asLine).join(", ") + (paths.length > most ? ` and ${paths.length - most} more` : "");

// ---- what's in the file

// { report, wrong }: the report with its words cleaned, and what's wrong with it, in words its writer can act on.
export function reportIn(text) {
  if (text.length > TEXT_MOST) return { report: null, wrong: ["The report's file is too big"] };
  const wrong = [];
  let raw = null;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    return { report: null, wrong: [`It isn't JSON: ${error.message}`] };
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { report: null, wrong: ["It isn't an object"] };
  const says = (value, name, most, isNeeded = true) => {
    if (value === undefined || value === null || value === "") {
      if (isNeeded) wrong.push(`${name} is missing`);
      return "";
    }
    if (typeof value !== "string") {
      wrong.push(`${name} isn't text`);
      return "";
    }
    if (value.length > 4 * most) {
      wrong.push(`${name} is ${value.length} characters long, and at most ${most} fit`);
      return "";
    }
    const words = plain(value);
    if (isNeeded && !words) wrong.push(`${name} is missing`);
    if (words.length > most) wrong.push(`${name} is ${words.length} characters long, and at most ${most} fit`);
    return words;
  };
  const list = (value, name) => {
    if (value === undefined || value === null) return [];
    if (Array.isArray(value)) return value;
    wrong.push(`${name} isn't a list`);
    return [];
  };
  const level = (value, name) => {
    if (RISKS.includes(value)) return value;
    wrong.push(`${name} is one of ${RISKS.join(", ")}`);
    return "low";
  };
  let named = 0,
    folders = 0;
  const paths = (value, name) => {
    named += list(value, name).length;
    if (named > PATHS_MOST) return [];
    const all = list(value, name).filter((path) => typeof path === "string" && path && path.length <= PATH_MOST);
    if (!all.length || all.length < value.length) wrong.push(`${name} takes the paths of changed files`);
    folders += all.filter((path) => path.endsWith("/")).length;
    return all;
  };
  const steps = (value, name) => {
    const all = list(value, name).map((one, i) => says(one, `Step ${i + 1} of ${name}`, MOST.step));
    if (all.length < 2 || all.length > MOST.steps) wrong.push(`${name} takes 2 to ${MOST.steps} steps`);
    return all;
  };

  const pull = pullOf(typeof raw.pull === "string" ? raw.pull : "");
  if (!pull) wrong.push("pull isn't a pull request's address");
  for (const name of ["commit", "base"]) if (!SHA.test(raw[name])) wrong.push(`${name} isn't a whole commit id`);
  const parts = list(raw.parts, "parts").map((part, i) => ({
    title: says(part?.title, `Part ${i + 1}'s title`, MOST.title),
    says: says(part?.says, `Part ${i + 1}'s says`, MOST.says),
    risk: level(part?.risk, `Part ${i + 1}'s risk`),
    files: paths(part?.files, `Part ${i + 1}'s files`),
  }));
  if (!parts.length || parts.length > MOST.parts)
    wrong.push(`It takes 1 to ${MOST.parts} parts, and has ${parts.length}`);
  const report = {
    url: pull?.url ?? "",
    commit: raw.commit,
    base: raw.base,
    what: says(raw.what, "what", MOST.what),
    risk: {
      level: level(raw.risk?.level, "risk's level"),
      why: says(raw.risk?.why, "risk's why", MOST.why),
      guess: says(raw.risk?.guess, "risk's guess", MOST.guess, false), // What of it the code couldn't settle.
    },
    flow: raw.flow
      ? { before: steps(raw.flow.before, "flow's before"), after: steps(raw.flow.after, "flow's after") }
      : null,
    parts,
    left: list(raw.left, "left").map((one, i) => ({
      why: says(one?.why, `Why part ${i + 1} is left out`, MOST.left),
      files: paths(one?.files, `The files of left-out part ${i + 1}`),
    })),
  };
  if (named > PATHS_MOST) wrong.push(`It names more than ${PATHS_MOST} paths, so name whole folders`);
  if (folders > FOLDERS_MOST) wrong.push(`It names ${folders} folders, and at most ${FOLDERS_MOST} fit`);
  return { report, wrong };
}
export const isOf = (report, link) => Boolean(report?.url) && samePull(report.url) === samePull(link);

// ---- what git says

// Settings of yours that would count another way on another computer.
const PLAIN = ["--no-relative", "--no-ext-diff", "--no-textconv", "--no-color", "--diff-algorithm=histogram"];
const wordsOf = (said) => said.split("\0").slice(0, -1);
// The files that changed from `base` to `commit`, as path => { path, oldPath, status, add, del, sig }, where `sig` is the same for the same file on
// both ends. Null when git can't say, as with a commit that isn't here.
export async function changesIn(git, { base, commit }) {
  const ask = (...how) => git(["diff", "-M", ...PLAIN, ...how, "-z", base, commit]),
    [raw, counts] = await Promise.all([ask("--raw", "--no-abbrev"), ask("--numstat")]);
  if (raw.code !== 0 || counts.code !== 0) return null;
  const files = new Map(),
    words = wordsOf(raw.stdout);
  for (let i = 0; i < words.length;) {
    const sig = words[i++],
      status = sig.split(" ")[4]?.[0] ?? "M",
      oldPath = status === "R" || status === "C" ? words[i++] : null,
      path = words[i++];
    files.set(path, { path, oldPath, status, add: 0, del: 0, sig });
  }
  const sizes = wordsOf(counts.stdout);
  for (let i = 0; i < sizes.length;) {
    const [, add, del, name] = /^([^\t]*)\t([^\t]*)\t?([^]*)$/.exec(sizes[i++]) ?? []; // A name can have tabs too.
    if (!name) i++; // One that moved has its old name, then its new one, each by itself.
    const file = files.get(name || sizes[i++]);
    if (file) Object.assign(file, { add: Number(add) || 0, del: Number(del) || 0 }); // A picture has "-".
  }
  return files;
}
export const sumOf = (files) => ({
  add: files.reduce((sum, { add }) => sum + add, 0),
  del: files.reduce((sum, { del }) => sum + del, 0),
});

// The report with git's own files and counts in place of its paths, and what doesn't hold of it. Null is git's own failure.
export async function checked(git, report) {
  const isOn = await git(["merge-base", "--is-ancestor", report.base, report.commit]),
    files = isOn.code === 0 ? await changesIn(git, report) : null;
  if (!files) return null;
  const wrong = [],
    places = new Map(), // path => where it's named
    named = new Set([...report.parts, ...report.left].flatMap((one) => one.files));
  const filesOf = (paths, where) =>
    paths.flatMap((path) => {
      // A folder is all of it that isn't named by itself, so hundreds of made files take one line.
      const isFolder = path.endsWith("/"),
        its = isFolder
          ? [...files.keys()].filter((one) => one.startsWith(path) && !named.has(one) && !places.has(one))
          : [path];
      if (!its.length) wrong.push(`${where} has the folder ${asLine(path)}, where no changed file is left to take`);
      return its.flatMap((one) => {
        if (!files.has(one)) wrong.push(`${where} has ${asLine(one)}, which this pull request doesn't change`);
        else if (places.has(one)) wrong.push(`${asLine(one)} is in ${places.get(one)} and in ${where}`);
        else {
          places.set(one, where);
          return [files.get(one)];
        }
        return [];
      });
    });
  const sized = (one, where) => {
    const its = filesOf(one.files, where);
    return { ...one, files: its, ...sumOf(its) };
  };
  const parts = report.parts.map((part, i) => sized(part, `part ${i + 1}`)),
    left = report.left.map((one) => sized(one, `what's left out as "${one.why}"`)),
    nowhere = [...files.keys()].filter((path) => !places.has(path));
  if (nowhere.length) wrong.push(`It doesn't cover ${listed(nowhere)}`);
  return { report: { ...report, parts, left }, wrong };
}

// ---- what came after it

// What the pull request's last commit (`base` to `to`) means for a report on an earlier one: `commits` that came after it, or null where its own is no longer
// one of the pull request's, as after a rebase, the `parts` whose files aren't as they were, by place, whether files `left` out aren't either, and the
// files `fresh` to it. The commit can be the same and its base another, as when the one it was stacked on is merged. Null while it's up to
// date, and when git can't say.
export async function sinceReport(git, report, { base, to }) {
  if (report.commit === to && report.base === base) return null;
  const now = await changesIn(git, { base, commit: to });
  if (!now) return null;
  const isAfter = (await git(["merge-base", "--is-ancestor", report.commit, to])).code === 0,
    after = isAfter ? await git(["rev-list", "--count", `${report.commit}..${to}`, `^${base}`]) : null,
    named = new Set([...report.parts, ...report.left].flatMap(({ files }) => files.map(({ path }) => path)));
  // By what a file holds at the end, since a newer base alone changes nothing the pull request does.
  const held = (file) => {
    const [, mode, , id] = file?.sig.split(" ") ?? [];
    return `${mode} ${id}`;
  };
  const isOther = ({ files }) => files.some((file) => held(file) !== held(now.get(file.path)));
  const its = {
    commits: after?.code === 0 ? Number(after.stdout.trim()) || 0 : null,
    parts: report.parts.flatMap((part, i) => (isOther(part) ? [i] : [])),
    left: report.left.some(isOther),
    fresh: [...now.keys()].filter((path) => !named.has(path)),
  };
  return report.commit === to && !its.parts.length && !its.left && !its.fresh.length ? null : its;
}
