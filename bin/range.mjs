// A recap of any days, for `activity recap` (activity.mjs): what herdr-app/shared/range-told.js tells of them, with what only this computer has, which is
// the pictures, the docs and the pages of the days before. It prints nothing and never runs by itself.

import fs from "node:fs";
import path from "node:path";
import { entriesOf, summariesOf } from "../herdr-app/shared/activity.js";
import { literal } from "../herdr-app/shared/markdown.js";
import { DECIDED, OPEN, firstIn, placesIn, rangeDoc, rangeText } from "../herdr-app/shared/range-text.js";
import { rangeTold } from "../herdr-app/shared/range-told.js";
import { withFront } from "../herdr-app/shared/today-front.js";
import { address, frontsKept } from "./today.mjs";
import { linkOf, pictureOf } from "./today-front.mjs";

const SHOWN = 6, // Rows of a list on the page, which is as many as Today has. Its text has all of them.
  KEEP_MS = 7 * 86_400_000,
  NAME = /^\d{4}-\d\d-\d\d--\d{4}-\d\d-\d\d\.md$/;

// `lines` are the whole log's and `asks` the requests in it that count. `page` is the doc called Today, `docs` the folder of all docs, and `history` and
// `copies` are where its days before are.
export function rangeOf({ from, to }, { lines, asks, reportOf, docs, page, history, copies, now = Date.now() }) {
  const folder = slashed(path.dirname(page)),
    absolute = (link, from = folder) => (link && /^\.\.?\//.test(link) ? path.posix.join(from, link) : link);
  const whole = (picture) =>
    picture && {
      ...picture,
      ...Object.fromEntries(
        ["src", "was", "light"].flatMap((name) => (picture[name] ? [[name, absolute(picture[name])]] : [])),
      ),
      ...(picture.small && { small: whole(picture.small) }),
    };
  return rangeTold({
    from,
    to,
    entries: entriesOf(lines),
    asks,
    closes: lines.filter(({ closed }) => closed),
    summaries: summariesOf(lines, now),
    pages: frontsKept(history, copies, page, from),
    now,
    reportOf,
    pictureOf: (story) => whole(pictureOf(story, docs, { fits: true })),
    linkOf: (story) => absolute(linkOf(story, docs), address(folder)), // A link's own folder has its signs as the rest of it does.
  });
}
const slashed = (file) => file.replaceAll("\\", "/");

// Writes one where Docs can open it, and says where. What the front page draws of it is in the comment every page of Today has, and under it's all of it
// as text. Those of a week ago go, since each can be made again.
export function writeRange(told, into, now = Date.now()) {
  const { from, to, name, says, top, projects } = told,
    places = placesIn(told),
    isWrong = ({ kind }) => kind === "wrong",
    wrongs = projects.flatMap(({ open }, i) => open.filter(isWrong).map((line) => ({ line, place: places[i][OPEN] }))),
    front = {
      stories: [],
      went: [],
      says,
      better: top,
      day: { groups: [], counts: {} },
      range: {
        from,
        to,
        name,
        copy: rangeText(told),
        first: firstIn(told),
        of: projects.length,
        many: projects.reduce((sum, { changed }) => sum + changed.length, told.unsaid),
        // How many requests are open, which is without the pull requests in the same lists.
        asked: projects.flatMap(({ open }) => open).filter(({ kind }) => kind === "asked").length,
        // The page has what's still wrong in one place, over all projects. Its text has it first under "Still open" of each.
        ...(wrongs.length && {
          wrong: {
            lines: wrongs.slice(0, SHOWN).map(({ line }) => line),
            many: wrongs.length,
            place: (wrongs[SHOWN] ?? wrongs[0]).place, // Where the first of those it doesn't show is.
          },
        }),
        projects: projects
          .map((one, i) => ({
            ...one,
            open: one.open.filter((line) => !isWrong(line)),
            places: { decided: places[i][DECIDED], open: places[i][OPEN] },
          }))
          .filter(({ decided, open }) => decided.length + open.length)
          .map(({ name, decided, open, places }) => ({
            name,
            decided: decided.slice(0, SHOWN),
            open: open.slice(0, SHOWN),
            counts: { decided: decided.length, open: open.length },
            places,
          })),
      },
    },
    file = path.join(into, `${from}--${to}.md`);
  fs.mkdirSync(into, { recursive: true });
  for (const old of fs.readdirSync(into).filter((one) => NAME.test(one)))
    try {
      if (now - fs.statSync(path.join(into, old)).mtimeMs > KEEP_MS) fs.unlinkSync(path.join(into, old));
    } catch {} // Another one took it, or has it open.
  fs.writeFileSync(file, withFront(rangeDoc(told, { literal, address }), front));
  return file;
}
