// The few words on a link, for its tooltip: what it is, and under that where it stands or what a press does. Two lines at most. It's there at
// once, from what's known here already. What isn't, like a web page's title, has `looks`, which asks for it once you rest on it
// (link-looks.js), and the link's own address stands there till then, or for good.

import { home } from "herdr";
import { DOC_LIST, NEEDS_DOCS } from "./docs-page.js";
import { clock, day, daysAgo } from "./format.js";
import { textPx, wordLines } from "./lines.js";
import { githubOf } from "./link-asks.js";
import { foundOf, isDue, lookUp } from "./link-looks.js";
import { inTheme } from "./link-spots.js";
import { LINKS, linkKey } from "./links.js";
import { ICON, TEXT } from "./look.js";
import { isWeb } from "./outward.js";
import { changesPull } from "./pull-address.js";
import { goesTo, isOtherAddress, mayBeFolder, partsOf } from "./open-file.js";
import { plain, resolvePath, sectionOf } from "./markdown.js";
import { told, toldKept } from "./tell.js";
import { LINE } from "./tip-face.js";
import { bare } from "./titles.js";
import { shared } from "./one-read.js";

const ROOM = LINE - ICON - 6; // What a line has beside the icon.
const oneLine = (words, room = ROOM) => wordLines(words, TEXT, room, 1)[0] ?? "";
// "at 3:40pm", "yesterday", "on Friday", "on December 5".
const when = (at, now = Date.now()) => {
  const days = daysAgo(at, now);
  return days <= 0 ? `at ${clock(at)}` : days === 1 ? "yesterday" : `on ${day(at, { now, spelled: true })}`;
};

// "Pull request #12 on GitHub, merged at 9:07am", or without the site where that has no room, since a time cut off says nothing.
const standing = (what, on, stands, at) => {
  const end = stands ? `, ${stands}${at ? ` ${when(at)}` : ""}` : "",
    all = `${what} ${on}${end}`;
  return textPx(all, TEXT) <= ROOM ? all : oneLine(`${what}${end}`);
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
        (toldKept(DOC_LIST) ?? []).map((doc) => [fold(doc.path), { ...doc, needs: needs.has(fold(doc.path)) }]),
      ),
    };
  }
  return docs.by.get(fold(path));
}

const MOST_SHOWN = 200; // More letters than any line has room for, so a huge address isn't measured letter by letter.
// An address that fits on one line: whose it is, and as much of its end as there's room for, which is what tells two of them apart.
export function shortAddress(link, room = LINE) {
  const [, host, rest] = /^(\/?[^/]+)(.*)$/.exec(link.replace(/^https?:\/\/(www\.)?/i, "")) ?? [, link, ""];
  let end = rest.replace(/\/$/, "");
  if (end.length > MOST_SHOWN) end = end.slice(-MOST_SHOWN);
  else if (textPx(host + end, TEXT) <= room) return host + end;
  while (end && textPx(`${host}/…${end}`, TEXT) > room) end = end.slice(1);
  return `${host}/…${end}`;
}

// Where a press on a file takes you, as open-file.js has it.
const PLACES = {
    docs: "Opens in Docs",
    picture: "Opens the picture",
    program: "Opens in its usual app",
    files: "Opens in Files",
    folder: "Opens in its own window",
  },
  whereTo = (path, line, inFiles) => {
    const to = inFiles && goesTo(path) === "docs" ? "files" : goesTo(path);
    return line && ["docs", "files"].includes(to)
      ? `${PLACES[to]} at line ${line}`
      : mayBeFolder(path) // Nothing is looked up to tell.
        ? "Opens the file or folder"
        : PLACES[to];
  };

const NOWHERE = "There's nothing there"; // A file or a folder that a link in a doc names.
const SIDE = "mods/tc-side/",
  GLOBE = `${SIDE}globe.svg`,
  PULL = `${SIDE}git-pull-request.svg`,
  placeOf = ({ host }) => (host === "github.com" ? "GitHub" : host);
