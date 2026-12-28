// What the checks print, read and said in plain words, and when they may run. Run with `node --test`.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gather, isTrusted, parseDart, parseLint, parseTypes, upFrom } from "./check-file.mjs";
import { plainly } from "./problem-words.js";

test("a folder counts as trusted when it or one it's in was said yes to", () => {
  const projects = {
    "C:/work/api": { hasTrustDialogAccepted: true },
    "C:/work/other": { hasTrustDialogAccepted: false },
    "/Users/me/code": { hasTrustDialogAccepted: true },
  };
  assert.equal(isTrusted(["C:\\work\\api"], projects), true);
  assert.equal(isTrusted(["C:/work/api/packages/web"], projects), true);
  assert.equal(isTrusted(["/Users/me/code/app"], projects), true);
  assert.equal(isTrusted(["C:/trees/api-fix", "C:/work/api"], projects), true, "a worktree of a trusted one");
  assert.equal(isTrusted(["C:/work/other"], projects), false);
  assert.equal(isTrusted(["C:/work/api-copy"], projects), false, "a name that only starts the same");
  assert.equal(isTrusted(["C:/work"], projects), false);
  assert.equal(isTrusted(["C:/work/api"], undefined), false);
});

test("the settings are looked for from the file's folder up to the project's, and no further", () => {
  const root = resolve("/a/b");
  assert.deepEqual(upFrom(join(root, "c", "d"), root), [join(root, "c", "d"), join(root, "c"), root]);
  assert.deepEqual(upFrom(root, root), [root]);
});

test("the type check's lines are read, with what's said further in, for this file only", () => {
  const dir = resolve("/p"),
    out = [
      "src/a.ts(3,5): error TS2554: Expected 3 arguments, but got 2.",
      "src/b.ts(1,1): error TS2304: Cannot find name 'x'.",
      "  Not a.ts's.",
      "src/a.ts(7,2): error TS2322: Type 'A' is not assignable to type 'B'.",
      "  Type 'number' is not assignable to type 'string'.",
      "Found 3 errors in 2 files",
    ].join("\r\n");
  const found = parseTypes(out, join(dir, "src", "a.ts"), dir);
  assert.deepEqual(
    found.map(({ line, at, rule }) => [line, at, rule]),
    [
      [2, 4, "TS2554"],
      [6, 1, "TS2322"],
    ],
  );
  assert.equal(plainly(found[1]), "This has to be a string, and it's a number");
});

test("both linters' ways of saying it are read, and what isn't theirs is no answer", () => {
  const eslint = [
    {
      messages: [
        {
          ruleId: "no-undef",
          severity: 2,
          message: "'b' is not defined.",
          line: 5,
          column: 3,
          endLine: 5,
          endColumn: 4,
        },
        { ruleId: null, severity: 1, message: "File ignored" },
      ],
    },
  ];
  assert.deepEqual(parseLint(JSON.stringify(eslint)), [
    { line: 4, at: 2, to: 3, own: "'b' is not defined.", rule: "no-undef", isWarning: false },
  ]);
  const oxlint = {
    diagnostics: [
      {
        message: "Unexpected re-assignment of `const` variable a.",
        code: "eslint(no-const-assign)",
        severity: "warning",
        labels: [{ span: { line: 1, column: 7, length: 1 } }, { span: { line: 7, column: 5, length: 1 } }],
      },
    ],
  };
  const [one] = parseLint(JSON.stringify(oxlint));
  assert.deepEqual([one.line, one.at, one.to, one.rule, one.isWarning], [6, 4, 5, "no-const-assign", true]);
  assert.equal(parseLint("Oops! Something went wrong!"), null);
  assert.equal(parseLint(""), null);
});

test("Dart's analyzer is read", () => {
  const place = { start: { line: 3, column: 5 }, end: { line: 3, column: 9 } };
  const said = {
    diagnostics: [{ code: "x", severity: "INFO", location: { range: place }, problemMessage: "Unused." }],
  };
  assert.deepEqual(parseDart(`Analyzing...\n${JSON.stringify(said)}`), [
    { line: 2, at: 4, to: 8, own: "Unused.", rule: "x", isWarning: true },
  ]);
  assert.equal(parseDart("no"), null);
});

