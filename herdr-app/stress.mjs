// Times our Herdr panels on made-up data at my real size and at several times that, in a private window (try.sh).
//
//   node herdr-app/stress.mjs                                times what this branch's changes draw, and nothing else
//   node herdr-app/stress.mjs --only "<screen or panel>, ..."  of those, only these, like "typing in the list" or tc-changes
//   node herdr-app/stress.mjs --pointer [--code <herdr-app folder>]
//   node herdr-app/stress.mjs --installs [--code <herdr-app folder>]
//   node herdr-app/stress.mjs --starts
//   node herdr-app/stress.mjs --talk [--code <herdr-app folder>]
//   node herdr-app/stress.mjs --again [--code <herdr-app folder>]
//   node herdr-app/stress.mjs <size...> [--code <herdr-app folder>] [--keep] [--json <file>]
//
// With nothing asked for it's for the end of a change to a panel, once. It works out from the changed files which screens they draw, says
// so when there's none, and sweeps the pointer over those, scrolls, and types: Home, Agents, the list of docs, a page of links, a heavy
// doc, a picture with the marker down, the Inbox with confetti lying there, the agents, the tabs, Changes, Files and the search. It
// fails (exit 1) when most draws take over 16ms, which is a frame, or a single one over 50. Not on a Mac, which asks the person
// before a program may move the pointer. A screen over a limit is done again right away with the code the change started from in the
// same window, so both have the same busy computer, and only what's worse than that fails. When nothing is over, there's no need for
// main's times or a quieter moment: a busy computer only makes a draw longer. A change to what a panel reads of the sessions has `--talk`
// done too. `--pointer` does the same for every screen, whatever changed. `--only` is for a second run after a fix, and names what it left out.
//
// A step that gets no answer stops the run: it says which one, prints what was timed before it, closes the window for the next in line, and
// fails (exit 1). On 2026-12-24 each of them waited out its 30 seconds instead, dozens in a row, and nobody else could time anything.
//
// `--installs` takes about a minute: it saves a shared file twice, as installs do, and fails when that leaves too much in the
// memory all panels share, or too many things our panels still wait for. It's for a change to what a panel keeps at the top of a file, or
// to what it asks for as it starts.
// `--starts` opens ten fresh private windows, one at a time. Each panel has about 500 ms to run as it loads.
//
// `--talk` takes about a minute: twelve sessions at work say how full they are and what they do, as real ones do all day, and it fails when one
// such change, a step of a selection in a terminal, or a note one panel writes for others, has our panels draw for too long. It's for a change to what a panel reads of the sessions, or to how it's told of them.
//
// `--again` takes about ten minutes: it does the same round of usual work over and over, every page, docs, Changes, Files, the search and a
// terminal opened and closed, and fails when what's held after each goes on growing: the panels' own memory, what they wait for, and the
// memory, handles and number of programs of the window with its Herdr. It's for a change to what's kept, started, listened to or watched.
//
// A size is how many times my real one: 1 is 3 spaces, 12 agents in two projects, 300 docs, 560 asks and 18 questions (December 2026).
// `--keep` leaves the window open, for eight hours at most, and prints how to close it.
// `--code` times another checkout's panels, like main's in ~/Developer/dotfiles/herdr-app. How busy the computer is changes every
// number here by up to twice, so a before and after are two runs one right after the other, and best two of each.
//
// Each step is done and timed by a probe inside the window, so what it takes to start a command isn't in the numbers.
//   shown   from the press until the page has drawn it and the window has moved on
//   still   until the page has nothing more to draw
//   freeze  the longest the window stood still meanwhile. Over about 50ms is felt, and a frame at 60Hz is 17ms.
//   drawing what all our panels' own code took
//   longest the longest single draw of the page. Herdr cuts one off at about 50ms, and shows an error in the page's place.
//   cut     how many draws were cut off or threw
// Under the table is any step that never showed what it was for, any panel that had a draw cut off at any step, since "This view could
// not be re-rendered" is what that shows, and how busy the processor was. Either of the first two fails it (exit 1). A computer with nothing else to do proves little about one that has ten sessions at work.
// Keys to a terminal are Herdr's own and aren't timed: what a key waits for at worst is the freeze of `At rest`.

import { execFile, execFileSync, spawn } from "node:child_process";
import {
  appendFileSync,
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { cpus, homedir, tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";
import { ACTIVITY_DIR, dayFile, dayOf } from "./shared/activity.js";
import { changedFiles, changedPages, changedPanels } from "./changed-panels.mjs";
import { programsNow } from "./mods/tc-side/leftovers.mjs";
import { pointerFor } from "./pointer.mjs";
import { DEFAULT_SIDEBAR_WIDTH } from "./shared/folded.js";
import { KINDS, coreOf, start, written } from "./stand-ins.mjs";
import { addStatements } from "./photos-day.mjs";
import { gone } from "./test/temp-folder.mjs";
import { lending, take, tellCrash } from "./windows.mjs";

const here = dirname(fileURLToPath(import.meta.url));
// `agents` is for each space, `questions` are HQ's, `changed` how many files a session has, `answered` in how many docs you picked something, and `sessions` how
// many of them end for each ask, which comes to 290 a day: 12/24 had 254, and with 36 here nobody saw Activity's week being cut off.
// Counted on 2026-12-25, when the log had 2.6 MB in 8,300 lines, up to 1 MB of it a day. Only its size is real: every word in here is made up.
export const REAL = {
  spaces: 3,
  agents: 4,
  docs: 350,
  asks: 560,
  questions: 18,
  changed: 34,
  answered: 100,
  sessions: 2,
};
// Without Herdr's typings: no window reads them, and there's most of a megabyte of them for each panel.
export const filter = (from) => !/\.(?:test\.mjs|d\.ts)$/.test(from);
const slash = (path) => path.replaceAll("\\", "/");
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

// ---- the made-up data

const WORDS =
  "the order keeps its first date and a new invoice says so in one line above the total because people compare both before they pay".split(
    " ",
  );
export const said = (n, at = 0) =>
  Array.from({ length: n }, (_, i) => WORDS[(i * 7 + at * 3) % WORDS.length]).join(" ");
const code = (lines, at) =>
  Array.from(
    { length: lines },
    (_, i) =>
      [
        `export function total${at}_${i}(rows, { tax = 0.${i % 9}5, currency = "EUR" } = {}) {`,
        `  // ${said(8, i)}`,
        `  const sum = rows.reduce((all, row) => all + row.price * row.count, ${i});`,
        `  return new Money(sum * (1 + tax), currency);`,
        "}",
      ][i % 5],
  ).join("\n");
const table = (rows, at) =>
  [
    "| Customer | What changed | Days | Total |",
    "|---|---|---|---|",
    ...Array.from({ length: rows }, (_, i) => `| ${said(2, at + i)} | ${said(9, i)} | ${i} | ${i * 12}.50 |`),
  ].join("\n");
// `parts` sections, each with words, a list, code, a table and every other one a picture.
export function doc(title, parts, { asks = false, lines = 24 } = {}) {
  const section = (i) =>
    [
      `## ${title}, part ${i + 1}`,
      said(60, i),
      Array.from({ length: 5 }, (_, k) => `- **${said(3, k)}.** ${said(18, i + k)}`).join("\n"),
      `\`\`\`js\n${code(lines, i)}\n\`\`\``,
      table(8, i),
      ...(i % 2 ? [] : [`![A picture of part ${i + 1}](shot-${i % 6}.png)`]),
      said(45, i + 5),
    ].join("\n\n");
  return (
    [
      `# ${title}`,
      `Verdict: ${asks ? "needs you: pick a date" : "good, nothing for you"}`,
      `**TL;DR**\n\n- **${said(4)}.** ${said(14)}\n- **${said(3, 2)}.** ${said(12, 3)}`,
      ...(asks
        ? [
            `## 1. ${title}, which date?\n\n- **a. The first.** Recommended: ${said(9)}.\n- **b. The last.** ${said(9, 4)}.`,
          ]
        : []),
      ...Array.from({ length: parts }, (_, i) => section(i)),
    ].join("\n\n") + "\n"
  );
}

// Rooms of a house, two pictures side by side in each, as my longest docs of pictures have them.
const rooms = (many) =>
  `# A house\n\n${Array.from(
    { length: many },
    (_, i) =>
      `## Room ${i + 1}\n\n${said(30, i)}\n\n![A ${said(3, i)}](shot-${i % 6}.png) ![B ${said(3, i + 1)}](shot-${(i + 1) % 6}.png)`,
  ).join("\n\n")}\n`;

// A page of links, three to a paragraph: to a doc, to a commit and to a page nothing is known of. Every fourth is a list with one in it.
const links = (parts) =>
  `# A page of links\n\n${Array.from(
    { length: parts },
    (_, i) =>
      `${i % 4 === 3 ? `- ${said(8, i)}\n  - ` : ""}${said(14, i)} [${said(3, i)}](../work-${i}/plan.md) ${said(12, i + 2)} [${said(2, i)}](https://github.com/me/shop/commit/${String(i).padStart(7, "a")}) ${said(9, i)} [${said(4, i)}](https://example.com/${i}).`,
  ).join("\n\n")}\n`;

// A plain PNG with a few blocks of color, so a big one is quick to make.
export function picture(width, height, at) {
  const table = Array.from({ length: 256 }, (_, n) => {
    for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
    return n >>> 0;
  });
  const crc = (data) => {
    let c = 0xffffffff;
    for (const byte of data) c = table[(c ^ byte) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, body) => {
    const data = Buffer.concat([Buffer.from(type), body]),
      out = Buffer.alloc(8 + data.length);
    out.writeUInt32BE(body.length);
    data.copy(out, 4);
    out.writeUInt32BE(crc(data), 4 + data.length);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width);
  head.writeUInt32BE(height, 4);
  head[8] = 8;
  head[9] = 2;
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      raw.fill(
        (40 + at * 30 + (Math.floor(x / 160) + Math.floor(y / 120)) * 23) % 256,
        y * (width * 3 + 1) + 1 + x * 3,
        y * (width * 3 + 1) + 4 + x * 3,
      );
  return Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"),
    chunk("IHDR", head),
    chunk("IDAT", deflateSync(raw, { level: 1 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// The docs named here are the ones the steps open. Real docs are about 5 KB in the middle, 20 at the ninetieth percent, and 250 at most.
const HEAVY = { "heavy-a": 24, "heavy-b": 24, "huge-a": 90 };
export function build(home, times, { asks: some = true, heavy = false } = {}) {
  const pictures = Array.from({ length: 6 }, (_, i) => picture(1600, 900, i)),
    now = Date.now();
  const put = (name, text, at) => {
    const dir = join(home, "docs", name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "plan.md"), text);
    utimesSync(join(dir, "plan.md"), new Date(now - at), new Date(now - at));
  };
  Object.entries(HEAVY).forEach(([name, parts], i) => {
    put(name, doc(`A ${name.replace("-", " doc ")}`, parts), 60_000 * (i + 10));
    pictures.forEach((png, k) => writeFileSync(join(home, "docs", name, `shot-${k}.png`), png));
  });
  for (let i = 0; i < 4; i++)
    put(`small-${i}`, doc(`A small doc ${i}`, 1, { lines: 8, asks: some && i === 1 }), 60_000 * (i + 20));
  put("links", links(40), 60_000 * 30);
  put("rooms", rooms(24), 60_000 * 32);
  pictures.forEach((png, k) => writeFileSync(join(home, "docs/rooms", `shot-${k}.png`), png));
  // A before and an after as large as my screen, over a long doc.
  put(
    "pair",
    doc("A pair", 24)
      .replace(/!\[[^\n]*\n/g, "")
      .replace("\n## ", "\n![Before: the old one](old.png) ![After: the new one](new.png)\n\n## "),
    60_000 * 31,
  );
  ["old", "new"].forEach((name, i) => writeFileSync(join(home, "docs/pair", `${name}.png`), picture(3840, 2160, i)));
  const rest = REAL.docs * times - Object.keys(HEAVY).length - 7;
  for (let i = 0; i < rest; i++)
    put(
      `work-${i}`,
      doc(`Work ${i}: ${said(5, i)}`, i % 10 ? 2 : 6, { asks: some && i % 40 === 0 }).replace(/!\[[^\n]*\n/g, ""),
      3_600_000 * (2 + i * 2),
    );
  // Two projects, since with one on the go the pages never ask which one a doc is from.
  for (const project of PROJECTS) {
    const at = join(home, "Developer", project);
    repo(at);
    for (let i = 0; i < REAL.changed * times; i++) writeFileSync(join(at, `part-${i}.js`), code(i % 8 ? 30 : 400, i));
  }
  // HQ's board, with questions as long as real ones.
  const hq = join(home, ".local/state/hq"),
    asks = Array.from({ length: some ? REAL.questions * times : 0 }, (_, i) => {
      const [a, b, c] = [1, 2, 3].map((k) => said(24, i + k));
      return `- ${i + 1}. agent-${i + 1}: ${said(22, i)}? (a, pick: ${a} / b: ${b} / c: ${c}).`;
    });
  mkdirSync(hq, { recursive: true });
  writeFileSync(join(hq, "board.md"), `## Needs you\n${asks.join("\n")}\n\n## Workers\n`);
  if (heavy) addStatements(home, picture);
  // The activity log: an ask every ten minutes back from now, said again three times as it goes on, two pushes for each with all their
  // commits, what its session said last, and what you decided. Each file has the oldest first, as a real one does.
  const log = join(home, ACTIVITY_DIR),
    days = new Map();
  mkdirSync(log, { recursive: true });
  for (let i = REAL.asks * times - 1; i >= 0; i--) {
    const at = new Date(now - 600_000 * i),
      { stands, ...ask } = askOf(i),
      by = `agent-${i % 40}`,
      repo = PROJECTS[i % 2],
      first = { id: `ask-${i + 1}`, ask: "next", ...ask, at, asked: at },
      lines = [
        first,
        ...(stands === "next" ? [{ ...first, more: said(31, i) }] : [{ ...first, ask: "working" }]),
        { ...first, ask: stands },
      ];
    // Every eighth is one Home and Activity head a row with. The rest are more commits to the same piece of work.
    for (const nth of i % 8 === 0 ? [0, 1] : i % 8 < 6 ? [1, 2] : [])
      lines.push({
        id: `push-${i - (i % 8)}${nth ? `-${i % 8}-${nth}` : ""}`,
        kind: "shipped",
        title: said(6, i - (i % 8)),
        more: said(40, i),
        by: `agent-${(i - (i % 8)) % 40}`,
        repo,
        branch: "main",
        sha: String(i).padStart(40, "a"),
        commits: Array.from({ length: 4 }, (_, k) => ({
          sha: String(i * 4 + k).padStart(40, "b"),
          title: said(9, i + k),
          more: said(20, k),
        })),
        links: [`~/docs/work-${i - (i % 8)}/plan.md`],
        at,
      });
    // A session's last word, for the week's bars, and more often than that what it said as it went on.
    lines.push({
      id: `end-${i - (i % 4)}`,
      closed: true,
      by: `agent-${(i - (i % 4)) % 40}`,
      session: `s-${i - (i % 4)}`,
      title: said(9, i),
      more: said(110, i),
      began: new Date(at - 60_000 * (10 + (((i - (i % 4)) * 37) % 170))),
      at,
    });
    for (let k = 0; k < REAL.sessions; k++)
      lines.push({
        id: `end-${i}-${k}`,
        closed: true,
        by: `helper-${(i * REAL.sessions + k) % 150}`,
        session: `h-${i}-${k}`,
        title: said(9, i + k),
        more: said(40, i + k),
        began: new Date(at - 60_000 * (3 + ((i * 37 + k * 11) % 60))),
        at,
      });
    if (i % 2)
      lines.push({ id: `decided-${i}`, kind: "decided", title: said(8, i), more: said(90, i), by, links: [], at });
    const day = dayFile(dayOf(at));
    days.set(day, [...(days.get(day) ?? []), ...lines.map((line) => JSON.stringify(line))]);
  }
  for (const [day, lines] of days) writeFileSync(join(log, day), `${lines.join("\n")}\n`);
  // What Herdr remembers of the docs you answered, which every panel that reads it holds a copy of.
  const sent = now - 86_400_000;
  return {
    "tc.docs.answers": Object.fromEntries(
      Array.from({ length: REAL.answered * times }, (_, i) => [
        `~/docs/work-${i * 2 + 1}/plan.md`,
        {
          from: { address: "t1", name: `agent-${i % 40}` },
          said: Object.fromEntries(
            [1, 2, 3].map((k) => [
              `${k}|${said(7, i + k)}`,
              { pick: "a", note: said(40, i + k), sent, asked: said(7, i + k) },
            ]),
          ),
        },
      ]),
    ),
  };
}
// The i-th newest ask, in my own mix: 12 worked on, 45 not started, and the rest over, one in ten of them only answered. One not started costs
// a draw of Home the most, and with none of them here its cut-off draws went unseen (2026-12-24). It's for a session that isn't there yet,
// since one whose session runs counts as worked on.
export function askOf(i) {
  const nth = i % REAL.asks,
    stands = nth < 12 ? "working" : nth < 57 ? "next" : i % 10 === 0 ? "answered" : "live";
  return { stands, title: said(9, i), more: said(30, i), by: stands === "next" ? `later-${i}` : `agent-${i % 40}` };
}
const PROJECTS = ["shop", "billing"];
function repo(code) {
  mkdirSync(code, { recursive: true });
  writeFileSync(join(code, "nav.js"), "export const links = [];\n");
  for (const args of [
    ["init", "-q", "-b", "main"],
    ["add", "."],
    [
      "-c",
      "user.name=Demo",
      "-c",
      "user.email=demo@example.com",
      "-c",
      "commit.gpgsign=false",
      "commit",
      "-qm",
      "feat: add the nav",
    ],
  ])
    execFileSync("git", ["-C", code, ...args]);
}

