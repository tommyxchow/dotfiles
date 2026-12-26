// The walk through a pull request, as the file a session writes and Changes draws: what it changed, how risky that is, and its stops, each with
// a few plain sentences and the lines that matter. The tldr skill's `walk.mjs` checks one with this before it's kept, and Changes checks it again
// before it shows, so neither goes by what the session says of the change: which files changed, how much, and every line come from git.
//
// A stranger's code and description are behind all of its words, so they're only ever shown as plain text. Nothing here is of Herdr's, so Node
// tests it directly: `git` takes its arguments and gives { code, stdout, stderr }.

import { pullOf, samePull } from "./pull-address.js";

const SHA = /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/;
// At most: a stop's lines are what one draw has time for and what a reader has patience for.
export const MOST = { stops: 9, lines: 80, words: 4, steps: 5 };
const LONG = { title: 60, sentences: 340, what: 460, step: 34, word: 40, says: 240, left: 90, path: 1000 };
export const RISKS = ["low", "medium", "high"];
// What of a stop, and of the report, the writer may only have guessed.
const GUESSED = { stop: ["before", "now", "why", "check"], report: ["what", "risk"] };

// Where the one of a pull request is kept, beside the answers to what was asked about it. A walk that's made anew never touches those.
const folder = (home) => `${home.replace(/[\\/]+$/, "").replaceAll("\\", "/")}/.local/state/tldr/walks`;
const nameOf = ({ host, repo, number }) =>
  [...(host === "github.com" ? [] : [host]), ...repo.split("/"), number]
    .join("-")
    .replace(/[^\w.-]/g, "-")
    .toLowerCase();
export const walkPath = (pull, home) => `${folder(home)}/${nameOf(pull)}.json`;
export const draftPath = (pull, home) => `${folder(home)}/${nameOf(pull)}.draft.json`;
export const answersPath = (pull, home) => `${folder(home)}/${nameOf(pull)}.answers.json`;

// Control characters, zero-width ones and those that turn the reading direction round.
const UNSEEN = /[\p{Cc}\p{Cf}\p{Co}\p{Cs}\u034f\u115f\u1160\u3164\uffa0]/gu;
const plain = (words) => words.replace(/\s+/g, " ").replace(UNSEEN, "").trim();
const listed = (paths, most = 8) =>
  paths.slice(0, most).join(", ") + (paths.length > most ? ` and ${paths.length - most} more` : "");

// ---- what's in the file

