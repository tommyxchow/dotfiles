// Which version of a picture's file one is: the name of a copy of it begins with this (doc-pictures.mjs), and a mark on that copy says it too
// (close-up.mjs). It goes by when the file was saved, so nothing has to be read, and not by how long it is, since docs-pictures packs a file
// into fewer bytes and leaves its time.
import { createHash } from "node:crypto";
import { stat } from "node:fs/promises";

export const idOf = (path, { mtimeMs }) =>
  createHash("sha1")
    .update(`${path}|${Math.round(mtimeMs)}`)
    .digest("hex")
    .slice(0, 16);
export const idNow = (path) =>
  stat(path).then(
    (its) => idOf(path, its),
    () => null,
  );