// ---- what goes into the private window's copy of each of our mods, beside stress-probe.js

// `first` runs before the panel starts, as text.
const OWN = (mod, first = "") => `import { probe } from "./stress-probe.js";
import Own from "./own.js";
export default class Probed extends Own {
  init(props, cx) { ${first}super.init?.(props, cx); probe(this, cx, "${mod}"); }
}
`;
// What a mod gets as "herdr": the same, and each program it starts is counted.
const COUNTED = `import * as herdr from "herdr";
export * from "herdr";
export const exec = (program, ...rest) => {
  const { execs } = globalThis.stress ?? {}, name = String(program).split(/[\\\\/]/).pop();
  if (globalThis.startsOnly && !globalThis.startsOnly.includes(name.replace(/\\.exe$/i, "").toLowerCase()))
    return Promise.reject(new Error(name + " isn't started here"));
  // Which script too, since most are Node: "node" alone, 17 times in 22 seconds, said nothing of whose they were (2026-12-31).
  const says = /^node(\\.exe)?$/i.test(name) ? \`node \${String(rest[0]?.[0]).split(/[\\\\/]/).pop()}\` : name;
  if (execs) execs[says] = (execs[says] ?? 0) + 1;
  return herdr.exec(program, ...rest);
};
`;
// And as "gpui-kit": the same, and the draws of a view inside another are counted too. The panel itself is `Probed`, above.
const KIT = (mod) => `import * as kit from "gpui-kit";
import { counts, mark } from "./stress-probe.js";
export * from "gpui-kit";
export const div = () => (mark(), kit.div());
export class View extends kit.View {
  constructor(...args) { super(...args); if (new.target.name !== "Probed") counts(this, "${mod}"); }
}
`;
export const counted = (text, up) =>
  text
    .replace(/ from "herdr";/g, ` from "${up}/stress-herdr.js";`)
    .replace(/ from "gpui-kit";/g, ` from "${up}/stress-kit.js";`)
    // The Inbox and the number of spaces move both headings. A fixed spot can select a space or an agent instead.
    .replace(
      ".id(`section-${this.part}`)",
      `$&.when(this.part === "spaces", el => el.on_window_mouse_move(({bounds}) => {
        globalThis.stress.sideSpaces = bounds;
      }))`,
    )
    .replace(
      ".id(`agent-section-${id}`)",
      `$&.when(working && !all, el => el.on_window_mouse_move(({bounds}) => {
        globalThis.stress.sideAgents = bounds;
      }))`,
    )
    // Only in the private copy of home-asked.js. The agents above Working change its place.
    .replace(
      "pressable(t, by, head, press)",
      `$&.when(by === "asked-group-working", el => el.on_window_mouse_move(({bounds}) => {
        globalThis.stress.working = bounds;
      }))`,
    )
    // The first row stays put when opened. Lower down the same point can be inside its details.
    .replace(
      "const row = lit(t, id, h_flex(), { color: open ? NO_FILL : t.hover, press: t.selected })",
      `$&.when(!brief, el => el.on_window_mouse_move(({bounds}) => {
        const first = globalThis.stress.activity;
        if (bounds.y >= 0 && (!first || bounds.y < first.y)) globalThis.stress.activity = bounds;
      }))`,
    );
function countIn(folder, up) {
  for (const name of readdirSync(folder).filter((name) => name.endsWith(".js"))) {
    const file = join(folder, name);
    writeFileSync(file, counted(readFileSync(file, "utf8"), up));
  }
}

// ---- the steps
//
// Each is { name, what, args }: `what` is "run" for a window command, "space", "rest" with a `wait`, "start" for since the
// window opened, or one of ACTS. `mod` is whose page it's about, tc-docs unless it says, `on` the page it's done to where that's another, and it's over once that page has drawn
// with `key` up, as KEYS has it, and then nothing more. `whole` counts every mod's draws.

// Done to a page itself, as text since it goes into the window, and what each mod's page has up: undefined until it can say. One that
// gives a function back is over with the draw after which that says so, whichever panel's it is.
export const ACTS = `export const ACTS = {
  type: (view, [words], cx) => { view.find.set_value(words); view.query = words; view.cards.reset(); cx.notify(); },
  find: (view, [words], cx) => { view.openFind(); view.search.input.set_value(words); view.look(words, cx); cx.notify(); },
  search: (view, [words], cx) => { view.input.set_value(words); view.asks(words, cx); cx.notify(); },
  question: (view, [at], cx) => {
    const { inbox } = view.inside.find((one) => one.part === "inbox"),
      ids = inbox.answers().groups.flatMap((group) => group.asks.map((ask) => group.id + "|" + (ask.boardKey ?? ask.key)));
    inbox.answering.opened = ids[at];
    for (const list of view.over) cx.notify(list);
    cx.notify();
    return () => Boolean(ids[at]) && inbox.drawnOpen === ids[at];
  },
  requests: (view, [many], cx) => { for (const id of ["next", "finished", "today", "earlier"]) many ? view.home.list.hand.open(id, { more: many }) : view.home.list.hand.drop(id); cx.notify(); },
  marker: (view, _args, cx) => { view.marking = { on: true, shape: "ink" }; view.pen ??= view.penOut?.(cx); cx.notify(); },
  remarks: (view, [many], cx) => {
    const doc = view.doc(),
      free = doc.blocks.flatMap(({ kind }, i) => (kind === "image" ? [i] : [])).slice(0, many - view.comments.waiting(doc).length);
    for (const at of free) { view.comments.open(doc, at); view.comments.input.set_value("Warmer"); view.comments.typed("Warmer"); view.comments.add(doc); }
    cx.notify();
  },
  jump: (view, [share], cx) => { const doc = view.doc(), heads = doc.blocks.flatMap((b, i) => (b.kind === "h2" ? [i] : [])); view.jump(doc, heads[Math.floor((heads.length - 1) * share)], cx); },
};
export const KEYS = { "tc-docs": (view) => (view.docs || view.early ? view.here() : undefined) };
`;

const open = (name) => `~/docs/${name}/plan.md`,
  press = (name) => ({ what: "run", args: [`tc-docs.press=open=${open(name)}`], key: open(name) });
const STEPS = [
  { name: "Open a doc before any was ever read", ...press("small-0") },
  { name: "Open a heavy doc, first time", ...press("heavy-a") },
  { name: "Open a second heavy doc, first time", ...press("heavy-b") },
  { name: "Open the 250 KB doc, first time", ...press("huge-a") },
  { name: "Go to an open small doc", ...press("small-0") },
  { name: "Go to an open heavy doc", ...press("heavy-a") },
  { name: "Go to the open 250 KB doc", ...press("huge-a") },
  { name: "Jump halfway down the 250 KB doc", what: "jump", args: [0.5] },
  { name: "Jump to its end", what: "jump", args: [1] },
  { name: "Jump back to its top", what: "jump", args: [0] },
  { name: "Find a word in the 250 KB doc", what: "find", args: ["invoice"] },
  { name: "Open the list of docs", what: "run", args: ["tc-docs.press=home"], key: null },
  { name: "Search the docs, first letter", what: "type", args: ["i"] },
  { name: "Search the docs, a whole word", what: "type", args: ["invoice"] },
  { name: "Clear the search", what: "type", args: [""] },
  { name: "Open Home", what: "run", args: ["tc-docs.page=home"], key: "home" },
  { name: "Home at rest for 5 seconds", what: "rest", wait: 5000 },
  { name: "Open Agents", what: "run", args: ["tc-docs.page=agents"], key: "agents" },
  { name: "Open Activity", what: "run", args: ["tc-docs.page=activity"], key: "activity" },
  { name: "Open Activity's week", what: "run", args: ["tc-docs.activity=week"], key: "activity" },
  { name: "Open Activity's month", what: "run", args: ["tc-docs.activity=month"], key: "activity" },
  { name: "Go back to its days", what: "run", args: ["tc-docs.activity=day"], key: "activity" },
  { name: "Open a question in the Inbox", what: "question", args: [0], on: "tc-side agents", mod: "tc-side inbox" },
  { name: "Open the next question", what: "question", args: [1], on: "tc-side agents", mod: "tc-side inbox" },
];