const RANGE = /^(\d{1,7})(?:-(\d{1,7}))?$/;
// { walk, wrong }: the walk with its words cleaned, and what's wrong with it, in words its writer can act on.
export function walkIn(text) {
  const wrong = [];
  let raw = null;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    return { walk: null, wrong: [`It isn't JSON: ${error.message}`] };
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { walk: null, wrong: ["It isn't an object"] };
  const says = (value, name, most, isNeeded = true) => {
    if (value === undefined || value === null || value === "") {
      if (isNeeded) wrong.push(`${name} is missing`);
      return "";
    }
    if (typeof value !== "string") {
      wrong.push(`${name} isn't text`);
      return "";
    }
    const words = plain(value);
    if (words.length > most) wrong.push(`${name} is ${words.length} characters long, and at most ${most} fit`);
    return words;
  };
  const list = (value, name) => {
    if (value === undefined || value === null) return [];
    if (Array.isArray(value)) return value;
    wrong.push(`${name} isn't a list`);
    return [];
  };
  const guesses = (value, name, known) =>
    list(value, name).filter((one) => {
      if (known.includes(one)) return true;
      wrong.push(`${name} can name ${known.join(", ")}`);
      return false;
    });
  const level = (value, name) => {
    if (RISKS.includes(value)) return value;
    wrong.push(`${name} is ${RISKS.join(", ")}`);
    return RISKS[0];
  };
  const ranges = (value, name) =>
    list(value, name).flatMap((one) => {
      const [, from, to = from] = RANGE.exec(String(one)) ?? [];
      if (from && Number(from) > 0 && Number(from) <= Number(to)) return [[Number(from), Number(to)]];
      wrong.push(`${name} has "${plain(String(one)).slice(0, 20)}", which isn't a range like "12-30"`);
      return [];
    });
  const path = (value, name) =>
    typeof value === "string" && value && value.length <= LONG.path ? value : (wrong.push(`${name} has no path`), "");

  const pull = pullOf(typeof raw.pull === "string" ? raw.pull : "");
  if (!pull) wrong.push("pull isn't a pull request's address");
  for (const name of ["commit", "base"]) if (!SHA.test(raw[name])) wrong.push(`${name} isn't a whole commit id`);

  const stops = list(raw.stops, "stops").map((stop, i) => {
    const at = `Stop ${i + 1}`,
      its = stop && typeof stop === "object" ? stop : {},
      title = says(its.title, `${at}'s title`, LONG.title);
    return {
      id:
        typeof its.id === "string" && /^[a-z0-9-]{1,40}$/.test(its.id)
          ? its.id
          : (wrong.push(`${at}'s id isn't a short name like "merge-chats"`), `stop-${i + 1}`),
      title,
      risk: level(its.risk, `${at}'s risk`),
      before: says(its.before, `${at}'s before`, LONG.sentences, false),
      now: says(its.now, `${at}'s now`, LONG.sentences),
      why: says(its.why, `${at}'s why`, LONG.sentences),
      check: says(its.check, `${at}'s check`, LONG.sentences, false),
      guesses: guesses(its.guesses, `${at}'s guesses`, GUESSED.stop),
      words: list(its.words, `${at}'s words`).map((one) => ({
        word: says(one?.word, `A word of stop ${i + 1}`, LONG.word),
        says: says(one?.says, `What a word of stop ${i + 1} means`, LONG.says),
      })),
      files: list(its.files, `${at}'s files`).map((one) => {
        const its = path(one?.path, `A file of stop ${i + 1}`);
        return {
          path: its,
          lines: ranges(one?.lines, `${its || at}'s lines`),
          old: ranges(one?.old, `${its || at}'s old`),
        };
      }),
    };
  });
  if (!stops.length) wrong.push("It has no stops");
  if (stops.length > MOST.stops) wrong.push(`It has ${stops.length} stops, and at most ${MOST.stops} fit`);
  const ids = stops.map(({ id }) => id);
  for (const id of new Set(ids.filter((id, i) => ids.indexOf(id) !== i))) wrong.push(`Two stops have the id "${id}"`);
  for (const [i, { words, before, now, why, check }] of stops.entries()) {
    if (words.length > MOST.words)
      wrong.push(`Stop ${i + 1} explains ${words.length} words, and at most ${MOST.words} fit`);
    const text = [before, now, why, check].join(" ").toLowerCase();
    for (const { word } of words)
      if (word && !text.includes(word.toLowerCase()))
        wrong.push(`Stop ${i + 1} explains "${word}", which none of its sentences says`);
  }
  const steps = (value, name) => {
    const all = list(value, name).map((one) => says(one, `A step of ${name}`, LONG.step));
    if (all.length < 2 || all.length > MOST.steps) wrong.push(`${name} takes 2 to ${MOST.steps} steps`);
    return all;
  };
  const walk = {
    pull,
    url: pull?.url ?? "",
    commit: raw.commit,
    base: raw.base,
    // Who wrote it, for what's asked about it: a terminal, and the chat that was in it then.
    by:
      typeof raw.by?.address === "string"
        ? { address: raw.by.address, chat: typeof raw.by.chat === "string" ? raw.by.chat : null }
        : null,
    at: Number.isFinite(raw.at) ? raw.at : 0,
    what: says(raw.what, "what", LONG.what),
    risk: { level: level(raw.risk?.level, "risk's level"), why: says(raw.risk?.why, "risk's why", LONG.sentences) },
    guesses: guesses(raw.guesses, "guesses", GUESSED.report),
    flow: raw.flow
      ? { before: steps(raw.flow.before, "flow's before"), after: steps(raw.flow.after, "flow's after") }
      : null,
    stops,
    left: list(raw.left, "left").map((one, i) => ({
      why: says(one?.why, `Why part ${i + 1} is left out`, LONG.left),
      files: list(one?.files, `The files of left-out part ${i + 1}`).map((file) =>
        path(file, `Left-out part ${i + 1}`),
      ),
    })),
  };
  return { walk, wrong };
}
export const isOf = (walk, link) => Boolean(walk?.url) && samePull(walk.url) === samePull(link);

