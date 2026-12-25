// What a row under Unpushed says: work that's in no commit yet, or in commits GitHub hasn't got, so it's only on this computer.

import { computer } from "./shared/leave.js";

const many = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

// Whether that's what `row` is. One another session is landing, or with a page on GitHub, says how it stands instead.
export const isOnlyHere = (row) => !row.url && ["lines", "push"].includes(row.state);

// A file by its name, and one whose name alone tells nothing in words.
/** @type {[RegExp, string][]} */
const WORDS = [[/(^|\/)\.claude\/settings(\.local)?\.json$/, "Claude settings"]];
const named = (path) => WORDS.find(([is]) => is.test(path))?.[1] ?? path.replace(/\/$/, "").split("/").at(-1);
// What it is in a line, the longest first, for the row to take the first that fits whole. The heading's tooltip says where it is. One the
// script last looked at before it gave the files has none.
export function saysOf({ state, count, files = [], changed = 0, name }) {
  const what =
    state === "push"
      ? [many(count, "commit")]
      : changed === 1
        ? [`${named(files[0])} changed`, "1 file changed"]
        : [changed ? `${many(changed, "file")} changed` : "Changes"];
  return [`${what[0]} in ${name}`, ...what];
}
// For Home: { name, says }.
export const onHome = (row) => ({ name: saysOf(row)[0], says: row.state === "push" ? "to push" : "not committed" });

// For its card: which files, why it's listed, and who should save it. `by` are the sessions in its folder, and `opens` the one a click
// goes to, which is HQ where only that is there.
const listed = (files, more) =>
  more > 0
    ? `${files.join(", ")} and ${more} more`
    : [files.slice(0, -1).join(", "), files.at(-1)].filter(Boolean).join(" and ");
export function whyOf(row, by = [], opens = null) {
  const { state, count, files = [], changed = 0 } = row,
    commits = state === "push",
    one = commits ? count === 1 : changed === 1,
    names = !commits && changed > 1 ? `${listed(files.map(named), changed - files.length)}. ` : "",
    does = commits ? "push" : "commit",
    it = one ? "it" : "them",
    who = by[0] ?? (by.length ? null : opens); // One that has just started has no name yet.
  const why = commits
    ? `${one ? "It isn't" : "They aren't"} on GitHub yet, so ${computer()} has the only copy.`
    : `${one ? "It isn't in a commit" : "They aren't in a commit"} yet, so a push leaves ${it} out and ${computer()} has the only copy.`;
  const saves =
    by.length > 1
      ? `One of the sessions that share this folder should ${does} ${it}.`
      : who
        ? `${who} works in this folder and should ${does} ${it}.`
        : by.length
          ? `The session in this folder should ${does} ${it}.`
          : `No session is open there, so ask one to ${does} ${it}.`;
  return `${names}${why} ${saves}`;
}