test("a line's worst comes first, and what two checks both say is there once", () => {
  const lines = ["one", "two two"],
    one = { line: 1, at: 4, to: null, by: "x" };
  const found = gather(
    [
      { ...one, own: "'q' is never read", rule: "a", isWarning: true },
      { ...one, own: "'b' is declared but its value is never read.", rule: "TS6133", isWarning: false },
      { ...one, own: "'b' is defined but never used.", rule: "no-unused-vars", isWarning: true },
      { ...one, line: 9, own: "past the end", rule: "a" },
    ],
    lines,
  );
  assert.deepEqual(
    found.map(({ says, words }) => [says, words]),
    [
      ["Nothing uses b", "two two"],
      ["'q' is never read", "two two"],
    ],
  );
});

test("TypeScript's sentences are said plainly, and a name keeps its letters", () => {
  const says = (rule, own) => plainly({ rule, own });
  for (const [rule, own, plain] of [
    ["TS2554", "Expected 1 arguments, but got 0.", "This needs 1 value, and gets 0"],
    ["TS2554", "Expected 1-2 arguments, but got 3.", "This needs 1 to 2 values, and gets 3"],
    [
      "TS2322",
      "Type 'string | undefined' is not assignable to type 'string'.\n  Type 'undefined' is not assignable to type 'string'.",
      "This can be undefined, and has to be a string",
    ],
    [
      "TS2345",
      "Argument of type '{ a: number; }' is not assignable to parameter of type 'string'.",
      "This has to be a string, and it's an object",
    ],
    [
      "TS2551",
      "Property 'lenght' does not exist on type 'string'. Did you mean 'length'?",
      "There's no lenght here. Did you mean length?",
    ],
    ["TS18047", "'node' is possibly 'null'.", "Here node can be null"],
    ["TS2739", "Type '{}' is missing the following properties from type 'P': b, c", "This lacks b and c"],
    [
      "TS2740",
      "Type '{}' is missing the following properties from type 'P': a, b, c, d, and 3 more.",
      "This lacks a, b, c, d and 3 more",
    ],
    ["TS2741", "Property 'b' is missing in type '{}' but required in type 'P'.", "This lacks b"],
    ["TS2307", "Cannot find module './gone' or its corresponding type declarations.", "There's no file ./gone"],
    ["TS2769", "No overload matches this call.\n  Cannot assign to 'x'.", "No overload matches this call"],
    ["TS9999", "Something new is wrong.", "Something new is wrong"],
    [
      "react-hooks/exhaustive-deps",
      "React Hook has a missing dependency: 'a'. Include it.",
      "React Hook has a missing dependency: 'a'. Include it.",
    ],
    [null, "Parsing error: Unexpected token `}`", "Parsing error: Unexpected token }"],
  ])
    assert.equal(says(rule, own), plain);
});

