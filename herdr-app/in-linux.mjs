// Private Herdr windows in the Linux that .github/linux-tests.sh makes on a Windows PC, on a screen nobody sees, so they don't stand in line
// for the two on Windows. windows.mjs lends them out, and win.mjs and presses.mjs go there by themselves when what they do looks the same
// there: made-up data, with no Ctrl held and no GitHub. Everything of a window in there is in in-linux-inside.sh.
//
//   node herdr-app/in-linux.mjs setup    once per PC, and again when it says so. It takes about half a minute
//
// It gets this checkout as it is, edits and new files too, and only pictures and words come out. TRY_LINUX=0 keeps a check on Windows.
import { execFileSync, spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { folder } from "./windows.mjs";

process.env.WSL_UTF8 = "1"; // Or what WSL says itself has a zero after each letter.
const here = dirname(fileURLToPath(import.meta.url)),
  DISTRO = "dotfiles-tests",
  USER = "windows",
  READY = () => join(folder(), "linux-ready");
// TRY_WSL is for the tests, whose Linux is a stand-in.
const [WSL, ...FIRST] = (process.env.TRY_WSL || "wsl.exe").split("|"),
  wsl = (user, ...args) => [WSL, [...FIRST, "-d", DISTRO, "-u", user, "--cd", "/", "-e", ...args]];

export const isReady = () =>
  (process.platform === "win32" || Boolean(process.env.TRY_WSL)) &&
  process.env.TRY_LINUX !== "0" &&
  existsSync(READY());
// Whether these steps of win.mjs look the same there.
export const fits = (steps) =>
  isReady() &&
  !process.env.TRY_GITHUB &&
  !process.env.TRY_FOLDER &&
  !steps.some(({ name }) => name.startsWith("ctrl-") || ["film", "first", "corners"].includes(name));

const quoted = (word) => `'${String(word).replaceAll("'", "'\\''")}'`,
  // The inner half on its standard input, with its arguments on a line above it.
  script = (args) => `set -- ${args.map(quoted).join(" ")}\n${readFileSync(join(here, "in-linux-inside.sh"), "utf8")}`;

// This checkout as one commit on top of HEAD, made beside the real index so nothing here changes, and sent into that Linux.
function send(name) {
  // Named so that test/temp-folder.mjs, which a window's own copy of this doesn't have, takes it away after a killed run.
  const temp = mkdtempSync(join(tmpdir(), `tc-tests-${process.pid}-`)),
    env = { ...process.env, GIT_INDEX_FILE: join(temp, "index"), MSYS_NO_PATHCONV: "1" },
    git = (args, more = {}) =>
      execFileSync("git", args, {
        cwd: join(here, ".."),
        encoding: "utf8",
        windowsHide: true,
        stdio: "pipe",
        ...more,
      }).trim();
  try {
    copyFileSync(resolve(here, "..", git(["rev-parse", "--git-path", "index"])), env.GIT_INDEX_FILE);
    git(["add", "-A"], { env });
    const who = ["-c", "user.name=windows", "-c", "user.email=windows@localhost"],
      commit = git([...who, "commit-tree", "-p", "HEAD", "-m", "the checkout as it is", git(["write-tree"], { env })]);
    // Git sends only what isn't there yet, over a program it starts, in whose words a space is written as "% ".
    // Git hides the transport's exit code. Send the lock timeout back on stderr.
    const receive = `flock -s -w 60 -E 75 /opt/linux-tests git "$@"; code=$?; if [ "$code" = 75 ]; then echo "${UPDATING}" >&2; fi; exit "$code"`,
      [program, args] = wsl(USER, "bash", "-c", receive, "_", "%s", `/home/${USER}/repo.git`),
      through = [program, ...args]
        .map((word) => (word === "%s" ? word : word.replaceAll("%", "%%").replaceAll(" ", "% ")))
        .join(" ");
    git(
      [
        "-c",
        "protocol.ext.allow=always",
        "-c",
        "core.hooksPath=/dev/null",
        "push",
        "-q",
        "--force",
        `ext::${through}`,
        `${commit}:refs/heads/${name}`,
        `origin/main:refs/heads/${name}-main`,
      ],
      { env },
    );
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}
const versionHere = () => {
  try {
    return execFileSync(process.env.HERDR_APP || "herdr-app", ["--version"], {
      encoding: "utf8",
      windowsHide: true,
    }).trim();
  } catch {
    return "";
  }
};

// That Linux didn't get as far as the command, so it can still be done on Windows.
const UPDATING = "the test Linux is being updated";
export class NotThere extends Error {
  get fallback() {
    if (this.message === UPDATING) return `${UPDATING}, so this goes to Windows.`;
    return `that Linux can't be used (${this.message}), so this goes to Windows. \`node herdr-app/in-linux.mjs setup\` puts it right.`;
  }
}
const STARTED = "in-linux: started"; // in-linux-inside.sh says it.

// Runs a command with the window of one turn there, in this checkout, and gives its exit code. `fresh` closes what the last one left.
// `tell` gets each line it says.
export async function runThere({ turn, command, fresh = false, tell = console.log }) {
  try {
    send(turn);
  } catch (error) {
    const lines = String(error.stderr || error.message)
      .trim()
      .split(/\r?\n/);
    throw new NotThere(lines.includes(UPDATING) ? UPDATING : lines[0]);
  }
  const [program, args] = wsl(USER, "bash", "-s"),
    size = process.env.TRY_SIZE || "",
    run = spawn(program, args, { stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
  let started = false,
    last = "it said nothing";
  run.stdin.on("error", () => {}); // It ended first, and its exit code says so.
  run.stdin.end(script(["run", turn, versionHere(), fresh ? "fresh" : "", size, ...command]));
  for (const from of [run.stdout, run.stderr])
    createInterface({ input: from }).on("line", (line) => {
      if (!started && line === "in-linux: watch") mind(turn); // Even if the caller dies before the command returns.
      else if (line === STARTED) started = true;
      else if (started) tell(line);
      else last = line.trim() || last;
    });
  const code = await new Promise((done, fail) => {
    run.once("error", (error) => fail(new NotThere(error.message)));
    run.once("close", done);
  });
  if (!started) throw new NotThere(last);
  return code ?? 1;
}
// WSL ends a Linux in which nobody runs anything, windows and all, so this stays with a window until that closes. It also closes one nobody
// used for two minutes. It goes on after this program, and by a Node of its own, since WSL's would show a console window that way.
function mind(turn) {
  spawn(process.execPath, [fileURLToPath(import.meta.url), "mind", turn], {
    detached: true,
    stdio: "ignore",
    windowsHide: true,
  })
    .on("error", () => {})
    .unref();
}
const minds = (turn) => {
  const [program, args] = wsl(USER, "bash", "-s");
  spawn(program, args, { stdio: ["pipe", "ignore", "ignore"], windowsHide: true })
    .on("error", () => {})
    .stdin.end(script(["mind", turn]));
};
const pictureThere = (turn, name) => {
  const [program, args] = wsl(USER, "cat", `/home/${USER}/${turn}/out/${name}`);
  return execFileSync(program, args, { maxBuffer: 1 << 28, windowsHide: true, stdio: ["ignore", "pipe", "ignore"] });
};
export function closeThere(turn) {
  const [program, args] = wsl(USER, "bash", "-s");
  try {
    execFileSync(program, args, {
      input: script(["close", turn]),
      stdio: ["pipe", "ignore", "ignore"],
      windowsHide: true,
      timeout: 60_000,
    });
  } catch {
    /* The next one to get it closes it first. */
  }
}

// The steps of a win.mjs call, `texts` as they were written and `steps` as it read them.
export async function drive({ turn, texts, steps, fresh, demo }) {
  const shots = new Map(),
    there = texts.map((text, i) => {
      if (steps[i].name !== "shot") return text;
      const name = `${i}.png`,
        // The file is all up to the first .png, and what follows says which part and when.
        inside = `shot /home/${USER}/${turn}/out/${name}${text.trim().slice(4).trim().slice(steps[i].file.length)}`;
      shots.set(inside, { text, name, file: resolve(steps[i].file) });
      return inside;
    });
  let brought = true;
  const code = await runThere({
    turn,
    fresh,
    command: ["node", "herdr-app/win.mjs", demo === "heavy" ? "--heavy" : "--demo", ...there],
    tell: (line) => {
      const [inside, shot] = [...shots].find(([one]) => line.startsWith(`${one} (`)) ?? [];
      if (!shot) return console.log(line);
      try {
        const png = pictureThere(turn, shot.name);
        mkdirSync(dirname(shot.file), { recursive: true });
        writeFileSync(shot.file, png);
        console.log(line.replace(inside, () => shot.text));
      } catch (error) {
        brought = false;
        console.error(
          `win.mjs: ${shot.text}: it couldn't be brought out of the Linux: ${error.message.split("\n")[0]}`,
        );
      }
    },
  });
  return brought ? code : code || 1;
}

function setup() {
  if (process.platform !== "win32") throw new Error("this is for a Windows PC, and on Linux it's cloud.sh");
  const listed = execFileSync(WSL, ["-l", "-q"], {
    encoding: "utf8",
    windowsHide: true,
  });
  if (!listed.split(/\r?\n/).includes(DISTRO))
    throw new Error("the test Linux comes first: .github/linux-tests.sh setup");
  const [program, args] = wsl("root", "bash", "-s");
  execFileSync(program, args, { input: script(["setup"]), stdio: ["pipe", "inherit", "inherit"], windowsHide: true });
  mkdirSync(folder(), { recursive: true });
  writeFileSync(READY(), "");
  console.log("Private windows can open in that Linux now.");
}
if (process.argv[1] && basename(process.argv[1]) === "in-linux.mjs") {
  if (process.argv[2] === "setup") setup();
  else if (process.argv[2] === "mind") minds(process.argv[3]);
  else {
    console.error("usage: node herdr-app/in-linux.mjs setup");
    process.exitCode = 2;
  }
}
