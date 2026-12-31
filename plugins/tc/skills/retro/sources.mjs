// Everything that ran on a day, one row per source, for day.mjs's digest. The retro covers all of it, so a source that can't be read says so
// instead of staying silent, and a new one is one entry in SOURCES: its name, where it's read, and `count`, which says what the day had in a
// few words. Counts that need a session's transcript come in as `data`, since day.mjs has just read those.
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { dayOf } from "../../../../herdr-app/shared/activity.js";
import { toolReports } from "../hq/tool-health.mjs";

const RUNS = 1000,
  LONG_STRETCH = 15 * 60_000; // A shorter one is mostly the user answering from their phone.

export function clock(ts) {
  const d = new Date(ts);
  return `${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, "0")}${d.getHours() < 12 ? "am" : "pm"}`;
}
export const spell = (ms) => {
  const min = Math.round(ms / 60_000);
  if (ms < 60_000) return `${Math.round(ms / 1000)}s`;
  return min < 60 ? `${min}m` : `${Math.floor(min / 60)}h ${min % 60}m`;
};
// The usual time to HQ's first words, from repliesOf's list, whose slowest come first.
export function usualReply(replies) {
  const answered = replies.filter(({ took }) => took !== null);
  return answered[Math.floor((answered.length - 1) / 2)]?.took;
}
export const longStretches = (stretches) => stretches.filter(({ from, to }) => to - from >= LONG_STRETCH);

