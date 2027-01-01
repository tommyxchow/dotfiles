// A still of the whole window to comment on, from the button at the end of the row of tabs (tc-tabs) or on a failure's notice. Every still
// goes into one doc (docs-page.js), so its picture has the comments, Send and answers any picture in Docs has, and what you say about
// several goes in one message. What you'd have to explain is added here: the page, what's open, the window, the theme and which part
// is where. tc-tabs/still.mjs takes it, adds what only the PC knows, and lets go of old ones.

import { appHome, home, layout, notify, panes, settings, shared, spaces, theme, themes } from "herdr";
import { bigPicture, showStill } from "./ask-picture.js";
import { answersTo, keepAnswers, pageSending } from "./doc-answers.js";
import { commentsOn, keepComments, openOn, unsentOn } from "./doc-comments.js";
import { answersOn, rootOf } from "./doc-threads.js";
import { slash } from "./doc-paths.js";
import { DOC_LIST, STILLS, STILLS_FOLDER } from "./docs-page.js";
import { stripsOf, panesOf } from "./edges.js";
import { apart } from "./gaps.js";
import { FRAME } from "./folded.js";
import { isDark } from "./look.js";
import { HERE } from "./open-page.js";
import { closeCard } from "./notices.js";
import { pageIn, pageOf } from "./pages.js";
import { called, isHq } from "./session-name.js";
import { sessionName } from "./sessions.js";
import { findNode, panesAt } from "./sidebar.js";
import { focused, terminals } from "./one-read.js";
import { wake } from "./tell.js";
import { linux, onPc } from "./where.js";

const DOC = { key: STILLS };
export const stillsPath = () => `${slash(home())}/${STILLS_FOLDER}/stills.md`;
// Who gets what you say on them: HQ, or the session you picked for as long as it's there.
export const agentsHere = () =>
  terminals().filter((k) => k.state === "live" && k.program?.agent && !k.address.includes("/"));
export function stillsGoTo() {
  const { from } = answersTo(DOC);
  return (from && agentsHere().find((k) => k.address === from.address)) || agentsHere().find(isHq) || null;
}
export const sendStillsTo = (k) =>
  keepAnswers(DOC, { from: isHq(k) ? null : { address: k.address, name: sessionName(k, k.cwd ?? "") || k.address } });
export const TAKING = "tc.stills.taking"; // Woken as one begins and ends, for the button.
// Kept for all panels, since the row of tabs and a notice's card both have a button. A panel that reloads strands what it waited for.
const now = (globalThis[Symbol.for("tc.stills")] ??= { since: 0 });
const LIMIT_MS = 12_000;
// Whether one is being taken, for at least `ms` by now.
export const isTaking = (ms = 0) => Date.now() - now.since < LIMIT_MS && Date.now() - now.since >= ms;

// How many comments on them wait to be sent, one still being written included.
export const unsentStills = () => new Set([...unsentOn(DOC), ...openOn(DOC)].map(({ id }) => id)).size;

// Whether there's one to go back to. One with a comment is there for sure, and the list of docs can be a while behind it.
export const hasStills = () =>
  commentsOn(DOC).list.length + openOn(DOC).length > 0 ||
  (shared(DOC_LIST) ?? []).some(({ path }) => path === stillsPath());