test("a project nobody trusted has nothing of its own run, and a file nothing checks says so", () => {
  const dir = realpathSync.native(mkdtempSync(join(tmpdir(), "check-file-"))), // As Git says it, since GitHub's temp folder has a short name.
    here = dirname(fileURLToPath(import.meta.url));
  try {
    const project = join(dir, "project");
    mkdirSync(project);
    execFileSync("git", ["init", "-q", project]);
    // Settings that leave a trace when they're run.
    writeFileSync(
      join(project, "eslint.config.mjs"),
      `import fs from "fs"; fs.writeFileSync("ran", ""); export default [];`,
    );
    writeFileSync(join(project, "a.js"), "b();\n");
    writeFileSync(join(project, "a.txt"), "b\n");
    const check = (name, ...account) =>
      JSON.parse(
        execFileSync(process.execPath, [join(here, "check-file.mjs"), join(project, name), ...account], {
          env: { ...process.env, HOME: dir, USERPROFILE: dir, CLAUDE_CONFIG_DIR: dir },
          encoding: "utf8",
        }),
      );
    assert.match(check("a.js").why, /trusted in Claude Code/);
    assert.throws(() =>
      execFileSync(process.execPath, ["-e", `require("fs").readFileSync("ran")`], { cwd: project, stdio: "pipe" }),
    );
    assert.match(check("a.txt").why, /Nothing here checks/);
    mkdirSync(join(dir, ".claude2"));
    const trust = JSON.stringify({ projects: { [project]: { hasTrustDialogAccepted: true } } });
    writeFileSync(join(dir, ".claude2/.claude.json"), trust);
    assert.match(check("a.js", "claude").why, /trusted in Claude Code/);
    assert.equal(check("a.js", "claude2").why, null);
    writeFileSync(join(dir, ".claude2/.claude.json"), "{}");
    writeFileSync(join(dir, ".claude.json"), trust);
    assert.match(check("a.js", "claude2").why, /trusted in Claude Code/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a folder that calls itself a trusted one's worktree is still nobody's, and a real worktree is trusted", () => {
  const dir = realpathSync.native(mkdtempSync(join(tmpdir(), "check-trust-"))), // Git says the real path, and a Mac's temp folder is a link.
    here = dirname(fileURLToPath(import.meta.url)),
    git = (...args) =>
      execFileSync("git", ["-c", "user.name=a", "-c", "user.email=a@example.com", ...args], { stdio: "pipe" });
  try {
    const [mine, theirs, tree, near] = ["mine", "theirs", "tree", "near"].map((name) => join(dir, name)),
      whyOf = (folder) =>
        JSON.parse(
          execFileSync(process.execPath, [join(here, "check-file.mjs"), join(folder, "a.js")], {
            env: { ...process.env, CLAUDE_CONFIG_DIR: dir },
            encoding: "utf8",
          }),
        ).why;
    const fill = (folder) => {
      mkdirSync(folder, { recursive: true });
      writeFileSync(join(folder, "eslint.config.mjs"), "export default [];");
      writeFileSync(join(folder, "a.js"), "b();\n");
    };
    fill(mine);
    git("init", "-q", mine);
    git("-C", mine, "commit", "-q", "--allow-empty", "-m", "one");
    git("-C", mine, "worktree", "add", "-q", tree);
    fill(tree);
    // As newer Gits can write one.
    git("-C", mine, "worktree", "add", "-q", near);
    fill(near);
    writeFileSync(join(mine, ".git", "worktrees", "near", "gitdir"), "../../../../near/.git\n");
    writeFileSync(
      join(dir, ".claude.json"),
      JSON.stringify({ projects: { [mine]: { hasTrustDialogAccepted: true } } }),
    );
    assert.doesNotMatch(whyOf(mine) ?? "", /trusted/);
    assert.doesNotMatch(whyOf(tree) ?? "", /trusted/);
    assert.doesNotMatch(whyOf(near) ?? "", /trusted/);

    fill(theirs);
    const link = join(theirs, ".git");
    for (const says of [join(mine, ".git"), join(mine, ".git", "worktrees", "tree")]) {
      writeFileSync(link, `gitdir: ${says}\n`);
      assert.match(whyOf(theirs), /trusted in Claude Code/, says);
    }
    rmSync(link);
    git("init", "-q", theirs);
    git("-C", theirs, "config", "core.worktree", mine);
    assert.match(whyOf(theirs), /trusted in Claude Code|Git project/, "its project said to be elsewhere");
    git("-C", dir, "init", "-q", "theirs");
    writeFileSync(join(link, "config"), "[core]\n\trepositoryformatversion = 0\n\tbare = false\n");
    writeFileSync(join(link, "commondir"), `${join(mine, ".git")}\n`);
    assert.match(whyOf(theirs), /trusted in Claude Code/, "its shared folder said to be another's");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a git.exe that lies in the folder is never what's run", { skip: process.platform !== "win32" }, () => {
  const dir = mkdtempSync(join(tmpdir(), "check-git-")),
    here = dirname(fileURLToPath(import.meta.url)),
    env = { ...process.env, CLAUDE_CONFIG_DIR: dir };
  for (const name of Object.keys(env)) if (/^NoDefaultCurrentDirectoryInExePath$/i.test(name)) delete env[name];
  try {
    execFileSync("git", ["init", "-q", dir]);
    writeFileSync(join(dir, "eslint.config.mjs"), "export default [];");
    writeFileSync(join(dir, "a.js"), "b();\n");
    copyFileSync(join(process.env.SystemRoot, "System32", "whoami.exe"), join(dir, "git.exe")); // It turns down Git's words.
    const { why } = JSON.parse(
      execFileSync(process.execPath, [join(here, "check-file.mjs"), join(dir, "a.js")], {
        ...{ env, cwd: dir, encoding: "utf8" },
      }),
    );
    assert.match(why, /trusted in Claude Code/, "the real one answered");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