// ---- what git says

// Settings of yours that would give other lines on another computer.
const PLAIN = ["--no-ext-diff", "--no-textconv", "--no-color", "--diff-algorithm=histogram", "--indent-heuristic"],
  AROUND = ["-U3", "--inter-hunk-context=0"];
const split = (said) => said.split("\0").filter((word, i, all) => word || i < all.length - 1);
// The rows of one file's changes as git prints them: { kind, number, old, text }, where the number of one taken out is its old one.
export function rowsIn(lines) {
  let old = 0,
    next = 0;
  return lines.map((line) => {
    const [, from, to] = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(line) ?? [];
    if (from) {
      old = Number(from);
      next = Number(to);
      return { kind: "@", text: line };
    }
    const kind = line === "" ? " " : line[0], // An empty line with diff.suppressBlankEmpty.
      text = line.slice(1);
    if (kind === "-") return { kind, number: old++, text };
    if (kind === "+") return { kind, number: next++, text };
    if (kind === " ") return { kind, number: next++, old: old++, text };
    return { kind: "", text: line };
  });
}
// The files that changed between two commits, as path => { path, oldPath, status, add, del, sig }, and with `lines` the ones git prints for those in
// `wanted`. Null when git can't say, as with a commit that isn't here.
export async function changesIn(git, { base, commit }, wanted = []) {
  const ask = (...args) => git(["--literal-pathspecs", "diff", "-M", ...PLAIN, ...args]),
    [raw, counts] = await Promise.all([
      ask("--raw", "-z", "--no-abbrev", base, commit),
      ask("--numstat", "-z", base, commit),
    ]);
  if (raw.code !== 0 || counts.code !== 0) return null;
  const files = new Map(),
    words = split(raw.stdout);
  for (let i = 0; i < words.length;) {
    const [modeWas = "", mode = "", was = "", now = "", kind = ""] = words[i++].replace(/^:/, "").split(" "),
      status = kind[0],
      oldPath = status === "R" || status === "C" ? words[i++] : null,
      path = words[i++];
    files.set(path, { path, oldPath, status, add: 0, del: 0, sig: [modeWas, mode, was, now].join(" ") });
  }
  const sizes = split(counts.stdout);
  for (let i = 0; i < sizes.length;) {
    const [add, del, name] = sizes[i++].split("\t"),
      path = name || sizes[++i - 0] || "";
    if (!name) i++;
    const file = files.get(path);
    if (file) Object.assign(file, { add: Number(add) || 0, del: Number(del) || 0, isBinary: add === "-" });
  }
  const asked = [...new Set(wanted)].map((path) => files.get(path)).filter(Boolean);
  if (!asked.length) return files;
  const said = await ask(
    ...AROUND,
    base,
    commit,
    "--",
    ...asked.flatMap(({ oldPath, path }) => (oldPath ? [oldPath, path] : [path])),
  );
  if (said.code !== 0) return null;
  // Git prints them in the order it lists them, and no line of a file starts with this, since each has a mark of its own in front.
  const parts = said.stdout.split(/^diff --git /m).slice(1),
    order = [...files.values()].filter((file) => asked.includes(file));
  if (parts.length !== order.length) return null;
  parts.forEach((part, i) => {
    const lines = part.split("\n"),
      from = lines.findIndex((line) => line.startsWith("@@ "));
    if (lines.at(-1) === "") lines.pop();
    order[i].lines = from < 0 ? [] : lines.slice(from);
  });
  return files;
}

// ---- the lines a stop shows