// What each kind of thing on GitHub is called before anything is known of it, from its address alone, and after.
const KINDS = {
  pull: { icon: PULL, name: ({ id }) => `Pull request #${id}`, is: ({ id }) => `Pull request #${id}` },
  issue: { icon: `${SIDE}circle-dot.svg`, name: ({ id }) => `Issue #${id}`, is: ({ id }) => `Issue #${id}` },
  commit: { icon: `${SIDE}git-commit.svg`, name: ({ id }) => `Commit ${id.slice(0, 7)}`, is: () => "Commit" },
  run: { icon: `${SIDE}circle-dots.svg`, name: () => "CI run", is: () => "CI run" },
  release: { icon: GLOBE, name: ({ id }) => `Release ${id}`, is: () => "Release" },
  repo: { icon: GLOBE, name: ({ repo }) => repo, is: () => "Repo" },
  file: { icon: "mods/tc-docs/file-text.svg", name: ({ id }) => id },
};
const STANDS = {
  merged: { icon: PULL, hue: "finished" },
  passed: { icon: `${SIDE}check-bold.svg`, hue: "finished" },
  failed: { icon: `${SIDE}circle-x.svg`, hue: "wrong" },
};
// The end of a path that has room, since that's what tells two files apart.
const endOf = (path) => {
  if (textPx(path, TEXT) <= ROOM) return path;
  let end = path;
  while (end && textPx(`…${end}`, TEXT) > ROOM) end = end.slice(1);
  return `…${end}`;
};
function onGitHub(what, found) {
  const kind = KINDS[what.kind],
    on = `on ${placeOf(what)}`;
  if (!found?.kind)
    return {
      title: what.kind === "file" ? endOf(what.id) : oneLine(kind.name(what)),
      icon: kind.icon,
      hue: "muted",
      under: oneLine(
        what.kind === "repo" ? `Repo ${on}` : `${what.line ? `Line ${what.line} in ` : "In "}${what.repo} ${on}`,
      ),
    };
  const { title, stands, at, about } = found;
  return {
    title: oneLine(what.kind === "commit" ? bare(title) : title),
    icon: kind.icon,
    hue: "muted",
    ...STANDS[stands],
    // Whose it is says more than that it's on GitHub, where nothing says how it stands.
    under: about
      ? oneLine(about)
      : standing(kind.is(what), stands || what.kind === "repo" ? on : `in ${what.repo}`, stands, at),
  };
}
// Any page, by the title it gave or else its address. `looks` goes with what may still be asked for.
function onTheWeb(link) {
  const found = foundOf(link),
    github = githubOf(link),
    looks = isDue(link) ? { looks: (cx, still) => lookUp(link, cx, still) } : {};
  if (github && (found?.kind || !found)) return { ...onGitHub(github, found), ...looks };
  const [host] = shortAddress(link, Infinity).split("/");
  return found
    ? { title: oneLine(found.title), icon: GLOBE, hue: "muted", under: oneLine(host), ...looks }
    : {
        title: shortAddress(link, ROOM),
        icon: GLOBE,
        hue: "muted",
        under: "Opens in your browser",
        bare: true,
        ...looks,
      };
}

const decoded = (words) => {
  try {
    return decodeURIComponent(words);
  } catch {
    return words; // A lone %.
  }
};
// A mail address, a phone number or another program's own address.
const otherAddress = (link) => oneLine(decoded(link.replace(/^(?:mailto|tel|sms):/i, "").replace(/\?.*$/, "")), LINE);

// The first words from a piece on, without the marks. A place can be marked by HTML alone, with its words after it.
const wordsFrom = (blocks, at) => {
  for (const { text } of blocks.slice(at, at + 3)) {
    const [words] = plain((text ?? "").replace(/<[^>]*>/g, "").trim()).split("\n");
    if (words) return words;
  }
  return "A place further on";
};
// A part of the page the link is on: its heading, as it's written there.
function onThisPage(link, { title = null, blocks = null, tldr = null }) {
  if (!blocks) return null;
  const at = sectionOf({ title, blocks, tldr }, link);
  if (at === null) return "There's no section by that name";
  return {
    title: at === -1 ? "The top" : oneLine(wordsFrom(blocks, at)),
    under: "On this page",
  };
}

