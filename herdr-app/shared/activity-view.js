// What the sidebar's Activity section and the Docs page's Activity share: reading the log as it
// grows, and drawing an entry. activity.js holds what the log says, and bin/activity.mjs writes it.

import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { home, readTextFile, run, terminals, watchFolder } from "herdr";
import * as fs from "fs/promises";
import { ACTIVITY_DIR, REPORTS, clock, dayIn, entriesOf, kindOf, linesIn } from "./activity.js";
import { harnessIcon } from "./app-icon.js";
import { textButton } from "./buttons.js";
import { inDocs } from "./docs-open.js";
import { appsIn } from "./harness.js";
import { ICON, lookOf } from "./look.js";
import { tipOn } from "./tip.js";
import { ownTitle } from "./titles.js";
import { mix } from "./wash.js";

const dir = () => `${home().replace(/\\/g, "/")}/${ACTIVITY_DIR}`;
export const reportPath = (entry) => `${dir()}/${REPORTS}/${entry.report}`;

// With no log yet there's no folder to watch, and its first entry should show within a few seconds.
const RETRY_MS = 5000;

// The log's lines, read again as it grows.
export class LogReader {
  // `days` is how many of the newest days that have anything are read, and one more, since a push in
  // the night can be about the day before's work.
  constructor(days) { this.days = days; this.known = new Map(); }

  async lines() {
    const files = (await fs.readdir(dir()).catch(() => [])).map((file) => (typeof file === "string" ? file : file.name)).filter((name) => name.endsWith(".jsonl") && dayIn(name)).sort();
    const names = files.slice(-this.days - 1), lines = [];
    this.before = files.length > this.days ? names[0] : null;
    for (const name of names) lines.push(...await this.linesOf(name));
    for (const name of this.known.keys()) if (!names.includes(name)) this.known.delete(name);
    return lines;
  }

  // When the days asked for start, since `lines` has the one before too. Null when that's all there is.
  from() { return this.before && new Date(`${dayIn(this.before)}T00:00`).setHours(24); }

  // A day's file only ever grows, so each look reads what was added.
  async linesOf(name) {
    const text = await readTextFile(`${dir()}/${name}`).catch(() => null);
    if (text == null) return this.known.get(name)?.lines ?? [];
    const was = this.known.get(name), end = text.lastIndexOf("\n") + 1, grew = was && text.startsWith(was.text);
    const lines = grew ? [...was.lines, ...linesIn([text.slice(was.text.length, end)])] : linesIn([text.slice(0, end)]);
    this.known.set(name, { text: text.slice(0, end), lines });
    return lines;
  }

  // Watching starts again before each load, so an entry written during one isn't missed.
  async watch(cx, load) {
    for (;;) {
      try {
        let next = watchFolder(dir());
        next.catch(() => {});
        await load(cx);
        for (;;) {
          await next;
          next = watchFolder(dir());
          next.catch(() => {});
          await cx.sleep(150); // Two sessions often write at once.
          await load(cx);
        }
      } catch { await cx.sleep(RETRY_MS); }
    }
  }
}

export class ActivityLog extends LogReader {
  constructor(days) { super(days); this.entries = []; this.apps = appsIn([]); this.more = false; this.ready = false; }

  async load(cx) {
    const lines = await this.lines(), from = this.from(), entries = entriesOf(lines).filter((entry) => !from || entry.at >= from), more = Boolean(this.before);
    // A session's closing line can say its harness and add no entry.
    const apps = appsIn(lines), told = JSON.stringify([...apps.names]);
    if (this.ready && this.more === more && this.told === told && JSON.stringify(entries) === JSON.stringify(this.entries)) return;
    Object.assign(this, { entries, more, apps, told, ready: true });
    cx.notify();
  }
  watch(cx) { return super.watch(cx, (cx) => this.load(cx)); }
}

// ---- an entry

export function kindColor(t, kind) {
  const { color } = kindOf(kind);
  return Array.isArray(color) ? mix(t[color[0]], t[color[1]], 0.5) : t[color];
}
export const kindIcon = (t, kind) => svg(kindOf(kind).icon).size(ICON).flex_none().text_color(kindColor(t, kind));

// Between a session's harness and its name, about a space, so the two read as one thing.
export const NAME_GAP = 4;
// The sessions running now, by the name the agents list gives each: { address, program }. The newest of a name, since a
// session started again keeps it. Asked once for a draw, since every row looks in it.
export const running = () => new Map(terminals().filter((k) => k.state === "live" && k.program?.agent).sort((a, b) => (a.created_ms ?? 0) - (b.created_ms ?? 0)).map((k) => [k.name || k.labels?.["tc.agent"] || ownTitle(k.title, k.program, k.address), k]));
// The harness an entry's session ran in: as the entry's own session says, else a session of that name that runs now,
// else the last one of it in the log. Null for an entry of no known session.
export const appOf = ({ entries, names }, { id, by }, live) => (by && (entries.get(id) ?? live.get(by)?.program ?? names.get(by.toLowerCase()))) || null;

