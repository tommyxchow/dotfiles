// The panel reads the exit code, even for failures. Setting up a checkout needs a successful command.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";

export const runGit = (cwd, args) =>
  new Promise((done) =>
    execFile(
      "git",
      [
        "-c",
        "user.name=t",
        "-c",
        "user.email=t@example.com",
        "-c",
        "commit.gpgsign=false",
        "-c",
        "core.autocrlf=false",
        ...args,
      ],
      { cwd, encoding: "utf8", maxBuffer: 1e8 },
      (error, stdout, stderr) => done({ code: error ? (error.code ?? 1) : 0, stdout, stderr }),
    ),
  );

export async function gitAt(cwd, ...args) {
  const said = await runGit(cwd, args);
  assert.equal(said.code, 0, `${args.join(" ")}: ${said.stderr}`);
  return said.stdout.trim();
}