// Beside a session, on what it changed, and the search over it all.
const BESIDE = [
  { name: "Go to another space", what: "space", args: [1], whole: true },
  { name: "Open Changes", what: "run", args: ["layout.show", { id: "panel" }], mod: "tc-changes" },
  { name: "Its changes as a list", what: "run", args: ["tc-changes.view-list"], mod: "tc-changes" },
  { name: "Its changes to read", what: "run", args: ["tc-changes.view-reader"], mod: "tc-changes" },
  {
    name: "Open Files",
    what: "run",
    args: ["layout.select", { stack: "panel-body", child: "files" }],
    mod: "tc-files",
  },
  { name: "Open the search", what: "run", args: ["mod.open", { name: "tc-search" }], mod: "tc-search" },
  { name: "Search everything, a letter", what: "search", args: ["i"], mod: "tc-search" },
  { name: "Search everything, a word", what: "search", args: ["invoice"], mod: "tc-search" },
  // Closing it needn't draw any of ours, so this looks for a second and doesn't wait for one. Its freeze is what counts.
  { name: "Close the search", what: "run", args: ["mod.open", { name: "tc-search" }], whole: true, wait: 1000 },
];

// ---- the window

// What the probe gives a step (stress-probe.js): 30 seconds for the one before to be over, and 30 of its own.
const ANSWER_MS = 65_000;
// Nothing came of a step. `got` is what the probe saw meanwhile, when the window answered at all.
export class NoAnswer extends Error {
  constructor(says, got) {
    super(says);
    this.got = got;
  }
}
// What ended a run early, in a line. Anything but a step's own words is worth its trace too.
const stoppedBy = (error) => {
  if (!(error instanceof NoAnswer)) console.error(error);
  return error.message.trim().split("\n")[0];
};
const WITH_MAIN = ", with main's code in the window";
const askedFor = ({ what, args: [first, more] = [] }) =>
  ["type", "search", "find"].includes(what)
    ? first
      ? `typing "${first}"`
      : "clearing what was typed"
    : what === "run"
      ? [first, more && JSON.stringify(more)].filter(Boolean).join(" ")
      : [what, first].filter((one) => one !== undefined).join(" ");
// Has the window whose Herdr folder this is do a step, and gives what it took.
export async function askWindow(app, n, step, most = ANSWER_MS) {
  const its = `${step.name ? `${step.name}: ` : ""}${askedFor(step)}`;
  writeFileSync(`${app}/stress.json`, JSON.stringify({ n, steps: [step] }));
  for (const until = Date.now() + most; Date.now() < until; await sleep(50)) {
    let got;
    try {
      got = JSON.parse(readFileSync(`${app}/stress-out-${n}.json`, "utf8"));
    } catch {
      continue; // None yet, or half written.
    }
    const [one] = got;
    // One whose draw was cut off did answer, and what it says of that is for the caller.
    if (one.never && !one.cut) throw new NoAnswer(`${its} never showed`, one);
    return got;
  }
  throw new NoAnswer(`${its} got no answer from the window in ${Math.round(most / 1000)} seconds`);
}

const bash = process.platform === "win32" ? "C:/Program Files/Git/bin/bash.exe" : "bash";
const TABLE = slash(join(here, "../plugins/tc/skills/hq/process-table.sh"));
// `pid` and all that runs under it, each before what it started, in what process-table.sh prints. That has no parent for a program older
// than the one with its parent's number: Windows gives numbers out again, and `taskkill /T` would take such a stranger along.
export function treeOf(table, pid) {
  const rows = table.split("\n").map((row) => row.split("\t").map(Number)),
    tree = rows.some(([id]) => id === pid) ? [pid] : [];
  for (const at of tree)
    tree.push(...rows.filter(([id, parent]) => parent === at && !tree.includes(id)).map(([id]) => id));
  return tree;
}
// What a program in `ended` started since the first look, in a later one ("<pid> <parent> ..."). What was there `before` is a stranger whose
// parent once had such a number.
export const lateIn = (table, ended, before) =>
  table
    .split("\n")
    .map((row) => row.trim().split(/\s+/).map(Number))
    .filter(([id, parent]) => id && ended.has(parent) && !ended.has(id) && !before.has(id))
    .map(([id]) => id);
const tableOfAll = (...how) =>
  new Promise((done) =>
    execFile(
      bash,
      [TABLE, ...how],
      { encoding: "utf8", maxBuffer: 1 << 26, timeout: 20_000, windowsHide: true },
      (_error, out) => done(out ?? ""),
    ),
  );
// Ends a program we started with everything it started, each by its own number, so nothing else goes. Without a table only the first ends.
export async function endTree(child) {
  const table = await tableOfAll("--full"),
    before = new Set(table.split("\n").map((row) => Number(row.split("\t")[0])));
  if (child.exitCode !== null || child.signalCode !== null) return; // Over by itself meanwhile, so its number can be another's.
  const ended = new Set([child.pid]),
    end = (pid) => {
      ended.add(pid);
      try {
        process.kill(pid, "SIGKILL");
      } catch {} // It went with the one before.
    };
  child.kill();
  treeOf(table, child.pid).slice(1).forEach(end);
  // The table takes seconds on a busy PC, and what they started meanwhile isn't in it. On a Mac those have no parent anymore, so none is found.
  if (table && process.platform === "win32")
    for (let looks = 3; looks--;) {
      const late = lateIn(await tableOfAll(), ended, before);
      if (!late.length) return;
      late.forEach(end);
    }
}
// Opens the window on what `build(home, times)` writes and gives what `scenes` measured there. `scenes` is handed the window: its
// `steps(list)` does some and gives what each took, `command(...)` is a window command, `again()` loads our panels anew,
// `shot(file)` saves a picture, and `app` is its Herdr folder.
// `busy` has every made-up agent at work, so nothing asks for you, and `first` is run in each mod it names before that starts.
// `line` is how it waits for its turn (take, in windows.mjs). `before(work)` is done before its turn comes, so nobody waits for it, and gives the other checkout `swap` will be asked for, if any.
// The made-up agents are the kinds a week holds (stand-ins.mjs), again and again, each a shell, since a hundred of Node would fill the memory.
const crowd = (many, busy) =>
  Array.from({ length: many }, (_, i) => {
    const { under: _under, ships: _ships, title: _title, labels = {}, ...kind } = KINDS[i % KINDS.length],
      { "tc.agent": hq, ...rest } = labels;
    return {
      ...kind,
      ...(busy && { says: ["working"] }),
      name: `agent-${i}`,
      line: kind.line && said(8, i),
      where: PROJECTS[i % 2],
      labels: { ...rest, ...(hq && !i && { "tc.agent": hq }) }, // Its board's questions are asked only while it runs.
    };
  });
