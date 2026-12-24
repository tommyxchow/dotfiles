// The few words on a link, for its tooltip: what it is, and under that where it stands. Two lines at most. It's all known here already, so
// nothing is fetched, and a link nothing is known of says its address.

import { home, shared } from "herdr";
import { DOC_LIST, NEEDS_DOCS } from "./docs-page.js";
import { clock, day, daysAgo } from "./format.js";
import { textPx, wordLines } from "./lines.js";
import { inTheme } from "./link-spots.js";
import { LINKS, linkKey } from "./links.js";
import { ICON, TEXT } from "./look.js";
import { isWeb } from "./outward.js";
import { goesTo, isOtherAddress, mayBeFolder, partsOf } from "./open-file.js";
import { resolvePath } from "./markdown.js";
import { told } from "./tell.js";
import { LINE } from "./tip-face.js";
import { bare } from "./titles.js";

const ROOM = LINE - ICON - 6; // What a line has beside the icon.
const oneLine = (words, room = ROOM) => wordLines(words, TEXT, room, 1)[0] ?? "";
// "at 3:40pm", "yesterday", "on Friday", "on December 5".
const when = (at, now = Date.now()) => {
  const days = daysAgo(at, now);
  return days <= 0 ? `at ${clock(at)}` : days === 1 ? "yesterday" : `on ${day(at, { now, spelled: true })}`;
};

// The docs by their paths. Herdr copies the whole list for each asking, and a page asks for every link it draws, so it's looked at again after a moment.
const LASTS = 2000;
const fold = (path) => path.replace(/\\/g, "/").toLowerCase();
let docs = null;
function docAt(path) {
  if (!docs || Date.now() - docs.at > LASTS) {
    const needs = new Set((shared(NEEDS_DOCS) ?? []).map((doc) => fold(doc.path)));
    docs = {
      at: Date.now(),
      by: new Map(
        (shared(DOC_LIST) ?? []).map((doc) => [fold(doc.path), { ...doc, needs: needs.has(fold(doc.path)) }]),
      ),
    };
  }
  return docs.by.get(fold(path));
}

// An address that fits on one line: whose it is, and as much of its end as there's room for, which is what tells two of them apart.
export function shortAddress(link, room = LINE) {
  const [, host, rest] = /^(\/?[^/]+)(.*)$/.exec(link.replace(/^https?:\/\/(www\.)?/i, "")) ?? [, link, ""];
  let end = rest.replace(/\/$/, "");
  if (textPx(host + end, TEXT) <= room) return host + end;
  while (end && textPx(`${host}/…${end}`, TEXT) > room) end = end.slice(1);
  return `${host}/…${end}`;
}

// Where a press on a file takes you, as open-file.js has it.
const PLACES = {
    docs: "Opens in Docs",
    picture: "Opens the picture",
    program: "Opens in its usual app",
    files: "Opens in Files",
    folder: "Opens the folder",
  },
  whereTo = (path, line) =>
    line && ["docs", "files"].includes(goesTo(path))
      ? `${PLACES[goesTo(path)]} at line ${line}`
      : mayBeFolder(path) // Nothing is looked up to tell.
        ? "Opens the file or folder"
        : PLACES[goesTo(path)];

// `from` is the doc the link is in, for one written from there, or null when nobody knows. Null for a link to a part of the same page.
export function linkSays(link, from = null) {
  if (!link || link.startsWith("#")) return null;
  const key = linkKey(link),
    fact = key && told(LINKS)?.get(key);
  if (fact) {
    const says = fact.what.startsWith("CI") ? fact.says.replace(/^CI /, "") : fact.says; // "CI run, passed".
    return {
      title: oneLine(bare(fact.title)),
      icon: fact.icon,
      hue: fact.color,
      under: oneLine(`${fact.what}, ${says}${fact.at ? ` ${when(fact.at)}` : ""}`),
    };
  }
  if (isWeb(link)) return shortAddress(link);
  if (isOtherAddress(link)) return "Copies the address";
  // As a press has it (tc-docs/main.js, openFile).
  if (/^(?:file:)?[\\/]{2}(?![\\/]|[a-z]:)/i.test(link) || (!from && !/^(?:[a-z]:|file:|~?[\\/])/i.test(link)))
    return "Copies the path";
  const root = home().replace(/\\/g, "/"),
    at = partsOf(link),
    path = resolvePath(at.path.replace(/^~(?=[\\/])/, root), (from ?? "").replace(/\\/g, "/")),
    doc = path && docAt(path);
  if (doc)
    return {
      title: oneLine(doc.title),
      icon: "mods/tc-docs/file-text.svg",
      hue: doc.needs ? "needs" : "muted",
      under: oneLine(`${doc.needs ? "Needs you" : doc.says || "Doc"}, updated ${when(doc.at)}`),
    };
  return path
    ? {
        title: shortAddress(fold(path).startsWith(`${fold(root)}/`) ? `~${path.slice(root.length)}` : path),
        under: whereTo(path, at.line),
      }
    : null;
}
// With the theme's own color for its icon.
export const linkTip = (t, link, from) => inTheme(t, linkSays(link, from));
// The same for the links written in a doc.
export const saysIn = (t, doc) => (link) => linkTip(t, link, doc.path);