// How long a comment that went keeps its still while nobody answers it, and how long either is there to be read after that.
export const KEPT_MS = 14 * 86_400_000;
// What a comment means for the still it's on. `name` is that one's file, or for one on the words around it the heading those are under, or null for one
// on the whole doc. It's needed while it hasn't gone, is being written, waits for an answer or has one you haven't seen. An answer from before it
// was last sent isn't one to that.
function standOf(c, drafts) {
  const { on, sent } = c,
    { replies, seen } = answersOn(c.id),
    isRecent = Date.now() - (sent ?? 0) < KEPT_MS,
    isAnswered = replies.some(({ at }) => at > sent);
  return {
    name:
      on.spot?.src ??
      /\]\((still-[\w-]+\.png)/.exec(on.text ?? "")?.[1] ??
      ((on.kind === "h2" ? on.text : on.top) || null),
    isNeeded: !sent || drafts.some(({ id }) => id === c.id) || replies.length > seen || (isRecent && !isAnswered),
    isRecent,
  };
}
const isFile = (name) => /^still-[\w-]+\.png$/.test(name ?? "");
// What's said of each still, as [name, isNeeded, isRecent], for still.mjs to judge which could go. Only what could hold one, since all of it goes
// on a command line. Those that went after you had removed them (`gone`) say nothing.
export function saidOnStills() {
  const { list, drafts } = commentsOn(DOC),
    said = new Map();
  for (const one of [...list, ...drafts]) {
    const { name, isNeeded, isRecent } = standOf(one, drafts),
      [, needed = false, recent = false] = said.get(name) ?? [];
    if (isNeeded || isRecent || isFile(name)) said.set(name, [name, needed || isNeeded, recent || isRecent]);
  }
  return [...said.values()];
}
// What was said on a still that has gone goes with it, or it would show on another one. `gone` has the files still.mjs let go of or didn't find.
// One that names no file always stays, as in any doc, and so does all of a thread while any of it is needed: what you add points at its first.
export function forgetStills(gone) {
  const { list, drafts } = commentsOn(DOC),
    all = [...list, ...drafts],
    needed = new Set(all.filter((c) => standOf(c, drafts).isNeeded).map((c) => rootOf(all, c)));
  const kept = list.filter((c) => {
    const { name } = standOf(c, drafts);
    return !isFile(name) || !gone.includes(name) || needed.has(rootOf(all, c));
  });
  if (kept.length < list.length) keepComments(DOC, { list: kept });
}

const nameOf = (address) => {
  const k = terminals().find((one) => one.address === address);
  return k ? called(sessionName(k, k.cwd ?? "") || "a terminal", address) : "a terminal";
};
const CODE = "herdr-app/mods";
// What each pane of the shown tab holds: a page of ours with its code, or a session by its name.
function paneSays({ pane, terminal }) {
  const page = pageIn(pane);
  if (!page) return { says: terminal ? nameOf(terminal) : "a pane", code: null };
  const here = page === "docs" && shared(HERE);
  return {
    says: here?.title
      ? `the doc “${here.title}”${here.section ? `, at “${here.section}”` : ""}`
      : (pageOf(page)?.name ?? page),
    code: `${CODE}/tc-docs`,
  };
}
// The window's parts, each { cap, box } in its own pixels. Herdr's supported ways name these whole parts only, so a button in one isn't named.
export function partsNow(view) {
  const zoom = settings().zoom ?? 1,
    root = layout(),
    side = findNode(root, "sidebar"),
    panel = findNode(root, "panel"),
    left = side && !side.hidden ? (side.size?.px ?? 0) * zoom : 0,
    right = panel && !panel.hidden ? (panel.size?.px ?? 0) * zoom : 0,
    top = panesAt() * zoom,
    here = panes().filter((one) => one.tab === focused()?.tab),
    bottom = view.height - (apart() ? FRAME * zoom : 0);
  const strips = panesOf(stripsOf(here.map(({ pane }) => pane)), 0, bottom),
    open = findNode(root, "panel-body")?.active;
  const part = (cap, x, y, x2, y2) => ({ cap, box: [x, y, Math.max(0, x2 - x), Math.max(0, y2 - y)] });
  return [
    left > 0 && part(`the sidebar (${CODE}/tc-side)`, 0, 0, left, view.height),
    right > 0 &&
      part(
        `${open === "changes" ? "Changes" : "Files"} (${CODE}/tc-${open ?? "files"})`,
        view.width - right,
        top,
        view.width,
        view.height,
      ),
    part(`the row of tabs (${CODE}/tc-tabs)`, left, 0, view.width, top),
    ...here.map((one) => {
      const { says, code } = paneSays(one),
        its =
          here.length === 1
            ? { left, top, right: view.width - right, bottom }
            : strips.find(({ id }) => id === one.pane);
      return its && part(code ? `${says} (${code})` : says, its.left, its.top, its.right, its.bottom);
    }),
  ].filter((one) => one && one.box[2] > 0 && one.box[3] > 0);
}
// What's said over the still in the doc, and under it.
export function factsNow(view) {
  const t = theme(),
    here = panes().filter((one) => one.tab === focused()?.tab),
    root = layout(),
    side = findNode(root, "sidebar"),
    panel = findNode(root, "panel"),
    space = spaces().find((one) => one.active),
    name = themes().find(({ colors }) => ["background", "foreground", "accent"].every((c) => colors[c] === t[c]))?.name;
  const open = here.map((one) => paneSays(one).says);
  return {
    title: here.length ? open.map((says) => says.replace(/^the doc /, "")).join(" beside ") : "Herdr",
    facts: [
      open.length > 1 && `${open.length} panes`,
      spaces().length > 1 && space?.name && `in the space ${space.name}`,
      side && (side.hidden ? "sidebar hidden" : `sidebar ${Math.round(side.size?.px ?? 0)} px wide`),
      panel && !panel.hidden && `${findNode(root, "panel-body")?.active === "changes" ? "Changes" : "Files"} open`,
      `window ${Math.round(view.width)} × ${Math.round(view.height)}${(settings().zoom ?? 1) === 1 ? "" : ` at zoom ${settings().zoom}`}`,
      [name, !/\b(dark|light)\b/i.test(name ?? "") && (isDark(t) ? "dark" : "light")].filter(Boolean).join(", "),
    ].filter(Boolean),
  };
}

