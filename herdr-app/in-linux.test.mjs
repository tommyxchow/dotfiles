// Tests for in-linux.mjs with a stand-in for WSL, and for in-linux-inside.sh's own half where there's a Linux. Run: node --test herdr-app/in-linux.test.mjs
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { tempFolder } from "./test/temp-folder.mjs";
import { PATIENCE } from "./test/patience.mjs";

const here = dirname(fileURLToPath(import.meta.url)),
  slash = (path) => path.replaceAll("\\", "/");

// A PC with such a Linux: a checkout of its own with an edit and a new file, and a wsl.exe that notes what it's asked, takes what Git sends
// into a real repo, and says what the test wants it to.
function pc(says = []) {
  const at = tempFolder("in-linux"),
    repo = join(at, "a repo"),
    git = (...args) => execFileSync("git", args, { cwd: repo, encoding: "utf8", stdio: "pipe" }).trim();
  mkdirSync(join(repo, "herdr-app/test"), { recursive: true });
  mkdirSync(join(at, "line"));
  for (const file of ["in-linux.mjs", "in-linux-inside.sh", "windows.mjs", "test/temp-folder.mjs"])
    writeFileSync(join(repo, "herdr-app", file), readFileSync(join(here, file)));
  writeFileSync(join(repo, "main.js"), "as committed");
  git("init", "-q", "-b", "main");
  git("config", "core.autocrlf", "false");
  git("add", ".");
  git("-c", "user.name=a", "-c", "user.email=a@b", "commit", "-qm", "one");
  git("update-ref", "refs/remotes/origin/main", "HEAD");
  writeFileSync(join(repo, "main.js"), "edited");
  writeFileSync(join(repo, "new.js"), "new");
  execFileSync("git", ["init", "-q", "--bare", join(at, "there.git")]);
  writeFileSync(
    join(at, "wsl.mjs"),
    `import { appendFileSync, readFileSync } from "node:fs";
     import { spawnSync } from "node:child_process";
     const words = process.argv.slice(2), what = words.slice(words.indexOf("-e") + 1), at = ${JSON.stringify(at)};
     if (what[0] === "git") throw Error("unlocked Git transfer");
     if (what[0] === "flock") throw Error("unbounded Git transfer");
     if (what[0] === "bash" && what[1] === "-c") {
       const bash = process.platform === "win32" ? "C:/Program Files/Git/bin/bash.exe" : "bash";
       const fake = 'flock() { [[ "$*" = "-s -w 60 -E 75 /opt/linux-tests git receive-pack "* ]] || exit 2; [ "$BUSY" != yes ] || return 75; git receive-pack "$BARE"; }; ';
       process.exit(spawnSync(bash, ["-c", fake + what[2], ...what.slice(3)], {
         stdio: "inherit", env: { ...process.env, BARE: at + "/there.git" }
       }).status);
     }
     if (what[0] === "cat") process.stdout.write("picture of " + what[1]);
     else {
       const asked = readFileSync(0, "utf8").split("\\n")[0];
       appendFileSync(at + "/asked", asked + " utf8=" + process.env.WSL_UTF8 + "\\n");
       if (asked.startsWith("set -- 'run'")) { console.log(${JSON.stringify([...(says.broken ? [] : ["in-linux: started"]), ...says].join("\n"))}); process.exit(${says.code ?? 0}); }
     }`,
  );
  const env = {
    ...process.env,
    TRY_WSL: `${process.execPath}|${join(at, "wsl.mjs")}`,
    TRY_LINE: join(at, "line"),
    HERDR_APP: "no-such-program",
  };
  for (const name of ["TRY_LINUX", "TRY_GITHUB", "TRY_FOLDER", "TRY_SIZE", "GIT_DIR", "GIT_INDEX_FILE"])
    delete env[name];
  return {
    at,
    repo,
    git,
    there: (...args) => execFileSync("git", ["-C", join(at, "there.git"), ...args], { encoding: "utf8" }).trim(),
    asked: () => readFileSync(join(at, "asked"), "utf8"),
    // Runs a line of code in that checkout, with in-linux.mjs as `its`.
    run: (code, more = {}) =>
      spawnSync(
        process.execPath,
        [
          "--input-type=module",
          "-e",
          `import * as its from ${JSON.stringify(pathToFileURL(join(repo, "herdr-app/in-linux.mjs")).href)};\n${code}`,
        ],
        { cwd: at, env: { ...env, ...more }, encoding: "utf8" },
      ),
  };
}

test("it goes there only once that Linux is set up, and never with Ctrl, GitHub, or when it's told not to", () => {
  const { at, run } = pc(),
    fits = (names, more) =>
      run(`console.log(its.fits(${JSON.stringify(names.map((name) => ({ name })))}))`, more).stdout.trim();
  assert.equal(fits(["shot"]), "false");
  writeFileSync(join(at, "line/linux-ready"), "");
  assert.equal(fits(["do", "shot", "click"]), "true");
  assert.equal(fits(["do", "ctrl-click"]), "false");
  assert.equal(fits(["shot"], { TRY_GITHUB: "a/b" }), "false");
  assert.equal(fits(["shot"], { TRY_LINUX: "0" }), "false");
});

