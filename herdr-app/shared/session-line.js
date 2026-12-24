// Words that name a session, with its harness's icon right before its name, so it's the same thing to the eye wherever it's
// named. `who` is each session the words name, as { name, app }, and only the first place a name stands gets its icon, since a
// session can be called an ordinary word. One whose harness isn't known has its name alone.

import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { terminals } from "herdr";
import { appIcon } from "./app-icon.js";
import { called } from "./hq.js";
import { textPx } from "./lines.js";
import { ICON, TEXT } from "./look.js";
import { nameOf } from "./titles.js";

// Between a session's harness and its name, about a space, so the two read as one thing.
export const NAME_GAP = 4;
// What an icon adds to a line, to fit it by.
export const iconPx = (app) => (app?.icon ? ICON + NAME_GAP : 0);

// The program of the session at an address, or null where that isn't an agent's.
export function programAt(address) {
  const program = address && terminals().find((k) => k.address === address)?.program;
  return program?.agent ? program : null;
}

export const hqProgram = () =>
  terminals().find((k) => k.state === "live" && k.program?.agent && k.labels?.["tc.agent"] === "hq")?.program ?? null;

const letters = /[\p{L}\p{N}_-]/u;
function found(words, name) {
  const isQuoted = (at) => words.lastIndexOf("\u201c", at) > words.lastIndexOf("\u201d", at); // What's typed or asked isn't a session.
  for (let at = words.indexOf(name); at >= 0; at = words.indexOf(name, at + 1))
    if (!isQuoted(at) && !letters.test(words[at - 1] ?? " ") && !letters.test(words[at + name.length] ?? " "))
      return at;
  return -1;
}
// The words in pieces, { text, app }, each name a piece of its own.
export function pieces(words, who) {
  const at = who
      .filter(({ name, app }) => name && app?.icon)
      .map((one) => ({ ...one, at: found(words, one.name) }))
      .filter((one) => one.at >= 0)
      .sort((a, b) => a.at - b.at),
    out = [];
  let from = 0;
  for (const one of at) {
    if (one.at < from) continue;
    if (one.at > from) out.push({ text: words.slice(from, one.at) });
    out.push({ text: one.name, app: one.app });
    from = one.at + one.name.length;
  }
  if (from < words.length) out.push({ text: words.slice(from) });
  return out;
}
const kept = (text) => text.replace(/^ | $/g, "\u00a0"); // A space at an edge is dropped.
const icon = (t, app) =>
  div()
    .mr(NAME_GAP)
    .flex_none()
    .child(appIcon(app, ICON, t));

// On one line, for a row: what comes after the last icon is what gets cut where there's no room, and long words before it, like
// what a button types.
const LONG = 24;
export function named(t, words, who) {
  const all = pieces(words, who),
    last = all.findLastIndex(({ app }) => app);
  if (last < 0) return [div().min_w(0).truncate().child(words)];
  return [
    ...all
      .slice(0, last)
      .flatMap(({ text, app }) => [
        ...(app ? [icon(t, app)] : []),
        (text.length > LONG ? div().min_w(0).truncate() : div().flex_none().whitespace_nowrap()).child(kept(text)),
      ]),
    icon(t, all[last].app),
    div()
      .min_w(0)
      .truncate()
      .child(
        all
          .slice(last)
          .map(({ text }) => text)
          .join(""),
      ),
  ];
}

// Over as many lines as it takes. Nothing can stand inside words that wrap, so each word is a piece, and a name stays with its icon.
export function namedLines(t, words, who) {
  const all = pieces(words, who);
  if (!all.some(({ app }) => app)) return div().child(words);
  // What follows a name with no space, like its full stop, belongs to it.
  const units = [];
  for (const { text, app } of all) {
    if (app) {
      units.push({ app, text });
      continue;
    }
    for (const word of text.match(/\s*\S+|\s+$/g) ?? []) {
      if (/^\s/.test(word) || !units.length) {
        if (units.length) units.at(-1).text += "\u00a0";
        if (word.trim()) units.push({ text: word.trim() });
      } else units.at(-1).text += word;
    }
  }
  return h_flex()
    .flex_wrap()
    .children(
      units.map(({ text, app }) =>
        app
          ? h_flex().max_w("100%").items_center().child(icon(t, app)).child(div().min_w(0).child(text))
          : div().max_w("100%").child(text),
      ),
    );
}
// The sessions with these names that run now, as `who`.
export function whoAre(names = []) {
  const live = names.length ? terminals().filter((k) => k.state === "live" && k.program?.agent) : [];
  return names.map((name) => ({ name: called(name), app: live.find((k) => nameOf(k) === name)?.program ?? null }));
}
// What `tipOn` takes for a tooltip that names a session.
export const tipNaming = (t, who) => ({
  draws: (line) => named(t, line, who),
  adds: (words) => iconsPx(words, who),
});
const iconsPx = (words, who) => pieces(words, who).reduce((sum, { app }) => sum + (app ? iconPx(app) : 0), 0);
export const namedPx = (words, who) => textPx(words, TEXT) + iconsPx(words, who);