const ours = () => {
  const mine = slash(home()),
    app = slash(appHome());
  // A private window on the real docs has comments of its own, and would clear the stills yours are on.
  return app === `${mine}/.config/herdr-app` || mine.startsWith(`${app.slice(0, app.lastIndexOf("/"))}/`);
};
// A still opens in place of the picture that's up, which would end a Send of that one's (ask-picture.js). Its unsent words are kept as ever.
const cutsSend = () => Boolean(bigPicture()) && pageSending("picture");
const helper = async (ask) => {
  const { code, stdout, stderr } = await onPc(
    "node",
    [
      `${slash(appHome())}/mods/tc-tabs/still.mjs`,
      JSON.stringify({ folder: `${slash(home())}/${STILLS_FOLDER}`, ...ask }),
    ],
    { timeout: LIMIT_MS },
  );
  if (code !== 0) throw new Error(stderr.trim().split("\n").at(-1) || "It gave no reason.");
  return JSON.parse(stdout);
};
// Takes one and opens it with the Comment tool on. `failure` is what a notice said, which is put in the comment.
export async function takeStill(failure = null) {
  if (isTaking()) return;
  const say = (body, title = "Couldn't take a picture of this window") => notify({ level: "error", title, body });
  if (linux()) return void say("This only works with Herdr's sessions in Windows, and yours are set to run in Linux.");
  if (!ours()) return void say("This private window shares your own docs, so this is off here.");
  if (cutsSend())
    return void say("The picture that's open is still sending your comments. Try again once they've gone.");
  let turn = (now.since = Date.now());
  wake(TAKING);
  try {
    const { width = 1440, height = 900 } = globalThis.window?.viewport_size?.() ?? {},
      view = { width, height };
    const { gone, free, ...still } = await helper({
      app: slash(appHome()),
      home: slash(home()),
      view,
      parts: partsNow(view),
      ...factsNow(view),
      said: saidOnStills(),
      failure,
    });
    if (now.since !== turn) return; // It took so long that another one began.
    // You can have pressed Send since.
    if (cutsSend())
      return void say(
        "The picture that's open is sending your comments. Right-click the button to find the new one once they've gone.",
        "The new picture is kept, but not open",
      );
    closeCard(); // A failure's, which is in the still and would lie over it.
    // The doc also holds recent looks without comments. Skip them in the viewer.
    const history = saidOnStills()
      .filter(([name, needed, recent]) => name && (needed || recent))
      .map(([name]) => name);
    showStill(STILLS, { ...still, history }, failure && `${failure}\n`);
    // Old ones go only now, by a second look: you can have written on one while this was taken. It's still this one's turn, since two programs
    // that write the doc at once would lose one's still.
    now.since = turn = Date.now();
    // With no answer they go the next time.
    const left = free.length ? await helper({ free, said: saidOnStills() }).catch(() => null) : null;
    forgetStills([...gone, ...(left?.gone ?? [])]);
  } catch (e) {
    if (now.since === turn) say(`Try again in a moment. The reason it gave: ${String(e?.message ?? e).slice(0, 200)}`);
  } finally {
    if (now.since === turn) now.since = 0;
    wake(TAKING);
  }
}
