import { execFileSync } from "node:child_process";
import fs from "node:fs";

export const list = (c, ...lines) => fs.writeFileSync(c.state("left-out"), `${lines.join("\n")}\n`);
export const local = (c, branch, ...args) =>
  execFileSync("git", ["--git-dir", c.state(`${branch}.git`), ...args], { env: c.env, encoding: "utf8" }).trim();
