// Prints which session made a commit and what it had been asked for, as JSON: { by, ask, doc, why }, or {} where nobody wrote that down.
// Files runs it as you press a line: `node who-asked.mjs <the commit> <when, in ms> <its title>`. It only reads.
//
// The activity log has each push with the commits in it and the session that made them (bin/activity.mjs, shared/activity.js). It's a few
// megabytes, which Herdr's own engine takes too long over, and Node a few milliseconds.
import { existsSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const DAY = 86_400_000,
  // A commit goes out the day it's made, or a while after. What was asked is in that day's file too, since each day starts with what's still open.
  BEFORE = 1,
  AFTER = 21;

const dayOf = (at) => {
  const d = new Date(at);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const read = (path) => {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return "";
  }
};
// The lines of a day's file that have `words` in them, since reading all of one takes ten times as long.
const linesWith = (text, words) => {
  const out = [];
  for (let at = text.indexOf(words); at >= 0; at = text.indexOf(words, at)) {
    const from = text.lastIndexOf("\n", at) + 1,
      to = text.indexOf("\n", at) < 0 ? text.length : text.indexOf("\n", at);
    try {
      out.push(JSON.parse(text.slice(from, to)));
    } catch {
      /* A line still being written. */
    }
    at = to;
  }
  return out;
};

export function whoAsked({ sha, at, title }, home = homedir()) {
  const dir = join(home, ".local/state/activity"),
    [from, until] = [dayOf(at - BEFORE * DAY), dayOf(at + AFTER * DAY)];
  let names = [];
  try {
    names = readdirSync(dir).filter((name) => /^\d{4}-\d\d-\d\d\.jsonl$/.test(name));
  } catch {
    return {};
  }
  const days = names
    .sort()
    .filter((name) => name.slice(0, 10) >= from && name.slice(0, 10) <= until)
    .map((name) => read(join(dir, name)));
  const by = days.map((text) => sessionOf(text, sha, title)).find(Boolean) ?? null;
  if (!by) return {};
  // Later lines about the same thing change only what they name.
  const asks = new Map(),
    links = [];
  for (const text of days)
    for (const line of linesWith(text, '"asked"')) asks.set(line.id, { ...asks.get(line.id), ...line });
  for (const text of days)
    for (const line of linesWith(text, '"ask-')) if (asks.has(line.id)) Object.assign(asks.get(line.id), line);
  const mine = [...asks.values()]
      .filter((ask) => ask.by === by && ask.title && ask.ask !== "dropped")
      .sort((a, b) => Date.parse(a.asked) - Date.parse(b.asked)),
    ask = mine.findLast((one) => Date.parse(one.asked) <= at) ?? null;
  links.push(...(ask?.links ?? []));
  const doc = [
    /^[\w.-]+$/.test(by) && join(home, "docs", by, "plan.md"),
    ...links.map((link) => link.replace(/(\.md)#.*$/i, "$1")),
  ]
    .filter((path) => path && /\.md$/i.test(path) && !/^https?:/i.test(path))
    .find((path) => existsSync(path));
  return {
    by,
    ask: ask?.title ?? null,
    doc: doc?.replaceAll("\\", "/") ?? null,
    why: (!ask && doc && /^\*\*why you have this:?\*\*:?\s+(\S.*)$/im.exec(read(doc))?.[1]) || null,
  };
}
// The one that pushed it, or that it was pushed for. A pull request is told by its title, since merging gives its commits another name.
function sessionOf(text, sha, title) {
  for (const line of linesWith(text, sha)) {
    const one = line.commits?.find((commit) => commit.sha === sha);
    if (one?.session && one.session !== line.session)
      return linesWith(text, one.session).find((other) => other.session === one.session && other.by)?.by ?? null;
    if ((one || line.sha === sha) && line.by) return line.by;
  }
  const pull = / \(#(\d+)\)$/.exec(title)?.[1];
  return (
    (pull &&
      linesWith(text, `/pull/${pull}"`).find(
        (line) => line.merged && line.title?.toLowerCase() === title.replace(/ \(#\d+\)$/, "").toLowerCase(),
      )?.by) ||
    null
  );
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const [sha, at, title = ""] = process.argv.slice(2);
  process.stdout.write(
    JSON.stringify(/^[0-9a-f]{40,64}$/.test(sha ?? "") ? whoAsked({ sha, at: Number(at), title }) : {}),
  );
}
