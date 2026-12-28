// Runs the checks a project already has over one file, and prints what they say about it as JSON:
//   node check-file.mjs <the file>
//   { found: [{ line, at, to, says, own, rule, by, isWarning, words }], ran: ["types"], failed: [{ by, why }], why }
// `says` is it in plain words, `own` the check's, `words` that line as it was then, and `why` is why nothing could run at all. Lines and
// letters count from 0.
//
// Files runs it once a file you read has stood still for a moment, never as you type (problems.js). It installs nothing, writes nothing in
// the project, and stays behind everything else that wants the processor.
//
// A linter's settings are code of the project's, so nothing runs in a folder you haven't said Claude Code may trust.
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { homedir, setPriority, tmpdir } from "node:os";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { plainly } from "./problem-words.js";

const LIMIT = 90_000,
  MOST = 200, // Problems in one file.
  BUN = [1, 5]; // The first with a type checker and a linter of its own. In an older one `bun check` would run the project's script.

// Windows looks for a program in the folder it's started from before anywhere else, and anybody can put a `git.exe` in a repo. This stops that,
// for all that's started from here too.
process.env.NoDefaultCurrentDirectoryInExePath = "1";

// Resolves to { code, out, err }, with a code of null for a program that isn't here.
const run = (file, args, cwd = homedir()) =>
  new Promise((done) =>
    execFile(
      file,
      args,
      { cwd, timeout: LIMIT, maxBuffer: 64 << 20, windowsHide: true, env: { ...process.env, NO_COLOR: "1" } },
      (error, out, err) =>
        done({ code: !error ? 0 : typeof error.code === "number" ? error.code : null, out, err, late: error?.killed }),
    ),
  );
const text = (path) => {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return null;
  }
};

// ---- whether it may

const plain = (path) => {
  const slashed = path.replaceAll("\\", "/").replace(/(?<=.)\/+$/, "");
  return process.platform === "linux" ? slashed : slashed.toLowerCase();
};
// A folder counts when it, or one it's in, was said yes to. `projects` is what Claude Code keeps for each.
export function isTrusted(folders, projects) {
  const yes = new Set(
    Object.entries(projects ?? {})
      .filter(([, one]) => one?.hasTrustDialogAccepted === true)
      .map(([path]) => plain(path)),
  );
  return folders.some((folder) => {
    for (let at = plain(folder); ; at = at.slice(0, at.lastIndexOf("/"))) {
      if (yes.has(at)) return true;
      if (!at.includes("/")) return false;
    }
  });
}
const projects = (account) => {
  // Files follows the session being read. Standalone calls use their own config.
  const dir =
    account === "claude2"
      ? join(homedir(), ".claude2")
      : account === "claude"
        ? homedir()
        : process.env.CLAUDE_CONFIG_DIR || homedir();
  try {
    return JSON.parse(text(join(dir, ".claude.json"))).projects;
  } catch {
    return {};
  }
};

const real = (path) => {
  try {
    return plain(realpathSync(path));
  } catch {
    return plain(path);
  }
};
// A worktree is trusted as the checkout it's from is, once that one knows it too: a folder can call itself anybody's worktree. Git can write
// the path from there.
export function checkoutOf(root, own, common) {
  const knows = text(join(own, "gitdir"))?.trim();
  return knows &&
    real(dirname(own)) === real(join(common, "worktrees")) &&
    real(resolve(own, knows)) === real(join(root, ".git"))
    ? [dirname(common)]
    : [];
}

// ---- where things are

// The folders from the file's own up to the project's.
export function upFrom(dir, root) {
  const out = [];
  for (let at = resolve(dir); ; at = dirname(at)) {
    out.push(at);
    if (plain(at) === plain(root) || dirname(at) === at) return out;
  }
}
const nearest = (folders, names) => {
  for (const dir of folders) for (const name of names) if (existsSync(join(dir, name))) return { dir, name };
  return null;
};
let bun;
const hasBun = () =>
  (bun ??= run("bun", ["--version"]).then(({ code, out }) => {
    const [major, minor] = String(out).split(".").map(Number);
    return code === 0 && (major > BUN[0] || (major === BUN[0] && minor >= BUN[1]));
  }));
// Flutter's own `dart` is a script on Windows, which a shell would have to start. The program is in its cache.
const dart = () => {
  if (process.platform !== "win32") return "dart";
  for (const dir of (process.env.PATH ?? "").split(";").filter(Boolean))
    for (const at of [join(dir, "dart.exe"), join(dir, "cache", "dart-sdk", "bin", "dart.exe")])
      if (existsSync(at)) return at;
  return "dart";
};