const asShell = (kind) => [
  bash,
  "-c",
  'printf %s "$1" | base64 -d; shift; for one; do printf %s "$one" | base64 -d; sleep 1.2; done; exec sleep 100000',
  "-",
  ...written(kind).map((words) => Buffer.from(words).toString("base64")),
];
// Each window that's open, by what closes it, so a stop in the middle closes them all before this ends.
const closers = new Set();
let stopping = false;
const stopped = () => {
  stopping = true;
  return Promise.allSettled([...closers].map((close) => close())).finally(() => process.exit(130));
};
// A killed timing run can go on the next run. Give a child still opening its window the full `up` timeout.
// A window kept on purpose, or from an older script, still has a day. Keep the home if closing fails.
const OPEN_MS = 180_000;
export async function clearOld(temp, end, now = Date.now()) {
  for (const name of readdirSync(temp)) {
    const pid = /^herdr-stress-p(\d+)-/.exec(name)?.[1],
      work = join(temp, name);
    try {
      if (!pid || !gone(Number(pid))) continue;
      const folder = lstatSync(work);
      if (!folder.isDirectory() || (process.getuid && folder.uid !== process.getuid())) continue;
      if (now - folder.mtimeMs < 864e5) {
        const mark = join(work, "timing");
        const timing = lstatSync(mark, { throwIfNoEntry: false });
        if (!timing?.isFile()) continue;
        const state = readFileSync(mark, "utf8");
        if (state !== name && !(state === `opening ${name}` && now - timing.mtimeMs >= OPEN_MS)) continue;
      }
      const home = join(work, "home"),
        dir = join(home, "try");
      // `down` uses home/try/home to address the window. Never follow a link to a different one.
      if (
        [home, dir, join(dir, "home")].some(
          (path) => lstatSync(path, { throwIfNoEntry: false })?.isDirectory() === false,
        )
      )
        continue;
      if (existsSync(dir)) {
        await end(work);
        if (existsSync(join(dir, "app.pid")) || existsSync(join(dir, "core"))) continue;
      }
      rmSync(work, { recursive: true, force: true });
    } catch {
      /* A later run tries again. */
    }
  }
}
export async function measure({
  times,
  name = "",
  temp = process.platform === "win32" ? tmpdir() : "/tmp",
  build,
  acts = ACTS,
  scenes,
  code = here,
  keep = false,
  busy = false,
  extra = [],
  updates = 0,
  first = {},
  before = () => null,
  line = { why: "timing, which another check would disturb" },
}) {
  if (stopping) throw new Error("stopped"); // Another window would open with nothing left to close it.
  // The real path, since macOS links /tmp to another folder and Herdr checks what a mod reads by the real one.
  const root = realpathSync(temp),
    leaf = `herdr-stress-p${process.pid}-${times}${name}`,
    work = slash(join(root, leaf)),
    mark = join(work, "timing"),
    home = `${work}/home`,
    dir = `${home}/try`,
    app = `${dir}/home`;
  const env = {
    ...process.env,
    HOME: home,
    USERPROFILE: home,
    TRY_FOLDER: `${home}/Developer/shop`,
    TRY_SHOW: "away",
    TRY_HOLDER: process.pid,
    GH_CONFIG_DIR: `${home}/.config/gh`,
    HERDR_APP_NO_SOUND: "1",
    TRY_SOURCE_HOME: process.env.TRY_SOURCE_HOME ?? slash(join(homedir(), ".config/herdr-app")),
    XDG_STATE_HOME: process.env.XDG_STATE_HOME ?? slash(join(homedir(), ".local/state")),
  };
  // The last would open the window on the person's own spaces.
  for (const name of ["GH_TOKEN", "GITHUB_TOKEN", "GH_HOST", "TRY_REAL_SPACES"]) delete env[name];
  // Killing Git's bash.exe alone leaves the script it started running, and that could still open a window after we were gone.
  const sh = (args, most) =>
    new Promise((done, fail) => {
      const child = execFile(bash, args, { env, encoding: "utf8", maxBuffer: 1 << 26 }, (error, out, err) => {
        clearTimeout(late);
        tellCrash(err);
        const its = args.slice(1).join(" ").slice(0, 200);
        if (killed) killed.then(() => fail(new NoAnswer(`try.sh ${its} wasn't done in ${most / 1000} seconds`)));
        else if (error) fail(new Error(`${its}: ${err || out || error.message}`));
        else done(out);
      });
      let killed = null;
      const late = setTimeout(() => {
        killed = endTree(child);
      }, most);
    });
  let step = Promise.resolve();
  const tryIt = (...args) =>
    (step = sh([`${slash(here)}/try.sh`, ...args], { up: OPEN_MS, wait: 120_000 }[args[0]] ?? 60_000));
  await clearOld(root, (old) => {
    const its = `${slash(old)}/home`;
    return new Promise((done, fail) =>
      execFile(
        bash,
        [`${slash(here)}/try.sh`, "down", `${its}/try`],
        { env: { ...env, HOME: its, USERPROFILE: its, TRY_STOPPED: "1" }, timeout: 60_000 },
        (error) => (error ? fail(error) : done()),
      ),
    );
  });
  const command = (...args) => {
    try {
      return execFileSync("herdr-app", ["do", ...args], {
        env: { ...env, HERDR_APP_HOME: app },
        encoding: "utf8",
        timeout: 30_000,
      });
    } catch (error) {
      if (error.code !== "ETIMEDOUT") throw error;
      throw new NoAnswer(`herdr-app do ${args.join(" ")} got no answer in 30 seconds`);
    }
  };
  let n = 0;
  // Each by itself, so many slow ones aren't taken for a window that's gone.
  const steps = async (list) => {
    const out = [];
    for (const one of list) out.push(...(await does(one)));
    return out;
  };
  const does = (step) => askWindow(app, ++n, step);
  // The folder says which window and core are ours, so it stays when they couldn't be closed. A window that is only just
  // opening does that first and is tried a few times, or it would open after we were gone.
  const closed = async () => {
    try {
      await step.catch(() => {});
      for (let left = 3; existsSync(dir) && left--; await sleep(3000))
        try {
          await tryIt("down", dir);
          break;
        } catch (error) {
          if (!left) throw error;
        }
      rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
      return true;
    } catch (error) {
      console.error(`${error.message}\nleft behind: ${byHand}`);
    }
  };
  const took = {}; // When its turn began, when the window was ready for the first step, and when the last one was over.
  let closing;
  const close = () => (closing ??= closed());
  const byHand = `HOME=${home} XDG_STATE_HOME=${env.XDG_STATE_HOME} ${slash(here)}/try.sh down ${dir}, then delete ${work}`;
  if (/[/\\]/.test(leaf)) throw new Error("A timing run needs a name without a path.");
  mkdirSync(work, { mode: 0o700 }); // Never reuse a kept home, even if the OS reused its process number.
  if (!closers.size) for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, stopped);
  closers.add(close);
  try {
    if (!keep) writeFileSync(mark, leaf);
    mkdirSync(`${home}/AppData/Local`, { recursive: true }); // Or PowerShell keeps its cache in the folder this runs in.
    const had = build(home, times);
    // The private home, made here in place of try.sh, whose copying and checking of each panel takes over a minute on a busy PC;
    // `wait` says of a panel that fails too. It has this machine's own settings, and of what Herdr remembers only the layout,
    // so nothing of the person's is in the numbers.
    const own = env.TRY_SOURCE_HOME,
      ours = readdirSync(join(code, "mods")).filter((name) => existsSync(join(code, "mods", name, "mod.json"))),
      copy = (from, to) => cpSync(from, to, { recursive: true, dereference: true, filter });
    for (const name of [
      "layouts",
      "themes",
      "fonts",
      "icons",
      "keys.json",
      "installed.json",
      "seen.json",
      "settings.json",
    ])
      if (existsSync(join(own, name))) copy(join(own, name), join(app, name));
    const { layout, "frame.welcomed": welcomed } = JSON.parse(readFileSync(join(own, "shared.json"), "utf8"));
    writeFileSync(join(app, "shared.json"), JSON.stringify({ ...had, layout, "frame.welcomed": welcomed }));
    for (const name of readdirSync(join(own, "mods")))
      if (!ours.includes(name)) copy(join(own, "mods", name), join(app, "mods", name));
    // A checkout's panels, each made ready once beside the window's home, so an edit there meanwhile never gets in.
    const readied = new Map();
    const ready = (code, names, update = 0) => {
      const key = update || code,
        made = readied.get(key)?.made ?? join(work, `made-${readied.size + 1}`),
        shared = join(made, "shared");
      if (!readied.has(key)) {
        readied.set(key, { made, names: new Set() });
        copy(join(code, "shared"), shared);
        countIn(shared, "..");
        // A comment doesn't survive bundling. Change actual code so every panel using it needs a new piece.
        if (update)
          appendFileSync(join(shared, "look.js"), `\n(globalThis.stressLooks ??= new Set()).add(${update});\n`);
      }
      const has = readied.get(key).names,
        fresh = names.filter((name) => !has.has(name));
      for (const name of fresh) {
        has.add(name);
        const at = join(made, name);
        copy(join(code, "mods", name), at);
        renameSync(join(at, "main.js"), join(at, "own.js"));
        countIn(at, ".");
        copy(shared, join(at, "shared"));
        cpSync(join(here, "stress-probe.js"), join(at, "stress-probe.js"));
        for (const [file, text] of [
          ["stress-acts.js", acts],
          ["stress-herdr.js", COUNTED],
          ["stress-kit.js", KIT(name)],
        ])
          writeFileSync(join(at, file), text);
      }
      // Bundled as the installer puts them in, or a first press would take as long as it never does. By this checkout's bundler,
      // since an older one doesn't know `--here`.
      if (fresh.length && existsSync(join(code, "bundle-mods.mjs")))
        execFileSync(
          bash,
          [
            slash(join(here, "../.github/bun.sh")),
            slash(join(here, "bundle-mods.mjs")),
            "--here",
            ...fresh.map((name) => `${name}/own.js`),
          ],
          { cwd: made, stdio: ["ignore", "ignore", "inherit"], windowsHide: true },
        );
      return made;
    };
    // What loads one again is its main.js, so that goes in last.
    const put = (code, names) => {
      const made = ready(code, names);
      puts++;
      for (const name of names) copy(join(made, name), join(app, "mods", name));
      loadNew(names);
    };
    let puts = 0;
    const loadNew = (names) => {
      for (const name of names)
        writeFileSync(join(app, "mods", name, "main.js"), `${OWN(name, first[name])}// ${puts} ${n}\n`);
    };
    put(code, ours);
    // Bundle before taking the timing window. Only putting the new files in belongs between the two measurements.
    const changes = Array.from({ length: updates }, (_, i) => ready(code, ours, i + 1));
    copy(join(code, "badge.mjs"), join(app, "mods/tc-side/badge.mjs"));
    const has = (code) => ours.filter((name) => existsSync(join(code, "mods", name, "main.js"))),
      other = await before(work);
    if (other) ready(other, has(other));
    await take(() => dir, { holder: process.pid, ...line });
    took.from = Date.now();
    if (!keep) writeFileSync(mark, `opening ${leaf}`);
    await tryIt("up", dir);
    await tryIt("wait", dir, "90"); // A full PC took over the usual 30 seconds.
    if (!keep) writeFileSync(mark, leaf);
    // Straight to the window's own core, since try.sh looks at which core answers around each, and that takes seconds.
    await start(coreOf(dir), home, [...crowd(REAL.spaces * times * REAL.agents, busy), ...extra], {
      place: (i) => ({
        "herdr.space": `stress-${i % (REAL.spaces * times)}`,
        "herdr.tab": `stress-${i % (REAL.spaces * times)}-${i}`,
      }),
      atOnce: 8,
      program: asShell,
    });
    took.ready = Date.now();
    const again = async () => {
      loadNew(ours);
      await sleep(1000);
    };
    // Another checkout's version of these panels in the same window, for a before and after without a second one.
    const swap = async (code, names) => {
      put(
        code,
        names.filter((name) => readied.get(code)?.names.has(name) ?? has(code).includes(name)),
      );
      await sleep(1000);
    };
    const updateLook = (i) => {
      const made = changes[i];
      for (const name of ours) {
        const from = join(made, name),
          to = join(app, "mods", name);
        if (existsSync(join(from, ".pieces")))
          cpSync(join(from, ".pieces"), join(to, ".pieces"), { recursive: true, force: false });
        // Put the entry last. A checkout from before the bundler reads look.js itself.
        const file = existsSync(join(code, "bundle-mods.mjs")) ? "own.js" : "shared/look.js";
        copy(join(from, file), join(to, file));
      }
    };
    return await scenes({
      app,
      work,
      other,
      steps,
      command,
      again,
      swap,
      updateLook,
      shot: (file) => tryIt("shot", dir, file),
    });
  } finally {
    took.over = Date.now();
    if (keep && took.ready && !closing) {
      lending().letGo(dir); // Or it reads as a killed run's.
      console.log(`left open, for eight hours at most: ${byHand}`);
    } else {
      const isClosed = await close();
      lending().give(dir, true); // Another size has a window of its own.
      if (took.ready && isClosed) console.log(heldFor({ ...took, closed: Date.now() }));
    }
    closers.delete(close);
    if (!closers.size) for (const signal of ["SIGINT", "SIGTERM"]) process.off(signal, stopped);
  }
}

// How long nobody else could time anything, and what went into it.
export function heldFor({ from, ready, over, closed }) {
  const [all, opening, timing, closing] = [
    [from, closed],
    [from, ready],
    [ready, over],
    [over, closed],
  ].map(([a, b]) => Math.round((b - a) / 1000));
  return `This held the timing window for ${Math.floor(all / 60)}:${String(all % 60).padStart(2, "0")} minutes: ${opening} seconds to open it, ${timing} to time, ${closing} to close it.`;
}

// Every page and press, up to one that gets no answer: what came before that is kept, and `stopped` says which it was.
async function docs(its) {
  const out = [];
  try {
    await allDocs(its, out);
  } catch (error) {
    if (error.got) out.push(error.got);
    out.stopped = stoppedBy(error);
  }
  return out;
}
async function allDocs({ steps, command, again }, out) {
  const go = async (list) => {
    for (const one of list) out.push(...(await steps([one])));
  };
  command("space.select", "--index", "1");
  command("tab.new", "--mod", "tc-docs", "--name", "Docs");
  await go([{ name: "At rest for 3 seconds", what: "rest", wait: 3000 }, ...STEPS]);
  command("layout.select", "--stack", "panel-body", "--child", "changes");
  command("layout.resize", "--id", "panel", "--px", "830");
  await go(BESIDE);
  command("layout.hide", "--id", "panel");
  command("space.select", "--index", "1");
  // What we do after a restart of Herdr, which loads our panels with nothing read. Herdr's own restart would open its window on
  // the person's screen, so its own start isn't in these.
  for (const [name, up] of [
    ["Start again on a heavy doc", press("heavy-a")],
    ["Start again on the list of docs", { what: "run", args: ["tc-docs.press=home"], key: null }],
  ]) {
    const ready = await steps([
      { name: `Ready to ${name.toLowerCase()}`, ...up },
      { name: `Ready to ${name.toLowerCase()}, at rest`, what: "forget", wait: 2500 },
    ]);
    await again();
    out.push(...ready.filter(anyCut));
    await go([{ name, what: "start", key: up.key }]);
  }
}

// Over what the pointer goes, in px of the window at zoom 1, `of` which panels, and what's done first. `rows` are the small views in one. `down` keeps the button down.
// `page` is the one it's on, for what a change is only about (PAGES). With none, any change to the panel is.
const HOME = { name: "", what: "run", args: ["tc-docs.page=home"], key: "home" };
const FOLDED_PX = 48,
  sidebarTo = (px) => ({
    name: "",
    what: "run",
    args: ["layout.resize", { id: "sidebar", px }],
    whole: true,
    wait: 1000,
  });
