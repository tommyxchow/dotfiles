import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { host, loadMod } from "../test/fake-host.mjs";
import { PATIENCE, patience } from "../test/patience.mjs";

const { idleShells: idleShellsBy, besides, lookWindows, lookUnix } = await loadMod("../shared/idle-shells.js");
const timer = { after: () => ({ cancel() {} }) },
  idleShells = (addresses) => idleShellsBy(addresses, timer);
const HERDRS = ["pwsh.exe", "-NoExit", "-Command", "function prompt {}"];
// One terminal: what's in front, what the core says of it, what it shows, and who else is there.
const idle = (one = {}) => {
  const {
    pid = 50,
    name = "pwsh.exe",
    argv = [name],
    front = pid,
    text = "PowerShell 7\nPS C:\\shop>",
    looks = `on ${pid} ${pid}\n${pid} 1 -`,
    runs = `runs ${pid} 1\n`,
    code = 0,
    ...more
  } = one;
  host.reset({
    hc: async ([what]) => ({
      code: 0,
      stdout: JSON.stringify(
        what === "read"
          ? { text, complete: true }
          : { state: "live", status: null, pid, foreground: { pid: front, name, argv }, ...more },
      ),
    }),
    exec: async (command) => {
      host.asked = command;
      return { code, stdout: runs + looks };
    },
  });
  return idleShells(["t1"]);
};
const mac = (rows) => ({ name: "zsh", argv: ["-zsh"], text: "tommy@mac shop %", looks: rows });

test("a shell alone at an empty prompt is idle, on Windows and macOS", async () => {
  assert.equal(await idle(), true);
  assert.equal(host.asked, "powershell.exe");
  assert.equal(await idle({ argv: HERDRS }), true, "as Herdr starts it");
  assert.equal(await idle({ name: "cmd.exe", text: "C:\\shop>" }), true);
  assert.equal(
    await idle({
      name: "bash.exe",
      argv: ["bash.exe", "-li"],
      front: 51,
      text: "me MINGW64 /shop\n$",
      looks: "on 50 51 50\n50 1 -\n51 50 -",
    }),
    true,
    "Git's bash is two programs",
  );
  assert.equal(await idle(mac("50 1 ttys001\n60 1 ttys002\n61 1 ??")), true);
  assert.equal(host.asked, "sh");
  assert.equal(await idleShells([]), true);
});

test("a job in the background isn't idle, also once what started it has ended", async () => {
  assert.equal(await idle({ looks: "on 50 50\n50 1 -\n70 50 -" }), false, "PowerShell's job, on a console of its own");
  assert.equal(await idle({ looks: "on 50 70 50\n50 1 -\n70 999 -" }), false, "a server whose starter ended");
  assert.equal(
    await idle({ name: "bash.exe", front: 51, text: "$", looks: "on 50 90 51 50\n50 1 -\n51 50 -\n90 999 -" }),
    false,
  );
  assert.equal(await idle(mac("50 1 ttys001\n70 50 ttys001")), false);
  assert.equal(await idle(mac("50 1 ttys001\n70 1 ttys001")), false, "nohup, still on the terminal");
  assert.equal(await idle(mac("50 1 ttys001\n70 50 ??")), false, "off the terminal, but started by it");
  assert.equal(
    await idle({ looks: "on 50 50\n50 1 -\n70 999 -\nenv 50 t1@a\nenv 70 t1@a" }),
    false,
    "hidden, and its starter ended",
  );
  assert.equal(
    await idle({ looks: "on 50 50\n50 1 -\n70 999 -\nenv 50 t1@a\nenv 70 t2@a\nenv 71 t1@b" }),
    true,
    "another terminal's, and another core's",
  );
  assert.equal(await idle(mac("50 1 ttys001\n70 1 ??\nenv 70 t1@a")), false, "macOS hides the shell's own");
});

