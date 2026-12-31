// A second list of work for the board: whatever a command on this computer prints. It's named in one small file outside the repo,
//
//   ~/.config/tc/board.json     { "name": "Tickets", "command": ["node", "/home/you/bin/tickets.mjs"] }
//
// and prints its columns in their order and its cards, in the shape board-view.js has. With no file nothing here runs and Home is as it was.
// docs/mods.md, "Another list on the board", has all of it with an example.
//
// The command runs in the background as Home comes up and every few minutes while it's there, never in a draw, and straight, with no shell, by
// run-list.mjs, which ends it at the limit with all it started. Its last
// answer is kept and shown with its age. What it prints is only ever shown: `cardsIn` is the one way in, and takes nothing it doesn't know, cuts what's too long,
// leaves out a link that isn't http or https, and none of it goes to an agent or through a shell.
//
// To change it: EVERY_MS is how often it runs, LIMIT_MS how long it may take, and MOST what a board has room for.

import { home } from "herdr";
import { clock, dayAt, daysAgo } from "./shared/format.js";
import { isMissing } from "./shared/open-file.js";
import { helper, readFile } from "./shared/where.js";
import { MARKS } from "./board-view.js";
import { tellOrWrite } from "./shared/tell.js";
import { TICKETS, ticketLinks } from "./shared/tickets.js";

const FILE = ".config/tc/board.json",
  VERSION = 1, // Of what's kept. Another shape of it isn't read.
  LOOKS_MS = 20_000, // How often the file is looked for.
  EVERY_MS = 10 * 60_000,
  BACK_MS = 60_000, // As Home comes up it runs again when its answer is older than this.
  LIMIT_MS = 28_000,
  // A program of ours that hangs is Herdr's to stop, and what it ends partway never says that it's over.
  OVER_MS = LIMIT_MS + 2000,
  LOST_MS = OVER_MS + 5000,
  STEP_MS = 8, // How long an answer is gone through before the window has its turn.
  KEPT = "home.board.said",
  NEXT = "home.board.next",
  NAMED = "home.board.named";
const MOST = {
  cards: 500,
  columns: 12,
  letters: 2_000_000,
  id: 100,
  title: 400,
  note: 1000,
  name: 60,
  number: 24,
  link: 2000,
};

// Words on one line, or null. What steers a terminal or turns the reading direction around isn't words.
const UNSEEN = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu,
  words = (it, most) => {
    if (typeof it !== "string" && typeof it !== "number") return null;
    const said = String(it)
      .slice(0, 4 * most)
      .replace(UNSEEN, " ")
      .replace(/\s+/g, " ")
      .trim();
    return said ? (said.length > most ? `${said.slice(0, most - 1)}…` : said) : null;
  };
const isSaid = (it) => typeof it === "number" || (typeof it === "string" && /\S/.test(it.slice(0, 200)));
const FIRST = Date.UTC(1990, 0),
  timeOf = (it) => {
    const at = typeof it === "number" ? it : typeof it === "string" && it.length < 60 ? Date.parse(it) : NaN;
    return at > FIRST && at < Date.now() + 366 * 86_400_000 ? at : null;
  };
export function linkOf(it) {
  if (typeof it !== "string" || it.length > MOST.link) return null;
  return /^https?:\/\/[^\s/\\]\S*$/i.test(it) && it.search(UNSEEN) < 0 ? it : null;
}
// A picture in this account's own folder. An address on the web isn't fetched, and another computer's (`\\there\…`) isn't asked for.
export function pictureIn(it, root = home()) {
  if (typeof it !== "string" || it.length > MOST.link) return null;
  const path = it.replace(/\\/g, "/").replace(/^~(?=\/)/, root.replace(/\\/g, "/")),
    base = `${root.replace(/\\/g, "/")}/`;
  let read = path; // As Herdr reads it, which takes `%2e%2e` for the folder above.
  try {
    read = decodeURIComponent(path).replace(/\\/g, "/");
  } catch {
    /* A name with a % of its own. */
  }
  return path.toLowerCase().startsWith(base.toLowerCase()) &&
    ![path, read].some((one) => one.split("/").includes("..")) &&
    /\.(?:png|jpe?g|gif|webp)$/i.test(path)
    ? path
    : null;
}
// An older PowerShell starts a file with a mark that isn't JSON.
const jsonIn = (text) => JSON.parse(text.replace(/^\ufeff/, ""));
const listIn = (it) => (Array.isArray(it) ? it : []).filter((one) => one && typeof one === "object");