const PAGES = {
  home: /^mods\/tc-docs\/(home-|asked-)/,
  activity: /^mods\/tc-docs\/(activity-|month-)/,
  marks: /^mods\/tc-docs\/(pins|ink|pen)\./,
};
export const SWEEPS = [
  { name: "Over the Inbox's confetti", x: [16, 420], y: [112, 134], of: ["tc-side inbox", "tc-side rows"] },
  { name: "Over the agents", x: [16, 420], y: [330, 800], of: ["tc-side agents", "tc-side rows"] },
  {
    name: "Over the list of docs",
    x: [840, 1550],
    y: [380, 1000],
    of: ["tc-docs", "tc-docs rows"],
    first: [{ name: "", what: "run", args: ["tc-docs.press=home"], key: null }],
  },
  { name: "Over Home", page: "home", x: [470, 1880], y: [120, 1000], of: ["tc-docs", "tc-docs rows"], first: [HOME] },
  // As with every group of them opened to its end on a long day.
  {
    name: "Over many requests on Home",
    page: "home",
    x: [470, 1300],
    y: [120, 1000],
    of: ["tc-docs", "tc-docs rows"],
    first: [HOME, { name: "", what: "requests", args: [80], key: "home" }],
    last: [{ name: "", what: "requests", args: [0], key: "home" }],
  },
  {
    name: "Over your requests as a board",
    page: "home",
    x: [470, 1880],
    y: [120, 1000],
    of: ["tc-docs", "tc-docs rows"],
    first: [HOME, { name: "", what: "run", args: ["tc-docs.requests=board"], key: "home" }],
    last: [{ name: "", what: "run", args: ["tc-docs.requests=list"], key: "home" }],
  },
  {
    name: "Over the Agents page",
    page: "home",
    x: [470, 1880],
    y: [120, 1000],
    of: ["tc-docs", "tc-docs rows"],
    first: [{ name: "", what: "run", args: ["tc-docs.page=agents"], key: "agents" }],
  },
  {
    name: "Over a week",
    page: "activity",
    x: [470, 1880],
    y: [120, 1000],
    of: ["tc-docs", "tc-docs rows"],
    first: [
      { name: "", what: "run", args: ["tc-docs.page=activity"], key: "activity" },
      { name: "", what: "run", args: ["tc-docs.activity=week"], key: "activity" },
    ],
  },
  {
    name: "Over a month",
    page: "activity",
    x: [470, 1880],
    y: [120, 1000],
    of: ["tc-docs", "tc-docs rows"],
    first: [
      { name: "", what: "run", args: ["tc-docs.page=activity"], key: "activity" },
      { name: "", what: "run", args: ["tc-docs.activity=month"], key: "activity" },
    ],
  },
  {
    name: "Over a page of links",
    x: [840, 1550],
    y: [150, 1000],
    of: ["tc-docs", "tc-docs rows"],
    first: [{ name: "", ...press("links") }],
    whole: 14, // A doc is drawn whole for each paragraph the pointer lights, 9 or 10 a second here, so this only finds more than that.
  },
  {
    name: "Drawing on a picture",
    page: "marks",
    x: [800, 1500],
    y: [250, 800],
    of: ["tc-docs", "tc-docs rows"],
    first: [
      { name: "", ...press("heavy-a") },
      { name: "", what: "run", args: ["tc-docs.image=1"], key: open("heavy-a") },
      { name: "", what: "marker", key: open("heavy-a") },
    ],
    down: true,
  },
  {
    name: "Dragging between a before and an after",
    x: [700, 1600],
    y: [450, 800],
    of: ["tc-docs", "tc-docs rows"],
    first: [{ name: "", ...press("pair") }],
    down: true,
  },
  {
    name: "Scrolling a heavy doc",
    x: [900, 1500],
    y: [300, 900],
    of: ["tc-docs", "tc-docs rows"],
    first: [{ name: "", ...press("heavy-b") }],
    wheel: true,
    whole: 14, // As over a page of links: what comes under the pointer lights up.
  },
  {
    name: "Scrolling a doc full of changes",
    x: [900, 1500],
    y: [300, 900],
    of: ["tc-docs", "tc-docs rows"],
    first: [
      { name: "", ...press("heavy-a") },
      { name: "", what: "run", args: ["tc-docs.press=home"], key: null },
      { name: "", what: "save", args: ["heavy-a"] },
      { name: "", ...press("heavy-a") },
    ],
    wheel: true,
    whole: 14,
  },
  // On 2026-12-31 each unsent comment went through the answers of every doc for each picture on screen, and every draw of the page was cut off.
  {
    name: "Scrolling pictures with comments",
    x: [900, 1500],
    y: [300, 900],
    of: ["tc-docs", "tc-docs rows"],
    first: [
      { name: "", ...press("rooms") },
      { name: "", what: "remarks", args: [23], key: open("rooms") },
    ],
    wheel: true,
    whole: 14,
  },
  {
    name: "Typing in the list of docs",
    of: ["tc-docs", "tc-docs rows"],
    first: [{ name: "", what: "run", args: ["tc-docs.press=home"], key: null }],
    types: "type",
    after: { name: "", what: "type", args: [""] },
  },
  // Its strip, the lists that open from that, and the cards that open from those.
  {
    name: "Over the folded sidebar",
    x: [6, 300],
    y: [280, 800],
    of: ["tc-side agents", "tc-side inbox", "tc-side rows"],
    first: [sidebarTo(FOLDED_PX)],
    last: [sidebarTo(DEFAULT_SIDEBAR_WIDTH)],
  },
  { name: "Over the page buttons", x: [16, 470], y: [26, 30], of: ["tc-side top", "tc-side rows"], whole: 16 }, // Their row, in 3ms.
  // Each spot is pressed twice, so all is back as it was: Spaces, and then the agents at work.
  {
    name: "Folding in the sidebar",
    presses: ["spaces", "spaces", "agents", "agents"],
    of: ["tc-side agents", "tc-side spaces", "tc-side rows"],
  },
  // What's being worked on, folded and back twice. The agents over it are as tall as this many take, so what isn't started is past the window.
  {
    name: "Opening a row on Home",
    page: "home",
    presses: Array(4).fill("working"),
    of: ["tc-docs", "tc-docs rows"],
    first: [HOME],
  },
  {
    name: "Opening a row in Activity",
    page: "activity",
    presses: Array(4).fill("activity"),
    of: ["tc-docs", "tc-docs rows"],
    first: [
      { name: "", what: "run", args: ["tc-docs.page=activity"], key: "activity" },
      { name: "", what: "run", args: ["tc-docs.activity=day"], key: "activity" },
    ],
  },
  {
    name: "Going from page to page",
    presses: [135, 226, 318, 52].map((x) => [x, 28]),
    of: ["tc-docs", "tc-docs rows"],
    first: [HOME],
  },
  // The row is one view of about 6ms, drawn for each tab the pointer comes over.
  { name: "Over the row of tabs", x: [440, 1000], y: [26, 30], of: ["tc-tabs", "tc-tabs rows"], whole: 10 },
  {
    name: "Over Changes",
    x: [1110, 1890],
    y: [120, 1000],
    of: ["tc-changes", "tc-changes rows"],
    beside: "changes",
  },
  {
    name: "Over Files",
    x: [1110, 1890],
    y: [120, 1000],
    of: ["tc-files", "tc-files rows"],
    beside: "files",
  },
  {
    name: "Typing in the search",
    of: ["tc-search", "tc-search rows"],
    first: [{ name: "", what: "run", args: ["mod.open", { name: "tc-search" }], whole: true, wait: 1000 }],
    types: "search",
    last: [{ name: "", what: "run", args: ["mod.open", { name: "tc-search" }], whole: true, wait: 500 }], // The same press closes it.
  },
];
// Where the window has to be for a sweep: on the space with the Docs tab, or with `beside` on the next one, with that panel open. Each sweep
// goes there itself, since the second round isn't in the first one's order: on 2026-12-24 it typed into a Docs that was left on another
// space, where nothing draws, and every letter waited out its 30 seconds.
const run = (command, args, wait) => ({ name: "", what: "run", args: [command, args], whole: true, wait });
export const goTo = (beside, was) => [
  ...(beside && !was
    ? [
        { name: "", what: "space", args: [1], whole: true },
        run("layout.show", { id: "panel" }, 300),
        run("layout.resize", { id: "panel", px: 830 }, 300),
      ]
    : []),
  ...(beside ? [run("layout.select", { stack: "panel-body", child: beside }, 1500)] : []),
  ...(!beside && was
    ? [run("layout.hide", { id: "panel" }, 300), { name: "", what: "space", args: [0], whole: true }]
    : []),
];
// The sweeps over what the changed files draw, by the panels they reach.
export function sweepsFor(changed, sweeps = SWEEPS, root = here) {
  const drawn = changed.filter((file) => file.endsWith(".js")), // A panel's scripts for Node are .mjs.
    reached = new Set(changedPanels(drawn, root)),
    about = new Set(reached.has("tc-docs") ? changedPages("tc-docs", drawn, PAGES, root) : []);
  return sweeps.filter(({ of: [panel], page = "rest" }) => {
    const [mod] = panel.split(" ");
    return reached.has(mod) && (mod !== "tc-docs" || about.has(page));
  });
}
// The ones `--only` asks for, by a panel's name or words of the screen's own. Null for words that are none of them.
export function onlyThese(sweeps, words) {
  const asked = words
      .split(",")
      .map((one) => one.trim().toLowerCase())
      .filter(Boolean),
    fits = ({ name, of }, one) => name.toLowerCase().includes(one) || of.some((panel) => panel.split(" ")[0] === one);
  if (!asked.length || asked.some((one) => !sweeps.some((sweep) => fits(sweep, one)))) return null;
  return sweeps.filter((sweep) => asked.some((one) => fits(sweep, one)));
}
// What a panel reads of the sessions, and how it's told of them (`talk`).
export const talksIn = (changed) =>
  changed.some((file) => /^(shared\/(lists|one-read|motion|row-views)|mods\/tc-side\/[^/]+)\.js$/.test(file));
const FRAME = 16,
  SWEEP_MS = 3000,
  TRIES = 3,
  ONCE = 50, // The most a single draw may take. Herdr cuts one off at about that.
  LATE = 0.1, // How many of the draws may take longer than a frame.
  WHOLE = 3, // How often a second a panel may be drawn whole meanwhile. That says the same on a busy computer, and what lags is that.
  ARRIVED = 20;