const many = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`,
  few = (all, most = 5) =>
    `${all.slice(0, most).join(", ")}${all.length > most ? `, and ${all.length - most} more` : ""}`;
function jsonLines(file) {
  return fs
    .readFileSync(file, "utf8")
    .split("\n")
    .flatMap((line) => {
      try {
        return [JSON.parse(line)];
      } catch {
        return []; // Blank, or cut off as the computer stopped.
      }
    });
}
const askGitHub = async (repo, from, to) => {
  const args = ["run", "list", "-R", repo, "--created", `${from}..${to}`, "--limit", String(RUNS)];
  const { stdout } = await promisify(execFile)("gh", [...args, "--json", "conclusion,workflowName,createdAt"], {
    timeout: 30_000,
    maxBuffer: 1e8,
    windowsHide: true,
  });
  return JSON.parse(stdout);
};

// How many of a kind of error came that day, or null when Herdr didn't count by day yet. `from` is when it began to, on the day it did.
function shareOf({ first, last, count, counted, days }, day, window) {
  if (!counted) return { share: first >= window.since && last < window.until ? count : null };
  const from = Date.parse(counted);
  if (from >= window.until) return { share: null };
  return { share: days[day] ?? 0, from: from > Math.max(first, window.since) ? from : 0 };
}

export const SOURCES = [
  {
    name: "Tools that failed",
    where: "~/.local/state/hq/tool-health.json and closes",
    count({ home, window }) {
      // HQ replaces the last check. Closes still tell us about failures that cleared.
      const { checked, closes } = toolReports(path.join(home, ".local/state/hq"), window),
        tools = new Map(checked.map((name) => [name.toLowerCase(), { name, reports: ["HQ check"] }]));
      for (const { name, count } of closes) {
        const key = name.toLowerCase(),
          entry = tools.get(key) ?? { name, reports: [] };
        entry.reports.push(many(count, "close"));
        tools.set(key, entry);
      }
      return [...tools.values()].map(({ name, reports }) => `${name} (${reports.join(", ")})`).join(", ") || "none";
    },
  },
  {
    name: "GitHub runs",
    where: "gh run list",
    async count({ repos, gone = 0, window, gh = askGitHub }) {
      if (!repos.length) throw new Error("no GitHub repo in the day's folders");
      const iso = (ts) => new Date(ts).toISOString().replace(/\.\d+Z$/, "Z"),
        found = await Promise.all(repos.map((repo) => gh(repo, iso(window.since), iso(window.until)))),
        runs = found.flatMap((some, i) => some.map((run) => ({ ...run, repo: repos[i].split("/")[1] }))),
        bad = runs.filter(({ conclusion }) => ["failure", "timed_out", "startup_failure"].includes(conclusion)),
        by = new Map(),
        lacks = gone
          ? `; ${many(gone, "folder")} ${gone === 1 ? "is" : "are"} gone or ${gone === 1 ? "has" : "have"} no GitHub repo, so one may be missing`
          : "";
      if (!runs.length) return `none${lacks}`;
      for (const { repo, workflowName } of bad)
        by.set(`${repo} ${workflowName}`, (by.get(`${repo} ${workflowName}`) ?? 0) + 1);
      const first = Math.min(...bad.map(({ createdAt }) => Date.parse(createdAt))),
        kinds = [...by].sort((a, b) => b[1] - a[1]).map((one) => one.join(" "));
      return `${bad.length} of ${runs.length} failed${bad.length ? `, first ${clock(first)}: ${few(kinds)}` : ""}${found.some((some) => some.length >= RUNS) ? ", and there may be more" : ""}${lacks}`;
    },
  },
  {
    name: "Herdr's drawing errors",
    where: "~/.local/state/herdr-errors.jsonl",
    count({ window, home }) {
      const day = dayOf(window.since),
        date = (ts) => `${new Date(ts).getMonth() + 1}/${new Date(ts).getDate()}`,
        kinds = jsonLines(path.join(home, ".local/state/herdr-errors.jsonl"))
          .map((one) => ({ ...one, first: Date.parse(one.first), last: Date.parse(one.last) }))
          .filter(({ first, last }) => last >= window.since && first < window.until)
          .map((one) => ({ ...one, isNew: one.first >= window.since, ...shareOf(one, day, window) }))
          .filter(({ share }) => share !== 0)
          .sort((a, b) => (b.share ?? 0) - (a.share ?? 0) || b.count - a.count),
        fresh = kinds.filter(({ isNew }) => isNew);
      if (!kinds.length) return "none";
      return `${many(kinds.length, "kind")}, ${fresh.length ? `${fresh.length} new that day, first ${clock(Math.min(...fresh.map(({ first }) => first)))}` : "none new that day"}: ${few(
        kinds.map(
          ({ panel, says, count, first, share, from }) =>
            `${panel}, ${String(says).slice(0, 50)} (${share === null ? `${count} since ${date(first)}, this day's share unknown` : `${share}${from ? ` since ${clock(from)}` : ""}`})`,
        ),
        3,
      )}`;
    },
  },
  {
    name: "Window freezes",
    where: "~/.local/state/herdr-freezes.jsonl",
    count({ window, home }) {
      const days = jsonLines(path.join(home, ".local/state/herdr-freezes.jsonl")),
        one = days.find(({ day }) => day === dayOf(window.since));
      if (!one) {
        if (days.some(({ day }) => day < dayOf(window.since))) return "none";
        throw new Error("nothing was counted yet that day");
      }
      const [hour, most] = Object.entries(one.hours).sort((a, b) => b[1] - a[1])[0],
        at = (h) => `${h % 12 || 12}${h % 24 < 12 ? "am" : "pm"}`,
        began = Date.parse(one.since),
        // The first day ever counted may have begun long before that.
        late = days[0] === one && began > window.since + 3600_000 ? `; counted from ${clock(began)}` : "";
      return `${one.count} over 100ms, ${one.seconds} over a second, longest ${(one.longest / 1000).toFixed(1)}s, most of them ${at(+hour)} to ${at(+hour + 1)} (${most})${late}`;
    },
  },
  {
    name: "Programs left running",
    where: "~/.local/state/herdr-leftovers.jsonl",
    count({ window, home }) {
      const ended = jsonLines(path.join(home, ".local/state/herdr-leftovers.jsonl")).filter(
        ({ at }) => at >= window.since && at < window.until,
      );
      return ended.length ? `${ended.length} ended: ${few([...new Set(ended.map(({ what }) => what))], 3)}` : "none";
    },
  },
  {
    name: "Background jobs",
    where: "the notices in each session",
    count({ data: { jobs } }) {
      const of = (...kinds) => jobs.filter((one) => kinds.includes(one)).length;
      if (!jobs.length) return "none";
      return `${jobs.length} ended, ${of("failed")} failed, ${of("low memory")} stopped for low memory, ${of("killed", "stopped")} stopped otherwise`;
    },
  },
  {
    name: "Scheduled jobs",
    where: "each session's CronCreate",
    count: ({ data: { crons } }) =>
      crons.length
        ? `${crons.length} set, ${crons.filter(({ ran, due }) => due && !ran).length} never seen to run`
        : "none",
  },
  {
    name: "Cloud sessions",
    where: "HQ's start-cloud.sh",
    count: ({ data: { clouds } }) => (clouds ? `${clouds} started` : "none"),
  },
  {
    name: "This computer",
    where: "what was stopped or put off",
    count({ data: { jobs, refused } }) {
      const stopped = jobs.filter((one) => one === "low memory").length;
      return stopped || refused
        ? `${many(stopped, "job")} stopped for low memory, ${many(refused, "start")} put off as too busy`
        : "nothing stopped or put off";
    },
  },
  {
    name: "HQ's replies",
    where: "HQ's transcript",
    count({ data: { replies } }) {
      if (!replies.length) return "none";
      const usual = usualReply(replies),
        open = replies.filter(({ took }) => took === null).length;
      return `${many(replies.length, "message")}${open ? `, ${open} with no words back yet` : ""}${usual === undefined ? "" : `, usually ${spell(usual)}`}, ${replies.filter(({ took }) => took > 60_000).length} over a minute`;
    },
  },
  {
    name: "Autopilot",
    where: "HQ's transcript",
    count({ data: { stretches, openCode } }) {
      const long = longStretches(stretches),
        sum = (of) => long.reduce((all, one) => all + of(one), 0);
      if (!long.length) return "none";
      return `${long.length} ${long.length === 1 ? "stretch" : "stretches"} of 15 minutes or more, ${spell(sum(({ from, to }) => to - from))} in all, ${sum(({ started }) => started)} workers started${/couldn't/.test(openCode?.missed) ? ", OpenCode's not counted" : ""}`;
    },
  },
  {
    name: "Comments in Docs",
    where: "what Docs sent to sessions",
    count: ({ data: { comments } }) => (comments ? String(comments) : "none"),
  },
  {
    name: "Docs never opened",
    where: "~/.config/herdr-app/docs-read.json",
    count({ window, now = Date.now(), home }) {
      const read = JSON.parse(fs.readFileSync(path.join(home, ".config/herdr-app/docs-read.json"), "utf8")),
        docs = path.join(home, "docs"),
        all = fs.readdirSync(docs).map((name) => ({
          name,
          at: fs.statSync(path.join(docs, name, "plan.md"), { throwIfNoEntry: false })?.mtimeMs,
        })),
        written = all.filter(({ at }) => at >= window.since && at < window.until),
        unread = written.map(({ name }) => name).filter((name) => !read[`~/docs/${name}/plan.md`]),
        // Only a doc's last change is known.
        later = now >= window.until ? all.filter(({ at }) => at >= window.until).length : 0;
      return `${unread.length ? `${unread.length} of ${written.length} written: ${few(unread, 4)}` : "none"}${later ? `; ${later} changed since then and not counted` : ""}`;
    },
  },
];

