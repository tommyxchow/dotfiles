import assert from "node:assert/strict";
import fs from "node:fs";

// Interrupt just the child doing the backup, after its test home and local remote exist.
export function interrupt(c, body) {
  const file = c.state("fault.cjs");
  const loaded = c.state("loaded");
  fs.writeFileSync(
    file,
    `${body}\nrequire("node:module").syncBuiltinESMExports();
    require("node:fs").writeFileSync(${JSON.stringify(loaded)}, "ready");`,
  );
  c.env.NODE_OPTIONS = `--require "${file.replaceAll("\\", "/")}"`;
  try {
    const result = c.run("send");
    assert.ok(fs.existsSync(loaded), result.out);
    fs.unlinkSync(loaded);
    return result;
  } finally {
    delete c.env.NODE_OPTIONS;
  }
}