test("the checkout goes there as it is, edits and new files too, and nothing changes here", () => {
  const it = pc(["ok"]),
    was = it.git("status", "--porcelain"),
    said = it.run(
      `process.exitCode = await its.runThere({ turn: "L1", command: ["node", "it's a.mjs"], fresh: true });`,
    );
  assert.equal(said.status, 0, said.stderr);
  assert.equal(said.stdout.trim(), "ok");
  assert.equal(it.there("show", "L1:main.js"), "edited");
  assert.equal(it.there("show", "L1:new.js"), "new");
  assert.equal(it.there("show", "L1-main:main.js"), "as committed");
  assert.equal(it.git("status", "--porcelain"), was);
  assert.equal(it.git("log", "--all", "--oneline").split("\n").length, 1);
  assert.match(
    it.asked(),
    /^set -- 'run' 'L1' '' 'fresh' '' 'node' 'it'\\''s a\.mjs' utf8=1$/m,
    "or WSL's own errors come garbled",
  );
});

test("a picture comes out to where it was asked for, and its line says that place", () => {
  const it = pc(["opened", "shot /home/windows/L2/out/1.png 0,0 10x10 (0.1s)"]),
    file = slash(join(it.at, "pics/the home.png")),
    texts = ["do a", `shot ${file} 0,0 10x10`],
    steps = [{ name: "do" }, { name: "shot", file }],
    said = it.run(
      `process.exitCode = await its.drive({ turn: "L2", texts: ${JSON.stringify(texts)}, steps: ${JSON.stringify(steps)} });`,
    );
  assert.equal(said.status, 0, said.stderr);
  assert.equal(readFileSync(file, "utf8"), "picture of /home/windows/L2/out/1.png");
  assert.match(said.stdout, /^opened$/m);
  assert.ok(said.stdout.includes(`shot ${file} 0,0 10x10 (0.1s)`), said.stdout);
});