export function sourceRows(asked) {
  return Promise.all(
    SOURCES.map(async ({ name, where, count }) => {
      try {
        return { name, where, says: await count(asked) };
      } catch (err) {
        const why = err.code === "ENOENT" ? "it isn't there" : String(err.message).split("\n")[0].slice(0, 80);
        return { name, where, says: `couldn't read: ${why}` };
      }
    }),
  );
}

// What the user had to point out, which is mostly asked as a question. It overcounts a little, since the retro reads the list.
const RAISED = [
  /\bhow come\b/i,
  /\bwhy (?:haven['’]?t|hasn['’]?t|isn['’]?t|aren['’]?t|didn['’]?t|don['’]?t|doesn['’]?t|do I keep|does it (?:still|keep)|did (?:you|it))\b/i,
  /\bwhy (?:is|are|was|were)\b[^.?!]*\b(?:not|still|even|so many|failing|broken|wrong)\b/i,
  /\b(?:did|have|had) (?:you|u|we) (?:just |even |not |also )?(?:forget|forgot|forgotten|miss|missed)\b/i,
  /\b(?:you|u) (?:never|haven['’]?t|didn['’]?t|forgot|missed)\b/i,
  /\bI thought (?:we|you|that|it)\b/i,
  /\bstill (?:see|seeing|take|takes|shows?|happen|happens|happening|broken|blank|wrong|not|doesn['’]?t|isn['’]?t)\b/i,
  /\bstill\b[^.?!]*\b(?:blank|broken|wrong|missing|slow)\b/i,
  /\b(?:don['’]?t|do not|doesn['’]?t|not sure) (?:really |quite )?(?:like how|look right|looks? good|work|how I feel)\b/i,
  /\b(?:looks?|feels?|is|are) (?:a bit |kind of |really |so |all |just )?(?:weird|off|wrong|misaligned|blank|broken|cut off|slow|laggy|inconsistent)\b/i,
  /\b(?:bugs? like|is not consistent|isn['’]?t consistent|keeps? (?:happening|getting)|no longer works?|stopped working|takes? too long)\b/i,
];
// The sentences of a message that say so, or "".
export const raisedIn = (text) =>
  text
    .split(/(?<=[.?!])\s+|\n+/)
    .filter((one) => RAISED.some((pattern) => pattern.test(one)))
    .join(" ")
    .trim();
