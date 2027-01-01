// Words that name a session, with its harness's icon right before its name, so it's the same thing to the eye wherever it's
// named. `who` is each session the words name, as { name, app }, and only the first place a name stands gets its icon, since a
// session can be called an ordinary word. One whose harness isn't known has its name alone.
// `goingTo` gives one whose name is a link to that session while it runs, for words that send you there.

import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { terminals } from "./one-read.js";
import { appIcon } from "./app-icon.js";
import { hasMark } from "./program-mark.js";
import { goToSession } from "./doc-session.js";
import { called } from "./session-name.js";
import { textEm, textPx } from "./lines.js";
import { ICON, TEXT } from "./look.js";
import { END_MOST, pretty } from "./pretty.js";
import { tipOn } from "./tip.js";
import { nameOf } from "./titles.js";
import { withAnimal } from "./who.js";

// Between a session's harness and its name, about a space, so the two read as one thing.
export const NAME_GAP = 4;
// What an icon adds to a line, to fit it by.
export const iconPx = (app) => (hasMark(app) ? ICON + NAME_GAP : 0);

// The program of the session at an address, or null where that isn't an agent's.
export function programAt(address) {
  const program = address && terminals().find((k) => k.address === address)?.program;
  return program?.agent ? withAnimal(program, address) : null;
}

// `id` is the line's own, since two lines can name the same session. `go` is what a press does, where that's more than going there.
export function goingTo(id, name, address, go = (_cx) => goToSession(address)) {
  const up = terminals().some((k) => k.address === address && k.state === "live");
  return { name: called(name, address), app: programAt(address), ...(up && { link: { id: `${id}-session`, go } }) };
}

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
      .filter(({ name, app, link }) => name && (hasMark(app) || (app && link)))
      .map((one) => ({ ...one, at: found(words, one.name) }))
      .filter((one) => one.at >= 0)
      .sort((a, b) => a.at - b.at),
    out = [];
  let from = 0;
  for (const one of at) {
    if (one.at < from) continue;
    if (one.at > from) out.push({ text: words.slice(from, one.at) });
    out.push({ text: one.name, app: one.app, link: one.link });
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

export const wordLink = (t, text, { id, go, tip = "Go to session" }) =>
  div()
    .id(id)
    .min_w(0)
    .cursor_pointer()
    .underline()
    .hover((s) => s.text_color(t.foreground))
    .map(tipOn(t, id, tip))
    .on_click((_e, cx) => {
      cx.stop_propagation();
      go(cx);
      cx.notify();
    })
    .child(text);

// On one line, for a row: what comes after the last icon is what gets cut where there's no room, and long words before it, like
// what a button types.
const LONG = 24;
export function named(t, words, who) {
  const all = pieces(words, who),
    last = all.findLastIndex(({ app }) => app);
  if (last < 0) return [div().min_w(0).truncate().child(words)];
  const at = all[last],
    rest = all
      .slice(last + 1)
      .map(({ text }) => text)
      .join("");
  return [
    ...all
      .slice(0, last)
      .flatMap(({ text, app, link }) => [
        ...(hasMark(app) ? [icon(t, app)] : []),
        link
          ? wordLink(t, text, link).flex_none().whitespace_nowrap()
          : (text.length > LONG ? div().min_w(0).truncate() : div().flex_none().whitespace_nowrap()).child(kept(text)),
      ]),
    ...(hasMark(at.app) ? [icon(t, at.app)] : []),
    ...(at.link
      ? [wordLink(t, at.text, at.link).truncate(), div().min_w(0).truncate().child(kept(rest))]
      : [
          div()
            .min_w(0)
            .truncate()
            .child(at.text + rest),
        ]),
  ];
}

// Over as many lines as it takes. Nothing can stand inside words that wrap, so each word is a piece, and a name stays with its icon.
export function namedLines(t, words, who) {
  const all = pieces(words, who);
  if (!all.some(({ app }) => app)) return div().child(pretty(words));
  // What follows a name with no space, like its full stop, belongs to it (`after`).
  const units = [],
    add = (text) => {
      const last = units.at(-1);
      last[last.app ? "after" : "text"] += text;
    };
  for (const { text, app, link } of all) {
    if (app) {
      units.push({ app, text, link, after: "" });
      continue;
    }
    for (const word of text.match(/\s*\S+|\s+$/g) ?? []) {
      if (/^\s/.test(word) || !units.length) {
        if (units.length) add("\u00a0");
        if (word.trim()) units.push({ text: word.trim() });
      } else add(word);
    }
  }
  // The last two go on together, as in a text of ours that's only words (pretty.js).
  const els = units.map(({ text, app, link, after }) =>
      app
        ? h_flex()
            .max_w("100%")
            .items_center()
            .children(hasMark(app) ? [icon(t, app)] : [])
            .children(
              link
                ? [wordLink(t, text, link), div().flex_none().child(after)]
                : [
                    div()
                      .min_w(0)
                      .child(text + after),
                  ],
            )
        : div().max_w("100%").child(text),
    ),
    end = units
      .slice(-2)
      .reduce((sum, { text, app, after = "" }) => sum + textEm(text + after) + iconPx(app) / TEXT, 0);
  if (units.length > 2 && end <= END_MOST) els.push(h_flex().flex_none().max_w("100%").children(els.splice(-2)));
  return h_flex().flex_wrap().children(els);
}
// The sessions with these names that run now, as `who`.
export function whoAre(names = []) {
  const live = names.length ? terminals().filter((k) => k.state === "live" && k.program?.agent) : [];
  return names.map((name) => {
    const its = live.find((k) => nameOf(k) === name);
    return { name: called(name), app: withAnimal(its?.program, its?.address) ?? null };
  });
}
// What `tipOn` takes for a tooltip that names a session.
export const tipNaming = (t, who) => ({
  draws: (line, read = null) =>
    read
      ? [
          ...pieces(line, who).flatMap(({ app }) => (hasMark(app) ? [icon(t, app)] : [])),
          div().min_w(0).child(read(line)),
        ]
      : named(t, line, who),
  adds: (words) => iconsPx(words, who),
});
const iconsPx = (words, who) => pieces(words, who).reduce((sum, { app }) => sum + (app ? iconPx(app) : 0), 0);
export const namedPx = (words, who) => textPx(words, TEXT) + iconsPx(words, who);