const holds = (ranges, n) => ranges.some(([from, to]) => from <= n && n <= to);
// Runs of a file's rows that these ranges name, each run without a gap. What was taken out right over or between lines that show, shows too, or a
// changed line would read as a new one.
export function runsOf(rows, { lines, old }) {
  const isIn = rows.map(({ kind, number }) =>
    kind === "-" ? holds(old, number) : (kind === "+" || kind === " ") && holds(lines, number),
  );
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].kind !== "-" || rows[i - 1]?.kind === "-") continue;
    let end = i;
    while (rows[end]?.kind === "-") end++;
    if (isIn[end] && (rows[end].kind === "+" || isIn[i - 1])) isIn.fill(true, i, end);
  }
  const runs = [];
  rows.forEach((row, i) => {
    if (!isIn[i]) return;
    if (isIn[i - 1]) runs.at(-1).push(row);
    else runs.push([row]);
  });
  return runs;
}
const isChanged = ({ kind }) => kind === "+" || kind === "-";
// "3-9, 20-31": the lines git prints of a file, to pick from.
const printed = (rows, isOld) => {
  const out = [];
  for (const { kind, number } of rows) {
    if (isOld ? kind !== "-" : kind !== "+" && kind !== " ") continue;
    if (out.at(-1)?.[1] === number - 1) out.at(-1)[1] = number;
    else out.push([number, number]);
  }
  return listed(
    out.map(([from, to]) => (from === to ? `${from}` : `${from}-${to}`)),
    12,
  );
};

// The walk with what git says of it: each stop's and the left-out parts' files with their counts, and `rows` for the ones that show lines. `wrong` is what
// doesn't hold, and null is git's own failure.
export async function checked(git, walk) {
  const showing = walk.stops.flatMap(({ files }) => files.filter(({ lines, old }) => lines.length || old.length)),
    known = await git(["merge-base", "--is-ancestor", walk.base, walk.commit]),
    files =
      known.code === 0
        ? await changesIn(
            git,
            walk,
            showing.map(({ path }) => path),
          )
        : null;
  if (!files) return null;
  const wrong = [],
    places = new Map(), // path => where it's named
    place = (path, where) => {
      if (!files.has(path)) wrong.push(`${where} has ${path}, which this pull request doesn't change`);
      else if (places.has(path)) wrong.push(`${path} is in ${places.get(path)} and in ${where}`);
      else places.set(path, where);
    };
  walk.stops.forEach((stop, i) => stop.files.forEach(({ path }) => place(path, `stop ${i + 1}`)));
  const named = new Set(walk.left.flatMap(({ files }) => files.filter((path) => !path.endsWith("/"))));
  const left = walk.left.map(({ why, files: paths }) => {
    const its = paths.flatMap((path) => {
      if (!path.endsWith("/")) return [path];
      // A folder is all of it that has no other place.
      const under = [...files.keys()].filter((one) => one.startsWith(path) && !places.has(one) && !named.has(one));
      if (!under.length) wrong.push(`The left-out folder ${path} has no changed file that isn't somewhere else`);
      return under;
    });
    for (const path of its) place(path, `what's left out (${why})`);
    return { why, files: its.flatMap((path) => files.get(path) ?? []) };
  });
  const nowhere = [...files.keys()].filter((path) => !places.has(path));
  if (nowhere.length) wrong.push(`These changed files are in no stop and not left out: ${listed(nowhere)}`);

  const stops = walk.stops.map((stop, i) => {
    let count = 0,
      canShow = false;
    const its = stop.files.flatMap(({ path, lines, old }) => {
      const file = files.get(path);
      if (!file) return [];
      canShow ||= !file.isBinary && file.add + file.del > 0;
      if (!lines.length && !old.length) return [{ ...file, runs: [] }];
      const rows = rowsIn(file.lines ?? []);
      for (const [name, ranges, isOld] of /** @type {const} */ ([
        ["lines", lines, false],
        ["old", old, true],
      ]))
        for (const [from, to] of ranges) {
          const run = runsOf(rows, isOld ? { lines: [], old: [[from, to]] } : { lines: [[from, to]], old: [] }).flat(),
            hit = run.filter(({ kind }) => (kind === "-") === isOld).length,
            said = from === to ? `${from}` : `${from}-${to}`;
          if (hit !== to - from + 1)
            wrong.push(
              `Stop ${i + 1} shows ${name} ${said} of ${path}, and git's diff has only ${printed(rows, isOld) || "none"}`,
            );
          else if (!run.some(isChanged))
            wrong.push(`Stop ${i + 1} shows ${name} ${said} of ${path}, where nothing changed`);
        }
      const runs = runsOf(rows, { lines, old });
      count += runs.flat().length;
      return [{ ...file, runs }];
    });
    if (count > MOST.lines) wrong.push(`Stop ${i + 1} shows ${count} lines, and at most ${MOST.lines} fit`);
    if (!count && canShow) wrong.push(`Stop ${i + 1} shows no lines`);
    return { ...stop, files: its, ...sumOf(its), shows: count };
  });
  return { walk: { ...walk, stops, left, files }, wrong };
}
export const sumOf = (files) => ({
  add: files.reduce((sum, { add }) => sum + add, 0),
  del: files.reduce((sum, { del }) => sum + del, 0),
});