// The line that joins the kinds down a day, so it reads as one: a piece over the icon and one under it, each a little off
// it. The icon stands `top` down from the top of what this goes in, `left` from its side.
const JOINT_GAP = 2;
export function joints(t, { first, last, top, left = 0 }) {
  const piece = () => div().absolute().left(left + ICON / 2).w(1).bg(lookOf(t).thread);
  return [!first && piece().top(0).h(top - JOINT_GAP), !last && piece().top(top + ICON + JOINT_GAP).bottom(0)].filter(Boolean);
}

// What a link is called, as short as it can be told from the others, and its whole address as the tip.
export function linkName(link) {
  const [, number] = /\/pull\/(\d+)/.exec(link) ?? [], [, sha] = /\/commit\/([0-9a-f]{7})/.exec(link) ?? [];
  if (number) return `#${number}`;
  if (sha) return sha;
  if (/\/actions\/runs\//.test(link)) return "CI run";
  if (/^https?:/i.test(link)) return link.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/.*$/, "");
  return link.split("/").at(-1).replace(/\.md$/i, "");
}
// The kit opens web addresses only, so a file that isn't a doc is copied by its path.
export function follow(link, cx) {
  const file = link.replace(/^file:\/\/\/?(?=[A-Z]:|\/)/i, "").replace(/(\.md)#.*$/i, "$1").replace(/^~(?=[\\/])/, home()).replaceAll("\\", "/");
  if (/^https?:/i.test(link)) cx.open_url(link);
  else if (inDocs(file)) run(`tc-docs.read=${file}`);
  else cx.write_to_clipboard(link);
}
export function linkTo(t, id, label, tip, onClick) {
  return div().id(id).min_w(0).py(4).truncate().cursor_pointer().font_medium().text_color(t.accent).map(tipOn(t, id, tip)).hover((s) => s.text_color(t.foreground)).active((s) => s.opacity(0.7))
    .on_click((_e, cx) => { cx.stop_propagation(); onClick(cx); cx.notify(); }).child(label);
}
const LINKS = 4; // A row of them, with the report's. A longer story links the rest from its report.
export const linksOf = (t, id, entry) => entry.links.slice(0, LINKS).map((link, i) => linkTo(t, `${id}-link-${i}`, linkName(link), /^https?:/i.test(link) || inDocs(link) ? link : `Copy ${link}`, (cx) => follow(link, cx)).max_w(160));

// The story's lines, each a paragraph of its own.
export const paragraphs = (entry) => entry.more.split("\n").map((line) => line.trim()).filter(Boolean);

// What to paste to a session so it knows what you mean and where to read the rest.
export function forChat(entry) {
  const d = new Date(entry.at), said = `About "${entry.title}" (${d.getMonth() + 1}/${d.getDate()}, ${clock(entry.at)})`;
  if (entry.report) return `${said}, full report: ${reportPath(entry)}.`;
  const rest = [...paragraphs(entry), ...entry.links].join(" ");
  return rest ? `${said}: ${rest}` : `${said}.`;
}

const COPIED_MS = 1500;
export class ChatCopy {
  button(t, id, entry) {
    const done = this.copied === entry.id;
    // As wide either way, so nothing moves as it says so.
    return textButton(id, div().w(84).flex().justify_center().child(done ? "Copied" : "Copy for chat"), t, (cx) => {
      cx.write_to_clipboard(forChat(entry));
      this.copied = entry.id;
      cx.spawn(async (cx) => { await cx.sleep(COPIED_MS); if (this.copied === entry.id) this.copied = null; cx.notify(); });
    });
  }
}

// "Shipped 8:36pm by nav-menu", with the day for one that isn't today's.
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const longDay = (at) => { const d = new Date(at); return `${WEEKDAYS[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}`; };
function moment(at, now) {
  const d = new Date(at), days = Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 86400000);
  const day = days <= 0 ? "" : days === 1 ? "yesterday" : days < 7 ? WEEKDAYS[d.getDay()] : `${MONTHS[d.getMonth()]} ${d.getDate()}`;
  return day ? `${day} at ${clock(at)}` : clock(at);
}
// `app` is its session's harness, whose icon goes before the name, and `runs` whether that's running.
export const credit = (t, entry, now, app = null, runs = false) => h_flex().items_center().child(div().flex_none().child(`${kindOf(entry.kind).says} ${moment(entry.at, now)}${entry.by ? " by\u00a0" : entry.repo ? ` in ${entry.repo}` : ""}`))
  .children(entry.by ? [...harnessIcon(t, `credit-${entry.id}`, app, runs).map((el) => el.mr(NAME_GAP)), div().min_w(0).truncate().child(entry.by)] : []);
// Whose a row is: the session, or the repo for one no session is known for.
export const whose = (entry) => entry.by || (entry.repo ? `in ${entry.repo}` : "");
export const actions = (links, copy) => h_flex().pt(4).gap(14).items_end().child(h_flex().flex_1().min_w(0).gap_x(14).flex_wrap().children(links)).child(copy);
