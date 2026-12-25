// A second list of work for the board: whatever a command on this computer prints. It's named in one small file outside the repo,
//
//   ~/.config/tc/board.json     { "name": "Tickets", "command": ["node", "/home/you/bin/tickets.mjs"] }
//
// and prints its columns in their order and its cards, in the shape board-view.js has. With no file nothing here runs and Home is as it was.
// docs/mods.md, "Another list on the board", has all of it with an example.
//
// The command runs in the background as Home comes up and every few minutes while it's there, never in a draw, and straight, with no shell. Its last
// answer is kept and shown with its age. What it prints is only ever shown: `cardsIn` is the one way in, and takes nothing it doesn't know, cuts what's too long,
// leaves out a link that isn't http or https, and none of it goes into a command or to an agent.
//
// To change it: EVERY_MS is how often it runs, LIMIT_MS how long it may take, and MOST what a board has room for.

import { exec, home } from "herdr";
import * as fs from "fs/promises";
import { clock, dayAt, daysAgo } from "./shared/format.js";
import { MARKS } from "./board-view.js";

const FILE = ".config/tc/board.json",
  LOOKS_MS = 20_000, // How often the file is looked for.
  EVERY_MS = 10 * 60_000,
  BACK_MS = 60_000, // As Home comes up it runs again when its answer is older than this.
  LIMIT_MS = 30_000,
  KEPT = "home.board.said",
  NEXT = "home.board.next",
  NAMED = "home.board.named";
const MOST = { cards: 500, columns: 12, letters: 2_000_000, id: 100, title: 400, note: 1000, name: 60, link: 2000 };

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
  return path.toLowerCase().startsWith(base.toLowerCase()) &&
    !path.split("/").includes("..") &&
    /\.(?:png|jpe?g|gif|webp)$/i.test(path)
    ? path
    : null;
}
// An older PowerShell starts a file with a mark that isn't JSON.
const jsonIn = (text) => JSON.parse(text.replace(/^\ufeff/, ""));
const listIn = (it) => (Array.isArray(it) ? it : []).filter((one) => one && typeof one === "object");

// What a command printed as { columns, cards, all }, `all` how many there were before the board was full, or null for what isn't that. A card in a state no column has gets one of its own at the end, so none
// is lost, and one with no title is left out.
export function cardsIn(text) {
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
  for (const { id, name, mark } of listIn(said.columns)) add(words(id, MOST.id), words(name, MOST.name), mark);
  let all = 0;
  for (const one of listIn(said.cards)) {
    const title = words(one.title, MOST.title),
      own = words(one.id, MOST.id),
      state = words(one.state, MOST.id);
    if (!title || !state || (own && cards.has(own))) continue;
    all++;
    if (cards.size >= MOST.cards) continue;
    add(state, null, null);
    if (!columns.has(state)) continue;
    const id = own ?? (cards.has(title) ? `${title} ${all}` : title);
    cards.set(id, {
      id,
      title,
      state,
      person: words(one.person, MOST.name),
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

// Herdr throws at once, and not as a promise, for a file it may not read.
async function read(path) {
  try {
    return await fs.readFile(path, "utf8");
  } catch {
    return null;
  }
}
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
    this.looking = false;
    this.runs = false;
    this.failed = false;
    this.here = 0; // When Home was last seen on screen.
    this.warned = new Set();
    this.due = false;
    this.said = this.kept(); // { of, at, columns, cards, all }, the last answer.
    this.seen = null; // What NEXT had when that was read.
  }
  // Once a second while Home is on screen.
  tick(cx, now = Date.now()) {
    const isBack = now - this.here > 5000;
    this.here = now;
    if (this.looking || (!isBack && now - this.looked < LOOKS_MS)) {
      this.runDue(cx, now);
      return;
    }
    this.looking = true;
    this.looked = now;
    cx.spawn(async (cx) => {
      const text = await read(`${home()}/${FILE}`);
      this.looking = false;
      this.isRead = true;
      const named = text === null ? null : namedIn(text);
      if (JSON.stringify(named) !== JSON.stringify(this.named)) {
        this.named = named;
        this.failed = false;
        this.said = this.kept();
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
        said = it?.of === this.of && Number.isFinite(it.at) && cardsIn(JSON.stringify(it));
      return said ? { ...said, of: it.of, at: it.at, all: Math.max(said.all, Number(it.all) || 0) } : null;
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
    const [at, ...of] = (localStorage.getItem(NEXT) ?? "").split(" "),
      next = Number(at) || 0;
    return of.join(" ") === this.of && next > now && next - now <= EVERY_MS ? next : 0;
  }
  setNext(at) {
    localStorage.setItem(NEXT, `${at} ${this.of}`);
  }
  runDue(cx, now = Date.now()) {
    if (this.runs || !this.isRead || !this.named?.command) return;
    const next = this.next(now),
      ran = next - EVERY_MS; // When it last came to its end, unless one is at it now.
    if (next) this.catchUp(next, ran, cx);
    const isOld = this.due && next - now > LIMIT_MS && now - ran > BACK_MS;
    this.due = false;
    if (next && !isOld) return;
    this.runs = true;
    this.setNext(now + LIMIT_MS);
    cx.spawn((cx) => this.run(cx));
  }
  // Another Home had its turn: what it got, or that it got nothing.
  catchUp(next, ran, cx) {
    if (next === this.seen || next - Date.now() <= LIMIT_MS) return;
    this.seen = next;
    if (this.said?.at !== ran) this.said = this.kept() ?? this.said;
    this.failed = this.said?.at !== ran;
    cx.notify();
  }
  async run(cx) {
    const { of } = this,
      [program, ...args] = this.named.command;
    let why = "it printed no cards",
      said = null;
    try {
      const { code, stdout, stderr } = await exec(program, args, { timeout: LIMIT_MS });
      if (code === 0) said = cardsIn(stdout);
      else why = String(stderr).trim().split("\n")[0] || `it ended with ${code}`;
    } catch (err) {
      why = String(err?.message ?? err);
    }
    this.runs = false;
    if (of !== this.of) return; // The file names another one by now.
    const now = Date.now();
    if (said) {
      this.said = { of, at: now, ...said };
      localStorage.setItem(KEPT, JSON.stringify(this.said));
    } else if (!this.warned.has(why)) {
      console.log(`tc-docs: ${FILE}: ${why.slice(0, 300)}`);
      this.warned.add(why);
    }
    this.failed = !said;
    this.seen = now + EVERY_MS;
    this.setNext(this.seen); // After the answer, since another Home reads that once this has changed.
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
      line:
        named.wrong ??
        (failed
          ? said
            ? `Couldn't get these again. They're from ${at(said.at, now)}`
            : "Couldn't get these. Trying again soon"
          : said
            ? `Checked ${at(said.at, now)}${said.all > said.cards.length ? `, ${said.cards.length} of ${said.all}` : ""}`
            : "Getting these"),
    };
  }
}