// ---- the checks

// Each says which files it's for, what the project has for it, and what it found: a list, or a sentence for why it couldn't.
const TS = [".ts", ".tsx", ".mts", ".cts"],
  JS = [".js", ".jsx", ".mjs", ".cjs"];
const LINT = [
  ...["js", "mjs", "cjs", "ts", "mts", "cts"].map((end) => `eslint.config.${end}`),
  ".oxlintrc.json",
  ".oxlintrc.jsonc",
];

export const CHECKS = [
  {
    by: "Type check",
    ends: TS,
    has: (folders) => nearest(folders, ["tsconfig.json"]),
    async check(file, { dir, name }, folders) {
      const project = join(dir, name);
      if (await hasBun()) {
        const r = await run(
          "bun",
          ["check", "--no-script", "--no-pretty", "--all", "--no-follow-imports", "--threads=2", "-p", project, file],
          dir,
        );
        const found = parseTypes(r.out, file, dir);
        return found.length || r.code === 0 ? found : whyNot(r);
      }
      const own = nearest(folders, ["node_modules/typescript/bin/tsc"]);
      if (!own) return "TypeScript isn't installed here";
      if (/"references"\s*:/.test(text(project))) return "Its types are split over several projects, which needs Bun";
      // Without Bun it's the whole project each time, so what it learned is kept, outside the project.
      const kept = join(tmpdir(), `herdr-types-${createHash("sha1").update(plain(project)).digest("hex")}`);
      const r = await run(
        process.execPath,
        [join(own.dir, own.name), "--noEmit", "--pretty", "false", "--incremental"].concat(
          ["--tsBuildInfoFile", kept],
          ["-p", project],
        ),
        dir,
      );
      return r.code === 0 || /: error TS\d+: /.test(r.out) ? parseTypes(r.out, file, dir) : whyNot(r);
    },
  },
  {
    by: "Linter",
    ends: [...TS, ...JS],
    has: (folders) => nearest(folders, LINT),
    async check(file, { dir }, folders) {
      const eslint = nearest(folders, ["node_modules/eslint/bin/eslint.js"]);
      const r = (await hasBun())
        ? await run("bun", ["lint", "--no-script", "--format", "json", "--threads=2", file], dir)
        : eslint
          ? await run(process.execPath, [join(eslint.dir, eslint.name), "--format", "json", file], dir)
          : null;
      if (!r) return "The linter isn't installed here";
      return parseLint(r.out) ?? whyNot(r);
    },
  },
  {
    by: "Dart",
    ends: [".dart"],
    has: (folders) => nearest(folders, ["pubspec.yaml"]),
    async check(file, { dir }) {
      // Before its packages are there every import would be wrong.
      if (!nearest(upFrom(dir, dirname(dir)), [".dart_tool/package_config.json"]))
        return "Its packages aren't installed here";
      const r = await run(dart(), ["analyze", "--format=json", file], dir);
      return parseDart(r.out) ?? whyNot(r);
    },
  },
];

