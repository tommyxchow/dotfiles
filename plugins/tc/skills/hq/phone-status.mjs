#!/usr/bin/env node
// For hq: a status that reads well on a phone, ready to paste into chat: what needs Tommy, each agent here and in the cloud on one short
// line, and what's next. No table, since those wrap there. It only reads.
//
//   phone-status.mjs
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { openQuestions } from "../../../../bin/activity.mjs";
import { listNow } from "../../../../bin/cloud-sessions.mjs";
import { clock, daysAgo, duration, DAYS } from "../../../../herdr-app/shared/format.js";
import { isTimed, scheduleIn, timeOf, waitSays } from "../../../../herdr-app/shared/schedule.js";
import { labelled } from "../../../../herdr-app/shared/steps.js";

const WIDE = 60, // About one line on a phone.
  LEAST = 18, // A goal cut shorter than this at a comma says too little.
  GOAL = 42, // What a goal always has, also where that makes its line longer.
  NAME = 24, // What a session he started himself has for its name, beside its folder.
  NEXT = 4,
  DAY = 24 * 60 * 60_000,
  DOING = { plan: "planning", build: "building", review: "in review", uat: "being tried", shipped: "shipping" };

// The start of `words` that fits, up to a comma or a colon where that says enough, and else with dots.
export function fit(words, room) {
  const text = words.replace(/\s+/g, " ").trim();
  if (text.length <= room) return text;
  const clause = text.slice(0, room + 1).replace(/[,:;(][^,:;(]*$/, "");
  if (clause.length >= LEAST && clause.length <= room) return clause.trim();
  return `${text
    .slice(0, room)
    .replace(/\s+\S*$/, "")
    .replace(/(?:\s+(?:a|an|the|and|or|of|in|on|to|for|with|your|its|at|over))+$/i, "")}…`;
}
// "- <what>: <how it stands>", of which the second part always stays whole.
const line = (what, how) => `- ${fit(what, Math.max(GOAL, WIDE - 4 - how.length))}${how && `: ${how}`}`;

// One he started himself. Only its name is ever cut, since two can have none and differ by their folder alone.
function lineOfHis({ who, place = "", says }) {
  const short = who.replace(/^"(.*)"/, (_, name) => `"${fit(name, NAME)}"`);
  return `- ${short}${place && ` ${place.replace(/^in .*\//, "in ")}`}: ${says}`;
}

// `edited` says its checkout has changes of its own, so it's past planning. start-worker.sh labels every one it starts as at Plan, so that
// alone says nothing.
export function doing({ status, step, edited }) {
  if (status === "blocked") return "waits on you";
  if (status === "error") return "stopped on an error";
  const now = labelled(step)?.now,
    at = now && now !== "plan" ? DOING[now] : edited ? DOING.build : "step not known";
  return status === "working" ? at : status ? "resting" : "starting";
}

const IN_CLOUD = { running: "at work", needs: "waits on you", idle: "done" };
// `own` are the sessions he started himself, as own-sessions.mjs look gives them.
export function told({ needs, agents, cloud, own, schedule, now, missing = [] }) {
  const isHis = ({ state }) => state === "needs" || state === "failed",
    stuck = agents.filter(({ status }) => status === "blocked"),
    waits = [
      ...needs.map((one) => `- ${fit(one, WIDE * 2)}`),
      ...stuck.map(({ goal }) => line(goal, "at a prompt on the computer")),
      ...own
        .filter(isHis)
        .map((one) => lineOfHis(one.state === "needs" ? { ...one, says: "at a prompt on the computer" } : one)),
      ...cloud
        .filter(({ state }) => state === "needs")
        .map(({ goal, url }) => `${line(goal, "asks you something")} ${url ?? ""}`.trim()),
    ],
    rank = ({ status }) => (status === "working" ? 0 : 1),
    here = agents
      .filter((one) => !stuck.includes(one))
      .toSorted((a, b) => rank(a) - rank(b) || a.began - b.began)
      .map((one) => line(one.goal, `${doing(one)}, ${duration(now - one.began)}`)),
    away = cloud
      .filter(({ state }) => state !== "needs")
      .map(({ goal, state, note, began }) =>
        line(goal, `cloud, ${DOING[note?.step] ?? IN_CLOUD[state] ?? "no word yet"}, ${duration(now - began)}`),
      );
  const { lines } = schedule,
    when = (at) => (daysAgo(at, now) === 0 ? clock(at) : `${DAYS[new Date(at).getDay()]} ${clock(at)}`),
    timed = lines
      .filter((one) => isTimed(one) && !one.own)
      .map((one) => ({ ...one, at: timeOf(one, now) }))
      .filter(({ at }) => at > now && at - now < DAY)
      .toSorted((a, b) => a.at - b.at)
      .map(({ says, at }) => line(says, when(at))),
    queued = ["today", "tonight"].flatMap((part) => lines.filter((one) => one.part === part && !one.started)),
    shown = queued.slice(0, NEXT).map((one) => {
      const wait = waitSays(one, lines);
      return line(one.says, wait ? wait[0].toLowerCase() + wait.slice(1) : one.part);
    }),
    more = queued.length - shown.length;
  const part = (title, rows) => (rows.length ? [`**${title}**`, ...rows, ""] : []);
  return [
    ...(waits.length ? part(`Needs you, ${waits.length}`, waits) : ["**Nothing needs you.**", ""]),
    ...part(`Agents, ${here.length + away.length}`, [...here, ...away]),
    ...part("Started by you", own.filter((one) => !isHis(one)).map(lineOfHis)),
    ...part("Next", [...shown, ...(more > 0 ? [`- and ${more} more`] : []), ...timed]),
    ...missing.map((what) => `I couldn't read ${what}, so that may be missing.`),
    `As of ${clock(now)}.`,
  ].join("\n");
}

const run = (program, args, { timeout = 6000, ...options } = {}) =>
  new Promise((resolve) =>
    execFile(
      program,
      args,
      { timeout, windowsHide: true, maxBuffer: 32 << 20, encoding: "utf8", ...options },
      (error, out) => resolve(error ? null : out),
    ),
  );
const json = async (...command) => {
  try {
    return JSON.parse(await run(...command));
  } catch {
    return null;
  }
};
const textOf = (file) => {
  try {
    return fs.readFileSync(file, "utf8");
  } catch {
    return "";
  }
};

// Without HQ's own address: hc takes a question from HQ about its worker as that news read, and then the wait never tells it.
const unasked = { env: { ...process.env, HC_TERMINAL_ID: undefined } };

async function agentsOf(terminals, me) {
  const mine = terminals.filter(
    (one) => one.parent === me && (one.state ?? "live") === "live" && /^(claude|opencode|codex)/.test(one.agent ?? ""),
  );
  return Promise.all(
    mine.map(async ({ address, name, status, cwd }) => {
      const git = (...args) => run("git", ["-C", cwd, ...args]),
        [its, edits, ahead] = await Promise.all([
          json("hc", ["get", address, "--json"], unasked),
          git("status", "--porcelain"),
          git("rev-list", "-n", "1", "origin/HEAD..HEAD"),
        ]);
      return {
        goal: its?.labels?.["tc.goal"] || name || address,
        step: its?.labels?.["tc.step"],
        began: its?.created_ms ?? Date.now(),
        edited: Boolean(edits?.trim() || ahead?.trim()),
        status,
      };
    }),
  );
}

async function main() {
  const home = process.env.HOME || os.homedir(),
    repo = fileURLToPath(new URL("../../../../", import.meta.url)),
    node = (file, ...args) => [process.execPath, [path.join(repo, file), ...args]];
  const [listed, cloud, own, asks] = await Promise.all([
    json("hc", ["ls", "--json"]).then(async (all) => all && agentsOf(all.terminals, process.env.HC_TERMINAL_ID)),
    listNow(home).catch(() => null),
    json(...node("plugins/tc/skills/hq/own-sessions.mjs", "look")),
    run(...node("bin/activity.mjs", "ask")),
  ]);
  let shared = null;
  try {
    shared = JSON.parse(
      textOf(path.join(process.env.HERDR_APP_HOME || path.join(home, ".config/herdr-app"), "shared.json")),
    );
  } catch {}
  const asked = openQuestions(shared, textOf(path.join(home, ".local/state/hq/board.md"))).filter(
      (one) => !one.live && !one.kept,
    ),
    wanted = (asks ?? "").split("\n").flatMap((row) => /^ *(\d+) +needs-you +(.+)$/.exec(row)?.slice(2) ?? []);
  console.log(
    told({
      needs: [...asked.map(({ id, title }) => `${id}. ${title}`), ...wanted.map((row) => row.split(" | ")[0])],
      agents: listed ?? [],
      cloud: (cloud?.sessions ?? []).map((one) => ({ ...one, goal: one.goal || one.title, began: one.started })),
      own: own ?? [],
      schedule: scheduleIn(textOf(path.join(home, ".local/state/hq/schedule.json"))) ?? { lines: [] },
      now: Date.now(),
      missing: [
        !listed && "the agents here",
        !cloud && "the cloud",
        own === null && "the sessions you started",
        asks === null && "your requests",
      ].filter(Boolean),
    }),
  );
  return 0;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url))
  process.exitCode = await main();
