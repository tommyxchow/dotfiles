// A file's git status letter's color, the same in Changes and Files: added green, deleted or
// conflicted red, renamed or copied blue, and modified amber, as GitHub and VS Code draw it,
// so a modified file never reads as a deleted one.
export const statusColor = (status, t) =>
  status === "A"
    ? t.added_words
    : status === "D" || status === "U"
      ? t.removed
      : status === "R" || status === "C"
        ? t.renamed
        : t.changed;