// The day's confetti, already thrown and lying there.
const LIES = `localStorage.setItem("confetti", '${JSON.stringify({ day: dayOf(Date.now()), swept: false })}'); `;
// Gives `use` what sweeps the pointer over one of them: `first` brings up what it's about, `once` is one try, and `last` clears up.
export async function sweeping({ steps, command, app, work }, use) {
  const pid = readFileSync(join(app, "../app.pid"), "utf8").match(/\d+/)[0],
    { zoom = 1 } = JSON.parse(readFileSync(join(app, "settings.json"), "utf8")),
    mover = spawn(...pointerFor(pid), { stdio: ["pipe", "pipe", "inherit"] });
  // One that ends has to be heard too, or this would wait for good and the window would stay open.
  const ended = new Promise((_, fail) => {
    for (const from of [mover, mover.stdin]) from.once("error", fail);
    mover.once("exit", () => fail(new Error("the pointer's script ended")));
  });
  ended.catch(() => {});
  const heard = async (most = 30_000) => {
      let late;
      const never = new Promise((_, fail) => {
        late = setTimeout(
          () => fail(new NoAnswer(`the pointer's script said nothing in ${most / 1000} seconds`)),
          most,
        );
      });
      try {
        return await Promise.race([ended, never, new Promise((done) => mover.stdout.once("data", done))]);
      } finally {
        clearTimeout(late);
      }
    },
    say = (line) => {
      const done = heard();
      mover.stdin.write(`${line}\n`);
      return done;
    },
    to = (x, y, how = "") => say(`${how}${Math.round(x * zoom)} ${Math.round(y * zoom)}`);
  try {
    await heard(90_000); // It compiles first, which takes long on a full PC.
    command("space.select", "--index", "1");
    command("tab.new", "--mod", "tc-docs", "--name", "Docs");
    return await use(
      sweeper({ steps, say, to, zoom, save: (name) => rewrite(join(work, "home/docs", name, "plan.md")) }),
      { say, zoom },
    );
  } finally {
    mover.stdin.end();
    mover.kill();
  }
}
// As a session does to a doc you've read: a word more in every third point, and a new paragraph in every fourth part.
let saves = 0;
export function changed(text, n) {
  let points = 0,
    parts = 0;
  return text
    .replace(/^- \*\*.*$/gm, (line) => (points++ % 3 ? line : `${line} It now says so ${n} times.`))
    .replace(/^## .*$/gm, (line) => (parts++ % 4 ? line : `${line}\n\nThis paragraph is new, for the ${n}. time.`));
}
const rewrite = (file) => writeFileSync(file, changed(readFileSync(file, "utf8"), ++saves));
export function sweeper({ steps, say, to, zoom, rest = sleep, save }) {
  const within = ([from, end], share) => from + (end - from) * (0.5 + 0.5 * Math.sin(share));
  let was = null; // The panel it stands beside.
  // On another page than it's about, its times would say nothing.
  const go = async ({ name }, list) => {
    for (const step of list) {
      if (step.what === "save") {
        save(...step.args);
        await rest(3000); // Until the list has read it again.
        continue;
      }
      const [did] = await steps([{ ...step, name }]);
      if (did.never) throw new NoAnswer(`${name}: ${askedFor(step)} never showed, since its draw was cut off`, did);
    }
  };
  return {
    first: async (one) => {
      const { beside = null, first = [] } = one;
      await go(one, goTo(beside, was));
      was = beside;
      await go(one, first);
    },
    last: (one) => go(one, one.last ?? []),
    once: async ({ name, x, y, down = false, wheel = false, types, presses, of, after }) => {
      if (presses) {
        await say("active");
        const each = [];
        let previous, heading, open;
        for (const spot of presses) {
          const target = typeof spot === "string" ? spot : null,
            working = target === "working",
            activity = target === "activity",
            sidebar = working || activity ? null : target,
            state = working ? "working" : "opened",
            stepFor = (wait) => ({ name, what: "rest", wait, whole: true, atOnce: true, working, activity, sidebar });
          if (target !== previous) {
            // A window that just opened stands still by itself for some seconds, with nothing pressed.
            let ready;
            for (let i = 0; i < 10; i++) {
              if (target) await to(2 + i, 2); // A move reports the heading's box, wherever the pointer is.
              [ready] = await steps([stepFor(500)]);
              if (ready.freeze <= ONCE && (!target || ready.box)) break;
            }
            if (target && !ready.box)
              throw new NoAnswer(
                `${name}: the ${activity ? "Activity row" : sidebar === "spaces" ? "Spaces heading" : "Working heading"} never showed`,
              );
            const { x: left, y: top, width, height } = ready.box ?? {};
            heading = target && [(left + width / 2) / zoom, (top + height / 2) / zoom];
            open = ready[state];
            previous = target;
          }
          const [px, py] = heading || spot;
          await to(px, py);
          await rest(120); // What it lights up is no part of the press.
          const counting = steps([stepFor(PRESS_MS)]);
          await rest(PRESS_MS / 3); // The window looks for a step ten times a second.
          await to(px, py, "down ");
          await rest(60);
          await to(px, py, "up ");
          const [step] = await counting;
          // Background draws alone used to count as a hit even on empty space.
          each.push(target && (step[state] === open || (sidebar && typeof step[state] !== "boolean")) ? null : step);
          open = step[state];
        }
        return pressedIn(each, of);
      }
      if (types) {
        const typed = await steps(TYPED.map((words) => ({ name, what: types, args: [words], mod: of[0] })));
        if (after) await steps([{ ...after, name }]);
        return typedIn(typed);
      }
      await say("active");
      if (down) await to(within(x, 0), within(y, 0), "down ");
      // It counts at once, since a step waits for the panels to go still first, and they don't while the pointer moves.
      let over = false;
      const spot = wheel && [x, y].map((range) => Math.round(within(range, 0) * zoom)).join(" ");
      const counting = steps([{ name, what: "rest", wait: SWEEP_MS, whole: true, atOnce: true }]).finally(() => {
        over = true;
      });
      const moving = (async () => {
        for (let n = 0; !over; n++) {
          await to(within(x, n / 9), within(y, n / 23));
          if (wheel && n % 4 === 0) await say(`wheel ${spot} ${n % 240 < 120 ? -1 : 1}`);
          await sleep(10);
        }
      })();
      const [[got]] = await Promise.all([counting, moving]);
      if (down) await to(within(x, 0), within(y, 0), "up ");
      return got;
    },
  };
}
const git = (...args) => execFileSync("git", args, { cwd: here, encoding: "utf8", windowsHide: true }).trim();
// The commit where this branch left main, or null where there's none or nothing here differs from it. Asked before the first
// window opens, since a rebase or a push while it runs moves that.
function startedAt() {
  try {
    const base = git("merge-base", "HEAD", "origin/main");
    return git("diff", "--name-only", base, "--", ".") ? base : null;
  } catch {
    return null;
  }
}
// The herdr-app folder as it was at a commit.
function codeAt(commit, work) {
  const to = join(work, "main");
  mkdirSync(to);
  git("-C", "..", "archive", "-o", join(to, "main.tar"), commit, "herdr-app");
  execFileSync("tar", ["-xf", "main.tar"], { cwd: to, windowsHide: true }); // GNU tar takes C: in a path for a computer's name.
  return join(to, "herdr-app");
}
// One word typed a letter at a time, as one try: every draw it took, whichever letter's.
const TYPED = ["i", "in", "inv", "invo", "invoi", "invoice"];
export function typedIn(steps) {
  const panels = {};
  for (const step of steps)
    for (const [name, one] of Object.entries(step.panels)) {
      const all = (panels[name] ??= { draws: 0, ms: 0, longest: 0, cut: 0, all: [] });
      all.all.push(...one.all);
      for (const key of ["draws", "ms", "cut"]) all[key] += one[key];
      all.longest = Math.max(all.longest, one.longest);
    }
  // A letter whose draw was cut off never shows, and counts for what it is.
  return { panels, moved: steps.some(({ never, cut }) => never && !cut) ? 0 : ARRIVED, typed: true };
}
// Presses, one after another, as one try: how long the window stood still at each, or null when the target didn't change or none of its panels drew.
const PRESS_MS = 750;
export function pressedIn(steps, of) {
  return {
    moved: ARRIVED,
    each: steps.map((step) => {
      if (!step) return null;
      const { panels, freeze } = step;
      const its = of.map((panel) => panels[panel]).filter(Boolean);
      return its.length ? { ms: freeze, cut: its.some(({ cut }) => cut) } : null;
    }),
  };
}
// Each sweep in turn, and those over the limit again with what this started from (`older`) in the window, and then with this once more if it
// still looks worse, since how busy the computer is changes in between. `out` is a line for each, and `stopped` the step that got no
// answer, if one did: what isn't timed by then stays out. `left` are the panels that are still main's. `tell` gets each line as soon as
// it's known, so a run that's stopped from outside has said what it had.
export async function inTurns({ sweeps, sweep, swap, code, older, tell = () => {} }) {
  // Another try only when one was over: a busy computer can make a draw look long, never short.
  // One that never got to the window, which was still busy opening, isn't one of them.
  let at = null; // The screen that's being timed.
  const triesOf = async (one) => {
      const tries = [];
      at = one.name;
      await sweep.first(one);
      do tries.push(await sweep.once(one));
      while (tries.length < 2 * TRIES && tries.filter(got).length < TRIES && sweepOf(one, tries).over);
      await sweep.last(one);
      return tries;
    },
    out = [],
    modOf = ({ one }) => one.of[0].split(" ")[0];
  let mains = []; // The panels that are main's in the window.
  const put = async (from, mods) => {
    await swap(from, mods);
    mains = from === older ? mods : [];
  };
  try {
    for (const one of sweeps) {
      const tries = await triesOf(one);
      out.push({ one, tries, ...sweepOf(one, tries) });
      tell(out.at(-1).says);
    }
    const again = older ? out.filter((its) => its.over && existsSync(join(older, "mods", modOf(its), "main.js"))) : [];
    if (!again.length) return { out };
    console.log(`Over the limit, so again with main's in the window: ${again.map(({ one }) => one.name).join(", ")}`);
    const mods = [...new Set(again.map(modOf))];
    await put(older, mods);
    for (const one of again) {
      one.theirs = await triesOf(one.one);
      Object.assign(one, beside(one.one, one.tries, one.theirs));
      tell(one.says);
    }
    const worse = again.filter(({ over }) => over);
    if (!worse.length) return { out, left: mods };
    await put(code, mods);
    console.log(`Still worse than main's, so once more: ${worse.map(({ one }) => one.name).join(", ")}`);
    for (const one of worse) {
      Object.assign(one, beside(one.one, [...one.tries, ...(await triesOf(one.one))], one.theirs));
      tell(one.says);
    }
    return { out };
  } catch (error) {
    const says = stoppedBy(error);
    return {
      out,
      stopped: `${at && !says.startsWith(at) ? `${at}: ` : ""}${says}${mains.length ? WITH_MAIN : ""}`,
    };
  }
}
// Those in one window. `talks` adds what sessions at work cost (`talk`, below).
export async function pointer({ sweeps = SWEEPS, code, main, talks = false, tell = () => {} } = {}) {
  const base = main || code ? null : startedAt();
  return measure({
    times: 1,
    build: (home, times) => build(home, times, { asks: false }), // The confetti lies there while nothing asks for you.
    busy: true,
    first: { "tc-side": LIES },
    code,
    before: (work) => {
      console.log("This code is copied, so you can go on with it, or rebase, while this waits for its turn and runs.");
      return main ?? (base && codeAt(base, work));
    },
    scenes: async (its) => {
      const { other: older } = its,
        mine = code ?? here,
        timed = await sweeping(its, (sweep) =>
          inTurns({ sweeps, sweep, swap: its.swap, code: mine, older, tell }),
        ).catch((error) => ({ out: [], stopped: stoppedBy(error) }));
      if (timed.stopped || !talks) return timed;
      const talked = await talking(its, mine, older, timed.left);
      for (const { says } of talked.out) tell(says);
      return { ...talked, out: [...timed.out, ...talked.out] };
    },
  });
}
// The same for what sessions at work cost: what's there by the time it stops, if it does. `left` are panels that are main's still.
export async function talking(its, code, older, left) {
  const mine = [],
    theirs = [],
    again = [],
    lines = () => mine.map((one, i) => talkOf(leastOf(one, again[i]), theirs[i])),
    isOver = () => lines().some(({ over }) => over);
  let isMain = Boolean(left);
  try {
    if (left) await its.swap(code, left);
    isMain = false;
    await talk(its, mine);
    if (!older || !isOver()) return { out: lines() };
    console.log("Sessions at work is over the limit, so again with main's in the window");
    const mods = [
      ...new Set(mine.flatMap(({ panels = {} }) => Object.keys(panels).map((panel) => panel.split(" ")[0]))),
    ].filter((mod) => existsSync(join(older, "mods", mod, "main.js")));
    await its.swap(older, mods);
    isMain = true;
    await talk(its, theirs);
    if (!isOver()) return { out: lines() };
    await its.swap(code, mods);
    isMain = false;
    await talk(its, again);
    return { out: lines() };
  } catch (error) {
    return { out: lines(), stopped: `Sessions at work: ${stoppedBy(error)}${isMain ? WITH_MAIN : ""}` };
  }
}
// What a sweep's line says, and whether it's too much. Only the panels under the pointer count, since what the others do has nothing to do
// with it. A panel's `usual` is what three of four of its draws stay within, and that's held to a frame: on a full PC (2026-12-24) the same
// code's stayed the same from one try to the next, like 12, 12 and 12, where its longest draw went from 28 to 47. So a single long one
// counts from ONCE on, and two or more past a frame once they're more than LATE of them. Both are the best try's, since anything else on the computer can make one long, and how often a panel is drawn
// whole the worst's. A try the pointer never got to says nothing.
const got = ({ moved }) => moved >= ARRIVED;
const usualOf = ({ all }) => all.toSorted((a, b) => a - b)[Math.ceil(all.length * 0.75) - 1] ?? 0;
const lateOf = ({ all }) => {
  const late = all.filter((ms) => ms > FRAME).length;
  return late > 1 ? late / all.length : 0;
};
// What presses say: how long the window stood still at the slowest of them, each by its own best try, since each can be of another page or
// button, and one long time can be the computer's doing. Under 34ms the probe sees nothing. It has all of what a press costs: Herdr lays the
// whole window out at each, twice.
function pressesOf(name, tries) {
  const cost = ({ ms, cut }) => (cut ? Infinity : ms),
    each = tries[0].each.map(
      (_, i) =>
        tries
          .map((one) => one.each[i])
          .filter(Boolean)
          .toSorted((a, b) => cost(a) - cost(b))[0],
    ),
    missed = each.findIndex((one) => !one);
  if (missed >= 0) return { over: true, says: `MISS  ${name.padEnd(28)} press ${missed + 1} hit nothing that draws` };
  const longest = Math.max(...each.map(({ ms }) => ms)),
    cut = each.some((one) => one.cut),
    over = cut || longest > ONCE;
  return {
    over,
    usual: 0,
    late: 0,
    whole: 0,
    longest,
    cut,
    says: `${over ? "OVER" : "ok  "}  ${name.padEnd(28)} the slowest press has the window stand still for ${longest ? `${longest}ms` : "under 34ms"} (at most ${ONCE}); each: ${each.map(({ ms }) => ms || "<34").join(", ")}${cut ? "; one draw cut off" : ""}`,
  };
}
const slowness = ({ usual, longest, late, cut }) =>
  cut ? Infinity : Math.max(usual / FRAME, longest / ONCE, late > LATE ? 1.01 : 0); // Late ones make it too much, not worse than another.
export function sweepOf({ name, of, types, presses, whole: most = types ? Infinity : WHOLE }, tries) {
  if (presses) return pressesOf(name, tries);
  const all = tries.filter(got).map(({ panels }) => {
    const its = Object.entries(panels)
        .filter(([panel]) => of.includes(panel))
        .map(([panel, one]) => ({ panel, ...one, usual: usualOf(one), late: lateOf(one) })),
      top = its.toSorted((a, b) => slowness(b) - slowness(a))[0] ?? {
        panel: "nothing",
        usual: 0,
        longest: 0,
        late: 0,
        cut: 0,
      },
      sum = (key, those = its) => those.reduce((all, one) => all + one[key], 0) / (SWEEP_MS / 1000);
    return {
      ...top,
      whole: sum(
        "draws",
        its.filter(({ panel }) => !panel.endsWith(" rows")),
      ),
      ms: sum("ms"),
    };
  });
  if (!all.length) return { over: true, says: `MISS  ${name.padEnd(28)} the pointer never got to the window` };
  const best = all.sort((a, b) => slowness(a) - slowness(b))[0],
    whole = Math.max(...all.map((one) => one.whole)),
    over = slowness(best) > 1 || whole > most;
  return {
    over,
    usual: best.usual,
    longest: best.longest,
    late: best.late,
    cut: Boolean(best.cut),
    whole,
    says: `${over ? "OVER" : "ok  "}  ${name.padEnd(28)} most draws within ${best.usual}ms (${best.panel}, at most ${FRAME}), ${Math.round(best.late * 100)}% over that, the longest ${best.longest}ms (at most ${ONCE})${best.cut ? ", one cut off" : ""}${types ? "" : `; drawn whole ${whole.toFixed(1)} times a second (at most ${most}); ${Math.round(best.ms)}ms a second in all`}`,
  };
}
// The same beside what the change started from, both timed in turns: over only for what's worse than that, by more than two runs of
// the same code differ. Where that one is over as well, the change isn't why. Each panel is held to the same one of main's, or one
// that was slow already would hide another that just got slow.
const DIFFERS = 1.25;
export function beside(one, tries, mains) {
  const mine = sweepOf(one, tries),
    { types, whole: most = types ? Infinity : WHOLE } = one;
  if (!mine.over || mine.longest === undefined || sweepOf(one, mains).longest === undefined) return mine;
  const past = (mine, main, limit) => mine > limit && (main <= limit || mine > main * DIFFERS),
    isWorse = (its, main) =>
      past(its.usual, main.usual, FRAME) ||
      past(its.longest, main.longest, ONCE) ||
      // A full PC makes some late in the same code, up to one in seven more in one try than in the next.
      (its.late > LATE && its.late > main.late + 0.15) ||
      (its.cut && !main.cut) ||
      past(its.whole, main.whole, most);
  // And all of them together last, since two that take turns at being slow each have a good try.
  const over = [...one.of.map((panel) => [panel]), one.of]
      .map((of) => [tries, mains].map((all) => sweepOf({ ...one, whole: most, of }, all)))
      .filter(([its]) => its.over),
    worse = over.find(([its, main]) => isWorse(its, main));
  const [its, main] = worse ?? over.find(([, main]) => main.over) ?? over[0],
    says = `${its.says}; main's: ${one.presses ? `${main.longest}ms` : `${main.usual}ms, the longest ${main.longest}ms, whole ${main.whole.toFixed(1)} times a second`}`;
  if (worse) return { ...its, says };
  return main.over
    ? { ...its, over: false, asMain: true, says: says.replace("OVER", "main") }
    : { ...its, over: false, says: says.replace("OVER", "ok  ") };
}

// ---- what installs leave behind

// Herdr's engine keeps the code of every load, and has 256 MB for all panels. Past about 171 in use it stops collecting rubbish, and then
// every panel can fail at once, as on 2026-12-24. So an install of a shared file, which loads each panel again, may leave this much.
const INSTALLS = 2, // With my amounts of data the third or fourth has the engine swapped for a new one, which can't be compared (12/26).
  KEPT_MB = 18; // It was 15 on that day, nearly all of it the code itself.
// Herdr refuses the 1025th thing all panels wait for, and a panel that starts then doesn't come up. They wait for about 150 at rest here,
// and for this many at most while they start. It was 425 on 12/24, when a slow disk was enough to fill it, and is 214 since.
const WAITS = 300,
  LEFT = 10; // And this many more for good after each install. None is what it was, and a refresh can be under way.
async function openDocs({ steps, command }) {
  command("space.select", "--index", "1");
  command("tab.new", "--mod", "tc-docs", "--name", "Docs");
  const [{ never }] = await steps([{ name: "The list of docs", what: "run", args: ["tc-docs.press=home"], key: null }]);
  if (never) throw new NoAnswer("the list of docs never showed, since its draw was cut off");
}

// Reads between pieces counted toward the 500 ms limit. Docs can recover and status can forget the failure
// before the list draws, so check the first load of every panel in the log too.
export async function coldStart(scene) {
  await openDocs(scene);
  // Include the known engine error without copying arbitrary script output from the log.
  const failed = readFileSync(join(scene.app, "../app.log"), "utf8").match(
    /mod tc-\S+ failed to load(?:: Error blocking on a promise resulted in a dead lock)?/,
  );
  if (failed) throw new NoAnswer(failed[0]);
}

async function installs({ steps, command, updateLook }, out) {
  await openDocs({ steps, command });
  const held = async () => {
    const [memory, waits] = await steps([
      { name: "", what: "memory" },
      { name: "", what: "waits" },
    ]);
    return { ...memory, waits };
  };
  out.push(await held());
  for (let i = 0; i < INSTALLS; i++) {
    updateLook(i);
    await sleep(6000);
  }
  // The copies before keep their docs until they've been quiet for ten seconds (tc-docs/store.js), up to 28 MB that isn't left for good.
  await sleep(8000);
  out.push(await held());
}
// What it says of the two, and whether that's too much. Only one engine can be compared with itself.
export function installsOf([from, to]) {
  if (from.mb === null || to.mb === null || from.engine !== to.engine)
    return { over: true, says: "OVER  the engine filled up on the way" };
  if (to.updates !== INSTALLS) return { over: true, says: `OVER  only ${to.updates} of ${INSTALLS} updates loaded` };
  const each = (to.mb - from.mb) / INSTALLS,
    over = each > KEPT_MB;
  return {
    over,
    says: `${over ? "OVER" : "ok  "}  each install of a shared file keeps ${each.toFixed(1)} MB (at most ${KEPT_MB}); ${from.mb} MB in use before, ${to.mb} after ${INSTALLS}`,
  };
}
// The same for what our panels wait for.
export function waitsOf([{ waits: from }, { waits: to }]) {
  // Nobody asked a new engine to keep the most, so it says none.
  if (to.most === undefined)
    return { over: true, says: "OVER  Herdr started a fresh engine on the way, as it does when there's little room" };
  const over = to.most > WAITS || to.now - from.now > LEFT * INSTALLS;
  return {
    over,
    says: `${over ? "OVER" : "ok  "}  our panels wait for ${to.most} things at most as they start (at most ${WAITS}; Herdr refuses 1025); ${from.now} before, ${to.now} after ${INSTALLS}`,
  };
}

// ---- the same work again and again

// The first rounds fill what's kept on purpose, like the docs that were read. After those the least of a few rounds is compared with the least of
// the last few, since memory goes up and down by itself.
const ROUNDS = 12,
  FEW = 4,
  WARM = 4;
// How much the least may be up from the one few to the other. A run with nothing wrong was up by 0, 0, 3, 8 and 0 (12/31).
// The engine counts in steps of 4 MB. Our panels ask for a fresh one once 40 MB doesn't fit (shared/fresh-engine.js), which a busy moment
// reaches at about 140, so a leak of 2 MB a minute already cuts the run short. With more than one step here it would hardly be named.
export const MAY_GROW = {
  engine: { most: 4, says: "MB the panels hold" },
  waits: { most: 5, says: "things the panels wait for" },
  memory: { most: 25, says: "MB of the window with its Herdr" },
  handles: { most: 40, says: "handles they have open" },
  programs: { most: 1, says: "programs they run" },
};
// The window, its Herdr and all that runs in them, which carry the name of that Herdr.
async function programsOf(core) {
  const own = (await programsNow()).filter(({ marks }) => marks?.HC_SESSION === core),
    // Not the shells of the made-up agents, which say nothing of the window, nor what's over in a moment.
    ours = own.filter(({ name }) => /^(herdr|hc|openconsole)/i.test(name));
  if (process.platform !== "win32")
    return { programs: own.length, memory: ours.reduce((sum, { bytes }) => sum + bytes, 0) / 2 ** 20, handles: null };
  const ids = ours.map(({ pid }) => pid).join(","),
    said = await new Promise((done, fail) =>
      execFile(
        "powershell.exe",
        [
          "-NoProfile",
          "-NonInteractive",
          "-Command",
          `Get-Process -Id ${ids} -ErrorAction SilentlyContinue | Measure-Object PrivateMemorySize64,HandleCount -Sum | ForEach-Object Sum`,
        ],
        { encoding: "utf8", timeout: 20_000, windowsHide: true },
        (error, out) => (error ? fail(error) : done(out)),
      ),
    ),
    [bytes, handles] = said.trim().split(/\s+/).map(Number);
  return { programs: own.length, memory: bytes / 2 ** 20, handles };
}
async function workAgain({ app, steps, command }, out) {
  const core = readFileSync(join(app, "../core"), "utf8").trim(),
    round = STEPS.filter(({ what }) => what !== "rest");
  command("space.select", "--index", "1");
  command("tab.new", "--mod", "tc-docs", "--name", "Docs");
  for (let i = 0; i < ROUNDS; i++) {
    await steps(round);
    command("layout.select", "--stack", "panel-body", "--child", "changes");
    await steps(BESIDE);
    command("layout.hide", "--id", "panel");
    command("space.select", "--index", "1");
    command("tab.new");
    await sleep(1500);
    command("tab.close");
    // Closed docs are let go of ten seconds after they went quiet (tc-docs/store.js), and a program that was asked something is over by then.
    await sleep(12_000);
    const [memory, waits] = await steps([
      { name: "", what: "memory" },
      { name: "", what: "waits" },
    ]);
    out.push({ engine: memory.mb, which: memory.engine, waits: waits.now, ...(await programsOf(core)) });
    console.log(JSON.stringify(out.at(-1)));
  }
}
// What a run that was cut short says of the panels' memory, since a leak that fills the engine stops it too.
export function climbOf(rounds) {
  if (rounds.length < 2) return "";
  const fresh = rounds[0].which !== rounds.at(-1).which;
  return `. The panels held ${rounds[0].engine} MB after the first round and at most ${Math.max(...rounds.slice(1).map(({ engine }) => engine))} later${fresh ? ", and they got a fresh engine" : ""}`;
}
export function againOf(rounds) {
  const last = rounds.at(-1)?.which,
    least = (some, what) => Math.min(...some.map((one) => one[what] ?? Infinity));
  return Object.entries(MAY_GROW).flatMap(([what, { most, says }]) => {
    // Herdr swaps the panels' engine for a new one as it fills, and only one can be compared with itself.
    const its = rounds.slice(WARM).filter((one) => !["engine", "waits"].includes(what) || one.which === last);
    if (its.every((one) => one[what] === null)) return [];
    const [from, to] = [its.slice(0, FEW), its.slice(-FEW)].map((some) => Math.round(least(some, what))),
      over = its.length < 2 * FEW || !(to - from <= most);
    return [
      {
        over,
        says: `${over ? "OVER" : "ok  "}  ${says}: ${from} in rounds ${WARM + 1} to ${WARM + FEW}, ${to} in the last ${FEW} (at most ${most} more)${its.length < 2 * FEW ? ". The panels' engine was replaced on the way, so run it again" : ""}`,
      },
    ];
  });
}

// ---- what the sessions say

// Each change was 60ms of drawing until 2026-12-24, since every panel drew itself for it, and with nine sessions one comes every second or
// two. Now only what shows it does (shared/lists.js).
const TALK_MS = 8000,
  EVERY_MS = 400,
  A_LINE_EVERY_MS = 2000, // The panels look for one each second or so.
  A_CHANGE_MS = 25,
  A_NOTE = "a note that no panel shows",
  A_LINE = "one line in the activity log",
  A_SECOND = "a second with nothing new",
  // By what is timed: at most how long, and how the line starts. The rest is a change to something the sessions say.
  OTHERS = {
    [A_NOTE]: { limit: 45, says: "a note that no panel shows" }, // Herdr itself has every panel draw for it, up to 0.1.21: 30ms on 12/25/2026, and 55 before.
    [A_LINE]: { limit: 100, says: "a line written to the activity log" },
    [A_SECOND]: { limit: 60, says: "a second with nothing new" },
  },
  // What a change may leave in memory. The engine frees what nothing holds at once, but not things that hold each other, like a function
  // made in a draw that calls itself: those stay until it clears, which stands the window still for 50ms or more. On 12/25 a draw left all it
  // had read of every session that way, and the engine cleared twice a minute.
  A_CHANGE_KB = 40;
// Makes a change `every` so many ms, as often as fits in the step: one more as that ends would count, and draw too late to be timed.
export async function sayInStep(says, every, isOver, { for: ms = TALK_MS, pause = sleep } = {}) {
  let times = 0;
  for (; !isOver() && times < Math.floor(ms / every); times++) {
    await says(times);
    await pause(every);
  }
  return times;
}
async function talk({ app, work, steps, command }, results) {
  const hc = coreOf(dirname(app)),
    { terminals } = JSON.parse(await hc("ls", "--json"));
  const whileThey = async (name, says, does = { what: "rest" }, every = EVERY_MS) => {
    let over = false;
    await steps([{ name, what: "left" }]);
    // Together, or one that fails while the other goes on would end this with the window still open.
    const [[step], times] = await Promise.all([
      steps([{ name, ...does, wait: TALK_MS, whole: true, atOnce: true }]).finally(() => {
        over = true;
      }),
      sayInStep(says, every, () => over),
    ]);
    const [{ left }] = await steps([{ name, what: "left", args: ["last"] }]);
    results.push({
      ...step,
      times: name === A_SECOND ? TALK_MS / 1000 : (step.notes ?? times),
      left: step.clears.length ? null : left,
    });
  };
  await steps([{ name: "Settling", what: "rest", wait: 12000, whole: true }]);
  await whileThey(
    A_LINE,
    (i) => {
      const at = new Date(),
        line = {
          id: `end-line-${i}`,
          closed: true,
          by: `helper-${i}`,
          session: `line-${i}`,
          title: said(9, i),
          more: said(40, i),
          began: at,
          at,
        };
      appendFileSync(join(work, "home", ACTIVITY_DIR, dayFile(dayOf(at))), `${JSON.stringify(line)}\n`);
    },
    undefined,
    A_LINE_EVERY_MS,
  );
  await whileThey("how full a session is", (i) =>
    hc("label", terminals[i % terminals.length].address, `ctx=${10 + (i % 60)}% ${i}K/400K`),
  );
  // What a session does it prints itself, so this is one more session.
  const says = `let i = 0; setInterval(() => process.stdout.write("\\x1b]7501;state=working:app=claude-code:msg=" + Buffer.from("Step " + i++).toString("base64") + "\\x1b\\\\"), ${EVERY_MS})`;
  const one = JSON.parse(
    await hc("run", "--bg", "--json", "--no-notify", "--no-parent", "--", process.execPath, "-e", says),
  );
  await steps([{ name: "Settling", what: "rest", wait: 3000, whole: true }]);
  await whileThey("what a session does", () => {});
  await hc("kill", one.address); // Or it would go on in the next one's time.
  await steps([{ name: "Settling", what: "rest", wait: 3000, whole: true }]);
  // Nothing of ours shows it, and until 2026-12-31 Herdr drew every panel at each step (shared/focus.js).
  command("space.select", "--index", "1");
  await steps([{ name: "Settling", what: "rest", wait: 3000, whole: true }]);
  await whileThey("what's selected in a terminal", (i) =>
    command("terminal.select", "--at", '{"row":0,"col":0}', "--to", JSON.stringify({ row: 0, col: 1 + (i % 20) })),
  );
  await whileThey(A_NOTE, () => {}, { what: "notes", args: [EVERY_MS] });
  // Last, since a window that opened 12 seconds ago is still reading the activity log for the first time. On 12/26 that made it 108ms where the
  // same second later in the same window took 32 and 25.
  await steps([{ name: "Settling", what: "rest", wait: 3000, whole: true }]);
  await whileThey(A_SECOND, () => {}, { what: "stands" });
}
// The better of two runs, for how long the panels drew and for what they left, each by itself.
export const leastOf = (a, b) => {
  if (!b) return a;
  const lefts = [a, b].filter(({ left }) => left !== null).sort((x, y) => x.left / x.times - y.left / y.times),
    fast = b.drawing / b.times < a.drawing / a.times ? b : a;
  return lefts.length ? { ...fast, left: (lefts[0].left / lefts[0].times) * fast.times } : fast;
};
// Beside `main`'s, over is only what's worse than that, as for the pointer (`beside`).
export function talkOf({ name, drawing, times, panels = {}, left = null }, main) {
  // The row of docs draws for each, so a run in which nothing did has measured nothing.
  const each = drawing / times,
    theirs = main && main.drawing / main.times,
    { limit, says } = OTHERS[name] ?? { limit: A_CHANGE_MS, says: `a change to ${name}` },
    much = !(each > 0 && each <= limit),
    // Null where the engine cleared meanwhile.
    kbOf = (one) => (typeof one?.left === "number" && one.times ? one.left / one.times / 1024 : null),
    leaves = kbOf({ left, times }),
    theirKb = kbOf(main),
    piles = leaves > A_CHANGE_KB,
    over =
      (much && !(each > 0 && theirs > limit && each <= theirs * DIFFERS)) ||
      (piles && !(theirKb > A_CHANGE_KB && leaves <= theirKb * DIFFERS)),
    asMain = !over && (much || piles),
    most = Object.entries(panels)
      .sort(([, a], [, b]) => b.ms - a.ms)
      .slice(0, 3)
      .map(([panel, { draws, ms }]) => `${panel} ${ms}ms in ${draws}`);
  return {
    over,
    asMain,
    says: `${over ? "OVER" : asMain ? "main" : "ok  "}  ${says} has our panels ${name === A_SECOND ? "at work" : "draw"} for ${each.toFixed(1)}ms (at most ${limit})${leaves === null ? "" : ` and leaves ${Math.round(leaves)} KB in memory until the engine clears (at most ${A_CHANGE_KB})`}; ${most.length ? `most went to ${most.join(", ")}` : "none of them drew, so this says nothing: run it again"}${main ? `; main's: ${theirs.toFixed(1)}ms${theirKb === null ? "" : `, ${Math.round(theirKb)} KB`}` : ""}`,
  };
}

// Each panel that had a draw cut off, with the steps it was at, or came before: none is what it has to be.
const cutsOf = ({ name, panels = {}, before = {} }) => [
  ...Object.entries(before).map(([panel, cut]) => [panel, `before ${name} (${cut})`]),
  ...Object.entries(panels).flatMap(([panel, { cut }]) => (cut ? [[panel, `${name} (${cut})`]] : [])),
];
const anyCut = (step) => cutsOf(step).length > 0;
export const cutOff = (results) => {
  const by = new Map();
  for (const [panel, says] of results.flat().flatMap(cutsOf)) by.set(panel, [...(by.get(panel) ?? []), says]);
  return by.size
    ? [...by].map(([panel, steps]) => `CUT OFF: ${panel}, at ${steps.join(", ")}`).join("\n")
    : "No panel had a draw cut off.";
};
// The steps that never showed what they were for: the press didn't get there, or nothing came of it.
export const neverShown = (results) => {
  const names = results.flat().flatMap(({ name, never }) => (never ? [name] : []));
  return names.length ? `NEVER SHOWN: ${names.join(", ")}` : null;
};
// How often the engine cleared its memory in the middle of a draw: none is what it has to be, since that gets any draw cut off.
export function clearedIn(results) {
  const all = results.flat().flatMap(({ clears = [] }) => clears),
    inside = all.filter((one) => one.inside);
  return `The engine cleared its memory ${all.length} times, ${inside.length} in the middle of a draw${inside.length ? ` (${inside.map((one) => `${one.inside}, ${one.ms}ms`).join("; ")})` : ""}.`;
}
// How much of the processor was in use since `then`, by anything.
const ticks = () =>
  cpus().map(({ times: { idle, ...busy } }) => [idle, Object.values(busy).reduce((sum, ms) => sum + ms, 0)]);
const busySince = (then) => {
  const [idle, busy] = [0, 1].map((k) => ticks().reduce((sum, one, i) => sum + one[k] - then[i][k], 0));
  return Math.round((100 * busy) / (busy + idle));
};

const COLUMNS = ["shown", "still", "freeze", "drawing", "longest", "cut"];
export function tableOf(sizes, results) {
  const names = [...new Set(results.flat().map((one) => one.name))],
    cell = (one) => (one ? COLUMNS.map((name) => `${one[name] ?? "-"}`.padStart(8)).join("") : "");
  const head = `${"".padEnd(38)}${sizes.map((size) => `| ${`${size}x`.padEnd(COLUMNS.length * 8)} `).join("")}`,
    under = `${"in ms".padEnd(38)}${sizes.map(() => `| ${COLUMNS.map((name) => name.padStart(8)).join("")} `).join("")}`;
  return [
    head,
    under,
    ...names.map(
      (name) =>
        `${name.padEnd(38)}${results.map((all) => `| ${cell(all.find((one) => one.name === name)).padEnd(COLUMNS.length * 8)} `).join("")}`,
    ),
  ].join("\n");
}

if (process.argv[1] && basename(process.argv[1]) === "stress.mjs") {
  const args = process.argv.slice(2),
    taken = (flag) => (args.includes(flag) ? args.splice(args.indexOf(flag), 2)[1] : undefined),
    json = taken("--json"),
    code = taken("--code"),
    asksOnly = args.includes("--only"),
    only = taken("--only"),
    flags = args.filter((arg) => arg.startsWith("--")),
    sizes = args.filter((arg) => !arg.startsWith("--")).map(Number),
    results = [];
  if (
    sizes.some((size) => !(size >= 1)) ||
    (asksOnly &&
      (!only || only.startsWith("--") || sizes.length || json || flags.some((flag) => flag !== "--pointer"))) ||
    flags.some((flag) => !["--keep", "--pointer", "--installs", "--talk", "--again", "--starts"].includes(flag)) ||
    (flags.includes("--starts") && process.argv.length !== 3)
  ) {
    console.error(
      "usage: node herdr-app/stress.mjs [--only <screens or panels>]\n       node herdr-app/stress.mjs <size...> [--code <herdr-app folder>] [--keep] [--json <file>]\n       node herdr-app/stress.mjs --pointer [--code <herdr-app folder>]\n       node herdr-app/stress.mjs --installs [--code <herdr-app folder>]\n       node herdr-app/stress.mjs --starts\n       node herdr-app/stress.mjs --talk [--code <herdr-app folder>]\n       node herdr-app/stress.mjs --again [--code <herdr-app folder>]",
    );
    process.exit(2);
  }
  // What was timed before it is no pass either.
  const stop = (says) => {
    console.error(`STOPPED  ${says}. This run was cut short and is no pass.`);
    process.exit(1);
  };
  // One whose window never got as far as its first step stops the same way.
  const measured = (what) => measure(what).catch((error) => stop(stoppedBy(error)));
  // One that fills `out` as it goes.
  const kept = (scene) => async (its) => {
    const out = [];
    try {
      await scene(its, out);
      return { out };
    } catch (error) {
      return { out, stopped: stoppedBy(error) };
    }
  };
  if (flags.includes("--starts")) {
    for (let i = 1; i <= 10; i++) {
      await measured({ times: 1, name: `start${i}`, build, scenes: coldStart });
      console.log(`Docs opened on start ${i} of 10.`);
    }
    process.exit(0);
  }
  if (flags.includes("--installs")) {
    const { out, stopped } = await measured({
      times: 1,
      build,
      scenes: kept(installs),
      code,
      busy: true,
      updates: INSTALLS,
    });
    if (stopped) {
      for (const { mb, waits } of out)
        console.log(`Before the first: ${mb} MB in use, and ${waits.now} things waited for.`);
      stop(stopped);
    }
    const lines = [installsOf(out), waitsOf(out)];
    for (const { says } of lines) console.log(says);
    process.exit(lines.some(({ over }) => over) ? 1 : 0);
  }
  if (flags.includes("--again")) {
    const { out, stopped } = await measured({ times: 1, build, scenes: kept(workAgain), code, busy: true });
    if (stopped) stop(`${stopped}${climbOf(out)}`);
    const lines = againOf(out);
    for (const { says } of lines) console.log(says);
    process.exit(lines.some(({ over }) => over) ? 1 : 0);
  }
  if (flags.includes("--talk")) {
    const { out, stopped } = await measured({ times: 1, build, scenes: kept(talk), code, busy: true }),
      lines = out.map((one) => talkOf(one));
    for (const { says } of lines) console.log(says);
    if (stopped) stop(stopped);
    process.exit(lines.some(({ over }) => over) ? 1 : 0);
  }
  // With nothing asked for, what the change draws, by itself.
  const picks = !sizes.length && !flags.some((flag) => flag !== "--keep") && !code;
  if (picks || asksOnly || flags.includes("--pointer")) {
    const changed = picks ? changedFiles() : null;
    if (picks && !changed) {
      console.error("Git couldn't say what changed here, so nothing was timed. --pointer times every screen.");
      process.exit(2);
    }
    const all = picks ? sweepsFor(changed) : SWEEPS,
      sweeps = only && all.length ? onlyThese(all, only) : all;
    if (!sweeps) {
      console.error(`--only takes a panel, or words of a screen's name: ${all.map(({ name }) => name).join(", ")}.`);
      process.exit(2);
    }
    if (!sweeps.length) {
      console.log(
        "Nothing here to time: no screen that follows the pointer, scrolls or takes typing draws with what you changed.",
      );
      process.exit(0);
    }
    if (!pointerFor(0)) {
      console.error("This doesn't run on a Mac, which asks the person before a program may move the pointer.");
      process.exit(2);
    }
    const talks = picks && !only && talksIn(changed),
      out = all.filter((one) => !sweeps.includes(one)).map(({ name }) => name);
    if (picks && only && talksIn(changed)) out.push("Sessions at work");
    if (picks)
      console.log(
        `Timing what your change draws: ${[...sweeps.map(({ name }) => name), ...(talks ? ["Sessions at work"] : [])].join(", ")}.`,
      );
    const { out: lines, stopped } = await pointer({ sweeps, code, talks, tell: console.log }).catch((error) =>
      stop(stoppedBy(error)),
    );
    if (out.length) console.log(`Not timed, since --only left them out: ${out.join(", ")}.`);
    if (stopped) {
      const rest = sweeps.filter((one) => !lines.some((line) => line.one === one)).map(({ name }) => name);
      if (talks && !lines.some(({ one }) => !one)) rest.push("Sessions at work");
      if (rest.length) console.log(`Not timed, since the run stopped: ${rest.join(", ")}.`);
      if (lines.some(({ over }) => over))
        console.log("A line that opens with OVER and has no times of main's beside it wasn't held against them yet.");
      stop(stopped);
    }
    const over = lines.some((line) => line.over);
    if (lines.some(({ asMain }) => asMain))
      console.log(
        "A line that opens with main is over the limit on main as well, so it isn't this change's. Say so in the close.",
      );
    console.log(
      over
        ? `Draws over ${FRAME}ms are dropped frames, and a line with main's times beside it was timed in the same window with that, so it's the change.`
        : "Nothing timed here is the change's, so it needs no run of main's and no quieter moment: a busy computer only makes a draw longer.",
    );
    process.exit(over ? 1 : 0);
  }
  if (!sizes.length) sizes.push(1, 5); // For --code alone.
  const began = ticks();
  for (const size of sizes) {
    results.push(
      await measured({
        times: size,
        build,
        acts: ACTS,
        scenes: docs,
        code,
        keep: flags.includes("--keep"),
      }),
    );
    if (results.at(-1).stopped) break;
  }
  const { stopped } = results.at(-1);
  if (json) writeFileSync(json, JSON.stringify({ sizes, results, stopped }));
  console.log(
    `${tableOf(sizes, results)}\n\n${[neverShown(results), cutOff(results)].filter(Boolean).join("\n")}\n${clearedIn(results)} The processor was ${busySince(began)}% busy.`,
  );
  if (stopped) stop(stopped);
  if (results.flat().some(anyCut) || neverShown(results)) process.exitCode = 1;
}