// What a command printed as { columns, cards, all }, `all` how many there were before the board was full, or null for what isn't that. A card in a state no column has gets one of its own at the end, so none
// is lost, and one with no title is left out.
// It rests after each column and each card, since a large one takes longer than Herdr gives one step.
function* cleaning(text) {
  if (typeof text !== "string" || text.length > MOST.letters) return null;
  let said;
  try {
    said = jsonIn(text);
  } catch {
    return null;
  }
  if (!Array.isArray(said?.cards)) return null;
  const columns = new Map(),
    cards = new Map();
  const add = (id, name, mark) => {
    if (id && !columns.has(id) && columns.size < MOST.columns)
      columns.set(id, { id, name: name ?? id, mark: Object.hasOwn(MARKS, mark) ? mark : null });
  };
  yield;
  for (const { id, name, mark } of listIn(said.columns)) {
    if (columns.size >= MOST.columns) break;
    add(words(id, MOST.id), words(name, MOST.name), mark);
    yield;
  }
  let all = 0;
  for (const one of listIn(said.cards)) {
    yield;
    // Past what a board has room for they're only counted.
    if (cards.size >= MOST.cards) {
      if (isSaid(one.title) && isSaid(one.state)) all++;
      continue;
    }
    const title = words(one.title, MOST.title),
      own = words(one.id, MOST.id),
      state = words(one.state, MOST.id);
    if (!title || !state || (own && cards.has(own))) continue;
    all++;
    add(state, null, null);
    if (!columns.has(state)) continue;
    const short = title.slice(0, MOST.id - 10), // Room for its number.
      id = own ?? (cards.has(short) ? `${short} ${all}` : short);
    cards.set(id, {
      id,
      title,
      state,
      person: words(one.person, MOST.name),
      number: words(one.number, MOST.number),
      priority: words(one.priority, MOST.name),
      kind: words(one.kind, MOST.name),
      when: timeOf(one.when),
      link: linkOf(one.link),
      picture: pictureIn(one.picture),
      note: words(one.note, MOST.note),
    });
  }
  return { columns: [...columns.values()], cards: [...cards.values()], all };
}
export function cardsIn(text) {
  const its = cleaning(text);
  let step;
  do step = its.next();
  while (!step.done);
  return step.value;
}
export async function cardsSoon(text, cx) {
  const its = cleaning(text);
  for (;;) {
    const from = Date.now();
    let step;
    do step = its.next();
    while (!step.done && Date.now() - from < STEP_MS);
    if (step.done) return step.value;
    await cx.sleep(0);
  }
}

// The file as { name, command }, or { name, wrong } with what's wrong in it.
export function namedIn(text) {
  let said;
  try {
    said = jsonIn(text);
  } catch {}
  const name = words(said?.name, 30) ?? "Another list",
    command = said?.command;
  return Array.isArray(command) && command.length && command.every((part) => typeof part === "string") && command[0]
    ? { name, command }
    : { name, wrong: `Couldn't read ~/${FILE}. It needs a name and a command, as a list of its parts.` };
}

// Null where there's none, and undefined where it can't be told just now, as while it's being saved. Herdr throws at once, and not as a promise,
// for a file it may not read.
async function read(path) {
  try {
    return await readFile(path, "utf8");
  } catch {
    return (await isMissing(path)) ? null : undefined;
  }
}
// Where each ticket's page is, for the agents' rows in the sidebar.
const tellTickets = (cards) => tellOrWrite(TICKETS, ticketLinks(cards), (all) => all);
const keptName = () => {
  try {
    const it = localStorage.getItem(NAMED);
    return it ? namedIn(it) : null;
  } catch {
    return null;
  }
};
const at = (time, now) => (daysAgo(time, now) <= 0 ? clock(time) : dayAt(time, { now }));