test("one still running something inside the shell, or with words typed, isn't idle", async () => {
  for (const text of [
    "PS C:\\shop> while(1){Start-Sleep 1}",
    "PS C:\\shop> git push",
    "PS C:\\shop> ./build\nstep 3 of 9",
    "",
    ">> ",
  ])
    assert.equal(await idle({ text }), false, text);
  assert.equal(await idle({ ...mac("50 1 ttys001"), text: "me@mac shop % while :; do read -t 1; done" }), false);
  for (const text of [
    "me@mac shop % grep -r 'foo$",
    "me@mac shop % while :; do read -t 1; done #",
    "~/shop ❯ sync ❯",
    "$ sync λ",
    "dquote> costs 5 USD $",
    "shop > while :; do read -t1; done #",
  ])
    assert.equal(await idle({ ...mac("50 1 ttys001"), text }), false, text);
  assert.equal(await idle({ text: "PS C:\\shop> sync λ" }), false, "typed words that end as another prompt does");
  assert.equal(await idle({ ...mac("50 1 ttys001"), text: "~/shop main ❯" }), true);
  assert.equal(
    await idle({ ...mac("50 1 ttys001"), text: "Copied 50%" }),
    false,
    "a count that ends as zsh's prompt does",
  );
  for (const text of ["Copied 5 %", "Progress:50%", "[=====50%", "# # #", "# #", "12 #"])
    assert.equal(await idle({ ...mac("50 1 ttys001"), text }), false, text);
  for (const text of ["me@mac shop2 %", "me@mac:~/shop2$"])
    assert.equal(await idle({ ...mac("50 1 ttys001"), text }), true, text);
  assert.equal(await idle({ text: "PS C:\\proj 2>" }), true, "a folder that ends in a number");
  assert.equal(await idle({ name: "cmd.exe", text: "C:\\proj 2>" }), true);
  assert.equal(await idle({ name: "fish", argv: ["fish"], text: "step 9 >", looks: "50 1 ttys001" }), false);
  assert.equal(await idle({ name: "fish", argv: ["fish"], text: "❯ sync >", looks: "50 1 ttys001" }), false);
  assert.equal(await idle({ name: "fish", argv: ["fish"], text: "me@mac ~/shop2>", looks: "50 1 ttys001" }), true);
  assert.equal(
    await idle({ text: "PS C:\\shop> $j = Start-ThreadJob { ./sync }\nPS C:\\shop>" }),
    false,
    "a thread job at the prompt",
  );
  assert.equal(await idle({ runs: "runs 50 2\n" }), false, "a thread job a script started");
  assert.equal(await idle({ runs: "" }), false, "it didn't say");
});

test("a script, a program, a shell of another kind and anything unsure isn't idle", async () => {
  assert.equal(await idle({ argv: ["pwsh.exe", "-File", "sync.ps1"] }), false);
  assert.equal(await idle({ ...mac("50 1 ttys001"), argv: ["bash", "sync.sh"] }), false);
  assert.equal(await idle({ ...mac("50 1 ttys001"), argv: ["zsh", "-lc", "sync"] }), false);
  assert.equal(await idle({ name: "wsl.exe" }), false);
  assert.equal(await idle({ front: 60 }), false, "another shell in front");
  assert.equal(await idle({ status: { state: "working" } }), false);
  assert.equal(await idle({ foreground: null }), false);
  assert.equal(await idle({ code: 1 }), false);
  assert.equal(await idle({ looks: "" }), false, "its console can't be joined");
  assert.equal(await idle({ looks: "50 1 -" }), false);
});

// The look takes about a second, in which an agent or you can start something.
for (const [what, now] of [
  ["a loop typed", { text: "PS C:\\shop>\nPS C:\\shop> while(1){sleep 1}" }],
  ["another line at the prompt", { text: "PS C:\\shop>\nPS C:\\shop>" }],
  ["another program in front", { front: 60 }],
])
  test(`${what} while it looks isn't idle`, async () => {
    let looked = false;
    const at = (one) => (looked ? { ...one, ...now } : one);
    host.reset({
      hc: async ([verb]) => {
        const { text, front } = at({ text: "PS C:\\shop>", front: 50 });
        return {
          code: 0,
          stdout: JSON.stringify(
            verb === "read"
              ? { text, complete: true }
              : {
                  state: "live",
                  status: null,
                  pid: 50,
                  foreground: { pid: front, name: "pwsh.exe", argv: ["pwsh.exe"] },
                },
          ),
        };
      },
      exec: async () => {
        looked = true;
        return { code: 0, stdout: "runs 50 1\non 50 50\n50 1 -" };
      },
    });
    assert.equal(await idleShells(["t1"]), false);
  });
