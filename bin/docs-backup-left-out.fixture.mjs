// What the tests of the left-out list share, beside docs-backup.fixture.mjs.
import fs from "node:fs";
import path from "node:path";

export const list = (c, ...lines) => fs.writeFileSync(c.state("left-out"), `${lines.join("\n")}\n`);
// A folder beside ~/docs, which the backup never looks in by itself.
export const outside = (c, file, text) => {
  const at = path.join(c.docs, "..", "outside", file);
  fs.mkdirSync(path.dirname(at), { recursive: true });
  fs.writeFileSync(at, text);
};
export const linkTo = (c, folder, name) => fs.symlinkSync(path.join(c.docs, "..", "outside", folder), name, "junction");
// Has the sender run this first.
export function sendWith(c, body) {
  const file = c.state("fault.cjs");
  fs.writeFileSync(
    file,
    `const fs = require("node:fs"), cp = require("node:child_process");\n${body}\nrequire("node:module").syncBuiltinESMExports();`,
  );
  c.env.NODE_OPTIONS = `--require "${file.replaceAll("\\", "/")}"`;
  try {
    return c.run("send");
  } finally {
    delete c.env.NODE_OPTIONS;
  }
}
