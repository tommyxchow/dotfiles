// Every commit a file has had, in the tree's place (side-list.js). A press opens that one in Changes, at this file.

import { div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { exec } from "herdr";
import { count, day } from "./shared/format.js";
import { TEXT, WORDS_TALL } from "./shared/look.js";
import { isChangeShown, openChange } from "./shared/open-changes.js";
import { row as listRow } from "./shared/row.js";
import { basename } from "./shared/sessions.js";
import { HISTORY_MOST, historyArgs, parseHistory, titleOf } from "./shared/blame.js";

export const TALL = 46; // Two lines of words.

// Whose changes a file's commits are among, for Changes to open: the folder shown, or the file's own where that's in another repo. `path` is
// what its repo calls it.
export function repoOf(panel, file, path) {
  const { cwd, on, target } = panel.location();
  return path === file.path && file.abs === panel.absOf(path)
    ? { folder: cwd, on, target }
    : { folder: file.abs.replace(/[\\/][^\\/]*$/, "") || "/", on: panel.onOf(file) ?? null, target };
}

export class History {
  constructor(panel) {
    this.panel = panel;
  }
  open(file, cx) {
    this.panel.side.open(this.list(file), cx);
  }
  list(file) {
    const { panel } = this,
      on = panel.onOf(file),
      dir = file.abs.replace(/[\\/][^\\/]*$/, "") || "/",
      change = ({ sha, path }) => ({
        id: `history-${sha}`,
        ...repoOf(panel, file, path),
        ...{ compare: "commit", commit: sha, path },
      });
    return {
      kind: "history",
      title: basename(file.path),
      empty: "No commit has this file yet",
      front: true,
      tall: TALL,
      load: async () => {
        const { code, stdout } = await exec("git", historyArgs(basename(file.abs)), { cwd: dir, on });
        if (code !== 0) throw new Error("Couldn't read this file's history");
        const rows = parseHistory(stdout).map((one) => ({ ...one, key: one.sha }));
        return {
          rows,
          note: rows.length < HISTORY_MOST ? count(rows.length, "commit") : `Last ${count(rows.length, "commit")}`,
        };
      },
      isOn: (one) => isChangeShown(change(one)),
      go: (one) => openChange(change(one)),
      row: historyRow,
    };
  }
}

export const historyRow = (t, { subject, author, at }, on) =>
  listRow(t, on)
    .h(TALL)
    .child(
      v_flex()
        .flex_1()
        .min_w(0)
        .text_size(TEXT)
        .line_height(WORDS_TALL)
        .child(div().truncate().child(titleOf(subject)))
        .child(
          div()
            .truncate()
            .text_color(on ? t.muted : t.dim)
            .child(`${day(at, { time: true })}, ${author}`),
        ),
    );