function whyNot({ code, out, err, late }) {
  if (late) return "It took too long";
  if (code === null) return "It couldn't be started";
  const lines = `${err}\n${out}`.split(/\r?\n/).map((line) => line.trim());
  return (
    lines
      .filter((line) => /^error\b|\berror:|Error \[|Cannot find/i.test(line))
      .at(-1)
      ?.replace(/^error:\s*/i, "") ?? `It ended with code ${code}`
  );
}

// "src/a.ts(3,5): error TS2554: Expected 3 arguments, but got 2.", and further in under it what more there is to say.
export function parseTypes(out, file, dir) {
  const found = [];
  let last = null;
  for (const line of out.split(/\r?\n/)) {
    const [, path, row, col, kind, rule, own] =
      /^(.+?)\((\d+),(\d+)\): (error|warning) (TS\d+): (.*)$/.exec(line) ?? [];
    if (path) {
      last = null;
      if (plain(resolve(dir, path)) !== plain(resolve(file))) continue;
      last = { line: row - 1, at: col - 1, to: null, own, rule, isWarning: kind === "warning" };
      found.push(last);
    } else if (last && /^\s+\S/.test(line)) last.own += `\n${line.trimEnd()}`;
    else last = null;
  }
  return found;
}

// ESLint's way of saying it, which Bun's linter has too, or Oxlint's.
export function parseLint(out) {
  const start = /^\s*[[{]/.exec(out);
  if (!start) return null;
  let said;
  try {
    said = JSON.parse(out);
  } catch {
    return null;
  }
  if (Array.isArray(said))
    return said
      .flatMap((one) => one.messages ?? [])
      .filter(({ line }) => line)
      .map((one) => ({
        line: one.line - 1,
        at: (one.column ?? 1) - 1,
        to: one.endLine === one.line ? one.endColumn - 1 : one.endLine ? Infinity : null,
        own: one.message,
        rule: one.ruleId ?? null,
        isWarning: one.severity === 1,
      }));
  if (!Array.isArray(said.diagnostics)) return null;
  return said.diagnostics
    .filter((one) => one.labels?.[0]?.span?.line)
    .map((one) => {
      const { span } = one.labels.at(-1);
      return {
        line: span.line - 1,
        at: span.column - 1,
        to: span.column - 1 + span.length,
        own: one.message,
        rule: /\((.+)\)$/.exec(one.code ?? "")?.[1] ?? one.code ?? null,
        isWarning: one.severity !== "error",
      };
    });
}

export function parseDart(out) {
  let said;
  try {
    said = JSON.parse(out.slice(out.indexOf("{")));
  } catch {
    return null;
  }
  return (said.diagnostics ?? []).map(({ code, severity, location, problemMessage, correctionMessage }) => {
    const { start, end } = location.range;
    return {
      line: start.line - 1,
      at: start.column - 1,
      to: end.line === start.line ? end.column - 1 : Infinity,
      own: [problemMessage, correctionMessage].filter(Boolean).join("\n"),
      rule: code,
      isWarning: severity !== "ERROR",
    };
  });
}

// ---- all of it

// In the file's order, each line's worst first, and what two checks both say once.
export function gather(found, lines) {
  const seen = new Set();
  return found
    .filter(({ line }) => line >= 0 && line < lines.length)
    .map((one) => {
      const words = lines[one.line],
        at = Math.max(0, Math.min(one.at, words.length)),
        to = one.to === null ? null : Math.max(at, Math.min(one.to, words.length));
      return { ...one, at, to, words, says: plainly(one) };
    })
    .sort((a, b) => a.line - b.line || a.isWarning - b.isWarning || a.at - b.at)
    .filter(({ line, says }) => {
      const key = `${line} ${says}`;
      return !seen.has(key) && seen.add(key);
    })
    .slice(0, MOST);
}

export async function checkFile(file, account) {
  const none = (why) => ({ found: [], ran: [], failed: [], why }),
    checks = CHECKS.filter(({ ends }) => ends.includes(extname(file).toLowerCase()));
  if (!checks.length) return none("Nothing here checks this kind of file");
  const dir = dirname(file),
    asks = ["--path-format=absolute", "--show-toplevel", "--git-dir", "--git-common-dir"],
    git = await run("git", ["-C", dir, "rev-parse", ...asks]),
    [root, own, common] = git.code === 0 ? git.out.trim().split(/\r?\n/) : [];
  if (!root) return none("Only files in a Git project are checked");
  const folders = upFrom(dir, root),
    due = checks.map((one) => ({ ...one, at: one.has(folders) })).filter(({ at }) => at);
  if (!due.length) return none("This project has no check for this kind of file");
  // Git takes the folder's own word for what its project is, so a file that isn't in there is in nobody's.
  const isIn = `${real(dir)}/`.startsWith(`${real(root).replace(/\/$/, "")}/`);
  if (!isIn || !isTrusted([root, ...checkoutOf(root, own, common)], projects(account)))
    return none("Its checks run only in a project you've trusted in Claude Code");
  const lines = (text(file) ?? "").split(/\r?\n/),
    found = [],
    ran = [],
    failed = [];
  for (const { by, at, check } of due) {
    const said = await check(file, at, folders);
    if (typeof said === "string") failed.push({ by, why: said });
    else {
      ran.push(by);
      found.push(...said.map((one) => ({ ...one, by })));
    }
  }
  return { found: gather(found, lines), ran, failed, why: null };
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    setPriority(10); // What it starts has it too.
  } catch {
    // It runs as it is then.
  }
  console.log(JSON.stringify(await checkFile(resolve(process.argv[2]), process.argv[3])));
}