test("what fails there fails here, and so does a picture that can't be written", () => {
  const drive = (it, file) =>
    it.run(
      `process.exitCode = await its.drive({ turn: "L1", texts: ["shot ${file}"], steps: [{ name: "shot", file: "${file}" }] });`,
    );
  assert.equal(drive(pc(Object.assign(["no"], { code: 3 })), "a.png").status, 3);
  const it = pc(["shot /home/windows/L1/out/0.png (0.1s)"]);
  writeFileSync(join(it.at, "pics"), "a file, so no folder can be made here");
  const said = drive(it, "pics/a.png");
  assert.equal(said.status, 1);
  assert.match(said.stderr, /couldn't be brought out/);
  assert.equal(existsSync(join(it.at, "pics/a.png")), false);
});

test("a transfer that times out during an update falls back without asking for setup", () => {
  const it = pc(),
    said = it.run(
      `try { await its.runThere({ turn: "L1", command: ["node"] }); } catch (error) {
        if (!(error instanceof its.NotThere)) throw error;
        console.log(error.fallback);
      }`,
      { BUSY: "yes" },
    );
  assert.match(said.stdout, /test Linux is being updated.*Windows/);
  assert.doesNotMatch(said.stdout, /setup/);
  assert.equal(existsSync(join(it.at, "asked")), false);
});

test("when that Linux doesn't get going it says why, so the call can go to Windows", () => {
  const go = (it) =>
    it.run(
      `try { await its.runThere({ turn: "L1", command: ["node", "a.mjs"] }); } catch (error) { console.log(error instanceof its.NotThere, error.message); }`,
    ).stdout;
  assert.match(
    go(pc(Object.assign(["cloud.sh: screen failed"], { code: 1, broken: true }))),
    /^true cloud\.sh: screen failed$/m,
  );
  const it = pc(["ok"]);
  rmSync(join(it.at, "there.git"), { recursive: true });
  assert.match(go(it), /^true ./m, "nor when the checkout can't be sent");
  assert.equal(existsSync(join(it.at, "asked")), false);
});

function cleanup(action, setup) {
  const at = tempFolder("in-linux");
  mkdirSync(join(at, "L1/repo/herdr-app"), { recursive: true });
  mkdirSync(join(at, "L1/state/herdr-cloud"), { recursive: true });
  writeFileSync(join(at, "L1/state/herdr-cloud/display"), ":42 4242\n");
  writeFileSync(join(at, "L1/repo/herdr-app/cloud.sh"), "#!/bin/bash\nexit 1\n", { mode: 0o755 });
  const result = spawnSync(
    process.platform === "win32" ? "C:/Program Files/Git/bin/bash.exe" : "bash",
    [
      "-c",
      `export HOME="$1"
       cd "$HOME/L1" || exit 1
       flock() { :; }
       awk() { echo 200; }
       pgrep() { [ "$2" = "\${program-Xvfb}" ] && printf '%s\\n' \${screens-4242}; }
       readlink() {
         case "$1" in
           /proc/4242/fd/1 | /proc/4141/fd/1) echo "$HOME/\${screen-L1}/state/herdr-cloud/xvfb.log" ;;
           /proc/77/cwd) echo "$HOME/$owner/repo" ;;
         esac
       }
       kill() { [ "$1" != -0 ] && echo "stop $*" || return 1; }
       ${setup}
       . "$2" "$3" L1`,
      "_",
      slash(at),
      slash(join(here, "in-linux-inside.sh")),
      action,
    ],
    { encoding: "utf8", timeout: PATIENCE },
  );
  assert.equal(result.status, 0, result.stderr);
  return { at, said: result.stdout.trim() };
}

test("a failed cloud close keeps the watcher until the verified app exits", () => {
  const { at, said } = cleanup(
    "mind",
    `
    mkdir -p line/bed-1
    echo '88 123' >line/bed-1/app.pid
    awk() { echo 123; }
    alive=yes
    kill() {
      if [ "$1" = -0 ]; then [ "$alive" = yes ]; return; fi
      echo "stop $*"
      if [ "$1" = 88 ]; then
        [ -f retried ] || return 1
        alive=no
      fi
    }
    sleep() { touch retried; }
  `,
  );
  assert.equal(said, "stop 88\nstop 88\nstop 4242");
  assert.equal(existsSync(join(at, "L1/line")), false);
});

test("close discards a running pid now in another checkout", () => {
  const { at, said } = cleanup("close", "owner=L2; echo 77 >running");
  assert.equal(said, "stop 4242");
  assert.equal(existsSync(join(at, "L1/running")), false);
});

test("the watcher stops a stranded startup before releasing its screen", () => {
  assert.equal(cleanup("mind", "owner=L1; echo '77 200' >running").said, "stop 77\nstop 4242");
});

test("a recycled pid in the same checkout survives a stop", () => {
  for (const record of ["77", "77 100"])
    assert.equal(cleanup("close", `owner=L1; echo '${record}' >running`).said, "stop 4242");
});

test("a reused screen pid must still be Xvfb", () => {
  assert.equal(cleanup("close", "program=node").said, "");
});

test("a screen is identified by its program and private log without probing its start twice", () => {
  const { at, said } = cleanup("close", `awk() { echo read >>"$HOME/reads"; echo 200; }`);
  assert.equal(said, "stop 4242");
  assert.equal(readFileSync(join(at, "reads"), "utf8"), "read\n");
});

test("a failed close never signals an app pid with a different start time", () => {
  const { said } = cleanup(
    "close",
    `
    mkdir -p line/bed-1
    echo '88 123' >line/bed-1/app.pid
    awk() { echo 456; }
    kill() { [ "$1" = -0 ] || echo "stop $*"; }
  `,
  );
  assert.equal(said, "stop 4242");
});

test("a closed or killed window releases only the screen logging to its own folder", () => {
  for (const action of ["close", "mind"]) {
    for (const owner of ["L1", "L2"]) {
      assert.equal(cleanup(action, `screen=${owner}`).said, owner === "L1" ? "stop 4242" : "", `${action} ${owner}`);
    }
  }
});

test("a screen started before the one it knows of is ended too", () => {
  for (const action of ["close", "mind"])
    assert.equal(cleanup(action, "screens='4141 4242'").said, "stop 4141\nstop 4242");
  // Cut off as it came up, so nothing names it.
  assert.equal(cleanup("close", "rm state/herdr-cloud/display").said, "stop 4242");
});

test("closing a window there keeps no lock for the screen that starts meanwhile and stays", () => {
  const at = tempFolder("in-linux"),
    home = slash(at),
    put = (file, text) => {
      mkdirSync(dirname(join(at, file)), { recursive: true });
      writeFileSync(join(at, file), text, { mode: 0o755 });
    };
  put("bin/flock", "#!/usr/bin/env bash\nexit 0\n"); // A Mac has none.
  mkdirSync(join(at, "L1/line/bed-1"), { recursive: true });
  put(
    "L1/repo/herdr-app/cloud.sh",
    '#!/usr/bin/env bash\nfor fd in 4 5 8; do ! { : >&$fd; } 2>/dev/null || echo "$fd"; done >"$HOME/kept"\n',
  );
  const bash = process.platform === "win32" ? "C:/Program Files/Git/bin/bash.exe" : "bash",
    said = spawnSync(
      bash,
      [
        "-c",
        `export HOME="$1"; PATH="$1/bin:$PATH"; . "$2" close L1`,
        "_",
        home,
        slash(join(here, "in-linux-inside.sh")),
      ],
      {
        encoding: "utf8",
      },
    );
  assert.equal(said.status, 0, said.stderr);
  assert.equal(readFileSync(join(at, "kept"), "utf8"), "");
  assert.equal(existsSync(join(at, "L1/line")), false);
});