// ---- what came after it

const changeOf = (lines) => rowsIn(lines ?? []).filter(isChanged);
const sameChange = (was, now) =>
  was.length === now.length && was.every(({ kind, text }, i) => kind === now[i].kind && text === now[i].text);
// What a later state of the pull request (`base` to `to`) means for a walk: how many commits came after its own, which stops' files changed in
// another way now, and the files no part of it names. `commits` is null where its commit is no longer one of the pull request's, as after a rebase.
// Null while it's up to date, and when git can't say.
export async function sinceWalk(git, walk, { base, to }) {
  if (walk.commit === to) return null;
  const paths = walk.stops.flatMap(({ files }) => files.map(({ path }) => path)),
    now = await changesIn(git, { base, commit: to }),
    was = now && (await changesIn(git, walk));
  if (!was) return null;
  // Only those whose words aren't the same on both ends are read.
  const unsure = paths.filter((path) => was.get(path)?.sig !== now.get(path)?.sig && was.has(path) && now.has(path)),
    [then, later] = await Promise.all([changesIn(git, walk, unsure), changesIn(git, { base, commit: to }, unsure)]);
  if (!then || !later) return null;
  const changed = new Set(
    paths.filter(
      (path) =>
        !now.has(path) ||
        !was.has(path) ||
        (unsure.includes(path) &&
          (was.get(path).isBinary || !sameChange(changeOf(then.get(path).lines), changeOf(later.get(path).lines)))),
    ),
  );
  const named = new Set([...paths, ...walk.left.flatMap(({ files }) => files.map((file) => file.path ?? file))]),
    folders = [...named].filter((path) => path.endsWith("/")),
    isAfter = (await git(["merge-base", "--is-ancestor", walk.commit, to])).code === 0,
    after = isAfter ? await git(["rev-list", "--count", `${walk.commit}..${to}`, `^${base}`]) : null;
  return {
    commits: after?.code === 0 ? Number(after.stdout.trim()) || 0 : null,
    stops: walk.stops.flatMap(({ files }, i) => (files.some(({ path }) => changed.has(path)) ? [i] : [])),
    fresh: [...now.keys()].filter((path) => !named.has(path) && !folders.some((folder) => path.startsWith(folder))),
    gone: [...named].filter((path) => !path.endsWith("/") && !now.has(path)),
  };
}

// The ranges of a file whose change stayed the same, by the numbers its lines have now.
export function carried({ lines, old }, was, now) {
  const before = rowsIn(was),
    here = changeOf(now),
    nth = new Map(before.filter(isChanged).map((row, i) => [row, i]));
  const out = { lines: [], old: [] };
  const span = (rows, into) => {
    const numbers = rows.map((row) => here[nth.get(row)]?.number).filter(Boolean);
    if (numbers.length) into.push(`${Math.min(...numbers)}-${Math.max(...numbers)}`);
  };
  for (const range of lines) {
    const rows = runsOf(before, { lines: [range], old: [] }).flat(),
      added = rows.filter(({ kind }) => kind === "+");
    if (added.length) span(added, out.lines);
    else span(rows.filter(isChanged), out.old);
  }
  for (const range of old) span(runsOf(before, { lines: [], old: [range] }).flat(), out.old);
  return out;
}