// `from` is the doc the link is in, for one written from there, or null when nobody knows. `page` is that one as it's read, { title, blocks },
// for a link to a part of it. `inFiles` is for a page Files or Changes shows, where Markdown opens in Files too, all of it or only
// what's in the folder it names, and what Herdr can't open isn't copied. `away` is for a page on another computer, and `dead` has the links
// that are known to lead nowhere (dead-links.js). Null where there's nothing to say.
export function linkSays(link, from = null, { page = {}, inFiles = false, away = false, dead = null } = {}) {
  if (!link) return null;
  if (link.startsWith("#")) return onThisPage(link, page);
  const changes = changesPull(link);
  if (changes) return { title: `Pull request #${changes.number}`, icon: PULL, under: "Open in Changes" };
  const key = linkKey(link),
    fact = key && told(LINKS)?.get(key);
  if (fact) {
    const says = fact.what.startsWith("CI") ? fact.says.replace(/^CI /, "") : fact.says, // "CI run, passed".
      what = fact.what.replace(/ on GitHub$/, "");
    return {
      title: oneLine(bare(fact.title)),
      icon: fact.icon,
      hue: fact.color,
      under: standing(
        fact.kind ? `${fact.kind}, ${what.charAt(0).toLowerCase()}${what.slice(1)}` : what,
        "on GitHub",
        says,
        fact.at,
      ),
    };
  }
  if (isWeb(link)) return onTheWeb(link);
  if (isOtherAddress(link))
    return inFiles ? otherAddress(link) : { title: otherAddress(link), under: "Copies the address" };
  // As a press has it (tc-docs/main.js, openFile).
  if (/^(?:file:)?[\\/]{2}(?![\\/]|[a-z]:)/i.test(link) || (!from && !/^(?:[a-z]:|file:|~?[\\/])/i.test(link))) {
    const path = shortAddress(partsOf(link).path);
    return inFiles ? path : { title: path, under: "Copies the path" };
  }
  const isIn = (path) => (typeof inFiles === "string" ? fold(path).startsWith(fold(inFiles)) : inFiles);
  // Files reads those there as text, whatever they are, and nothing else opens them.
  if (away) {
    const { path, line } = partsOf(link),
      whole = resolvePath(path, from ?? "");
    return whole
      ? {
          title: shortAddress(whole),
          under: !isIn(whole) ? "On another computer" : line ? `${PLACES.files} at line ${line}` : PLACES.files,
        }
      : null;
  }
  const root = home().replace(/\\/g, "/"),
    at = partsOf(link),
    path = resolvePath(at.path.replace(/^~(?=[\\/])/, root), (from ?? "").replace(/\\/g, "/")),
    doc = path && docAt(path);
  if (doc)
    return {
      title: oneLine(doc.title),
      icon: "mods/tc-docs/file-text.svg",
      hue: doc.needs ? "needs" : "muted",
      // A heading in it is said by its link's own words, since that doc isn't read for this.
      under: oneLine(
        at.section
          ? `${doc.needs ? "Needs you, opens" : "Opens"} at “${decoded(at.section).replace(/-+/g, " ").trim()}”`
          : `${doc.needs ? "Needs you" : doc.says || "Doc"}, updated ${when(doc.at)}`,
      ),
    };
  return path
    ? {
        title: shortAddress(fold(path).startsWith(`${fold(root)}/`) ? `~${path.slice(root.length)}` : path),
        under: dead?.has(link) ? NOWHERE : whereTo(path, at.line, isIn(path)),
      }
    : null;
}
// With the theme's own color for its icon.
export const linkTip = (t, link, from, how) => inTheme(t, linkSays(link, from, how));
// The same for the links written in a doc, { path, title, blocks }.
export const saysIn =
  (t, doc, how = {}) =>
  (link) =>
    linkTip(t, link, doc.path, { ...how, page: doc });