export class OtherBoard {
  constructor() {
    this.isRead = false; // Whether the file was looked for since the start. Nothing runs before that.
    this.named = keptName(); // What the file says, or null with none. Until it's read, what it said the last time.
    this.looked = 0;
    this.looking = 0; // Since when it's being read, or 0.
    this.runs = 0; // Since when the command runs.
    this.failed = false;
    this.here = 0; // When Home was last seen on screen.
    this.reason = null; // Command errors stay in this view, out of the log and storage.
    this.due = false;
    this.had = undefined; // The last answer, or null, once it was asked for.
    this.seen = null; // What NEXT had when that was read.
  }
  // { of, at, columns, cards, all }, the last answer. What was kept is read as Home first draws, since every page of Docs makes one of these.
  get said() {
    if (this.had === undefined) this.had = this.kept();
    return this.had;
  }
  set said(said) {
    this.had = said;
  }
  // Once a second while Home is on screen.
  tick(cx, now = Date.now()) {
    const isBack = now - this.here > 5000;
    this.here = now;
    if (now - this.looking < LOST_MS || (!isBack && now - this.looked < LOOKS_MS)) {
      this.runDue(cx, now);
      return;
    }
    this.looking = now;
    this.looked = now;
    cx.spawn(async (cx) => {
      const text = await read(`${home()}/${FILE}`);
      this.looking = 0;
      if (text === undefined) return;
      this.isRead = true;
      const named = text === null ? null : namedIn(text);
      if (JSON.stringify(named) !== JSON.stringify(this.named)) {
        this.named = named;
        this.failed = false;
        this.reason = this.seen = null;
        this.said = this.kept();
        tellTickets(this.said?.cards ?? []); // Or the last command's pages would stay on the rows until this one has run.
        if (named) localStorage.setItem(NAMED, JSON.stringify(named));
        else for (const key of [NAMED, KEPT, NEXT]) localStorage.removeItem(key);
        cx.notify();
      }
      if (isBack) this.due = true;
      this.runDue(cx);
    });
  }
  // The last answer to this very command, so another one's cards never show under its name.
  kept() {
    if (!this.named?.command) return null;
    try {
      const it = JSON.parse(localStorage.getItem(KEPT)),
        isOurs = it?.of === this.of && it.v === VERSION;
      return isOurs ? it : null; // It was cleaned before it was kept.
    } catch {
      return null;
    }
  }
  get of() {
    return JSON.stringify(this.named?.command ?? null);
  }
  // When this command is next, as whoever ran it last left it, or 0. Homes in other spaces share the answer and its turn, so none runs it again
  // beside another.
  next(now) {
    const saved = localStorage.getItem(NEXT) ?? "",
      [at, ...of] = saved.replace(/^retry /, "").split(" "),
      next = Number(at) || 0;
    return of.join(" ") === this.of && next > now && next - now <= EVERY_MS
      ? { at: next, retry: saved.startsWith("retry ") }
      : null;
  }
  setNext(at, retry = false) {
    localStorage.setItem(NEXT, `${retry ? "retry " : ""}${at} ${this.of}`);
  }
  runDue(cx, now = Date.now(), again = false) {
    if (now - this.runs < LOST_MS || !this.isRead || !this.named?.command) return;
    const next = this.next(now),
      ran = next && next.at - EVERY_MS;
    if (next && (next.retry || next.at - now > OVER_MS)) this.catchUp(next, ran, cx);
    const isOld = this.due && next && !next.retry && next.at - now > OVER_MS && now - ran > BACK_MS;
    this.due = false;
    if (next && !isOld && !(again && next.retry)) return;
    this.runs = now;
    this.setNext(now + OVER_MS);
    cx.spawn((cx) => this.run(cx));
  }
  // Another Home had its turn: what it got, or that it got nothing.
  catchUp({ at, retry }, ran, cx) {
    if (at === this.seen) return;
    this.seen = at;
    this.reason = null;
    if (this.said?.at !== ran) this.said = this.kept() ?? this.said;
    this.failed = retry || this.said?.at !== ran;
    cx.notify();
  }
  async run(cx) {
    const { of, runs } = this;
    let why = "it printed no cards",
      said = null;
    try {
      const { code, stdout, stderr } = await helper("tc-docs/run-list.mjs", [String(LIMIT_MS), ...this.named.command], {
        timeout: OVER_MS,
      });
      if (code === 0 && stdout.length > MOST.letters) why = "it printed more than a board takes";
      else if (code === 0) said = await cardsSoon(stdout, cx);
      else why = stderr?.trim() || `it ended with ${code}`;
    } catch (err) {
      why = String(err?.message ?? err);
    }
    if (this.runs !== runs) return; // It was given up on, and another has its turn.
    this.runs = 0;
    if (of !== this.of) return; // The file names another one by now.
    const now = Date.now();
    if (said) {
      this.said = { v: VERSION, of, at: now, ...said };
      localStorage.setItem(KEPT, JSON.stringify(this.said));
      tellTickets(said.cards);
    }
    this.reason = said ? null : words(why.trim().split(/[\r\n]/, 1)[0], 300);
    this.failed = !said;
    this.seen = now + (said ? EVERY_MS : BACK_MS);
    this.setNext(this.seen, !said); // After the answer, since another Home reads that once this has changed.
    cx.notify();
  }

  // As a source for the board, or null with no file. `says` is the quiet line beside its name.
  source(now = Date.now()) {
    const { named, said, failed } = this;
    if (!named) return null;
    return {
      id: "other",
      name: named.name,
      columns: said?.columns ?? [],
      cards: said?.cards ?? [],
      error: !said && failed ? (this.reason ?? "") : null,
      running: Boolean(this.runs),
      line:
        named.wrong ??
        (failed
          ? said
            ? `Couldn't get these again. They're from ${at(said.at, now)}${this.reason ? `. It said: ${this.reason}` : ""}`
            : null
          : said
            ? `Checked ${at(said.at, now)}${said.all > said.cards.length ? `, ${said.cards.length} of ${said.all}` : ""}`
            : "Getting these"),
    };
  }
}