test("a look that never ends counts as can't tell", { timeout: PATIENCE }, async () => {
  let late;
  host.reset({ hc: () => new Promise(() => {}) });
  const said = idleShellsBy(["t1"], {
    after: (_ms, then) => {
      late = then;
      return { cancel() {} };
    },
  });
  late();
  assert.equal(await said, false);
  assert.equal(await idleShellsBy(["t1"], null), false, "nor can one with no timer");
});

// The real look, on this computer.
const run = ([command, args]) => execFileSync(command, args, { encoding: "utf8", windowsHide: true });
test("the look runs here, and finds what belongs to a terminal once its starter has ended", async (t) => {
  if (process.platform !== "win32") {
    const rows = run(lookUnix())
      .trim()
      .split("\n")
      .map((row) => row.trim().split(/\s+/));
    assert.ok(
      rows.some(([pid, parent]) => Number(pid) === process.pid && Number(parent) === process.ppid) &&
        rows.every((row) => row.length === 3),
    );
    return;
  }
  const address = `test-${process.pid}`,
    own = spawn("cmd.exe", ["/k"], {
      windowsHide: true,
      stdio: ["pipe", "pipe", "pipe"],
      env: { ...process.env, HC_TERMINAL_ID: address },
    });
  const near = () => [...(besides(run(lookWindows([own.pid])), [{ pid: own.pid, address }]).get(own.pid) ?? [])];
  const pings = () =>
    [...run(["tasklist", ["/fi", "imagename eq ping.exe", "/fo", "csv", "/nh"]]).matchAll(/"ping\.exe","(\d+)"/gi)].map(
      ([, pid]) => Number(pid),
    );
  own.stdout.resume();
  own.stderr.resume();
  own.stdin.on("error", () => {});
  let left = [];
  t.after(() => {
    for (const pid of left)
      try {
        process.kill(pid);
      } catch {}
    own.kill();
  });
  const before = near(); // Its window's own program is there too, which a terminal in Herdr doesn't have.
  assert.ok(before.includes(own.pid));
  own.stdin.write("cmd /c start /b ping -n 200 127.0.0.1 > nul\r\n");
  own.stdin.write(
    "powershell -NoProfile -Command Start-Process ping -ArgumentList '-n 201 127.0.0.1' -WindowStyle Hidden\r\n",
  );
  // On a busy PC the second one alone can take many seconds to start. Both go on for three minutes.
  for (const waits = patience(); left.length < 2 && waits();) {
    await new Promise((resolve) => setTimeout(resolve, 300));
    const all = near(),
      pinging = pings();
    left = all.filter((pid) => pinging.includes(pid));
  }
  assert.equal(left.length, 2, "one on its console, and one hidden with a console of its own");
});
// Its handler runs in the shell's own runspace, and what started it can be a script, so nothing on the screen says so.
test(
  "a PowerShell with a timer or a watcher in it says more than one goes on",
  {
    timeout: 2 * PATIENCE,
    skip: process.platform !== "win32" && "Windows only: elsewhere a PowerShell can't be asked",
  },
  async (t) => {
    const open = (command) => {
      const one = spawn("powershell.exe", ["-NoProfile", "-NoExit", "-Command", command], {
        windowsHide: true,
        stdio: ["pipe", "pipe", "ignore"],
      });
      t.after(() => one.kill());
      return new Promise((resolve, reject) => {
        one.on("error", reject);
        one.stdout.on("data", (d) => {
          if (/ready/.test(d)) resolve(one.pid);
        });
      });
    };
    const [plain, timed] = await Promise.all([
      open("'ready'"),
      open(
        "$t = New-Object Timers.Timer 60000; [void](Register-ObjectEvent $t Elapsed -Action { 1 }); $t.Start(); 'ready'",
      ),
    ]);
    // The prompt can be ready before the pipe answers. Wait for both replies in one look, never retry a wrong count.
    const expected = [`runs ${plain} 1`, `runs ${timed} 2`];
    let said;
    for (const waits = patience(); ;) {
      said = run(lookWindows([plain, timed], [plain, timed]))
        .split(/\r?\n/)
        .filter((line) => line.startsWith("runs "));
      if (said.length >= expected.length || said.some((line) => !expected.includes(line)) || !waits()) break;
    }
    assert.deepEqual(said, expected);
  },
);
